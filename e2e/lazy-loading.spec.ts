import { test, expect } from '@playwright/test'

test('cold start defers non-active locales, markdown-it, READMEs, and demo XMLs until needed', async ({ page }) => {
  const requestedAssets: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (url.includes('/assets/')) {
      requestedAssets.push(url.slice(url.lastIndexOf('/assets/') + '/assets/'.length))
    }
  })

  await page.goto('./')
  await page.waitForLoadState('networkidle')

  // Cold start must not fetch markdown-it, README chunks, demo XML chunks, or non-default locales.
  const forbiddenOnColdStart = [
    /^markdown-/,
    /^README/,
    /^HelpDrawer-/,
    /^helpContent-/,
    /^demoBuiltins-/,
    /^ModbusTCP_Client-/,
    /^(?:app\.|core\.)?(?:en|zh-TW|ja|ko)-/,
    /^(?:en_US|zh_TW|ja_JP|ko_KR)-/
  ]
  for (const pattern of forbiddenOnColdStart) {
    const matched = requestedAssets.filter((name) => pattern.test(name))
    expect(matched, `unexpected cold-start chunk matching ${pattern}`).toEqual([])
  }

  // Opening the help drawer fetches markdown-it + current language README on demand.
  await page.getByTestId('open-help').click()
  await expect(page.locator('.t-drawer--open .markdown')).toBeVisible()
  await expect(page.locator('.t-drawer--open .markdown')).toContainText('m580_get_help')
  expect(requestedAssets.some((name) => /^markdown-/.test(name))).toBe(true)
  expect(requestedAssets.some((name) => /^README-/.test(name))).toBe(true)
  expect(requestedAssets.some((name) => /^README\.en-/.test(name))).toBe(false)
  await page.keyboard.press('Escape')

  // Rapid consecutive language switches settle cleanly on the final language without races.
  const select = page.getByTestId('language-select')
  for (const lang of ['en', 'zh-TW', 'ja', 'ko']) {
    await select.selectOption(lang)
  }
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko')
  await expect(select).toHaveValue('ko')
  expect(await page.evaluate(() => localStorage.getItem('m580-locale'))).toBe('ko')
  await select.selectOption('zh-CN')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')

  // All 3 demo buttons load their XML payloads on demand.
  await page.getByTestId('demo-0').click()
  await expect(page.locator('.doc-meta')).toContainText('LGF_DemoMotor.xdb')
  expect(requestedAssets.some((name) => /^demoBuiltins-/.test(name))).toBe(true)

  await page.getByTestId('demo-1').click()
  await expect(page.locator('.doc-meta')).toContainText('Demo_Main.xst')

  await page.getByTestId('demo-2').click()
  await expect(page.locator('.doc-meta')).toContainText('ModbusTCP_Client.xdb')
  expect(requestedAssets.some((name) => /^ModbusTCP_Client-/.test(name))).toBe(true)
})
