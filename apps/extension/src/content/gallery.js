import { webLink } from '../lib/xProfile';
import { loadStore, stateOf, updateState } from '../lib/recipe';

const paths = {
  close: 'M6 6L18 18M6 18L18 6',
  save: 'M6 4Q6 3 7 3H17Q18 3 18 4V21L12 17L6 21Z',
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
const panels = new WeakMap();
let collapsed;
let initialized = false;

function creatorPanels() {
  return Array.from(document.querySelectorAll('.capx-gallery[data-source="creators"]'))
    .filter(root => panels.has(root));
}

function setCollapsed(value, persist = false) {
  collapsed = value;
  for (const root of creatorPanels()) panels.get(root)(value);
  if (persist) void chrome.storage.local.set({ [foldKey]: value }).catch(() => {});
}

function initFold() {
  if (initialized) return;
  initialized = true;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[foldKey]) setCollapsed(changes[foldKey].newValue === true);
  });
  void chrome.storage.local.get(foldKey).then(data => {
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
  if (isArchive) {
    initFold();
    panels.set(root, updateFold);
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
    hidden: '',
  });
  search.addEventListener('input', () => {
    query = search.value.trim().replace(/^@/, '').toLowerCase();
    page = 0;
    render();
  });
  search.addEventListener('keydown', (e) => e.stopPropagation());
  const toggleSearch = button(isArchive ? '搜索博主' : '搜索' + title, 'search', () => {
    search.hidden = !search.hidden;
    if (!search.hidden) search.focus();
    else {
      search.value = '';
      query = '';
      page = 0;
      render();
    }
  });
  root.append(
    h(
      'div',
      { class: 'cg-title' },
      drawer === 'right' ? fold : null,
      h('strong', {}, title),
      searchable ? toggleSearch : null,
      random ? null : previous,
      next,
      drawer === 'right' ? null : fold,
    ),
    body,
  );
  body.append(search, status, list);

  function photo(key, cls, placeholder = '') {
    const box = h('span', { class: cls }, placeholder);
    if (key) {
      const img = h('img', { alt: '', decoding: 'async' });
      media.set(img, key);
      box.append(img);
      images.observe(img);
    }
    return box;
  }

  // Keep the dialog with its panel so undoing a preview also removes the modal.
  function showDetails(p, link) {
    const dialog = h('dialog', { class: 'cg-detail', 'aria-label': p.name + ' 的博主详情' });
    const close = button('关闭详情', 'close', () => dialog.close());
    const hideAll = button('收起全部画廊', 'fold', () => setCollapsed(true, true));
    hideAll.className = 'cg-hide-all';
    const image = (type, key) => {
      const src = link.querySelector('.cg-' + type + ' img')?.getAttribute('src');
      const cls = 'cg-detail-' + type;
      if (!src) return photo(key, cls, type === 'avatar' ? Array.from(p.name)[0] : '');
      return h('span', { class: cls }, h('img', { alt: '', src }));
    };
    const name = h('strong', {}, p.name);
    if (p.verified) name.append(h('i', { title: '归档时已认证' }, icon('verified')));
    dialog.append(
      image('cover', p.cover),
      close,
      hideAll,
      h(
        'div',
        { class: 'cg-detail-body' },
        image('avatar', p.avatar),
        name,
        h('div', { class: 'cg-detail-handle' }, '@' + p.handle),
        h('p', {}, p.bio || '暂无简介'),
        h(
          'div',
          { class: 'cg-detail-footer' },
          h('span', {}, p.followers.toLocaleString('zh-CN') + ' 粉丝 · 归档数据'),
          h('a', { href: link.href }, '查看 X 主页'),
        ),
      ),
    );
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
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      showDetails(p, link);
    });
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
    return h('div', { class: 'cg-entry' }, link, save);
  }

  function filtered() {
    return query
      ? rows.filter((p) =>
          [p.name, p.handle, p.subtitle, p.bio].filter(Boolean).join(' ').toLowerCase().includes(query),
        )
      : rows;
  }
  function turn(step) {
    const pages = Math.ceil(filtered().length / size);
    if (pages < 2) return;
    page = (page + step + pages) % pages;
    render();
  }
  function render() {
    const pool = filtered();
    previous.hidden = next.hidden = pool.length <= size;
    status.textContent = pool.length ? '' : rows.length ? '没有匹配结果' : '暂无内容，请在 Capx 中添加数据';
    images.disconnect();
    list.replaceChildren(...pool.slice(page * size, page * size + size).map(creator));
  }
  async function load() {
    status.textContent = '正在读取…';
    if (isArchive) {
      const data = await chrome.runtime.sendMessage({ type: 'capx:gallery' }).catch(() => null);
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
  }
  void load();
  return root;
}
