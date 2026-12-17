/** Public built download page and real ZIP response; no account, billing or private APIs. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'./node_modules/playwright');
(async()=>{
 const server=await require('./helpers/production-fixture-server.cjs').start();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,reducedMotion:'reduce'});
  const calls=[],errors=[];
  await context.route(server.origin+'/api/**',route=>{const request=route.request(),key=new URL(request.url()).pathname;calls.push(key);assert.equal(request.method(),'GET');assert.equal(key,'/api/product','Public download journey requires no private API');return route.fulfill({json:{name:'UnoWord',billing_available:false,chrome_store_url:null,plans:[],features:[]}});});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(server.origin+'/download');
  await page.getByRole('heading',{name:'UnoWord for Chrome',exact:true}).waitFor();
  assert.equal(await page.title(),'Download UnoWord for Chrome — UnoWord');assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://unoword.app/download');assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'index, follow');assert.equal(calls.length,0,'Direct page loads without signing in or fetching an account');
  assert.ok(fs.readFileSync('frontend/dist/download/index.html','utf8').includes('UnoWord for Chrome'));assert.ok(fs.readFileSync('frontend/dist/sitemap.xml','utf8').includes('https://unoword.app/download'));
  const button=page.getByRole('link',{name:'Download UnoWord ZIP',exact:true});
  const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);assert.equal(download.suggestedFilename(),'unoword-extension.zip');assert.ok(fs.readFileSync(await download.path()).equals(fs.readFileSync('frontend/public/downloads/unoword-extension.zip')),'Downloaded bytes match the validated release');
  assert.ok((await page.locator('main').innerText()).includes('Manual installation for desktop Chrome'));assert.ok((await page.locator('main').innerText()).includes('manifest.json'));
  const out=path.resolve('tests/artifacts/extension-download');fs.mkdirSync(out,{recursive:true});
  for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No overflow '+width);if(process.env.AXE_SCRIPT){if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:process.env.AXE_SCRIPT});const issues=await page.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));assert.deepEqual(issues,[],'Download page accessibility '+width);}if(width===1440||width===390)await page.screenshot({path:path.join(out,'download-'+width+'.png'),fullPage:true});}
  await page.setViewportSize({width:1440,height:1000});await page.goto(server.origin);await page.getByRole('link',{name:'Get the Chrome extension',exact:true}).click();await page.getByRole('heading',{name:'UnoWord for Chrome',exact:true}).waitFor();assert.equal(new URL(page.url()).pathname,'/download');
  await page.getByRole('link',{name:'Back to UnoWord',exact:true}).click();await page.getByRole('navigation',{name:'Footer navigation',exact:true}).getByRole('link',{name:'Chrome extension',exact:true}).click();await page.getByRole('heading',{name:'UnoWord for Chrome',exact:true}).waitFor();
  const resources = page.getByRole("navigation", { name: "UnoWord resources" });
  for (const route of ["support", "privacy", "terms", "download"]) {
    await resources.locator(`a[href="/${route}"]`).click();
    await resources.locator(`a[href="/${route}"][aria-current="page"]`).waitFor();
    assert.equal(new URL(page.url()).pathname, "/" + route);
    assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
  }
  const plain=await browser.newContext({javaScriptEnabled:false,acceptDownloads:true});const nojs=await plain.newPage();await nojs.goto(server.origin+'/download');await nojs.getByRole('heading',{name:'UnoWord for Chrome',exact:true}).waitFor();const [plainDownload]=await Promise.all([nojs.waitForEvent('download'),nojs.getByRole('link',{name:'Download UnoWord ZIP',exact:true}).click()]);assert.equal(plainDownload.suggestedFilename(),'unoword-extension.zip');await plain.close();
  assert.deepEqual(errors,[]);console.log('PASS public /download: no sign-in/private API, correct title/canonical/indexing/prerender/sitemap, real release ZIP bytes, installation steps, homepage links, 320–1440px/WCAG audits, and no-JavaScript download.');
 }finally{await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
