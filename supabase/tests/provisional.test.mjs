import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uuid } from 'node:crypto'
import { account, api, connect } from './local.mjs'

const db = await connect()
const owner = api()
let lease, periods
async function call(name, args) {
  const { data, error } = await owner.rpc(name, args)
  if (error) throw Error(error.message)
  return data
}
const command = (name, args, k = uuid()) => call(name, { k, ...args })
const period = (pid, v) => ({ pid, v })
async function scenario(code, water, numberOfMonths, rent = 2000000) {
  const room = (await call('get_room_overview', {})).find((r) => r.code === code)
  const { lease: lid } = await command('open_lease', {
    p: {
      room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách thử ' + code,
      others: [], confirmed: true, deposit: 0, rent,
      electricity: 0, water, electricPrice: 4000, waterPrice: 15000,
      internetPrice: 0, lines: 0, fixed: 0,
    },
  })
  return command('ensure_period', {
    lid, billing_month: `2025-0${numberOfMonths + 1}-01`,
  })
}
async function provisional(pid, qty, electric) {
  await command('save_water_estimate', { ...period(pid, 0), requested: qty, reason: 'Không đọc được đồng hồ' })
  await command('save_reading', { ...period(pid, 1), kind: 'electricity', reading: electric })
  await command('confirm_water_estimate', period(pid, 2))
  return command('issue_invoice', period(pid, 3))
}
before(async () => {
  const secret = await account(db, 'owner')
  const { error } = await owner.auth.signInWithPassword(secret)
  if (error) throw error
  const room = (await call('get_room_overview', {})).find((r) => r.code === '2.1A')
  const opened = await command('open_lease', {
    p: {
      room: room.id, started: '2024-11-15T10:00:00+07:00',
      primary: 'Khách thử nước tạm', others: [], confirmed: true,
      deposit: 0, rent: 2000000, electricity: 0, water: 328,
      electricPrice: 4000, waterPrice: 15000,
      internetPrice: 0, lines: 0, fixed: 0,
    },
  })
  lease = opened.lease
  periods = await command('ensure_period', { lid: lease, billing_month: '2025-03-01' })
  assert.equal(periods.length, 4)
})
after(async () => db.end())

test('first provisional invoice requires confirmation and remains one invoice after retry', async () => {
  const pid = periods[0]
  const saved = await command('save_water_estimate', {
    ...period(pid, 0), requested: 9, reason: 'Không đọc được số nước',
  })
  assert.equal(saved.quantity, 9)
  await command('save_reading', { ...period(pid, 1), kind: 'electricity', reading: 70 })
  await assert.rejects(command('issue_invoice', period(pid, 2)), /estimate_confirmation_required/)
  await command('confirm_water_estimate', period(pid, 2))
  const onRoute = (await call('get_reading_route', {})).find((stop) => stop.lease === lease)
  assert.equal(onRoute.water, 'estimate_confirmed')
  assert.equal(onRoute.readiness, 'ready_with_estimate')
  const beforeIssue = (await call('get_room_overview', {})).find((room) => room.code === '2.1A')
  assert(beforeIssue.ready)
  assert(beforeIssue.next > beforeIssue.ready)
  const k = uuid()
  const issued = await command('issue_invoice', period(pid, 3), k)
  assert.deepEqual(await command('issue_invoice', period(pid, 3), k), issued)
  const { rows } = await db.query("select count(*)::int n from motel.invoices where period_id=$1 and state='issued'", [pid])
  assert.equal(rows[0].n, 1)
  const lines = (await call('get_invoice_detail', { iid: issued.invoice })).snapshot.lines
  assert.equal(lines.find((line) => line.kind === 'water_estimate').quantity, 9)
})

test('T08: effective issued estimate offsets gross actual, regardless of cash', async () => {
  const pid = periods[1]
  await command('save_reading', { ...period(pid, 0), kind: 'water', reading: 345 })
  await command('save_reading', { ...period(pid, 1), kind: 'electricity', reading: 100 })
  const { invoice } = await command('issue_invoice', period(pid, 2))
  const lines = (await call('get_invoice_detail', { iid: invoice })).snapshot.lines
  assert.equal(lines.find((line) => line.kind === 'water').quantity, 17)
  assert.equal(lines.find((line) => line.kind === 'water_estimate_offset').quantity, 9)
  assert.equal(lines.find((line) => line.kind === 'water_estimate_offset').amount, -135000)
  const settled = await db.query('select estimated_qty from motel.water_settlements where invoice_id=$1', [invoice])
  assert.equal(Number(settled.rows[0].estimated_qty), 9)
})

test('zero-delta actual settlement has a durable unique outcome and blocks old estimate revision', async () => {
  const estimatePid = periods[2]
  await command('save_water_estimate', { ...period(estimatePid, 0), requested: 7, reason: 'Số nước bị mờ' })
  await command('save_reading', { ...period(estimatePid, 1), kind: 'electricity', reading: 130 })
  await command('confirm_water_estimate', period(estimatePid, 2))
  const { invoice: estimateInvoice } = await command('issue_invoice', period(estimatePid, 3))
  const pid = periods[3]
  await command('save_reading', { ...period(pid, 0), kind: 'water', reading: 352 })
  await command('save_reading', { ...period(pid, 1), kind: 'electricity', reading: 150 })
  const { invoice } = await command('issue_invoice', period(pid, 2))
  const lines = (await call('get_invoice_detail', { iid: invoice })).snapshot.lines
  assert.equal(lines.find((line) => line.kind === 'water').quantity, 7)
  assert.equal(lines.find((line) => line.kind === 'water_estimate_offset').amount, -105000)
  await assert.rejects(
    command('revise_invoice', { iid: estimateInvoice, overrides: { reason: 'Thử sửa sau đối soát' } }),
    /settled_estimate_revision_review/,
  )
  await assert.rejects(command('revise_water_estimate', {
    iid: estimateInvoice, quantity: 5, reason: 'Thử sửa lượng sau đối soát',
  }), /settled_estimate_revision_review/)
  assert.equal((await db.query('select count(*)::int n from motel.water_settlements where invoice_id=$1', [invoice])).rows[0].n, 1)
})

test('T33: replacement preserves two meter segments and zero new start', async () => {
  const room = (await call('get_room_overview', {})).find((r) => r.code === '2.2A')
  const { lease: replacementLease } = await command('open_lease', {
    p: {
      room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách thử thay đồng hồ',
      others: [], confirmed: true, deposit: 0, rent: 2000000,
      electricity: 12350, water: 0, electricPrice: 4000, waterPrice: 15000,
      internetPrice: 0, lines: 0, fixed: 0,
    },
  })
  const [pid] = await command('ensure_period', {
    lid: replacementLease, billing_month: '2024-12-01',
  })
  const result = await command('replace_meter', {
    ...period(pid, 0), meter_kind: 'electricity', old_final: 12420,
    new_initial: 0, replaced_at: '2025-01-01T10:00:00+07:00',
  })
  assert(result.meter)
  await command('save_reading', { ...period(pid, 1), kind: 'electricity', reading: 50 })
  await command('save_reading', { ...period(pid, 2), kind: 'water', reading: 0 })
  const { invoice } = await command('issue_invoice', period(pid, 3))
  const lines = (await call('get_invoice_detail', { iid: invoice })).snapshot.lines
  const electricity = lines.filter((line) => line.kind === 'electricity')
  assert.deepEqual(electricity.map((line) => line.quantity), [70, 50])
  assert.equal(electricity.reduce((sum, line) => sum + line.quantity, 0), 120)
})

test('replacement with zero initial reading survives into the next period', async () => {
  const room = (await call('get_room_overview', {})).find((r) => r.code === '1.5A')
  const { lease: lid } = await command('open_lease', { p: {
    room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách thử mốc mới',
    others: [], confirmed: true, deposit: 0, rent: 2000000,
    electricity: 12350, water: 0, electricPrice: 4000, waterPrice: 15000,
    internetPrice: 0, lines: 0, fixed: 0,
  } })
  const [first, second] = await command('ensure_period', { lid, billing_month: '2025-01-01' })
  await command('replace_meter', { ...period(first, 0), meter_kind: 'electricity',
    old_final: 12420, new_initial: 0, replaced_at: '2025-01-01T10:00:00+07:00' })
  await command('save_reading', { ...period(first, 1), kind: 'water', reading: 0 })
  const { invoice: oldInvoice } = await command('issue_invoice', period(first, 2))
  assert.equal((await call('get_invoice_detail', { iid: oldInvoice })).snapshot.lines
    .find((line) => line.kind === 'electricity').quantity, 70)
  const next = (await call('get_billing_context', { lid })).find((row) => row.id === second)
  assert.equal(next.electricity, 0)
  await command('save_reading', { ...period(second, 0), kind: 'electricity', reading: 50 })
  await command('save_reading', { ...period(second, 1), kind: 'water', reading: 0 })
  const { invoice } = await command('issue_invoice', period(second, 2))
  assert.equal((await call('get_invoice_detail', { iid: invoice })).snapshot.lines
    .find((line) => line.kind === 'electricity').quantity, 50)
})

test('T19: two effective issued estimates are subtracted once, independent of payment', async () => {
  const [first, second, third] = await scenario('2.3A', 328, 2)
  await provisional(first, 9, 10)
  await provisional(second, 7, 20)
  await command('save_reading', { ...period(third, 0), kind: 'water', reading: 349 })
  await command('save_reading', { ...period(third, 1), kind: 'electricity', reading: 30 })
  const { invoice } = await command('issue_invoice', period(third, 2))
  const lines = (await call('get_invoice_detail', { iid: invoice })).snapshot.lines
  assert.equal(lines.find((line) => line.kind === 'water').quantity, 21)
  assert.equal(lines.find((line) => line.kind === 'water_estimate_offset').quantity, 16)
  assert.equal(lines.find((line) => line.kind === 'water_estimate_offset').amount, -240000)
})

test('T08 negative: six actual after nine estimated reduces water by three', async () => {
  const [first, second] = await scenario('2.4A', 328, 1)
  const { invoice: estimateInvoice } = await provisional(first, 9, 10)
  const { rows: [leaseRow] } = await db.query('select lease_id from motel.periods where id=$1', [first])
  await command('record_payment', { lid: leaseRow.lease_id, p: {
    amount: 50000, method: 'cash', allocations: [{ id: first, invoice: estimateInvoice, amount: 50000 }],
  } })
  await command('save_reading', { ...period(second, 0), kind: 'water', reading: 334 })
  await command('save_reading', { ...period(second, 1), kind: 'electricity', reading: 20 })
  const { invoice } = await command('issue_invoice', period(second, 2))
  const detail = await call('get_invoice_detail', { iid: invoice })
  const gross = detail.snapshot.lines.find((line) => line.kind === 'water')
  const offset = detail.snapshot.lines.find((line) => line.kind === 'water_estimate_offset')
  assert.equal(gross.quantity - offset.quantity, -3)
  assert.equal(gross.amount + offset.amount, -45000)
  assert(detail.snapshot.total >= 0)
  assert.equal((await db.query('select sum(amount)::bigint n from motel.allocations where period_id=$1', [first])).rows[0].n, '50000')
})

test('revised provisional invoice contributes only its effective quantity', async () => {
  const [first, second] = await scenario('1.1A', 328, 1)
  const { invoice: original } = await provisional(first, 9, 10)
  const { invoice: revised } = await command('revise_water_estimate', {
    iid: original, quantity: 7, reason: 'Đọc lại mức tạm',
  })
  assert.equal((await call('get_invoice_detail', { iid: original })).state, 'superseded')
  assert.equal((await call('get_invoice_detail', { iid: revised })).snapshot.lines
    .find((line) => line.kind === 'water_estimate').quantity, 7)
  await command('save_reading', { ...period(second, 0), kind: 'water', reading: 345 })
  await command('save_reading', { ...period(second, 1), kind: 'electricity', reading: 20 })
  const { invoice } = await command('issue_invoice', period(second, 2))
  const lines = (await call('get_invoice_detail', { iid: invoice })).snapshot.lines
  assert.equal(lines.find((line) => line.kind === 'water_estimate_offset').quantity, 7)
})

test('T28: three full actual months 8/9/9 produce rounded provisional 9', async () => {
  const [first, second, third, fourth] = await scenario('2.5A', 0, 3)
  for (const [pid, reading] of [[first, 8], [second, 17], [third, 26]]) {
    await command('save_reading', { ...period(pid, 0), kind: 'water', reading })
    await command('save_reading', { ...period(pid, 1), kind: 'electricity', reading: 0 })
    await command('issue_invoice', period(pid, 2))
  }
  const estimate = await command('save_water_estimate', {
    ...period(fourth, 0), requested: null, reason: null,
  })
  assert.equal(estimate.quantity, 9)
  const basis = (await db.query(
    "select basis from motel.readings where period_id=$1 and source='estimate'", [fourth],
  )).rows[0].basis
  assert.equal(basis.history.length, 3)
  assert.deepEqual(basis.history.map((entry) => Number(entry.quantity)), [8, 9, 9])
})

test('T28: one or two full actual months use only eligible history', async () => {
  for (const [code, values, expected] of [
    ['1.2A', [8], 8],
    ['1.3A', [8, 9], 9],
  ]) {
    const periods = await scenario(code, 0, values.length)
    let end = 0
    for (const [index, quantity] of values.entries()) {
      end += quantity
      await command('save_reading', { ...period(periods[index], 0), kind: 'water', reading: end })
      await command('save_reading', { ...period(periods[index], 1), kind: 'electricity', reading: 0 })
      await command('issue_invoice', period(periods[index], 2))
    }
    const estimate = await command('save_water_estimate', {
      ...period(periods[values.length], 0), requested: null, reason: null,
    })
    assert.equal(estimate.quantity, expected)
  }
})

test('draft-only estimate is never counted as already billed', async () => {
  const [first] = await scenario('1.4A', 328, 1)
  await command('save_water_estimate', {
    ...period(first, 0), requested: 9, reason: 'Chờ đọc lại',
  })
  await command('save_reading', { ...period(first, 1), kind: 'electricity', reading: 0 })
  await command('save_reading', { ...period(first, 2), kind: 'water', reading: 345 })
  const { invoice } = await command('issue_invoice', period(first, 3))
  const lines = (await call('get_invoice_detail', { iid: invoice })).snapshot.lines
  assert.equal(lines.find((line) => line.kind === 'water').quantity, 17)
  assert(!lines.some((line) => line.kind === 'water_estimate_offset'))
})

test('T23: a future due room is absent from the reading route', async () => {
  const room = (await call('get_room_overview', {})).find((r) => r.code === '1.6A')
  const today = (await db.query("select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text d")).rows[0].d
  const { lease: lid } = await command('open_lease', { p: {
    room: room.id, started: `${today}T00:00:00+07:00`, primary: 'Khách thử ngày đến hạn',
    others: [], confirmed: true, deposit: 0, rent: 0,
    electricity: 0, water: 0, electricPrice: 0, waterPrice: 0,
    internetPrice: 0, lines: 0, fixed: 0,
  } })
  assert(!(await call('get_reading_route', {})).some((stop) => stop.room === room.id))
  const { rows: [dates] } = await db.query(
    `select first_billing_month,bill_day,
     motel.scheduled(first_billing_month,bill_day) due,
     motel.scheduled(first_billing_month,bill_day)>(now() at time zone 'Asia/Ho_Chi_Minh')::date future
     from motel.leases where id=$1`, [lid],
  )
  assert.equal(dates.future, true)
  assert.equal((await db.query('select count(*)::int n from motel.schedule($1,$2)',
    [lid, dates.due])).rows[0].n, 1)
})

test('negative invoice remains a readable review draft and cannot be issued', async () => {
  const [first, second] = await scenario('2.6A', 328, 1, 0)
  await provisional(first, 9, 0)
  await command('save_reading', { ...period(second, 0), kind: 'water', reading: 328 })
  await command('save_reading', { ...period(second, 1), kind: 'electricity', reading: 0 })
  const context = await call('get_billing_context', { lid: (
    await db.query('select lease_id from motel.periods where id=$1', [second])
  ).rows[0].lease_id })
  assert(context.find((row) => row.id === second).lines.some((line) =>
    line.kind === 'water_review' && line.basis.review_reason === 'negative_total'))
  await assert.rejects(command('issue_invoice', period(second, 2)), /reconciliation_credit_exceeds_invoice/)
})

test('different water rate blocks automatic monetary settlement', async () => {
  const [first, second] = await scenario('2.7A', 328, 1)
  await provisional(first, 9, 0)
  const { rows: [p] } = await db.query('select lease_id,rate_id,scheduled_on from motel.periods where id=$1', [second])
  await db.query('update motel.lease_rates set valid_to=$2 where id=$1', [p.rate_id, p.scheduled_on])
  const { rows: [rate] } = await db.query(
    `insert into motel.lease_rates(lease_id,valid_from,rent,electric_price,water_price,
     internet_unit_price,internet_lines,fixed_fee)
     values($1,$2,2000000,4000,16000,0,0,0) returning id`,
    [p.lease_id, p.scheduled_on],
  )
  await db.query('update motel.periods set rate_id=$2 where id=$1', [second, rate.id])
  await command('save_reading', { ...period(second, 0), kind: 'water', reading: 345 })
  await command('save_reading', { ...period(second, 1), kind: 'electricity', reading: 0 })
  await assert.rejects(command('issue_invoice', period(second, 2)), /reconciliation_rate_review/)
})
