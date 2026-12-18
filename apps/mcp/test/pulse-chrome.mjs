// Exercise the real extension and native transport against an isolated Codex fixture.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const { chromium } = createRequire(new URL('../../market/package.json', import.meta.url))('@playwright/test');
const home = mkdtempSync('/private/tmp/capx-pulse-');
const ext = join(home, 'extension');
const env = {
  ...process.env,
  HOME: home,
  CFFIXED_USER_HOME: home,
  CODEX_HOME: join(home, '.codex'),
  PATH: home + ':' + process.env.PATH,
};
const sent = join(home, 'sent.json');
const tid = '12345678-1234-7123-8123-123456789abc';
let context;
try {
  cpSync(new URL('../../extension/.output/chrome-mv3', import.meta.url), ext, { recursive: true });
  const manifest = JSON.parse(readFileSync(ext + '/manifest.json'));
  assert(!manifest.action?.default_popup);
  assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
  assert(manifest.optional_permissions.includes('nativeMessaging'));
  delete manifest.optional_permissions;
  manifest.permissions.push('nativeMessaging');
  manifest.host_permissions = [
    'https://x.com/*',
    'https://github.com/*',
    'https://www.youtube.com/*',
    'https://example.org/*',
  ];
  writeFileSync(ext + '/manifest.json', JSON.stringify(manifest));
  writeFileSync(
    join(home, 'codex'),
    `#!${process.execPath}
const id='${tid}';
if(process.argv[2]==='queue'){
  require('node:fs').writeFileSync('${sent}',JSON.stringify(process.argv.slice(2)));
}else{
  require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    const q=JSON.parse(line);
    if(!q.id)return;
    const fs=require('node:fs');
    const state='${home}/design.json';
    const thread=fs.existsSync(state)?JSON.parse(fs.readFileSync(state)):null;
    if(q.method==='turn/start')fs.appendFileSync('${home}/turns',JSON.stringify(q.params)+'\\n');
    if(q.method==='thread/start')fs.writeFileSync(state,JSON.stringify({id:require('node:crypto').randomUUID(),cwd:q.params.cwd}));
    const result=q.method==='turn/start'?{turn:{id:'t1'}}:q.method==='thread/start'?{thread:JSON.parse(fs.readFileSync(state))}:
      ['thread/read','thread/resume'].includes(q.method)?{thread}:
      q.method==='thread/turns/list'&&q.params.threadId!==id?{data:[{id:'t1',status:'completed',items:[{type:'agentMessage',text:'已生成配方。'}]}]}:
      q.method==='thread/list'?{data:[{id,name:'改进配方搜索',cwd:'/private/demo/Capx',updatedAt:1789123456,status:{type:'active',activeFlags:['waitingOnApproval']}}]}:
      q.method==='thread/turns/list'?{data:[{items:[{type:'userMessage',content:[{type:'text',text:'请预览移动端'},{type:'image',url:'not-for-sidepanel'}]},{type:'commandExecution',text:'hidden-tool-output'},{type:'agentMessage',text:'已完成移动端预览。'}]}]}:{};
    console.log(JSON.stringify({id:q.id,result}));
    if(q.method==='turn/start')setTimeout(()=>console.log(JSON.stringify({method:'item/started',params:{threadId:q.params.threadId,turnId:'t1',item:{type:'mcpToolCall',server:'capx',tool:'inspect_page'}}})),80);
  })
}`,
    { mode: 0o700 },
  );
  writeFileSync(
    join(home, 'gh'),
    `#!${process.execPath}
const fs=require('node:fs');
const path=process.argv[5];
const file=process.env.HOME+'/fixture.json';
const saved=fs.existsSync(file);
const sha='a'.repeat(40);
function reply(v){console.log(JSON.stringify(v))}
if(path.includes('/commits?')) reply(saved?[{sha,commit:{committer:{date:'2026-12-15T12:00:00Z'}}}]:[]);
else if(path.includes('/contents/backups/capx-v1.json')){
  if(process.argv.includes('PUT')){
    const body=JSON.parse(fs.readFileSync(0,'utf8'));
    if(saved && body.sha!==sha)process.exit(1);
    fs.writeFileSync(file,Buffer.from(body.content,'base64'));
    reply({commit:{sha}});
  }else if(path.includes('?ref='+sha))process.stdout.write(fs.readFileSync(file));
  else reply({sha});
}else if(path==='repos/demo/private')reply({private:true,visibility:'private',full_name:'demo/private',permissions:{push:true}});
else reply({private:false});
`,
    { mode: 0o700 },
  );
  context = await chromium.launchPersistentContext(home + '/profile', {
    env,
    executablePath: chromium.executablePath(),
    headless: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  context.setDefaultTimeout(10000);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  execFileSync(process.execPath, ['install.mjs', id], { cwd: join(import.meta.dirname, '..'), env });
  const suffix = '/NativeMessagingHosts/com.capx.pulse.json';
  const google = home + '/Library/Application Support/Google/';
  for (const dir of [google + 'ChromeForTesting', home + '/profile']) {
    mkdirSync(dir + '/NativeMessagingHosts', { recursive: true });
    cpSync(google + 'Chrome' + suffix, dir + suffix);
    const backup = suffix.replace('pulse', 'backup');
    cpSync(google + 'Chrome' + backup, dir + backup);
    const bridge = suffix.replace('pulse', 'bridge');
    cpSync(google + 'Chrome' + bridge, dir + bridge);
  }
  await context.route('https://github.com/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<main><article class="markdown-body">Sample README<h2>Example heading</h2></article><div data-testid="issue-body">Search box overlaps</div><pre>Failure: missing dependency</pre></main>',
    }),
  );
  const pilot = JSON.parse(
    readFileSync(new URL('../../../skills/capx/assets/github-pilot.capx.json', import.meta.url)),
  );
  await worker.evaluate(
    (p) => chrome.storage.local.set({ 'capxPresetsV3:github.com': { active: p.id, items: [p] } }),
    pilot,
  );
  const gh = await context.newPage();
  gh.on('pageerror', (e) => console.warn(e.message));
  const openPilot = async (path) => {
    await gh.goto('https://github.com/' + path + '?secret=omitted');
    await gh.getByRole('button', { name: 'GitHub Pilot' }).click();
    await gh.waitForSelector('.capx-pulse-panel');
    const frame =
      gh.frames().find((f) => f.url().includes('/pulse.html')) ||
      (await gh.waitForEvent('framenavigated', (f) => f.url().includes('/pulse.html')));
    await frame.getByText('连接 Codex').click();
    await frame.locator('header, [role="alert"]').first().waitFor();
    assert.equal(await frame.locator('[role="alert"]').allTextContents().then((items) => items.join()), '');
    return frame;
  };
  const feed = await openPilot('feed');
  await feed.getByText(/GitHub 动态页/).waitFor();
  await feed.locator('.task').first().click();
  await feed.locator('textarea').waitFor();
  assert.equal(await feed.locator('.quick-prompts').count(), 0);

  // A side panel stays open across tabs. Simulate activeTab exposing the same tab without navigation.
  const dock = await context.newPage();
  await dock.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    let authorized = false;
    chrome.tabs.query = async () => {
      const [tab] = await query({ url: 'https://github.com/*' });
      return [authorized ? tab : { id: tab.id, windowId: tab.windowId }];
    };
    chrome.action.onClicked.addListener = (listener) => {
      window.grantActiveTab = async () => {
        authorized = true;
        listener((await chrome.tabs.query({}))[0]);
      };
    };
  });
  await dock.goto('chrome-extension://' + id + '/sidepanel.html');
  await dock.getByText(/暂时无法读取当前网址/).waitFor();
  await dock.evaluate(() => window.grantActiveTab());
  await dock.getByText('GitHub Pilot', { exact: true }).first().waitFor();
  await dock.locator('.worktabs').getByText('Agent', { exact: true }).click();
  const previewButton = dock.getByText('连接页面以预览', { exact: true });
  // The test panel itself is in front. A failed start must survive the next successful status poll.
  await previewButton.click();
  await dock.getByText('请在当前标签操作').waitFor();
  await gh.bringToFront();
  await dock.waitForTimeout(1400);
  assert(await dock.getByText('请在当前标签操作').isVisible());
  await previewButton.click();
  await dock.getByText('Agent 已连接').waitFor();
  await dock.getByText('断开连接', { exact: true }).click();
  await previewButton.waitFor();
  await dock.close();
  // A native SIDE_PANEL sender can lack documentId even when a tab with the same URL has one.
  const control = await context.newPage();
  await control.goto('chrome-extension://' + id + '/popup.html');
  await control.evaluate(async () => {
    window.panel = () => chrome.extension.getViews().find((w) => w.location.pathname === '/sidepanel.html');
    await chrome.sidePanel.open({ windowId: (await chrome.windows.getCurrent()).id });
  });
  await gh.bringToFront();
  await control.waitForFunction(() => window.panel()?.document.querySelector('.worktabs'));
  assert(await worker.evaluate(async () =>
    (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length === 1));
  // Evaluate in the side panel itself so permissions.request receives a user gesture.
  const devtools = await context.newCDPSession(gh);
  const target = (await devtools.send('Target.getTargets')).targetInfos.find(
    (t) => t.url === 'chrome-extension://' + id + '/sidepanel.html',
  );
  assert(target);
  const { sessionId } = await devtools.send('Target.attachToTarget', { targetId: target.targetId });
  const panelClick = async (label, number) => {
    await control.waitForFunction((text) =>
      [...window.panel().document.querySelectorAll('button')].some((b) =>
        !b.disabled && b.innerText.trim() === text), label);
    await devtools.send('Target.sendMessageToTarget', {
      sessionId,
      message: JSON.stringify({
        id: number,
        method: 'Runtime.evaluate',
        params: {
          userGesture: true,
          expression: `[...document.querySelectorAll('button')].find(b => b.innerText.trim() === ${JSON.stringify(label)}).click()`,
        },
      }),
    });
  };
  await panelClick('Agent', 1);
  await panelClick('连接页面以预览', 2);
  await control.waitForFunction(() => window.panel().document.body.innerText.includes('Agent 已连接') ||
    window.panel().document.querySelector('[role="alert"]'));
  assert.match(await control.evaluate(() => window.panel().document.body.innerText), /Agent 已连接/);
  await devtools.detach();
  await control.evaluate(async () => chrome.sidePanel.close({ windowId: (await chrome.windows.getCurrent()).id }));
  await control.waitForFunction(() => !window.panel());
  await control.close();
  console.log('PASS native Chrome side panel preview connection');
  const pilotRepo = await openPilot('demo/Capx');
  await gh.locator('[data-capx-inline=outline]').waitFor();
  await pilotRepo.getByText('确认关联').click();
  await pilotRepo.locator('.task').first().click();
  await pilotRepo.getByText('引用当前仓库').click();
  await pilotRepo.waitForFunction(() => document.querySelector('textarea').value.includes('Sample README'));
  assert(!(await pilotRepo.locator('textarea').inputValue()).includes('secret'));
  assert(!(await gh.locator('body').innerText()).includes('改进配方搜索'));
  const issue = await openPilot('demo/Capx/issues/4');
  await issue.getByText('新开会话 · 分析 Issue').waitFor();
  if (process.env.PILOT_SHOT)
    await gh.locator('.capx-pulse-panel').screenshot({ path: process.env.PILOT_SHOT });
  await issue.getByText('新开会话 · 分析 Issue').click();
  assert.match(await issue.locator('textarea').inputValue(), /Search box overlaps/);
  await issue.getByText('核对', { exact: true }).click();
  assert(!existsSync(home + '/turns'));
  await issue.getByText('确认发送').click();
  await issue.getByText('已生成配方。').waitFor();
  assert.equal(JSON.parse(readFileSync(home + '/design.json')).cwd, '/private/demo/Capx');
  const logs = await openPilot('demo/Capx/actions/runs/1/job/2');
  await logs.getByText('新开会话 · 排查失败日志').click();
  assert.match(await logs.locator('textarea').inputValue(), /missing dependency/);
  const other = await openPilot('other/Capx');
  await other.getByText('确认关联').waitFor();
  assert.equal(await other.locator('.task').count(), 0);
  await gh.evaluate(() => history.pushState({}, '', '/settings/profile'));
  await gh.locator('.capx-pulse-panel').waitFor({ state: 'detached' });
  await gh.getByText('GitHub Pilot', { exact: true }).waitFor({ state: 'detached' });
  const study = JSON.parse(
    readFileSync(new URL('../../../skills/capx/assets/youtube-focus.capx.json', import.meta.url)),
  );
  await worker.evaluate(
    (p) =>
      chrome.storage.local.set({
        'capxPresetsV3:www.youtube.com': { active: p.id, items: [p] },
        'capxPresetsV3:example.org': {
          active: 'project',
          items: [
            {
              ...p,
              id: 'project',
              hosts: ['example.org'],
              widgets: [{ type: 'pulse', position: 'right', actions: ['translate'], context: false }],
            },
          ],
        },
      }),
    study,
  );
  await context.route('https://www.youtube.com/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<ytd-watch-flexy><div id="primary-inner"><video></video><ytd-watch-metadata><h1>Example lesson</h1><div id="description">Intro</div></ytd-watch-metadata><ytd-comments>Comment</ytd-comments></div><div id="secondary"><div id="related">Next video</div><ytd-transcript-segment-renderer>Lesson segment</ytd-transcript-segment-renderer></div></ytd-watch-flexy>',
    }),
  );
  await context.route('https://example.org/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<main>Private content</main>' }),
  );
  async function openThread(url, label) {
    await gh.goto(url);
    await gh.getByRole('button', { name: label, exact: true }).click();
    const f =
      gh.frames().find((f) => f.url().includes('/pulse.html')) ||
      (await gh.waitForEvent('framenavigated', (f) => f.url().includes('/pulse.html')));
    await f.getByText('连接 Codex').click();
    await f.locator('header, [role="alert"]').first().waitFor();
    assert.equal(await f.locator('[role="alert"]').allTextContents().then((items) => items.join()), '');
    await f.locator('.task').first().click();
    return f;
  }
  const yt = await openThread('https://www.youtube.com/watch?v=abc12345678&secret=omitted', '学习工作台');
  assert(await gh.locator('#related').isHidden());
  assert(await gh.locator('ytd-comments').isHidden());
  await gh.locator('video').evaluate((v) => (v.currentTime = 95));
  await yt.getByText('学习笔记', { exact: true }).click();
  const input = yt.locator('textarea');
  await yt.waitForFunction(() => document.querySelector('textarea').value.includes('Lesson segment'));
  assert.match(await input.inputValue(), /abc12345678&t=95s/);
  assert(!(await input.inputValue()).includes('secret'));
  if (process.env.STUDY_SHOT)
    await gh.locator('.capx-pulse-panel').screenshot({ path: process.env.STUDY_SHOT });
  await input.fill('');
  await gh.locator('ytd-transcript-segment-renderer').evaluate((n) => n.remove());
  await yt.getByText('总结', { exact: true }).click();
  await yt.waitForFunction(() => document.querySelector('textarea').value.includes('Intro'));
  await gh.evaluate(() => history.pushState({}, '', '/watch?v=other123456'));
  await gh.locator('.capx-pulse-panel').waitFor({ state: 'detached' });
  const generic = await openThread('https://example.org/private', 'Pulse');
  assert.equal(await generic.getByText('引用当前网页').count(), 0);
  await generic.getByText('翻译', { exact: true }).click();
  await generic.waitForFunction(() => document.querySelector('textarea').value.includes('翻译'));
  assert(!/example.org|Private content/.test(await generic.locator('textarea').inputValue()));
  assert(!existsSync(sent));
  await worker.evaluate(() =>
    chrome.storage.local.remove(['capxPresetsV3:www.youtube.com', 'capxPresetsV3:example.org']),
  );
  console.log(
    'PASS YouTube transcript, timestamp, metadata fallback, SPA navigation and independent web prompts',
  );
  await gh.close();
  await worker.evaluate(() =>
    chrome.storage.local.remove(['capxPresetsV3:github.com', 'capx:pilot:demo/capx']),
  );
  for (const file of ['turns', 'design.json']) rmSync(home + '/' + file, { force: true });
  console.log('PASS GitHub Pilot repository binding, isolation, Issue approval and Actions logs');
  await context.route('https://x.com/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<main role="main"><div><div data-testid="primaryColumn"><article data-testid="tweet"><a href="/test/status/42"><time>12:00</time></a><div data-testid="tweetText">Test post only</div></article></div><div data-testid="sidebarColumn">Native search</div></div></main>',
    }),
  );
  const x = context.pages()[0];
  await x.goto('https://x.com/home');
  const verifyGuide = async (panel) => {
    const [guide] = await Promise.all([
      context.waitForEvent('page'),
      panel.getByRole('button', { name: '使用说明', exact: true }).click(),
    ]);
    await guide.waitForURL('https://capx.iamwilllee.com/guide', { waitUntil: 'commit' });
    await guide.close();
    await x.bringToFront();
  };
  await context.route('https://capx.iamwilllee.com/guide', (route) => route.fulfill({ body: 'Guide' }));
  const page = await context.newPage();
  await page.setViewportSize({ width: 350, height: 740 });
  // Side panel rendered as a test page. The original tab stays active in a real side panel.
  await page.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = () => query({ url: 'https://x.com/*' });
  });
  await page.goto('chrome-extension://' + id + '/sidepanel.html');
  const click = (label) => page.getByText(label, { exact: true }).first().click();
  for (const label of ['配方', '设置', '本站', 'Agent']) {
    const button = page.locator('.worktabs').getByText(label, { exact: true });
    await button.click();
    assert.equal(await button.getAttribute('aria-selected'), 'true');
  }
  await x.bringToFront();
  await page.getByText(/首次发送时/).waitFor();
  assert.equal(await page.getByText('最近任务').count(), 0);
  await page.locator('textarea').fill('隐藏推荐');
  await click('引用 X 帖子');
  await click('Test post only');
  assert(await page.getByText('核对', { exact: true }).isDisabled());
  await click('连接页面以预览');
  await page.getByText('Agent 已连接').waitFor();
  await click('核对');
  await page.locator('pre').filter({ hasText: 'preview_preset' }).waitFor();
  await click('返回编辑');
  assert(!existsSync(home + '/design.json'));
  await click('核对');
  await page.bringToFront();
  await page
    .getByText('确认发送', { exact: true })
    .click({ timeout: 1000 })
    .catch(() => {});
  await page
    .getByText(/原页面已断开|请在当前标签操作|连接页面以预览/)
    .first()
    .waitFor();
  assert(!existsSync(home + '/design.json'));
  await x.bringToFront();
  await page.getByText('Agent 已连接').waitFor();
  const turns = () =>
    readFileSync(home + '/turns', 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  async function submit() {
    await click('核对');
    await click('确认发送');
    await page.getByText('正在分析页面…').waitFor();
    await page.waitForFunction(
      () =>
        document.body.innerText.includes('已生成配方。') &&
        ![...document.querySelectorAll('button')].find((el) => el.innerText === '新开会话')?.disabled,
    );
  }
  await click('在页面点选元素');
  await x.locator('[data-testid="tweetText"]').click();
  await page.getByText('已选 · 帖子正文').waitFor();
  await submit();
  const firstTurn = turns()[0];
  assert.notEqual(firstTurn.threadId, tid);
  assert(firstTurn.input[0].text.includes('get_site') && firstTurn.input[0].text.includes('Test post only'));
  assert(firstTurn.input[0].text.includes('inspect_page.element.target'));
  await click('清除选择');
  await page.getByText('已选 · 帖子正文').waitFor({ state: 'detached' });
  await click('断开连接');
  await page.getByText('连接页面以预览').waitFor();
  await worker.evaluate(() => chrome.storage.session.clear());
  await page.reload();
  await page.locator('.worktabs').getByText('Agent').click();
  await x.bringToFront();
  await page.getByText(/本站配方会话/).waitFor();
  await click('连接页面以预览');
  await page.getByText('Agent 已连接').waitFor();
  await page.locator('textarea').fill('调整行距');
  await submit();
  assert.equal(turns()[1].threadId, firstTurn.threadId);
  await click('新开会话');
  await page.locator('textarea').fill('独立改造');
  await submit();
  assert.notEqual(turns()[2].threadId, firstTurn.threadId);
  assert(!existsSync(sent));
  console.log('PASS dedicated recipe conversation, reuse, reset');
  const client = new Client({ name: 'pulse-test', version: '1' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, '../server.mjs')],
      env: { HOME: home },
    }),
  );
  try {
    const call = async (name, args = {}) => {
      const res = await client.callTool({ name, arguments: args });
      assert(!res.isError, res.content[0].text);
      return JSON.parse(res.content[0].text);
    };
    const preset = JSON.parse(
      readFileSync(new URL('../../../skills/capx/assets/x-reader.capx.json', import.meta.url)),
    );
    assert.equal((await call('get_site')).host, 'x.com');
    await call('preview_preset', { preset });
    await click('撤销预览');
    assert.equal((await call('get_preset')).preview, null);
    await call('preview_preset', { preset });
    await call('save_preset');
    await page.getByText('确认保存并启用').waitFor();
    assert.equal((await call('get_preset')).active, null);
    if (process.env.DESIGN_SHOT) await page.screenshot({ path: process.env.DESIGN_SHOT });
    await click('确认保存并启用');
    await page.getByText('已保存并启用').waitFor();
    assert.equal((await call('get_preset')).active.id, preset.id);
    await call('preview_preset', { preset });
    await call('save_preset');
    await click('另存为');
    await page.getByLabel('副本名称').fill('独立副本');
    await click('保存副本并启用');
    await page.getByRole('heading', { name: '独立副本' }).waitFor();
    assert.notEqual((await call('get_preset')).active.id, preset.id);
    await click('本站修改记录');
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: colorScheme === 'dark' ? 360 : 320, height: 850 });
      for (const label of ['在页面点选元素', '撤销上次操作', '重做', '断开连接']) {
        const button = page.getByRole('button', { name: label, exact: true });
        assert(await button.evaluate((b) => b.dataset.slot === 'button' &&
          parseFloat(getComputedStyle(b).borderTopWidth) > 0 && b.scrollWidth <= b.clientWidth + 1));
      }
      if (process.env.AGENT_SHOT) {
        await page.mouse.move(2, 2);
        await page.screenshot({ path: process.env.AGENT_SHOT + 'agent-' + colorScheme + '.png', animations: 'disabled' });
      }
    }
    await page.setViewportSize({ width: 350, height: 740 });
    await click('撤销上次操作');
    await page.getByRole('heading', { name: preset.name }).waitFor();
    await click('重做');
    await page.getByRole('heading', { name: '独立副本' }).waitFor();
    await click('断开连接');
    await x.waitForFunction(() => !document.body.innerText.includes('隐藏推荐'));
    await page.waitForFunction(
      async () => !(await chrome.action.getBadgeText({ tabId: (await chrome.tabs.query({}))[0].id })),
    );
    console.log('PASS Pulse active tab guard, MCP preview, undo, confirmed save and disconnect');
  } finally {
    await client.close();
  }
  const pulse = JSON.parse(
    readFileSync(new URL('../../../skills/capx/assets/x-pulse.capx.json', import.meta.url)),
  );
  // A private fork must work without X Pulse's official ID or reading mode.
  pulse.id = 'test-mixed';
  delete pulse.reading;
  delete pulse.timeline;
  pulse.widgets.unshift({
    type: 'gallery',
    source: 'creators',
    title: '测试博主',
    sort: 'followers',
    limit: 5,
    position: 'left',
  });
  await worker.evaluate(async (preset) => {
    await chrome.storage.local.set({
      'capxPresetsV3:x.com': { items: [preset], active: preset.id },
      'capx:local-roster': { at: Date.now(), rows: [
        { handle: 'author', name: 'Vanessa13' + '很长的昵称'.repeat(6), followers: 12000 },
      ] },
    });
  }, pulse);
  const entry = x.getByText('任务与对话', { exact: true });
  await entry.waitFor({ state: 'attached' });
  await x.evaluate(() => {
    document.body.insertAdjacentHTML('afterbegin', '<header role="banner"><nav>Home</nav></header>');
  });
  await x.addStyleTag({ content: `
    body { margin: 0 }
    header[role=banner] nav { display: none }
    main[role=main] > div { display: flex; gap: 30px }
    [data-testid=primaryColumn] { width: 600px }
    [data-testid=sidebarColumn] { width: 350px }
    @media (min-width: 1700px) {
      header[role=banner] nav { display: block; position: fixed; left: calc(50vw - 625px); width: 268px }
      main[role=main] { margin-left: calc(50vw - 357px) }
    }` });
  async function navigateX(path) {
    await x.evaluate(path => history.pushState({}, '', path), path);
    await x.waitForTimeout(120); // Let the throttled content script process the route.
    assert.equal(await x.locator('.capx-reading').count(), 0);
    assert(await x.locator('[data-testid=sidebarColumn]').isVisible());
  }
  const openPost = () => navigateX('/test/status/42');
  async function returnHome() {
    await x.evaluate(() => history.back());
    await x.waitForURL('https://x.com/home');
    await x.waitForTimeout(120);
  }
  const columns = () => x.evaluate(() =>
    ['[data-capx-edge=left]', 'header nav', '[data-testid=primaryColumn]', '[data-testid=sidebarColumn]', '.capx-pulse-panel'].map(selector => {
      const { left, width } = document.querySelector(selector).getBoundingClientRect();
      return [left, width];
    }),
  );
  for (const width of [1920, 2400]) {
    await x.setViewportSize({ width, height: 1049 });
    await x.waitForFunction(() => {
      const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
      const leftGap = box('header nav').left - box('[data-capx-edge=left]')?.right;
      const rightGap = box('.capx-pulse-panel')?.left - box('[data-testid=sidebarColumn]').right;
      return Math.abs(leftGap - 24) < 2 && Math.abs(rightGap - 24) < 2;
    });
    const homeColumns = await columns();
    assert.deepEqual(homeColumns.slice(1, 4), [
      [width / 2 - 625, 268], [width / 2 - 357, 600], [width / 2 + 273, 350],
    ]);
    assert(homeColumns[4][0] + homeColumns[4][1] <= width - 20);
    const gallery = x.locator('[data-capx-edge=left] .cg-body');
    await gallery.locator('.cg-entry').first().waitFor();
    assert(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth));
    await x.evaluate(() => document.querySelector('[data-testid=primaryColumn]').dataset.testid = 'loading');
    await openPost();
    assert(await x.locator('.capx-pulse-panel').isVisible());
    await x.evaluate(() => document.querySelector('[data-testid=loading]').dataset.testid = 'primaryColumn');
    assert.deepEqual(await columns(), homeColumns);
    await returnHome();
    for (const path of ['/notifications', '/explore', '/test']) {
      await navigateX(path);
      assert.deepEqual(await columns(), homeColumns);
      await returnHome();
      assert.deepEqual(await columns(), homeColumns);
    }
  }
  console.log('PASS X native columns, long creator name, notifications, explore, profile and post');
  await x.getByLabel('收起全部画廊', { exact: true }).click();
  const handle = x.getByLabel('展开全部画廊', { exact: true });
  await x.waitForFunction(() => document.querySelector('[aria-label="展开全部画廊"]')?.getBoundingClientRect().left < 12);
  assert((await handle.boundingBox()).x >= 0);
  await handle.click();
  await x.setViewportSize({ width: 1250, height: 690 });
  await entry.waitFor();
  await entry.click();
  await x.locator('.capx-pulse-panel').waitFor();

  const drawer = x.locator('[data-capx-edge="left"][data-capx-compact]');
  await drawer.getByLabel('展开测试博主').click();
  await drawer.getByLabel('收起测试博主').click();
  for (let i = 0; i < 80 && !x.frames().some((f) => f.url().includes('/pulse.html')); i++)
    await x.waitForTimeout(60);
  const frame = x.frames().find((f) => f.url().includes('/pulse.html'));
  assert(frame);
  const chatClick = (label) => frame.getByText(label, { exact: true }).first().click();
  await frame.getByText('连接 Codex', { exact: true }).waitFor();
  const panelBox = await x.locator('.capx-pulse-panel').boundingBox();
  await x.mouse.click(panelBox.x + panelBox.width - 24, panelBox.y + 24);
  await x.locator('.capx-pulse-panel').waitFor({ state: 'hidden' });
  await openPost();
  assert(await entry.isVisible());
  assert(await x.locator('.capx-pulse-panel').isHidden());
  await entry.click();
  await returnHome();
  await chatClick('连接 Codex');
  await chatClick('进行中 0');
  await frame.getByText('没有匹配的本机会话。').waitFor();
  await chatClick('需处理 1');
  await x.emulateMedia({ colorScheme: 'dark' });
  await frame.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await frame.locator('.task').first().hover();
  assert.equal(
    await frame
      .locator('.task')
      .first()
      .evaluate((el) => getComputedStyle(el).borderRadius),
    '0px',
  );
  assert(
    await frame.locator('.task-tools').evaluate((el) => {
      const bounds = [...el.children].map((child) => child.getBoundingClientRect());
      return bounds.length >= 4 && bounds.every((rect, i) => !i || rect.top - bounds[i - 1].bottom >= 8);
    }),
  );
  if (process.env.X_TASKS) await x.screenshot({ path: process.env.X_TASKS });
  await x.emulateMedia({ colorScheme: 'light' });
  await chatClick('改进配方搜索');
  await frame.getByText('已完成移动端预览。').waitFor();
  await frame.getByText('请预览移动端', { exact: true }).waitFor();
  assert(!/hidden-tool-output|not-for-sidepanel/.test(await frame.locator('body').innerText()));
  if (process.env.X_CHAT) await x.screenshot({ path: process.env.X_CHAT });
  assert.equal(await frame.getByText('改造当前页').count(), 0);
  assert.equal(await frame.getByText('引用 X 帖子').count(), 0);
  await frame.locator('textarea').click();
  await frame.locator('textarea').fill('进度如何？');
  await openPost();
  assert.equal(await frame.locator('textarea').inputValue(), '进度如何？');
  await returnHome();
  assert.equal(await frame.locator('textarea').inputValue(), '进度如何？');
  await worker.evaluate(() => chrome.storage.local.set({
    'capx:muse:item:42': {id:'42', name:'Fixture idea', handle:'test', url:'https://x.com/test/status/42',note:'测试想法', at:Date.now()},
  }));
  const libraryFrame = x.frames().find(f => f.url().includes('/ideas.html'));
  assert(libraryFrame);
  await libraryFrame.getByLabel('选择 Fixture idea').click();
  await libraryFrame.getByText(/交给 Pulse/).click();
  await chatClick('插入草稿');
  await frame.waitForFunction(() => document.querySelector('textarea')?.value.includes('测试想法'));
  const combined = await frame.locator('textarea').inputValue();
  assert(combined.startsWith('进度如何？') && combined.includes('测试想法') && combined.includes('/test/status/42'));
  await chatClick('核对');
  assert(!existsSync(sent));
  await chatClick('返回编辑');
  await frame.locator('textarea').fill('进度如何？');
  await worker.evaluate(() => chrome.storage.local.remove('capx:muse:item:42'));
  await chatClick('核对');
  assert(!existsSync(sent));
  await chatClick('确认发送');
  await frame.getByRole('status').waitFor();
  assert.equal(JSON.parse(readFileSync(sent))[3], '--message=进度如何？');
  assert(!/进度如何|改进配方搜索|移动端/.test(await x.locator('body').innerText()));
  await worker.evaluate(() => chrome.storage.local.remove(['capxPresetsV3:x.com', 'capx:local-roster']));
  await entry.waitFor({ state: 'detached' });
  await page.locator('textarea').fill('暂存测试');
  await page.getByRole('button', { name: '在独立窗口打开' }).click();
  const confirmation = page.getByRole('dialog');
  await confirmation.getByText(/未保存的内容会丢失/).waitFor();
  await confirmation.getByText('取消').click();
  assert.equal(await page.locator('textarea').inputValue(), '暂存测试');
  await page.locator('textarea').fill('');
  assert(frame.isDetached());
  await page.locator('.worktabs').getByText('本站').click();
  await page.getByText('切换配方', { exact: true }).waitFor();
  await verifyGuide(page);
  const editions = ['x-gallery', 'x-reader'].map((name) =>
    JSON.parse(readFileSync(new URL('../../../skills/capx/assets/' + name + '.capx.json', import.meta.url))),
  );
  const mixed = { ...pulse, name: 'X Muse · 博主与 Agent' };
  await worker.evaluate(
    ([first, ...others]) =>
      chrome.storage.local.set({
        'capxPresetsV3:x.com': { items: [...others, first], active: first.id },
      }),
    [mixed, ...editions],
  );
  await page.locator('.sitepane').getByText(mixed.name, { exact: true }).waitFor();
  assert.equal(await page.locator('.sitepane .scene').count(), 0);
  assert.equal(await page.locator('.sitepane').getByText('连接我的 Agent', { exact: true }).count(), 0);
  assert.equal(await page.locator('.sitepane').getByText('查看连接步骤').count(), 0);
  if (process.env.WB_LIBRARY) await page.screenshot({ path: process.env.WB_LIBRARY + '-home.png' });
  await click('用 Agent 改造本站');
  await page.getByRole('tab', { name: 'Agent', selected: true }).waitFor();
  await page.getByRole('tab', { name: '本站' }).click();
  await click('切换配方');
  const rows = page.locator('.library-row');
  await rows.first().getByText(mixed.name, { exact: true }).waitFor();
  assert.equal(await rows.count(), 3);
  assert.equal(await page.locator('.recipe-paste, .roster-file').count(), 0);
  const shot = async (name) => {
    if (!process.env.WB_LIBRARY) return;
    await page.mouse.move(2, 2);
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      ),
    );
    await page.screenshot({ path: process.env.WB_LIBRARY + '-' + name + '.png' });
  };
  assert.equal(await page.locator('html').getAttribute('data-fp-theme'), 'catalog');
  assert.equal(await page.getByRole('radio', { checked: true }).count(), 1);
  assert.equal(await rows.first().locator('[data-slot="radio-dot"]').count(), 1);
  await shot('list');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 640 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await shot('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 350, height: 740 });
  await rows
    .first()
    .getByRole('button', { name: /的操作/ })
    .click();
  await page.getByRole('menuitem', { name: '移除' }).waitFor();
  await shot('menu');
  await page.getByRole('menuitem', { name: '移除' }).click();
  await page.getByRole('dialog').getByText('取消').click();
  assert.equal(await rows.count(), 3);
  assert.equal(await rows.first().getByRole('radio').isChecked(), true);
  await click('管理本机内容');
  await page.locator('.roster-file').waitFor();
  await shot('local');
  const pixel =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const importRoster = (data) =>
    page.locator('.roster-file').setInputFiles({
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await importRoster([
    { screen_name: 'sample', name: 'Sample' },
    { screen_name: 'other', avatar: pixel },
  ]);
  await page.getByText(/本机名单 · 2 位/).waitFor();
  page.once('dialog', (dialog) => dialog.accept());
  await importRoster({
    type: 'capx-gallery-images',
    images: [{ screen_name: 'Sample', avatar: pixel, cover: pixel }],
  });
  await page.waitForFunction(
    async () => (await chrome.storage.local.get('capx:local-roster'))['capx:local-roster'].rows[0].cover,
  );
  await x.reload();
  await x.locator('[data-capx-edge="left"]').getByLabel('展开测试博主').click();
  await x.waitForFunction(() =>
    ['.cg-avatar img', '.cg-cover img'].every((sel) => document.querySelector(sel)?.naturalWidth === 1),
  );
  assert.equal(await x.locator('[data-creator="other"] .cg-soft-cover img').count(), 1);
  assert.equal(await x.locator('[data-creator="sample"] .cg-soft-cover').count(), 0);
  console.log('PASS local image patch, avatar and cover after reload');
  await click('返回配方');
  await page.getByLabel('导入配方', { exact: true }).click();
  await page.locator('.recipe-paste').waitFor();
  await shot('import');
  await click('返回配方');
  await click(editions[0].name);
  await rows.first().getByText(editions[0].name, { exact: true }).waitFor();
  await page.getByRole('tab', { name: '设置' }).click();
  await page.getByText('回滚上次操作').waitFor();
  await page.getByText('外部 Agent', { exact: true }).waitFor();
  await verifyGuide(page);
  await shot('settings');
  const sitePane = page.locator('.sitepane');
  await sitePane.getByText('连接我的 Agent', { exact: true }).click();
  await sitePane.getByText('断开连接', { exact: true }).waitFor();
  await page.getByRole('tab', { name: '本站' }).click();
  await sitePane.getByText('断开连接', { exact: true }).click();
  await sitePane.getByText('断开连接', { exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('tab', { name: '设置' }).click();
  await sitePane.getByText('连接我的 Agent', { exact: true }).waitFor();
  console.log('PASS external Agent settings, home handoff and disconnect');
  await click('回滚上次操作');
  await page.getByText('已回滚上次操作', { exact: true }).waitFor();
  await click('备份与恢复');
  const repo = page.getByLabel('GitHub 私有仓库');
  await repo.fill('demo/public');
  await click('连接 GitHub');
  await page.getByText(/只支持有写入权限/).waitFor();
  await repo.fill('demo/private');
  await click('连接 GitHub');
  await page.getByText('立即备份').waitFor();
  const fixture = home + '/fixture.json';
  assert(!existsSync(fixture));
  await worker.evaluate(() =>
    chrome.storage.local.set({
      'capx:muse:blocked:tester': true,
      'capx:agent:secret': 'never-upload',
      'capx:local-roster': {
        rows: Array.from({ length: 32 }, (_, i) => ({
          handle: 'test' + i,
          name: '测试' + i,
          followers: 32 - i,
          avatar: 'data:image/png;base64,' + 'A'.repeat(120000),
        })),
      },
    }),
  );
  await click('立即备份');
  await page.getByText(/备份完成/).waitFor();
  const first = JSON.parse(readFileSync(fixture));
  assert(!('capx:agent:secret' in first.data));
  assert.equal(first.data['capx:local-roster'].rows.length, 32);
  await worker.evaluate(() => chrome.storage.local.remove('capx:muse:blocked:tester'));
  await click('历史与恢复');
  await page.getByText(/aaaaaaa/).click();
  await page.getByText('确认替换本机数据').waitFor();
  await shot('backup');
  await click('取消');
  assert.equal(
    await worker.evaluate(
      async () => (await chrome.storage.local.get('capx:muse:blocked:tester'))['capx:muse:blocked:tester'],
    ),
    undefined,
  );
  await page.getByText(/aaaaaaa/).click();
  await click('确认替换本机数据');
  await page.getByText(/恢复完成/).waitFor();
  assert(
    await worker.evaluate(
      async () => (await chrome.storage.local.get('capx:muse:blocked:tester'))['capx:muse:blocked:tester'],
    ),
  );
  await page.getByRole('checkbox', { name: '变更后自动备份' }).click();
  await page.getByText(/停止修改/).waitFor();
  await worker.evaluate(() => chrome.storage.local.set({ 'capx:x:hide-reposts': true }));
  await page.waitForFunction(async () => !!(await chrome.alarms.get('capx-backup')));
  await worker.evaluate(() => chrome.alarms.create('capx-backup', { when: Date.now() + 100 }));
  await page.waitForFunction(async () => !(await chrome.alarms.get('capx-backup')));
  for (let i = 0; i < 60 && !JSON.parse(readFileSync(fixture)).data['capx:x:hide-reposts']; i++)
    await new Promise((r) => setTimeout(r, 100));
  assert(JSON.parse(readFileSync(fixture)).data['capx:x:hide-reposts']);
  await click('断开仓库');
  await repo.waitFor();
  await click('备份与恢复');
  console.log('PASS private-only backup, 3.8 MB, cancel, restore, automatic backup, disconnect');

  await page.getByRole('tab', { name: '本站' }).click();
  await page.locator('.sitepane').getByText(mixed.name, { exact: true }).waitFor();
  console.log('PASS recipe list, dark mode, cancel removal, local content, import, switch and undo');
  if (process.env.WB_DOCK) await page.screenshot({ path: process.env.WB_DOCK });
  await page.evaluate(() => {
    const create = chrome.windows.create;
    chrome.windows.create = async () => {
      chrome.windows.create = create;
      throw Error('测试创建失败');
    };
    const close = chrome.sidePanel.close;
    chrome.sidePanel.close = async (options) => {
      document.body.dataset.closed = 'yes';
      return close(options);
    };
  });
  await page.getByRole('button', { name: '在独立窗口打开' }).click();
  await page
    .getByRole('alert')
    .getByText(/测试创建失败/)
    .or(page.getByText(/已保留侧栏.*测试创建失败/))
    .first()
    .waitFor();
  assert.equal(await page.locator('body').getAttribute('data-closed'), null);
  const popped = context.waitForEvent('page');
  await page.getByRole('button', { name: '在独立窗口打开' }).click();
  const floating = await popped;
  await page.waitForFunction(() => document.body.dataset.closed === 'yes');
  assert(await floating.evaluate(async () => (await chrome.windows.getCurrent()).focused));
  await floating.setViewportSize({ width: 380, height: 740 });
  await floating.locator('.workbar').getByText('x.com', { exact: true }).waitFor();
  await floating.locator('.worktabs').getByText('本站').click();
  await floating.getByText('配方市场', { exact: true }).first().waitFor();
  assert(await floating.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const sibling = await context.newPage();
  await floating.locator('.workbar').getByText('当前标签页').waitFor();
  await sibling.close();
  await x.bringToFront();
  await floating.locator('.workbar').getByText('x.com').waitFor();
  await floating.getByText('切换配方', { exact: true }).first().waitFor();
  await verifyGuide(floating);
  console.log('PASS side panel and detached window open official guide');
  if (process.env.WB_SHOT) await floating.screenshot({ path: process.env.WB_SHOT });
  await floating.getByText('本站推荐配方', { exact: true }).click();
  await floating.locator('.sample').first().click();
  await floating.getByText('试用配方', { exact: true }).waitFor();
  await floating.getByLabel('返回本站').click();
  await floating.getByText('切换配方', { exact: true }).waitFor();

  await Promise.all([
    floating.waitForEvent('close'),
    floating.getByRole('button', { name: '停靠到侧栏' }).click(),
  ]);
  console.log('PASS workbench detached window and return');
  console.log('PASS X Pulse trusted open, status filters, chat isolation and recipe switch');
  console.log('PASS Pulse isolated Chrome, native transport, X quote, confirm, queue and disconnect');
} finally {
  await context?.close();
  rmSync(home, { recursive: true, force: true });
}
