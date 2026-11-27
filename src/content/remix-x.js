// Capx 站点改造：X（x.com / twitter.com）
// 1) 隐藏推广推文  2) 右侧栏「常看博主」卡片  3) 专注模式（首页只显示常看博主）
// 原则：只读已渲染的 DOM，不请求 X 的任何接口；隐藏只加一个属性，可随时还原；
// X 是 React SPA，用 MutationObserver 反复校准，并且每次校准都是幂等的。

(() => {
  if (window.__capxRemixX) return;
  window.__capxRemixX = true;

  const KEY = 'capxRemix';
  const DEFAULT = { hideAds: true, widget: true, focus: false, follows: [] };
  const HIDE_ATTR = 'data-capx-x-hide';
  const AD_LABEL = /^(Ad|Promoted|广告|推广|廣告|推廣|Anzeige|Annonce|Anuncio|Publicidad|プロモーション|広告|광고)$/i;
  const RESERVED = new Set([
    'home', 'explore', 'notifications', 'messages', 'i', 'settings', 'search', 'compose',
    'login', 'logout', 'signup', 'tos', 'privacy', 'about', 'jobs', 'hashtag', 'intent', 'share',
  ]);

  let cfg = { ...DEFAULT };
  let widget = null;
  let widgetSig = '';
  let hiddenByFocus = 0;
  let scheduled = false;

  // ---------- 存储 ----------
  async function load() {
    const r = await chrome.storage.local.get({ [KEY]: {} });
    const saved = (r[KEY] && r[KEY].x) || {};
    cfg = { ...DEFAULT, ...saved, follows: Array.isArray(saved.follows) ? saved.follows : [] };
  }

  async function save() {
    const r = await chrome.storage.local.get({ [KEY]: {} });
    await chrome.storage.local.set({ [KEY]: { ...r[KEY], x: cfg } });
  }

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

  function pathHandle() {
    const m = location.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
    if (!m) return null;
    const hd = m[1].toLowerCase();
    return RESERVED.has(hd) ? null : hd;
  }

  const isHome = () => location.pathname === '/home' || location.pathname === '/home/';

  // ---------- 推文解析 ----------
  function articleHandle(article) {
    const un = article.querySelector('[data-testid="User-Name"]');
    if (!un) return null;
    for (const a of un.querySelectorAll('a[href^="/"]')) {
      const m = (a.getAttribute('href') || '').match(/^\/([A-Za-z0-9_]{1,15})$/);
      if (m) return m[1].toLowerCase();
    }
    return null;
  }

  function articleInfo(article) {
    const un = article.querySelector('[data-testid="User-Name"]');
    const nameEl = un && un.querySelector('a[href^="/"] span span, a[href^="/"] span');
    const img = article.querySelector('[data-testid="Tweet-User-Avatar"] img');
    return {
      name: nameEl ? (nameEl.textContent || '').trim() : '',
      avatar: img && /^https:\/\//.test(img.src) ? img.src : '',
    };
  }

  function isPromoted(article) {
    for (const s of article.querySelectorAll('span')) {
      if (s.childElementCount === 0 && AD_LABEL.test((s.textContent || '').trim())) return true;
    }
    return false;
  }

  function setHide(cell, reason) {
    const cur = cell.getAttribute(HIDE_ATTR);
    if (reason) { if (cur !== reason) cell.setAttribute(HIDE_ATTR, reason); }
    else if (cur !== null) cell.removeAttribute(HIDE_ATTR);
  }

  // ---------- 时间线处理 ----------
  function processTimeline() {
    const follows = new Set(cfg.follows.map((f) => f.handle));
    const focusOn = cfg.focus && follows.size > 0 && isHome();
    let focusHidden = 0;
    let metaChanged = false;

    for (const cell of document.querySelectorAll('[data-testid="cellInnerDiv"]')) {
      const article = cell.querySelector('article');
      let reason = '';

      if (!article) {
        // 「推荐关注」等模块在专注模式下一并折叠；其余（加载哨兵等）不动，保证能继续加载
        if (focusOn && cell.querySelector('[data-testid="UserCell"]')) reason = 'focus';
      } else {
        if (cfg.hideAds && (isPromoted(article) || cell.querySelector('[data-testid="placementTracking"]'))) {
          reason = 'ad';
        } else {
          const hd = articleHandle(article);
          if (hd && follows.has(hd)) {
            // 顺手补全常看博主的名字与头像
            const f = cfg.follows.find((x) => x.handle === hd);
            const info = articleInfo(article);
            if (f && ((info.name && f.name !== info.name) || (info.avatar && f.avatar !== info.avatar))) {
              if (info.name) f.name = info.name;
              if (info.avatar) f.avatar = info.avatar;
              metaChanged = true;
            }
          } else if (focusOn) {
            reason = 'focus';
          }
        }
      }
      if (reason === 'focus') focusHidden++;
      setHide(cell, reason);
    }

    hiddenByFocus = focusHidden;
    if (metaChanged) void save();
  }

  // ---------- 侧栏卡片 ----------
  function findSidebarSlot() {
    const col = document.querySelector('[data-testid="sidebarColumn"]');
    if (!col) return null;
    // 沿着单子节点往下走，直到出现多个并列区块（搜索框 / 趋势 / 推荐关注）
    let node = col;
    for (let i = 0; i < 8 && node.children.length === 1; i++) node = node.firstElementChild;
    return node.children.length ? node : col;
  }

  function profileInfo() {
    const hd = pathHandle();
    if (!hd || !document.querySelector('[data-testid="UserName"]')) return null;
    const nameEl = document.querySelector('[data-testid="UserName"] span span, [data-testid="UserName"] span');
    const img = document.querySelector('[data-testid^="UserAvatar-Container-"] img');
    return {
      handle: hd,
      name: nameEl ? (nameEl.textContent || '').trim() : '',
      avatar: img && /^https:\/\//.test(img.src) ? img.src : '',
    };
  }

  function addFollow(handle, meta = {}) {
    if (cfg.follows.some((f) => f.handle === handle)) return;
    cfg.follows.push({ handle, name: meta.name || '', avatar: meta.avatar || '', addedAt: Date.now() });
    void save();
  }

  function removeFollow(handle) {
    cfg.follows = cfg.follows.filter((f) => f.handle !== handle);
    void save();
  }

  function avatarEl(f) {
    if (f.avatar) {
      const img = h('img', { class: 'capx-x-avatar', alt: '', referrerpolicy: 'no-referrer' });
      img.src = f.avatar;
      return img;
    }
    return h('span', { class: 'capx-x-avatar capx-x-avatar-ph' }, (f.name || f.handle).slice(0, 1).toUpperCase());
  }

  function buildWidget(profile) {
    const root = h('section', { id: 'capx-x-widget', 'aria-label': 'Capx 常看博主' });

    const head = h('div', { class: 'capx-x-head' },
      h('span', { class: 'capx-x-title' }, '常看博主'),
      h('button', {
        type: 'button',
        class: 'capx-x-chip' + (cfg.focus ? ' on' : ''),
        title: '开启后，首页只显示常看博主的推文',
        onclick: () => { cfg.focus = !cfg.focus; void save(); },
      }, cfg.focus ? '专注模式：开' : '专注模式：关'));
    root.append(head);

    if (cfg.focus && isHome()) {
      root.append(h('div', { class: 'capx-x-note' },
        cfg.follows.length ? `已折叠 ${hiddenByFocus} 条其他推文` : '先添加至少一位博主，专注模式才会生效'));
    }

    const list = h('div', { class: 'capx-x-list' });
    if (!cfg.follows.length) {
      list.append(h('div', { class: 'capx-x-empty' }, '还没有博主。打开某人主页点「加入常看」，或在下面输入用户名。'));
    }
    for (const f of cfg.follows) {
      list.append(h('div', { class: 'capx-x-item' },
        avatarEl(f),
        h('a', { class: 'capx-x-link', href: '/' + f.handle },
          h('span', { class: 'capx-x-name' }, f.name || f.handle),
          h('span', { class: 'capx-x-handle' }, '@' + f.handle)),
        h('button', {
          type: 'button', class: 'capx-x-del', title: '移除', 'aria-label': '移除 @' + f.handle,
          onclick: () => removeFollow(f.handle),
        }, '×')));
    }
    root.append(list);

    if (profile && !cfg.follows.some((f) => f.handle === profile.handle)) {
      root.append(h('button', {
        type: 'button', class: 'capx-x-add-profile',
        onclick: () => addFollow(profile.handle, profile),
      }, '＋ 加入常看 @' + profile.handle));
    }

    const input = h('input', { type: 'text', class: 'capx-x-input', placeholder: '输入 @用户名 回车添加', maxlength: '60' });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // 不让 X 的快捷键吃掉输入
      if (e.key !== 'Enter') return;
      const m = input.value.trim().match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#\s]+)/i);
      const raw = (m ? m[1] : input.value.trim()).replace(/^@/, '');
      if (/^[A-Za-z0-9_]{1,15}$/.test(raw)) { addFollow(raw.toLowerCase()); input.value = ''; }
      else input.classList.add('invalid');
    });
    input.addEventListener('keyup', (e) => e.stopPropagation());
    input.addEventListener('input', () => input.classList.remove('invalid'));
    root.append(input);
    return root;
  }

  function widgetSignature(profile) {
    return JSON.stringify([
      cfg.focus, hiddenByFocus, isHome(), profile && profile.handle,
      cfg.follows.map((f) => [f.handle, f.name, f.avatar]),
    ]);
  }

  function renderWidget() {
    if (!cfg.widget) {
      if (widget) { widget.remove(); widget = null; widgetSig = ''; }
      return;
    }
    const slot = findSidebarSlot();
    if (!slot) return;
    const profile = profileInfo();
    const sig = widgetSignature(profile);
    const attached = widget && widget.isConnected && widget.parentElement === slot;

    if (!widget || sig !== widgetSig) {
      const next = buildWidget(profile);
      if (widget && widget.isConnected) widget.replaceWith(next);
      widget = next;
      widgetSig = sig;
    }
    if (!widget.isConnected || !attached) {
      // 放在搜索框之后；搜索框所在的第一个区块保持在最上面
      slot.insertBefore(widget, slot.children[1] || null);
    }
  }

  // ---------- 调度 ----------
  function run() {
    scheduled = false;
    try {
      processTimeline();
      renderWidget();
    } catch (e) {
      console.warn('[capx] remix error', e);
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 50);
  }

  function clearAll() {
    document.querySelectorAll('[' + HIDE_ATTR + ']').forEach((n) => n.removeAttribute(HIDE_ATTR));
    if (widget) { widget.remove(); widget = null; widgetSig = ''; }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEY]) return;
    void load().then(schedule);
  });

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg && msg.type === 'capx:remix-ping') { sendResponse({ ok: true }); return false; }
    if (msg && msg.type === 'capx:remix-off') { clearAll(); sendResponse({ ok: true }); return false; }
    return false;
  });

  void load().then(() => {
    schedule();
    new MutationObserver(schedule).observe(document.body || document.documentElement, { childList: true, subtree: true });
    // SPA 路由切换不一定触发足够的 DOM 变化，兜底轮询（轻量、幂等）
    setInterval(schedule, 2000);
  });
})();
