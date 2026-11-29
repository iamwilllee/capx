// Capx 瀑布流（实验原型，目前只给 X 首页用）
// X 的时间线是虚拟列表（每条绝对定位、滚出屏幕即移除），不能直接用 CSS 改成多列。
// 做法是「镜像视图」：X 原来的时间线照常在下面工作，我们读出它渲染出来的推文缓存起来，
// 在上面盖一层自己的瀑布流。滚到瀑布流底部时，把被盖住的 X 页面滚到底，让 X 照常加载更多。
// 只读页面上已渲染的内容，不调用 X 的任何接口。

const X_CONFIG = {
  paths: ['/home'],
  item: '[data-testid="cellInnerDiv"]',
  post: 'article',
  // 左侧图标栏：复用 X 原生导航的链接与图标
  navLinks: 'header[role="banner"] nav a[href^="/"]',
  // 顶栏的「为你推荐 / 正在关注」：直接点 X 自己的标签
  tabs: '[data-testid="primaryColumn"] [role="tablist"] [role="tab"]',
  searchPath: (q) => `/search?q=${encodeURIComponent(q)}&src=typed_query`,
};

const COL_WIDTH = 260;
const MAX_COLS = 7;
const RAIL = 72;

const MAX_CARDS = 400;
const HIDE_ATTR = 'data-capx-r-hide';

/** 去掉透明度：顶栏和图标栏必须不透明，否则滚动的卡片会透出来 */
function opaque(color, fallback) {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\)/.exec(color || '');
  if (!m || m[4] === '0') return fallback;
  return `rgb(${m[1]}, ${m[2]}, ${m[3]})`;
}

function text(el) {
  return el ? (el.textContent || '').trim() : '';
}

function bigImage(src) {
  // pbs.twimg.com/media/xxx?format=jpg&name=small → 换中图，瀑布流里更清楚
  try {
    const u = new URL(src);
    if (u.hostname === 'pbs.twimg.com' && u.searchParams.has('name')) u.searchParams.set('name', 'medium');
    return u.toString();
  } catch { return src; }
}

/** 从一条推文里读出卡片需要的字段；读不到链接的（广告、模块）跳过 */
function extract(article) {
  const timeLink = article.querySelector('a[href*="/status/"] time')?.closest('a');
  const href = timeLink?.getAttribute('href') || '';
  const m = href.match(/^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/);
  if (!m) return null;
  const nameEl = article.querySelector('[data-testid="User-Name"] a[href^="/"] span span') || article.querySelector('[data-testid="User-Name"] a[href^="/"] span');
  const avatar = article.querySelector('[data-testid="Tweet-User-Avatar"] img')?.src || '';
  const photos = [...article.querySelectorAll('[data-testid="tweetPhoto"] img')].filter((img) => /^https:\/\//.test(img.src));
  const video = article.querySelector('[data-testid="videoPlayer"] video, [data-testid="videoPlayer"] img');
  let media = '';
  let ratio = 0;
  let isVideo = false;
  const box = (photos[0] || video)?.closest('[data-testid="tweetPhoto"], [data-testid="videoPlayer"]') || photos[0] || video;
  if (photos[0]) media = bigImage(photos[0].src);
  else if (video) { media = video.getAttribute('poster') || video.src || ''; isVideo = true; }
  if (media && box) {
    const r = box.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) ratio = r.height / r.width;
  }
  const likeLabel = article.querySelector('[data-testid="like"], [data-testid="unlike"]')?.getAttribute('aria-label') || '';
  return {
    id: m[2],
    href: href.split('/analytics')[0],
    handle: m[1],
    name: text(nameEl) || m[1],
    avatar: /^https:\/\//.test(avatar) ? avatar : '',
    // 合并空行：推文里常见一行一段，卡片上会显得很松
    text: text(article.querySelector('[data-testid="tweetText"]')).replace(/\n\s*\n+/g, '\n').slice(0, 600),
    media: /^https:\/\//.test(media) ? media : '',
    mediaCount: photos.length,
    isVideo,
    ratio: ratio ? Math.max(0.5, Math.min(1.8, ratio)) : 0,
    likes: (likeLabel.match(/[\d,.万千kKmM]+/) || [''])[0],
    time: article.querySelector('time')?.getAttribute('datetime') || '',
  };
}

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v != null) el.setAttribute(k, v);
  }
  for (const c of children) if (c != null) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

export function createMasonry() {
  let on = false;
  let root = null;
  let scroller = null;
  let cols = [];
  let colCount = 0;
  const cards = new Map(); // id -> { data, el }
  const order = [];
  let loadingUntil = 0;
  let countEl = null;
  let hiddenForNav = false;
  let resizeObs = null;

  // 不用 display:none 隐藏：Chrome 会把隐藏的滚动容器的位置清零，返回时就回不到原处
  function hide() {
    if (!root) return;
    root.style.visibility = 'hidden';
    root.style.pointerEvents = 'none';
  }
  function show() {
    if (!root) return;
    root.style.visibility = '';
    root.style.pointerEvents = '';
  }

  function routeOk() {
    return X_CONFIG.paths.includes(location.pathname);
  }

  function layoutBox() {
    const width = window.innerWidth - RAIL;
    const n = Math.max(2, Math.min(MAX_COLS, Math.floor((width - 40) / COL_WIDTH)));
    if (n !== colCount) rebuildColumns(n);
  }

  function rebuildColumns(n) {
    colCount = n;
    const grid = root.querySelector('.capx-m-grid');
    grid.textContent = '';
    cols = Array.from({ length: n }, () => grid.appendChild(h('div', { class: 'capx-m-col' })));
    for (const id of order) place(cards.get(id).el);
  }

  function place(el) {
    let best = cols[0];
    for (const c of cols) if (c.offsetHeight < best.offsetHeight) best = c;
    best.appendChild(el);
  }

  function openPost(href) {
    // 在 X 内部跳转（不整页刷新），返回首页时瀑布流和滚动位置都还在
    hiddenForNav = true;
    hide();
    history.pushState({}, '', href);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }

  /** X 时间线顶部的「显示 N 帖子」那一格（没有推文、只有一个按钮） */
  function newPostsCell() {
    for (const cell of document.querySelectorAll(X_CONFIG.item)) {
      if (cell.querySelector('article')) break;
      const btn = cell.querySelector('button');
      if (btn && /\d/.test(text(btn))) return btn;
    }
    return null;
  }
  /** X 浮在顶部的「查看新帖子」提示 */
  function newPostsPill() {
    return document.querySelector('[data-testid="primaryColumn"] [data-testid="pillLabel"]')?.closest('button')
      || [...document.querySelectorAll('[data-testid="primaryColumn"] button[aria-label]')].find((b) => /新的帖子|new post/i.test(b.getAttribute('aria-label') || ''))
      || null;
  }

  function onFollowing() {
    const sel = document.querySelector(X_CONFIG.tabs + '[aria-selected="true"]');
    const all = [...document.querySelectorAll(X_CONFIG.tabs)];
    return !!sel && all.indexOf(sel) === 1;
  }

  // 「正在关注」是按时间排的：X 有新推文时在顶部浮出提示，点了插到最前面（已有卡片保留）
  let pillEl = null;
  function updateNewPill() {
    if (!pillEl) return;
    const btn = onFollowing() ? (newPostsCell() || newPostsPill()) : null;
    if (!btn) { pillEl.hidden = true; return; }
    const n = (text(btn).match(/\d+/) || [''])[0];
    pillEl.textContent = n ? `↑ ${n} 条新推文` : '↑ 有新推文';
    pillEl.hidden = false;
  }

  function showNewOnTop() {
    const btn = newPostsCell() || newPostsPill();
    pillEl.hidden = true;
    window.scrollTo(0, 0);
    if (btn) btn.click();
    scroller.scrollTo({ top: 0, behavior: 'smooth' });
    // X 把新推文插在时间线顶部，稍等它渲染后再采集，插到最前面
    setTimeout(() => harvest(true), 1200);
    setTimeout(() => harvest(true), 2500);
  }

  /** 「为你推荐」是推荐流：点主页图标 = 回到顶部并换一批 */
  function refresh() {
    window.scrollTo(0, 0);
    const btn = newPostsCell() || newPostsPill();
    if (btn) btn.click();
    else document.querySelector('a[data-testid="AppTabBar_Home_Link"]')?.click();
    reset();
  }

  /** 切换时间线（推荐 / 关注）后清空重来 */
  function reset() {
    cards.clear();
    order.length = 0;
    loadingUntil = Date.now() + 2500;
    if (scroller) scroller.scrollTop = 0;
    window.scrollTo(0, 0);
    rebuildColumns(colCount || 2);
    setTimeout(() => { harvest(); renderTabs(); }, 1200);
  }

  /** 左侧图标栏：克隆 X 导航里的图标（X 自己的标记），点了在 X 内部跳转 */
  function buildRail() {
    const rail = h('nav', { class: 'capx-m-rail', 'aria-label': 'X 导航' });
    const seen = new Set();
    for (const a of document.querySelectorAll(X_CONFIG.navLinks)) {
      const href = a.getAttribute('href') || '';
      const svg = a.querySelector('svg');
      if (!svg || seen.has(href) || seen.size >= 10) continue;
      seen.add(href);
      const label = a.getAttribute('aria-label') || text(a);
      rail.append(h('a', {
        class: 'capx-m-rail-item' + (href === '/home' ? ' on' : ''), href, title: label, 'aria-label': label,
        onclick: (e) => {
          e.preventDefault();
          // 点「主页」：不在顶部先回顶部；已在顶部时，推荐流 = 换一批，关注流 = 显示新推文
          if (href === '/home') {
            if (scroller.scrollTop > 10) scroller.scrollTo({ top: 0, behavior: 'smooth' });
            else if (onFollowing()) showNewOnTop();
            else refresh();
            return;
          }
          openPost(href);
        },
      }, svg.cloneNode(true)));
    }
    rail.append(h('a', { class: 'capx-m-rail-item capx-m-rail-post', href: '/compose/post', title: '发帖', 'aria-label': '发帖',
      onclick: (e) => { e.preventDefault(); openPost('/compose/post'); } }, '✎'));
    return rail;
  }

  let tabsEl = null;
  function renderTabs() {
    if (!tabsEl) return;
    tabsEl.textContent = '';
    document.querySelectorAll(X_CONFIG.tabs).forEach((tab) => {
      const label = text(tab);
      if (!label) return;
      tabsEl.append(h('button', {
        type: 'button', class: 'capx-m-tab' + (tab.getAttribute('aria-selected') === 'true' ? ' on' : ''),
        onclick: () => { if (tab.getAttribute('aria-selected') === 'true') return; tab.click(); reset(); },
      }, label));
    });
  }

  function card(d) {
    const body = [];
    if (d.media) {
      const img = h('img', { class: 'capx-m-img', src: d.media, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      const wrap = h('div', { class: 'capx-m-media', style: d.ratio ? { aspectRatio: `1 / ${d.ratio}` } : {} }, img,
        d.isVideo ? h('span', { class: 'capx-m-badge' }, '▶') : null,
        d.mediaCount > 1 ? h('span', { class: 'capx-m-badge capx-m-count' }, `1/${d.mediaCount}`) : null);
      body.push(wrap);
    }
    if (d.text) body.push(h('div', { class: 'capx-m-text' + (d.media ? '' : ' capx-m-text-only') }, d.text));
    const avatar = d.avatar ? h('img', { class: 'capx-m-avatar', src: d.avatar, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'capx-m-avatar' });
    body.push(h('div', { class: 'capx-m-foot' }, avatar, h('span', { class: 'capx-m-name' }, d.name), d.likes ? h('span', { class: 'capx-m-likes' }, '♡ ' + d.likes) : null));
    return h('a', {
      class: 'capx-m-card', href: d.href, title: d.text.slice(0, 80),
      onclick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); openPost(d.href); },
    }, ...body);
  }

  /** 采集：X 当前渲染出来、且没有被 Capx 折叠（推广 / 专注模式）的推文。prepend=true 时新卡片插到最前面 */
  function harvest(prepend = false) {
    const fresh = [];
    for (const cell of document.querySelectorAll(X_CONFIG.item)) {
      if (cell.hasAttribute(HIDE_ATTR) || cell.closest('#capx-masonry')) continue;
      const art = cell.querySelector(X_CONFIG.post);
      if (!art) continue;
      const d = extract(art);
      if (!d || cards.has(d.id)) continue;
      if (!d.media && !d.text) continue;
      cards.set(d.id, { data: d, el: card(d) });
      fresh.push(d.id);
    }
    if (!fresh.length) return 0;
    if (prepend) {
      order.unshift(...fresh);
      rebuildColumns(colCount || 2);
    } else {
      for (const id of fresh) { order.push(id); place(cards.get(id).el); }
    }
    while (order.length > MAX_CARDS) { const id = order.pop(); cards.get(id)?.el.remove(); cards.delete(id); }
    if (countEl) countEl.textContent = `${cards.size} 条`;
    return fresh.length;
  }

  // ---------- 加载更多：保持下方有 2.5 屏的余量，不够就让 X 继续加载 ----------
  // X 一批约 10 条，摊到多列里只够填不到一屏，所以不能等用户滚到底才加载；
  // 而且滚到底后再滚也不会触发滚动事件，所以用一个独立的定时泵，不依赖滚动事件。
  let pump = null;
  let idlePumps = 0;      // 连续多少次加载没有带来新卡片
  let lastCount = 0;
  let statusEl = null;

  function setStatus(kind) {
    if (!statusEl) return;
    statusEl.dataset.kind = kind;
    statusEl.textContent = kind === 'loading' ? '加载中…' : kind === 'end' ? '暂时没有更多了 · 稍后会自动再试' : kind === 'error' ? 'X 加载失败，点此重试' : '';
  }

  /** X 时间线底部的「重试」按钮（网络错误、限流时出现） */
  function retryButton() {
    return [...document.querySelectorAll('[data-testid="primaryColumn"] button, [data-testid="primaryColumn"] [role="button"]')]
      .find((b) => /^(重试|Retry)$/.test(text(b)));
  }

  function pumpOnce(force = false) {
    if (!on || !scroller || !routeOk() || hiddenForNav) return;
    const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    const need = remaining < scroller.clientHeight * 2.5;
    if (cards.size !== lastCount) { lastCount = cards.size; idlePumps = 0; }
    const retry = retryButton();
    if (retry) { setStatus('error'); if (force) retry.click(); return; }
    if (!need && !force) { setStatus(''); return; }
    if (!cards.size && !force) { setStatus('loading'); return; }  // 刚切换时间线，等 X 先出第一批
    if (Date.now() < loadingUntil && !force) return;
    // 连续 8 次没有新内容：认为暂时到头了，放慢到每 10 秒试一次
    if (idlePumps >= 8 && !force) {
      setStatus('end');
      loadingUntil = Date.now() + 10_000;
      idlePumps = 6;
      return;
    }
    setStatus('loading');
    idlePumps++;
    // 两次加载至少间隔 1.2 秒，和人快速下滑的频率相当，避免给 X 太大压力
    loadingUntil = Date.now() + 1200;
    // 把被盖住的 X 页面滚到底；先往回一点再到底，保证 X 收到滚动事件
    const bottom = document.documentElement.scrollHeight;
    window.scrollTo(0, Math.max(0, bottom - window.innerHeight * 2));
    requestAnimationFrame(() => window.scrollTo(0, bottom));
  }

  function maybeLoadMore() { pumpOnce(false); }

  function mount() {
    if (root) return;
    root = h('div', { id: 'capx-masonry' },
      h('div', { class: 'capx-m-main' },
        h('div', { class: 'capx-m-bar' },
          (tabsEl = h('div', { class: 'capx-m-tabs' })),
          h('form', { class: 'capx-m-search', onsubmit: (e) => {
            e.preventDefault();
            const q = e.target.querySelector('input').value.trim();
            if (q) openPost(X_CONFIG.searchPath(q));
          } }, h('input', { type: 'search', placeholder: '搜索 X', 'aria-label': '搜索 X' })),
          countEl,
          h('button', { type: 'button', class: 'capx-m-exit', title: '本次关闭瀑布流；在弹窗里关掉开关可彻底停用', onclick: () => stop(true) }, '回到原样')),
        (pillEl = h('button', { type: 'button', class: 'capx-m-pill', hidden: '', onclick: () => showNewOnTop() })),
        h('div', { class: 'capx-m-grid' }),
        (statusEl = h('button', { type: 'button', class: 'capx-m-status', onclick: () => { idlePumps = 0; loadingUntil = 0; pumpOnce(true); } }))));
    root.prepend(buildRail());
    // 搜索框里打字时，不让 X 的快捷键（j/k/n…）吃掉按键
    root.querySelector('.capx-m-search input').addEventListener('keydown', (e) => e.stopPropagation());
    document.documentElement.appendChild(root);
    syncColors();
    scroller = root.querySelector('.capx-m-main');
    scroller.addEventListener('scroll', maybeLoadMore, { passive: true });
    renderTabs();
    resizeObs = new ResizeObserver(() => layoutBox());
    resizeObs.observe(document.documentElement);
    layoutBox();
  }

  // 颜色写进单独的 <style>，不写行内样式：换肤会按行内颜色改写元素，写在行内会被它误伤
  let varsEl = null;
  let varsText = '';
  function syncColors() {
    const bodyCs = getComputedStyle(document.body);
    const col = document.querySelector('[data-testid="primaryColumn"]');
    const colBg = col ? getComputedStyle(col).backgroundColor : '';
    const solid = opaque(colBg, opaque(bodyCs.backgroundColor, '#ffffff'));
    // 卡片：沿用主栏颜色（换肤半透明时保留透明度，可透出背景图），完全透明时用不透明色
    const card = /rgba\([^)]*,\s*0\)/.test(colBg) || !colBg ? solid : colBg;
    const bg = opaque(bodyCs.backgroundColor, solid);
    const img = bodyCs.backgroundImage && bodyCs.backgroundImage !== 'none' ? bodyCs.backgroundImage : 'none';
    const next = `#capx-masonry{--capx-m-card:${card};--capx-m-solid:${solid};--capx-m-fg:${bodyCs.color};background:${bg} ${img} center / cover fixed no-repeat;}`;
    if (next === varsText) return;
    varsText = next;
    if (!varsEl || !varsEl.isConnected) { varsEl = document.createElement('style'); varsEl.id = 'capx-masonry-vars'; document.documentElement.appendChild(varsEl); }
    varsEl.textContent = next;
  }

  /** 每次引擎校准时调用：处理路由（进出首页）、采集新推文、按需加载 */
  function tick() {
    if (!on) return;
    if (!routeOk()) { hide(); return; }
    mount();
    if (hiddenForNav) { hiddenForNav = false; }
    show();
    syncColors();
    if (harvest() && tabsEl && !tabsEl.childElementCount) renderTabs();
    updateNewPill();
    maybeLoadMore();
  }

  function start() {
    on = true;
    document.documentElement.setAttribute('data-capx-masonry', '');
    tick();
  }

  /** userExit=true：用户点了「回到原样」，只在本次页面会话里关掉 */
  function stop(userExit = false) {
    on = false;
    document.documentElement.removeAttribute('data-capx-masonry');
    if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
    if (pump) { clearInterval(pump); pump = null; }
    statusEl = null; pillEl = null;
    if (root) { root.remove(); root = null; scroller = null; tabsEl = null; }
    if (varsEl) { varsEl.remove(); varsEl = null; varsText = ''; }
    cols = []; colCount = 0; cards.clear(); order.length = 0;
    if (userExit) window.scrollTo(0, 0);
    stopped = userExit;
  }
  let stopped = false;

  return {
    start, stop, tick,
    get on() { return on; },
    get userStopped() { return stopped; },
  };
}
