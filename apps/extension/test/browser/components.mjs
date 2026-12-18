import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(new URL('../../../market/package.json', import.meta.url))(
  '@playwright/test',
);
const dir = mkdtempSync(join(tmpdir(), 'capx-components-'));
const ext = dir + '/extension';
let ctx;
try {
  cpSync(new URL('../../.output/chrome-mv3/', import.meta.url), ext, { recursive: true });
  const manifest = JSON.parse(readFileSync(ext + '/manifest.json'));
  manifest.host_permissions = ['https://x.com/*', 'https://github.com/*'];
  writeFileSync(ext + '/manifest.json', JSON.stringify(manifest));
  ctx = await chromium.launchPersistentContext(dir + '/profile', {
    headless: true,
    executablePath: chromium.executablePath(),
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
    viewport: { width: 1920, height: 950 },
  });
  ctx.setDefaultTimeout(6000);
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const page = ctx.pages()[0];
  const url = 'chrome-extension://' + new URL(worker.url()).host + '/ideas.html';
  const spec = {
    id: 'runtime-' + Date.now(),
    title: '前端资料',
    source: 'links',
    view: 'list',
    actions: ['open', 'save'],
    links: [{ title: '设计手册', url: 'https://example.org/guide' }],
  };
  const daily = JSON.parse(
    readFileSync(new URL('../../../../recipes/components/daily-inspiration.json', import.meta.url)),
  );
  let requests = 0;
  await ctx.route('https://capx.iamwilllee.com/market/components.json', (r) => {
    requests++;
    return r.fulfill({ json: requests === 1 ? [] : [spec], headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(url);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const market = () => page.getByTitle('组件市场').click();
  const back = () => button('灵感库').click();
  const upload = (data) =>
    page.locator('input[type=file]').setInputFiles({
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await market();
  await page.getByText('暂无上架组件').waitFor();
  await button('刷新目录').click();
  await button('预览组件').click();
  assert.equal(await button('收录').isEnabled(), false);
  await page.setViewportSize({ width: 360, height: 740 });
  assert(
    await page.evaluate(
      () => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
    ),
  );
  assert.equal(await page.locator('h1').count(), 1);
  assert((await button('预览组件').boundingBox()).height < 45);
  if (process.env.CAPX_COMPONENT_SCREENSHOT)
    await page.screenshot({ path: process.env.CAPX_COMPONENT_SCREENSHOT });
  await button('安装并启用').click();
  await button('停用').waitFor();
  await back();
  await button('收录').click();
  await page.locator('article').getByText('设计手册').waitFor();
  await market();
  await upload({ ...spec, script: 'unsafe' });
  await page.getByText(/不支持的字段/).waitFor();
  await upload({ ...spec, title: '资料新版', version: '1.1.0' });
  await button('确认更新').click();
  await button('回退至 1.0.0').click();
  await button('回退至 1.0.0').waitFor({ state: 'detached' });
  await button('停用').click();
  await button('启用').waitFor();
  await back();
  assert.equal(await button('收录').count(), 0);
  await market();
  await button('启用').click();
  await button('停用').waitFor();
  await upload(daily);
  await button('安装并启用').click();
  await page.getByText('已安装 · 2').waitFor();
  await back();
  const before = requests;
  await ctx.setOffline(true);
  await page.reload();
  await button('收录').waitFor();
  await button('写想法').click();
  await page.locator('textarea').fill('待复用');
  await button('保存想法').click();
  await page.locator('article').getByText('待复用').waitFor();
  assert.equal(requests, before);
  await ctx.setOffline(false);
  const preset = JSON.parse(
    readFileSync(new URL('../../../../skills/capx/assets/github-pilot.capx.json', import.meta.url)),
  );
  preset.components = [spec.id];
  preset.widgets = [];
  await worker.evaluate(
    (p) => chrome.storage.local.set({ 'capxPresetsV3:github.com': { items: [p], active: p.id } }),
    preset,
  );
  const web = await ctx.newPage();
  await ctx.route('https://github.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<main>test</main>' }),
  );
  await web.goto('https://github.com/test');
  await web.locator('.capx-ideas-launch').click();
  const frame =
    web.frames().find((f) => f.url().startsWith(url)) ||
    (await web.waitForEvent('framenavigated', (f) => f.url().startsWith(url)));
  await frame.getByText('前端资料').waitFor();
  assert.equal(await frame.getByText(daily.title).count(), 0);
  const pulse = JSON.parse(
    readFileSync(new URL('../../../../skills/capx/assets/x-pulse.capx.json', import.meta.url)),
  );
  pulse.components = [daily.id];
  await worker.evaluate(
    (p) => chrome.storage.local.set({ 'capxPresetsV3:x.com': { items: [p], active: p.id } }),
    pulse,
  );
  await ctx.route('https://x.com/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<main><div data-testid="primaryColumn"></div><div style="width:350px" data-testid="sidebarColumn">Search</div></main>',
    }),
  );
  const timeline = await ctx.newPage();
  await timeline.goto('https://x.com/home');
  const x =
    timeline.frames().find((f) => f.url().startsWith(url)) ||
    (await timeline.waitForEvent('framenavigated', (f) => f.url().startsWith(url)));
  await x.getByText(daily.title).waitFor();
  await x.getByText('选给 Pulse').click();
  await x.getByText('交给 Pulse · 1').waitFor();
  await market();
  await button('卸载').last().click();
  await frame.getByText(/查看缺少的组件/).waitFor();
  await back();
  await page.locator('article').getByText('待复用').waitFor();
  console.log(
    'PASS runtime market, preview, private import, rollback, disable, offline, edit, web preset, uninstall',
  );
} finally {
  await ctx?.close();
  rmSync(dir, { recursive: true, force: true });
}
