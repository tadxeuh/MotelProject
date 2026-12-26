import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import BillingSheet, {
  type Line,
  type Projection,
  type Sheet,
} from './BillingSheet'
import { local, type Room } from '../leases/api'
import { dateLabel, money, day, timeZone } from '../../lib/format'

const rpcNames = [
  'save_reading',
  'save_water_estimate',
  'confirm_water_estimate',
  'replace_meter',
  'revise_water_estimate',
  'save_draft_charges',
  'issue_invoice',
  'mark_received',
  'record_payment',
  'apply_credit',
  'refund_credit',
  'reverse_payment',
  'revise_invoice',
] as const
export type BillingCommand = {
  name: (typeof rpcNames)[number]
  args: Record<string, unknown>
}
type Period = {
  id: string
  month: string
  scheduled: string
  version: number
  invoice: string | null
  lines: Line[]
  electricity: number | null
  water: number | null
  projection: Projection
  override: Overrides
}
type Target = {
  id: string
  invoice: string | null
  opening: boolean
  balance: number
  month: string | null
}
type Payment = {
  id: string
  amount: number
  kind: string
  method: string
  at: string
  reversed: boolean
  reversible: boolean
}
type Detail = {
  period: string
  snapshot: Sheet & { overrides: Overrides }
  state: string
  received: string | null
  due: string | null
  balance: number
  leaseBalance: number
  credit: number
  targets: Target[]
  payments: Payment[]
  revisions: { id: string; revision: number }[]
  overdue: boolean
}

async function read<T>(
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
) {
  const { data, error } = await local!.rpc(name, args).abortSignal(signal)
  if (error) throw error
  return data as T
}
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  return new FormData(e.currentTarget)
}
const labels: Record<string, string> = {
  receipt: 'Thực thu',
  credit_apply: 'Dùng dư',
  refund: 'Hoàn tiền',
  reversal: 'Đảo giao dịch',
}

export default function BillingRoom({
  room,
  submit,
  locked,
  owner,
  paymentRevision,
}: {
  room: Room
  submit: (c: BillingCommand) => Promise<void>
  locked: boolean
  owner: string
  paymentRevision: number
}) {
  const cycles = useQuery({
    queryKey: ['integration', owner, 'billing', room.lease],
    queryFn: ({ signal }) =>
      read<Period[]>('get_billing_context', { lid: room.lease }, signal),
    retry: false,
  })
  const [selected, select] = useState('')
  const periods = cycles.data ?? []
  const p =
    periods.find((row) => row.id === selected) ??
    periods.find(
      (row) => !row.invoice && row.scheduled <= row.projection.issued_on,
    ) ??
    periods.filter((row) => !!row.invoice).at(-1)
  if (cycles.isError)
    return (
      <p role="alert">
        Không tải được danh sách kỳ.{' '}
        <button className="link" onClick={() => cycles.refetch()}>
          Thử lại
        </button>
      </p>
    )
  if (!cycles.data) return <p role="status">Đang tải kỳ…</p>
  if (!p) return <p>Mở lượt ghi để tạo kỳ đến lịch.</p>
  return (
    <section className="mt-4">
      <h2>Ghi số và hóa đơn</h2>
      <label>
        Kỳ danh nghĩa
        <select
          className="block w-full"
          value={p.id}
          disabled={locked}
          onChange={(e) => select(e.target.value)}
        >
          {cycles.data.map((row) => (
            <option key={row.id} value={row.id}>
              {dateLabel(row.month)}
            </option>
          ))}
        </select>
      </label>
      {p.invoice ? (
        <Invoice
          paymentRevision={paymentRevision}
          key={p.id}
          owner={owner}
          current={p.invoice}
          room={room}
          submit={submit}
          locked={locked}
        />
      ) : (
        <Draft key={p.id} p={p} room={room} submit={submit} locked={locked} />
      )}
    </section>
  )
}

type Common = {
  room: Room
  submit: (c: BillingCommand) => Promise<void>
  locked: boolean
}
const adjustments = {
  rent: 'Tiền phòng thay thế',
  electricity: 'Điều chỉnh điện (+/−)',
  water: 'Điều chỉnh nước (+/−)',
  internet: 'Điều chỉnh Internet (+/−)',
  fixed: 'Điều chỉnh phí cố định (+/−)',
  other: 'Phí khác',
  discount: 'Giảm trừ',
}
type ChargeKey = keyof typeof adjustments
type Overrides = Partial<Record<ChargeKey, number>> & {
  reason?: string
  ack?: boolean
}
const chargeKeys = Object.keys(adjustments) as ChargeKey[]

function readOverrides(form: FormData) {
  const override: Overrides = {
    reason: String(form.get('reason')),
    ack: form.has('ack'),
  }
  for (const k of chargeKeys) {
    const raw = form.get(k)
    if (raw !== null && raw !== '') override[k] = Number(raw)
  }
  return override
}

function AdjustmentFields({ value }: { value: Overrides }) {
  return (
    <>
      <p>Để trống để dùng cách tính gốc của khoản đó.</p>
      {chargeKeys.map((key) => (
        <label key={key}>
          {adjustments[key]}
          <input
            name={key}
            type="number"
            step="1"
            inputMode={
              ['rent', 'other', 'discount'].includes(key)
                ? 'numeric'
                : 'decimal'
            }
            min={['rent', 'other', 'discount'].includes(key) ? 0 : undefined}
            defaultValue={value[key]}
          />
        </label>
      ))}
      <label>
        <input name="ack" type="checkbox" defaultChecked={value.ack} /> Đã đối
        chiếu tiền tháng đầu
      </label>
    </>
  )
}
const targetName = (target: Target) =>
  target.opening ? 'Mở sổ' : 'Kỳ ' + dateLabel(target.month!)

function Draft({ p, room, submit, locked }: Common & { p: Period }) {
  const estimate = p.lines.find((l) => l.kind === 'water_estimate')
  const review = p.lines.find((l) => l.kind === 'water_review')
  const missing = !p.lines.some((l) => l.kind === 'electricity') ||
    !p.lines.some((l) => l.kind === 'water' || l.kind === 'water_estimate')
  return (
    <>
      <p>Ngày hẹn {dateLabel(p.scheduled)}</p>
      {(['electricity', 'water'] as const).map((kind) => {
        const name = kind === 'electricity' ? 'Điện' : 'Nước'
        return (
          <form
            key={kind}
            onSubmit={(e) => {
              const f = fields(e)
              void submit({
                name: 'save_reading',
                args: {
                  pid: p.id,
                  v: p.version,
                  kind,
                  reading: Number(f.get('reading')),
                },
              })
            }}
          >
            <label>
              {name} · Chỉ số mới
              <input
                name="reading"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                required
                defaultValue={
                  p.lines.find((l) => l.kind === kind)?.end ?? undefined
                }
              />
            </label>
            <p>
              {p[kind] === null
                ? 'Cần đối chiếu kỳ trước, đồng hồ hoặc đơn giá'
                : 'Mốc thực ' + p[kind]}
            </p>
            <button className="link" disabled={locked || p[kind] === null}>
              Lưu số {name.toLowerCase()}
            </button>
          </form>
        )
      })}
      <details>
        <summary>Không đọc được đồng hồ nước · ghi nước tạm</summary>
        <p>Hệ thống dùng tối đa ba kỳ thực đủ tháng. Nếu chưa có lịch sử, nhập lượng tạm và lý do.</p>
        <form onSubmit={(event) => {
          const form = fields(event)
          const raw = String(form.get('quantity') ?? '')
          void submit({ name: 'save_water_estimate', args: {
            pid: p.id, v: p.version, requested: raw === '' ? null : Number(raw),
            reason: String(form.get('reason') ?? ''),
          } })
        }}>
          <label>Lượng nước tạm (m³; để trống nếu dùng trung bình)
            <input name="quantity" type="number" min="0" step="1" inputMode="numeric" defaultValue={estimate?.quantity} />
          </label>
          <label>Lý do khi nhập tay
            <input name="reason" maxLength={300} />
          </label>
          <button className="link" disabled={locked || p.water === null}>Lưu nước tạm</button>
        </form>
        {estimate && (
          <button className="link" disabled={locked || estimate.basis?.confirmed === true}
            onClick={() => void submit({ name: 'confirm_water_estimate', args: { pid: p.id, v: p.version } })}>
            {estimate.basis?.confirmed ? 'Đã xác nhận nước tạm' : `Xác nhận ${estimate.quantity} m³ tạm tính`}
          </button>
        )}
      </details>
      <details>
        <summary>Thay đồng hồ</summary>
        <p>Ghi số cuối trên đồng hồ cũ và số đầu trên đồng hồ mới. Số 0 hợp lệ.</p>
        <form onSubmit={(event) => {
          const form = fields(event)
          void submit({ name: 'replace_meter', args: {
            pid: p.id, v: p.version, meter_kind: String(form.get('kind')),
            old_final: Number(form.get('old_final')),
            new_initial: Number(form.get('new_initial')),
            replaced_at: String(form.get('replaced_at')) + ':00+07:00',
          } })
        }}>
          <label>Loại đồng hồ
            <select name="kind"><option value="electricity">Điện</option><option value="water">Nước</option></select>
          </label>
          <label>Số cuối đồng hồ cũ<input name="old_final" type="number" min="0" step="1" required /></label>
          <label>Số đầu đồng hồ mới<input name="new_initial" type="number" min="0" step="1" required /></label>
          <label>Thời điểm thay<input name="replaced_at" type="datetime-local" required /></label>
          <button className="link" disabled={locked}>Lưu thay đồng hồ</button>
        </form>
      </details>
      <BillingSheet
        sheet={{ ...p.projection, room: room.code, month: p.month }}
      />
      <details>
        <summary>Điều chỉnh khoản tính kỳ này</summary>
        <form
          onSubmit={(e) => {
            const f = fields(e)
            void submit({
              name: 'save_draft_charges',
              args: {
                pid: p.id,
                v: p.version,
                overrides: readOverrides(f),
              },
            })
          }}
        >
          <AdjustmentFields value={p.override} />
          <label>
            Lý do
            <input
              name="reason"
              required
              maxLength={300}
              defaultValue={p.override.reason}
            />
          </label>
          <button className="link" disabled={locked}>
            Lưu điều chỉnh
          </button>
        </form>
      </details>
      {missing && <p>Cần đủ số điện và nước trước khi phát hành.</p>}
      {review && <p role="alert">{review.label}. Xem lượng thực và lượng đã tạm; chủ cần duyệt điều chỉnh riêng.</p>}
      <button
        className="cta"
        disabled={locked || missing || !!review || (!!estimate && !estimate.basis?.confirmed)}
        onClick={() =>
          submit({ name: 'issue_invoice', args: { pid: p.id, v: p.version } })
        }
      >
        Phát hành phiếu
      </button>
    </>
  )
}

function Invoice({
  current,
  owner,
  room,
  submit,
  locked,
  paymentRevision,
}: Common & { current: string; owner: string; paymentRevision: number }) {
  const [archive, setArchive] = useState('')
  const [exportError, setExportError] = useState('')
  const node = useRef<HTMLDivElement>(null)
  const iid = archive || current
  const query = useQuery({
    queryKey: ['integration', owner, 'billing', iid],
    queryFn: ({ signal }) =>
      read<Detail>('get_invoice_detail', { iid }, signal),
    retry: false,
  })
  if (query.isError)
    return (
      <p role="alert">
        Không tải được phiếu.{' '}
        <button className="link" onClick={() => query.refetch()}>
          Thử lại
        </button>
      </p>
    )
  if (!query.data) return <p role="status">Đang tải phiếu…</p>
  const detail = query.data
  async function download(type: 'png' | 'pdf') {
    setExportError('')
    try {
      const { exportSheet } = await import('./export')
      const sheetNode =
        node.current?.querySelector<HTMLElement>('.billing-sheet')
      if (sheetNode)
        await exportSheet(sheetNode, detail.snapshot, detail.due, type)
    } catch {
      setExportError('Không xuất được tệp. Thử lại.')
    }
  }
  return (
    <>
      <label>
        Phiên bản phiếu
        <select
          className="block w-full"
          value={iid}
          onChange={(e) =>
            setArchive(e.target.value === current ? '' : e.target.value)
          }
        >
          {detail.revisions.map((r) => (
            <option key={r.id} value={r.id}>
              Bản {r.revision}
            </option>
          ))}
        </select>
      </label>
      <div ref={node}>
        <BillingSheet sheet={detail.snapshot} due={detail.due} />
      </div>
      {detail.state === 'issued' && detail.snapshot.lines.some((line) => line.kind === 'water_estimate') && (
        <details>
          <summary>Sửa lượng nước tạm trên phiên bản phiếu mới</summary>
          <form onSubmit={(event) => {
            const form = fields(event)
            void submit({ name: 'revise_water_estimate', args: {
              iid, quantity: Number(form.get('quantity')), reason: String(form.get('reason')),
            } })
          }}>
            <label>Lượng nước tạm (m³)
              <input name="quantity" type="number" min="0" step="1" required
                defaultValue={detail.snapshot.lines.find((line) => line.kind === 'water_estimate')?.quantity} />
            </label>
            <label>Lý do sửa
              <input name="reason" maxLength={300} required />
            </label>
            <button className="link" disabled={locked}>Tạo phiên bản phiếu mới</button>
          </form>
        </details>
      )}
      <div className="flex gap-4">
        <button className="link" onClick={() => download('png')}>
          Tải PNG
        </button>
        <button className="link" onClick={() => download('pdf')}>
          Tải PDF
        </button>
      </div>
      {exportError && <p role="alert">{exportError}</p>}
      <p>
        {detail.due ? 'Hạn ' + dateLabel(detail.due) : 'Chờ khách nhận'}
        {detail.overdue ? ' · Quá hạn' : ''}
      </p>
      <p>
        Còn thu kỳ {money(detail.balance)} · Dư toàn đợt{' '}
        {money(detail.leaseBalance)} · Dư khả dụng {money(detail.credit)}
      </p>
      {detail.state === 'issued' && (
        <>
          {!detail.received && (
            <form
              onSubmit={(e) => {
                const f = fields(e)
                void submit({
                  name: 'mark_received',
                  args: {
                    iid,
                    received: f.get('received') + 'T00:00:00+07:00',
                  },
                })
              }}
            >
              <label>
                Ngày khách nhận phiếu
                <input
                  type="date"
                  name="received"
                  min={detail.snapshot.issued_on}
                  max={day(new Date())}
                  defaultValue={day(new Date())}
                  required
                />
              </label>
              <button className="link" disabled={locked}>
                Xác nhận nhận phiếu
              </button>
            </form>
          )}
          <Finance
            key={iid + '-' + paymentRevision}
            room={room}
            iid={iid}
            detail={detail}
            locked={locked}
            submit={submit}
          />
        </>
      )}
      <h2>Lịch sử giao dịch</h2>
      <ul>
        {detail.payments.map((pay) => (
          <li key={pay.id}>
            {new Date(pay.at).toLocaleDateString('vi-VN', { timeZone })} ·{' '}
            {labels[pay.kind]} · {money(pay.amount)}
            {pay.reversed ? ' · Đã đảo' : ''}
          </li>
        ))}
      </ul>
    </>
  )
}

function Finance({
  room,
  iid,
  detail,
  submit,
  locked,
}: Common & { iid: string; detail: Detail }) {
  const [action, setAction] = useState<BillingCommand['name']>('record_payment')
  const [authError, setAuthError] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [amount, setAmount] = useState('')
  const [allocations, setAllocations] = useState<Record<string, string>>({})
  const targets = detail.targets.filter((t) => t.balance > 0)
  const allocated = targets.reduce(
    (sum, t) => sum + Number(allocations[t.id] || 0),
    0,
  )
  const unallocated = Number(amount) - allocated
  const invalidAllocations = targets.some(
    (t) => Number(allocations[t.id] || 0) > t.balance,
  )
  function fillBalance(id: string) {
    const target = targets.find((t) => t.id === id)
    if (!target) return
    const next = { ...allocations, [id]: String(target.balance) }
    setAllocations(next)
    setAmount(
      String(targets.reduce((sum, t) => sum + Number(next[t.id] || 0), 0)),
    )
  }
  const sensitive = action !== 'record_payment'
  const allocating = action === 'record_payment' || action === 'apply_credit'
  const paid = action === 'record_payment' || action === 'refund_credit'
  async function send(e: FormEvent<HTMLFormElement>) {
    const f = fields(e)
    setAuthError('')
    if (sensitive) {
      setVerifying(true)
      try {
        const current = await local!.auth.getUser()
        const email = current.data.user?.email
        if (!email) throw Error()
        const next = await local!.auth.signInWithPassword({
          email,
          password: String(f.get('password')),
        })
        if (next.error || next.data.user.id !== current.data.user?.id)
          throw Error()
      } catch {
        setAuthError('Không xác thực lại được. Kiểm tra mật khẩu.')
        return
      } finally {
        setVerifying(false)
      }
    }
    const p = {
      amount: Number(f.get('amount')),
      method: f.get('method'),
      reference: f.get('reference'),
      reason: f.get('reason'),
      payment: f.get('payment'),
      allocations: allocating
        ? targets.flatMap((t) => {
            const n = Number(allocations[t.id] || 0)
            return n > 0 ? [{ id: t.id, invoice: t.invoice, amount: n }] : []
          })
        : [],
    }
    await submit(
      action === 'revise_invoice'
        ? {
            name: action,
            args: {
              iid,
              overrides: readOverrides(f),
              keep_due: f.has('keep'),
            },
          }
        : { name: action, args: { lid: room.lease, p } },
    )
  }
  return (
    <details className="my-4">
      <summary>Thu tiền và điều chỉnh</summary>
      <label>
        Thao tác
        <select
          className="block w-full"
          value={action}
          disabled={locked || verifying}
          onChange={(e) => {
            setAction(e.target.value as BillingCommand['name'])
            setAmount('')
            setAllocations({})
          }}
        >
          <option value="record_payment">Ghi nhận thu</option>
          <option value="apply_credit">Dùng tiền dư</option>
          <option value="refund_credit">Hoàn tiền dư</option>
          <option value="reverse_payment">Đảo giao dịch</option>
          <option value="revise_invoice">Điều chỉnh phiếu</option>
        </select>
      </label>
      <form key={action} onSubmit={send}>
        <fieldset disabled={locked || verifying}>
          {(paid || action === 'apply_credit') && (
            <label>
              Số tiền
              <input
                name="amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                type="number"
                inputMode="numeric"
                min="1"
                required
              />
            </label>
          )}
          {allocating && (
            <>
              <h3>Phân bổ theo kỳ</h3>
              {targets.map((t) => (
                <div key={t.id} className="my-3 border-b border-gray-200 pb-2">
                  <label>
                    Phân bổ {targetName(t)}
                    <input
                      type="number"
                      min="0"
                      max={t.balance}
                      step="1"
                      inputMode="numeric"
                      value={allocations[t.id] ?? ''}
                      onChange={(e) =>
                        setAllocations((prev) => ({
                          ...prev,
                          [t.id]: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <p>
                    Dư {money(t.balance)} · Còn lại{' '}
                    {money(t.balance - Number(allocations[t.id] || 0))}
                  </p>
                  <button
                    type="button"
                    className="link"
                    onClick={() => fillBalance(t.id)}
                  >
                    Thu đủ {targetName(t)}
                  </button>
                </div>
              ))}
              <p>Đã chọn phân bổ {money(allocated)}</p>
              {unallocated < 0 || invalidAllocations ? (
                <p role="alert">Phân bổ vượt số tiền hoặc dư của kỳ.</p>
              ) : (
                <p>Chưa phân bổ {money(unallocated)}</p>
              )}
              {action === 'record_payment' && unallocated > 0 && (
                <label key={unallocated}>
                  <input type="checkbox" required /> Xác nhận giữ{' '}
                  {money(unallocated)} chưa phân bổ
                </label>
              )}
              {action === 'apply_credit' && unallocated > 0 && (
                <p>Phân bổ hết số tiền dư đã chọn.</p>
              )}
            </>
          )}
          {paid && (
            <>
              <label>
                Phương thức
                <select className="block w-full" name="method">
                  <option value="cash">Tiền mặt</option>
                  <option value="bank">Chuyển khoản đã đối chiếu</option>
                </select>
              </label>
              <label>
                Mã giao dịch chuyển khoản
                <input name="reference" maxLength={120} />
              </label>
            </>
          )}
          {action === 'reverse_payment' && (
            <label>
              Giao dịch đối ứng
              <select className="block w-full" name="payment" required>
                <option value="">Chọn giao dịch</option>
                {detail.payments
                  .filter((p) => !p.reversed && p.reversible)
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {labels[p.kind]} · {money(p.amount)} · {p.id.slice(0, 8)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {action === 'revise_invoice' && (
            <>
              <AdjustmentFields value={detail.snapshot.overrides} />
              {detail.received && (
                <label>
                  <input name="keep" type="checkbox" defaultChecked /> Giữ ngày
                  nhận và hạn cũ. Bỏ chọn để xác nhận ngày nhận bản mới.
                </label>
              )}
            </>
          )}
          {sensitive && (
            <>
              <label>
                Lý do
                <input name="reason" maxLength={300} required />
              </label>
              <label>
                Mật khẩu xác thực lại
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
            </>
          )}
          {authError && <p role="alert">{authError}</p>}
          <button
            className="cta"
            disabled={
              allocating &&
              (unallocated < 0 ||
                invalidAllocations ||
                (action === 'apply_credit' && unallocated !== 0))
            }
          >
            Xác nhận thao tác
          </button>
        </fieldset>
      </form>
    </details>
  )
}
