// Capx 站点配方引擎：按声明式配方（src/lib/recipe.ts）改造页面。
// 能力：隐藏推广条目 / 在页面插入「名单」卡片 / 专注模式（信息流只留名单内作者）。
// 原则：只读已渲染的 DOM，不请求页面的任何接口；隐藏只加一个属性，可随时还原；
// 页面是 SPA 时用 MutationObserver 反复校准，每次校准都幂等。

import { RECIPES_KEY, loadStore, saveStore, recipesForHost, stateOf, localRecipeId, skinImageKey } from '../lib/recipe';
import { createSkin } from './skin.js';
import { createMasonry } from './masonry.js';

(() => {
  if (window.__capxRecipeEngine) return;
  window.__capxRecipeEngine = true;

  const HIDE_ATTR = 'data-capx-r-hide';
  const KEY_RE = /^[\w.\-]{1,40}$/;

  /** @type {{recipe:any, st:any, widget:Element|null, sig:string, focusHidden:number, adLower:Set<string>|null, profileRe:RegExp|null}[]} */
  let active = [];
  let observer = null;
  let timer = null;
  let scheduled = false;
  let store = null;
  const skinApi = createSkin();
  // 瀑布流（实验）：目前只给内置 X 配方用
  const masonry = createMasonry();
  /** 换肤上下文：{ skin（站点知识，可能为空对象）, theme（含 css / image） }；没有启用换肤时为 null */
  let skinCtx = null;
  let lastSkinAt = 0;
  let imageCache = { key: '', url: '' };

  // ---------- DOM 小工具 ----------
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v != null) el.setAttribute(k, v);
    }
    for (const c of children) {
      if (c == null) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  function q(root, sel) {
    try { return root.querySelector(sel); } catch { return null; }
  }
  function qa(root, sel) {
    try { return root.querySelectorAll(sel); } catch { return []; }
  }

  // ---------- 配方解析 ----------
  function authorKeyOf(item, ref) {
    if (!ref) return null;
    for (const el of qa(item, ref.selector)) {
      let key = '';
      if (ref.from === 'href-path') {
        const href = (el.getAttribute('href') || '').split(/[?#]/)[0];
        key = href.split('/').filter(Boolean)[0] || '';
      } else {
        key = (el.textContent || '').trim().replace(/^@/, '');
      }
      if (KEY_RE.test(key)) return key.toLowerCase();
    }
    return null;
  }

  function itemMeta(inst, root) {
    const r = inst.recipe;
    const nameEl = r.nameSel ? q(root, r.nameSel) : null;
    const img = r.avatarSel ? q(root, r.avatarSel) : null;
    return {
      name: nameEl ? (nameEl.textContent || '').trim().slice(0, 60) : '',
      avatar: img && /^https:\/\//.test(img.src) ? img.src : '',
    };
  }

  function isAd(inst, item, post) {
    const r = inst.recipe;
    for (const sel of r.adSelectors || []) if (q(item, sel)) return true;
    if (r.adWhenMissing && !q(post, r.adWhenMissing)) return true;
    if (inst.adLower && inst.adLower.size) {
      for (const el of post.querySelectorAll('*')) {
        if (el.childElementCount !== 0) continue;
        const t = el.textContent || '';
        if (t.length <= 20 && inst.adLower.has(t.trim().toLowerCase())) return true;
      }
    }
    return false;
  }

  function setHide(item, reason) {
    const cur = item.getAttribute(HIDE_ATTR);
    if (reason) { if (cur !== reason) item.setAttribute(HIDE_ATTR, reason); }
    else if (cur !== null) item.removeAttribute(HIDE_ATTR);
  }

  function focusActive(inst) {
    const r = inst.recipe;
    if (!inst.st.focus || !inst.st.follows.length) return false;
    const paths = r.focusPaths && r.focusPaths.length ? r.focusPaths : null;
    if (!paths) return true;
    return paths.some((p) => location.pathname === p || location.pathname.startsWith(p.endsWith('/') ? p : p + '/'));
  }

  // ---------- 条目处理 ----------
  function processItems(inst) {
    const r = inst.recipe;
    if (!r.item) return;
    const follows = new Set(inst.st.follows.map((f) => f.key));
    const focusOn = focusActive(inst);
    let focusHidden = 0;
    let metaChanged = false;

    for (const item of qa(document, r.item)) {
      const post = r.post ? q(item, r.post) : item;
      let reason = '';

      if (!post) {
        // 非内容条目（加载哨兵、推荐模块、推广模块…）：推广按 adSelectors 折叠；
        // 专注模式下再折叠明确点名的模块；其余不动，保证能继续加载
        if (inst.st.hideAds && (r.adSelectors || []).some((sel) => q(item, sel))) reason = 'ad';
        else if (focusOn && (r.nonPostHide || []).some((sel) => q(item, sel))) reason = 'focus';
      } else if (inst.st.hideAds && isAd(inst, item, post)) {
        reason = 'ad';
      } else {
        const key = authorKeyOf(post, r.authorRef);
        if (key && follows.has(key)) {
          // 顺手补全名单里作者的名字与头像
          const f = inst.st.follows.find((x) => x.key === key);
          const meta = itemMeta(inst, post);
          if (f && ((meta.name && f.name !== meta.name) || (meta.avatar && f.avatar !== meta.avatar))) {
            if (meta.name) f.name = meta.name;
            if (meta.avatar) f.avatar = meta.avatar;
            metaChanged = true;
          }
        } else if (focusOn && r.authorRef) {
          reason = 'focus';
        }
      }
      if (reason === 'focus') focusHidden++;
      setHide(item, reason);
    }

    inst.focusHidden = focusHidden;
    if (metaChanged) void persist(inst);
  }

  // ---------- 页面模块（侧栏推广卡等） ----------
  function processBlocks(inst) {
    const sels = inst.recipe.hideBlocks || [];
    if (!sels.length) return;
    for (const sel of sels) {
      for (const el of qa(document, sel)) setHide(el, inst.st.hideAds ? 'block' : '');
    }
  }

  // ---------- 状态写回 ----------
  async function persist(inst) {
    const s = await loadStore();
    s.state[inst.recipe.id] = { ...stateOf(s, inst.recipe.id), follows: inst.st.follows, focus: inst.st.focus };
    await saveStore(s);
  }

  function addFollow(inst, key, meta = {}) {
    if (inst.st.follows.some((f) => f.key === key)) return;
    inst.st.follows.push({ key, name: meta.name || '', avatar: meta.avatar || '', addedAt: Date.now() });
    void persist(inst);
  }

  function removeFollow(inst, key) {
    inst.st.follows = inst.st.follows.filter((f) => f.key !== key);
    void persist(inst);
  }

  // ---------- 名单卡片 ----------
  /** 有锚点时：返回 { parent, before }，卡片插在锚点所在并列区块（及其后的空白占位块）之后 */
  function anchorSlot(inst) {
    const anchor = q(document, inst.recipe.slotAnchor);
    const scope = q(document, inst.recipe.slot);
    if (!anchor || !scope || !scope.contains(anchor)) return null;
    let block = anchor;
    // 向上找到「有 3 个以上带文字的子区块」的那一层：那一层就是侧栏的并列区块。
    // 只数带文字的，避免停在搜索框内部（图标 / 输入框 / 清除按钮这类无文字的小元素）
    while (block.parentElement && block.parentElement !== scope) {
      const p = block.parentElement;
      const texted = [...p.children].filter((k) => !k.classList.contains('capx-r-widget') && (k.textContent || '').trim());
      if (texted.length >= 3) break;
      block = p;
    }
    const parent = block.parentElement;
    if (!parent) return null;
    let next = block.nextElementSibling;
    while (next && (next.classList.contains('capx-r-widget') || !(next.textContent || '').trim())) next = next.nextElementSibling;
    return { parent, before: next };
  }

  function findSlot(inst) {
    if (!inst.recipe.slot) return null;
    const col = q(document, inst.recipe.slot);
    if (!col) return null;
    // 沿着单子节点往下走，直到出现多个并列区块
    let node = col;
    for (let i = 0; i < 8 && node.children.length === 1; i++) node = node.firstElementChild;
    return node.children.length ? node : col;
  }

  function profileOf(inst) {
    const p = inst.recipe.profile;
    if (!p || !inst.profileRe) return null;
    const m = location.pathname.match(inst.profileRe);
    if (!m || !m[1]) return null;
    const key = m[1].toLowerCase();
    if ((p.reserved || []).includes(key) || !KEY_RE.test(key)) return null;
    if (p.marker && !q(document, p.marker)) return null;
    const nameEl = p.name ? q(document, p.name) : null;
    const img = p.avatar ? q(document, p.avatar) : null;
    return {
      key,
      name: nameEl ? (nameEl.textContent || '').trim().slice(0, 60) : '',
      avatar: img && /^https:\/\//.test(img.src) ? img.src : '',
    };
  }

  function avatarEl(f) {
    if (f.avatar) {
      const img = h('img', { class: 'capx-r-avatar', alt: '', referrerpolicy: 'no-referrer' });
      img.src = f.avatar;
      return img;
    }
    return h('span', { class: 'capx-r-avatar capx-r-avatar-ph' }, (f.name || f.key).slice(0, 1).toUpperCase());
  }

  function buildWidget(inst, profile) {
    const r = inst.recipe;
    const title = r.listTitle || '常看名单';
    const root = h('section', { class: 'capx-r-widget', 'data-capx-recipe': r.id, 'aria-label': 'Capx ' + title });

    root.append(h('div', { class: 'capx-r-head' },
      h('span', { class: 'capx-r-title' }, title),
      r.authorRef ? h('button', {
        type: 'button',
        class: 'capx-r-chip' + (inst.st.focus ? ' on' : ''),
        title: '开启后，信息流只显示名单内的作者',
        onclick: () => { inst.st.focus = !inst.st.focus; void persist(inst); schedule(); },
      }, inst.st.focus ? '专注模式：开' : '专注模式：关') : null));

    if (inst.st.focus && focusActive(inst)) {
      root.append(h('div', { class: 'capx-r-note' }, `已折叠 ${inst.focusHidden} 条其他内容`));
    } else if (inst.st.focus && !inst.st.follows.length) {
      root.append(h('div', { class: 'capx-r-note' }, '先添加至少一位，专注模式才会生效'));
    }

    const list = h('div', { class: 'capx-r-list' });
    if (!inst.st.follows.length) {
      list.append(h('div', { class: 'capx-r-empty' }, r.profile ? '还没有名单。打开某人主页点「加入」，或在下面输入用户名。' : '还没有名单，在下面输入用户名添加。'));
    }
    for (const f of inst.st.follows) {
      list.append(h('div', { class: 'capx-r-item' },
        avatarEl(f),
        h('a', { class: 'capx-r-link', href: r.profile ? '/' + f.key : '#' },
          h('span', { class: 'capx-r-name' }, f.name || f.key),
          h('span', { class: 'capx-r-handle' }, '@' + f.key)),
        h('button', {
          type: 'button', class: 'capx-r-del', title: '移除', 'aria-label': '移除 @' + f.key,
          onclick: () => removeFollow(inst, f.key),
        }, '×')));
    }
    root.append(list);

    if (profile && !inst.st.follows.some((f) => f.key === profile.key)) {
      root.append(h('button', {
        type: 'button', class: 'capx-r-add-profile',
        onclick: () => addFollow(inst, profile.key, profile),
      }, '＋ 加入 @' + profile.key));
    }

    const input = h('input', { type: 'text', class: 'capx-r-input', placeholder: '输入 @用户名 回车添加', maxlength: '80' });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // 不让页面的快捷键吃掉输入
      if (e.key !== 'Enter') return;
      let s = input.value.trim();
      try { if (/^https?:\/\//i.test(s)) s = new URL(s).pathname.split('/').filter(Boolean)[0] || ''; } catch { s = ''; }
      s = s.replace(/^@/, '');
      if (KEY_RE.test(s)) { addFollow(inst, s.toLowerCase()); input.value = ''; }
      else input.classList.add('invalid');
    });
    input.addEventListener('keyup', (e) => e.stopPropagation());
    input.addEventListener('input', () => input.classList.remove('invalid'));
    root.append(input);
    return root;
  }

  function renderWidget(inst) {
    if (!inst.st.widget || !inst.recipe.slot) {
      if (inst.widget) { inst.widget.remove(); inst.widget = null; inst.sig = ''; }
      return;
    }
    const anchored = inst.recipe.slotAnchor ? anchorSlot(inst) : null;
    const slot = anchored ? anchored.parent : findSlot(inst);
    if (!slot) return;
    const profile = profileOf(inst);
    const sig = JSON.stringify([
      inst.st.focus, inst.focusHidden, focusActive(inst), profile && profile.key,
      inst.st.follows.map((f) => [f.key, f.name, f.avatar]),
    ]);
    const attached = inst.widget && inst.widget.isConnected && inst.widget.parentElement === slot;

    if (!inst.widget || sig !== inst.sig) {
      const next = buildWidget(inst, profile);
      if (inst.widget && inst.widget.isConnected) inst.widget.replaceWith(next);
      inst.widget = next;
      inst.sig = sig;
    }
    if (anchored) {
      // 位置不对（被页面重排挤走）才移动，避免反复触发 MutationObserver
      const want = anchored.before;
      if (!attached || inst.widget.nextElementSibling !== want) slot.insertBefore(inst.widget, want);
    } else if (!inst.widget.isConnected || !attached) {
      // 放在第一个区块（通常是搜索框）之后
      slot.insertBefore(inst.widget, slot.children[1] || null);
    }
  }

  // ---------- 调度 ----------
  function run() {
    scheduled = false;
    for (const inst of active) {
      try {
        processItems(inst);
        processBlocks(inst);
        renderWidget(inst);
      } catch (e) {
        console.warn('[capx] recipe error', inst.recipe.id, e);
      }
    }
    // 换肤：站点会不断插入新的样式规则和节点，节流后重新校准（内部有签名比较，没变化时很便宜）
    if (skinCtx && Date.now() - lastSkinAt > 250) {
      lastSkinAt = Date.now();
      try { skinApi.apply(skinCtx.skin, skinCtx.theme); } catch (e) { console.warn('[capx] skin error', e); }
    }
    const xInst = active.find((a) => a.recipe.id === 'x');
    try {
      if (xInst && xInst.st.masonry && !masonry.userStopped) { if (masonry.on) masonry.tick(); else masonry.start(); }
      else if (masonry.on) masonry.stop();
    } catch (e) { console.warn('[capx] masonry error', e); }
  }

  // ---------- 站点原生明暗（站点自己的 cookie，如 X 的 night_mode） ----------
  function applyNativeMode(recipe, theme) {
    const nm = recipe && recipe.skin && recipe.skin.nativeMode;
    if (!nm || !theme || !theme.enabled || !theme.mode) return;
    const want = nm.options[theme.mode];
    if (!want) return;
    const cur = (document.cookie.match(new RegExp('(?:^|; )' + nm.cookie + '=([^;]*)')) || [])[1];
    if (cur === want) return;
    // 防止站点把 cookie 改回去导致无限刷新：同一个值 30 秒内只尝试一次
    const guardKey = 'capx-native-mode';
    try {
      const last = JSON.parse(sessionStorage.getItem(guardKey) || 'null');
      if (last && last.want === want && Date.now() - last.at < 30_000) return;
      sessionStorage.setItem(guardKey, JSON.stringify({ want, at: Date.now() }));
    } catch { /* sessionStorage 不可用时只设置，不刷新 */ return; }
    const host = location.hostname.toLowerCase();
    const base = recipe.hosts.find((h) => host === h || host.endsWith('.' + h)) || host;
    document.cookie = `${nm.cookie}=${want}; domain=.${base}; path=/; max-age=31536000; secure; samesite=lax`;
    location.reload();
  }

  async function loadImage(recipeId) {
    const key = skinImageKey(recipeId);
    if (imageCache.key === key && imageCache.url) return imageCache.url;
    const r = await chrome.storage.local.get(key);
    const url = typeof r[key] === 'string' && r[key].startsWith('data:image/') ? r[key] : '';
    imageCache = { key, url };
    return url;
  }

  /** 读取本站的换肤设置：取值在本机配方里，站点知识来自带 skin 的配方 */
  async function buildSkinCtx(recipes) {
    const localId = localRecipeId(location.hostname);
    const local = recipes.find((r) => r.id === localId);
    const theme = local && local.theme;
    if (!theme || !theme.enabled) return null;
    const skinRecipe = recipes.find((r) => r.skin && stateOf(store, r.id).enabled);
    applyNativeMode(skinRecipe, theme);
    const image = theme.image ? await loadImage(localId) : '';
    return { skin: (skinRecipe && skinRecipe.skin) || {}, theme: { ...theme, image, css: local.css || '' } };
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 50);
  }

  function clearAll() {
    document.querySelectorAll('[' + HIDE_ATTR + ']').forEach((n) => n.removeAttribute(HIDE_ATTR));
    document.querySelectorAll('.capx-r-widget').forEach((n) => n.remove());
    for (const inst of active) { inst.widget = null; inst.sig = ''; }
  }

  function makeInstance(recipe, st) {
    let profileRe = null;
    if (recipe.profile) { try { profileRe = new RegExp(recipe.profile.path); } catch { profileRe = null; } }
    return {
      recipe, st, widget: null, sig: '', focusHidden: 0, profileRe,
      adLower: recipe.adLabels && recipe.adLabels.length ? new Set(recipe.adLabels.map((s) => s.toLowerCase())) : null,
    };
  }

  /** 读取存储，重建当前站点的启用配方；没有则完全空闲 */
  let off = false;

  /** 本站被停用：移除换肤与卡片、恢复折叠的条目、停止监听（直到页面重新加载） */
  function teardown() {
    off = true;
    skinCtx = null;
    skinApi.remove();
    masonry.stop();
    clearAll();
    active = [];
    document.documentElement.removeAttribute('data-capx-recipes');
    if (observer) { observer.disconnect(); observer = null; }
    if (timer) { clearInterval(timer); timer = null; }
  }

  async function reload() {
    if (off) return;
    store = await loadStore();
    const prev = new Map(active.map((a) => [a.recipe.id, a]));
    const next = [];
    const hereRecipes = recipesForHost(store, location.hostname);
    skinCtx = await buildSkinCtx(hereRecipes);
    lastSkinAt = 0;
    if (!skinCtx) skinApi.remove();
    for (const recipe of hereRecipes) {
      const st = stateOf(store, recipe.id);
      if (!st.enabled) continue;
      // 只含隐藏规则的配方由 hide.js 应用，引擎不用为它监听 DOM
      if (!recipe.item && !recipe.hideBlocks?.length && !recipe.slot) continue;
      const old = prev.get(recipe.id);
      const inst = makeInstance(recipe, st);
      if (old && JSON.stringify(old.recipe) === JSON.stringify(recipe)) { inst.widget = old.widget; inst.sig = ''; }
      next.push(inst);
    }
    const removed = active.filter((a) => !next.some((n) => n.recipe.id === a.recipe.id));
    if (removed.length || !next.length) clearAll();
    active = next;
    if (active.length) document.documentElement.setAttribute('data-capx-recipes', active.map((a) => a.recipe.id).join(','));
    else document.documentElement.removeAttribute('data-capx-recipes');

    if (!active.length && !skinCtx) {
      if (observer) { observer.disconnect(); observer = null; }
      if (timer) { clearInterval(timer); timer = null; }
      return;
    }
    if (!observer) {
      observer = new MutationObserver(schedule);
      observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
    }
    // SPA 路由切换不一定触发足够的 DOM 变化，兜底轮询（轻量、幂等）
    if (!timer) timer = setInterval(schedule, 2000);
    schedule();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const imgKey = skinImageKey(localRecipeId(location.hostname));
    if (changes[imgKey]) imageCache = { key: '', url: '' };
    if (changes[RECIPES_KEY] || changes[imgKey]) void reload();
  });

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg && msg.type === 'capx:recipe-ping') { sendResponse({ ok: !off }); return false; }
    if (msg && msg.type === 'capx:site-off') { teardown(); sendResponse({ ok: true }); return false; }
    return false;
  });

  void reload();
})();
