# Public evaluation · version 3

[Sampling run](https://github.com/douggarceau/irtc-site/actions/runs/49042401356) · [Immutable input revision](https://github.com/douggarceau/irtc-site/commit/b9cf7b41bf069df135489676e67e3051065be2c8) · [Scoring output](../research/evaluation.json)

## Reproduction

Use Python 3.12, Node 24 and Chromium. Run the usual release and browser checks plus these commands.

```sh
python3 scripts/evaluate.py --check
python3 scripts/evaluate.py
python3 scripts/proposal.py
```

The scorer checks the two SHA-256 locks before opening the samples. CI reproduces all deterministic metrics. Timing varies across runs. Preserve v1 at the pinned commit even if a future version changes sampling. A public lock protects against accidental changes. It cannot conceal labels from a developer or guarantee blindness.

## Sampling and interpretation

The 360 real PubMed entries were drawn from 2016–2023 with identifiers from the previous production sample and its earlier title checks excluded. Each of nine strata contributes 40 unique identifiers. The strata are pediatric, adult-indexed without child indexing, mixed-age, benign, childhood survivorship, preclinical, retraction, correction and ambiguous terminology. Queries, exclusions and fixed split seed are in [freeze.py](../scripts/freeze.py). Labels are provisional proxies from targeted searches. Missing child indexing does not prove an adult-only population. A benign title may still be relevant in another context. Notices can be legitimate objects of research even when a feed excludes them.

The task is binary screening from a title and linked notices. The classifier never receives the sampling stratum or reference label. This differs from a full abstract review. It is an independent sample, without professional adjudication. The 44 authored checks and 48 earlier titles remain development diagnostics only.

| Split | Total | TP | FP | TN | FN | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Development | 72 | 23 | 0 | 40 | 9 | 71.9% | 83.6% |
| Validation | 72 | 28 | 0 | 40 | 4 | 87.5% | 93.3% |
| Held out | 216 | 76 | 0 | 120 | 20 | 79.2% | 88.4% |

Held-out precision was 100% (95% Wilson interval 95.2–100), recall 79.2% (70.0–86.1), specificity 100% (96.9–100), false-positive rate 0% (0–3.1) and false-negative rate 20.8% (13.9–30.0). The screen missed 11 pediatric titles and nine mixed-age titles. No claim of general scientific accuracy follows. The balanced strata, visible notices, provisional labels, limited queries and common terminology materially affect these estimates.

The distinct 100 logic challenges use fabricated identifiers and arithmetic only. Sixty held-out probes tested registry conflicts, numbers, causal overreach, misleading text and citation identity. All 60 decisions matched the fixture rules. Twelve citation probes matched and zero of 25 accepted cases was unsupported by its constructed fields. Those measurements do not estimate real scientific citation accuracy. There are no probabilistic outputs for calibration or billed model costs per verified claim. Median title-screen runtime was about 20 microseconds on the original machine. It excludes retrieval, queueing, professional review and model latency.

## Controlled change

The first development-only failure analyzer emits one fixed code template and tests into a temporary directory. Execution uses an isolated Python subprocess with a time limit. This is not a security sandbox for arbitrary code. Only literal phrases selected from an allowlist enter code. Untrusted titles remain data. The [review submission](review-proposal.json) would route six development misses and two validation misses to human review. It has no release authority. The held-out split is excluded from this experiment. Independent review remains pending. Restore the last approved version by discarding the candidate. Any change to admission policy requires a separate reviewed commit and fresh independent testing.

## Aggregate review protocol

The new [inquiry worker](../scripts/inquiry.cjs) uses three server-side adapters and eleven bounded tasks. Its permitted input consists of a reviewed public aggregate packet. It cannot fetch arbitrary documents, send email, operate on files requested by a model, approve claims, run biological procedures or publish. Its directory, model set, input digest and resource limits must match. The pilot ledger reserves each call before sending and records timing, usage and verdicts. An interrupted reservation blocks automatic replay. The STOP file prevents further dispatch. Output is a bounded set of source IDs, verdicts, limitations and requests for evidence.

Independent and adversarial tasks cannot see other responses. Report and quality tasks receive only validated structured assessments. Explicit disagreement or inadequate evidence goes to review. Unanimity confers no publishing authority. The literature and extraction roles are limited to supplied fields. External retrieval and full-text extraction require separate verification. Role names do not denote eleven independently deployed services. Automated tests inject responses. No provider execution or charges are assumed. A rate or model change requires reviewing the versioned model configuration, reservations and approval digest before dispatch.

## Reference catalogue

[Source records](../research/references.json) give each website, availability of updates and coverage limits. The [HTTP inspection](../research/catalogue.json) found 11 HTML pages across 13 requests. The FDA returned a redirect and ASCO denied the request. Neither was followed automatically. The NCI pediatric index yielded 47 linked PDQ references. Individual summaries have not all been fetched. These are discovery links outside the news pipeline and are not indexed as approved findings. The runner also checks references when the dated recheck trigger changes. Review artifacts manually before updating the catalogue.

| Source | Access and reuse boundary | Update basis |
| --- | --- | --- |
| WHO ICTRP | Portal and export terms. No bulk ingestion. Check use restrictions on the linked WHO page. | Registry dependent |
| EMA CTIS | Public portal and trial map. No assumed bulk license. | Sponsor and regulator updates |
| SIOP Europe | Public network directory only. No assumption of treatment services. | Unknown |
| NCI PDQ | Links from pediatric index only. No copied summaries or images. | Editorial revisions |
| FDA | Direct reader link only. Runner received HTTP 302. | Decisions |
| Stanford | Department link. No research text copied. | Unknown |
| UKRI | Gateway links. Check licences for each dataset before reuse. | Monthly and annual |
| ASCO | Meeting index only. Respect access and embargoes. Runner received HTTP 403. | Meeting cycle |
| St. Jude | Public release index only. Institutional statements require review. | Events |

Four provider pages document pediatric care at the program level. A human-readable link and original service description were checked separately from registry membership. The automated HTML check does not validate referrals, current capacity, clinical quality or each location. Keep the provider-page filter separate from the wider directory.

### Review disposition

An independent AI code review reproduced the first proposal and blocked promotion. The mixed-age search already selected the trigger phrase. All eight additional flags came from that stratum, and one validation item was correspondence. This is a circular evaluation for that trigger. The first result is preserved for audit. [Revision two](review-proposal-v2.json) adds exclusions for correspondence, non-oncology titles, word fragments and corrections. The tests now check the identifiers sent to each child process and the release files before and after. Six additional development records and one validation record were flagged. This remains a manual-review experiment. Neither version is authorized for rollout. A new, independently labeled stream sampled without the trigger is necessary. No candidate was evaluated on the test split.
