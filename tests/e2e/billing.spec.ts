import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

for (const [width, height, code] of [
  [360, 800, '5A'],
  [390, 844, '6A'],
  [1440, 900, '7A'],
] as const) {
  test('T05 BILLING ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('http://127.0.0.1:5176')
    let auth = ''
    await page.route('**/rest/v1/rpc/get_room_overview', async (route) => {
      auth = route.request().headers().authorization
      await route.continue()
    })
    await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
    await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await expect(page.getByText(/51 vị trí/)).toBeVisible()
    const setup = async (name: string, data: Record<string, unknown>) => {
      const response = await page.request.post(
        process.env.VITE_SUPABASE_URL + '/rest/v1/rpc/' + name,
        {
          headers: {
            authorization: auth,
            apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY!,
          },
          data,
        },
      )
      expect(response.ok()).toBeTruthy()
      return response.json()
    }
    const rooms = (await setup('get_room_overview', {})) as {
      code: string
      id: string
    }[]
    const room = rooms.find((r) => r.code === code)!
    const opened = await setup('open_lease', {
      k: randomUUID(),
      p: {
        room: room.id,
        started: '2024-11-15T10:00:00+07:00',
        primary: 'Khách thử',
        others: [],
        confirmed: true,
        deposit: 2500000,
        rent: 2000000,
        electricity: 400,
        water: 330,
        electricPrice: 4000,
        waterPrice: 15000,
        internetPrice: 80000,
        lines: 1,
        fixed: 0,
      },
    })
    const [first] = await setup('ensure_period', {
      k: randomUUID(),
      lid: opened.lease,
      billing_month: '2025-01-01',
    })
    await setup('save_reading', {
      k: randomUUID(),
      pid: first,
      v: 0,
      kind: 'electricity',
      reading: 400,
    })
    await setup('save_reading', {
      k: randomUUID(),
      pid: first,
      v: 1,
      kind: 'water',
      reading: 339,
    })
    await setup('issue_invoice', { k: randomUUID(), pid: first, v: 2 })
    if (width === 390)
      await setup('ensure_period', {
        k: randomUUID(),
        lid: opened.lease,
        billing_month: '2025-02-01',
      })
    await page.reload()
    await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
    await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page
      .getByRole('button', { name: code + ' Cần ghi', exact: true })
      .click()
    const cycle = page.getByLabel('Kỳ danh nghĩa')
    await expect(cycle.locator('option:checked')).toHaveText('01/01/2025')
    await cycle.selectOption({ label: '01/12/2024' })
    await expect(cycle.locator('option:checked')).toHaveText('01/12/2024')
    await cycle.selectOption({ label: '01/01/2025' })
    await page.screenshot({
      path: info.outputPath('reading-' + width + '.png'),
      fullPage: true,
    })
    await page.getByLabel(/Điện · Chỉ số mới/).fill('500')
    await page.getByRole('button', { name: 'Lưu số điện' }).click()
    await expect(page.getByText('Phát sinh 2.480.000 đ')).toBeVisible()
    await page.getByLabel(/Nước · Chỉ số mới/).fill('347')
    await page.getByRole('button', { name: 'Lưu số nước' }).click()
    await expect(page.getByText('Phát sinh 2.600.000 đ')).toBeVisible()
    await expect(page.getByText('339 đến 347 · 8 × 15.000 đ')).toBeVisible()
    await expect(page.getByText('Tổng cần trả 2.815.000 đ')).toBeVisible()
    await page.screenshot({
      path: info.outputPath('draft-' + width + '.png'),
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Phát hành phiếu' }).click()
    await expect(page.getByText('Chờ khách nhận')).toBeVisible()
    await expect(page.getByText('Phát sinh 2.600.000 đ')).toBeVisible()
    await expect(
      page.getByText('Dư trước tại lúc chốt 215.000 đ'),
    ).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
    await page.locator('.billing-sheet').scrollIntoViewIfNeeded()
    await page.screenshot({
      path: info.outputPath('billing-' + width + '.png'),
      fullPage: true,
    })
    for (const [format, header] of [
      ['png', '89504e470d0a1a0a'],
      ['pdf', '25504446'],
    ] as const) {
      const downloaded = page.waitForEvent('download')
      await page
        .getByRole('button', { name: 'Tải ' + format.toUpperCase() })
        .click()
      const file = await downloaded
      const path = info.outputPath('T05-' + width + '.' + format)
      await file.saveAs(path)
      expect((await readFile(path)).toString('hex').startsWith(header)).toBe(
        true,
      )
    }
    await expect(page.getByText('Tổng cần trả 2.815.000 đ')).toBeVisible()
    const received = await page.getByLabel('Ngày khách nhận phiếu').inputValue()
    const due = new Date(received + 'T00:00:00Z')
    due.setUTCDate(due.getUTCDate() + 7)
    const deadline =
      'Hạn ' + due.toISOString().slice(0, 10).split('-').reverse().join('/')
    await expect(page.getByLabel('Ngày khách nhận phiếu')).toHaveAttribute(
      'min',
      received,
    )
    await page.getByRole('button', { name: 'Xác nhận nhận phiếu' }).click()
    await expect(page.getByText(deadline, { exact: false })).toBeVisible()
    const datedFile = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Tải PDF' }).click()
    await (
      await datedFile
    ).saveAs(info.outputPath('confirmed-' + width + '.pdf'))
    await page.getByText('Thu tiền và điều chỉnh').click()
    await page.getByRole('button', { name: 'Thu đủ Kỳ 01/12/2024' }).click()
    await expect(page.getByLabel('Số tiền', { exact: true })).toHaveValue(
      '215000',
    )
    await page.getByLabel('Phân bổ Kỳ 01/12/2024').fill('100000')
    await page.getByLabel('Phân bổ Kỳ 01/01/2025').fill('1000000')
    await page.getByLabel('Số tiền', { exact: true }).fill('1200000')
    await expect(
      page.getByText('Chưa phân bổ 100.000 đ', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByText('Dư 215.000 đ · Còn lại 115.000 đ'),
    ).toBeVisible()
    await page
      .getByRole('checkbox', { name: 'Xác nhận giữ 100.000 đ chưa phân bổ' })
      .check()
    await page.screenshot({
      path: info.outputPath('payment-' + width + '.png'),
      fullPage: true,
    })
    const confirm = page.getByRole('button', { name: 'Xác nhận thao tác' })
    if (width === 360) {
      const keys: string[] = []
      await page.route('**/rest/v1/rpc/record_payment', async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        keys.push(route.request().postDataJSON().k)
        if (keys.length === 1) {
          await route.fulfill({
            status: 400,
            headers: { 'access-control-allow-origin': 'http://127.0.0.1:5176' },
            json: { message: 'invalid_allocation' },
          })
        } else if (keys.length === 2) {
          const committed = await route.fetch()
          expect(committed.ok()).toBeTruthy()
          await route.abort()
        } else await route.continue()
      })
      await confirm.click()
      await expect(
        page.getByText('Số phân bổ vượt số thu hoặc dư của đích.'),
      ).toBeVisible()
      await expect(page.getByLabel('Số tiền', { exact: true })).toHaveValue(
        '1200000',
      )
      await expect(page.getByLabel('Phân bổ Kỳ 01/01/2025')).toHaveValue(
        '1000000',
      )
      await confirm.click()
      const retry = page.getByRole('button', { name: /Thử lại cùng yêu cầu/ })
      await expect(retry).toBeVisible()
      await expect(page.getByLabel('Số tiền', { exact: true })).toHaveValue(
        '1200000',
      )
      await retry.click()
      await expect(page.getByText('Đã ghi nhận thu.')).toBeVisible()
      expect(keys).toEqual([keys[0], keys[0], keys[0]])
    } else await confirm.click()
    await expect(page.getByText(/Còn thu kỳ 1\.600\.000 đ/)).toBeVisible()
    await expect(page.getByText(/Dư khả dụng 100\.000 đ/)).toBeVisible()
    await expect(page.getByText(/Thực thu · 1\.200\.000 đ/)).toHaveCount(1)
    await page.getByText('Thu tiền và điều chỉnh').click()
    await expect(page.getByLabel('Số tiền', { exact: true })).toHaveValue('')
    await expect(page.getByLabel('Phân bổ Kỳ 01/01/2025')).toHaveValue('')
    await confirm.click()
    await expect(page.getByText(/Thực thu · 1\.200\.000 đ/)).toHaveCount(1)
    await page.getByLabel('Thao tác').selectOption('revise_invoice')
    await page.getByLabel('Giảm trừ', { exact: true }).fill('100000')
    await page.getByLabel('Lý do').fill('Giảm theo xác nhận thử')
    await page
      .getByLabel('Mật khẩu xác thực lại')
      .fill(process.env.MT02_PASSWORD!)
    await page.getByRole('button', { name: 'Xác nhận thao tác' }).click()
    await expect(page.getByText('Phát sinh 2.500.000 đ')).toBeVisible()
    await expect(page.getByText(deadline, { exact: false })).toBeVisible()
    await expect(page.getByText(/Còn thu kỳ 1\.500\.000 đ/)).toBeVisible()
    await page.getByLabel('Phiên bản phiếu').selectOption({ label: 'Bản 1' })
    await expect(page.getByText('Tổng cần trả 2.815.000 đ')).toBeVisible()
    await expect(page.getByText('Phát sinh 2.600.000 đ')).toBeVisible()
    if (width === 1440) {
      await page.reload()
      await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
      await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
      await page.getByRole('button', { name: 'Đăng nhập' }).click()
      await page
        .getByRole('button', { name: code + ' Đang thuê', exact: true })
        .click()
      await expect(
        page.getByLabel('Kỳ danh nghĩa').locator('option:checked'),
      ).toHaveText('01/01/2025')
    }
  })
}
