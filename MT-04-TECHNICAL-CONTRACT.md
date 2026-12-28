# MT-04 · Financial query proof before implementation

Baseline: main `3a7c8cc9ad70e933fb61042ac2deae6c922ff09b` plus read-only route migration on draft PR #7. No production data accessed.

## Existing contracts checked

- `motel.claim/finish` serializes and fingerprints commands; `motel.lock_billing` locks lease then period, checks draft version. All new writes use the same order.
- `issued_invoice` is a unique partial index on `invoices(period_id) where state='issued'`; `revise_invoice` supersedes old before freezing the replacement in one transaction. Effective provisional quantity is selected from `invoice_lines` joined to `invoices.state='issued'`, never from payment allocations or mutable reading rows.
- `invoice_lines.basis_snapshot` is copied from the projection line at issue, and the existing trigger allows `reading_id` only for a reading in the same period. A later offset line references old invoice line IDs in JSON; it cannot use the old period's reading_id.
- `reading_baseline` currently requires immediately preceding month, equal rate and meter active now. It must be replaced before multi-period estimates or replacement.

## Transaction contract

For an actual water reading R with previous actual anchor A on meter M, define E as the sum of `invoice_lines.quantity` for `kind='water_estimate'` on effective issued invoices whose immutable `basis_snapshot` contains `anchor_reading_id=A.id` and `meter_id=M.id`. Draft, superseded and void lines contribute zero, even if paid; issued unpaid lines contribute fully. Gross quantity G=R.end_actual-A.value. The new effective invoice has gross water G and offset -E at the current rate, subject to same-rate check. Total remains nonnegative. A durable unique `(anchor_reading_id,meter_id)` settlement row is inserted in the same transaction as issue, including E=G. Retry by original key returns the original result; a different key cannot create a second settlement.

Lock lease, target period, anchor and effective estimate invoice rows in stable order. Before committing, reject changed rate, negative total, contradictory lineage and downstream issued dependencies with explicit review errors. A settled estimate invoice cannot be revised through the general `revise_invoice` command; a future linked adjustment workflow requires separate PO-approved scope. Preserve issued snapshots and payment allocations. Replacement must close the old meter and open the new meter atomically without cross-meter subtraction.

## Stop boundary

Do not substitute a manual amount or frontend calculation for the effective-invoice query. If SQL tests reveal that the existing `freeze_invoice`/revision model cannot express a zero-charge settlement or a negative offset safely, stop the affected financial slice and amend this contract before proceeding.
