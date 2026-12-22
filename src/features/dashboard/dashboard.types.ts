export type Status = 'Đang thuê' | 'Trống' | 'Giữ chỗ' | 'Bảo trì'
export type Room = {
  code: string
  group: string
  order: number
  status: Status
  scheduled: string | null
  draft: boolean
}
export type Entry = {
  code: string
  opening: number
  charge: number
  received: number
  due: string | null
}
export type Scenario = 'normal' | 'retry' | 'done'
