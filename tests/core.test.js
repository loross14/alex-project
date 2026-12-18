// Run: node --test tests/core.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../core.js');

function fakeStorage() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; }
function seeded() {
  const s = C.emptyState();
  s.articles.push({ id: 'a1', title: 'Demo', text: 'x', isDemoBrief: true, goalViews: 1000000, goalDays: 7, url: '' });
  return s;
}

test('parseCSV handles quoted fields, escaped quotes, CRLF and embedded newlines', () => {
  const rows = C.parseCSV('a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n\r\n1,2,3');
  assert.deepStrictEqual(rows, [['a', 'b', 'c'], ['x, y', 'he said "hi"', 'line1\nline2'], ['1', '2', '3']]);
});

test('normalizeHandle strips @, URLs and case', () => {
  assert.strictEqual(C.normalizeHandle('@Foo_Bar'), 'foo_bar');
  assert.strictEqual(C.normalizeHandle('https://x.com/Foo_Bar?s=20'), 'foo_bar');
  assert.strictEqual(C.normalizeHandle('https://twitter.com/Foo_Bar/'), 'foo_bar');
  assert.strictEqual(C.normalizeHandle('  '), '');
});

test('CSV import: dedup by normalized handle, errors, warnings, dated snapshots', () => {
  const s = seeded();
  const rep = C.importPartnersCSV(s, C.DEMO_CSV, { sourceTag: 'internal', snapshotDate: '2026-12-18', synthetic: true });
  assert.strictEqual(rep.rows, 8);
  assert.strictEqual(rep.added, 6);
  assert.strictEqual(rep.merged, 1);
  assert.strictEqual(rep.duplicatesInFile, 1);
  assert.strictEqual(rep.errors.length, 1);          // bad handle row
  assert.strictEqual(rep.warnings.length, 1);        // "lots" followers
  assert.strictEqual(s.partners.length, 6);
  const mayor = C.findByHandle(s, 'synth_mayor');
  assert.strictEqual(mayor.name, 'SYNTHETIC Mayor, Small Town');
  assert.deepStrictEqual(mayor.followerSnapshots, [{ count: 12400, date: '2026-12-18' }]);
  assert.strictEqual(C.findByHandle(s, 'synth_reporter').handle, '@synth_reporter');
  assert.strictEqual(C.latestSnapshot(C.findByHandle(s, 'synth_dev')).count, 95500);
  assert.strictEqual(C.latestSnapshot(C.findByHandle(s, 'synth_water')), null); // blank = unknown, not 0
  assert.strictEqual(C.latestSnapshot(C.findByHandle(s, 'synth_ai_news')), null);
  assert.strictEqual(C.findByHandle(s, 'synth_grid').followerSnapshots.length, 2); // both snapshots kept
});

test('re-import with another tag preserves and merges source tags; no duplicates', () => {
  const s = seeded();
  C.importPartnersCSV(s, C.DEMO_CSV, { sourceTag: 'internal', snapshotDate: '2026-12-18' });
  const rep = C.importPartnersCSV(s, 'handle\n@SYNTH_water\nnew_research', { sourceTag: 'research', snapshotDate: '2026-12-19' });
  assert.strictEqual(rep.merged, 1); assert.strictEqual(rep.added, 1);
  assert.deepStrictEqual(C.findByHandle(s, 'synth_water').sources, ['internal', 'research']);
  assert.deepStrictEqual(C.findByHandle(s, 'new_research').sources, ['research']);
  assert.deepStrictEqual(C.findByHandle(s, 'synth_grid').sources, ['internal']);
  assert.strictEqual(s.partners.length, 7);
});

test('CSV import without a handle column is a clear error', () => {
  const rep = C.importPartnersCSV(seeded(), 'name,followers\nA,1');
  assert.strictEqual(rep.added, 0); assert.match(rep.errors[0].message, /handle column/);
});

test('demo CSV file on disk matches the built-in synthetic data', () => {
  const f = fs.readFileSync(path.join(__dirname, '..', 'demo', 'synthetic-partners.csv'), 'utf8');
  assert.strictEqual(f, C.DEMO_CSV);
  assert.ok(C.parseCSV(f).slice(1).every(r => /^SYNTHETIC/.test(r[0])));
});

test('ranking: weighted average of known scores, 3:2:1:1', () => {
  let r = C.computeRank({ fit: 2, engagement: 1, reach: 0, access: 2 });
  assert.strictEqual(r.rankable, true);
  assert.ok(Math.abs(r.score - 10 / 7) < 1e-9); assert.strictEqual(r.coverage, 1);
  r = C.computeRank({ fit: 2, engagement: null, reach: 1, access: null });
  assert.ok(Math.abs(r.score - 7 / 4) < 1e-9); assert.ok(Math.abs(r.coverage - 4 / 7) < 1e-9);
});

test('ranking: unknown is distinct from zero', () => {
  const zero = C.computeRank({ fit: 2, engagement: 0, reach: null, access: null });
  const unknown = C.computeRank({ fit: 2, engagement: null, reach: null, access: null });
  assert.ok(Math.abs(zero.score - 6 / 5) < 1e-9);
  assert.strictEqual(unknown.score, 2);
  assert.ok(zero.coverage > unknown.coverage);
});

test('ranking: fit is required; fit=0 still ranks', () => {
  const r = C.computeRank({ fit: null, engagement: 2, reach: 2, access: 2 });
  assert.strictEqual(r.rankable, false); assert.strictEqual(r.score, null); assert.match(r.reason, /Fit/);
  assert.strictEqual(C.computeRank({ fit: 0, engagement: null, reach: null, access: null }).rankable, true);
});

test('rankPartners orders by score then coverage and separates unranked; setScore validates', () => {
  const s = seeded();
  C.importPartnersCSV(s, C.DEMO_CSV, {});
  const g = C.findByHandle(s, 'synth_grid'), m = C.findByHandle(s, 'synth_mayor'), w = C.findByHandle(s, 'synth_water');
  C.setScore(s, 'a1', g.id, 'fit', 2, 'reason'); C.setScore(s, 'a1', g.id, 'engagement', 2);
  C.setScore(s, 'a1', m.id, 'fit', 2);
  C.setScore(s, 'a1', w.id, 'fit', 1); C.setScore(s, 'a1', w.id, 'access', '');
  assert.throws(() => C.setScore(s, 'a1', w.id, 'fit', 3));
  const { ranked, unranked } = C.rankPartners(s, 'a1');
  assert.deepStrictEqual(ranked.map(r => r.partner.handleNorm), ['synth_grid', 'synth_mayor', 'synth_water']);
  assert.strictEqual(unranked.length, 3);
  assert.strictEqual(C.getScores(s, 'a1', w.id).access, null);
  assert.strictEqual(C.getScores(s, 'a2', g.id).fit, null); // scores are per article
});

test('selection, top-half nomination, template drafts, queue plan', () => {
  const s = seeded();
  C.importPartnersCSV(s, C.DEMO_CSV, {});
  ['synth_grid', 'synth_mayor', 'synth_water'].forEach((h, i) => C.setScore(s, 'a1', C.findByHandle(s, h).id, 'fit', 2 - (i > 1 ? 1 : 0)));
  assert.strictEqual(C.nominateTopHalf(s, 'a1'), 2);
  const g = C.findByHandle(s, 'synth_grid');
  assert.ok(C.isSelected(s, 'a1', g.id));
  C.toggleSelected(s, 'a1', g.id); assert.ok(!C.isSelected(s, 'a1', g.id));
  C.toggleSelected(s, 'a1', g.id, true);
  C.addEvidence(s, { partnerId: g.id, url: 'https://example.com/post/1', date: '2026-12-01', note: 'SYNTHETIC evidence note' });
  assert.throws(() => C.addEvidence(s, { partnerId: g.id, url: 'ftp://nope' }));
  assert.strictEqual(C.prepareDrafts(s, 'a1'), 4);
  assert.strictEqual(C.prepareDrafts(s, 'a1'), 0); // never overwrites edits
  const d = C.getDraft(s, 'a1', g.id, 'outreach');
  assert.match(d.body, /TEMPLATE/); assert.match(d.body, /\[ONE-SENTENCE THESIS/); assert.match(d.body, /https:\/\/example\.com\/post\/1/);
  assert.match(d.body, /DEMO BRIEF/);
  const m = C.findByHandle(s, 'synth_mayor');
  assert.match(C.getDraft(s, 'a1', m.id, 'outreach').body, /NO EVIDENCE RECORDED/);
  assert.strictEqual(C.planFromSelection(s, 'a1'), 2);
  assert.strictEqual(C.planFromSelection(s, 'a1'), 0);
  assert.ok(s.queue.every(q => q.day >= 1 && q.day <= 7 && q.status === 'planned'));
  assert.throws(() => C.addQueueItem(s, { articleId: 'a1', day: 9 }));
});

test('exports: CSV round-trips and JSON bundle carries no-send note', () => {
  const s = seeded();
  C.importPartnersCSV(s, C.DEMO_CSV, { snapshotDate: '2026-12-18' });
  const m = C.findByHandle(s, 'synth_mayor');
  C.setScore(s, 'a1', m.id, 'fit', 2); C.toggleSelected(s, 'a1', m.id, true);
  C.prepareDrafts(s, 'a1'); C.planFromSelection(s, 'a1');
  const csv = C.toCSV(C.shortlistRows(s, 'a1'), C.SHORTLIST_COLS);
  const back = C.parseCSV(csv);
  assert.deepStrictEqual(back[0], C.SHORTLIST_COLS);
  assert.strictEqual(back[1][1], 'SYNTHETIC Mayor, Small Town');
  assert.strictEqual(back[1][7], '2'); assert.strictEqual(back[1][8], ''); // unknown exports blank, not 0
  const dcsv = C.parseCSV(C.toCSV(C.draftRows(s, 'a1'), C.DRAFT_COLS));
  assert.strictEqual(dcsv.length, 3); assert.match(dcsv[1][5], /\n/);
  const b = JSON.parse(JSON.stringify(C.exportBundle(s, 'a1')));
  assert.strictEqual(b.queue.length, 1); assert.strictEqual(b.shortlist.length, 1); assert.match(b.note, /Nothing here was sent/);
});

test('persistence: save/load round-trip, migrate fills missing keys, corrupt storage is safe', () => {
  const st = fakeStorage(), s = seeded();
  C.importPartnersCSV(s, C.DEMO_CSV, {});
  C.save(st, s);
  assert.deepStrictEqual(C.load(st), s);
  st.setItem(C.STORAGE_KEY, JSON.stringify({ version: 0, partners: [{ id: 'p' }] }));
  const m = C.load(st);
  assert.strictEqual(m.version, C.SCHEMA_VERSION); assert.deepStrictEqual(m.queue, []); assert.strictEqual(m.partners.length, 1);
  st.setItem(C.STORAGE_KEY, '{not json');
  assert.deepStrictEqual(C.load(st).partners, []);
});

test('measurement: article views kept separate from impressions/clicks; blanks are not zeros', () => {
  const s = seeded();
  C.addMetric(s, { articleId: 'a1', date: '2026-12-19', articleViews: 1000, postImpressions: 50000, postClicks: 400 });
  C.addMetric(s, { articleId: 'a1', date: '2026-12-20', articleViews: '', postImpressions: 70000, postClicks: '' });
  C.addMetric(s, { articleId: 'other', date: '2026-12-20', articleViews: 999 });
  assert.throws(() => C.addMetric(s, { articleId: 'a1', date: '2026-12-21', articleViews: -1 }));
  const p = C.progress(s, 'a1');
  assert.strictEqual(p.articleViews, 1000); assert.strictEqual(p.postImpressions, 120000); assert.strictEqual(p.postClicks, 400);
  assert.strictEqual(p.daysWithViews, 1); assert.strictEqual(p.pct, 0.001); assert.strictEqual(p.remaining, 999000);
});

test('history: repeat engagers need 2+ distinct articles; baseline reports n', () => {
  const s = seeded();
  const rep = C.importHistoryCSV(s, [
    'article_title,article_url,article_date,article_views,engager_handle,engagement_type,evidence_url',
    'SYNTHETIC Past A,https://example.com/a,2026-10-01,"120,000",@synth_grid,quote,https://example.com/q1',
    'SYNTHETIC Past A,,,,@synth_grid,reply,',
    'SYNTHETIC Past A,,,,@one_timer_demo,repost,',
    'SYNTHETIC Past B,https://example.com/b,2026-11-01,80000,Synth_Grid,repost,',
    'SYNTHETIC Past C,,,,bad handle!,repost,'
  ].join('\n'));
  assert.strictEqual(rep.articles, 3); assert.strictEqual(rep.engagers, 4); assert.strictEqual(rep.errors.length, 1);
  const r = C.repeatEngagers(s);
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].handleNorm, 'synth_grid'); assert.strictEqual(r[0].count, 2);
  const b = C.baseline(s);
  assert.strictEqual(b.n, 2); assert.strictEqual(b.total, 3); assert.strictEqual(b.median, 100000);
  assert.strictEqual(C.baseline(seeded()).median, null);
});

test('discovery mappers keep source URL and retrieval date; add nothing', () => {
  const hn = C.mapHNHits({ hits: [{ objectID: '42', title: 'T', author: 'someone', url: 'https://example.com/x', created_at: '2026-12-01T10:00:00Z', points: 10, num_comments: 3 }] }, '2026-12-18');
  assert.strictEqual(hn[0].sourceUrl, 'https://news.ycombinator.com/item?id=42');
  assert.strictEqual(hn[0].date, '2026-12-01'); assert.strictEqual(hn[0].retrievedAt, '2026-12-18');
  const b = C.mapBskyActors({ actors: [{ handle: 'x.bsky.social', displayName: 'X' }] }, '2026-12-18');
  assert.strictEqual(b[0].sourceUrl, 'https://bsky.app/profile/x.bsky.social');
  assert.deepStrictEqual(C.mapHNHits({}, 'd'), []);
  assert.ok(C.searchLinks('data centers "water use"').every(l => /^https:\/\//.test(l.url) && !/ /.test(l.url)));
});

test('model proposals: scores without supplied evidence stay unknown; invented URLs dropped', () => {
  const p = C.sanitizeModelProposal({
    scores: {
      fit: { value: 2, reason: 'r', evidence_urls: ['https://example.com/ok', 'https://invented.example/x'] },
      engagement: { value: 2, reason: 'no cite', evidence_urls: [] },
      reach: { value: 5, evidence_urls: ['https://example.com/ok'] },
      access: { value: 1, evidence_urls: ['https://invented.example/y'] }
    }, outreach: 'hi', quote_ideas: ['a', 2, 'b']
  }, ['https://example.com/ok']);
  assert.strictEqual(p.scores.fit.value, 2); assert.deepStrictEqual(p.scores.fit.urls, ['https://example.com/ok']);
  assert.strictEqual(p.scores.engagement.value, null); assert.match(p.scores.engagement.note, /unknown/);
  assert.strictEqual(p.scores.reach.value, null); assert.strictEqual(p.scores.access.value, null);
  assert.strictEqual(p.droppedUrls.length, 2); assert.deepStrictEqual(p.quoteIdeas, ['a', 'b']);
  assert.deepStrictEqual(C.extractJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => C.extractJSON('nope'));
});
