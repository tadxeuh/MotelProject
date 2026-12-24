import { money, dateLabel } from '../../lib/format'

export type Line = {
  kind: string
  label: string
  quantity: number
  unit_price: number
  amount: number
  start: number | null
  end: number | null
}
export type Sheet = {
  room: string
  month: string
  total: number
  lines: Line[]
  number?: string
  revision?: number
  prior?: number
  paid?: number
  rent_from?: string
  rent_to?: string
}

export default function BillingSheet({ sheet }: { sheet: Sheet }) {
  return (
    <article className="panel billing-sheet">
      <h2>BILLING · Phòng {sheet.room}</h2>
      <p>
        Kỳ {dateLabel(sheet.month)}
        {sheet.revision ? ' · Bản ' + sheet.revision : ' · Nháp'}
      </p>
      {sheet.number && <p className="break-all">Mã {sheet.number}</p>}
      {sheet.rent_from && sheet.rent_to && (
        <p>
          Khoảng thuê {dateLabel(sheet.rent_from)} – {dateLabel(sheet.rent_to)}
        </p>
      )}
      <ul className="my-4 divide-y divide-gray-200">
        {sheet.lines.map((line) => (
          <li key={line.kind} className="py-2">
            <div className="flex justify-between gap-2">
              <span>{line.label}</span>
              <b>{money(line.amount)}</b>
            </div>
            {line.start !== null && (
              <small>
                {line.start} → {line.end} · {line.quantity} ×{' '}
                {money(line.unit_price)}
              </small>
            )}
          </li>
        ))}
      </ul>
      {sheet.prior !== undefined && (
        <p>Dư trước tại lúc chốt {money(sheet.prior)}</p>
      )}
      {sheet.paid !== undefined && (
        <p>Đã phân bổ tại lúc chốt {money(sheet.paid)}</p>
      )}
      <strong className="block text-xl">Phát sinh {money(sheet.total)}</strong>
    </article>
  )
}
