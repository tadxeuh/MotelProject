# SheetProjMotel · Master Roadmap

**Status:** PM proposal for Product Owner approval  
**Reviewed repository baseline:** 3c8f72c3e5de608b738c0e7abc7268aaa12f61ea

## Product outcome
Mobile-first system for one boarding-house property: 50 regular rooms plus one waiting-room position. Manage room/lease lifecycle, readings, BILLING, collections, receivables, deposits, checkout and safe migration from Google Sheets.

Non-negotiables: financial correctness, data integrity/traceability, authorization/privacy, operational reliability/recoverability and maintainability.

## Milestones
| MT | Outcome | Dependency / status |
|---|---|---|
| MT-00 | Product and architecture | Design reviewed |
| MT-01 | Web foundation/dashboard | Merged |
| MT-02 | Move-in/lease | Merged |
| MT-03 | Single-room BILLING and collection | PR #4 merged |
| MT-04 | Meter route, provisional water, reconciliation, basic meter replacement | Next planning task |
| MT-05 | Group billing/private sharing | After MT-04 contracts |
| MT-06 | Checkout/deposit settlement/handover | MT-03 + MT-04 |
| MT-07 | Tenant portal/vacancy/waitlist | Optional for initial owner-operated go-live; depends on approved customer model |
| MT-08 | Messaging/payment automation | After MT-05/07 and provider/budget approval |
| MT-09 | Sheet migration/reconciliation/cutover | Prepare early; cutover after relevant core flows and recovery gates |

These dependency changes are PM recommendations. Preserve current log.md mappings until PO approval.

## Production stages
A. Complete core operations: MT-04, MT-05, MT-06.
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
Manual private sharing can support initial owner-operated operation if PO accepts. MT-07 is not automatically day-one mandatory. MT-08 is not mandatory while safe manual procedures suffice. MT-09 preparation can run early; cutover is gated. Basic meter replacement needed for T33 is in MT-04; broader METER-04/05 remains post-MVP pending approval. Do not add persistent offline sync, multi-property SaaS or unapproved integrations.
