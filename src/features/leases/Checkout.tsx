import { useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { local, type Room } from './api'
import BillingSheet, { type Sheet } from '../billing/BillingSheet'
import { exportSheet } from '../billing/export'
import { dateLabel, money } from '../../lib/format'

export type CheckoutCommand = { name: 'open_checkout' | 'settle_deposit' | 'complete_handover' | 'record_payment' | 'mark_received'; args: Record<string, unknown> }
type Target = { id: string; invoice: string | null; opening: boolean; balance: number; month: string | null }
type Context = {
  active: boolean; deposit: number; balance: number; started: string; today: string
  meters: { electricity?: { value: number }; water?: { value: number } }
  invoice: string | null; snapshot: Sheet | null; targets: Target[]
  handover: { debt_at_close: number; mode: string } | null
}

export default function Checkout({ room, owner, submit, locked }: {
  room: Room; owner: string; submit: (command: CheckoutCommand) => Promise<void>; locked: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const context = useQuery({
    queryKey: ['integration', owner, 'checkout', room.lease],
    queryFn: async ({ signal }) => {
      const { data, error } = await local!.rpc('get_checkout_context', { lid: room.lease }).abortSignal(signal)
      if (error) throw error
      return data as Context
    }, retry: false,
  })
  const c = context.data
  return <details className="checkout mt-4">
    <summary>Trả phòng và quyết toán cọc</summary>
    {context.isError && <p role="alert">Không tải được quyết toán. <button className="link" onClick={() => void context.refetch()}>Thử lại</button></p>}
    {!c && !context.isError && <p role="status">Đang tải quyết toán…</p>}
    {c && <>
      <p>Cọc thực còn giữ: {money(c.deposit)} · Dư đợt hiện tại: {money(c.balance)}</p>
      {!c.invoice && <>
        <p>Kỳ cuối lẻ chỉ tính điện nước thực tế và phí vệ sinh nếu có. Kỳ regular đến hạn phải phát hành trước.</p>
        <form onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void submit({ name: 'open_checkout', args: { lid: room.lease, p: {
            electricity: Number(f.get('electricity')), water: Number(f.get('water')),
            cleaning: Number(f.get('cleaning')), reason: String(f.get('reason') ?? ''),
          } } })
        }}>
          <label>Điện cuối · mốc {c.meters.electricity?.value ?? 'cần đối chiếu'}
            <input name="electricity" type="number" min={c.meters.electricity?.value ?? 0} step="1" inputMode="numeric" required /></label>
          <label>Nước cuối · mốc {c.meters.water?.value ?? 'cần đối chiếu'}
            <input name="water" type="number" min={c.meters.water?.value ?? 0} step="1" inputMode="numeric" required /></label>
          <label>Phí vệ sinh (mặc định 0)
            <input name="cleaning" type="number" min="0" step="1" inputMode="numeric" defaultValue="0" required /></label>
          <label>Nguyên nhân phí vệ sinh<input name="reason" maxLength={300} /></label>
          <button className="cta" disabled={locked || !c.meters.electricity || !c.meters.water}>Chốt số cuối và phát hành phiếu</button>
        </form>
      </>}
      {c.invoice && c.snapshot && <>
        <p>Phiếu kỳ cuối đã phát hành · {money(c.snapshot.total)} phát sinh mới. Không tự đánh dấu khách đã nhận.</p>
        <div ref={ref}><BillingSheet sheet={c.snapshot} /></div>
        <button className="link" disabled={locked} onClick={() => {
          if (ref.current) void exportSheet(ref.current, c.snapshot!, null, 'pdf')
        }}>Tải PDF phiếu kỳ cuối</button>
        <form onSubmit={(e) => {
          e.preventDefault()
          void submit({ name: 'mark_received', args: { iid: c.invoice, received: String(new FormData(e.currentTarget).get('received')) + 'T12:00:00+07:00' } })
        }}>
          <label>Ngày khách nhận phiếu<input type="date" name="received" defaultValue={c.today} max={c.today} required /></label>
          <button className="link" disabled={locked}>Xác nhận khách đã nhận</button>
        </form>
        {c.deposit>0 && <form onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const allocations = c.targets.filter((t) => t.balance>0).map((t) => ({
            id: t.id, invoice: t.invoice, amount: Number(f.get('offset-'+t.id) || 0),
          })).filter((t) => t.amount>0)
          void submit({ name: 'settle_deposit', args: { lid: room.lease, p: {
            allocations, refund: Number(f.get('refund')), method: f.get('method'),
            reference: f.get('reference'), refund_confirmed: f.has('refund_confirmed'),
            reason: f.get('reason'),
          } } })
        }}>
          <h3>Bù nợ và hoàn cọc</h3>
          <p>Chọn từng khoản bù, tổng bù và hoàn không vượt {money(c.deposit)}.</p>
          {c.targets.filter((t) => t.balance>0).map((t) => <label key={t.id}>
            {t.opening ? 'Nợ mở sổ' : `Kỳ ${dateLabel(t.month!)}`} · còn {money(t.balance)}
            <input name={'offset-'+t.id} type="number" min="0" max={Math.min(c.deposit,t.balance)} step="1" inputMode="numeric" defaultValue="0" />
          </label>)}
          <label>Đã hoàn cọc thực tế<input name="refund" type="number" min="0" max={c.deposit} step="1" inputMode="numeric" defaultValue="0" required /></label>
          <label>Phương thức hoàn<select name="method"><option value="cash">Tiền mặt</option><option value="bank">Chuyển khoản</option></select></label>
          <label>Mã giao dịch nếu chuyển khoản<input name="reference" maxLength={120} /></label>
          <label><input name="refund_confirmed" type="checkbox" /> Tôi xác nhận đã thực sự giao/chuyển số tiền hoàn trên</label>
          <label>Ghi chú<input name="reason" maxLength={300} /></label>
          <button className="cta" disabled={locked}>Ghi bù/hoàn cọc</button>
        </form>}
        {c.balance>0 && <form onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const target = c.targets.find((t) => t.id===f.get('target'))!
          void submit({ name: 'record_payment', args: { lid: room.lease, p: {
            amount: Number(f.get('amount')), method: f.get('method'), reference: f.get('reference'),
            allocations: [{ id: target.id, invoice: target.invoice, amount: Number(f.get('amount')) }],
          } } })
        }}>
          <h3>Thu thêm nếu cần</h3>
          <label>Đích thu<select name="target">{c.targets.filter((t) => t.balance>0).map((t) => <option key={t.id} value={t.id}>{t.opening ? 'Mở sổ' : dateLabel(t.month!)} · {money(t.balance)}</option>)}</select></label>
          <label>Số đã thực nhận<input name="amount" type="number" min="1" step="1" inputMode="numeric" required /></label>
          <label>Phương thức<select name="method"><option value="cash">Tiền mặt</option><option value="bank">Chuyển khoản đã kiểm tra</option></select></label>
          <label>Mã giao dịch nếu chuyển khoản<input name="reference" maxLength={120} /></label>
          <button className="link" disabled={locked}>Ghi nhận thu</button>
        </form>}
        {!c.handover && <form onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void submit({ name: 'complete_handover', args: {
            lid: room.lease, mode: f.get('mode'), reason: f.get('reason'),
            room_condition: f.get('condition'), early_approved: f.has('early_approved'),
          } })
        }}>
          <h3>Hoàn tất bàn giao</h3>
          <p>Cọc còn {money(c.deposit)} · dư đợt {money(c.balance)}. Chỉ đóng khi cọc đã xử lý hết.</p>
          <label>Cách xử lý nợ<select name="mode" defaultValue="collect_full">
            <option value="collect_full">Thu đủ trước khi đóng</option>
            <option value="allow_debt">Cho đóng còn nợ · chủ xác nhận và ghi lý do</option>
          </select></label>
          <label>Giải trình khi cho nợ<input name="reason" maxLength={300} /></label>
          <label>Trạng thái sau bàn giao<select name="condition"><option value="maintenance">Bảo trì</option><option value="ready">Sẵn sàng</option></select></label>
          <label><input name="early_approved" type="checkbox" /> Chủ duyệt xử lý cọc khi trả trước sáu tháng</label>
          <button className="cta" disabled={locked || c.deposit!==0 || c.balance<0}>Hoàn tất bàn giao</button>
        </form>}
      </>}
      {c.handover && <p>Đã bàn giao · {c.handover.mode==='allow_debt' ? `còn nợ ${money(c.handover.debt_at_close)}` : 'đã thanh toán đủ'}.</p>}
    </>}
  </details>
}
