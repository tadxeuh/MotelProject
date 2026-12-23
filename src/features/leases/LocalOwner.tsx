import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, LogOut } from 'lucide-react'
import { money, dateLabel } from '../../lib/format'
import { local, overview, type Receipt, type Room, type Input } from './api'
import MoveIn from './MoveIn'
import './leases.css'

export default function LocalOwner() {
  const [owner, setOwner] = useState('')
  const [message, setMessage] = useState('')
  const client = useQueryClient()
  if (!local) return <main>Thiếu cấu hình Supabase cục bộ.</main>
  if (!owner)
    return (
      <main className="leases">
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault()
            const values = new FormData(e.currentTarget)
            const result = await local!.auth.signInWithPassword({
              email: String(values.get('email')),
              password: String(values.get('password')),
            })
            if (result.error) return setMessage('Không thể đăng nhập.')
            setMessage('')
            setOwner(result.data.user.id)
          }}
        >
          <h1>Đăng nhập chủ trọ</h1>
          <p>Supabase cục bộ · Dữ liệu thử nghiệm</p>
          <label>
            Email
            <input type="email" name="email" required />
          </label>
          <label>
            Mật khẩu
            <input type="password" name="password" required />
          </label>
          <button className="cta">Đăng nhập</button>
          <p role="alert">{message}</p>
        </form>
      </main>
    )
  return (
    <Rooms
      owner={owner}
      logout={() => {
        setOwner('')
        client.clear()
        void local!.auth.signOut({ scope: 'local' })
      }}
    />
  )
}

type Command = {
  name: 'open_lease' | 'update_lease_members' | 'ensure_period'
  args: Record<string, unknown>
}
function Rooms({ owner, logout }: { owner: string; logout: () => void }) {
  const client = useQueryClient()
  const queryKey = ['integration', owner, 'rooms']
  const rooms = useQuery({
    queryKey,
    queryFn: ({ signal }) => overview(signal),
    retry: false,
    refetchOnWindowFocus: true,
  })
  const [selected, select] = useState<Room>()
  const [receipt, setReceipt] = useState<Receipt>()
  const [notice, notify] = useState('')
  const [pending, setPending] = useState(false)
  const [unknown, setUnknown] = useState(false)
  const intent = useRef<Command | null>(null)
  const busy = useRef(false)
  async function submit(command: Command) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    notify('')
    intent.current ??= {
      ...command,
      args: { ...command.args, k: crypto.randomUUID() },
    }
    const { name, args } = intent.current
    try {
      const { data, error, status } = await local!.rpc(name, args)
      if (error && (!status || status >= 500)) throw error
      if (status === 401 || status === 403) {
        logout()
        return
      }
      intent.current = null
      setUnknown(false)
      if (error) {
        notify(
          error.message === 'hold_conflict' ||
            error.message === 'room_unavailable'
            ? 'Phòng đã thay đổi. Quay về danh sách để kiểm tra.'
            : 'Không thể lưu. Kiểm tra quyền, mốc bàn giao, ngày và số tiền.',
        )
        return
      }
      if (name === 'open_lease') setReceipt(data)
      else
        notify(name === 'ensure_period' ? 'Đã mở lượt ghi.' : 'Đã lưu người ở.')
      await client.invalidateQueries({ queryKey })
    } catch {
      setUnknown(true)
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  const locked = pending || unknown
  const current = rooms.data?.find((r) => r.id === selected?.id)
  const room = selected?.lease ? current : selected
  function save(v: Input) {
    return submit({
      name: 'open_lease',
      args: {
        p: {
          ...v,
          room: room!.id,
          hold: room!.hold,
          started: v.started + '+07:00',
          others: v.others
            .split('\n')
            .map((n) => n.trim())
            .filter(Boolean),
        },
      },
    })
  }
  return (
    <>
      <header>
        <div>
          <Building2 />
          SheetProjMotel<span>Thử nghiệm cục bộ</span>
        </div>
      </header>
      <main className="leases">
        <div className="heading">
          <h1>{room ? 'Phòng ' + room.code : 'Tổng quan phòng'}</h1>
          <button aria-label="Đăng xuất" onClick={logout}>
            <LogOut size={20} />
          </button>
        </div>
        {rooms.isError ? (
          <section role="alert">
            Không tải được danh sách. Kiểm tra phiên và quyền chủ.
            <button className="cta" onClick={() => rooms.refetch()}>
              Thử lại
            </button>
          </section>
        ) : !rooms.data ? (
          <p>Đang tải phòng…</p>
        ) : !room ? (
          <>
            <p>
              {rooms.data.filter((r) => r.lease).length}/{rooms.data.length}{' '}
              đang thuê · {rooms.data.filter((r) => r.next).length} cần ghi
            </p>
            {[...new Set(rooms.data.map((r) => r.zone))].map((zone) => (
              <section key={zone} className="panel mt-4">
                <h2>{zone}</h2>
                <div className="tiles">
                  {rooms.data
                    .filter((r) => r.zone === zone)
                    .map((r) => (
                      <button
                        key={r.id}
                        disabled={r.condition !== 'ready'}
                        onClick={() => select(r)}
                      >
                        <b>{r.code}</b>
                        <span>
                          {r.lease
                            ? r.next
                              ? 'Cần ghi'
                              : 'Đang thuê'
                            : r.hold
                              ? 'Giữ chỗ'
                              : r.condition === 'ready'
                                ? 'Nhận khách'
                                : 'Chưa sẵn sàng'}
                        </span>
                      </button>
                    ))}
                </div>
              </section>
            ))}
          </>
        ) : (
          <section className="panel">
            {receipt ? (
              <>
                <h2>Đã nhận phòng</h2>
                <b>Tổng nhận {money(receipt.total)}</b>
                <p>Kỳ đầu {dateLabel(receipt.first)} · Chỉ điện nước</p>
              </>
            ) : room.lease ? (
              <>
                <h2>Người ở</h2>
                <p>Lịch đầu tiên {dateLabel(room.first!)}</p>
                {[...(room.members ?? []), null].map((m) => (
                  <form
                    key={m?.id ?? room.members?.length}
                    onSubmit={(e) => {
                      e.preventDefault()
                      void submit({
                        name: 'update_lease_members',
                        args: {
                          lid: room.lease,
                          member: m?.id ?? null,
                          person_name: new FormData(e.currentTarget).get(
                            'name',
                          ),
                        },
                      })
                    }}
                  >
                    <label>
                      {m?.primary
                        ? 'Đại diện'
                        : m
                          ? 'Người ở cùng'
                          : 'Thêm người ở'}
                      <input
                        disabled={locked}
                        name="name"
                        defaultValue={m?.name}
                        maxLength={120}
                        required
                      />
                    </label>
                    <button className="link" disabled={locked}>
                      {m ? 'Lưu tên' : 'Thêm người'}
                    </button>
                  </form>
                ))}
                {room.next && (
                  <button
                    disabled={locked}
                    className="cta"
                    onClick={() =>
                      submit({
                        name: 'ensure_period',
                        args: { lid: room.lease, billing_month: room.month },
                      })
                    }
                  >
                    Mở lượt ghi · {dateLabel(room.next)}
                  </button>
                )}
              </>
            ) : (
              <>
                <h2>{room.hold ? 'Nhận khách giữ chỗ' : 'Nhận khách'}</h2>
                <MoveIn room={room} save={save} locked={locked} />
              </>
            )}
            {pending && <p role="status">Đang lưu…</p>}
            {unknown && (
              <button
                className="cta"
                disabled={pending}
                onClick={() => submit(intent.current!)}
              >
                Chưa rõ kết quả · Thử lại cùng yêu cầu
              </button>
            )}
            {notice && <p role="status">{notice}</p>}
            <button
              disabled={locked}
              onClick={() => {
                select(undefined)
                setReceipt(undefined)
                notify('')
                void rooms.refetch()
              }}
            >
              Về danh sách
            </button>
          </section>
        )}
      </main>
    </>
  )
}
