import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uuid } from 'node:crypto'
import { account, api, connect } from './local.mjs'

const db = await connect()
const owner = api()
const anon = api()
const call = async (name, args = {}, client = owner) => {
  const { data, error } = await client.rpc(name, args)
  if (error) throw Error(error.message)
  return data
}
const command = (name, args, k = uuid()) => call(name, { k, ...args })
let rooms
before(async () => {
  const credentials = await account(db, 'owner')
  const { error } = await owner.auth.signInWithPassword(credentials)
  if (error) throw error
  const catalog = await call('get_room_overview')
  rooms = ['1.3', '1.4'].map(code => catalog.find(r => r.code === code && r.condition === 'ready' && !r.lease))
  assert(rooms.every(Boolean), 'Checkout fixtures are reserved for this suite')
})
after(async () => db.end())

async function lease(room, deposit) {
  const started = new Date(Date.now() - 2 * 86400000).toISOString()
  const result = await command('open_lease', { p: {
    room: room.id, started, primary: 'Khách trả phòng thử', others: [],
    confirmed: true, deposit, rent: 2500000,
    electricity: 0, water: 0, electricPrice: 4000,
    waterPrice: 15000, internetPrice: 80000, lines: 1, fixed: 0,
  } })
  return result.lease
}
const draft = { electricity: 100, water: 10, cleaning: 150000, reason: 'Vệ sinh theo bàn giao' }

test('T31: partial checkout bills utilities and cleaning once, offset and actual refund once', async () => {
  const lid = await lease(rooms[0], 2500000)
  const { error: denied } = await anon.rpc('get_checkout_context', { lid })
  assert(denied)
  const { error: deniedWrite } = await anon.rpc('open_checkout', { k: uuid(), lid, p: draft })
  assert(deniedWrite)
  const checkoutKey = uuid()
  const opened = await command('open_checkout', { lid, p: draft }, checkoutKey)
  assert.equal(opened.total, 700000)
  assert.deepEqual(await command('open_checkout', { lid, p: draft }, checkoutKey), opened)
  const context = await call('get_checkout_context', { lid })
  assert.equal(context.deposit, 2500000)
  assert.equal(context.balance, 700000)
  const checkout = context.targets.find((t) => t.invoice === opened.invoice)
  assert.equal(checkout.balance, 700000)
  const detail = await call('get_invoice_detail', { iid: opened.invoice })
  assert.equal(detail.snapshot.lines.some((line) => line.kind === 'rent' && line.amount > 0), false)
  assert.equal(detail.snapshot.lines.find((line) => line.kind === 'cleaning').amount, 150000)
  await assert.rejects(command('settle_deposit', { lid, p: {
    allocations: [{ id: checkout.id, invoice: opened.invoice, amount: 700000 }],
    refund: 1800000, method: 'cash', refund_confirmed: false,
  } }), /refund_not_confirmed/)
  const settleKey = uuid()
  const payment = { allocations: [{ id: checkout.id, invoice: opened.invoice, amount: 700000 }],
    refund: 1800000, method: 'cash', refund_confirmed: true }
  const settled = await command('settle_deposit', { lid, p: payment }, settleKey)
  assert.deepEqual(await command('settle_deposit', { lid, p: payment }, settleKey), settled)
  assert.equal(settled.deposit, 0)
  assert.equal((await call('get_checkout_context', { lid })).balance, 0)
  await assert.rejects(command('complete_handover', { lid, mode: 'collect_full', reason: '', room_condition: 'maintenance', early_approved: false }), /early_checkout_approval_required/)
  const done = await command('complete_handover', { lid, mode: 'collect_full', reason: '', room_condition: 'maintenance', early_approved: true })
  assert.equal(done.debt, 0)
  const row = (await db.query('select status,ends_at from motel.leases where id=$1', [lid])).rows[0]
  assert.equal(row.status, 'closed')
  assert(row.ends_at)
  assert.equal((await db.query("select count(*)::int n from motel.deposits where lease_id=$1 and kind='refund'", [lid])).rows[0].n, 1)
})

test('T31/T35: owner can explicitly close with debt and reason, no duplicate offset', async () => {
  const lid = await lease(rooms[1], 100000)
  const opened = await command('open_checkout', { lid, p: draft })
  const first = (await call('get_checkout_context', { lid })).targets.find((t) => t.invoice === opened.invoice)
  await assert.rejects(command('settle_deposit', { lid, p: {
    allocations: [], refund: 100000, method: 'cash', refund_confirmed: true,
  } }), /refund_with_debt_review/)
  const settlement = { lid, p: {
    allocations: [{ id: first.id, invoice: opened.invoice, amount: 100000 }], refund: 0,
  } }
  const raced = await Promise.allSettled([
    command('settle_deposit', settlement), command('settle_deposit', settlement),
  ])
  assert.equal(raced.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(raced.filter((r) => r.status === 'rejected').length, 1)
  assert.equal((await db.query("select count(*)::int n from motel.deposits where lease_id=$1 and kind='offset'", [lid])).rows[0].n, 1)
  await assert.rejects(command('complete_handover', { lid, mode: 'collect_full', reason: '', room_condition: 'ready', early_approved: true }), /debt_unresolved/)
  await assert.rejects(command('complete_handover', { lid, mode: 'allow_debt', reason: '', room_condition: 'ready', early_approved: true }), /debt_unresolved/)
  const result = await command('complete_handover', { lid, mode: 'allow_debt', reason: 'Chủ đồng ý khách trả sau', room_condition: 'ready', early_approved: true })
  assert.equal(result.debt, 600000)
  const event = (await db.query('select mode,reason,debt_at_close,condition from motel.checkout_events where lease_id=$1', [lid])).rows[0]
  assert.equal(event.mode, 'allow_debt')
  assert.equal(event.debt_at_close, '600000')
  assert.equal(event.condition, 'ready')
  assert.equal((await call('get_checkout_context', { lid })).balance, 600000)
  // New tenant starts after the historical lease, with independent balance.
  const newLease = await command('open_lease', { p: {
    room: rooms[1].id, started: new Date().toISOString(), primary: 'Khách mới độc lập',
    others: [], confirmed: true, deposit: 100000, rent: 2500000,
    electricity: 100, water: 10, electricPrice: 4000, waterPrice: 15000,
    internetPrice: 80000, lines: 1, fixed: 0,
  } })
  const tenant = api()
  assert.equal((await tenant.auth.signInWithPassword(await account(db, 'tenant'))).error, null)
  await assert.rejects(call('get_owner_receivables', {}, tenant))
  await assert.rejects(call('get_owner_receivables', {}, anon))
  const old = (await call('get_owner_receivables')).closed.find(r => r.id === lid)
  assert.equal(old.balance, 600000)
  const newBalance = (await call('get_checkout_context', { lid: newLease.lease })).balance
  const payment = { amount: 400000, method: 'cash', allocations: [{ id: first.id, invoice: opened.invoice, amount: 400000 }] }
  const args = { lid, p: payment }
  await assert.rejects(call('collect_closed_debt', { k: uuid(), ...args }, tenant))
  await assert.rejects(command('collect_closed_debt', { lid: newLease.lease, p: payment }), /closed_lease_required/)
  const k1 = uuid(), k2 = uuid()
  const race = await Promise.allSettled([command('collect_closed_debt', args, k1), command('collect_closed_debt', args, k2)])
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  const winner = race[0].status === 'fulfilled' ? k1 : k2
  const receipt = race.find(r => r.status === 'fulfilled').value
  assert.deepEqual(await command('collect_closed_debt', args, winner), receipt)
  assert.equal((await call('reconcile_mt02_command', { op: 'collect_closed_debt', k: winner })).committed, true)
  assert.equal((await call('get_owner_receivables')).closed.find(r => r.id === lid).balance, 200000)
  await assert.rejects(command('collect_closed_debt', args), /closed_debt_exceeded/)
  await command('collect_closed_debt', { lid, p: { ...payment, amount: 200000, allocations: [{ id: first.id, invoice: opened.invoice, amount: 200000 }] } })
  assert.equal((await call('get_checkout_context', { lid })).balance, 0)
  assert.equal((await call('get_owner_receivables')).closed.some(r => r.id === lid), false)
  assert.equal((await call('get_checkout_context', { lid: newLease.lease })).balance, newBalance)
})
