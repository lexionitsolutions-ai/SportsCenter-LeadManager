import test from 'node:test';
import assert from 'node:assert/strict';
import {decideReply} from '../server/agent-domain.js';
const now=new Date('2026-11-29T06:00:00Z');
test('greeting variants offer the five services and numbered selections route requirements',()=>{
 for(const text of ['Hi','high','helllo','Hello sports center']){
  const greeting=decideReply({text,now});
  for(const phrase of ['Gym Setup','AMC','Sports Equipment','Sports Turf','sports-related query'])assert.ok(greeting.text.includes(phrase));
  assert.ok(greeting.text.length<500);
  const options=['quotation','service','quotation','quotation','general'];
  for(let i=1;i<=5;i++)assert.equal(decideReply({text:String(i),conversation:{context:greeting.context},now}).request.kind,options[i-1]);
 }
 const turf=decideReply({text:'4',now});assert.match(turf.text,/dimensions/);assert.equal(turf.request.details.request_type,'sports_turf');
});
test('machinery repair collects missing details across messages without claiming AMC',()=>{
 let conversation={phone:'919876543210',context:{}};
 let action=decideReply({text:'My treadmill is not working',conversation,now});
 assert.equal(action.request.details.ready,false);assert.match(action.text,/gym name/);
 conversation.context=action.context;
 action=decideReply({text:'Zenith Fitness',conversation,now});assert.match(action.text,/address/);
 conversation.context=action.context;
 action=decideReply({text:'Tarabai Park, Kolhapur',conversation,now});
 assert.equal(action.request.details.ready,true);
 assert.equal(action.request.details.gym_name,'Zenith Fitness');
 assert.equal(action.request.details.machine,'treadmill');
 assert.match(action.request.details.issue,/not working/);
 assert.doesNotMatch(action.text,/booked|free servicing|covered under AMC/i);
});
test('labeled repair details support a single message, including weight equipment and claimed AMC',()=>{
 const a=decideReply({text:'Gym: Test Gym\nLocation: Pune\nMachine: Chest press AF4806\nIssue: Cable snapped\nAMC: yes',now});
 assert.equal(a.request.kind,'service');assert.equal(a.request.details.ready,true);
 assert.equal(a.request.details.machine,'Chest press AF4806');assert.equal(a.request.details.amc_claimed,'yes');
 const amc=decideReply({text:'AMC plan for my gym',now});assert.equal(amc.request.details.request_type,'amc_enquiry');assert.equal(amc.request.details.ready,undefined);
 const fault=decideReply({text:'weight training equipment has a broken cable',now});assert.equal(fault.request.details.machine,'weight training equipment');
 const smoke=decideReply({text:'My treadmill is emitting smoke',now});assert.match(smoke.text,/Stop using/);
});
test('repair context does not intercept a new quote, meeting, stop or human request',()=>{
 const context=decideReply({text:'Treadmill not working',now}).context;
 assert.equal(decideReply({text:'I need a quotation',conversation:{context},now}).request.kind,'quotation');
 assert.equal(decideReply({text:'Can I meet Mayuri tomorrow?',conversation:{context},now}).request.kind,'meeting');
 assert.equal(decideReply({text:'STOP',conversation:{context},now}).kind,'stop');
 assert.equal(decideReply({text:'I want a human',conversation:{context},now}).kind,'handoff');
 for(const flow of ['service','amc','turf']){
  assert.equal(decideReply({text:'What services do you offer?',conversation:{context:{flow}},now}).kind,'reply');
  assert.equal(decideReply({text:'Can I meet Mayuri tomorrow?',conversation:{context:{flow}},now}).request.kind,'meeting');
 }
});
