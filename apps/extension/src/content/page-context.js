// Page adapters supply data only. Prompts and connection state stay in the extension frame.
const github = location.hostname === 'github.com';
const youtube = location.hostname === 'www.youtube.com';
export const panelName = github ? 'GitHub Pilot' : youtube ? '学习工作台' : 'Pulse';
export function routeKey() {
  return youtube ? location.pathname + ':' + new URL(location.href).searchParams.get('v') : location.pathname;
}
export function describePage() {
  if (github) {
    if (/^\/(?:feed|dashboard(?:\/feed)?)?\/?$/.test(location.pathname))
      return { repo: location.hostname, kind: '动态', path: location.pathname };
    return repository();
  }
  if (youtube) {
    const id = new URL(location.href).searchParams.get('v');
    if (location.pathname !== '/watch' || !/^[\w-]{11}$/.test(id || '')) return null;
    return { repo: location.hostname, kind: '视频', path: '/watch?v=' + id };
  }
  return { repo: location.hostname, kind: '网页', path: location.pathname.slice(0, 500) };
}

function visible(selector) {
  return [...document.querySelectorAll(selector)].filter(
    (n) => n.getClientRects().length && n.checkVisibility?.({ visibilityProperty: true }) !== false,
  );
}

function videoExcerpt(selection) {
  const time = Math.floor(document.querySelector('video')?.currentTime || 0);
  const title = visible('ytd-watch-metadata h1, #title h1, h1')[0]?.innerText.trim();
  const parts = [title, '播放位置 ' + Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')];
  if (selection) parts.push('选中文字', selection);
  else {
    const segments = visible('ytd-transcript-segment-renderer, transcript-segment-view-model');
    if (segments.length) {
      const index = segments.findIndex((s) => s.matches('[active], .active') || s.querySelector('.active'));
      const start = Math.max(0, index - 6);
      parts.push('已显示的字幕片段', ...segments.slice(start, start + 60).map((s) => s.innerText));
    } else {
      const description = visible(
        'ytd-watch-metadata #description, #description-inline-expander, #description-text',
      )[0];
      parts.push('未读取到字幕，仅使用当前页面的标题和简介。', description?.innerText);
    }
  }
  return parts.filter(Boolean).join('\n').slice(0, 2400);
}
// Only public route components, never query parameters, fragments or page cookies.
function repository() {
  const [, owner, repo, section, number] = location.pathname.split('/');
  if (
    !/^[\w-]+$/.test(owner || '') ||
    !/^[\w.-]+$/.test(repo || '') ||
    /^(settings|orgs|users|marketplace|features|notifications|topics|search|login|account|sponsors|enterprise|organizations|codespaces|apps|collections|explore|security|dashboard|feed)$/i.test(
      owner,
    )
  )
    return null;
  const kind =
    section === 'issues' && /^\d+$/.test(number)
      ? 'Issue'
      : section === 'actions' && number === 'runs'
        ? 'Actions'
        : section === 'pull'
          ? 'PR'
          : '仓库';
  return { repo: owner + '/' + repo, kind, path: location.pathname.slice(0, 500) };
}

export function excerpt() {
  const { kind } = describePage();
  const selected = getSelection()?.toString().trim();
  if (youtube) return videoExcerpt(selected);
  if (selected) return selected.slice(0, 2400);
  if (!github) return visible('article, main, [role="main"]')[0]?.innerText.trim().slice(0, 2400) || '';
  const selector = {
    Issue:
      '[data-testid="issue-body"] .markdown-body, [data-testid="issue-body"], .js-issue-body, .timeline-comment .comment-body',
    Actions: '[data-testid="log-line"], .js-log-line, .log-line, .js-checks-log, .check-log, pre',
    PR: '.comment-body, .markdown-body',
    仓库: '#readme article, article.markdown-body, .markdown-body',
  }[kind];

  const nodes = visible(selector);
  if (kind === 'Actions')
    return nodes
      .slice(-50)
      .map((n) => n.innerText)
      .join('\n')
      .slice(-2400);
  return nodes[0]?.innerText.trim().slice(0, 2400) || '';
}
