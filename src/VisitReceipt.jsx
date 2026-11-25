import React,{useEffect,useState} from 'react';
import {MessageCircle,LoaderCircle,Check} from 'lucide-react';
import {supabase} from './store';
export default function VisitReceipt({visit,gym}){
 const [receipt,setReceipt]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{if(!supabase)return;let active=true;async function refresh(){const {data,error}=await supabase.from('visit_receipts').select('state,error,sent_at,snapshot').eq('visit_id',visit.id).maybeSingle();if(active){setReceipt(data);setError(error?'Receipt status unavailable.':'');}}refresh();const timer=setInterval(refresh,5000);return()=>{active=false;clearInterval(timer);};},[visit.id]);
 async function download(){try{const {visitReceiptPdf,receiptFilename}=await import('../server/visit-receipt-pdf');visitReceiptPdf(receipt?.snapshot||{visit,gym}).save(receiptFilename(visit));}catch{setError('Could not prepare the PDF. Please try again.');}}
 async function send(){
  setError('');setNotice('');
  if(!supabase){setNotice('Demo only - no WhatsApp message was sent. In live mode the PDF goes to this gym contact.');return;}
  const retry=['failed','uncertain'].includes(receipt?.state);
  if(retry&&!window.confirm('Check the gym contact\'s WhatsApp chat first. If this receipt already arrived, cancel to avoid a duplicate. Send the receipt again?'))return;
  setBusy(true);
  try{const {data,error}=await supabase.rpc('send_visit_receipt',{p_visit:visit.id,p_retry:retry});if(error)throw error;setReceipt(data);setNotice(data.state==='sent'?'This receipt has already been sent.':`Receipt queued for ${data.snapshot.gym.phone}. Delivery status will update here.`);}catch(e){setError(e.message||'Could not queue the receipt. Please try again.');}finally{setBusy(false);}
 }
 const labels={queued:'Queued for WhatsApp delivery',sending:'Sending to WhatsApp',sent:'Sent to WhatsApp',failed:'Delivery failed',uncertain:'Delivery uncertain - check WhatsApp before resending'};
 const sent=receipt?.state==='sent',sending=receipt?.state==='sending',retry=['failed','uncertain'].includes(receipt?.state),recipient=receipt?.snapshot.gym||gym;
 return <div className="visit-receipt"><strong>Gym contact's service receipt</strong><p>{supabase?(receipt?labels[receipt.state]:'Ready to send the service receipt.'):'Demo receipt - no WhatsApp message is sent.'}</p><p><strong>{recipient.contact}</strong> · {recipient.phone}</p>{receipt?.error&&<p role="alert">{receipt.error}</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<div className="visit-receipt-actions"><button className="button whatsapp-button" disabled={busy||sent||sending} onClick={send}>{busy?<LoaderCircle size={17} className="spin"/>:sent?<Check size={17}/>:<MessageCircle size={17}/>} {sent?'Receipt sent on WhatsApp':sending?'Sending receipt...':retry?'Retry receipt on WhatsApp':'Send receipt on WhatsApp'}</button><button className="button secondary" onClick={download}>Download receipt PDF</button></div><small>The PDF is sent to this gym's saved contact number through the WhatsApp server. A receipt already sent will not be sent twice.</small></div>;
}
