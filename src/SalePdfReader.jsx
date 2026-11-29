import React,{useEffect,useRef,useState} from 'react';
import {openSalePdf} from './sale-pdf';

export default function SalePdfReader({file}) {
 const canvas=useRef(),[doc,setDoc]=useState(null),[page,setPage]=useState(1),[zoom,setZoom]=useState(1),[error,setError]=useState(''),[rendering,setRendering]=useState(true);
 useEffect(()=>{
  let disposed=false,task;
  (async()=>{
   try{
    task=await openSalePdf(file);
    if(disposed){await task.destroy();return;}
    const pdf=await task.promise;
    if(pdf.numPages>50)throw Error('Choose a PDF with 50 pages or fewer.');
    if(!disposed)setDoc(pdf);
   }catch(e){if(!disposed){setRendering(false);setError(e.name==='PasswordException'?'Upload an unlocked PDF to view its pages.':'This PDF could not be displayed.');}}
  })();
  return()=>{disposed=true;task?.destroy();};
 },[file]);
 useEffect(()=>{
  if(!doc)return;
  let disposed=false,renderTask;
  setRendering(true);setError('');
  (async()=>{
   try{
    const pdfPage=await doc.getPage(page);
    if(disposed)return;
    const viewport=pdfPage.getViewport({scale:zoom*1.25}),element=canvas.current;
    element.width=Math.ceil(viewport.width);element.height=Math.ceil(viewport.height);
    renderTask=pdfPage.render({canvasContext:element.getContext('2d'),viewport});
    await renderTask.promise;
   }catch(e){if(!disposed&&e.name!=='RenderingCancelledException')setError('This page could not be displayed. Try another page.');}
   finally{if(!disposed)setRendering(false);}
  })();
  return()=>{disposed=true;renderTask?.cancel();};
 },[doc,page,zoom]);
 return <section className="sale-pdf-reader" aria-label="Built-in PDF reader">
  <p><strong>{file.name}</strong></p>
  <div className="sale-pdf-controls">
   <button type="button" className="button secondary compact" disabled={!doc||page===1} onClick={()=>setPage(p=>p-1)}>Previous page</button>
   <span aria-live="polite">Page {page} of {doc?.numPages||'…'}</span>
   <button type="button" className="button secondary compact" disabled={!doc||page===doc.numPages} onClick={()=>setPage(p=>p+1)}>Next page</button>
   <label>Zoom <select aria-label="PDF zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value={1}>Fit width</option><option value={1.5}>150%</option><option value={2}>200%</option></select></label>
  </div>
  {rendering&&<p role="status">Loading PDF page…</p>}
  {error&&<p role="alert" className="error-banner">{error}</p>}
  <div className="sale-pdf-page" style={{'--pdf-zoom':zoom}} aria-busy={rendering}><canvas ref={canvas} aria-label={`Quotation page ${page}`} role="img" style={{visibility:rendering||error?'hidden':'visible'}}/></div>
 </section>;
}
