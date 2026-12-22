export const timeZone = 'Asia/Ho_Chi_Minh'
export const day = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone }).format(date)
export const dateLabel = (iso: string) => iso.split('-').reverse().join('/')
export const money = (amount: number) => amount.toLocaleString('vi-VN') + ' đ'
