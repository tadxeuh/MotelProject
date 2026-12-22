import { catalog, ledger, reference } from '../../mocks/dashboard'
import { day, timeZone } from '../../lib/format'
import { financial, operations } from './dashboard.summary'
import type { Scenario } from './dashboard.types'
export const today = day(reference)
export const period = today.slice(0, 7)
export const periods = [period, '2026-11', '2026-10']
export const updated = reference.toLocaleTimeString('vi-VN', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
})
export function loadDashboard(
  month: string,
  scenario: Scenario,
  fail: boolean,
  signal: AbortSignal,
  now = reference,
) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => (fail ? reject(new Error('Lỗi tải')) : resolve()),
      month === '2026-11' ? 550 : 180,
    )
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  }).then(() => {
    const date = day(now)
    const rooms =
      scenario === 'done'
        ? catalog.rooms.map((r) => ({ ...r, scheduled: null }))
        : catalog.rooms
    const cutoff =
      month === date.slice(0, 7)
        ? date
        : day(
            new Date(
              Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
            ),
          )
    const finance = financial(ledger[month] ?? [], cutoff)
    return {
      ...operations(rooms, date),
      waiting: catalog.waiting,
      requests: catalog.requests,
      finance,
      cutoff,
      todayDebt:
        month === date.slice(0, 7)
          ? finance.overdueRooms
          : financial(ledger[date.slice(0, 7)] ?? [], date).overdueRooms,
    }
  })
}
export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>
