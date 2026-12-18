import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseComponentCatalog } from '../../../packages/recipe-core/src/component.ts'

const output = new URL('../../../.output/home/', import.meta.url)
const components = JSON.parse(readFileSync(new URL('market/components.json', output), 'utf8'))
assert.deepEqual(parseComponentCatalog(components), components)
assert.match(
  readFileSync(new URL('_headers', output), 'utf8'),
  /\/market\/components\.json\n  Access-Control-Allow-Origin: \*/,
)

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
      assert.deepEqual(await page.locator('.examples h3').allTextContents(), [
        'X',
        'GitHub',
        'YouTube',
      ])
      await page.reload()
      const hero = page.locator('.hero [data-reveal]')
      assert.deepEqual(
        await hero.evaluateAll((nodes) => nodes.map((el) => getComputedStyle(el).animationDelay)),
        ['0s', '0.05s', '0.1s', '0.15s'],
      )
      await page.emulateMedia({ reducedMotion: 'reduce' })
      assert(
        await hero.evaluateAll((nodes) =>
          nodes.every((el) => getComputedStyle(el).animationName === 'none'),
        ),
      )
      await page.emulateMedia({ reducedMotion: 'no-preference' })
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
      await page.locator('.hero button').click()
      assert.equal(await page.locator(':checked').count(), 0)
      await page.locator('.cta').click()
      assert(page.url().endsWith('#install'))
      assert.equal(
        await page.locator('#install pre').last().textContent(),
        'curl -fsSL https://capx.iamwilllee.com/install.sh | bash',
      )
      assert(
        await page.locator('#install pre').evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return (
            range.getClientRects().length === 1 &&
            (innerWidth < 640 || el.scrollWidth <= el.clientWidth)
          )
        }),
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
