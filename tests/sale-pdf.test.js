import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extractSaleItems,appendSaleItems} from '../src/sale-pdf-domain.js';
const fixture=async name=>JSON.parse(await readFile(new URL(`./fixtures/sale-${name}.json`,import.meta.url),'utf8'));
test('sample invoice extracts wrapped model names and net line amounts, excluding tax-inclusive rates',async()=>{
 const {items,total}=extractSaleItems(await fixture('invoice'));
 assert.equal(items.length,2);assert.equal(total,27400);
 assert.deepEqual(items[0],{name:'Aerofit Multi Functional Bench AF 2821',quantity:1,unit:'Pc',amount:22600,page:1});
 assert.equal(items[1].amount,4800);assert.equal(items[1].unit,'Nos');
});
test('sample quotation extracts all pages, discounted totals, kg quantities and barbell variants',async()=>{
 const {items,total,pageSummary}=extractSaleItems(await fixture('quotation'));
 assert.equal(items.length,22);assert.equal(total,1228426);
 assert.deepEqual(pageSummary.map(p=>p.items),[4,6,6,5,1,0,0]);
 assert.equal(items[0].quantity,2);assert.equal(items[0].amount,372000);
 assert.match(items[5].name,/Wrist Curl.*\(Assembled\)/);
 assert.equal(items[12].quantity,145);assert.equal(items[12].unit,'kg');assert.equal(items[12].amount,19575);
 assert.match(items[19].name,/20KG$/);assert.match(items[20].name,/25 KG$/);assert.match(items[21].name,/30 KG$/);
 assert.doesNotThrow(()=>appendSaleItems('',items));
});
test('three-page quotation reads later pages even when table headers appear only on page one',async()=>{
 const pages=(await fixture('quotation')).slice(0,3);
 const result=extractSaleItems(pages);
 assert.equal(result.items.length,16);
 assert.deepEqual(result.pageSummary.map(p=>p.items),[4,6,6]);
 assert.match(result.items.at(-1).name,/SUPPORTED ANGLE ROW/);
});
test('import appends existing goods and preserves amounts without truncation',()=>{
 const item={name:'AF 106 Treadmill',quantity:2,unit:'',amount:372000};
 assert.equal(appendSaleItems('Existing bench',[item]),'Existing bench\nAF 106 Treadmill | Qty: 2 | INR 3,72,000.00');
 assert.throws(()=>appendSaleItems('x'.repeat(3000),[item]),/limit/);
 assert.throws(()=>extractSaleItems([[]]),/scanned PDFs need OCR/);
});
test('quotation amount mismatch produces a review warning',async()=>{
 const pages=await fixture('quotation');
 pages[4].find(t=>t.str==='1228426').str='1228427.50';
 assert.ok(extractSaleItems(pages).warnings.some(w=>w.includes('differs')));
});
