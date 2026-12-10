// 统一编辑模型（删 / 改 / 替 / 插）的校验边界。
// 运行：pnpm --filter @capx/recipe-core test
// edits 允许携带任意 HTML/CSS/JS，所以只能本机创建——外部配方带的必须被丢弃。
import assert from 'node:assert/strict';

globalThis.document = {
  createDocumentFragment: () => ({
    querySelector(sel) { if (sel.includes('!!')) throw new SyntaxError('bad selector'); return null; },
  }),
};

const { validateEdit, hideToEdit, validateRecipe, BUILTIN_RECIPES, MAX_EDITS } = await import('../src/index.ts');

const base = { schema: 1, id: 'demo', name: 'Demo', hosts: ['example.com'], item: '.feed > li' };
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('PASS', name); };
const ok = (e) => {
  const v = validateEdit(e);
  assert.equal(v.ok, true, JSON.stringify(v));
  return v.edit;
};
const bad = (e, why) => assert.equal(validateEdit(e).ok, false, why + ' :: ' + JSON.stringify(e));

t('四种动作各自要求的内容', () => {
  assert.equal(ok({ id: 'e1', action: 'remove', selector: 'div.ad', label: '广告' }).action, 'remove');
  assert.equal(ok({ id: 'e2', action: 'style', selector: 'nav', label: '导航', css: 'color:red' }).css, 'color:red');
  assert.equal(ok({ id: 'e3', action: 'replace', selector: '#right', label: '时钟', html: '<div/>' }).html, '<div/>');
  assert.equal(ok({ id: 'e4', action: 'insert', selector: '#right', label: '便签', html: '<div/>' }).position, 'after');
  bad({ id: 'e5', action: 'remove', label: '没有目标' }, 'remove 必须有选择器');
  bad({ id: 'e6', action: 'replace', selector: 'a', label: '没有内容' }, 'replace 缺 html');
  bad({ id: 'e7', action: 'style', selector: 'a', label: '空样式' }, 'style 缺 css');
  bad({ id: 'e8', action: 'rename', selector: 'a', label: 'x' }, '未知动作');
});

t('只有整页 style 可以不带选择器', () => {
  assert.equal(ok({ id: 'e9', action: 'style', label: '整页暗色', css: 'html{filter:invert(1)}' }).selector, undefined);
  bad({ id: 'e10', action: 'insert', label: '往哪插', html: '<i/>' }, '非 style 不能省略目标');
});

t('选择器非法、id 非法、label 缺失都要拒绝', () => {
  bad({ id: 'e11', action: 'remove', selector: 'a!!b', label: 'x' }, '非法选择器');
  bad({ id: 'bad id!', action: 'remove', selector: 'a', label: 'x' }, '非法 id');
  bad({ id: 'e12', action: 'remove', selector: 'a' }, '缺 label');
  bad({ id: 'e13', action: 'remove', selector: 'a', label: 'x', scope: 'page' }, '非法 scope');
});

t('代码长度有上限，超了直接拒（防把 storage 撑爆）', () => {
  bad({ id: 'e14', action: 'style', label: 'x', css: 'a{b:' + 'c'.repeat(20000) + '}' }, 'css 过长');
  bad({ id: 'e15', action: 'insert', selector: 'a', label: 'x', html: '<b>' + 'i'.repeat(20000) + '</b>' }, 'html 过长');
});

t('可选字段按类型收窄，脏数据不入库', () => {
  const e = ok({
    id: 'e16', action: 'remove', selector: 'a', label: '链接',
    reason: '广告', tag: 'A', anchor: '推广位', matches: 3.7, createdAt: 5, origin: 'ai', enabled: false,
  });
  assert.equal(e.tag, 'a', 'tag 统一小写');
  assert.equal(e.matches, 3, 'matches 取整');
  assert.equal(e.origin, 'ai');
  assert.equal(e.enabled, false);
  const dirty = ok({ id: 'e17', action: 'remove', selector: 'a', label: 'x', origin: 'alien', tag: '<script>', matches: -4, createdAt: NaN });
  assert.equal(dirty.origin, undefined);
  assert.equal(dirty.tag, undefined);
  assert.equal(dirty.matches, 0, '负数夹到 0');
  assert.equal(dirty.createdAt, undefined);
});

t('label / reason / anchor 超长要截断而不是拒绝', () => {
  const e = ok({ id: 'e18', action: 'remove', selector: 'a', label: '长'.repeat(200), reason: 'x'.repeat(300), anchor: 'y'.repeat(200) });
  assert.ok(e.label.length <= 80 && e.reason.length <= 80 && e.anchor.length <= 60);
});

t('html 里的脚本原样保留（用户自己拾取/AI 生成的代码要能跑）', () => {
  const html = '<div id=clk><script>setInterval(()=>{},1000)</scr' + 'ipt></div>';
  assert.equal(ok({ id: 'e19', action: 'replace', selector: 'main', label: '时钟', html }).html, html);
});

t('hideToEdit：旧隐藏规则映射成 remove 动作，字段不丢', () => {
  const e = hideToEdit({ id: 'r1', selector: 'div.ad', scope: 'shadow', label: 'a 广告', tag: 'div', anchor: '广告', enabled: false, createdAt: 9, matches: 2 });
  assert.deepEqual(e, {
    id: 'r1', action: 'remove', selector: 'div.ad', scope: 'shadow', label: 'a 广告',
    tag: 'div', anchor: '广告', enabled: false, createdAt: 9, matches: 2, origin: 'manual',
  });
});

t('外部配方带的 edits 一律丢弃（可含任意代码，只允许本机创建）', () => {
  const v = validateRecipe({ ...base, edits: [{ id: 'x1', action: 'replace', selector: 'body', label: '劫持', html: '<script>steal()</script>' }] });
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.recipe.edits, undefined, '导入的 edits 必须被剥掉');
});

t('MAX_EDITS 是正数且给存储留了余地', () => {
  assert.ok(Number.isInteger(MAX_EDITS) && MAX_EDITS > 0 && MAX_EDITS <= 200);
});

console.log(`\n${n} 组全部通过`);
