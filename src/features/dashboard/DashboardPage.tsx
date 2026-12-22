import { useRef, useState } from 'react'
import {
  Building2,
  CalendarDays,
  ArrowRight,
  Gauge,
  Files,
  Clock3,
  Users,
  ChevronRight,
  X,
  LogOut,
} from 'lucide-react'
import BottomNavigation, { type Tab } from '../../components/BottomNavigation'
import FinancialSummary from './FinancialSummary'
import RoomMap, { reset, type Filters } from './RoomMap'
import { period, periods, today, updated } from './dashboard.api'
import { dateLabel } from '../../lib/format'
import { useDashboard } from './useDashboard'
import type { Scenario } from './dashboard.types'
export default function DashboardPage({
  owner,
  scenario,
  logout,
}: {
  owner: string
  scenario: Scenario
  logout: () => void
}) {
  const [month, setMonth] = useState(period)
  const [filters, setFilters] = useState(reset)
  const [tab, setTab] = useState<Tab>('Tổng quan')
  const [info, setInfo] = useState({ title: '', text: '' })
  const dialog = useRef<HTMLDialogElement>(null)
  const {
    data: d,
    isPlaceholderData: loadingMonth,
    isError,
    refetch,
  } = useDashboard(owner, month, scenario)
  function detail(title: string, text: string) {
    setInfo({ title, text })
    dialog.current?.showModal()
  }
  function show(value: Partial<Filters>, target: Tab = 'Phòng') {
    setFilters({ ...reset, ...value })
    setTab(target)
    document.getElementById('rooms')?.focus({ preventScroll: true })
    document.getElementById('rooms')?.scrollIntoView()
  }
  function select(target: Tab) {
    if (target === 'Khác')
      return detail('Phiên chủ thử nghiệm', 'Chỉ sử dụng dữ liệu giả lập.')
    if (target === 'Tổng quan') {
      setTab(target)
      window.scrollTo(0, 0)
      return
    }
    if (!d)
      return detail(
        'Chưa có dữ liệu',
        'Vui lòng kiểm tra trạng thái tải tổng quan.',
      )
    if (target === 'Ghi số') show({ reading: 'Cần ghi' }, target)
    else if (target === 'Phiếu') show({ debt: 'Còn thu' }, target)
    else show({})
  }
  return (
    <>
      <header>
        <div>
          <Building2 /> SheetProjMotel <span>Dữ liệu thử nghiệm</span>
        </div>
      </header>
      <main>
        <div className="heading">
          <h1>Tổng quan</h1>
          <label>
            <CalendarDays size={18} />
            <select
              aria-label="Kỳ báo cáo"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value)
                setTab('Tổng quan')
              }}
            >
              {periods.map((m) => (
                <option key={m} value={m}>
                  Kỳ {dateLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="updated">
          Cập nhật lúc {updated} · {dateLabel(today)}
        </p>
        {isError ? (
          <section className="panel" role="alert">
            <h2>Chưa tải được tổng quan</h2>
            <button className="cta" onClick={() => refetch()}>
              Thử lại
            </button>
          </section>
        ) : !d ? (
          <div className="panel min-h-72" role="status">
            Đang tải tổng quan…
          </div>
        ) : (
          <div className="dashboard">
            <div className="stack">
              {loadingMonth ? (
                <div role="status" className="panel">
                  Đang tải tài chính…
                </div>
              ) : (
                <FinancialSummary data={d} filter={(debt) => show({ debt })} />
              )}
              <button
                className="cta"
                disabled={!d.needed}
                onClick={() => select('Ghi số')}
              >
                <span>{d.needed} phòng cần ghi</span>{' '}
                <span>· {d.late} trễ lịch</span> <ArrowRight size={20} />
              </button>
              <section className="panel">
                <h2>
                  Phòng hiện tại{' '}
                  <span className="float-right text-brand">{d.percent}%</span>
                </h2>
                <p className="mt-1">
                  Đang thuê {d.occupied}/{d.current.length} phòng trong tuyến
                </p>
                <div className="occupancy">
                  {Object.entries(d.counts).map(([status, count]) => (
                    <button key={status} onClick={() => show({ status })}>
                      <b>{count}</b>
                      {status}
                    </button>
                  ))}
                </div>
              </section>
              <section className="panel tasks">
                <h2>
                  Việc hôm nay <small>{dateLabel(today)}</small>
                </h2>
                {(
                  [
                    [
                      Gauge,
                      'Trễ lịch ghi',
                      d.late,
                      () => show({ reading: 'Trễ lịch' }),
                    ],
                    [
                      Files,
                      'Nháp chờ duyệt',
                      d.drafts,
                      () => show({ reading: 'Nháp' }),
                    ],
                    [
                      Clock3,
                      'Nợ quá hạn',
                      d.todayDebt.size,
                      () =>
                        detail(
                          'Nợ quá hạn hôm nay',
                          Array.from(
                            d.todayDebt,
                            (code) => 'Phòng ' + code,
                          ).join(', ') || 'Không có phòng quá hạn',
                        ),
                    ],
                    [
                      Users,
                      'Khách chờ',
                      d.requests.length,
                      () => detail('Khách chờ', d.requests.join(' · ')),
                    ],
                  ] as const
                ).map(([Icon, label, count, action]) => (
                  <button key={label} onClick={action}>
                    <Icon size={20} />
                    {label}
                    <b>{count}</b>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </section>
            </div>
            <RoomMap
              loadingMonth={loadingMonth}
              data={d}
              filters={filters}
              change={setFilters}
              detail={detail}
            />
          </div>
        )}
      </main>
      <BottomNavigation active={tab} select={select} />
      <dialog ref={dialog} aria-labelledby="dialog-title">
        <form method="dialog">
          <button aria-label="Đóng">
            <X />
          </button>
        </form>
        <h2 id="dialog-title">{info.title}</h2>
        <p>{info.text}</p>
        {info.title === 'Phiên chủ thử nghiệm' && (
          <button className="cta" onClick={logout}>
            <LogOut />
            Đăng xuất
          </button>
        )}
      </dialog>
    </>
  )
}
