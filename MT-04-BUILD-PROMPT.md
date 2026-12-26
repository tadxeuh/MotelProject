# MT-04 · Build prompt, PM reviewed

## Authorization and baseline

Product Owner authorized the six policies PO-MT04-01–06 and three acceptance cases in Section 18 of `MT-04-IMPLEMENTATION-PLAN.md` on 26/12/2026, and requested build in the current session after PM review. Work on a new `feat/mt-04-*` branch from verified `main` at `3a7c8cc9ad70e933fb61042ac2deae6c922ff09b`. The planning branch/PR #6 is documentation only. Do not merge or deploy production as part of this build. Confirm clean tree, `log.md`, `node tools/brief.mjs MT-04 --resume`, and implementation skill before edits.

## Outcome and scope

Implement the 50-room mobile reading route (waiting room excluded), independent electricity/water reading, skip/revisit and safe retry; provisional water calculation and explicit issue; later actual reconciliation across effective issued estimates; basic atomic meter replacement; historical baseline and review gates. Reuse MT-03 invoices, payments, audit and permissions. No tenant portal, group issue, offline persistence, automatic refund, production migration or external messaging.

## Mandatory technical gate before code

Trace all migrations, RPC callers and tests. Prove with local SQL/schema inspection: effective issued invoice line selection, historical meter/anchor lookup, one-settlement invariant, lock order, estimate basis and snapshot, zero-delta representation, post-settlement invoice revision block, negative-total and changed-rate review paths. Compare exact code with plan Sections 15–18 and record any discrepancy before coding. If a financial invariant cannot be enforced or requires a new PO policy, stop that slice and report; continue independent safe slices.

## Implementation sequence

1. Add additive migration for estimate metadata, meter segment and historical anchor resolution, atomic replacement command, and protected reconciliation state. Keep issued snapshots immutable. Server RPCs enforce owner authorization, command-key idempotency, draft version, time validity and stable lock order. Never subtract across meters.
2. Extend charge projection and issue/revision paths: estimate line snapshots only when owner confirms; billed quantity derives solely from effective issued invoice lines. For actual settlement show gross actual plus separate negative offset. Zero delta still records settlement once. Block automatic issue if total negative, rate changed, or a late reading invalidates issued downstream history. Block automatic revision of a settled estimate unless an approved linked adjustment exists.
3. Add route query derived from room catalog/route_order and due periods, with separate visit, electricity, water, invoice and readiness statuses. Waiting position excluded. Missing differs from zero. Preserve oldest eligible period per lease and Vietnam date boundaries.
4. Add mobile route UI and integrate BillingRoom/BillingSheet/PNG/PDF. Keep entered values and request key/payload on ambiguous failure until server outcome is resolved. Show draft/issued estimate and needs-review distinctly. No durable offline queue.
5. Add SQL, unit and Playwright coverage for T07, T08, T19, T21–T24, T28, T33, plus T26 and MT-03 regressions. Required extra cases: first provisional issue exactly once; zero-delta settlement exactly once; revision after settlement blocked or audited; revised estimate before settlement, draft only, unpaid/part-paid, changed rate, negative total, zero new-meter start, historical backfill, concurrent commands and retries.

## Delivery gate

Run focused tests during work, then typecheck, build, Vitest, database/integration tests, Playwright, `node tools/brief.mjs --check` and tool tests. Self-review complete diff for money, RLS and history. Open one MT-04 PR, verify CI on its exact HEAD, obtain independent review and report SHA, test evidence, unresolved findings and production limitations. Update `log.md` to the verified state. Do not mark deployed or ready for live data on a passing PR alone.

## PM prompt review (26/12/2026)

- Scope: aligned with MT-04, no silent expansion into MT-05–09.
- Financial policy: matches the six approved decisions; explicitly covers the three new cases.
- Implementation safety: server authority, invoice history, idempotency, permissions and stop conditions required.
- Verification: maps required T tests and existing regression gates; CI must match PR HEAD.
- Verdict: **Approved to start implementation**, subject to the mandatory technical gate above. This review does not certify code or authorize merge, deployment or data cutover.
