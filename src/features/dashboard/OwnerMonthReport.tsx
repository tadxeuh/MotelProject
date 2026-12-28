import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { day, dateLabel, money } from '../../lib/format'
import { local } from '../leases/api'

type Totals = { opening_balance: number; imported_opening: number; charges: number; cash_received: number; deposit_applied: number; closing_balance: number; net_due: number; net_credit: number; target_due: number; overdue: number; deposit_received: number; deposit_refunded: number; deposit_held: number }
type Report = { month: string; cutoff: string; summary: Totals; rows: (Totals & { lease_id: string; code: string; tenant: string | null })[] }

export default function OwnerMonthReport({ owner }: { owner: string }) {
  const currentMonth = day(new Date()).slice(0, 7)
  const [month, setMonth] = useState(currentMonth)
  const report = useQuery({
    queryKey: ['integration', owner, 'month-report', month],
    queryFn: async ({ signal }) => {
      const { data, error } = await local!.rpc('get_owner_month_report', { report_month: month + '-01' }).abortSignal(signal)
      if (error) throw error
      return data as Report
    }, retry: false,
  })
  const data = report.data
  return <section className="panel receivables" aria-label="Báo cáo tháng">
    <h2>Tổng quan tài chính theo tháng</h2>
    <label>Kỳ báo cáo<input type="month" aria-label="Kỳ báo cáo" max={currentMonth} value={month} onChange={e => { if (e.target.value && e.target.value <= currentMonth) setMonth(e.target.value) }} /></label>
    {report.isError ? <p role="alert">Chưa tải được báo cáo. <button className="link" onClick={() => void report.refetch()}>Thử lại</button></p> : !data ? <p role="status">Đang tải báo cáo…</p> : <>
      <p>Đến {dateLabel(data.cutoff)} · Phát sinh theo ngày thực tế phát hành phiếu.</p>
      {!data.rows.length && <p>Chưa có giao dịch hoặc số dư được ghi nhận trong hệ thống cho kỳ này.</p>}
      <div className="hero" aria-label="Còn phải thu theo đợt"><span>Còn phải thu ròng từng đợt</span><strong>{money(data.summary.net_due)}</strong></div>
      <dl>
        <div><dt>Dư đầu kỳ ròng</dt><dd>{money(data.summary.opening_balance)}</dd></div>
        <div><dt>Dư mở sổ nhập trong kỳ</dt><dd>{money(data.summary.imported_opening)}</dd></div>
        <div><dt>Phát sinh phiếu và điều chỉnh</dt><dd>{money(data.summary.charges)}</dd></div>
        <div><dt>Thực thu ròng (tiền mặt/chuyển khoản)</dt><dd>{money(data.summary.cash_received)}</dd></div>
        <div><dt>Bù cọc vào công nợ</dt><dd>{money(data.summary.deposit_applied)}</dd></div>
        <div><dt>Dư cuối kỳ ròng</dt><dd>{money(data.summary.closing_balance)}</dd></div>
        <div><dt>Khách có dư tiền ròng</dt><dd>{money(data.summary.net_credit)}</dd></div>
        <div><dt>Còn nợ theo từng khoản</dt><dd>{money(data.summary.target_due)}</dd></div>
        <div><dt>Trong các khoản nợ: quá hạn</dt><dd>{money(data.summary.overdue)}</dd></div>
      </dl>
      <h3>Tiền cọc theo dõi riêng</h3>
      <dl><div><dt>Cọc thực nhận trong kỳ</dt><dd>{money(data.summary.deposit_received)}</dd></div><div><dt>Cọc đã hoàn trong kỳ</dt><dd>{money(data.summary.deposit_refunded)}</dd></div><div><dt>Cọc còn giữ cuối kỳ</dt><dd>{money(data.summary.deposit_held)}</dd></div></dl>
      <p>Tiền dư chưa phân bổ không tự bù vào khoản nợ.</p>
      {data.rows.length > 0 && <details><summary>Chi tiết {data.rows.length} đợt thuê có số liệu</summary>
        {data.rows.map(r => <article key={r.lease_id} className="receivable-row"><b>Phòng {r.code} · {r.tenant ?? 'Đợt thuê'}</b><p>Phát sinh {money(r.charges)} · Thu {money(r.cash_received)} · Dư cuối {money(r.closing_balance)}</p></article>)}
      </details>}
    </>}
  </section>
}
