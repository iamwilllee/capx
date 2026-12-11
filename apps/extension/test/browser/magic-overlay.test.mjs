// 用真实 Chrome + 构建产物验证 AI 施法遮罩的状态机。
// 不依赖 WXT 运行时：注入一个最小 browser mock，再加载真实 content script / CSS。
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = fileURLToPath(new URL('../../.output/chrome-mv3', import.meta.url));
const hideJs = readFileSync(join(OUT, 'content-scripts/hide.js'), 'utf8');
const hideCss = readFileSync(join(OUT, 'content-scripts/hide.css'), 'utf8');

class CDP {
  constructor(url) {
    this.seq = 0;
    this.waiters = new Map();
    this.handlers = [];
    this.ws = new WebSocket(url);
    this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.waiters.has(m.id)) {
        const { resolve, reject } = this.waiters.get(m.id);
        this.waiters.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method) {
        for (const fn of this.handlers) fn(m);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.waiters.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error((r.exceptionDetails.exception?.description) || r.exceptionDetails.text);
    }
    return r.result.value;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTS = !!process.env.CAPTURE_SHOTS;
async function shot(cdp, name) {
  if (!SHOTS) return;
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`/tmp/capx-magic-${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📷 /tmp/capx-magic-${name}.png`);
}
let passed = 0;
function ok(cond, label) {
  if (!cond) throw new Error('断言失败：' + label);
  passed++;
  console.log('  ✓ ' + label);
}
async function waitFor(cdp, expr, label, timeout = 4000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await cdp.eval(expr)) return;
    await sleep(40);
  }
  throw new Error('等待超时：' + label);
}

async function main() {
  const server = createServer((_, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><meta charset="utf-8"></head><body>
      <div id="hero" style="width:600px;height:420px;background:#eef">主内容区</div>
      <div id="side" style="width:320px;height:380px;background:#fee">右栏推荐</div>
    </body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const pageUrl = `http://127.0.0.1:${server.address().port}/`;

  const port = 9400 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(join(tmpdir(), 'capx-magic-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp;
  try {
    let targets;
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/list`);
        targets = await r.json();
        if (targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch { /* not ready */ }
      await sleep(100);
    }
    if (!targets) throw new Error('Chrome 调试端口未就绪');
    const target = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    cdp = new CDP(target.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: pageUrl });
    await waitFor(cdp, "document.readyState === 'complete'", '测试页加载');

    // 注入 mock + 真实产物（textContent 避免转义问题）
    const setup = `
      globalThis.__HIDE_CSS = ${JSON.stringify(hideCss)};
      globalThis.__HIDE_JS = ${JSON.stringify(hideJs)};
      (() => {
        const mock = {
          runtime: {
            id: 'capx-test',
            onMessage: { addListener(fn) { globalThis.__listener = fn; } },
            sendMessage(msg) {
              globalThis.__lastMsg = msg;
              if (msg.type === 'capx:ai-complete') {
                return Promise.resolve(globalThis.__aiResponder
                  ? globalThis.__aiResponder(msg)
                  : { ok: false, error: '未配置 responder' });
              }
              return Promise.resolve({ ok: true });
            },
          },
          storage: {
            local: {
              async get(k) {
                if (k && typeof k === 'object') return { ...k };
                return {};
              },
              async set() {},
              async remove() {},
            },
            onChanged: { addListener() {} },
          },
        };
        globalThis.browser = mock;
        globalThis.chrome = mock;
        const st = document.createElement('style');
        st.textContent = globalThis.__HIDE_CSS;
        document.head.append(st);
        const s = document.createElement('script');
        s.textContent = globalThis.__HIDE_JS;
        document.documentElement.append(s);
        return true;
      })()`;
    await cdp.eval(setup);
    await waitFor(cdp, 'typeof globalThis.__listener === "function"', 'content script 启动并注册监听');

    const trigger = (instruction = '把右栏换成时钟') =>
      `globalThis.__listener({ type: 'capx:ai-edit', instruction: ${JSON.stringify(instruction)} }, {}, () => {})`;

    // ---------- 成功路径 ----------
    console.log('\n[成功路径]');
    await cdp.eval(`globalThis.__aiResponder = (msg) => new Promise(res => setTimeout(() => res({
      ok: true,
      edits: [{ id: 0, action: 'remove', reason: '移除干扰区块' }],
    }), 320));`);
    await cdp.eval(trigger());

    ok(await cdp.eval(`!!document.querySelector('#capx-magic')`), '发起改造后立即插入遮罩层');
    ok(await cdp.eval(`getComputedStyle(document.querySelector('#capx-magic')).display === 'flex'`), '遮罩层可见');
    const stage0 = await cdp.eval(`document.querySelector('.capx-magic-stage').textContent`);
    ok(/扫描页面结构|生成改造方案|套用改造方案/.test(stage0), `阶段文案有意义（实际：${stage0}）`);
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.capx-magic-ring')).animationName !== 'none'`), '魔法光圈在旋转');
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.capx-magic-bar i')).animationName !== 'none'`), '进度流光在动');
    ok(await cdp.eval(`!!document.querySelector('.capx-magic-core svg')`), '中央魔杖图标存在');
    ok(await cdp.eval(`document.querySelectorAll('.capx-magic-spark').length === 4`), '四颗星芒存在');
    await shot(cdp, 'running');

    await waitFor(cdp, `document.querySelector('.capx-magic-stage')?.textContent.includes('生成改造方案')`, '阶段推进到生成方案', 1500);
    ok(await cdp.eval(`document.querySelector('.capx-magic-stage').textContent.includes('生成改造方案')`), 'AI 调用期间阶段文案推进');
    ok(await cdp.eval(`globalThis.__lastMsg?.type === 'capx:ai-complete' && globalThis.__lastMsg.mode === 'edit'`), '确实发出了 AI 改造请求');

    await waitFor(cdp, `document.querySelector('#capx-magic')?.classList.contains('capx-magic-done')`, '进入成功态', 3000);
    ok(await cdp.eval(`document.querySelector('.capx-magic-title').textContent === '改造方案已生成'`), '成功态标题正确');
    ok(await cdp.eval(`document.querySelector('.capx-magic-stage').textContent.includes('已生成 1 项改造')`), '成功态显示改造项数');
    ok(await cdp.eval(`document.querySelector('.capx-magic-core svg path[d^="M20 6"]') !== null`), '成功态显示对勾图标');
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.capx-magic-bar')).display === 'none'`), '成功态隐藏进度条');
    await shot(cdp, 'done');

    await waitFor(cdp, `getComputedStyle(document.querySelector('#capx-magic')).display === 'none'`, '成功态自动收起', 3000);
    await waitFor(cdp, `getComputedStyle(document.querySelector('#capx-hide-confirm')).display === 'flex'`, '预览卡片出现', 3000);
    ok(await cdp.eval(`document.querySelector('#capx-hide-confirm').textContent.includes('AI 改造预览')`), '成功先后展示预览卡片');
    ok(await cdp.eval(`document.querySelector('#capx-magic').className === ''`), '收起后清除了状态类');

    // ---------- 失败路径 ----------
    console.log('\n[失败路径]');
    await cdp.eval(`globalThis.__aiResponder = () => Promise.resolve({ ok: false, error: 'API Key 无效' });`);
    await cdp.eval(trigger('再改一次'));
    await waitFor(cdp, `document.querySelector('#capx-magic')?.classList.contains('capx-magic-fail')`, '进入失败态', 3000);
    ok(await cdp.eval(`document.querySelector('.capx-magic-title').textContent === '改造没能完成'`), '失败态标题正确');
    ok(await cdp.eval(`document.querySelector('.capx-magic-stage').textContent.includes('API Key 无效')`), '失败态显示具体原因');
    ok(await cdp.eval(`document.querySelector('.capx-magic-hint').textContent.includes('页面没有任何改动')`), '失败态明确告知页面未被改动');
    ok(await cdp.eval(`getComputedStyle(document.querySelector('#capx-hide-confirm')).display === 'none'`), '失败时不展示预览卡片');
    await shot(cdp, 'fail');
    await waitFor(cdp, `getComputedStyle(document.querySelector('#capx-magic')).display === 'none'`, '失败态自动收起', 4000);

    // ---------- 抛错路径 ----------
    console.log('\n[异常路径]');
    await cdp.eval(`globalThis.__aiResponder = () => { throw new Error('网络断了'); };`);
    await cdp.eval(trigger('第三次改造'));
    await waitFor(cdp, `document.querySelector('#capx-magic')?.classList.contains('capx-magic-fail')`, '异常进入失败态', 3000);
    ok(await cdp.eval(`document.querySelector('.capx-magic-stage').textContent.includes('网络断了')`), '异常信息展示给用户');

    // ---------- reduced-motion ----------
    console.log('\n[无障碍]');
    await cdp.eval(`globalThis.__aiResponder = () => new Promise(() => {});`);
    await cdp.eval(trigger());
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await sleep(120);
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.capx-magic-ring')).animationName === 'none'`), 'reduced-motion 下停止旋转动画');
    ok(await cdp.eval(`getComputedStyle(document.querySelector('#capx-magic')).display === 'flex'`), 'reduced-motion 下遮罩仍可见');

    console.log(`\n全部通过：${passed} 项断言`);
  } finally {
    try { cdp?.ws?.close(); } catch { /* ignore */ }
    try { chrome.kill('SIGKILL'); } catch { /* ignore */ }
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    await new Promise((r) => server.close(r));
  }
}

main().catch((e) => { console.error('\n' + e.stack || e); process.exitCode = 1; });
