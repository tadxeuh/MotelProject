import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uuid } from 'node:crypto'
import { account, api, connect } from './local.mjs'

const db = await connect(),
  a = await connect(),
  b = await connect()
const owner = api()
let lease, first, second, third, invoice, revision, opening, receipt, token
const one = async (sql, args) => (await db.query(sql, args)).rows[0]
const call = async (name, args, client = owner) => {
  const { data, error } = await client.rpc(name, args)
  if (error) throw Error(error.message)
  return data
}
const command = (name, args, k = uuid()) => call(name, { k, ...args })
const reading = (pid, v, kind, value) =>
  command('save_reading', { pid, v, kind, reading: value })
const detail = (iid) => call('get_invoice_detail', { iid })
const issue = (pid, v) => command('issue_invoice', { pid, v })
const base = (pid, v) => ({ pid, v })
const allocate = (id, invoice, amount) => ({ id, invoice, amount })
const payment = (amount, allocations) => ({
  lid: lease,
  p: { amount, allocations, method: 'cash' },
})
const secret = await account(db, 'owner')
const rooms = async () => call('get_room_overview')
before(async () => {
  const { data, error } = await owner.auth.signInWithPassword(secret)
  if (error) throw error
  token = data.session.access_token
  const claims = Buffer.from(token.split('.')[1], 'base64url').toString()
  for (const c of [a, b]) {
    await c.query("select set_config('request.jwt.claims',$1,false)", [claims])
    await c.query('set role authenticated')
  }
  const room = (await rooms()).find((r) => r.code === 'A3')
  const payload = {
    room: room.id,
    started: '2024-11-15T10:00:00+07:00',
    primary: 'Khách BILLING thử',
    others: [],
    confirmed: true,
    deposit: 2500000,
    rent: 2000000,
    electricity: 400,
    water: 330,
    electricPrice: 4000,
    waterPrice: 15000,
    internetPrice: 80000,
    lines: 1,
    fixed: 0,
  }
  const retired = await command('open_lease', {
    p: { ...payload, water: 328, started: '2024-09-15T10:00:00+07:00' },
  })
  const [oldPeriod] = await command('ensure_period', {
    lid: retired.lease,
    billing_month: '2024-10-01',
  })
  await reading(oldPeriod, 0, 'water', 328)
  await reading(oldPeriod, 1, 'electricity', 400)
  await issue(oldPeriod, 2)
  await db.query(
    "update motel.leases set status='closed',ends_at='2024-11-14T10:00:00+07:00' where id=$1",
    [retired.lease],
  )
  assert.equal(
    (
      await call('get_handover_context', {
        rid: room.id,
        started: payload.started,
      })
    ).water.value,
    328,
  )
  await assert.rejects(
    command('open_lease', { p: { ...payload, water: 320 } }),
    /handover_decreased/,
  )
  const equal = await command('open_lease', {
    p: { ...payload, water: 328, started: '2024-11-14T12:00:00+07:00' },
  })
  await db.query(
    "update motel.leases set status='closed',ends_at='2024-11-15T09:00:00+07:00' where id=$1",
    [equal.lease],
  )
  const result = await command('open_lease', { p: payload })
  lease = result.lease
  ;[first, second, third] = await command('ensure_period', {
    lid: lease,
    billing_month: '2025-02-01',
  })
  opening = (
    await one(
      "insert into motel.opening_balances(lease_id,as_of_date,amount_signed,source_ref,verified_at) values($1,'2024-11-15',200000,$2,now()) returning id",
      [lease, uuid()],
    )
  ).id
})
after(async () => Promise.all([a, b, db].map((c) => c.end())))

// Real lease-lock or command-key contention, with the same actor on two DB connections.
async function race(sql, left, right) {
  await a.query('begin')
  try {
    const winner = (await a.query(sql, left)).rows[0].result
    const loser = b.query(sql, right).then(
      (r) => r.rows[0].result,
      (e) => e,
    )
    const deadline = Date.now() + 5000
    while (
      !(
        await one('select $1::int=any(pg_blocking_pids($2)) waiting', [
          a.processID,
          b.processID,
        ])
      ).waiting
    ) {
      assert(Date.now() < deadline, 'second connection never blocked')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    await a.query('commit')
    return [winner, await loser]
  } finally {
    await a.query('rollback')
  }
}
test('T21/T23/T24: route follows catalog, keeps oldest due work and independent meter status', async () => {
  const route = await call('get_reading_route')
  assert(route.every((stop) => stop.code && stop.routeOrder > 0))
  assert.equal(new Set(route.map((stop) => stop.room)).size, route.length)
  assert(!route.some((stop) => stop.code === null))
  const catalog = (await db.query(
    "select code from motel.rooms where room_kind='regular' order by route_order",
  )).rows.map((row) => row.code)
  assert.equal(catalog.length, 50)
  assert.equal((await one("select count(*)::int n from motel.rooms where room_kind='waiting'")).n, 1)
  const positions = route.map((stop) => catalog.indexOf(stop.code))
  assert(positions.every((position, index) => index === 0 || position > positions[index - 1]))
  const sample = ['1', '4', '8', '2A', '7A', '1.1', '1.6', '1.7A',
    '2.1A', '2.6A', 'A1', 'A4', '2B', '1.3B']
  assert.deepEqual(sample.toSorted((left, right) =>
    catalog.indexOf(left) - catalog.indexOf(right)), sample)
  const beforeGroupA = sample.filter((code) => code !== 'A1' && code !== 'A4')
  assert.equal(beforeGroupA.length, 12)
  assert.equal(beforeGroupA[beforeGroupA.indexOf('2.6A') + 1], '2B')
  const current = route.find((stop) => stop.lease === lease)
  assert.equal(current?.period, first)
  assert.equal(current?.electricity, 'missing')
  assert.equal(current?.water, 'missing')
  assert.equal(current?.readiness, 'not_ready')
})
test('T25: handover, integer-only and partial readings, late date and contract override', async () => {
  assert.equal(
    (await call('get_billing_context', { lid: lease }))[0].water,
    330,
  )
  await assert.rejects(reading(second, 0, 'water', 339), /reconcile_baseline/)
  await assert.rejects(reading(first, 0, 'water', 339.5), /invalid_reading/)
  await assert.rejects(reading(first, 0, 'water', 329), /reading_decreased/)
  await reading(first, 0, 'water', 339)
  await assert.rejects(issue(first, 1), /missing_readings/)
  await assert.rejects(reading(first, 0, 'electricity', 400), /stale_draft/)
  await reading(first, 1, 'electricity', 400)
  await assert.rejects(
    command('save_draft_charges', {
      ...base(first, 2),
      overrides: { rent: 1, reason: 'thử' },
    }),
    /duplicate_rent_warning/,
  )
  const draft = (await call('get_billing_context', { lid: lease }))[0]
  assert.equal(draft.lines.find((x) => x.kind === 'water').quantity, 9)
  assert.equal(draft.lines[0].amount, 0)
  assert.equal(draft.lines.find((x) => x.kind === 'internet').amount, 80000)
  await command('save_draft_charges', {
    ...base(first, 2),
    overrides: { rent: 0, reason: 'Đối chiếu' },
  })
  const firstInvoice = (await issue(first, 3)).invoice
  assert.equal((await detail(firstInvoice)).snapshot.month, '2024-12-01')
  assert.equal(
    (
      await one('select rent::int from motel.lease_rates where lease_id=$1', [
        lease,
      ])
    ).rent,
    2000000,
  )
  // Settle the first regular (135k water and 80k Internet) to isolate T05 and T06.
  await command(
    'record_payment',
    payment(215000, [allocate(first, firstInvoice, 215000)]),
  )
})
test('T05: 2.600.000 in draft and immutable snapshot; simultaneous issue', async () => {
  await reading(second, 0, 'electricity', 500)
  await reading(second, 1, 'water', 347)
  const draft = (await call('get_billing_context', { lid: lease }))[1]
  assert.equal(draft.projection.payable, 2800000)
  assert.equal(draft.projection.opening, 200000)
  assert.equal(draft.projection.paid, 0)
  const adjusted = {
    rent: 2000000,
    electricity: -1000,
    water: 2000,
    internet: -3000,
    fixed: 4000,
    other: 5000,
    discount: 7000,
    reason: 'Điều chỉnh thử',
  }
  await assert.rejects(
    command('save_draft_charges', {
      pid: second,
      v: 2,
      overrides: { ...adjusted, reason: '' },
    }),
    /reason_required/,
  )
  await command('save_draft_charges', {
    pid: second,
    v: 2,
    overrides: adjusted,
  })
  const changed = (await call('get_billing_context', { lid: lease }))[1]
  assert.equal(changed.projection.total, 2600000)
  assert.deepEqual(
    changed.lines
      .filter((x) => x.kind.startsWith('adjust_'))
      .map((x) => x.amount),
    [-1000, 2000, -3000, 4000, 5000, -7000],
  )
  assert.equal(changed.lines.find((x) => x.kind === 'water').end, 347)
  assert.equal(changed.lines.find((x) => x.kind === 'water').unit_price, 15000)
  await command('save_draft_charges', { pid: second, v: 3, overrides: {} })
  assert.equal(
    draft.lines.reduce((sum, item) => sum + item.amount, 0),
    2600000,
  )
  const [result, conflict] = await race(
    'select public.issue_invoice($1,$2,4) result',
    [uuid(), second],
    [uuid(), second],
  )
  assert.match(conflict.message, /stale_draft/)
  invoice = result.invoice
  const snapshot = (await detail(invoice)).snapshot
  assert.equal(snapshot.total, 2600000)
  assert.equal(snapshot.payable, 2800000)
  assert.equal(snapshot.payable_words, 'Hai triệu tám trăm nghìn đồng')
  assert.equal(snapshot.property, 'SheetProjMotel')
  assert.equal(snapshot.tenant, 'Khách BILLING thử')
  assert.equal(snapshot.contract_on, '2024-11-15')
  assert.match(snapshot.issued_on, /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(snapshot.rent_from, '2024-12-15')
  assert.equal(snapshot.rent_to, '2025-01-15')
  await assert.rejects(
    db.query(
      'update motel.invoice_lines set reading_id=(select id from motel.readings where period_id=$1 limit 1) where invoice_id=$2',
      [first, invoice],
    ),
    /reading_period_mismatch/,
  )
})
test('T16: failed allocation rolls back payment, allocations, audit and key', async () => {
  const key = uuid()
  const count = () =>
    one('select count(*)::int n from motel.payments where lease_id=$1', [lease])
  const before = await count()
  await assert.rejects(
    command(
      'record_payment',
      payment(10, [
        allocate(second, invoice, 1),
        allocate(second, invoice, 10),
      ]),
      key,
    ),
    /invalid_allocation/,
  )
  assert.deepEqual(await count(), before)
  assert.equal(
    await one('select * from motel.command_keys where request_key=$1', [key]),
    undefined,
  )
  assert.equal(
    await one('select * from motel.audit_events where request_key=$1', [key]),
    undefined,
  )
})
test('T06/T29: same payment replay, chosen period and nợ cũ', async () => {
  const k = uuid(),
    p = payment(1000000, [allocate(second, invoice, 1000000)]).p
  const [result, replay] = await race(
    'select public.record_payment($1,$2,$3) result',
    [k, lease, p],
    [k, lease, p],
  )
  assert.deepEqual(replay, result)
  receipt = result.payment
  const data = await detail(invoice)
  assert.equal(data.leaseBalance, 1800000)
  assert.equal(data.balance, 1600000)
  assert.equal(data.targets.find((t) => t.id === opening).balance, 200000)
})
test('T27/T34: keep or reset deadline, immutable snapshot and reversal after revision', async () => {
  // A historical issuance fixture to exercise 19/12 → 26/12.
  await db.query(
    "update motel.invoices set issued_at='2024-12-18T12:00:00+07:00',billing_snapshot=jsonb_set(billing_snapshot,'{issued_on}',to_jsonb('2024-12-18'::text)) where id=$1",
    [invoice],
  )
  await assert.rejects(
    command('mark_received', {
      iid: invoice,
      received: '2024-12-17T23:59:59+07:00',
    }),
    /invalid_received/,
  )
  await assert.rejects(
    command('mark_received', {
      iid: invoice,
      received: '2999-12-17T00:00:00+07:00',
    }),
    /invalid_received/,
  )
  const received = '2024-12-19T20:00:00+07:00'
  assert.equal((await detail(invoice)).overdue, false)
  assert.equal(
    (await command('mark_received', { iid: invoice, received })).due,
    '2024-12-26',
  )
  assert.equal(
    (
      await command('mark_received', {
        iid: invoice,
        received: '2024-12-22T20:00:00+07:00',
      })
    ).due,
    '2024-12-26',
  )
  assert.equal((await detail(invoice)).overdue, true)
  const old = (await detail(invoice)).snapshot
  const revised = await command('revise_invoice', {
    iid: invoice,
    overrides: { rent: 1900000, reason: 'Giảm thử' },
  })
  let data = await detail(revised.invoice)
  assert.equal(data.due, '2024-12-26')
  assert.equal(data.balance, 1500000)
  assert.deepEqual((await detail(invoice)).snapshot, old)
  await command('reverse_payment', {
    lid: lease,
    p: { payment: receipt, reason: 'Đảo thử' },
  })
  assert.equal((await detail(revised.invoice)).balance, 2500000)
  revision = (
    await command('revise_invoice', {
      iid: revised.invoice,
      keep_due: false,
      overrides: { rent: 2000000, reason: 'Kiểm bản mới' },
    })
  ).invoice
  const reset = await detail(revision)
  assert.equal(reset.due, null)
  await assert.rejects(
    command('mark_received', { iid: revision, received }),
    /invalid_received/,
  )
  const today = reset.snapshot.issued_on
  assert.equal(
    (
      await command('mark_received', {
        iid: revision,
        received: today + 'T00:00:00+07:00',
      })
    ).due,
    (await one('select ($1::date+7)::text expected_due', [today])).expected_due,
  )
  assert.equal(
    (
      await one(
        "select count(*)::int n from motel.invoices where period_id=$1 and state='issued'",
        [second],
      )
    ).n,
    1,
  )
})
test('T30: receipt, concurrent credit, refund and reject reversal shortfall', async () => {
  const result = await command(
    'record_payment',
    payment(3000000, [
      allocate(second, revision, 2600000),
      allocate(opening, null, 200000),
    ]),
  )
  assert.equal((await detail(revision)).credit, 200000)
  await reading(third, 0, 'electricity', 500)
  await reading(third, 1, 'water', 347)
  const next = (await issue(third, 2)).invoice
  const before = (await detail(next)).leaseBalance
  const p = {
    amount: 100000,
    reason: 'Dùng dư thử',
    allocations: [allocate(third, next, 100000)],
  }
  const [credit, denied] = await race(
    'select public.apply_credit($1,$2,$3) result',
    [uuid(), lease, p],
    [uuid(), lease, { ...p, amount: 200000 }],
  )
  assert.ok(credit.payment)
  assert.match(denied.message, /credit_unavailable/)
  assert.equal((await detail(next)).leaseBalance, before)
  const args = {
    lid: lease,
    p: { amount: 100000, method: 'cash', reason: 'Hoàn thử' },
  }
  const k = uuid()
  assert.deepEqual(
    await command('refund_credit', args, k),
    await command('refund_credit', args, k),
  )
  assert.equal((await detail(next)).credit, 0)
  const revisedEarlier = await command('revise_invoice', {
    iid: revision,
    overrides: { rent: 2000000, reason: 'Đối chiếu kỳ cũ' },
  })
  assert.equal((await detail(revisedEarlier.invoice)).snapshot.prior, 0)
  assert.ok((await detail(next)).balance > 0)

  await assert.rejects(command('refund_credit', args), /credit_unavailable/)
  await assert.rejects(
    command('reverse_payment', {
      lid: lease,
      p: { payment: result.payment, reason: 'Đảo vượt dư' },
    }),
    /credit_unavailable/,
  )
})
test('Zero is an actual reading; stale Auth must be reconfirmed', async () => {
  const room = (await rooms()).find((r) => r.code === 'A4')
  const { lease: lid } = await command('open_lease', {
    p: {
      room: room.id,
      started: '2024-11-15T10:00:00+07:00',
      primary: 'Mốc 0',
      others: [],
      confirmed: true,
      deposit: 0,
      rent: 0,
      electricity: 0,
      water: 0,
      electricPrice: 4000,
      waterPrice: 15000,
      internetPrice: 0,
      lines: 0,
      fixed: 0,
    },
  })
  const [pid] = await command('ensure_period', {
    lid,
    billing_month: '2024-12-01',
  })
  await reading(pid, 0, 'water', 0)
  await reading(pid, 1, 'electricity', 0)
  const { invoice: iid } = await issue(pid, 2)
  assert.equal((await detail(iid)).snapshot.total, 0)
  const session = JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url'),
  ).session_id
  await db.query(
    "update auth.sessions set created_at=now()-interval '6 minutes' where id=$1",
    [session],
  )
  await assert.rejects(
    command('revise_invoice', { iid, overrides: { rent: 0, reason: 'test' } }),
    /reauth_required/,
  )
  await db.query('update auth.sessions set created_at=now() where id=$1', [
    session,
  ])
})
test('Overview separates missing readings and review-ready rooms', async () => {
  const started = await one(
    "select (date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')-interval '1 month')::date::text d",
  )
  const catalog = await rooms()
  const room = catalog.find((r) => r.code === 'A2')
  const result = await command('open_lease', {
    p: {
      room: room.id,
      started: started.d + 'T00:00:00+07:00',
      primary: 'Chờ duyệt',
      others: [],
      confirmed: true,
      deposit: 0,
      rent: 0,
      electricity: 0,
      water: 0,
      electricPrice: 0,
      waterPrice: 0,
      internetPrice: 0,
      lines: 0,
      fixed: 0,
    },
  })
  // This task tests reporting, using only the first schedule even on date-overflow boundaries.
  const firstMonth = (
    await one(
      'select first_billing_month::text d from motel.leases where id=$1',
      [result.lease],
    )
  ).d
  const [pid] = await command('ensure_period', {
    lid: result.lease,
    billing_month: firstMonth,
  })
  assert.ok(pid)
  assert.ok((await rooms()).find((r) => r.id === room.id).next)
  await reading(pid, 0, 'electricity', 0)
  await reading(pid, 1, 'water', 0)
  const latest = await rooms()
  assert.equal(latest.length, 51)
  assert.equal(latest.filter((r) => r.kind === 'regular').length, 50)
  assert.ok(latest.find((r) => r.id === room.id).ready)
  assert.equal(latest.find((r) => r.id === room.id).next, null)
})
test('Owner boundary, duplicate bank reference and revoked session', async () => {
  const tenant = api()
  await tenant.auth.signInWithPassword(await account(db, 'tenant'))
  await assert.rejects(call('get_invoice_detail', { iid: invoice }, tenant))
  await assert.rejects(
    a.query('update motel.payments set amount=1'),
    /permission denied/,
  )
  const args = {
    lid: lease,
    p: { amount: 1, method: 'bank', reference: 'TEST-ONE' },
  }
  await command('record_payment', args)
  await assert.rejects(command('record_payment', args), /duplicate key/)
  await owner.auth.signOut()
  await assert.rejects(call('get_invoice_detail', { iid: invoice }, api(token)))
})
