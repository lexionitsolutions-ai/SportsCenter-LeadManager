import assert from 'node:assert/strict';

// Install Playwright in your test environment, or set PLAYWRIGHT_MODULE to its module URL.
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const demo=process.env.SHORTCUT_DEMO_ORIGIN||'http://127.0.0.1:5178';
const auth=process.env.SHORTCUT_AUTH_ORIGIN||'http://127.0.0.1:5177';
const contactUrl=(origin,name,phone)=>`${origin}/?action=new-inquiry#${new URLSearchParams({name,phone})}`;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function eventually(check){let failure;for(let i=0;i<200;i++){try{await check();return;}catch(error){failure=error;await sleep(25);}}throw failure;}
async function fields(page,name,phone){await eventually(async()=>{assert.equal(await page.getByLabel('Customer name',{exact:true}).inputValue({timeout:1000}),name);assert.equal(await page.getByLabel('Contact number',{exact:true}).inputValue({timeout:1000}),phone);});}
async function navigateInTab(page,url,event='hashchange'){
 await page.evaluate(({url,event})=>{history.replaceState(history.state,'',url);dispatchEvent(new Event(event));},{url,event});
}

for(const [engine,type] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await type.launch({headless:true,...(engine==='chromium'&&process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(demo+'/');await page.locator('.bottom-navigation').waitFor();
  const originalCount=await page.evaluate(async()=>{const {readDemo}=await import('/src/demo-database.js');return (await readDemo()).inquiries.length;});
  const scenarios=[
   ['Test Customer','9876543210'],['Second Customer','+91 87654 32109'],
   ['A&B Fitness','[98765] 43210'],['Customer + Partner','91-98765-43210'],
   ['आदित्य पाटील','\u2066+91\u00a098765\u202f43210\u2069'],
   ['Zoë O\'Connor',encodeURIComponent('+91 98765 43210')]
  ];
  for(const [index,[name,phone]] of scenarios.entries()){
   await page.goto(contactUrl(demo,name,phone));
   await fields(page,name,index===1?'8765432109':'9876543210');
   assert.equal(new URL(page.url()).search,'');assert.equal(new URL(page.url()).hash,'');
  }
  await page.goto(`${demo}/?action=new-inquiry#name=Reused%20Customer`);
  await fields(page,'Reused Customer','');
  // Exact pre-fix reproduction: late phone delivery to an already mounted form.
  await page.evaluate(()=>{location.hash='name=Reused%20Customer&phone=9876543210';});
  await fields(page,'Reused Customer','9876543210');
  assert.equal(await page.getByRole('alert').count(),0);
  await page.getByLabel('Contact number',{exact:true}).fill('');
  await navigateInTab(page,contactUrl(demo,'Reused Customer','+91 87654 32109'));
  await fields(page,'Reused Customer','8765432109');
  // New names/numbers must replace an open form together, rather than reuse its state.
  for(const event of ['hashchange','popstate','pageshow','focus']){
   await navigateInTab(page,contactUrl(demo,`Customer ${event}`,'98765 43210'),event);
   await fields(page,`Customer ${event}`,'9876543210');
  }
  await page.getByRole('button',{name:'Close dialog',exact:true}).click();
  await navigateInTab(page,contactUrl(demo,'Resumed Customer','9876543210'),'pageshow');
  await fields(page,'Resumed Customer','9876543210');
  await page.getByLabel('Customer name',{exact:true}).fill('User edited name');
  await page.getByLabel('Contact number',{exact:true}).fill('8765432109');
  // Duplicate resume notifications after cleanup must preserve the user's edits.
  await page.evaluate(()=>{dispatchEvent(new Event('focus'));dispatchEvent(new Event('pageshow'));document.dispatchEvent(new Event('visibilitychange'));});
  await fields(page,'User edited name','8765432109');
  await navigateInTab(page,`${demo}/?action=new-inquiry&name=Query%20Customer&phone=%2B919876543210`,'popstate');
  await fields(page,'Query Customer','9876543210');
  await page.evaluate(()=>{location.hash='name=Old%20Contact&phone=8765432109';location.hash='name=Latest%20Contact&phone=9876543210';});
  await fields(page,'Latest Contact','9876543210');
  const count=await page.evaluate(async()=>{const {readDemo}=await import('/src/demo-database.js');return (await readDemo()).inquiries.length;});
  assert.equal(count,originalCount,'importing contacts must not save inquiries');assert.deepEqual(errors,[]);
  await context.close();

  for(const role of ['admin','salesperson','technician']){
   const signedOut=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   const p=await signedOut.newPage(),actor='00000000-0000-0000-0000-000000000099';
   const payload={sub:actor,aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600};
   const token=`${Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.test-signature`;
   const user={id:actor,aud:'authenticated',role:'authenticated',email:'test@example.invalid',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
   let releaseProfile,startedProfile;const gate=new Promise(resolve=>releaseProfile=resolve),profileStarted=new Promise(resolve=>startedProfile=resolve);let inquiryWrites=0;
   await p.route('https://shortcut-auth.example/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.pathname==='/auth/v1/token')return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({access_token:token,refresh_token:'test-refresh-token',token_type:'bearer',expires_in:3600,user})});
    if(url.pathname==='/auth/v1/user')return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(user)});
    if(url.pathname==='/rest/v1/profiles'){startedProfile();await gate;return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({id:actor,name:'Test Staff',role})});}
    if(url.pathname==='/rest/v1/inquiries'&&request.method()!=='GET')inquiryWrites++;
    return route.fulfill({status:200,headers,contentType:'application/json',body:'[]'});
   });
   await p.goto(contactUrl(auth,'Before Login','9876543210'));await p.getByRole('heading',{name:'Sign in.',exact:true}).waitFor();
   assert.ok(new URL(p.url()).hash.includes('phone='),'do not consume the contact while signed out');
   await p.getByLabel('Phone number',{exact:true}).fill('9999999999');await p.getByLabel('Password',{exact:true}).fill('TestOnlyPassword123');await p.getByRole('button',{name:'Sign in',exact:true}).click();
   await Promise.race([profileStarted,sleep(10000).then(()=>{throw Error('Mocked sign-in did not reach profile loading');})]);
   await navigateInTab(p,contactUrl(auth,'Latest While Signing In','+91 87654 32109'));
   assert.ok(new URL(p.url()).hash.includes('phone='));releaseProfile();
   if(role==='technician'){
    await p.getByText('Only sales staff can create inquiries.',{exact:true}).waitFor();assert.equal(await p.getByLabel('Customer name',{exact:true}).count(),0);
   }else await fields(p,'Latest While Signing In','8765432109');
   assert.equal(inquiryWrites,0,'the import must not submit an inquiry');await signedOut.close();
  }
  console.log(`${engine}: PASS initial/formatted imports, existing tab, hash/history/resume events, repeated open-modal imports, query fallback, auth deferral/roles and no automatic saves.`);
 }finally{await browser.close();}
}
