// 停用本站：撤销所有覆盖本站的授权，并先通知页面脚本拆除。
import assert from 'node:assert/strict';
import test from 'node:test';

const calls = { sent: [], removed: null };
let granted = [];
globalThis.chrome = globalThis.browser = {
  storage: { local: { async get() { return {}; }, async set() {}, async remove() {} } },
  tabs: { async sendMessage(tabId, msg) { calls.sent.push([tabId, msg.type]); return { ok: true }; } },
  permissions: {
    async getAll() { return { origins: granted.slice() }; },
    async remove({ origins }) { calls.removed = origins; granted = granted.filter((o) => !origins.includes(o)); return true; },
  },
};
const lib = await import(process.env.BUNDLE);

test('originCovers：精确域名、*.域名（含主域名本身）、通配', () => {
  assert.equal(lib.originCovers('https://x.com/*', 'x.com'), true);
  assert.equal(lib.originCovers('https://x.com/*', 'pro.x.com'), false);
  assert.equal(lib.originCovers('https://*.x.com/*', 'x.com'), true);
  assert.equal(lib.originCovers('https://*.x.com/*', 'pro.x.com'), true);
  assert.equal(lib.originCovers('https://*.x.com/*', 'notx.com'), false);
  assert.equal(lib.originCovers('<all_urls>', 'x.com'), false);
  assert.equal(lib.originCovers('*://*/*', 'x.com'), true);
});

test('disableSite：先通知页面拆除，再撤销所有覆盖本站的授权，保留其他站与指定保留项', async () => {
  granted = ['https://x.com/*', 'https://*.x.com/*', 'https://twitter.com/*', 'https://www.bilibili.com/*', 'https://capx-market.example/*'];
  const r = await lib.disableSite(7, 'x.com', ['https://capx-market.example/*']);
  assert.deepEqual(calls.sent, [[7, 'capx:site-off']]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.removed, ['https://x.com/*', 'https://*.x.com/*']);
  assert.deepEqual(granted, ['https://twitter.com/*', 'https://www.bilibili.com/*', 'https://capx-market.example/*']);
});
