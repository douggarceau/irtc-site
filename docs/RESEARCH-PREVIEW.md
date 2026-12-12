# Enclave public research preview

The preview lives under `research/` on `enclave-next`. The live entry point, embedded wrapper, feed snapshots, RSS and scheduled refresh remain in place. This branch adds a read-only test workflow on pushes to the development branch. It contains no deployment job.

## Local inspection

From the repository root, run the following commands with Python 3.12 and Node 22 or newer.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the research feed](http://127.0.0.1:8000/research/) or [neuro-oncology trial news](http://127.0.0.1:8000/research/?topic=brain&view=trials). Choose a diagnosis, select a channel or filter trials by registry status, phase and country. Search terms stay in the page. Topic and channel are bookmarkable. Dates are relative to the index snapshot in UTC.

```sh
python3 -m unittest discover -s tests -v
node --test tests/*.test.cjs
python3 tests/browser.py
python3 scripts/preview.py ../Enclave-Preview.html
```

The browser test uses installed Chrome or Chromium on a loopback server. The export writes a new file only. Its data, application logic, fonts and licenses are embedded. It disables network fetching, and link navigation still opens original sources. It never refreshes. The multi-file preview reads the current local snapshots on page load.

Save at least two registry entries and open **My briefing** to compare study conditions, sponsor, listed interventions, registry status, age range, enrollment, locations and dates. The table shows the three most recent saved registry updates. CSV, RIS and print use the full set of saved records currently visible to the checks. Never use the preview to determine patient eligibility.

## Audit of the existing application

| Surface | Observed behavior | Decision for the preview |
| --- | --- | --- |
| Legacy `index.html` | A static fallback and a hosted account mode share the page. The latter initializes a platform identity and database SDK, subscribes to collections, and includes membership, messages and writes. | Separate HTML, CSS and scripts. The preview never initializes that SDK or imports the legacy application. |
| Access and data | Client-side controls alone do not establish backend authorization. The repository does not include sufficient server policy, deployment or retention evidence to validate the hosted environment. | Keep member profiles, uploads, presence, messaging and public submissions unavailable. No claims of clinical, security or regulatory certification. |
| Existing refresh | The scheduler invokes four bounded retrievals per refresh. When a source fails the last successful snapshot may remain. The existing job can write to its branch. | Leave the scheduler alone. Check individual source clocks. The new check job has read-only repository permissions. |
| Age screening | A standalone match for “child” included Child-Pugh and Child-Turcotte-Pugh. | The upstream pattern now requires a separate age signal. Existing records with those scales but no independent pediatric wording in the title are held in the preview. This is a conservative heuristic. |
| Assets | The legacy page references external styles and a large inline application. | Serve the three original type families locally. Use a restrictive content policy and build text runs with DOM methods. No third-party scripts, analytics, hosted fonts or model calls. |
| Browser state | The preview stores public URLs under one local key. | No search terms, narratives or patient inputs are saved by the app. A shared browser profile can see saved links. Use Clear briefing to remove them. |

This is a repository and functional review. It does not establish the security of any deployed identity provider, backend endpoint, record-level policy, key management system or data store. Independently assess authorization, tenant isolation, data lifecycle, logging, consent, moderation and incident handling before exposing participation features.

## Scope and evidence

- `research/core.js` joins the rolling index to PubMed, registry, preprint, grant and announcement snapshots. It checks stored fields, identifiers, terminology keys, dates, obvious notices and selected registry consistency. Inputs are correlated. Matching copies do not independently verify an article, external URL availability, medical meaning, statistical validity or completeness.
- Titles from the announcement file are edited headlines. Do not treat them as verbatim quotations. Free-form summaries and generated interpretations are excluded. A registration is distinct from a trial publication. The trial channel includes both. Registry-only filters narrow it to matching registrations. Older registrations without dated index events are outside this feed.
- Facility listings combine the center directory, trial sites and grant recipients. A normalized name, city and country reduce duplicates. This count is not a census. The directory operates separately from the research filters.
- The preview checks data on load. An unavailable or mismatched snapshot hides affected records. An old but consistent snapshot displays a warning after 24 hours. Search and exports use the visible subset. The existing RSS feeds are generated independently of the preview.
- `research/history.json` is a public chronological array. A record starts with version 1, a canonical URL, ISO date, action `hold` and a public reason. Append a sequential version with `corrected` or `reinstated`, a reason and an HTTPS evidence link to resolve a hold. Preserve earlier events. The history cannot override a failing source check. Keep submissions, credentials and identifying details out of this file.
- To review changes across snapshots, run `node scripts/review.cjs /path/to/existing-audit-directory` outside the served checkout. This appends checksummed JSON lines, reports added, changed and unavailable records, and invalidates earlier assessments on changed or missing entries. Compare against the same journal on subsequent runs. Missing records can reflect ordinary changes in search windows. The hash chain detects accidental edits but does not authenticate its writer or protect against truncation.
- `evaluate()` accepts a field assertion and three injected reviewer adapters. It binds results to a record version, rejects mismatched fields and limits calls. There are no live model integrations. Test doubles exercise timeouts, disputes and stale answers. Agreement can only advance the assertion to human review. General medical claims, professional challenges, automatic publication and daily external retraction surveillance remain disabled.

The current implementation covers part of the [public architecture](PUBLIC-ARCHITECTURE.md). The remaining work includes provider evaluation, source-document retrieval, claim-level citations, independent statistical and terminology verification, external correction monitoring and an independently assessed professional review process.

## Type and sources

The palette uses the existing navy backgrounds, pale blue highlights and cream type. The unmodified [Playfair Display](https://github.com/google/fonts/tree/main/ofl/playfairdisplay), [PT Serif](https://github.com/google/fonts/tree/main/ofl/ptserif) and [Libre Franklin](https://github.com/google/fonts/tree/main/ofl/librefranklin) files are distributed with their respective OFL notices in `research/fonts/`.
