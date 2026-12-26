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
before(async () => {
  const secret = await account(db, 'owner')
  const { error } = await owner.auth.signInWithPassword(secret)
  if (error) throw error
  const room = (await call('get_room_overview', {})).find((r) => r.code === '5A')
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
  assert.equal((await db.query('select count(*)::int n from motel.water_settlements where invoice_id=$1', [invoice])).rows[0].n, 1)
})

test('T33: replacement preserves two meter segments and zero new start', async () => {
  const room = (await call('get_room_overview', {})).find((r) => r.code === '6A')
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
