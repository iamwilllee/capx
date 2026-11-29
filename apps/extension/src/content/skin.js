// Capx 换肤：在运行时读出站点当前主题的实际颜色，再把它们替换成你选的颜色。
// 不依赖会变的 class 名，也不把站点颜色写死：浅色 / 深色主题、站点改版后都能自适应。
//
// 做法：
// 1) 取色：按配方 skin.probes 读出「背景 / 正文 / 次要文字 / 边框 / 主题色」的实际颜色。
// 2) 改写：扫描页面样式表的规则和元素行内样式，凡是用到这些颜色的，生成 !important 覆盖。
//    背景色按「最外层」与「嵌套」区分：最外层的背景块（主栏、侧栏卡片）变成「卡片」，
//    可半透明 + 毛玻璃；嵌套的同色背景变透明，避免半透明层层叠加越来越暗。
// 3) 字体、内容宽度、自定义 CSS 依次追加。全部写在一个 <style> 里，关闭时整体移除，完全还原。

const STYLE_ID = 'capx-skin-style';
const SURFACE = 'data-capx-surface';
const RGB_RE = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)/;
const COLOR_PROPS = ['background-color', 'color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-color', 'fill', 'stroke'];

function parseColor(v) {
  const m = RGB_RE.exec(v || '');
  if (!m) return null;
  return { key: `${+m[1]},${+m[2]},${+m[3]}`, a: m[4] === undefined ? 1 : Math.max(0, Math.min(1, +m[4])) };
}

/** #rrggbb → [r,g,b] */
function hexRgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(rgb, a) {
  return a >= 1 ? `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})` : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${+a.toFixed(3)})`;
}

/** 字体名白名单：字母、数字、空格、中日韩文字、连字符、引号和逗号 */
function safeFont(f) {
  return typeof f === 'string' && /^[\w\s,'"\-\u3040-\u30ff\u3400-\u9fff]{1,120}$/.test(f) ? f : null;
}

function cssEscapeAttr(v) {
  return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** 按配方的取色点读出当前主题各角色的颜色（每个角色可能有多个颜色） */
export function probePalette(skin) {
  const out = { bg: new Set(), text: new Set(), muted: new Set(), border: new Set(), accent: new Set() };
  for (const [role, list] of Object.entries(skin.probes || {})) {
    if (!out[role]) continue;
    for (const p of list) {
      let el = null;
      try { el = document.querySelector(p.selector); } catch { el = null; }
      if (!el) continue;
      const c = parseColor(getComputedStyle(el).getPropertyValue(p.prop));
      if (c && c.a > 0) out[role].add(c.key);
    }
  }
  for (const k of skin.accent || []) out.accent.add(k.replace(/\s/g, ''));
  // 同一个颜色只归一个角色（优先级：背景 > 正文 > 次要 > 主题色 > 边框）
  const taken = new Set();
  for (const role of ['bg', 'text', 'muted', 'accent', 'border']) {
    for (const k of [...out[role]]) { if (taken.has(k)) out[role].delete(k); else taken.add(k); }
  }
  return out;
}

function paletteSignature(p) {
  return Object.entries(p).map(([k, s]) => k + ':' + [...s].sort().join('|')).join(';');
}

/**
 * 根据「属性 + 原色角色」决定替换成什么。返回 null 表示不改。
 * 背景色里的「正文色」通常是反色按钮（浅色主题的黑色「发帖」按钮），换成你的正文色；
 * 文字里的「背景色」是反色按钮上的字，换成你的卡片色（缺省用背景色）。这样对比关系保持不变。
 */
function targetFor(prop, role, alpha, t) {
  const pick = (hex) => { const rgb = hexRgb(hex); return rgb ? rgba(rgb, alpha) : null; };
  if (prop === 'background-color') {
    if (role === 'bg') return alpha >= 1 ? 'transparent' : pick(t.surface || t.bg);
    if (role === 'text') return pick(t.text);
    if (role === 'accent') return pick(t.accent);
    return null;
  }
  if (prop === 'color' || prop === 'fill' || prop === 'stroke') {
    if (role === 'text') return pick(t.text);
    if (role === 'muted') return pick(t.muted || t.text);
    if (role === 'accent') return pick(t.accent);
    // 反色按钮上的字：原本是页面底色。卡片铺在内容下面，所以跟卡片色走（没设卡片色才用背景色）
    if (role === 'bg') return pick(t.surface || t.bg);
    return null;
  }
  // 边框
  if (role === 'border') return pick(t.border);
  if (role === 'accent') return pick(t.accent);
  return null;
}

function roleOf(palette, key) {
  for (const [role, set] of Object.entries(palette)) if (set.has(key)) return role;
  return null;
}

export function createSkin() {
  let styleEl = null;
  let lastSig = '';
  let surfaceSelector = '';
  let active = null; // { skin, theme }
  let palette = null;
  let paletteKey = '';
  let paletteAt = 0;
  /** 内容栏原本的宽度（px），在停用我们样式的状态下量出 */
  let contentW0 = 0;

  /**
   * 取色必须读站点「原本」的颜色：先临时停用我们的样式再读，读完立即恢复。
   * 同步完成，中间不会绘制，不会闪烁。只在样式规则数 / 路径变化时重取，且最多每 5 秒一次。
   */
  function currentPalette(skin, rules) {
    const key = rules + '|' + location.pathname + '|' + JSON.stringify(skin.probes || {});
    if (palette && key === paletteKey) return palette;
    if (palette && Date.now() - paletteAt < 5000 && paletteKey.split('|')[2] === key.split('|')[2]) return palette;
    const wasDisabled = styleEl ? styleEl.disabled : true;
    if (styleEl) styleEl.disabled = true;
    const marked = Array.from(document.querySelectorAll(`[${SURFACE}]`));
    const marks = marked.map((n) => n.getAttribute(SURFACE));
    marked.forEach((n) => n.removeAttribute(SURFACE));
    try {
      const next = probePalette(skin);
      if (skin.content) {
        let el = null;
        try { el = document.querySelector(skin.content); } catch { el = null; }
        if (el) {
          const mw = parseFloat(getComputedStyle(el).maxWidth);
          contentW0 = Number.isFinite(mw) && mw > 0 ? Math.round(mw) : Math.round(el.getBoundingClientRect().width);
        }
      }
      // 取色点暂时不存在（比如推文还没加载）时，沿用上次的结果
      if (palette) for (const role of Object.keys(next)) if (!next[role].size) next[role] = palette[role];
      palette = next;
    } finally {
      marked.forEach((n, i) => n.setAttribute(SURFACE, marks[i]));
      if (styleEl) styleEl.disabled = wasDisabled;
    }
    paletteKey = key;
    paletteAt = Date.now();
    return palette;
  }

  function ruleCount() {
    let n = 0;
    for (const sh of document.styleSheets) {
      if (sh.ownerNode && sh.ownerNode.id === STYLE_ID) continue;
      try { n += sh.cssRules.length; } catch { /* 跨域样式表读不到，跳过 */ }
    }
    return n;
  }

  /** 生成颜色覆盖规则；同时记下哪些选择器代表「不透明的背景块」，供最外层标记使用 */
  function colorCss(palette, t, widthCtx) {
    const out = [];
    const bgSelectors = [];
    const W0 = widthCtx ? widthCtx.w0 + 'px' : '';
    for (const sh of document.styleSheets) {
      if (sh.ownerNode && sh.ownerNode.id === STYLE_ID) continue;
      let rules;
      try { rules = sh.cssRules; } catch { continue; }
      for (const rule of rules) {
        if (!(rule instanceof CSSStyleRule) || !rule.selectorText) continue;
        // 伪类（:hover 等）也改写，保持交互态与主题一致
        const decls = [];
        for (const prop of COLOR_PROPS) {
          const c = parseColor(rule.style.getPropertyValue(prop));
          if (!c || c.a === 0) continue;
          const role = roleOf(palette, c.key);
          if (!role) continue;
          const v = targetFor(prop, role, c.a, t);
          if (v) decls.push(`${prop}: ${v} !important`);
          if (prop === 'background-color' && role === 'bg' && c.a >= 1 && !/:/.test(rule.selectorText)) bgSelectors.push(rule.selectorText);
        }
        if (decls.length) out.push(`${rule.selectorText} { ${decls.join('; ')} }`);
        // 调宽：内容栏里凡是写死成原宽度的规则都解除（站点常在内层再限制一次宽度）
        if (W0) {
          const wd = [];
          if (rule.style.getPropertyValue('max-width') === W0) wd.push('max-width: none !important');
          if (rule.style.getPropertyValue('width') === W0) wd.push('width: auto !important');
          if (rule.style.getPropertyValue('min-width') === W0) wd.push('min-width: 0 !important');
          if (wd.length) out.push(`${widthCtx.content} :is(${rule.selectorText}) { ${wd.join('; ')} }`);
        }
      }
    }
    // 行内样式（站点用 JS 写在 style 属性上的颜色）：用属性选择器覆盖
    for (const [role, set] of Object.entries(palette)) {
      for (const key of set) {
        const [r, g, b] = key.split(',');
        const v = `rgb(${r}, ${g}, ${b})`;
        const bgT = targetFor('background-color', role, 1, t);
        if (bgT) {
          // body / html 的背景由下面的 baseCss 单独接管，这里排除
          const sel = `:not(html):not(body)[style*="background-color: ${v}"]`;
          out.push(`${sel} { background-color: ${bgT} !important }`);
          if (role === 'bg') bgSelectors.push(sel);
        }
        const fgT = targetFor('color', role, 1, t);
        if (fgT) out.push(`[style^="color: ${v}"], [style*="; color: ${v}"] { color: ${fgT} !important }`);
        const bdT = targetFor('border-color', role, 1, t);
        if (bdT) out.push(`[style*="border-color: ${v}"], [style*="border-bottom-color: ${v}"], [style*="border-top-color: ${v}"] { border-color: ${bdT} !important }`);
      }
    }
    return { css: out.join('\n'), bgSelectors };
  }

  function baseCss(skin, t) {
    const out = [];
    const bgRgb = hexRgb(t.bg);
    const textRgb = hexRgb(t.text);
    const bodyBg = t.image
      ? `background: ${bgRgb ? rgba(bgRgb, 1) : 'transparent'} url("${cssEscapeAttr(t.image)}") center / cover fixed no-repeat !important`
      : bgRgb ? `background: ${rgba(bgRgb, 1)} !important` : '';
    // :not(#…) 抬高优先级，压过站点写在 body 上的行内背景与样式表规则
    if (bodyBg) out.push(`html:not(#capx-none), body:not(#capx-none) { ${bodyBg} }`);
    if (textRgb) out.push(`body:not(#capx-none) { color: ${rgba(textRgb, 1)} !important }`);
    // 最外层背景块 = 卡片：用卡片色（缺省时用背景色），可半透明 + 毛玻璃；弹层永远不透明，保证可读
    const surf = hexRgb(t.surface || t.bg);
    if (surf) {
      const alpha = typeof t.surfaceAlpha === 'number' ? Math.max(0.2, Math.min(1, t.surfaceAlpha)) : 1;
      const blur = typeof t.blur === 'number' ? Math.max(0, Math.min(40, t.blur)) : 0;
      // Capx 自己插入的名单卡片（.capx-r-widget）也按卡片处理
      out.push(`[${SURFACE}][${SURFACE}], .capx-r-widget.capx-r-widget { background-color: ${rgba(surf, alpha)} !important;${blur && alpha < 1 ? ` backdrop-filter: blur(${blur}px) saturate(1.2) !important; -webkit-backdrop-filter: blur(${blur}px) saturate(1.2) !important;` : ''} }`);
      const bd = hexRgb(t.border);
      if (bd) out.push(`.capx-r-widget.capx-r-widget, .capx-r-widget .capx-r-input { border-color: ${rgba(bd, 1)} !important }`);
      out.push(`[${SURFACE}="solid"][${SURFACE}="solid"] { background-color: ${rgba(surf, 1)} !important; backdrop-filter: none !important }`);
    }
    const font = safeFont(t.font);
    if (font) out.push(`body, body *:not(svg):not(path):not(g) { font-family: ${font} !important }`);
    if (typeof t.width === 'number' && skin.content) {
      const w = Math.round(Math.max(480, Math.min(1200, t.width)));
      for (const sel of [].concat(skin.content)) out.push(`${sel} { width: ${w}px !important; max-width: ${w}px !important }`);
      for (const sel of skin.contentParents || []) out.push(`${sel} { width: auto !important; max-width: none !important }`);
    }
    return out.join('\n');
  }

  /** 标记最外层的不透明背景块；嵌套的同色背景已经被规则改成透明 */
  function markSurfaces(skin) {
    const prev = document.querySelectorAll(`[${SURFACE}]`);
    // 站点背景块 + 配方声明的「没有背景但有文字」的区域
    const sel = [surfaceSelector, ...(skin.surfaces || [])].filter(Boolean).join(', ');
    if (!sel) { prev.forEach((n) => n.removeAttribute(SURFACE)); return; }
    let found = [];
    try { found = Array.from(document.querySelectorAll(sel)); } catch { found = []; }
    const set = new Set(found.filter((n) => n !== document.body && n !== document.documentElement));
    const solidSel = (skin.solid || []).join(', ');
    const keep = new Set();
    for (const n of set) {
      // Capx 自己的界面（瀑布流、名单卡片）不参与站点的卡片标记
      if (n.closest('#capx-masonry, .capx-r-widget')) continue;
      let p = n.parentElement;
      let nested = false;
      while (p && p !== document.body) { if (set.has(p)) { nested = true; break; } p = p.parentElement; }
      if (nested) continue;
      keep.add(n);
      let solid = false;
      if (solidSel) { try { solid = !!n.closest(solidSel); } catch { solid = false; } }
      const want = solid ? 'solid' : '';
      if (n.getAttribute(SURFACE) !== want) n.setAttribute(SURFACE, want);
    }
    prev.forEach((n) => { if (!keep.has(n)) n.removeAttribute(SURFACE); });
  }

  function apply(skin, theme) {
    if (!theme || !theme.enabled) { remove(); return; }
    active = { skin, theme };
    const rules = ruleCount();
    const palette = currentPalette(skin, rules);
    const sig = paletteSignature(palette) + '#' + rules + '#' + contentW0 + '#' + JSON.stringify(theme);
    if (sig !== lastSig) {
      lastSig = sig;
      const widthCtx = typeof theme.width === 'number' && skin.content && contentW0 ? { content: skin.content, w0: contentW0 } : null;
      const empty = { bg: new Set(), text: new Set(), muted: new Set(), border: new Set(), accent: new Set() };
      const colors = colorCss(theme.recolor === false ? empty : palette, theme, widthCtx);
      surfaceSelector = [...new Set(colors.bgSelectors)].join(', ');
      if (!styleEl || !styleEl.isConnected) {
        styleEl = document.createElement('style');
        styleEl.id = STYLE_ID;
        (document.head || document.documentElement).appendChild(styleEl);
      }
      styleEl.textContent = [colors.css, baseCss(skin, theme), typeof theme.css === 'string' ? theme.css : ''].join('\n');
    } else if (styleEl && styleEl.parentNode && styleEl !== styleEl.parentNode.lastElementChild) {
      // 站点追加了新的 <style>：把我们的移到最后，保证覆盖顺序
      styleEl.parentNode.appendChild(styleEl);
    }
    markSurfaces(skin);
  }

  function remove() {
    active = null;
    lastSig = '';
    palette = null;
    paletteKey = '';
    contentW0 = 0;
    surfaceSelector = '';
    if (styleEl) { styleEl.remove(); styleEl = null; }
    document.querySelectorAll(`[${SURFACE}]`).forEach((n) => n.removeAttribute(SURFACE));
  }

  return { apply, remove, get active() { return active; } };
}
