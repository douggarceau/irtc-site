# Enclave | Pediatric oncology

This is the development branch. The [research interface](research/index.html) presents public records with neuro-oncology first. Its root entry forwards only topic and channel parameters. The [public website](https://douggarceau.com/enclave/) serves a screened static release directly under the Enclave path.

Enclave is an independent AI-assisted project. It has no physician oversight or clinical validation. This snapshot uses rules and structured public records. No live model reviews are included. Use the linked original sources for scientific interpretation. Do not enter patient information.

## Review the build

Use Python 3.12 and Node 24. The browser test also needs Chrome or Chromium.

```sh
python3 scripts/evaluate.py --check
python3 scripts/publish.py --check
python3 -m unittest discover -s tests
node --test tests/*.test.cjs
python3 tests/browser.py
python3 scripts/preview.py ../Enclave-Preview.html
```

The last command creates an offline inspection copy at a new path. To navigate the local multi-file version, run `python3 -m http.server 8000 --bind 127.0.0.1` from the repository root and open [the preview](http://127.0.0.1:8000/research/) or [brain and CNS trials](http://127.0.0.1:8000/research/?topic=brain&view=trials).

## Evidence and release

Use `python3 scripts/public_site.py public/enclave` with a new output directory to build the public package. This verifies the screened projection and all feeds. Only the generated directory belongs at the public route. The source refresh and site release are separate operations.

For acceptance testing, serve `public` on loopback port 8132 and run `node tests/public-site.mjs` with Chrome installed. Run `python3 tests/site_links.py` to sample external sources. After deployment, append `--live` to each test command to exercise the HTTPS site and compare published bytes. The read-only website workflow runs the live tests on pushes updating `research/live-check.json` with `[live-check]` in the commit message.

To roll back a release, revert the specific website release commit on the current website branch. Preserve unrelated changes, resolve any overlaps, and check the published route and homepage after the Pages deployment succeeds.

The candidate input files and retrieval evidence are audit material. Distribution tools consume the screened projection in `data/oncology/latest.json`. The 71 RSS files use the same rows. The development preview does not enable accounts, uploads or messaging.

- [Implementation, controls and reproducible checks](docs/RESEARCH-PREVIEW.md)
- [Public feature inventory and remaining work](docs/STATUS.md)
- [Benchmark results, controls and source limits](docs/EVALUATION.md)
- [Original public requirements](docs/PUBLIC-ARCHITECTURE.md)
