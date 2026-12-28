import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uuid } from 'node:crypto'
import { account, api, connect } from './local.mjs'

const db = await connect()
const owner = api()
const call = async (name, args = {}, client = owner) => {
 const { data, error } = await client.rpc(name, args)
 if (error) throw Error(error.message)
 return data
}
const cmd = (name, args) => call(name, { k: uuid(), ...args })
let lid, period, invoice
before(async () => {
 assert.equal((await owner.auth.signInWithPassword(await account(db, 'owner'))).error, null)
 const room = (await call('get_room_overview')).find(r => r.code === '1.5' && !r.lease && r.condition === 'ready')
 assert(room, 'Monthly report fixture room reserved')
 const opened = await cmd('open_lease', { p: { room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách báo cáo thử', others: [], confirmed: true,
 deposit: 2500000, rent: 2000000, electricity: 0, water: 0, electricPrice: 4000, waterPrice: 15000, internetPrice: 80000, lines: 1, fixed: 0 } })
 lid=opened.lease
 // Only synthetic timestamps are shifted to exercise historical boundaries.
 await db.query("update motel.invoices set issued_at='2024-11-15T10:00:00+07:00' where id=$1",[opened.invoice])
 await db.query("update motel.deposits set occurred_at='2024-11-15T10:00:00+07:00' where lease_id=$1",[lid])
 await db.query("update motel.payments set received_at='2024-11-15T10:00:00+07:00' where lease_id=$1",[lid])
 await db.query("update motel.allocations set applied_at='2024-11-15T10:00:00+07:00' where payment_id in(select id from motel.payments where lease_id=$1)",[lid])
 ;[period]=await cmd('ensure_period',{lid,billing_month:'2024-12-01'})
 await cmd('save_reading',{pid:period,v:0,kind:'electricity',reading:100})
 await cmd('save_reading',{pid:period,v:1,kind:'water',reading:8})
 invoice=(await cmd('issue_invoice',{pid:period,v:2})).invoice
 await db.query("update motel.invoices set issued_at='2025-01-02T00:05:00+07:00' where id=$1",[invoice])
 await cmd('mark_received',{iid:invoice,received:'2025-01-02T12:00:00+07:00'})
 const receipt=await cmd('record_payment',{lid,p:{amount:100000,method:'cash',allocations:[{id:period,invoice,amount:100000}]}})
 await db.query("update motel.payments set received_at='2025-01-03T10:00:00+07:00' where id=$1",[receipt.payment])
 await db.query("update motel.allocations set applied_at='2025-01-03T10:00:00+07:00' where payment_id=$1",[receipt.payment])
 const revision=await cmd('revise_invoice',{iid:invoice,overrides:{other:50000,reason:'Điều chỉnh thử'}})
 await db.query("update motel.invoices set issued_at='2025-02-01T00:01:00+07:00' where id=$1",[revision.invoice])
})
after(async()=>db.end())
const report = month => call('get_owner_month_report',{report_month:month})
const row = async month => (await report(month)).rows.find(r=>r.lease_id===lid)

test('T01: nominal December invoice issued January uses issue date, February revision only changes delta',async()=>{
 const november=await row('2024-11-01')
 assert.equal(november.charges,2000000)
 assert.equal(november.cash_received,2000000)
 assert.equal(november.closing_balance,0)
 assert.equal(november.deposit_received,2500000)
 assert.equal(november.deposit_held,2500000)
 const dec=await row('2024-12-01')
 assert.equal(dec.charges,0)
 assert.equal(dec.cash_received,0)
 assert.equal(dec.closing_balance,0)
 assert.equal(dec.deposit_received,0)
 const jan=await row('2025-01-01')
 assert.equal(jan.opening_balance,0)
 assert.equal(jan.charges,600000)
 assert.equal(jan.cash_received,100000)
 assert.equal(jan.closing_balance,500000)
 assert.equal(jan.overdue,500000)
 const feb=await row('2025-02-01')
 assert.equal(feb.opening_balance,500000)
 assert.equal(feb.charges,50000)
 assert.equal(feb.cash_received,0)
 assert.equal(feb.closing_balance,550000)
 assert.equal(feb.overdue,550000)
})

test('T02: owner only, report balance equation, current snapshot matches receivables',async()=>{
 const tenant=api()
 assert.equal((await tenant.auth.signInWithPassword(await account(db,'tenant'))).error,null)
 await assert.rejects(call('get_owner_month_report',{report_month:'2025-01-01'},tenant))
 await assert.rejects(call('get_owner_month_report',{report_month:'2025-01-01'},api()))
 await assert.rejects(report('2025-01-02'),/invalid_report_month/)
 const current=(await db.query("select date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date::text as report_month")).rows[0].report_month
 const s=(await report(current)).summary
 const live=(await call('get_owner_receivables')).summary
 assert.equal(s.closing_balance,s.opening_balance+s.imported_opening+s.charges-s.cash_received-s.deposit_applied)
 assert.equal(s.net_due,live.net_due)
 assert.equal(s.net_credit,live.net_credit)
 assert.equal(s.target_due,live.allocated_due)
 assert.equal(s.overdue,live.overdue)
 const held=await db.query("select coalesce(sum(case when kind in ('opening','receipt') then amount else -amount end),0)::text amount from motel.deposits")
 assert.equal(s.deposit_held,Number(held.rows[0].amount))
})
