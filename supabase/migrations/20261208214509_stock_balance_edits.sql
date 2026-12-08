-- Persist the stock layout when a model is created, including after a rename.
alter table public.availability_products add column stock_by_color boolean;
update public.availability_products set stock_by_color = (lower(name) like '%шарф%');
create function public.default_stock_layout() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.stock_by_color := coalesce(new.stock_by_color, lower(new.name) like '%шарф%');
  return new;
end $$;
create trigger default_stock_layout before insert on public.availability_products
for each row execute function public.default_stock_layout();
alter table public.availability_products alter column stock_by_color set not null;

create function public.stock_color_key(text) returns text language sql immutable strict parallel safe
set search_path = '' as $$ select replace(lower(trim($1)),'ё','е') $$;
create function public.stock_size_key(text,boolean) returns text language sql immutable strict parallel safe
set search_path = '' as $$
  select case when $2 then '1' when s ~ '^X{2,5}L$' then (length(s)-1)::text || 'XL' else s end
  from (select regexp_replace(upper(trim($1)),'[[:space:]]+','','g') s) normalized
$$;
revoke all on function public.default_stock_layout(), public.stock_color_key(text), public.stock_size_key(text,boolean) from public, anon, authenticated;
grant execute on function public.stock_color_key(text), public.stock_size_key(text,boolean) to service_role;

-- A physical count can identify a shortage without identifying which labels are missing.
-- No previously printed label is arbitrarily retired.
create table public.stock_counts (
  product_id uuid not null references public.availability_products,
  color_key text not null, color text not null, size text not null,
  withheld integer not null check (withheld >= 0),
  primary key (product_id,color_key,size)
);
alter table public.stock_counts enable row level security;
revoke all on public.stock_counts from public, anon, authenticated;
grant select,insert,update on public.stock_counts to service_role;
alter table public.unit_operations drop constraint unit_operations_kind_check;
alter table public.unit_operations add constraint unit_operations_kind_check
  check (kind in ('receive','pick','return','return_list','adjust'));

create or replace view public.stock_unit_totals with (security_invoker = true) as
with units as (
  select u.product_id, public.stock_color_key(u.color) color_key, min(u.color) color,
    public.stock_size_key(u.size,p.stock_by_color) as size,
    count(*) filter (where u.on_shelf) available, count(*) filter (where not u.on_shelf) picked
  from public.stock_units u join public.availability_products p on p.id=u.product_id
  group by u.product_id, public.stock_color_key(u.color), public.stock_size_key(u.size,p.stock_by_color)
)
select product_id,p.name,coalesce(u.color,c.color) color,size,
  coalesce(u.available,0)-coalesce(c.withheld,0) available,coalesce(u.picked,0) picked
from units u full join public.stock_counts c using(product_id,color_key,size)
join public.availability_products p on p.id=coalesce(u.product_id,c.product_id);

create function public.set_stock_quantity(p_id uuid,p_actor uuid,p_name text,p_product uuid,p_color text,p_size text,p_expected integer,p_quantity integer,p_original_color text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  product public.availability_products%rowtype;
  prev public.unit_operations%rowtype;
  shade text := lower(trim(p_color));
  color_key_in text := public.stock_color_key(p_color);
  original_key text := public.stock_color_key(coalesce(p_original_color,p_color));
  unit_size text;
  previous_count bigint;
  withheld_count integer;
  new_labels integer;
  payload_in jsonb := jsonb_build_object('product',p_product,'color',p_color,'size',p_size,'expected',p_expected,'quantity',p_quantity,'originalColor',p_original_color);
  answer jsonb;
  changed boolean := false;
begin
  if not exists(select 1 from public.admins where id=p_actor and active) then raise exception 'Только администратор может менять остаток.'; end if;
  if p_quantity is null or p_quantity not between 0 and 100000 or coalesce(length(shade),0) not between 1 and 80 then
    raise exception 'Укажите цвет и целое количество от 0 до 100 000.'; end if;
  insert into public.unit_operations(id,kind,actor,actor_name,payload) values(p_id,'adjust',p_actor,p_name,payload_in)
    on conflict(id) do nothing;
  if not found then
    select * into strict prev from public.unit_operations where id=p_id;
    if prev.actor<>p_actor or prev.kind<>'adjust' or prev.payload<>payload_in then raise exception 'Этот запрос уже использован.'; end if;
    return prev.result;
  end if;
  select * into product from public.availability_products where id=p_product and active for update;
  if not found then raise exception 'Позиция недоступна.'; end if;
  unit_size := public.stock_size_key(p_size,product.stock_by_color);
  if coalesce(length(unit_size),0) not between 1 and 16 then raise exception 'Укажите размер.'; end if;
  select t.available into previous_count from public.stock_unit_totals t
    where t.product_id=p_product and public.stock_color_key(t.color)=original_key and t.size=unit_size;
  if previous_count is distinct from p_expected then
    raise exception using errcode='40001', message='Остаток изменился. Проверьте новое значение и сохраните ещё раз.';
  end if;
  if p_original_color is not null then
    if not product.stock_by_color or previous_count is null then raise exception 'Этот цвет нельзя переименовать.'; end if;
    if original_key<>color_key_in and (exists(select 1 from public.stock_unit_totals t where t.product_id=p_product and public.stock_color_key(t.color)=color_key_in)
      or exists(select 1 from jsonb_array_elements(product.stock_details->'colors') c where public.stock_color_key(c->>'name')=color_key_in)) then
      raise exception 'У этой модели уже есть такой цвет. Выберите другое название.';
    end if;
    update public.stock_units set color=shade where product_id=p_product and public.stock_color_key(color)=original_key;
    update public.stock_counts set color=shade,color_key=color_key_in where product_id=p_product and color_key=original_key;
    if exists(select 1 from jsonb_array_elements(product.stock_details->'colors') c where public.stock_color_key(c->>'name')=original_key) then
      product.stock_details := jsonb_set(product.stock_details,'{colors}',(
        select jsonb_agg(case when public.stock_color_key(v->>'name')=original_key then jsonb_set(v,'{name}',to_jsonb(shade)) else v end order by n)
        from jsonb_array_elements(product.stock_details->'colors') with ordinality as entry(v,n)));
      changed := true;
    end if;
  end if;
  select c.withheld into withheld_count from public.stock_counts c where c.product_id=p_product and c.color_key=color_key_in and c.size=unit_size;
  withheld_count := coalesce(withheld_count,0) + coalesce(previous_count,0) - p_quantity;
  new_labels := greatest(-withheld_count,0);
  insert into public.stock_counts(product_id,color_key,color,size,withheld) values(p_product,color_key_in,shade,unit_size,greatest(withheld_count,0))
    on conflict(product_id,color_key,size) do update set withheld=excluded.withheld;
  with added as (
    insert into public.stock_units(batch_id,product_id,color,size) select p_id,p_product,shade,unit_size from generate_series(1,new_labels) returning id
  ) insert into public.stock_unit_events(unit_id,operation_id) select id,p_id from added;
  if not product.stock_by_color and jsonb_array_length(product.sizes)>0 and not product.sizes ? unit_size then
    if jsonb_array_length(product.sizes)>=30 then raise exception 'В карточке уже 30 размеров.'; end if;
    product.sizes := product.sizes || to_jsonb(unit_size); changed := true;
  end if;
  if jsonb_array_length(product.stock_details->'colors')>0 and not exists
    (select 1 from jsonb_array_elements(product.stock_details->'colors') c where public.stock_color_key(c->>'name')=color_key_in) then
    if jsonb_array_length(product.stock_details->'colors')>=50 then raise exception 'В карточке уже 50 цветов.'; end if;
    product.stock_details := jsonb_set(product.stock_details,'{colors}',(product.stock_details->'colors') || jsonb_build_object('name',shade,'sizes',null));
    changed := true;
  end if;
  if changed then update public.availability_products set sizes=product.sizes,stock_details=product.stock_details,
    revision=revision+1,updated_at=now() where id=p_product; end if;
  answer := jsonb_build_object('id',p_id,'moved',abs(p_quantity-coalesce(previous_count,0)),'labels',new_labels,
    'before',previous_count,'after',p_quantity,'details',concat_ws(' · ',product.name,shade,case when not product.stock_by_color then unit_size end));
  update public.unit_operations set result=answer where id=p_id;
  return answer;
end $$;
revoke all on function public.set_stock_quantity(uuid,uuid,text,uuid,text,text,integer,integer,text) from public, anon, authenticated;
grant execute on function public.set_stock_quantity(uuid,uuid,text,uuid,text,text,integer,integer,text) to service_role;

create or replace function public.move_stock_units(p_id uuid, p_kind text, p_actor uuid, p_name text, p_data jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  previous public.unit_operations%rowtype;
  item public.stock_units%rowtype;
  product public.availability_products%rowtype;
  line jsonb;
  code text;
  shade text;
  unit_size text;
  amount int;
  linked int;
  labels int := 0;
  moved int := 0;
  details text;
  answer jsonb;
begin
  if p_kind not in ('pick','return','receive','return_list') then raise exception 'Неизвестная операция.'; end if;
  insert into public.unit_operations(id, kind, actor, actor_name, payload)
    values (p_id, p_kind, p_actor, p_name, p_data) on conflict (id) do nothing;
  if not found then
    select * into strict previous from public.unit_operations where id = p_id;
    if previous.actor <> p_actor or previous.kind <> p_kind or previous.payload <> p_data then
      raise exception using errcode = 'P0001', message = 'Запрос уже использован для другой операции.';
    end if;
    return previous.result;
  end if;

  if p_kind in ('pick', 'return') then
    code := p_data->>'code';
    if code is null or code !~ '^00-[0-9]{12}$' then raise exception 'Нужен складской QR с префиксом 00-.'; end if;
    -- All count changes for a product use this lock, including scans and quantity edits.
    select p.* into product from public.availability_products p join public.stock_units u on u.product_id=p.id
      where u.id=substring(code from 4)::bigint for update of p;
    select * into item from public.stock_units where id = substring(code from 4)::bigint for update;
    if not found then raise exception 'Такой QR отсутствует на складе.'; end if;
    if p_kind = 'pick' and not item.on_shelf then raise exception 'Эту вещь уже собрали.'; end if;
    if p_kind = 'return' and item.on_shelf then raise exception 'Эта вещь уже на полке.'; end if;
    if p_kind='pick' and exists(
      select 1 from public.stock_counts c where c.product_id=item.product_id and c.color_key=public.stock_color_key(item.color)
        and c.size=public.stock_size_key(item.size,product.stock_by_color) and c.withheld>0
    ) and not exists(
      select 1 from public.stock_unit_totals t where t.product_id=item.product_id and public.stock_color_key(t.color)=public.stock_color_key(item.color)
        and t.size=public.stock_size_key(item.size,product.stock_by_color) and t.available>0
    ) then raise exception 'По пересчёту остаток равен нулю. Проверьте наличие.'; end if;
    update public.stock_units set on_shelf = (p_kind = 'return') where id = item.id;
    insert into public.stock_unit_events values (item.id, p_id);
    details := concat_ws(' · ', product.name, item.color, case when not product.stock_by_color then item.size end);
    moved := 1;
  else
    if jsonb_typeof(p_data->'lines') is distinct from 'array' or jsonb_array_length(p_data->'lines') not between 1 and 50 then
      raise exception 'Добавьте строки приёмки.';
    end if;
    perform p.id from public.availability_products p where p.id in
      (select (v->>'product')::uuid from jsonb_array_elements(p_data->'lines') v) order by p.id for update;
    for line in select value from jsonb_array_elements(p_data->'lines') loop
      select * into product from public.availability_products where id = (line->>'product')::uuid and active;
      if not found then raise exception 'Позиция недоступна в каталоге.'; end if;
      shade := lower(trim(line->>'color'));
      unit_size := public.stock_size_key(line->>'size',product.stock_by_color);
      amount := (line->>'quantity')::int;
      linked := jsonb_array_length(line->'codes');
      if amount is null or amount not between 1 and 1000 or linked is null or linked > amount or
         amount + moved > 1000 or (p_kind = 'receive' and linked <> 0) then raise exception 'Проверьте количество вещей и QR.'; end if;
      if coalesce(length(shade),0) not between 1 and 80 or coalesce(length(unit_size),0) not between 1 and 16 then
        raise exception 'Укажите цвет и размер.';
      end if;
      if not product.stock_by_color and jsonb_array_length(product.sizes) > 0 and not exists (select 1 from jsonb_array_elements_text(product.sizes) s where public.stock_size_key(s,false)=unit_size) then raise exception 'Размер отсутствует в карточке товара.'; end if;
      if jsonb_array_length(product.stock_details->'colors') > 0 and not exists
        (select 1 from jsonb_array_elements(product.stock_details->'colors') c where public.stock_color_key(c->>'name') = public.stock_color_key(shade))
      then raise exception 'Выберите цвет из карточки товара.'; end if;
      for code in select value from jsonb_array_elements_text(line->'codes') order by value loop
        if code !~ '^00-[0-9]{12}$' then raise exception 'Неверный формат складского QR.'; end if;
        update public.stock_units set on_shelf = true where id = substring(code from 4)::bigint and not on_shelf
          and product_id = product.id and public.stock_color_key(color)=public.stock_color_key(shade) and public.stock_size_key(size,product.stock_by_color)=unit_size returning * into item;
        if not found then raise exception 'QR % уже на полке, неизвестен или относится к другой позиции.', code; end if;
        insert into public.stock_unit_events values (item.id, p_id);
      end loop;
      with added as (
        insert into public.stock_units(batch_id, product_id, color, size)
        select p_id, product.id, shade, unit_size from generate_series(1, amount - linked) returning id
      ) insert into public.stock_unit_events select id, p_id from added;
      labels := labels + amount - linked;
      moved := moved + amount;
    end loop;
  end if;
  answer := jsonb_build_object('id',p_id,'moved',moved,'labels',labels,'details',details);
  update public.unit_operations set result = answer where id = p_id;
  return answer;
end $$;

notify pgrst, 'reload schema';
