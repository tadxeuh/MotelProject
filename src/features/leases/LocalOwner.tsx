import BillingRoom, { type BillingCommand } from '../billing/BillingRoom'
import RoomTile from '../../components/RoomTile'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, LogOut } from 'lucide-react'
import { money, dateLabel } from '../../lib/format'
import { local, overview, type Receipt, type Room, type Input } from './api'
import MoveIn from './MoveIn'
import ReadingRoute from '../readings/ReadingRoute'
import GroupBilling from '../billing/GroupBilling'
import Checkout, { type CheckoutCommand } from './Checkout'
import OwnerReceivables, { type ReceivablesCommand } from './OwnerReceivables'
import OwnerMonthReport from '../dashboard/OwnerMonthReport'
import './leases.css'

export default function LocalOwner() {
  const [owner, setOwner] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const client = useQueryClient()
  const activeUser = useRef('')
  useEffect(() => {
    if (!local) {
      setLoading(false)
      return
    }
    let mounted = true
    const { data: { subscription } } = local.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && activeUser.current &&
        session?.user.id !== activeUser.current && mounted) {
        activeUser.current = ''
        setOwner('')
        client.clear()
      }
      if (event === 'SIGNED_OUT' && mounted) {
        activeUser.current = ''
        setOwner('')
        client.clear()
      }
    })
    void local.auth.getUser().then(async ({ data, error }) => {
      if (!mounted) return
      if (!error && data.user) {
        const access = await local!.rpc('get_room_overview')
        if (mounted && !access.error) {
          activeUser.current = data.user.id
          setOwner(data.user.id)
        }
        else if (mounted) setMessage('Tài khoản không có quyền chủ trọ.')
      }
    }).catch(() => {
      if (mounted) setMessage('Không kiểm tra được phiên. Kiểm tra kết nối rồi tải lại.')
    }).finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false; subscription.unsubscribe() }
  }, [client])
  if (!local) return <main>Thiếu cấu hình Supabase hợp lệ. Liên hệ người vận hành.</main>
  if (loading) return <main role="status">Đang kiểm tra phiên chủ…</main>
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
            const access = await local!.rpc('get_room_overview')
            if (access.error) {
              await local!.auth.signOut({ scope: 'local' })
              return setMessage('Tài khoản không có quyền chủ trọ.')
            }
            setMessage('')
            activeUser.current = result.data.user.id
            setOwner(result.data.user.id)
          }}
        >
          <h1>Đăng nhập chủ trọ</h1>
          <p>{import.meta.env.PROD ? 'Hệ thống quản lý nhà trọ' : 'Supabase cục bộ · Dữ liệu thử nghiệm'}</p>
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
        activeUser.current = ''
        setOwner('')
        client.clear()
        void local!.auth.signOut({ scope: 'local' })
      }}
    />
  )
}

type Command =
  | BillingCommand
  | CheckoutCommand
  | ReceivablesCommand
  | {
      name: 'open_lease' | 'update_lease_members' | 'ensure_period'
      args: Record<string, unknown>
    }
const actions = {
  open_lease: 'open_lease',
  update_lease_members: 'members',
  ensure_period: 'ensure',
  save_reading: 'reading',
  save_water_estimate: 'water_estimate',
  confirm_water_estimate: 'confirm_water_estimate',
  replace_meter: 'replace_meter',
  revise_water_estimate: 'revise_water_estimate',
  save_draft_charges: 'draft_charges',
  issue_invoice: 'issue',
  mark_received: 'received',
  record_payment: 'receipt',
  apply_credit: 'credit',
  refund_credit: 'refund',
  reverse_payment: 'reverse',
  revise_invoice: 'revise',
  open_checkout: 'open_checkout',
  settle_deposit: 'settle_deposit',
  complete_handover: 'complete_handover',
  collect_closed_debt: 'collect_closed_debt',
} as const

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
  const [groupOpen, setGroupOpen] = useState(false)
  const [receipt, setReceipt] = useState<Receipt>()
  const [notice, notify] = useState('')
  const [pending, setPending] = useState(false)
  const [unknown, setUnknown] = useState(false)
  const intent = useRef<Command | null>(null)
  const busy = useRef(false)
  const rejectedReceipt = useRef<{ signature: string; key: string } | null>(
    null,
  )
  const [paymentRevision, setPaymentRevision] = useState(0)
  const pendingStorage = 'motel.mt02.pending.' + owner
  const [recovery, setRecovery] = useState(() =>
    localStorage.getItem(pendingStorage),
  )
  const routed = rooms.data?.filter((r) => r.kind === 'regular') ?? []

  async function reconcile() {
    if (!recovery || busy.current) return
    busy.current = true
    setPending(true)
    try {
      const [op, k] = recovery.split(':')
      const { data, error } = await local!.rpc('reconcile_mt02_command', {
        op,
        k,
      })
      if (error) throw error
      await client.invalidateQueries({ queryKey: ['integration', owner] })
      localStorage.removeItem(pendingStorage)
      setRecovery(null)
      intent.current = null
      setUnknown(false)
      if (op === 'open_lease' && data.committed) setReceipt(data.result)
      notify(
        data.committed
          ? 'Máy chủ đã lưu yêu cầu trước.'
          : 'Yêu cầu trước chưa được lưu và đã đóng. Hãy nhập lại để gửi yêu cầu mới.',
      )
    } catch {
      notify(
        'Chưa đối chiếu được kết quả. Kiểm tra phiên hoặc kết nối rồi thử lại.',
      )
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  async function submit(command: Command) {
    if (busy.current) return
    if (!intent.current && localStorage.getItem(pendingStorage)) {
      setRecovery(localStorage.getItem(pendingStorage))
      return
    }
    busy.current = true
    setPending(true)
    notify('')
    const signature = JSON.stringify(command.args)
    const retryKey =
      command.name === 'record_payment' &&
      rejectedReceipt.current?.signature === signature
        ? rejectedReceipt.current.key
        : undefined
    intent.current ??= {
      ...command,
      args: { ...command.args, k: retryKey ?? crypto.randomUUID() },
    }
    const { name, args } = intent.current
    try {
      localStorage.setItem(pendingStorage, actions[name] + ':' + args.k)
      const { data, error, status } = await local!.rpc(name, args)
      if (error && (!status || status >= 500)) throw error
      if (status === 401 || status === 403) {
        logout()
        return
      }
      localStorage.removeItem(pendingStorage)
      intent.current = null
      setUnknown(false)
      if (error) {
        if (name === 'record_payment') {
          const { k, ...payload } = args
          rejectedReceipt.current = {
            signature: JSON.stringify(payload),
            key: String(k),
          }
        }
        await client.invalidateQueries({ queryKey: ['integration', owner] })
        notify(
          error.message === 'hold_conflict' ||
            error.message === 'room_unavailable'
            ? 'Phòng đã thay đổi. Quay về danh sách để kiểm tra.'
            : ((
                {
                  stale_draft: 'Nháp đã đổi. Kiểm tra lại số mới nhất.',
                  reconcile_baseline:
                    'Cần đối chiếu mốc, đơn giá hoặc kỳ trước.',
                  reading_decreased: 'Chỉ số mới nhỏ hơn mốc cũ.',
                  handover_decreased:
                    'Chỉ số bàn giao nhỏ hơn mốc gần nhất của đồng hồ.',
                  invalid_received: 'Ngày nhận phải từ ngày xuất đến hôm nay.',
                  invalid_override:
                    'Số điều chỉnh không hợp lệ. Kiểm tra các dòng phí và giảm trừ.',
                  missing_readings: 'Cần đủ số điện và nước.',
                  estimate_mismatch: 'Lượng nước tạm khác trung bình lịch sử.',
                  estimate_reason_required: 'Cần nhập lượng tạm và lý do khi không có lịch sử.',
                  estimate_confirmation_required: 'Chủ cần xác nhận nước tạm trước khi phát hành.',
                  replacement_review: 'Cần rà lại số và lịch sử trước khi thay đồng hồ.',
                  reconciliation_rate_review: 'Đơn giá nước thay đổi. Chủ cần duyệt đối soát.',
                  historical_downstream_review: 'Kỳ sau đã phát hành. Chủ cần duyệt số ghi muộn.',
                  settled_estimate_revision_review: 'Phiếu tạm đã đối soát. Cần điều chỉnh có kiểm toán.',
                  anchor_already_settled: 'Mốc nước này đã được đối soát.',
                  invalid_estimate_revision: 'Lượng nước tạm hoặc lý do sửa không hợp lệ.',
                  duplicate_rent_warning:
                    'Đối chiếu tiền tháng đầu để tránh thu trùng.',
                  stale_invoice:
                    'Phiếu đã đổi phiên bản. Kiểm tra lại phân bổ.',
                  credit_unavailable:
                    'Dư khả dụng không đủ hoặc giao dịch đã được sử dụng.',
                  invalid_allocation:
                    'Số phân bổ vượt số thu hoặc dư của đích.',
                  bank_reference_required: 'Nhập mã giao dịch đã đối chiếu.',
                  reauth_required: 'Cần xác thực lại.',
                  pending_regular: 'Cần hoàn tất các kỳ định kỳ đến hạn trước khi trả phòng.',
                  checkout_unavailable: 'Đợt thuê đã có phiếu kỳ cuối hoặc đã đóng.',
                  invalid_checkout: 'Kiểm tra số điện, nước cuối và phí vệ sinh.',
                  cleaning_reason_required: 'Phí vệ sinh cần ghi lý do.',
                  refund_not_confirmed: 'Chỉ ghi hoàn sau khi đã thực sự giao/chuyển tiền.',
                  invalid_refund_method: 'Chọn cách hoàn; chuyển khoản cần mã giao dịch.',
                  deposit_unavailable: 'Số cọc còn lại không đủ hoặc đã được xử lý.',
                  refund_with_debt_review: 'Cần bù khoản nợ đang có trước khi hoàn cọc còn lại.',
                  deposit_unsettled: 'Cần bù hoặc hoàn hết cọc trước khi bàn giao.',
                  debt_unresolved: 'Cần thu đủ, hoặc chọn cho nợ và ghi lý do.',
                  closed_debt_exceeded: 'Số thu vượt nợ ròng mới nhất. Kiểm tra lại.',
                  closed_lease_required: 'Đợt thuê này chưa đóng.',
                  credit_unresolved: 'Còn tiền dư chưa xử lý trước khi bàn giao.',
                  early_checkout_approval_required: 'Chủ cần duyệt cọc khi trả trước sáu tháng.',
                  checkout_required: 'Cần chốt số và phát hành phiếu kỳ cuối trước.',
                } as Record<string, string>
              )[error.message] ??
                (error.code === '23505'
                  ? 'Giao dịch hoặc mã chuyển khoản đã tồn tại.'
                  : 'Không thể lưu. Kiểm tra quyền, mốc, ngày và số tiền.')),
        )
        return
      }
      if (name === 'record_payment' || name === 'collect_closed_debt') {
        rejectedReceipt.current = null
        setPaymentRevision((revision) => revision + 1)
      }
      if (name === 'open_lease') setReceipt(data)
      else
        notify(
          name === 'ensure_period'
            ? 'Đã mở lượt ghi.'
            : name === 'update_lease_members'
              ? 'Đã lưu người ở.'
              : name === 'record_payment' || name === 'collect_closed_debt'
                ? 'Đã ghi nhận thu.'
                : 'Đã lưu thao tác.',
        )
      await client.invalidateQueries({ queryKey: ['integration', owner] })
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
          SheetProjMotel<span>{import.meta.env.PROD ? 'Quản lý' : 'Thử nghiệm cục bộ'}</span>
        </div>
      </header>
      <main className="leases">
        <div className="heading">
          <h1>{room ? 'Phòng ' + room.code : 'Tổng quan phòng'}</h1>
          <button aria-label="Đăng xuất" onClick={logout}>
            <LogOut size={20} />
          </button>
        </div>
        {recovery ? (
          <section className="panel">
            <h2>Đối chiếu yêu cầu trước</h2>
            <p role="status">{notice}</p>
            <button className="cta" disabled={pending} onClick={reconcile}>
              Kiểm tra với máy chủ
            </button>
          </section>
        ) : rooms.isError ? (
          <section role="alert">
            Không tải được danh sách. Kiểm tra phiên và quyền chủ.
            <button className="cta" onClick={() => rooms.refetch()}>
              Thử lại
            </button>
          </section>
        ) : !rooms.data ? (
          <p>Đang tải phòng…</p>
        ) : !room && !receipt ? (
          <>
            <OwnerMonthReport owner={owner} />
            <OwnerReceivables owner={owner} submit={submit} locked={locked} paymentRevision={paymentRevision} />
            {unknown && <button className="cta" disabled={pending} onClick={() => submit(intent.current!)}>Chưa rõ kết quả · Thử lại cùng yêu cầu</button>}
            <button className="cta" onClick={() => setGroupOpen((value) => !value)}
              aria-expanded={groupOpen}>Duyệt và xuất nhóm</button>
            {groupOpen && <GroupBilling owner={owner} onRoom={(id) => {
              select(rooms.data.find((r) => r.id === id))
              setGroupOpen(false)
            }} />}
            <ReadingRoute
              owner={owner}
              onRoom={(id) => select(rooms.data.find((r) => r.id === id))}
            />
            <p>
              {rooms.data.length} vị trí · {routed.length} phòng trong tuyến ·{' '}
              {routed.filter((r) => r.lease).length} đang thuê ·{' '}
              {routed.filter((r) => r.next).length} cần ghi ·{' '}
              {routed.filter((r) => r.ready).length} chờ duyệt
            </p>
            {[...new Set(routed.map((r) => r.zone))].map((zone) => (
              <section key={zone} className="panel mt-4">
                <h2>{zone}</h2>
                <div className="tiles">
                  {routed
                    .filter((r) => r.zone === zone)
                    .map((r) => (
                      <RoomTile
                        key={r.id}
                        code={r.code}
                        status={
                          r.lease
                            ? r.next
                              ? 'Cần ghi'
                              : r.ready
                                ? 'Chờ duyệt'
                                : 'Đang thuê'
                            : r.condition === 'maintenance'
                              ? 'Bảo trì'
                              : r.condition !== 'ready'
                                ? 'Ngưng sử dụng'
                                : r.hold
                                  ? 'Giữ chỗ'
                                  : 'Trống'
                        }
                        disabled={r.condition !== 'ready' && !r.lease}
                        onClick={() => select(r)}
                      />
                    ))}
                </div>
              </section>
            ))}
            {rooms.data.some((r) => r.kind === 'waiting') && (
              <p className="mt-4">Phòng chờ · Ngoài tuyến</p>
            )}
            <p role="status">{notice}</p>
          </>
        ) : (
          <section className="panel">
            {receipt ? (
              <>
                <h2>Đã nhận phòng</h2>
                <p>Cọc riêng · {money(receipt.deposit)}</p>
                <p>Tháng đầu · {money(receipt.rent)}</p>
                <b>Tổng nhận {money(receipt.total)}</b>
                <p>Kỳ đầu {dateLabel(receipt.first)} · Tiền phòng mặc định 0</p>
              </>
            ) : room?.lease ? (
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
                <BillingRoom
                  paymentRevision={paymentRevision}
                  owner={owner}
                  room={room}
                  submit={submit}
                  locked={locked}
                />
                <Checkout room={room} owner={owner} submit={submit} locked={locked} />
              </>
            ) : (
              room && (
                <>
                  <h2>{room.hold ? 'Nhận khách giữ chỗ' : 'Nhận khách'}</h2>
                  <MoveIn room={room} save={save} locked={locked} />
                </>
              )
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
