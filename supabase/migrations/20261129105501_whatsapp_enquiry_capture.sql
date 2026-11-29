-- Save genuine inbound requirements in the existing sales enquiry register.
begin;
alter table public.inquiries
 add column source text not null default 'manual' check(source in ('manual','whatsapp')),
 add column requirements text not null default '',
 add column whatsapp_conversation_id uuid references public.agent_conversations(id);
alter table public.agent_requests add column inquiry_id uuid references public.inquiries(id);
create unique index inquiries_whatsapp_open on public.inquiries(whatsapp_conversation_id)
 where whatsapp_conversation_id is not null and status not in ('Converted','Not interested');
create index agent_requests_inquiry on public.agent_requests(inquiry_id) where inquiry_id is not null;

create function private.capture_whatsapp_enquiry() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.agent_conversations;i public.inquiries;msg text;category text;other text:='';evidence text;requirements_text text;display_name text;name_match text[];matches integer;
begin
 if new.kind not in ('quotation','service','general','meeting','callback') then return new;end if;
 msg:=trim(coalesce(new.details->>'customer_message',''));
 if msg='' or msg ~* '^(hi+|high|hel+o+|hey|ok|okay|thanks|thank you|[1-5])[!.[:space:]]*$' then return new;end if;
 select * into strict c from public.agent_conversations where id=new.conversation_id for update;
 if c.opted_out then return new;end if;
 -- Prefer an explicit existing link, then this chat's open enquiry. Closed sales
 -- retain their recorded details; later requirements create a fresh enquiry.
 select * into i from public.inquiries where id=new.inquiry_id
  and status not in ('Converted','Not interested') and public.agent_normalize_phone(phone)=c.phone;
 if i.id is null then
  select * into i from public.inquiries where whatsapp_conversation_id=c.id and status not in ('Converted','Not interested') limit 1;
 end if;
 if i.id is null then
  select * into i from public.inquiries where id=c.inquiry_id and status not in ('Converted','Not interested') and public.agent_normalize_phone(phone)=c.phone;
 end if;
 if i.id is null then
  select count(*) into matches from public.inquiries where public.agent_normalize_phone(phone)=c.phone and status not in ('Converted','Not interested') and (whatsapp_conversation_id is null or whatsapp_conversation_id=c.id);
  if matches=1 then
   select * into i from public.inquiries where public.agent_normalize_phone(phone)=c.phone and status not in ('Converted','Not interested') and (whatsapp_conversation_id is null or whatsapp_conversation_id=c.id) limit 1;
  end if;
 end if;
 evidence:=lower(coalesce(new.details->'messages','[]'::jsonb)::text||' '||msg);
 category:=case
  when new.details->>'request_type'='sports_turf' then 'Other'
  when new.kind='service' then 'Other'
  when position('home gym' in evidence)>0 then 'Home gym setup'
  when position('school' in evidence)>0 or position('college' in evidence)>0 then 'School equipment'
  when position('sports equipment' in evidence)>0 or position('cricket' in evidence)>0 or position('badminton' in evidence)>0 then 'Sports equipment'
  when position('gym setup' in evidence)>0 or position('commercial gym' in evidence)>0 or position('professional gym' in evidence)>0 then 'Professional gym setup'
  when new.kind='quotation' then 'Gym machinery' else 'Other' end;
 other:=case when category<>'Other' then '' when new.details->>'request_type'='sports_turf' then 'Sports Turf'
  when new.kind='service' and new.details->>'request_type'='repair' then 'Machinery service / repair'
  when new.kind='service' then 'AMC for machinery / gyms' when new.kind='meeting' then 'Meeting request'
  when new.kind='callback' then 'Callback request' else 'Sports-related query' end;
 name_match:=regexp_match(msg,'(?:^|[\n;])\s*(?:my name is|contact name:|name:)\s*([^\n;,]+)','i');
 display_name:=left(coalesce(nullif(trim(new.details->>'contact_name'),''),nullif(trim(name_match[1]),''),nullif(trim(c.name),''),nullif(trim(new.details->>'gym_name'),''),'WhatsApp customer +'||c.phone),120);
 if i.id is null then
  insert into public.inquiries(name,phone,reason,other_reason,follow_up,status,amount,notes,next_action,source,whatsapp_conversation_id)
   values(display_name,c.phone,category,other,(now() at time zone 'Asia/Kolkata')::date,'New',0,'','Review WhatsApp requirements','whatsapp',c.id) returning * into i;
 end if;
 update public.agent_requests set inquiry_id=i.id where id=new.id and inquiry_id is distinct from i.id;
 select string_agg(section,E'\n\n' order by created_at,id) into requirements_text from (
  select r.id,r.created_at,r.summary||E'\n'||coalesce((
   select string_agg(value,E'\n' order by ordinality) from jsonb_array_elements_text(
    case when jsonb_typeof(r.details->'messages')='array' then r.details->'messages' else jsonb_build_array(r.details->>'customer_message') end
   ) with ordinality where trim(value)<>'' and trim(value)!~'^[1-5]$'
  ),'') as section from public.agent_requests r where r.inquiry_id=i.id
 ) sections;
 update public.inquiries set requirements=coalesce(requirements_text,''),whatsapp_conversation_id=c.id,
  name=case when source='whatsapp' and (name like 'WhatsApp customer +%' or name_match is not null or nullif(new.details->>'contact_name','') is not null) then display_name else name end
 where id=i.id;
 -- Do not set agent_conversations.inquiry_id or consent here. Saving a lead is
 -- independent of enrolling a customer for scheduled WhatsApp follow-ups.
 return new;
end $$;
revoke all on function private.capture_whatsapp_enquiry() from public,anon,authenticated,service_role;
create trigger capture_whatsapp_enquiry after insert or update of details,summary on public.agent_requests
 for each row execute function private.capture_whatsapp_enquiry();
notify pgrst, 'reload schema';
commit;
