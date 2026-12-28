import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { dateLabel, day, money } from '../../lib/format'
export type ReceivablesCommand = { name: 'collect_closed_debt'; args: Record<string, unknown> }
import { local } from './api'

type Target = { id: string; invoice: string | null; opening: boolean; balance: number; month: string | null; kind: string | null }
type ClosedLease = { id: string; code: string; tenant: string | null; starts_at: string; ends_at: string; balance: number; credit: number; allocated_due: number; targets: Target[] }
type Context = { summary: { net_due: number; net_credit: number; allocated_due: number; credit_to_allocate: number; overdue: number }; closed: ClosedLease[] }

export default function OwnerReceivables({ owner, submit, locked, paymentRevision }: {
  owner: string; submit: (command: ReceivablesCommand) => Promise<void>; locked: boolean; paymentRevision: number
}) {
  const [selected, select] = useState('')
  const [formError, setFormError] = useState('')
  const q = useQuery({
    queryKey: ['integration', owner, 'receivables'],
    queryFn: async ({ signal }) => {
      const { data, error } = await local!.rpc('get_owner_receivables').abortSignal(signal)
      if (error) throw error
      return data as Context
    }, retry: false,
  })
  const c = q.data
  if (q.isError) return <section className="panel" role="alert">Không tải được công nợ. <button className="link" onClick={() => void q.refetch()}>Thử lại</button></section>
  if (!c) return <section className="panel" role="status">Đang tải công nợ…</section>
  const s = c.summary
  return <section className="panel receivables">
    <h2>Tài chính hiện tại</h2>
    <dl>
      <div><dt>Còn phải thu ròng theo đợt</dt><dd>{money(s.net_due)}</dd></div>
      <div><dt>Khách có dư tiền ròng</dt><dd>{money(s.net_credit)}</dd></div>
      <div><dt>Nợ theo khoản chưa phân bổ</dt><dd>{money(s.allocated_due)}</dd></div>
      <div><dt>Trong đó quá hạn</dt><dd>{money(s.overdue)}</dd></div>
      <div><dt>Tiền dư khả dụng để phân bổ</dt><dd>{money(s.credit_to_allocate)}</dd></div>
    </dl>
    <details>
      <summary>Công nợ khách đã trả phòng ({c.closed.length})</summary>
      {!c.closed.length && <p>Không có đợt thuê đã đóng cần xử lý tiền.</p>}
      {c.closed.map((lease) => <article className="receivable-row" key={lease.id}>
        <button className="link" disabled={locked} aria-expanded={selected === lease.id} onClick={() => { setFormError(''); select(selected === lease.id ? '' : lease.id) }}>
          Phòng {lease.code} · {lease.tenant ?? 'Khách cũ'} · {money(lease.balance)}
        </button>
        <p>Đã đóng {dateLabel(day(new Date(lease.ends_at)))} · Nhận phòng {dateLabel(day(new Date(lease.starts_at)))}</p>
        {selected === lease.id && <>
          <p>Dư đợt {money(lease.balance)} · Chưa phân bổ {money(lease.allocated_due)} · Dư khả dụng {money(lease.credit)}</p>
          {lease.targets.length > 0 && lease.balance > 0 && <form key={paymentRevision} onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            const allocations = lease.targets.map((t) => ({ id: t.id, invoice: t.invoice, amount: Number(f.get('allocate-' + t.id) || 0) })).filter((t) => t.amount > 0)
            const amount = allocations.reduce((sum, t) => sum + t.amount, 0)
            if (amount <= 0 || amount > lease.balance || !f.has('confirmed')) { setFormError('Tổng số thu phải lớn hơn 0 và không vượt nợ ròng.'); return }
            setFormError('')
            void submit({ name: 'collect_closed_debt', args: { lid: lease.id, p: { amount, allocations, method: f.get('method'), reference: f.get('reference') } } })
          }}>
            <h3>Thu nợ đợt thuê đã đóng</h3>
            <p>Nhập số đã thực nhận vào đúng khoản. Tổng không vượt nợ ròng {money(lease.balance)}.</p>
            {lease.targets.map(t => <label key={t.id}>
              {t.opening ? 'Nợ mở sổ' : t.kind === 'checkout' ? 'Phiếu kỳ cuối' : t.kind === 'move_in' ? 'Tháng đầu' : `Kỳ ${dateLabel(t.month!)}`} · còn {money(t.balance)}
              <input disabled={locked} name={'allocate-' + t.id} type="number" min="0" max={Math.min(t.balance, lease.balance)} step="1" inputMode="numeric" defaultValue="0" />
            </label>)}
            <label>Phương thức thu<select name="method" disabled={locked}><option value="cash">Tiền mặt</option><option value="bank">Chuyển khoản đã kiểm tra</option></select></label>
            <label>Mã giao dịch nếu chuyển khoản<input name="reference" maxLength={120} disabled={locked}/></label>
            <label><input type="checkbox" name="confirmed" required disabled={locked}/> Tôi xác nhận đã thực nhận khoản tiền trên</label>
            {formError && <p role="alert">{formError}</p>}
            <button className="cta" disabled={locked}>Ghi nhận thu nợ khách cũ</button>
          </form>}
          {lease.credit > 0 && <p role="status">Còn dư khả dụng cần đối chiếu trước khi đóng sổ.</p>}
        </>}
      </article>)}
    </details>
  </section>
}
