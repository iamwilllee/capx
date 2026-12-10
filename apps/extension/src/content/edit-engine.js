// 页面编辑执行器：删 / 改样式 / 替换 / 插入。
// 与 hide.js 的拾取交互分开：这里只负责「按规则改造页面」和「完整还原」。
// 安全网：
//  - 替换前存原始 HTML 快照，任何一条出错只回滚这一条；
//  - SPA 重渲染后自动补应用（与隐藏规则同样的对抗思路）；
//  - 页面持续重置改造时按上限放弃，避免和站点脚本死循环；
//  - 提供一键全撤（setEditsOff）。

import { editsForHost } from '../lib/recipe';
import { queryAllScoped, findByAnchor } from '../lib/selector';

const MARK = 'data-capx-edit';
const STYLE_ID = 'capx-edit-style';
const NODE_ATTR = 'data-capx-edit-node';
/** 单条改造最多被页面重置多少次还继续硬扛，超过就放弃（防止和站点脚本打乒乓） */
const REAPPLY_LIMIT = 40;
/** 一条选择器最多影响多少个元素，防止 AI 给出 `div` 这种把整页干掉 */
const MAX_TARGETS = 200;

const state = {
  host: location.hostname,
  /** editId -> record（见 makeRecord） */
  applied: new Map(),
  /** 整页 CSS：editId -> css 文本 */
  css: new Map(),
  observer: null,
  pending: false,
  off: false,          // 一键关闭所有改造
  hits: 0,             // 当前实际影响的元素数
  lastError: null,
};

// 只排除「我们自己的节点」：插入/替换的包裹层、样式表、界面元素。
// 注意不能把 [${MARK}] 算进来——那只是打在页面元素上的标记，一旦算进去，
// 下一轮同步就把自己刚标记的元素当成自有节点筛掉，样式会被反复剥掉。
function own(el) {
  return !!(el && el.closest && el.closest(`[${NODE_ATTR}], #${STYLE_ID}, [id^="capx-"]`));
}

function targetsOf(edit) {
  if (!edit.selector) return [];
  let els = queryAllScoped(edit.selector, edit.scope || 'light');
  if (!els.length && edit.anchor) els = findByAnchor(edit.anchor, edit.tag || '*');
  return els
    .filter((el) => el !== document.body && el !== document.documentElement && !own(el))
    .slice(0, MAX_TARGETS);
}

/** 把 html 里的 <script> 变成可执行节点（innerHTML 插入的 script 不会运行） */
function activateScripts(root) {
  for (const old of Array.from(root.querySelectorAll('script'))) {
    const s = document.createElement('script');
    for (const a of Array.from(old.attributes)) s.setAttribute(a.name, a.value);
    s.textContent = old.textContent || '';
    old.replaceWith(s);
  }
}

function mkWrap(editId, html) {
  const wrap = document.createElement('div');
  wrap.setAttribute(NODE_ATTR, editId);
  wrap.innerHTML = String(html || '');
  return wrap;
}

function flushCss() {
  const el = document.getElementById(STYLE_ID);
  const text = Array.from(state.css.values()).join('\n');
  if (!text) { if (el) el.remove(); return; }
  let node = el;
  if (!node) {
    node = document.createElement('style');
    node.id = STYLE_ID;
    (document.head || document.documentElement).appendChild(node);
  }
  if (node.textContent !== text) node.textContent = text;
}

// ---------- 各动作的增量同步器 ----------
// record: { id, action, hits, resets, dead, undo() }
// sync* 每次 applyEdits 都会调用：只做「还缺的那部分」，所以可反复调用。

function makeRecord(edit, action) {
  return {
    id: edit.id, action, edit, hits: 0, resets: 0, dead: false,
    guards: [], guarded: new Set(), undo() {},
  };
}

function syncRemove(rec, edit) {
  const items = rec.items;
  for (const el of Array.from(items.keys())) {
    if (!el.isConnected) items.delete(el);
  }
  for (const [el] of items) reassert(rec, el);
  const seen = new Set(Array.from(items.keys()));
  for (const el of targetsOf(edit)) {
    if (seen.has(el)) continue;
    items.set(el, {
      display: el.style.getPropertyValue('display'),
      priority: el.style.getPropertyPriority('display'),
      hadStyle: el.hasAttribute('style'),
    });
    el.style.setProperty('display', 'none', 'important');
    attachStyleGuard(rec, el);
  }
  rec.hits = items.size;
  return rec.hits;
}

function reassert(rec, el) {
  if (rec.dead || !el.isConnected) return;
  if (getComputedStyle(el).display === 'none') return;
  if (bumpResets(rec, rec.edit)) return;
  el.style.setProperty('display', 'none', 'important');
}

/** 站点脚本可能直接改写 style 把元素放回来（防广告拦截的老办法）：盯住 style 属性补隐藏 */
function attachStyleGuard(rec, el) {
  if (rec.guarded.has(el)) return;
  rec.guarded.add(el);
  try {
    const mo = new MutationObserver(() => reassert(rec, el));
    mo.observe(el, { attributes: true, attributeFilter: ['style'] });
    rec.guards.push(mo);
  } catch (_) { /* 观察不了就靠 childList 兜 */ }
}

/** 计一次「被页面顶回来」，超上限就放弃这条改造，避免和站点脚本打乒乓 */
function bumpResets(rec, edit) {
  if (!rec.dead && ++rec.resets > REAPPLY_LIMIT) { giveUp(rec, edit || rec.edit); return true; }
  return rec.dead;
}

function syncStyle(rec, edit) {
  const css = String(edit.css || '');
  if (!css.trim()) return 0;
  if (!edit.selector) {
    state.css.set(rec.id, css);
    flushCss();
    rec.hits = 1;
    return 1;
  }
  const els = targetsOf(edit);
  els.forEach((el, i) => {
    if (el.getAttribute(MARK) !== `${rec.id}:${i}`) el.setAttribute(MARK, `${rec.id}:${i}`);
  });
  // 上一次的标记可能留在已不匹配的元素上：以当前匹配集为准重写
  const keep = new Set(els);
  for (const el of Array.from(document.querySelectorAll(`[${MARK}^="${rec.id}:"]`))) {
    if (!keep.has(el)) el.removeAttribute(MARK);
  }
  const sel = `[${MARK}^="${rec.id}:"]`;
  state.css.set(rec.id, css.includes('&') ? css.replace(/&/g, sel) : `${sel}{${css}}`);
  flushCss();
  rec.hits = els.length;
  return rec.hits;
}

function syncReplace(rec, edit) {
  const items = rec.items;
  // 目标元素本身已被移除：快照没有意义了，忘掉它
  for (const el of Array.from(items.keys())) {
    if (!el.isConnected) items.delete(el);
  }
  for (const el of targetsOf(edit)) {
    let it = items.get(el);
    if (!it) {
      it = { snapshot: el.innerHTML, wrap: null };
      items.set(el, it);
    }
    if (it.wrap && it.wrap.isConnected) continue;
    if (it.wrap && ++rec.resets > REAPPLY_LIMIT) { giveUp(rec, edit); return rec.hits; }
    const wrap = mkWrap(rec.id, edit.html);
    el.innerHTML = '';
    el.append(wrap);
    activateScripts(wrap);
    it.wrap = wrap;
  }
  rec.hits = items.size;
  return rec.hits;
}

function syncInsert(rec, edit) {
  const items = rec.items;
  for (const el of Array.from(items.keys())) {
    if (!el.isConnected) items.delete(el);
  }
  for (const el of targetsOf(edit)) {
    let it = items.get(el);
    if (!it) it = { wrap: null };
    if (it.wrap && it.wrap.isConnected) continue;
    if (it.wrap && ++rec.resets > REAPPLY_LIMIT) { giveUp(rec, edit); return rec.hits; }
    const wrap = mkWrap(rec.id, edit.html);
    const pos = edit.position || 'after';
    if (pos === 'before') el.parentNode?.insertBefore(wrap, el);
    else if (pos === 'after') el.parentNode?.insertBefore(wrap, el.nextSibling);
    else if (pos === 'prepend') el.insertBefore(wrap, el.firstChild);
    else el.appendChild(wrap);
    activateScripts(wrap);
    items.set(el, { ...it, wrap });
  }
  rec.hits = items.size;
  return rec.hits;
}

function giveUp(rec, edit) {
  rec.dead = true;
  rec.hits = 0;
  for (const mo of rec.guards) { try { mo.disconnect(); } catch (_) { /* noop */ } }
  rec.guards = [];
  rec.guarded.clear();
  state.lastError = `页面不断重置「${edit.label}」，已暂停这条改造`;
  try { rec.undo(); } catch (_) { /* 尽力还原 */ }
}

const SYNC = { remove: syncRemove, style: syncStyle, replace: syncReplace, insert: syncInsert };

function buildUndo(edit, rec) {
  const items = rec.items;
  if (edit.action === 'remove') {
    return () => {
      for (const mo of rec.guards) { try { mo.disconnect(); } catch (_) { /* noop */ } }
      rec.guards = [];
      rec.guarded.clear();
      for (const [el, it] of items) {
        if (!el.isConnected) continue;
        if (it.display === '') el.style.removeProperty('display');
        else el.style.setProperty('display', it.display, it.priority || '');
        if (!it.hadStyle && el.getAttribute('style') === '') el.removeAttribute('style');
      }
      items.clear();
    };
  }
  if (edit.action === 'style') {
    return () => {
      document.querySelectorAll(`[${MARK}^="${edit.id}:"]`).forEach((el) => el.removeAttribute(MARK));
      state.css.delete(edit.id);
      flushCss();
    };
  }
  return () => {
    for (const [el, it] of items) {
      if (it.wrap) it.wrap.remove();
      if (edit.action === 'replace' && el.isConnected) el.innerHTML = it.snapshot;
    }
    items.clear();
  };
}

/** 执行一条编辑规则（幂等：已生效的部分不重复做，被页面还原的部分补回来） */
function runEdit(edit) {
  const sync = SYNC[edit.action];
  if (!sync) return null;
  let rec = state.applied.get(edit.id);
  if (!rec || rec.action !== edit.action) {
    if (rec) undoOne(edit.id);
    rec = makeRecord(edit, edit.action);
    rec.items = new Map();
    rec.signature = editSignature(edit);
    rec.undo = buildUndo(edit, rec);
    state.applied.set(edit.id, rec);
  }
  // 规则内容被改过（例如 AI 重新保存）：按新内容重来，也给它一次新的机会
  if (rec.signature !== editSignature(edit)) {
    rec.undo();
    rec.items = new Map();
    rec.edit = edit;
    rec.resets = 0;
    rec.dead = false;
    rec.signature = editSignature(edit);
    rec.undo = buildUndo(edit, rec);
  }
  if (rec.dead) return rec;
  sync(rec, edit);
  return rec;
}

function editSignature(edit) {
  return `${edit.selector || ''}|${edit.css || ''}|${edit.html || ''}|${edit.position || ''}|${edit.scope || ''}`;
}

function undoOne(id) {
  const rec = state.applied.get(id);
  if (!rec) return;
  try { rec.undo(); } catch (_) { /* 还原失败也要摘掉记录 */ }
  state.applied.delete(id);
}

function undoAll() {
  for (const id of Array.from(state.applied.keys())) undoOne(id);
  state.css.clear();
  flushCss();
  document.querySelectorAll(`[${NODE_ATTR}]`).forEach((n) => n.remove());
  document.querySelectorAll(`[${MARK}]`).forEach((n) => n.removeAttribute(MARK));
  state.hits = 0;
}

/** 应用本站全部编辑规则。幂等：新元素补做、被删/禁用的还原。 */
export async function applyEdits() {
  if (state.off) return { applied: 0, error: null };
  let edits;
  try { edits = await editsForHost(state.host); } catch (_) { return { applied: 0, error: null }; }
  const active = edits.filter((e) => e.enabled !== false);
  const ids = new Set(active.map((e) => e.id));

  // 规则被删除或禁用：还原它做过的事
  for (const id of Array.from(state.applied.keys())) {
    if (!ids.has(id)) undoOne(id);
  }

  state.lastError = null;
  let hits = 0;
  for (const edit of active) {
    try {
      const rec = runEdit(edit);
      if (rec) hits += rec.hits;
    } catch (err) {
      // 单条失败不影响其它；记下原因供界面提示
      state.lastError = `${edit.label}：${err?.message || '执行失败'}`;
      undoOne(edit.id);
    }
  }
  state.hits = hits;
  return { applied: hits, error: state.lastError };
}

/** SPA 新增节点后补应用 */
export function watchEdits() {
  stopWatchEdits();
  try {
    state.observer = new MutationObserver((records) => {
      // 新增非自有节点 = 页面渲染了新内容，可能要补改造；
      // 移除任何元素都要当真 —— 被移除的很可能正是我们插入/替换进去的节点（SPA 重渲染把它们冲掉了）。
      const relevant = records.some((m) =>
        Array.from(m.addedNodes).some((n) => n.nodeType === 1 && !own(n)) ||
        Array.from(m.removedNodes).some((n) => n.nodeType === 1));
      if (!relevant || state.pending) return;
      state.pending = true;
      requestAnimationFrame(() => { state.pending = false; void applyEdits(); });
    });
    state.observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) { /* 静默 */ }
}

export function stopWatchEdits() {
  if (state.observer) { state.observer.disconnect(); state.observer = null; }
  state.pending = false;
}

/** 一键关闭 / 恢复所有改造 */
export async function setEditsOff(off) {
  state.off = !!off;
  if (state.off) { undoAll(); stopWatchEdits(); }
  else { await applyEdits(); watchEdits(); }
  return { off: state.off, ...editsStatus() };
}

export function editsStatus() {
  let paused = 0;
  for (const rec of state.applied.values()) if (rec.dead) paused++;
  return { off: state.off, applied: state.hits, rules: state.applied.size, paused, error: state.lastError };
}

/** 预览：临时应用一组尚未保存的编辑，返回 { undo, hits:Map<id,命中数> } */
export function previewEdits(list) {
  const ids = [];
  const hits = new Map();
  for (const edit of list) {
    if (!SYNC[edit.action]) continue;
    try {
      const rec = runEdit(edit);
      if (rec && rec.hits > 0) { ids.push(edit.id); hits.set(edit.id, rec.hits); }
      // 没命中任何元素：不留空记录，让界面标成「没找到」
      else if (rec) { hits.set(edit.id, 0); undoOne(edit.id); }
    } catch (_) { hits.set(edit.id, 0); undoOne(edit.id); }
  }
  return { hits, undo() { ids.forEach(undoOne); } };
}
