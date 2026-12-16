/** Synthetic metadata only. Never opens a production account or writes activity. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'./node_modules/playwright');
const origin=process.env.WRITING_TEST_ORIGIN||'http://localhost:4175';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const dayShift=(date,n)=>{const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+n);return value.toISOString().slice(0,10);};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1100},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});context.setDefaultTimeout(15000);
  await context.addInitScript(()=>{localStorage.setItem('uno-writing-theme','light');localStorage.setItem('uno-writing-language','en');});
  let owner=A,paid=true,signed=false,timezone='America/Chicago',date='2026-11-10',failedSummary=false,failedStats=false,failedRewards=false,empty=false,badOwner=false,widget=true;
  const requests=[],errors=[];
  let sampleWeek=false,goal=1000;
  const words=()=>empty?0:owner===A?742:24,time=()=>empty?0:owner===A?1200:30;
  function buckets(range){
   let keys=[];const [year,month]=date.split('-').map(Number);
   if(range==='today')keys=[date];
   if(range==='week'){const offset=(new Date(date+'T12:00:00Z').getUTCDay()+6)%7;keys=Array.from({length:7},(_,i)=>dayShift(date,i-offset));}
   if(range==='month')keys=Array.from({length:new Date(Date.UTC(year,month,0)).getUTCDate()},(_,i)=>date.slice(0,7)+'-'+String(i+1).padStart(2,'0'));
   if(range==='year')keys=Array.from({length:12},(_,i)=>`${year}-${String(i+1).padStart(2,'0')}-01`);
   return keys.map(key=>{
    if(sampleWeek && range!=='year' && key<=date) {
      const n=Number(key.slice(-2));
      return {key,label:key,words:n===15?words():[340,190,514,390,620,293,456][n%7],
        sessions:n===15?2:1,activeWritingSeconds:n===15?time():60*(n+4)};
    }
    const current=key===(range==='year'?date.slice(0,7)+'-01':date),previous=key===dayShift(date,-1),carry=key===date.slice(0,7)+'-05';
    return {key,label:key,words:empty?0:current?words()+(range==='year'?100:0):previous?100:0,sessions:empty?0:current?(range==='year'?3:2):previous?1:0,activeWritingSeconds:empty?0:current?time()+(range==='year'?660:0):previous?600:carry?60:0};
   });
  }
  await context.route(origin+'/api/**',async route=>{
   const req=route.request(),url=new URL(req.url()),key=url.pathname.replace('/api',''),method=req.method();requests.push({key,method,query:Object.fromEntries(url.searchParams),paid,owner});let status=200,value={};
   if(!signed){status=401;value={detail:'Authentication required'};}
   else if(key==='/auth/me')value={id:owner,email:'writer@example.com',plan:paid?'pro':'free',ai_access:paid};
   else if(key==='/auth/refresh')value={authenticated:true};
   else if(key==='/progress/preferences')value={user_id:owner,revision:1,daily_goal:1000,timezone,language:'en',themes:['nature']};
   else if(key==='/progress/summary'){
    if(failedSummary){status=503;value={detail:'unavailable'};}else value={user_id:badOwner?(owner===A?B:A):owner,reportingDate:date,timezone,dailyWordCount:words(),dailyGoal:goal,dailyActiveWritingSeconds:time(),lifetimeActiveWritingSeconds:empty?0:7200,lifetimeWordCount:empty?0:12860,displayedStreak:paid?20:7,actualStreak:98765,longestStreak:98765,updatedAt:'2026-11-11T00:30:00Z',sessions:empty?[]:[{id:'editor-session',source:'editor',status:'active',active_seconds:900},{id:'extension-session',source:'extension',status:'paused',active_seconds:900}]};
   }else if(key==='/progress/statistics'){
    const range=url.searchParams.get('range');assert.ok(paid||range==='today','Free must never request a historical range');
    if(failedStats){status=503;value={detail:'unavailable'};}else{const rows=buckets(range);value={user_id:badOwner?(owner===A?B:A):owner,range,timezone,totalWords:rows.reduce((n,r)=>n+r.words,0),sessionCount:rows.reduce((n,r)=>n+r.sessions,0),activeWritingSeconds:rows.reduce((n,r)=>n+r.activeWritingSeconds,0),longestSessionWords:empty?0:500,buckets:rows};}
   }else if(key==='/rewards'){
    if(failedRewards){status=503;value={detail:'unavailable'};}else value={user_id:badOwner?(owner===A?B:A):owner,enabled:true,language:url.searchParams.get('language')||'en',preferences:{user_id:owner,enabled:true,widget,celebrations:true,showcase:[],revision:1},achievements:empty?[]:[{id:'words_1000',name:owner===A?'A thousand words, your way':'B first milestone',description:'A verified word milestone.',metric:'words',category:'words',tier:'bronze',badge_image:null,requirement:1000,progress:12860,unlocked:true,earned_on:date,awarded_at:date+'T00:00:00Z',active:true},{id:'streaks_30',name:'Private 30-day streak milestone',description:'Premium streak evidence',metric:'streak',category:'streaks',tier:'gold',badge_image:null,requirement:30,progress:30,unlocked:true,earned_on:date,awarded_at:date+'T00:00:00Z',active:true}]};
   }else throw Error('Unexpected Progress request '+key);
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  });
  const page=await context.newPage();await page.clock.install({time:new Date('2026-11-11T00:30:00Z')});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/progress');await page.getByRole('link',{name:'Sign in',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Sign in',exact:true}).getAttribute('href'),'/account?next=%2Fprogress');
  signed=true;await page.reload();await page.getByTestId('studio-progress').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-testid="daily-writing-time"]')?.textContent==='00:20:00');assert.equal(await page.getByTestId('lifetime-writing-time').textContent(),'02:00:00');assert.equal(await page.locator('.uw-progress-sessions li').count(),2);assert.equal(await page.locator('.uw-progress-sessions li > strong').first().textContent(),'00:15:00');assert.equal(await page.getByRole('progressbar',{name:'Daily writing goal',exact:true}).getAttribute('aria-valuenow'),'74');
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'noindex, nofollow');await page.getByText('Nov 10, 2026 · America/Chicago',{exact:true}).waitFor();
  const trend=page.getByRole('group',{name:'Typed words over time',exact:true}),calendar=page.getByRole('group',{name:'Writing activity calendar',exact:true});await trend.waitFor();await calendar.waitFor();
  assert.equal(await trend.getByRole('button').count(),2,'Future dates are not plotted');assert.equal(await calendar.locator('[aria-current="date"]').textContent(),'10');
  await page.getByText('258 words to go',{exact:true}).waitFor();
  await trend.getByRole('button').first().focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await trend.getByRole('button').last().getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Home');
  assert.equal(await trend.getByRole('button').first().getAttribute('aria-pressed'),'true');
  await page.getByText('View chart data table',{exact:true}).click();const table=page.getByRole('table');await table.waitFor();assert.ok((await table.textContent()).includes('Nov 9, 2026'));assert.ok((await table.textContent()).includes('00:20:00'));assert.equal((await table.textContent()).includes('Nov 11, 2026'),false);
  await trend.getByRole('button').first().focus();await page.keyboard.press('Enter');await page.getByRole('status').filter({hasText:'Nov 9, 2026: 100 typed words'}).waitFor();
  await calendar.getByRole('button',{name:'Nov 5, 2026 · 0 typed words · 00:01:00',exact:true}).click();await page.getByRole('status').filter({hasText:'Nov 5, 2026: 0 typed words'}).waitFor();assert.equal(await calendar.getByRole('button',{name:/Nov 11, 2026/}).count(),0,'Future calendar dates are not activity buttons');
  await page.getByRole('button',{name:'This month',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.uw-progress-bar').length===10);await page.getByRole('combobox',{name:'Chart measure',exact:true}).selectOption('time');await page.getByRole('group',{name:'Active writing time over time',exact:true}).waitFor();
  await page.reload();
  await page.getByRole('group',{name:'Active writing time over time',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'This month',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'This year',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.uw-progress-bar').length===11);await page.getByRole('combobox',{name:'Chart measure',exact:true}).selectOption('words');
  await page.getByRole('heading',{name:'A thousand words, your way',exact:true}).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('.uw-progress-milestone img')].every(img=>img.complete&&img.naturalWidth>0));
  const artifact=path.join(__dirname,'artifacts','progress');fs.mkdirSync(artifact,{recursive:true});
  for(const width of [320,390,768,1024,1440]){await page.setViewportSize({width,height:1100});await page.evaluate(()=>window.scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No overflow at '+width);if([390,1440].includes(width))await page.screenshot({path:path.join(artifact,`progress-${width}-light.png`),fullPage:true});}
  const a11y=async()=>{if(!process.env.AXE_SCRIPT)return;if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:process.env.AXE_SCRIPT});const violations=await page.evaluate(async()=>(await axe.run(document.querySelector('.uw-progress'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target),details:v.nodes.map(n=>n.failureSummary),html:v.nodes.map(n=>n.html)})));if(violations.length)console.error('Progress style diagnostics:',await page.locator('.uw-progress-sync button').evaluate(el=>({color:getComputedStyle(el).color,link:getComputedStyle(el).getPropertyValue('--studio-link'),theme:el.closest('.uw-studio').dataset.studioTheme,transition:getComputedStyle(el).transition})));assert.deepEqual(violations,[]);};await a11y();
  await page.getByRole('button',{name:'Use dark theme',exact:true}).click();await a11y();await page.screenshot({path:path.join(artifact,'progress-1440-dark.png'),fullPage:true});await page.getByRole('combobox',{name:'Interface language',exact:true}).selectOption('es');await page.getByRole('heading',{name:'Tu progreso',exact:true}).waitFor();await page.setViewportSize({width:320,height:1100});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await a11y();await page.getByRole('combobox',{name:'Idioma de la interfaz',exact:true}).selectOption('en');await page.setViewportSize({width:1440,height:1100});
  timezone='Pacific/Kiritimati';date='2026-11-11';await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByText('Nov 11, 2026 · Pacific/Kiritimati',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('.uw-progress-calendar [aria-current="date"]')?.textContent==='11');
  date='2024-02-29';await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByText('Feb 29, 2024 · Pacific/Kiritimati',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('.uw-progress-calendar [aria-current="date"]')?.textContent==='29');assert.equal(await calendar.locator('.uw-progress-calendar-day').count(),29,'Leap calendar uses the API reporting month');
  await context.setOffline(true);await page.getByText('Offline · last confirmed totals',{exact:true}).waitFor();assert.equal(await page.getByTestId('daily-writing-time').textContent(),'00:20:00');await page.getByRole('button',{name:'Today',exact:true}).click();await page.getByText('Reconnect to load statistics for this period.',{exact:true}).waitFor();await context.setOffline(false);
  failedStats=true;await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByText('Recorded statistics could not be loaded.',{exact:false}).waitFor();assert.equal(await page.locator('.uw-progress-bars').count(),0);failedStats=false;
  failedSummary=true;await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByText('Progress unavailable',{exact:false}).waitFor();assert.equal(await page.getByTestId('daily-writing-time').textContent(),'—');assert.equal(await page.getByRole('progressbar',{name:'Daily writing goal',exact:true}).getAttribute('aria-valuenow'),null);failedSummary=false;
  owner=B;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'uno-writing-identity',newValue:null})));await page.getByRole('heading',{name:'B first milestone',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'A thousand words, your way',exact:true}).count(),0);
  paid=false;const downgrade=requests.length;await page.reload();await page.getByText('Your next chapter is still being recorded.',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('[data-testid="progress-streak"]')?.textContent==='7 days');assert.equal(await page.getByRole('button',{name:'This year',exact:true}).count(),0);assert.equal(await calendar.count(),0);assert.equal(await page.getByRole('heading',{name:'Private 30-day streak milestone',exact:true}).count(),0);assert.equal((await page.getByTestId('studio-progress').textContent()).includes('98765'),false);assert.equal(requests.slice(downgrade).some(r=>r.key==='/progress/statistics'&&r.query.range!=='today'),false);
  assert.equal(await page.getByRole('link',{name:'Start Writing',exact:true}).getAttribute('href'),'/account#install');
  paid=true;empty=true;await page.reload();await page.getByRole('heading',{name:'A little space for your next writing day.',exact:true}).waitFor();await page.waitForFunction(()=>{const image=document.querySelector('.uw-progress-empty img');return image?.complete&&image.naturalWidth>0;});await page.getByRole('heading',{name:'Every writing day is a beginning.',exact:true}).waitFor();
  widget=false;empty=false;await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByText('Your milestone preview is off.',{exact:false}).waitFor();failedRewards=true;await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByText('Milestones are unavailable right now.',{exact:false}).waitFor();failedRewards=false;
  sampleWeek=true;owner=A;date='2026-11-15';timezone='America/Chicago';failedRewards=false;widget=true;
  await page.reload();
  await page.getByRole('button',{name:'This week',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.uw-progress-bar').length===7);
  await page.getByRole('heading',{name:'A thousand words, your way',exact:true}).waitFor();
  await page.locator('.uw-progress-milestones').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>[...document.querySelectorAll('.uw-progress-milestone img')].every(img=>img.complete&&img.naturalWidth>0));
  await page.evaluate(()=>window.scrollTo(0,0));
  for (const width of [900,1024,1200,1440]) {
    await page.setViewportSize({width,height:970});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await a11y();
  await page.screenshot({path:path.join(artifact,'desktop-week.png'),fullPage:true});
  await page.getByRole('button',{name:'Use dark theme',exact:true}).click();
  await a11y();
  await page.screenshot({path:path.join(artifact,'desktop-week-dark.png'),fullPage:true});
  await page.getByRole('combobox',{name:'Interface language',exact:true}).selectOption('es');
  await page.getByRole('heading',{name:'Tu progreso',exact:true}).waitFor();
  await page.setViewportSize({width:1200,height:880});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:path.join(artifact,'desktop-week-es.png')});
  await page.getByRole('combobox',{name:'Idioma de la interfaz'}).selectOption('en');
  goal=743;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByText('1 word to go',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Daily writing goal'}).getAttribute('aria-valuenow'),'99');
  goal=742;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByText('Goal reached',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Daily writing goal'}).getAttribute('aria-valuenow'),'100');
  await page.getByRole('button',{name:'This month',exact:true}).click();
  date='2026-11-30';
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.uw-progress-bar').length===30);
  const rightEdge=await page.locator('.uw-progress-bars').evaluate(el=>el.scrollWidth-el.clientWidth-el.scrollLeft);
  assert.ok(rightEdge<=1,'The latest day is visible in a long month');
  badOwner=true;await page.reload();await page.getByText('Progress unavailable',{exact:false}).waitFor();assert.equal(await page.getByTestId('daily-writing-time').textContent(),'—');
  assert.equal(requests.some(r=>r.method!=='GET'&&r.key!=='/auth/refresh'),false,'Progress performs no client mutations, claims, tracking or AI');assert.equal(requests.some(r=>r.key==='/progress/activity'||r.key==='/progress/history'||r.key.startsWith('/workspace')||r.key.includes('checkout')),false);assert.deepEqual(errors,[]);
  console.log('PASS Progress: verified/noindex route, authoritative distinct daily/lifetime/session time, source labels, server goal/streak, Pro period buckets and calendar, future/leap/timezone boundaries, keyboard/text chart alternatives, earned/disabled/error milestones, responsive EN/ES/themes, offline/error states, account isolation and Free downgrade without premium requests, no client mutations/AI.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
