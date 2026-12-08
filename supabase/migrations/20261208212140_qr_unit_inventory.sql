create table public.unit_operations (
  id uuid primary key,
  kind text not null check (kind in ('receive', 'pick', 'return', 'return_list')),
  actor uuid not null,
  actor_name text not null,
  payload jsonb not null,
  result jsonb,
  created_at timestamptz not null default now()
);
create index unit_operations_recent on public.unit_operations(created_at desc);
create index unit_operations_picker on public.unit_operations(actor, created_at) where kind = 'pick';
create table public.stock_units (
  id bigint generated always as identity primary key check (id between 1 and 999999999999),
  batch_id uuid not null references public.unit_operations(id),
  product_id uuid not null references public.availability_products(id),
  color text not null check (length(color) between 1 and 80),
  size text not null check (length(size) between 1 and 16),
  on_shelf boolean not null default true
);
create index stock_units_batch on public.stock_units(batch_id, id);
create index stock_units_variant on public.stock_units(product_id, color, size, on_shelf);
create table public.stock_unit_events (
  unit_id bigint not null references public.stock_units(id),
  operation_id uuid not null references public.unit_operations(id),
  primary key (unit_id, operation_id)
);
create index stock_unit_events_operation on public.stock_unit_events(operation_id);

alter table public.unit_operations enable row level security;
alter table public.stock_units enable row level security;
alter table public.stock_unit_events enable row level security;
revoke all on public.unit_operations, public.stock_units, public.stock_unit_events from public, anon, authenticated;
grant select, insert, update on public.unit_operations, public.stock_units to service_role;
grant select, insert on public.stock_unit_events to service_role;
grant usage on sequence public.stock_units_id_seq to service_role;

create view public.stock_unit_totals with (security_invoker = true) as
select u.product_id, p.name, u.color, u.size, count(*) filter (where on_shelf) as available,
       count(*) filter (where not on_shelf) as picked
from public.stock_units u join public.availability_products p on p.id = u.product_id
group by u.product_id, p.name, u.color, u.size;
revoke all on public.stock_unit_totals from public, anon, authenticated;
grant select on public.stock_unit_totals to service_role;

create function public.move_stock_units(p_id uuid, p_kind text, p_actor uuid, p_name text, p_data jsonb)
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
    select * into item from public.stock_units where id = substring(code from 4)::bigint for update;
    if not found then raise exception 'Такой QR отсутствует на складе.'; end if;
    if p_kind = 'pick' and not item.on_shelf then raise exception 'Эту вещь уже собрали.'; end if;
    if p_kind = 'return' and item.on_shelf then raise exception 'Эта вещь уже на полке.'; end if;
    update public.stock_units set on_shelf = (p_kind = 'return') where id = item.id;
    insert into public.stock_unit_events values (item.id, p_id);
    select concat_ws(' · ', name, item.color, item.size) into details from public.availability_products where id = item.product_id;
    moved := 1;
  else
    if jsonb_typeof(p_data->'lines') is distinct from 'array' or jsonb_array_length(p_data->'lines') not between 1 and 50 then
      raise exception 'Добавьте строки приёмки.';
    end if;
    for line in select value from jsonb_array_elements(p_data->'lines') loop
      select * into product from public.availability_products where id = (line->>'product')::uuid and active;
      if not found then raise exception 'Позиция недоступна в каталоге.'; end if;
      shade := lower(trim(line->>'color'));
      unit_size := upper(trim(line->>'size'));
      amount := (line->>'quantity')::int;
      linked := jsonb_array_length(line->'codes');
      if amount is null or amount not between 1 and 1000 or linked is null or linked > amount or
         amount + moved > 1000 or (p_kind = 'receive' and linked <> 0) then raise exception 'Проверьте количество вещей и QR.'; end if;
      if coalesce(length(shade),0) not between 1 and 80 or coalesce(length(unit_size),0) not between 1 and 16 then
        raise exception 'Укажите цвет и размер.';
      end if;
      if jsonb_array_length(product.sizes) > 0 and not product.sizes ? unit_size then raise exception 'Размер отсутствует в карточке товара.'; end if;
      if jsonb_array_length(product.stock_details->'colors') > 0 and not exists
        (select 1 from jsonb_array_elements(product.stock_details->'colors') c where lower(trim(c->>'name')) = shade)
      then raise exception 'Выберите цвет из карточки товара.'; end if;
      for code in select value from jsonb_array_elements_text(line->'codes') order by value loop
        if code !~ '^00-[0-9]{12}$' then raise exception 'Неверный формат складского QR.'; end if;
        update public.stock_units set on_shelf = true where id = substring(code from 4)::bigint and not on_shelf
          and product_id = product.id and color = shade and size = unit_size returning * into item;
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
revoke all on function public.move_stock_units(uuid,text,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.move_stock_units(uuid,text,uuid,text,jsonb) to service_role;
notify pgrst, 'reload schema';
