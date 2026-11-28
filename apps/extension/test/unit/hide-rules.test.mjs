// 隐藏规则并入站点配方后的读写与旧数据迁移。
// 运行：pnpm --filter capx test（先用 vite 把 TS 打成一个 ESM 文件，再在 Node 里跑，chrome.storage 用内存桩）
import assert from 'node:assert/strict';
import test from 'node:test';

const mem = {};
globalThis.chrome = {
  storage: {
    local: {
      async get(q) {
        if (typeof q === 'string') return q in mem ? { [q]: structuredClone(mem[q]) } : {};
        const out = {};
        for (const [k, d] of Object.entries(q)) out[k] = k in mem ? structuredClone(mem[k]) : d;
        return out;
      },
      async set(o) { for (const [k, v] of Object.entries(o)) mem[k] = structuredClone(v); },
      async remove(k) { delete mem[k]; },
    },
  },
};
globalThis.browser = globalThis.chrome;

const lib = await import(process.env.BUNDLE);
const reset = () => { for (const k of Object.keys(mem)) delete mem[k]; };
const rule = (id, extra = {}) => ({
  id, host: 'x.com', selector: `a[href="/${id}"]`, scope: 'light', label: 'a ' + id,
  tag: 'a', anchor: id, createdAt: 1, matches: 1, enabled: true, ...extra,
});

test('拾取的规则写进本站的本机配方，并能按站点读出', async () => {
  reset();
  await lib.addHideRule(rule('chat'));
  await lib.addHideRule(rule('chat')); // 同选择器不重复
  await lib.addHideRule(rule('calls'));
  const store = mem.capxRecipes;
  assert.equal(store.installed.length, 1);
  assert.equal(store.installed[0].id, 'my-x-com');
  assert.equal(store.installed[0].hide.length, 2);
  const rules = await lib.getRulesForHost('x.com');
  assert.deepEqual(rules.map((r) => r.id), ['chat', 'calls']);
  assert.equal(rules[0].fromRecipe, undefined);
  assert.deepEqual(Object.keys(await lib.getAllRules()), ['x.com']);
});

test('禁用 / 删除 / 清空只动对应规则；清空不动其他配方自带的规则', async () => {
  reset();
  await lib.addHideRule(rule('chat'));
  await lib.addHideRule(rule('calls'));
  const store = mem.capxRecipes;
  store.installed.push({ schema: 1, id: 'shared', name: '共享配方', hosts: ['x.com'], hide: [{ id: 's1', selector: 'nav', scope: 'light', label: 'nav' }] });
  await lib.setRuleEnabled('x.com', 'chat', false);
  let rules = await lib.getRulesForHost('x.com');
  assert.equal(rules.find((r) => r.id === 'chat').enabled, false);
  assert.equal(rules.find((r) => r.id === 's1').fromRecipe, '共享配方');
  await lib.removeHideRule('x.com', 'calls');
  await lib.clearHideRules('x.com');
  rules = await lib.getRulesForHost('x.com');
  assert.deepEqual(rules.map((r) => r.id), ['s1']);
});

test('停用配方后其规则不再生效', async () => {
  reset();
  await lib.addHideRule(rule('chat'));
  mem.capxRecipes.state['my-x-com'] = { enabled: false };
  assert.deepEqual(await lib.getRulesForHost('x.com'), []);
  // 再拾取一条：本机配方自动重新启用
  await lib.addHideRule(rule('calls'));
  assert.equal((await lib.getRulesForHost('x.com')).length, 2);
});

test('旧版 capxHideRules 迁移：搬进各站点本机配方、去重、删除旧键、可重复执行', async () => {
  reset();
  mem.capxHideRules = {
    'x.com': [rule('chat'), rule('calls', { enabled: false })],
    'www.bilibili.com': [{ ...rule('ad'), host: 'www.bilibili.com', scope: 'shadow' }],
  };
  await lib.addHideRule(rule('chat')); // 已经存在的不重复
  assert.equal(await lib.migrateLegacyHideRules(), 2);
  assert.equal(mem.capxHideRules, undefined);
  assert.equal(await lib.migrateLegacyHideRules(), 0);
  const x = await lib.getRulesForHost('x.com');
  assert.deepEqual(x.map((r) => [r.id, r.enabled]), [['chat', true], ['calls', false]]);
  const b = await lib.getRulesForHost('www.bilibili.com');
  assert.equal(b[0].scope, 'shadow');
});

test('导出本机配方：换掉 my- 前缀、去掉本机统计，且能通过校验', async () => {
  reset();
  await lib.addHideRule(rule('chat'));
  const local = mem.capxRecipes.installed[0];
  const out = lib.shareable(local);
  assert.ok(!out.id.startsWith('my-'));
  assert.equal(out.hide[0].createdAt, undefined);
  assert.equal(out.hide[0].matches, undefined);
  const v = lib.validateRecipe(out, { checkSelector: lib.looksLikeSelector });
  assert.equal(v.ok, true, JSON.stringify(v));
  // 导入时 my- 前缀被拒绝，防止覆盖别人本机的配方
  assert.equal(lib.validateRecipe({ ...out, id: 'my-x-com' }).ok, false);
});
