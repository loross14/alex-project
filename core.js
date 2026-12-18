/* Essay Distribution Workspace — core logic (no DOM). Works in the browser (window.Core) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SCHEMA_VERSION = 1;
  var STORAGE_KEY = 'essay-distribution-workspace';
  var WEIGHTS = { fit: 3, engagement: 2, reach: 1, access: 1 };
  var DIMS = ['fit', 'engagement', 'reach', 'access'];
  var TOTAL_WEIGHT = 7;

  var DEMO_BRIEF_TITLE = 'Data Centers Done Right';
  var DEMO_BRIEF_TEXT =
    'DEMO INPUT — this is the challenge brief, NOT the essay. Paste or import the real essay text to replace it.\n\n' +
    'Brief: The planned X Article "Data Centers Done Right" explains how local communities and data center developers ' +
    'can negotiate win-win deals while addressing legitimate concerns about electricity prices, water use, and noise. ' +
    'It is the first in a series of action-guiding essays on data centers and AI. Goal: 1 million article views within the first week.';

  var DEMO_CSV = [
    'name,x handle,follower count,profile url',
    'SYNTHETIC Grid Policy Analyst,@synth_grid,48200,https://example.com/synth_grid',
    '"SYNTHETIC Mayor, Small Town",synth_mayor,"12,400",https://example.com/synth_mayor',
    'SYNTHETIC Energy Reporter,https://x.com/Synth_Reporter,310000,https://example.com/synth_reporter',
    'SYNTHETIC Water Researcher,synth_water,,https://example.com/synth_water',
    'SYNTHETIC Developer Exec,@synth_dev,95.5K,https://example.com/synth_dev',
    'SYNTHETIC Grid Policy Analyst (dup),@SYNTH_GRID,48900,https://example.com/synth_grid',
    'SYNTHETIC Row With Bad Handle,not a valid handle!!,100,https://example.com/bad',
    'SYNTHETIC AI Newsletter,synth_ai_news,lots,https://example.com/synth_ai_news'
  ].join('\n') + '\n';

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function emptyState() {
    return {
      version: SCHEMA_VERSION,
      articles: [], partners: [], evidence: [], scores: {}, selection: {},
      drafts: [], queue: [], history: [], metrics: [],
      settings: { model: { enabled: false, endpoint: '', model: '' } }
    };
  }

  function migrate(raw) {
    var base = emptyState();
    if (!raw || typeof raw !== 'object') return base;
    // v1 is the first schema; future versions add steps here.
    Object.keys(base).forEach(function (k) { if (raw[k] === undefined || raw[k] === null) raw[k] = base[k]; });
    if (!raw.settings.model) raw.settings.model = base.settings.model;
    raw.version = SCHEMA_VERSION;
    return raw;
  }
  function load(storage) {
    try {
      var txt = storage.getItem(STORAGE_KEY);
      return txt ? migrate(JSON.parse(txt)) : emptyState();
    } catch (e) { return emptyState(); }
  }
  function save(storage, state) { storage.setItem(STORAGE_KEY, JSON.stringify(state)); }

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var rows = [], row = [], field = '', inQ = false, i = 0, c;
    while (i < text.length) {
      c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } inQ = false; i++; continue; }
        field += c; i++; continue;
      }
      if (c === '"' && field === '') { inQ = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (f) { return String(f).trim() !== ''; }); });
  }
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows, cols) {
    var out = [cols.map(csvCell).join(',')];
    rows.forEach(function (r) { out.push(cols.map(function (c) { return csvCell(r[c]); }).join(',')); });
    return out.join('\n') + '\n';
  }

  /* ---------- partners ---------- */
  function normalizeHandle(h) {
    var s = String(h || '').trim();
    s = s.replace(/^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i, '').replace(/[/?#].*$/, '');
    s = s.replace(/^@+/, '').trim().toLowerCase();
    return s;
  }
  function validHandle(norm) { return /^[a-z0-9_]{1,15}$/.test(norm); }

  function parseFollowers(v) {
    var s = String(v === null || v === undefined ? '' : v).trim();
    if (s === '') return { value: null, ok: true };
    var m = s.replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*([kKmM])?$/);
    if (!m) return { value: null, ok: false };
    var n = parseFloat(m[1]);
    if (m[2]) n *= /k/i.test(m[2]) ? 1e3 : 1e6;
    return { value: Math.round(n), ok: true };
  }
  function mergeSources(a, b) {
    var set = {};
    (a || []).concat(b || []).forEach(function (t) {
      t = String(t || '').toLowerCase().trim();
      if (t === 'both') { set.internal = 1; set.research = 1; } else if (t === 'internal' || t === 'research') set[t] = 1;
    });
    return ['internal', 'research'].filter(function (t) { return set[t]; });
  }
  function latestSnapshot(p) {
    var s = (p.followerSnapshots || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    return s[0] || null;
  }
  function findByHandle(state, norm) {
    if (!norm) return null;
    return state.partners.filter(function (p) { return p.handleNorm === norm; })[0] || null;
  }

  /** Add or merge one partner. Returns {partner, merged}. Throws on invalid handle. Handle may be blank for research leads. */
  function upsertPartner(state, input) {
    var norm = normalizeHandle(input.handle);
    if (norm && !validHandle(norm)) throw new Error('Invalid X handle: "' + input.handle + '"');
    if (!norm && !String(input.name || '').trim()) throw new Error('A name or an X handle is required');
    var src = mergeSources(input.sources || ['internal']);
    var existing = findByHandle(state, norm);
    var snap = (input.followers !== null && input.followers !== undefined && input.followers !== '')
      ? { count: Number(input.followers), date: input.snapshotDate || today() } : null;
    if (existing) {
      existing.sources = mergeSources(existing.sources, src);
      if (!existing.name && input.name) existing.name = input.name;
      if (!existing.profileUrl && input.profileUrl) existing.profileUrl = input.profileUrl;
      if (snap && !existing.followerSnapshots.some(function (s) { return s.date === snap.date && s.count === snap.count; }))
        existing.followerSnapshots.push(snap);
      return { partner: existing, merged: true };
    }
    var p = {
      id: uid('p'), name: String(input.name || '').trim(), handle: norm ? '@' + norm : '', handleNorm: norm,
      profileUrl: String(input.profileUrl || '').trim(), sources: src, followerSnapshots: snap ? [snap] : [],
      notes: input.notes || '', synthetic: !!input.synthetic, createdAt: today()
    };
    state.partners.push(p);
    return { partner: p, merged: false };
  }

  var HEADER_ALIASES = {
    name: ['name', 'displayname', 'fullname'],
    handle: ['handle', 'xhandle', 'twitterhandle', 'username', 'screenname', 'x', 'twitter'],
    followers: ['followers', 'followercount', 'followerscount'],
    url: ['url', 'profileurl', 'profile', 'link'],
    source: ['source', 'sourcetag', 'tag']
  };
  function mapHeaders(headerRow) {
    var map = {};
    headerRow.forEach(function (h, idx) {
      var k = String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
      Object.keys(HEADER_ALIASES).forEach(function (field) {
        if (map[field] === undefined && HEADER_ALIASES[field].indexOf(k) !== -1) map[field] = idx;
      });
    });
    return map;
  }

  /** Import partners CSV. opts: {sourceTag:'internal'|'research'|'both', snapshotDate, synthetic}. */
  function importPartnersCSV(state, text, opts) {
    opts = opts || {};
    var report = { rows: 0, added: 0, merged: 0, duplicatesInFile: 0, errors: [], warnings: [] };
    var rows = parseCSV(text);
    if (!rows.length) { report.errors.push({ row: 0, message: 'File is empty' }); return report; }
    var map = mapHeaders(rows[0]);
    if (map.handle === undefined) {
      report.errors.push({ row: 1, message: 'No handle column found. Expected headers: name, x handle, follower count, profile url' });
      return report;
    }
    var seen = {};
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], line = i + 1;
      report.rows++;
      var rawHandle = (r[map.handle] || '').trim();
      var norm = normalizeHandle(rawHandle);
      if (!norm) { report.errors.push({ row: line, message: 'Missing X handle — row skipped' }); continue; }
      if (!validHandle(norm)) { report.errors.push({ row: line, message: 'Invalid X handle "' + rawHandle + '" — row skipped' }); continue; }
      var f = parseFollowers(map.followers === undefined ? '' : r[map.followers]);
      if (!f.ok) report.warnings.push({ row: line, message: 'Follower count "' + r[map.followers] + '" is not a number — stored as unknown' });
      var url = map.url === undefined ? '' : (r[map.url] || '').trim();
      if (url && !/^https?:\/\//i.test(url)) { report.warnings.push({ row: line, message: 'Profile URL "' + url + '" is not http(s) — dropped' }); url = ''; }
      var rowSource = map.source !== undefined && (r[map.source] || '').trim() ? r[map.source] : (opts.sourceTag || 'internal');
      if (seen[norm]) report.duplicatesInFile++;
      var res = upsertPartner(state, {
        name: map.name === undefined ? '' : (r[map.name] || '').trim(), handle: norm, followers: f.value,
        snapshotDate: opts.snapshotDate || today(), profileUrl: url, sources: [rowSource], synthetic: !!opts.synthetic
      });
      if (res.merged) report.merged++; else report.added++;
      seen[norm] = true;
    }
    return report;
  }

  /* ---------- evidence, scores, ranking ---------- */
  function addEvidence(state, e) {
    if (!e.partnerId) throw new Error('partnerId required');
    if (!e.url && !e.note) throw new Error('Evidence needs a URL or a note');
    if (e.url && !/^https?:\/\//i.test(e.url)) throw new Error('Evidence URL must start with http:// or https://');
    var rec = {
      id: uid('e'), partnerId: e.partnerId, articleId: e.articleId || null, url: e.url || '', date: e.date || '',
      note: e.note || '', kind: e.kind || 'other', origin: e.origin || 'manual', retrievedAt: e.retrievedAt || today()
    };
    state.evidence.push(rec);
    return rec;
  }
  function evidenceFor(state, partnerId) {
    return state.evidence.filter(function (e) { return e.partnerId === partnerId; });
  }
  function scoreKey(articleId, partnerId) { return articleId + '::' + partnerId; }
  function getScores(state, articleId, partnerId) {
    return state.scores[scoreKey(articleId, partnerId)] || { fit: null, engagement: null, reach: null, access: null, reasons: {} };
  }
  /** value: null (unknown) or 0|1|2. Unknown is distinct from zero. */
  function setScore(state, articleId, partnerId, dim, value, reason) {
    if (DIMS.indexOf(dim) === -1) throw new Error('Unknown dimension ' + dim);
    if (value === '' || value === undefined) value = null;
    if (value !== null) {
      value = Number(value);
      if ([0, 1, 2].indexOf(value) === -1) throw new Error('Score must be 0, 1, 2 or unknown');
    }
    var k = scoreKey(articleId, partnerId);
    var s = state.scores[k] || (state.scores[k] = { fit: null, engagement: null, reach: null, access: null, reasons: {} });
    s[dim] = value;
    if (reason !== undefined) s.reasons[dim] = reason;
    return s;
  }
  function isKnown(v) { return v === 0 || v === 1 || v === 2; }

  /** Weighted average of KNOWN scores (3:2:1:1). Fit is required to rank. Coverage = known weight / 7. */
  function computeRank(scores) {
    var sum = 0, w = 0, known = [];
    DIMS.forEach(function (d) { if (isKnown(scores[d])) { sum += WEIGHTS[d] * scores[d]; w += WEIGHTS[d]; known.push(d); } });
    var coverage = w / TOTAL_WEIGHT;
    if (!isKnown(scores.fit)) return { rankable: false, score: null, coverage: coverage, known: known, reason: 'Fit score required before ranking' };
    return { rankable: true, score: sum / w, coverage: coverage, known: known, reason: '' };
  }
  function rankPartners(state, articleId) {
    var ranked = [], unranked = [];
    state.partners.forEach(function (p) {
      var s = getScores(state, articleId, p.id), r = computeRank(s);
      var row = { partner: p, scores: s, rank: r, evidenceCount: evidenceFor(state, p.id).length };
      (r.rankable ? ranked : unranked).push(row);
    });
    ranked.sort(function (a, b) {
      return (b.rank.score - a.rank.score) || (b.rank.coverage - a.rank.coverage) ||
        (a.partner.name || a.partner.handle).localeCompare(b.partner.name || b.partner.handle);
    });
    return { ranked: ranked, unranked: unranked };
  }

  /* ---------- selection ---------- */
  function selectedIds(state, articleId) { return state.selection[articleId] || []; }
  function isSelected(state, articleId, partnerId) { return selectedIds(state, articleId).indexOf(partnerId) !== -1; }
  function toggleSelected(state, articleId, partnerId, on) {
    var list = state.selection[articleId] || (state.selection[articleId] = []);
    var idx = list.indexOf(partnerId);
    if (on === undefined) on = idx === -1;
    if (on && idx === -1) list.push(partnerId);
    if (!on && idx !== -1) list.splice(idx, 1);
    return list;
  }
  /** Nominate the top half (rounded up) of the ranked list. A nomination only — the human edits the selection. */
  function nominateTopHalf(state, articleId) {
    var ranked = rankPartners(state, articleId).ranked;
    var n = Math.ceil(ranked.length / 2);
    ranked.slice(0, n).forEach(function (r) { toggleSelected(state, articleId, r.partner.id, true); });
    return n;
  }

  /* ---------- templates (no model) ---------- */
  function evidenceLines(evs) {
    if (!evs.length) return '[NO EVIDENCE RECORDED — add evidence for this partner before personalising]';
    return evs.map(function (e) {
      return '- ' + (e.note || '[NOTE MISSING]') + (e.url ? ' — ' + e.url : ' — [NO URL]') + (e.date ? ' (' + e.date + ')' : ' ([DATE MISSING])');
    }).join('\n');
  }
  function outreachTemplate(article, partner, evs, scores) {
    var who = partner.name || partner.handle || '[PARTNER NAME]';
    var basis = article.isDemoBrief ? 'DEMO BRIEF (essay text not supplied)' : 'supplied essay text';
    return [
      '— TEMPLATE (no model configured). Based on: ' + basis + '. Fill every [PLACEHOLDER]; nothing below is a verified claim. —',
      '',
      'Hi ' + who + ',',
      '',
      '[PERSONAL OPENER — reference something specific from the evidence below; do not invent a relationship]',
      '',
      'I\'m about to publish an X Article, "' + article.title + '". [ONE-SENTENCE THESIS — copy from the essay]',
      '',
      '[WHY THIS IS RELEVANT TO ' + who.toUpperCase() + ' — fit reason: ' + ((scores && scores.reasons && scores.reasons.fit) || 'NOT RECORDED') + ']',
      '',
      '[THE SPECIFIC ASK — e.g. read early / quote-post / share with a named audience]',
      '',
      'Link: ' + (article.url || '[ARTICLE LINK — add after publishing]'),
      '',
      '[SIGN-OFF]',
      '',
      '— Evidence on file for this partner (for your reference; delete before use) —',
      evidenceLines(evs)
    ].join('\n');
  }
  function quoteIdeasTemplate(article, partner) {
    var who = partner.name || partner.handle || '[PARTNER]';
    var link = article.url || '[ARTICLE LINK]';
    return [
      '— TEMPLATE quote-post angles for ' + who + ' (no model configured). Edit freely; placeholders are not claims. —',
      '',
      '1. Send-to-a-skeptic angle: "[WHO THIS IS FOR — e.g. the friend who is against data centers]: read this." ' + link,
      '2. Stakes angle: "[WHY THIS MATTERS NOW — in ' + who + '\'s own framing]" ' + link,
      '3. Surprise angle: "[THE MOST SURPRISING POINT FROM THE ESSAY — quote it exactly]" ' + link,
      '4. Local angle: "[PLACE / OFFICIAL / PROJECT THIS PARTNER FOLLOWS] should see this." ' + link,
      '5. Partner\'s own lens: "[TIE TO SOMETHING ' + who.toUpperCase() + ' HAS POSTED — cite the evidence URL]" ' + link
    ].join('\n');
  }
  function getDraft(state, articleId, partnerId, kind) {
    return state.drafts.filter(function (d) { return d.articleId === articleId && d.partnerId === partnerId && d.kind === kind; })[0] || null;
  }
  /** Create template drafts (outreach + quote ideas) for each selected partner that has none. Never overwrites. */
  function prepareDrafts(state, articleId) {
    var article = state.articles.filter(function (a) { return a.id === articleId; })[0];
    if (!article) throw new Error('Article not found');
    var created = 0;
    selectedIds(state, articleId).forEach(function (pid) {
      var p = state.partners.filter(function (x) { return x.id === pid; })[0];
      if (!p) return;
      var evs = evidenceFor(state, pid), sc = getScores(state, articleId, pid);
      [['outreach', outreachTemplate(article, p, evs, sc)], ['quote', quoteIdeasTemplate(article, p)]].forEach(function (pair) {
        if (getDraft(state, articleId, pid, pair[0])) return;
        state.drafts.push({ id: uid('d'), articleId: articleId, partnerId: pid, kind: pair[0], body: pair[1], status: 'draft', origin: 'template', updatedAt: today() });
        created++;
      });
    });
    return created;
  }

  /* ---------- queue ---------- */
  function addQueueItem(state, item) {
    var day = Number(item.day);
    if (!(day >= 1 && day <= 7)) throw new Error('Day must be 1–7');
    var q = { id: uid('q'), articleId: item.articleId, day: day, channel: item.channel || 'X quote-post', partnerId: item.partnerId || '',
      asset: item.asset || '', status: item.status || 'planned', note: item.note || '' };
    state.queue.push(q);
    return q;
  }
  /** One plan entry per selected partner without one, spread across days 1–7 in rank order. Plans only. */
  function planFromSelection(state, articleId) {
    var order = rankPartners(state, articleId).ranked.map(function (r) { return r.partner.id; });
    var sel = selectedIds(state, articleId).slice().sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
    var created = 0;
    sel.forEach(function (pid, i) {
      if (state.queue.some(function (q) { return q.articleId === articleId && q.partnerId === pid; })) return;
      addQueueItem(state, { articleId: articleId, day: (i % 7) + 1, partnerId: pid, channel: 'X quote-post', asset: 'Outreach draft + quote ideas', status: 'planned' });
      created++;
    });
    return created;
  }

  /* ---------- exports ---------- */
  function partnerLabel(state, pid) {
    var p = state.partners.filter(function (x) { return x.id === pid; })[0];
    return p ? (p.handle || p.name) : '';
  }
  function shortlistRows(state, articleId) {
    return rankPartners(state, articleId).ranked.map(function (r, i) {
      var snap = latestSnapshot(r.partner);
      return {
        rank: i + 1, name: r.partner.name, handle: r.partner.handle, sources: r.partner.sources.join('+'),
        selected: isSelected(state, articleId, r.partner.id) ? 'yes' : 'no',
        weighted_score: r.rank.score.toFixed(2), evidence_coverage: Math.round(r.rank.coverage * 100) + '%',
        fit: r.scores.fit, engagement: r.scores.engagement, reach: r.scores.reach, access: r.scores.access,
        followers_snapshot: snap ? snap.count : '', followers_snapshot_date: snap ? snap.date : '',
        evidence_urls: evidenceFor(state, r.partner.id).map(function (e) { return e.url; }).filter(Boolean).join(' | ')
      };
    });
  }
  var SHORTLIST_COLS = ['rank', 'name', 'handle', 'sources', 'selected', 'weighted_score', 'evidence_coverage', 'fit', 'engagement', 'reach', 'access', 'followers_snapshot', 'followers_snapshot_date', 'evidence_urls'];
  function queueRows(state, articleId) {
    return state.queue.filter(function (q) { return q.articleId === articleId; })
      .sort(function (a, b) { return a.day - b.day; })
      .map(function (q) { return { day: q.day, channel: q.channel, partner: partnerLabel(state, q.partnerId), asset: q.asset, status: q.status, note: q.note }; });
  }
  var QUEUE_COLS = ['day', 'channel', 'partner', 'asset', 'status', 'note'];
  function draftRows(state, articleId) {
    return state.drafts.filter(function (d) { return d.articleId === articleId; })
      .map(function (d) { return { partner: partnerLabel(state, d.partnerId), kind: d.kind, status: d.status, origin: d.origin, updated: d.updatedAt, body: d.body }; });
  }
  var DRAFT_COLS = ['partner', 'kind', 'status', 'origin', 'updated', 'body'];
  function exportBundle(state, articleId) {
    var a = state.articles.filter(function (x) { return x.id === articleId; })[0] || null;
    return {
      exportedAt: new Date().toISOString(),
      note: 'Plans and drafts only. Nothing here was sent, published or scheduled.',
      article: a ? { title: a.title, isDemoBrief: !!a.isDemoBrief, goalViews: a.goalViews, goalDays: a.goalDays, url: a.url || '' } : null,
      scoring: { weights: WEIGHTS, rule: 'weighted average of known scores; fit required; coverage = known weight / 7' },
      shortlist: shortlistRows(state, articleId), drafts: draftRows(state, articleId), queue: queueRows(state, articleId)
    };
  }

  /* ---------- measurement ---------- */
  function addMetric(state, m) {
    if (!m.date) throw new Error('Date required');
    function num(v) { if (v === '' || v === null || v === undefined) return null; var n = Number(v); if (isNaN(n) || n < 0) throw new Error('Counts must be non-negative numbers'); return n; }
    var rec = { id: uid('m'), articleId: m.articleId, date: m.date, articleViews: num(m.articleViews), postImpressions: num(m.postImpressions), postClicks: num(m.postClicks), note: m.note || '' };
    state.metrics.push(rec);
    return rec;
  }
  /** Actuals only. articleViews entries are daily counts (not cumulative). No prediction. */
  function progress(state, articleId) {
    var a = state.articles.filter(function (x) { return x.id === articleId; })[0];
    var rows = state.metrics.filter(function (m) { return m.articleId === articleId; }).sort(function (x, y) { return x.date < y.date ? -1 : 1; });
    var views = 0, imps = 0, clicks = 0, viewDays = 0;
    rows.forEach(function (m) {
      if (m.articleViews !== null) { views += m.articleViews; viewDays++; }
      if (m.postImpressions !== null) imps += m.postImpressions;
      if (m.postClicks !== null) clicks += m.postClicks;
    });
    var goal = a ? Number(a.goalViews) || 0 : 0;
    return { rows: rows, articleViews: views, postImpressions: imps, postClicks: clicks, daysWithViews: viewDays,
      goal: goal, pct: goal ? views / goal : null, remaining: goal ? Math.max(0, goal - views) : null };
  }

  /* ---------- history ---------- */
  function addHistoryArticle(state, h) {
    if (!String(h.title || '').trim()) throw new Error('Title required');
    var v = (h.views === '' || h.views === null || h.views === undefined) ? null : Number(String(h.views).replace(/,/g, ''));
    if (v !== null && (isNaN(v) || v < 0)) throw new Error('Views must be a non-negative number or blank');
    var rec = { id: uid('h'), title: h.title.trim(), url: h.url || '', date: h.date || '', views: v, engagers: [] };
    state.history.push(rec);
    return rec;
  }
  function addEngager(state, historyId, e) {
    var h = state.history.filter(function (x) { return x.id === historyId; })[0];
    if (!h) throw new Error('History article not found');
    var norm = normalizeHandle(e.handle);
    if (!validHandle(norm)) throw new Error('Invalid X handle: "' + e.handle + '"');
    var rec = { handleNorm: norm, type: e.type || 'other', url: e.url || '', note: e.note || '' };
    h.engagers.push(rec);
    return rec;
  }
  /** History CSV: article_title, article_url, article_date, article_views, engager_handle, engagement_type, evidence_url */
  function importHistoryCSV(state, text) {
    var report = { articles: 0, engagers: 0, errors: [] };
    var rows = parseCSV(text);
    if (!rows.length) { report.errors.push({ row: 0, message: 'File is empty' }); return report; }
    var hdr = rows[0].map(function (h) { return String(h).toLowerCase().replace(/[^a-z0-9]/g, ''); });
    function col(n) { return hdr.indexOf(n); }
    var ci = { t: col('articletitle'), u: col('articleurl'), d: col('articledate'), v: col('articleviews'), h: col('engagerhandle'), ty: col('engagementtype'), e: col('evidenceurl') };
    if (ci.t === -1) { report.errors.push({ row: 1, message: 'Missing article_title column' }); return report; }
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], title = (r[ci.t] || '').trim();
      if (!title) { report.errors.push({ row: i + 1, message: 'Missing article_title — row skipped' }); continue; }
      var h = state.history.filter(function (x) { return x.title.toLowerCase() === title.toLowerCase(); })[0];
      try {
        if (!h) { h = addHistoryArticle(state, { title: title, url: ci.u > -1 ? r[ci.u] : '', date: ci.d > -1 ? r[ci.d] : '', views: ci.v > -1 ? r[ci.v] : '' }); report.articles++; }
        if (ci.h > -1 && (r[ci.h] || '').trim()) { addEngager(state, h.id, { handle: r[ci.h], type: ci.ty > -1 ? r[ci.ty] : '', url: ci.e > -1 ? r[ci.e] : '' }); report.engagers++; }
      } catch (err) { report.errors.push({ row: i + 1, message: err.message }); }
    }
    return report;
  }
  /** Handles that engaged with 2+ distinct past articles, from manually entered history only. */
  function repeatEngagers(state) {
    var by = {};
    state.history.forEach(function (h) {
      var seen = {};
      h.engagers.forEach(function (e) {
        if (seen[e.handleNorm]) return; seen[e.handleNorm] = 1;
        (by[e.handleNorm] || (by[e.handleNorm] = { handleNorm: e.handleNorm, articles: [], urls: [] })).articles.push(h.title);
        if (e.url) by[e.handleNorm].urls.push(e.url);
      });
    });
    return Object.keys(by).map(function (k) {
      var r = by[k]; r.count = r.articles.length; r.partner = findByHandle(state, k); return r;
    }).filter(function (r) { return r.count >= 2; }).sort(function (a, b) { return b.count - a.count || a.handleNorm.localeCompare(b.handleNorm); });
  }
  /** Baseline from entered past-article views. Returns n so the sample size is always visible. */
  function baseline(state) {
    var v = state.history.map(function (h) { return h.views; }).filter(function (x) { return typeof x === 'number'; }).sort(function (a, b) { return a - b; });
    if (!v.length) return { n: 0, total: state.history.length, median: null, mean: null, min: null, max: null };
    var mid = Math.floor(v.length / 2);
    return { n: v.length, total: state.history.length, median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2,
      mean: v.reduce(function (a, b) { return a + b; }, 0) / v.length, min: v[0], max: v[v.length - 1] };
  }

  /* ---------- discovery mappers (read-only public sources) ---------- */
  function mapHNHits(json, retrievedAt) {
    return ((json && json.hits) || []).map(function (h) {
      return {
        source: 'Hacker News (Algolia public search)', title: h.title || h.story_title || '(untitled)',
        author: h.author || '', url: h.url || '', sourceUrl: 'https://news.ycombinator.com/item?id=' + h.objectID,
        date: (h.created_at || '').slice(0, 10), detail: (h.points != null ? h.points + ' points' : '') + (h.num_comments != null ? ' · ' + h.num_comments + ' comments' : ''),
        retrievedAt: retrievedAt
      };
    });
  }
  function mapBskyActors(json, retrievedAt) {
    return ((json && json.actors) || []).map(function (a) {
      return {
        source: 'Bluesky (public actor search)', title: a.displayName || a.handle, author: a.handle,
        url: '', sourceUrl: 'https://bsky.app/profile/' + a.handle, date: '', detail: String(a.description || '').slice(0, 220), retrievedAt: retrievedAt
      };
    });
  }
  function searchLinks(query) {
    var q = encodeURIComponent(query);
    return [
      { label: 'X — top posts', url: 'https://x.com/search?q=' + q + '&f=top' },
      { label: 'X — people', url: 'https://x.com/search?q=' + q + '&f=user' },
      { label: 'Google — last month', url: 'https://www.google.com/search?q=' + q + '&tbs=qdr:m' },
      { label: 'Google News', url: 'https://news.google.com/search?q=' + q },
      { label: 'Hacker News', url: 'https://hn.algolia.com/?q=' + q },
      { label: 'Bluesky', url: 'https://bsky.app/search?q=' + q }
    ];
  }

  /* ---------- model proposal sanitising ---------- */
  /** Keep a proposed score only if it is 0/1/2 AND cites at least one evidence URL the human already supplied. */
  function sanitizeModelProposal(raw, allowedUrls) {
    raw = raw || {};
    var allowed = {}; (allowedUrls || []).forEach(function (u) { allowed[u] = 1; });
    var out = { scores: {}, outreach: '', quoteIdeas: [], droppedUrls: [] };
    DIMS.forEach(function (d) {
      var s = (raw.scores && raw.scores[d]) || {};
      var urls = (Array.isArray(s.evidence_urls) ? s.evidence_urls : []).filter(function (u) {
        if (allowed[u]) return true; out.droppedUrls.push(u); return false;
      });
      var v = [0, 1, 2].indexOf(s.value) !== -1 ? s.value : null;
      var note = '';
      if (v !== null && !urls.length) { v = null; note = 'Kept unknown: the model cited no evidence you supplied.'; }
      out.scores[d] = { value: v, reason: String(s.reason || '').slice(0, 500), urls: urls, note: note };
    });
    out.outreach = typeof raw.outreach === 'string' ? raw.outreach : '';
    out.quoteIdeas = (Array.isArray(raw.quote_ideas) ? raw.quote_ideas : []).filter(function (x) { return typeof x === 'string'; }).slice(0, 5);
    return out;
  }
  function extractJSON(text) {
    try { return JSON.parse(text); } catch (e) {}
    var m = String(text).match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch (e2) {} }
    throw new Error('Model did not return valid JSON');
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION, STORAGE_KEY: STORAGE_KEY, WEIGHTS: WEIGHTS, DIMS: DIMS,
    DEMO_BRIEF_TITLE: DEMO_BRIEF_TITLE, DEMO_BRIEF_TEXT: DEMO_BRIEF_TEXT, DEMO_CSV: DEMO_CSV,
    SHORTLIST_COLS: SHORTLIST_COLS, QUEUE_COLS: QUEUE_COLS, DRAFT_COLS: DRAFT_COLS,
    uid: uid, today: today, emptyState: emptyState, migrate: migrate, load: load, save: save,
    parseCSV: parseCSV, toCSV: toCSV, normalizeHandle: normalizeHandle, validHandle: validHandle, parseFollowers: parseFollowers,
    mergeSources: mergeSources, latestSnapshot: latestSnapshot, findByHandle: findByHandle, upsertPartner: upsertPartner, importPartnersCSV: importPartnersCSV,
    addEvidence: addEvidence, evidenceFor: evidenceFor, getScores: getScores, setScore: setScore, computeRank: computeRank, rankPartners: rankPartners,
    selectedIds: selectedIds, isSelected: isSelected, toggleSelected: toggleSelected, nominateTopHalf: nominateTopHalf,
    outreachTemplate: outreachTemplate, quoteIdeasTemplate: quoteIdeasTemplate, getDraft: getDraft, prepareDrafts: prepareDrafts,
    addQueueItem: addQueueItem, planFromSelection: planFromSelection,
    shortlistRows: shortlistRows, queueRows: queueRows, draftRows: draftRows, exportBundle: exportBundle,
    addMetric: addMetric, progress: progress,
    addHistoryArticle: addHistoryArticle, addEngager: addEngager, importHistoryCSV: importHistoryCSV, repeatEngagers: repeatEngagers, baseline: baseline,
    mapHNHits: mapHNHits, mapBskyActors: mapBskyActors, searchLinks: searchLinks,
    sanitizeModelProposal: sanitizeModelProposal, extractJSON: extractJSON
  };
});
