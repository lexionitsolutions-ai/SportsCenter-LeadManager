import test from 'node:test';
import assert from 'node:assert/strict';
import {inquiryShortcut,normalizeImportedPhone,observeInquiryShortcuts} from '../src/inquiry-shortcut.js';

const base='https://sports-center-lead-manager.vercel.app/';
const link=(name,phone)=>`${base}?action=new-inquiry#${new URLSearchParams({name,phone})}`;

test('existing shortcut fragments capture name and Indian phone together before cleanup',()=>{
 for(const name of ['Test Customer','A&B Fitness','Customer + Partner','100% Fitness','आदित्य पाटील','Zoë O\'Connor']){
  for(const phone of ['9876543210','+919876543210','+91 (98765) 43210','91-98765-43210','[98765] 43210','0091 9876543210']){
   const result=inquiryShortcut(link(name,phone));
   assert.deepEqual(result.prefill,{name,phone:'9876543210'});
   assert.equal(result.cleanUrl,base);
   assert.equal(result.importError,'');
   assert.ok(result.sourceUrl.includes('phone='));
  }
 }
 // Same structure as the supplied failing link: a literal space before &phone.
 assert.deepEqual(inquiryShortcut(`${base}?action=new-inquiry#name=Test%20Customer%20Example &phone=9876543210`).prefill,{name:'Test Customer Example',phone:'9876543210'});
});

test('imported phone normalization removes invisible marks and bounded extra encoding',()=>{
 for(const input of ['\u200e9876543210','\u2066+91\u00a098765\u202f43210\u2069','98\u200b765\u200d43210','+91−98765–43210','９８７６５４３２１０','09876543210',encodeURIComponent('+91 98765 43210'),encodeURIComponent(encodeURIComponent('+91 98765 43210'))]){
  assert.equal(normalizeImportedPhone(input),'9876543210');
  assert.equal(inquiryShortcut(link('Test Customer',input)).prefill.phone,'9876543210');
 }
 assert.equal(normalizeImportedPhone('+44 (7700) 900123'),'+447700900123');
 for(const invalid of ['','wrong','9876543210 or 8765432109','12345','%E0%A4%A','+91 123','+91 1234567890'])assert.equal(normalizeImportedPhone(invalid),'');
});

test('query fallback, fragment precedence and malformed-but-recoverable parameters',()=>{
 assert.deepEqual(inquiryShortcut(`${base}?action=new-inquiry&name=Query%20Customer&phone=%2B919876543210`).prefill,{name:'Query Customer',phone:'9876543210'});
 assert.deepEqual(inquiryShortcut(`${base}?action=new-inquiry&phone=9876543210#name=Fragment%20Customer`).prefill,{name:'Fragment Customer',phone:'9876543210'});
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry&phone=9876543210#name=Customer&phone=invalid`).prefill.phone,'9876543210');
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry&phone=8765432109#name=Customer&phone=9876543210`).prefill.phone,'9876543210');
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry#name=Customer&%20phone%20=9876543210`).prefill.phone,'9876543210');
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry#name=Customer&amp;phone=9876543210`).prefill.phone,'9876543210');
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry#?name=Customer&phone=9876543210`).prefill.phone,'9876543210');
 assert.deepEqual(inquiryShortcut(`${base}?action=new-inquiry#${encodeURIComponent('name=Test%20Customer&phone=9876543210')}`).prefill,{name:'Test Customer',phone:'9876543210'});
 assert.deepEqual(inquiryShortcut(`${base}?action=new-inquiry#${encodeURIComponent(encodeURIComponent('name=Test%20Customer&phone=9876543210'))}`).prefill,{name:'Test Customer',phone:'9876543210'});
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry&name=Query%20Customer&phone=9876543210#name=%E2%80%8E`).prefill.name,'Query Customer');
 const result=inquiryShortcut(`${base}?action=new-inquiry&view=list&name=Query&phone=8765432109#name=Customer&phone=9876543210&section=sales`);
 assert.equal(result.cleanUrl,`${base}?view=list#section=sales`);
});

test('blank links, hash-only repeats, invalid numbers and unrelated URLs are handled safely',()=>{
 assert.deepEqual(inquiryShortcut(`${base}?action=new-inquiry`).prefill,{name:'',phone:''});
 assert.equal(inquiryShortcut(`${base}#name=Customer&phone=9876543210`).prefill.phone,'9876543210');
 assert.equal(inquiryShortcut(`${base}#action=new-inquiry&name=Customer&phone=9876543210`).prefill.phone,'9876543210');
 const invalid=inquiryShortcut(link('Customer','invalid'));
 assert.equal(invalid.prefill.phone,'');assert.ok(invalid.importError);assert.equal(invalid.cleanUrl,base);
 assert.equal(inquiryShortcut(`${base}?action=new-inquiry#section`).cleanUrl,`${base}#section`);
 assert.equal(inquiryShortcut(link('X'.repeat(300),'9876543210')).prefill.name.length,120);
 for(const input of [base,'not a URL',`${base}#section`,`${base}?action=other#name=Customer&phone=9876543210`])assert.equal(inquiryShortcut(input),null);
});

test('observer captures initial load and later Safari navigation/resume events, and cleans up',()=>{
 const browser=new EventTarget();browser.location={href:link('First Customer','9876543210')};browser.document=new EventTarget();browser.document.visibilityState='visible';
 const captures=[];const stop=observeInquiryShortcuts(browser,request=>captures.push(request));
 assert.equal(captures.length,1);assert.equal(captures[0].prefill.name,'First Customer');
 for(const event of ['hashchange','popstate','pageshow','focus']){
  browser.location.href=link(`Customer ${event}`,'+91 87654 32109');browser.dispatchEvent(new Event(event));
  assert.deepEqual(captures.at(-1).prefill,{name:`Customer ${event}`,phone:'8765432109'});
 }
 browser.location.href=link('Resumed Customer','9876543210');browser.document.visibilityState='hidden';browser.document.dispatchEvent(new Event('visibilitychange'));assert.notEqual(captures.at(-1).prefill.name,'Resumed Customer');
 browser.document.visibilityState='visible';browser.document.dispatchEvent(new Event('visibilitychange'));assert.equal(captures.at(-1).prefill.name,'Resumed Customer');
 browser.location.href=base;browser.dispatchEvent(new Event('popstate'));assert.equal(captures.at(-1),null);
 const count=captures.length;stop();browser.dispatchEvent(new Event('hashchange'));browser.document.dispatchEvent(new Event('visibilitychange'));assert.equal(captures.length,count);
});

test('failed imports expose format counts without disclosing contact values',()=>{
 const missing=inquiryShortcut(`${base}?action=new-inquiry#name=Private%20Customer`);
 assert.ok(missing.importCheck.includes('fragment-phone=0'));
 const invalid=inquiryShortcut(link('Private Customer','bad value'));
 assert.ok(invalid.importCheck.includes('fragment-phone=1'));
 assert.ok(invalid.importCheck.includes('letters=8'));
 for(const result of [missing,invalid]){
  assert.ok(!result.importCheck.includes('Private'));
  assert.ok(!result.importCheck.includes('Customer'));
  assert.ok(!result.importCheck.includes('bad value'));
 }
 assert.equal(inquiryShortcut(link('Private Customer','9876543210')).importCheck,'');
});
