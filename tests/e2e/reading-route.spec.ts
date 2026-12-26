import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('T07/T24: skip another stop, retain failed electric input and safely retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://127.0.0.1:5176')
  let authorization = ''
  await page.route('**/rest/v1/rpc/get_room_overview', async (route) => {
    authorization = route.request().headers().authorization
    await route.continue()
  })
  const login = async () => {
    await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
    await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await expect(page.getByText(/51 vị trí/)).toBeVisible()
  }
  await login()
  const rpc = async (name: string, data: Record<string, unknown>) => {
    const response = await page.request.post(
      process.env.VITE_SUPABASE_URL + '/rest/v1/rpc/' + name,
      { headers: { authorization, apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY! }, data },
    )
    expect(response.ok()).toBeTruthy()
    return response.json()
  }
  const rooms = await rpc('get_room_overview', {}) as { code: string; id: string }[]
  for (const code of ['1.8A', '2.8A']) {
    const room = rooms.find((entry) => entry.code === code)!
    const opened = await rpc('open_lease', { k: randomUUID(), p: {
      room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách thử tuyến',
      others: [], confirmed: true, deposit: 0, rent: 2000000,
      electricity: 0, water: 0, electricPrice: 4000, waterPrice: 15000,
      internetPrice: 0, lines: 0, fixed: 0,
    } })
    await rpc('ensure_period', {
      k: randomUUID(), lid: opened.lease, billing_month: '2024-12-01',
    })
  }
  await page.reload()
  await login()
  const route = page.getByRole('region', { name: 'Tuyến ghi điện nước' })
  await expect(route.getByRole('button', { name: 'Mở phòng 1.8A' })).toBeVisible()
  await expect(route.getByRole('button', { name: 'Mở phòng 2.8A' })).toBeVisible()
  // Open this stop directly; earlier eligible stops stay on the route.
  await route.getByRole('button', { name: 'Mở phòng 2.8A' }).click()
  const electric = page.getByLabel('Điện · Chỉ số mới')
  await electric.fill('70')
  await page.route('**/rest/v1/rpc/save_reading', async (intercept) => {
    await page.unroute('**/rest/v1/rpc/save_reading')
    await intercept.abort()
  })
  await page.getByRole('button', { name: 'Lưu số điện' }).click()
  const retry = page.getByRole('button', { name: /Thử lại cùng yêu cầu/ })
  await expect(retry).toBeVisible()
  await expect(electric).toHaveValue('70')
  await retry.click()
  await expect(page.getByText('Đã lưu thao tác.')).toBeVisible()
  await expect(page.getByLabel('Nước · Chỉ số mới')).toHaveValue('')
  await page.getByRole('button', { name: 'Về danh sách' }).click()
  await expect(route.getByRole('button', { name: 'Mở phòng 1.8A' })).toBeVisible()
  await expect(route.getByRole('button', { name: 'Mở phòng 2.8A' })).toBeVisible()
})
