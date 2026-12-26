import { test, expect, type Page } from '@playwright/test'
const month = (p: Page) => p.getByLabel('Kỳ báo cáo')
const tiles = (p: Page) => p.locator('.tiles button')
async function open(p: Page, url = '/') {
  await p.goto(url)
  await expect(p.getByText('18.600.000 đ', { exact: true })).toBeVisible()
}
for (const [width, height] of [
  [360, 800],
  [390, 844],
  [1440, 900],
]) {
  test('T01.1–3 T01.8–9 ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await open(page)
    await expect(tiles(page)).toHaveCount(50)
    await expect(page.getByText('Phòng chờ · Ngoài tuyến')).toBeVisible()
    await expect(page.locator('.occupancy b')).toHaveText(['46', '2', '1', '1'])
    await expect(page.locator('.finance dd')).toHaveText([
      '5.800.000 đ',
      '100.000.000 đ',
      '105.800.000 đ',
      '87.200.000 đ',
    ])
    await expect(page.locator('.overdue')).toContainText('3.200.000 đ')
    await expect(page.locator('nav button')).toHaveCount(5)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
    expect(
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('button,input,select'))
          .filter((el) => el.getClientRects().length)
          .every(
            (el) =>
              el.clientHeight >= 42 &&
              el.getBoundingClientRect().height >= 44 &&
              el.getBoundingClientRect().width >= 44,
          ),
      ),
    ).toBeTruthy()
    expect(
      (await page.locator('.cta').boundingBox())?.height,
    ).toBeGreaterThanOrEqual(52)
    expect(
      await page.evaluate(() =>
        Boolean(
          document
            .querySelector('.finance')!
            .compareDocumentPosition(document.querySelector('input')!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ),
    ).toBeTruthy()
    await expect(page.locator('.cta')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.cta')).toContainText('4 trễ lịch')
    expect(
      await page
        .locator('.cta')
        .evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <
            document.querySelector('nav')!.getBoundingClientRect().top,
        ),
    ).toBe(true)
    await page.screenshot({ path: info.outputPath(width + '.png') })
    await month(page).selectOption('2026-10')
    await expect(page.getByText('Chưa có phiếu trong kỳ')).toBeVisible()
    await expect(tiles(page)).toHaveCount(50)
    await expect(page.getByText('Phòng chờ · Ngoài tuyến')).toBeVisible()
    await expect(page.locator('.finance')).toHaveCount(0)
    if (width === 390)
      await page.screenshot({ path: info.outputPath('empty.png') })
  })
}
test('T01.4 T01.6 Tìm, mở dãy, lọc, điều hướng', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await open(page)
  await expect(page.locator('.group-title')).toHaveText([
    'Trệt',
    'Trệt A',
    'Lầu 1',
    'Lầu 1A',
    'Lầu 2A',
    'Nhóm A',
    'Trệt B',
    'Lầu 1B',
  ])
  // Move the fixed navigation to the end of full-page captures so it cannot cover rooms.
  const fullPage = { fullPage: true, style: 'nav { position: static }' }
  await page.screenshot({ ...fullPage, path: info.outputPath('full-map.png') })
  const map = page.locator('#rooms')
  await map.evaluate((el) => el.scrollIntoView())
  await page.screenshot({ path: info.outputPath('room-map.png') })
  await page.getByRole('button', { name: 'Nhóm A' }).click()
  await expect(page.getByLabel('Phòng A1', { exact: true })).toHaveCount(0)
  const search = page.getByRole('searchbox')
  for (const code of ['A1', '1A', '1.1', '1.1A']) {
    await search.fill(code)
    await expect(tiles(page).first()).toHaveAttribute(
      'aria-label',
      'Phòng ' + code,
    )
    await page
      .getByRole('button', { name: 'Phòng ' + code, exact: true })
      .click()
    await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(
      'Phòng ' + code,
    )
    await page.keyboard.press('Escape')
  }
  await search.fill('1.')
  await expect(tiles(page)).toHaveCount(19)
  await page.locator('.cta').click()
  await expect(tiles(page).locator('b')).toHaveText(
    '1 4 8 2A 7A 1.1 1.6 1.7A 2.1A 2.6A A1 A4 2B 1.3B'.split(' '),
  )
  await page.screenshot({ ...fullPage, path: info.outputPath('readings.png') })
  await expect(tiles(page)).toHaveCount(14)
  await expect(tiles(page).filter({ hasText: 'Trễ lịch' })).toHaveCount(4)
  await page.getByLabel('Công nợ').selectOption('Quá hạn')
  await search.fill('1')
  await expect(tiles(page)).toHaveCount(1)
  await expect(tiles(page)).toHaveAttribute('aria-label', 'Phòng 1')
  await map.evaluate((el) => el.scrollIntoView())
  await page.screenshot({ path: info.outputPath('search-filter.png') })
  await page.locator('nav').getByText('Phòng').click()
  await expect(tiles(page)).toHaveCount(50)
  await page.locator('nav').getByText('Phiếu').click()
  await expect(tiles(page)).toHaveCount(9)
  await page.locator('nav').getByText('Tổng quan').click()
  await expect(month(page)).toBeInViewport()
})
test('T01.5 Không có lượt ghi', async ({ page }) => {
  await open(page, '/?case=done')
  await expect(page.getByText('0 phòng cần ghi')).toBeDisabled()
})
test('T01.7 T02.3 Kỳ báo cáo độc lập với hôm nay', async ({ page }) => {
  await open(page)
  const tasks = await page.locator('.tasks').innerText()
  await month(page).selectOption('2026-11')
  await expect(page.locator('.hero strong')).toHaveText('5.800.000 đ')
  await expect(page.locator('.overdue b')).toHaveText('0 đ')
  await expect(page.locator('.tasks')).toHaveText(tasks, { useInnerText: true })
  await expect(
    page.getByText('Đang thuê 46/50 phòng trong tuyến'),
  ).toBeVisible()
  await page.clock.install()
  await page.reload()
  await expect(tiles(page)).toHaveCount(50)
  await page.getByRole('searchbox').fill('1')
  await page.getByLabel('Tình trạng').selectOption('Đang thuê')
  await page.getByLabel('Ghi số', { exact: true }).selectOption('Cần ghi')
  await page.getByLabel('Công nợ').selectOption('Quá hạn')
  await expect(tiles(page)).toHaveCount(1)
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await month(page).selectOption('2026-11')
  await expect(page.getByRole('status')).toBeVisible()
  await expect(page.locator('.finance')).toHaveCount(0)
  await expect(page.locator('.tasks')).toHaveText(tasks, { useInnerText: true })
  await expect(page.locator('.debt-badge')).toHaveCount(0)
  await month(page).selectOption('2026-12')
  await expect(page.locator('.hero strong')).toHaveText('18.600.000 đ')
  await page.clock.runFor(1000)
  await expect(page.getByRole('searchbox')).toHaveValue('1')
  await expect(page.getByLabel('Tình trạng')).toHaveValue('Đang thuê')
  await expect(page.getByLabel('Ghi số', { exact: true })).toHaveValue(
    'Cần ghi',
  )
  await expect(tiles(page)).toHaveCount(1)
  await month(page).selectOption('2026-11')
  await page.clock.runFor(1000)
  await expect(page.locator('.hero strong')).toHaveText('5.800.000 đ')
  await expect(tiles(page)).toHaveCount(0)
  await month(page).selectOption('2026-12')
  await expect(page.locator('.hero strong')).toHaveText('18.600.000 đ')
})
test('T02.1–2 Lỗi và thử lại', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?case=retry')
  await expect(page.getByRole('alert')).toContainText('Chưa tải được tổng quan')
  await expect(page.getByText(/0 đ/)).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('error.png') })
  await page.getByText('Thử lại').click()
  await expect(page.locator('.hero strong')).toHaveText('18.600.000 đ')
  await expect(month(page)).toHaveValue('2026-12')
})
test('T02.4–5 Phiên sai và đăng xuất', async ({ page }) => {
  await page.goto('/?invalid')
  await expect(page.getByText('Chưa có quyền truy cập')).toBeVisible()
  await page.getByText('Mở phiên chủ thử nghiệm').click()
  await expect(tiles(page)).toHaveCount(50)
  await page.getByText('Khác', { exact: true }).click()
  await page.getByText('Đăng xuất').click()
  await expect(page.locator('.finance')).toHaveCount(0)
  await page.getByText('Mở phiên chủ thử nghiệm').click()
  await expect(page.getByRole('status')).toBeVisible()
  await expect(tiles(page)).toHaveCount(50)
})
test('T02.6 Tắt thử nghiệm', async ({ page }) => {
  await page.goto('http://127.0.0.1:5175/?demo=true')
  await expect(page.getByText('Thiếu cấu hình Supabase hợp lệ. Liên hệ người vận hành.')).toBeVisible()
  await expect(page.getByRole('button')).toHaveCount(0)
})
