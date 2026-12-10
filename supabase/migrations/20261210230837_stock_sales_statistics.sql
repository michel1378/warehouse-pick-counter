-- Capture a variant at the time of an accepted warehouse movement. Renaming a
-- scarf colour later must not move earlier sales into another colour.
create table public.stock_sales_lines (
  operation_id uuid not null references public.unit_operations(id),
  product_id uuid not null references public.availability_products(id),
  color_key text not null,
  color text not null,
  size text not null,
  happened_at timestamptz not null,
  picked boolean not null,
  order_id uuid,
  quantity integer not null check (quantity > 0),
  primary key (operation_id, product_id, color_key, size)
);
alter table public.stock_sales_lines enable row level security;
revoke all on public.stock_sales_lines from public, anon, authenticated;
grant select,insert on public.stock_sales_lines to service_role;
create index stock_sales_period on public.stock_sales_lines(happened_at);
create index stock_sales_first_pick on public.stock_sales_lines(order_id,happened_at,operation_id) where order_id is not null;

create view public.stock_sales_source with (security_invoker=true) as
select o.id as operation_id, u.product_id, public.stock_color_key(u.color) as color_key,
       min(u.color) as color, case when p.stock_by_color then '' else public.stock_size_key(u.size,false) end as size,
       o.created_at as happened_at, o.kind='pick' as picked,
       case when o.kind='pick' then (o.payload->>'orderId')::uuid end as order_id,
       count(*)::integer as quantity
from public.unit_operations o
join public.stock_unit_events e on e.operation_id=o.id
join public.stock_units u on u.id=e.unit_id
join public.availability_products p on p.id=u.product_id
where o.kind in ('pick','return','return_list') and o.result is not null
group by o.id,u.product_id,public.stock_color_key(u.color),case when p.stock_by_color then '' else public.stock_size_key(u.size,false) end;
revoke all on public.stock_sales_source from public,anon,authenticated;
grant select on public.stock_sales_source to service_role;

create function public.capture_stock_sale() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  insert into public.stock_sales_lines select * from public.stock_sales_source where operation_id=new.id;
  return new;
end $$;
revoke all on function public.capture_stock_sale() from public,anon,authenticated;
create trigger capture_stock_sale after update of result on public.unit_operations
for each row when (old.result is null and new.result is not null and new.kind in ('pick','return','return_list'))
execute function public.capture_stock_sale();

-- Earlier scans recorded units but had no order identity.
insert into public.stock_sales_lines select * from public.stock_sales_source;

create function public.stock_sales_report(p_from timestamptz,p_until timestamptz,p_zone text)
returns jsonb language sql stable security invoker set search_path='' as $$
with movements as materialized (
  select s.*, (s.happened_at at time zone p_zone)::date as day
  from public.stock_sales_lines s where s.happened_at>=p_from and s.happened_at<p_until
), daily as (
  select day,
    count(*) filter (where m.order_id is not null and not exists (
      select 1 from public.stock_sales_lines earlier where earlier.order_id=m.order_id
      and (earlier.happened_at,earlier.operation_id)<(m.happened_at,m.operation_id)
    )) as orders,
    coalesce(sum(quantity) filter (where picked),0) as picked,
    coalesce(sum(quantity) filter (where not picked),0) as returned,
    coalesce(sum(quantity) filter (where picked and order_id is null),0) as unlinked
  from movements m group by day
), variants as (
  select m.product_id,p.name,m.color_key,min(m.color) as color,m.size,
    coalesce(sum(quantity) filter (where picked),0) as picked,
    coalesce(sum(quantity) filter (where not picked),0) as returned
  from movements m join public.availability_products p on p.id=m.product_id
  group by m.product_id,p.name,m.color_key,m.size
)
select jsonb_build_object(
  'catalog',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'sizes',p.sizes,
    'accessory',p.stock_by_color,'colors',coalesce(p.stock_details->'colors','[]'::jsonb)) order by p.name,p.id)
    from public.availability_products p where p.active),'[]'::jsonb),
  'days',coalesce((select jsonb_agg(to_jsonb(d) order by d.day desc) from daily d),'[]'::jsonb),
  'variants',coalesce((select jsonb_agg(to_jsonb(v) order by v.name,v.product_id,v.color_key,v.size) from variants v),'[]'::jsonb)
);
$$;
revoke all on function public.stock_sales_report(timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.stock_sales_report(timestamptz,timestamptz,text) to service_role;
notify pgrst,'reload schema';
