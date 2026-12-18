# Essay Distribution Workspace (local-first MVP)

A reusable, local browser app for planning the distribution of an essay: intake → partner list → evidence-backed
scoring → ranked shortlist → human-reviewed drafts → 7-day plan → manual measurement. Built for the
"Data Centers Done Right" challenge (goal: 1,000,000 article views in 7 days), reusable for later essays.

**It never contacts anyone.** There is no send, publish, schedule, account-connection or deploy code in this repo.

## Run

No install, no build, no dependencies.

- Open `index.html` in a browser (double-click), **or**
- serve the folder and open http://localhost:8000 (recommended if you use the model adapter):

      python3 -m http.server 8000

Data lives in that browser's `localStorage` (schema v1). Use **Adapters & data → Download JSON backup** to move or save it.

## Tests

    node --test tests/core.test.js   # 17 core-logic tests, zero dependencies (Node 18+)
    node tests-ui/ui.smoke.js           # optional 21-check browser run; needs Playwright + Chrome already installed

Core tests cover CSV parsing (quoted fields), import validation and handle deduplication, source-tag merging,
ranking with missing scores, selection, template drafts, queue, exports, persistence/migration, measurement,
history/baseline, discovery mapping and model-proposal sanitising. The UI smoke test mocks every external call.

## Five-minute demo

1. **Workspace → Load synthetic demo data.** Adds the challenge brief (badged *demo input — not the essay*) and six
   fictional partners from `demo/synthetic-partners.csv`. The import report shows one merged duplicate, one rejected
   handle and one unreadable follower count. Nothing is ranked yet: no scores are invented.
2. **Paste the real essay**: *Edit / replace text* (untick "demo/brief input"), or *+ Add article* with paste / `.txt` / `.md`.
3. **All partners**: search, edit inline, quick-add, import your own CSV (`name, x handle, follower count, profile url`).
4. **Open** a partner → add an evidence URL, date and note → set Fit (required) and any other scores you can support.
   Unknown stays unknown.
5. **Workspace**: the right column ranks scored partners. *Nominate top half*, adjust the checkboxes.
6. **Prepare drafts for selected** → edit the outreach draft and quote-post ideas, tick *Mark reviewed*.
7. **Plan 7-day queue from selected** → edit day / channel / asset / status. Export CSV or JSON.
8. **Measurement**: record a day's article views, and post impressions / clicks separately. Progress is actuals vs goal.
9. **History & baseline**: enter past articles and who engaged → repeat engagers and a baseline (with n).
10. **Discover**: search Hacker News or Bluesky profiles, *Verify & add* a lead, or use the one-click queries.
11. Click **Syndication across platforms** and **Generate 5 short-form videos** — each only shows its pop-up.

## How ranking works

Each score is 0, 1, 2 or **unknown**, entered by a human per article. Weights: fit 3, engagement 2, reach 1, access 1.

    score    = Σ(weight × score) ÷ Σ(weight)   over KNOWN scores only
    coverage = Σ(weight of known scores) ÷ 7

Fit is required to rank. Unknown is not zero: it is left out of the average and lowers coverage. Ties break on coverage,
then name. The score orders a shortlist; it is **not** a prediction of reach or views. Follower counts are dated
snapshots of an account and never feed the score automatically.

## What is real, optional, and stubbed

| Area | State |
|---|---|
| Article intake, partner list, CSV import, evidence, scores, ranking, selection, drafts, queue, exports, measurement, history, backup | Working, local |
| Discovery: Hacker News (Algolia) + Bluesky profile search | Working, read-only, no account. Leads carry source URL + retrieval date; nothing is added until you verify it |
| Discovery on X | No public no-account API → one-click search links + manual entry |
| Model adapter | Opt-in. Any OpenAI-compatible endpoint you already run (e.g. local Ollama / LM Studio). Unconfigured by default → editable templates. **Only tested against a mocked endpoint.** |
| Live X engagement / article analytics | Unconfigured; manual entry is the path |
| Syndication (LinkedIn, Instagram, Truth Social) | Pop-up only |
| 5 short-form videos | Pop-up only |

Model guardrails: a proposed score is kept only if it is 0–2 **and** cites an evidence URL you already recorded;
anything else stays unknown, uncited URLs are discarded, and every item needs your explicit acceptance. The API key
field is held in memory only and never saved.

## Limitations

- Single browser, single user; no sync. Clearing site data erases it — keep a JSON backup.
- Hacker News / Bluesky leads are a proxy for "who talks about this publicly", not for X reach. X handles are never inferred.
- Templates deliberately contain `[PLACEHOLDERS]` instead of essay claims; the essay's contents are not known to this repo.
- Daily metric entries are per-day counts, not running totals.
- A browser served from `file://` may be blocked from calling a local model server; use the `http.server` route.
  Ollama needs `OLLAMA_ORIGINS` to allow the page's origin.
- No automated accessibility audit was run.

## Privacy

The repo is public. `demo/synthetic-partners.csv` is fictional. Your real mutuals list is imported in the browser and
stays in `localStorage`; `.gitignore` excludes `private/`, `*.private.csv`, backups and exports. Do not commit them.

## Files

`index.html` · `styles.css` · `core.js` (all logic, DOM-free, shared by browser and tests) · `app.js` (UI) ·
`demo/` · `tests/` · `tests-ui/`
