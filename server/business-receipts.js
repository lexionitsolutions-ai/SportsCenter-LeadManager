import {businessCaption,businessFilename,businessPdf} from '../shared/business-receipt.js';
import {phoneNumber} from './agent-domain.js';

export async function sendBusinessReceipt(config,job,fetcher=fetch){
 const phone=phoneNumber(job.snapshot.record.phone);
 if(!phone)return {state:'failed',error:'Invalid customer WhatsApp number.'};
 const form=new FormData();form.set('number',phone);form.set('type','document');form.set('id',job.provider_id);
 form.set('filename',businessFilename(job.snapshot));form.set('caption',businessCaption(job.snapshot));
 form.set('file',new Blob([businessPdf(job.snapshot).output('arraybuffer')],{type:'application/pdf'}),businessFilename(job.snapshot));
 try{
  const response=await fetcher(`${config.evolutionUrl}/send/media`,{method:'POST',headers:{apikey:config.evolutionToken},body:form,signal:AbortSignal.timeout(20000),redirect:'error'});
  if(!response.ok)return {state:[400,401,403,404,422,429,503].includes(response.status)?'failed':'uncertain',error:`WhatsApp returned HTTP ${response.status}. Check the customer chat before retrying.`};
  const result=await response.json();
  if(result?.data?.Info?.ID!==job.provider_id)return {state:'uncertain',error:'Unexpected acknowledgement. Check WhatsApp before retrying.'};
  return {state:'sent',error:'',sent_at:new Date().toISOString()};
 }catch{return {state:'uncertain',error:'Send interrupted. Check WhatsApp before retrying.'};}
}
export async function runBusinessReceipts({db,config,send=sendBusinessReceipt}){
 if(!config.sendsEnabled)return;
 const stale=await db.from('business_receipts').update({state:'uncertain',error:'Worker stopped during send. Check WhatsApp before retrying.'}).eq('state','sending').lt('claimed_at',new Date(Date.now()-120000).toISOString());
 if(stale.error)throw stale.error;
 for(let count=0;count<3;count++){
  const claimed=await db.rpc('claim_business_receipt');if(claimed.error)throw claimed.error;
  const job=claimed.data?.[0];if(!job)break;
  let result;try{result=await send(config,job);}catch{result={state:'failed',error:'Could not prepare PDF.'};}
  const update=await db.from('business_receipts').update(result).eq('id',job.id).eq('state','sending');if(update.error)throw update.error;
 }
}
