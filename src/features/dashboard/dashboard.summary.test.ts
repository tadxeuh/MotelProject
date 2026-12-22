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
  endSession(client)
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})
