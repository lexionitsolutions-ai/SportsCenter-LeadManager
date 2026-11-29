// Supports existing imported text as well as manually entered equipment lines.
// Keep the saved text unchanged: rows are a presentation of the original sale.
export function saleGoodsRows(goods) {
 const rows=[];
 for(const line of String(goods||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean)) {
  const pattern=/(.*?)\s*\|\s*Qty:\s*(\d+(?:\.\d+)?)\s*([^|]*?)\s*\|\s*INR\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;
  let end=0;
  for(const match of line.matchAll(pattern)) {
   const quantity=Number(match[2]),amount=Number(match[4].replaceAll(',',''));
   rows.push({name:match[1].trim(),quantity,unit:match[3].trim(),amount,unitPrice:quantity>0?Math.round(amount/quantity*100)/100:null});
   end=match.index+match[0].length;
  }
  const remainder=line.slice(end).trim();
  if(remainder)rows.push({name:remainder,quantity:null,unit:'',amount:null,unitPrice:null});
 }
 return rows;
}
const phoneKey=phone=>String(phone||'').replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'');
export function gymEquipmentSales(gym,sales=[]) {
 return sales.filter(s=>s.category!=='AMC renewal'&&(s.gym_id===gym.id||(!s.gym_id&&s.name?.trim().toLowerCase()===gym.name?.trim().toLowerCase()&&phoneKey(s.phone)&&phoneKey(s.phone)===phoneKey(gym.phone))))
  .sort((a,b)=>(b.delivery_date||'').localeCompare(a.delivery_date||''));
}
