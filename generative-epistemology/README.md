# Generative Epistemology (Enclave)
The browser-only literature workspace maps two public research concepts across the existing bounded pediatric oncology index, distinguishes publication metadata from hypothesis statements, creates competing research questions and a review plan, and exports a traceable brief and comparable evidence snapshot. It uses transparent deterministic rules, not a trained model, and does not assess study findings or recommend patient care. No API keys, extra services, added spending, server-side query storage or experiment execution are required.

Source records are loaded from `data/oncology/latest.json` and `topics.json` at page load. All hypotheses are explicitly untested. Metadata co-occurrence and an empty search are not scientific findings; original papers, outcomes, corrections and retractions must be checked. A snapshot comparison reports records changing in the bounded index, not changes in scientific truth. Use only public research concepts, never patient information or unpublished data.

Run `node --test tests/test_epistemology.mjs tests/test_search.mjs` from repository root. To preview, run `python -m http.server 8000` and open `/generative-epistemology/`.

Search uses the shared search.mjs aliases with whole words in the evidence map. The main feed still supports prefix search. Subject headings on the cross-disease workshop (PMID 41680284) come from its published text. The original source fields stay unchanged in the JSON feed.

The evidence map supplements the rolling feed with dated public references in references.mjs. Review them for corrections, withdrawals, dates and identifier changes when refreshing the list. Trial references link out for status and do not imply eligibility or posted results. A change in reference coverage is not an outcome change.
