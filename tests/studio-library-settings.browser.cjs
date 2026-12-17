/** Synthetic accounts only. No live user, mail, payment, AI or production data. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'./node_modules/playwright');
const origin=process.env.WRITING_TEST_ORIGIN||'http://localhost:4175';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const P='00000000-0000-4000-8000-000000000010',Q='00000000-0000-4000-8000-000000000011';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),stamp=()=>new Date().toISOString();
(async()=>{
 const browser=await chromium.launch({headless:process.env.NAV_HEADED!=='1',executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1100},hasTouch:process.env.NAVIGATION_MOTION_ONLY==='1',reducedMotion:process.env.NAVIGATION_MOTION_ONLY==='1'?'no-preference':'reduce',recordVideo:process.env.NAV_RECORD_VIDEO==='1'?{dir:path.resolve('tests/artifacts/navigation-motion/video'),size:{width:1440,height:1100}}:undefined});context.setDefaultTimeout(15000);
  await context.addInitScript(()=>{if(!localStorage.getItem('uno-writing-theme'))localStorage.setItem('uno-writing-theme','light');if(!localStorage.getItem('uno-writing-language'))localStorage.setItem('uno-writing-language','en');});
  let owner=A,paid=true,signed=false,failedCatalog=false,failedPermission=false,failedPreview=false,failedSources=false;
  const requests=[],errors=[],documents=Array.from({length:26},(_,i)=>({id:id(100+i),user_id:A,title:i===0?'A private chapter':i===1?'An archived chapter':'Writing '+i,status:i===1?'archived':'active',ai_allowed:false,updated_at:stamp()}));
  documents.push({id:id(201),user_id:B,title:'B private writing',status:'active',ai_allowed:false,updated_at:stamp()});
  const projectFixture=require('./helpers/project-fixture.cjs').projectsFixture(()=>owner,()=>documents);
  for(const [project,name] of [[P,'My Novel'],[Q,'My Memoir']])projectFixture('/workspace/projects/'+project,'PUT',{name,description:'Private project',project_type:'novel',status:'in_progress',goals:{},preferences:{},revision:0,mutation_id:crypto.randomUUID()});
  projectFixture('/workspace/projects/resources/document/'+id(100),'PUT',{revision:0,project_ids:[P,Q],mutation_id:crypto.randomUUID()});
  projectFixture('/workspace/projects/active','PUT',{revision:0,project_id:P,last_documents:{},mutation_id:crypto.randomUUID()});
  const sources=[{id:id(301),document_title:'Disabled reference',enabled:false,source_kind:'link',processing_status:'ready'},
   {id:id(302),document_title:'Processing reference',enabled:true,source_kind:'file',processing_status:'processing',processing_phase:'extracting',processing_progress:42},
   {id:id(303),document_title:'Failed research note',enabled:false,source_kind:'file',processing_status:'failed'}];
  const preferences={user_id:A,enabled:true,widget:false,celebrations:false,showcase:[],revision:1};
  await context.route(origin+'/api/**',async route=>{
   const req=route.request(),url=new URL(req.url()),key=url.pathname.replace('/api',''),method=req.method(),body=req.postData()?JSON.parse(req.postData()):null;
   requests.push({key,method,body,owner,paid});let status=200,value={};
   if(key==='/product')value={name:'UnoWord',billing_available:false,chrome_store_url:null,plans:[],features:[]};
   else if(key==='/auth/login'){signed=true;value={authenticated:true};}
   else if(!signed){status=401;value={detail:'Authentication required'};}
   else if(key==='/auth/me')value={id:owner,email:owner===A?'writer@example.com':'other@example.com',plan:paid?'pro':'free',ai_access:paid};
   else if(key==='/auth/refresh')value={authenticated:true};
   else if(key==='/auth/recovery'){assert.deepEqual(body,{email:owner===A?'writer@example.com':'other@example.com'});value={status:'ok'};}
   else if(key==='/auth/logout'){signed=false;value={status:'ok'};}
   else if(process.env.NAVIGATION_MOTION_ONLY==='1'&&key==='/workspace/documents')value=documents.filter(document=>document.user_id===owner);
   else if(process.env.NAVIGATION_MOTION_ONLY==='1'&&key==='/progress/preferences')value={user_id:owner,revision:1,daily_goal:250,timezone:'America/Chicago',language:'en',themes:['nature']};
   else if(key==='/workspace/ideas/search'){assert.equal(paid,true);assert.equal(method,'POST');assert.equal(body.expected_user_id,owner);value={user_id:owner,items:[],projects:[]};}
   else if(key==='/workspace/projects/resources'){
    assert.equal(paid,true);assert.equal(url.searchParams.get('expected_user_id'),owner);
    if(failedCatalog){status=503;value={detail:'unavailable'};}else value=[...projectFixture(key,method,body).value,...(owner===A?sources.map(s=>({resource_kind:'source',id:s.id,title:s.document_title,allowed:s.enabled&&s.processing_status==='ready',state:s.processing_status,updated_at:stamp()})):[]),{resource_kind:'memory',id:id(401),title:owner===A?'A preference for reflective questions':'B private memory',allowed:true,state:'ready',updated_at:stamp()},{resource_kind:'writing_session',id:id(402),title:'Saved writing · 2026-11-10',allowed:false,state:'ready',updated_at:stamp()}];
   }else if(key.endsWith('/preview')){
    assert.equal(paid,true);
    if(failedPreview){status=503;value={detail:'unavailable'};}else{const [kind,resource]=key.split('/').slice(-3,-1);value={id:resource,kind,title:'Private preview',text:'Synthetic preview text. Permission stays unchanged.'};}
   }else if(key.startsWith('/workspace/projects')){assert.equal(paid,true);const r=projectFixture(key,method,body);status=r.status;value=r.value;}
   else if(key==='/workspace/sources'){assert.equal(paid,true);if(failedSources){status=503;value={detail:'unavailable'};}else value=owner===A?sources:[];}
   else if(key.startsWith('/workspace/sources/')){
    assert.equal(paid,true);assert.equal(body.expected_user_id,owner);
    if(failedPermission){status=503;value={detail:'unavailable'};}else{const source=sources.find(s=>s.id===key.split('/').pop());source.enabled=body.enabled;value={id:source.id,enabled:source.enabled};}
   }else if(key==='/subscription')value={user_id:owner,managed_by_stripe:true,status:'active',period_end:'2026-12-10T00:00:00Z',cancel_at_period_end:false,trial_eligible:false};
   else if(key==='/subscription/substack')value={user_id:owner,configured:false,available:false,connected:false,active:false,subscriptions:[],pending_request:null};
   else if(key==='/onboarding')value={version:1,status:'completed',current_step:'done',completed_actions:{},skipped_steps:[],draft_id:null,words:0};
   else if(key==='/progress/summary')value={user_id:owner,reportingDate:'2026-11-10',timezone:'America/Chicago',dailyWordCount:20,dailyActiveWritingSeconds:30,lifetimeActiveWritingSeconds:120,dailyGoal:250,displayedStreak:paid?20:7,sessions:[],updatedAt:stamp()};
   else if(key==='/progress/streak')value={user_id:owner,displayedStreak:paid?20:7,hasUnlimitedStreakAccess:paid,timezone:'America/Chicago',asOf:stamp()};
   else if(key==='/ai/usage/summary')value={user_id:owner,legacy_shared:false,timezone:'America/Chicago',daily_reset_at:stamp(),monthly_reset_at:stamp(),daily_limit:10,used_today:0,remaining:10,suggestions_monthly_limit:200,suggestions_monthly_used:0,suggestions_monthly_remaining:200,guidance_monthly_limit:30,guidance_monthly_used:0,guidance_monthly_remaining:30};
   else if(key==='/rewards')value={user_id:owner,enabled:preferences.enabled,language:url.searchParams.get('language')||'en',preferences:{...preferences,user_id:owner},achievements:[]};
   else if(key==='/rewards/preferences'){assert.equal(body.expected_user_id,owner);assert.equal(body.revision,preferences.revision);Object.assign(preferences,body,{revision:preferences.revision+1});value=preferences;}
   else throw Error('Unexpected Library/Settings request '+method+' '+key);
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  if(process.env.NAVIGATION_MOTION_ONLY==='1'){
   signed=true;
   await require('./helpers/navigation-motion-flow.cjs')({page,context,origin,requests,errors,projectFixture,documents,sources,setOwner:value=>owner=value,setPaid:value=>paid=value,A,B,P,Q});
   if(process.env.NAV_PAUSE==='1')await page.pause();
   return;
  }
  await page.goto(origin+'/library');await page.getByRole('link',{name:'Sign in',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Sign in',exact:true}).getAttribute('href'),'/account?next=%2Flibrary');
  signed=true;await page.reload();await page.getByTestId('studio-library').waitFor();await page.getByRole('heading',{name:'A private chapter',exact:true}).waitFor();
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'noindex, nofollow');
  assert.equal(await page.locator('.uw-library-resource').count(),24);await page.getByRole('button',{name:'Show more items',exact:true}).click();assert.equal(await page.locator('.uw-library-resource').count(),26);await page.getByRole('heading',{name:'An archived chapter',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Manage archived writing in the editor',exact:true}).getAttribute('href'),'/editor');
  const state=projectFixture('/workspace/projects','GET').state,original=JSON.stringify(state.associations),active=state.preferences.active_project_id;
  await page.getByRole('combobox',{name:'Filter by project',exact:true}).selectOption(Q);assert.equal(await page.locator('.uw-library-resource').count(),1);assert.equal(state.preferences.active_project_id,active);
  await page.getByRole('combobox',{name:'Filter by project',exact:true}).selectOption('general');assert.equal(await page.locator('.uw-library-resource').count(),24);await page.getByRole('combobox',{name:'Filter by project',exact:true}).selectOption('all');
  await page.getByRole('searchbox',{name:'Search titles',exact:true}).fill('private chapter');assert.equal(await page.locator('.uw-library-resource').count(),1);assert.equal(await page.getByRole('link',{name:'Open writing',exact:true}).getAttribute('href'),'/editor?document='+id(100));
  await page.getByRole('button',{name:'Preview: A private chapter',exact:true}).click();await page.getByText('Synthetic preview text. Permission stays unchanged.',{exact:true}).waitFor();await page.getByRole('button',{name:'Close preview',exact:true}).click();
  failedPreview=true;await page.getByRole('button',{name:'Preview: A private chapter',exact:true}).click();await page.getByText('Preview unavailable.',{exact:false}).waitFor();await page.getByRole('button',{name:'Close preview',exact:true}).click();failedPreview=false;
  const nav=page.getByRole('navigation',{name:'Library sections',exact:true});await nav.getByRole('link',{name:'References',exact:true}).click();await page.getByRole('heading',{name:'Disabled reference',exact:true}).waitFor();
  const disabled=page.locator('.uw-library-resource').filter({has:page.getByRole('heading',{name:'Disabled reference',exact:true})});
  const processing=page.locator('.uw-library-resource').filter({has:page.getByRole('heading',{name:'Processing reference',exact:true})});assert.ok((await processing.textContent()).includes('Processing · 42%'));assert.equal(await processing.getByRole('checkbox').isChecked(),true);assert.equal(await disabled.getByRole('checkbox').isChecked(),false);
  assert.equal(requests.some(r=>r.method==='PATCH'),false,'Browsing and preview never grant consent');assert.equal(requests.some(r=>r.method!=='GET'&&r.key.startsWith('/workspace')),false,'Library navigation starts no activity and changes no memberships');
  await disabled.getByRole('checkbox').click();await page.waitForFunction(()=>[...document.querySelectorAll('.uw-library-resource')].find(x=>x.textContent.includes('Disabled reference'))?.querySelector('input')?.checked);assert.equal(sources[0].enabled,true);await processing.getByText('AI enabled · waiting for processing',{exact:true}).waitFor();
  failedPermission=true;await disabled.getByRole('checkbox').click();await page.getByRole('alert').filter({hasText:'permission could not be confirmed'}).waitFor();assert.equal(await disabled.getByRole('checkbox').isChecked(),true,'Failed save retains confirmed permission');failedPermission=false;
  await context.setOffline(true);await page.getByText('Offline · last loaded library metadata.',{exact:false}).waitFor();assert.equal(await disabled.getByRole('checkbox').isDisabled(),true);await context.setOffline(false);
  failedSources=true;await page.getByRole('button',{name:'Refresh library',exact:true}).click();await page.getByText('Source permissions are unavailable.',{exact:false}).waitFor();assert.equal(await page.getByRole('checkbox').count(),0);failedSources=false;await page.getByRole('button',{name:'Refresh library',exact:true}).click();await disabled.getByRole('checkbox').waitFor();
  await nav.getByRole('link',{name:'Memory',exact:true}).click();await page.getByRole('heading',{name:'A preference for reflective questions',exact:true}).waitFor();assert.equal(await page.getByText('AI memory',{exact:true}).count(),1);assert.equal(await page.getByText('Saved writing context',{exact:true}).count(),1);assert.equal(await page.getByRole('link',{name:'Open writing',exact:true}).count(),0);
  await nav.getByRole('link',{name:'Writing profile',exact:true}).click();await page.getByText('What do you enjoy writing?',{exact:true}).waitFor();await page.getByLabel('Other / Write my own answer',{exact:true}).fill('Travel reflections');await page.getByRole('button',{name:'Save & continue',exact:true}).click();await page.getByRole('heading',{name:'Your Writing Profile is ready',exact:true}).waitFor();assert.equal(requests.some(r=>r.key==='/ai/profile'&&r.method!=='GET'),false,'Guided answers do not overwrite the free-text profile');
  await nav.getByRole('link',{name:'Projects',exact:true}).click();await page.getByRole('heading',{name:'Projects',exact:true}).waitFor();await page.getByRole('button',{name:'My Memoir',exact:true}).click();assert.equal(state.preferences.active_project_id,active,'Inspecting a project never selects it for writing');assert.equal(JSON.stringify(state.associations),original);
  await nav.getByRole('link',{name:'Ideas',exact:true}).click();assert.equal(await page.getByRole('link',{name:'Open Ideas',exact:true}).getAttribute('href'),'/ideas');assert.equal(requests.some(r=>r.key==='/ai/ideas'||r.key==='/workspace/assistant'),false);
  await page.goto(origin+'/projects');await page.getByRole('heading',{name:'Projects',exact:true}).waitFor();
  await page.goto(origin+'/library');await page.getByRole('heading',{name:'A private chapter',exact:true}).waitFor();failedCatalog=true;await page.getByRole('button',{name:'Refresh library',exact:true}).click();await page.getByRole('alert').filter({hasText:'metadata could not be loaded'}).waitFor();assert.equal(await page.locator('.uw-library-resource').count(),0);failedCatalog=false;await page.getByRole('button',{name:'Refresh library',exact:true}).click();await page.getByRole('heading',{name:'A private chapter',exact:true}).waitFor();
  const artifacts=path.join(__dirname,'artifacts','phase6');fs.mkdirSync(artifacts,{recursive:true});
  async function audit(selector,label){if(!process.env.AXE_SCRIPT)return;await page.addScriptTag({path:process.env.AXE_SCRIPT});const v=await page.evaluate(async selector=>(await axe.run(document.querySelector(selector),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),selector);assert.deepEqual(v,[],label);}
  await audit('.uw-library','light Library');await page.screenshot({path:path.join(artifacts,'library-1440-light.png'),fullPage:false});
  for(const width of [320,390,768,1024,1440]){await page.setViewportSize({width,height:1000});for(const lang of ['es','en']){await page.getByRole('combobox',{name:/Interface language|Idioma de la interfaz/}).selectOption(lang);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Library overflow '+width+' '+lang);}}
  await page.getByRole('button',{name:'Use dark theme',exact:true}).click();await audit('.uw-library','dark Library');await page.screenshot({path:path.join(artifacts,'library-1440-dark.png'),fullPage:false});
  await page.goto(origin+'/settings#account-settings');await page.getByRole('heading',{name:'Your settings',exact:true}).waitFor();assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'noindex, nofollow');
  assert.equal(await page.locator('.uw-substack').count(),0,'Substack linking is hidden from account settings');assert.equal(requests.some(r=>r.key==='/subscription/substack'),false,'Settings do not request retired Substack linking');
  assert.equal(await page.getByRole('button',{name:'Manage subscription',exact:true}).isDisabled(),true);assert.equal(requests.some(r=>r.key==='/auth/recovery'||r.key==='/subscription/change'),false);
  const settingsNav=page.getByRole('navigation',{name:'Settings sections',exact:true});await settingsNav.getByRole('link',{name:'Chrome extension',exact:true}).click();assert.equal(await page.locator('.uw-studio-sidebar').getByRole('link',{name:'Settings',exact:true}).getAttribute('aria-current'),'page','Settings stays active for its extension section');await settingsNav.getByRole('link',{name:'Security',exact:true}).click();await page.waitForFunction(()=>document.activeElement?.id==='settings-security');await page.getByRole('button',{name:'Send password reset email',exact:true}).click();await page.getByRole('status').filter({hasText:'recovery link will be sent'}).waitFor();assert.equal(requests.filter(r=>r.key==='/auth/recovery').length,1);owner=B;await page.getByRole('button',{name:'Send password reset email',exact:true}).click();await page.getByRole('status').filter({hasText:'Your account changed. Refresh before requesting recovery.'}).waitFor();assert.equal(requests.filter(r=>r.key==='/auth/recovery').length,1,'An identity change prevents a stale recovery request');owner=A;
  await settingsNav.getByRole('link',{name:'Preferences',exact:true}).click();await page.getByRole('checkbox',{name:'Enable Writing Rewards',exact:true}).click();await page.getByText('Your achievements stay saved while rewards are off.',{exact:true}).waitFor();assert.equal(preferences.enabled,false);
  const prefs = page.locator('.uw-desktop-preferences');
  const prefsShot=async name=>{
    await prefs.evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:path.join(artifacts,'preferences-'+name+'.png')});
  };
  assert.equal(await prefs.getByRole('radio',{name:'Comfortable'}).isChecked(),true);
  const writes=()=>requests.filter(r=>r.method!=='GET' && r.key!=='/auth/refresh').length;
  const initialWrites=writes();
  await prefs.getByRole('radio',{name:'Wide',exact:true}).check();
  await prefs.getByRole('checkbox',{name:/formatting tools/}).uncheck();
  await prefs.getByRole('checkbox',{name:/compact document/}).check();
  await prefs.getByLabel('Time range').selectOption('month');
  await prefs.getByLabel('Chart measure').selectOption('time');
  assert.equal(writes(),initialWrites,'Display preferences never modify account or writing data');
  assert.deepEqual(await page.evaluate(owner=>[
    localStorage.getItem('uno-editor-page-width:'+owner),localStorage.getItem('uno-selection-tools:'+owner),
    localStorage.getItem('uno-compact-document-list'),JSON.parse(localStorage.getItem('uno-chart:'+owner))
  ],owner),['wide','0','1',{range:'month',measure:'time'}]);
  await page.reload();
  await prefs.waitFor();
  assert.equal(await prefs.getByRole('radio',{name:'Wide',exact:true}).isChecked(),true);
  assert.equal(await prefs.getByLabel('Time range').inputValue(),'month');
  assert.equal(await prefs.getByLabel('Chart measure').inputValue(),'time');
  await prefsShot('dark');
  await audit('.uw-settings','dark Settings');await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(artifacts,'settings-1440-dark.png'),fullPage:true});
  await page.getByRole('button',{name:'Use light theme',exact:true}).click();await audit('.uw-settings','light Settings');await prefsShot('light');
  for(const width of [320,390,768,1024,1440]){await page.setViewportSize({width,height:1000});for(const lang of ['es','en']){await page.getByRole('combobox',{name:/Interface language|Idioma de la interfaz/}).selectOption(lang);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Settings overflow '+width+' '+lang);}}
  await page.setViewportSize({width:390,height:1000});await page.getByRole('combobox',{name:'Interface language',exact:true}).selectOption('es');await page.getByRole('heading',{name:'Tus ajustes',exact:true}).waitFor();await page.getByRole('heading',{name:'Mantén tu impulso al escribir',exact:true}).waitFor();await page.getByRole('button',{name:'Ver el historial completo de la racha sincronizada',exact:true}).waitFor();await audit('.uw-settings','Spanish mobile Settings');await page.screenshot({path:path.join(artifacts,'settings-390-light.png'),fullPage:true});
  await page.getByRole('combobox',{name:'Idioma de la interfaz',exact:true}).selectOption('en');await page.goto(origin+'/library');await page.getByRole('heading',{name:'A private chapter',exact:true}).waitFor();
  owner=B;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'uno-writing-identity',newValue:null})));await page.getByRole('heading',{name:'B private writing',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'A private chapter',exact:true}).count(),0);
  paid=false;const start=requests.length;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'uno-writing-identity',newValue:null})));await page.getByRole('heading',{name:'Your library stays yours.',exact:true}).waitFor();assert.equal(requests.slice(start).some(r=>r.key.startsWith('/workspace')),false,'Free does not load private project/resources/profile APIs');assert.equal(await page.locator('.uw-library-resource').count(),0);assert.equal(JSON.stringify(state.associations),original);
  await page.getByRole('navigation',{name:'Library sections',exact:true}).getByRole('link',{name:'Ideas',exact:true}).click();await page.getByRole('link',{name:'Open Ideas',exact:true}).waitFor();
  assert.equal(requests.some(r=>r.key==='/workspace/activity'||r.key==='/workspace/documents'||r.key==='/ai/ideas'||r.key==='/workspace/assistant'||r.key==='/subscription/change'),false);
  assert.deepEqual(errors,[]);console.log('PASS Library/Settings: private routes; metadata-only categorized library and pagination; archived writing/trash link; project filters without selection/membership changes; explicit source permissions and failed-save rollback; processing states; on-demand previews; offline/errors; guided profile preservation; legacy Projects; account isolation and Free gates; settings anchors, existing rewards and explicit recovery; billing confirmation preserved; responsive EN/ES/themes and targeted axe.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
