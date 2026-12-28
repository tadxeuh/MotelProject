# SheetProjMotel · Master Roadmap

**Status:** PO-approved owner-only MVP scope, 28/12/2026; release gates still pending  
**Reviewed repository baseline:** 3a7c8cc9ad70e933fb61042ac2deae6c922ff09b

## Product outcome
Mobile-first system for one boarding-house property: 50 regular rooms plus one waiting-room position. Manage room/lease lifecycle, readings, BILLING, collections, receivables, deposits, checkout and safe migration from Google Sheets.

Non-negotiables: financial correctness, data integrity/traceability, authorization/privacy, operational reliability/recoverability and maintainability.

## Milestones
| MT | Outcome | Dependency / status |
|---|---|---|
| MT-00 | Product and architecture | Design reviewed |
| MT-01 | Web foundation/dashboard | Merged demo; live financial dashboard required |
| MT-02 | Move-in/lease | Merged |
| MT-03 | Single-room BILLING and collection | PR #4 merged |
| MT-04 | Meter route, provisional water, reconciliation, basic meter replacement | PR #7 ac3dcab, CI pass; review/merge pending |
| MT-05 | Group billing/private sharing | PR #9 6a306e9, CI pass; review/merge pending |
| MT-06 | Checkout/deposit settlement/handover | PR #12 5203a75, CI pass; review/merge pending |
| MT-07 | Tenant portal/vacancy/waitlist | Post-MVP (PO approved 28/12) |
| MT-08 | Messaging/payment automation | Post-MVP (PO approved 28/12); provider/budget approval needed |
| MT-09 | Sheet migration/reconciliation/cutover | Prepare early; cutover after relevant core flows and recovery gates |

PO approved owner-only initial operation on 28/12: MT-07/08 are post-MVP; MT-09 no longer depends on MT-07 for initial release. Integration, independent review, PO acceptance and go-live remain separate gates.

## Production stages
A. Complete core operations: integrate MT-04/05/06 + OPS-01 (PR #10 0a2a255, CI pass); resolve findings; add live Dashboard and collection of remaining debt after checkout.
B. Production readiness: hosting/domain/cost approval, production Auth/RLS/Storage, secrets, monitoring, backup/restore, incident handling and owner runbook.
C. Migration/cutover: sanitized dry runs, mapping, reconciliation room-by-room/lease-by-lease, rollback and explicit PO approval.
D. Customer experience: MT-07 when tenant self-service is required.
E. Automation: MT-08 after recipients, invoice states, payment verification, provider, budget and retry behavior are approved.

## Go-live gates
- Core end-to-end flow passes with representative synthetic data.
- No open Critical/High findings involving money, authorization, data loss or recovery.
- Owner accepts billing, payment, deposit and checkout results.
- Production access policies tested with separate owner/tenant accounts as applicable.
- Backup and restore tested in isolation.
- Migration dry-run reconciles relevant balances/history.
- Rollback and Sheet fallback documented.
- Hosting, cost, retention and operational ownership approved.
- Explicit PO go-live approval.

GitHub merge is not production release. Deployment is not data cutover.

## Scope principles
Initial owner-operated scope uses manual private sharing (PO approved 28/12). MT-07/08 follow initial go-live. MT-09 preparation can run early; cutover is gated. Basic meter replacement needed for T33 is in MT-04; broader METER-04/05 remains post-MVP pending approval. Do not add persistent offline sync, multi-property SaaS or unapproved integrations.
