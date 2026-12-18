import { createIdeas } from './x-ideas.js';
import {regionStyles, inspector, targets, missingRegions} from './regions.js';
// Capx 站点配方引擎：按声明式配方（src/lib/recipe.ts）改造页面。
// 能力：隐藏推广条目 / 在页面插入「名单」卡片 / 专注模式（信息流只留名单内作者）。
// 原则：只读已渲染的 DOM，不请求页面的任何接口；隐藏只加一个属性，可随时还原；
// 页面是 SPA 时用 MutationObserver 反复校准，每次校准都幂等。

import { RECIPES_KEY, loadStore, saveStore, recipesForHost, stateOf, validHost, hasPulse, asPanel } from '../lib/recipe';
import { libraryKey, parseForHost, PREVIEW_PORT, readLibrary, selected } from '../lib/presets';
import { webLink } from '../lib/xProfile';
import { syncInspiration } from './inspiration.js';
import { galleryPanel, syncGallerySidebar } from './gallery.js';
import { createPulse } from './pulse.js';
import { createReading, isRepost } from './reading.js';
import { createSkin } from './skin.js';

(() => {
  if (window.__capxRecipeEngine) return;
  window.__capxRecipeEngine = true;

  const HIDE_ATTR = 'data-capx-r-hide';
  const KEY_RE = /^[\w.\-]{1,40}$/;

  /** @type {{recipe:any, st:any, cards:Map<string,object>, focusHidden:number, adLower:Set<string>|null, profileRe:RegExp|null}[]} */
  let active = [];
  let observer = null;
  let timer = null;
  let scheduled = false;
  let store = null;
  const skinApi = createSkin();
  const pilot = location.protocol === 'https:' && location.hostname !== 'x.com' ? createPulse(h, true) : null;
  let pilotWidget;
  const reading = location.hostname === 'x.com' ? createReading(h, schedule) : null;
  const ideas = (reading || pilot) && createIdeas(reading?.offerIdeas);
  let skinCtx = null;
  let lastSkinAt = 0;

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
    if (inst.preset && (inst.preset.reading || !inst.preset.widgets.some(w=>w.type !== 'pulse'))) return false;
    if (!inst.st.focus || !inst.st.follows.length) return false;
    const paths = r.focusPaths && r.focusPaths.length ? r.focusPaths : null;
    if (!paths) return true;
    return paths.some((p) => location.pathname === p || location.pathname.startsWith(p.endsWith('/') ? p : p + '/'));
  }

  // ---------- 条目处理 ----------
  function processItems(inst) {
    const r = inst.recipe;
    if (!r.item) return;
    const hideReposts = r.id === 'x' && reading?.sync(inst.preset, !!preview);
    const follows = new Set(inst.st.follows.map((f) => f.key));
    const focusOn = focusActive(inst);
    const hideSuggestions = location.pathname === '/home' && inst.preset && inst.preset.hide.includes('suggestions');
    let focusHidden = 0;
    let metaChanged = false;

    for (const item of qa(document, r.item)) {
      const post = r.post ? q(item, r.post) : item;
      let reason = '';

      if (!post) {
        // 非内容条目（加载哨兵、推荐模块、推广模块…）：推广按 adSelectors 折叠；
        // 专注模式下再折叠明确点名的模块；其余不动，保证能继续加载
        if (inst.st.hideAds && (r.adSelectors || []).some((sel) => q(item, sel))) reason = 'ad';
        else if ((focusOn || hideSuggestions) && (r.nonPostHide || []).some((sel) => q(item, sel))) {
          reason = hideSuggestions ? 'suggestion' : 'focus';
        }
      } else if (hideReposts && item.closest('[data-testid="primaryColumn"]') && isRepost(post)) {
        reason = 'repost';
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
    if (!anchor || !scope || anchor === scope || !scope.contains(anchor) || anchor.closest('.capx-r-widget')) return null;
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
    if (!col || col.closest('.capx-r-widget')) return null;
    // 沿着单子节点往下走，直到出现多个并列区块
    let node = col;
    for (let i = 0; i < 8 && node.children.length === 1; i++) {
      // X 加载或重排时，侧栏可能暂时只剩我们的卡片。
      if (node.firstElementChild.classList.contains('capx-r-widget')) break;
      node = node.firstElementChild;
    }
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

  function buildWidget(inst, profile, edge) {
    const r = inst.recipe;
    const title = r.listTitle || '常看名单';
    const root = h('section', { class: 'capx-r-widget', 'data-capx-recipe': r.id, 'aria-label': 'Capx ' + title });

    if (!inst.types || inst.types.includes('favorites')) {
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
    } else if (inst.types.length) {
      const heading = inst.types.map(type=>type==='topics'?'关注话题':'快捷链接').join(' · ');
      root.setAttribute('aria-label', 'Capx ' + heading);
      root.append(h('div', {class:'capx-r-title'}, heading));
    }
    if (r.id === 'x') {
      const links = h('div', { class: 'capx-r-shortcuts' });
      if (!inst.types || inst.types.includes('topics')) for (const topic of inst.st.topics || []) {
        links.append(h('a', { href: '/search?q=' + encodeURIComponent(topic) }, '# ' + topic));
      }
      if (!inst.types || inst.types.includes('quick-links')) for (const link of inst.st.shortcuts || []) {
        const url = webLink(link.url);
        if (url) links.append(h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, link.title));
      }
      if (links.childElementCount) root.append(links);
      else if (inst.types && inst.types.some(t=>t==='topics'||t==='quick-links') && !inst.types.includes('favorites')) root.append(h('div',{class:'capx-r-note'},'在 Capx 的「切换配方」中展开本机内容'));
    }
    if (inst.panels.length) {
      if (!inst.types.length) {
        root.setAttribute('aria-label',inst.panels.map(p=>p.title).join(' · '));
        root.classList.add('capx-muse');
      }
      const drawer = inst.panels.length === 1 && !inst.types.length ? edge : '';
      for (const panel of inst.panels) root.append(galleryPanel(panel,h,inst,drawer));
    }
    return root;
  }

  function edgeSpace(inst,side) {
    const rect = side === 'left' ? q(document, 'header[role="banner"] nav')?.getBoundingClientRect()
      : side === 'right' ? q(document, inst.recipe.slot)?.getBoundingClientRect() : null;
    return rect?.width ? (side === 'left' ? rect.left : innerWidth - rect.right) : 0;
  }
  function availableEdge(inst, side) {
    if (inst.recipe.id !== 'x') return '';
    return edgeSpace(inst,side)>=300 ? side : '';
  }

  // 同一位置的组件共用卡片，缩窗时统一合并回侧栏。
  function renderWidgets(inst) {
    const groups = new Map();
    const left = inst.preset?.widgets?.filter(w => w.position === 'left');
    const compact = hasPulse(inst.preset) && left.length === 1 && left[0].source === 'creators'
      && !availableEdge(inst,'left');
    if (inst.preset) {
      for (const widget of inst.preset.widgets) {
        if (widget.type === 'pulse') continue;
        const edge = compact && widget.position === 'left' ? 'left' : availableEdge(inst,widget.position);
        if (!groups.has(edge)) groups.set(edge, []);
        groups.get(edge).push(widget);
      }
    } else if (inst.st.widget && inst.recipe.slot) {
      groups.set(availableEdge(inst,inst.st.widgetPosition), null);
    }
    for (const [edge,card] of inst.cards) {
      if (!groups.has(edge)) { card.widget?.remove(); inst.cards.delete(edge); }
    }
    for (const [edge,widgets] of groups) {
      const panels = widgets?.map(asPanel).filter(Boolean) ?? [];
      const types = widgets?.filter(w=>!asPanel(w)).map(w=>w.type) ?? null;
      const card = inst.cards.get(edge) || {};
      Object.assign(card, {compact:compact && edge === 'left', recipe:inst.recipe, st:inst.st, profileRe:inst.profileRe, focusHidden:inst.focusHidden, types, panels});
      inst.cards.set(edge,card);
      renderCard(card,edge, edge === 'left' && hasPulse(inst.preset));
    }
    if (inst.recipe.id === 'x') {
      const wide = location.pathname === '/home' && !groups.has('') &&
        ['left','right'].every(edge => inst.cards.get(edge)?.panels.some(p => p.source === 'creators'));
      let slot = wide ? anchorSlot(inst) : null;
      if (wide && !slot) {
        const parent = findSlot(inst);
        if (parent) slot = { parent, before: [...parent.children].filter(n => !n.matches('.capx-r-widget'))[1] ?? null };
      }
      const capture = hasPulse(inst.preset) || inst.preset?.widgets?.some(w => w.source === 'inspiration');
      const collect = !preview && (capture || inst.preset?.components?.length);
      const sidebar = collect && q(document, inst.recipe.slot);
      let target = sidebar && anchorSlot(inst);
      if (sidebar && !target) {
        const parent = findSlot(inst);
        if (parent) target = { parent, before: [...parent.children].filter(n => !n.matches('.capx-r-widget'))[1] ?? null };
      }
      ideas(!!collect, target && sidebar.getBoundingClientRect().width >= 250 ? target : null, hasPulse(inst.preset), inst.preset?.components, !!capture);
      syncInspiration(h);
      syncGallerySidebar(h, inst.st, slot?.parent.getBoundingClientRect().width >= 250 ? slot : null);
    }
  }

  function renderCard(inst,edge,besideNav) {
    const anchored = !edge && inst.recipe.slotAnchor ? anchorSlot(inst) : null;
    const slot = edge ? document.body : anchored ? anchored.parent : findSlot(inst);
    if (!slot) { inst.widget?.remove(); return; }
    if (inst.widget?.contains(slot) || slot.closest('.capx-r-widget')) return;
    const profile = profileOf(inst);
    const muse = inst.panels.length > 0 && !inst.types.length;
    const panelKey = JSON.stringify(inst.panels);
    // The same card is checked on every DOM mutation. Serialize local rows only when their inputs change.
    if (inst.sourceState !== inst.st || inst.sourcePanels !== panelKey) {
      inst.sourceState = inst.st;
      inst.sourcePanels = panelKey;
      const sources = inst.panels.map(p=>p.source);
      inst.sourceSig = JSON.stringify([
        sources.includes('favorites') && inst.st.follows,
        sources.includes('topics') && inst.st.topics,
        sources.includes('quick-links') && inst.st.shortcuts,
        sources.includes('collection') && inst.st.collection,
      ]);
    }
    const sig = panelKey + inst.sourceSig + (inst.compact ? 'drawer' : '') + (muse ? edge : JSON.stringify([
      edge, inst.types, inst.st.topics, inst.st.shortcuts, inst.st.focus, inst.focusHidden, focusActive(inst), profile && profile.key,
      inst.st.follows.map((f) => [f.key, f.name, f.avatar]),
    ]));
    const attached = inst.widget && inst.widget.isConnected && inst.widget.parentElement === slot;

    if (!inst.widget || sig !== inst.sig) {
      const next = buildWidget(inst, profile, edge);
      if (edge) next.dataset.capxEdge = edge;
      if (inst.compact) next.dataset.capxCompact = 'true';
      if (inst.widget && inst.widget.isConnected) inst.widget.replaceWith(next);
      inst.widget = next;
      inst.sig = sig;
    }
    if (muse) {
      const saved = new Set(inst.st.follows.map(f=>f.key));
      for (const btn of inst.widget.querySelectorAll('[data-muse-save]')) {
        const checked = String(saved.has(btn.dataset.museSave));
        if(btn.getAttribute('aria-pressed')!==checked)btn.setAttribute('aria-pressed',checked);
      }
      if (edge) {
        const space = Math.floor(edgeSpace(inst, edge));
        const width = inst.compact ? Math.min(288, innerWidth - 44) : Math.min(340, space - 44);
        const style = inst.widget.style;
        if (style.width !== width + 'px') style.width = width + 'px';
        // Keep the gallery next to X navigation. Extra room belongs outside the columns.
        const shift = besideNav && !inst.compact ? Math.max(0, space - width - 44) : 0;
        if (style.getPropertyValue('--cg-shift') !== shift + 'px')
          style.setProperty('--cg-shift', shift + 'px');
      }
    }
    if (edge) {
      if (!attached) slot.append(inst.widget);
    } else if (anchored) {
      // 位置不对（被页面重排挤走）才移动，避免反复触发 MutationObserver
      const want = anchored.before;
      if (!attached || inst.widget.nextElementSibling !== want) slot.insertBefore(inst.widget, want);
    } else if (!inst.widget.isConnected || !attached) {
      // 放在第一个区块（通常是搜索框）之后
      slot.insertBefore(inst.widget, slot.children[1] || null);
    }
  }

  // Keep the gallery DOM and its paging state while X overlays its media viewer.
  function onXNavigation() {
    syncMediaViewer();
    schedule();
  }
  function syncMediaViewer() {
    const viewing = /\/(?:photo|video)\/\d+\/?$/.test(location.pathname)
      || /^\/[^/]+\/(?:photo|header_photo)\/?$/.test(location.pathname);
    document.documentElement.toggleAttribute('data-capx-x-media', viewing);
    if (viewing) document.querySelector('.capx-gallery dialog.cg-detail[open]')?.close();
    return viewing;
  }

  // ---------- 调度 ----------
  function run() {
    if (!off && pilotWidget) pilot.sync(!!preview, pilotWidget);
    scheduled = false;
    for (const inst of active) {
      try {
        processItems(inst);
        processBlocks(inst);
        if (inst.recipe.id !== 'x' || !syncMediaViewer()) renderWidgets(inst);
      } catch (e) {
        console.warn('[capx] recipe error', inst.recipe.id, e);
      }
    }
    // 换肤：站点会不断插入新的样式规则和节点，节流后重新校准（内部有签名比较，没变化时很便宜）
    if (skinCtx && Date.now() - lastSkinAt > 250) {
      lastSkinAt = Date.now();
      try { skinApi.apply(skinCtx.skin, skinCtx.theme); } catch (e) { console.warn('[capx] skin error', e); }
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 50);
  }

  function clearAll() {
    syncInspiration(null);
    syncGallerySidebar(null, null, null);
    ideas?.(false);
    reading?.reset();
    pilot?.reset();
    window.navigation?.removeEventListener('currententrychange', onXNavigation);
    document.documentElement.removeAttribute('data-capx-x-media');
    document.querySelectorAll('[' + HIDE_ATTR + ']').forEach((n) => n.removeAttribute(HIDE_ATTR));
    document.querySelectorAll('.capx-r-widget').forEach((n) => n.remove());
    for (const inst of active) { inst.cards.clear(); }
  }

  function makeInstance(recipe, st) {
    let profileRe = null;
    if (recipe.profile) { try { profileRe = new RegExp(recipe.profile.path); } catch { profileRe = null; } }
    return {
      recipe, st, cards: new Map(), focusHidden: 0, profileRe,
      adLower: recipe.adLabels && recipe.adLabels.length ? new Set(recipe.adLabels.map((s) => s.toLowerCase())) : null,
    };
  }

  /** 读取存储，重建当前站点的启用配方；没有则完全空闲 */
  let off = false;
  const applyRegions = regionStyles();
  const lens = inspector();
  let originalPort;
  let preview = null;
  let revision = 0;
  const host=location.hostname;
  const key = validHost(host) && location.origin==='https://'+host ? libraryKey(host) : null;

  /** 本站被停用：移除换肤与卡片、恢复折叠的条目、停止监听（直到页面重新加载） */
  function teardown(comparing=false) {
    if(!comparing)originalPort=null;
    window.removeEventListener('resize', schedule);
    off = true;
    applyRegions(null);
    lens.stop();
    revision++;
    preview?.port.disconnect();
    preview = null;
    document.documentElement.removeAttribute('data-capx-x-hide');
    skinCtx = null;
    skinApi.remove();
    clearAll();
    active = [];
    document.documentElement.removeAttribute('data-capx-recipes');
    if (observer) { observer.disconnect(); observer = null; }
    if (timer) { clearInterval(timer); timer = null; }
  }

  async function reload() {
    if (off) return;
    const rev = ++revision;
    const [saved, library] = await Promise.all([loadStore(), key ? readLibrary(host) : null]);
    if (rev !== revision) return;
    store = saved;
    const candidate = preview?.preset ?? (library && selected(library));
    const preset = candidate ? parseForHost(candidate,host) : null;
    const prev = new Map(active.map((a) => [a.recipe.id, a]));
    const next = [];
    const hereRecipes = recipesForHost(store, location.hostname);
    const ctx = preset?.base === 'x' ? {
      skin: hereRecipes.find(r=>r.id==='x').skin,
      // The stock X presets use 600/620. Only apply a custom feed width when explicitly tuned.
      theme: {...preset.theme, enabled:true, width:
        hasPulse(preset) && [600, 620].includes(preset.layout.feedWidth) ? undefined : preset.layout.feedWidth}
    } : null;
    if (rev !== revision) return;
    applyRegions(preset);
    skinCtx = ctx;
    lastSkinAt = 0;
    if (!skinCtx) skinApi.remove();
    for (const recipe of hereRecipes) {
      const st = stateOf(store, recipe.id);
      const usePreset = recipe.id === 'x' && preset?.base==='x' && preset;
      if (usePreset) Object.assign(st,{enabled:true, hideAds:preset.hide.includes('ads')});
      if (!st.enabled) continue;
      // 只含隐藏规则的配方由 hide.js 应用，引擎不用为它监听 DOM
      if (!recipe.item && !recipe.hideBlocks?.length && !recipe.slot) continue;
      const old = prev.get(recipe.id);
      const inst = makeInstance(recipe, st);
      inst.preset = usePreset;
      if (old && JSON.stringify(old.recipe) === JSON.stringify(recipe)) inst.cards = old.cards;
      else if (old) for (const card of old.cards.values()) card.widget?.remove();
      next.push(inst);
    }
    const removed = active.filter((a) => !next.some((n) => n.recipe.id === a.recipe.id));
    if (removed.length || !next.length) clearAll();
    if (off) return;
    if (pilot) ideas(!preview && !!preset?.components?.length, null, false, preset?.components, false);
    pilotWidget = pilot && preset?.widgets.find(w=>w.type==='pulse');
    if (!pilotWidget) pilot?.reset();
    active = next;
    window.addEventListener('resize', schedule);
    const x = active.find(inst => inst.recipe.id === 'x');
    if (x) {
      window.navigation?.addEventListener('currententrychange', onXNavigation);
      syncMediaViewer();
    }
    if (x) document.documentElement.setAttribute('data-capx-x-hide', (x.preset?.hide ?? (x.st.hideAds ? ['subscribe'] : [])).join(' '));
    else document.documentElement.removeAttribute('data-capx-x-hide');
    if (active.length) document.documentElement.setAttribute('data-capx-recipes', active.map((a) => a.recipe.id).join(','));
    else document.documentElement.removeAttribute('data-capx-recipes');

    if (!active.length && !skinCtx && !pilotWidget) {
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
    if (changes[RECIPES_KEY] || (key && changes[key])) void reload();
  });

  // 每个预览只属于发起它的弹窗或 MCP 连接。
  chrome.runtime.onConnect.addListener(port => {
    if(port.name==='capx:original'){
      if(preview||off){port.postMessage({error:'请先结束当前预览'});return;}
      originalPort=port;
      teardown(true);
      globalThis.__capxOriginalHide?.(true);
      port.onDisconnect.addListener(()=>{
        if(originalPort!==port)return;
        originalPort=null;
        globalThis.__capxOriginalHide?.(false);
        off=false;
        void reload();
      });
      port.postMessage({ok:true});
      return;
    }
    if (!key || port.name !== PREVIEW_PORT || off) return;
    port.onDisconnect.addListener(() => {
      lens.stop();
      if (preview?.port !== port) return;
      preview = null;
      void reload();
    });
    port.onMessage.addListener(async raw => {
      try {
        if (off) throw Error('请先启用本站');
        if (raw?.action === 'pick') return lens.pick(false, result => {
          try { port.postMessage({ event: 'selection', ...result }); } catch { /* Port closed during selection. */ }
        });
        if (raw?.action === 'clear-selection') return lens.stop();
        if (raw?.action === 'regions') return port.postMessage({ layout:lens.inspect() });
        if (raw?.action === 'inspect') {
          const bounds = selector => {
            const el = q(document, selector);
            if (!el) return null;
            const {left, width} = el.getBoundingClientRect();
            return {left:Math.round(left),width:Math.round(width)};
          };
          port.postMessage({layout:{
            viewport:{width:innerWidth,height:innerHeight},
            navigation:bounds(targets.navigation[0]),
            feed:bounds(targets.feed[0]),
            sidebar:bounds(targets.sidebar[0]),
            widgets:[...document.querySelectorAll('.capx-r-widget')].map(el=>el.dataset.capxEdge || 'sidebar')
          }});
          return;
        }
        if (raw?.action === 'undo') {
          lens.stop();
          if(preview?.port===port){preview=null;await reload();run();}
          return;
        }
        if (preview && preview.port!==port) throw Error('已有临时预览，请先取消');
        const preset = parseForHost(raw,host);
        preview = {port, preset};
        await reload();
        if (preview?.port === port) {
          run();
          port.postMessage({ok:true,missing:missingRegions(preset)});
        }
      } catch (e) {
        if (preview?.port === port) { preview = null; void reload(); }
        port.postMessage({error:e.message});
      }
    });
  });

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if(msg?.type==='capx:choose'&&!off){lens.pick(true);sendResponse({ok:true});return false;}
    if (msg?.type === 'capx:site-on' && off && !originalPort) { off = false; void reload(); }
    if (msg && msg.type === 'capx:recipe-ping') { sendResponse({ ok: !off }); return false; }
    if (msg && msg.type === 'capx:site-off') { teardown(); sendResponse({ ok: true }); return false; }
    return false;
  });

  void reload();
})();
