/** Production editor UI with the workspace suite's isolated API and synthetic writer. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({page,context,origin,errors,requests,setSignedIn}) => {
  const out = path.resolve(__dirname, '../artifacts/desktop-editor');
  fs.mkdirSync(out, { recursive: true });
  const button = name => page.getByRole('button', {name,exact:true});
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));
  });
  const shot = async name => {
    await settle();
    await page.screenshot({path:path.join(out, name+'.png')});
  };
  setSignedIn(true);
  await context.grantPermissions(['clipboard-write','clipboard-read'],{origin});
  await context.addInitScript(()=>localStorage.setItem('uno-tour-launch-hidden:00000000-0000-4000-8000-000000000001','1'));
  await page.setViewportSize({width:1440,height:process.env.MARKETING_CAPTURE ? 1000 : 940});
  await page.goto(origin+'/editor');
  await button('Start New Document').click();
  const canvas=page.getByRole('textbox',{name:'Document content',exact:true});
  await canvas.waitFor();
  await page.getByLabel('Rename document',{exact:true}).fill('The Last Ferry');
  await page.getByLabel('Subtitle',{exact:true}).fill('Notes from the lake');
  await canvas.click();
  for (const sentence of [
    'Every morning at six, my father walked down to the dock with two cups of coffee. One for him, one for the captain.',
    'Even after the bridge opened, he kept going. The ferry ran empty most days, cutting a white seam across the lake.',
    'On the last morning, I went with him. He handed me the second cup without a word.',
    'It was the first time I’d seen his hands shake.'
  ]) {
    if ((await canvas.innerText()).trim()) await page.keyboard.press('Enter');
    await page.keyboard.type(sentence);
  }
  await page.locator('.uw-editor-save .uw-studio-status[data-tone="success"]').waitFor();
  await canvas.evaluate(el => { window.__initialDesktopView=el.editor.view; el.blur(); });
  const content=()=>canvas.evaluate(el=>el.editor.getJSON());
  const original=await content();
  const count=page.locator('[data-tour="session"] strong');
  const typed=await count.innerText();
  assert.ok(Number(typed)>0);
  const assistant=button('Writing assistant');
  if(await assistant.getAttribute('aria-expanded')==='true') await assistant.click();
  await page.waitForFunction(()=>document.querySelector('.uw-editor-daily progress').value>0);
  await shot('Editor');
  const beforeCopy=await canvas.boundingBox();
  await button('Copy body').click();
  await page.locator('.uw-editor-copy-status:not(:empty)').waitFor();
  assert.equal((await canvas.boundingBox()).y,beforeCopy.y,'Copy confirmation leaves text in place');
  assert.ok((await page.evaluate(()=>navigator.clipboard.readText())).includes('The ferry ran empty'));
  await page.locator('.uw-editor-copy-status:not(:empty)').waitFor({state:'hidden'});
  await button('Compact document list').click();
  const excerpt=page.locator('.uw-document-excerpt').first();
  assert.equal(await excerpt.isVisible(),false);
  await assistant.click();
  const aiCalls=()=>requests.filter(r=>r.key==='/workspace/assistant');
  const panel=page.locator('#editor-assistant');
  const tool=name=>panel.getByRole('button',{name,exact:true});
  await tool('Suggestions').waitFor();
  await shot('Suggestions');
  await tool('Guided session').click();
  await tool('500 words').click();
  await panel.getByLabel('Writing intention',{exact:true}).selectOption('perspective');
  await shot('Guided');
  assert.equal(await tool('Find my direction').isDisabled(),true);
  await tool('Quick Prompts').click();
  const previous=await panel.locator('.uw-editor-prompt > p:last-of-type').innerText();
  await tool('Another prompt').click();
  assert.notEqual(await panel.locator('.uw-editor-prompt > p:last-of-type').innerText(),previous);
  await shot('Quick-prompts');
  await tool('Return to writing').click();
  assert.equal(await canvas.evaluate(el=>el===document.activeElement),true);
  await tool('Guided session').click();
  assert.equal(await tool('500 words').getAttribute('aria-pressed'),'true');
  assert.equal(await panel.getByLabel('Writing intention',{exact:true}).inputValue(),'perspective');
  assert.equal(aiCalls().length,0);
  await panel.locator('.uw-guided-consent input').check();
  await tool('Find my direction').click();
  await panel.getByRole('region',{name:'Your writing direction'}).waitFor();
  assert.equal(aiCalls().length,1);
  assert.equal(aiCalls()[0].body.guided_session.goal,500);
  assert.deepEqual(await content(),original);
  await panel.locator('.uw-guided-direction summary').click();
  await shot('Direction');
  const editSession=panel.locator('.uw-guided-edit');
  assert.equal(await editSession.getAttribute('aria-expanded'),'false');
  assert.equal(await tool('500 words').isVisible(),false);
  await editSession.click();
  assert.equal(await tool('500 words').getAttribute('aria-pressed'),'true');
  await editSession.click();
  await page.setViewportSize({width:1024,height:768});
  assert.equal(await panel.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
  assert.equal(await tool('Start writing').isEnabled(),true);
  assert.equal(aiCalls().length,1);
  await page.setViewportSize({width:1440,height:940});
  await tool('Suggestions').click();
  for (const width of [1680,1440,1280,1200]) {
    await page.setViewportSize({width,height:940});
    await shot('Panels-'+width);
    const layout=await page.evaluate(()=>{
      const toolbar=document.querySelector('.uw-editor-toolbar');
      const canvas=document.querySelector('.uw-editor-paper-scroll');
      return {width:toolbar.clientWidth,toolbarHeight:toolbar.offsetHeight,canvasHeight:canvas.clientHeight,
        overflow:toolbar.scrollWidth>toolbar.clientWidth+1 || canvas.scrollWidth>canvas.clientWidth+1 || document.documentElement.scrollWidth>innerWidth};
    });
    console.log(width,layout);
    assert.equal(layout.overflow,false);
    assert.ok(layout.canvasHeight>500);
    assert.ok(layout.toolbarHeight<=86,'Formatting fits at most two rows with both panels open');
  }
  await page.setViewportSize({width:1440,height:940});
  await page.locator('.uw-editor-session-controls summary').click();
  await page.getByText('Total written',{exact:false}).first().waitFor();
  await shot('Details');
  await page.locator('.uw-editor-session-controls summary').click();
  await button('Enter focus mode').click();
  await page.locator('#editor-library').waitFor({state:'hidden'});
  await shot('Focus');
  assert.equal(await button('Favorites').isVisible(),false);
  assert.equal(await page.locator('.uw-editor-save').isVisible(),true);
  await button('Exit focus mode').click();
  await settle();
  assert.equal(await canvas.evaluate(el=>window.__initialDesktopView===el.editor.view),true);
  assert.deepEqual(await content(),original);
  assert.equal(await count.innerText(),typed);
  await button('Dark theme').click();
  await shot('Dark');
  await button('Light theme').click();
  await page.getByLabel('Language',{exact:true}).selectOption('es');
  await page.setViewportSize({width:1200,height:850});
  await shot('Spanish');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByLabel('Idioma',{exact:true}).selectOption('en');
  await page.reload();
  await canvas.waitFor();
  await button('Compact document list').waitFor();
  assert.equal(await button('Compact document list').getAttribute('aria-pressed'),'true');
  await button('Compact document list').click();
  await excerpt.waitFor();
  assert.deepEqual(await content(),original);
  assert.deepEqual(errors,[]);
  console.log('PASS desktop editor, toolbar fit, compact library, session details, Focus, draft persistence');
};
