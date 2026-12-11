-- Only agent movements include scannerAt. Use the actual scan day for an offline
-- queue, including the stock_sales_lines trigger run when result is assigned.
create function public.stock_agent_time() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.created_at := (new.payload->>'scannerAt')::timestamptz;
  return new;
end $$;
revoke all on function public.stock_agent_time() from public, anon, authenticated;
create trigger stock_agent_time before insert on public.unit_operations
  for each row when (new.kind in ('pick','return') and new.payload ? 'scannerAt')
  execute function public.stock_agent_time();

create function public.scanner_stock_scan(p_request jsonb, p_probe boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  event_key uuid := (p_request->>'event_id')::uuid;
  employee uuid := (p_request->>'employee_id')::uuid;
  shift_key uuid := (p_request->>'shift_id')::uuid;
  group_key uuid := (p_request->>'stock_order_id')::uuid;
  mode text := p_request->>'stock_mode';
  code text := p_request->>'barcode';
  at_client timestamptz := (p_request->>'scanned_at')::timestamptz;
  duration integer := (p_request->>'duration_ms')::integer;
  employee_name text;
  received timestamptz;
  reason text;
  message text;
  identity_data jsonb;
  response jsonb;
  payload jsonb;
  movement jsonb;
  unit_key bigint;
begin
  if p_probe then
    perform o.payload, u.on_shelf, e.operation_id from public.unit_operations o
      join public.stock_unit_events e on e.operation_id=o.id
      join public.stock_units u on u.id=e.unit_id limit 0;
    perform r.response from public.scanner_event_receipts r limit 0;
    return jsonb_build_object('stockVersion',1,'ready',
      has_function_privilege(current_user,'public.move_stock_units(uuid,text,uuid,text,jsonb)','execute')
      and has_table_privilege(current_user,'public.scanner_event_receipts','insert'));
  end if;

  -- Share the event and shift locks with scanner_scan_v2 and scanner_shift_action.
  -- Rejected events also need durable receipts: a delayed retry after a return
  -- must never remove the unit a second time.
  perform pg_advisory_xact_lock(hashtextextended(event_key::text,0));
  identity_data := jsonb_build_array(employee,shift_key,code,mode,group_key);
  select r.response into response from public.scanner_event_receipts r where r.event_id=event_key;
  if found then
    if response->'stockIdentity' is distinct from identity_data then
      return jsonb_build_object('eventId',event_key,'stockMode',mode,'acknowledged',true,'success',false,
        'result','rejected','reason','event_mismatch','message','Этот номер скана уже использован для другой операции.');
    end if;
    return response - 'stockIdentity';
  end if;

  if employee is not null then
    perform pg_advisory_xact_lock(hashtextextended(employee::text,2));
  end if;
  received := clock_timestamp();
  select e.name into employee_name from public.employees e
    where e.id=employee and e.active and 'picking'=any(e.permissions) for share;
  if not found then
    reason := 'employee_inactive'; message := 'Сотрудник отключён или нет права сборки.';
  elsif not exists(select 1 from public.work_shifts w where w.id=shift_key and w.employee_id=employee
      and w.status='active' and w.ended_at is null for update) then
    reason := 'shift_inactive'; message := 'Смена не активна. Проверьте смену и повторите скан.';
  elsif mode is null or mode not in ('pick','return') or (mode='return' and group_key is not null) then
    reason := 'invalid_mode'; message := 'Проверьте режим сканирования.';
  elsif code is null or code !~ '^00-[0-9]{12}$' then
    reason := 'invalid_barcode'; message := 'Нужен складской QR с KK- и 12 цифрами.';
  elsif code='00-000000000000' then
    reason := 'test_label'; message := 'Пробный QR считан. Остатки прежние.';
  elsif at_client is null or at_client>received+interval '5 minutes' then
    reason := 'invalid_timestamp'; message := 'Проверьте дату и время на компьютере.';
  elsif duration is null or duration<0 or duration>700 then
    reason := 'manual_input'; message := 'Считайте этикетку сканером.';
  else
    unit_key := substring(code from 4)::bigint;
    -- Serialize with site receipts, returns and recounts before checking chronology.
    perform p.id from public.availability_products p join public.stock_units u on u.product_id=p.id
      where u.id=unit_key for update of p;
    if exists(select from public.stock_unit_events e join public.unit_operations o on o.id=e.operation_id
        where e.unit_id=unit_key and o.kind in ('pick','return','return_list') and o.created_at>at_client) then
      reason := 'late_scan'; message := 'У вещи уже есть более свежая операция. Сверьте остаток.';
    else
      payload := jsonb_build_object('code',code,'scannerAt',at_client,'shiftId',shift_key);
      if mode='pick' then
        payload := payload || jsonb_build_object('orderId',coalesce(group_key,event_key));
      end if;
      begin
        movement := public.move_stock_units(event_key,mode,employee,employee_name,payload);
        reason := case mode when 'pick' then 'stock_picked' else 'stock_returned' end;
        message := case mode when 'pick' then 'Списано 1 шт. · ' else 'Возвращено 1 шт. · ' end || (movement->>'details');
      exception when sqlstate 'P0001' then
        reason := 'stock_rejected'; message := sqlerrm;
      end;
    end if;
  end if;
  response := jsonb_build_object('eventId',event_key,'stockMode',mode,'acknowledged',true,
    'success',movement is not null,'result',case when movement is null then 'rejected' else 'counted' end,
    'reason',reason,'message',message);
  insert into public.scanner_event_receipts(event_id,response)
    values(event_key,response || jsonb_build_object('stockIdentity',identity_data));
  return response;
end $$;
revoke all on function public.scanner_stock_scan(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.scanner_stock_scan(jsonb,boolean) to service_role;
notify pgrst,'reload schema';
