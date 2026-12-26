import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

test('T09/T10/T20: group issue isolates stale draft and exports only confirmed owner pages', async ({ page }, info) => {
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
  const rooms = (await rpc('get_room_overview', {})) as { id: string; code: string; kind: string; lease: string | null }[]
  // Reserve rooms that other integration specs do not use; the shared
  // isolated Supabase instance still runs the suites sequentially.
  const chosen = ['1A', '3A', '4A'].map((code) => rooms.find((room) => room.code === code && room.kind === 'regular' && !room.lease)!)
  expect(chosen.every(Boolean)).toBeTruthy()
  expect(chosen).toHaveLength(3)
  const periods: string[] = []
  for (const room of chosen) {
    const lease = await rpc('open_lease', { k: randomUUID(), p: {
      room: room.id, started: '2024-11-15T10:00:00+07:00', primary: 'Khách nhóm thử',
      others: [], confirmed: true, deposit: 2500000, rent: 2000000,
      electricity: 0, water: 0, electricPrice: 4000, waterPrice: 15000,
      internetPrice: 80000, lines: 1, fixed: 0,
    } })
    const [pid] = await rpc('ensure_period', { k: randomUUID(), lid: lease.lease, billing_month: '2024-12-01' })
    periods.push(pid)
    await rpc('save_reading', { k: randomUUID(), pid, v: 0, kind: 'electricity', reading: 100 })
    await rpc('save_reading', { k: randomUUID(), pid, v: 1, kind: 'water', reading: 8 })
  }
  await page.getByRole('button', { name: 'Duyệt và xuất nhóm' }).click()
  for (const room of chosen) await expect(page.getByRole('checkbox', { name: 'Chọn phòng ' + room.code })).toBeVisible()
  for (const room of chosen) await page.getByRole('checkbox', { name: 'Chọn phòng ' + room.code }).check()
  await expect(page.getByText('3 phiếu đã chọn', { exact: false })).toBeVisible()
  await rpc('save_draft_charges', { k: randomUUID(), pid: periods[2], v: 2,
    overrides: { reason: 'Thay đổi trên thiết bị thứ hai', other: 1000 } })
  await page.getByText('Kiểm tra lần cuối').click()
  await page.getByRole('button', { name: 'Xác nhận phát hành 3 phiếu' }).click()
  await expect(page.getByText('Phòng ' + chosen[2].code + ': Nháp đã đổi. Mở phòng và duyệt lại.')).toBeVisible()
  for (const room of chosen.slice(0, 2)) await expect(page.getByText('Phòng ' + room.code + ': Đã phát hành')).toBeVisible()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Tải PDF tổng cho chủ' }).click()
  const path = info.outputPath('group-owner.pdf')
  await (await downloaded).saveAs(path)
  const pdf = await readFile(path)
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF')
  expect((pdf.toString().match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(2)
  const groups = await rpc('get_group_billing_context', {}) as { code: string; periods: { id: string; invoice: string | null }[] }[]
  expect(groups.find((group) => group.code === chosen[2].code)?.periods.find((p) => p.id === periods[2])?.invoice).toBeNull()
  for (const group of groups.filter((group) => chosen.slice(0, 2).some((r) => r.code === group.code))) {
    const invoice = group.periods.find((p) => periods.includes(p.id))?.invoice
    expect(invoice).toBeTruthy()
    const detail = await rpc('get_invoice_detail', { iid: invoice })
    expect(detail.received).toBeNull()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
