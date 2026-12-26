import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { local } from '../leases/api'
import BillingSheet, { type Line, type Projection, type Sheet } from './BillingSheet'
import { exportGroupPdf } from './export'
import { dateLabel, money } from '../../lib/format'

type Period = {
  id: string
  month: string
  scheduled: string
  version: number
  invoice: string | null
  lines: Line[]
  projection: Projection
}
type RoomGroup = { room: string; code: string; lease: string; periods: Period[] }
type Candidate = { room: RoomGroup; period: Period; status: 'ready' | 'review' | 'issued' }
type Outcome = { code: string; invoice?: string; error?: string }

function candidates(groups: RoomGroup[]): Candidate[] {
  return groups.flatMap((room) => {
    const period = room.periods.find((p) => !p.invoice && p.scheduled <= p.projection.issued_on)
      ?? room.periods.filter((p) => !!p.invoice).at(-1)
    if (!period) return []
    const kinds = new Set(period.lines.map((line) => line.kind))
    const ready = kinds.has('electricity') && (kinds.has('water') || kinds.has('water_estimate')) &&
      !kinds.has('water_review') &&
      period.lines.every((line) => line.kind !== 'water_estimate' || line.basis?.confirmed === true)
    return [{ room, period, status: period.invoice ? 'issued' : ready ? 'ready' : 'review' }]
  })
}

async function readGroups(): Promise<RoomGroup[]> {
  const { data, error } = await local!.rpc('get_group_billing_context')
  if (error) throw error
  return data as RoomGroup[]
}

export default function GroupBilling({ owner, onRoom }: {
  owner: string
  onRoom: (id: string) => void
}) {
  const client = useQueryClient()
  const queryKey = ['integration', owner, 'group-billing']
  const query = useQuery({ queryKey, queryFn: readGroups, retry: false })
  const [filter, setFilter] = useState<'ready' | 'review' | 'issued'>('ready')
  const [chosen, choose] = useState<Record<string, number>>({})
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const rows = candidates(query.data ?? [])
  const selected = rows.filter((row) => row.status === 'ready' && chosen[row.period.id] === row.period.version)
  const visible = rows.filter((row) => row.status === filter)

  async function issue() {
    if (busy || !selected.length) return
    setBusy(true)
    setNotice('')
    setOutcomes([])
    const results: Outcome[] = []
    // A room is an independent transaction. Do not abandon confirmed results
    // because another draft changed while this screen was open.
    for (const row of selected) {
      const key = crypto.randomUUID()
      try {
        const { data, error } = await local!.rpc('issue_invoice', {
          k: key, pid: row.period.id, v: row.period.version,
        })
        if (error) throw error
        results.push({ code: row.room.code, invoice: data.invoice })
      } catch {
        // A lost response may have committed. Read server state before any retry.
        try {
          const fresh = await readGroups()
          const server = fresh.flatMap((group) => group.periods).find((p) => p.id === row.period.id)
          if (server?.invoice) results.push({ code: row.room.code, invoice: server.invoice })
          else results.push({ code: row.room.code, error: server?.version !== row.period.version
            ? 'Nháp đã đổi. Mở phòng và duyệt lại.'
            : 'Chưa xác nhận được kết quả. Kiểm tra kết nối và đối chiếu trước khi phát hành lại.' })
        } catch {
          results.push({ code: row.room.code, error: 'Chưa xác nhận được kết quả. Kiểm tra máy chủ trước khi phát hành lại.' })
        }
      }
      setOutcomes([...results])
    }
    choose({})
    await client.invalidateQueries({ queryKey: ['integration', owner] })
    setBusy(false)
  }

  async function pdf() {
    const ids = outcomes.filter((item) => item.invoice).map((item) => item.invoice!)
    if (!ids.length) return
    setBusy(true)
    try {
      const sheets: { sheet: Sheet; due: string | null }[] = []
      for (const iid of ids) {
        const { data, error } = await local!.rpc('get_invoice_detail', { iid })
        if (error || data?.state !== 'issued') throw Error('invoice_changed')
        sheets.push({ sheet: data.snapshot as Sheet, due: data.due })
      }
      await exportGroupPdf(sheets)
      setNotice('PDF tổng chỉ dành cho chủ. Chia sẻ từng phiếu riêng từ chi tiết phòng.')
    } catch {
      setNotice('Không tạo được PDF tổng: phiếu đã đổi hoặc kết nối lỗi. Làm mới và kiểm tra từng phòng.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="panel mt-4" aria-label="Xuất nhóm">
    <h2>Duyệt và xuất nhóm</h2>
    {query.isError && <p role="alert">Không tải được danh sách. <button className="link" onClick={() => void query.refetch()}>Thử lại</button></p>}
    {!query.data && !query.isError && <p role="status">Đang tải nháp…</p>}
    {query.data && <>
      <div className="group-filters" aria-label="Lọc phiếu">
        {([['ready', 'Chờ duyệt'], ['review', 'Cần kiểm tra'], ['issued', 'Đã xuất']] as const).map(([value, label]) =>
          <button key={value} className={filter === value ? 'cta' : 'link'} aria-pressed={filter === value}
            onClick={() => setFilter(value)}>{label} ({rows.filter((row) => row.status === value).length})</button>)}
      </div>
      {filter === 'ready' && <button className="link" disabled={busy || !visible.length}
        onClick={() => choose(Object.fromEntries(visible.map((row) => [row.period.id, row.period.version])))}>
        Chọn tất cả đủ điều kiện đang xem</button>}
      {!visible.length && <p>Không có phiếu ở trạng thái này.</p>}
      {visible.map(({ room, period, status }) => <div key={period.id} className="group-row">
        {status === 'ready' && <input type="checkbox" aria-label={'Chọn phòng ' + room.code}
          disabled={busy} checked={chosen[period.id] === period.version}
          onChange={(e) => choose((current) => {
            const next = { ...current }
            if (e.target.checked) next[period.id] = period.version
            else delete next[period.id]
            return next
          })} />}
        <div><strong>Phòng {room.code}</strong> · Kỳ {dateLabel(period.month)} · {money(period.projection.total)}
          {status === 'review' && <p role="alert">Thiếu số, nước tạm chưa xác nhận hoặc cần duyệt đối soát.</p>}
          {period.lines.some((line) => line.kind === 'water_estimate') && <p>Nước tạm tính</p>}
          <details><summary>Xem mẫu</summary><BillingSheet sheet={{ ...period.projection, room: room.code, month: period.month }} /></details>
          <button className="link" onClick={() => onRoom(room.room)}>Mở phòng {room.code}</button>
        </div>
      </div>)}
      <p>{selected.length} phiếu đã chọn · Tổng phát sinh mới {money(selected.reduce((sum, row) => sum + row.period.projection.total, 0))}</p>
      {!!selected.length && <details><summary>Kiểm tra lần cuối</summary>
        <p>{selected.map((row) => row.room.code).join(', ')} · {money(selected.reduce((sum, row) => sum + row.period.projection.total, 0))}</p>
        <button className="cta" disabled={busy} onClick={() => void issue()}>Xác nhận phát hành {selected.length} phiếu</button>
      </details>}
      {!!outcomes.length && <section aria-label="Kết quả phát hành"><h3>Kết quả từng phòng</h3>
        {outcomes.map((item) => <p key={item.code}>Phòng {item.code}: {item.invoice ? 'Đã phát hành' : item.error}</p>)}
        {outcomes.some((item) => item.invoice) && <button className="link" disabled={busy} onClick={() => void pdf()}>Tải PDF tổng cho chủ</button>}
      </section>}
      {notice && <p role="status">{notice}</p>}
    </>}
  </section>
}
