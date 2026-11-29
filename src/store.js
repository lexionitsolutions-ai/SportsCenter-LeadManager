import { createClient } from '@supabase/supabase-js';
import { seed } from './seed';
import { demoMachines, normalizeMachine } from './quotation-domain';
import { readDemo, writeDemo } from './demo-database';
import { normalizeInquiry,today } from './domain';
import {validateFollowupEntry} from './followup-domain';
import {validateSale,coverageFor,convertedSaleInquiry} from './sales-domain';
import {phoneNumber} from '../server/agent-domain';
import {isEnquiryRequirement,whatsappEnquiryCategory} from '../shared/whatsapp-enquiry';
export const supabase = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY ? createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY) : null;
const KEY='sports-center-demo-v1';
export async function loadInquiryRows(){
 if(!supabase)return (await readDemo())?.inquiries?.map(normalizeInquiry)||[];
 const rows=[];
 for(let start=0;;start+=1000){const {data,error}=await supabase.from('inquiries').select('*').order('id').range(start,start+999);if(error)throw error;rows.push(...data);if(data.length<1000)break;}
 return rows.map(normalizeInquiry);
}
export async function captureDemoAgentEnquiry(action,conversation){
 if(supabase)return;
 const request=action.request;
 if(!isEnquiryRequirement(request)||conversation.opted_out)return;
 const data=await readDemo(),phone=phoneNumber(conversation.phone);if(!data||!phone)return;
 const open=data.inquiries.filter(i=>!['Converted','Not interested'].includes(i.status)&&phoneNumber(i.phone)===phone);
 let inquiry=open.find(i=>i.whatsapp_conversation_id===conversation.id)||open.find(i=>i.id===conversation.inquiry_id)||(open.length===1?open[0]:null);
 const message=request.details.customer_message.trim(),providedName=request.details.contact_name||message.match(/(?:^|[\n;])\s*(?:my name is|contact name:|name:)\s*([^\n;,]+)/i)?.[1]?.trim(),name=providedName||conversation.name||request.details.gym_name||`WhatsApp customer +${phone}`;
 if(!inquiry)inquiry={id:crypto.randomUUID(),name:name.slice(0,120),phone,...whatsappEnquiryCategory(request),status:'New',follow_up:today(),notes:'',amount:0,next_action:'Review WhatsApp requirements',source:'whatsapp',created_at:new Date().toISOString(),followup_revision:0};
 const lines=(inquiry.requirements||'').split('\n');
 const requirements=lines.includes(message)?inquiry.requirements:[inquiry.requirements,`${request.summary||'Customer requirements'}\n${message}`].filter(Boolean).join('\n\n');
 const updated={...inquiry,requirements,whatsapp_conversation_id:conversation.id,name:inquiry.source==='whatsapp'&&(inquiry.name.startsWith('WhatsApp customer +')||providedName)?name.slice(0,120):inquiry.name};
 await writeDemo({...data,inquiries:[updated,...data.inquiries.filter(i=>i.id!==inquiry.id)]});
 return updated;
}
export async function loadData(role) {
 if(!supabase) {
  let saved=await readDemo();
  if(!saved){const legacy=localStorage.getItem(KEY);saved=legacy?JSON.parse(legacy):seed();}
  const demo={machines:demoMachines(),quotations:[],sales:[],service_calls:[],service_events:[],business_receipts:[],service_links:[],...saved};
  demo.equipment_coverage=demo.sales.filter(s=>s.coverage_end).map(({id,gym_id,name,goods,category,coverage_start,coverage_end})=>({id,gym_id,name,goods,category,coverage_start,coverage_end}));
  demo.inquiries=demo.inquiries.map(normalizeInquiry);
  const samples=demoMachines();
  demo.machines=demo.machines.map(m=>normalizeMachine(m.demo?{...samples.find(s=>s.id===m.id),...m,image_url:m.image_url||samples.find(s=>s.id===m.id)?.image_url||''}:m));
  await writeDemo(demo);localStorage.removeItem(KEY);return demo;
 }
 const names=role==='technician'?['gyms','visits','service_calls','service_events','business_receipts']:role==='salesperson'?['inquiries','sales','gyms','machines','business_receipts']:['inquiries','gyms','visits','deliveries','machines','quotations','sales','service_calls','service_events','business_receipts'];
 const results=await Promise.all(names.map(async name=>{
  const rows=[];let start=0;
  do {const {data,error}=await supabase.from(name).select('*').order('id').range(start,start+999);if(error)throw error;rows.push(...data);if(data.length<1000)break;start+=1000;}while(true);
  return [name,name==='inquiries'?rows.map(normalizeInquiry):rows];
 }));
 const coverage=await supabase.rpc('equipment_coverage');if(coverage.error)throw coverage.error;
 return {inquiries:[],gyms:[],visits:[],deliveries:[],machines:[],quotations:[],sales:[],service_calls:[],service_events:[],business_receipts:[],equipment_coverage:coverage.data,...Object.fromEntries(results)};
}
export async function recordSale(input,data){
 const fields=validateSale(input);let sale,gym,inquiry;
 if(supabase){const result=await supabase.rpc('record_sale',{p_sale:fields});if(result.error)throw result.error;({sale,gym,inquiry}=result.data);}
 else{
  if(fields.inquiry_id&&!data.inquiries.some(i=>i.id===fields.inquiry_id))throw Error('The selected enquiry is unavailable. Refresh and select it again.');
  const coverage=coverageFor(fields);let gymId=fields.gym_id||null;
  if(coverage){
   gym=data.gyms.find(g=>g.id===gymId)||data.gyms.find(g=>g.name.toLowerCase()===fields.name.toLowerCase()&&g.phone.replace(/\D/g,'')===fields.phone.replace(/\D/g,''));
   gym={...gym,id:gym?.id||crypto.randomUUID(),name:gym?.name||fields.name,contact:fields.contact||fields.name,phone:fields.phone,location:fields.location||gym?.location||'Location to be confirmed',amc_renewal:gym?.amc_renewal>coverage.end?gym.amc_renewal:coverage.end};gymId=gym.id;
  }
  sale={...fields,id:fields.id||crypto.randomUUID(),gym_id:gymId,sold_on:today(),created_at:new Date().toISOString(),coverage_start:coverage?.start||null,coverage_end:coverage?.end||null};
 }
 if(data.sales.some(s=>s.id===sale.id))return {data,sale};
 const source=data.inquiries.find(i=>i.id===sale.inquiry_id);
 if(!supabase&&source)inquiry=convertedSaleInquiry(source,sale);
 const next={...data,sales:[sale,...data.sales],equipment_coverage:sale.coverage_end?[sale,...(data.equipment_coverage||[])]:data.equipment_coverage,gyms:gym?[gym,...data.gyms.filter(g=>g.id!==gym.id)]:data.gyms};
 if(inquiry){next.inquiries=data.inquiries.map(i=>i.id===inquiry.id?inquiry:i);if(!supabase)next.followup_history=[{id:crypto.randomUUID(),inquiry_id:inquiry.id,source:'staff',actor_name:'Sales team',status:'Converted',call_outcome:inquiry.last_call_outcome||'Not called',notes:inquiry.notes,next_action:'',follow_up:null,amount:inquiry.amount,created_at:new Date().toISOString()},...(data.followup_history||[])];}
 if(!supabase)await writeDemo(next);return {data:next,sale};
}
export async function transitionService(call,status,resolution,charge,data,actor,coverageId=null){
 if(supabase){const result=await supabase.rpc('transition_service_call',{p_call:call.id,p_status:status,p_resolution:resolution,p_charge:Number(charge),p_expected:call.status,p_coverage:coverageId||null});if(result.error)throw result.error;return loadData(actor.role);}
 if(status==='Resolved'&&!resolution.trim())throw Error('Describe how the issue was resolved.');
 if(!Number.isFinite(Number(charge))||Number(charge)<0)throw Error('Enter a valid service amount.');
 const contract=data.sales.find(s=>s.id===coverageId&&s.gym_id===call.gym_id)||data.sales.find(s=>s.gym_id===call.gym_id&&call.machine?.trim()&&s.goods.toLowerCase().includes(call.machine.trim().toLowerCase())&&s.coverage_start<=today()&&s.coverage_end>today());
 const covered=Boolean(contract&&contract.coverage_start<=today()&&contract.coverage_end>today());
 if(covered&&status==='Resolved'&&Number(charge)!==0)throw Error('Servicing is free under active AMC. Set the amount to zero.');
 const stamp=new Date().toISOString(),saved={...call,status,resolution:status==='Resolved'?resolution.trim():'',charge:status==='Resolved'?Number(charge):0,resolved_at:status==='Resolved'?stamp:null,technician_name:actor.name,coverage_sale_id:contract?.id||null,amc_covered:covered};
 const next={...data,service_calls:data.service_calls.map(c=>c.id===call.id?saved:c),service_events:[{id:crypto.randomUUID(),call_id:call.id,status,notes:saved.resolution,actor_name:actor.name,created_at:stamp},...data.service_events]};
 await writeDemo(next);return next;
}
export async function serviceLink(gym,data){
 let token;
 if(supabase){const result=await supabase.rpc('get_service_link',{p_gym:gym.id});if(result.error)throw result.error;token=result.data;}
 else{
  const prior=(data.service_links||[]).find(l=>l.gym_id===gym.id);token=prior?.token||crypto.randomUUID();
  if(!prior)await writeDemo({...data,service_links:[...(data.service_links||[]),{gym_id:gym.id,token}]});
 }
 const url=new URL(window.location.href);url.search='';url.hash='';url.searchParams.set('service',token);return url.toString();
}
export async function submitPublicService(token,issue,machine){
 if(!issue.trim())throw Error('Describe the issue.');
 if(supabase){const result=await supabase.rpc('submit_service_call',{p_token:token,p_issue:issue.trim(),p_machine:machine.trim()});if(result.error)throw result.error;return result.data;}
 const data=await readDemo(),link=data?.service_links?.find(l=>l.token===token),gym=data?.gyms.find(g=>g.id===link?.gym_id);
 if(!gym)throw Error('This service link is invalid. Contact Sports Center for a new link.');
 const call={id:crypto.randomUUID(),gym_id:gym.id,name:gym.name,phone:gym.phone,machine,issue,status:'Open',created_at:new Date().toISOString(),resolved_at:null,resolution:'',charge:0};
 const event={id:crypto.randomUUID(),call_id:call.id,status:'Open',notes:issue,actor_name:'Customer',created_at:call.created_at};
 await writeDemo({...data,service_calls:[call,...data.service_calls],service_events:[event,...data.service_events]});return call.id;
}
export async function bookDemoAgentService(details,conversation){
 if(supabase)throw Error('Live WhatsApp bookings are created by the authenticated worker.');
 if(!details.ready||!details.gym_name?.trim()||!details.location?.trim()||!details.machine?.trim()||!details.issue?.trim())throw Error('Complete the gym, location, machine and issue first.');
 const data=await readDemo(),phone=phoneNumber(conversation.phone);
 if(!data||!phone)throw Error('Choose a demo customer with a valid phone number.');
 let gym=data.gyms.find(g=>g.name.trim().toLowerCase()===details.gym_name.trim().toLowerCase()&&phoneNumber(g.phone)===phone);
 if(!gym)gym={id:crypto.randomUUID(),name:details.gym_name.trim(),phone,contact:details.contact_name||conversation.name||details.gym_name,location:details.location,amc_renewal:null};
 const existing=data.service_calls.find(c=>c.gym_id===gym.id&&c.phone===phone&&c.status!=='Resolved'&&c.machine.toLowerCase()===details.machine.toLowerCase()&&c.issue.toLowerCase()===details.issue.toLowerCase());
 if(existing)return existing;
 const call={id:crypto.randomUUID(),gym_id:gym.id,name:gym.name,phone,machine:details.machine,issue:details.issue,location:details.location,source:'whatsapp',status:'Open',created_at:new Date().toISOString(),resolved_at:null,resolution:'',charge:0};
 await writeDemo({...data,gyms:[gym,...data.gyms.filter(g=>g.id!==gym.id)],service_calls:[call,...data.service_calls],service_events:[{id:crypto.randomUUID(),call_id:call.id,status:'Open',notes:call.issue,actor_name:'WhatsApp customer',created_at:call.created_at},...data.service_events]});
 return call;
}
export async function saveFollowup(id,input,data,actorName){
 const entry=validateFollowupEntry(input),current=data.inquiries.find(i=>i.id===id);
 if(!current)throw Error('Inquiry unavailable.');
 let saved,history=data.followup_history||[];
 if(supabase){const result=await supabase.rpc('record_followup',{p_inquiry:id,p_entry:entry,p_revision:input.revision,p_request:input.request_id});if(result.error)throw result.error;saved=result.data;}
 else {
  if(history.some(h=>h.id===input.request_id))return data;
  if((current.followup_revision||0)!==input.revision)throw Error('This lead changed. Refresh before updating it.');
  if(!history.some(h=>h.inquiry_id===id)&&current.notes)history=[{id:crypto.randomUUID(),inquiry_id:id,actor_name:'Previous record',source:'previous',call_outcome:current.last_call_outcome||'Not called',status:current.status,notes:current.notes,follow_up:current.follow_up,amount:current.amount||0,created_at:new Date().toISOString()},...history];
  const {call_outcome,...fields}=entry;saved={...current,...fields,last_call_outcome:call_outcome,followup_revision:(current.followup_revision||0)+1};
  history=[{...entry,id:input.request_id,inquiry_id:id,actor_name:actorName,source:'staff',created_at:new Date().toISOString()},...history];
 }
 const next={...data,inquiries:data.inquiries.map(i=>i.id===id?saved:i),followup_history:history};
 if(!supabase)await writeDemo(next);return next;
}
export async function saveRecord(table,record,existing,data) {
 if(Array.isArray(record)) {
  let rows;
  if(supabase){const result=await supabase.from(table).insert(record).select();if(result.error)throw result.error;rows=result.data;}
  else rows=record.map(r=>({...r,id:crypto.randomUUID(),created_at:new Date().toISOString()}));
  const next={...data,[table]:[...rows,...data[table]]};
  if(!supabase)await writeDemo(next);return next;
 }
 let saved;
 if(supabase){ const query=existing?supabase.from(table).update(record).eq('id',existing):supabase.from(table).insert(record); const {data:rows,error}=await query.select().single();if(error)throw error;saved=rows; }
 else saved={...record,id:existing||crypto.randomUUID(),created_at:new Date().toISOString()};
 const next={...data,[table]:existing?data[table].map(r=>r.id===existing?{...r,...saved}:r):[saved,...data[table]]};
 if(!supabase)await writeDemo(next);
 return next;
}
