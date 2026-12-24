import { expect, test } from '@playwright/test'

for (const [width, height, code] of [
  [360, 800, '3'],
  [390, 844, '4'],
  [1440, 900, '8'],
] as const) {
  test('MT-02 Nhận khách ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    const capture = async (name: string) => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width)
      await page.screenshot({
        path: info.outputPath('move-in-' + width + '-' + name + '.png'),
        fullPage: true,
      })
    }
    await page.goto('http://127.0.0.1:5176')
    const login = async () => {
      await page.getByLabel('Email').fill(process.env.MT02_EMAIL!)
      await page.getByLabel('Mật khẩu').fill(process.env.MT02_PASSWORD!)
      await page.getByRole('button', { name: 'Đăng nhập' }).click()
    }
    await login()
    await expect(
      page.getByText(/51 vị trí · 50 phòng trong tuyến/),
    ).toBeVisible()
    await expect(page.getByText('Phòng chờ · Ngoài tuyến')).toBeVisible()
    await expect(
      page.getByRole('button', { name: '3B Bảo trì', exact: true }),
    ).toBeDisabled()
    await expect(
      page.getByRole('button', { name: '1.2B Giữ chỗ', exact: true }),
    ).toBeVisible()
    const tile = page.getByRole('button', {
      name: code + ' Trống',
      exact: true,
    })
    await tile.click()
    await page.getByLabel('Người đại diện').fill('Đại diện thử')
    await page.getByLabel(/Người ở cùng/).fill('Người ở thử')
    await capture('members')
    await page.getByText('Tiếp tục').click()
    await page.getByLabel(/Nhận phòng/).fill('2024-11-15T10:00')
    await expect(page.getByLabel('Tiền thuê tháng đầu')).toHaveValue('2500000')
    await capture('rates')
    await page.getByText('Tiếp tục').click()
    await page.getByLabel('Điện (kWh)').fill('510')
    await page.getByLabel('Nước (m³)').fill('35')
    if (width === 390)
      await page.getByLabel('Phương thức thu').selectOption('bank')
    await page.getByRole('checkbox').check()
    await capture('confirm')
    const submit = page.getByRole('button', { name: 'Xác nhận nhận phòng' })
    let lost = false
    await page.route('**/rpc/open_lease', async (route) => {
      if (lost || route.request().method() !== 'POST') return route.continue()
      const response = await route.fetch()
      expect(response.ok()).toBeTruthy()
      lost = true
      await route.abort()
    })
    await submit.click()
    await expect(page.getByLabel('Điện (kWh)')).toHaveValue('510')
    const retry = page.getByText(/Thử lại cùng yêu cầu/)
    await expect(retry).toBeVisible()
    const stored = await page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([key]) => key.startsWith('motel.mt02.pending.'))
        .map(([, value]) => value),
    )
    expect(stored).toEqual([
      expect.stringMatching(/^open_lease:[a-f0-9-]{36}$/),
    ])
    if (width === 360) await retry.click()
    else {
      if (width === 390) await page.reload()
      else await page.getByRole('button', { name: 'Đăng xuất' }).click()
      await login()
      await expect(
        page.getByRole('heading', { name: 'Đối chiếu yêu cầu trước' }),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Kiểm tra với máy chủ' }).click()
    }
    await expect(page.getByText('Cọc riêng · 2.500.000 đ')).toBeVisible()
    await expect(page.getByText('Tháng đầu · 2.500.000 đ')).toBeVisible()
    await expect(page.getByText('Tổng nhận 5.000.000 đ')).toBeVisible()
    await expect(
      page.getByText(/15\/12\/2024 · Tiền phòng mặc định 0/),
    ).toBeVisible()
    await capture('receipt')
    await page.getByText('Về danh sách').click()
    await page
      .getByRole('button', { name: code + ' Cần ghi', exact: true })
      .click()
    await expect(page.getByLabel('Đại diện')).toHaveValue('Đại diện thử')
    await page.getByLabel('Thêm người ở').fill('Bổ sung thử')
    await page.getByRole('button', { name: 'Thêm người', exact: true }).click()
    await expect(page.getByLabel('Người ở cùng')).toHaveCount(2)
    await page.getByRole('button', { name: /Mở lượt ghi/ }).click()
    await expect(page.getByText('Đã mở lượt ghi.')).toBeVisible()
    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(page.getByLabel('Email')).toBeVisible()
  })
}
