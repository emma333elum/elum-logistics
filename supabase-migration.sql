-- Run this AFTER the original table-creation SQL in Supabase SQL Editor.
-- Public tracking exposes only delivery progress fields, never names or phone numbers.
create or replace function public.track_shipment(tracking_code_input text)
returns table (
  tracking_code text,
  pickup_address text,
  delivery_address text,
  status text,
  estimated_delivery date,
  updated_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select s.tracking_code, s.pickup_address, s.delivery_address,
         s.status, s.estimated_delivery, s.updated_at
  from public.shipments s
  where upper(s.tracking_code) = upper(tracking_code_input)
  limit 1;
$$;
revoke all on function public.track_shipment(text) from public;
grant execute on function public.track_shipment(text) to anon, authenticated;
