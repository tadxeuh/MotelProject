import { expect, test } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { endSession } from '../session/mockSession'
import { loadDashboard } from './dashboard.api'
import { financial } from './dashboard.summary'
import { day } from '../../lib/format'
const load = (month = '2026-12') =>
  loadDashboard(month, 'normal', false, new AbortController().signal)
test('T01.1 T01.2 T01.6 Số tiền, công suất, tuyến và lịch', async () => {
  const d = await load()
  expect(d.finance).toMatchObject({
    opening: 5800000,
    charge: 100000000,
    total: 105800000,
    received: 87200000,
    outstanding: 18600000,
    overdue: 3200000,
  })
  expect(d).toMatchObject({
    occupied: 46,
    percent: 92,
    needed: 14,
    late: 4,
    waiting: { order: null },
  })
  expect(d.current.map((r) => r.order)).toEqual(
    Array.from({ length: 50 }, (_, i) => i + 1),
  )
  expect(new Set(d.current.map((r) => r.code)).size).toBe(50)
  expect(
    ['Đang thuê', 'Trống', 'Giữ chỗ', 'Bảo trì'].map(
      (status) => d.current.filter((r) => r.status === status).length,
    ),
  ).toEqual([46, 2, 1, 1])
  expect(d.current.filter((r) => r.reading === 'Đến lịch')).toHaveLength(10)
})
test('Hạn theo giờ Việt Nam, chưa nhận chưa quá hạn', () => {
  const cutoff = day(new Date('2026-12-20T17:00:00Z'))
  expect(cutoff).toBe('2026-12-21')
  const rows = ['2026-12-20', '2026-12-21', null].map((due, i) => ({
    due,
    code: String(i),
    opening: 0,
    charge: 100,
    received: 10,
  }))
  expect(financial(rows, cutoff)).toMatchObject({
    overdue: 90,
    outstanding: 270,
  })
})
test('T02.5 Xóa dữ liệu riêng và hủy truy vấn', async () => {
  const client = new QueryClient()
  client.setQueryData(['dashboard', 'owner'], await load())
  expect(client.getQueryCache().getAll()).toHaveLength(1)
  let respond!: (result: string) => void
  const delayed = new Promise<string>((resolve) => {
    respond = resolve
  })
  let request!: AbortSignal
  const pending = client.fetchQuery({
    queryKey: ['dashboard', 'owner', '2026-11'],
    queryFn: ({ signal }) => {
      request = signal
      return delayed
    },
  })
  expect(client.isFetching()).toBe(1)
  expect(request.aborted).toBe(false)
  endSession(client)
  expect(request.aborted).toBe(true)
  respond('Dữ liệu đến muộn')
  await expect(pending).rejects.toThrow('CancelledError')
  await delayed
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})

test('T01.6 Tuyến 21/12 và trạng thái từng phòng', async () => {
  const d = await load()
  const stages = [
    ['Trệt', '1 2 3 4 5 6 7 8'],
    ['Trệt A', '1A 2A 3A 4A 5A 6A 7A 8A'],
    ['Lầu 1', '1.1 1.2 1.3 1.4 1.5 1.6 1.7 1.8'],
    ['Lầu 1A', '1.1A 1.2A 1.3A 1.4A 1.5A 1.6A 1.7A 1.8A'],
    ['Lầu 2A', '2.1A 2.2A 2.3A 2.4A 2.5A 2.6A 2.7A 2.8A'],
    ['Nhóm A', 'A1 A2 A3 A4'],
    ['Trệt B', '1B 2B 3B'],
    ['Lầu 1B', '1.1B 1.2B 1.3B'],
  ]
  expect(d.current.map((r) => [r.group, r.code])).toEqual(
    stages.flatMap(([group, codes]) =>
      codes.split(' ').map((code) => [group, code]),
    ),
  )
  expect(d.waiting).toEqual({ label: 'Phòng chờ', order: null })
  expect(
    d.current.filter((r) => r.reading !== 'Không cần ghi').map((r) => r.code),
  ).toEqual('1 4 8 2A 7A 1.1 1.6 1.7A 2.1A 2.6A A1 A4 2B 1.3B'.split(' '))
  expect(
    d.current.filter((r) => r.reading === 'Trễ lịch').map((r) => r.code),
  ).toEqual(['4', '7A', 'A1', '2B'])
  expect(d.drafts).toBe(5)
  for (const room of d.current) {
    expect(d.finance.balances.has(room.code)).toBe(room.status === 'Đang thuê')
    if (room.draft || room.scheduled) expect(room.status).toBe('Đang thuê')
    if (room.draft) expect(room.scheduled).toBeNull()
  }
})
