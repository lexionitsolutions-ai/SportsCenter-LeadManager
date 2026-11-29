import {today} from './domain.js';

export const SALE_TYPES=['Gym equipments','Sports equipments','Turf','AMC renewal'];
export const AMC_PERIODS={'1 year':12,'2 years':24,'6 months':6,'3 months':3};
export function addMonths(date,months){
 const [y,m,d]=date.split('-').map(Number),last=new Date(Date.UTC(y,m-1+months+1,0)).getUTCDate();
 return new Date(Date.UTC(y,m-1+months,Math.min(d,last))).toISOString().slice(0,10);
}
export function coverageFor(sale){
 if(sale.category==='Gym equipments')return {start:sale.delivery_date,end:addMonths(sale.delivery_date,12),free:true};
 if(sale.category==='AMC renewal'){
  const start=sale.renewal_date;
  const end=sale.amc_period==='Custom days'?new Date(Date.parse(start+'T00:00:00Z')+Number(sale.custom_days)*86400000).toISOString().slice(0,10):addMonths(start,AMC_PERIODS[sale.amc_period]);
  return {start,end,free:false};
 }
 return null;
}
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&!Number.isNaN(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export function validateSale(input){
 const s={...input,name:String(input.name||'').trim(),phone:String(input.phone||'').trim(),goods:String(input.goods||'').trim()};
 if(!s.name||s.name.length>160)throw Error('Enter the customer or gym name (up to 160 characters).');
 if(!/^[+\d][\d\s()-]{6,19}$/.test(s.phone))throw Error('Enter a valid contact number.');
 if(!SALE_TYPES.includes(s.category))throw Error('Choose the sale category.');
 if(!s.goods||s.goods.length>3000)throw Error('Enter the goods or AMC details (up to 3,000 characters).');
 for(const key of ['amount_paid','pending_amount','cash_amount','upi_amount']){
  const n=Number(s[key]??0);if(!Number.isFinite(n)||n<0||n>999999999999||Math.abs(n*100-Math.round(n*100))>0.001)throw Error('Amounts must be positive or zero, with up to two decimal places.');s[key]=Math.round(n*100)/100;
 }
 if(!['Cash','UPI','Cash and UPI'].includes(s.payment_method))throw Error('Choose a payment method.');
 if(s.payment_method==='Cash'){s.cash_amount=s.amount_paid;s.upi_amount=0;}
 if(s.payment_method==='UPI'){s.upi_amount=s.amount_paid;s.cash_amount=0;}
 if(Math.round((s.cash_amount+s.upi_amount)*100)!==Math.round(s.amount_paid*100))throw Error('Cash and UPI amounts must add up to the amount paid.');
 if(s.category==='AMC renewal'){
  if(!validDate(s.renewal_date))throw Error('Choose a valid AMC renewal date.');
  if(!(s.amc_period in AMC_PERIODS)&&s.amc_period!=='Custom days')throw Error('Choose an AMC period.');
  if(s.amc_period==='Custom days'&&(!Number.isInteger(Number(s.custom_days))||Number(s.custom_days)<1||Number(s.custom_days)>3650))throw Error('Enter custom days between 1 and 3,650.');
  s.custom_days=s.amc_period==='Custom days'?Number(s.custom_days):null;s.delivery_date=null;
 }else{
  if(!validDate(s.delivery_date))throw Error('Choose a valid delivery date.');
  s.renewal_date=null;s.amc_period=null;s.custom_days=null;
 }
 return s;
}
export function customerOptions(data,query){
 const rows=[...(data.inquiries||[]).map(i=>({...i,inquiry_id:i.id})),...(data.sales||[]),...(data.gyms||[]).map(g=>({...g,gym_id:g.id})),...(data.deliveries||[]).map(d=>({...d,name:d.institution,contact:d.head}))];
 const seen=new Set(),q=query.trim().toLowerCase();
 return rows.filter(r=>{
  const key=r.name.toLowerCase()+'|'+r.phone.replace(/\D/g,'');
  if(seen.has(key)||!`${r.name} ${r.contact||''} ${r.phone}`.toLowerCase().includes(q))return false;seen.add(key);return true;
 }).slice(0,12);
}
export function convertedSaleInquiry(inquiry,sale){
 return {...inquiry,status:'Converted',follow_up:null,next_action:'',amount:Math.round((Number(inquiry.amount||0)+Number(sale.amount_paid))*100)/100,
  notes:[inquiry.notes,`Sale ${sale.id}: ${sale.goods}`].filter(Boolean).join('\n').slice(-3000),followup_revision:(inquiry.followup_revision||0)+1};
}
export function dashboardRows(data,date=today()){
 const month=date.slice(0,7),sales=data.sales||[],calls=data.service_calls||[];
 return {
  sales:sales.filter(s=>(s.sold_on||s.created_at||'').startsWith(month)),
  gyms:data.gyms||[],renewals:(data.gyms||[]).filter(g=>g.amc_renewal?.startsWith(month)),
  pending:sales.filter(s=>Number(s.pending_amount)>0),active:calls.filter(c=>c.status!=='Resolved'),
  completed:calls.filter(c=>c.status==='Resolved'&&c.resolved_at&&indiaDate(c.resolved_at).slice(0,7)===month)
 };
}
export function indiaDate(timestamp){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp));}
