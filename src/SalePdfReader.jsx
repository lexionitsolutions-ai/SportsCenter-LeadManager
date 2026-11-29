import React,{useEffect,useRef,useState} from 'react';
import {openSalePdf} from './sale-pdf';

function PdfPage({doc,number,zoom,scroller}) {
 const wrapper=useRef(),canvas=useRef(),[visible,setVisible]=useState(false),[status,setStatus]=useState('waiting'),[ratio,setRatio]=useState(595/842);
 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{root:scroller.current,rootMargin:'400px'});
  observer.observe(wrapper.current);return()=>observer.disconnect();
 },[scroller]);
 useEffect(()=>{
  if(!visible)return;
  let disposed=false,renderTask;
  setStatus('loading');
  (async()=>{
   try{
    const page=await doc.getPage(number);
    if(disposed)return;
    const viewport=page.getViewport({scale:zoom*1.25}),element=canvas.current;
    setRatio(viewport.width/viewport.height);
    element.width=Math.ceil(viewport.width);element.height=Math.ceil(viewport.height);
    renderTask=page.render({canvasContext:element.getContext('2d'),viewport});
    await renderTask.promise;
    if(!disposed)setStatus('ready');
   }catch(e){if(!disposed&&e.name!=='RenderingCancelledException')setStatus('error');}
  })();
  return()=>{disposed=true;renderTask?.cancel();};
 },[doc,number,visible,zoom]);
 return <section ref={wrapper} className="pdf-document-page" data-pdf-page={number} aria-label={`PDF page ${number}`}>
  <h4>Page {number} of {doc.numPages}</h4>
  {status==='error'?<p role="alert">Page {number} could not be displayed.</p>:<div className="pdf-page-sheet" style={{aspectRatio:ratio,width:`${zoom*100}%`}} aria-busy={status!=='ready'}>
   {status!=='ready'&&<p>Loading page {number}...</p>}
   <canvas ref={canvas} aria-label={`Quotation page ${number}`} role="img" style={{visibility:status==='ready'?'visible':'hidden'}}/>
  </div>}
 </section>;
}
export default function SalePdfReader({file}) {
 const scroller=useRef(),[doc,setDoc]=useState(null),[page,setPage]=useState(1),[zoom,setZoom]=useState(1),[error,setError]=useState('');
 useEffect(()=>{
  let disposed=false,task;
  (async()=>{
   try{
    task=await openSalePdf(file);
    if(disposed){await task.destroy();return;}
    const pdf=await task.promise;
    if(pdf.numPages>50)throw Error('Choose a PDF with 50 pages or fewer.');
    if(!disposed)setDoc(pdf);
   }catch(e){if(!disposed)setError(e.name==='PasswordException'?'Upload an unlocked PDF to view its pages.':'This PDF could not be displayed.');}
  })();
  return()=>{disposed=true;task?.destroy();};
 },[file]);
 function goTo(number){
  setPage(number);
  const container=scroller.current,target=container?.querySelector(`[data-pdf-page="${number}"]`);
  if(target)container.scrollTo({top:target.getBoundingClientRect().top-container.getBoundingClientRect().top+container.scrollTop-container.clientTop,behavior:'instant'});
 }
 function onScroll(){
  const container=scroller.current,top=container.getBoundingClientRect().top;
  const pages=[...container.querySelectorAll('[data-pdf-page]')];
  const current=pages.find(el=>el.getBoundingClientRect().bottom>top+60);
  if(current)setPage(Number(current.dataset.pdfPage));
 }
 return <section className="sale-pdf-reader" aria-label="Built-in PDF reader">
  <p><strong>{file.name}</strong></p>
  <p className="form-hint">All {doc?.numPages||'...'} pages are shown below. Scroll inside the PDF or jump to a page. Extraction reads every page automatically.</p>
  <div className="sale-pdf-controls">
   <button type="button" className="button secondary compact" disabled={!doc||page===1} onClick={()=>goTo(page-1)}>Previous page</button>
   <span aria-live="polite">Page {page} of {doc?.numPages||'...'}</span>
   <button type="button" className="button secondary compact" disabled={!doc||page===doc.numPages} onClick={()=>goTo(page+1)}>Next page</button>
   {doc&&<label>Go to page <select aria-label="Go to PDF page" value={page} onChange={e=>goTo(Number(e.target.value))}>{Array.from({length:doc.numPages},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>}
   <label>Zoom <select aria-label="PDF zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value={1}>Fit width</option><option value={1.5}>150%</option><option value={2}>200%</option></select></label>
  </div>
  {!doc&&!error&&<p role="status">Loading PDF...</p>}
  {error&&<p role="alert" className="error-banner">{error}</p>}
  <div ref={scroller} className="sale-pdf-pages" onScroll={onScroll}>{doc&&Array.from({length:doc.numPages},(_,index)=><PdfPage key={index+1} doc={doc} number={index+1} zoom={zoom} scroller={scroller}/>)}</div>
 </section>;
}
