import { Wallet, ChevronRight } from 'lucide-react'
import { money, dateLabel } from '../../lib/format'
import type { Dashboard } from './dashboard.api'
export default function FinancialSummary({
  data,
  filter,
}: {
  data: Dashboard
  filter: (value: string) => void
}) {
  const f = data.finance
  if (f.empty)
    return (
      <section className="panel">
        <h2>Chưa có phiếu trong kỳ</h2>
        <p>Chọn kỳ khác để xem số liệu tài chính.</p>
      </section>
    )
  return (
    <section aria-label="Tài chính" className="finance">
      <button className="hero" onClick={() => filter('Còn thu')}>
        <span className="flex items-center gap-2">
          <Wallet size={19} />
          Còn thu đến {dateLabel(data.cutoff)}
          <ChevronRight className="ml-auto" />
        </span>
        <strong>{money(f.outstanding)}</strong>
      </button>
      <button className="overdue" onClick={() => filter('Quá hạn')}>
        Trong đó quá hạn <b>{money(f.overdue)}</b>
        <ChevronRight size={16} />
      </button>
      <dl>
        {(
          [
            ['Dư đầu kỳ', f.opening],
            ['Phát sinh', f.charge],
            ['Tổng phải thu', f.total],
            ['Đã nhận', f.received],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{money(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
