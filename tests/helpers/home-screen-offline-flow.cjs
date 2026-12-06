const assert=require('node:assert/strict');
module.exports=async({page,context,origin,canvas,documents,errors,setOffline})=>{
 const saved=()=>page.waitForFunction(()=>document.querySelector('.uw-editor-save')?.textContent.includes('All changes saved'));
 const manifest=await page.evaluate(async()=>{const url=document.querySelector('link[rel="manifest"]').href;return fetch(url).then(r=>r.json());});
 assert.equal(new URL(manifest.start_url,origin).pathname,'/editor','Home Screen launch goes directly to editor');assert.equal(manifest.id,'/','Existing app identity remains stable');assert.equal(manifest.scope,'/');
 await page.waitForFunction(async()=>{
  if(!navigator.serviceWorker.controller)return false;
  for(const key of await caches.keys()){if(key.startsWith('uno-word-editor-shell-')&&await(await caches.open(key)).match('/editor'))return true;}
  return false;
 });
 const cached=await page.evaluate(async()=>{let urls=[];for(const key of await caches.keys())for(const req of await(await caches.open(key)).keys())urls.push(req.url);return urls;});
 assert.ok(cached.some(url=>new URL(url).pathname==='/editor'));assert.equal(cached.some(url=>new URL(url).pathname.startsWith('/api/')),false,'No private API response enters the service worker cache');
 const initial=await canvas.innerText(),doc=[...documents.values()][0];
 setOffline(true);await context.setOffline(true);
 await page.goto(new URL(manifest.start_url,origin).href);await canvas.waitFor();await page.waitForFunction(()=>document.querySelector('[aria-label="Document content"]')?.getAttribute('contenteditable')==='true');assert.equal(await canvas.innerText(),initial,'Installed start URL loads cached document offline');
 await canvas.press('ControlOrMeta+End');await canvas.pressSequentially(' Offline ideas stay safe.');assert.ok((await canvas.innerText()).includes('Offline ideas stay safe.'),'Editor accepts writing offline');
 await page.waitForFunction(()=>document.querySelector('.uw-editor-save')?.textContent.includes('Saved on this device · offline'));
 await page.reload();await canvas.waitFor();await page.waitForFunction(()=>document.querySelector('[aria-label="Document content"]')?.textContent.includes('Offline ideas stay safe.')).catch(async e=>{console.error('Recovered text:',await canvas.innerText());throw e;});assert.ok((await canvas.innerText()).includes('Offline ideas stay safe.'),'Offline edits recover after a cold navigation');
 assert.equal(documents.get(doc.id).plain_text.includes('Offline ideas stay safe.'),false,'Offline edits are not falsely reported as remotely saved');
 setOffline(false);await context.setOffline(false);
 await page.getByRole('button',{name:'Refresh / retry sync',exact:true}).click();await saved();
 await page.waitForFunction(()=>document.querySelector('.uw-editor-save')?.textContent.includes('All changes saved'));
 assert.ok(documents.get(doc.id).plain_text.includes('Offline ideas stay safe.'),'Reconnecting syncs recovered writing');
 assert.deepEqual(errors,[]);
 console.log('PASS Home Screen manifest /editor launch; actual service-worker offline navigation, document recovery, offline editing/reload, reconnect sync; no private API cache. iOS installation UI itself requires a physical-device check.');
};
