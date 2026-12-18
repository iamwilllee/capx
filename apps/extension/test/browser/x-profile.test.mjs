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
          getURL: ()=>'about:blank',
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
            remove: async key => { delete data[key]; },
            set: async (v) => {
              Object.assign(data, structuredClone(v));
              const changes = Object.fromEntries(Object.entries(v).map(([key, newValue]) => [key, {newValue}]));
              listeners.forEach((fn) => fn(changes, 'local'));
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
  for (const name of ['X Quiet', 'X Muse', 'X Pulse']) {
    const muse = name === 'X Muse';
    await click('本站推荐配方');
    await ui.getByText(name, { exact: true }).waitFor();
    if (!muse && process.env.CAPX_EDITIONS)
      await ui.locator('#root').screenshot({ path: process.env.CAPX_EDITIONS });
    await click(name);
    await click('预览效果');
    await ui.getByText('查看原样', { exact: true }).waitFor();
    await page.locator('#ad').waitFor({ state: 'hidden' });
    for (const el of await page.locator('header nav a').all()) assert.equal(await el.isVisible(), false);
    for (const id of ['ad', 'people', 'topics', 'follow'])
      assert.equal(await page.locator('#' + id).isHidden(), true, id);
    assert(await page.locator('aside').first().isHidden());
    assert(await page.locator('#normal').isVisible());
    assert(await page.getByText('Search', { exact: true }).isVisible());
    assert.equal(await page.locator('.capx-gallery').count(), muse ? 2 : 0);
    await click('取消');
    await page.locator('#topics').waitFor();
  }
  const patch = (changes) =>
    page.evaluate(async (changes) => {
      const { capxRecipes } = window.inspectStore();
      Object.assign(capxRecipes.state.x, changes);
      await chrome.storage.local.set({ capxRecipes });
    }, changes);
  await patch({
    topics: ['AI & Design'],
  });
  await page.locator('header nav a').first().waitFor({ state: 'visible' });
  assert(await page.locator('article a').isVisible());
  assert(await page.locator('aside').first().isHidden());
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
  const quiet = JSON.parse(readFileSync(new URL('../../../../skills/capx/assets/x-reader.capx.json', import.meta.url)));
  // Exercise reading controls separately after testing plain layout imports.
  delete quiet.reading;
  const wide = {
    ...quiet, id: 'test-wide', name: '宽屏测试', layout: { feedWidth: 760 },
    widgets: [{ type: 'quick-links', position: 'left' }, { type: 'favorites', position: 'right' }],
  };
  const compact = { ...quiet, id: 'test-compact', name: '导航测试', hide: ['subscribe', 'ads'], layout: { feedWidth: 680 } };
  const history = async () => {
    await ui.getByLabel('设置',{exact:true}).click();
    await click('回滚上次操作');
    await ui.getByText('已回滚上次操作',{exact:true}).waitFor();
    await ui.getByLabel('返回本站').click();
    await click('切换配方');
  };
  const loadFile = async (preset) => {
    await ui.getByLabel('导入配方',{exact:true}).click();
    await ui.locator('.file-link input[type=file]').setInputFiles({
      name: preset.id + '.capx.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(preset)),
    });
    await click('预览效果');
    await ui.getByText('查看原样', { exact: true }).waitFor();
  };
  const width = async (w) =>
    page.waitForFunction(
      (w) => getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).width === w + 'px',
      w,
    );
  await page.setViewportSize({ width: 1800, height: 900 });
  await loadFile(wide);
  await width(760);
  assert(await page.locator('header nav a').first().isHidden());
  assert(await page.locator('article a').isVisible());
  const popup = ui.locator('#root');
  assert(await popup.evaluate((el) => el.scrollWidth <= el.clientWidth), '预览不应横向溢出');
  if (process.env.CAPX_PREVIEW) await popup.screenshot({ path: process.env.CAPX_PREVIEW });
  assert.equal(await page.locator('.capx-r-widget').count(), 2);
  assert.equal(await page.evaluate(() => window.inspectStore()['capxPresetsV3:x.com']), undefined);
  await click('查看原样');
  await page.waitForSelector('html[data-capx-x-hide="subscribe"]');
  await click('预览效果');
  await width(760);
  await ui.getByLabel('返回本站').click();
  await page.waitForSelector('html[data-capx-x-hide="subscribe"]');
  assert.equal(await page.evaluate(() => window.inspectStore()['capxPresetsV3:x.com']), undefined);
  await click('切换配方');
  await loadFile(wide);
  await click('安装并启用');
  await ui.getByLabel(wide.name+' 的操作').click();
  await width(760);
  await click('基于当前配方改造');
  await ui.getByLabel('新配方名称').fill('我的阅读版');
  await ui.getByLabel('内容宽度 (px)').fill('720');
  await ui.getByLabel('正文字号 (px)').fill('19');
  const editor = ui.locator('.widget-editor');
  await editor.getByText('左博主画廊 · 右 Pulse').click();
  await editor.getByText('撤销',{exact:true}).click();
  await editor.getByLabel('移除常看博主').waitFor();
  await editor.getByText('左博主画廊 · 右 Pulse').click();
  assert.equal(await editor.getByRole('combobox',{name:'右侧添加组件'}).count(),0);
  for (const name of ['引用页面内容','关联本机项目','翻译'])
    await editor.getByRole('checkbox',{name,exact:true}).click();
  await ui.getByRole('combobox',{name:'阅读工具'}).click();
  await ui.getByRole('option',{name:'为你推荐'}).click();
  await ui.getByRole('combobox',{name:'主内容组件'}).click();
  await ui.getByRole('option',{name:'本地时间'}).click();
  await ui.getByRole('switch',{name:'实时预览'}).click();
  await width(720);
  await page.locator('[data-testid="primaryColumn"] > [data-capx-inline="clock"]').waitFor();
  const entry=page.getByText('任务与对话',{exact:true});
  await entry.waitFor();
  if(await entry.getAttribute('aria-expanded')!=='true') await entry.click();
  await page.locator('.capx-pulse-panel[data-capx-preview]').waitFor();
  assert(!page.frames().some(f=>f.url().includes('pulse.html')));
  await ui.getByRole('combobox',{name:'左侧添加组件'}).click();
  await ui.getByRole('option',{name:'灵感收藏'}).click();
  await editor.getByLabel('上移灵感收藏').click();
  await editor.getByLabel('移除灵感收藏').click();
  await editor.getByText('博主画廊 · 5 项').click();
  await editor.getByLabel('标题').fill('测试画廊');
  await page.getByText('测试画廊',{exact:true}).first().waitFor();
  await ui.getByRole('switch',{name:'实时预览'}).click();
  await width(760);
  assert(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth));
  const searchBox = editor.getByRole('checkbox', { name:'显示搜索' }).first();
  const checked = await searchBox.isChecked();
  assert.equal(await searchBox.locator('[data-slot="checkbox-box"]').evaluate(el=>getComputedStyle(el).borderRadius),'0px');
  await searchBox.press('Space');
  assert.equal(await searchBox.isChecked(),!checked);
  await searchBox.press('Space');
  assert.equal(await searchBox.isChecked(),checked);
  if (process.env.CAPX_EDITOR) {
    await searchBox.blur();
    await ui.locator('.toast').waitFor({state:'hidden'});
    await editor.locator('.widget-block').filter({hasText:'测试画廊'}).first().screenshot({path:process.env.CAPX_EDITOR});
    await ui.locator('.fork-preset').evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.locator('iframe[name="popup"]').screenshot({path:process.env.CAPX_EDITOR+'.panel.png'});
  }
  assert.equal(await page.locator('[data-capx-preview]').count(),0);
  await click('生成新配方');
  await click('预览效果');
  await width(720);
  await click('安装并启用');
  await ui.getByText('我的阅读版', {exact:true}).waitFor();
  const forked = await page.evaluate(() => window.inspectStore()['capxPresetsV3:x.com']);
  assert.equal(forked.items.length, 2);
  assert.equal(forked.items.find(p=>p.id === wide.id).layout.feedWidth, 760);
  const child = forked.items.find(p=>p.id === forked.active);
  assert.equal(child.styles.postText.fontSize, 19);
  assert.equal(child.timeline,'for-you');
  assert.deepEqual(child.widgets[1],{type:'pulse',position:'right',context:true,project:true,actions:['translate']});
  assert.equal(child.elements[0].insert.type,'clock');
  assert.deepEqual(child.widgets.map(w=>[w.position,w.source??w.type]),[['left','creators'],['right','pulse']]);
  assert.deepEqual(forked.items.find(p=>p.id===wide.id).widgets,wide.widgets);
  assert.equal(child.author, undefined);
  await history();
  await width(760);
  console.log('PASS fork preview, independent install, original unchanged and rollback');
  await loadFile(compact);
  await width(680);
  assert(await page.locator('header nav a').first().isVisible());
  await click('安装并启用');
  await ui.getByLabel(compact.name+' 的操作').click();
  await ui.getByText(compact.id, { exact: false }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), click('导出')]);
  assert.equal(download.suggestedFilename(), compact.id + '.capx.json');
  assert.deepEqual(
    JSON.parse(readFileSync(await download.path())),
    compact,
  );
  await click(wide.name);
  await width(760);
  await history();
  await width(680);
  await ui.getByLabel(compact.name+' 的操作').click();
  await click('停用');
  await page.waitForSelector('html[data-capx-x-hide="subscribe"]');
  const saved = await page.evaluate(() => window.inspectStore());
  assert.equal(saved.capxRecipes.state.x.follows[0].key, 'alice');
  assert.equal(saved['capxPresetsV3:x.com'].items.length, 2);
  assert(!JSON.stringify(saved['capxPresetsV3:x.com']).includes('alice'));
  console.log('v3 预览、对比、双侧组件、安装、切换、回滚和本机数据隔离通过');
  // An installed reading recipe may select Following once. Previews must never switch tabs.
  await page.evaluate(() => {
    document.querySelector('iframe').style.visibility = 'hidden';
    const main = document.querySelector('[data-testid=primaryColumn]');
    main.style.marginInline = 'auto';
    main.innerHTML = `
      <div role="tablist"><button role="tab" aria-selected="true">For you</button>
        <button role="tab" aria-selected="false">Following</button></div>
      <div data-testid="cellInnerDiv" id="repost"><article data-testid="tweet">
        <span data-testid="socialContext">Alex reposted</span><a href="/alex/status/77"><time>10:20</time></a></article></div>
      <div data-testid="cellInnerDiv" id="pinned"><article data-testid="tweet">
        <span data-testid="socialContext">Pinned</span><a href="/ana/status/88"><time>10:22</time></a>
        <div data-testid="tweetText">Reading test</div></article></div>`;
    window.tabChoices = [];
    const tabs = main.querySelectorAll('[role=tab]');
    for (const tab of tabs) tab.onclick = () => {
      window.tabChoices.push(tab.textContent);
      tabs.forEach(t => t.setAttribute('aria-selected',String(t === tab)));
    };
    window.scrollTo(0,0);
  });
  const activate = name => page.evaluate(async p => chrome.storage.local.set({
    'capxPresetsV3:x.com': {items: p ? [p] : [], active: p?.id ?? null}
  }),name ? JSON.parse(readFileSync(new URL('../../../../skills/capx/assets/' + name + '.capx.json', import.meta.url))) : null);
  await activate('x-pulse');
  await page.getByText('任务与对话',{exact:true}).waitFor();
  await activate('x-reader');
  await page.getByText('任务与对话',{exact:true}).waitFor({state:'detached'});
  await page.getByText('隐藏转帖',{exact:true}).click();
  await page.locator('#repost').waitFor({state:'hidden'});
  assert(await page.locator('#pinned').isVisible());
  assert.equal(await page.locator('#pinned [data-testid=tweetText]').evaluate(el=>getComputedStyle(el).fontSize),'17px');
  await page.getByText('标记读到这里',{exact:true}).click();
  assert.equal(await page.evaluate(()=>window.inspectStore()['capx:x:reading-mark']),'88');
  await activate('x-gallery');
  await page.locator('.capx-gallery').first().waitFor({state:'attached'});
  assert.equal(await page.locator('.capx-gallery').count(),2);
  const pins = page.locator('#pinned .capx-post-pin');
  await pins.click();
  const savedRail = page.locator('[data-source=inspiration]');
  await savedRail.getByLabel('取消收藏灵感').click();
  await pins.click();
  await activate(null);
  await pins.waitFor({state:'detached'});
  await activate('x-gallery');
  await savedRail.getByLabel('取消收藏灵感').waitFor();
  await page.setViewportSize({width:1920,height:1049});
  await savedRail.getByLabel('取消收藏灵感').waitFor();
  await savedRail.locator('a').first().click();
  await page.getByLabel('收藏博主',{exact:true}).click();
  await page.getByLabel('关闭速览').click();
  await savedRail.getByText('@ana',{exact:true}).first().waitFor();
  assert(!JSON.stringify(await page.evaluate(()=>window.inspectStore()['capxPresetsV3:x.com'])).includes('Reading test'));
  console.log('PASS local Muse saves, removal, preview, creator, remount and export isolation');
  assert.deepEqual(await page.evaluate(()=>window.tabChoices), ['Following','For you']);
  await page.getByRole('tab', {name:'Following'}).click();
  await page.evaluate(()=>document.querySelector('[role=tablist]').append(' '));
  await page.getByText('回到标记',{exact:true}).click();
  await page.getByText('清除标记',{exact:true}).click();
  assert.equal(await page.evaluate(()=>window.inspectStore()['capx:x:reading-mark']),undefined);
  await page.waitForTimeout(140);
  assert.deepEqual(await page.evaluate(()=>window.tabChoices), ['Following','For you','Following']);
  await page.evaluate(()=>history.pushState({},'', '/ana'));
  await page.locator('.capx-reading').waitFor({state:'detached'});
  await page.locator('#repost').waitFor();
  await activate(null);
  await page.locator('.capx-gallery').first().waitFor({state:'detached'});
  console.log('PASS Quiet opens Following, Muse opens For you, manual selection survives, repost filter, reading mark and SPA cleanup');
} finally {
  await browser.close();
}
