# Generative Epistemology (Enclave)
The browser-only literature workspace maps two public research concepts across the existing bounded pediatric oncology index, distinguishes publication metadata from hypothesis statements, creates competing research questions and a review plan, and exports a traceable brief and comparable evidence snapshot. It uses transparent deterministic rules, not a trained model, and does not assess study findings or recommend patient care. No API keys, extra services, added spending, server-side query storage or experiment execution are required.

Source records are loaded from `data/oncology/latest.json` and `topics.json` at page load. All hypotheses are explicitly untested. Metadata co-occurrence and an empty search are not scientific findings; original papers, outcomes, corrections and retractions must be checked. A snapshot comparison reports records changing in the bounded index, not changes in scientific truth. Use only public research concepts, never patient information or unpublished data.

Run `node --test tests/test_epistemology.mjs` from repository root. To preview, run `python -m http.server 8000` and open `/generative-epistemology/`.
