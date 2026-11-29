import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {validateFollowupEntry,CALL_OUTCOMES} from '../src/followup-domain.js';
import {primaryForRole,homeForRole,toolsForRole} from '../src/navigation.js';
import {validateStaff} from '../shared/staff-domain.js';

test('sales follow-ups require outcomes, customer notes and a next date for open leads',()=>{
 const base={status:'Interested',call_outcome:'Connected',follow_up:'2026-11-25',notes:'Requested quotation',next_action:'Send quotation'};
 assert.equal(validateFollowupEntry(base,'2026-11-24').next_action,'Send quotation');
 for(const change of [{call_outcome:''},{notes:''},{follow_up:''},{follow_up:'2026-11-23'}])assert.throws(()=>validateFollowupEntry({...base,...change},'2026-11-24'));
 for(const call_outcome of CALL_OUTCOMES)assert.equal(validateFollowupEntry({...base,call_outcome},'2026-11-24').call_outcome,call_outcome);
 const closed=validateFollowupEntry({...base,status:'Not interested',follow_up:'',next_action:'Old action'},'2026-11-24');assert.equal(closed.follow_up,null);assert.equal(closed.next_action,'');
 assert.equal(homeForRole('salesperson'),'inquiries');assert.deepEqual(primaryForRole('salesperson'),['inquiries','sales']);assert.deepEqual(toolsForRole('salesperson'),['followups']);
 assert.equal(validateStaff({name:'Sales',phone:'9876543210',password:'Example123456',role:'salesperson'}).role,'salesperson');
});

test('salesperson follow-ups are atomic, idempotent, audited and restricted from service/admin data',async()=>{
 const db=new PGlite();const q=async(sql,args=[]) => (await db.query(sql,args)).rows;const value=async(sql,args=[])=>Object.values((await q(sql,args))[0])[0];
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb default '{}'::jsonb);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema public,auth to authenticated,service_role,anon;grant execute on function auth.uid() to authenticated,service_role;`);
  for(const file of ['schema.sql','quotations.sql','whatsapp-agent.sql','staff-accounts.sql','migrations/20261124132142_expanded_whatsapp_assistant.sql','migrations/20261124134237_warm_assistant_summaries.sql'])await db.exec(await readFile(new URL('../supabase/'+file,import.meta.url),'utf8'));
  const admin='00000000-0000-0000-0000-000000000001',sales='00000000-0000-0000-0000-000000000002',tech='00000000-0000-0000-0000-000000000003';
  await q('insert into auth.users(id) values($1),($2),($3)',[admin,sales,tech]);await q("insert into profiles(id,name,role) values($1,'Mayuri','admin'),($2,'Tech','technician')",[admin,tech]);
  const day=await value("select (now() at time zone 'Asia/Kolkata')::date::text"),id=await value("insert into inquiries(name,phone,reason,follow_up,notes) values('Lead','9876543210','Gym machinery',$1,'Original requirement') returning id",[day]);
  await db.exec(await readFile(new URL('../supabase/migrations/20261124180240_sales_followup_history.sql',import.meta.url),'utf8'));
  assert.equal(await value("select count(*)::int from followup_history where source='previous'"),1);
  await q('update auth.users set raw_app_meta_data=$2 where id=$1',[sales,{sports_center_staff:true,sports_center_role:'salesperson',sports_center_name:'Sales member',sports_center_phone:'+919876543210'}]);
  assert.equal(await value('select role from profiles where id=$1',[sales]),'salesperson');
  await q("select set_config('request.jwt.claim.sub',$1,false)",[sales]);await db.exec('set role authenticated');
  assert.equal(await value('select count(*)::int from inquiries'),1);
  assert.equal((await q("update inquiries set notes='bypass' where id=$1 returning id",[id])).length,0);
  assert.equal(await value('select count(*)::int from gyms'),0);assert.equal(await value('select count(*)::int from agent_conversations'),0);
  await assert.rejects(q("update profiles set role='admin' where id=$1",[sales]),/permission denied/);
  const entry={status:'Interested',call_outcome:'Connected',notes:'Customer requested a quotation',next_action:'Send quote',follow_up:day,amount:0},request='10000000-0000-0000-0000-000000000001';
  const call=(data,revision,token)=>q('select (public.record_followup($1,$2,$3,$4)).*',[id,data,revision,token]);
  const saved=(await call(entry,0,request))[0];assert.equal(saved.followup_revision,1);assert.equal(saved.status,'Interested');
  await call(entry,0,request);assert.equal(await value('select count(*)::int from followup_history'),2);
  const log=(await q("select * from followup_history where source='staff'"))[0];assert.equal(log.actor_id,sales);assert.equal(log.actor_name,'Sales member');assert.equal(log.next_action,'Send quote');
  await assert.rejects(call({...entry,follow_up:''},1,'10000000-0000-0000-0000-000000000002'),/today or a future/);
  await assert.rejects(call(entry,0,'10000000-0000-0000-0000-000000000002'),/lead changed/);
  assert.equal(await value('select count(*)::int from followup_history'),2);
  await call({...entry,status:'Not interested',notes:'Customer declined',follow_up:''},1,'10000000-0000-0000-0000-000000000002');
  assert.equal(await value('select follow_up from inquiries where id=$1',[id]),null);
  await call({...entry,call_outcome:'Call not received',notes:''},2,'10000000-0000-0000-0000-000000000003');
  assert.equal(await value('select followup_revision from inquiries where id=$1',[id]),3);
  await assert.rejects(q("delete from followup_history where inquiry_id=$1",[id]),/permission denied/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[tech]);assert.equal(await value('select count(*)::int from inquiries'),0);assert.equal(await value('select count(*)::int from followup_history'),0);
  await assert.rejects(call(entry,3,'10000000-0000-0000-0000-000000000004'),/Sales access/);
  await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
  await q('update inquiries set follow_up=follow_up+1 where id=$1',[id]);
  assert.equal(await value("select count(*)::int from followup_history where source='system'"),1);
  await db.exec('reset role;set role anon');await assert.rejects(call(entry,4,'10000000-0000-0000-0000-000000000004'),/permission denied/);
 }finally{await db.close();}
});
