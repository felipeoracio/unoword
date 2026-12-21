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
  assert.match(blog, /href="https:\/\/unoword\.substack\.com\/p\/build-writing-habits-paradigm-shift"/);
  assert.match(blog, /href="https:\/\/unoword\.substack\.com\/p\/what-to-write-when-you-have-nothing-to-say"/);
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
