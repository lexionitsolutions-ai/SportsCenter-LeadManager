import {repairIntake,hasMachineFault} from './service-intake.js';
export const SCENARIO_EXAMPLES = [
 ['Welcome','Hi','Introduce the Sports Center assistant and offer help.'],
 ['Services','What services do you offer?','Explain Sports Center services and ask what the customer is planning.'],
 ['Budget advice','I am opening a gym with a small budget','Collect goals, space and budget for suitable options.'],
 ['Business details','Where is your showroom?','Ask Mayuri to confirm verified business information.'],
 ['Machinery catalog','What machines do you have?','List saved catalog models by category; collect a shortlist.'],
 ['Quotation','I need a quotation','Ask for machine names, quantities, location and optional budget.'],
 ['Equipment list','2 lat pulldowns, 1 leg press, Pune','Save requirements for Mayuri Pathak to prepare the quotation.'],
 ['Meeting','Can I meet Mayuri tomorrow?','Collect preferred date/time; show tentative demo times when available.'],
 ['Callback','Please call me at 3 pm','Save a callback request for Mayuri.'],
 ['Service / AMC','My treadmill needs repair','Collect equipment, issue, location and service details.'],
 ['AMC plan','I need an AMC plan for my gym','Collect AMC requirements for review; a plan enquiry does not book a repair.'],
 ['Sports Turf','I need a sports turf','Collect sport, site location, area, new installation or replacement and budget.'],
 ['Delivery / order','Where is my order?','Collect an order reference and location for review.'],
 ['Home gym','I want a home gym setup','Ask about room dimensions, goals, equipment and budget.'],
 ['School / sports','We need school sports equipment','Collect sports, quantities, age groups and location.'],
 ['Human help','I want to speak to a person','Pause the assistant and create a task for Mayuri.'],
 ['Opt out','STOP','Stop messages and cancel queued replies immediately.'],
];
const names={quotation:'Machinery quotation',meeting:'Meeting with Mayuri Pathak',callback:'Callback request',service:'Service / AMC request',order:'Order / delivery request',general:'Customer requirements'};
export const SERVICE_OVERVIEW='Our services:\n1. Gym Setup - professional gym setups and home gyms\n2. AMC for machinery and gyms\n3. Sports Equipment\n4. Sports Turf\n5. Any sports-related query';
const actions={quotation:'Review the equipment list, clarify missing quantities/location and prepare suitable options and a quotation.',meeting:'Check availability and confirm the requested date, time and meeting format with the customer.',callback:'Contact the customer at their preferred time after checking availability.',service:'Review the equipment issue, request any missing details and arrange technician support and charges.',order:'Check the order or stock status and confirm delivery details with the customer.',general:'Read the customer question and provide a verified answer or ask a focused clarification.'};
// Summaries quote the customer's own requirements rather than claiming facts not supplied.
export function prepareHandoff(action,{history=[],conversation={}}={}) {
 if(!action.task&&!action.request)return action;
 const kind=action.request?.kind||'general';
 const previous=(conversation.context?.request_notes?.[kind]||[]);
 const supplied=action.request?.details?.customer_message;
 const lines=[...previous,...history.map(m=>typeof m==='string'?m:m.body),...(supplied?[supplied]:[])].filter(Boolean).map(s=>String(s).trim()).filter(s=>! /^(hi|hello|hey|ok|okay|thanks)[.!\s]*$/i.test(s));
 const notes=[...new Set(lines)].slice(-10).map(s=>s.slice(0,600));
 const evidence=notes.join(' | ');
 const priority=/\b(urgent|asap|emergency|injur\w*|unsafe|smoke|sparks|complaint|refund)\b/i.test(evidence)?'high':'normal';
 const summary=evidence?`${names[kind]}. Customer said: ${evidence}`.slice(0,1800):action.task;
 const next_action=action.kind==='handoff'?'Mayuri Pathak to personally review the conversation and contact the customer.':actions[kind];
 const handoff={assigned_to:'Mayuri Pathak',summary,next_action,priority};
 return {...action,handoff,context:{...action.context,request_notes:{...conversation.context?.request_notes,...action.context?.request_notes,[kind]:notes}},...(action.request?{request:{...action.request,details:{...action.request.details,...handoff}}}:{})};
}
const dateLabel=value=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
export function requestedTime(text) {
 let m=text.match(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
 if(m)return `${String((Number(m[1])%12)+(m[3].toLowerCase()==='pm'?12:0)).padStart(2,'0')}:${m[2]||'00'}`;
 m=text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);return m?`${m[1].padStart(2,'0')}:${m[2]}`:null;
}
function request(kind,status,text,context,message,extra={}) {
 const {details,...fields}=extra;
 return {kind:'request',text,context,task:names[kind],request:{kind,status,summary:names[kind],details:{customer_message:message,...details},...fields}};
}
export function businessReply({text,conversation={},catalog=[],slots=[],now=new Date(),dateFromText,today}) {
 const lower=text.toLowerCase(),ctx=conversation.context||{};
 const greeting=/^(?:(?:hi+|high|hel+o+|hey+|namaste|good (?:morning|afternoon|evening))(?:\s+(?:sports?\s*cent(?:er|re)|ma['’]?am|mayuri))?[!,.\s]*)+$/i.test(text);
 if(greeting)return {kind:'reply',context:{...ctx,awaiting_service_choice:!ctx.flow},text:`Hello! A warm welcome to Sports Center. I'm Mayuri Pathak's assistant.\n\n${SERVICE_OVERVIEW}\n\n${ctx.flow?'We can continue with your '+(names[ctx.flow]||'request')+'. Tell me what you need next.':'Reply with a number or tell us what you need.'}`};
 const choice=text.match(/^([1-5])[.!\s]*$/);
 if(choice&&(!ctx.flow||ctx.awaiting_service_choice)){
  if(choice[1]==='5')return request('general','collecting','We can help with sports-related queries. Please share your question, your location, and what you need help with. Mayuri and the Sports Center team will guide you.',{...ctx,flow:null,awaiting_service_choice:false},text);
  const selected=['gym setup','AMC plan for my gym','sports equipment','sports turf','sports-related query'][Number(choice[1])-1];
  return businessReply({text:selected,conversation:{...conversation,context:{...ctx,awaiting_service_choice:false}},catalog,slots,now,dateFromText,today});
 }
 if(/^(thanks|thank you|thankyou|ok|okay|great|fine|nice|perfect|bye|good night|👍)[!.\s]*$/i.test(text))return {kind:'reply',text:'You are welcome! Mayuri Pathak and the Sports Center team look forward to helping you. Message us here whenever you need equipment, a quotation or assistance.'};
 const quote=/\b(quotations?|quotes?|prices?|pricing|cost|rates?|mrp|kitna)\b/i.test(text);
 const meeting=/\b(meet|meeting|appointment|time slots?|available times?|availability to meet|book a visit|visit (?:you|her|mayuri|your showroom))\b/i.test(text);
 const callback=/\b(call me|call back|callback|phone me|give me a call|contact me)\b/i.test(text);
 const service=/\b(repair|servic(?:ing|e)|amc|broken|not working|belt|motor|maintenance|technician)\b/i.test(text)&&! /\b(what|which|your|all)\s+services?\b|\bservices? (?:do you|you|available|offered|provided)\b/i.test(text);
 const order=/\b(order|delivery|dispatch|shipment|tracking|stock|available|availability)\b/i.test(text)&&!quote&&!meeting;
 const servicesQuestion=/\b(what|which|your|all)\s+services?\b|\bservices? (?:do you|you|available|offered|provided)\b|\b(what do you (?:do|offer|sell)|how can you help)\b/i.test(text);
 const serviceIntro=servicesQuestion?`${SERVICE_OVERVIEW}\n\n`:'';
 if(!servicesQuestion&&(hasMachineFault(text)||(ctx.flow==='service'&&!quote&&!meeting&&!callback&&!order)))return repairIntake(text,conversation);
 if(!servicesQuestion&&(/\bamc\b|\bmaintenance (?:plan|contract)\b/i.test(text)||(ctx.flow==='amc'&&!meeting&&!quote&&!callback&&!order)))return request('service','collecting',`We provide AMC for machinery and gyms. Please share your gym name, location, machine types and quantities, and whether you need a new AMC or renewal. If a machine has a fault, describe the problem and I can arrange a service call. Mayuri will confirm AMC pricing and coverage.`,{...ctx,flow:'amc',awaiting_service_choice:false},text,{details:{request_type:'amc_enquiry'}});
 if(!servicesQuestion&&(/\bturf\b/i.test(text)||(ctx.flow==='turf'&&!meeting&&!quote&&!callback&&!order)))return request('quotation','collecting','We can help with Sports Turf. Please share the sport, site location, available area or dimensions, whether it is a new installation or replacement, and your budget if known. Mayuri will review the requirements and confirm options and pricing.',{...ctx,flow:'turf',awaiting_service_choice:false},text,{details:{request_type:'sports_turf'}});
 const explicitNew=quote||meeting||callback||service||order||servicesQuestion;
 const followFlow=!explicitNew?ctx.flow:null;
 if(servicesQuestion&&!meeting&&!quote&&!callback&&!service&&!order)return {kind:'reply',text:`Of course, I'd be happy to help! ${SERVICE_OVERVIEW}\n\nAre you setting up a professional gym, planning a home gym, buying sports equipment or looking for service support? Tell me a little about your requirement, and I'll help you with the next step on Mayuri Pathak's behalf.`};
 const catalogQuery=/\b(catalog(?:ue)?|machinery list|machine list)\b|\b(list|what|which)\b.*\b(machines?|machinery|machineries|equipment)\b|\bmachines? (?:do you have|available)\b/i.test(text);
 if(catalogQuery&&!quote){
  const grouped=new Map();for(const m of catalog.slice(0,40)){const list=grouped.get(m.category)||[];list.push(m.name);grouped.set(m.category,list);}
  const list=[...grouped].map(([category,items])=>`${category}: ${items.join(', ')}`).join('\n');
  return {kind:'reply',context:{...ctx,flow:'quotation'},text:`We can help with Back, Biceps, Chest, Triceps, Shoulders, Abs, Legs, Cardio, Dumbbells, Racks and Benches.\n\n${list?'Here are models currently saved in our machinery catalog:\n'+list:'Please tell us the categories or machines you need, and Mayuri Pathak will share suitable options.'}\n\nSend the machine names, quantities and delivery location. I will coordinate with Mayuri Pathak to help prepare your quotation. Prices and availability will be confirmed by her.`.slice(0,4800)};
 }
 if(meeting || followFlow==='meeting'){
  let date=/\btoday\b/i.test(text)?today:dateFromText(text,now)||(ctx.flow==='meeting'?ctx.preferred_date:null)||null,time=requestedTime(text)||(ctx.flow==='meeting'?ctx.preferred_time:null)||null;
  const choice=text.match(/^(?:option\s*)?([1-6])[.!\s]*$/i),options=ctx.slot_options||[];
  const slot=choice?options[Number(choice[1])-1]:null;
  if(slot){date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(slot.starts_at));time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(slot.starts_at));}
  if(date&&date<today){date=null;time=null;}
  const ready=!!(date&&time),offered=slots.filter(s=>s.is_available&&new Date(s.starts_at)>now).slice(0,6);
  const newCtx={...ctx,flow:ready?null:'meeting',preferred_date:date,preferred_time:time,slot_options:offered.length?offered:options};
  const list=offered.length&&!ready?`\n\n${offered.every(s=>s.is_demo)?'Demo meeting options':'Suggested times'} (India time; subject to Mayuri confirming):\n${offered.map((s,i)=>`${i+1}. ${dateLabel(s.starts_at)}${s.is_demo?' (demo)':''}`).join('\n')}\nReply with an option number, or your preferred date and time.`:'';
  const response=ready?`I have recorded your meeting request with Mayuri Pathak for ${date} at ${time} (India time). I will coordinate with her and get back to you with confirmation. This is a request, not a confirmed appointment. Please share your name and whether you prefer a call, video meeting or in-person visit.`:`I can help arrange a meeting with Mayuri Pathak. ${date?'I have noted '+date+'. ':''}Please share ${date?'your preferred time':'your preferred date and time'}, your name, and whether you would like a call or an in-person meeting. Mayuri will confirm her availability.${list}`;
  return request('meeting',ready?'pending':'collecting',serviceIntro+response,newCtx,text,{preferred_date:date,preferred_time:time,details:{demo_option:!!slot?.is_demo,selected_slot_id:slot?.id||null}});
 }
 if(callback||followFlow==='callback'){
  const date=dateFromText(text,now)||ctx.preferred_date||null,time=requestedTime(text)||ctx.preferred_time||null;
  return request('callback',time?'pending':'collecting',`I have recorded your callback request for Mayuri Pathak${date?' on '+date:''}${time?' at '+time+' (India time)':''}. ${time?'She will confirm when she can call.':'Please share your name and a convenient day and time for her to call.'}`,{...ctx,flow:time?null:'callback',preferred_date:date,preferred_time:time},text,{preferred_date:date,preferred_time:time});
 }
 if(quote||followFlow==='quotation'){
  const details=!quote&&text.length>8&&!/^(yes|no|send|please|sure)[!.\s]*$/i.test(text);
  return request('quotation',details?'pending':'collecting',details?`Thank you. I have recorded your machinery requirements for Mayuri Pathak. I will coordinate with her and get back to you with the quotation as soon as she has reviewed the details.\n\nIf not already included, please share your name, machine quantities, delivery location and optional budget. You can add more equipment to the list here. Mayuri will confirm the final prices, discount, GST, transport and availability.`:`Certainly! Please send the list of all machinery you require, with the quantity of each machine. Also share your name, gym/location and optional budget.\n\nYou can write, for example: "2 lat pulldowns, 1 chest press, 1 leg press - Pune."\n\nI will coordinate with Mayuri Pathak and get back to you with the quotation as soon as she has reviewed your requirements.`,{...ctx,flow:'quotation'},text);
 }
 if(service||followFlow==='service')return repairIntake(text,conversation);
 if(order||followFlow==='order')return request('order',ctx.flow==='order'?'pending':'collecting',`Of course, I'll help you follow this up with Mayuri Pathak. Please share your name, order/quotation reference if you have one, the machine names and delivery location.\n\nI've saved your query for her to check the current status and confirm availability or delivery details with you.`,{...ctx,flow:'order'},text);
 if(/\b(home gym|gym setup|set up.*gym|opening.*gym|start.*gym|gym.*budget|commercial gym|professional gym|school|college|sports|cricket|badminton|football|dumbbell|rack|machin(?:es?|ery|eries)|equipments?)\b/i.test(text)){
  const home=/home gym/i.test(text),school=/school|college/i.test(text),sport=/sports|cricket|badminton|football/i.test(text);
  const needs=home?'room dimensions, workout goals, preferred equipment and budget':school?'institution name, sports, equipment list, quantities and age groups':sport?'sports, equipment names, quantities and location':'floor area, location, equipment list, budget and planned opening date';
  return request('quotation','collecting',`Thank you for enquiring at Sports Center. We help with ${home?'home gym setups':school?'school and college equipment':sport?'sports and training equipment':'gym machinery and complete gym setups'}.\n\nPlease share your ${needs}. I will save the details and coordinate with Mayuri Pathak to help prepare suitable options and a quotation.`,{...ctx,flow:'quotation'},text);
 }
 if(/\b(payment|bank|upi|invoice|gst|warranty|address|location|showroom|opening hours|timings|hours)\b/i.test(text))return request('general','pending',"Of course, I'd be happy to help. I've noted your question for Mayuri Pathak so she can share the correct details with you. Please share your name and, if relevant, the machine or order you're asking about. Thank you for your patience.",{...ctx,flow:null},text);
 return request('general','pending',`Thank you for sharing this${conversation.name?', '+conversation.name:''}. I want to make sure we help you with exactly what you need. Could you tell me a little more about your request and the outcome you're looking for?\n\nI've saved your message for Mayuri Pathak with a summary so she can review it and help with the next step.`,{...ctx,flow:null},text);
}
