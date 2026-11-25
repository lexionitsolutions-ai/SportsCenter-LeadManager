begin;
-- Unknown contracts remain unconfirmed, rather than acquiring invented renewal dates.
alter table public.gyms alter column amc_renewal drop not null;
alter table public.visits alter column amc_renewal drop not null;
alter table public.visits add constraint visits_amc_requires_renewal check(coverage <> 'AMC' or amc_renewal is not null);

create table public.visit_receipts (
 visit_id uuid primary key references public.visits(id) on delete restrict,
 provider_id text not null unique,
 snapshot jsonb not null,
 state text not null default 'queued' check(state in ('queued','sending','sent','failed','uncertain')),
 error text not null default '',
 created_at timestamptz not null default now(),
 claimed_at timestamptz,
 sent_at timestamptz
);
create index visit_receipts_queue_idx on public.visit_receipts(created_at) where state='queued';
alter table public.visit_receipts enable row level security;
revoke all on public.visit_receipts from public,anon,authenticated;
grant select on public.visit_receipts to authenticated;
grant select,update on public.visit_receipts to service_role;
create policy visit_receipts_read on public.visit_receipts for select to authenticated
using(exists(select 1 from public.visits v where v.id=visit_id and (public.is_admin() or (public.is_technician() and v.technician_id=auth.uid()))));

create schema if not exists private;
-- Trigger-only privilege: technicians may insert their own visit through existing RLS,
-- but cannot forge a recipient, receipt snapshot or delivery state.
create function private.queue_visit_receipt() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.visit_receipts(visit_id,provider_id,snapshot)
 select new.id,'SCV'||upper(replace(new.id::text,'-','')),jsonb_build_object('visit',to_jsonb(new),'gym',to_jsonb(g))
 from public.gyms g where g.id=new.gym_id;
 return new;
end $$;
revoke all on function private.queue_visit_receipt() from public,anon,authenticated;
create trigger visits_queue_receipt after insert on public.visits for each row execute function private.queue_visit_receipt();

create function public.claim_visit_receipt() returns setof public.visit_receipts language sql security invoker set search_path='' as $$
 update public.visit_receipts set state='sending',claimed_at=now()
 where visit_id=(select visit_id from public.visit_receipts where state='queued' order by created_at for update skip locked limit 1)
 returning *;
$$;
revoke all on function public.claim_visit_receipt() from public,anon,authenticated;
grant execute on function public.claim_visit_receipt() to service_role;
commit;
