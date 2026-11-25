import test from 'node:test';
import assert from 'node:assert/strict';
import {decideReply,normalizeEvolution} from '../server/agent-domain.js';
const now=new Date('2026-11-24T05:00:00Z');
test('unknown incoming contacts receive useful greetings and quote requests keep collecting details',()=>{
 assert.match(decideReply({text:'Hi'}).text,/Mayuri Pathak/);
 const quote=decideReply({text:'Can I get a machine quotation from Mayuri?',now});assert.equal(quote.kind,'request');assert.equal(quote.request.kind,'quotation');assert.equal(quote.context.flow,'quotation');assert.match(quote.text,/list of all machinery/);
 const details=decideReply({text:'2 lat pulldowns and 1 leg press, Pune',conversation:{context:quote.context},now});assert.equal(details.request.status,'pending');assert.match(details.request.details.customer_message,/leg press/);assert.match(details.text,/Mayuri Pathak/);assert.doesNotMatch(details.text,/Mayuri Patil|INR|₹|confirmed price/);
 const next=decideReply({text:'Budget is 5 lakh',conversation:{context:details.context},now});assert.equal(next.request.kind,'quotation');
});
test('catalog replies come from saved machinery, and price questions do not invent MRP',()=>{
 const catalog=[{name:'Aerofit AF-4819',category:'Back'},{name:'Chest Press',category:'Chest'}];
 const a=decideReply({text:'Can I have a list of all the machineries?',catalog});assert.match(a.text,/AF-4819/);assert.match(a.text,/Chest Press/);assert.equal(a.context.flow,'quotation');
 const price=decideReply({text:'What is the price of the lat pulldown?',catalog});assert.equal(price.request.kind,'quotation');assert.doesNotMatch(price.text,/1,00,000|in stock/);
});
test('meetings collect a date and time and never confirm an appointment automatically',()=>{
 const slots=[{id:'slot',starts_at:'2026-11-25T09:30:00Z',is_available:true,is_demo:true}];
 const a=decideReply({text:'Can I meet Mayuri?',now,slots});assert.equal(a.request.status,'collecting');assert.match(a.text,/Demo meeting options/);assert.equal(a.context.flow,'meeting');
 const b=decideReply({text:'1',conversation:{context:a.context},now,slots});assert.equal(b.request.status,'pending');assert.equal(b.request.preferred_date,'2026-11-25');assert.equal(b.request.preferred_time,'15:00');assert.match(b.text,/not a confirmed appointment/);
 const c=decideReply({text:'I want a meeting tomorrow at 3pm in person',now});assert.equal(c.kind,'request');assert.equal(c.request.kind,'meeting');assert.equal(c.request.preferred_time,'15:00');
});
test('callbacks, repairs, orders and human help route to the correct records',()=>{
 for(const [text,kind] of [['Please call me at 3pm','callback'],['Treadmill not working','service'],['Where is my order?','order'],['Home gym setup','quotation'],['School sports equipment','quotation']])assert.equal(decideReply({text,now}).request.kind,kind,text);
 assert.equal(decideReply({text:'Speak to Mayuri',now}).kind,'handoff');
 assert.equal(decideReply({text:'Hello',conversation:{mode:'human'}}).kind,'skip');
 assert.equal(decideReply({text:'STOP',conversation:{mode:'human'}}).kind,'stop');
 assert.equal(decideReply({text:'Hello',conversation:{opted_out:true}}).kind,'skip');
});
test('incoming contact display names are captured without trusting groups',()=>{
 const p={instanceId:'i',event:'Message',data:{Info:{ID:'m',PushName:'Test visitor',Sender:'919876543210@s.whatsapp.net'},Message:{conversation:'Hi'}}};assert.equal(normalizeEvolution(p,'i').name,'Test visitor');assert.equal(normalizeEvolution({...p,data:{...p.data,Info:{...p.data.Info,IsGroup:true}}},'i'),null);
});


test('warm services answers do not become repair requests or get trapped in an earlier flow',()=>{
 for(const flow of [undefined,'quotation','meeting','service','order']){
  const a=decideReply({text:'What services do you offer?',conversation:{context:{flow}}});
  assert.equal(a.kind,'reply');assert.match(a.text,/professional gym setups/);assert.match(a.text,/home gyms/);assert.match(a.text,/Mayuri Pathak/);
 }
 assert.match(decideReply({text:'Hello sports center'}).text,/warm welcome/i);
 const a=decideReply({text:'Can I meet her tomorrow?',conversation:{context:{flow:'quotation'}},now});assert.equal(a.request.kind,'meeting');
 const b=decideReply({text:'My treadmill is not working',conversation:{context:{flow:'quotation'}},now});assert.equal(b.request.kind,'service');
});
test('customer requirements have an assigned owner, evidence summary and next action across turns',()=>{
 const first=decideReply({text:'I need a quotation',now});
 const next=decideReply({text:'2 lat pulldowns, 1 leg press, Pune',conversation:{context:first.context},now});
 assert.equal(next.handoff.assigned_to,'Mayuri Pathak');assert.match(next.handoff.summary,/2 lat pulldowns/);assert.match(next.handoff.next_action,/quotation/);assert.equal(next.request.details.summary,next.handoff.summary);
 const urgent=decideReply({text:'Urgent: treadmill is broken',now});assert.equal(urgent.handoff.priority,'high');
 const vague=decideReply({text:'Could you help with something different?',now});assert.match(vague.text,/tell me a little more/i);assert.ok(vague.handoff.next_action);
});
test('multiple incoming messages answer each question and retain distinct quotation and meeting requests',()=>{
 const texts=['Hello sports center','I need a machine quotation','2 lat pulldowns, Pune','Can I meet her tomorrow at 3pm?','What services do you offer?'];
 const a=decideReply({text:texts.join('\n'),messages:texts,history:texts,now});
 assert.match(a.text,/professional gym setups/);assert.match(a.text,/not a confirmed appointment/);assert.match(a.text,/list of all machinery/);
 assert.deepEqual(a.requests.map(r=>r.request.kind),['quotation','meeting']);assert.match(a.requests[0].handoff.summary,/lat pulldowns/);
 assert.equal(decideReply({text:'STOP\nHi',messages:['STOP','Hi']}).kind,'stop');
});
