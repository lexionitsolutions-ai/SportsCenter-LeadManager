import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {monthlyAmcVisits} from '../src/amc-domain.js';
import {visitReceiptPdf} from '../server/visit-receipt-pdf.js';
import {sendVisitReceipt,runVisitReceipts} from '../server/visit-receipts.js';

const snapshot={visit:{id:'test-visit',technician_name:'Ravi Kumar',visit_date:'2026-11-24',reason:'Machinery issue',issue:'Cable replacement',coverage:'Chargeable',charge:2500,notes:'Cable replaced and tested.',amc_renewal:null},gym:{name:'Zenith Fitness',contact:'Owner to be confirmed',phone:'8261917690',location:'Location to be confirmed'}};
test('AMC progress counts distinct active gyms, AMC visits only and current India calendar month',()=>{
 const gyms=[{id:'a',amc_renewal:'2026-12-01'},{id:'b',amc_renewal:'2026-11-24'},{id:'c',amc_renewal:'2026-11-23'},{id:'d',amc_renewal:null}];
 const visits=[{gym_id:'a',coverage:'AMC',visit_date:'2026-11-01'},{gym_id:'a',coverage:'AMC',visit_date:'2026-11-22'},{gym_id:'b',coverage:'AMC',visit_date:'2026-10-31'},{gym_id:'b',coverage:'Chargeable',visit_date:'2026-11-24'},{gym_id:'b',coverage:'AMC',visit_date:'2026-11-25'}];
 const result=monthlyAmcVisits(gyms,visits,'2026-11-24');
 assert.equal(result.length,2);assert.equal(result.filter(r=>r.visit).length,1);assert.equal(result[0].visit.visit_date,'2026-11-22');assert.equal(result[1].visit,null);
 assert.equal(monthlyAmcVisits(gyms,visits,'2026-12-01').filter(r=>r.visit).length,0);
});
test('service PDFs distinguish paid work and AMC coverage, including long notes across pages',()=>{
 const doc=visitReceiptPdf(snapshot),content=doc.internal.pages.flat().join('\n');
 for(const text of ['Zenith Fitness','Cable replacement','PAID SERVICE','INR 2,500.00','Ravi Kumar'])assert.ok(content.includes(text),text);
 assert.ok(!content.includes('Owner to be confirmed'));assert.ok(!content.includes('Location to be confirmed'));assert.ok(!content.includes('Not recorded'));
 const amc=visitReceiptPdf({...snapshot,visit:{...snapshot.visit,coverage:'AMC',charge:0,notes:'Long maintenance notes. '.repeat(600)}});
 assert.ok(amc.getNumberOfPages()>1);assert.ok(amc.internal.pages.flat().join('\n').includes('AMC COVERED'));
});
test('PDF transport sends a private attachment to the saved phone and preserves uncertain sends',async()=>{
 const job={snapshot,provider_id:'SCV123'};
 const sent=await sendVisitReceipt({evolutionUrl:'http://evolution:8080',evolutionToken:'test'},job,async(url,options)=>{
  assert.equal(url,'http://evolution:8080/send/media');assert.equal(options.body.get('number'),'918261917690');assert.equal(options.body.get('type'),'document');
  assert.equal(options.body.get('file').type,'application/pdf');assert.ok(options.body.get('file').size>1000);
  return {ok:true,json:async()=>({data:{Info:{ID:'SCV123'}}})};
 });assert.equal(sent.state,'sent');
 assert.equal((await sendVisitReceipt({},job,async()=>{throw Error('timeout');})).state,'uncertain');
 let called=false;await runVisitReceipts({db:{rpc:()=>{called=true;}},config:{sendsEnabled:false}});assert.equal(called,false);
});
test('visit and receipt insert atomically; RLS prevents forgery and cross-technician reads; claim is once only',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema public,auth to authenticated,service_role,anon;grant execute on function auth.uid() to authenticated,service_role;`);
  await db.exec(await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261124172214_service_visit_receipts.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261124173707_technician_receipt_send.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/service-gyms.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/service-gyms.sql',import.meta.url),'utf8'));
  assert.equal((await db.query('select * from gyms')).rows.length,5);
  const admin='00000000-0000-0000-0000-000000000001',tech='00000000-0000-0000-0000-000000000002',other='00000000-0000-0000-0000-000000000003';
  await db.query('insert into auth.users values($1),($2),($3)',[admin,tech,other]);
  await db.query("insert into profiles values($1,'Admin','admin'),($2,'Tech','technician'),($3,'Other','technician')",[admin,tech,other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[tech]);await db.exec('set role authenticated');
  await db.exec("insert into visits(gym_id,technician_name,reason,issue,visit_date,coverage,charge) select id,'Tech','Machinery issue','Cable fixed',current_date,'Chargeable',100 from gyms where name='Zenith Fitness'");
  assert.equal((await db.query('select * from visit_receipts')).rows.length,1);
  const visitId=(await db.query('select id from visits')).rows[0].id;
  assert.equal((await db.query('select state from send_visit_receipt($1)',[visitId])).rows[0].state,'queued');
  await db.query('select send_visit_receipt($1)',[visitId]);
  assert.equal((await db.query('select * from visit_receipts')).rows.length,1);
  await assert.rejects(db.exec("update visit_receipts set state='sent'"),/permission denied/);
  await assert.rejects(db.exec('select claim_visit_receipt()'),/permission denied/);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);assert.equal((await db.query('select * from visit_receipts')).rows.length,0);
  await assert.rejects(db.query('select send_visit_receipt($1)',[visitId]),/own visits/);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);assert.equal((await db.query('select * from visit_receipts')).rows.length,1);
  await db.exec('reset role;set role service_role');
  assert.equal((await db.query('select * from claim_visit_receipt()')).rows.length,1);
  assert.equal((await db.query('select * from claim_visit_receipt()')).rows.length,0);
  await db.exec("update visit_receipts set state='sent';reset role;set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[tech]);
  assert.equal((await db.query('select state from send_visit_receipt($1)',[visitId])).rows[0].state,'sent');
  await db.exec("reset role;update visit_receipts set state='uncertain';set role authenticated");
  await assert.rejects(db.query('select send_visit_receipt($1)',[visitId]),/Check WhatsApp/);
  assert.equal((await db.query('select state from send_visit_receipt($1,true)',[visitId])).rows[0].state,'queued');
  await db.exec('reset role');
  await db.exec("begin;insert into visits(gym_id,technician_name,reason,issue,visit_date,coverage,charge) select id,'Tech','Machinery issue','Cable fixed',current_date,'Chargeable',100 from gyms where name='Zenith Fitness';rollback;");
  assert.equal((await db.query('select * from visit_receipts')).rows.length,1);
 }finally{await db.close();}
});
