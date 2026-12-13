# Enclave public requirements and completion matrix

Version 3.0 · December 12, 2026 · Development assessment

See the [locked evaluation, source limits and bounded role protocol](EVALUATION.md). The [original public architecture](PUBLIC-ARCHITECTURE.md) records direction. This file records implemented scope. Review the [evidence contract](RESEARCH-PREVIEW.md), tests and revision history before using a feature. “Tested” covers the stated development behavior only. “Partial” means usable work exists with unresolved requirements. “Offline” means no live service has been established.

| ID | Capability | State | Verification and remaining work |
| --- | --- | --- | --- |
| P01 | Public application and migration | Tested | Independent development entry and test workflow. Production unchanged. No deployment approval. |
| P02 | Disease coverage and navigation | Tested | Brain and CNS first, nested topics, bookmarks, search and multiple filters. Automated Chrome checks at four widths. Taxonomy is a maintained selection. |
| P03 | Pediatric and related populations | Partial | Separate pediatric focus, mixed ages, AYA, survivorship and preclinical labels. Cases and a separate 360-record provisional sample tested. Clinical adjudication and broader recall measurement pending. |
| P04 | Public research discovery | Partial | PubMed, Europe PMC, ClinicalTrials.gov, NIH RePORTER and selected announcements. International and non-English queries are bounded. Separate reference library with 47 NCI links and nine source directories. Automated ingestion of these references remains open. |
| P05 | Trial views and comparisons | Tested | Registry status, phase, eligibility range, site counts, saved comparison and source links. Eligibility and local availability require source confirmation. |
| P06 | Developments and professional news | Partial | Selected regulatory, industry, institutional, meetings, care team and caregiver material. Dedicated appointments and comprehensive regulatory coverage remain open. |
| P07 | Facilities and programs | Partial | Source-linked institution categories, grant recipients, individual trial locations, city and country normalization, program and network references. Four program descriptions checked against provider pages. Broader direct confirmation, stable identifiers and geographic coverage remain open. |
| P08 | Researcher directory | Partial | Searchable author names from indexed records. No verification of credentials or unique investigator identities. |
| P09 | Personalized briefings | Partial | Saved records, followed feed and latest-day filtering stay in the browser. Hosted delivery and alerts remain offline. |
| P10 | Exports | Tested | CSV, RIS, email draft, print and browser PDF path use screened saved records. No external delivery or dedicated PDF renderer. |
| P11 | Conversation and professional exchange | Offline | No live research assistant, patient-specific advice, upload, membership or messaging service in this preview. Independent backend review remains required. |
| V01 | Primary evidence | Partial | Direct retrieval, source hashes, notice links, registry and citation checks, one bound numeric example. General claim extraction, full-text validation and study limitations remain open. |
| V02 | Independent review | Offline | Three HTTP adapters and a bounded eleven-role aggregate review protocol. Tests use injected responses. No hosted validation. |
| V03 | Adversarial review | Offline | Separate role, input boundary, dispute and malformed-response tests. No live scientific critique. |
| V04 | Numeric and statistical checks | Partial | One anchored ratio and registry counts. No systematic inference, confidence interval or study-design audits. |
| V05 | Terminology | Partial | MeSH identifiers, twelve NLM reference terms and rule-based taxonomy. No semantic validation of all diagnoses, drugs and synonyms. |
| V06 | Distribution gate | Tested | Per-record checks, holds, history, consistent index and 71 feeds. Previously downloaded copies cannot be revoked. Future channels must consume the same projection. |
| V07 | Retrospective checks | Partial | Workflow compares a fresh retrieval to the committed snapshot. Reports differences, missing records and notice changes. Monitoring is separate from publication. No automatic promotion or adjudication. |
| V08 | Challenges and corrections | Partial | Field-bound downloadable challenge form and versioned history checks. Authenticated submission, triage, discussion and public resolution remain offline. |
| A01 | Agent jobs and state | Partial | Reproducible task IDs, SQLite reservations, local task history, invalidation and retry tests. Single-installation scope. No persistent hosted worker. |
| A02 | Spend and performance | Partial | Call ceilings, pre-dispatch reservations, timeout, suspension and outcome metrics. Real costs, provider-side quotas and quality monitoring unverified. |
| A03 | Controlled upgrades | Partial | Version-bound review, branch checks, manual rollback procedure. One template-based triage proposal evaluated in isolation. AI review blocked promotion due to circular sampling. Model validation, independent approval and rollout remain open. |
| A04 | Research methods | Planned | Knowledge graph, replication history, consensus, lineage, cross-disciplinary analysis, hypothesis tracking, evidence replay and prediction require further validation. |
| S01 | Application safety | Partial | Static surface, CSP, fixed retrieval and adapter origins, typed fields, safe DOM rendering and CSV escaping. No independent penetration test or approval for collaboration. |

## Engineering assessment

These grades are an internal review of the development build. They do not represent external scientific certification.

| Discipline | Grade | Basis |
| --- | --- | --- |
| Interface and accessibility | B+ | Responsive checks and consistent typography. Assistive technology and user acceptance remain open. |
| Ingestion and provenance | B | Real source comparisons, evidence hashes and explicit gaps. Limited windows and coverage. |
| Scientific verification | C+ | Reproducible screening and narrow numeric validation. No independent outcome review. |
| Release engineering | B+ | Deterministic tests across channels. No signed release or tested production migration. |
| AI operations | C | Implemented transport and local state. No live reviewer validation. |
| Security assurance | C+ | Reduced public surface and bounded data. No independent backend audit. |

Next priorities are independent labeling on new records, broader source and claim verification, controlled provider evaluation and security review before any hosted collaboration.
