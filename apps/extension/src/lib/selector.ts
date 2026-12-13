// 元素选择器工具：给「隐藏元素」功能生成可跨刷新复现的 CSS 选择器，并按作用域查找元素。
// 与截图功能完全独立，只被隐藏内容脚本使用。

export type SelectorScope = 'light' | 'shadow';

export interface ElementSelector {
  selector: string;
  scope: SelectorScope;
  label: string;
}

function cssEscape(s: string): string {
  if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(s);
  return String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c);
}

/** 跨 Shadow DOM 取父节点：shadow 内元素向上走到 host */
function parentOf(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** 人类可读的简短描述，用于规则列表 */
export function describe(el: Element): string {
  let s = el.tagName.toLowerCase();
  if (el.id) s += '#' + el.id;
  else if (typeof el.className === 'string') {
    const cls = el.className.trim().split(/\s+/).slice(0, 2).join('.');
    if (cls) s += '.' + cls;
  }
  return s;
}

/** 判断 class 是否像构建工具生成的动态名（刷新后会变），用于从选择器里剔除 */
function isStableClass(c: string): boolean {
  if (c.length < 3 || c.length > 40) return false;
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(c)) return false;
  // emotion / styled-components / CSS modules / x.com 的 r-xxx
  if (/^css-[a-z0-9]+$/i.test(c)) return false;
  if (/^r-[a-z0-9]{3,}$/i.test(c)) return false;
  if (/^sc-[a-z0-9]+$/i.test(c)) return false;
  if (/^[a-z]{1,3}-[a-z0-9]{5,}$/i.test(c) && /\d/.test(c)) return false;
  if (/\d{3,}/.test(c)) return false;
  if (!/[a-z]{2,}/i.test(c)) return false;
  return true;
}

const ATTR_DIGITS = /\d{5,}/;

function quote(v: string): string {
  return '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

/**
 * 元素自身的稳定属性，按可靠程度排序。React 站点（X、YouTube…）的 class 都是构建生成的，
 * 但 data-testid / aria-label / 站内链接 / name 往往长期不变。
 * 含长串数字的值（帖子 id、计数）会变，跳过。
 */
function stableAttrs(el: Element): string[] {
  const out: string[] = [];
  const add = (name: string, v: string | null, max: number) => {
    if (v && v.length <= max && !ATTR_DIGITS.test(v)) out.push(`[${name}=${quote(v)}]`);
  };
  add('data-testid', el.getAttribute('data-testid'), 60);
  add('data-test-id', el.getAttribute('data-test-id'), 60);
  add('data-qa', el.getAttribute('data-qa'), 60);
  const href = el.tagName === 'A' ? el.getAttribute('href') : null;
  if (href && href.startsWith('/') && !href.startsWith('//')) add('href', href.split('#')[0]!, 80);
  const aria = el.getAttribute('aria-label');
  // 带数字的 aria-label 通常是计数（「27 回复」），会变
  if (aria && !/\d/.test(aria)) add('aria-label', aria, 40);
  add('name', el.getAttribute('name'), 40);
  return out;
}

function matchesOnly(root: ParentNode, sel: string, el: Element): boolean {
  try {
    const found = root.querySelectorAll(sel);
    return found.length === 1 && found[0] === el;
  } catch {
    return false;
  }
}

/**
 * 没有自身稳定属性的区块（比如侧栏里的一张卡片），用「包含某个独有的 data-testid」来定位：
 * 兄弟区块里都没有这个 testid，就不怕兄弟增删导致 nth-of-type 错位。
 */
function hasQualifier(el: Element): string | null {
  const parent = el.parentElement;
  if (!parent) return null;
  const nodes = el.querySelectorAll('[data-testid]');
  const limit = Math.min(nodes.length, 200);
  for (let i = 0; i < limit; i++) {
    const v = nodes[i]!.getAttribute('data-testid');
    if (!v || v.length > 60 || ATTR_DIGITS.test(v)) continue;
    const q = `[data-testid=${quote(v)}]`;
    const elsewhere = Array.from(parent.children).some((sib) => sib !== el && (sib.matches(q) || sib.querySelector(q)));
    if (!elsewhere) return `:has(${q})`;
  }
  return null;
}

/**
 * 生成选择器：优先稳定属性（data-testid / aria-label / 站内链接）→ 唯一 id →
 * 「包含独有 testid 的区块」→ 短 class 链 + nth-of-type；
 * 遇到 ShadowRoot 时以 shadow 内为作用域（host 不写进选择器）。
 */
export function buildRuleSelector(el: Element): ElementSelector {
  const parts: string[] = [];
  let cur: Element | null = el;
  let scope: SelectorScope = 'light';

  while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
    const root = cur.getRootNode();
    const scopeRoot = root instanceof Document || root instanceof ShadowRoot ? root : null;
    if (root instanceof ShadowRoot) scope = 'shadow';
    const curTag = cur.tagName;
    const tagLower = curTag.toLowerCase();

    // 1) 自身稳定属性：加上已有的后代路径后能唯一命中，就到此为止
    const attrs = scopeRoot ? stableAttrs(cur) : [];
    let settled = false;
    for (const a of attrs) {
      const cand = tagLower + a;
      if (matchesOnly(scopeRoot!, [cand, ...parts].join(' > '), el)) {
        parts.unshift(cand);
        settled = true;
        break;
      }
    }
    if (settled) break;

    const id = cur.id;
    if (id && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(id) && scopeRoot) {
      try {
        const found = scopeRoot.querySelectorAll('#' + cssEscape(id));
        if (found.length === 1 && found[0] === cur) {
          parts.unshift('#' + cssEscape(id));
          break;
        }
      } catch (_) { /* 非法 id 走普通路径 */ }
    }

    let part = tagLower;
    const classes = Array.from(cur.classList || []).filter(isStableClass).slice(0, 3);
    if (classes.length) part += classes.map((c) => '.' + cssEscape(c)).join('');
    // 稳定属性虽然不唯一，也比位置可靠，先写上
    if (attrs.length) part += attrs[0];

    const parent = cur.parentElement;
    if (parent) {
      const same = Array.from(parent.children).filter((c) => c.tagName === curTag && (!attrs.length || c.matches(part)));
      if (same.length > 1) {
        // 2) 兄弟里有同类：先试「包含独有 testid」，不行才用位置
        const qual = attrs.length ? null : hasQualifier(cur);
        part += qual ?? `:nth-of-type(${Array.from(parent.children).filter((c) => c.tagName === curTag).indexOf(cur) + 1})`;
      }
    }
    parts.unshift(part);

    if (root instanceof ShadowRoot) break;
    cur = parentOf(cur);
  }

  return {
    selector: parts.join(' > ') || el.tagName.toLowerCase(),
    scope,
    label: describe(el),
  };
}

/** 规范化元素文本，作为选择器失效时的兜底锚点 */
export function makeAnchor(el: Element): string {
  const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
  return t.slice(0, 40);
}

/** 整个应用的挂载点不能作为隐藏或替换目标。 */
export function isPageRoot(el: Element): boolean {
  return el === document.documentElement || el === document.body ||
    el.matches('#react-root, #__next, #__nuxt, body > #root, body > #app, body > [data-reactroot]');
}

/** 只允许同标签、全文相等、唯一的叶节点。祖先的 textContent 也含有子节点文字。 */
export function findByAnchor(anchor: string, tagName: string): Element[] {
  if (!anchor || !/^[a-z][a-z0-9-]*$/i.test(tagName)) return [];
  let hit: Element | undefined;
  for (const el of document.getElementsByTagName(tagName)) {
    if (el.childElementCount || isPageRoot(el) || !document.body?.contains(el)) continue;
    if ((el.textContent || '').replace(/\s+/g, ' ').trim() !== anchor) continue;
    if (hit) return [];
    hit = el;
  }
  return hit ? [hit] : [];
}

/** light 只查 document；shadow 查所有开放 shadowRoot（含嵌套） */
export function queryAllScoped(selector: string, scope: SelectorScope): Element[] {
  if (scope === 'shadow') {
    const out: Element[] = [];
    const walk = (root: Document | ShadowRoot) => {
      let hosts: Element[] = [];
      try { hosts = Array.from(root.querySelectorAll('*')); } catch (_) {}
      for (const host of hosts) {
        if (!host.shadowRoot) continue;
        try { out.push(...Array.from(host.shadowRoot.querySelectorAll(selector))); } catch (_) {}
        walk(host.shadowRoot);
      }
    };
    walk(document);
    return out;
  }
  try { return Array.from(document.querySelectorAll(selector)); } catch (_) { return []; }
}
