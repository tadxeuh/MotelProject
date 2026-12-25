# SheetProjMotel · Implementation Baseline

**Verified ref:** main at 3c8f72c3e5de608b738c0e7abc7268aaa12f61ea.  
**Method:** GitHub tree, file contents, branch commit metadata, migrations and tests inspection. This is a repository snapshot, not proof of production deployment or a fresh full test run.

## Delivery state
- MT-01: PR #1 merged at 087b6f0 per log.md.
- MT-02: PR #3 merged at 51704ab per log.md.
- MT-03: PR #4 merged at 3c8f72c3e5de608b738c0e7abc7268aaa12f61ea.
- MT-04: full route/reconciliation not verified as implemented.
- MT-05–09: not verified as delivered.

## Repository evidence
- React/Vite app under src/.
- Billing, dashboard and leases features under src/features/.
- Eight Supabase migration files through 20261201000800_finance_commands.sql.
- SQL tests for billing, leases and local integration.
- Playwright E2E for billing, dashboard and move-in.
- package.json defines build/typecheck, Vitest, Playwright, DB and integration scripts.

## MT-03 elements relevant to MT-04
Existing schema/functions include meters, periods, readings, command_keys, audit_events, reading_baseline, base_charges, charges, save_reading, get_billing_context, issue_invoice, get_room_overview and room_billing_work. BillingRoom.tsx calls save_reading separately for electricity and water. Existing version/idempotency mechanisms should be inspected and reused where safe.

## Discovery discrepancies (must re-verify before design)
1. database.md describes estimated_qty, settled_qty and basis; initial readings migration does not define all of them. Check all later migrations and actual schema.
2. source permits estimate in initial schema, while inspected base_charges selects source='actual'. Trace all later functions and invoice logic before proposing provisional billing.
3. reading_baseline selects the meter active at now() and anchors against a prior issued period. Assess historical periods and meter replacement.
4. Dedicated replacement/correction RPCs were not found in inspected migrations. Verify all migrations and callers.
5. log.md on reviewed baseline described MT-03 as awaiting review, although PR #4 is merged. Governance update corrects the handoff.

These are discovery findings, not authorization to change schema.

## Evidence boundary
This review inspected test files and scripts but did not execute the full suite. Delivery must run the local Quality Gate and verify GitHub Actions on the exact submitted SHA.

## Production status
No production deployment, domain, production database, backup/restore drill or data cutover is certified here.
