import { useQuery } from '@tanstack/react-query'
import { local } from '../leases/api'
import { dateLabel } from '../../lib/format'

type Stop = {
  room: string
  code: string
  zone: string
  routeOrder: number
  lease: string
  month: string
  due: string
  period: string | null
  electricity: 'missing' | 'actual'
  water: 'missing' | 'actual' | 'estimate_draft' | 'estimate_confirmed'
  visit: 'not_visited' | 'in_progress' | 'visited'
  readiness: 'not_ready' | 'ready_actual' | 'ready_with_estimate'
}

export default function ReadingRoute({
  owner,
  onRoom,
}: {
  owner: string
  onRoom: (roomId: string) => void
}) {
  const route = useQuery({
    queryKey: ['integration', owner, 'reading-route'],
    queryFn: async ({ signal }) => {
      const { data, error } = await local!
        .rpc('get_reading_route')
        .abortSignal(signal)
      if (error) throw error
      return data as Stop[]
    },
    retry: false,
  })
  if (route.isPending) return <p>Đang tải tuyến ghi số…</p>
  if (route.isError)
    return (
      <section role="alert" className="panel">
        Không tải được tuyến ghi số.
        <button className="link" onClick={() => void route.refetch()}>
          Thử lại
        </button>
      </section>
    )
  const stops = route.data
  return (
    <section className="panel" aria-label="Tuyến ghi điện nước">
      <h2>Tuyến ghi điện nước</h2>
      <p>
        {stops.length} phòng đến hạn ·{' '}
        {stops.filter((stop) => stop.readiness === 'ready_actual').length} đủ số
      </p>
      {stops.length === 0 && <p>Chưa có phòng cần ghi.</p>}
      <ol>
        {stops.map((stop) => (
          <li key={`${stop.room}:${stop.month}`}>
            <button
              className="link"
              onClick={() => onRoom(stop.room)}
              aria-label={`Mở phòng ${stop.code}`}
            >
              Phòng {stop.code}
            </button>{' '}
            · {dateLabel(stop.due)} · Điện{' '}
            {stop.electricity === 'actual' ? 'đã ghi' : 'chưa ghi'} · Nước{' '}
            {stop.water === 'actual'
              ? 'đã ghi thực'
              : stop.water === 'estimate_confirmed'
                ? 'đã xác nhận tạm tính'
              : stop.water === 'estimate_draft'
                ? 'tạm tính, chờ duyệt'
                : 'chưa ghi'}
          </li>
        ))}
      </ol>
    </section>
  )
}
