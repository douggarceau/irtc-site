# Enclave | Pediatric oncology research preview

This is the development branch. The [research interface](research/index.html) presents public records with neuro-oncology first. The root entry forwards only topic and channel parameters. The working production site remains on its existing branch. No deployment is part of these checks.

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

The candidate input files and retrieval evidence are audit material. Distribution tools consume the screened projection in `data/oncology/latest.json`. The 71 RSS files use the same rows. The development preview does not enable accounts, uploads or messaging.

- [Implementation, controls and reproducible checks](docs/RESEARCH-PREVIEW.md)
- [Public feature inventory and remaining work](docs/STATUS.md)
- [Benchmark results, controls and source limits](docs/EVALUATION.md)
- [Original public requirements](docs/PUBLIC-ARCHITECTURE.md)
