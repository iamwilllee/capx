import { describePage, excerpt, routeKey, panelName } from './page-context.js';
export function createPulse(h, pilot = false) {
  let route, config;
  const button = (text, action) =>
    h(
      'button',
      {
        type: 'button',
        onclick: (e) => {
          if (e.isTrusted) action();
        },
      },
      text,
    );
  // The host site can position the host element, but never receives the iframe's task data.
  let panel, nonce, expanded, verified;
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg?.type === 'capx:verify-pulse' && sender.id === chrome.runtime.id) {
      if (msg.context) {
        const page = describePage();
        respond(
          config?.context &&
            verified &&
            panel?.isConnected &&
            nonce === msg.nonce &&
            route === routeKey() &&
            page
            ? { snippet: excerpt(), path: page.path }
            : null,
        );
        return;
      }
      const allowed = !!nonce && panel?.isConnected && nonce === msg.nonce;
      if (!allowed || verified) return respond(false);
      const page = describePage();
      // X keeps the same task list when navigation races the initial iframe handshake.
      // Site-specific projects and explicit excerpts still require the matching route.
      if (!page || (pilot && route !== routeKey())) return respond(false);
      verified = true;
      respond({ ...page, origin: location.origin, label: panelName, ...config });
    }
  });
  function removePulse() {
    panel?.remove();
    panel = nonce = expanded = verified = undefined;
  }
  function layoutPulse() {
    if (!panel) return;
    const feed = document.querySelector('[data-testid="primaryColumn"]')?.getBoundingClientRect();
    // X can briefly unmount the column while changing routes. Keep the last measured position.
    if (!pilot && !feed?.width && panel.isConnected) return;
    const sidebar = document.querySelector('[data-testid="sidebarColumn"]')?.getBoundingClientRect();
    const right = Math.max(feed?.right ?? innerWidth, sidebar?.right ?? 0);
    // Match the gallery's outer margin and gutter, outside X's native sidebar.
    const available = innerWidth - right - (pilot ? 28 : 44);
    const narrow = available < 288;
    const open = expanded ?? (pilot ? panel.hasAttribute('data-capx-preview') : !narrow);
    if (panel.hidden === open) panel.hidden = !open;
    const width = Math.min(innerWidth - 24, narrow ? 350 : Math.min(380, available));

    const inset = !pilot && !narrow ? Math.max(12, innerWidth - right - width - 24) : 12;
    const css =
      'position:fixed;box-sizing:border-box;z-index:40;right:' + inset + 'px;top:60px;bottom:84px;width:' +
      width +
      'px;overflow:hidden;border:1px solid #8884;border-radius:14px;background:Canvas;' +
      (narrow ? 'box-shadow:0 12px 42px #0003;' : '');
    if (panel.getAttribute('style') !== css) panel.setAttribute('style', css);
    if (pulse.getAttribute('aria-expanded') !== String(open))
      pulse.setAttribute('aria-expanded', String(open));
    if (open && !panel.isConnected) document.body.append(panel);
  }
  function mountPulse(preview, widget) {
    const github = location.hostname === 'github.com';
    // A feed may mix private repositories. Keep tasks available without a project or page excerpt.
    const next = github && describePage()?.kind === '动态'
      ? { project: false, context: false, actions: [] }
      : {
      project: widget.project ?? github,
      context: widget.context ?? github,
      actions: widget.actions ?? (github ? ['analyze'] : []),
    };
    if (JSON.stringify(config) !== JSON.stringify(next)) removePulse();
    config = next;
    route = routeKey();
    if (panel && panel.hasAttribute('data-capx-preview') !== preview) removePulse();
    if (!panel) {
      panel = document.createElement('div');
      panel.setAttribute('role', 'region');
      panel.className = 'capx-pulse-panel';
      panel.setAttribute('aria-label', 'Capx Pulse');
      const shadow = panel.attachShadow({ mode: 'closed' });
      if (preview) {
        panel.setAttribute('data-capx-preview', '');
        const sample = document.createElement('div');
        sample.style.cssText = 'padding:24px;font:14px/1.6 system-ui;color:CanvasText';
        sample.append(
          h('strong', {}, pilot ? panelName + ' · 任务与对话' : 'Pulse · 任务与对话'),
          h('p', {}, '启用配方后，可在这里连接本机 Codex。'),
        );
        shadow.append(sample);
      } else {
        const frame = document.createElement('iframe');
        frame.title = 'Capx 任务与对话';
        frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
        frame.referrerPolicy = 'no-referrer';
        nonce = crypto.randomUUID();
        frame.src = chrome.runtime.getURL('pulse.html') + '#' + nonce;
        shadow.append(frame);
      }
      const close = button('×', () => {
        expanded = false;
        layoutPulse();
        pulse.focus({ preventScroll: true });
      });
      close.setAttribute('aria-label', '收起任务与对话');
      close.style.cssText =
        'position:absolute;right:8px;top:8px;width:30px;height:30px;border:0;border-radius:6px;background:#8882;color:#888;font:20px system-ui;cursor:pointer';
      shadow.append(close);
    }
    layoutPulse();
  }
  const pulse = button(pilot ? panelName : '任务与对话', () => {
    expanded = panel?.hidden ?? true;
    layoutPulse();
  });
  pulse.className = 'capx-pulse-open';
  pulse.title = '展开或收起右侧任务与对话';

  function reset() {
    removePulse();
    pulse.remove();
    route = undefined;
  }
  function sync(preview, widget) {
    if (route !== routeKey()) reset();
    if (!describePage()) return;
    if (!pulse.isConnected) {
      pulse.style.cssText =
        'position:fixed;z-index:41;right:16px;bottom:24px;display:flex;align-items:center;gap:8px;padding:9px 15px;background:var(--bgColor-default, Canvas);color:var(--fgColor-default, CanvasText);border:1px solid var(--borderColor-default,#8886);border-radius:8px;box-shadow:0 3px 12px #0002;font:600 14px system-ui;cursor:pointer';
      if (!pulse.firstElementChild)
        pulse.prepend(h('span', { style: 'width:8px;height:8px;border-radius:50%;background:#2da44e' }));
      document.body.append(pulse);
    }
    mountPulse(preview, widget);
  }
  function offerIdeas(selectingFrom) {
    if (pilot || !nonce || !panel || route !== routeKey()) return false;
    // A manually opened overlay may obscure the library footer on narrow windows.
    if (selectingFrom) {
      if (!panel.hidden && panel.getBoundingClientRect().left < selectingFrom.getBoundingClientRect().right) {
        expanded = false;
        layoutPulse();
      }
      return;
    }
    expanded = true;
    layoutPulse();
    return panel.isConnected && !panel.hidden ? nonce : false;
  }
  return { button, pulse, removePulse, mountPulse, reset, sync, offerIdeas };
}
