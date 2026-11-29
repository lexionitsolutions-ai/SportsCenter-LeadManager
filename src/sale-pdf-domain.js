// Only table text is interpreted as data. PDF prose never supplies instructions.
const number = text => /^\d[\d,]*(?:\.\d{1,2})?$/.test(text.trim()) ? Number(text.replaceAll(',', '')) : null;
const compact = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
export function pdfLines(items) {
 const lines=[];
 for(const item of items.filter(i=>i.str?.trim()).sort((a,b)=>b.transform[5]-a.transform[5]||a.transform[4]-b.transform[4])) {
  const y=item.transform[5];let line=lines.find(l=>Math.abs(l.y-y)<3);
  if(!line){line={y,cells:[]};lines.push(line);}line.cells.push({text:item.str.trim(),x:item.transform[4],width:item.width||0});
 }
 return lines.map(l=>({...l,cells:l.cells.sort((a,b)=>a.x-b.x)}));
}
const textOf = cells => cells.map(c=>c.text).join(' ').trim();
export function extractSaleItems(pages) {
 const items=[],warnings=[];let quoteColumns,quotedTotal;
 for(const [pageIndex,page] of pages.entries()) {
  const lines=pdfLines(page),cells=lines.flatMap(l=>l.cells);
  if(!cells.length){warnings.push(`Page ${pageIndex+1} has no readable text. Check whether it contains any additional items.`);continue;}
  const header=lines.find(l=>l.cells.some(c=>c.text==='Quantity')&&l.cells.some(c=>c.text==='Amount'));
  if(header) {
   const at=t=>header.cells.find(c=>c.text===t)?.x;
   const hsn=at('HSN/SAC'),qty=at('Quantity'),rate=header.cells.filter(c=>c.text==='Rate').sort((a,b)=>a.x-b.x)[0]?.x,amount=at('Amount');
   if(hsn==null||rate==null)continue;
   const body=lines.filter(l=>l.y<header.y-15);
   for(let i=0;i<body.length;i++) {
    const row=body[i],q=textOf(row.cells.filter(c=>c.x>=qty-5&&c.x<rate-10));
    const quantity=q.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)?$/i);
    const price=number(textOf(row.cells.filter(c=>c.x>=amount-5)));
    if(!quantity||price===null)continue;
    const nameCells=row.cells.filter(c=>c.x>header.cells[0].x+10&&c.x<hsn-5);
    let name=textOf(nameCells);
    for(let j=i+1;j<body.length;j++) {
     const next=body[j];
     if(row.y-next.y>30||next.cells.some(c=>c.x>=hsn-5))break;
     name+=' '+textOf(next.cells.filter(c=>c.x>header.cells[0].x+10&&c.x<hsn-5));
    }
    if(name.trim())items.push({name:name.trim(),quantity:Number(quantity[1]),unit:quantity[2]||'',amount:price,page:pageIndex+1});
   }
   continue;
  }
  const qtyHeader=cells.find(c=>/^QTY$/i.test(c.text)),mrp=cells.find(c=>c.text==='MRP'),discount=cells.find(c=>c.text==='Discount Price'),total=cells.find(c=>c.text==='Total');
  if(qtyHeader&&mrp&&discount&&total)quoteColumns={qty:qtyHeader.x,mrp:mrp.x,discount:discount.x,total:total.x,model:cells.find(c=>c.text==='MOD. No.')?.x};
  if(!quoteColumns)continue;
  const c=quoteColumns,descriptionLeft=c.mrp-(c.total-c.mrp)*1.35;
  const totalLine=lines.find(l=>l.cells.some(t=>/^TOTAL$/i.test(t.text)));
  if(totalLine)quotedTotal=number(textOf(totalLine.cells.filter(t=>t.x>=c.total-5)));
  const anchors=lines.filter(l=>l.cells.some(t=>t.x>=c.qty-5&&t.x<c.discount-3&&/^\d+(?:\.\d+)?(?:\s*kg)?$/i.test(t.text)));
  for(const row of anchors) {
   const quantityCell=row.cells.find(t=>t.x>=c.qty-5&&t.x<c.discount-3&&/^\d+(?:\.\d+)?(?:\s*kg)?$/i.test(t.text));
   const amountCell=row.cells.find(t=>t.x>=c.total-5&&number(t.text)!==null);
   if(!amountCell)continue;
   const modelCells=cells.filter(t=>Math.abs(t.x-c.model)<5&&Math.abs(lines.find(l=>l.cells.includes(t)).y-row.y)<65);
   modelCells.sort((a,b)=>Math.abs(lines.find(l=>l.cells.includes(a)).y-row.y)-Math.abs(lines.find(l=>l.cells.includes(b)).y-row.y));
   const model=modelCells[0]?.text;
   if(!model)continue;
   const descriptions=lines.filter(l=>l.y>=row.y-5&&l.y<=row.y+90).map(l=>({y:l.y,text:textOf(l.cells.filter(t=>t.x>=descriptionLeft&&t.x<c.mrp-8))}));
   const title=descriptions.find(d=>compact(d.text).startsWith(compact(model)));
   let name=title?.text||model;
   if(title){const wrap=descriptions.find(d=>d.y<title.y&&title.y-d.y<12&&/^\(/.test(d.text));if(wrap)name+=' '+wrap.text;}
   const [,q,unit='']=quantityCell.text.match(/^(\d+(?:\.\d+)?)\s*(kg)?$/i);
   const amount=number(amountCell.text),unitPrice=number(textOf(row.cells.filter(t=>t.x>=c.discount-3&&t.x<c.total-5)).replace(/\s*PER KG$/i,''));
   if(unitPrice!==null&&Math.abs(Number(q)*unitPrice-amount)>1)warnings.push(`Check the quantity and amount for ${name} (page ${pageIndex+1}).`);
   items.push({name,quantity:Number(q),unit,amount,page:pageIndex+1});
  }
 }
 if(!items.length)throw Error('No machine rows could be read. Use a text-based invoice or quotation in a supported layout; scanned PDFs need OCR.');
 const total=Math.round(items.reduce((sum,i)=>sum+i.amount,0)*100)/100;
 if(quotedTotal!=null&&Math.abs(quotedTotal-total)>1)warnings.push('The extracted goods subtotal differs from the quotation total. Check for missing rows or additional charges.');
 const pageSummary=pages.map((page,index)=>({page:index+1,items:items.filter(item=>item.page===index+1).length,hasText:page.some(item=>item.str?.trim())}));
 return {items,warnings,total,pageSummary};
}
export function appendSaleItems(goods,items) {
 const money=n=>new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
 const added=items.map(i=>`${i.name} | Qty: ${i.quantity}${i.unit?' '+i.unit:''} | INR ${money(i.amount)}`).join('\n');
 const result=[goods.trim(),added].filter(Boolean).join('\n');
 if(result.length>3000)throw Error('These items exceed the 3,000-character goods limit. Shorten the existing goods or import fewer items.');
 return result;
}
