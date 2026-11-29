import React from 'react';
import {saleGoodsRows,gymEquipmentSales} from '../shared/sale-goods';
import {dateLabel,money} from './domain';
import './goods-table.css';

export default function GoodsTable({goods,items,deliveryDate,compact=false}) {
 const rows=items||saleGoodsRows(goods);
 if(!rows.length)return <p className="form-hint">No equipment recorded.</p>;
 return <div className={`goods-table-wrap ${compact?'goods-compact':''}`}><table className="goods-table" aria-label="Equipment items"><thead><tr><th scope="col">Equipment / model</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Line amount</th>{deliveryDate!==undefined&&<th scope="col">Delivered on</th>}</tr></thead><tbody>{rows.map((item,index)=><tr key={index}><td data-label="Equipment / model">{item.name}</td><td data-label="Quantity">{item.quantity===null?'Not recorded':`${item.quantity}${item.unit?' '+item.unit:''}`}</td><td data-label="Unit price">{item.unitPrice!=null?money(item.unitPrice):item.quantity>0&&item.amount!=null?money(item.amount/item.quantity):'Not recorded'}</td><td data-label="Line amount">{item.amount===null?'Not recorded':money(item.amount)}</td>{deliveryDate!==undefined&&<td data-label="Delivered on">{deliveryDate?dateLabel(deliveryDate,{year:'numeric'}):'Not recorded'}</td>}</tr>)}</tbody></table></div>;
}
export function GymSetup({gym,sales=[]}) {
 const purchases=gymEquipmentSales(gym,sales);
 return <section className="gym-setup" aria-label="Gym equipment setup"><h3>Equipment setup &amp; delivery history</h3><p className="form-hint">Equipment and prices from this gym's recorded sales. Line amounts exclude separately charged taxes and delivery.</p>{purchases.length?purchases.map(s=><article key={s.id}><header><strong>{s.category}</strong><span>Delivery: {s.delivery_date?dateLabel(s.delivery_date,{year:'numeric'}):'Not recorded'}</span></header><GoodsTable goods={s.goods} deliveryDate={s.delivery_date||null}/><p className="form-hint">Sale total: {money(Number(s.amount_paid)+Number(s.pending_amount))} · Paid: {money(s.amount_paid)} · Pending: {money(s.pending_amount)}</p></article>):<p>No equipment sales are recorded for this gym yet. Record a sale for this gym to add its setup, prices and delivery date.</p>}</section>;
}
