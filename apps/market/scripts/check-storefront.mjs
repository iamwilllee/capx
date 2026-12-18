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
      '/components',
      '/en/components',
      '/components/daily-inspiration',
      '/en/components/notebook',
      '/guide',
      '/en/guide',
      '/market',
      '/market/youtube-focus',
      '/market/github-pilot',
      '/market/submit',
      '/en/market',
      '/en/market/x-gallery-duo',
      '/market/x-reader',
      '/en/market/submit',
    ]) {
      const res = await page.goto(base + path)
      assert.equal(res.status(), 200, path)
      if (path.endsWith('/market/x-gallery-duo')) {
        const report = await page.getByRole('link', { name: 'Report recipe' }).getAttribute('href')
        assert.equal(new URL(report).searchParams.get('title'), '[Report] x-gallery-duo v1.1.0')
      }
      if (path.endsWith('/components')) {
        assert(
          await page.locator('.component-sheet').evaluateAll((nodes) =>
            nodes.every((node) => {
              const box = node.getBoundingClientRect()
              const card = node.closest('.picture').getBoundingClientRect()
              return box.right <= card.right && box.bottom <= card.bottom
            }),
          ),
          path + ' clipped preview at ' + width,
        )
      }
      if (path.endsWith('/guide')) {
        assert(
          await page
            .locator('#agent-command')
            .evaluate((el) => el.scrollHeight === el.clientHeight),
        )
      }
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
  await page.goto(base + '/')
  await page.locator('header a[href="/components"]').click()
  await page.locator('[data-filter=note]').click()
  await page.locator('article[data-id="component:notebook"]:visible').waitFor()
  assert.equal(
    await page.locator('article[data-id="component:daily-inspiration"]:visible').count(),
    0,
  )
  await page.locator('[data-filter=""]').click()
  await page.locator('#search').fill('每日')
  await page.locator('article:visible [data-save]').click()
  await page.locator('#search').fill('')
  await page.locator('[data-stars]').click()
  assert.equal(await page.locator('article:visible').count(), 1)
  await page.locator('article:visible a').click()
  assert.equal(await page.locator('[data-component-install]').isVisible(), false)
  await page.locator('[data-demo=edit]').first().click()
  await page.locator('textarea:visible').fill('sample note')
  await page.locator('form:visible button').click()
  await page.getByText('sample note', { exact: true }).waitFor()
  await page.locator('[data-demo=ask-agent]').first().click()
  await page.getByText(/未发送给 Pulse/).waitFor()
  const componentDownload = page.waitForEvent('download')
  await page.locator('[download]').click()
  const component = JSON.parse(readFileSync(await (await componentDownload).path(), 'utf8'))
  assert.equal(component.id, 'daily-inspiration')
  await page.locator('[data-language]').click()
  assert.equal(page.url(), base + '/en/components/daily-inspiration')
  await page.locator('.market-nav a[href="/en/market"]').click()
  console.log('Component filters, favorites, demo, download and navigation passed')
  await page.goto(base + '/guide')
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.copied = text
    }
  })
  await page.locator('[data-copy-command]').click()
  assert.equal(
    await page.evaluate(() => window.copied),
    'curl -fsSL https://capx.iamwilllee.com/install.sh | bash',
  )
  await page.locator('[data-language]').click()
  assert.equal(page.url(), base + '/en/guide')
  await page.locator('.manual a[href="/en/market/x-reader"]').click()
  assert.equal(page.url(), base + '/en/market/x-reader')
  await page.goto(base + '/market#site=unknown.example')
  assert.equal(await page.locator('[data-filter=""]').getAttribute('aria-pressed'), 'true')
  const catalogResponse = await context.request.get(base + '/market/catalog.json')
  assert.equal(catalogResponse.headers()['access-control-allow-origin'], '*')
  const entries = await catalogResponse.json()
  assert.equal(await page.locator('article').count(), entries.length)
  const quiet = entries.find((e) => e.preset.id === 'x-reader').preset
  const muse = entries.find((e) => e.preset.id === 'x-gallery-duo').preset
  assert(quiet.reading && muse.reading && !('extends' in muse))
  assert.deepEqual(
    muse.widgets.map((w) => w.source),
    ['inspiration', 'rediscover'],
  )
  assert.deepEqual(muse.hide, quiet.hide)
  assert.deepEqual(muse.styles, quiet.styles)
  assert.deepEqual(
    muse.widgets.map((w) => w.type),
    ['gallery', 'gallery'],
  )
  assert.deepEqual(
    await (await context.request.get(base + '/market/files/x-gallery-duo.capx.json')).json(),
    muse,
  )
  await page.locator('[data-filter="github.com"]').click()
  assert(await page.locator('article[data-id="github-pilot"]').isVisible())
  await page.locator('[data-filter=""]').click()
  await page.locator('[data-sort]').click()
  await page.locator('[data-sort]').click()
  await page.locator('#search').fill('github')
  assert(await page.locator('article[data-id="github-pilot"]').isVisible())
  await page.locator('article[data-id="github-pilot"] [data-save]').click()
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
  assert.equal(JSON.parse(readFileSync(await (await download).path(), 'utf8')).id, 'github-pilot')
  await page.goto(base + '/market/submit')
  const file = page.locator('[type=file]')
  await file.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"script":"x"}'),
  })
  await page.locator('output').filter({ hasText: 'Error' }).waitFor()
  await file.setInputFiles('../../skills/capx/assets/github-pilot.capx.json')
  await page.locator('output').filter({ hasText: 'github.com' }).waitFor()
  await page.locator('textarea').fill('更好读的文档')
  await page.locator('[type=checkbox]').check()
  await page.route('https://github.com/**', (route) => route.fulfill({ body: 'local mock' }))
  await page.locator('[type=submit]').click()
  assert(new URL(page.url()).searchParams.get('body').includes('github-pilot'))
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
  await page.goto('https://capx.iamwilllee.com/components/daily-inspiration')
  const previewPage = context.waitForEvent('page', { timeout: 6500 })
  await page.locator('[data-component-install]').click()
  const library = await previewPage
  library.setDefaultTimeout(6000)
  await library.getByText('预览 · 每日灵感回顾').waitFor()
  const storageKey = 'capx:component:v1:daily-inspiration'
  const readSpec = () =>
    worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k]?.spec, storageKey)
  assert.equal(await readSpec(), undefined)
  await library.getByText('安装并启用').click()
  await library.getByText('停用', { exact: true }).waitFor()
  assert.deepEqual(await readSpec(), component)
  await library.close()
  console.log('Website to extension preview, confirmation and verified catalog install passed')
  const fixture = entries.find((item) => item.preset.id === 'github-pilot').preset
  await worker.evaluate(
    (p) =>
      chrome.storage.local.set({
        'capxPresetsV3:github.com': { items: [{ ...p, version: '0.1.0' }], active: p.id },
      }),
    fixture,
  )
  const popup = await context.newPage()
  popup.setDefaultTimeout(6500)
  await popup.addInitScript(() => {
    chrome.tabs.create = async ({ url }) => {
      window.marketTarget = url
      return { id: 456, url }
    }
    chrome.tabs.query = async () => [{ id: 123, url: 'https://github.com/private/path?query=test' }]
    chrome.permissions.getAll = async () => ({ origins: ['https://github.com/*'] })
  })
  await popup.goto('chrome-extension://' + id + '/popup.html')
  await popup.getByText('GitHub Pilot', { exact: true }).waitFor()
  await popup.getByText('配方市场', { exact: true }).click()
  const target = await popup.evaluate(() => window.marketTarget)
  assert.equal(target, 'https://capx.iamwilllee.com/market#site=github.com')
  const opened = new URL(target)
  const market = await context.newPage()
  market.setDefaultTimeout(5000)
  await market.goto(base + opened.pathname + opened.hash)
  await market.locator('[data-filter="github.com"][aria-pressed=true]').waitFor()
  const githubCount = entries.filter((e) => e.preset.hosts[0] === 'github.com').length
  assert.equal(await market.locator('article:visible').count(), githubCount)
  await market.locator('article[data-id="github-pilot"]:visible').waitFor()
  await market.locator('[data-language]').click()
  await market.locator('[data-filter="github.com"][aria-pressed=true]').waitFor()
  await market.close()
  await popup.getByText('本站推荐配方', { exact: true }).click()
  await popup.getByText('在线目录').waitFor()
  await popup.getByText('GitHub Pilot', { exact: true }).waitFor()
  await popup.getByText('新版 v' + fixture.version).waitFor()
  console.log('Extension updates and filtered market passed')
  await page.goto('https://capx.iamwilllee.com/market/github-pilot')
  const trial = page.locator('[data-trial]')
  await trial.click()
  await page.waitForFunction(() => document.querySelector('[data-trial]').disabled === false)
  console.log(await page.locator('#trial-status').innerText())
  const data = await worker.evaluate(() => chrome.storage.session.get(null))
  assert(Object.values(data).some((v) => v.preset?.id === 'github-pilot'))
  console.log('Extension trial passed')
  await context.route('https://capx.iamwilllee.com/market/catalog.json', (r) =>
    r.fulfill({ json: [{ preset: { script: 'invalid' } }] }),
  )
  await popup.getByText('刷新', { exact: true }).click()
  await popup.getByText('离线 · 内置配方').waitFor()
  assert.equal(await popup.locator('.sample').count(), githubCount)
  await popup.getByText('GitHub Pilot', { exact: true }).click()
  await popup.getByText(/点右下角「GitHub Pilot」/).waitFor()
  console.log('Invalid catalog fallback passed')
  await popup.reload()
  await popup.getByText('切换配方', { exact: true }).click()
  await popup.getByLabel('GitHub Pilot 的操作').click()
  await popup.getByText('基于当前配方改造').click()
  const pulse = popup.getByRole('checkbox', { name: 'Pulse 任务与对话' })
  const project = popup.getByRole('checkbox', { name: '关联本机项目' })
  assert(await project.isChecked())
  await project.click()
  assert(!(await project.isChecked()))
  await pulse.click()
  assert.equal(await project.count(), 0)
  await pulse.click()
  await popup.getByRole('checkbox', { name: '学习笔记' }).click()
  await popup.getByText('生成新配方').click()
  await popup.getByText(/点右下角「GitHub Pilot」/).waitFor()
  console.log('Web Pulse component editor passed')
} finally {
  await context.close()
}
