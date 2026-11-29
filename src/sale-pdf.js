import {extractSaleItems} from './sale-pdf-domain.js';
export function validateSalePdf(file) {
 if(!/\.pdf$/i.test(file.name))throw Error('Choose a PDF bill or quotation.');
 if(!file.size||file.size>20*1024*1024)throw Error('Choose a PDF smaller than 20 MB.');
}
export async function openSalePdf(file) {
 validateSalePdf(file);
 const {getDocument,GlobalWorkerOptions}=await import('pdfjs-dist/build/pdf.mjs');
 const {default:workerUrl}=await import('pdfjs-dist/build/pdf.worker.mjs?url');
 GlobalWorkerOptions.workerSrc=workerUrl;
 return getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
}
export async function readSalePdf(file) {
 const task=await openSalePdf(file);
 try {
  const pdf=await task.promise;
  if(pdf.numPages>50)throw Error('Choose a PDF with 50 pages or fewer.');
  const pages=[];
  for(let n=1;n<=pdf.numPages;n++)pages.push((await (await pdf.getPage(n)).getTextContent()).items);
  return extractSaleItems(pages);
 }catch(e){
  if(e.name==='PasswordException')throw Error('This PDF is password protected. Upload an unlocked copy.');
  if(e.name==='InvalidPDFException')throw Error('This PDF could not be opened. Choose a valid PDF bill.');
  throw e;
 }finally{await task.destroy();}
}
