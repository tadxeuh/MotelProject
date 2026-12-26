# MT-04 · Repository Discovery & Implementation Plan

**Status:** Product Owner approved MT-04 policies on 26/12/2026; PM-reviewed build prompt applied in PR #7. Build underway; code acceptance pending CI and review  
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


## 13. PM review · round 2 (design recommendations)

**Status: Conditional approval for a revised design; still NOT approved for build.**

### 13.1 Canonical source recommendation (PM-01)

Prefer deriving billed provisional quantity from immutable `invoice_lines.basis_snapshot` joined to the single effective invoice for each period (`invoices.state='issued'`), rather than introducing a second mutable settlement ledger.

Required snapshot metadata for an estimate line:
- `source='estimate'`
- `estimated_qty`
- `anchor_reading_id` and `meter_id`
- `basis_period_ids` (eligible actual history periods)
- `basis_values` or immutable source snapshot
- `water_rate_id` and `unit_price`
- rounding method/version
- manual reason and actor where applicable

The exact JSON contract must be designed by the engineer. The invoice line itself remains the issued financial evidence; a draft estimate does not count as billed. Superseded/void invoices do not count. Only the effective issued revision counts. This avoids maintaining two competing sources of truth.

**Constraint:** before adopting this design, verify that every invoice replacement creates exactly one effective issued revision and that historical invoice snapshots retain their line basis. If this cannot be proven, return with alternatives rather than silently adding a ledger.

### 13.2 Reconciliation arithmetic and no-double-billing invariant (PM-08)

Let:
- (A) = gross actual consumption from the anchor reading to the new actual reading.
- (E) = sum of estimated quantities on effective issued invoice lines linked to that same anchor and meter segment.
- (Delta = A-E).

For an unchanged water rate (P), the amount to settle is (Delta 	imes P).

Examples at synthetic (P=15,000) VND/m³:
- (A=17, E=9, Delta=+8): +120,000 VND.
- (A=6, E=9, Delta=-3): -45,000 VND credit.
- (A=21, E=16, Delta=+5): +75,000 VND.

Do not bill gross actual (A) and then add (Delta). That double-counts the already billed estimate. The invoice must show gross physical reading and prior estimate offset transparently, while the net amount across effective issued invoices equals actual consumption at the approved rate.

**Existing-code constraint:** current `base_charges()` bills gross actual water quantity. Current `adjust_charges()` rejects a negative water adjustment that would make the water line itself negative. Therefore the 6-versus-9 case cannot safely be implemented merely by passing a negative `water` override. Engineer must design a dedicated reconciliation line/credit representation, or an explicitly approved credit-note flow. The current invoice total and lease-balance invariants must remain valid. If a credit exceeds the current invoice's payable capacity, require owner review; do not silently clamp it to zero or create a refund.

### 13.3 Price-change policy recommendation (PM-03)

Default safe behavior: if the effective water unit price used by any estimate being reconciled differs from the rate applicable to the actual settlement, do not automatically convert the quantity delta into money.

Show the quantities and historical rates, mark `needs_review`, and require owner approval of the monetary adjustment. Do not retroactively reprice old invoices.

This is a PM recommendation for PO approval, not an already-approved new business rule.

### 13.4 Draft/issued/revision truth table (PM-02)

| Estimate state | Counts in E? | Reason |
|---|---:|---|
| Draft only, never issued | No | No receivable was issued |
| Effective invoice issued, unpaid | Yes | Billing is independent of cash collection |
| Effective invoice issued, partially paid | Yes | Payment does not alter billed quantity |
| Old invoice superseded by replacement | No | Superseded revision is not effective |
| Replacement invoice is issued with estimate quantity 7 | Yes, 7 only | Count effective revision, not old 9 plus new 7 |
| Invoice voided with no effective replacement | No | No effective issued estimate remains; flag for owner review if it had allocations |

### 13.5 Reading/route state truth table (PM-05)

Keep separate derived dimensions; do not store one overloaded room status.

| Electricity | Water | Visit status | Meter status | Invoice readiness |
|---|---|---|---|---|
| Missing | Missing | Not visited | Both missing | Not ready |
| Actual | Missing | In progress | Electricity actual / water missing | Not ready |
| Missing | Actual | In progress | Electricity missing / water actual | Not ready |
| Actual | Estimate | Visited | Electricity actual / water provisional | Ready only if approved provisional billing is allowed for this period |
| Estimate | Actual | Invalid | Electricity estimate prohibited / water actual | Not ready |
| Actual | Actual | Visited | Both actual | Ready, subject to all period/rate validations |
| Actual | Needs review | Visited | Electricity actual / water exception | Blocked pending owner review |

The UI may derive these statuses from readings, effective invoice state and review flags. Avoid duplicating the same state in multiple tables.

### 13.6 Historical backfill and meter replacement (PM-04)

Before accepting a late actual reading:
1. Resolve the meter segment from the measurement timestamp and room/meter history.
2. Resolve the prior actual anchor within that same meter segment.
3. Identify every subsequent reading and period dependent on that anchor.
4. Identify effective issued invoices whose estimate basis references that anchor.
5. Preserve all issued invoice snapshots and payment allocations.
6. If downstream actual readings or issued invoices would be invalidated, block automatic correction and create an owner-review requirement.
7. Never silently rewrite subsequent start/end readings.

Meter replacement must split the consumption chain by meter ID. A historical reading before replacement must never use the current meter's baseline.

### 13.7 Session interruption (PM-07)

For this milestone, preserve unsent values in the active React form/session and keep them when a request errors or times out. On ambiguous timeout, show “checking save status” and retry/query with the same request key. Do not promise recovery after tab close or browser refresh unless the existing UI specification explicitly requires it. No IndexedDB/background queue.

### 13.8 Relative effort and delivery slices (PM-06)

| Slice | Scope | Relative effort | Dependency |
|---|---|---|---|
| S0 | Complete discovery, invoice-revision tracing, SQL contracts | M | None |
| S1 | Baseline and meter-segment domain correction | L | S0 |
| S2 | Estimate basis + effective invoice quantity projection | L | S0/S1 |
| S3 | Reconciliation/credit line and invoice integration | L | S2 |
| S4 | Route/readiness backend query | M | S1/S2 |
| S5 | Mobile route UI and retry UX | M | S4 |
| S6 | Basic meter replacement and downstream review handling | M/L | S1 |
| S7 | Full regression and delivery | M | S1–S6 |

Effort is relative only; no calendar estimates until the engineer validates test environment and dependencies.

### 13.9 PM round-2 gate

Before build authorization, the plan must contain:
- One chosen source of truth for effective billed provisional quantities.
- A proven invoice revision query and replacement invariant.
- A valid negative reconciliation/credit representation that passes current finance invariants.
- The no-double-billing equation and all examples above.
- Price-change behavior explicitly marked for PO decision.
- The state truth table above.
- Historical backfill/meter replacement invalidation rules.
- Exact proposed SQL and E2E tests, based on full caller/migration discovery.

**PM verdict:** The plan now has a defensible preferred direction, but a critical technical proof remains: the existing invoice/payment model must support negative reconciliation without corrupting invoice totals, allocations, or lease credit. No build prompt until that is demonstrated with SQL-level design and tests.


## 14. PM review · round 3 (financial model and build gate)

**Decision: Conditional approval of the proposed domain direction. Still NOT approved for build until the final contract items below are incorporated and Product Owner approves.**

### 14.1 Canonical quantity source

Select one source of truth:

- The immutable `invoice_lines` belonging to the one effective `invoices.state='issued'` revision per period.
- An estimate in an unissued draft does not count as billed.
- An invoice in `superseded` or `void` state does not count.
- An issued invoice counts regardless of receipt/payment state.
- When revised, the old invoice is superseded and the new issued revision alone contributes its quantity.

Use `invoice_lines.basis_snapshot` to freeze the estimate metadata. Do not add a mutable settlement ledger in parallel.

The current schema permits `invoice_lines.quantity` and `basis_snapshot`, and the invoice revision flow preserves old lines while changing the old invoice state to superseded. This makes an effective-invoice query feasible, subject to SQL proof and tests.

### 14.2 Recommended minimal data extension

The current `readings` schema has `source='estimate'` but no dedicated `estimated_qty` or `basis` columns. Do not overload `end_actual` with an estimate.

Preferred minimal design for technical validation:
- Add nullable `estimated_qty numeric(14,3)` to readings, constrained to be present only for water estimate rows and nonnegative.
- Add nullable `basis jsonb` to readings to retain calculation source, anchor reading, source period IDs/values, rounding method/version and manual reason.
- Keep `end_actual` NULL for estimate rows.
- Use `invoice_lines.quantity` and `unit_price` as the frozen issued billed quantity/rate.
- Copy the relevant basis into `invoice_lines.basis_snapshot` at issue/revision time.
- Derive the effective billed provisional quantity from effective issued invoice lines, grouped by anchor reading + meter segment, not from a mutable settled_qty counter.
- Do not add `settled_qty` unless a demonstrated query/performance or partial-settlement requirement cannot be met by deriving from invoice lines. If added later, it must be a cache/projection, never an independent source of truth.

This is the PM preferred design, not a final schema approval. The engineer must prove the constraints, trigger behavior and migration path against the full schema.

### 14.3 Actual invoice representation and no-double-billing

For the period in which actual water is obtained, represent the physical measurement and the prior provisional deduction transparently:

- Actual water line: gross actual consumption (A), with actual meter start/end and reading reference.
- Prior estimate offset line: (-E), where (E) is the total quantity from effective issued provisional invoice lines tied to the same anchor and meter segment.
- Net current water amount: ((A-E) \times P), only when the water rate is unchanged and approved.
- Snapshot the gross quantity, estimate invoice/revision references, offset quantity, net quantity, rate and calculation version.

This means the current invoice shows the real meter movement while the net charge across all effective invoices is correct. Do not instead bill gross (A) and then add a second adjustment of (A-E).

**Negative delta:** a negative offset/credit line is technically representable in `invoice_lines` because its amount column has no positive-only check, but the complete billing projection, PDF renderer, `charge_total`, `balance_targets`, `lease_balance` and `available_credit` behavior must be proven. Do not assume the database model supports an unrestricted negative invoice.

Recommended bounded rule for MT-04:
1. If the net water delta is negative but the complete new invoice total remains nonnegative, issue the invoice with a separate negative water-reconciliation line and immutable basis.
2. If the complete invoice total would be negative, block automatic issuance and create a `needs_review` owner decision. Do not create a negative receivable, payment, refund or credit_apply automatically.
3. If the rate differs from the estimate rate, block automatic monetary reconciliation and require owner approval.
4. If the provisional estimate invoice was superseded, count only the effective revision's quantity.
5. If the estimate existed only in draft, (E=0).

This bounded approach supports T08's reduction example without redesigning the entire finance ledger in MT-04. A general-purpose tenant credit-note system remains a separately scoped finance enhancement unless Product Owner approves it as a go-live blocker.

### 14.4 Worked examples at constant approved rate 15,000 VND/m³

| Case | Gross actual A | Effective issued estimate E | Net delta | Water adjustment |
|---|---:|---:|---:|---:|
| Issued estimate 9, actual 345 from 328 | 17 | 9 | +8 | +120,000 VND |
| Issued estimate 9, actual 334 from 328 | 6 | 9 | -3 | -45,000 VND |
| Issued estimates 9 and 7, actual 349 from 328 | 21 | 16 | +5 | +75,000 VND |
| Draft-only estimate 9, actual 345 from 328 | 17 | 0 | +17 | +255,000 VND |
| Estimate 9 superseded by effective estimate 7; actual 345 | 17 | 7 | +10 | +150,000 VND |
| Issued estimate 9 unpaid/part-paid; actual 345 | 17 | 9 | +8 | +120,000 VND |

These are water-line adjustments, not total invoice totals. Test the full invoice projection with rent and other charges to establish whether the resulting invoice remains nonnegative.

### 14.5 Required SQL proof before implementation

The technical design must provide pseudocode or SQL for:

1. Selecting exactly one effective issued invoice per period.
2. Reading the estimate line and its immutable `basis_snapshot`.
3. Grouping provisional quantities by anchor reading and meter ID.
4. Excluding draft, superseded and void invoice revisions.
5. Computing gross actual, effective estimate total and net delta.
6. Preventing a second actual reconciliation against the same anchor.
7. Handling a revision of an estimate invoice after a later actual reading has already been recorded.
8. Blocking rate mismatch and negative-total outcomes for owner review.
9. Locking lease/period/reading/invoice rows in a stable order to avoid concurrent duplicate reconciliation.

Required uniqueness/invariant: one actual settlement outcome per anchor/meter segment. If a prior actual reconciliation exists, a retry must return the prior result; a correction must follow the explicit correction/revision workflow, not create a second settlement.

### 14.6 Route readiness contract

The route query must return separate derived fields:
- `visit_status`: not_visited / in_progress / visited.
- `electricity_status`: missing / actual / needs_review.
- `water_status`: missing / estimate_draft / estimate_issued / actual / needs_review.
- `billing_readiness`: not_ready / ready_with_estimate / ready_actual / blocked.
- `invoice_state`: no_invoice / draft / issued.

Do not store a duplicate room-level status if it can be derived from readings, invoice state and review flags.

Estimate may make a period eligible for provisional BILLING only after explicit owner confirmation. Actual/estimate/missing combinations must be tested separately.

### 14.7 Historical backfill and meter replacement

- Meter selection is based on measurement time and meter segment, not `now()`.
- Actual reading lineage uses the preceding actual anchor on the same meter.
- Estimate rows reference the actual anchor but do not advance the actual baseline.
- Backfilling an old period identifies all dependent subsequent readings and issued invoices.
- If downstream issued records would be affected, block silent mutation and require owner review.
- Meter replacement closes the old meter interval and opens a new interval atomically. No subtraction across meter IDs.
- T33 must pass with old meter 70 kWh + new meter 50 kWh = 120 kWh.

### 14.8 Build-ready checklist

The implementation plan can be marked Ready for Build only when:
- The effective invoice query is specified and proven against `revise_invoice`.
- Estimate metadata and snapshot contract are final.
- Gross actual and estimate offset produce no double billing.
- Negative delta behavior and negative-total stop condition are explicit.
- Rate mismatch behavior is explicit and approved.
- One-settlement-per-anchor invariant is enforceable.
- Route readiness truth table is included.
- Historical backfill/meter replacement dependencies are specified.
- Exact migration/RPC/UI/test file map is verified against the current main SHA.
- Product Owner confirms any new financial policy.

**PM round-3 verdict:** the preferred design is now bounded and implementable in principle. The remaining work is for the AI Engineer to validate the proposed SQL/query contracts and file map, then the Product Owner to approve the financial policy. Build authorization is still withheld.


## 15. Build-ready technical contract · proposed final form

This section converts the PM findings into a bounded contract. It is still subject to Product Owner approval of the explicitly identified financial policies.

### 15.1 One canonical billed-quantity source

Use the effective issued invoice lines as the sole source for the quantity already billed provisionally.

Definition:
- Effective invoice = the invoice for a period with `state='issued'`. The unique partial index `issued_invoice` guarantees at most one effective issued invoice per period.
- Draft estimate: not billed.
- Superseded/void invoice: not effective and contributes zero.
- Issued unpaid/part-paid invoice: fully billed quantity counts.
- Revised estimate: only the new effective invoice's line quantity counts.

The estimate invoice line must have:
- `kind='water_estimate'`
- `quantity = estimated_qty`
- `unit_price = effective water rate at issue`
- `reading_id = estimate reading id`
- `basis_snapshot` with `source='estimate'`, meter_id, anchor_reading_id, anchor_value, source period IDs and values, rounding rule/version, rate_id, reason/actor if manual, and calculation timestamp.

No additional mutable estimate ledger is required for the MVP. The `readings` row stores the estimate's auditable basis; the immutable issued `invoice_lines` row is the financial evidence of what was billed.

### 15.2 Estimate storage contract

Proposed additive migration:
- Add `estimated_qty numeric(14,3)` nullable to `motel.readings`.
- Add `basis jsonb` nullable to `motel.readings`.
- Constraint: for `source='estimate'`, meter kind must be water, estimated_qty is non-null and >= 0, end_actual is null, and basis contains a valid anchor/meter reference. For non-estimate rows, estimated_qty must be null unless an explicitly approved import compatibility rule applies.
- Estimate rows do not advance actual baseline and do not set `end_actual`.
- Keep estimate draft as a reading row until invoice issue. Only the invoice line makes it billed.

Do not add `settled_qty`, a second estimate ledger, a session table or offline queue in MT-04.

### 15.3 Actual reading and estimate offset contract

For an actual reading that closes the same anchor/meter chain:
- Gross actual water line: `kind='water_actual'`, quantity (A), unit price (P), with actual reading reference and start/end in basis.
- Estimate offset line: `kind='water_estimate_offset'`, quantity (E), unit price (P), amount (-E×P), with references to the effective estimate invoice lines and their revisions.
- Net water charge on the actual-settlement invoice: ((A-E)×P), represented by the two visible lines.
- Total of all effective invoices for the same physical consumption chain must equal (A×P) when the price is unchanged.

This is a transparent gross-plus-offset representation. Do not create a second positive reconciliation line of ((A-E)) on top of gross actual (A).

For zero delta, preserve the actual measurement evidence. The issue flow may create a zero-value reconciliation line or record a no-charge settlement outcome, but it must mark the anchor as settled exactly once. The plan's SQL contract must decide which representation gives the best auditability without violating the current invoice-line schema.

### 15.4 Negative delta and credit boundary

- A negative offset amount is allowed at the invoice-line level only if the complete invoice `charge_total` remains >= 0.
- If the full invoice total would be negative, do not issue a negative invoice, create a refund, or create a credit_apply payment. Return a domain error `reconciliation_credit_exceeds_invoice` and require owner review.
- A negative water line may reduce rent/other positive lines in the same invoice; it must remain separately labelled and auditable.
- The resulting period balance and lease balance must be recomputed using the effective issued invoice only. Existing payment allocations remain associated with the period and must not be duplicated or silently moved.
- Owner review may choose a separately approved finance adjustment workflow; MT-04 does not automate a cash refund.

**Product Owner confirmation required:** approve this bounded rule for a negative water delta. If not approved, T08's negative case cannot be automated and must remain blocked for owner-reviewed manual adjustment.

### 15.5 Rate-change boundary

If the water rate on the actual settlement period differs from the rate captured on any effective estimate invoice line in the same anchor chain:
- Do not automatically calculate a monetary offset.
- Show gross actual quantity, effective estimated quantity, each historical rate and proposed quantity delta.
- Set `needs_review`.
- Require owner approval and an explicit adjustment amount/reason under the existing invoice revision workflow.
- Do not rewrite or reprice prior invoices.

This follows the existing database.md rule that rate changes require owner review. No new rate policy is invented.

### 15.6 SQL query contract

The engineer must implement and test a query equivalent to the following logical steps (final SQL names/types may differ after exact schema verification):

1. Resolve the target period and lease under lock.
2. Resolve the meter segment valid for the target measurement timestamp.
3. Resolve the actual anchor reading for that meter segment.
4. Select effective estimate invoice lines by joining:
   - `invoice_lines` → `invoices` where invoice state = `issued`
   - `invoice_lines.kind='water_estimate'`
   - `basis_snapshot.anchor_reading_id = anchor.id`
   - `basis_snapshot.meter_id = meter.id`
5. Sum estimate quantities from those effective issued lines only.
6. Do not join payments to this quantity query.
7. Compute gross actual quantity and delta.
8. Reject if a settlement record/actual reading already closed the same anchor chain, except an idempotent retry with the original command key.
9. Lock the lease, period and relevant anchor/invoice rows in a consistent order before writing.
10. Snapshot the effective estimate invoice IDs/revisions/line IDs and the summed quantity into the new actual settlement invoice line basis.

### 15.7 Idempotency and one-settlement invariant

- Use the existing `motel.claim/finish` command pattern for all mutating RPCs.
- Request fingerprint includes period, meter, anchor, actual reading, estimate decision and rate/version inputs.
- Same key/same payload returns original result.
- Same key/different payload returns `request_conflict`.
- A second command with a new key for an already settled anchor returns `anchor_already_settled` or an explicit correction-required error.
- A database uniqueness constraint or equivalent locked invariant must enforce one actual settlement per anchor + meter segment. Do not rely on a frontend disabled button.

### 15.8 Reading readiness and UI contract

Derived statuses (not duplicated as a room-level persisted state):

| Electricity | Water | Visit | Billing readiness |
|---|---|---|---|
| Missing | Missing | Not visited | Not ready |
| Actual | Missing | In progress | Not ready |
| Missing | Actual | In progress | Not ready |
| Actual | Estimate draft | Visited/needs confirmation | Not ready for issue |
| Actual | Estimate issued | Visited | Ready with provisional label if owner confirms issue |
| Actual | Actual | Visited | Ready actual, subject to validations |
| Actual | Needs review | Visited | Blocked |
| Estimate | Any | Invalid | Blocked; electricity estimate prohibited |

UI must display actual, estimate draft, estimate issued and needs-review distinctly. A room visit count is not the same as a room billable-ready count.

### 15.9 Proposed file-level change map

Existing files verified in repository:
- `supabase/migrations/20261201000700_regular_billing.sql` contains baseline, base_charges, issue_invoice and readiness logic.
- `supabase/migrations/20261201000800_finance_commands.sql` contains invoice revision, allocation and lease credit logic.
- `src/features/billing/BillingRoom.tsx` contains single-room reading/billing UI.
- `src/features/billing/BillingSheet.tsx` and `src/features/billing/export.ts` render/export invoice lines.
- `src/features/leases/api.ts` contains room overview API/types.
- `supabase/tests/billing.test.mjs` is the current finance/billing regression suite.
- `tests/e2e/billing.spec.ts` is the current billing E2E suite.

Proposed new/changed files (Codex must confirm exact structure before implementation):
| File | Action | Purpose |
|---|---|---|
| `supabase/migrations/20261201000900_meter_reading_workflow.sql` | Create | Add estimate basis, baseline, reconciliation, meter replacement and route RPCs |
| `supabase/tests/meter_readings.test.mjs` | Create | SQL tests for estimate, invoice revision, reconciliation, meter segments, idempotency |
| `src/features/readings/api.ts` | Create | Typed route/readings RPC client |
| `src/features/readings/ReadingRoute.tsx` | Create | Mobile route and progress UI |
| `src/features/readings/ReadingRoute.css` | Create if needed | Feature styles only if existing styling conventions require it |
| `src/features/billing/BillingRoom.tsx` | Modify | Integrate estimate/actual states and preserve existing MT-03 behavior |
| `src/features/billing/BillingSheet.tsx` | Modify | Render actual gross + estimate offset lines and labels |
| `src/features/billing/export.ts` | Modify | Ensure PNG/PDF preserve line labels, signs and basis presentation |
| `src/features/leases/api.ts` | Modify only if needed | Reuse room catalog/route_order without duplicate data source |
| `supabase/tests/billing.test.mjs` | Modify | Add MT-03 regression for issued invoice revision/payment allocations |
| `tests/e2e/reading-route.spec.ts` | Create | T07/T21–T24 route workflow |
| `tests/e2e/billing.spec.ts` | Modify | Regression for provisional BILLING and invoice display |

Do not blindly follow proposed filenames if repository conventions or the discovery brief show a better existing module. Any deviation must be explained in the implementation plan before coding.

### 15.10 Phase work packages and effort

| Slice | Deliverable | Relative effort | Acceptance gate |
|---|---|---|---|
| S0 | Final contract, query proof, PO decisions | M | PM/PO approve |
| S1 | Meter segment + historical baseline resolver | L | Historical/backfill and T33 SQL tests |
| S2 | Estimate row/basis + estimate invoice line | L | T28 and draft/issued/revision SQL tests |
| S3 | Actual gross + effective estimate offset + one-settlement invariant | L | T08/T19 and all six financial examples |
| S4 | Rate mismatch and owner-review error path | M | Rate-change and negative-total tests |
| S5 | Route RPC and derived readiness | M | T21–T24 SQL tests |
| S6 | Mobile route UI and retry | M | T07/T21–T24 Playwright |
| S7 | Invoice UI/PNG/PDF integration | M | PDF extraction and invoice visual/content regression |
| S8 | Full regression, review and delivery | M | Local Quality Gate + CI exact SHA |

Relative estimates only; no calendar dates.

### 15.11 Final build acceptance matrix

| Requirement | Evidence required |
|---|---|
| T07 | Playwright: skip B, failed C save, retain values, retry same request key, no duplicate |
| T08 positive | SQL: 328 + issued estimate 9 → actual 345; net +8 m³; amount +120,000 at synthetic 15,000 rate |
| T08 negative | SQL: 328 + issued estimate 9 → actual 334; net -3 m³; -45,000 water line; total invoice remains nonnegative or blocks with owner-review error |
| T19 | SQL: issued estimates 9 + 7; actual 349; effective estimate 16; net +5 m³ exactly once |
| Draft-only | SQL: estimate draft 9; actual 345; billed estimate 0; actual 17 m³ |
| Revision | SQL: estimate 9 invoice superseded by revision estimate 7; only 7 counted |
| Unpaid/partial | SQL: issued estimate quantity counts fully regardless of payment allocations |
| Rate change | SQL/E2E: no automatic monetary reconciliation; needs_review |
| T21 | SQL: exact 50 unique regular rooms in route_order, waiting excluded |
| T22 | Playwright: 14-room sample, eligible 12-room sequence and route transitions |
| T23 | SQL: Asia/Ho_Chi_Minh due boundary; no early display |
| T24 | Playwright: electricity/water independent; missing is not zero |
| T26 | Existing MT-02 test suite passes unchanged |
| T28 | SQL: zero/one/two/three history periods, exclusions and 8.67→9 |
| T33 | SQL: 70 + 50 = 120 kWh; zero new-meter start valid |
| Invoice revision | SQL: old snapshot immutable; exactly one effective invoice |
| Payment allocation | SQL: allocations unchanged by estimate settlement; balances correct |
| Export | PDF text extraction and PNG/PDF content both show gross actual, estimate offset, net and basis label |

## 16. Final PM gate and decisions

The technical plan is now sufficiently bounded to become build-ready after the Product Owner confirms these explicit business policies:

- **PO-MT04-01:** Approve deriving billed provisional quantity solely from effective issued invoice lines and their immutable basis snapshots; draft/superseded/void excluded, issued unpaid/part-paid included.
- **PO-MT04-02:** Approve showing actual gross water and a separate negative estimate-offset line; issue automatically only if the complete invoice total remains nonnegative.
- **PO-MT04-03:** Approve blocking automatic monetary reconciliation when rates differ, requiring owner review.
- **PO-MT04-04:** Approve blocking automatic issuance when the total invoice would be negative; no automatic refund or credit_apply in MT-04.
- **PO-MT04-05:** Approve session-only input retention; no guarantee after tab/browser close and no persistent offline queue.
- **PO-MT04-06:** Approve that late historical readings affecting already-issued downstream periods are blocked for owner review rather than silently rewriting issued snapshots.

Until these decisions are approved, the plan is technically specified but remains **Conditional – Not Build Authorized**. After approval, update this document's status to **Ready for Build**, freeze the baseline SHA, and generate a separate build prompt from the approved phase and file map.


## 17. Consolidation note

Sections 12–16 supersede earlier open-ended design alternatives and the preliminary stop-condition wording in Sections 9 and 11. The selected technical direction is:
- Estimate metadata on the existing readings model (additive nullable fields).
- Effective issued invoice lines + immutable basis snapshots as the sole billed-estimate source.
- Actual gross water plus a separate negative estimate-offset line.
- No automatic issue if invoice total would be negative.
- Rate mismatch and downstream historical invalidation require owner review.
- Session-only form retention; no persistent offline sync.

The remaining blockers are Product Owner approvals PO-MT04-01 through PO-MT04-06, not an invitation for the implementation agent to choose business policy. Once approved, the engineer may freeze this plan and generate the build prompt without reopening settled design choices.

**Decision update (26/12/2026):** Product Owner confirmed PO-MT04-01 through PO-MT04-06 and the three tests in Section 18 in this session. The earlier pending-approval wording above is historical. Technical SQL proof, prompt review and acceptance tests remain required gates.


## 18. PM acceptance addendum · 26/12/2026

The three cases below are mandatory before Ready for Build and supplement Section 15.11. They are specification gaps, not observed application defects.

| Case | Required behavior | Evidence |
|---|---|---|
| First provisional invoice | Owner confirms the water estimate explicitly; the invoice is issued exactly once, and a retry with the same request key/payload returns the same issued result. A changed payload on that key conflicts. Draft and issue states remain distinct. | SQL transaction/idempotency test and E2E from estimate entry through issue, including an ambiguous response retry. |
| Zero-delta settlement | An issued estimate of 9 m³ followed by actual consumption of 9 m³ adds zero net water charge; it records the actual anchor and a single durable settlement outcome. A new request key cannot settle the same anchor again. | SQL assertions for quantity, invoice/balance, audit and one-settlement invariant. |
| Estimate invoice revision after settlement | A previously settled chain must not silently recalculate from the revised estimate. The automated revision is blocked for owner review unless an approved linked adjustment preserves the original and new effective invoice snapshots, revised offset, balances and audit trail. | SQL tests for blocked automatic revision and any approved adjustment path; verify no duplicate billing or changed payment allocation. |

PM gate: the engineer must specify the exact server-side state transitions and persistence/uniqueness mechanism for these cases, update the acceptance matrix, and secure the financial decisions in Section 16 before implementation. No inference of Product Owner approval from this addendum.
