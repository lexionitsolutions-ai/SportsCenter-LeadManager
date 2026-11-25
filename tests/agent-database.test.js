import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decideReply} from '../server/agent-domain.js';
import {PGlite} from '@electric-sql/pglite';

test('agent migration enforces permissions, durable deduplication, scheduling and takeover',async t=>{
 const db=new PGlite();
 const query=async(sql,args=[]) => (await db.query(sql,args)).rows;
 const scalar=async(sql,args=[]) => Object.values((await query(sql,args))[0])[0];
 try{
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
   create schema auth; create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema public,auth to authenticated,service_role,anon;
   grant execute on function auth.uid() to authenticated,service_role;`);
  await db.exec(await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/quotations.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/whatsapp-agent.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261124132142_expanded_whatsapp_assistant.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261124134237_warm_assistant_summaries.sql',import.meta.url),'utf8'));
  await db.exec('set role service_role');
  assert.equal((await query('select name,category,dimensions,specifications from machines limit 1')).length,0);
  await db.exec('reset role');
  const admin='00000000-0000-0000-0000-000000000001',tech='00000000-0000-0000-0000-000000000002';
  await query('insert into auth.users values($1),($2)',[admin,tech]);
  await query("insert into profiles values($1,'Mayuri','admin'),($2,'Technician','technician')",[admin,tech]);
  const day=await scalar("select (now() at time zone 'Asia/Kolkata')::date::text");
  const businessTime=day+'T05:00:00Z'; // 10:30 India, independent of the test host’s clock.
  const i=await scalar("insert into inquiries(name,phone,reason,follow_up) values('Rahul','9876543210','Gym machinery',$1) returning id",[day]);
  await query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  await db.exec('set role authenticated');
  const c=await scalar("select agent_enroll($1,'Agreed during inquiry today')",[i]);
  await t.test('administrators use controlled RPCs; technicians cannot read or enrol',async()=>{
   assert.equal(await scalar('select count(*)::integer from agent_conversations'),1);
   await assert.rejects(query("insert into agent_outbox(conversation_id,dedupe_key,kind,body,revision) values($1,'spoof','manual','hi',0)",[c]),/permission denied/);
   await assert.rejects(query("select agent_receive('{}')"),/permission denied/);
   await assert.rejects(query('update agent_settings set sending_enabled=true'),/permission denied/);
   await query("select set_config('request.jwt.claim.sub',$1,false)",[tech]);
   assert.equal(await scalar('select count(*)::integer from agent_conversations'),0);
   await assert.rejects(query("select agent_enroll($1,'No authorization')",[i]),/Administrator required/);
   await query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  });
  await db.exec('reset role');
  await t.test('follow-ups are opt-in, date-specific, once per date and within business hours',async()=>{
   await query('select agent_schedule($1)',[businessTime]);assert.equal(await scalar('select count(*)::integer from agent_outbox'),0);
   await query('update agent_settings set enabled=true');
   await query('select agent_schedule($1)',[day+'T02:00:00Z']);assert.equal(await scalar('select count(*)::integer from agent_outbox'),0);
   await query('select agent_schedule($1)',[businessTime]);await query('select agent_schedule($1)',[businessTime]);
   assert.equal(await scalar('select count(*)::integer from agent_outbox'),1);
   await query("update agent_outbox set run_at=$1",[businessTime]);
   await query("update inquiries set follow_up=follow_up+1 where id=$1",[i]);
   assert.equal((await query('select * from agent_claim($1)',[businessTime])).length,0);
   assert.equal(await scalar('select state from agent_outbox'),'cancelled');
   await query('update inquiries set follow_up=$1 where id=$2',[day,i]);
  });
  const receive=async(id,text,extra={})=>query('select agent_receive($1)',[{id:'message:'+id,provider_id:id,type:'message',phone:'919876543210',text,...extra}]);
  await t.test('duplicate webhooks are durable and a reply invalidates queued automation',async()=>{
   await receive('A','Contact me tomorrow');await receive('A','Contact me tomorrow');
   assert.equal(await scalar('select count(*)::integer from agent_messages'),1);
   const rev=await scalar('select revision from agent_conversations where id=$1',[c]);
   const m=await scalar("select id from agent_messages where provider_id='A'");
   const date=await scalar("select ((now() at time zone 'Asia/Kolkata')::date+1)::text");
   const action={kind:'schedule_proposal',date,text:'Please confirm '+date};
   assert.equal(await scalar('select agent_apply_reply($1,$2,$3)',[m,rev,action]),true);
   assert.equal(await scalar('select agent_apply_reply($1,$2,$3)',[m,rev,action]),false);
   assert.equal(await scalar("select count(*)::integer from agent_outbox where kind='reply'"),1);
   assert.equal(await scalar('select pending_date::text from agent_conversations where id=$1',[c]),date);
   await receive('B','yes');
   assert.equal(await scalar("select count(*)::integer from agent_outbox where kind='reply' and state='queued'"),0);
   const rev2=await scalar('select revision from agent_conversations where id=$1',[c]),m2=await scalar("select id from agent_messages where provider_id='B'");
   await scalar('select agent_apply_reply($1,$2,$3)',[m2,rev2,{kind:'schedule_confirm',date,text:'Confirmed '+date}]);
   assert.equal(await scalar('select follow_up::text from inquiries where id=$1',[i]),date);
  });
  await t.test('takeover cancels automation and ordinary outbound echoes pause the agent',async()=>{
   await query('select agent_control($1,$2)',[c,'human']);
   assert.equal(await scalar("select count(*)::integer from agent_outbox where state='queued'"),0);
   await query('select agent_control($1,$2)',[c,'agent']);
   await query('select agent_receive($1)',[{id:'message:H',provider_id:'H',type:'outbound_echo',phone:'919876543210',text:'Mayuri here'}]);
   assert.equal(await scalar('select mode from agent_conversations where id=$1',[c]),'human');
  });
  await t.test('worker claims a send once and interrupted sends become uncertain, never auto-retried',async()=>{
   await query('select agent_send_manual($1,$2)',[c,'Hello from Mayuri']);
   const jobs=await query('select * from agent_claim()');assert.equal(jobs.length,1);
   assert.equal((await query('select * from agent_claim()')).length,0);
   await query("update agent_outbox set run_at=now()-interval '3 minutes' where state='sending'");
   await query('select * from agent_claim()');
   assert.equal(await scalar("select state from agent_outbox where id=$1",[jobs[0].id]),'uncertain');
  });
  await t.test('answered calls are excluded and verified missed calls respect consent and opt-out',async()=>{
   await query('select agent_control($1,$2)',[c,'agent']);
   await query('update agent_settings set missed_calls_enabled=true');
   const call=async(id,state)=>query('select agent_receive($1)',[{id:state+id,type:'call',call_id:id,phone:'919876543210',state,reason:state==='CallTerminate'?'timeout':''}]);
   await call('answered','CallTerminate');await call('answered','CallAccept');
   await call('missed','CallTerminate');
   await query("select agent_schedule(now()+interval '45 seconds')");
   assert.equal(await scalar("select count(*)::integer from agent_outbox where kind='missed_call'"),1);
   await receive('STOP','Please stop contacting me',{stop:true});
   assert.equal(await scalar('select opted_out from agent_conversations where id=$1',[c]),true);
   assert.equal((await query('select * from agent_claim()')).length,0);
   await assert.rejects(query('select agent_send_manual($1,$2)',[c,'Unwanted']),/opted out/);
   await assert.rejects(query("select agent_enroll($1,'Attempted re-enrolment')",[i]),/opted out/);
  });
  await t.test('editing a customer number unlinks the old conversation and cancels its queued messages',async()=>{
   const i2=await scalar("insert into inquiries(name,phone,reason,follow_up) values('Priya','9823456781','Home gym setup',$1) returning id",[day]);
   const c2=await scalar("select agent_enroll($1,'Customer permission recorded today')",[i2]);
   await query('select agent_send_manual($1,$2)',[c2,'Pending reply']);
   await query("update agent_conversations set pending_date=current_date+2 where id=$1",[c2]);
   await query("update inquiries set phone='9890123456' where id=$1",[i2]);
   const row=(await query('select inquiry_id,consent,pending_date from agent_conversations where id=$1',[c2]))[0];
   assert.deepEqual(row,{inquiry_id:null,consent:false,pending_date:null});
   assert.equal(await scalar('select state from agent_outbox where conversation_id=$1',[c2]),'cancelled');
  });
  await t.test('new contacts collect structured requests across turns without receiving scheduled follow-up consent',async()=>{
   const incoming=async(id,text)=>{await query('select agent_receive($1)',[{id:'message:'+id,provider_id:id,type:'message',phone:'919898989898',name:'New customer',text}]);return (await query("select m.id,c.id as conversation,c.revision from agent_messages m join agent_conversations c on c.id=m.conversation_id where m.provider_id=$1",[id]))[0];};
   const first=await incoming('new-quote','Need quotation');
   const action={kind:'request',text:'Please share equipment names and quantities',context:{flow:'quotation'},task:'Machinery quotation',request:{kind:'quotation',status:'collecting',summary:'Machinery quotation',details:{customer_message:'Need quotation'}}};
   await scalar('select agent_apply_reply($1,$2,$3)',[first.id,first.revision,action]);
   const con=(await query('select name,mode,consent,context from agent_conversations where id=$1',[first.conversation]))[0];
   assert.deepEqual(con,{name:'New customer',mode:'agent',consent:false,context:{flow:'quotation'}});
   const second=await incoming('new-list','2 lat pulldowns, 1 leg press, Pune');
   const update={...action,text:'Saved for Mayuri Pathak',request:{...action.request,status:'pending',details:{customer_message:'2 lat pulldowns, 1 leg press, Pune'}}};
   assert.equal(await scalar('select agent_apply_reply($1,$2,$3)',[second.id,second.revision,update]),true);
   assert.equal(await scalar('select agent_apply_reply($1,$2,$3)',[second.id,second.revision,update]),false);
   const requests=await query('select * from agent_requests where conversation_id=$1',[first.conversation]);assert.equal(requests.length,1);assert.equal(requests[0].status,'pending');assert.equal(requests[0].details.messages.length,2);assert.match(requests[0].details.messages[1],/leg press/);
   assert.equal(await scalar('select count(*)::integer from agent_tasks where conversation_id=$1',[first.conversation]),1);
   await query('select agent_schedule($1)',[businessTime]);assert.equal(await scalar("select count(*)::integer from agent_outbox where conversation_id=$1 and kind='followup'",[first.conversation]),0);
   await query('update agent_settings set reply_to_new_contacts=false');
   const third=await incoming('new-disabled','Hello again');await scalar('select agent_apply_reply($1,$2,$3)',[third.id,third.revision,{kind:'reply',text:'Should not send'}]);
   assert.equal(await scalar("select count(*)::integer from agent_outbox where conversation_id=$1 and state='queued'",[first.conversation]),0);
   await query('update agent_settings set reply_to_new_contacts=true');
  });
  await t.test('meeting requests are pending records, demo slots remain tentative, and technicians cannot read them',async()=>{
   await query('select agent_receive($1)',[{id:'message:meet',provider_id:'meet',type:'message',phone:'919898989898',text:'Meet tomorrow 3pm'}]);
   const row=(await query("select m.id,c.id as conversation,c.revision from agent_messages m join agent_conversations c on c.id=m.conversation_id where provider_id='meet'"))[0];
   const date=await scalar("select ((now() at time zone 'Asia/Kolkata')::date+1)::text");
   await scalar('select agent_apply_reply($1,$2,$3)',[row.id,row.revision,{kind:'request',text:'Mayuri will confirm',context:{flow:null},task:'Meeting with Mayuri Pathak',request:{kind:'meeting',status:'pending',summary:'Meeting with Mayuri Pathak',preferred_date:date,preferred_time:'15:00',details:{demo_option:true}}}]);
   assert.equal(await scalar("select status from agent_requests where kind='meeting'"),'pending');assert.equal(await scalar('select count(*)::integer from agent_meeting_slots where is_available and is_demo'),6);
   await query("select set_config('request.jwt.claim.sub',$1,false)",[tech]);await db.exec('set role authenticated');assert.equal(await scalar('select count(*)::integer from agent_requests'),0);assert.equal(await scalar('select count(*)::integer from agent_meeting_slots'),0);await assert.rejects(query("insert into agent_requests(conversation_id,message_id,kind,summary) values($1,$2,'general','spoof')",[row.conversation,row.id]),/permission denied/);await db.exec('reset role');await query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  });
  await t.test('batched incoming questions each save a request and update Mayuri summaries without duplicate tasks',async()=>{
   const phone='919090909090';
   const texts=['I need a quotation','2 lat pulldowns, Pune','Can I meet Mayuri tomorrow at 3pm?'];
   for(let n=0;n<texts.length;n++)await query('select agent_receive($1)',[{id:'message:batch'+n,provider_id:'batch'+n,type:'message',phone,text:texts[n],occurred_at:new Date(Date.now()+n*1000).toISOString()}]);
   const c=(await query('select * from agent_conversations where phone=$1',[phone]))[0],m=await scalar("select id from agent_messages where provider_id='batch2'");
   const action=decideReply({text:texts.join('\n'),messages:texts,history:texts,conversation:c});
   assert.equal(await scalar('select agent_apply_reply($1,$2,$3)',[m,c.revision,action]),true);
   const records=await query('select kind,details from agent_requests where conversation_id=$1 order by kind',[c.id]);assert.equal(records.length,2);assert.match(records.find(r=>r.kind==='quotation').details.summary,/lat pulldowns/);
   const tasks=await query('select assigned_to,summary,next_action from agent_tasks where conversation_id=$1',[c.id]);assert.equal(tasks.length,2);assert.ok(tasks.every(t=>t.assigned_to==='Mayuri Pathak'&&t.summary&&t.next_action));
   await db.exec('set role authenticated');await assert.rejects(query("update agent_tasks set summary='tampered'"),/permission denied/);await db.exec('reset role');
  });
  await t.test('public signup cannot provision staff and authorized Auth creation atomically creates a profile',async()=>{
   await db.exec("alter table auth.users add column raw_app_meta_data jsonb default '{}'::jsonb");
   await db.exec(await readFile(new URL('../supabase/staff-accounts.sql',import.meta.url),'utf8'));
   const staffId='00000000-0000-0000-0000-000000000003';
   await query('insert into auth.users(id) values($1)',[staffId]);
   assert.equal(await scalar('select count(*)::integer from profiles where id=$1',[staffId]),0);
   const metadata={sports_center_staff:true,sports_center_role:'technician',sports_center_name:'New Technician',sports_center_phone:'+919876543210'};
   await query('update auth.users set raw_app_meta_data=$2 where id=$1',[staffId,metadata]);
   assert.deepEqual((await query('select name,role,phone from profiles where id=$1',[staffId]))[0],{name:'New Technician',role:'technician',phone:'+919876543210'});
   await assert.rejects(query('insert into auth.users(id,raw_app_meta_data) values($1,$2)',['00000000-0000-0000-0000-000000000004',metadata]),/duplicate key/);
   assert.equal(await scalar("select count(*)::integer from auth.users where id='00000000-0000-0000-0000-000000000004'"),0);
  });
 }finally{await db.close();}
});
