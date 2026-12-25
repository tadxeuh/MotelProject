# MT-04 · Repository Discovery & Implementation Plan

**Status:** AI Engineer discovery draft; PM review required; Product Owner approval required before build  
**Baseline:** `main` at `3a7c8cc9ad70e933fb61042ac2deae6c922ff09b`  
**Scope:** Planning only. No application, migration, database or production changes are authorized by this document.

## 1. Product outcome

Extend the existing MT-03 single-room BILLING implementation into an owner-operated, mobile-first reading workflow for 50 regular rooms. The owner can read electricity and water along the approved eight-segment route, skip and revisit rooms, preserve entered values through request failures, provisionally bill unreadable water, reconcile provisional quantities when an actual reading is later obtained, and handle basic meter replacement.

The feature must preserve MT-03 invoice, payment, allocation and audit history. It must not silently change historical financial results.

## 2. Scope

### In scope
- Reading route for the 50 regular rooms, excluding the waiting room.
- Eligible due/missing periods, oldest eligible period first per lease.
- Independent electricity and water recording.
- Skip/revisit and route progress.
- Request retry with same idempotency key and payload.
- Provisional water based on up to three eligible full-month actual periods.
- Manual provisional quantity with reason when no eligible history exists.
- Multi-period provisional reconciliation.
- Basic meter replacement sufficient for T33.
- Correction/audit behavior needed to protect issued financial records.
- MT-03 integration, SQL/unit/E2E regression.

### Out of scope
- Persistent offline storage/synchronization after the browser session closes.
- Background sync/service worker queue.
- Group billing (MT-05).
- Checkout/deposit settlement (MT-06).
- Tenant portal (MT-07).
- Automated messaging/payment reconciliation (MT-08).
- Production Sheet migration/cutover (MT-09).
- Broader METER-04/METER-05 features unless separately approved.

## 3. Verified implementation inventory

### Existing schema and database functions
- `motel.rooms`: room code, room kind and unique route_order.
- `motel.meters`: room, kind, installed_at, retired_at; exclusion constraint prevents overlapping meters of the same kind in one room.
- `motel.leases`, `motel.lease_rates`, `motel.periods`.
- `motel.readings`: period_id, meter_id, segment_no, previous_actual_reading_id, start_actual, end_actual, actual_at, source, recorded_by.
- Reading source constraint includes `actual`, `estimate`, `import_anchor`, `handover`.
- `motel.command_keys` and `motel.audit_events`.
- `motel.reading_baseline(pid, meter_kind)`.
- `public.save_reading(k,pid,v,kind,reading)`.
- `motel.base_charges(pid)`, `motel.charges(pid,overrides)`.
- `public.issue_invoice(k,pid,v)`.
- `motel.room_billing_work(lid,today)`, `public.get_room_overview()`.
- `public.get_billing_context(lid)`.

### Existing frontend
- `src/features/billing/BillingRoom.tsx` contains the single-room reading forms and billing commands.
- The component submits electricity and water independently through `save_reading`.
- `src/features/leases/api.ts` exposes the room overview RPC and typed room data.
- `src/features/dashboard/dashboard.api.ts` is mock-backed; verify integration boundaries before extending it.

### Existing tests
- `supabase/tests/billing.test.mjs` covers handover, integer readings, partial readings, BILLING, invoice issuance, payments and finance regressions.
- `tests/e2e/billing.spec.ts`, dashboard and move-in E2E exist.
- The inspected test suite does not yet demonstrate the full T07/T08/T19/T21–T24/T28/T33 route and reconciliation acceptance set.

This inventory is based on repository inspection. Re-check exact callers and all later migrations before implementation.

## 4. Findings and discrepancies

### F-01 · Baseline lookup is too narrow — Critical
`motel.reading_baseline` currently selects the meter active at `now()`, then looks for a handover in the first billing month or an actual reading in the immediately previous calendar month with the same rate_id.

Impact:
- A skipped month or multiple provisional months can break the next actual reading.
- A rate change can prevent a valid prior reading from being found.
- A historical period recorded after a meter replacement can select the wrong current meter.

Required design:
- Resolve the meter segment applicable to the target measurement period, not simply the meter active now.
- Find the latest valid actual anchor in the same continuous meter segment, following explicit reading lineage.
- Define how provisional readings relate to the last actual anchor.
- Reject ambiguous or broken chains for owner review; never guess a baseline.

### F-02 · Estimate is allowed by schema but not billed by current projection — Critical
The readings source constraint permits `estimate`, and the meter trigger limits estimates to water. However, `motel.base_charges` currently selects only `source='actual'`. The current `issue_invoice` requires two charge lines for electricity and water and validates actual reading baseline linkage.

Impact:
- A provisional reading cannot currently satisfy the BILLING flow.
- Simply inserting an estimate row would not create a valid water charge.
- Route readiness currently counts actual readings only.

Required design:
- Define whether estimate is a reading row with additional basis/quantity metadata or a distinct domain record.
- Prefer the smallest compatible extension of the existing readings and invoice-line snapshot model.
- Preserve source, estimated quantity, calculation basis, actual anchor and lifecycle state.
- Ensure estimate affects an issued invoice exactly once and is never confused with actual meter end reading.

### F-03 · Reconciliation must follow issued invoice quantities, not cash — Critical
The approved database rule says subtract provisional quantities already included in effective issued invoices from actual consumption. Payment status is irrelevant to whether a quantity has been billed.

Required design:
- Trace effective invoice revision and replacement rules.
- Calculate provisional quantity already billed from effective invoice snapshots/lines.
- Handle superseded/void invoices without double counting.
- Preserve unpaid and partially paid invoice quantities as billed.
- Create a new adjustment/revision for later actual reconciliation; do not mutate old issued snapshots.
- Do not create a payment/refund automatically.

### F-04 · Meter replacement is not implemented as a dedicated command — High
Meters have installed_at/retired_at and non-overlap constraint. The inspected migrations do not expose dedicated replacement/correction RPCs.

Required design:
- Atomic close-old/open-new operation.
- Record old final and new initial readings with timestamps and actor.
- Preserve lineage and prevent subtraction across different meter IDs.
- Support valid zero start on new meter.
- Audit correction reason and before/after values.
- Decide how downstream open periods are flagged for review.

### F-05 · Reading route is not implemented as a workflow — High
There is no dedicated mobile route screen or route-session orchestration verified in the current frontend.

Required design:
- Derive route from authoritative room catalog and route_order; do not duplicate hardcoded room ordering in UI.
- Exclude waiting room.
- Keep route order even when some rooms are overdue.
- Include all eligible due/missing periods.
- When multiple periods exist for a lease, surface oldest eligible first.
- Separate room visit progress from electricity/water completion and invoice readiness.
- Avoid a new persistent session table unless a concrete persistence requirement proves it necessary.

### F-06 · Retry semantics need to be preserved at UI boundary — High
Database command keys and period draft_version already exist. UI must retain entered values and retry the same logical operation with the same request key/payload after ambiguous network outcomes.

Do not add persistent offline sync. Distinguish unsaved, saving, saved and unknown-outcome/reconciling states.

### F-07 · Product/design discrepancies — Medium
- T33 is assigned to MT-04, while broader METER-04/METER-05 are listed after MVP in flows.md. Implement only the minimum basic meter replacement needed for T33 unless PO expands scope.
- T26 is owned by MT-02; MT-04 keeps regression coverage but does not duplicate scheduling logic.
- MT-04 route order and sample 14-room route must be verified against database.md and ui-ux.md before coding.

## 5. Domain invariants to preserve

1. A room is not complete merely because one meter kind is saved.
2. Electricity and water readings have independent completion.
3. Missing is not zero; zero is a valid reading.
4. An estimate is not an actual end reading.
5. An estimate is not a payment and payment status does not determine billed quantity.
6. Each provisional quantity can be included in effective billing only once.
7. Issued invoice snapshots are immutable.
8. Invoice replacement preserves prior revision and cash allocations.
9. A meter reading belongs to the meter segment installed at the measurement time.
10. Never subtract readings across different meters.
11. Retry with same key and same payload returns the original result; same key with different payload conflicts.
12. All financial changes remain server-authoritative and auditable.
13. Waiting room is excluded from the 50-room reading route.
14. Period generation is command-driven; read-only overview must not create periods.
15. No persistent offline sync in this milestone.

## 6. Proposed implementation sequence (subject to technical design)

### Phase 0 – Complete discovery and contract
- Trace every caller and all migrations affecting readings, invoices, revisions and meter periods.
- Confirm actual schema in local test DB if available; do not access production data.
- Map PRD R3, F02/F03, S1/S4 and T07/T08/T19/T21–T24/T28/T33.
- Produce a discrepancy matrix and decision list.
- No code changes.

### Phase 1 – Database/domain design
- Propose schema delta only after proving existing fields are insufficient.
- Specify reading/estimate lifecycle and invoice snapshot representation.
- Specify baseline and meter-segment resolution algorithm.
- Specify reconciliation calculation for multiple provisional periods and invoice revisions.
- Specify meter replacement transaction and downstream invalidation.
- Specify RPC inputs/outputs, locking order, idempotency, version checks, authorization and error codes.
- Provide migration/rollback strategy.
- Gate: manual financial examples and SQL contract reviewed before implementation.

### Phase 2 – Backend implementation
- Implement baseline resolution and historical meter selection.
- Implement provisional-water calculation and auditable basis.
- Implement invoice projection and effective provisional quantity accounting.
- Implement reconciliation without mutating prior invoice snapshots.
- Implement basic meter replacement/correction commands.
- Update route-readiness query.
- Add SQL regression and concurrency/idempotency tests.
- Gate: T08/T19/T28/T33 backend scenarios pass before UI integration.

### Phase 3 – Route and mobile UI
- Add owner reading route using existing room/period APIs where appropriate.
- Add route progress, per-meter completion, skip/revisit.
- Add actual reading entry and provisional-water flow.
- Preserve form values on errors; retry same key/payload.
- Show actual/provisional labels and review warnings.
- Verify 360px and 390px layouts and numeric keyboard behavior.
- Gate: T07/T21–T24 UI/E2E scenarios.

### Phase 4 – MT-03 integration and regression
- Ensure issued BILLING reflects actual or provisional water correctly.
- Ensure reconciliation creates only the correct new adjustment/revision.
- Verify unpaid/part-paid provisional invoices.
- Verify old invoice snapshots, due dates and allocations remain unchanged.
- Run all relevant MT-03 regressions plus MT-04 acceptance matrix.

### Phase 5 – Delivery
- Local-first Quality Gate.
- Self-review full diff.
- Independent review against R/F/S/T.
- One MT-04 PR.
- Verify GitHub CI on exact head SHA.
- Update log.md only after verified delivery state.
- No production deployment or data cutover.

## 7. Financial scenario pack required before coding

Codex/AI Engineer must produce explicit expected invoice lines and balances for at least:

1. Baseline 328, estimate 9 issued, unpaid, actual 345.
2. Baseline 328, estimate 9 issued, partially paid, actual 334.
3. Baseline 328, estimate 9 and 7 across two issued periods, actual 349.
4. Estimate exists only in draft and was never issued, then actual reading arrives.
5. Estimate invoice superseded by a revised invoice; ensure only effective revision counts.
6. Water price changes between estimate and actual reconciliation.
7. Multiple actual periods are missed and later backfilled.
8. Meter replaced between missed periods.
9. No eligible history: manual estimate with reason.
10. Duplicate retry after server commit but before client receives response.

For each scenario show: actual anchor, billed provisional quantity by effective invoice, actual consumption, delta quantity, applicable rate, adjustment amount, invoice revision effect, payment allocation effect and resulting lease balance.

## 8. Test traceability

| Test | Primary owner | MT-04 responsibility |
|---|---|---|
| T07 | MT-04 | Route skip, failed save, retained input and safe retry |
| T08 | MT-04 | One provisional period then actual reconciliation |
| T19 | MT-04 | Multiple provisional periods and one-time reconciliation |
| T21 | MT-04 | Exact 50-room route and waiting-room exclusion |
| T22 | MT-04 | Sample route filtering and order |
| T23 | MT-04 | Vietnam date boundary and due-period eligibility |
| T24 | MT-04 | Independent meter saves and missing != zero |
| T26 | MT-02 owner | MT-04 regression only |
| T28 | MT-04 | History eligibility and rounding |
| T33 | MT-04 | Basic meter replacement, including zero start |

Also add tests for invoice revision, unpaid/partial provisional invoice, rate change, historical backfill, two-device concurrency and ambiguous network response.

## 9. Stop conditions / unresolved decisions

Do not implement until the following are resolved by evidence or Product Owner decision:

- Whether estimate quantity is stored in readings or represented through a separate domain object.
- Exact rule for a provisional quantity spanning multiple billing periods and effective invoice revisions.
- How a revised estimate invoice changes the billed provisional quantity ledger.
- How historical meter selection works when a period is entered after meter replacement.
- Whether correction of an already-issued actual reading requires automatic downstream period invalidation or an explicit owner review queue.
- Whether the current route is strictly based on room route_order or requires a separate visit ordering rule for multiple overdue periods.

Do not invent answers. Technical options may be recommended with trade-offs.

## 10. Definition of Done

- All approved MT-04 requirements implemented.
- No open Critical/High finding involving money, authorization, data loss or history corruption.
- T07/T08/T19/T21/T22/T23/T24/T28/T33 pass with evidence.
- T26 regression passes without duplicated scheduling logic.
- Relevant MT-03 tests remain passing.
- Mobile UX verified at 360px and 390px.
- SQL migrations are additive, reversible where practical and tested on a clean local database.
- No production data used.
- Local Quality Gate and GitHub CI pass on exact PR SHA.
- Owner accepts the workflow and financial examples.

## 11. Current recommendation

**Planning status: Ready for PM review, not ready for build.**

The largest risk is not the route UI; it is the financial lifecycle of provisional water across invoice revisions, unpaid invoices and historical meter changes. Resolve and test that domain contract first. Only then implement backend, followed by the route UI.


## 12. PM review · first pass

**Decision: Conditional approval for continued design; NOT approved for build.**

### Strengths
- Correctly starts from existing schema/RPC/UI rather than proposing a parallel subsystem.
- Identifies the central risk as provisional-water financial lifecycle, not route UI.
- Preserves invoice snapshots and payment allocations.
- Separates MT-04 from MT-05–09 and keeps T26 owned by MT-02.
- Includes explicit stop conditions and a no-production-data boundary.

### Findings requiring resolution

| ID | Severity | Finding | Required correction / evidence |
|---|---|---|---|
| PM-01 | Critical | The plan identifies estimate/invoice lifecycle but does not yet specify a canonical quantity ledger or prove how effective invoice revisions are selected. | Compare two designs: derive billed quantity from effective invoice snapshots/lines, or maintain an append-only estimate settlement ledger linked to invoice revision. Show consistency constraints and duplicate protection. Do not create both as competing sources of truth. |
| PM-02 | Critical | The plan says a reconciliation creates an adjustment/revision but does not fully distinguish an estimate that was only draft from one already issued. | Add explicit examples: draft-only estimate is not billed; issued estimate is billed regardless of cash received; superseded invoice contributes zero if replaced; replacement contributes only its effective quantity. |
| PM-03 | High | Price change handling is marked for investigation but no default safe behavior is specified. | Recommend blocking automatic monetary reconciliation and requiring owner review when the estimate and actual periods have different effective water rates, unless an approved policy defines rate treatment. |
| PM-04 | High | Historical backfill and meter replacement may affect multiple later periods. | Specify a dependency/invalidation strategy: identify affected open/issued periods, preserve issued snapshots, and require adjustment/review before downstream issuance. |
| PM-05 | High | Route eligibility needs a precise definition when electricity is actual but water is estimated, or vice versa. | Separate visit status, per-meter status, billable readiness and invoice readiness. Provide a truth table for actual/estimate/missing combinations. |
| PM-06 | Medium | The implementation sequence has phases but no bounded work packages or relative effort. | Split backend and UI into reviewable slices; estimate S/M/L with uncertainty and dependencies. Do not invent calendar dates. |
| PM-07 | Medium | No explicit operational fallback if route recording is interrupted mid-run. | Confirm session-only form retention, refresh behavior and what happens after tab closure. Do not silently promise persistence beyond the approved UI requirement. |

| PM-08 | Critical | Current `base_charges()` bills gross actual consumption from the actual reading. If an earlier estimate was already issued, simply adding a reconciliation adjustment to this gross actual line would double-bill the quantity. | The current-period water charge must represent the net billable delta (actual consumption minus effective provisional quantity already billed against the same actual anchor), while retaining gross start/end/actual consumption in the immutable basis snapshot. Demonstrate positive, negative and zero deltas. Do not both bill gross actual and add/subtract the estimate again. |

### Additional critical finding: prevent gross-consumption double billing

The existing `base_charges()` creates a water line using `end_actual - start_actual`. That is correct when no prior provisional quantity has been billed. It is not sufficient when an earlier issued invoice already billed an estimate against the same actual anchor.

Required invariant: across all effective issued invoices linked to one actual anchor, the net billed water quantity/amount must equal the actual measured consumption at the applicable approved rate, subject to explicit rate-change review. The current invoice must bill only the remaining delta; it must not bill gross actual consumption again.

The implementation plan must model separately:
- Gross actual consumption from the physical meter readings.
- Provisional quantity already billed on effective issued invoice revisions.
- Net quantity/amount to bill or credit in the reconciliation invoice.
- The immutable basis snapshot tying the adjustment to the actual anchor and prior effective estimate invoice lines.

### Financial arithmetic that must be reflected in acceptance tests

Assume a constant water rate of 15,000 VND/m³ solely for these synthetic examples:

1. Baseline 328; estimate 9 is issued; actual 345. Actual consumption = 17; billed provisional = 9; delta = +8 m³; adjustment = +120,000 VND.
2. Baseline 328; estimate 9 is issued; actual 334. Actual consumption = 6; billed provisional = 9; delta = -3 m³; credit adjustment = -45,000 VND.
3. Baseline 328; estimates 9 and 7 are both issued; actual 349. Actual consumption = 21; billed provisional = 16; delta = +5 m³; adjustment = +75,000 VND.
4. Baseline 328; estimate 9 exists only in an unissued draft; actual 345. Billed provisional = 0; bill the full 17 m³ = 255,000 VND. Do not subtract the draft estimate.
5. Estimate 9 was issued but later superseded by an effective revision containing estimate 7. Actual 345 means actual consumption 17 less effective billed provisional 7 = +10 m³. Do not count 9 + 7.
6. Estimate 9 is issued but unpaid or partially paid. It remains 9 m³ billed for reconciliation; cash collection does not change the quantity delta.

These calculations define quantity/amount arithmetic only. They do not approve a policy for rate changes, tax treatment or automatic cash refunds.

### PM gate

Before build authorization, the plan must:
- Select one canonical source for effective billed provisional quantity.
- Specify invoice-revision selection and duplicate prevention.
- Add the actual/estimate/missing readiness truth table.
- Specify historical backfill and meter-replacement impact handling.
- Identify owner-review conditions for rate changes and ambiguous chains.
- Map each requirement to exact SQL, Vitest and Playwright acceptance evidence after implementation discovery is complete.

**PM verdict:** the discovery is useful and directionally correct. It is not yet implementation-ready. Resolve PM-01 through PM-08 and update the plan before creating a build prompt.
