import {jsPDF} from 'jspdf';
import {saleGoodsRows} from './sale-goods.js';
const amount=n=>`INR ${Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const businessDay=value=>value?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value)):'';
export function businessFilename({kind,record}){return `SC-${kind==='sale'?'Sale':'Service'}-${record.id}-${record.status||'receipt'}.pdf`;}
export function businessCaption({kind,record:r}){
 if(kind==='sale')return `Sports Center sale receipt for ${r.name}. ${r.goods}. Paid ${amount(r.amount_paid)}; pending ${amount(r.pending_amount)}.${r.coverage_end?` ${r.category==='Gym equipments'?'First year AMC and servicing free. ':''}AMC renewal due ${r.coverage_end}.`:''}`;
 return `Sports Center service ${r.status==='Resolved'?'resolved':'request received'} for ${r.name}. Machine: ${r.machine||'Not specified'}. Issue: ${r.issue}.${r.status==='Resolved'?` Resolution: ${r.resolution}. Resolved on ${businessDay(r.resolved_at)}. ${r.amc_covered?'Covered under AMC - no service charge.':'AMC coverage not applied.'} Amount collected: ${amount(r.charge)}.`:' Our technician will contact you. Amount collected: INR 0.00.'}`;
}
export function businessPdf({kind,record:r}){
 const doc=new jsPDF();let y=25;
 const write=(text,size=11,bold=false)=>{
  doc.setFontSize(size);doc.setFont('helvetica',bold?'bold':'normal');
  // Built-in PDF fonts support Latin text; keep INR readable on every device.
  const lines=doc.splitTextToSize(String(text??'').replace(/₹/g,'INR ').replace(/[\u2010-\u2015]/g,'-'),170);
  for(const line of lines){if(y>275){doc.addPage();y=23;}doc.text(line,20,y);y+=size*0.5+3;}y+=3;
 };
 write('SPORTS CENTER',22,true);write(kind==='sale'?'SALE RECEIPT':r.status==='Resolved'?'SERVICE COMPLETION BILL':'SERVICE BOOKING RECEIPT',14,true);
 write(`Reference: ${r.id}`,9);write(`Customer: ${r.name}`,13,true);write(`Contact: ${r.phone}`);
 if(kind==='sale'){
  write(`Sale date: ${r.sold_on||r.created_at?.slice(0,10)||''}`);write(`Category: ${r.category}`);
  write('Goods / AMC details',12,true);
  for(const [index,item] of saleGoodsRows(r.goods).entries()){
   // Keep normal equipment entries and their price line on the same page.
   const required=doc.splitTextToSize(item.name,170).length*8.5+17;
   if(required<240&&y+required>275){doc.addPage();y=23;}
   write(`${index+1}. ${item.name}`,11,true);
   if(item.quantity!==null)write(`Qty: ${item.quantity}${item.unit?' '+item.unit:''} | Unit price: ${item.unitPrice===null?'Not recorded':amount(item.unitPrice)} | Line amount: ${amount(item.amount)}`,10);
  }
  write(`Sale total: ${amount(Number(r.amount_paid)+Number(r.pending_amount))}`,12,true);write(`Paid: ${amount(r.amount_paid)}`);write(`Pending: ${amount(r.pending_amount)}`);
  write(`Payment: ${r.payment_method}`);write(`Cash: ${amount(r.cash_amount)} | UPI: ${amount(r.upi_amount)}`);
  write(`${r.category==='AMC renewal'?'Renewal':'Delivery'} date: ${r.renewal_date||r.delivery_date}`);
  if(r.coverage_end){write(`AMC starts: ${r.coverage_start} | Renewal due: ${r.coverage_end}`,12,true);write(r.category==='Gym equipments'?'First year AMC and servicing are FREE from delivery.':`AMC period: ${r.amc_period==='Custom days'?r.custom_days+' days':r.amc_period}`);write('Coverage applies to the equipment recorded in this sale.');}
 }else{
  write(`Status: ${r.status}`,12,true);write(`Raised: ${businessDay(r.created_at)}`);write(`Equipment: ${r.machine||'Not specified'}`);write(`Issue: ${r.issue}`);
  if(r.location)write(`Service location: ${r.location}`);
  if(r.status==='Resolved'){write(`Resolution: ${r.resolution}`);write(`Resolved: ${businessDay(r.resolved_at)}`);write(`Technician: ${r.technician_name}`);}
  if(r.amc_covered)write('AMC COVERED - FREE SERVICING',12,true);
  else if(r.status==='Resolved')write('Coverage: AMC not applied',12,true);
  write(`Amount collected: ${amount(r.charge)}`,12,true);
 }
 write('Thank you for choosing Sports Center.',10);
 return doc;
}
