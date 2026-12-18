// Optional browser smoke test. Needs Playwright + a Chrome/Chromium already on the machine:
//   node tests-ui/ui.smoke.js            (set CHROME_PATH if Chrome is not auto-detected)
// External calls are mocked; nothing is sent anywhere.
const path = require('node:path');
const assert = require('node:assert');
const fs = require('node:fs');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('SKIP: playwright not installed'); process.exit(0); }

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shots = process.env.SHOTS_DIR;
let step = 0;
const ok = (m) => console.log('ok ' + (++step) + ' - ' + m);

(async () => {
  const exe = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  let outbound = [];
  await ctx.route(/^https?:\/\//, async route => {
    const u = route.request().url(); outbound.push(u);
    if (u.includes('hn.algolia.com/api')) return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hits: [{ objectID: '1', title: 'MOCK story about data centers', author: 'mock_author', url: 'https://example.com/mock', created_at: '2026-12-01T00:00:00Z', points: 5, num_comments: 2 }] }) });
    if (u.includes('mock-model.test/v1/chat/completions')) return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ scores: { fit: { value: 2, reason: 'MOCK reason', evidence_urls: ['https://example.com/evidence-1'] }, engagement: { value: 2, reason: 'uncited', evidence_urls: [] }, reach: { value: 1, reason: 'bad cite', evidence_urls: ['https://invented.example/x'] }, access: { value: null, reason: '', evidence_urls: [] } }, outreach: 'MOCK outreach [PLACEHOLDER]', quote_ideas: ['MOCK idea one', 'MOCK idea two'] }) } }] }) });
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    return route.abort();
  });
  const nav = (name) => page.click(`nav.tabs button:has-text("${name}")`);

  await page.goto(url);
  assert.match(await page.textContent('main'), /No articles yet/); ok('honest empty state');

  await page.click('button:has-text("Load synthetic demo data")');
  assert.match(await page.textContent('.col2'), /DEMO INPUT — brief, not the essay/);
  assert.match(await page.textContent('.col3'), /No partner has a fit score/); ok('demo brief labeled; nothing ranked without fit');

  await nav('All partners');
  assert.strictEqual(await page.locator('#prows tr').count(), 6);
  assert.match(await page.textContent('.report'), /1 merged/); assert.match(await page.textContent('.report'), /Invalid X handle/); ok('demo CSV import: 6 partners, dedup + error reported');
  await page.fill('#psearch', 'mayor'); assert.strictEqual(await page.locator('#prows tr').count(), 1);
  await page.fill('#psearch', ''); ok('search filters list');

  await page.fill('form[data-form=importCsv] textarea', 'name,x handle,follower count,profile url\n"Quoted, SYNTHETIC",@SYNTH_MAYOR,13000,https://example.com/m\nSYNTHETIC New,synth_new,7,https://example.com/n\n');
  await page.selectOption('form[data-form=importCsv] select[name=source]', 'research');
  await page.click('form[data-form=importCsv] button.primary');
  assert.strictEqual(await page.locator('#prows tr').count(), 7);
  let st = await page.evaluate(() => window.__app.state());
  const mayor = st.partners.find(p => p.handleNorm === 'synth_mayor');
  assert.deepStrictEqual(mayor.sources, ['internal', 'research']); assert.strictEqual(mayor.name, 'SYNTHETIC Mayor, Small Town'); ok('pasted CSV: quoted field, dedup by handle, source tags merged');

  await page.fill('form[data-form=quickAdd] input[name=name]', 'SYNTHETIC Quick'); await page.fill('form[data-form=quickAdd] input[name=handle]', '@synth_quick');
  await page.click('form[data-form=quickAdd] button'); assert.strictEqual(await page.locator('#prows tr').count(), 8);
  const nameInput = page.locator('#prows tr', { has: page.locator('input[value="@synth_quick"]') }).locator('input[data-f=name]');
  await nameInput.fill('SYNTHETIC Quick Edited'); await nameInput.dispatchEvent('change');
  st = await page.evaluate(() => window.__app.state()); assert.ok(st.partners.some(p => p.name === 'SYNTHETIC Quick Edited')); ok('quick add + inline edit');

  // evidence + scores for grid partner
  await page.locator('#prows tr', { has: page.locator('input[value="@synth_grid"]') }).locator('button:has-text("Open")').click();
  await page.fill('form[data-form=addEvidence] input[name=url]', 'https://example.com/evidence-1');
  await page.fill('form[data-form=addEvidence] input[name=date]', '2026-12-10');
  await page.fill('form[data-form=addEvidence] input[name=note]', 'SYNTHETIC evidence note');
  await page.click('form[data-form=addEvidence] button');
  await page.selectOption('select[data-d=fit]', '2'); await page.selectOption('select[data-d=engagement]', '1');
  assert.match(await page.textContent('.modal'), /Weighted score 1\.60/); assert.match(await page.textContent('.modal'), /coverage 71%/);
  await page.keyboard.press('Escape');
  await page.locator('#prows tr', { has: page.locator('input[value="@synth_mayor"]') }).locator('button:has-text("Open")').click();
  await page.selectOption('select[data-d=fit]', '1');
  assert.match(await page.textContent('.modal'), /scores entered with no evidence on file/);
  await page.click('.modal button:has-text("Close")'); ok('manual evidence + scores; unknown kept out of average; missing evidence flagged');

  await nav('Workspace');
  assert.strictEqual(await page.locator('.col3 .card').count(), 2);
  assert.match(await page.locator('.col3 .card').first().textContent(), /#1 @synth_grid/);
  assert.match(await page.textContent('.col3'), /6 partner\(s\) not ranked — fit score missing/);
  await page.click('button:has-text("Nominate top half")');
  assert.strictEqual(await page.locator('.col3 .card.sel').count(), 1); ok('ranked shortlist, fit required, top-half nomination');
  if (shots) await page.screenshot({ path: shots + '/workspace.png', fullPage: true });

  for (const [btn, msg] of [['Syndication across platforms', 'Hey, connect your social media accounts to unlock this feature.'], ['Generate 5 short-form videos', 'Hire Logan to get this feature.']]) {
    await page.click(`button:has-text("${btn}")`);
    assert.strictEqual((await page.textContent('.modal.narrow p')).trim(), msg); await page.click('.modal.narrow button');
  }
  ok('both stub pop-ups show the exact text');

  await page.click('button:has-text("Prepare drafts for selected")');
  assert.strictEqual(await page.locator('main textarea').count(), 2);
  const ta = page.locator('main textarea').first();
  assert.match(await ta.inputValue(), /TEMPLATE \(no model configured\)/); assert.match(await ta.inputValue(), /https:\/\/example\.com\/evidence-1/);
  await ta.fill('EDITED DRAFT BODY'); await ta.dispatchEvent('change');
  await page.locator('input[data-chg=draftStatus]').first().check();
  assert.strictEqual(await page.locator('button:has-text("Ask model for a proposal")').first().isDisabled(), true);
  assert.strictEqual(await page.locator('button', { hasText: /^(Send|Publish|Schedule|Post)\b/ }).count(), 0); ok('template drafts created, editable, reviewable; model unconfigured; no send control');

  await nav('Workspace'); await page.click('button:has-text("Plan 7-day queue from selected")');
  assert.strictEqual(await page.locator('main tbody tr').count(), 1);
  await page.locator('.day').nth(2).locator('button:has-text("+ Add")').click();
  const asset = page.locator('.day').nth(2).locator('input[data-f=asset]'); await asset.fill('SYNTHETIC own post'); await asset.dispatchEvent('change');
  assert.match(await page.textContent('main'), /plans only — nothing is scheduled or sent/); ok('7-day queue: plan from selection, add, edit');

  const grab = async (label) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`button:has-text("${label}")`)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  let d = await grab('Export CSV'); assert.match(d.name, /queue\.csv$/); assert.match(d.text, /SYNTHETIC own post/);
  d = await grab('Export JSON'); assert.strictEqual(JSON.parse(d.text).length, 2);
  await nav('Workspace');
  d = await grab('Shortlist CSV'); assert.match(d.text, /@synth_grid,internal,yes,1\.60,71%,2,1,,/);
  d = await grab('Everything JSON'); const b = JSON.parse(d.text); assert.strictEqual(b.drafts[0].body, 'EDITED DRAFT BODY'); assert.strictEqual(b.drafts[0].status, 'reviewed'); ok('CSV + JSON exports');

  await nav('Measurement');
  await page.fill('input[name=articleViews]', '25000'); await page.fill('input[name=postImpressions]', '400000'); await page.click('form[data-form=addMetric] button');
  assert.match(await page.textContent('.stats'), /25,000/); assert.match(await page.textContent('.stats'), /2\.50%/); assert.match(await page.textContent('.stats'), /975,000 views remaining/); ok('manual measurement: actual progress vs goal, impressions separate');

  await nav('History');
  for (const [t, v] of [['SYNTHETIC Past A', '100000'], ['SYNTHETIC Past B', '50000']]) { await page.fill('form[data-form=addHistory] input[name=title]', t); await page.fill('form[data-form=addHistory] input[name=views]', v); await page.click('form[data-form=addHistory] button'); }
  for (let i = 0; i < 2; i++) { const f = page.locator('form[data-form=addEngager]').nth(i); await f.locator('input[name=handle]').fill('@synth_grid'); await f.locator('button').click(); }
  assert.match(await page.textContent('main'), /@synth_grid\s*2 of 2/); assert.match(await page.textContent('.stats'), /75,000/); assert.match(await page.textContent('.stats'), /n = 2/); ok('history: repeat engager + baseline with n');

  await nav('Discover');
  await page.click('button:has-text("Search Hacker News")'); await page.waitForSelector('.lead');
  assert.match(await page.textContent('.lead'), /MOCK story/); assert.match(await page.textContent('.lead'), /retrieved \d{4}-\d\d-\d\d/);
  await page.click('button:has-text("Verify & add")');
  await page.fill('.modal input[name=handle]', '@synth_found'); await page.click('.modal form button.primary');
  st = await page.evaluate(() => window.__app.state());
  const found = st.partners.find(p => p.handleNorm === 'synth_found');
  assert.deepStrictEqual(found.sources, ['research']);
  const fe = st.evidence.find(e => e.partnerId === found.id); assert.strictEqual(fe.url, 'https://news.ycombinator.com/item?id=1'); assert.strictEqual(fe.origin, 'discovery');
  assert.ok(!Object.keys(st.scores).some(k => k.endsWith(found.id)));
  await page.click('button:has-text("Search Bluesky profiles")'); await page.waitForFunction(() => /failed or source unreachable/.test(document.body.textContent));
  assert.strictEqual(await page.locator('a.btn[href^="https://x.com/search"]').count(), 2); ok('discovery: leads with source URL + date, human verify-and-add, failure falls back to one-click queries');

  await nav('Adapters & data');
  assert.match(await page.textContent('main'), /unconfigured/);
  for (const [f, v] of [['endpoint', 'http://mock-model.test'], ['model', 'mock']]) { const i = page.locator(`input[data-f=${f}]`); await i.fill(v); await i.dispatchEvent('change'); }
  await page.locator('input[data-chg=menabled]').check();
  await nav('Drafts'); await page.locator('button:has-text("Ask model for a proposal")').first().click(); await page.waitForSelector('.modal:has-text("Model proposal")');
  const mt = await page.textContent('.modal'); assert.match(mt, /fit: 2/); assert.match(mt, /engagement: unknown/); assert.match(mt, /reach: unknown/); assert.match(mt, /1 cited URL\(s\) were not in your evidence/);
  await page.click('button[data-act=acceptDraft][data-k=quote]'); await page.click('.modal button:has-text("Close")');
  assert.match(await page.locator('main textarea').nth(1).inputValue(), /MOCK idea one/); assert.match(await page.textContent('main'), /model proposal — review/); ok('opt-in model adapter (mocked endpoint): uncited scores stay unknown, proposal needs acceptance');

  await page.reload();
  st = await page.evaluate(() => window.__app.state());
  assert.strictEqual(st.partners.length, 9); assert.strictEqual(st.queue.length, 2); assert.strictEqual(st.metrics.length, 1); assert.strictEqual(st.history.length, 2);
  assert.ok(st.drafts.some(x => x.body === 'EDITED DRAFT BODY' && x.status === 'reviewed')); assert.strictEqual(st.version, 1); ok('state persists across reload (localStorage v1)');

  const [bk] = await Promise.all([page.waitForEvent('download'), (async () => { await nav('Adapters & data'); await page.click('button:has-text("Download JSON backup")'); })()]);
  const bpath = await bk.path();
  await page.click('button:has-text("Erase all local data")'); assert.strictEqual((await page.evaluate(() => window.__app.state())).partners.length, 0);
  await page.setInputFiles('input[data-chg=restore]', { name: 'backup.json', mimeType: 'application/json', buffer: fs.readFileSync(bpath) });
  await page.waitForFunction(() => window.__app.state().partners.length === 9); ok('JSON backup + restore');

  await nav('Workspace');
  await page.fill('form[data-form=addArticle] input[name=title]', 'SYNTHETIC pasted essay'); await page.fill('#newArticleText', 'SYNTHETIC essay body text.'); await page.click('form[data-form=addArticle] button.primary');
  assert.match(await page.textContent('.col2'), /essay text supplied/); assert.match(await page.textContent('.col3'), /No partner has a fit score/); ok('paste a new essay; scores are per article');

  await page.setViewportSize({ width: 390, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); ok('no horizontal overflow at 390px');
  if (shots) await page.screenshot({ path: shots + '/mobile.png' });

  const bad = outbound.filter(u => !/hn\.algolia\.com|public\.api\.bsky\.app|mock-model\.test/.test(u));
  assert.deepStrictEqual(bad, []); assert.deepStrictEqual(errors, []); ok('no unexpected network requests, no console errors');
  await browser.close();
  console.log('\nUI smoke: ' + step + ' checks passed');
})().catch(e => { console.error('FAIL after step ' + step + ':', e.message); process.exit(1); });
