import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 960, 390, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: 890 },
      javaScriptEnabled: false,
      colorScheme: width === 390 ? 'dark' : 'light',
    })
    await page.goto(new URL('../../../index.html', import.meta.url).href)
    for (const lang of ['zh-CN', 'en']) {
      assert.equal(await page.locator('html').getAttribute('lang'), lang)
      assert((await page.title()).startsWith('Capx'))
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(document.images).every((x) => x.naturalWidth > 0) &&
            Array.from(document.querySelectorAll('a[href^="#"]')).every((a) =>
              document.querySelector(a.hash),
            ),
        ),
      )
      const article = page.locator('article')
      const old = await article.boundingBox()
      await page.locator('[name=wide]').click()
      assert((await article.boundingBox()).width > old.width)
      await page.locator('[name=hide]').click()
      assert(await page.locator('aside').isHidden())
      await page.locator('[name=dark]').focus()
      await page.keyboard.press('Space')
      assert.equal(
        await page.locator('.page').evaluate((e) => getComputedStyle(e).backgroundColor),
        'rgb(55, 52, 63)',
      )
      await page.locator('button').click()
      assert.equal(await page.locator(':checked').count(), 0)
      await page.locator('.cta').click()
      assert(page.url().endsWith('#install'))
      assert.equal(
        await page.locator('#install pre').last().textContent(),
        'curl -fsSL https://capx.iamwilllee.com/install.sh | bash',
      )
      await page.locator('footer a[href="privacy.html"]').click()
      await page.locator('a[href="index.html"]').click()
      if (lang === 'en') await page.locator('header>a[href="en.html"]').click()
      await page.locator('header>a[href$="html"]').click()
      console.log('Passed', lang, width)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
