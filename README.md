# Enclave

[Open the all-cancer news feed](https://douggarceau.github.io/irtc-site/) or [follow pediatric neuro-oncology trials](https://douggarceau.github.io/irtc-site/?topic=brain&view=trials).

Enclave demonstrates an investigator workspace with a hypothetical pediatric neuro-oncology example. The public news, research, grants and registry records link to real sources. The AT/RT pipeline and priorities remain specific to that example.

## Using the site

* Open a cancer group using its arrow, then choose a diagnosis inside the group. Topics overlap. The first group covers brain and central nervous system tumors.
* Combine a topic with a news channel. Bookmark the URL to retain both choices. The date window and text search apply to the current visit.
* [RSS for all topics](feeds/all.xml), [brain and CNS](feeds/brain.xml), [trial news](feeds/trials.xml) and [neuro-oncology trial news](feeds/brain-trials.xml) contain up to 60 items each. Every diagnosis has its own feed. An empty feed has no eligible indexed records for that period.
* Use the facilities panel to search by name, city, country or source. A trial or grant listing does not establish whether a site provides treatment or is recruiting. Partner lists include shared care, labs and specialty programs. Alternative names may still appear separately.

## Maintaining the index

The GitHub Actions workflow runs at 04:17, 10:17, 16:17 and 22:17 UTC, on relevant pushes and on manual dispatch. Run `python scripts/refresh.py` from the project root with Python 3.12 and network access. The public dashboard uses the generated JSON under `data/oncology/`. Run `python scripts/publish.py` to rebuild only the index and RSS from local files. To preview, run `python -m http.server 8000`.

* PubMed, Europe PMC preprints and NIH RePORTER are screened for a pediatric cancer focus. Source queries are bounded. Dates refer to the original records. Preprints may change.
* ClinicalTrials.gov studies must have only the CHILD age group and a maximum age below 18. Pediatric protocols with older participants may be missed. Changes to recruitment status require two different dated snapshots. A registry edit alone may be administrative.
* The dated news index covers up to 365 days. Retrieval windows and limits vary by source. If a source fails, the workflow preserves its last valid snapshot and reports the failure. Check individual timestamps under **Sources and dates**.
* Add verified announcements to `data/oncology/news.json` with date, kind, title, source, URL, summary and topic IDs including parent topics. Add documented centers to `data/oncology/centers.json`. Preserve existing records. Every listing needs a public source. Taxonomy and screening rules live in `scripts/oncology.py`.
* Run `python -m unittest discover -s tests` for offline validation of source rules and RSS. Run after refreshing if the data are more than a year old.

## Newsletter

Subscribers choose cancer types, kinds of research and daily or weekly delivery. Each issue lists only newly indexed matching records with their original links, plus one featured study selected by level of evidence. `scripts/newsletter.py` builds the public digest in the refresh workflow. The subscription and delivery service is in `newsletter/`. See [newsletter/README.md](newsletter/README.md).
