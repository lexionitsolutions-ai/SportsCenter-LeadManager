import {jsPDF} from 'jspdf';

export const receiptFilename = visit => `SC-Service-${visit.id}.pdf`;
const clean=value=>String(value||'').normalize('NFKD').replace(/[^\x20-\x7E\n]/g,' ').trim();
export function visitReceiptPdf({visit,gym}) {
 const doc=new jsPDF(),red=[177,29,49],ink=[32,35,42],muted=[112,116,123];
 const paid=visit.coverage!=='AMC';
 const date=new Date(`${visit.visit_date}T12:00:00Z`).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
 const reference=`SC-${visit.visit_date.replaceAll('-','')}-${String(visit.id).replaceAll('-','').slice(0,8).toUpperCase()}`;
 let y=0;
 function text(value,x,y,size=11,bold=false,color=ink){doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);doc.text(clean(value),x,y);}
 function heading(continued=false){
  doc.setFillColor(...red);doc.rect(18,18,8,8,'F');text('SC',19,23.5,9,true,[255,255,255]);
  text('SPORTS CENTER',30,24,14,true);text('SERVICE RECEIPT',18,46,24,true);
  text(continued?'WORK DETAILS - CONTINUED':reference,18,55,9,false,muted);
  doc.setDrawColor(227,229,232);doc.line(18,62,192,62);y=75;
 }
 function writeWrapped(value,{size=11,bold=false,color=ink,gap=5.5}={}){
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);
  const lines=doc.splitTextToSize(clean(value),174);
  for(const line of lines){if(y>267){doc.addPage();heading(true);}text(line,18,y,size,bold,color);y+=gap;}
 }
 heading();
 writeWrapped(gym.name,{size:21,bold:true,gap:9});
 y+=1;text(`Visit date: ${date}`,18,y,10,false,muted);y+=7;
 writeWrapped(`Technician: ${visit.technician_name}`,{size:10,color:muted,gap:5});y+=10;
 // Highlight settlement before the repair details.
 doc.setFillColor(...(paid?[249,239,241]:[237,246,240]));doc.roundedRect(18,y,174,35,3,3,'F');
 const statusColor=paid?red:[39,103,66];
 text(paid?'PAID SERVICE':'AMC COVERED',25,y+10,10,true,statusColor);
 text(paid?`INR ${Number(visit.charge||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`:'No charge for this visit',25,y+23,paid?22:17,true,statusColor);
 if(paid)text('Amount received',143,y+22,9,false,muted);
 y+=51;text('WORK COMPLETED',18,y,10,true,muted);y+=10;
 writeWrapped(visit.issue||(visit.reason==='Monthly AMC visit'?'Monthly AMC maintenance':visit.reason),{size:14,bold:true,gap:7});
 if(visit.notes?.trim()){y+=4;writeWrapped(visit.notes,{size:11,gap:6});}
 y+=14;if(y>267){doc.addPage();heading(true);}
 doc.setDrawColor(227,229,232);doc.line(18,y,192,y);y+=10;
 text('Thank you for choosing Sports Center.',18,y,10,false,muted);
 for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);text('SPORTS CENTER  /  SERVICE & MAINTENANCE',18,285,8,false,muted);doc.setFontSize(8);doc.text(`${i} / ${doc.getNumberOfPages()}`,192,285,{align:'right'});}
 return doc;
}
