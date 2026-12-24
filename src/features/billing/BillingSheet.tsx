import { money, dateLabel } from '../../lib/format'

export type Line = {
  kind: string
  label: string
  quantity: number
  unit_price: number
  amount: number
  start: number | null
  end: number | null
  reason?: string
}
export type Projection = {
  total: number
  lines: Line[]
  prior: number
  paid: number
  payable: number
  opening: number
  issued_on: string
}
export type Sheet = Projection & {
  room: string
  month: string
  number?: string
  revision?: number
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
      <p>
        Ngày xuất{sheet.revision ? '' : ' dự kiến'} {dateLabel(sheet.issued_on)}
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
            {line.reason && <p>Lý do: {line.reason}</p>}
            {line.start !== null && (
              <small>
                {line.reason && <p>Lý do: {line.reason}</p>}
                {line.start} → {line.end} · {line.quantity} ×{' '}
                {money(line.unit_price)}
              </small>
            )}
          </li>
        ))}
      </ul>
      <p>
        Dư trước{sheet.revision ? ' tại lúc chốt' : ' dự kiến'}{' '}
        {money(sheet.prior)}
      </p>
      {sheet.opening !== 0 && <p>{sheet.opening > 0 ? 'Nợ mở sổ trong dư trước' : 'Dư có mở sổ'} {money(sheet.opening)}</p>}
      <p>
        Đã phân bổ{sheet.revision ? ' tại lúc chốt' : ''} {money(sheet.paid)}
      </p>
      <strong className="block">Phát sinh {money(sheet.total)}</strong>
      <strong className="block text-xl">
        Tổng cần trả {money(sheet.payable)}
      </strong>
    </article>
  )
}
