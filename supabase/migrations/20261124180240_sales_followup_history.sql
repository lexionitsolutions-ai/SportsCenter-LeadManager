begin;
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check(role in ('admin','technician','salesperson'));
create function public.can_manage_sales() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role in ('admin','salesperson'));
$$;
revoke all on function public.can_manage_sales() from public,anon;
grant execute on function public.can_manage_sales() to authenticated;
create policy inquiries_sales_read on public.inquiries for select to authenticated using(public.can_manage_sales());

alter table public.inquiries add column last_call_outcome text not null default 'Not called'
 check(last_call_outcome in ('Not called','Connected','Call not received','Busy','Switched off','Unreachable','Callback requested','Wrong number','Other'));
alter table public.inquiries add column next_action text not null default '' check(length(next_action)<=500);
alter table public.inquiries add column followup_revision integer not null default 0;
alter table public.inquiries add column followup_event_id uuid;
create policy inquiries_sales_insert on public.inquiries for insert to authenticated
 with check(public.can_manage_sales() and status='New' and amount=0 and last_call_outcome='Not called' and followup_revision=0 and followup_event_id is null);

create table public.followup_history(
 id uuid primary key default gen_random_uuid(),
 inquiry_id uuid not null references public.inquiries(id) on delete restrict,
 actor_id uuid references auth.users(id) on delete set null,
 actor_name text not null,
 source text not null check(source in ('staff','system','previous')),
 call_outcome text not null,
 status text not null,
 notes text not null,
 next_action text not null default '',
 follow_up date,
 amount numeric(14,2) not null default 0,
 created_at timestamptz not null default now()
);
create index followup_history_inquiry_idx on public.followup_history(inquiry_id,created_at desc,id);
alter table public.followup_history enable row level security;
revoke all on public.followup_history from public,anon,authenticated;
grant select on public.followup_history to authenticated,service_role;
create policy followup_history_sales_read on public.followup_history for select to authenticated using(public.can_manage_sales());
-- Preserve existing notes without claiming to know when a historical call occurred.
insert into public.followup_history(inquiry_id,actor_name,source,call_outcome,status,notes,follow_up,amount)
 select id,'Previous record','previous','Not called',status,notes,follow_up,amount from public.inquiries where trim(notes)<>'';

create schema if not exists private;
create function private.revise_followup() returns trigger language plpgsql set search_path='' as $$
begin
 if row(new.status,new.follow_up,new.notes,new.amount,new.last_call_outcome,new.next_action,new.followup_event_id)
 is distinct from row(old.status,old.follow_up,old.notes,old.amount,old.last_call_outcome,old.next_action,old.followup_event_id) then
  new.followup_revision:=old.followup_revision+1;
 else new.followup_revision:=old.followup_revision;end if;
 return new;
end $$;
revoke all on function private.revise_followup() from public,anon,authenticated;
create trigger revise_followup before update on public.inquiries for each row execute function private.revise_followup();
create function private.audit_followup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.followup_revision<>old.followup_revision then
  insert into public.followup_history(id,inquiry_id,actor_id,actor_name,source,call_outcome,status,notes,next_action,follow_up,amount)
  values(case when new.followup_event_id is distinct from old.followup_event_id then coalesce(new.followup_event_id,gen_random_uuid()) else gen_random_uuid() end,
  new.id,auth.uid(),coalesce((select name from public.profiles where id=auth.uid()),'System update'),
  case when auth.uid() is null then 'system' else 'staff' end,new.last_call_outcome,new.status,new.notes,new.next_action,new.follow_up,new.amount);
 end if;
 return new;
end $$;
revoke all on function private.audit_followup() from public,anon,authenticated;
create trigger audit_followup after update on public.inquiries for each row execute function private.audit_followup();

create function public.record_followup(p_inquiry uuid,p_entry jsonb,p_revision integer,p_request uuid)
returns public.inquiries language plpgsql security definer set search_path='' as $$
declare v public.inquiries; h public.followup_history; next_date date; collected numeric; outcome text:=p_entry->>'call_outcome'; stage text:=p_entry->>'status'; note text:=trim(coalesce(p_entry->>'notes','')); action text:=trim(coalesce(p_entry->>'next_action',''));
begin
 if auth.uid() is null or not public.can_manage_sales() then raise exception 'Sales access required';end if;
 if p_request is null then raise exception 'Request identifier required';end if;
 select * into v from public.inquiries where id=p_inquiry for update;
 if not found then raise exception 'Inquiry unavailable';end if;
 select * into h from public.followup_history where id=p_request;
 if found then
  if h.inquiry_id=p_inquiry and h.actor_id=auth.uid() then return v;end if;
  raise exception 'Request identifier already used';
 end if;
 if p_revision is null or v.followup_revision<>p_revision then raise exception 'This lead changed. Refresh the page before updating it.';end if;
 if stage is null or stage not in ('New','Call done','Interested','Call not received','Not interested','Converted','Quoted') then raise exception 'Choose a lead status';end if;
 if outcome is null or outcome not in ('Connected','Call not received','Busy','Switched off','Unreachable','Callback requested','Wrong number','Other') then raise exception 'Choose a call outcome';end if;
 if length(note)>3000 or length(action)>500 then raise exception 'Notes or next action is too long';end if;
 if (outcome in ('Connected','Callback requested','Other') or stage in ('Not interested','Converted')) and note='' then raise exception 'Record what the customer said';end if;
 if stage not in ('Not interested','Converted') then
  next_date:=nullif(p_entry->>'follow_up','')::date;
  if next_date is null or next_date<(now() at time zone 'Asia/Kolkata')::date then raise exception 'Choose today or a future follow-up date';end if;
 end if;
 collected:=case when stage='Converted' then nullif(p_entry->>'amount','')::numeric else 0 end;
 if collected is null or collected<0 or collected>999999999999.99 or collected='NaN'::numeric then raise exception 'Enter the amount collected';end if;
 update public.inquiries set status=stage,follow_up=next_date,notes=note,next_action=case when next_date is null then '' else action end,
 last_call_outcome=outcome,amount=collected,followup_event_id=p_request where id=p_inquiry returning * into v;
 return v;
end $$;
revoke all on function public.record_followup(uuid,jsonb,integer,uuid) from public,anon;
grant execute on function public.record_followup(uuid,jsonb,integer,uuid) to authenticated;

create or replace function public.provision_staff_profile() returns trigger language plpgsql security definer set search_path='' as $$
declare staff_role text:=new.raw_app_meta_data->>'sports_center_role';
begin
 if coalesce((new.raw_app_meta_data->>'sports_center_staff')::boolean,false) is not true
 or staff_role is null or staff_role not in ('admin','technician','salesperson')
 or coalesce(new.raw_app_meta_data->>'sports_center_phone','') !~ '^\+[1-9][0-9]{7,14}$'
 or length(trim(coalesce(new.raw_app_meta_data->>'sports_center_name',''))) not between 1 and 120 then return new;end if;
 insert into public.profiles(id,name,role,phone) values(new.id,trim(new.raw_app_meta_data->>'sports_center_name'),staff_role,new.raw_app_meta_data->>'sports_center_phone') on conflict(id) do nothing;
 return new;
end $$;
revoke all on function public.provision_staff_profile() from public,anon,authenticated;
commit;
