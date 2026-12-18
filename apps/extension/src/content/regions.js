import { elementPath, elementSelector, mountInserts } from './inline.js';
// Stable semantic targets only. Never expose page text, account IDs or arbitrary selectors.
const xTargets = {
  postText: ['[data-testid="tweetText"]', '帖子正文'],
  post: ['article[data-testid="tweet"]', '帖子'],
  composer: ['[data-testid="tweetTextarea_0"]', '发帖框'],
  widgets: ['.capx-r-widget', '配方组件'],
  navigation: ['header[role="banner"] nav', '导航'],
  feed: ['[data-testid="primaryColumn"]', '信息流'],
  sidebar: ['[data-testid="sidebarColumn"]', '侧栏'],
};
const webTargets = {
  code: ['pre', '代码块'],
  comments: [':is(#comments,[role="region"][aria-label="Comments"])', '评论'],
  navigation: [':is(header nav,body > nav,[role="navigation"])', '导航'],
  sidebar: [':is(aside,[role="complementary"])', '侧栏'],
  footer: [':is(body > footer,[role="contentinfo"])', '页脚'],
  postText: [':is(article p,main p,[role="main"] p)', '正文段落'],
  post: ['article', '文章'],
  feed: [':is(main,[role="main"])', '主内容'],
};
const overrides = new Map([
  [
    'github.com',
    {
      feed: [':is(main .markdown-body,main:not(:has(.markdown-body)))', '文档或主内容'],
      postText: ['.markdown-body p', '文档段落'],
      navigation: [':is(.AppHeader,header[role="banner"])', '顶部导航'],
      sidebar: [':is(.Layout-sidebar,aside)', '侧栏'],
    },
  ],
  [
    'www.youtube.com',
    {
      feed: [':is(ytd-watch-flexy #primary-inner,ytd-browse #primary)', '视频主栏'],
      post: [':is(ytd-rich-item-renderer,ytd-compact-video-renderer)', '视频卡片'],
      postText: [
        ':is(ytd-watch-metadata h1 yt-formatted-string,#video-title,yt-formatted-string#description-text)',
        '标题与简介',
      ],
      navigation: ['ytd-masthead', '顶部导航'],
      comments: ['ytd-comments', '评论'],
      sidebar: ['ytd-watch-flexy #secondary', '相关推荐'],
    },
  ],
  [
    'www.reddit.com',
    {
      feed: [':is(main,[role="main"])', '主内容'],
      post: [':is(shreddit-post,article:not(:has(shreddit-post)))', '帖子'],
      postText: ['shreddit-post p', '帖子段落'],
      sidebar: [':is(#right-sidebar-container,aside)', '右侧栏'],
      comments: ['shreddit-comment-tree', '评论'],
    },
  ],
]);
export const targets =
  location.hostname === 'x.com' ? xTargets : { ...webTargets, ...overrides.get(location.hostname) };

function webCss({ theme, hide, layout, widgets }) {
  // A floating project panel keeps GitHub's native responsive grid.
  const keepGrid = location.hostname === 'github.com' && widgets?.some(w => w.type === 'pulse');
  const paint = (key, value) => (value ? key + ':' + value + '!important;' : '');
  const main = targets.feed[0];
  return [
    'html:root body{' + paint('background-color', theme.bg) + paint('color', theme.text) + '}',
    'html:root body ' +
      main +
      '{' + (keepGrid ? '' : 'max-width:min(100%,' + layout.feedWidth +
      'px)!important;box-sizing:border-box!important;margin-inline:auto!important;') +
      paint('background-color', theme.surface) +
      paint('color', theme.text) +
      '}',
    'html:root body ' + main + ' a{' + paint('color', theme.accent) + '}',
    'html:root body ' + main + ' :is(small,time,figcaption){' + paint('color', theme.muted) + '}',
    'html:root body ' + main + ' :is(hr,article,pre){' + paint('border-color', theme.border) + '}',
    ...hide.map((key) => {
      // YouTube puts the transcript in the same column as recommendations.
      if (key === 'sidebar' && location.hostname === 'www.youtube.com' && widgets?.some(w=>w.type==='pulse')) {
        return 'html:root body ytd-watch-flexy #secondary:not(:has(ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"],ytd-transcript-segment-renderer,transcript-segment-view-model)),html:root body ytd-watch-flexy #secondary #related{display:none!important;}';
      }
      return 'html:root body ' + targets[key][0] + '{display:none!important;}';
    }),
  ].join('\n');
}
const font = { system: 'system-ui,sans-serif', serif: 'Georgia,serif', mono: 'ui-monospace,monospace' };
const styles = {
  gap: (v) => 'gap:' + v + 'px',
  marginBlock: (v) => 'margin-block:' + v + 'px',
  maxWidth: (v) => 'max-width:min(100%,' + v + 'px)',
  columns: (v) => 'display:grid!important;grid-template-columns:repeat(' + v + ',minmax(0,1fr))',
  padding: (v) => 'padding:' + v + 'px',
  radius: (v) => 'border-radius:' + v + 'px',
  fontSize: (v) => 'font-size:' + v + 'px',
  lineHeight: (v) => 'line-height:' + v + '%',
  font: (v) => 'font-family:' + font[v],
  color: (v) => 'color:' + v,
  background: (v) => 'background-color:' + v,
  border: (v) => 'border:1px solid ' + v,
  shadow: (v) => 'box-shadow:' + (v ? '0 4px 16px #10182814' : 'none'),
};

function selectorFor(target) {
  return Object.hasOwn(targets, target) ? 'body ' + targets[target][0] : elementSelector(target);
}
export function regionStyles() {
  let sheet, cleanup;
  return (preset) => {
    cleanup?.();
    cleanup = undefined;
    if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    sheet = null;
    if (!preset || (!preset.styles && !preset.elements && preset.base === 'x')) return;
    const elements = (preset.elements ?? []).map((r) => ({ ...r, selector: selectorFor(r.target) }));
    const rules = [
      ...Object.entries(preset.styles ?? {}).map(([region, style]) => ({
        selector: selectorFor(region),
        style,
      })),
      ...elements,
    ];
    sheet = new CSSStyleSheet();
    sheet.replaceSync(
      (preset.base === 'web' ? webCss(preset) : '') +
        rules
          .map(({ selector, style }) => {
            if (!style) return '';
            const css = Object.entries(style)
              .map(([key, v]) => styles[key](v) + '!important;')
              .join('');
            const base = 'html:root ' + selector;
            const narrow =
              style.columns > 1
                ? '@media(max-width:640px){' + base + '{grid-template-columns:minmax(0,1fr)!important;}}'
                : '';
            return base + '{' + css + '}' + narrow;
          })
          .join('\n'),
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    cleanup = mountInserts(elements);
  };
}
export function missingRegions(preset) {
  const requested = new Set(
    preset.base === 'web' ? ['feed', ...preset.hide, ...Object.keys(preset.styles ?? {})] : [],
  );
  for (const rule of preset.elements ?? []) requested.add(rule.target);
  return [...requested].filter((key) => !document.querySelector(selectorFor(key)));
}

export function inspector() {
  let selected = null;
  let path = null;
  let cancel = () => {};
  function inspect() {
    const regions = {};
    for (const [key, [selector]] of Object.entries(targets)) {
      const el = document.querySelector(selector);
      if (!el) continue;
      regions[key] = measure(el);
    }
    const el = path && document.querySelector(elementSelector(path));
    const element = el ? { target: path, ...measure(el) } : null;
    return { selected, element, regions, viewport: { width: innerWidth, height: innerHeight } };
  }
  function measure(el) {
    const rect = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    return {
      display: css.display,
      gap: css.gap,
      maxWidth: css.maxWidth,
      marginBlock: css.marginBlockStart,
      hidden: css.display === 'none' || css.visibility === 'hidden',
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      left: Math.round(rect.left),
      overflowX: el.scrollWidth > el.clientWidth + 1,
      color: css.color,
      background: css.backgroundColor,
      radius: css.borderTopLeftRadius,
      fontSize: css.fontSize,
      lineHeight: css.lineHeight,
      padding: css.paddingTop,
    };
  }
  function pick(choose = false, report = () => {}) {
    cancel();
    selected = null;
    path = null;
    report({ picking: true });
    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483647;outline:2px solid #0086e6;background:#0086e611';
    const hint = document.createElement('div');
    hint.style.cssText =
      'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#151c28;color:white;padding:10px 18px;border-radius:24px;font:14px system-ui;pointer-events:none;z-index:2147483647';
    hint.textContent = '选择要改造的区域 · Esc 退出';
    document.body.append(overlay, hint);
    let controller = new AbortController();
    const opts = { capture: true, signal: controller.signal };
    const timer = setTimeout(() => cancel(), 30000);
    cancel = () => {
      clearTimeout(timer);
      controller.abort();
      overlay.remove();
      hint.remove();
      report({ picking: false, selection: path ? { target: path, label: selected ? targets[selected][1] : '网页元素' } : undefined });
      cancel = () => {};
    };
    function locate(event) {
      const key = Object.keys(targets).find((k) => event.target.closest?.(targets[k][0]));
      const path = event.target instanceof Element ? elementPath(event.target) : null;
      const el = path ? event.target : null;
      overlay.hidden = !el;
      hint.textContent =
        (el ? '选择此元素' + (key ? ' · 位于' + targets[key][1] : '') : '此处暂不支持') + ' · Esc 退出';
      if (!el) return null;
      const { left, top, width, height } = el.getBoundingClientRect();
      Object.assign(overlay.style, {
        left: left + 'px',
        top: top + 'px',
        width: width + 'px',
        height: height + 'px',
      });
      return { path, key: key ?? null };
    }
    window.addEventListener('mousemove', locate, opts);
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.stopImmediatePropagation();
          cancel();
        }
      },
      opts,
    );
    window.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const hit = locate(e);
        if (hit) {
          if (choose) {
            const target = e.target;
            controller.abort();
            controller = new AbortController();
            window.addEventListener(
              'keydown',
              (ev) => {
                if (ev.key === 'Escape') cancel();
              },
              { capture: true, signal: controller.signal },
            );
            hint.replaceChildren();
            hint.style.pointerEvents = 'auto';
            hint.style.padding = '6px';
            function option(label, run) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.textContent = label;
              btn.style.cssText =
                'all:initial;cursor:pointer;color:white;font:600 14px system-ui;padding:8px 14px;border-radius:20px;background:#263545;margin:0 2px';
              btn.addEventListener(
                'click',
                (ev) => {
                  if (!ev.isTrusted) return;
                  ev.preventDefault();
                  ev.stopPropagation();
                  run();
                },
                { signal: controller.signal },
              );
              hint.append(btn);
            }
            option('隐藏它', () => {
              cancel();
              globalThis.__capxStageHide?.(target);
            });
            option('交给 Agent', () => {
              path = hit.path;
              selected = hit.key;
              hint.textContent = '已选中，连接本站的 Agent 后即可使用 · Esc 关闭';
              hint.style.padding = '10px 18px';
              overlay.remove();
              const close = cancel;
              setTimeout(close, 3200);
            });
            option('取消', () => cancel());
            return;
          }
          path = hit.path;
          selected = hit.key;
          cancel();
        }
      },
      opts,
    );
  }
  return {
    inspect,
    pick,
    stop: () => {
      cancel();
      selected = null;
      path = null;
    },
  };
}
