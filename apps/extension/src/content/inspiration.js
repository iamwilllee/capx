import { ideaPrefix as prefix } from '../lib/ideas';
const isXItem = key => key.startsWith(prefix) && !key.startsWith(prefix + 'web-');
const controls = new WeakMap();
const panels = new WeakMap();
const bookmarks = new Map();
let recent = [];
let started = false;
let signature = '';
let feed = [];
const roots = () => [...document.querySelectorAll('.capx-gallery')].filter((el) => panels.has(el));
function refresh() {
  for (const el of roots()) panels.get(el)();
}
async function start() {
  if (started) return;
  started = true;
  const local = chrome.storage.local;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let dirty = false;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (!isXItem(key)) continue;
      if (newValue) bookmarks.set(key, newValue);
      else bookmarks.delete(key);
      dirty = true;
    }
    if (dirty) refresh();
  });
  const keys = local.getKeys ? await local.getKeys() : Object.keys(await local.get(null));
  const saved = await local.get(keys.filter((k) => isXItem(k)));
  for (const [k, item] of Object.entries(saved)) if (isXItem(k)) bookmarks.set(k, item);
  refresh();
}
export function readPost(node) {
  const path = node.querySelector('a[href*="/status/"] time')?.closest('a')?.getAttribute('href');
  const match = path?.match(/^\/(\w{1,15})\/status\/(\d{1,22})\/?$/);
  if (!match || !node.getClientRects().length) return;
  const [, handle, id] = match;
  const img = node.querySelector('[data-testid=tweetPhoto] img');
  const src = img?.currentSrc || img?.src;
  const cover =
    img?.getClientRects().length && /^https:\/\/pbs\.twimg\.com\/media\/[\w.-]+(?:\?[\w=&%-]+)?$/.test(src)
      ? src
      : '';
  const name =
    node.querySelector('[data-testid=tweetText]')?.innerText.trim().slice(0, 280) ||
    (cover ? '图片' : '帖子');
  return {
    id,
    handle,
    name,
    cover,
    url: 'https://x.com/' + handle + '/status/' + id,
    subtitle: '@' + handle,
  };
}
function saveControl(h, item, label, onError) {
  const key = prefix + item.id;
  const button = h('button', {
    type: 'button',
    class: 'capx-pin',
    onclick: async (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (!e.isTrusted || button.disabled) return;
      button.disabled = true;
      try {
        if (bookmarks.has(key)) {
          const saved = bookmarks.get(key);
          if (saved.note || saved.tags?.length || saved.bookmark || saved.like) {
            update();
            return;
          }
          await chrome.storage.local.remove(key);
          bookmarks.delete(key);
        } else {
          const value = { ...item, at: Date.now() };
          await chrome.storage.local.set({ [key]: value });
          bookmarks.set(key, value);
        }
        refresh();
        update();
      } catch {
        onError();
      } finally {
        button.disabled = false;
      }
    },
  });
  function update() {
    const item = bookmarks.get(key);
    const saved = !!item;
    if (item && (item.note || item.tags?.length || item.bookmark || item.like)) {
      button.title = '请在灵感库管理带有笔记或 X 标记的记录';
      button.setAttribute('aria-pressed', 'true');
      button.textContent = '已收录';
      button.disabled = true;
      return;
    }
    const text = (saved ? '取消收藏' : '收藏') + label;
    button.title = text;
    button.setAttribute('aria-label', text);
    button.setAttribute('aria-pressed', String(saved));
    button.textContent = saved ? '已收藏' : '＋ 收藏';
  }
  update();
  return button;
}

export function syncInspiration(h) {
  const active = h && roots().length;
  if (!active) {
    document.querySelectorAll('.capx-post-pin').forEach((b) => { if (controls.has(b)) b.remove(); });
    signature = '';
    feed = [];
    recent = [];
    return;
  }
  const items = new Map();
  for (const node of document.querySelectorAll('[data-testid=primaryColumn] article[data-testid=tweet]')) {
    const item = readPost(node);
    const old = [...node.querySelectorAll('.capx-post-pin')].find(b => controls.has(b));
    if (!item) {
      old?.remove();
      continue;
    }
    items.set(item.id, item);
    if (node.querySelector('[data-testid=bookmark],[data-testid=removeBookmark]')) {
      old?.remove();
      continue;
    }
    const saved = bookmarks.has(prefix + item.id);
    if (
      old && controls.get(old) === JSON.stringify(item) &&
      old.getAttribute('aria-pressed') === String(saved)
    )
      continue;
    old?.remove();
    const btn = saveControl(h, item, '帖子', () => {
      btn.textContent = '重试';
    });
    btn.classList.add('capx-post-pin');
    controls.set(btn, JSON.stringify(item));
    (node.querySelector('[role=group]') || node).append(btn);
  }
  const next = JSON.stringify([...items.values()]);
  if (next === signature) return;
  signature = next;
  feed = [...items.values()];
  refresh();
}
export function bindInspiration(root, source, display) {
  signature = '';
  panels.set(root, () => {
    const saved = [...bookmarks.values()].sort((a, b) => b.at - a.at);
    const photos = feed.filter((p) => p.cover);
    if (source === 'inspiration') {
      display(saved.length ? saved : feed, saved.length ? '' : '当前帖子 · 点「＋ 收藏」留在这里');
    } else {
      const unique = new Map([...photos, ...recent, ...saved].map((p) => [p.id, p]));
      display(
        [...unique.values()],
        saved.length || recent.length ? '收藏、最近速览与当前图片' : '当前信息流的图片',
      );
    }
  });
  void start().catch(() => display([], '读取收藏失败，请刷新重试'));
}
export function inspirationCard(h, root, p, link, error) {
  const preview = () => {
    const dialog = h('dialog', { class: 'cg-detail', 'aria-label': '灵感速览' });
    const author = {
      id: 'author-' + p.handle.toLowerCase(),
      name: '@' + p.handle,
      handle: p.handle,
      subtitle: '博主',
      url: 'https://x.com/' + p.handle,
    };
    const photo = p.cover ? h('img', { src: p.cover, alt: '', referrerpolicy: 'no-referrer' }) : null;
    dialog.append(
      h('div', { class: 'cg-detail-cover' }, photo),
      h('button', { type: 'button', 'aria-label': '关闭速览', onclick: () => dialog.close() }, '×'),
      h(
        'div',
        { class: 'cg-detail-body' },
        h('p', {}, p.name),
        h(
          'div',
          { class: 'cg-detail-footer' },
          h(
            'a',
            { href: p.url, target: '_blank', rel: 'noopener noreferrer' },
            p.id.startsWith('author-') ? '查看主页' : '查看原帖',
          ),
          p.id.startsWith('author-')
            ? null
            : h('div', {}, '@' + p.handle, saveControl(h, author, '博主', error)),
        ),
      ),
    );
    dialog.onclose = () => {
      dialog.remove();
      refresh();
    };
    root.append(dialog);
    dialog.showModal();
    recent = [p, ...recent.filter((r) => r.id !== p.id)].slice(0, 8);
  };
  link.addEventListener('click', (e) => {
    if (!e.isTrusted || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    preview();
  });
  return h('div', { class: 'cg-entry' }, link, saveControl(h, p, '灵感', error));
}
