import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uuid } from 'node:crypto'
import { connect, account, api } from './local.mjs'

const db = await connect(),
  a = await connect(),
  b = await connect()
const owner = api(),
  tenant = api()
let rooms, first, second, token, tenantToken, uid, firstKey, payload
const one = async (sql, args) => (await db.query(sql, args)).rows[0]
const input = (code) => ({
  room: rooms.find((r) => r.code === code).id,
  started: '2024-11-15T10:00:00+07:00',
  primary: 'Đại diện thử',
  others: [],
  confirmed: true,
  deposit: 2500000,
  rent: 2500000,
  electricity: 12,
  water: 0,
  electricPrice: 4000,
  waterPrice: 25000,
  internetPrice: 100000,
  lines: 1,
  fixed: 0,
})
async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args)
  if (error) throw new Error(error.message)
  return data
}
async function login(client, role) {
  const { data, error } = await client.auth.signInWithPassword(
    await account(db, role),
  )
  if (error) throw error
  return data.session.access_token
}
const claims = (jwt) => Buffer.from(jwt.split('.')[1], 'base64url').toString()
before(async () => {
  token = await login(owner, 'owner')
  tenantToken = await login(tenant, 'tenant')
  uid = JSON.parse(claims(token)).sub
  rooms = await rpc(owner, 'get_room_overview')
  assert.equal(rooms.length, 51)
  assert.equal(rooms.at(-1).kind, 'waiting')
  assert.equal(rooms.at(-1).code, null)
  for (const c of [a, b]) {
    await c.query("select set_config('request.jwt.claims',$1,false)", [
      claims(token),
    ])
    await c.query('set role authenticated')
  }
})
after(async () => Promise.all([a, b, db].map((c) => c.end())))

// Hold the first transaction until the independent backend really waits.
async function race(sql, left, right, secondSql = sql) {
  await a.query('begin')
  try {
    const winner = (await a.query(sql, left)).rows[0].result
    const loser = b.query(secondSql, right).then(
      (r) => r.rows[0].result,
      (e) => e,
    )
    const until = Date.now() + 5000
    while (
      !(
        await one('select $1::int=any(pg_blocking_pids($2)) as blocked', [
          a.processID,
          b.processID,
        ])
      ).blocked
    ) {
      assert(Date.now() < until, 'second backend did not wait for first')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    await a.query('commit')
    return [winner, await loser]
  } finally {
    await a.query('rollback')
  }
}
const open = 'select public.open_lease($1,$2) result'
test('T03 same-key race, replay, conflict and member edit', async () => {
  firstKey = uuid()
  payload = input('1.7A')
  const args = [firstKey, payload]
  const [result, repeat] = await race(open, args, args)
  first = result
  assert.deepEqual(repeat, first)
  assert.deepEqual(
    await rpc(owner, 'open_lease', { k: firstKey, p: payload }),
    first,
  )
  await assert.rejects(
    rpc(owner, 'open_lease', { k: firstKey, p: { ...payload, rent: 1 } }),
    /request_conflict/,
  )
  const add = { k: uuid(), lid: first.lease, person_name: 'Người ở thử' }
  const m = await rpc(owner, 'update_lease_members', add)
  await rpc(owner, 'update_lease_members', add)
  await rpc(owner, 'update_lease_members', {
    ...add,
    k: uuid(),
    member: m.member,
    person_name: 'Tên đã sửa',
  })
  assert.equal(
    (
      await one(
        'select count(*)::int n from motel.lease_members where lease_id=$1',
        [first.lease],
      )
    ).n,
    2,
  )
  assert.equal(
    (
      await one(
        "select count(*)::int n from motel.periods where kind='move_in' and lease_id=$1",
        [first.lease],
      )
    ).n,
    1,
  )
})
test('Concurrent altered payload cannot reuse a command', async () => {
  const k = uuid()
  const [winner, conflict] = await race(open, [k, input('7')], [k, input('6')])
  assert.ok(winner.invoice)
  assert.match(conflict.message, /request_conflict/)
})
test('Different keys, same room: only one lease', async () => {
  const p = input('2A')
  const [winner, loser] = await race(open, [uuid(), p], [uuid(), p])
  second = winner
  assert.match(loser.message, /room_unavailable/)
  assert.equal(
    (
      await one('select count(*)::int n from motel.leases where room_id=$1', [
        p.room,
      ])
    ).n,
    1,
  )
})
test('T25 internal receipt, split deposit, paid in full and read-only projection', async () => {
  assert.equal(first.total, 5000000)
  assert.equal(first.first, '2024-12-15')
  const rows = (
    await db.query(
      `select d.amount::int deposit,p.amount::int paid,i.charge_total::int charge,
 (i.charge_total-a.amount)::int balance,il.kind from motel.payments p
 join motel.deposits d on d.receipt_group_ref=p.receipt_group_ref
 join motel.allocations a on a.payment_id=p.id join motel.invoices i on i.id=a.invoice_id
 join motel.invoice_lines il on il.invoice_id=i.id where p.lease_id=$1`,
      [first.lease],
    )
  ).rows
  assert.deepEqual(rows, [
    {
      deposit: 2500000,
      paid: 2500000,
      charge: 2500000,
      balance: 0,
      kind: 'rent',
    },
  ])
  assert.equal(
    (
      await one(
        'select count(*)::int n from motel.payments where lease_id=$1',
        [first.lease],
      )
    ).n,
    1,
  )
  assert.equal(
    (await rpc(owner, 'get_room_overview')).find((r) => r.lease === first.lease)
      .next,
    '2024-12-15',
  )
  assert.equal(
    (
      await one('select count(*)::int n from motel.periods where lease_id=$1', [
        first.lease,
      ])
    ).n,
    1,
  )
})
test('T15/T25 concurrent regular creation and immutable issued period', async () => {
  const [ids, other] = await race(
    'select public.ensure_period($1,$2,$3) result',
    [uuid(), first.lease, '2025-01-01'],
    [uuid(), first.lease, '2025-01-01'],
  )
  assert.deepEqual(other, ids)
  assert.equal(ids.length, 2)
  const rows = (
    await db.query(
      "select scheduled_on::text,rent_from::text,rent_to::text from motel.periods where lease_id=$1 and kind='regular' order by billing_month",
      [first.lease],
    )
  ).rows
  assert.deepEqual(rows, [
    { scheduled_on: '2024-12-15', rent_from: null, rent_to: null },
    {
      scheduled_on: '2025-01-15',
      rent_from: '2024-12-15',
      rent_to: '2025-01-15',
    },
  ])
  await db.query("update motel.periods set state='issued' where id=$1", [
    ids[0],
  ])
  assert.deepEqual(
    await rpc(owner, 'ensure_period', {
      k: uuid(),
      lid: first.lease,
      billing_month: '2025-01-01',
    }),
    ids,
  )
  assert.equal(
    (await one('select state from motel.periods where id=$1', [ids[0]])).state,
    'issued',
  )
})
test('T26 nominal month stays anchored', async () => {
  const dates = (
    await db.query(
      "select motel.scheduled(m,31)::text d from (values(date '2027-02-01'),('2027-03-01'),('2028-02-01'),('2028-03-01')) t(m)",
    )
  ).rows
  assert.deepEqual(
    dates.map((r) => r.d),
    ['2027-03-03', '2027-03-31', '2028-03-02', '2028-03-31'],
  )
})
test('T04 RLS, cross-lease, revoked access and old Auth session', async () => {
  const person = await one(
    'select id from motel.lease_members where lease_id=$1 and is_primary',
    [first.lease],
  )
  const tenantId = JSON.parse(claims(tenantToken)).sub
  await db.query(
    'insert into motel.lease_access(member_id,user_id) values($1,$2)',
    [person.id, tenantId],
  )
  await b.query("select set_config('request.jwt.claims',$1,false)", [
    claims(tenantToken),
  ])
  const visible = async () =>
    (await b.query('select id from motel.invoices')).rows.map((r) => r.id)
  assert.deepEqual(await visible(), [first.invoice])
  assert.notEqual(first.invoice, second.invoice)
  await assert.rejects(
    b.query('select * from motel.people'),
    /permission denied/,
  )
  await assert.rejects(
    b.query('select * from motel.command_keys'),
    /permission denied/,
  )
  await assert.rejects(
    a.query('insert into motel.deposits default values'),
    /permission denied/,
  )
  await assert.rejects(
    b.query('delete from motel.payments'),
    /permission denied/,
  )
  await assert.rejects(
    a.query('delete from motel.payments'),
    /permission denied/,
  )
  await assert.rejects(
    b.query('update motel.profiles set enabled=true'),
    /permission denied/,
  )
  assert((await api().rpc('get_room_overview')).error)
  assert((await tenant.rpc('get_room_overview')).error)
  assert((await tenant.rpc('open_lease', { k: uuid(), p: payload })).error)
  await db.query(
    'update motel.lease_access set revoked_at=now() where user_id=$1',
    [tenantId],
  )
  assert.deepEqual(await visible(), [])
  await db.query(
    'update motel.lease_access set revoked_at=null where user_id=$1',
    [tenantId],
  )
  assert.deepEqual(await visible(), [first.invoice])
  assert.equal((await tenant.auth.signOut()).error, null)
  assert.deepEqual(await visible(), [])
  await b.query("select set_config('request.jwt.claims',$1,false)", [
    claims(token),
  ])
})
test('Reject wrong holds, convert the matching reservation atomically', async () => {
  const p = { ...input('5'), method: 'bank' }
  const hold = await one(
    `with r as (insert into motel.requests(name,state) values('Khách thử','invited') returning id)
 insert into motel.holds(request_id,room_id,state,expires_at) select id,$1,'active',now()+interval '1 hour' from r returning id`,
    [p.room],
  )
  await assert.rejects(
    rpc(owner, 'open_lease', { k: uuid(), p }),
    /hold_conflict/,
  )
  await assert.rejects(
    rpc(owner, 'open_lease', {
      k: uuid(),
      p: { ...input('6'), hold: hold.id },
    }),
    /hold_conflict/,
  )
  const result = await rpc(owner, 'open_lease', {
    k: uuid(),
    p: { ...p, hold: hold.id },
  })
  assert.equal(
    (
      await one(
        `select h.state from motel.holds h join motel.leases l on h.id=l.hold_id where l.id=$1`,
        [result.lease],
      )
    ).state,
    'converted',
  )
})
test('Review: checked enums and first actual reading baseline', async () => {
  const invalid = [
    ['payments', 'kind', 'bad', 'kind'],
    ['payments', 'method', 'bad', 'method'],
    ['deposits', 'kind', 'bad', 'kind'],
    ['invoices', 'state', 'bad', 'state'],
    ['readings', 'source', 'bad', 'source'],
  ]
  for (const [table, column, value, constraint] of invalid) {
    const result = assert.rejects(
      db.query('update motel.' + table + ' set ' + column + '=$1', [value]),
      { code: '23514', constraint: table + '_' + constraint + '_check' },
    )
    await result
  }
  const baseline = (
    await db.query(
      `select m.kind,r.segment_no,r.start_actual::float8 as start,r.end_actual as ending,r.source
 from motel.readings r join motel.meters m on m.id=r.meter_id where r.period_id=$1 order by m.kind`,
      [first.period],
    )
  ).rows
  assert.deepEqual(baseline, [
    {
      kind: 'electricity',
      segment_no: 1,
      start: 12,
      ending: null,
      source: 'handover',
    },
    {
      kind: 'water',
      segment_no: 1,
      start: 0,
      ending: null,
      source: 'handover',
    },
  ])
  await assert.rejects(
    db.query(
      "update motel.readings set source='estimate' where meter_id in (select id from motel.meters where kind='electricity')",
    ),
    /invalid_meter/,
  )
  await assert.rejects(
    db.query('update motel.readings set end_actual=1 where period_id=$1', [
      first.period,
    ]),
    { code: '23514' },
  )
  const bank = (
    await one(
      "select method from motel.payments join motel.leases on leases.id=payments.lease_id join motel.rooms on rooms.id=leases.room_id where rooms.code='5'",
    )
  ).method
  assert.equal(bank, 'bank')
  const rate = await one(
    'select rent::int,electric_price::int,water_price::int,internet_unit_price::int,internet_lines,fixed_fee::int from motel.lease_rates where lease_id=$1',
    [first.lease],
  )
  const catalog = rooms.find((r) => r.code === '1.7A')
  assert.deepEqual(rate, {
    rent: catalog.rent,
    electric_price: catalog.defaults.electricPrice,
    water_price: catalog.defaults.waterPrice,
    internet_unit_price: catalog.defaults.internetPrice,
    internet_lines: catalog.defaults.lines,
    fixed_fee: catalog.defaults.fixed,
  })
})

test('Review: reconcile committed and missing commands without allowing a late write', async () => {
  const statement =
    "select public.reconcile_mt02_command('open_lease',$1) result"
  const k = uuid()
  const [result, recovery] = await race(open, [k, input('8A')], [k], statement)
  assert.deepEqual(recovery, { committed: true, result })
  const absent = uuid()
  assert.deepEqual(
    await rpc(owner, 'reconcile_mt02_command', { op: 'open_lease', k: absent }),
    { committed: false, result: null },
  )
  await assert.rejects(
    rpc(owner, 'open_lease', { k: absent, p: input('6') }),
    /request_conflict/,
  )
  assert(
    (await tenant.rpc('reconcile_mt02_command', { op: 'open_lease', k })).error,
  )
})

test('FK, overlap, representative, meter and allocation guards', async () => {
  const lid = first.lease
  const bad = async (sql, pattern) =>
    assert.rejects(db.query(sql, [lid]), pattern)
  await bad(
    'update motel.lease_members set is_primary=false where lease_id=$1 and is_primary',
    /primary_required/,
  )
  await bad(
    'update motel.lease_members set is_primary=true where lease_id=$1',
    /one_primary/,
  )
  await bad(
    "insert into motel.meters(room_id,kind,installed_at) select room_id,'water',now() from motel.leases where id=$1",
    /exclusion/,
  )
  await bad(
    "update motel.periods set rent_from='2024-11-15' where lease_id=$1 and billing_month='2025-01-01'",
    /exclusion/,
  )
  await bad(
    'update motel.periods set rate_id=(select id from motel.lease_rates where lease_id<>$1 limit 1) where lease_id=$1',
    /invalid_rate/,
  )
  await bad(
    'update motel.readings set meter_id=(select id from motel.meters where room_id<>(select room_id from motel.leases where id=$1) limit 1) where period_id in (select id from motel.periods where lease_id=$1)',
    /invalid_meter/,
  )
  await bad(
    'insert into motel.leases(room_id,starts_at,status,bill_day,first_billing_month,rent_covered_until,deposit_expected) select room_id,starts_at,status,bill_day,first_billing_month,rent_covered_until,deposit_expected from motel.leases where id=$1',
    /exclusion/,
  )
  await bad(
    'insert into motel.lease_rates(lease_id,valid_from,rent,electric_price,water_price,internet_unit_price,internet_lines,fixed_fee) select lease_id,valid_from,rent,electric_price,water_price,internet_unit_price,internet_lines,fixed_fee from motel.lease_rates where lease_id=$1',
    /exclusion/,
  )
  const pay = (
    await one('select id from motel.payments where lease_id=$1', [lid])
  ).id
  const allocate = (period, invoice) =>
    db.query(
      'insert into motel.allocations(payment_id,period_id,invoice_id,amount) values($1,$2,$3,1)',
      [pay, period, invoice],
    )
  await assert.rejects(allocate(first.period, first.invoice), /overallocated/)
  await assert.rejects(
    allocate(second.period, second.invoice),
    /invalid_invoice/,
  )
  await assert.rejects(
    allocate(first.period, second.invoice),
    /invalid_invoice/,
  )
})
test('Allocation rejects a partial pair, invalid revision and wrong lease opening', async () => {
  await db.query('begin')
  try {
    const payment = (
      await one('select id from motel.payments where lease_id=$1', [
        first.lease,
      ])
    ).id
    const opening = (
      await one(
        "insert into motel.opening_balances(lease_id,as_of_date,amount_signed,source_ref,verified_at) values($1,current_date,1,'test',now()) returning id",
        [second.lease],
      )
    ).id
    await db.query('update motel.payments set amount=amount+10 where id=$1', [
      payment,
    ])
    await db.query("update motel.invoices set state='void' where id=$1", [
      first.invoice,
    ])
    for (const [period, invoice, ref, reason] of [
      [first.period, first.invoice, null, /invalid_invoice/],
      [null, null, opening, /invalid_opening/],
      [first.period, null, null, /invalid_invoice/],
      [null, null, null, /invalid_invoice/],
    ]) {
      await db.query('savepoint allocation')
      await assert.rejects(
        db.query(
          'insert into motel.allocations(payment_id,period_id,invoice_id,opening_id,amount) values($1,$2,$3,$4,1)',
          [payment, period, invoice, ref],
        ),
        reason,
      )
      await db.query('rollback to allocation')
    }
  } finally {
    await db.query('rollback')
  }
})
test('Rollback on deferred failure after receipt, audit and command claim', async () => {
  const snapshot = async () =>
    Promise.all(
      [
        'leases',
        'people',
        'payments',
        'allocations',
        'deposits',
        'periods',
        'readings',
        'invoices',
        'command_keys',
        'audit_events',
      ].map((t) => one('select count(*) from motel.' + t)),
    )
  const before = await snapshot()
  await a.query('begin')
  try {
    const result = (await a.query(open, [uuid(), input('6')])).rows[0].result
    await a.query('reset role')
    await a.query('delete from motel.lease_members where lease_id=$1', [
      result.lease,
    ])
    await assert.rejects(a.query('commit'), /primary_required/)
  } finally {
    await a.query('rollback')
    await a.query('set role authenticated')
  }
  assert.deepEqual(await snapshot(), before)
})
test('Check owner before replay, including JWT after logout', async () => {
  const replay = () =>
    rpc(api(token), 'open_lease', { k: firstKey, p: payload })
  await db.query('update motel.profiles set enabled=false where id=$1', [uid])
  await assert.rejects(replay(), /insufficient_privilege|permission denied/)
  await db.query('update motel.profiles set enabled=true where id=$1', [uid])
  assert.deepEqual(await replay(), first)
  assert.equal((await owner.auth.signOut()).error, null)
  await assert.rejects(replay())
})
