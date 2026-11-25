import {phoneNumber} from './agent-domain.js';
import {receiptFilename,visitReceiptPdf} from './visit-receipt-pdf.js';

export async function sendVisitReceipt(config,job,fetcher=fetch) {
  const phone=phoneNumber(job.snapshot.gym.phone);
  if(!phone)return {state:'failed',error:'Invalid saved gym WhatsApp number.'};
  const form=new FormData();
  form.set('number',phone);form.set('type','document');form.set('id',job.provider_id);
  form.set('filename',receiptFilename(job.snapshot.visit));
  form.set('caption',`Sports Center service receipt for ${job.snapshot.gym.name}. ${job.snapshot.visit.coverage==='AMC'?'Covered under AMC.':'Paid service - amount received is recorded in the PDF.'}`);
  form.set('file',new Blob([visitReceiptPdf(job.snapshot).output('arraybuffer')],{type:'application/pdf'}),receiptFilename(job.snapshot.visit));
  try {
    const response=await fetcher(`${config.evolutionUrl}/send/media`,{method:'POST',headers:{apikey:config.evolutionToken},body:form,signal:AbortSignal.timeout(20000),redirect:'error'});
    if(!response.ok)return {state:[400,401,403,404,422,429,503].includes(response.status)?'failed':'uncertain',error:`WhatsApp returned HTTP ${response.status}. Check WhatsApp before resending.`};
    const payload=await response.json();
    if(payload?.data?.Info?.ID!==job.provider_id)return {state:'uncertain',error:'Unexpected acknowledgement. Check WhatsApp before resending.'};
    return {state:'sent',error:'',sent_at:new Date().toISOString()};
  }catch{return {state:'uncertain',error:'Send interrupted. Check WhatsApp before resending.'};}
}

export async function runVisitReceipts({db,config,send=sendVisitReceipt}) {
  if(!config.sendsEnabled)return;
  // Expired in-flight sends require review rather than an automatic duplicate.
  const stale=await db.from('visit_receipts').update({state:'uncertain',error:'Worker stopped during sending. Check WhatsApp before resending.'}).eq('state','sending').lt('claimed_at',new Date(Date.now()-120000).toISOString());
  if(stale.error)throw stale.error;
  for(let i=0;i<3;i++){
    const claimed=await db.rpc('claim_visit_receipt');if(claimed.error)throw claimed.error;
    const job=claimed.data?.[0];if(!job)break;
    let result;try{result=await send(config,job);}catch{result={state:'failed',error:'Could not prepare receipt PDF.'};}
    const updated=await db.from('visit_receipts').update(result).eq('visit_id',job.visit_id).eq('state','sending');
    if(updated.error)throw updated.error;
  }
}
