// 用市场工作区已有的 Playwright 运行本地 X 页面和弹窗，不访问真实账号。
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../../../market/package.json', import.meta.url))(
  '@playwright/test',
);
const out = fileURLToPath(new URL('../../.output/chrome-mv3/', import.meta.url));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 368, height: 600 } });
  page.setDefaultTimeout(3500);
  page.on('pageerror', (e) => console.error(e.message));
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/home')
      return route.fulfill({
        contentType: 'text/html',
        body: `
      <div id="react-root"><header role="banner"><nav><a href="/i/premium_sign_up">Premium</a><a href="/i/monetization">Creator</a></nav></header>
      <div data-testid="primaryColumn">Feed
        <div data-testid="cellInnerDiv" id="normal"><article><time>10:00</time>Post</article></div>
        <div data-testid="cellInnerDiv" id="ad"><article>Promoted</article></div>
        <div data-testid="cellInnerDiv" id="people"><div data-testid="UserCell">Who to follow</div></div></div><article><a href="/i/premium_sign_up">post</a></article>
      <div data-testid="sidebarColumn"><div>Search</div><aside><a href="/i/premium_sign_up">Subscribe</a></aside>
        <section id="topics"><div data-testid="trend">Trends</div></section>
        <aside id="follow"><div data-testid="UserCell">Suggestions</div></aside></div>
      <div id="fallback"><div id="score">Game score</div><div>Who to follow</div></div></div><iframe name="popup" width="368" height="600" style="position:fixed;top:0;left:50%;transform:translateX(-50%);border:none;z-index:100"></iframe>`,
      });
    if (/^\/(assets|chunks)\/[\w.-]+$/.test(path)) return route.fulfill({ path: out + path });
    return route.abort();
  });
  await page.goto('https://x.com/home');
  await page.evaluate(
    (manifest) => {
      const data = { capxRecipes: { installed: [], state: { x: { follows: [{ key: 'alice' }] } } } };
      const listeners = [];
      let accept;
      window.inspectStore = () => structuredClone(data);
      const event = () => {
        const handlers = [];
        return { addListener: (fn) => handlers.push(fn), emit: (v) => handlers.forEach((fn) => fn(v)) };
      };
      const connect = (_, { name }) => {
        const incoming = event(),
          outgoing = event(),
          closed = event();
        accept({ name, onMessage: incoming, onDisconnect: closed, postMessage: (msg) => outgoing.emit(msg) });
        return {
          onMessage: outgoing,
          onDisconnect: event(),
          postMessage: (msg) => incoming.emit(msg),
          disconnect: () => closed.emit(),
        };
      };
      window.chrome = window.browser = {
        runtime: {
          id: 'test',
          onConnect: {
            addListener: (fn) => {
              accept = fn;
            },
          },
          getManifest: () => manifest,
          onMessage: { addListener() {} },
          sendMessage: async () => ({ ok: true }),
        },
        tabs: {
          connect,
          query: async () => [{ id: 1, url: location.href }],
          sendMessage: async () => ({ ok: true }),
        },
        permissions: { getAll: async () => ({ origins: ['https://x.com/*'] }) },
        storage: {
          local: {
            get: async () => structuredClone(data),
            set: async (v) => {
              Object.assign(data, structuredClone(v));
              listeners.forEach((fn) => fn(v, 'local'));
            },
          },
          onChanged: {
            addListener: (fn) => listeners.push(fn),
            removeListener: (fn) => listeners.splice(listeners.indexOf(fn), 1),
          },
        },
      };
    },
    JSON.parse(readFileSync(out + 'manifest.json', 'utf8')),
  );
  await page.addStyleTag({ path: out + 'content-scripts/recipe.css' });
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.text().includes('[capx] recipe error')) warnings.push(msg.text());
  });
  await page.addScriptTag({ path: out + 'content-scripts/recipe.js' });
  // X can temporarily leave an empty sidebar while its cards are still loading.
  await page.locator('.capx-r-widget').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const sidebar = document.querySelector('[data-testid=sidebarColumn]');
    window.oldBlocks = [...sidebar.children].filter((el) => !el.classList.contains('capx-r-widget'));
    window.oldBlocks.forEach((el) => el.remove());
  });
  await page.addScriptTag({ path: out + 'content-scripts/hide.js' });
  const rules = [
    { id: 'score', selector: '#not-mounted', anchor: 'Game score', tag: 'div', scope: 'light' },
    { id: 'dup', selector: '#missing', anchor: 'Who to follow', tag: 'div', scope: 'light' },
  ];
  const setRules = (hide) =>
    page.evaluate(async (hide) => {
      const { capxRecipes } = window.inspectStore();
      capxRecipes.installed = hide.length ? [{ id: 'my-x-com', name: 'local', hosts: ['x.com'], hide }] : [];
      await chrome.storage.local.set({ capxRecipes });
    }, hide);
  await setRules(rules);
  await page.waitForFunction(() => document.querySelector('#score').style.display === 'none');
  // Let the 50ms mutation scheduler run with only the extension's card left.
  await page.waitForTimeout(160);
  assert.deepEqual(
    { warnings, root: await page.locator('#react-root').isVisible() },
    { warnings: [], root: true },
  );
  assert(await page.locator('#fallback').evaluate((el) => el.style.display !== 'none'));
  assert(await page.locator('#people').isVisible());
  await page.evaluate(() => {
    document.querySelector('[data-testid=sidebarColumn]').append(...window.oldBlocks);
    const target = document.createElement('div');
    target.id = 'not-mounted';
    target.textContent = 'Game score';
    document.querySelector('#fallback').append(target);
  });
  await page.locator('#not-mounted').waitFor({ state: 'hidden' });
  await page.locator('#score').waitFor();
  await setRules([
    { id: 'root', selector: '#react-root', scope: 'light' },
    { id: 'safe', selector: '#score', scope: 'light' },
  ]);
  await page.waitForFunction(() => document.querySelector('#score').style.display === 'none');
  assert(await page.locator('#react-root').isVisible());
  await setRules([]);
  await page.locator('#score').waitFor();
  assert.equal(await page.locator('.capx-r-widget').count(), 1);
  console.log('PASS X root safety, stale text fallback and transient empty sidebar');
  // 隔离页面和扩展的样式，组件不能盖住弹窗，主题也不能污染弹窗。
  const ui = page.frame({ name: 'popup' });
  await ui.evaluate(() => {
    window.browser = window.chrome = parent.browser;
    document.body.innerHTML = '<div id="root"></div>';
  });
  const html = readFileSync(out + 'popup.html', 'utf8');
  await ui.addStyleTag({ path: out + html.match(/assets\/[^"]+css/)[0] });
  await ui.addScriptTag({ type: 'module', url: 'https://x.com/' + html.match(/chunks\/[^"]+js/)[0] });
  const click = (text) => ui.getByText(text, { exact: true }).first().click();
  assert(!/手动工具|规则管理|管理组件数据/.test(await ui.locator('#root').innerText()));
  for (const name of ['精简阅读版', '创作者版']) {
    const creator = name === '创作者版';
    await click('本站推荐配方');
    await ui.getByText(name, { exact: true }).waitFor();
    if (!creator && process.env.CAPX_EDITIONS)
      await ui.locator('#root').screenshot({ path: process.env.CAPX_EDITIONS });
    await click(name);
    await click('预览效果');
    await ui.getByText('查看原样', { exact: true }).waitFor();
    await page.locator('#ad').waitFor({ state: creator ? 'hidden' : 'visible' });
    for (const el of await page.locator('header nav a').all()) assert.equal(await el.isVisible(), creator);
    for (const id of ['ad', 'people', 'topics', 'follow'])
      assert.equal(await page.locator('#' + id).isHidden(), creator, id);
    assert(await page.locator('aside').first().isHidden());
    assert(await page.locator('#normal').isVisible());
    assert(await page.getByText('Search', { exact: true }).isVisible());
    assert.equal(await page.locator('.capx-r-widget').count(), 0);
    await click('取消');
    await page.locator('#topics').waitFor();
  }
  // Existing site settings survive the removal of the old manual editor.
  const patch = (changes) =>
    page.evaluate(async (changes) => {
      const { capxRecipes } = window.inspectStore();
      Object.assign(capxRecipes.state.x, changes);
      await chrome.storage.local.set({ capxRecipes });
    }, changes);
  await patch({
    xProfile: 'free',
    xHidden: { free: ['premium', 'grok', 'subscribe'] },
    topics: ['AI & Design'],
  });
  await page.locator('header nav a').first().waitFor({ state: 'hidden' });
  assert(await page.locator('article a').isVisible());
  assert(await page.locator('aside').first().isHidden());
  await page.waitForSelector('html[data-capx-x-hide~="grok"]');
  await patch({ xProfile: 'premium' });
  await page.locator('header nav a').first().waitFor({ state: 'visible' });
  assert(await page.locator('aside').first().isHidden());
  await patch({ xProfile: 'free' });
  await page.waitForSelector('html[data-capx-x-hide~="grok"]');
  await page.locator('.capx-r-shortcuts a').waitFor();
  assert.equal(await page.locator('.capx-r-shortcuts a').getAttribute('href'), '/search?q=AI%20%26%20Design');

  await page.addStyleTag({
    content:
      '@media(min-width:1200px){header nav{margin-left:350px}[data-testid="sidebarColumn"]{margin-right:350px}}',
  });
  await page.setViewportSize({ width: 1600, height: 800 });
  for (const [label, side] of [
    ['左侧留白', 'left'],
    ['右侧留白', 'right'],
  ]) {
    await patch({ widgetPosition: side });
    await page.locator('[data-capx-edge="' + side + '"]').waitFor();
  }
  await page.setViewportSize({ width: 800, height: 600 });
  await page.locator('[data-testid="sidebarColumn"] .capx-r-widget').waitFor();
  assert.equal(await page.locator('.capx-r-widget').count(), 1);
  await click('切换配方');
  const loadFile = async (name) => {
    const path = fileURLToPath(
      new URL('../../../../skills/capx/assets/' + name + '.capx.json', import.meta.url),
    );
    await ui.locator('.file-link input[type=file]').setInputFiles(path);
    await click('预览效果');
    await ui.getByText('查看原样', { exact: true }).waitFor();
  };
  const width = async (w) =>
    page.waitForFunction(
      (w) => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width === w + 'px',
      w,
    );
  await page.setViewportSize({ width: 1800, height: 900 });
  await loadFile('x-free');
  await width(760);
  const popup = ui.locator('#root');
  assert(await popup.evaluate((el) => el.scrollWidth <= el.clientWidth), '预览不应横向溢出');
  if (process.env.CAPX_PREVIEW) await popup.screenshot({ path: process.env.CAPX_PREVIEW });
  assert.equal(await page.locator('.capx-r-widget').count(), 2);
  assert.equal(await page.evaluate(() => window.inspectStore().capxPresetsV2), undefined);
  await click('查看原样');
  await page.waitForSelector('html[data-capx-x-hide~="grok"]');
  await click('预览效果');
  await width(760);
  await ui.getByLabel('返回本站').click();
  await page.waitForSelector('html[data-capx-x-hide~="grok"]');
  assert.equal(await page.evaluate(() => window.inspectStore().capxPresetsV2), undefined);
  await click('切换配方');
  await loadFile('x-free');
  await click('安装并启用');
  await ui.getByText('回滚上次操作').waitFor();
  await width(760);
  await loadFile('x-premium');
  await width(680);
  assert(await page.locator('header nav a').first().isVisible());
  await click('安装并启用');
  await ui.getByText('x-premium-studio', { exact: false }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), click('导出')]);
  assert.equal(download.suggestedFilename(), 'x-premium-studio.capx.json');
  assert.deepEqual(
    JSON.parse(readFileSync(await download.path())),
    JSON.parse(readFileSync(new URL('../../../../skills/capx/assets/x-premium.capx.json', import.meta.url))),
  );
  await click('启用');
  await width(760);
  await click('回滚上次操作');
  await width(680);
  await click('停用');
  await page.waitForSelector('html[data-capx-x-hide~="grok"]');
  const saved = await page.evaluate(() => window.inspectStore());
  assert.equal(saved.capxRecipes.state.x.follows[0].key, 'alice');
  assert.equal(saved.capxPresetsV2.items.length, 2);
  assert(!JSON.stringify(saved.capxPresetsV2).includes('alice'));
  console.log('v2 预览、对比、双侧组件、安装、切换、回滚和本机数据隔离通过');
  console.log('X 预设切换、导航隔离、独立开关、名单及话题通过');
} finally {
  await browser.close();
}
