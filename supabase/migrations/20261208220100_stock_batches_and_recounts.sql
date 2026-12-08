alter table public.stock_units add column voided_by uuid references public.unit_operations(id);
alter table public.stock_units add constraint voided_label_off_shelf check (voided_by is null or not on_shelf);
create index stock_units_voided_batch on public.stock_units(batch_id) where voided_by is not null;
alter table public.unit_operations
  add column batch_number bigint,
  add column batch_manifest jsonb,
  add column recount_codes text[];
create unique index stock_batch_number on public.unit_operations(batch_number) where batch_number is not null;

-- Freeze the issued contents. A later color edit or a partial return should not rewrite a delivery.
create function public.capture_label_manifest() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.batch_manifest is null and coalesce((new.result->>'labels')::int,0)>0 then
    select min(v.first_id),jsonb_agg(jsonb_build_object('model',v.model,'color',v.color,'size',v.size,'quantity',v.quantity)
      order by v.first_id) into new.batch_number,new.batch_manifest
    from (
      select min(u.id) first_id,p.name model,u.color,case when not p.stock_by_color then u.size end as size,count(*) quantity
      from public.stock_units u join public.availability_products p on p.id=u.product_id
      where u.batch_id=new.id group by p.id,p.name,u.color,case when not p.stock_by_color then u.size end
    ) v;
  end if;
  return new;
end $$;
revoke all on function public.capture_label_manifest() from public,anon,authenticated;
create trigger capture_label_manifest before update of result on public.unit_operations
  for each row execute function public.capture_label_manifest();
update public.unit_operations set result=result where (result->>'labels')::int>0 and batch_manifest is null;

create view public.stock_label_batches with (security_invoker=true) as
select o.id,o.batch_number,o.kind,o.created_at,o.actor_name,o.batch_manifest,
  nullif(btrim(o.payload->>'batchName'),'') as note,(o.result->>'labels')::integer as issued,
  (select count(*) from public.stock_units u where u.batch_id=o.id and u.voided_by is not null) as voided,
  replace(lower(concat_ws(' ','п-'||o.batch_number,o.payload->>'batchName',o.batch_manifest::text)),'ё','е') as search_text
from public.unit_operations o where o.batch_number is not null;
revoke all on public.stock_label_batches from public,anon,authenticated;
grant select on public.stock_label_batches to service_role;

create or replace view public.stock_unit_totals with (security_invoker = true) as
with units as (
  select u.product_id, public.stock_color_key(u.color) color_key, min(u.color) color,
    public.stock_size_key(u.size,p.stock_by_color) as size,
    count(*) filter (where u.on_shelf) available, count(*) filter (where not u.on_shelf) picked
  from public.stock_units u join public.availability_products p on p.id=u.product_id
  where u.voided_by is null
  group by u.product_id, public.stock_color_key(u.color), public.stock_size_key(u.size,p.stock_by_color)
)
select product_id,p.name,coalesce(u.color,c.color) color,size,
  coalesce(u.available,0)-coalesce(c.withheld,0) available,coalesce(u.picked,0) picked, coalesce(c.withheld,0) as unidentified
from units u full join public.stock_counts c using(product_id,color_key,size)
join public.availability_products p on p.id=coalesce(u.product_id,c.product_id);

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
    if item.voided_by is not null then raise exception 'Этот QR погашен при пересчёте.'; end if;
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
        update public.stock_units set on_shelf = true where id = substring(code from 4)::bigint and not on_shelf and voided_by is null
          and product_id = product.id and public.stock_color_key(color)=public.stock_color_key(shade) and public.stock_size_key(size,product.stock_by_color)=unit_size returning * into item;
        if not found then raise exception 'QR % на полке, погашен, неизвестен или относится к другой позиции.', code; end if;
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


-- Unidentified discrepancies and identifiable spare stickers can be reconciled in one transaction.
create function public.recount_stock_units(p_id uuid,p_actor uuid,p_name text,p_product uuid,p_color text,p_size text,
  p_expected integer,p_quantity integer,p_original_color text,p_codes text[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  answer jsonb;
  codes text[];
  saved_codes text[];
  n integer;
  retired_count integer;
  gap integer;
  k_size text;
  k_color text := public.stock_color_key(p_color);
  by_color boolean;
begin
  if p_codes is null or cardinality(p_codes)>1000 or exists(
    select 1 from unnest(p_codes) c where c is null or c !~ '^00-[0-9]{12}$'
  ) then raise exception 'Проверьте складские QR. За один пересчёт можно погасить до 1000 наклеек.'; end if;
  select coalesce(array_agg(distinct c order by c),'{}') into codes from unnest(p_codes) c;
  n := cardinality(codes);
  if n<>cardinality(p_codes) then raise exception 'В списке дважды указан один и тот же QR.'; end if;

  -- This routine verifies the admin, serializes against all scans for the product,
  -- checks the expected count and reuses the result on retries.
  answer := public.set_stock_quantity(p_id,p_actor,p_name,p_product,p_color,p_size,p_expected,p_quantity,p_original_color);
  select o.recount_codes into saved_codes from public.unit_operations o where o.id=p_id for update;
  if saved_codes is not null then
    if saved_codes<>codes then raise exception 'Запрос уже использован для другого списка QR.'; end if;
    return answer;
  end if;
  select stock_by_color into strict by_color from public.availability_products where id=p_product;
  k_size := public.stock_size_key(p_size,by_color);
  select withheld into strict gap from public.stock_counts where product_id=p_product and color_key=k_color and size=k_size for update;
  if n>gap then raise exception 'Лишних QR указано больше, чем недостающих вещей (%).',gap; end if;
  if n>0 then
    with retired as (
      update public.stock_units set on_shelf=false,voided_by=p_id
      where id in (select substring(c from 4)::bigint from unnest(codes) c) and on_shelf and voided_by is null
        and product_id=p_product and batch_id<>p_id and public.stock_color_key(color)=k_color
        and public.stock_size_key(size,by_color)=k_size returning id
    ) insert into public.stock_unit_events(unit_id,operation_id) select id,p_id from retired;
    get diagnostics retired_count = row_count;
    if retired_count<>n then
      raise exception 'Среди QR есть уже собранный, погашенный, неизвестный или от другой позиции. Проверьте наклейки.';
    end if;
    update public.stock_counts set withheld=withheld-n where product_id=p_product and color_key=k_color and size=k_size;
  end if;
  answer := answer || jsonb_build_object('voided',n,'unidentified',gap-n);
  update public.unit_operations set result=answer,recount_codes=codes where id=p_id;
  return answer;
end $$;
revoke all on function public.recount_stock_units(uuid,uuid,text,uuid,text,text,integer,integer,text,text[]) from public,anon,authenticated;
grant execute on function public.recount_stock_units(uuid,uuid,text,uuid,text,text,integer,integer,text,text[]) to service_role;
notify pgrst,'reload schema';
