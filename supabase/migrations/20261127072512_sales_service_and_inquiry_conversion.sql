-- Apply after all existing schema scripts and migrations. Additive: preserves existing records.
begin;
create table public.sales (
 id uuid primary key default gen_random_uuid(),
 gym_id uuid references public.gyms(id),
 inquiry_id uuid references public.inquiries(id) on delete restrict,
 name text not null check(length(trim(name)) between 1 and 160),
 contact text not null default '', phone text not null check(phone ~ '^[+0-9][0-9 ()-]{6,19}$'),
 location text not null default '',
 category text not null check(category in ('Gym equipments','Sports equipments','Turf','AMC renewal')),
 goods text not null check(length(trim(goods)) between 1 and 3000),
 amount_paid numeric(14,2) not null check(amount_paid>=0),
 pending_amount numeric(14,2) not null check(pending_amount>=0),
 payment_method text not null check(payment_method in ('Cash','UPI','Cash and UPI')),
 cash_amount numeric(14,2) not null check(cash_amount>=0), upi_amount numeric(14,2) not null check(upi_amount>=0),
 delivery_date date, renewal_date date, amc_period text, custom_days integer,
 coverage_start date, coverage_end date,
 sold_on date not null default (now() at time zone 'Asia/Kolkata')::date,
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 check(cash_amount+upi_amount=amount_paid),
 check((payment_method='Cash' and upi_amount=0) or (payment_method='UPI' and cash_amount=0) or payment_method='Cash and UPI'),
 check((category='AMC renewal' and delivery_date is null and renewal_date is not null and amc_period is not null and
  (amc_period in ('1 year','2 years','6 months','3 months') or (amc_period='Custom days' and custom_days between 1 and 3650))) or
  (category<>'AMC renewal' and delivery_date is not null and renewal_date is null and amc_period is null)),
 check(category not in ('Gym equipments','AMC renewal') or (gym_id is not null and coverage_start is not null and coverage_end is not null and coverage_end>coverage_start))
);
create table public.service_calls (
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references public.gyms(id),
 name text not null, phone text not null, machine text not null default '' check(length(machine)<=300),
 issue text not null check(length(trim(issue)) between 1 and 3000),
 status text not null default 'Open' check(status in ('Open','In progress','Resolved')),
 technician_id uuid references auth.users(id), technician_name text not null default '',
 resolution text not null default '', charge numeric(14,2) not null default 0 check(charge>=0),
 coverage_sale_id uuid references public.sales(id), amc_covered boolean not null default false,
 created_at timestamptz not null default now(), resolved_at timestamptz,
 check((status='Resolved' and resolved_at is not null and length(trim(resolution)) between 1 and 3000) or
 (status<>'Resolved' and resolved_at is null))
);
create table public.service_events (
 id uuid primary key default gen_random_uuid(), call_id uuid not null references public.service_calls(id),
 status text not null, notes text not null, actor_name text not null, created_at timestamptz not null default now()
);
create table public.business_receipts (
 id uuid primary key default gen_random_uuid(), sale_id uuid unique references public.sales(id),
 call_id uuid references public.service_calls(id), provider_id text not null unique,
 snapshot jsonb not null, state text not null default 'queued' check(state in ('queued','sending','sent','failed','uncertain')),
 error text not null default '', created_at timestamptz not null default now(), claimed_at timestamptz, sent_at timestamptz,
 check((sale_id is null)<>(call_id is null))
);
create table private.service_links (
 gym_id uuid primary key references public.gyms(id), token uuid not null unique default gen_random_uuid()
);
revoke all on private.service_links from public,anon,authenticated;
create index sales_date_idx on public.sales(sold_on);
create index service_calls_status_idx on public.service_calls(status,created_at);
create index service_events_call_idx on public.service_events(call_id,created_at);
create index business_receipts_queue_idx on public.business_receipts(created_at) where state='queued';
alter table public.sales enable row level security;
alter table public.service_calls enable row level security;
alter table public.service_events enable row level security;
alter table public.business_receipts enable row level security;
alter table private.service_links enable row level security;
revoke all on public.sales,public.service_calls,public.service_events,public.business_receipts from public,anon,authenticated;
grant select,insert on public.sales to authenticated;
grant select on public.service_calls,public.service_events,public.business_receipts to authenticated;
grant select,update on public.business_receipts to service_role;
create policy sales_read on public.sales for select to authenticated using(public.can_manage_sales());
create policy sales_insert on public.sales for insert to authenticated with check(public.can_manage_sales() and created_by=auth.uid());
create policy service_calls_read on public.service_calls for select to authenticated using(public.is_admin() or public.is_technician());
create policy service_events_read on public.service_events for select to authenticated using(public.is_admin() or public.is_technician());
create policy business_receipts_read on public.business_receipts for select to authenticated using(
 (sale_id is not null and public.can_manage_sales()) or (call_id is not null and (public.is_admin() or public.is_technician())));
create policy gyms_sales_read on public.gyms for select to authenticated using(public.can_manage_sales());
create policy machines_sales_read on public.machines for select to authenticated using(public.can_manage_sales());

-- Trigger derives coverage regardless of the client and preserves a PDF snapshot.
create function private.prepare_sale() returns trigger language plpgsql security definer set search_path='' as $$
declare g public.gyms;
begin
 if new.category='Gym equipments' then
  new.coverage_start:=new.delivery_date;new.coverage_end:=(new.delivery_date+interval '1 year')::date;
 elsif new.category='AMC renewal' then
  new.coverage_start:=new.renewal_date;
  new.coverage_end:=case new.amc_period when '1 year' then (new.renewal_date+interval '1 year')::date
   when '2 years' then (new.renewal_date+interval '2 years')::date when '6 months' then (new.renewal_date+interval '6 months')::date
   when '3 months' then (new.renewal_date+interval '3 months')::date when 'Custom days' then new.renewal_date+new.custom_days end;
 else new.coverage_start:=null;new.coverage_end:=null; end if;
 if new.category in ('Gym equipments','AMC renewal') then
  if new.gym_id is null then
   -- Name and phone together avoid merging gyms that share a contact number.
   perform pg_advisory_xact_lock(hashtext(lower(trim(new.name))||regexp_replace(new.phone,'[^0-9]','','g')));
   select * into g from public.gyms where lower(trim(name))=lower(trim(new.name)) and regexp_replace(phone,'[^0-9]','','g')=regexp_replace(new.phone,'[^0-9]','','g') order by created_at limit 1;
   if g.id is null then
    insert into public.gyms(name,contact,phone,location,amc_renewal) values(new.name,coalesce(nullif(new.contact,''),new.name),new.phone,coalesce(nullif(new.location,''),'Location to be confirmed'),new.coverage_end) returning * into g;
   end if;
   new.gym_id:=g.id;
  end if;
  update public.gyms set amc_renewal=greatest(amc_renewal,new.coverage_end) where id=new.gym_id;
 end if;
 return new;
end $$;
revoke all on function private.prepare_sale() from public,anon,authenticated;
create trigger prepare_sale before insert on public.sales for each row execute function private.prepare_sale();

-- A completed purchase closes the selected lead in the same transaction. The
-- existing inquiry triggers increment its revision and preserve follow-up history.
create function private.convert_sale_inquiry() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.inquiry_id is not null then
  update public.inquiries set status='Converted',follow_up=null,next_action='',amount=amount+new.amount_paid,
   notes=right(concat_ws(E'\n',nullif(notes,''),'Sale '||new.id::text||': '||new.goods),3000)
  where id=new.inquiry_id;
 end if;
 return new;
end $$;
revoke all on function private.convert_sale_inquiry() from public,anon,authenticated;
create trigger convert_sale_inquiry after insert on public.sales for each row execute function private.convert_sale_inquiry();

create function public.record_sale(p_sale jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.sales;g public.gyms;i public.inquiries;request uuid:=coalesce(nullif(p_sale->>'id','')::uuid,gen_random_uuid());
begin
 if not public.can_manage_sales() then raise exception 'Sales access required';end if;
 -- Serializes a retried submission: no duplicated sale, AMC or receipt.
 perform pg_advisory_xact_lock(hashtext(request::text));
 select * into s from public.sales where id=request;
 if s.id is null then
  insert into public.sales(id,gym_id,inquiry_id,name,contact,phone,location,category,goods,amount_paid,pending_amount,payment_method,cash_amount,upi_amount,delivery_date,renewal_date,amc_period,custom_days)
  values(request,nullif(p_sale->>'gym_id','')::uuid,nullif(p_sale->>'inquiry_id','')::uuid,p_sale->>'name',coalesce(p_sale->>'contact',''),p_sale->>'phone',coalesce(p_sale->>'location',''),p_sale->>'category',p_sale->>'goods',
  (p_sale->>'amount_paid')::numeric,(p_sale->>'pending_amount')::numeric,p_sale->>'payment_method',(p_sale->>'cash_amount')::numeric,(p_sale->>'upi_amount')::numeric,
  nullif(p_sale->>'delivery_date','')::date,nullif(p_sale->>'renewal_date','')::date,p_sale->>'amc_period',nullif(p_sale->>'custom_days','')::integer) returning * into s;
 end if;
 select * into g from public.gyms where id=s.gym_id;
 select * into i from public.inquiries where id=s.inquiry_id;
 return jsonb_build_object('sale',to_jsonb(s),'gym',case when g.id is null then null else to_jsonb(g) end,'inquiry',case when i.id is null then null else to_jsonb(i) end);
end $$;
revoke all on function public.record_sale(jsonb) from public,anon;
grant execute on function public.record_sale(jsonb) to authenticated;

-- Technicians need equipment coverage dates, without customer payment data.
create function public.equipment_coverage() returns table(id uuid,gym_id uuid,name text,goods text,category text,coverage_start date,coverage_end date)
language plpgsql stable security definer set search_path='' as $$
begin
 if not (public.is_admin() or public.is_technician() or public.can_manage_sales()) then raise exception 'Workspace access required';end if;
 return query select s.id,s.gym_id,s.name,s.goods,s.category,s.coverage_start,s.coverage_end from public.sales s where s.coverage_end is not null order by s.coverage_start desc;
end $$;
revoke all on function public.equipment_coverage() from public,anon;
grant execute on function public.equipment_coverage() to authenticated;

-- Only bounded, authenticated actions and a bearer service link cross RLS.
create function public.get_service_link(p_gym uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not (public.is_admin() or public.is_technician()) then raise exception 'Service access required';end if;
 insert into private.service_links(gym_id) values(p_gym) on conflict(gym_id) do nothing;
 select token into result from private.service_links where gym_id=p_gym;return result;
end $$;
revoke all on function public.get_service_link(uuid) from public,anon;
grant execute on function public.get_service_link(uuid) to authenticated;

create function public.submit_service_call(p_token uuid,p_issue text,p_machine text) returns uuid language plpgsql security definer set search_path='' as $$
declare g public.gyms;result uuid;
begin
 select gym.* into g from public.gyms gym join private.service_links l on l.gym_id=gym.id where l.token=p_token;
 if g.id is null then raise exception 'Invalid service link. Contact Sports Center.';end if;
 if length(trim(p_issue)) not between 1 and 3000 or p_issue is null or length(coalesce(p_machine,''))>300 then raise exception 'Enter machine and issue details within the allowed length.';end if;
 perform pg_advisory_xact_lock(hashtext(g.id::text));
 if (select count(*) from public.service_calls where gym_id=g.id and created_at>now()-interval '1 day')>=10 then raise exception 'Daily request limit reached. Please call Sports Center.';end if;
 insert into public.service_calls(gym_id,name,phone,machine,issue) values(g.id,g.name,g.phone,coalesce(p_machine,''),trim(p_issue)) returning id into result;
 return result;
end $$;
revoke all on function public.submit_service_call(uuid,text,text) from public;
grant execute on function public.submit_service_call(uuid,text,text) to anon,authenticated;

create function public.transition_service_call(p_call uuid,p_status text,p_resolution text,p_charge numeric,p_expected text,p_coverage uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare c public.service_calls;actor public.profiles;contract public.sales;covered boolean:=false;business_date date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 select * into actor from public.profiles where id=auth.uid() and role in ('admin','technician');
 if actor.id is null then raise exception 'Service access required';end if;
 select * into c from public.service_calls where id=p_call for update;
 if c.id is null then raise exception 'Service call unavailable';end if;
 if c.status<>p_expected then raise exception 'This call changed. Refresh before updating.';end if;
 if c.status='Resolved' then raise exception 'This call is already resolved.';end if;
 if c.technician_id is not null and c.technician_id<>actor.id and actor.role<>'admin' then raise exception 'This call belongs to another technician';end if;
 if p_status not in ('In progress','Resolved') or p_status is null then raise exception 'Choose a valid status';end if;
 if p_charge is null or p_charge<0 or p_charge<>round(p_charge,2) then raise exception 'Enter a valid charge';end if;
 if p_coverage is not null then
  select * into contract from public.sales where id=p_coverage and gym_id=c.gym_id and coverage_end is not null;
  if contract.id is null then raise exception 'Choose equipment belonging to this gym';end if;
 elsif length(trim(c.machine))>0 then
  select * into contract from public.sales where gym_id=c.gym_id and coverage_start<=business_date and coverage_end>business_date
   and position(lower(trim(c.machine)) in lower(goods))>0 order by coverage_end desc limit 1;
 end if;
 covered:=coalesce(contract.coverage_start<=business_date and contract.coverage_end>business_date,false);
 if covered and p_status='Resolved' and p_charge<>0 then raise exception 'Servicing is free for this equipment under active AMC. Set the amount to zero.';end if;
 update public.service_calls set status=p_status,technician_id=actor.id,technician_name=actor.name,
  resolution=case when p_status='Resolved' then trim(p_resolution) else '' end,
  charge=case when p_status='Resolved' then p_charge else 0 end,coverage_sale_id=contract.id,amc_covered=covered,
  resolved_at=case when p_status='Resolved' then now() else null end where id=p_call;
end $$;
revoke all on function public.transition_service_call(uuid,text,text,numeric,text,uuid) from public,anon;
grant execute on function public.transition_service_call(uuid,text,text,numeric,text,uuid) to authenticated;

create function private.business_record_saved() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='sales' then
  insert into public.business_receipts(sale_id,provider_id,snapshot) values(new.id,'SCS'||replace(new.id::text,'-',''),jsonb_build_object('kind','sale','record',to_jsonb(new)));
 else
  insert into public.service_events(call_id,status,notes,actor_name) values(new.id,new.status,case when new.status='Resolved' then new.resolution else new.issue end,coalesce(nullif(new.technician_name,''),'Customer'));
  -- The acknowledgement and final resolution both have their own immutable receipt.
  if tg_op='INSERT' or new.status='Resolved' then
   insert into public.business_receipts(call_id,provider_id,snapshot) values(new.id,'SCC'||replace(gen_random_uuid()::text,'-',''),jsonb_build_object('kind','service','record',to_jsonb(new)));
  end if;
 end if;
 return new;
end $$;
revoke all on function private.business_record_saved() from public,anon,authenticated;
create trigger sale_receipt after insert on public.sales for each row execute function private.business_record_saved();
create trigger service_call_history after insert or update on public.service_calls for each row execute function private.business_record_saved();
create function public.claim_business_receipt() returns setof public.business_receipts language sql security invoker set search_path='' as $$
 update public.business_receipts set state='sending',claimed_at=now() where id=(select id from public.business_receipts where state='queued' order by created_at for update skip locked limit 1) returning *;
$$;
revoke all on function public.claim_business_receipt() from public,anon,authenticated;
grant execute on function public.claim_business_receipt() to service_role;
notify pgrst, 'reload schema';
commit;

