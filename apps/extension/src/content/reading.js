import { createPulse } from './pulse.js';
import { hasPulse } from '../lib/recipe';
// Only the post number and filter preference live in extension storage.
const markKey = 'capx:x:reading-mark';
const filterKey = 'capx:x:hide-reposts';
const postSelector = 'article[data-testid="tweet"]';
const postId = (post) =>
  post
    .querySelector('a[href*="/status/"] time')
    ?.closest('a')
    ?.getAttribute('href')
    ?.match(/^\/[\w]+\/status\/(\d{1,22})\/?$/)?.[1];

export function isRepost(post) {
  const label = post.querySelector('[data-testid="socialContext"]')?.textContent?.trim();
  return (
    !!label &&
    /(?:\breposted|\bretweeted|转帖了?|轉發了?|转发了?|已轉推|已轉發|さんがリポスト)$/iu.test(label)
  );
}

export function createReading(h, schedule) {
  let bar,
    entered = null,
    hidden = false,
    mark,
    loaded = false;
  const { button, pulse, removePulse, mountPulse, offerIdeas } = createPulse(h);
  const filter = button('隐藏转帖', () => {
    hidden = !hidden;
    void chrome.storage.local.set({ [filterKey]: hidden });
    update();
    schedule();
  });
  const resume = button('回到标记', () => {
    if (!mark) return;
    const post = posts().find((node) => postId(node) === mark && node.getClientRects().length);
    if (post) post.scrollIntoView({ block: 'center' });
    else location.assign('/i/status/' + mark);
  });
  const clear = button('清除标记', () => {
    mark = undefined;
    void chrome.storage.local.remove(markKey);
    update();
  });
  const posts = () => Array.from(document.querySelectorAll('[data-testid="primaryColumn"] ' + postSelector));
  const save = button('标记读到这里', () => {
    const top = Math.max(0, bar.getBoundingClientRect().bottom);
    const current = posts().find((post) => {
      const box = post.getBoundingClientRect();
      return box.bottom > top && box.top < innerHeight && postId(post);
    });
    if (current) {
      mark = postId(current);
      void chrome.storage.local.set({ [markKey]: mark });
      update();
    }
    save.textContent = current ? '已标记' : '暂无可标记帖子';
    setTimeout(() => {
      save.textContent = '标记读到这里';
    }, 1800);
  });
  save.title = '标记当前屏幕最上方的可见帖子';
  function update() {
    filter.textContent = hidden ? '显示转帖' : '隐藏转帖';
    filter.setAttribute('aria-pressed', String(hidden));
    clear.hidden = resume.hidden = !mark;
  }
  function changed(changes, area) {
    if (area !== 'local' || !(filterKey in changes || markKey in changes)) return;
    if (filterKey in changes) hidden = changes[filterKey].newValue === true;
    if (markKey in changes) {
      const id = changes[markKey].newValue;
      mark = /^\d{1,22}$/.test(id) ? id : undefined;
    }
    update();
    schedule();
  }
  function reset() {
    removePulse();
    pulse.remove();
    bar?.remove();
    entered = null;
  }
  return {
    reset,
    offerIdeas,
    sync(preset, preview) {
      const chat = hasPulse(preset);
      // Only move the launcher. The live task iframe stays mounted across X navigation.
      const column = document.querySelector('[data-testid="primaryColumn"]');
      const home = location.pathname === '/home';
      if (chat && (!home || !preset.reading) && (column || home || /\/status\/\d+/.test(location.pathname))) {
        bar?.remove();
        if (pulse.parentNode !== document.body) document.body.append(pulse);
        mountPulse(preview, preset.widgets.find(w => w.type === 'pulse'));
        return false;
      }
      if (!home || !preset?.reading) {
        reset();
        return false;
      }
      if (!column) {
        if (!chat) reset();
        bar?.remove();
        return false;
      }
      if (!chat) removePulse();
      if (!bar) {
        bar = h(
          'div',
          { class: 'capx-reading', role: 'group', 'aria-label': 'Capx 阅读' },
          filter,
          save,
          resume,
          clear,
        );
        update();
        chrome.storage.onChanged.addListener(changed);
        chrome.storage.local.get([markKey, filterKey]).then((data) => {
          hidden = data[filterKey] === true;
          mark = /^\d{1,22}$/.test(data[markKey]) ? data[markKey] : undefined;
          loaded = true;
          update();
          schedule();
        });
      }
      if (chat) {
        if (pulse.parentNode !== bar) bar.prepend(pulse);
        mountPulse(preview, preset.widgets.find(w=>w.type==='pulse'));
      } else pulse.remove();
      const tabs = column.querySelector('[role="tablist"]');
      if (tabs && tabs.nextElementSibling !== bar) tabs.after(bar);
      else if (!column.contains(bar)) column.prepend(bar);
      bar.hidden = !loaded;
      for (const control of [filter, save, resume, clear]) {
        if (control.disabled !== preview) control.disabled = preview;
      }
      // A preview must not change X's own selected tab. Respect later manual changes.
      const timeline = preset.timeline ?? 'following';
      if (entered !== timeline && !preview) {
        const label =
          timeline === 'for-you'
            ? /^(For you|为你推荐|為你推薦|为您推荐|推薦內容|おすすめ)$/i
            : /^(Following|正在关注|正在關注|关注中|跟隨中|フォロー中)$/i;
        const target = Array.from(tabs?.querySelectorAll('[role="tab"]') ?? []).find((tab) =>
          label.test(tab.textContent.trim()),
        );
        if (target && target.hasAttribute('aria-selected')) {
          entered = timeline;
          if (target.getAttribute('aria-selected') === 'false') target.click();
        }
      }
      return loaded && hidden;
    },
  };
}
