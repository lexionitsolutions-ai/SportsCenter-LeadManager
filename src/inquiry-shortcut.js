const importKeys=new Set(['action','name','phone']);
const keyName=value=>value.normalize('NFKC').replace(/[\s\p{Cf}\u0000-\u001f\u007f-\u009f]/gu,'').replace(/^amp;/i,'').toLowerCase();

function decodePhone(value){
 let result=String(value||'');
 // URLSearchParams already decoded one layer. Some Shortcuts encode a variable twice.
 for(let i=0;i<2&&/%[0-9a-f]{2}/i.test(result);i++){
  try{const decoded=decodeURIComponent(result);if(decoded===result)break;result=decoded;}catch{break;}
 }
 return result;
}
export function normalizeImportedPhone(value){
 const phone=decodePhone(value).normalize('NFKC').replace(/[\s\p{Cf}\p{Pd}()\[\].\u2212\u0000-\u001f\u007f-\u009f]/gu,'');
 if(/^[6-9]\d{9}$/.test(phone))return phone;
 const indian=phone.match(/^(?:\+91|0091|91|0)([6-9]\d{9})$/);
 if(indian)return indian[1];
 // Preserve the previous format for explicitly international contacts.
 if(!phone.startsWith('+91')&&/^\+[1-9]\d{7,14}$/.test(phone))return phone;
 return '';
}
function fragmentParams(hash){
 let fragment=hash.replace(/^#/,'').replace(/^\?/, '');
 // Recover a whole encoded fragment without decoding escaped separators in a name.
 for(let i=0;i<2&&!fragment.includes('=')&&/%(?:25)*3d/i.test(fragment);i++){
  try{fragment=decodeURIComponent(fragment);}catch{break;}
 }
 return new URLSearchParams(fragment);
}
function values(params,key){return [...params].filter(([name])=>keyName(name)===key).map(([,value])=>value);}
function removeImportKeys(params){for(const key of [...params.keys()])if(importKeys.has(keyName(key)))params.delete(key);}

export function inquiryShortcut(input){
 let url;try{url=new URL(input);}catch{return null;}
 const sourceUrl=url.href,fragment=fragmentParams(url.hash),query=url.searchParams;
 const action=[...values(query,'action'),...values(fragment,'action')].find(value=>value.trim());
 // A consumed link has no query action. A later hash-only contact import still works.
 if(action?keyName(action)!=='new-inquiry':!(values(fragment,'name').length&&values(fragment,'phone').length))return null;
 const names=[...values(fragment,'name'),...values(query,'name')];
 const phones=[...values(fragment,'phone'),...values(query,'phone')];
 const name=names.map(value=>value.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim().slice(0,120)).find(Boolean)||'';
 const phone=phones.map(normalizeImportedPhone).find(Boolean)||'';
 const importError=(names.some(value=>value.trim())||phones.length)&&!phone?"The contact's phone number could not be read. Enter it below or choose the contact again.":'';
 const rawPhone=phones[0]||'';
 // Diagnostics contain counts only, never contact values or character-by-character data.
 const importCheck=importError?`CI3 fragment-phone=${values(fragment,'phone').length}; query-phone=${values(query,'phone').length}; characters=${[...rawPhone].length}; digits=${(rawPhone.match(/[0-9]/g)||[]).length}; spaces=${(rawPhone.match(/\s/g)||[]).length}; invisible=${(rawPhone.match(/\p{Cf}/gu)||[]).length}; letters=${(rawPhone.match(/\p{L}/gu)||[]).length}; percent=${(rawPhone.match(/%/g)||[]).length}`:'';
 // Capture both fields above before constructing a URL without contact details.
 removeImportKeys(query);
 if([...fragment.keys()].some(key=>importKeys.has(keyName(key)))){removeImportKeys(fragment);url.hash=fragment.toString();}
 return {sourceUrl,prefill:{name,phone},importError,importCheck,cleanUrl:url.href};
}

export function observeInquiryShortcuts(browser,onRequest){
 const capture=()=>onRequest(inquiryShortcut(browser.location.href));
 const visible=()=>{if(browser.document.visibilityState==='visible')capture();};
 const events=['hashchange','popstate','pageshow','focus'];
 for(const event of events)browser.addEventListener(event,capture);
 browser.document.addEventListener('visibilitychange',visible);
 capture();
 return ()=>{for(const event of events)browser.removeEventListener(event,capture);browser.document.removeEventListener('visibilitychange',visible);};
}
