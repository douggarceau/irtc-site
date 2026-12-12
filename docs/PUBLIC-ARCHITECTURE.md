# Enclave — public application modernization

Status: proposed architecture; existing functionality must be audited before claims of implementation. Preserve main and existing feeds during migration.

## Scope
All pediatric oncology, including hematologic malignancies, CNS and other solid tumors, survivorship and supportive care. Independent AI-generated research information, not physician-operated, clinically validated, or institutional endorsement. No patient records or identifiable clinical data. No patient-specific treatment recommendations.

## Public roadmap
- Unified research radar: PubMed, trials, preprints, grants, regulators, conferences, global institutions; source timestamps, deduplication, corrections and retractions. Disease, molecular target, investigator and institution filters.
- Evidence explorer: study design, cohorts, endpoints, limitations, contradictions, negative results, drug development and repurposing, funding, timelines, translation, researcher directory and opt-in collaboration.
- Research assistant: cited deep research, persistent workspaces, PDF/print, document and spreadsheet exports, citation exports, opt-in email briefings and alerts.
- Eight-layer review: primary source claim verification, independent model review, adversarial review, deterministic numerical checks, terminology validation, fail-closed publication gate, daily retrospective audit, open professional challenges. Public correction history and measured quality dashboard; model agreement is not proof.
- Verified professional discussion and AI collaboration only after authentication, moderation and authorization audit. Challenges linked to claims, evidence and version history; urgent safety flags suppress distribution pending review. No patient data.
- Research methods: knowledge graphs, gap and blind-spot detection, consensus and intellectual lineage, cross-disciplinary search, reproducibility, historical evidence replay, timestamped predictions, computational pathway simulations, experiment design and persistent research projects. Label hypotheses as unvalidated; no claims of experimental or clinical efficacy without evidence.
- Controlled agent evolution: model adapters, versioned agents, independent evaluations, sandboxed experiments, regression tests, fixed budgets, rollback and release gates. No autonomous changes to security or publication policies. Publish actual metrics, not simulated activity.

## Security and migration
Existing member and messaging code is not presumed secure. Audit authentication, server-side access, RLS, storage, secrets, dependency and workflow permissions, prompt injection, logging and data retention. Disable unaudited interactive capabilities in new deployment. Keep confidential services, specifications and data out of this public repository; no private endpoints or secrets in static assets. Use explicit authorization for any publication from restricted environments. Preserve existing production until staging acceptance.

## Acceptance gates
1. Inventory feeds and deployment workflows; baseline tests.
2. Public-only staging with clear disclosure and provenance; verify feeds and accessibility.
3. Claim-level review and correction workflow with adversarial test fixtures.
4. Independent security review before enabling accounts or collaboration.
5. Benchmark research and agent upgrades on held-out cases; cost limits and rollback tested.

No production deployment is authorized by this document alone.
