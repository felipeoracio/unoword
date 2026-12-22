const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dist = 'frontend/dist/';
const read = path => fs.readFileSync(dist + path, 'utf8');
test('public blog is crawlable without JavaScript and linked from home', () => {
  const blog = read('blog/index.html'), home = read('index.html');
  assert.match(home, /href="\/blog"/);
  assert.match(home, /Writing Habit Tracker &amp; Writing Companion/);
  assert.match(blog, /data-prerendered="true"/);
  assert.match(blog, /<h1[^>]*>Build a writing habit, one word at a time\.<\/h1>/);
  assert.match(blog, /href="https:\/\/unoword\.app\/blog"/);
  assert.match(blog, /"@type":"Blog"/);
  assert.equal((blog.match(/type="application\/ld\+json"/g) || []).length, 1);
  assert.match(blog, /href="\/blog\/build-writing-habits-paradigm-shift"/);
  assert.match(blog, /href="\/blog\/what-to-write-when-you-have-nothing-to-say"/);
  assert.ok(!blog.includes("unoword.substack.com/p/"));
  assert.ok(!blog.includes('"@type":"SoftwareApplication"'));
  assert.match(read('sitemap.xml'), /<loc>https:\/\/unoword\.app\/blog<\/loc>/);
});
test('private SPA shell and non-public pages are not indexable', () => {
  const shell = read('app-shell.html');
  assert.match(shell, /name="robots" content="noindex, nofollow"/);
  assert.match(shell, /<div id="root"><\/div>/);
  assert.ok(!shell.includes('application/ld+json'));
  assert.match(read('terms/index.html'), /name="robots" content="noindex, nofollow"/);
  for (const path of ['app', 'editor', 'account', 'projects', 'terms', 'settings', 'admin'])
    assert.ok(!read('sitemap.xml').includes('https://unoword.app/' + path));
  const rewrites = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).services.frontend.rewrites;
  assert.ok(rewrites.some(r => r.source === '/blog/:slug' && r.destination === '/blog/:slug/index.html'));
  assert.deepEqual(rewrites.at(-1), { source: '/(.*)', destination: '/app-shell.html' });
});


test("both original articles are complete native pages with separate metadata and no private email links", () => {
  const expected = [
    ["build-writing-habits-paradigm-shift", "How to Build a Writing Habit Through Paradigm Shifting", "2026-12-08", "It was years back right before I started my walk across America.", "Tracking your progress will help you see improvement throughout your writing journey."],
    ["what-to-write-when-you-have-nothing-to-say", "What to Write When You Have Nothing to Say", "2026-11-16", "As I sit here in my bed thinking", "Build a writing habit. Subscribe for practical tips and the free UnoWord Chrome extension."],
  ];
  for (const [slug, title, date, first, last] of expected) {
    const html = read("blog/" + slug + "/index.html");
    const url = "https://unoword.app/blog/" + slug;
    const metadata = JSON.parse(html.match(/<script id="public-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(metadata["@type"], "BlogPosting");
    assert.equal(metadata.headline, title);
    assert.equal(metadata.datePublished, date);
    assert.equal(metadata.mainEntityOfPage, url);
    assert.equal(metadata.author.name, "UnoWord");
    assert.equal(metadata.author["@type"], "Organization");
    assert.ok(html.includes('href="' + url + '"'));
    assert.ok(html.includes('content="' + url + '"'));
    assert.ok(html.includes('<h1>' + title + '</h1>'));
    assert.ok(html.includes(first) && html.includes(last));
    assert.match(html, /<ul>/);
    assert.ok(!/link\.sbstck\.com|unsubscribe|View this post on the web|548 Market Street|utm_source|r=9euode/i.test(html));
    assert.ok(read('sitemap.xml').includes('<loc>' + url + '</loc>'));
  }
  const habit = read("blog/build-writing-habits-paradigm-shift/index.html");
  assert.match(habit, /<h2>How can you start with Paradigm Shifting<\/h2>/);
  assert.match(habit, /<h3>Hard Way<\/h3>/);
  assert.ok(habit.includes("25-100 words a day"));
  const prompts = read("blog/what-to-write-when-you-have-nothing-to-say/index.html");
  assert.match(prompts, /<pre><code>Act as my personal writing coach/);
  assert.match(prompts, /<h3>Personalized Prompts<\/h3>/);
  for (const href of ["https://felipeoracio.substack.com/p/stepping-into-the-unknown", "https://leximerritt.substack.com/p/20-questions-for-self-discovery-a", "https://jeysjournals.substack.com/p/50-writing-prompts-for-people-who", "https://substack.com/@overteawithmadi/note/c-376329017"])
    assert.ok(prompts.includes('href="' + href + '"'));
});

test("new keyword-led editorial articles have native HTML, correct metadata, internal links and sitemap", () => {
  const pages = [
    ["how-to-get-back-into-writing-after-a-break", "How to Get Back Into Writing After a Break", "Minutes 1–3: Read only your last page", "/blog/build-writing-habits-paradigm-shift"],
    ["how-to-use-ai-for-writing-ideas", "How to Use AI for Writing Ideas Without Losing Your Voice", "Ask for questions before asking for ideas", "/blog/what-to-write-when-you-have-nothing-to-say"],
  ];
  for (const [slug, title, phrase, internal] of pages) {
    const path = "/blog/" + slug;
    const url = "https://unoword.app" + path;
    const html = read("blog/" + slug + "/index.html");
    const metadata = JSON.parse(html.match(/<script id="public-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(metadata.headline, title);
    assert.equal(metadata.author.name, "UnoWord");
    assert.equal(metadata.mainEntityOfPage, url);
    assert.ok(html.includes('<h1>' + title + '</h1>') && html.includes(phrase));
    assert.ok(html.includes('href="' + url + '"') && html.includes('href="' + internal + '"'));
    assert.ok(read('sitemap.xml').includes('<loc>' + url + '</loc>'));
    assert.ok(read('blog/index.html').includes('href="' + path + '"'));
    assert.match(html, /<pre><code>/);
  }
});

test("six additional researched guides are present; all ten native articles are listed and indexable", () => {
  const cases = [["how-many-words-should-you-write-a-day","How Many Words Should You Write a Day?","Start with your actual writing capacity"],["how-to-track-writing-progress","How to Track Writing Progress Without Counting Every Word","Choose a measure that fits the work"],["how-to-find-time-to-write-with-a-full-time-job","How to Find Time to Write With a Full-Time Job","Make your schedule specific"],["how-to-organize-memoir-ideas","How to Organize Memoir Ideas Before You Start Writing","Turn memories into scene cards"],["how-to-finish-a-first-draft","How to Finish a First Draft Without Editing Every Sentence","Define what a finished first draft means"],["how-to-outline-a-personal-essay","How to Outline a Personal Essay Around One Meaningful Moment","Choose one moment"]];
  const blog = read("blog/index.html"), sitemap=read("sitemap.xml");
  const native = new Set([...blog.matchAll(/href="(\/blog\/[a-z0-9-]+)"/g)].map(m=>m[1]));
  assert.equal(native.size,10);
  for (const [slug,title,phrase] of cases) {
    const path = "/blog/"+slug, url="https://unoword.app"+path;
    const html=read("blog/"+slug+"/index.html");
    const metadata=JSON.parse(html.match(/<script id="public-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(metadata.headline,title);
    assert.equal(metadata.author.name,"UnoWord");
    assert.equal(metadata.mainEntityOfPage,url);
    assert.ok(html.includes('<h1>'+title+'</h1>') && html.includes(phrase));
    assert.ok(html.includes('href="'+url+'"') && sitemap.includes('<loc>'+url+'</loc>') && native.has(path));
    assert.match(html,/content="index, follow"/);
  }
});
