const MACHINE=/\b(treadmills?|weight[- ]training (?:equipment|machine)|(?:chest|shoulder|leg) press|lat pull\s?downs?|cable (?:machine|crossover)|multi[- ]?gym|elliptical|cross trainer|exercise bike|spin bike|rowing machine|rower|smith machine|functional trainer|pec deck|leg extension|leg curl)\b/i;
export const hasMachineFault=text=>/\b(not working|won'?t (?:start|run|work)|doesn'?t (?:start|run|work)|broken|stopped|stopping|slipping|stuck|noise|noisy|sparks?|smoke|error|fault|damaged|loose|torn|snapped|repair|technician|issue|problem)\b/i.test(text);
const symptom=text=>/\b(not working|won'?t|doesn'?t|broken|stopped|stopping|slipping|stuck|noise|noisy|sparks?|smoke|error|damaged|loose|torn|snapped|overheat|vibrat|leak|not (?:running|starting|moving)|no power)\b/i.test(text);
const labels={gym:'gym_name','gym name':'gym_name',name:'contact_name',location:'location',address:'location',machine:'machine',equipment:'machine',model:'machine',issue:'issue',problem:'issue',fault:'issue',amc:'amc_claimed'};
const prompts={gym_name:'What is your gym name? For a home gym, send your name followed by "home gym".',location:'Please share the gym address or area and city for the technician.',machine:'Which machine needs attention: treadmill, weight training equipment, or another machine? Please include its model if known.',issue:'What exactly is happening with the machine? For example: belt slipping, not starting, unusual noise, or a broken cable.'};
export function repairIntake(text,conversation={}) {
 const previous=conversation.context?.service_intake||{},details={...previous};
 const labeled=[...text.matchAll(/(?:^|[\n;])\s*(gym name|gym|name|location|address|machine|equipment|model|issue|problem|fault|amc)\s*:\s*([^\n;]+)/gi)];
 for(const match of labeled)details[labels[match[1].toLowerCase()]]=match[2].trim();
 if(!details.machine){const machine=text.match(MACHINE)?.[0],model=text.match(/\b[A-Z]{1,6}[- ]?\d{3,6}\b/i)?.[0];if(machine)details.machine=machine+(model?' '+model:'');}
 if(!details.issue&&symptom(text))details.issue=text.trim();
 const stage=previous.stage;
 if(stage&&!labeled.length&&!symptom(text)&&!/^\s*(repair|service|amc|technician|yes|no)\s*[.!]?$/i.test(text)&&!text.match(MACHINE))details[stage]=text.trim();
 const limits={gym_name:160,location:300,machine:300,issue:3000,contact_name:120,amc_claimed:100};
 for(const [key,limit] of Object.entries(limits))if(details[key])details[key]=String(details[key]).slice(0,limit);
 const missing=['gym_name','location','machine','issue'].find(key=>!details[key]);
 details.stage=missing||null;
 const ready=!missing;
 const safety=/\b(smoke|sparks?|electric shock|injur|unsafe)\b/i.test(text)?'Stop using the machine and keep people away until it has been checked. ':'';
 return {kind:'request',task:'Service / AMC request',context:{...conversation.context,flow:'service',service_intake:details},
  text:ready?`${safety}Thank you. I have collected the repair details for ${details.gym_name}:\nMachine: ${details.machine}\nIssue: ${details.issue}\nLocation: ${details.location}\n\nThe technician will contact you to arrange the visit. AMC coverage and any charges will be checked before closing the job.`:`${safety}${Object.keys(previous).length?'Thank you. ':"I'll help arrange a machinery service call. "}${prompts[missing]}${missing==='gym_name'?' We will use this WhatsApp number to contact you.':''}`,
  request:{kind:'service',status:ready?'pending':'collecting',summary:'Machinery repair service call',details:{customer_message:text,request_type:'repair',...details,ready}}};
}
