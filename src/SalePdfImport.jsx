import React,{useRef,useState} from 'react';
import {readSalePdf,validateSalePdf} from './sale-pdf';
import SalePdfReader from './SalePdfReader';
import {appendSaleItems} from './sale-pdf-domain';
import {money} from './domain';
import GoodsTable from './GoodsTable';
export default function SalePdfImport({goods,onAdd,onBusy}) {
 const [reading,setReading]=useState(false),[preview,setPreview]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const active=useRef(0);
 const [source,setSource]=useState(null);
 React.useEffect(()=>()=>{active.current++;onBusy(false);},[onBusy]);
 async function upload(e){
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{validateSalePdf(file);}catch(e){setError(e.message);return;}
  setSource({file,id:active.current+1});
  const request=++active.current;setReading(true);onBusy(true);setPreview(null);setError('');setNotice('');
  try{const result=await readSalePdf(file);if(active.current===request)setPreview({...result,filename:file.name});}
  catch(e){if(active.current===request)setError(e.message);}
  finally{if(active.current===request){setReading(false);onBusy(false);}}
 }
 function add(){try{onAdd(appendSaleItems(goods,preview.items));setNotice(`Added ${preview.items.length} items from ${preview.filename}. Review the goods before saving.`);setPreview(null);setError('');}catch(e){setError(e.message);}}
 return <section className="sale-pdf-import wide" aria-label="Import goods from PDF">
  <label className="field"><span>Upload machinery bill / quotation (PDF)</span><input type="file" accept=".pdf,application/pdf" disabled={reading} onChange={upload}/></label>
  <p className="form-hint">Read machine names, quantities and line amounts. PDF stays on this device. Payment fields are entered separately.</p>
  {source&&<details className="sale-pdf-source" open><summary>Read uploaded PDF</summary><SalePdfReader key={source.id} file={source.file}/></details>}
  {reading&&<p role="status">Reading PDF…</p>}
  {error&&<p className="error-banner" role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {preview&&<><p><strong>{preview.filename}</strong> · {preview.items.length} items found</p><p role="status">Read all {preview.pageSummary.length} PDF pages. {preview.items.length} items extracted in total.</p><ul className="pdf-page-summary" aria-label="Extraction by page">{preview.pageSummary.map(p=><li key={p.page}>Page {p.page}: {p.items} items{!p.hasText?' (no readable text)':''}</li>)}</ul><GoodsTable items={preview.items}/><p>Goods subtotal: <strong>{money(preview.total)}</strong>. Taxes and other charges excluded.</p>{preview.warnings.map(w=><p key={w} role="status">{w}</p>)}<p className="form-hint">Check the extracted rows, then add them to the editable goods field.</p><div className="business-actions"><button type="button" className="button secondary compact" onClick={()=>{setPreview(null);setError('');}}>Discard import</button><button type="button" className="button primary compact" onClick={add}>Add items to sale of goods</button></div></>}
 </section>;
}
