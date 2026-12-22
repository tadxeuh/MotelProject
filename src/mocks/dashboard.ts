import { rooms, waiting } from './rooms'
import type { Entry } from '../features/dashboard/dashboard.types'
export const reference = new Date('2026-12-21T09:30:00+07:00')
export const catalog = {
  rooms,
  waiting,
  requests: ['Yêu cầu 01', 'Yêu cầu 02'],
}
const december: Entry[] = rooms
  .filter((room) => room.status === 'Đang thuê')
  .map(({ code }, i) => ({
    code,
    opening: i === 0 ? 5_800_000 : 0,
    charge: i < 8 ? 3_000_000 : 2_000_000,
    received:
      i === 0
        ? 5_600_000
        : i < 8
          ? 3_000_000
          : i < 38
            ? 2_000_000
            : i === 38
              ? 600_000
              : 0,
    due: i === 0 ? '2026-12-16' : null,
  }))
export const ledger: Record<string, Entry[]> = {
  '2026-12': december,
  '2026-11': [
    {
      code: '1',
      opening: 0,
      charge: 5_800_000,
      received: 0,
      due: '2026-12-16',
    },
  ],
}
