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
const exceptions: Record<number, Status> = {
  47: 'Trống',
  48: 'Trống',
  49: 'Giữ chỗ',
  50: 'Bảo trì',
}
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
    status: exceptions[i + 1] ?? 'Đang thuê',
    scheduled: i < 4 ? '2026-12-20' : i < 14 ? '2026-12-21' : null,
    draft: i >= 14 && i < 19,
  }))
export const waiting = { label: 'Phòng chờ', order: null }
