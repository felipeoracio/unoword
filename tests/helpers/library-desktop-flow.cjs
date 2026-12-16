const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');

module.exports = async ({page,context,origin,owner,documents,folders,requests,errors}) => {
  const out = path.resolve(__dirname, '../artifacts/desktop-library');
  fs.mkdirSync(out, {recursive:true});
  await context.addInitScript(id => localStorage.setItem('uno-tour-launch-hidden:'+id, '1'), owner);
  folders.push({id:randomUUID(),name:'Lake essays'}, {id:randomUUID(),name:'Field notes'});
  const titles = ['The Last Ferry','A Map of Small Things','Winter at the Pier','Notes from the Train','Chapter 12','Chapter 2','Old journals','Cut scenes'];
  const story = [
    'Every morning at six, my father walked down to the dock with two cups of coffee. One for him, one for the captain.',
    'Even after the bridge opened, he kept going. The ferry ran empty most days, cutting a white seam across the lake.',
    'On the last morning, I went with him. He handed me the second cup without a word.',
    'It was the first time I’d seen his hands shake.'
  ];
  const ids = titles.map((title,i) => {
    const id=randomUUID();
    const lines=i===0 ? story : i===1 ? Array.from({length:45},(_,n)=>'Field note '+n+'. I sketched the shoreline as it looked from the footbridge.') : ['A pencil mark on the window frame.'];
    const content={type:'doc',content:lines.map(text=>({type:'paragraph',content:[{type:'text',text}]}))};
    const date=n=>new Date(Date.now()-n*86400000).toISOString();
    documents.set(id,{id,user_id:owner,title,revision:1,mutation_id:randomUUID(),favorite:i<2,
      ai_allowed:false,created_at:date(15-i),updated_at:date(i),content,plain_text:lines.join('\n'),
      folder_id:i<4?folders[i%2].id:null,status:i===6?'archived':i===7?'trashed':'active',
      completion_status:i===2?'completed':'draft'});
    return id;
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const library=page.locator('#editor-library');
  const row=i=>library.locator('.uw-editor-document').filter({hasText:titles[i]});
  const search=library.getByRole('textbox',{name:'Search your writing'});
  const sort=library.getByLabel('Sort documents');
  const canvas=page.getByRole('textbox',{name:'Document content'});
  const scroll=page.locator('.uw-editor-paper-scroll');
  const ready=async i=>{
    await page.waitForFunction(name=>document.querySelector('.uw-editor-title')?.value===name,titles[i]);
    await canvas.waitFor();
    await page.locator(".uw-editor-paper-scroll:not([inert])").waitFor();
  };
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(out,name+'.png')});
  };
  const position=()=>canvas.evaluate(el=>el.editor.state.selection.head);
  const top=()=>scroll.evaluate(el=>Math.round(el.scrollTop));
  await page.setViewportSize({width:1440,height:940});
  await page.goto(origin+'/editor?document='+ids[0]);
  await ready(0);
  await row(5).waitFor();
  assert.equal(await library.locator('.uw-editor-document').count(),6);
  await shot('Library');
  if(process.env.AXE_SCRIPT) {
    await page.addScriptTag({path:process.env.AXE_SCRIPT});
    const issues=await library.evaluate(async el=>(await axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}))
      .violations.map(v=>[v.id,v.nodes.map(node=>node.target)]));
    assert.deepEqual(issues,[],'Library accessibility');
  }
  await library.locator('.uw-editor-folder-menu summary').last().click();
  await library.getByRole('button',{name:'Rename',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Rename folder'});
  await dialog.getByRole('textbox').fill('Travel notes');
  await dialog.getByRole('button',{name:'Save'}).click();
  await button('Travel notes').waitFor();
  assert.equal(await library.locator('.uw-document-excerpt').count(),1,'Unloaded drafts do not have empty placeholders');
  await sort.selectOption('created');
  assert.equal(await library.locator('.uw-editor-document strong').first().innerText(),titles[5]);
  await sort.selectOption('title');
  const ordered=await library.locator('.uw-editor-document strong').allTextContents();
  assert.equal(ordered[0],titles[1]);
  assert.ok(ordered.indexOf(titles[5])<ordered.indexOf(titles[4]));
  await button('Lake essays').click();
  assert.equal(await library.locator('.uw-editor-document').count(),2);
  await library.getByLabel('Completion status').selectOption('completed');
  assert.equal(await library.locator('.uw-editor-document').count(),1);
  await button('Show current').click();
  await library.locator('.uw-folder-toggle').click();
  assert.equal(await button('Lake essays').isVisible(),false);
  await search.fill('  shoreline  ');
  await row(1).waitFor();
  assert.equal(await library.locator('.uw-editor-document').count(),1);
  await search.press('Escape');
  assert.equal(await search.inputValue(),'');
  await search.fill('nothing like this');
  await button('Show all documents').click();
  assert.equal(await library.locator('.uw-editor-document').count(),6);
  assert.equal(requests.filter(r=>r.method==='PUT' && r.key.startsWith('/workspace/documents/')).length,0);
  await row(1).click();await ready(1);
  assert.equal(new URL(page.url()).searchParams.get('document'),ids[1]);
  await canvas.evaluate(el=>el.editor.chain().focus().setTextSelection(1175).run());
  await page.waitForFunction(()=>document.activeElement?.editor?.state.selection.head===1175);
  await page.keyboard.type('small ',{delay:25});
  await page.locator('.uw-editor-save .uw-studio-status[data-tone="success"]').waitFor();
  await scroll.evaluate(el=>el.scrollTop=970);
  await page.waitForFunction(()=>document.querySelector('.uw-editor-paper-scroll').scrollTop>900);
  const head=await position(), offset=await top(), content=await canvas.textContent();
  assert.equal(head,1181);
  assert.ok(content.includes('small '));
  const savedWrites = () => requests.filter(r=>r.method==='PUT' && r.key.startsWith('/workspace/documents/')).length;
  const writes = savedWrites();
  assert.ok(writes>0);
  await row(0).click();await ready(0);
  assert.equal(await top(),0);
  await row(1).click();await ready(1);
  assert.equal(await position(),head,'Caret follows the draft');
  assert.equal(await top(),offset,'Paper scroll follows the draft');
  await page.reload();await ready(1);
  assert.equal(await position(),head,'Caret after confirmed save and reload');
  assert.equal(await top(),offset,'Scroll after reload');
  assert.equal(await canvas.textContent(),content);
  assert.equal(savedWrites(),writes,'Restoring a draft does not write it again');
  assert.equal(await sort.inputValue(),'title');
  const key='uno-place:'+owner+':'+ids[1];
  const stored=await page.evaluate(key=>sessionStorage.getItem(key),key);
  assert.ok(!stored.includes('footbridge'));
  await row(0).click();await ready(0);
  await page.evaluate(key=>{
    const place=JSON.parse(sessionStorage.getItem(key));
    sessionStorage.setItem(key, JSON.stringify({...place,mutation:'different-version'}));
  },key);
  await row(1).click();await ready(1);
  assert.equal(await top(),0,'Ignore a stale location');
  assert.notEqual(await position(),head);
  await row(0).click();await ready(0);
  await sort.selectOption('edited');
  await button('Dark theme').click();await shot('Library-dark');
  await page.getByLabel('Language',{exact:true}).selectOption('es');
  await page.setViewportSize({width:1200,height:760});
  await shot('Library-es');
  assert.equal(await library.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
  await page.getByLabel('Idioma',{exact:true}).selectOption('en');
  await search.fill('shoreline');
  await button('New document').click();
  await page.waitForFunction(()=>document.querySelector('.uw-editor-title')?.value==='Untitled');
  assert.equal(await search.inputValue(),'');
  assert.notEqual(new URL(page.url()).searchParams.get('document'),ids[0]);
  await page.locator('.uw-editor-save .uw-studio-status[data-tone="success"]').waitFor();
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('.uw-editor-title')?.value==='Untitled');
  assert.equal(requests.some(r=>r.key==='/workspace/assistant'),false);
  assert.deepEqual(errors,[]);
  console.log('PASS desktop library: sorting, folders, filters, server content search, draft links, saved position, stale version rejection, reload and isolation from AI');
};
