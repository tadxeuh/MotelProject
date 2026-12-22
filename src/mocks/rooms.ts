import type { Room, Status } from '../features/dashboard/dashboard.types'
const stages = [
  ['Trệt', '', '', 8],
  ['Trệt A', '', 'A', 8],
  ['Lầu 1', '1.', '', 8],
  ['Lầu 1A', '1.', 'A', 8],
  ['Lầu 2A', '2.', 'A', 8],
  ['Nhóm A', 'A', '', 4],
  ['Trệt B', '', 'B', 3],
  ['Lầu 1B', '1.', 'B', 3],
] as const
const exceptions: Record<string, Status> = {
  '3B': 'Trống',
  '1.1B': 'Trống',
  '1.2B': 'Giữ chỗ',
  '1B': 'Bảo trì',
}
const late = new Set(['4', '7A', 'A1', '2B'])
const due = new Set([
  '1',
  '8',
  '2A',
  '1.1',
  '1.6',
  '1.7A',
  '2.1A',
  '2.6A',
  'A4',
  '1.3B',
])
const drafts = new Set(['8A', '1.2', '1.3', '1.4', '1.5'])
export const rooms: Room[] = stages
  .flatMap(([group, prefix, suffix, size]) =>
    Array.from({ length: size }, (_, i) => ({
      group,
      code: prefix + (i + 1) + suffix,
    })),
  )
  .map((room, i) => ({
    ...room,
    order: i + 1,
    status: exceptions[room.code] ?? 'Đang thuê',
    scheduled: late.has(room.code)
      ? '2026-12-20'
      : due.has(room.code)
        ? '2026-12-21'
        : null,
    draft: drafts.has(room.code),
  }))
export const waiting = { label: 'Phòng chờ', order: null }
