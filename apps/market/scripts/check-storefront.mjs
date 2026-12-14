import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
const base = 'http://127.0.0.1:8793'
const extension = resolve('../extension/.output/chrome-mv3')
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
})
try {
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of [
      '/market',
      '/market/github-focus',
      '/market/submit',
      '/en/market',
      '/en/market/x-free-wide',
      '/en/market/submit',
    ]) {
      const res = await page.goto(base + path)
      assert.equal(res.status(), 200, path)
      if (width !== 320 && process.env.SHOTS)
        await page.screenshot({
          path: process.env.SHOTS + '/' + width + path.replaceAll('/', '-') + '.png',
        })
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        path + ' ' + width,
      )
    }
  }
  await page.goto(base + '/market')
  const catalogResponse = await context.request.get(base + '/market/catalog.json')
  assert.equal(catalogResponse.headers()['access-control-allow-origin'], '*')
  const entries = await catalogResponse.json()
  assert.equal(await page.locator('article').count(), entries.length)
  await page.locator('[data-filter="github.com"]').click()
  assert(await page.locator('article[data-id="github-focus"]').isVisible())
  await page.locator('[data-filter=""]').click()
  await page.locator('[data-sort]').click()
  await page.locator('[data-sort]').click()
  await page.locator('#search').fill('github')
  assert(await page.locator('article[data-id="github-focus"]').isVisible())
  await page.locator('article[data-id="github-focus"] [data-save]').click()
  await page.reload()
  await page.locator('[data-stars]').click()
  assert.equal(await page.locator('article:visible').count(), 1)
  await page.locator('article:visible a').click()
  await page.locator('[type=range]').press('ArrowRight')
  assert.equal(
    await page.locator('.compare').evaluate((el) => el.style.getPropertyValue('--split')),
    '13%',
  )
  const download = page.waitForEvent('download')
  await page.locator('[download]').click()
  assert.equal(JSON.parse(readFileSync(await (await download).path(), 'utf8')).id, 'github-focus')
  await page.goto(base + '/market/submit')
  const file = page.locator('[type=file]')
  await file.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"script":"x"}'),
  })
  await page.locator('output').filter({ hasText: 'Error' }).waitFor()
  await file.setInputFiles('../../skills/capx/assets/github-focus.capx.json')
  await page.locator('output').filter({ hasText: 'github.com' }).waitFor()
  await page.locator('textarea').fill('更好读的文档')
  await page.locator('[type=checkbox]').check()
  await page.route('https://github.com/**', (route) => route.fulfill({ body: 'local mock' }))
  await page.locator('[type=submit]').click()
  assert(new URL(page.url()).searchParams.get('body').includes('github-focus'))
  assert.deepEqual(errors, [])
  console.log('Market pages, favorites, download, comparison and local submission passed')
  const worker =
    context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 5000 }))
  const id = new URL(worker.url()).hostname
  await context.route('https://capx.iamwilllee.com/**', async (route) => {
    const url = new URL(route.request().url())
    const response = await context.request.get(base + url.pathname)
    await route.fulfill({ response })
  })
  await context.route('https://github.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: 'Local fixture' }),
  )
  const fixture = entries.find((item) => item.preset.id === 'github-focus').preset
  await worker.evaluate(
    (p) =>
      chrome.storage.local.set({
        'capxPresetsV3:github.com': { items: [{ ...p, version: '0.1.0' }], active: p.id },
      }),
    fixture,
  )
  const hub = await context.newPage()
  hub.setDefaultTimeout(6500)
  hub.on('pageerror', (e) => console.log('Hub', e.message))
  await hub.goto('chrome-extension://' + id + '/hub.html#market')
  await hub.getByText('配方市场', { exact: true }).first().waitFor()
  await hub.getByText(/在线目录/).waitFor()
  assert.equal(await hub.locator('article').count(), entries.length)
  await hub.getByText('新版 v' + fixture.version).waitFor()
  await hub.locator('article').first().getByText('☆ 收藏').click()
  await hub.reload()
  await hub.getByText('我的收藏').click()
  assert.equal(await hub.locator('article').count(), 1)
  console.log('Extension updates and favorites passed')
  await page.goto('https://capx.iamwilllee.com/market/github-focus')
  const trial = page.locator('[data-trial]')
  await trial.click()
  await page.waitForFunction(() => document.querySelector('[data-trial]').disabled === false)
  console.log(await page.locator('#trial-status').innerText())
  const data = await worker.evaluate(() => chrome.storage.session.get(null))
  assert(Object.values(data).some((v) => v.preset?.id === 'github-focus'))
  console.log('Extension trial passed')
  await context.route('https://capx.iamwilllee.com/market/catalog.json', (r) =>
    r.fulfill({ json: [{ preset: { script: 'invalid' } }] }),
  )
  await hub.reload()
  await hub.getByText(/离线 · 内置配方/).waitFor()
  assert((await hub.locator('article').count()) >= 9)
  console.log('Invalid catalog fallback passed')
} finally {
  await context.close()
}
