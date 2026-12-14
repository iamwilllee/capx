import { blockPrefix, blockedCreators } from '../lib/galleryBlocks';
import { webLink } from '../lib/xProfile';
import { loadStore, stateOf, updateState } from '../lib/recipe';

const paths = {
  close: 'M6 6L18 18M6 18L18 6',
  save: 'M6 4Q6 3 7 3H17Q18 3 18 4V21L12 17L6 21Z',
  play: 'M7 4L20 12L7 20Z',
  pause: 'M8 5V19M16 5V19',
  fold: 'M5 15L12 8L19 15',
  next: 'M9 5L16 12L9 19',
  back: 'M15 5L8 12L15 19',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21',
  shuffle: 'M3 6H6C11 6 13 18 18 18H21M18 15L21 18L18 21M3 18H6Q8 18 10 15M14 9Q16 6 18 6H21M18 3L21 6L18 9',
  verified: 'M5 12L10 17L19 7',
};
function icon(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[kind]);
  svg.append(path);
  return svg;
}

// Fetch only visible media. Shared requests also cover cards moving between rails.
const pending = new Map();
const media = new WeakMap();
function loadVisible(entries, observer) {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting || !target.isConnected) continue;
    observer.unobserve(target);
    const image = media.get(target);
    if (!pending.has(image))
      pending.set(
        image,
        chrome.runtime
          .sendMessage({ type: 'capx:gallery', image })
          .catch(() => null)
          .finally(() => pending.delete(image)),
      );
    pending.get(image).then((url) => {
      if (url && target.isConnected) target.src = url;
    });
  }
}
function localRows(source, state) {
  switch (source) {
    case 'favorites':
      return state.follows.map((f) => ({ name: f.name || f.key, handle: f.key }));
    case 'topics':
      return (state.topics ?? []).map((name) => ({
        name,
        subtitle: 'X 搜索',
        url: 'https://x.com/search?q=' + encodeURIComponent(name),
      }));
    case 'collection':
    case 'quick-links': {
      const links = source === 'collection' ? state.collection : state.shortcuts;
      return (links ?? []).flatMap((item) => {
        const url = webLink(item.url);
        return url ? [{ name: item.title, subtitle: new URL(url).hostname, bio: item.description, url }] : [];
      });
    }
    default:
      return [];
  }
}

// Only creator panels share visibility. Keep the choice out of recipe revisions.
const foldKey = 'capxCreatorPanelsCollapsed';
const autoKey = 'capxCreatorAutoPage';
const intervalSeconds = 15;
const panels = new WeakMap();
let autoPage;
let pageTimer;
let collapsed;
let initialized = false;

function creatorPanels() {
  return Array.from(document.querySelectorAll('.capx-gallery[data-source="creators"]'))
    .filter(root => panels.has(root));
}

// One clock for both rails. Resolve the mounted panels on each tick so a
// route change or a recipe preview cannot keep a detached panel alive.
function restartTimer() {
  clearTimeout(pageTimer);
  if (!autoPage || collapsed || document.hidden) return;
  pageTimer = setTimeout(() => {
    const roots = creatorPanels();
    if (!roots.length || document.hidden || collapsed) return;
    const busy = roots.some(root => !root.getClientRects().length ||
      root.matches(':hover') || root.querySelector('dialog[open], .cg-search:not([hidden]), .cg-body :focus-visible'));
    if (!busy) for (const root of roots) panels.get(root).advance();
    restartTimer();
  }, intervalSeconds * 1000);
}

function setAutoPage(value) {
  autoPage = value;
  for (const root of creatorPanels()) panels.get(root).updateAuto();
  restartTimer();
}

function setCollapsed(value, persist = false) {
  collapsed = value;
  if (side) {
    side.hidden = value;
    if (value) selectCreator();
  }
  for (const root of creatorPanels()) panels.get(root).updateFold(value);
  restartTimer();
  if (persist) void chrome.storage.local.set({ [foldKey]: value }).catch(() => {});
}

let blocked = new Set();
let blocksReady;
let side, sideImages, selected, follows;
let recent = [];
let showRecent = false;

function updateSelection() {
  for (const root of creatorPanels()) {
    for (const link of root.querySelectorAll('[data-creator]')) {
      link.toggleAttribute('data-selected', !!side && link.dataset.creator === selected);
      if (side) link.removeAttribute('aria-haspopup');
      else link.setAttribute('aria-haspopup', 'dialog');
    }
  }
}

function selectCreator(key) {
  selected = key;
  if (key) recent = [key, ...recent.filter(k => k !== key)].slice(0, 8);
  refreshSide();
}

function refreshSide() {
  if (!side) return;
  sideImages.disconnect();
  const panel = creatorPanels().map(root => panels.get(root)).find(p => p.ready());
  panel?.renderSide();
  updateSelection();
}

export function syncGallerySidebar(h, state, slot) {
  if (!slot) {
    side?.remove();
    sideImages?.disconnect();
    side = selected = follows = undefined;
    if (!state) {
      recent = [];
      showRecent = false;
    }
    return;
  }
  if (!side) {
    side = h('section', { class: 'capx-r-widget cg-side', 'aria-label': '画廊速览' });
    sideImages = new IntersectionObserver(loadVisible);
  }
  if (side.parentElement !== slot.parent || side.nextElementSibling !== slot.before)
    slot.parent.insertBefore(side, slot.before);
  if (side.hidden !== !!collapsed) side.hidden = !!collapsed;
  if (follows !== state.follows) {
    follows = state.follows;
    refreshSide();
  }
}

function changeBlocks(changes) {
  let changed = false;
  for (const [name, change] of Object.entries(changes)) {
    if (!name.startsWith(blockPrefix)) continue;
    const key = name.slice(blockPrefix.length);
    if (change.newValue) blocked.add(key);
    else blocked.delete(key);
    changed = true;
  }
  if (!changed) return;
  recent = recent.filter(k => !blocked.has(k));
  if (blocked.has(selected)) selected = undefined;
  for (const root of creatorPanels()) {
    const dialog = root.querySelector('dialog[open]');
    if (dialog && blocked.has(dialog.dataset.handle)) dialog.close();
    const panel = panels.get(root);
    if (panel.ready()) panel.render();
  }
  refreshSide();
}

function initGalleryControls() {
  if (initialized) return;
  initialized = true;
  blocksReady = blockedCreators().then(keys => { blocked = new Set(keys); });
  document.addEventListener('visibilitychange', restartTimer);
  window.navigation?.addEventListener('currententrychange', restartTimer);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (Object.keys(changes).some(k => k.startsWith(blockPrefix))) void blocksReady.then(() => changeBlocks(changes));
    if (changes[autoKey]) setAutoPage(changes[autoKey].newValue === true);
    if (changes[foldKey]) setCollapsed(changes[foldKey].newValue === true);
  });
  void chrome.storage.local.get([foldKey, autoKey]).then(data => {
    if (autoPage === undefined) setAutoPage(data[autoKey] === true);
    if (collapsed === undefined) setCollapsed(data[foldKey] === true);
  }).catch(() => {
    if (collapsed === undefined) setCollapsed(false);
  });
  window.addEventListener('keydown', e => {
    if (e.code !== 'KeyG' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey ||
        e.isComposing || !e.isTrusted || !creatorPanels().some(root => root.getClientRects().length)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) setCollapsed(!collapsed, true);
  }, true);
}

export function galleryPanel(panel, h, inst, edge) {
  const images = new IntersectionObserver(loadVisible);
  const { source, title, sort, limit: size, search: searchable } = panel;
  const isList = panel.type === 'list';
  const type = isList ? 'gallery-rank' : 'gallery-discover';
  const isArchive = source === 'creators';
  const drawer = isArchive && edge;
  const random = sort === 'random';
  const root = h('section', { class: 'capx-gallery', 'data-gallery': type, 'data-source': source });
  if (isArchive && !isList) root.style.setProperty('--cg-rows', String(size));
  const list = h('div', { class: 'cg-list' });
  const status = h('span', { class: 'cg-status', role: 'status' }, '正在读取…');
  const button = (label, kind, fn) =>
    h('button', { type: 'button', 'aria-label': label, title: label, onclick: fn }, icon(kind));
  const body = h('div', { class: 'cg-body' });
  const arrow = drawer === 'left' ? 'back' : drawer === 'right' ? 'next' : 'fold';
  const fold = button('收起' + title, arrow, () => {
    if (isArchive) setCollapsed(!collapsed, true);
    else updateFold(!body.hidden);
  });
  function updateFold(hidden) {
    const dialog = root.querySelector('dialog[open]');
    if (hidden && dialog) {
      dialog.close();
      fold.focus({ preventScroll: true });
    }
    if (drawer) {
      if (hidden && root.contains(document.activeElement)) fold.focus({ preventScroll: true });
      body.inert = hidden;
      root.dataset.drawer = hidden ? 'closed' : 'open';
    } else body.hidden = hidden;
    fold.setAttribute('aria-expanded', String(!hidden));
    const label = (hidden ? '展开' : '收起') + (isArchive ? '全部画廊' : title);
    fold.title = label + (isArchive ? ' (Alt + Shift + G)' : '');
    fold.setAttribute('aria-label', label);
  }
  const auto = button('自动翻页', 'play', () => {
    setAutoPage(!autoPage);
    void chrome.storage.local.set({ [autoKey]: autoPage }).catch(() => {});
  });
  function updateAuto() {
    const label = autoPage ? '暂停两侧自动翻页' : '开启两侧自动翻页';
    auto.title = label + '（每 ' + intervalSeconds + ' 秒）';
    auto.setAttribute('aria-label', label);
    auto.setAttribute('aria-pressed', String(!!autoPage));
    auto.replaceChildren(icon(autoPage ? 'pause' : 'play'));
  }
  if (isArchive) {
    initGalleryControls();
    panels.set(root, { updateFold, updateAuto, render, renderSide, ready: () => rows.length, advance: () => turn(1) });
    updateAuto();
    root.addEventListener('pointerleave', restartTimer);
    root.addEventListener('click', restartTimer);
    root.addEventListener('focusout', restartTimer);
    // Avoid flashing thumbnails before the saved preference arrives.
    updateFold(collapsed ?? true);
  } else updateFold(false);

  let rows = [],
    page = 0,
    query = '';
  const previous = button('上一页', 'back', () => turn(-1));
  const next = button(random ? '换一批' : '下一页', random ? 'shuffle' : 'next', () => turn(1));
  const search = h('input', {
    type: 'search',
    placeholder: isArchive ? '昵称或 @账号' : '搜索' + title,
    'aria-label': '搜索' + title,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const closeSearch = button('关闭搜索', 'close', () => finishSearch());
  const field = h('div', { class: 'cg-search', hidden: '' }, icon('search'), search, closeSearch);
  let previousPage = 0, previousScroll = 0;
  const toggleSearch = button(isArchive ? '搜索博主' : '搜索' + title, 'search', () => {
    previousPage = page;
    previousScroll = body.scrollTop;
    const paper = getComputedStyle(document.body).backgroundColor;
    field.style.setProperty('--cg-paper', paper.startsWith('rgb(') ? paper : 'Canvas');
    field.hidden = false;
    search.focus({ preventScroll: true });
  });
  toggleSearch.className = 'cg-open-search';
  function finishSearch() {
    field.hidden = true;
    search.value = query = '';
    page = previousPage;
    render();
    body.scrollTop = previousScroll;
    toggleSearch.focus({ preventScroll: true });
    if (isArchive) restartTimer();
  }
  function filter() {
    query = search.value.trim().replace(/^@/, '').toLowerCase();
    page = 0;
    render();
    body.scrollTop = 0;
  }
  search.addEventListener('input', filter);
  search.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key !== 'Escape' || e.isComposing) return;
    e.preventDefault();
    if (search.value) {
      search.value = '';
      filter();
    } else finishSearch();
  });
  root.append(
    h(
      'div',
      { class: 'cg-title' },
      drawer === 'right' ? fold : null,
      h('strong', {}, title),
      isArchive ? auto : null,
      searchable ? toggleSearch : null,
      searchable ? field : null,
      random ? null : previous,
      next,
      drawer === 'right' ? null : fold,
    ),
    body,
  );
  body.append(status, list);

  function photo(key, cls, placeholder = '', observer = images) {
    const box = h('span', { class: cls }, placeholder);
    if (key) {
      const img = h('img', { alt: '', decoding: 'async' });
      media.set(img, key);
      box.append(img);
      observer.observe(img);
    }
    return box;
  }

  function renderSide() {
    const people = new Map(filteredRows().map(p => [p.handle.toLowerCase(), p]));
    const person = people.get(selected);
    const keys = showRecent ? recent : follows.map(f => f.key);
    const items = keys.filter(key => people.has(key));
    const tab = (label, value) => h('button', {
      type: 'button', 'aria-pressed': String(showRecent === value),
      onclick: () => { showRecent = value; refreshSide(); },
    }, label);
    const list = h('div', { class: 'cg-shortcuts' });
    for (const key of items) {
      const p = people.get(key);
      list.append(h('button', {
        type: 'button', 'aria-pressed': String(selected === key), onclick: () => selectCreator(key),
      }, photo(p.avatar, 'cg-mini', Array.from(p.name)[0], sideImages),
      h('b', {}, p.name), h('small', {}, '@' + p.handle)));
    }
    if (!items.length) list.append(h('p', {}, showRecent ? '点开博主后，会在这里保留最近 8 位。' : '点卡片上的书签，把常看的博主留在这里。'));
    side.replaceChildren(person ? details(person) : h('div', { class: 'cg-hint' },
      h('strong', {}, '博主速览'), h('p', {}, '单击两侧卡片看详情，双击打开 X 主页。')),
      h('div', { class: 'cg-tabs' }, tab('我的常看', false), tab('最近看过', true)), list);
  }

  function details(p, link) {
    const key = p.handle.toLowerCase();
    const dialog = h(link ? 'dialog' : 'div', { class: 'cg-detail', 'data-handle': key, 'aria-label': p.name + ' 的博主详情' });
    const close = button('关闭详情', 'close', () => link ? dialog.close() : selectCreator());
    const block = h('button', {
      type: 'button', class: 'cg-block', title: '仅从本机画廊隐藏，可在插件中恢复',
      onclick: async e => {
        if (!e.isTrusted || block.disabled) return;
        block.disabled = true;
        try {
          await chrome.storage.local.set({ [blockPrefix + key]: true });
        } catch {
          block.disabled = false;
          block.textContent = '拉黑失败，重试';
        }
      },
    }, '画廊拉黑');
    const hideAll = button('收起全部画廊', 'fold', () => setCollapsed(true, true));
    hideAll.className = 'cg-hide-all';
    const image = (type, key) => {
      const src = link?.querySelector('.cg-' + type + ' img')?.getAttribute('src');
      const cls = 'cg-detail-' + type;
      if (!src) return photo(key, cls, type === 'avatar' ? Array.from(p.name)[0] : '', link ? images : sideImages);
      return h('span', { class: cls }, h('img', { alt: '', src }));
    };
    const name = h('strong', {}, p.name);
    if (p.verified) name.append(h('i', { title: '归档时已认证' }, icon('verified')));
    dialog.append(
      image('cover', p.cover),
      close,
      ...(link ? [hideAll] : []),
      h(
        'div',
        { class: 'cg-detail-body' },
        image('avatar', p.avatar),
        name,
        p.protected ? h('small', {}, '归档时为受保护账号') : null,
        h('div', { class: 'cg-detail-handle' }, '@' + p.handle),
        h('p', {}, p.bio || '暂无简介'),
        h(
          'div',
          { class: 'cg-detail-footer' },
          h('span', {}, p.followers.toLocaleString('zh-CN') + ' 粉丝 · 归档数据'),
          block,
          link ? null : saveButton(p),
          h('a', { href: 'https://x.com/' + p.handle }, '查看 X 主页'),
        ),
      ),
    );
    if (!link) return dialog;
    dialog.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    root.append(dialog);
    dialog.showModal();
  }

  function creator(p) {
    const key = p.handle?.toLowerCase();
    const number =
      p.followers >= 10000 ? Number((p.followers / 10000).toFixed(1)) + '万' : String(p.followers);
    const name = h('b', {}, h('span', {}, p.name));
    if (p.verified) name.append(h('i', { title: '归档时已认证' }, icon('verified')));
    if (p.protected) name.append(' 🔒');
    const bio = h(
      'span',
      { class: 'cg-bio' },
      [isArchive && number + ' 粉丝', p.bio].filter(Boolean).join(' · '),
    );
    const link = h(
      'a',
      {
        href: p.url || 'https://x.com/' + encodeURIComponent(p.handle),
        ...(isArchive ? { 'aria-haspopup': 'dialog' } : { target: '_blank' }),
        rel: 'noopener noreferrer',
      },
      isList ? null : photo(p.cover, 'cg-cover'),
      h(
        'span',
        { class: 'cg-identity' },
        !isList && !isArchive
          ? null
          : photo(p.avatar, 'cg-avatar', Array.from(p.handle || p.name)[0]?.toUpperCase()),
        h('span', { class: 'cg-person' }, name, h('small', {}, p.subtitle || '@' + p.handle)),
      ),
      bio,
    );
    if (!isArchive) return h('div', { class: 'cg-entry' }, link);
    link.dataset.creator = key;
    if (side) {
      link.removeAttribute('aria-haspopup');
      link.toggleAttribute('data-selected', selected === key);
    }
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!side?.getClientRects().length) details(p, link);
      else if (event.detail === 2) location.assign('https://x.com/' + p.handle);
      else selectCreator(key);
    });
    return h('div', { class: 'cg-entry' }, link, saveButton(p));
  }

  function saveButton(p) {
    const key = p.handle.toLowerCase();
    const save = button('常看博主 @' + p.handle, 'save', async (e) => {
      if (!e.isTrusted || save.disabled) return;
      save.disabled = true;
      try {
        const { follows } = stateOf(await loadStore(), 'x');
        const exists = follows.some((f) => f.key === key);
        await updateState('x', {
          follows: exists
            ? follows.filter((f) => f.key !== key)
            : [...follows, { key, name: p.name, addedAt: Date.now() }],
        });
        save.setAttribute('aria-pressed', String(!exists));
      } catch {
        status.textContent = '保存失败，请重试';
      } finally {
        save.disabled = false;
      }
    });
    save.dataset.museSave = key;
    save.setAttribute('aria-pressed', String(inst.st.follows.some((f) => f.key === key)));
    return save;
  }

  function filteredRows() {
    return isArchive ? rows.filter(p => !blocked.has(p.handle.toLowerCase())) : rows;
  }
  function filtered() {
    const available = filteredRows();
    return query
      ? available.filter((p) =>
          [p.name, p.handle, p.subtitle, p.bio].filter(Boolean).join(' ').toLowerCase().includes(query),
        )
      : available;
  }
  function turn(step) {
    const pages = Math.ceil(filtered().length / size);
    if (pages < 2) return;
    page = (page + step + pages) % pages;
    render();
  }
  function render() {
    const pool = filtered();
    page = Math.min(page, Math.max(0, Math.ceil(pool.length / size) - 1));
    previous.hidden = next.hidden = pool.length <= size;
    status.textContent = pool.length ? '' : rows.length ? '没有匹配结果' : '暂无内容，请在 Capx 中添加数据';
    images.disconnect();
    list.replaceChildren(...pool.slice(page * size, page * size + size).map(creator));
  }
  async function load() {
    status.textContent = '正在读取…';
    if (isArchive) {
      const [data] = await Promise.all([chrome.runtime.sendMessage({ type: 'capx:gallery' }), blocksReady])
        .catch(() => [null]);
      if (!root.isConnected) return;
      if (!data?.rows?.length) {
        status.replaceChildren(h('button', { onclick: load }, '重新读取'));
        return;
      }
      rows = data.rows;
    } else rows = localRows(source, inst.st);
    if (sort === 'alphabetical') rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'followers') rows.sort((a, b) => b.followers - a.followers);
    if (random) {
      for (let i = rows.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
      if (!isList) rows.sort((a, b) => Number(!!b.cover) - Number(!!a.cover));
    }
    render();
    if (isArchive) { refreshSide(); restartTimer(); }
  }
  void load();
  return root;
}
