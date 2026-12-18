import { pathTags } from '../lib/recipe';

// Store only structural coordinates. Never include classes, ids, links, form values or page text.
const excluded =
  '[data-capx-inline],.capx-r-widget,input,textarea,select,option,[contenteditable]:not([contenteditable="false"])';
export function elementPath(el) {
  if (!el || el.closest(excluded) || el.getRootNode() !== document) return null;
  const parts = [];
  while (el && el !== document.body) {
    if (!el.parentElement || parts.length >= 48) return null;
    const tag = pathTags.includes(el.localName) ? el.localName : '*';
    let index = 1;
    for (let node = el.previousElementSibling; node; node = node.previousElementSibling) {
      if (!node.hasAttribute('data-capx-inline') && (tag === '*' || node.localName === tag)) index++;
    }
    if (index > 9999) return null;
    parts.push(tag + ':' + index);
    el = el.parentElement;
  }
  return parts.length && el === document.body ? parts.reverse().join('/') : null;
}

// Input has already been checked against the shared path grammar.
export function elementSelector(path) {
  return (
    'body' +
    path
      .split('/')
      .map((step) => {
        const [tag, index] = step.split(':');
        return '>:nth-child(' + index + ' of ' + tag + ':not([data-capx-inline]))';
      })
      .join('')
  );
}

const names = { outline: '本页目录', progress: '阅读进度', clock: '本地时间' };
function createInsert(spec, anchor) {
  const host = document.createElement('div');
  host.dataset.capxInline = spec.type;
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host{display:block;min-width:0;margin-block:14px;color:inherit;font:14px/1.5 system-ui;text-align:start}
    section{border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:14px;padding:14px 18px;background:color-mix(in srgb,currentColor 3%,transparent)}
    header{display:flex;align-items:center;gap:12px;justify-content:space-between;font-weight:650;overflow-wrap:anywhere}
    output{font-variant-numeric:tabular-nums;white-space:nowrap}
    progress{display:block;width:100%;height:7px;accent-color:#0e9a89;margin-top:10px}
    nav{max-height:173px;overflow:auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:2px 24px;margin-top:10px;scrollbar-width:thin}
    [hidden]{display:none}
    nav button:before{content:attr(data-order);font:12px ui-monospace,monospace;opacity:.6;margin-right:12px}
    header button{padding:3px 6px;font-size:12px;font-weight:500}
    header button:after{content:'⌃';display:inline-block;margin-left:8px;transform:translateY(3px)}
    header button[aria-expanded=false]:after{transform:rotate(180deg) translateY(2px)}

    button{border:0;border-radius:7px;padding:6px 8px;text-align:start;background:none;color:inherit;cursor:pointer;font:inherit;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
    button:hover,button:focus-visible{background:color-mix(in srgb,currentColor 8%,transparent)}

  `);
  root.adoptedStyleSheets = [sheet];
  const box = document.createElement('section');
  const header = document.createElement('header');
  const output = document.createElement('output');
  header.append(spec.title || names[spec.type], output);
  box.append(header);
  root.append(box);
  const abort = new AbortController();
  let timer, resize, observer;
  if (spec.type === 'clock') {
    const format = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
    const tick = () => {
      output.textContent = format.format(new Date());
    };
    tick();
    timer = setInterval(tick, 10000);
  } else if (spec.type === 'progress') {
    const bar = document.createElement('progress');
    bar.max = 100;
    bar.setAttribute('aria-label', header.textContent);
    box.append(bar);
    const update = () => {
      const { top, height } = anchor.getBoundingClientRect();
      const pct =
        height <= innerHeight
          ? top + height <= innerHeight
            ? 100
            : 0
          : Math.round(Math.min(1, Math.max(0, -top / (height - innerHeight))) * 100);
      if (output.textContent !== pct + '%') {
        output.textContent = pct + '%';
        bar.value = pct;
      }
    };
    window.addEventListener('scroll', update, { capture: true, passive: true, signal: abort.signal });
    window.addEventListener('resize', update, { signal: abort.signal });
    resize = new ResizeObserver(update);
    resize.observe(anchor);
    update();
  } else {
    const nav = document.createElement('nav');
    const fold = document.createElement('button');
    fold.type = 'button';
    fold.setAttribute('aria-expanded', 'true');
    fold.setAttribute('aria-label', '折叠或展开目录');
    fold.onclick = () => {
      nav.hidden = !nav.hidden;
      fold.setAttribute('aria-expanded', String(!nav.hidden));
    };
    output.replaceWith(fold);
    box.append(nav);
    let previous = [];
    const draw = () => {
      const headings = [...anchor.querySelectorAll('h1,h2,h3,h4')]
        .filter((h) => !h.closest(excluded) && h.textContent.trim())
        .slice(0, 60);
      const labels = headings.map((h) => h.textContent.trim().slice(0, 120));
      if (
        previous.length &&
        previous.length === headings.length &&
        previous.every((entry, i) => entry.node === headings[i] && entry.label === labels[i])
      )
        return;
      previous = headings.map((node, i) => ({ node, label: labels[i] }));
      fold.textContent = headings.length + ' 节';
      box.hidden = !headings.length;
      host.style.display = headings.length ? 'block' : 'none';
      nav.replaceChildren(
        ...headings.map((h, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.order = String(index + 1).padStart(2, '0');
          button.textContent = labels[index];
          button.onclick = () => h.scrollIntoView({ block: 'start' });
          return button;
        }),
      );
    };
    draw();
    observer = new MutationObserver(() => {
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined;
          draw();
        }, 150);
    });
    observer.observe(anchor, { subtree: true, childList: true, characterData: true });
  }
  return {
    host,
    anchor,
    stop() {
      abort.abort();
      clearTimeout(timer);
      resize?.disconnect();
      observer?.disconnect();
      host.remove();
    },
  };
}

export function mountInserts(rules) {
  const slots = rules.filter((r) => r.insert).map((r) => ({ ...r, current: null }));
  if (!slots.length) return () => {};
  // cloneNode(true) copies the host attributes but not its closed shadow root.
  const owner = crypto.randomUUID();
  function removeClones() {
    const live = new Set(slots.map((slot) => slot.current?.host));
    for (const node of document.querySelectorAll(
      'div[data-capx-owner="' + owner + '"][data-capx-inline]:empty',
    )) {
      if (!live.has(node)) node.remove();
    }
  }
  function sync() {
    removeClones();
    const used = new Set();
    for (const slot of slots) {
      let anchor = document.querySelector(slot.selector);
      if (anchor && (used.has(anchor) || anchor.closest(excluded + ',a,button,form,table,svg')))
        anchor = null;
      if (slot.current && slot.current.anchor !== anchor) {
        slot.current.stop();
        slot.current = null;
      }
      if (!anchor) continue;
      used.add(anchor);
      if (!slot.current) {
        slot.current = createInsert(slot.insert, anchor);
        slot.current.host.dataset.capxOwner = owner;
      }
      const { host } = slot.current;
      const before = slot.insert.position === 'before';
      // The X feed sits in a horizontal flex row. Keep its component inside the column.
      if (slot.target === 'feed' && anchor.matches('[data-testid="primaryColumn"]')) {
        if (host.parentElement !== anchor) {
          if (before) anchor.prepend(host);
          else anchor.append(host);
        }
      } else if ((before ? anchor.previousElementSibling : anchor.nextElementSibling) !== host) {
        if (before) anchor.before(host);
        else anchor.after(host);
      }
    }
  }
  sync();
  let frame;
  const observer = new MutationObserver(() => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  });
  observer.observe(document.documentElement, { subtree: true, childList: true });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    slots.forEach((slot) => slot.current?.stop());
    removeClones();
  };
}
