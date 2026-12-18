import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(new URL('../../../market/package.json', import.meta.url))(
  '@playwright/test',
);
const dir = mkdtempSync(join(tmpdir(), 'capx-ideas-'));
const ext = dir + '/extension';
let ctx;
try {
  cpSync(new URL('../../.output/chrome-mv3/', import.meta.url), ext, { recursive: true });
  const manifest = JSON.parse(readFileSync(ext + '/manifest.json'));
  manifest.host_permissions = ['https://x.com/*'];
  writeFileSync(ext + '/manifest.json', JSON.stringify(manifest));
  ctx = await chromium.launchPersistentContext(dir + '/profile', {
    headless: true,
    executablePath: chromium.executablePath(),
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
    viewport: { width: 1920, height: 950 },
  });
  ctx.setDefaultTimeout(6000);
  const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const preset = JSON.parse(
    readFileSync(new URL('../../../../skills/capx/assets/x-pulse.capx.json', import.meta.url)),
  );
  await worker.evaluate(
    (p) => chrome.storage.local.set({ 'capxPresetsV3:x.com': { items: [p], active: p.id } }),
    preset,
  );
  const page = ctx.pages()[0];
  page.on('pageerror', (e) => console.error(e.message));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.error(m.text().slice(0, 180));
  });
  await ctx.route('https://x.com/**', (r) =>
    r.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `
    <style>main{margin-left:595px;display:flex;gap:30px}[data-testid=primaryColumn]{width:600px}[data-testid=sidebarColumn]{width:350px}</style>
    <a data-testid="AppTabBar_Profile_Link" href="/me">Profile</a>
    <main><div data-testid="primaryColumn"><article data-testid="tweet">
    <a href="/alex/status/42"><time>12:00</time></a><div data-testid="tweetText">一个开源项目的设计灵感</div>
    <button data-testid="bookmark">收藏</button><button data-testid="like">喜欢</button>
    </article></div><div data-testid="sidebarColumn">搜索</div></main>
    <script>document.onclick=e=>{if(e.target.tagName==='BUTTON') e.target.dataset.testid=({like:'unlike',unlike:'like',bookmark:'removeBookmark',removeBookmark:'bookmark'})[e.target.dataset.testid]}</script>
  `,
    }),
  );
  await page.goto('https://x.com/home');
  const frame = async (name) =>
    page.frames().find((f) => f.url().includes(name + '.html')) ||
    page.waitForEvent('framenavigated', (f) => f.url().includes(name + '.html'));
  const ideas = await frame('ideas');
  await ideas.locator('h1').waitFor();
  const read = () =>
    worker.evaluate(async () => (await chrome.storage.local.get('capx:muse:item:42'))['capx:muse:item:42']);
  const click = (id) => page.locator('[data-testid=' + id + ']').click();
  await click('like');
  await page.waitForTimeout(960);
  assert.equal(await read(), undefined);
  await click('bookmark');
  await ideas.getByText('添加想法').click();
  await ideas.locator('textarea').fill('参考这里的导航');
  await ideas.locator('[name=tags]').fill('产品 设计');
  await ideas.getByText('保存想法').click();
  await ideas.getByText('参考这里的导航', { exact: true }).first().waitFor();
  await ideas.getByTitle('收录设置').click();
  await ideas.getByText('自动收录喜欢').click();
  await click('unlike');
  await click('like');
  await page.waitForTimeout(1100);
  assert((await read()).like && (await read()).bookmark);
  assert.equal(await ideas.locator('article').count(), 1);
  await click('unlike');
  await click('removeBookmark');
  await page.waitForTimeout(1100);
  assert.deepEqual((await read()).tags, ['产品', '设计']);
  assert(!(await read()).like && !(await read()).bookmark);
  await ideas.getByTitle('收录设置').click();
  await ideas.locator('.pick').click();
  await ideas.getByText(/交给 Pulse/).click();
  const pulse = await frame('pulse');
  await pulse.getByText(/1 条灵感/).waitFor();
  await page.evaluate(() => {
    history.pushState({}, '', '/i/bookmarks');
    document.querySelector('[data-testid=bookmark]').dataset.testid = 'removeBookmark';
  });
  await ideas.getByText('导入已加载的书签').click();
  await ideas.getByText(/已更新 1/).waitFor();
  await page.evaluate(() => {
    const clone = document.querySelector('article').cloneNode(true);
    clone.querySelector('a').href = '/alex/status/43';
    document.querySelector('article').after(clone);
  });
  await ideas.getByText(/已更新 2/).click();
  await page.evaluate(() => history.pushState({}, '', '/me/likes'));
  await ideas.getByText('导入已加载的喜欢').waitFor();
  await ideas.getByTitle('添加网页').click();
  await ideas.locator('[name=url]').fill('https://example.org/demo');
  await ideas.locator('[name=title]').fill('独立产品');
  await ideas.getByText('保存链接').click();
  await ideas.getByText('独立产品').waitFor();
  const full = await ctx.newPage();
  const tabId = await worker.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://x.com/*' }))[0].id,
  );
  await full.goto('chrome-extension://' + new URL(worker.url()).host + '/ideas.html#from-' + tabId);
  await full.getByText('收藏当前页 · x.com').click();
  assert.equal(await full.locator('[name=url]').inputValue(), 'https://x.com/me/likes');
  await full.getByText('独立产品').waitFor();
  await full.getByRole('searchbox').fill('参考这里');
  assert.equal(await full.locator('article').count(), 1);
  await page.evaluate(() => history.replaceState({}, '', '/home'));
  await page.reload();
  const restored = await frame('ideas');
  await restored.getByText('参考这里的导航').waitFor();
  if (process.env.IDEAS_SHOT) await page.locator('.capx-ideas').screenshot({ path: process.env.IDEAS_SHOT });
  await page.evaluate(() => document.querySelector('[data-testid=sidebarColumn]').remove());
  await page.locator('.capx-ideas-launch').click();
  await page.locator('.capx-ideas').waitFor();
  const drawer = await frame('ideas');
  await drawer.getByText('独立产品').waitFor();
  await drawer.getByTitle('从灵感库移除').first().click();
  await drawer.getByText('移除含笔记').click();
  await drawer.getByText('独立产品').waitFor({ state: 'detached' });
  console.log(
    'PASS X native bookmarks, opt-in likes, dedupe, notes, tags, scroll import, Pulse handoff and cross-site library',
  );
} finally {
  await ctx?.close();
  rmSync(dir, { recursive: true, force: true });
}
