import { money, dateLabel } from '../../lib/format'
import './billing-sheet.css'

export type Line = {
  kind: string
  label: string
  unit?: string
  quantity: number
  unit_price: number
  amount: number
  start: number | null
  end: number | null
  reason?: string
  source?: string
  basis?: { confirmed?: boolean; method?: string; reason?: string }
}

export type Projection = {
  total: number
  lines: Line[]
  prior: number
  paid: number
  payable: number
  payable_words: string
  opening: number
  issued_on: string
  property: string
  tenant: string | null
  contract_on: string
}

export type Sheet = Projection & {
  room: string
  month: string
  number?: string
  revision?: number
  rent_from?: string
  rent_to?: string
}

export const quantity = (n: number) => n.toLocaleString('vi-VN')
export const settlement = (due?: string | null) =>
  due
    ? 'Hạn thanh toán ' + dateLabel(due)
    : 'Thanh toán trong 7 ngày kể từ ngày nhận phiếu.'
export const periodLabel = (month: string) => dateLabel(month).slice(3)

export function billMetadata(sheet: Sheet) {
  return [
    ['Người thuê', sheet.tenant ?? '—'],
    ['Phòng', sheet.room],
    ['Ngày hợp đồng', dateLabel(sheet.contract_on)],
    ['Số phiếu', sheet.number ?? 'Nháp'],
    ['Kỳ thanh toán', periodLabel(sheet.month)],
    [
      sheet.revision ? 'Ngày xuất' : 'Ngày xuất dự kiến',
      dateLabel(sheet.issued_on),
    ],
  ]
}

export function lineNotes(line: Line) {
  return [
    line.start !== null && line.end !== null ? 'Cũ đến mới · tiêu thụ' : null,
    line.start !== null && line.end !== null
      ? `${quantity(line.start)} đến ${quantity(line.end)} · ${quantity(line.quantity)} × ${money(line.unit_price)}`
      : null,
    line.source === 'estimate' ? 'Nước tạm tính · chưa phải chỉ số thực' : null,
    line.reason ? 'Lý do: ' + line.reason : null,
  ].filter((note): note is string => note !== null)
}

export function billTotals(sheet: Sheet) {
  return [
    [
      sheet.revision ? 'Dư trước tại lúc chốt' : 'Dư trước dự kiến',
      sheet.prior,
    ],
    ['Phát sinh', sheet.total],
    [sheet.revision ? 'Đã phân bổ tại lúc chốt' : 'Đã phân bổ', sheet.paid],
  ] as const
}

export default function BillingSheet({
  sheet,
  due,
}: {
  sheet: Sheet
  due?: string | null
}) {
  return (
    <article className="billing-sheet" aria-label="BILLING">
      <header className="billing-heading">
        <p>{sheet.property}</p>
        <h2>Phiếu thanh toán</h2>
        {sheet.revision && <p>Phiên bản {sheet.revision}</p>}
      </header>
      <dl className="billing-meta">
        {billMetadata(sheet).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {sheet.rent_from && sheet.rent_to && (
        <p className="billing-note">
          Khoảng thuê {dateLabel(sheet.rent_from)} – {dateLabel(sheet.rent_to)}
        </p>
      )}
      <table className="billing-items">
        <thead>
          <tr>
            <th>Khoản mục</th>
            <th>ĐVT</th>
            <th>SL</th>
            <th>Đơn giá</th>
            <th>Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {sheet.lines.map((line, index) => (
            <tr key={`${index}:${line.kind}`}>
              <th scope="row">
                {line.label}
                {lineNotes(line).map((note) => (
                  <small key={note}>{note}</small>
                ))}
              </th>
              <td>{line.unit ?? 'khoản'}</td>
              <td>{quantity(line.quantity)}</td>
              <td>{money(line.unit_price)}</td>
              <td>{money(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="billing-summary">
        {billTotals(sheet).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt> <dd>{money(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="billing-payable">
        Tổng cần trả <strong>{money(sheet.payable)}</strong>
      </p>
      <p className="billing-note">Bằng chữ: {sheet.payable_words}.</p>
      <p className="billing-deadline">{settlement(due)}</p>
    </article>
  )
}
