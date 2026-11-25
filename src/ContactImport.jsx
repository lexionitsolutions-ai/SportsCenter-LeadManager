import React,{useState} from 'react';
import {ContactRound,ArrowUpRight} from 'lucide-react';
import './contact-import.css';

function phoneValue(value){const raw=String(value||'').trim().replace(/[\s().-]/g,'');return /^\+?\d{7,15}$/.test(raw)?raw:'';}
export default function ContactImport({onSelect}){
 const [help,setHelp]=useState(false),[error,setError]=useState(''),[contact,setContact]=useState(null),[busy,setBusy]=useState(false);
 const supported=Boolean(navigator.contacts?.select&&window.isSecureContext);
 const iphone=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 async function choose(){
  setError('');setContact(null);
  if(!supported){setHelp(v=>!v);return;}
  setBusy(true);
  try{
   const selected=await navigator.contacts.select(['name','tel'],{multiple:false});
   const item=selected?.[0];if(!item)return;
   const name=String(item.name?.[0]||'').trim().slice(0,120),phones=[...new Set((item.tel||[]).map(phoneValue).filter(Boolean))];
   if(!phones.length){setError('This contact has no usable phone number. Choose another contact.');return;}
   if(phones.length===1){onSelect({name,phone:phones[0]});setHelp(false);}else setContact({name,phones});
  }catch(e){if(e.name!=='AbortError'){setError('Could not open contacts. Check contact permissions, or use the shortcut below.');setHelp(true);}}
  finally{setBusy(false);}
 }
 return <div className="contact-import wide"><button className="button secondary contact-import-trigger" type="button" onClick={choose} disabled={busy} aria-expanded={help||Boolean(contact)}><ContactRound size={17}/>{busy?'Opening contacts...':'Choose contact'}</button>
 {contact&&<label className="field contact-number-choice"><span>Choose phone number for {contact.name||'this contact'}</span><select aria-label="Choose contact phone number" defaultValue="" onChange={e=>{onSelect({name:contact.name,phone:e.target.value});setContact(null);}}><option value="" disabled>Select a number</option>{contact.phones.map(phone=><option key={phone}>{phone}</option>)}</select></label>}
 {error&&<p className="contact-import-error" role="alert">{error}</p>}
 {help&&<div className="contact-import-help"><strong>{iphone?'Add an iPhone contact':'Add a phone contact'}</strong><p>{supported?'Contact access is unavailable right now. Your New Inquiry shortcut can select a contact and open a prefilled form.':'This browser cannot open your phone book directly. Your New Inquiry shortcut can select a contact and open a prefilled form.'}</p><a className="button primary compact" href="shortcuts://run-shortcut?name=New%20Inquiry">Open iPhone Shortcut<ArrowUpRight size={15}/></a><p className="contact-import-caption">Select a contact before entering the remaining inquiry details.</p><details><summary>Set up the shortcut once</summary><ol><li>Open Shortcuts and create a shortcut named <b>New Inquiry</b>.</li><li>Add <b>Select Contact</b> with multiple selection off.</li><li>Add <b>Get Details of Contacts</b> → <b>Name</b> from the selected contact, then <b>URL Encode</b>, then <b>Set Variable</b> named <b>EncodedName</b>.</li><li>Add <b>Get Details of Contacts</b> → <b>Phone Numbers</b> from the contact in step 2, then <b>Choose from List</b>, then <b>URL Encode</b>, then <b>Set Variable</b> named <b>EncodedPhone</b>.</li><li>Add <b>URL</b> with the address below. Insert EncodedName and EncodedPhone using the blue variables.</li></ol><code>https://sports-center-lead-manager.vercel.app/?action=new-inquiry#name=[EncodedName]&amp;phone=[EncodedPhone]</code><p>Keep the address on one line, with no literal spaces before <code>&amp;phone=</code>. The encoded name can contain <code>%20</code>.</p><p>If building the address with a Text action, add <b>Replace Text</b> after it: turn on Regular Expression, find <code>{String.raw`\s+`}</code>, and leave the replacement empty. Then add <b>URL</b> using Updated Text. Set <b>Open URLs</b> to the output of that URL action.</p><p>Run once and allow Contacts access. Then return here and tap Open iPhone Shortcut.</p></details><p className="contact-import-caption">You can also copy a number from Contacts and paste it into Contact number.</p></div>}
 </div>;
}
