-- The worker can read the catalog; privileged keys never enter the frontend.
begin;
grant select on public.machines to service_role;
alter table public.agent_settings add column worker_error text not null default '', add column worker_ok_at timestamptz;
alter table public.agent_tasks
 add column assigned_to text not null default 'Mayuri Pathak',
 add column summary text not null default '' check(length(summary)<=1800),
 add column next_action text not null default '' check(length(next_action)<=600),
 add column priority text not null default 'normal' check(priority in ('normal','high'));
create or replace function public.agent_apply_reply(p_message uuid,p_revision integer,p_action jsonb) returns boolean language plpgsql security definer set search_path=public as $$
declare c public.agent_conversations; m public.agent_messages; v_kind text:=p_action->>'kind'; v_date date; v_count integer; v_request jsonb; v_details jsonb; v_action jsonb;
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
 for v_action in select value from jsonb_array_elements(case when jsonb_typeof(p_action->'requests')='array' then p_action->'requests' when v_kind='request' then jsonb_build_array(p_action) else '[]'::jsonb end) loop
   v_request:=v_action->'request';
   if v_request->>'kind' not in ('quotation','meeting','callback','service','order','general') or v_request->>'status' not in ('collecting','pending') then raise exception 'Invalid request'; end if;
   v_details:=coalesce(v_request->'details','{}'::jsonb)||jsonb_build_object('latest_message',m.body,'latest_at',m.occurred_at,'messages',jsonb_build_array(coalesce(v_request->'details'->>'customer_message',m.body)));
   insert into public.agent_requests(conversation_id,message_id,kind,status,summary,details,preferred_date,preferred_time)
   values(c.id,m.id,v_request->>'kind',v_request->>'status',v_request->>'summary',v_details,(v_request->>'preferred_date')::date,v_request->>'preferred_time')
   on conflict(conversation_id,kind) where status in ('collecting','pending') do update set
    summary=excluded.summary,
    status=case when agent_requests.status='pending' then 'pending' else excluded.status end,
    details=agent_requests.details||excluded.details||jsonb_build_object('messages',coalesce(agent_requests.details->'messages','[]'::jsonb)||(excluded.details->'messages')),
    preferred_date=coalesce(excluded.preferred_date,agent_requests.preferred_date),
    preferred_time=coalesce(excluded.preferred_time,agent_requests.preferred_time),updated_at=now();
   if coalesce(length(v_action->>'task'),0)>0 then
    update public.agent_tasks set summary=left(coalesce(v_action->'handoff'->>'summary',''),1800),next_action=left(coalesce(v_action->'handoff'->>'next_action',''),600),priority=case when v_action->'handoff'->>'priority'='high' then 'high' else 'normal' end where conversation_id=c.id and title=v_action->>'task' and not done;
    insert into public.agent_tasks(conversation_id,title,summary,next_action,priority) select c.id,v_action->>'task',left(coalesce(v_action->'handoff'->>'summary',''),1800),left(coalesce(v_action->'handoff'->>'next_action',''),600),case when v_action->'handoff'->>'priority'='high' then 'high' else 'normal' end
    where not exists(select 1 from public.agent_tasks where conversation_id=c.id and title=v_action->>'task' and not done);
   end if;
 end loop;
 if v_kind='request' then
   null;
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
   insert into public.agent_tasks(conversation_id,title,summary,next_action,priority) values(c.id,p_action->>'task',left(coalesce(p_action->'handoff'->>'summary',m.body),1800),left(coalesce(p_action->'handoff'->>'next_action','Review this request and contact the customer.'),600),case when p_action->'handoff'->>'priority'='high' then 'high' else 'normal' end);
 end if;
 select * into strict c from public.agent_conversations where id=c.id;
 if length(coalesce(p_action->>'text',''))>0 then
   insert into public.agent_outbox(conversation_id,dedupe_key,kind,body,revision) values(c.id,'reply:'||m.id,'reply',p_action->>'text',c.revision) on conflict do nothing;
 end if;
 return true;
end; $$;

revoke all on function public.agent_apply_reply(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.agent_apply_reply(uuid,integer,jsonb) to service_role;
commit;
