import test from 'node:test';
import assert from 'node:assert/strict';
import {saleGoodsRows,gymEquipmentSales} from '../shared/sale-goods.js';
test('existing imported sales become distinct equipment rows with original quantities and prices',()=>{
 const goods='Treadmill | Qty: 2 | INR 3,72,000.00\nDumbbells | Qty: 145 kg | INR 19,575.00\nManual bench';
 const rows=saleGoodsRows(goods);
 assert.equal(rows.length,3);
 assert.deepEqual(rows[0],{name:'Treadmill',quantity:2,unit:'',amount:372000,unitPrice:186000});
 assert.deepEqual(rows[1],{name:'Dumbbells',quantity:145,unit:'kg',amount:19575,unitPrice:135});
 assert.equal(rows[2].name,'Manual bench');assert.equal(rows[2].amount,null);
 assert.equal(saleGoodsRows(goods.replaceAll('\n',' ')).length,3);
});
test('gym setup includes linked purchases, excludes renewals and other gyms, and sorts delivery history',()=>{
 const gym={id:'gym1',name:'Test Gym',phone:'9876543210'};
 const sales=[
  {id:'first',gym_id:'gym1',category:'Gym equipments',delivery_date:'2026-01-01'},
  {id:'latest',gym_id:null,name:'Test Gym',phone:'+91 9876543210',category:'Gym equipments',delivery_date:'2026-09-01'},
  {id:'renewal',gym_id:'gym1',category:'AMC renewal'},
  {id:'other',gym_id:'gym2',name:'Test Gym',phone:'9876543210',category:'Gym equipments'},
  {id:'same-name',name:'Test Gym',phone:'9999999999',category:'Gym equipments'}
 ];
 assert.deepEqual(gymEquipmentSales(gym,sales).map(s=>s.id),['latest','first']);
});
