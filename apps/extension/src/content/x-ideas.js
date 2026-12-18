import { changeIdea, syncBookmarks, syncLikes } from '../lib/ideas';
import { readPost } from './inspiration.js';

const posts = '[data-testid=primaryColumn] article[data-testid=tweet]';
const actions = {
  bookmark: ['bookmark', true],
  removeBookmark: ['bookmark', false],
  like: ['like', true],
  unlike: ['like', false],
};
const positive = { bookmark: 'removeBookmark', like: 'unlike' };
function historyKind() {
  if (/^\/i\/bookmarks\/?$/.test(location.pathname)) return 'bookmark';
  const profile = document.querySelector('[data-testid=AppTabBar_Profile_Link]')?.getAttribute('href');
  if (profile && location.pathname.toLowerCase() === profile.toLowerCase() + '/likes') return 'like';
}

// Watch only the clicked post. X replaces buttons during rendering and can roll back a failed action.
export function createIdeas(offer) {
  let frame,
    lastStatus,
    host,
    launcher,
    nonce,
    active = false,
    components,
    collecting = false,
    pulse = false,
    batch,
    error = '';
  const pending = new Map();
  const capture = (event) => {
    if (!event.isTrusted || !active) return;
    const control = event.target.closest?.(
      '[data-testid=bookmark],[data-testid=removeBookmark],[data-testid=like],[data-testid=unlike]',
    );
    const node = control?.closest(posts);
    const item = node && readPost(node);
    if (!item) return;
    const [kind, value] = actions[control.dataset.testid];
    const key = kind + item.id;
    clearInterval(pending.get(key));
    let attempts = 0,
      stable = 0;
    const timer = setInterval(async () => {
      const stop = () => {
        clearInterval(timer);
        pending.delete(key);
      };
      if (!active || ++attempts > 30) return stop();
      const current =
        node.isConnected && readPost(node)?.id === item.id
          ? node
          : [...document.querySelectorAll(posts)].find((el) => readPost(el)?.id === item.id);
      const expected = value ? positive[kind] : kind;
      stable = current?.querySelector('[data-testid="' + expected + '"]') ? stable + 1 : 0;
      if (stable < 5) return;
      stop();
      try {
        const prefs = await chrome.storage.local.get([syncBookmarks, syncLikes]);
        if (!active || (kind === 'like' ? prefs[syncLikes] !== true : prefs[syncBookmarks] === false)) return;
        await changeIdea(item.id, { kind, value, item });
      } catch {
        error = '收录失败，请检查扩展存储空间。';
        notify();
      }
    }, 150);
    pending.set(key, timer);
  };
  function notify() {
    if (!frame?.isConnected) return;
    const status = JSON.stringify([collecting && historyKind(), components, pulse, batch?.count, error]);
    if (status === lastStatus) return;
    const initial = lastStatus === undefined;
    lastStatus = status;
    if (initial || !frame.src.startsWith('chrome-extension:')) return;
    frame.contentWindow?.postMessage({ type: 'capx:ideas-refresh', nonce }, chrome.runtime.getURL(''));
  }
  function scan() {
    if (!batch || batch.path !== location.pathname || historyKind() !== batch.kind) {
      batch = undefined;
      return;
    }
    const job = batch;
    for (const node of document.querySelectorAll(posts)) {
      if (!node.querySelector('[data-testid="' + positive[job.kind] + '"]')) continue;
      const item = readPost(node);
      if (!item || job.seen.has(item.id)) continue;
      job.seen.add(item.id);
      changeIdea(item.id, { kind: job.kind, value: true, item })
        .then((changed) => {
          if (changed) job.count++;
        })
        .catch(() => {
          error = '部分帖子导入失败，请停止后重试。';
        })
        .finally(notify);
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg?.type !== 'capx:ideas-host' || sender.id !== chrome.runtime.id) return;
    if (!active || !host?.isConnected || !nonce || msg.nonce !== nonce) return respond(false);
    const kind = collecting ? historyKind() : undefined;
    if (msg.action === 'start' && kind) {
      error = '';
      batch = { path: location.pathname, kind, seen: new Set(), count: 0 };
      scan();
    }
    const total = batch?.count;
    if (msg.action === 'stop') batch = undefined;
    if (msg.action === 'select' && pulse) offer(host);
    if (msg.action === 'offer') {
      const token = pulse && offer();
      if (token && launcher?.isConnected) {
        host.hidden = true;
        launcher.setAttribute('aria-expanded', 'false');
      }
      return respond(token);
    }
    respond({ kind, components, pulse, error, total, count: batch?.count });
  });
  return (enabled, slot, hasPulse, ids, captureX) => {
    components = ids;
    pulse = hasPulse;
    active = enabled;
    const listen = enabled && captureX;
    if (collecting !== listen) {
      collecting = listen;
      if (collecting) document.addEventListener('click', capture, true);
      else {
        document.removeEventListener('click', capture, true);
        for (const timer of pending.values()) clearInterval(timer);
        pending.clear();
        batch = undefined;
        error = '';
      }
    }
    if (!enabled) {
      launcher?.remove();
      launcher = undefined;
      host?.remove();
      host = nonce = frame = lastStatus = undefined;
      batch = undefined;
      return;
    }
    if (!host) {
      host = document.createElement('section');
      host.className = 'capx-r-widget capx-ideas';
      frame = document.createElement('iframe');
      frame.title = 'Capx 灵感库';
      frame.style.cssText = 'display:block;width:100%;height:clamp(350px, 56vh, 580px);border:0';
      nonce = crypto.randomUUID();
      frame.src = chrome.runtime.getURL('ideas.html') + '#' + nonce;
      host.attachShadow({ mode: 'closed' }).append(frame);
    }
    // X omits its native sidebar on smaller windows and some bookmark views.
    if (!slot) {
      if (!launcher) {
        launcher = document.createElement('button');
        launcher.className = 'capx-ideas-launch';
        launcher.textContent = '灵感库';
        launcher.type = 'button';
        launcher.setAttribute('aria-expanded', 'false');
        launcher.onclick = (event) => {
          if (!event.isTrusted) return;
          host.hidden = !host.hidden;
          launcher.setAttribute('aria-expanded', String(!host.hidden));
        };
      }
      if (!launcher.isConnected) document.body.append(launcher);
      if (host.parentNode !== document.body) {
        host.hidden = true;
        launcher.setAttribute('aria-expanded', 'false');
        document.body.append(host);
      }
    } else {
      launcher?.remove();
      if (host.hidden) host.hidden = false;
      if (host.parentNode !== slot.parent) slot.parent.insertBefore(host, slot.before);
    }
    if (batch) scan();
    notify();
  };
}
