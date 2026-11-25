begin;
-- Controlled send request: recipients come from the gym, never from the client.
create function public.send_visit_receipt(p_visit uuid,p_retry boolean default false)
returns public.visit_receipts language plpgsql security definer set search_path='' as $$
declare v public.visits; r public.visit_receipts;
begin
 if auth.uid() is null then raise exception 'Sign in to send a receipt'; end if;
 select * into v from public.visits where id=p_visit for update;
 if not found or not (public.is_admin() or (public.is_technician() and v.technician_id=auth.uid())) then
  raise exception 'You can send receipts only for your own visits';
 end if;
 insert into public.visit_receipts(visit_id,provider_id,snapshot)
 select v.id,'SCV'||upper(replace(v.id::text,'-','')),jsonb_build_object('visit',to_jsonb(v),'gym',to_jsonb(g))
 from public.gyms g where g.id=v.gym_id on conflict(visit_id) do nothing;
 select * into r from public.visit_receipts where visit_id=p_visit for update;
 if r.state in ('failed','uncertain') then
  if not p_retry then raise exception 'Check WhatsApp before retrying this receipt';end if;
  update public.visit_receipts set state='queued',error='',claimed_at=null where visit_id=p_visit returning * into r;
 end if;
 return r;
end $$;
revoke all on function public.send_visit_receipt(uuid,boolean) from public,anon;
grant execute on function public.send_visit_receipt(uuid,boolean) to authenticated;
commit;
