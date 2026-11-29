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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 把被盖住的站点页面往下滚一段，并补发一次滚动事件（页面被覆盖层挡住时，浏览器不一定及时派发） */
function stepDown(screens) {
  window.scrollBy(0, Math.round(window.innerHeight * screens));
  window.dispatchEvent(new Event('scroll'));
}

export function createMasonry() {
  let on = false;
  let root = null;
  let scroller = null;
  let colCount = 0;
  const cards = new Map(); // id -> { data, el, seen }
  const order = [];
  /** 分块：新推文插在最上面单独一块，下面原有的卡片不重新排列。最后一块接收往下加载的内容 */
  let sections = [];
  let divider = null;      // 「以上是新推文 · 快速跳过已浏览」分隔线，只保留最新一条
  let collecting = false;  // 正在后台采集新推文时，暂停常规采集（否则新推文会被追加到底部）
  let seenObs = null;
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

  function makeSection(ids = []) {
    const el = h('div', { class: 'capx-m-section' });
    const sec = { ids, el, cols: [] };
    fillSection(sec);
    return sec;
  }

  function fillSection(sec) {
    sec.el.textContent = '';
    sec.cols = Array.from({ length: colCount || 2 }, () => sec.el.appendChild(h('div', { class: 'capx-m-col' })));
    for (const id of sec.ids) { const c = cards.get(id); if (c) placeIn(sec, c.el); }
  }

  function rebuildColumns(n) {
    colCount = n;
    const grid = root.querySelector('.capx-m-grid');
    if (!sections.length) { sections = [makeSection()]; grid.appendChild(sections[0].el); return; }
    for (const sec of sections) fillSection(sec);
  }

  function placeIn(sec, el) {
    let best = sec.cols[0];
    for (const c of sec.cols) if (c.offsetHeight < best.offsetHeight) best = c;
    best.appendChild(el);
  }

  function place(el) { placeIn(sections[sections.length - 1], el); }

  /** 卡片在屏幕上露出一大半就算看过（只记在当前页面里） */
  function watchSeen(el, id) {
    if (!seenObs) {
      seenObs = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const c = cards.get(e.target.dataset.id);
          if (c) c.seen = true;
          e.target.dataset.seen = '1';
          seenObs.unobserve(e.target);
        }
      }, { root: scroller, threshold: 0.6 });
    }
    el.dataset.id = id;
    seenObs.observe(el);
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
    // 只认显示着的：X 有时会把隐藏的提示留在页面里
    const shown = (b) => b && !b.hidden && b.getClientRects().length > 0;
    const p = document.querySelector('[data-testid="primaryColumn"] [data-testid="pillLabel"]')?.closest('button');
    if (shown(p)) return p;
    return [...document.querySelectorAll('[data-testid="primaryColumn"] button[aria-label]')]
      .find((b) => shown(b) && /新的帖子|new post/i.test(b.getAttribute('aria-label') || '')) || null;
  }

  function onFollowing() {
    const sel = document.querySelector(X_CONFIG.tabs + '[aria-selected="true"]');
    const all = [...document.querySelectorAll(X_CONFIG.tabs)];
    return !!sel && all.indexOf(sel) === 1;
  }

  // 和 X 一样：有新推文时顶部浮出提示，不点不打扰
  let pillEl = null;
  let flashUntil = 0;
  // 「为你推荐」里 X 的浮动提示几乎一直在：刷新之后先安静一段时间，免得一直提示却拿不到新的
  let quietUntil = 0;
  function updateNewPill() {
    if (!pillEl || Date.now() < flashUntil) return;
    if (Date.now() < quietUntil && !newPostsCell()) { pillEl.hidden = true; return; }
    const btn = collecting ? null : (newPostsCell() || newPostsPill());
    if (!btn) { pillEl.hidden = true; return; }
    const n = (text(btn).match(/\d+/) || [''])[0];
    pillEl.textContent = n ? `↑ ${n} 条新推文` : '↑ 有新推文';
    pillEl.hidden = false;
  }

  function idOfCell(cell) {
    const a = cell.querySelector('article a[href*="/status/"] time')?.closest('a');
    return (a?.getAttribute('href') || '').match(/\/status\/(\d+)/)?.[1] || null;
  }

  /**
   * 点 X 的「显示 N 帖子」，然后在后台把被盖住的 X 页面一屏一屏往下滚，
   * 把新推文全部采回来，直到碰到已经采过的推文为止（X 只渲染视口附近的十几条）。
   */
  async function showNewOnTop() {
    if (collecting || !(newPostsCell() || newPostsPill())) return;
    collecting = true;
    // 等正在进行的加载停下，避免它同时滚动底层页面
    for (let i = 0; i < 20 && pumping; i++) await sleep(50);
    pillEl.textContent = '正在加载新推文…';
    pillEl.disabled = true;
    setStatus('');
    const knownBefore = new Set(cards.keys());
    const fresh = [];
    let expected = 0;
    let dupes = 0;
    let btn = null;
    // 记下底层 X 页面原来的位置：采集完要回到那里，否则接下来的加载要先滚过所有看过的内容
    const savedY = window.scrollY;
    const savedH = document.documentElement.scrollHeight;
    try {
      // 先回到顶部：顶部的「显示 N 帖子」一格最可靠；没有它才点浮动提示
      window.scrollTo(0, 0);
      window.dispatchEvent(new Event('scroll'));
      // 回到顶部后 X 才会渲染那一格「显示 N 帖子」，多等一会儿：有条数才能扫得准
      for (let i = 0; i < 6 && !newPostsCell(); i++) await sleep(250);
      btn = newPostsCell() || newPostsPill();
      // X 的条数（「显示 36 帖子」）：用来决定往下扫多少条
      expected = +((btn && text(btn).match(/\d+/)) || [0])[0];
      if (btn) btn.click();
      // X 点了之后要联网取新推文，通常要一两秒。等到顶部出现没见过的推文、且数量稳定下来再采，
      // 否则会在新推文到达之前就碰到看过的内容，以为已经采完（之前每次只采到一条就是这个原因）
      const unseenOnScreen = () => [...document.querySelectorAll(X_CONFIG.item)]
        .map(idOfCell).filter((id) => id && !knownBefore.has(id)).length;
      let last = -1;
      let stableSince = 0;
      for (let waited = 0; waited < 6000; waited += 250) {
        await sleep(250);
        // 浮动提示点完，X 有时会在顶部再给一格「显示 N 帖子」，也要点
        const cell = newPostsCell();
        if (cell) { expected = expected || +((text(cell).match(/\d+/)) || [0])[0]; cell.click(); last = -1; continue; }
        const n = unseenOnScreen();
        if (n !== last) { last = n; stableSince = waited; continue; }
        if (n > 0 && waited - stableSince >= 750) break;
      }
      // 逐屏往下扫。「为你推荐」里 X 推送的「新」推文常常混着你已经刷到过的（推荐会重复），
      // 而且和旧推文交错排列，所以不能碰到第一条看过的就停：按 X 给的条数扫完；没有条数时，连续 12 条都看过才停。
      const scanned = [];
      let knownRun = 0;
      for (let step = 0; step < 20; step++) {
        for (const cell of document.querySelectorAll(X_CONFIG.item)) {
          if (cell.hasAttribute(HIDE_ATTR)) continue;
          const id = idOfCell(cell);
          if (!id || scanned.includes(id)) continue;
          scanned.push(id);
          if (knownBefore.has(id)) { knownRun++; dupes++; continue; }
          knownRun = 0;
          if (cards.has(id) || fresh.includes(id)) continue;
          const d = extract(cell.querySelector(X_CONFIG.post));
          if (!d || (!d.media && !d.text)) continue;
          const el = card(d);
          cards.set(d.id, { data: d, el, seen: false });
          watchSeen(el, d.id);
          fresh.push(d.id);
        }
        // 没有条数时：至少扫 30 条，且连续 25 条都看过才停（推荐流里新推文常排在十几条旧推文之后）
        if (expected ? scanned.length >= expected : (scanned.length >= 30 && knownRun >= 25)) break;
        stepDown(0.8);
        await sleep(300);
      }
      // 只统计 X 那一批里的重复（扫过头的部分不算）
      if (expected) dupes = Math.max(0, Math.min(dupes, expected - fresh.length));
      // 诊断信息：最近一次刷新扫了多少、拿到多少（不含任何推文内容）
      root.dataset.lastRefresh = JSON.stringify({ expected, scanned: scanned.length, fresh: fresh.length, dupes, clicked: !!btn });
    } finally {
      pillEl.disabled = false;
      pillEl.hidden = true;
      // 新推文插在 X 时间线顶部，把原内容往下推了一段：按页面变高的量补偿
      window.scrollTo(0, savedY + Math.max(0, document.documentElement.scrollHeight - savedH));
      window.dispatchEvent(new Event('scroll'));
      collecting = false;
    }
    quietUntil = Date.now() + (fresh.length ? 30_000 : 120_000);
    if (fresh.length) insertNewSection(fresh, dupes);
    else flashPill(dupes ? `X 推送的 ${dupes} 条你都已经刷到过了` : '没有拿到新推文');
  }

  /** 在提示的位置短暂显示一句话 */
  function flashPill(msg) {
    if (!pillEl) return;
    pillEl.textContent = msg;
    pillEl.hidden = false;
    pillEl.disabled = true;
    flashUntil = Date.now() + 3500;
    setTimeout(() => { if (pillEl) { pillEl.hidden = true; pillEl.disabled = false; } }, 3500);
  }

  function insertNewSection(fresh, dupes = 0) {
    const grid = root.querySelector('.capx-m-grid');
    // 只保留最新一条分隔线
    if (divider) { divider.remove(); divider = null; }
    // 先挂到页面上再分列：没挂上时各列高度都是 0，卡片会全部挤进第一列
    const sec = { ids: fresh, el: h('div', { class: 'capx-m-section' }), cols: [] };
    grid.prepend(sec.el);
    fillSection(sec);
    sections.unshift(sec);
    order.unshift(...fresh);
    const seenBelow = order.filter((id) => !fresh.includes(id) && cards.get(id)?.seen).length;
    if (seenBelow) {
      divider = h('div', { class: 'capx-m-divider' },
        h('span', {}, `以上 ${fresh.length} 条是新的${dupes ? ` · X 推送的另外 ${dupes} 条你已经刷到过，已去重` : ''} · 下面有 ${seenBelow} 条你看过`),
        h('button', { type: 'button', class: 'capx-m-skip', onclick: skipSeen }, '快速跳过已浏览 ↓'));
      sec.el.after(divider);
    } else if (dupes) {
      divider = h('div', { class: 'capx-m-divider' }, h('span', {}, `以上 ${fresh.length} 条是新的 · X 推送的另外 ${dupes} 条你已经刷到过，已去重`));
      sec.el.after(divider);
    }
    if (countEl) countEl.textContent = `${cards.size} 条`;
    // 和 X 一样直接回到顶部（平滑滚动会和紧接着的「快速跳过」抢位置）
    scroller.scrollTo({ top: 0 });
  }

  /**
   * 快速跳过已浏览：跳到分隔线下面「最后一张看过的卡片」的底部。
   * 多列时各列错落，只跳到第一张没看过的卡片的话，旁边几列还会露出看过的内容。
   */
  function skipSeen() {
    if (!divider) return;
    const top = divider.getBoundingClientRect().bottom;
    let seenBottom = top;
    for (const c of cards.values()) {
      if (!c.seen) continue;
      const r = c.el.getBoundingClientRect();
      if (r.top >= top && r.bottom > seenBottom) seenBottom = r.bottom;
    }
    const barH = root.querySelector('.capx-m-bar')?.offsetHeight || 0;
    // 「快速」跳过：直接跳，不做平滑滚动
    scroller.scrollTo({ top: scroller.scrollTop + seenBottom - barH - 8 });
  }

  /** 切换时间线（推荐 / 关注）后清空重来 */
  function reset() {
    cards.clear();
    order.length = 0;
    if (divider) { divider.remove(); divider = null; }
    sections.forEach((sec) => sec.el.remove());
    sections = [];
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
          // 点「主页」：不在顶部先回顶部；已在顶部且有新推文 = 显示新推文（和 X 一致，不清空）
          if (href === '/home') {
            if (scroller.scrollTop > 10) scroller.scrollTo({ top: 0, behavior: 'smooth' });
            else void showNewOnTop();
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
    if (collecting && !prepend) return 0;
    const fresh = [];
    for (const cell of document.querySelectorAll(X_CONFIG.item)) {
      if (cell.hasAttribute(HIDE_ATTR) || cell.closest('#capx-masonry')) continue;
      const art = cell.querySelector(X_CONFIG.post);
      if (!art) continue;
      const d = extract(art);
      if (!d || cards.has(d.id)) continue;
      if (!d.media && !d.text) continue;
      const el = card(d);
      cards.set(d.id, { data: d, el, seen: false });
      watchSeen(el, d.id);
      fresh.push(d.id);
    }
    if (!fresh.length) return 0;
    if (prepend) {
      order.unshift(...fresh);
    } else {
      const last = sections[sections.length - 1];
      for (const id of fresh) { order.push(id); last.ids.push(id); place(cards.get(id).el); }
    }
    while (order.length > MAX_CARDS) {
      const id = order.pop();
      cards.get(id)?.el.remove(); cards.delete(id);
      for (const sec of sections) { const i = sec.ids.indexOf(id); if (i >= 0) sec.ids.splice(i, 1); }
    }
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

  let pumping = false;

  /**
   * 让 X 继续往下加载。逐屏往下滚（每屏之后采集一次），不直接跳到底：
   * X 是虚拟列表，只渲染视口附近的推文，跳过去的那段从来不会被渲染，也就采不到。
   */
  async function pumpOnce(force = false) {
    if (!on || !scroller || !routeOk() || hiddenForNav || collecting || pumping) return;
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
    pumping = true;
    try {
      for (let i = 0; i < 4; i++) {
        if (collecting) break;  // 用户点了「新推文」：让出底层页面的滚动
        const before = window.scrollY;
        stepDown(0.9);
        await sleep(160);
        harvest();
        if (window.scrollY === before) break;  // 已经到底：等 X 加载下一批
      }
    } finally {
      pumping = false;
    }
    // 两次加载至少间隔 1.2 秒，和人快速下滑的频率相当，避免给 X 太大压力
    loadingUntil = Date.now() + 1200;
  }

  function maybeLoadMore() { void pumpOnce(false); }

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
        (pillEl = h('button', { type: 'button', class: 'capx-m-pill', hidden: '', onclick: () => void showNewOnTop() })),
        h('div', { class: 'capx-m-grid' }),
        (statusEl = h('button', { type: 'button', class: 'capx-m-status', onclick: () => { idlePumps = 0; loadingUntil = 0; void pumpOnce(true); } }))));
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
    colCount = 0; cards.clear(); order.length = 0; sections = []; divider = null; collecting = false;
    if (seenObs) { seenObs.disconnect(); seenObs = null; }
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
