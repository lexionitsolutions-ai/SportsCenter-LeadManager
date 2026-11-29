import React,{useEffect,useRef,useState} from 'react';
import {Phone,MessageCircle,Check,LoaderCircle,Clock3} from 'lucide-react';
import {Dialog,Label} from './MachineryCatalog';
import {supabase} from './store';
import {INQUIRY_STATUSES,isClosed,isConverted,today,shiftDate,dateLabel,money} from './domain';
import {CALL_OUTCOMES,validateFollowupEntry} from './followup-domain';
import {whatsappLink} from './whatsapp';
import './followups.css';
import InquiryRequirements from './InquiryRequirements';

export default function FollowupEditor({inquiry,close,save,history=[]}){
 const [values,setValues]=useState({status:inquiry.status,call_outcome:'',follow_up:inquiry.follow_up&&inquiry.follow_up>=today()?inquiry.follow_up:today(),amount:inquiry.amount||0,notes:'',next_action:inquiry.next_action||''});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[events,setEvents]=useState([]),[historyError,setHistoryError]=useState(''),[historyBusy,setHistoryBusy]=useState(false),[more,setMore]=useState(false);
 const request=useRef(crypto.randomUUID()),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;loadHistory();return()=>{mounted.current=false;};},[inquiry.id]);
 async function loadHistory(append=false){
  if(!supabase){const entries=history.filter(h=>h.inquiry_id===inquiry.id).sort((a,b)=>b.created_at.localeCompare(a.created_at));setEvents(entries);return;}
  setHistoryBusy(true);setHistoryError('');const start=append?events.length:0;
  const {data,error}=await supabase.from('followup_history').select('*').eq('inquiry_id',inquiry.id).order('created_at',{ascending:false}).order('id').range(start,start+49);
  if(!mounted.current)return;
  if(error)setHistoryError('Could not load follow-up history.');else{setEvents(previous=>append?[...previous,...data]:data);setMore(data.length===50);}setHistoryBusy(false);
 }
 const change=(key,value)=>{request.current=crypto.randomUUID();setValues(v=>({...v,[key]:value}));};
 async function submit(e){e.preventDefault();setError('');setBusy(true);try{const entry=validateFollowupEntry(values);await save('followup_history',{...entry,request_id:request.current,revision:inquiry.followup_revision||0},inquiry.id);}catch(e){setError(e.message);}finally{setBusy(false);}}
 const closed=isClosed(values.status);
 return <Dialog title="Update follow-up" close={close} busy={busy} wide><div className="followup-editor"><section className="followup-entry"><div className="followup-customer"><div><h3>{inquiry.name}</h3><p>{inquiry.reason}</p></div><div><a className="button secondary compact" href={`tel:${inquiry.phone}`}><Phone size={16}/>{inquiry.phone}</a><a className="icon-button" aria-label={`WhatsApp ${inquiry.name}`} href={whatsappLink(inquiry.phone,`Hello ${inquiry.name}, following up on your Sports Center inquiry.`)} target="_blank" rel="noreferrer"><MessageCircle size={20}/></a></div></div><InquiryRequirements inquiry={inquiry} expanded/><form onSubmit={submit}>
 {error&&<div className="form-error" role="alert">{error}</div>}
 <Label title="Call outcome"><select required value={values.call_outcome} onChange={e=>{const outcome=e.target.value;request.current=crypto.randomUUID();setValues(v=>({...v,call_outcome:outcome,status:v.status==='New'?(outcome==='Connected'?'Call done':outcome==='Call not received'?'Call not received':v.status):v.status}));}}><option value="" disabled>Select call outcome</option>{CALL_OUTCOMES.map(s=><option key={s}>{s}</option>)}</select></Label>
 <Label title="Lead status"><select value={values.status} onChange={e=>change('status',e.target.value)}>{INQUIRY_STATUSES.map(s=><option key={s}>{s}</option>)}</select></Label>
 <Label title="What did the customer say?"><textarea rows={3} maxLength={3000} required={['Connected','Callback requested','Other'].includes(values.call_outcome)||closed} value={values.notes} onChange={e=>change('notes',e.target.value)} placeholder="Requirements, objections, budget or reason for closing..."/></Label>
 {!closed&&<><Label title="Next follow-up date"><input type="date" required min={today()} value={values.follow_up} onChange={e=>change('follow_up',e.target.value)}/></Label><div className="followup-date-presets">{[[0,'Today'],[1,'Tomorrow'],[3,'In 3 days'],[7,'In 7 days']].map(([days,label])=><button type="button" key={days} aria-pressed={values.follow_up===shiftDate(today(),days)} onClick={()=>change('follow_up',shiftDate(today(),days))}>{label}</button>)}</div><Label title="Next action"><input maxLength={500} value={values.next_action} onChange={e=>change('next_action',e.target.value)} placeholder="Send quotation, call after discussion, arrange a visit..."/></Label></>}
 {isConverted(values.status)&&<Label title="Amount collected (INR)"><input type="number" min="0" max="999999999999.99" step="0.01" required value={values.amount} onChange={e=>change('amount',e.target.value)}/></Label>}
 <p className="followup-save-hint">{closed?'This lead will close and leave the active follow-up list.':values.follow_up?`Next follow-up: ${dateLabel(values.follow_up,{year:'numeric'})}`:'Every active lead needs a next follow-up date.'}</p>
 <div className="followup-editor-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button><button className="button primary" disabled={busy}>{busy?<LoaderCircle size={17} className="spin"/>:<Check size={17}/>}Save follow-up</button></div>
 </form></section><aside className="followup-history"><h3><Clock3 size={17}/>Follow-up history</h3>{!events.length&&inquiry.notes&&<article><small>Previous saved note</small><p>{inquiry.notes}</p></article>}{historyError&&<p role="alert">{historyError}<button className="text-button" onClick={()=>loadHistory()}>Retry</button></p>}{historyBusy&&!events.length&&<p>Loading history...</p>}{!historyBusy&&!events.length&&!inquiry.notes&&!historyError&&<p className="followup-history-empty">No follow-ups recorded yet.</p>}{events.map(h=><article key={h.id}><small>{h.source==='previous'?'Previous saved record - original call date unavailable':new Date(h.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})}</small><strong>{h.actor_name}</strong><div className="followup-history-tags">{h.source==='staff'&&<span>{h.call_outcome}</span>}<span>{h.status}</span></div>{h.notes&&<p>{h.notes}</p>}{h.next_action&&<p><b>Next:</b> {h.next_action}</p>}<small>{h.follow_up?`Follow-up: ${dateLabel(h.follow_up,{year:'numeric'})}`:'Lead closed'}{h.status==='Converted'?` · ${money(h.amount)} received`:''}</small></article>)}{more&&<button className="text-button" disabled={historyBusy} onClick={()=>loadHistory(true)}>Load earlier follow-ups</button>}</aside></div></Dialog>;
}
