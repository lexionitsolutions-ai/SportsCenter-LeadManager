import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {decideReply} from '../server/agent-domain.js';
import {isEnquiryRequirement,whatsappEnquiryCategory} from '../shared/whatsapp-enquiry.js';

test('WhatsApp enquiry classification includes setup, equipment, turf and AMC, excluding greetings and order tracking',()=>{
 for(const [text,reason,other] of [['Gym setup','Professional gym setup',''],['Home gym setup','Home gym setup',''],['School sports equipment','School equipment',''],['Sports equipment','Sports equipment',''],['Sports turf','Other','Sports Turf'],['AMC plan for my gym','Other','AMC for machinery / gyms']]){
  const {request}=decideReply({text});assert.equal(isEnquiryRequirement(request),true);
  assert.deepEqual(whatsappEnquiryCategory(request),{reason,other_reason:other});
 }
 assert.equal(isEnquiryRequirement(decideReply({text:'Hi'}).request),false);
 assert.equal(isEnquiryRequirement(decideReply({text:'Where is my order?'}).request),false);
});

test('requirements are saved once, enriched across messages and linked without consent or changes to closed/staff-managed leads',async()=>{
 const db=new PGlite(),q=async(sql,args=[]) => (await db.query(sql,args)).rows,val=async(sql,args=[])=>Object.values((await q(sql,args))[0])[0];
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb default '{}'::jsonb);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema public,auth to authenticated,service_role,anon;grant execute on function auth.uid() to authenticated,service_role;`);
  for(const file of ['schema.sql','quotations.sql','whatsapp-agent.sql','staff-accounts.sql','migrations/20261124132142_expanded_whatsapp_assistant.sql','migrations/20261124134237_warm_assistant_summaries.sql','migrations/20261124172214_service_visit_receipts.sql','migrations/20261124180240_sales_followup_history.sql','sales-service.sql','migrations/20261129104118_whatsapp_service_booking.sql','migrations/20261129105501_whatsapp_enquiry_capture.sql'])await db.exec(await readFile(new URL('../supabase/'+file,import.meta.url),'utf8'));
  await db.exec('update agent_settings set enabled=true,reply_to_new_contacts=true');
  let seq=0;
  async function receive(text,phone='919876543210'){
   await db.exec('set role service_role');
   const id='capture-'+(++seq),event={id,type:'message',provider_id:id,phone,text,occurred_at:new Date(Date.now()+seq*1000).toISOString()};
   await val('select agent_receive($1)',[event]);
   const c=(await q('select * from agent_conversations where phone=$1',[phone]))[0],m=(await q('select * from agent_messages where provider_id=$1',[id]))[0];
   const action=decideReply({text,conversation:c});
   assert.equal(await val('select agent_apply_reply($1,$2,$3)',[m.id,c.revision,action]),true);
   await db.exec('reset role');return {event,c,m,action};
  }
  await receive('helllo');assert.equal(await val('select count(*) from inquiries'),0);
  await receive('I need a professional gym setup');
  const first=(await q('select * from inquiries'))[0];assert.equal(first.reason,'Professional gym setup');assert.equal(first.source,'whatsapp');assert.equal(first.status,'New');
  const last=await receive('My name is Vikas; 2 treadmills, 1 leg press, Kolhapur, budget 5 lakh');
  const enriched=(await q('select * from inquiries'))[0];assert.equal(enriched.name,'Vikas');assert.match(enriched.requirements,/2 treadmills/);assert.match(enriched.requirements,/5 lakh/);
  assert.equal(await val('select count(*) from inquiries'),1);
  assert.equal(await val('select count(*) from agent_requests where inquiry_id=$1',[first.id]),1);
  assert.equal(await val('select consent from agent_conversations'),false);assert.equal(await val('select inquiry_id from agent_conversations'),null);
  await db.exec('set role service_role');await val('select agent_receive($1)',[last.event]);
  assert.equal(await val('select agent_apply_reply($1,$2,$3)',[last.m.id,last.c.revision,last.action]),false);
  await val('select agent_schedule()',[]);assert.equal(await val("select count(*) from agent_outbox where kind='followup'"),0);
  await db.exec('reset role');assert.equal(await val('select count(*) from inquiries'),1);
  await receive('Call me at 3pm');assert.equal(await val('select count(*) from inquiries'),1);assert.match(await val('select requirements from inquiries'),/Call me at 3pm/);
  const previous=await val('select requirements from inquiries');
  await q("update inquiries set status='Converted',amount=1000,follow_up=null where id=$1",[first.id]);
  await receive('I need a quotation for more machines');
  assert.equal(await val('select count(*) from inquiries'),2);
  assert.equal(await val('select requirements from inquiries where id=$1',[first.id]),previous,'closed lead keeps historical requirements');
  assert.equal(await val('select amount from inquiries where id=$1',[first.id]),'1000.00');
  const manual=await val("insert into inquiries(name,phone,reason,status,follow_up,notes,next_action) values('Staff Customer','9999999999','Sports equipment','Interested',current_date+7,'Staff note - do not replace','Call next week') returning id");
  await receive('We need cricket bats and 12 footballs','919999999999');
  const existing=(await q('select * from inquiries where id=$1',[manual]))[0];
  assert.equal(existing.notes,'Staff note - do not replace');assert.equal(existing.name,'Staff Customer');assert.equal(existing.source,'manual');assert.equal(existing.status,'Interested');assert.equal(existing.next_action,'Call next week');assert.match(existing.requirements,/12 footballs/);
  assert.equal(await val("select count(*) from inquiries where phone in ('9999999999','919999999999')"),1);
  await receive('STOP','918888888888');await receive('I need a quotation','918888888888');
  assert.equal(await val("select count(*) from inquiries where phone='918888888888'"),0);
  for(const role of ['anon','authenticated','service_role'])assert.equal(await val("select has_function_privilege($1,'private.capture_whatsapp_enquiry()','execute')",[role]),false);
 }finally{await db.close();}
});
