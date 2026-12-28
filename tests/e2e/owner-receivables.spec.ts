import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('owner collects debt from closed lease after room has a new tenant', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://127.0.0.1:5176')
  let bearer = ''
  await page.route('**/rest/v1/rpc/get_room_overview', async route => {
    bearer = route.request().headers().authorization
    await route.continue()
  })
  await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
  await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByText(/51 vị trí/)).toBeVisible()
  const rpc = async (name: string, data: Record<string, unknown> = {}) => {
    const res = await page.request.post(process.env.VITE_SUPABASE_URL + '/rest/v1/rpc/' + name, {
      headers: { authorization: bearer, apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY! }, data,
    })
    expect(res.ok(), name + ': ' + await res.text()).toBeTruthy()
    return res.json()
  }
  const report = page.getByRole('region', { name: 'Báo cáo tháng' })
  await expect(report.getByText('Phát sinh theo ngày thực tế phát hành phiếu.', { exact: false })).toBeVisible()
  const selectedMonth = await report.getByLabel('Kỳ báo cáo').inputValue()
  const monthData = await rpc('get_owner_month_report', { report_month: selectedMonth + '-01' })
  await expect(report.getByLabel('Còn phải thu theo đợt')).toContainText(monthData.summary.net_due.toLocaleString('vi-VN') + ' đ')
  await report.getByLabel('Kỳ báo cáo').fill('2025-01')
  await expect(report.getByText('31/01/2025', { exact: false })).toBeVisible()
  await report.getByLabel('Kỳ báo cáo').fill(selectedMonth)
  const room = (await rpc('get_room_overview')).find((r: { code: string; lease: string | null; condition: string }) => r.code === '1.2' && !r.lease && r.condition === 'ready')
  expect(room).toBeTruthy()
  const input = { room: room.id, started: new Date(Date.now() - 2 * 86400000).toISOString(), primary: 'Khách cũ thu nợ thử', others: [], confirmed: true,
    deposit: 100000, rent: 2500000, electricity: 0, water: 0, electricPrice: 4000, waterPrice: 15000, internetPrice: 80000, lines: 1, fixed: 0 }
  const old = await rpc('open_lease', { k: randomUUID(), p: input })
  const lid = old.lease
  const opened = await rpc('open_checkout', { k: randomUUID(), lid, p: { electricity: 100, water: 10, cleaning: 150000, reason: 'Vệ sinh' } })
  const target = (await rpc('get_checkout_context', { lid })).targets.find((r: { invoice: string }) => r.invoice === opened.invoice)
  await rpc('settle_deposit', { k: randomUUID(), lid, p: { allocations: [{ id: target.id, invoice: target.invoice, amount: 100000 }], refund: 0 } })
  await rpc('complete_handover', { k: randomUUID(), lid, mode: 'allow_debt', reason: 'Chủ đồng ý', room_condition: 'ready', early_approved: true })
  const next = await rpc('open_lease', { k: randomUUID(), p: { ...input, started: new Date().toISOString(), primary: 'Khách mới độc lập', electricity: 100, water: 10 } })
  const nextBalance = (await rpc('get_checkout_context', { lid: next.lease })).balance
  await page.reload()
  await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
  await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await page.getByText(/Công nợ khách đã trả phòng/).click()
  await page.getByRole('button', { name: /Khách cũ thu nợ thử/ }).click()
  await page.locator(`input[name="allocate-${target.id}"]`).fill('600000')
  await page.getByLabel('Tôi xác nhận đã thực nhận khoản tiền trên').check()
  await page.getByRole('button', { name: 'Ghi nhận thu nợ khách cũ' }).click()
  await expect.poll(async () => (await rpc('get_checkout_context', { lid })).balance).toBe(0)
  await expect(page.getByRole('button', { name: /Khách cũ thu nợ thử/ })).toHaveCount(0)
  expect((await rpc('get_checkout_context', { lid: next.lease })).balance).toBe(nextBalance)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
