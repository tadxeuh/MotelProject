import { useState } from 'react'
import { Search, ChevronDown } from 'lucide-react'
import type { Dashboard } from './dashboard.api'
import { money } from '../../lib/format'
export const reset = { status: '', reading: '', debt: '', search: '' }
export type Filters = typeof reset
export default function RoomMap({
  data,
  loadingMonth,
  filters,
  change,
  detail,
}: {
  data: Dashboard
  loadingMonth: boolean
  filters: Filters
  change: (value: Filters) => void
  detail: (title: string, text: string) => void
}) {
  const [collapsed, setCollapsed] = useState<{
    filters: Filters
    groups: string[]
  }>({ filters, groups: [] })
  const closed = collapsed.filters === filters ? collapsed.groups : []
  const setClosed = (groups: string[]) => setCollapsed({ filters, groups })
  const { status, reading, debt, search } = filters
  const query = search.trim().toUpperCase()
  const finance = loadingMonth ? undefined : data.finance
  const balance = (code: string) => finance?.balances.get(code) ?? 0
  const matches = data.current.filter(
    (r) =>
      (!status || status === r.status) &&
      r.code.includes(query) &&
      (!reading ||
        (reading === 'Cần ghi'
          ? r.reading !== 'Không cần ghi'
          : reading === 'Nháp'
            ? r.draft
            : r.reading === reading)) &&
      (!debt ||
        (debt === 'Quá hạn'
          ? finance?.overdueRooms.has(r.code)
          : balance(r.code) > 0)),
  )
  const exact = matches.findIndex((r) => r.code === query)
  if (exact > 0) matches.unshift(...matches.splice(exact, 1))
  const groups = [...new Set(matches.map((r) => r.group))]
  const waiting = !status && !reading && !debt && !query
  return (
    <section id="rooms" className="panel" tabIndex={-1}>
      <h2>
        Sơ đồ phòng{' '}
        <small>
          {loadingMonth && debt ? null : (
            <>· {matches.length + Number(waiting)} vị trí</>
          )}
        </small>
      </h2>
      <label className="search">
        <Search size={19} />
        <input
          type="search"
          aria-label="Tìm mã phòng"
          placeholder="Tìm mã phòng"
          value={search}
          onChange={(e) => {
            change({ ...filters, search: e.target.value })
          }}
        />
      </label>
      <div className="filters">
        {(
          [
            [
              'status',
              'Tình trạng',
              'Đang thuê',
              'Trống',
              'Giữ chỗ',
              'Bảo trì',
            ],
            [
              'reading',
              'Ghi số',
              'Cần ghi',
              'Trễ lịch',
              'Không cần ghi',
              'Nháp',
            ],
            ['debt', 'Công nợ', 'Còn thu', 'Quá hạn'],
          ] as const
        ).map(([key, label, ...options]) => (
          <select
            key={key}
            aria-label={label}
            value={filters[key]}
            onChange={(e) => {
              change({ ...filters, [key]: e.target.value })
            }}
          >
            <option value="">{label}</option>
            {options.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
      </div>
      {!waiting && (
        <button className="link" onClick={() => change(reset)}>
          Xóa bộ lọc
        </button>
      )}
      {loadingMonth && debt ? (
        <p>Đang tải công nợ…</p>
      ) : (
        !matches.length && <p>Không tìm thấy phòng phù hợp.</p>
      )}
      {groups.map((group) => {
        const open = !closed.includes(group)
        return (
          <div key={group}>
            <button
              className="group-title"
              aria-expanded={open}
              onClick={() =>
                setClosed(
                  open ? [...closed, group] : closed.filter((g) => g !== group),
                )
              }
            >
              {group}
              <ChevronDown className={open ? 'rotate-180' : ''} />
            </button>
            {open && (
              <div className="tiles">
                {matches
                  .filter((r) => r.group === group)
                  .map((r) => {
                    const flag = r.draft
                      ? 'Nháp'
                      : r.reading === 'Không cần ghi'
                        ? r.status
                        : r.reading
                    const due = finance?.overdueRooms.has(r.code)
                    return (
                      <button
                        key={r.code}
                        aria-label={'Phòng ' + r.code}
                        data-state={flag}
                        onClick={() =>
                          detail(
                            'Phòng ' + r.code,
                            [
                              group,
                              r.status,
                              r.reading,
                              r.draft ? 'Nháp chờ duyệt' : '',
                              !finance
                                ? 'Đang tải công nợ…'
                                : finance.empty
                                  ? 'Kỳ chưa có phiếu'
                                  : 'Còn thu ' + money(balance(r.code)),
                              due ? 'Quá hạn' : '',
                            ]
                              .filter(Boolean)
                              .join(' · '),
                          )
                        }
                      >
                        <b>{r.code}</b>
                        <span>{flag}</span>
                        {due && <span className="debt-badge">Quá hạn</span>}
                      </button>
                    )
                  })}
              </div>
            )}
          </div>
        )
      })}
      {waiting && <p className="mt-4">{data.waiting.label} · Ngoài tuyến</p>}
    </section>
  )
}
