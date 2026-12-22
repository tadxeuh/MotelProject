import type { Entry, Room } from './dashboard.types'
export function financial(entries: Entry[], cutoff: string) {
  const balances = new Map<string, number>()
  const overdueRooms = new Set<string>()
  let opening = 0,
    charge = 0,
    received = 0,
    overdue = 0
  for (const row of entries) {
    opening += row.opening
    charge += row.charge
    received += row.received
    const balance = row.opening + row.charge - row.received
    balances.set(row.code, (balances.get(row.code) ?? 0) + balance)
    if (row.due && row.due < cutoff && balance > 0) {
      overdue += balance
      overdueRooms.add(row.code)
    }
  }
  const total = opening + charge
  return {
    opening,
    charge,
    received,
    total,
    outstanding: total - received,
    overdue,
    overdueRooms,
    balances,
    empty: entries.length === 0,
  }
}
export function operations(rooms: Room[], today: string) {
  const current = rooms.map((room) => ({
    ...room,
    reading:
      room.scheduled && room.scheduled <= today
        ? room.scheduled < today
          ? 'Trễ lịch'
          : 'Đến lịch'
        : 'Không cần ghi',
  }))
  const counts: Record<Room['status'], number> = {
    'Đang thuê': 0,
    Trống: 0,
    'Giữ chỗ': 0,
    'Bảo trì': 0,
  }
  for (const room of current) counts[room.status]++
  const occupied = counts['Đang thuê']
  return {
    current,
    counts,
    occupied,
    percent: current.length ? Math.round((100 * occupied) / current.length) : 0,
    needed: current.filter((r) => r.reading !== 'Không cần ghi').length,
    late: current.filter((r) => r.reading === 'Trễ lịch').length,
    drafts: current.filter((r) => r.draft).length,
  }
}
