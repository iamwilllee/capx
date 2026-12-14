import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, cpSync, writeFileSync, mkdirSync } from 'node:fs';
import { realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const { chromium } = createRequire(new URL('../../market/package.json', import.meta.url))('@playwright/test');
const home = realpathSync(mkdtempSync('/tmp/capx-'));
const cwd = fileURLToPath(new URL('../', import.meta.url));
const ext = home + '/extension';
const env = { ...process.env, HOME: home, CFFIXED_USER_HOME: home };
const client = new Client({ name: 'capx-chrome', version: '1' });
let context;
try {
  cpSync(cwd + '../extension/.output/chrome-mv3', ext, { recursive: true });
  // Pre-grant the two test permissions only in this disposable copy.
  const manifest = JSON.parse(readFileSync(ext + '/manifest.json'));
  manifest.permissions.push('nativeMessaging');
  delete manifest.optional_permissions;
  // Test-only: the headless popup is opened as a tab, without a toolbar activeTab gesture.
  manifest.host_permissions = [
    'https://x.com/*',
    'https://github.com/*',
    'https://www.youtube.com/*',
    'https://www.reddit.com/*',
    'https://example.org/*',
    '<all_urls>',
  ];
  writeFileSync(ext + '/manifest.json', JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(home + '/profile', {
    env,
    executablePath: chromium.executablePath(),
    headless: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  context.setDefaultTimeout(4500);
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(sw.url()).host;
  const { createHash } = await import('node:crypto');
  const expected = createHash('sha256')
    .update(ext)
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
  assert.equal(id, expected);
  const cli = process.env.CAPX_TEST_CLI;
  const isolated = { ...env, CODEX_HOME: home + '/.codex', CLAUDE_CONFIG_DIR: home + '/.claude' };
  if (cli) {
    mkdirSync(isolated.CODEX_HOME);
    execFileSync(process.execPath, [cli, 'setup','--agent','codex','--id',id], { cwd, env:isolated });
  } else execFileSync(process.execPath, ['install.mjs', id], { cwd, env });
  mkdirSync(home + '/profile/NativeMessagingHosts', { recursive: true });
  const dir = home + '/Library/Application Support/Google/';
  const native = '/NativeMessagingHosts/com.capx.bridge.json';
  mkdirSync(dir + 'ChromeForTesting/NativeMessagingHosts', { recursive: true });
  cpSync(dir + 'Chrome' + native, dir + 'ChromeForTesting' + native);
  cpSync(dir + 'Chrome' + native, home + '/profile' + native);
  await context.route('https://x.com/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<header role="banner"><nav><a href="/i/premium_sign_up">Premium</a></nav></header><div data-testid="primaryColumn"><article data-testid="tweet"><div data-testid="tweetText">Feed</div></article></div><div data-testid="sidebarColumn"><div>Search</div><aside>Topics</aside></div>',
    }),
  );
  const page = context.pages()[0];
  await page.goto('https://x.com/home');
  const popup = await context.newPage();
  await popup.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = () => query({ url: 'https://*/*' });
  });
  await popup.goto('chrome-extension://' + id + '/popup.html');
  await page.bringToFront();
  const click = (label) =>
    popup
      .getByText(label, { exact: true })
      .first()
      .evaluate((el) => el.click());
  await popup.getByText('连接我的 Agent', { exact: true }).waitFor();
  if (process.env.CAPX_UI_QA)
    await popup.locator('.wrap').screenshot({ path: process.env.CAPX_UI_QA + '-home.png' });
  const [hub] = await Promise.all([context.waitForEvent('page'), click('配方市场')]);
  await hub.waitForURL('**/hub.html?site=x.com#market');
  await hub.locator('article').first().waitFor();
  assert.equal(await hub.locator('article').count(), 9);
  await hub.setViewportSize({ width: 1216, height: 640 });
  if (process.env.CAPX_UI_QA) await hub.screenshot({ path: process.env.CAPX_UI_QA + '-market.png' });
  await hub.getByLabel('搜索配方').fill('创作者版');
  assert.equal(await hub.locator('article').count(), 1);
  const [file] = await Promise.all([hub.waitForEvent('download'), hub.getByLabel('下载创作者版').click()]);
  assert.equal(JSON.parse(readFileSync(await file.path())).id, 'x-creator');
  await hub.getByRole('button', { name: '去网站试用' }).click();
  await hub.getByRole('status').waitFor();
  await popup.reload();
  await popup
    .getByText(/创作者版/)
    .first()
    .waitFor();
  await click('预览效果');
  await popup.getByText('查看原样', { exact: true }).waitFor();
  await click('取消');
  await popup.reload();
  await popup.getByText('连接我的 Agent', { exact: true }).waitFor();
  await hub.close();
  const [guide] = await Promise.all([context.waitForEvent('page'), click('使用说明')]);
  await guide.getByRole('heading', { name: '用本地 Agent 改配方' }).waitFor();
  await guide.setViewportSize({ width: 1000, height: 640 });
  if (process.env.CAPX_UI_QA) await guide.screenshot({ path: process.env.CAPX_UI_QA + '-guide.png' });
  // Keep the user's clipboard untouched.
  await guide.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.copied = text;
    };
  });
  await guide.getByRole('button', { name: '复制', exact: true }).first().click();
  assert.match(await guide.evaluate(() => window.copied), /capx MCP.*不要保存/);
  const skill = guide.locator('details').filter({ hasText: '只生成配方文件' });
  await skill.locator('summary').click();
  await skill.getByRole('button', { name: '复制', exact: true }).click();
  assert.equal(await guide.evaluate(() => window.copied), 'npx --yes skills add iamwilllee/capx --skill capx --agent codex --global --yes');
  const setup = guide.locator('details').filter({ hasText: '首次配置本机连接' });
  await setup.locator('summary').click();
  assert.deepEqual(await setup.locator('pre').allTextContents(), ['curl -fsSL https://capx.iamwilllee.com/install.sh | bash -s -- --id ' + id,'capx doctor']);
  await guide.setViewportSize({ width: 375, height: 730 });
  for (const hash of ['guide', 'market']) {
    await guide.locator('nav a[href="#' + hash + '"]').click();
    await guide.locator('nav a[aria-current][href="#' + hash + '"]').waitFor();
    assert(await guide.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await guide.close();
  await page.bringToFront();
  console.log('PASS offline catalog, download, trial, guide and responsive layout');
  await sw.evaluate(() => {
    globalThis.savedNative = chrome.runtime.connectNative;
    chrome.runtime.connectNative = undefined;
  });
  await click('连接我的 Agent');
  await popup.getByText('重新加载 Capx', { exact: true }).waitFor();
  await sw.evaluate(() => {
    chrome.runtime.connectNative = globalThis.savedNative;
  });
  await click('连接我的 Agent');
  if (cli) {
    await popup.getByText('Agent 已连接').waitFor();
    const check = execFileSync(process.execPath,[cli,'doctor','--agent','codex'],{cwd,env:isolated,encoding:'utf8'});
    assert.match(check,/Chrome 已连接 x\.com/);
    console.log('PASS CLI setup and doctor with live Chrome');
  }
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [cli ? home + '/Library/Application Support/Capx/server.mjs' : 'server.mjs'], cwd, env: { HOME: home } }),
  );
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw Error(result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  await popup.getByText('Agent 已连接').waitFor();
  assert.equal((await call('get_site')).host, 'x.com');
  assert.equal((await call('capture_preview')).status, 'pending_confirmation');
  await click('拒绝');
  await popup.getByText('拒绝', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal((await call('capture_preview')).status, 'pending_confirmation');
  await click('先在本机查看');
  await click('仅共享这张图');
  await popup.getByText('仅共享这张图', { exact: true }).waitFor({ state: 'hidden' });
  const shot = (await client.callTool({ name: 'capture_preview', arguments: {} })).content[0];
  assert.equal(shot.type, 'image');
  assert.equal(shot.mimeType, 'image/jpeg');
  assert(shot.data.length < 60000);
  assert.equal((await call('capture_preview')).status, 'pending_confirmation');
  await click('拒绝');
  await popup.evaluate(() => {
    window.close = () => {};
  });
  await click('选择页面元素');
  await page.getByText('选择要改造的区域', { exact: false }).waitFor();
  const feed = page.locator('[data-testid=tweetText]');
  await feed.click();
  await page.getByText('隐藏它', { exact: true }).click();
  await feed.waitFor({ state: 'hidden' });
  await page.locator('.capx-hide-exit').click();
  await feed.waitFor();
  await click('选择页面元素');
  await page.getByText('选择要改造的区域', { exact: false }).waitFor();
  await page.locator('[data-testid=tweetText]').click();
  await page.getByText('交给 Agent', { exact: true }).click();
  assert.equal((await call('inspect_page')).selected, 'postText');
  const paper = JSON.parse(readFileSync(cwd + '../../skills/capx/assets/x-paper.capx.json'));
  await call('validate_preset', { preset: paper });
  await call('preview_preset', { preset: paper });
  const design = await call('inspect_page');
  assert.equal(design.regions.postText.fontSize, '18px');
  assert.equal(design.regions.post.radius, '14px');
  assert.equal(JSON.stringify(design).includes('Feed'), false);
  await call('undo_preview');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('article')).borderRadius !== '14px',
  );
  const library = JSON.parse(readFileSync(cwd + '../../skills/capx/assets/x-library.capx.json'));
  assert((await call('list_widgets')).panels.sources.includes('collection'));
  await click('本站推荐配方');
  await click('试用阅读清单');
  await click('X Library · 本机内容');
  await popup.getByPlaceholder('话题或链接名称').fill('AI & Design');
  await click('添加');
  await popup.getByText('# AI & Design', { exact: true }).waitFor();
  const data = ['Zinc', 'Amber', 'Cyan'].map((title) => ({
    title,
    url: 'https://example.org/' + title,
    description: 'local entry',
  }));
  await popup.getByLabel('导入本地清单').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await click('确认导入清单');
  await popup.getByText('本地清单 · 3 项').waitFor();
  await popup.getByLabel('返回本站').evaluate((el) => el.click());
  await call('preview_preset', { preset: library });
  const collection = page.locator('[data-source=collection]');
  await collection.getByText('Zinc', { exact: true }).waitFor();
  assert.equal(await collection.locator('a').count(), 3);
  await collection.locator('button[title="搜索阅读清单"]').click();
  await collection.locator('input').fill('Cyan');
  assert.equal(await collection.locator('a').count(), 1);
  assert.equal(await collection.locator('a').getAttribute('href'), 'https://example.org/Cyan');
  const changed = {
    ...library,
    widgets: [{ ...library.widgets[0], type: 'gallery', limit: 2, title: '本周阅读', sort: 'alphabetical' }],
  };
  await call('preview_preset', { preset: changed });
  await collection.getByText('本周阅读').waitFor();
  assert.equal(await collection.locator('.cg-cover').count(), 2);
  assert.equal(await collection.locator('b').first().innerText(), 'Amber');
  await collection.getByLabel('下一页').click();
  assert.equal(await collection.locator('b').first().innerText(), 'Zinc');
  assert.deepEqual(await call('export_preset'), changed);
  await call('undo_preview');
  await collection.waitFor({ state: 'detached' });
  await call('preview_preset', { preset: library });
  await collection.getByText('Zinc', { exact: true }).waitFor();
  await call('undo_preview');
  await collection.waitFor({ state: 'detached' });
  // Exercise the two creator panels without network requests or a real X account.
  await sw.evaluate(() =>
    chrome.storage.local.set({
      capxGalleryV2: {
        at: Date.now(),
        rows: Array.from({ length: 12 }, (_, i) => ({
          handle: 'author' + i,
          name: 'Creator ' + i,
          followers: 12000 - i,
          bio: 'Public profile ' + i,
        })),
      },
    }),
  );
  const muse = JSON.parse(readFileSync(cwd + '../../recipes/x-muse-library.capx.json'));
  await page.setViewportSize({ width: 1920, height: 1049 });
  const edgeStyle = await page.addStyleTag({ content: `
    header nav{position:absolute;left:336px;width:259px}
    [data-testid=sidebarColumn]{position:absolute;left:1233px;width:350px}
  ` });
  await call('preview_preset', { preset: muse });
  for (const side of ['left', 'right']) {
    const body = page.locator('[data-capx-edge="' + side + '"] .cg-body');
    const cards = body.locator('.cg-entry');
    await cards.nth(4).waitFor();
    assert.equal(await cards.count(), 5);
    const title = page.locator('[data-capx-edge="' + side + '"] .cg-title');
    for (const control of await title.locator('strong, button:visible').all()) {
      const box = await control.boundingBox();
      assert(Math.abs(box.y + box.height / 2 - 27) < 1, side + ' tab alignment');
    }
    assert.equal((await cards.first().boundingBox()).y, 54);
    assert(await body.evaluate(el => el.scrollHeight <= el.clientHeight));
    assert(await cards.nth(4).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight - 28));
  }
  console.log('PASS five full cards per rail at 1920x1049');
  const drawers = page.locator('.capx-muse[data-capx-edge]');
  const handles = drawers.locator('.cg-title button[aria-expanded]');
  const settle = () => drawers.evaluateAll(nodes =>
    Promise.all(nodes.flatMap(el => el.getAnimations({ subtree: true }).map(a => a.finished))));
  await settle();
  const start = await handles.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().x));
  assert.deepEqual(await handles.locator('path').evaluateAll(nodes => nodes.map(n => n.getAttribute('d'))),
    ['M15 5L8 12L15 19', 'M9 5L16 12L9 19']);
  await handles.first().click();
  await settle();
  assert.equal(await drawers.locator('.cg-body:visible').count(), 0);
  assert.deepEqual(await handles.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().x)), [8, 1880]);
  await handles.last().click();
  await settle();
  assert.deepEqual(await handles.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().x)), start);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await handles.first().click();
  assert.equal(await drawers.evaluateAll(nodes => nodes.flatMap(n => n.getAnimations()).length), 0);
  await handles.last().click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('PASS mirrored drawer handles, reopening and reduced motion');
  const firstCard = await drawers.first().locator('.cg-entry > a').first().elementHandle();
  for (const folded of [false, true]) {
    if (folded) await handles.first().click();
    await page.evaluate(() => history.pushState({}, '', '/author/status/123/photo/1'));
    await drawers.first().waitFor({ state: 'hidden' });
    assert.equal(await drawers.locator('button:visible').count(), 0);
    await page.keyboard.press('Alt+Shift+g');
    await page.evaluate(() => history.replaceState({}, '', '/author/status/123/photo/2'));
    assert.equal(await drawers.last().isVisible(), false);
    await page.goBack();
    await handles.first().waitFor();
    assert.equal(await handles.first().getAttribute('aria-expanded'), String(!folded));
    assert(await firstCard.evaluate(el => el.isConnected));
  }
  await handles.last().click();
  await settle();
  console.log('PASS native photo viewer, photo changes and preserved drawer state');
  await call('undo_preview');
  await edgeStyle.evaluate(el => el.remove());
  await page.setViewportSize({ width: 1280, height: 720 });
  const duo = JSON.parse(readFileSync(cwd + '../../skills/capx/assets/x-gallery.capx.json'));
  await call('preview_preset', { preset: duo });
  const originalURL = page.url();
  const tabs = context.pages().length;
  for (const kind of ['gallery-rank', 'gallery-discover']) {
    const rail = page.locator('[data-gallery="' + kind + '"]');
    await rail.getByLabel(kind === 'gallery-rank' ? '下一页' : '换一批').click();
    const entry = rail.locator('.cg-entry > a').first();
    const href = await entry.getAttribute('href');
    await entry.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert((await dialog.innerText()).includes('Public profile'));
    assert.equal(await dialog.getByText('查看 X 主页').getAttribute('href'), href);
    assert.equal(page.url(), originalURL);
    assert.equal(context.pages().length, tabs);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await entry.getAttribute('href'), href);
    await entry.press('Enter');
    await dialog.getByLabel('关闭详情').click();
    await dialog.waitFor({ state: 'detached' });
    await entry.click();
    await page.mouse.click(2, 2);
    await dialog.waitFor({ state: 'detached' });
  }
  const rails = page.locator('.capx-gallery[data-source="creators"]');
  await rails.first().getByLabel('收起全部画廊').click();
  assert.equal(await rails.locator('.cg-body:visible, .cg-title strong:visible').count(), 0);
  await rails.last().getByLabel('展开全部画廊').click();
  assert.equal(await rails.locator('.cg-body:visible').count(), 2);
  await rails.last().locator('.cg-entry > a').first().click();
  await page.getByRole('dialog').getByLabel('收起全部画廊').click();
  await page.locator('.cg-detail').waitFor({ state: 'detached' });
  assert.equal(await rails.locator('.cg-body:visible').count(), 0);
  await call('undo_preview');
  await rails.first().waitFor({state: 'detached'});
  await call('preview_preset', { preset: duo });
  await rails.first().getByLabel('展开全部画廊').waitFor();
  await page.keyboard.press('Alt+Shift+g');
  await rails.first().locator('.cg-entry > a').first().click();
  await page.keyboard.press('Alt+Shift+g');
  await page.locator('.cg-detail').waitFor({ state: 'detached' });
  assert.equal(await rails.locator('.cg-body:visible').count(), 0);
  await rails.last().getByLabel('展开全部画廊').click();
  console.log('PASS linked gallery collapse, modal, remount and shortcut');
  await page.locator('.cg-entry > a').first().click();
  await call('undo_preview');
  await page.locator('.cg-detail').waitFor({ state: 'detached' });
  await sw.evaluate(() => chrome.storage.local.remove('capxGalleryV2'));
  console.log('PASS creator detail, no navigation, close, pagination and rollback');
  if (process.env.CAPX_GALLERY_QA) {
    await page.setViewportSize({ width: 1920, height: 920 });
    await page.addStyleTag({
      content: `
      body{font-family:system-ui;margin:0;color:#182536}
      header nav{position:absolute;left:calc(50% - 600px);top:40px;width:200px}
      [data-testid=primaryColumn]{margin-left:calc(50% - 380px);box-sizing:border-box;border-inline:1px solid #8883;min-height:100vh;}
      [data-testid=sidebarColumn]{position:absolute;left:calc(50% + 250px);top:40px;width:350px}
      @media(max-width:1500px){header nav{left:10px}[data-testid=sidebarColumn]{left:auto;right:10px}}
    `,
    });
    const sample = JSON.parse(readFileSync(cwd + '../../skills/capx/assets/reading-list.json'));
    await sw.evaluate(async (rows) => {
      const { capxRecipes } = await chrome.storage.local.get('capxRecipes');
      capxRecipes.state.x.collection = rows;
      capxRecipes.state.x.topics = ['交互设计', '开源项目', '独立开发'];
      await chrome.storage.local.set({ capxRecipes });
    }, sample);
    await call('preview_preset', { preset: library });
    await page.locator('[data-source=collection]').getByText('MDN Web Docs').waitFor();
    await page.mouse.move(900, 500);
    for (const side of ['left', 'right']) {
      await page
        .locator('[data-capx-edge="' + side + '"]')
        .screenshot({ path: process.env.CAPX_GALLERY_QA + '-library-' + side + '.png' });
    }
    await call('undo_preview');
    await collection.waitFor({ state: 'detached' });
    const gallery = JSON.parse(readFileSync(cwd + '../../skills/capx/assets/x-gallery.capx.json'));
    await call('validate_preset', { preset: gallery });
    await call('preview_preset', { preset: gallery });
    const left = page.locator('[data-capx-edge="left"] .capx-gallery');
    const right = page.locator('[data-capx-edge="right"] .capx-gallery');
    await left.locator('a').first().waitFor({ timeout: 15000 });
    await right.locator('a').first().waitFor();
    assert.equal(await left.locator('a').count(), 8);
    assert.equal(await right.locator('a').count(), 4);
    await left.locator('.cg-avatar img[src]').first().waitFor({ timeout: 15000 });
    await right.locator('.cg-cover img[src]').first().waitFor({ timeout: 15000 });
    await page.waitForFunction(
      () =>
        ['.cg-avatar', '.cg-cover'].every((selector) =>
          [...document.querySelectorAll(selector + ' img')].some((img) => img.naturalWidth > 0),
        ),
      null,
      { timeout: 15000 },
    );
    console.log('live', await left.locator('strong').textContent(), await call('inspect_layout'));
    await page
      .locator('[data-capx-edge="left"]')
      .screenshot({ path: process.env.CAPX_GALLERY_QA + '-left.png' });
    await page
      .locator('[data-capx-edge="right"]')
      .screenshot({ path: process.env.CAPX_GALLERY_QA + '-right.png' });
    await right.locator('a').first().hover();
    await page.waitForFunction(() => document.querySelector('.cg-entry:hover .cg-bio')?.offsetHeight > 0);
    const handle = await left.locator('small').first().textContent();
    const saved = () =>
      sw.evaluate(async () =>
        (await chrome.storage.local.get('capxRecipes')).capxRecipes.state.x.follows.map((f) => f.key),
      );
    await left.locator('[data-muse-save]').first().click();
    await left.locator('[data-muse-save][aria-pressed=true]').first().waitFor();
    assert((await saved()).includes(handle.slice(1).toLowerCase()));
    await left.locator('[data-muse-save]').first().click();
    await left.locator('.cg-entry:first-child [data-muse-save][aria-pressed=false]').first().waitFor();
    assert(!(await saved()).includes(handle.slice(1).toLowerCase()));
    await left.locator('[aria-label="收起全部画廊"]').click();
    await left.locator('.cg-list').waitFor({ state: 'hidden' });
    await left.locator('[aria-label="展开全部画廊"]').click();
    await right.locator('[aria-label="搜索博主"]').click();
    await right.locator('input').fill(handle);
    assert((await right.innerText()).includes(handle));
    await right.locator('input').fill('');
    await right.getByLabel('换一批').click();
    await left.getByLabel('下一页').click();
    assert.notEqual(await left.locator('small').first().textContent(), handle);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('[data-testid="sidebarColumn"] [data-gallery="gallery-rank"] a').first().waitFor();
    assert.equal(await page.locator('.capx-gallery').count(), 2);
    await page.addStyleTag({ content: 'body{background:#101622;color:#e6edf6}' });
    await page
      .locator('[data-gallery="gallery-discover"]')
      .screenshot({ path: process.env.CAPX_GALLERY_QA + '-dark.png' });
    await call('undo_preview');
    await page.locator('.capx-gallery').first().waitFor({ state: 'detached' });
  }
  const preset = JSON.parse(readFileSync(cwd + '../../skills/capx/assets/x-free.capx.json'));
  await call('preview_preset', { preset });
  assert.equal((await call('inspect_layout')).feed.width, 760);
  assert.deepEqual(await call('export_preset'), preset);
  await call('undo_preview');
  assert.equal((await call('get_preset')).preview, null);
  assert.deepEqual((await call('get_preset')).draft, preset);
  await call('preview_preset', { preset });
  assert.equal((await call('save_preset')).status, 'pending_confirmation');
  assert.equal((await call('get_preset')).active, null);
  await popup.getByText('确认保存并启用').waitFor();
  const stale = await popup.evaluate(async () =>
    chrome.runtime.sendMessage({
      type: 'capx:mcp',
      tabId: (await chrome.tabs.query({}))[0].id,
      action: 'status',
    }),
  );
  await call('preview_preset', { preset: { ...preset, layout: { feedWidth: 720 } } });
  assert.equal((await call('get_preset')).pendingApproval, false);
  await call('save_preset');
  const denied = await popup.evaluate(
    async (request) =>
      chrome.runtime.sendMessage({
        type: 'capx:mcp',
        tabId: (await chrome.tabs.query({}))[0].id,
        action: 'approve',
        request,
      }),
    stale.request,
  );
  assert(denied.error);
  assert.equal((await call('get_preset')).active, null);
  await popup.getByText(/720px/).first().waitFor();
  await click('确认保存并启用');
  await popup.getByText('已启用', { exact: true }).waitFor();
  assert.equal(await popup.locator('.caption strong').textContent(), preset.name);
  await click('查看原站');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width !== '720px',
  );
  await popup.reload();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width === '720px',
  );
  assert.equal((await call('get_preset')).active.layout.feedWidth, 720);
  assert.equal((await call('get_preset')).draft, null);
  await call('preview_preset', { preset });
  await click('断开连接');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width === '720px',
  );
  await page.reload();
  await popup.reload();
  await click('继续预览');
  await click('预览效果');
  await popup.getByText('查看原样', { exact: true }).waitFor();
  await click('替换并启用');
  await popup.getByText('切换配方', { exact: true }).waitFor();
  assert.equal(await popup.getByText('继续预览').count(), 0);
  await click('切换配方');
  await click('版本历史');
  await click('预览旧版');
  await click('预览效果');
  await popup.getByText('查看原样', { exact: true }).waitFor();
  await click('替换并启用');
  await popup.getByText(/760 px/).first().waitFor({ state: 'attached' });
  await page.reload();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width === '720px',
  );
  console.log('PASS draft recovery and revision restore');
  const examples = [
    ['github', '<main><article class="markdown-body"><p>Example</p><pre>Code</pre></article></main>'],
    [
      'youtube',
      '<ytd-watch-flexy><div id="primary-inner"><span id="video-title">Title</span><ytd-comments>Comments</ytd-comments></div><div id="secondary">Next</div></ytd-watch-flexy>',
    ],
    ['reddit', '<main><shreddit-post><p>Example</p></shreddit-post></main><aside>Sidebar</aside>'],
    ['generic', '<main><article><p>Example</p></article></main><aside>Sidebar</aside>'],
  ];
  for (const [site, body] of examples) {
    const demo =
      site === 'generic'
        ? { ...paper, base: 'web', hosts: ['example.org'], hide: ['sidebar'], widgets: [] }
        : JSON.parse(readFileSync(cwd + '../../skills/capx/assets/' + site + '-focus.capx.json'));
    const host = demo.hosts[0];
    const url = 'https://' + host + '/preview';
    await context.route(url, (route) => route.fulfill({ contentType: 'text/html', body }));
    await page.goto(url);
    await page.addStyleTag({ content: 'p,#video-title{font-size:13px}' });
    await popup.reload();
    await popup.getByText(host, { exact: true }).waitFor();
    {
      await click('本站推荐配方');
      await click(site === 'generic' ? '舒适阅读' : demo.name);
      await click('预览效果');
      await popup.getByText('查看原样', { exact: true }).waitFor();
      await click('取消');
    }
    await click('连接我的 Agent');
    await popup.getByText('Agent 已连接').waitFor();
    assert.equal((await call('get_site')).host, host);
    assert.equal((await call('get_preset')).active, null);
    await assert.rejects(call('preview_preset', { preset: paper }), /仅适用于/);
    const installed = { ...demo, id: 'same-id' };
    if (site === 'generic') {
      await page.evaluate(() => {
        const main = document.querySelector('main');
        main.innerHTML =
          '<article><h1>Design systems</h1><p>First</p><p id="private" class="alice">Second</p><h2>Typography</h2><h2>Layout</h2></article><div><span>A</span><span>B</span></div>';
      });
      await popup.evaluate(() => {
        window.close = () => {};
      });
      await click('选择页面元素');
      await page.getByText('选择要改造的区域', { exact: false }).waitFor();
      await page.locator('#private').click();
      await page.getByText('交给 Agent', { exact: true }).click();
      const picked = await call('inspect_page');
      assert.equal(picked.selected, 'postText');
      assert.equal(picked.element.target, 'main:1/article:1/p:2');
      assert(!/Second|private|alice/.test(JSON.stringify(picked)));
      const personalized = {
        ...installed,
        elements: [
          {
            target: picked.element.target,
            style: { fontSize: 22, marginBlock: 12, background: '#F4EACC' },
            insert: { type: 'clock', position: 'after' },
          },
          {
            target: 'main:1/div:1',
            style: { columns: 2, gap: 14 },
            insert: { type: 'progress', position: 'before' },
          },
          { target: 'post', insert: { type: 'outline', title: '本文目录', position: 'before' } },
        ],
      };
      const preview = await call('preview_preset', { preset: personalized });
      assert.deepEqual(preview.missing, []);
      const active = await call('inspect_page');
      assert.equal(active.element.fontSize, '22px');
      assert.equal(active.element.marginBlock, '12px');
      assert.equal(active.regions.postText.fontSize, '18px');
      const component = page.locator('[data-capx-inline]');
      assert.equal(await component.count(), 3);
      const outline = page.locator('[data-capx-inline=outline]');
      const box = await outline.boundingBox();
      await page.mouse.click(box.x + box.width - 40, box.y + 25);
      assert((await outline.boundingBox()).height < box.height);
      await page.mouse.click(box.x + box.width - 40, box.y + 25);
      assert.equal((await outline.boundingBox()).height, box.height);
      assert.equal(await page.locator('#private + [data-capx-inline=clock]').count(), 1);
      assert.equal(await page.locator('[data-capx-inline=outline] + article').count(), 1);
      assert.equal(
        await page.locator('[data-capx-inline=progress] + div').evaluate((el) => getComputedStyle(el).gap),
        '14px',
      );
      await page.setViewportSize({ width: 550, height: 700 });
      assert.equal(
        await page
          .locator('[data-capx-inline=progress] + div')
          .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
        1,
      );
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.evaluate(() =>
        document.querySelector('article').replaceWith(document.querySelector('article').cloneNode(true)),
      );
      await page.waitForFunction(
        () =>
          document.querySelector('#private + [data-capx-inline=clock]') &&
          document.querySelectorAll('[data-capx-inline]').length === 3,
      );
      await call('undo_preview');
      await component.first().waitFor({ state: 'detached' });
      assert.equal(await page.locator('#private').evaluate((el) => getComputedStyle(el).fontSize), '13px');
      installed.elements = [personalized.elements[2]];
    }
    const result = await call('preview_preset', { preset: installed });
    if (site === 'youtube') assert(result.missing.includes('post'));
    if (site === 'github') assert.deepEqual(result.missing, []);
    const snapshot = await call('inspect_page');
    for (const key of demo.hide) assert.equal(snapshot.regions[key].hidden, true);
    assert.equal(snapshot.regions.postText.fontSize, demo.styles.postText.fontSize + 'px');
    assert((await call('inspect_layout')).feed.width <= demo.layout.feedWidth);
    await call('save_preset');
    await click('确认保存并启用');
    await popup.getByText('已启用', { exact: true }).waitFor();
    assert.deepEqual((await call('get_preset')).active, installed);
    await click('断开连接');
    await popup.getByText('连接我的 Agent', { exact: true }).waitFor();
    await page.reload();
    await page.waitForFunction(
      ({ size, width }) =>
        getComputedStyle(document.querySelector('p,#video-title')).fontSize === size + 'px' &&
        getComputedStyle(
          document.querySelector('.markdown-body,#primary-inner') || document.querySelector('main'),
        ).maxWidth.includes(width + 'px'),
      { size: demo.styles.postText.fontSize, width: demo.layout.feedWidth },
    );
    if (site === 'generic') await page.locator('[data-capx-inline=outline]').waitFor({ state: 'attached' });
    console.log('PASS', host);
  }
  await page.goto('https://github.com/preview');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('pre')).borderRadius === '12px');
  await popup.reload();
  await popup.getByText('已启用', { exact: true }).waitFor();
  await click('切换配方');
  await click('回滚上次操作');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('pre')).borderRadius !== '12px');
  await page.goto('https://www.reddit.com/preview');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('aside')).display === 'none');
  await page.goto('https://x.com/home');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width === '720px',
  );
  console.log('PASS: Chrome extension → native host ↔ MCP, preview / save approval / disconnect');
} catch (e) {
  console.error(
    (
      await context
        ?.pages()
        .at(-1)
        ?.locator('body')
        .innerText()
        .catch(() => '')
    )?.slice(0, 300),
  );
  throw e;
} finally {
  await client.close();
  await context?.close();
  rmSync(home, { recursive: true, force: true });
}
