/* Essay Distribution Workspace — UI. No network calls except the two opt-in, read-only adapters (Discover, Model). No send/publish/schedule code exists. */
(function () {
  'use strict';
  var C = window.Core;
  var S = C.load(localStorage);
  var ui = { view: 'workspace', articleId: S.articles[0] ? S.articles[0].id : null, search: '', tagFilter: '', modal: null, toast: '',
    importReport: null, historyReport: null, leads: [], leadStatus: '', query: '', modelKey: '', modelStatus: '', busy: '' };
  var SYND_MSG = 'Hey, connect your social media accounts to unlock this feature.';
  var VIDEO_MSG = 'Hire Logan to get this feature.';
  var RUBRIC = {
    fit: 'Fit (×3): 0 off-topic · 1 adjacent · 2 direct',
    engagement: 'Engagement (×2): 0 none seen · 1 some · 2 strong, recent — from evidence',
    reach: 'Reach (×1): 0/1/2 follower tier relative to this list (snapshot, not views)',
    access: 'Access (×1): 0 cold · 1 some contact · 2 reliable — human-entered'
  };

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('en-US'); }
  function article() { return S.articles.filter(function (a) { return a.id === ui.articleId; })[0] || null; }
  function partner(id) { return S.partners.filter(function (p) { return p.id === id; })[0] || null; }
  function modelConfigured() { var m = S.settings.model; return !!(m.enabled && m.endpoint && m.model); }
  function toast(msg) { ui.toast = msg; clearTimeout(toast.t); toast.t = setTimeout(function () { ui.toast = ''; var t = document.querySelector('.toast'); if (t) t.remove(); }, 3500); }
  function commit(msg) { C.save(localStorage, S); if (msg) toast(msg); render(); }
  function download(name, text, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function slug(s) { return String(s || 'export').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'export'; }
  function link(url, label) { return url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label || url) + '</a>' : ''; }
  function srcBadges(p) {
    return (p.sources.length ? p.sources : ['untagged']).map(function (t) { return '<span class="badge ' + (t === 'research' ? 'info' : '') + '">' + esc(t) + '</span>'; }).join(' ') +
      (p.synthetic ? ' <span class="badge demo">synthetic demo</span>' : '');
  }
  function dimChips(sc) {
    return '<span class="dims">' + C.DIMS.map(function (d) {
      var v = sc[d], unk = v === null || v === undefined;
      return '<span class="dim ' + (unk ? 'unk' : '') + '" title="' + esc(RUBRIC[d]) + '">' + d[0].toUpperCase() + ' ' + (unk ? '?' : v) + '</span>';
    }).join('') + '</span>';
  }

  /* ================= views ================= */
  var TABS = [['workspace', 'Workspace'], ['partners', 'All partners'], ['discover', 'Discover'], ['drafts', 'Drafts'], ['queue', '7-day queue'], ['measure', 'Measurement'], ['history', 'History & baseline'], ['settings', 'Adapters & data']];

  function shell(body) {
    var a = article();
    var hasSynth = S.partners.some(function (p) { return p.synthetic; });
    return '<header class="top"><div class="top-row"><span class="brand">Distribution workspace</span>' +
      '<span class="badge">local only · nothing is sent</span>' +
      '<span class="goal">' + (a ? 'Goal: ' + fmt(a.goalViews) + ' article views / ' + esc(a.goalDays) + ' days — <b>' + esc(a.title) + '</b>' : 'No article selected') + '</span></div>' +
      '<nav class="tabs">' + TABS.map(function (t) { return '<button data-act="nav" data-v="' + t[0] + '" class="' + (ui.view === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</nav>' +
      (hasSynth ? '<div class="banner">Synthetic demo data is loaded — partners marked “synthetic demo” are fictional and have no real accounts.</div>' : '') +
      '</header><main>' + body + '</main>' + modalHtml() + (ui.toast ? '<div class="toast" role="status">' + esc(ui.toast) + '</div>' : '');
  }
  function needArticle() { return '<div class="panel"><div class="empty">Add or select an article in the Workspace first.</div></div>'; }

  /* ---- workspace (three columns) ---- */
  function vWorkspace() {
    var a = article();
    var col1 = '<div class="panel col1"><div class="head"><h2>Articles</h2></div><div class="stack">' +
      (S.articles.length ? S.articles.map(function (x) {
        return '<button class="art-item ' + (x.id === ui.articleId ? 'on' : '') + '" data-act="pickArticle" data-id="' + x.id + '"><span class="t">' + esc(x.title) + '</span>' +
          (x.isDemoBrief ? '<span class="badge demo">demo brief — not the essay</span>' : '<span class="badge ok">essay text supplied</span>') + '</button>';
      }).join('') : '<div class="empty">No articles yet. Paste your essay below, or load the labeled demo.</div>') +
      '</div><hr><form data-form="addArticle" class="stack"><h4>+ Add article</h4>' +
      '<label>Title<input name="title" required placeholder="Essay title"></label>' +
      '<label>Essay text (paste)<textarea name="text" id="newArticleText" placeholder="Paste the existing essay text here"></textarea></label>' +
      '<label>…or import .txt / .md<input type="file" accept=".txt,.md,.markdown,text/plain" data-chg="articleFile"></label>' +
      '<button class="primary">Add article</button></form>' +
      '<hr><button data-act="loadDemo">Load synthetic demo data</button><p class="small muted" style="margin-top:6px">Adds the challenge brief (labeled as demo input, not the essay) and 6 fictional partners.</p></div>';

    var col2;
    if (!a) col2 = '<div class="panel"><div class="empty">Select or add an article to begin.</div></div>';
    else {
      col2 = '<div class="panel"><div class="head"><h2>' + esc(a.title) + '</h2>' +
        (a.isDemoBrief ? '<span class="badge demo">DEMO INPUT — brief, not the essay</span>' : '<span class="badge ok">essay text supplied</span>') +
        '<span class="sp"></span><button class="sm" data-act="editArticle">Edit / replace text</button><button class="sm danger" data-act="delArticle">Delete</button></div>' +
        '<h4>Article</h4><div class="essay" tabindex="0">' + (a.text ? esc(a.text) : '<span class="muted">No text supplied.</span>') + '</div>' +
        '<p class="small muted" style="margin-top:6px">' + (a.text || '').trim().split(/\s+/).filter(Boolean).length + ' words. ' + (a.isDemoBrief ? 'Drafts built from this are based on the brief only.' : '') + '</p>' +
        '<div class="grid2" style="margin-top:10px">' +
        '<label>Goal (article views)<input type="number" min="0" data-chg="afield" data-f="goalViews" value="' + esc(a.goalViews) + '"></label>' +
        '<label>Window (days)<input type="number" min="1" data-chg="afield" data-f="goalDays" value="' + esc(a.goalDays) + '"></label>' +
        '<label>Publish date<input type="date" data-chg="afield" data-f="publishDate" value="' + esc(a.publishDate || '') + '"></label>' +
        '<label>Article link (after you publish)<input type="url" data-chg="afield" data-f="url" value="' + esc(a.url || '') + '" placeholder="https://x.com/…"></label></div></div>' +
        '<div class="panel"><h2>Formats</h2><div class="row">' +
        ['Article — written format', 'Article for X'].map(function (f) { return '<label class="inline"><input type="radio" name="fmt" data-chg="afield" data-f="format" value="' + f + '" ' + ((a.format || 'Article for X') === f ? 'checked' : '') + '> ' + f + '</label>'; }).join('') + '</div>' +
        '<hr><h2 style="margin-bottom:10px">Actions</h2><div class="row">' +
        '<button class="primary" data-act="prepareDrafts">Prepare drafts for selected (' + C.selectedIds(S, a.id).length + ')</button>' +
        '<button data-act="planQueue">Plan 7-day queue from selected</button>' +
        '<button data-act="nav" data-v="measure">Record views</button></div>' +
        '<div class="row" style="margin-top:10px"><button data-act="stub" data-k="synd">Syndication across platforms</button>' +
        '<button data-act="stub" data-k="video">Generate 5 short-form videos</button></div>' +
        '<p class="small muted" style="margin-top:6px">LinkedIn · Instagram · Truth Social link sharing and video generation are not implemented — both buttons only show a notice.</p>' +
        '<hr><h4>Export (plans and drafts only)</h4><div class="row" style="margin-top:6px">' +
        '<button class="sm" data-act="export" data-k="shortlist">Shortlist CSV</button><button class="sm" data-act="export" data-k="drafts">Drafts CSV</button>' +
        '<button class="sm" data-act="export" data-k="queue">Queue CSV</button><button class="sm" data-act="export" data-k="bundle">Everything JSON</button></div></div>';
    }

    var col3;
    if (!a) col3 = '<div class="panel col3"><h2>Curated partners</h2><div class="empty">Select an article to rank partners for it.</div></div>';
    else {
      var rk = C.rankPartners(S, a.id);
      col3 = '<div class="panel col3"><div class="head"><h2>Curated partners</h2><span class="sp"></span>' +
        '<button class="sm" data-act="nominate" ' + (rk.ranked.length ? '' : 'disabled') + '>Nominate top half</button></div>' +
        '<p class="small muted">Ranked by weighted average of the scores you entered (fit 3 · engagement 2 · reach 1 · access 1). Coverage shows how much of that is known. This is not a reach prediction.</p>' +
        (rk.ranked.length ? rk.ranked.map(function (r, i) { return partnerCard(a, r, i + 1); }).join('') :
          '<div class="empty">' + (S.partners.length ? 'No partner has a fit score for this article yet. Open a partner and enter an evidence-backed fit score to rank it.' : 'No partners yet. Import a CSV or add one in “All partners”.') + '</div>') +
        (rk.unranked.length ? '<p class="small muted" style="margin-top:10px">' + rk.unranked.length + ' partner(s) not ranked — fit score missing. <button class="ghost sm" data-act="nav" data-v="partners">View all →</button></p>' : '') +
        '</div>';
    }
    return '<div class="cols">' + col1 + '<div class="col2">' + col2 + '</div>' + col3 + '</div>';
  }
  function partnerCard(a, r, pos) {
    var p = r.partner, sel = C.isSelected(S, a.id, p.id), evs = C.evidenceFor(S, p.id), snap = C.latestSnapshot(p);
    var urls = evs.filter(function (e) { return e.url; });
    return '<div class="card ' + (sel ? 'sel' : '') + '"><div class="head">' +
      '<label class="inline"><input type="checkbox" data-chg="select" data-id="' + p.id + '" ' + (sel ? 'checked' : '') + ' aria-label="Select ' + esc(p.name || p.handle) + '"> <span class="who">#' + pos + ' ' + esc(p.handle || p.name) + '</span></label>' +
      '<span class="sp"></span><span class="score" title="Weighted average of known scores, 0–2">' + r.rank.score.toFixed(2) + '</span></div>' +
      '<div class="small">' + esc(p.name) + ' ' + srcBadges(p) + '</div>' +
      '<div class="row small" style="margin:6px 0">' + dimChips(r.scores) + '<span class="muted">coverage ' + Math.round(r.rank.coverage * 100) + '%</span></div>' +
      '<div class="meter" title="Evidence coverage"><i style="width:' + Math.round(r.rank.coverage * 100) + '%"></i></div>' +
      '<div class="small" style="margin-top:6px"><b>Why fit:</b> ' + (r.scores.reasons && r.scores.reasons.fit ? esc(r.scores.reasons.fit) : '<span class="wrn">no reason recorded</span>') + '</div>' +
      '<div class="small">' + (urls.length ? 'Sources: ' + urls.slice(0, 3).map(function (e, i) { return link(e.url, 'source ' + (i + 1) + ' ↗'); }).join(' · ') + (urls.length > 3 ? ' +' + (urls.length - 3) : '') :
        '<span class="badge warn">no evidence links — scores are unsupported</span>') + '</div>' +
      '<div class="small muted">Followers: ' + (snap ? fmt(snap.count) + ' (snapshot ' + esc(snap.date) + ')' : 'unknown') + '</div>' +
      '<div class="row" style="margin-top:6px"><button class="sm" data-act="openPartner" data-id="' + p.id + '">Evidence & scores</button>' +
      '<button class="ghost sm" data-act="reviewDraft" data-id="' + p.id + '">Review draft →</button></div></div>';
  }

  /* ---- all partners ---- */
  function partnerRowsHtml() {
    var a = article(), q = ui.search.trim().toLowerCase();
    var list = S.partners.filter(function (p) {
      if (ui.tagFilter && p.sources.indexOf(ui.tagFilter) === -1) return false;
      return !q || (p.name + ' ' + p.handle + ' ' + p.profileUrl + ' ' + p.notes).toLowerCase().indexOf(q) !== -1;
    });
    if (!list.length) return '<tr><td colspan="9"><div class="empty">' + (S.partners.length ? 'No partners match this search.' : 'The list is empty. Import a CSV or use quick add above.') + '</div></td></tr>';
    return list.map(function (p) {
      var snap = C.latestSnapshot(p), ev = C.evidenceFor(S, p.id).length;
      var sc = a ? C.getScores(S, a.id, p.id) : null, rk = sc ? C.computeRank(sc) : null;
      return '<tr><td>' + (a ? '<input type="checkbox" data-chg="select" data-id="' + p.id + '" ' + (C.isSelected(S, a.id, p.id) ? 'checked' : '') + ' aria-label="Select">' : '') + '</td>' +
        '<td><input data-chg="pfield" data-id="' + p.id + '" data-f="name" value="' + esc(p.name) + '" aria-label="Name"></td>' +
        '<td><input data-chg="pfield" data-id="' + p.id + '" data-f="handle" value="' + esc(p.handle) + '" placeholder="@handle missing" aria-label="X handle"></td>' +
        '<td class="num nowrap">' + (snap ? fmt(snap.count) + '<div class="small muted">' + esc(snap.date) + '</div>' : '<span class="muted">unknown</span>') + '</td>' +
        '<td class="nowrap">' + ['internal', 'research'].map(function (t) { return '<label class="inline small"><input type="checkbox" data-chg="ptag" data-id="' + p.id + '" data-t="' + t + '" ' + (p.sources.indexOf(t) !== -1 ? 'checked' : '') + '> ' + t + '</label>'; }).join(' ') + (p.synthetic ? '<div><span class="badge demo">synthetic demo</span></div>' : '') + '</td>' +
        '<td>' + (p.profileUrl ? link(p.profileUrl, 'profile ↗') : '<span class="muted small">no URL</span>') + '</td>' +
        '<td>' + (ev ? ev + ' item' + (ev > 1 ? 's' : '') : '<span class="badge warn">none</span>') + '</td>' +
        '<td class="nowrap">' + (sc ? dimChips(sc) + ' ' + (rk.rankable ? '<b>' + rk.score.toFixed(2) + '</b>' : '<span class="small muted">needs fit</span>') : '<span class="muted small">select an article</span>') + '</td>' +
        '<td class="nowrap"><button class="sm" data-act="openPartner" data-id="' + p.id + '">Open</button> <button class="sm danger" data-act="delPartner" data-id="' + p.id + '">Delete</button></td></tr>';
    }).join('');
  }
  function reportHtml(rep) {
    if (!rep) return '';
    return '<div class="report" role="status"><b>Import report:</b> ' + rep.rows + ' data row(s) · ' + rep.added + ' added · ' + rep.merged + ' merged into existing (deduplicated by handle)' +
      (rep.duplicatesInFile ? ' · ' + rep.duplicatesInFile + ' duplicate(s) inside the file' : '') +
      (rep.errors.length ? '<ul class="err">' + rep.errors.map(function (e) { return '<li>Row ' + e.row + ': ' + esc(e.message) + '</li>'; }).join('') + '</ul>' : '') +
      (rep.warnings.length ? '<ul class="wrn">' + rep.warnings.map(function (e) { return '<li>Row ' + e.row + ': ' + esc(e.message) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function vPartners() {
    return '<div class="panel"><div class="head"><h2>All partners (' + S.partners.length + ')</h2><span class="sp"></span>' +
      '<select data-chg="tagFilter" style="width:auto" aria-label="Filter by source tag"><option value="">All sources</option><option value="internal" ' + (ui.tagFilter === 'internal' ? 'selected' : '') + '>Internal list</option><option value="research" ' + (ui.tagFilter === 'research' ? 'selected' : '') + '>Research</option></select>' +
      '<input id="psearch" type="search" placeholder="Search name, handle, notes…" value="' + esc(ui.search) + '" style="max-width:260px" aria-label="Search partners"></div>' +
      '<form data-form="quickAdd" class="row" style="margin-bottom:10px"><input name="name" placeholder="Name" style="flex:1 1 140px"><input name="handle" placeholder="@handle" style="flex:1 1 120px">' +
      '<input name="followers" placeholder="Followers (optional)" style="flex:1 1 120px"><input name="url" placeholder="Profile URL (optional)" style="flex:2 1 180px">' +
      '<select name="source" style="width:auto"><option value="internal">internal</option><option value="research">research</option><option value="both">both</option></select><button class="primary">Quick add</button></form>' +
      '<div class="tablewrap"><table><thead><tr><th>Sel</th><th>Name</th><th>X handle</th><th class="num">Followers (snapshot)</th><th>Source tags</th><th>Profile</th><th>Evidence</th><th>Scores (this article)</th><th></th></tr></thead><tbody id="prows">' + partnerRowsHtml() + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:6px">Follower counts are dated snapshots of an account, not article views. Selection and scores apply to the article chosen in the Workspace.</p></div>' +
      '<div class="panel"><h2>Import CSV</h2><p class="small muted">Columns: name, x handle, follower count, profile url (optional: source). Quoted fields are supported. Rows are deduplicated by normalized handle; existing source tags are kept and merged.</p>' +
      '<form data-form="importCsv" class="stack"><div class="grid2"><label>CSV file<input type="file" name="file" accept=".csv,text/csv"></label>' +
      '<label>Source tag for these rows<select name="source"><option value="internal">internal</option><option value="research">research</option><option value="both">both</option></select></label>' +
      '<label>Follower snapshot date<input type="date" name="date" value="' + C.today() + '"></label></div>' +
      '<label>…or paste CSV<textarea name="text" placeholder="name,x handle,follower count,profile url"></textarea></label>' +
      '<div class="row"><button class="primary">Import</button><span class="small muted">Your real list stays in this browser’s local storage. Do not commit it to the repo.</span></div></form>' + reportHtml(ui.importReport) + '</div>';
  }

  /* ---- discover ---- */
  function defaultQuery() { var a = article(); return a && a.isDemoBrief ? 'data center electricity' : (a ? a.title : 'data centers'); }
  function vDiscover() {
    var q = ui.query || defaultQuery();
    return '<div class="panel"><div class="head"><h2>Discover candidates (read-only)</h2><span class="badge info">public sources · no account · nothing is posted</span></div>' +
      '<p class="small muted">Searches public, no-login sources from your browser and lists leads with their source URL and retrieval date. Nothing is added until you verify a lead yourself. Results are search hits, not endorsements, relationships or ratings.</p>' +
      '<form data-form="discover" class="row"><input name="q" value="' + esc(q) + '" style="flex:1 1 260px" aria-label="Search query">' +
      '<button class="primary" name="src" value="hn">Search Hacker News</button><button name="src" value="bsky">Search Bluesky profiles</button></form>' +
      (ui.leadStatus ? '<p class="small ' + (/failed|unreachable/i.test(ui.leadStatus) ? 'err' : 'muted') + '" style="margin-top:8px" role="status">' + esc(ui.leadStatus) + '</p>' : '') +
      '<div style="margin-top:10px">' + (ui.leads.length ? ui.leads.map(function (l, i) {
        return '<div class="lead"><div class="head"><b>' + esc(l.title) + '</b><span class="sp"></span><span class="badge">' + esc(l.source) + '</span></div>' +
          '<div class="small">' + (l.author ? 'Posted by / handle: <b>' + esc(l.author) + '</b> · ' : '') + (l.date ? esc(l.date) + ' · ' : '') + esc(l.detail) + '</div>' +
          '<div class="small">' + link(l.sourceUrl, 'source ↗') + (l.url ? ' · ' + link(l.url, 'linked page ↗') : '') + ' · retrieved ' + esc(l.retrievedAt) + '</div>' +
          '<div class="row" style="margin-top:6px"><button class="sm" data-act="verifyLead" data-i="' + i + '">Verify & add as research candidate…</button></div></div>';
      }).join('') : '<div class="empty">No leads loaded. Run a search above, or use the one-click queries below.</div>') + '</div></div>' +
      '<div class="panel"><h2>One-click search queries (manual fallback)</h2><p class="small muted">Opens a public search in a new tab. Copy what you find into “Add research candidate”.</p>' +
      '<div class="row">' + C.searchLinks(q).map(function (l) { return '<a class="btn" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' ↗</a>'; }).join('') + '</div>' +
      '<p class="small muted" style="margin-top:8px">X has no public no-account search API, so X discovery is manual via these links. Live X engagement data adapter: <span class="badge">unconfigured</span></p></div>' +
      '<div class="panel"><h2>Add research candidate</h2>' + candidateForm({}) + '</div>';
  }
  function candidateForm(v) {
    return '<form data-form="candidate" class="stack"><div class="grid2">' +
      '<label>Name<input name="name" value="' + esc(v.name || '') + '"></label>' +
      '<label>X handle (leave blank if not verified)<input name="handle" placeholder="@handle" value=""></label>' +
      '<label>Followers (optional, as seen today)<input name="followers"></label>' +
      '<label>Profile URL<input name="url" type="url" value="' + esc(v.profileUrl || '') + '"></label></div>' +
      '<div class="grid2"><label>Evidence URL<input name="evUrl" type="url" value="' + esc(v.evUrl || '') + '"></label>' +
      '<label>Evidence date<input name="evDate" type="date" value="' + esc(v.evDate || '') + '"></label></div>' +
      '<label>Evidence note (what you saw — your words)<input name="evNote" value="' + esc(v.evNote || '') + '"></label>' +
      '<input type="hidden" name="origin" value="' + esc(v.origin || 'manual') + '"><input type="hidden" name="retrievedAt" value="' + esc(v.retrievedAt || '') + '">' +
      '<div class="row"><button class="primary">Add candidate (tag: research)</button><span class="small muted">Scores stay unknown until you enter them.</span></div></form>';
  }

  /* ---- drafts ---- */
  function vDrafts() {
    var a = article(); if (!a) return needArticle();
    var sel = C.selectedIds(S, a.id);
    var body = sel.length ? sel.map(function (pid) {
      var p = partner(pid); if (!p) return '';
      var evs = C.evidenceFor(S, pid);
      return '<div class="panel" id="draft-' + pid + '"><div class="head"><h2>' + esc(p.handle || p.name) + '</h2><span class="small muted">' + esc(p.name) + '</span><span class="sp"></span>' +
        '<button class="sm" data-act="modelPropose" data-id="' + pid + '" ' + (modelConfigured() ? '' : 'disabled title="Model adapter unconfigured"') + '>Ask model for a proposal</button>' +
        '<button class="sm" data-act="openPartner" data-id="' + pid + '">Evidence (' + evs.length + ')</button></div>' +
        (evs.length ? '<div class="small">Evidence: ' + evs.map(function (e) { return e.url ? link(e.url, (e.note || e.url).slice(0, 50) + ' ↗') : esc(e.note); }).join(' · ') + '</div>' : '<span class="badge warn">no evidence recorded — personalise with care</span>') +
        ['outreach', 'quote'].map(function (kind) {
          var d = C.getDraft(S, a.id, pid, kind);
          var label = kind === 'outreach' ? 'Tailored outreach draft' : 'Quote-post ideas';
          if (!d) return '<div style="margin-top:10px"><h4>' + label + '</h4><div class="empty">No draft yet. <button class="sm" data-act="mkDraft" data-id="' + pid + '" data-k="' + kind + '">Create from template</button></div></div>';
          return '<div style="margin-top:10px"><div class="head"><h4>' + label + '</h4><span class="badge ' + (d.origin === 'model' ? 'info' : '') + '">' + (d.origin === 'model' ? 'model proposal — review' : 'template') + '</span>' +
            '<span class="badge ' + (d.status === 'reviewed' ? 'ok' : 'warn') + '">' + (d.status === 'reviewed' ? 'reviewed by human' : 'needs review') + '</span><span class="sp"></span>' +
            '<label class="inline small"><input type="checkbox" data-chg="draftStatus" data-id="' + d.id + '" ' + (d.status === 'reviewed' ? 'checked' : '') + '> Mark reviewed</label>' +
            '<button class="sm" data-act="resetDraft" data-id="' + d.id + '">Reset to template</button></div>' +
            '<textarea rows="' + (kind === 'outreach' ? 14 : 9) + '" data-chg="draftBody" data-id="' + d.id + '" aria-label="' + label + '">' + esc(d.body) + '</textarea>' +
            (/\[[A-Z][^\]]*\]/.test(d.body) ? '<p class="small wrn">Unfilled [PLACEHOLDERS] remain.</p>' : '') + '</div>';
        }).join('') + '</div>';
    }).join('') : '<div class="panel"><div class="empty">No partners selected for this article. Select partners in the Workspace or All partners.</div></div>';
    return '<div class="panel"><div class="head"><h2>Drafts & quote ideas — ' + esc(a.title) + '</h2><span class="sp"></span>' +
      '<span class="badge">Model: ' + (modelConfigured() ? 'configured (opt-in per click)' : 'unconfigured — using editable templates') + '</span>' +
      '<button class="primary sm" data-act="prepareDrafts">Create missing template drafts</button><button class="sm" data-act="export" data-k="drafts">Export CSV</button></div>' +
      '<p class="small muted">Drafts are text for you to edit and send yourself. There is no send, publish or schedule action in this app.' + (a.isDemoBrief ? ' <b>This article is the demo brief, not the essay — templates use placeholders instead of essay claims.</b>' : '') + '</p></div>' + body;
  }

  /* ---- queue ---- */
  var CHANNELS = ['X quote-post', 'X reply', 'X DM (manual)', 'Email (manual)', 'Own X post', 'Other'];
  var STATUSES = ['planned', 'ready', 'done (marked manually)', 'skipped'];
  function vQueue() {
    var a = article(); if (!a) return needArticle();
    var items = S.queue.filter(function (q) { return q.articleId === a.id; });
    var days = '';
    for (var d = 1; d <= Number(a.goalDays || 7) && d <= 7; d++) {
      var di = items.filter(function (q) { return q.day === d; });
      days += '<div class="day"><div class="head"><h3>Day ' + d + '</h3><span class="small muted">' + di.length + ' planned item(s)</span><span class="sp"></span><button class="sm" data-act="addQueue" data-d="' + d + '">+ Add</button></div>' +
        (di.length ? '<div class="tablewrap"><table><thead><tr><th>Day</th><th>Channel</th><th>Partner</th><th>Asset</th><th>Status</th><th>Note</th><th></th></tr></thead><tbody>' + di.map(function (q) {
          function sel(f, opts, val) { return '<select data-chg="qfield" data-id="' + q.id + '" data-f="' + f + '">' + opts.map(function (o) { var v = o.v !== undefined ? o.v : o, l = o.l || o; return '<option value="' + esc(v) + '" ' + (String(val) === String(v) ? 'selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>'; }
          return '<tr><td>' + sel('day', [1, 2, 3, 4, 5, 6, 7], q.day) + '</td><td>' + sel('channel', CHANNELS, q.channel) + '</td>' +
            '<td>' + sel('partnerId', [{ v: '', l: '— none —' }].concat(S.partners.map(function (p) { return { v: p.id, l: p.handle || p.name }; })), q.partnerId) + '</td>' +
            '<td><input data-chg="qfield" data-id="' + q.id + '" data-f="asset" value="' + esc(q.asset) + '"></td><td>' + sel('status', STATUSES, q.status) + '</td>' +
            '<td><input data-chg="qfield" data-id="' + q.id + '" data-f="note" value="' + esc(q.note) + '"></td><td><button class="sm danger" data-act="delQueue" data-id="' + q.id + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty">Nothing planned for day ' + d + '.</div>') + '</div>';
    }
    return '<div class="panel"><div class="head"><h2>7-day planning queue — ' + esc(a.title) + '</h2><span class="badge warn">plans only — nothing is scheduled or sent</span><span class="sp"></span>' +
      '<button class="sm primary" data-act="planQueue">Plan from selected partners</button><button class="sm" data-act="export" data-k="queue">Export CSV</button><button class="sm" data-act="export" data-k="queueJson">Export JSON</button></div>' + days + '</div>';
  }

  /* ---- measurement ---- */
  function vMeasure() {
    var a = article(); if (!a) return needArticle();
    var p = C.progress(S, a.id), pct = p.pct === null ? null : p.pct * 100;
    return '<div class="panel"><div class="head"><h2>Measurement — ' + esc(a.title) + '</h2><span class="badge">manual entry · actuals only · no forecast</span></div>' +
      '<div class="stats"><div class="stat"><span class="small muted">Article views recorded</span><b>' + fmt(p.articleViews) + '</b><span class="small muted">from ' + p.daysWithViews + ' daily entr' + (p.daysWithViews === 1 ? 'y' : 'ies') + '</span></div>' +
      '<div class="stat"><span class="small muted">Goal</span><b>' + fmt(p.goal) + '</b><span class="small muted">in ' + esc(a.goalDays) + ' days</span></div>' +
      '<div class="stat"><span class="small muted">Progress to goal</span><b>' + (pct === null ? '—' : (pct < 10 ? pct.toFixed(2) : pct.toFixed(1)) + '%') + '</b><span class="small muted">' + (p.remaining === null ? '' : fmt(p.remaining) + ' views remaining') + '</span></div>' +
      '<div class="stat"><span class="small muted">Post impressions (separate)</span><b>' + fmt(p.postImpressions) + '</b><span class="small muted">not article views</span></div>' +
      '<div class="stat"><span class="small muted">Post clicks (separate)</span><b>' + fmt(p.postClicks) + '</b><span class="small muted">not article views</span></div></div>' +
      '<div class="progress" style="margin-top:12px" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (pct === null ? 0 : Math.min(100, pct).toFixed(1)) + '"><i style="width:' + (pct === null ? 0 : Math.min(100, pct)) + '%"></i></div>' +
      '<hr><form data-form="addMetric" class="stack"><h4>Record a day (enter that day’s counts, not running totals)</h4><div class="grid2">' +
      '<label>Date<input type="date" name="date" required value="' + C.today() + '"></label><label>Article views that day<input type="number" min="0" name="articleViews" placeholder="leave blank if unknown"></label>' +
      '<label>Post impressions that day<input type="number" min="0" name="postImpressions" placeholder="blank = unknown"></label><label>Post clicks that day<input type="number" min="0" name="postClicks" placeholder="blank = unknown"></label></div>' +
      '<label>Note / where you read the number<input name="note"></label><div><button class="primary">Record</button></div></form><hr>' +
      (p.rows.length ? '<div class="tablewrap"><table><thead><tr><th>Date</th><th class="num">Article views</th><th class="num">Post impressions</th><th class="num">Post clicks</th><th>Note</th><th></th></tr></thead><tbody>' +
        p.rows.map(function (m) { return '<tr><td>' + esc(m.date) + '</td><td class="num">' + fmt(m.articleViews) + '</td><td class="num">' + fmt(m.postImpressions) + '</td><td class="num">' + fmt(m.postClicks) + '</td><td>' + esc(m.note) + '</td><td><button class="sm danger" data-act="delMetric" data-id="' + m.id + '">Remove</button></td></tr>'; }).join('') + '</tbody></table></div>' :
        '<div class="empty">No measurements recorded yet. Nothing is fetched automatically — enter the numbers you read from X analytics.</div>') +
      '<p class="small muted" style="margin-top:8px">Live analytics adapter: <span class="badge">unconfigured</span> — manual entry is the working path.</p></div>';
  }

  /* ---- history ---- */
  function vHistory() {
    var b = C.baseline(S), rep = C.repeatEngagers(S), hr = ui.historyReport;
    return '<div class="panel"><div class="head"><h2>Past articles & baseline</h2><span class="badge">manually entered — not a live feed</span></div>' +
      '<div class="stats"><div class="stat"><span class="small muted">Past articles entered</span><b>' + b.total + '</b><span class="small muted">aim for 5–10</span></div>' +
      '<div class="stat"><span class="small muted">Median views</span><b>' + fmt(b.median === null ? null : Math.round(b.median)) + '</b><span class="small muted">n = ' + b.n + ' with a view count</span></div>' +
      '<div class="stat"><span class="small muted">Mean views</span><b>' + fmt(b.mean === null ? null : Math.round(b.mean)) + '</b><span class="small muted">n = ' + b.n + '</span></div>' +
      '<div class="stat"><span class="small muted">Range</span><b>' + (b.n ? fmt(b.min) + ' – ' + fmt(b.max) : '—') + '</b><span class="small muted">n = ' + b.n + '</span></div></div>' +
      (b.n > 0 && b.n < 5 ? '<p class="small wrn" style="margin-top:8px">Fewer than 5 articles with view counts — treat this baseline as thin.</p>' : '') +
      '<hr><form data-form="addHistory" class="row"><input name="title" required placeholder="Past article title" style="flex:2 1 200px"><input name="url" type="url" placeholder="URL" style="flex:2 1 160px">' +
      '<input name="date" type="date" style="flex:1 1 130px" aria-label="Publish date"><input name="views" placeholder="Views (optional)" style="flex:1 1 120px"><button class="primary">Add past article</button></form></div>' +
      (S.history.length ? S.history.map(function (h) {
        return '<div class="panel"><div class="head"><h3>' + esc(h.title) + '</h3>' + (h.url ? link(h.url, 'link ↗') : '') + '<span class="small muted">' + esc(h.date || 'date unknown') + ' · views: ' + (h.views === null ? 'unknown' : fmt(h.views)) + '</span><span class="sp"></span><button class="sm danger" data-act="delHistory" data-id="' + h.id + '">Delete</button></div>' +
          (h.engagers.length ? '<div class="small">' + h.engagers.map(function (e, i) { return '<span class="badge">@' + esc(e.handleNorm) + ' · ' + esc(e.type) + (e.url ? ' · ' + link(e.url, '↗') : '') + ' <a href="#" data-act="delEngager" data-id="' + h.id + '" data-i="' + i + '" aria-label="Remove">×</a></span>'; }).join(' ') + '</div>' : '<p class="small muted">No engagement evidence entered.</p>') +
          '<form data-form="addEngager" data-id="' + h.id + '" class="row" style="margin-top:8px"><input name="handle" required placeholder="@handle who engaged" style="flex:1 1 140px">' +
          '<select name="type" style="width:auto"><option>quote</option><option>repost</option><option>reply</option><option>like</option><option>other</option></select><input name="url" type="url" placeholder="Evidence URL" style="flex:2 1 180px"><button class="sm">Add engagement</button></form></div>';
      }).join('') : '<div class="panel"><div class="empty">No history entered. Add your past 5–10 articles and who engaged, or import a CSV below. Nothing is invented or fetched.</div></div>') +
      '<div class="panel"><h2>Repeat engagers → partner signals</h2><p class="small muted">Handles that engaged with 2 or more of the past articles you entered. A signal for your own engagement score — not applied automatically.</p>' +
      (rep.length ? '<div class="tablewrap"><table><thead><tr><th>Handle</th><th class="num">Articles engaged</th><th>Which</th><th>In partner list?</th><th></th></tr></thead><tbody>' + rep.map(function (r) {
        return '<tr><td>@' + esc(r.handleNorm) + '</td><td class="num">' + r.count + ' of ' + S.history.length + '</td><td class="small">' + esc(r.articles.join('; ')) + '</td><td>' + (r.partner ? '<span class="badge ok">yes</span>' : '<span class="badge">no</span>') + '</td>' +
          '<td>' + (r.partner ? '<button class="sm" data-act="openPartner" data-id="' + r.partner.id + '">Open</button>' : '<button class="sm" data-act="addFromHistory" data-h="' + esc(r.handleNorm) + '">Add to list</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty">No repeat engagers yet' + (S.history.length ? ' in the entered history.' : ' — enter history first.') + '</div>') + '</div>' +
      '<div class="panel"><h2>Import history CSV</h2><p class="small muted">Columns: article_title, article_url, article_date, article_views, engager_handle, engagement_type, evidence_url — one row per engagement.</p>' +
      '<form data-form="importHistory" class="stack"><label>CSV file<input type="file" name="file" accept=".csv,text/csv"></label><label>…or paste<textarea name="text"></textarea></label><div><button class="primary">Import history</button></div></form>' +
      (hr ? '<div class="report">' + hr.articles + ' article(s) added · ' + hr.engagers + ' engagement row(s)' + (hr.errors.length ? '<ul class="err">' + hr.errors.map(function (e) { return '<li>Row ' + e.row + ': ' + esc(e.message) + '</li>'; }).join('') + '</ul>' : '') + '</div>' : '') + '</div>';
  }

  /* ---- settings ---- */
  function vSettings() {
    var m = S.settings.model;
    return '<div class="panel"><h2>Adapters</h2><div class="tablewrap"><table><thead><tr><th>Adapter</th><th>Status</th><th>Working fallback</th></tr></thead><tbody>' +
      '<tr><td>Public search (Hacker News, Bluesky profiles)</td><td><span class="badge info">available on demand — read-only, no account</span></td><td>One-click search links + manual candidate entry</td></tr>' +
      '<tr><td>X search / live X engagement data</td><td><span class="badge">unconfigured</span></td><td>Manual evidence URLs, dates and notes</td></tr>' +
      '<tr><td>Live article analytics</td><td><span class="badge">unconfigured</span></td><td>Manual daily entry</td></tr>' +
      '<tr><td>Model (score proposals, drafts)</td><td><span class="badge ' + (modelConfigured() ? 'ok' : '') + '">' + (modelConfigured() ? 'configured — runs only when you click' : 'unconfigured') + '</span></td><td>Editable templates with placeholders</td></tr>' +
      '<tr><td>Social syndication / video generation</td><td><span class="badge">not implemented (pop-up only)</span></td><td>—</td></tr></tbody></table></div></div>' +
      '<div class="panel"><h2>Model adapter (opt-in)</h2><p class="small muted">Works with any OpenAI-compatible chat endpoint you already run, e.g. a local Ollama or LM Studio server. When you click “Ask model”, the article text and that partner’s evidence are sent to this endpoint and nowhere else. Proposed scores that do not cite evidence you supplied are kept unknown; every proposal needs your acceptance.</p>' +
      '<div class="grid2"><label>Endpoint base URL<input data-chg="mfield" data-f="endpoint" value="' + esc(m.endpoint) + '" placeholder="http://localhost:11434"></label>' +
      '<label>Model name<input data-chg="mfield" data-f="model" value="' + esc(m.model) + '" placeholder="e.g. llama3.1"></label>' +
      '<label>API key (optional; kept in memory only, never saved)<input type="password" autocomplete="off" data-chg="mkey" value="' + esc(ui.modelKey) + '"></label></div>' +
      '<div class="row" style="margin-top:8px"><label class="inline"><input type="checkbox" data-chg="menabled" ' + (m.enabled ? 'checked' : '') + '> Enable model adapter</label><button data-act="testModel">Test connection</button>' +
      '<span class="small" role="status">' + esc(ui.modelStatus) + '</span></div></div>' +
      '<div class="panel"><h2>Data</h2><p class="small muted">Everything is stored in this browser’s localStorage (schema v' + C.SCHEMA_VERSION + '). Back it up as JSON; backups can contain your real list — keep them out of the public repo.</p>' +
      '<div class="row"><button data-act="backup">Download JSON backup</button><label class="btn" style="color:var(--ink)">Restore from backup…<input type="file" accept=".json,application/json" data-chg="restore" hidden></label>' +
      '<button data-act="loadDemo">Load synthetic demo data</button><button class="danger" data-act="reset">Erase all local data</button></div></div>';
  }

  /* ---- modals ---- */
  function modalHtml() {
    var m = ui.modal; if (!m) return '';
    var inner = '';
    if (m.type === 'stub') inner = '<div class="modal narrow" role="dialog" aria-modal="true" aria-label="Notice"><p>' + esc(m.msg) + '</p><button class="primary" data-act="closeModal" autofocus>OK</button></div>';
    else if (m.type === 'article') {
      var a = article();
      inner = '<div class="modal" role="dialog" aria-modal="true" aria-label="Edit article"><form data-form="saveArticle" class="stack"><div class="head"><h2>Edit article</h2><span class="sp"></span><button type="button" data-act="closeModal">Close</button></div>' +
        '<label>Title<input name="title" required value="' + esc(a.title) + '"></label><label>Essay text<textarea name="text" rows="16">' + esc(a.text) + '</textarea></label>' +
        '<label class="inline"><input type="checkbox" name="isDemoBrief" ' + (a.isDemoBrief ? 'checked' : '') + '> This is demo/brief input, not the real essay text</label><div><button class="primary">Save</button></div></form></div>';
    } else if (m.type === 'partner') inner = partnerModal(m);
    else if (m.type === 'lead') inner = '<div class="modal" role="dialog" aria-modal="true" aria-label="Verify lead"><div class="head"><h2>Verify lead before adding</h2><span class="sp"></span><button data-act="closeModal">Close</button></div>' +
      '<p class="small muted">Open the source, confirm who this is, and fill in the X handle yourself — the search source does not provide one. Source: ' + link(m.lead.sourceUrl, m.lead.sourceUrl) + '</p>' + candidateForm(m.prefill) + '</div>';
    else if (m.type === 'proposal') inner = proposalModal(m);
    return '<div class="overlay" data-act="overlay">' + inner + '</div>';
  }
  function partnerModal(m) {
    var p = partner(m.id); if (!p) return '';
    var a = article(), evs = C.evidenceFor(S, p.id), sc = a ? C.getScores(S, a.id, p.id) : null, rk = sc ? C.computeRank(sc) : null;
    return '<div class="modal" role="dialog" aria-modal="true" aria-label="Partner"><div class="head"><h2>' + esc(p.name || p.handle) + '</h2> ' + srcBadges(p) + '<span class="sp"></span><button data-act="closeModal">Close</button></div>' +
      '<div class="grid2"><label>Name<input data-chg="pfield" data-id="' + p.id + '" data-f="name" value="' + esc(p.name) + '"></label>' +
      '<label>X handle<input data-chg="pfield" data-id="' + p.id + '" data-f="handle" value="' + esc(p.handle) + '" placeholder="not verified yet"></label>' +
      '<label>Profile URL<input data-chg="pfield" data-id="' + p.id + '" data-f="profileUrl" value="' + esc(p.profileUrl) + '"></label></div>' +
      '<label style="margin-top:8px">Notes<input data-chg="pfield" data-id="' + p.id + '" data-f="notes" value="' + esc(p.notes) + '"></label>' +
      '<hr><h4>Follower snapshots (dated; not article views)</h4>' +
      (p.followerSnapshots.length ? '<div class="small" style="margin:4px 0">' + p.followerSnapshots.map(function (s) { return fmt(s.count) + ' on ' + esc(s.date); }).join(' · ') + '</div>' : '<p class="small muted">Unknown — no snapshot recorded.</p>') +
      '<form data-form="addSnap" data-id="' + p.id + '" class="row"><input name="count" required placeholder="Follower count" style="flex:1 1 120px"><input name="date" type="date" value="' + C.today() + '" style="flex:1 1 130px"><button class="sm">Add snapshot</button></form>' +
      '<hr><h4>Evidence (' + evs.length + ')</h4>' +
      (evs.length ? evs.map(function (e) {
        return '<div class="card small"><div class="head"><span>' + (e.note ? esc(e.note) : '<span class="wrn">note missing</span>') + '</span><span class="sp"></span><button class="sm danger" data-act="delEvidence" data-id="' + e.id + '">Remove</button></div>' +
          (e.url ? link(e.url, e.url) : '<span class="wrn">no URL</span>') + ' · ' + (e.date ? esc(e.date) : '<span class="wrn">date missing</span>') + ' · <span class="muted">' + esc(e.origin) + ', recorded ' + esc(e.retrievedAt) + '</span></div>';
      }).join('') : '<div class="empty">No evidence recorded for this partner. Scores entered without evidence are flagged as unsupported.</div>') +
      '<form data-form="addEvidence" data-id="' + p.id + '" class="stack" style="margin-top:8px"><div class="grid2"><label>Evidence URL<input name="url" type="url" placeholder="https://…"></label><label>Date of the post/page<input name="date" type="date"></label></div>' +
      '<label>Note — what it shows<input name="note"></label><div><button class="sm primary">Add evidence</button></div></form>' +
      '<hr><div class="head"><h4>Scores for: ' + (a ? esc(a.title) : 'no article selected') + '</h4><span class="sp"></span>' +
      (a ? '<button class="sm" data-act="modelPropose" data-id="' + p.id + '" ' + (modelConfigured() ? '' : 'disabled title="Model adapter unconfigured"') + '>Ask model for a proposal</button>' : '') + '</div>' +
      (a ? '<p class="small muted">0–2 or unknown. Unknown is not zero: it is left out of the average and lowers coverage. Fit is required to rank.</p>' +
        C.DIMS.map(function (d) {
          var v = sc[d];
          return '<div class="row" style="margin-top:6px;align-items:flex-end"><label style="flex:0 0 150px">' + d.charAt(0).toUpperCase() + d.slice(1) + ' (×' + C.WEIGHTS[d] + ')<select data-chg="score" data-id="' + p.id + '" data-d="' + d + '">' +
            [['', 'unknown'], ['0', '0'], ['1', '1'], ['2', '2']].map(function (o) { return '<option value="' + o[0] + '" ' + ((v === null || v === undefined ? '' : String(v)) === o[0] ? 'selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
            '<label style="flex:1 1 240px">Reason / evidence it rests on<input data-chg="reason" data-id="' + p.id + '" data-d="' + d + '" value="' + esc((sc.reasons || {})[d] || '') + '" placeholder="' + esc(RUBRIC[d]) + '"></label></div>';
        }).join('') +
        '<p style="margin-top:10px">' + (rk.rankable ? 'Weighted score <b>' + rk.score.toFixed(2) + '</b> / 2 · evidence coverage <b>' + Math.round(rk.coverage * 100) + '%</b>' : '<span class="wrn">Not ranked: ' + esc(rk.reason) + '.</span> Coverage ' + Math.round(rk.coverage * 100) + '%') +
        (rk.known.length && !evs.length ? ' <span class="badge warn">scores entered with no evidence on file</span>' : '') + '</p>' +
        '<label class="inline"><input type="checkbox" data-chg="select" data-id="' + p.id + '" ' + (C.isSelected(S, a.id, p.id) ? 'checked' : '') + '> Selected for this article</label>' : '<div class="empty">Select an article to score this partner against it.</div>') + '</div>';
  }
  function proposalModal(m) {
    var p = partner(m.id), pr = m.proposal;
    return '<div class="modal" role="dialog" aria-modal="true" aria-label="Model proposal"><div class="head"><h2>Model proposal — ' + esc(p.handle || p.name) + '</h2><span class="badge info">unverified · accept item by item</span><span class="sp"></span><button data-act="closeModal">Close</button></div>' +
      (pr.droppedUrls.length ? '<p class="small err">' + pr.droppedUrls.length + ' cited URL(s) were not in your evidence and were discarded.</p>' : '') +
      C.DIMS.map(function (d) {
        var s = pr.scores[d];
        return '<div class="card small"><div class="head"><b>' + d + ': ' + (s.value === null ? 'unknown' : s.value) + '</b><span class="sp"></span>' + (s.value !== null ? '<button class="sm" data-act="acceptScore" data-d="' + d + '">Accept</button>' : '') + '</div>' +
          (s.reason ? esc(s.reason) : '<span class="muted">no reason given</span>') + (s.note ? '<div class="wrn">' + esc(s.note) + '</div>' : '') +
          (s.urls.length ? '<div>' + s.urls.map(function (u) { return link(u, u); }).join(' · ') + '</div>' : '') + '</div>';
      }).join('') +
      '<h4 style="margin-top:12px">Proposed outreach</h4>' + (pr.outreach ? '<textarea rows="8" readonly>' + esc(pr.outreach) + '</textarea><button class="sm" data-act="acceptDraft" data-k="outreach">Use as outreach draft (replaces current)</button>' : '<p class="small muted">None returned.</p>') +
      '<h4 style="margin-top:12px">Proposed quote-post ideas</h4>' + (pr.quoteIdeas.length ? '<textarea rows="6" readonly>' + esc(pr.quoteIdeas.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n')) + '</textarea><button class="sm" data-act="acceptDraft" data-k="quote">Use as quote ideas (replaces current)</button>' : '<p class="small muted">None returned.</p>') + '</div>';
  }

  /* ================= render ================= */
  var VIEWS = { workspace: vWorkspace, partners: vPartners, discover: vDiscover, drafts: vDrafts, queue: vQueue, measure: vMeasure, history: vHistory, settings: vSettings };
  function render() {
    var y = window.scrollY, ov = document.querySelector('.overlay'), oy = ov ? ov.scrollTop : 0;
    document.getElementById('app').innerHTML = shell(VIEWS[ui.view]());
    window.scrollTo(0, y);
    var nov = document.querySelector('.overlay'); if (nov) nov.scrollTop = oy;
  }

  /* ================= adapters ================= */
  function runDiscover(q, src) {
    ui.query = q; ui.leadStatus = 'Searching…'; render();
    var url = src === 'bsky' ? 'https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?limit=15&q=' + encodeURIComponent(q)
      : 'https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=15&numericFilters=created_at_i%3E' + (Math.floor(Date.now() / 1000) - 365 * 86400) + '&query=' + encodeURIComponent(q);
    fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      ui.leads = src === 'bsky' ? C.mapBskyActors(j, C.today()) : C.mapHNHits(j, C.today());
      ui.leadStatus = ui.leads.length ? ui.leads.length + ' lead(s) for “' + q + '”' + (src === 'bsky' ? '' : ' from the last 12 months') + ', retrieved ' + C.today() + '. Unverified search hits — check each source before adding.' : 'No results for “' + q + '”. The source matches every word — try two or three keywords.';
      render();
    }).catch(function (e) {
      ui.leads = []; ui.leadStatus = 'Search failed or source unreachable (' + e.message + '). Use the one-click queries and manual entry below.'; render();
    });
  }
  function modelFetch(path, body) {
    var m = S.settings.model, h = { 'Content-Type': 'application/json' };
    if (ui.modelKey) h.Authorization = 'Bearer ' + ui.modelKey;
    return fetch(m.endpoint.replace(/\/+$/, '') + path, body ? { method: 'POST', headers: h, body: JSON.stringify(body) } : { headers: h })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function runModel(pid) {
    var a = article(), p = partner(pid); if (!a || !p || !modelConfigured()) return;
    var evs = C.evidenceFor(S, pid);
    var sys = 'You help a human plan essay distribution. Use ONLY the supplied article text and evidence. Never invent sources, relationships, engagement or facts about the person. ' +
      'Return JSON only: {"scores":{"fit":{"value":0|1|2|null,"reason":"","evidence_urls":[]},"engagement":{...},"reach":{...},"access":{...}},"outreach":"","quote_ideas":["",""]}. ' +
      'A score may be non-null only if it cites at least one supplied evidence URL; otherwise use null. Rubric: fit 0 off-topic/1 adjacent/2 direct; engagement from recent evidence; reach from the follower snapshot relative tier; access is human knowledge — use null unless evidence shows contact. ' +
      'In outreach and quote ideas use [PLACEHOLDER] for anything not in the inputs, and quote the article only verbatim.';
    var payload = { article: { title: a.title, is_demo_brief_not_essay: !!a.isDemoBrief, text: (a.text || '').slice(0, 24000) },
      partner: { name: p.name, x_handle: p.handle, follower_snapshot: C.latestSnapshot(p), notes: p.notes },
      evidence: evs.map(function (e) { return { url: e.url, date: e.date, note: e.note }; }) };
    toast('Asking model…');
    modelFetch('/v1/chat/completions', { model: S.settings.model.model, temperature: 0.2, stream: false, messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(payload) }] })
      .then(function (j) {
        var raw = C.extractJSON(j.choices[0].message.content);
        ui.modal = { type: 'proposal', id: pid, proposal: C.sanitizeModelProposal(raw, evs.map(function (e) { return e.url; }).filter(Boolean)) };
        render();
      }).catch(function (e) { toast('Model call failed: ' + e.message + '. Templates remain available.'); render(); });
  }

  /* ================= actions ================= */
  function setDraft(a, pid, kind, body, origin) {
    var d = C.getDraft(S, a.id, pid, kind);
    if (d) { d.body = body; d.origin = origin; d.status = 'draft'; d.updatedAt = C.today(); }
    else S.drafts.push({ id: C.uid('d'), articleId: a.id, partnerId: pid, kind: kind, body: body, status: 'draft', origin: origin, updatedAt: C.today() });
  }
  function templateFor(a, p, kind) {
    return kind === 'outreach' ? C.outreachTemplate(a, p, C.evidenceFor(S, p.id), C.getScores(S, a.id, p.id)) : C.quoteIdeasTemplate(a, p);
  }
  function loadDemo() {
    if (!S.articles.some(function (a) { return a.isDemoBrief && a.title === C.DEMO_BRIEF_TITLE; })) {
      var a = { id: C.uid('a'), title: C.DEMO_BRIEF_TITLE, text: C.DEMO_BRIEF_TEXT, isDemoBrief: true, goalViews: 1000000, goalDays: 7, url: '', publishDate: '', format: 'Article for X', createdAt: C.today() };
      S.articles.push(a); ui.articleId = a.id;
    }
    ui.importReport = C.importPartnersCSV(S, C.DEMO_CSV, { sourceTag: 'internal', snapshotDate: C.today(), synthetic: true });
    commit('Synthetic demo data loaded. No scores or evidence were invented — enter your own.');
  }
  var act = {
    nav: function (el) { ui.view = el.dataset.v; ui.modal = null; render(); window.scrollTo(0, 0); },
    pickArticle: function (el) { ui.articleId = el.dataset.id; render(); },
    editArticle: function () { ui.modal = { type: 'article' }; render(); },
    delArticle: function () {
      var a = article(); if (!a || !confirm('Delete "' + a.title + '" and its scores, drafts, queue and metrics from this browser?')) return;
      S.articles = S.articles.filter(function (x) { return x.id !== a.id; });
      ['drafts', 'queue', 'metrics'].forEach(function (k) { S[k] = S[k].filter(function (x) { return x.articleId !== a.id; }); });
      Object.keys(S.scores).forEach(function (k) { if (k.indexOf(a.id + '::') === 0) delete S.scores[k]; });
      delete S.selection[a.id]; ui.articleId = S.articles[0] ? S.articles[0].id : null; commit('Article deleted.');
    },
    loadDemo: loadDemo,
    stub: function (el) { ui.modal = { type: 'stub', msg: el.dataset.k === 'synd' ? SYND_MSG : VIDEO_MSG }; render(); },
    closeModal: function () { ui.modal = null; render(); },
    overlay: function (el, ev) { if (ev.target === el) { ui.modal = null; render(); } },
    openPartner: function (el) { ui.modal = { type: 'partner', id: el.dataset.id }; render(); },
    delPartner: function (el) {
      var p = partner(el.dataset.id); if (!p || !confirm('Delete ' + (p.handle || p.name) + ' and their evidence, scores and drafts?')) return;
      S.partners = S.partners.filter(function (x) { return x.id !== p.id; });
      S.evidence = S.evidence.filter(function (x) { return x.partnerId !== p.id; });
      S.drafts = S.drafts.filter(function (x) { return x.partnerId !== p.id; });
      S.queue.forEach(function (q) { if (q.partnerId === p.id) q.partnerId = ''; });
      Object.keys(S.scores).forEach(function (k) { if (k.slice(-p.id.length - 2) === '::' + p.id) delete S.scores[k]; });
      Object.keys(S.selection).forEach(function (k) { S.selection[k] = S.selection[k].filter(function (id) { return id !== p.id; }); });
      commit('Partner deleted.');
    },
    delEvidence: function (el) { S.evidence = S.evidence.filter(function (e) { return e.id !== el.dataset.id; }); commit(); },
    nominate: function () { var n = C.nominateTopHalf(S, ui.articleId); commit('Nominated top ' + n + ' of the ranked list — adjust the checkboxes as you see fit.'); },
    prepareDrafts: function () {
      var a = article(); if (!a) return;
      if (!C.selectedIds(S, a.id).length) return toast('Select at least one partner first.'), render();
      var n = C.prepareDrafts(S, a.id); ui.view = 'drafts'; commit(n ? n + ' template draft(s) created.' : 'All selected partners already have drafts.');
    },
    mkDraft: function (el) { var a = article(), p = partner(el.dataset.id); setDraft(a, p.id, el.dataset.k, templateFor(a, p, el.dataset.k), 'template'); commit(); },
    resetDraft: function (el) {
      var d = S.drafts.filter(function (x) { return x.id === el.dataset.id; })[0]; if (!d || !confirm('Replace this draft with a fresh template? Your edits will be lost.')) return;
      var a = article(), p = partner(d.partnerId); setDraft(a, p.id, d.kind, templateFor(a, p, d.kind), 'template'); commit('Draft reset to template.');
    },
    reviewDraft: function (el) {
      var a = article(), pid = el.dataset.id; C.toggleSelected(S, a.id, pid, true); C.prepareDrafts(S, a.id); ui.view = 'drafts'; commit();
      var t = document.getElementById('draft-' + pid); if (t) t.scrollIntoView();
    },
    planQueue: function () {
      var a = article(); if (!a) return;
      if (!C.selectedIds(S, a.id).length) return toast('Select at least one partner first.'), render();
      var n = C.planFromSelection(S, a.id); ui.view = 'queue'; commit(n ? n + ' plan entr' + (n === 1 ? 'y' : 'ies') + ' added. Plans only — nothing is scheduled.' : 'Every selected partner already has a plan entry.');
    },
    addQueue: function (el) { C.addQueueItem(S, { articleId: ui.articleId, day: Number(el.dataset.d), asset: '', channel: 'X quote-post' }); commit(); },
    delQueue: function (el) { S.queue = S.queue.filter(function (q) { return q.id !== el.dataset.id; }); commit(); },
    delMetric: function (el) { S.metrics = S.metrics.filter(function (m) { return m.id !== el.dataset.id; }); commit(); },
    delHistory: function (el) { if (!confirm('Delete this past article and its engagement entries?')) return; S.history = S.history.filter(function (h) { return h.id !== el.dataset.id; }); commit(); },
    delEngager: function (el, ev) { ev.preventDefault(); var h = S.history.filter(function (x) { return x.id === el.dataset.id; })[0]; if (h) h.engagers.splice(Number(el.dataset.i), 1); commit(); },
    addFromHistory: function (el) {
      var r = C.upsertPartner(S, { handle: el.dataset.h, sources: ['internal'] });
      C.repeatEngagers(S).filter(function (x) { return x.handleNorm === el.dataset.h; }).forEach(function (x) {
        C.addEvidence(S, { partnerId: r.partner.id, url: x.urls[0] || '', note: 'Engaged with ' + x.count + ' past articles (from entered history): ' + x.articles.join('; '), kind: 'history', origin: 'history' });
      });
      commit('Added @' + el.dataset.h + ' with a history evidence note. Scores remain unknown.');
    },
    verifyLead: function (el) {
      var l = ui.leads[Number(el.dataset.i)];
      ui.modal = { type: 'lead', lead: l, prefill: { name: /Bluesky/.test(l.source) ? l.title : l.author, profileUrl: /Bluesky/.test(l.source) ? l.sourceUrl : '', evUrl: l.sourceUrl, evDate: l.date,
        evNote: '[YOUR NOTE] Found via ' + l.source + ': "' + l.title + '"', origin: 'discovery', retrievedAt: l.retrievedAt } };
      render();
    },
    modelPropose: function (el) { runModel(el.dataset.id); },
    acceptScore: function (el) {
      var m = ui.modal, s = m.proposal.scores[el.dataset.d];
      C.setScore(S, ui.articleId, m.id, el.dataset.d, s.value, '[model-proposed, human-accepted] ' + s.reason + (s.urls.length ? ' — ' + s.urls.join(' ') : ''));
      s.value = null; s.note = 'Accepted.'; commit('Score accepted.');
    },
    acceptDraft: function (el) {
      var m = ui.modal, a = article(), k = el.dataset.k;
      setDraft(a, m.id, k, k === 'outreach' ? m.proposal.outreach : m.proposal.quoteIdeas.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n'), 'model');
      C.toggleSelected(S, a.id, m.id, true); commit('Saved as a draft marked “needs review”.');
    },
    testModel: function () {
      var m = S.settings.model; if (!m.endpoint) { ui.modelStatus = 'Unconfigured: enter an endpoint first.'; return render(); }
      ui.modelStatus = 'Testing…'; render();
      modelFetch('/v1/models').then(function (j) { ui.modelStatus = 'Reachable. ' + ((j.data || []).length) + ' model(s) listed.'; render(); })
        .catch(function (e) { ui.modelStatus = 'Not reachable (' + e.message + '). The adapter stays unusable; templates still work.'; render(); });
    },
    export: function (el) {
      var a = article(); if (!a) return toast('Select an article first.'), render();
      var k = el.dataset.k, base = slug(a.title) + '-' + C.today();
      if (k === 'shortlist') download(base + '-shortlist.csv', C.toCSV(C.shortlistRows(S, a.id), C.SHORTLIST_COLS), 'text/csv');
      if (k === 'drafts') download(base + '-drafts.csv', C.toCSV(C.draftRows(S, a.id), C.DRAFT_COLS), 'text/csv');
      if (k === 'queue') download(base + '-queue.csv', C.toCSV(C.queueRows(S, a.id), C.QUEUE_COLS), 'text/csv');
      if (k === 'queueJson') download(base + '-queue.json', JSON.stringify(C.queueRows(S, a.id), null, 2), 'application/json');
      if (k === 'bundle') download(base + '-distribution-plan.json', JSON.stringify(C.exportBundle(S, a.id), null, 2), 'application/json');
      toast('Exported.'); render();
    },
    backup: function () { download('distribution-workspace-backup-' + C.today() + '.json', JSON.stringify(S, null, 2), 'application/json'); },
    reset: function () { if (!confirm('Erase ALL local data in this browser? Download a backup first if you need it.')) return; S = C.emptyState(); ui.articleId = null; ui.importReport = null; ui.historyReport = null; commit('All local data erased.'); }
  };

  function readFile(file) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result)); }; r.onerror = rej; r.readAsText(file); }); }
  function fileOrText(f) { var file = f.elements.file && f.elements.file.files[0]; return file ? readFile(file) : Promise.resolve(f.elements.text.value); }

  var forms = {
    addArticle: function (f) {
      var text = f.elements.text.value.trim();
      if (!text) return toast('Paste or import the essay text first (or load the labeled demo brief).'), render();
      var a = { id: C.uid('a'), title: f.elements.title.value.trim(), text: text, isDemoBrief: false, goalViews: 1000000, goalDays: 7, url: '', publishDate: '', format: 'Article for X', createdAt: C.today() };
      S.articles.push(a); ui.articleId = a.id; commit('Article added.');
    },
    saveArticle: function (f) { var a = article(); a.title = f.elements.title.value.trim(); a.text = f.elements.text.value; a.isDemoBrief = f.elements.isDemoBrief.checked; ui.modal = null; commit('Article saved.'); },
    quickAdd: function (f) {
      var fl = C.parseFollowers(f.elements.followers.value); if (!fl.ok) return toast('Follower count must be a number (or blank for unknown).'), render();
      var r = C.upsertPartner(S, { name: f.elements.name.value, handle: f.elements.handle.value, followers: fl.value, profileUrl: f.elements.url.value, sources: [f.elements.source.value] });
      commit(r.merged ? 'Handle already in the list — merged (tags and snapshot kept).' : 'Partner added.');
    },
    importCsv: function (f) {
      var opts = { sourceTag: f.elements.source.value, snapshotDate: f.elements.date.value || C.today() };
      return fileOrText(f).then(function (t) {
        if (!t.trim()) return toast('Choose a CSV file or paste CSV text.'), render();
        ui.importReport = C.importPartnersCSV(S, t, opts); commit('Import finished — see report.');
      });
    },
    candidate: function (f) {
      var fl = C.parseFollowers(f.elements.followers.value); if (!fl.ok) throw new Error('Follower count must be a number or blank');
      if (f.elements.evUrl.value && !/^https?:\/\//i.test(f.elements.evUrl.value)) throw new Error('Evidence URL must start with http:// or https://');
      var r = C.upsertPartner(S, { name: f.elements.name.value, handle: f.elements.handle.value, followers: fl.value, profileUrl: f.elements.url.value, sources: ['research'] });
      if (f.elements.evUrl.value || f.elements.evNote.value) C.addEvidence(S, { partnerId: r.partner.id, articleId: ui.articleId, url: f.elements.evUrl.value, date: f.elements.evDate.value, note: f.elements.evNote.value, origin: f.elements.origin.value || 'manual', retrievedAt: f.elements.retrievedAt.value || C.today() });
      if (ui.modal && ui.modal.type === 'lead') ui.modal = null;
      commit((r.merged ? 'Already in list — tagged research and evidence attached.' : 'Research candidate added.') + ' Scores are unknown until you enter them.');
    },
    discover: function (f, ev) { runDiscover(f.elements.q.value.trim() || defaultQuery(), ev.submitter && ev.submitter.value === 'bsky' ? 'bsky' : 'hn'); },
    addSnap: function (f) {
      var fl = C.parseFollowers(f.elements.count.value); if (!fl.ok || fl.value === null) throw new Error('Follower count must be a number');
      partner(f.dataset.id).followerSnapshots.push({ count: fl.value, date: f.elements.date.value || C.today() }); commit('Snapshot added.');
    },
    addEvidence: function (f) { C.addEvidence(S, { partnerId: f.dataset.id, articleId: ui.articleId, url: f.elements.url.value.trim(), date: f.elements.date.value, note: f.elements.note.value.trim() }); commit('Evidence added.'); },
    addMetric: function (f) {
      if (f.elements.articleViews.value === '' && f.elements.postImpressions.value === '' && f.elements.postClicks.value === '') throw new Error('Enter at least one number');
      C.addMetric(S, { articleId: ui.articleId, date: f.elements.date.value, articleViews: f.elements.articleViews.value, postImpressions: f.elements.postImpressions.value, postClicks: f.elements.postClicks.value, note: f.elements.note.value }); commit('Recorded.');
    },
    addHistory: function (f) { C.addHistoryArticle(S, { title: f.elements.title.value, url: f.elements.url.value, date: f.elements.date.value, views: f.elements.views.value }); commit('Past article added.'); },
    addEngager: function (f) { C.addEngager(S, f.dataset.id, { handle: f.elements.handle.value, type: f.elements.type.value, url: f.elements.url.value }); commit(); },
    importHistory: function (f) { return fileOrText(f).then(function (t) { if (!t.trim()) return toast('Choose a file or paste CSV.'), render(); ui.historyReport = C.importHistoryCSV(S, t); commit('History import finished.'); }); }
  };

  var chg = {
    articleFile: function (el) { var file = el.files[0]; if (file) readFile(file).then(function (t) { var ta = document.getElementById('newArticleText'); if (ta) ta.value = t; var ti = el.form.elements.title; if (ti && !ti.value) ti.value = file.name.replace(/\.[^.]+$/, ''); toast('File loaded into the text box — review, then Add.'); }); },
    afield: function (el) { var a = article(), f = el.dataset.f; a[f] = (f === 'goalViews' || f === 'goalDays') ? Math.max(f === 'goalDays' ? 1 : 0, Number(el.value) || 0) : el.value; commit(); },
    select: function (el) { C.toggleSelected(S, ui.articleId, el.dataset.id, el.checked); commit(); },
    pfield: function (el) {
      var p = partner(el.dataset.id), f = el.dataset.f;
      if (f === 'handle') {
        var n = C.normalizeHandle(el.value);
        if (n && !C.validHandle(n)) return toast('Invalid X handle — not saved.'), render();
        var other = C.findByHandle(S, n);
        if (n && other && other.id !== p.id) return toast('Another partner already has @' + n + ' — not saved.'), render();
        p.handleNorm = n; p.handle = n ? '@' + n : '';
      } else p[f] = el.value.trim();
      commit();
    },
    ptag: function (el) { var p = partner(el.dataset.id), t = el.dataset.t; p.sources = el.checked ? C.mergeSources(p.sources, [t]) : p.sources.filter(function (x) { return x !== t; }); commit(); },
    tagFilter: function (el) { ui.tagFilter = el.value; render(); },
    score: function (el) { C.setScore(S, ui.articleId, el.dataset.id, el.dataset.d, el.value); commit(); },
    reason: function (el) { var s = C.getScores(S, ui.articleId, el.dataset.id); C.setScore(S, ui.articleId, el.dataset.id, el.dataset.d, s[el.dataset.d], el.value.trim()); commit(); },
    draftBody: function (el) { var d = S.drafts.filter(function (x) { return x.id === el.dataset.id; })[0]; d.body = el.value; d.updatedAt = C.today(); commit(); },
    draftStatus: function (el) { var d = S.drafts.filter(function (x) { return x.id === el.dataset.id; })[0]; d.status = el.checked ? 'reviewed' : 'draft'; commit(); },
    qfield: function (el) { var q = S.queue.filter(function (x) { return x.id === el.dataset.id; })[0], f = el.dataset.f; q[f] = f === 'day' ? Number(el.value) : el.value; commit(); },
    mfield: function (el) { S.settings.model[el.dataset.f] = el.value.trim(); commit(); },
    menabled: function (el) { S.settings.model.enabled = el.checked; commit(); },
    mkey: function (el) { ui.modelKey = el.value; },
    restore: function (el) {
      var file = el.files[0]; if (!file) return;
      readFile(file).then(function (t) {
        var data = JSON.parse(t); if (!data || !Array.isArray(data.partners) || !Array.isArray(data.articles)) throw new Error('Not a workspace backup');
        if (!confirm('Replace all current local data with this backup?')) return;
        S = C.migrate(data); ui.articleId = S.articles[0] ? S.articles[0].id : null; commit('Backup restored.');
      }).catch(function (e) { toast('Restore failed: ' + e.message); render(); });
    }
  };

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]'); if (!el) return;
    if (el.dataset.act === 'overlay' && ev.target !== el) return;
    try { act[el.dataset.act](el, ev); } catch (e) { toast(e.message); render(); }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target.closest('[data-chg]'); if (!el) return;
    try { chg[el.dataset.chg](el, ev); } catch (e) { toast(e.message); render(); }
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target.closest('form[data-form]'); if (!f) return;
    ev.preventDefault();
    try { var r = forms[f.dataset.form](f, ev); if (r && r.catch) r.catch(function (e) { toast(e.message); render(); }); } catch (e) { toast(e.message); render(); }
  });
  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'psearch') { ui.search = ev.target.value; var tb = document.getElementById('prows'); if (tb) tb.innerHTML = partnerRowsHtml(); }
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && ui.modal) { ui.modal = null; render(); } });

  window.__app = { state: function () { return S; }, ui: ui };
  render();
})();
