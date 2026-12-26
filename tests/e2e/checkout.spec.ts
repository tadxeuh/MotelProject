import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('T11/T31: owner settles actual refund and completes early checkout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://127.0.0.1:5176')
  let bearer = ''
  await page.route('**/rest/v1/rpc/get_room_overview', async (route) => {
    bearer = route.request().headers().authorization
    await route.continue()
  })
  await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
  await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByText(/51 vị trí/)).toBeVisible()
  const rpc = async (name: string, data: Record<string, unknown>) => {
    const response = await page.request.post(process.env.VITE_SUPABASE_URL + '/rest/v1/rpc/' + name, {
      headers: { authorization: bearer, apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY! }, data,
    })
    expect(response.ok(), name + ': ' + await response.text()).toBeTruthy()
    return response.json()
  }
  const room = (await rpc('get_room_overview', {}) as { code: string; id: string; lease: string | null }[])
    .find((r) => r.code === '1.8')!
  expect(room.lease).toBeNull()
  const lease = await rpc('open_lease', { k: randomUUID(), p: {
    room: room.id, started: new Date(Date.now() - 2 * 86400000).toISOString(),
    primary: 'Khách trả phòng thử', others: [], confirmed: true,
    deposit: 2500000, rent: 2500000, electricity: 0, water: 0,
    electricPrice: 4000, waterPrice: 15000, internetPrice: 80000, lines: 1, fixed: 0,
  } })
  await page.reload()
  await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
  await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await page.getByRole('button', { name: '1.8 Đang thuê', exact: true }).click()
  await page.getByText('Trả phòng và quyết toán cọc').click()
  await page.getByLabel(/Điện cuối/).fill('100')
  await page.getByLabel(/Nước cuối/).fill('10')
  await page.getByLabel('Phí vệ sinh (mặc định 0)').fill('150000')
  await page.getByLabel('Nguyên nhân phí vệ sinh').fill('Vệ sinh theo bàn giao')
  await page.getByRole('button', { name: 'Chốt số cuối và phát hành phiếu' }).click()
  await expect(page.getByText('Phiếu kỳ cuối đã phát hành', { exact: false })).toBeVisible()
  const invoice = (await rpc('get_checkout_context', { lid: lease.lease })).invoice as string
  const context = await rpc('get_checkout_context', { lid: lease.lease })
  const target = context.targets.find((t: { invoice: string }) => t.invoice === invoice)
  await page.locator(`input[name="offset-${target.id}"]`).fill('700000')
  await page.getByLabel('Đã hoàn cọc thực tế').fill('1800000')
  await page.getByLabel('Tôi xác nhận đã thực sự giao/chuyển số tiền hoàn trên').check()
  await page.getByRole('button', { name: 'Ghi bù/hoàn cọc' }).click()
  await expect(page.getByText('Cọc thực còn giữ: 0 đ', { exact: false })).toBeVisible()
  await page.getByLabel('Chủ duyệt xử lý cọc khi trả trước sáu tháng').check()
  await page.getByRole('button', { name: 'Hoàn tất bàn giao' }).click()
  await expect.poll(async () => (await rpc('get_checkout_context', { lid: lease.lease })).active).toBe(false)
  const result = await rpc('get_checkout_context', { lid: lease.lease })
  expect(result.active).toBe(false)
  expect(result.handover.debt_at_close).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
