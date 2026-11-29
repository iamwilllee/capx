// 配方校验的安全边界测试。运行：pnpm --filter @capx/recipe-core test （Node ≥ 22.6 可直接加载 .ts）
// 选择器是否合法由浏览器的 querySelector 决定，这里用桩：含 "!!" 视为非法。
import assert from 'node:assert/strict';

globalThis.document = {
  createDocumentFragment: () => ({
    querySelector(sel) { if (sel.includes('!!')) throw new SyntaxError('bad selector'); return null; },
  }),
};

const { validateRecipe, BUILTIN_RECIPES, parseAuthorKey, looksLikeSelector, localRecipeId } = await import('../src/index.ts');

const base = { schema: 1, id: 'demo', name: 'Demo', hosts: ['example.com'], item: '.feed > li' };
const ok = (r) => assert.equal(validateRecipe(r).ok, true, JSON.stringify(validateRecipe(r)));
const bad = (r, why) => assert.equal(validateRecipe(r).ok, false, why);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('PASS', name); };

t('内置配方自身必须通过校验', () => { for (const r of BUILTIN_RECIPES) ok(r); });
t('最小配方通过', () => ok(base));
t('拒绝非对象 / 错误 schema', () => { bad(null); bad('x'); bad({ ...base, schema: 2 }); });
t('拒绝非法 id', () => { for (const id of ['Demo', 'a b', '', '../x', 'a'.repeat(41)]) bad({ ...base, id }, id); });
t('拒绝通配 / 非法域名', () => {
  for (const h of ['*', '*.com', 'localhost', 'a.b/c', 'http://x.com', 'x.com:8080', '-a.com']) bad({ ...base, hosts: [h] }, h);
  bad({ ...base, hosts: [] }); bad({ ...base, hosts: Array(6).fill('a.com') });
});
t('拒绝非法 / 超长选择器', () => { bad({ ...base, item: 'a!!b' }); bad({ ...base, item: 'a'.repeat(301) }); bad({ ...base, item: 5 }); });
t('拒绝不安全的主页正则', () => {
  for (const path of ['^(a+)+$', '^(a*)*$', '^(?=a)', '^(?<!a)', 'a'.repeat(101), '[', '']) bad({ ...base, profile: { path } }, path);
  ok({ ...base, profile: { path: '^/([A-Za-z0-9_]{1,15})/?$' } });
});
t('拒绝非法 authorRef / focusPaths / adLabels', () => {
  bad({ ...base, authorRef: { selector: 'a', from: 'js' } });
  bad({ ...base, focusPaths: ['home'] }); bad({ ...base, focusPaths: ['/a b'] });
  bad({ ...base, adLabels: ['x'.repeat(21)] }); bad({ ...base, adLabels: [1] });
});
t('只保留已知字段，丢弃脚本 / 未知字段', () => {
  const v = validateRecipe({ ...base, script: 'alert(1)', html: '<img onerror=x>', __proto__: { x: 1 }, constructor: 'x' });
  assert.equal(v.ok, true);
  assert.deepEqual(Object.keys(v.recipe).sort(), ['hosts', 'id', 'item', 'name', 'schema']);
});
t('parseAuthorKey', () => {
  assert.equal(parseAuthorKey('@Alice'), 'alice');
  assert.equal(parseAuthorKey('https://x.com/Bob?s=1'), 'bob');
  assert.equal(parseAuthorKey('a b'), null);
  assert.equal(parseAuthorKey('<script>'), null);
});
t('无 DOM 环境（Worker）用语法检查兜底', () => {
  assert.equal(looksLikeSelector('.a > li[data-x="1"]:not(.b)'), true);
  for (const bad of ['a{color:red}', 'a;b', '[a', 'a)', 'a\u0000b']) assert.equal(looksLikeSelector(bad), false, bad);
  const noDom = (sel) => looksLikeSelector(sel);
  assert.equal(validateRecipe({ ...base, item: 'a{x}' }, { checkSelector: noDom }).ok, false);
  assert.equal(validateRecipe(base, { checkSelector: noDom }).ok, true);
});
t('hide 规则：合法的保留、非法的拒绝；只有 hide 也是合法配方', () => {
  const h = { id: 'r_1', selector: 'a[href="/i/chat"]', scope: 'light', label: 'a 聊天', tag: 'A', anchor: '聊天', junk: 1 };
  const v = validateRecipe({ schema: 1, id: 'only-hide', name: 'x', hosts: ['x.com'], hide: [h] });
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(v.recipe.hide, [{ id: 'r_1', selector: 'a[href="/i/chat"]', scope: 'light', label: 'a 聊天', tag: 'a', anchor: '聊天' }]);
  bad({ ...base, hide: [{ ...h, scope: 'page' }] });
  bad({ ...base, hide: [{ ...h, selector: 'a!!b' }] });
  bad({ ...base, hide: [h, h] });
  bad({ ...base, hide: Array.from({ length: 201 }, (_, i) => ({ ...h, id: 'r' + i })) });
  bad({ schema: 1, id: 'empty', name: 'x', hosts: ['x.com'] }, '没有任何能力');
});
t('my- 前缀保留给本机；localRecipeId', () => {
  bad({ ...base, id: 'my-x-com' });
  assert.equal(localRecipeId('www.Example.com'), 'my-www-example-com');
  assert.equal(localRecipeId('127.0.0.1'), 'my-127-0-0-1');
  assert.ok(localRecipeId('a'.repeat(80) + '.com').length <= 40);
});
t('换肤：skin / theme 校验；css 与 image 一律丢弃', () => {
  const v = validateRecipe({ ...base, css: 'body{background:url(https://evil/?x)}',
    theme: { enabled: true, bg: '#0B1220', surfaceAlpha: 0.7, blur: 12, font: '"PingFang SC", sans-serif', width: 800, mode: 'dark', image: 'data:x' },
    skin: { probes: { bg: [{ selector: 'body', prop: 'background-color' }] }, accent: ['29, 155, 240'], solid: ['[role="menu"]'], nativeMode: { cookie: 'night_mode', options: { dark: '2' } } } });
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.recipe.css, undefined);
  assert.equal(v.recipe.theme.image, undefined);
  assert.equal(v.recipe.theme.bg, '#0b1220');
  assert.deepEqual(v.recipe.skin.accent, ['29,155,240']);
  for (const theme of [{ enabled: true, bg: 'red' }, { enabled: true, blur: 99 }, { enabled: true, width: 100 }, { enabled: true, font: 'x;}body{' }, { enabled: true, mode: 'night' }])
    bad({ ...base, theme }, JSON.stringify(theme));
  bad({ ...base, skin: { probes: { bg: [{ selector: 'body', prop: 'background-image' }] } } });
  bad({ ...base, skin: { nativeMode: { cookie: 'a=b; path', options: {} } } });
  // 只有 theme 也是合法配方（可分享的「配色方案」）
  assert.equal(validateRecipe({ schema: 1, id: 'deep-sea', name: '深海', hosts: ['x.com'], theme: { enabled: true, bg: '#000000' } }).ok, true);
});
console.log(`\n${n} 组全部通过`);
