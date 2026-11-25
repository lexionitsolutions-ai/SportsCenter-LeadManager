-- Incoming one-to-one assistance, structured requests and tentative meeting times.
begin;
alter table public.agent_settings add column reply_to_new_contacts boolean not null default true;
grant update(reply_to_new_contacts) on public.agent_settings to authenticated;
alter table public.agent_conversations add column context jsonb not null default '{}'::jsonb check(jsonb_typeof(context)='object');
create table public.agent_requests (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.agent_conversations(id),
 message_id uuid not null references public.agent_messages(id),
 kind text not null check(kind in ('quotation','meeting','callback','service','order','general')),
 status text not null default 'collecting' check(status in ('collecting','pending','completed')),
 summary text not null check(length(summary) between 1 and 300),
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'),
 preferred_date date,
 preferred_time text check(length(preferred_time)<=120),
 admin_note text not null default '' check(length(admin_note)<=3000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index agent_requests_active_kind on public.agent_requests(conversation_id,kind) where status in ('collecting','pending');
create index agent_requests_pending on public.agent_requests(updated_at desc) where status<>'completed';
create index agent_requests_source on public.agent_requests(message_id);
alter table public.agent_requests enable row level security;
create policy agent_requests_admin on public.agent_requests for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
revoke all on public.agent_requests from anon,authenticated;
grant select,update(status,admin_note) on public.agent_requests to authenticated;
grant all on public.agent_requests to service_role;
create table public.agent_meeting_slots (
 id uuid primary key default gen_random_uuid(),
 starts_at timestamptz not null,
 ends_at timestamptz not null check(ends_at>starts_at),
 is_demo boolean not null default true,
 is_available boolean not null default true,
 note text not null default '' check(length(note)<=500),
 unique(starts_at,ends_at)
);
alter table public.agent_meeting_slots enable row level security;
create policy agent_slots_admin on public.agent_meeting_slots for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
revoke all on public.agent_meeting_slots from anon,authenticated;
grant select,insert,update on public.agent_meeting_slots to authenticated;
grant all on public.agent_meeting_slots to service_role;
-- Example times only: never represented as Mayuri's confirmed availability.
insert into public.agent_meeting_slots(starts_at,ends_at,is_demo,note)
select (d.day::date+t.hour) at time zone 'Asia/Kolkata',((d.day::date+t.hour) at time zone 'Asia/Kolkata')+interval '30 minutes',true,'Demo option; Mayuri Pathak must confirm'
from generate_series((now() at time zone 'Asia/Kolkata')::date+1,(now() at time zone 'Asia/Kolkata')::date+3,interval '1 day') d(day)
cross join (values(time '11:00'),(time '15:00')) t(hour)
on conflict do nothing;

create or replace function public.agent_receive(p_event jsonb) returns void language plpgsql security definer set search_path=public as $$
declare c public.agent_conversations; v_type text:=p_event->>'type'; v_id text:=p_event->>'id'; v_phone text:=p_event->>'phone'; v_time timestamptz; v_count integer;
begin
 insert into public.agent_events(event_id) values(v_id) on conflict do nothing;
 get diagnostics v_count = row_count;
 if v_count=0 then return; end if;
 if v_type='call' then
   insert into public.agent_calls(call_id,phone,accepted,ended_at,reason)
   values(p_event->>'call_id',v_phone,p_event->>'state'='CallAccept',case when p_event->>'state'='CallTerminate' then now() end,coalesce(p_event->>'reason',''))
   on conflict(call_id) do update set phone=coalesce(excluded.phone,agent_calls.phone),accepted=agent_calls.accepted or excluded.accepted,ended_at=coalesce(excluded.ended_at,agent_calls.ended_at),reason=case when excluded.reason<>'' then excluded.reason else agent_calls.reason end;
   return;
 end if;
 if v_type not in ('message','outbound_echo') then return; end if;
 if v_phone !~ '^[1-9][0-9]{7,14}$' then raise exception 'Invalid phone'; end if;
 -- Our stable outbound IDs distinguish agent echoes from a person typing in WhatsApp.
 if v_type='outbound_echo' and exists(select 1 from public.agent_outbox where provider_id=p_event->>'provider_id') then return; end if;
 insert into public.agent_conversations(phone) values(v_phone) on conflict(phone) do nothing;
 select * into strict c from public.agent_conversations where phone=v_phone for update;
 if v_type='message' and c.name='' and length(trim(coalesce(p_event->>'name','')))>0 then update public.agent_conversations set name=left(trim(p_event->>'name'),120) where id=c.id; end if;
 if v_type='outbound_echo' then
   update public.agent_conversations set mode='human',pending_date=null,revision=revision+1 where id=c.id;
   update public.agent_outbox set state='cancelled' where conversation_id=c.id and state='queued';
   insert into public.agent_outbox(conversation_id,dedupe_key,provider_id,kind,body,revision,state,sent_at) values(c.id,'echo:'||v_id,p_event->>'provider_id','manual',p_event->>'text',c.revision+1,'sent',now());
   return;
 end if;
 v_time:=coalesce((p_event->>'occurred_at')::timestamptz,now());
 if v_time>now()+interval '5 minutes' then raise exception 'Future message timestamp'; end if;
 insert into public.agent_messages(conversation_id,provider_id,body,occurred_at) values(c.id,p_event->>'provider_id',p_event->>'text',v_time);
 update public.agent_conversations set last_inbound_at=greatest(last_inbound_at,v_time),revision=revision+1 where id=c.id;
 update public.agent_outbox set state='cancelled' where conversation_id=c.id and state='queued' and kind<>'manual';
 -- STOP takes effect at ingestion, even with automation paused or the worker offline.
 if coalesce((p_event->>'stop')::boolean,false) or lower(trim(p_event->>'text')) ~ '^(stop|unsubscribe|opt out|remove me|do not contact|don''t contact|stop messaging|stop messages)[.![:space:]]*$' then
   update public.agent_conversations set opted_out=true,consent=false,pending_date=null where id=c.id;
   update public.agent_outbox set state='cancelled' where conversation_id=c.id and state='queued';
 end if;
end; $$;

create or replace function public.agent_apply_reply(p_message uuid,p_revision integer,p_action jsonb) returns boolean language plpgsql security definer set search_path=public as $$
declare c public.agent_conversations; m public.agent_messages; v_kind text:=p_action->>'kind'; v_date date; v_count integer; v_request jsonb; v_details jsonb;
begin
 select * into strict m from public.agent_messages where id=p_message;
 select * into strict c from public.agent_conversations where id=m.conversation_id for update;
 select * into strict m from public.agent_messages where id=p_message for update;
 if m.handled or c.revision<>p_revision or exists(select 1 from public.agent_messages newer where newer.conversation_id=c.id and not newer.handled and newer.occurred_at>m.occurred_at) then return false; end if;
 update public.agent_messages set handled=true where conversation_id=c.id and not handled and occurred_at<=m.occurred_at;
 if c.mode='human' or c.opted_out or not (select enabled from public.agent_settings where id) or m.occurred_at<now()-interval '23 hours' then return true; end if;
 if not c.consent and c.inquiry_id is null and not (select reply_to_new_contacts from public.agent_settings where id) then return true; end if;
 if p_action ? 'context' and jsonb_typeof(p_action->'context')='object' then
   update public.agent_conversations set context=context||(p_action->'context') where id=c.id;
 end if;
 if v_kind='request' then
   v_request:=p_action->'request';
   if v_request->>'kind' not in ('quotation','meeting','callback','service','order','general') or v_request->>'status' not in ('collecting','pending') then raise exception 'Invalid request'; end if;
   v_details:=coalesce(v_request->'details','{}'::jsonb)||jsonb_build_object('latest_message',m.body,'latest_at',m.occurred_at,'messages',jsonb_build_array(coalesce(v_request->'details'->>'customer_message',m.body)));
   insert into public.agent_requests(conversation_id,message_id,kind,status,summary,details,preferred_date,preferred_time)
   values(c.id,m.id,v_request->>'kind',v_request->>'status',v_request->>'summary',v_details,(v_request->>'preferred_date')::date,v_request->>'preferred_time')
   on conflict(conversation_id,kind) where status in ('collecting','pending') do update set
    status=case when agent_requests.status='pending' then 'pending' else excluded.status end,
    details=agent_requests.details||excluded.details||jsonb_build_object('messages',coalesce(agent_requests.details->'messages','[]'::jsonb)||(excluded.details->'messages')),
    preferred_date=coalesce(excluded.preferred_date,agent_requests.preferred_date),
    preferred_time=coalesce(excluded.preferred_time,agent_requests.preferred_time),updated_at=now();
   if coalesce(length(p_action->>'task'),0)>0 then
    insert into public.agent_tasks(conversation_id,title) select c.id,p_action->>'task'
    where not exists(select 1 from public.agent_tasks where conversation_id=c.id and title=p_action->>'task' and not done);
   end if;
 elsif v_kind='schedule_proposal' then
   v_date:=(p_action->>'date')::date;
   if v_date<=(now() at time zone 'Asia/Kolkata')::date or v_date>(now() at time zone 'Asia/Kolkata')::date+365 then raise exception 'Invalid date'; end if;
   update public.agent_conversations set pending_date=v_date where id=c.id;
 elsif v_kind='schedule_confirm' then
   if c.pending_date is null or c.pending_date::text<>p_action->>'date' or c.pending_date<=(now() at time zone 'Asia/Kolkata')::date then raise exception 'Date confirmation expired'; end if;
   update public.inquiries set follow_up=c.pending_date where id=c.inquiry_id and status not in ('Converted','Not interested');
   get diagnostics v_count = row_count;
   if v_count=0 then
     p_action:=jsonb_build_object('kind','handoff','task','Review follow-up date: inquiry changed','text','I’ll ask Mayuri to confirm the next step with you.');
     update public.agent_conversations set mode='human' where id=c.id;
     insert into public.agent_tasks(conversation_id,title) values(c.id,'Review follow-up date: inquiry changed');
   end if;
   update public.agent_conversations set pending_date=null where id=c.id;
 elsif v_kind='not_interested' then
   update public.inquiries set status='Not interested',follow_up=null,amount=0 where id=c.inquiry_id and status<>'Converted';
   update public.agent_conversations set consent=false,pending_date=null,mode='human' where id=c.id;
 elsif v_kind='handoff' then
   update public.agent_conversations set mode='human',pending_date=null where id=c.id;
   insert into public.agent_tasks(conversation_id,title) values(c.id,p_action->>'task');
 end if;
 select * into strict c from public.agent_conversations where id=c.id;
 if length(coalesce(p_action->>'text',''))>0 then
   insert into public.agent_outbox(conversation_id,dedupe_key,kind,body,revision) values(c.id,'reply:'||m.id,'reply',p_action->>'text',c.revision) on conflict do nothing;
 end if;
 return true;
end; $$;

create or replace function public.agent_claim(p_now timestamptz default now()) returns setof public.agent_outbox language plpgsql security definer set search_path=public as $$
declare j public.agent_outbox; c public.agent_conversations; s public.agent_settings;
begin
 -- A process crash or network timeout must never silently resend a possibly delivered message.
 update public.agent_outbox set state='uncertain',error='Worker interrupted during send. Check WhatsApp before sending again.' where state='sending' and run_at<p_now-interval '2 minutes';
 select * into s from public.agent_settings where id;
 for j in select * from public.agent_outbox where state='queued' and run_at<=p_now order by run_at for update skip locked limit 20 loop
   select * into c from public.agent_conversations where id=j.conversation_id for update;
   if c.opted_out or c.revision<>j.revision
      or (j.kind='reply' and not c.consent and c.inquiry_id is null and not s.reply_to_new_contacts)
      or (j.kind='followup' and (not c.consent or c.mode<>'agent' or not exists(select 1 from public.inquiries i where i.id=c.inquiry_id and i.follow_up=j.follow_up and i.status not in ('Converted','Not interested') and public.agent_normalize_phone(i.phone)=c.phone)))
      or (j.kind='missed_call' and (not c.consent or c.mode<>'agent' or not s.missed_calls_enabled or exists(select 1 from public.agent_calls a where 'missed:'||a.call_id=j.dedupe_key and a.accepted))) then
     update public.agent_outbox set state='cancelled' where id=j.id;
   elsif j.kind<>'manual' and not s.enabled then continue;
   elsif j.kind='followup' and (j.follow_up<>(p_now at time zone 'Asia/Kolkata')::date or (p_now at time zone 'Asia/Kolkata')::time>='18:00') then
     update public.agent_outbox set state='cancelled' where id=j.id;
   else
     update public.agent_outbox set state='sending',run_at=p_now where id=j.id returning * into j;
     return next j;
     return; -- One at a time; never hold a batch while making network calls.
   end if;
 end loop;
end; $$;

-- Replacements retain existing grants; explicitly retain the worker-only boundary.
revoke all on function public.agent_receive(jsonb),public.agent_apply_reply(uuid,integer,jsonb),public.agent_claim(timestamptz) from public,anon,authenticated;
grant execute on function public.agent_receive(jsonb),public.agent_apply_reply(uuid,integer,jsonb),public.agent_claim(timestamptz) to service_role;
commit;
