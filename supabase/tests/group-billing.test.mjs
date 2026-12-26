import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uuid } from 'node:crypto'
import { account, api, connect } from './local.mjs'

const db = await connect()
const owner = api()
const anonymous = api()
const call = async (name, args = {}, client = owner) => {
  const { data, error } = await client.rpc(name, args)
  if (error) throw Error(error.message)
  return data
}
let code, lid, pid
before(async () => {
  const credentials = await account(db, 'owner')
  const { error } = await owner.auth.signInWithPassword(credentials)
  if (error) throw error
  const room = (await call('get_room_overview')).find((r) => r.kind === 'regular' && !r.lease)
  assert(room)
  code = room.code
  const lease = await call('open_lease', { k: uuid(), p: {
    room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách nhóm thử',
    others: [], confirmed: true, deposit: 2500000, rent: 2000000,
    electricity: 0, water: 0, electricPrice: 4000, waterPrice: 15000,
    internetPrice: 80000, lines: 1, fixed: 0,
  } })
  lid = lease.lease
  ;[pid] = await call('ensure_period', { k: uuid(), lid, billing_month: '2024-12-01' })
})
after(async () => db.end())

test('T09: group read is owner only, route ordered and has no waiting position', async () => {
  const { error } = await anonymous.rpc('get_group_billing_context')
  assert(error)
  const groups = await call('get_group_billing_context')
  assert(groups.some((r) => r.code === code && r.lease === lid && r.periods.some((p) => p.id === pid)))
  assert(groups.every((r) => r.code && r.room && r.periods))
  const waiting = (await db.query("select id from motel.rooms where room_kind='waiting'")).rows[0].id
  assert(!groups.some((r) => r.room === waiting))
})

test('T10/T20: changed draft fails independently, confirmed issue is read back once', async () => {
  const start = (await call('get_group_billing_context')).find((r) => r.lease === lid).periods.find((p) => p.id === pid)
  await call('save_reading', { k: uuid(), pid, v: start.version, kind: 'electricity', reading: 100 })
  await call('save_reading', { k: uuid(), pid, v: start.version + 1, kind: 'water', reading: 8 })
  const before = (await call('get_group_billing_context')).find((r) => r.lease === lid).periods.find((p) => p.id === pid)
  assert.equal(before.version, start.version + 2)
  assert.equal(before.invoice, null)
  await call('save_draft_charges', { k: uuid(), pid, v: before.version, overrides: { reason: 'Kiểm tra nhóm', other: 1000 } })
  const { error } = await owner.rpc('issue_invoice', { k: uuid(), pid, v: before.version })
  assert.match(error?.message ?? '', /stale_draft/)
  const issued = await call('issue_invoice', { k: uuid(), pid, v: before.version + 1 })
  const fresh = (await call('get_group_billing_context')).find((r) => r.lease === lid).periods.find((p) => p.id === pid)
  assert.equal(fresh.invoice, issued.invoice)
  const detail = await call('get_invoice_detail', { iid: issued.invoice })
  assert.equal(detail.state, 'issued')
  assert.equal(detail.received, null)
  assert.equal(detail.due, null)
  assert.equal((await db.query('select count(*)::int n from motel.invoices where period_id=$1 and state=$2', [pid, 'issued'])).rows[0].n, 1)
})
