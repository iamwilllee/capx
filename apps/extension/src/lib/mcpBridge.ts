import { validHost, parsePreset, type Preset } from './recipe';
import { saveDraft, readDraft, parseForHost, changePreset, readLibrary, selected, PREVIEW_PORT } from './presets';

export interface BridgeStatus {
  needsReload?: boolean;
  connected: boolean;
  preview?: Preset;
  missing?: string[];
  request?: string;
  visualRequest?: string;
  error?: string;
}

export function setupBridge() {
  let session: ReturnType<typeof create> | undefined;
  let lastError = '';
  function create(tabId: number, host: string) {
    const native = chrome.runtime.connectNative('com.capx.bridge');
    const page = chrome.tabs.connect(tabId, { name: PREVIEW_PORT, frameId: 0 });
    const state: BridgeStatus = { connected: false };
    let pending: number | undefined;
    let pendingDraft: Preset | undefined;
    let shared: string | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    function discardVisual() {
      clearTimeout(expiry);
      shared = undefined;
      delete state.visualRequest;
    }
    function share(token: string, jpeg: string) {
      if (
        !state.visualRequest ||
        token !== state.visualRequest ||
        typeof jpeg !== 'string' ||
        jpeg.length > 60000 ||
        !/^[a-zA-Z0-9+/]+=*$/.test(jpeg)
      )
        throw Error('请求已失效，请重新请求');
      discardVisual();
      shared = jpeg;
      expiry = setTimeout(discardVisual, 60000);
    }
    const timer = setTimeout(() => stop('连接本机服务超时'), 5000);
    const lifetime = setTimeout(() => stop('连接已满 30 分钟，请重新连接'), 30 * 60 * 1000);
    function stop(reason = '') {
      if (session?.native !== native) return;
      discardVisual();
      lastError = reason;
      session = undefined;
      clearTimeout(timer);
      clearTimeout(lifetime);
      native.disconnect();
      page.disconnect();
      void chrome.action.setBadgeText({ text: '', tabId }).catch(() => {});
    }
    function reset() {
      discardVisual();
      delete state.request;
      delete state.preview;
      delete state.missing;
      pending = undefined;
      pendingDraft = undefined;
      page.postMessage({ action: 'undo' });
      void chrome.action.setBadgeText({ text: '', tabId });
    }
    function reply(id: number, result: unknown, error?: string) {
      if (session?.native === native) native.postMessage({ id, result, error });
    }
    native.onDisconnect.addListener(() =>
      stop(
        /not found|not registered/i.test(chrome.runtime.lastError?.message || '')
          ? '未找到 Capx 本机服务，请先安装 Agent 连接程序。'
          : chrome.runtime.lastError?.message || '本机服务断开',
      ),
    );
    page.onDisconnect.addListener(() => stop(chrome.runtime.lastError?.message || '页面已关闭或刷新'));
    page.onMessage.addListener((msg) => {
      if (pending === undefined) return;
      const id = pending;
      const draft = pendingDraft;
      pendingDraft = undefined;
      pending = undefined;
      if (msg.error) {
        reset();
        reply(id, null, msg.error);
        return;
      }
      if (msg.ok) state.missing = msg.missing ?? [];
      if (draft && msg.ok) {
        const result = { previewed: draft.id, missing: state.missing };
        void saveDraft(host, draft).then(
          () => reply(id, result),
          () => {
            if (state.preview === draft) state.error = '预览已显示，但本机草稿保存失败';
            reply(id, { ...result, warning: '草稿保存失败' });
          },
        );
        return;
      }
      reply(id, msg.layout ?? { previewed: state.preview?.id, missing: state.missing });
    });
    native.onMessage.addListener(async (msg) => {
      if (session?.native !== native) return;
      if (msg.event === 'ready') {
        clearTimeout(timer);
        state.connected = true;
        return;
      }
      if (msg.event === 'client_closed') {
        reset();
        return;
      }
      const { id, tool } = msg;
      try {
        if (!state.connected) throw Error('服务未就绪');
        if (pending !== undefined) return reply(id, null, '页面处理中，请稍后重试');
        switch (tool) {
          case 'get_site':
            return reply(id, {
              host,
              base: host === 'x.com' ? 'x' : 'web',
              connected: true,
              pendingApproval: !!state.request,
            });
          case 'capture_preview': {
            if (shared) {
              const jpeg = shared;
              discardVisual();
              return reply(id, { jpeg });
            }
            state.visualRequest ??= crypto.randomUUID();
            return reply(id, {
              status: 'pending_confirmation',
              message: '请用户在 Capx 查看缩略图并确认共享后，再次调用此工具。',
            });
          }
          case 'inspect_page':
          case 'inspect_layout':
            pending = id;
            page.postMessage({ action: tool === 'inspect_page' ? 'regions' : 'inspect' });
            return;
          case 'get_preset':
            return reply(id, {
              active: selected(await readLibrary(host)) ?? null,
              preview: state.preview ?? null,
              draft: (await readDraft(host))?.preset ?? null,
              pendingApproval: !!state.request,
            });
          case 'preview_preset':
            state.preview = parseForHost(msg.preset, host);
            discardVisual();
            delete state.request;
            void chrome.action.setBadgeText({ text: '', tabId });
            pending = id;
            pendingDraft = state.preview;
            delete state.error;
            page.postMessage(state.preview);
            return;
          case 'undo_preview':
            reset();
            return reply(id, { restored: true });
          case 'save_preset':
            if (!state.preview) throw Error('请先预览预设');
            state.request ??= crypto.randomUUID();
            void chrome.action.setBadgeText({ text: '?', tabId });
            return reply(id, {
              status: 'pending_confirmation',
              message: '请在已连接的标签打开 Capx 确认保存',
            });
          case 'export_preset': {
            const value = state.preview ?? selected(await readLibrary(host));
            if (!value) throw Error('没有可导出的预设');
            return reply(id, parsePreset(value));
          }
          default:
            throw Error('未知工具');
        }
      } catch (e) {
        pending = undefined;
        pendingDraft = undefined;
        reply(id, null, (e as Error).message);
      }
    });

    return { native, host, page, share, discardVisual, tabId, state, reset, stop };
  }

  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg?.type !== 'capx:mcp' || sender.url !== chrome.runtime.getURL('popup.html')) return;
    void (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || tab.id !== msg.tabId || !tab.url) throw Error('请在当前标签操作');
      const { hostname: host, origin } = new URL(tab.url);
      if (!validHost(host) || origin !== 'https://' + host) throw Error('请选择标准 HTTPS 网页');
      if (session && (session.tabId !== tab.id || session.host !== host))
        throw Error('请先断开另一标签的连接');
      if (msg.action === 'start' && !session) {
        if (!(await chrome.permissions.contains({ origins: [origin + '/*'] }))) throw Error('请先启用本站');
        if (typeof chrome.runtime.connectNative !== 'function') {
          const allowed = await chrome.permissions.contains({ permissions: ['nativeMessaging'] });
          lastError = allowed
            ? '本机通信接口尚不可用。请重新加载 Capx，刷新网页后再连接。'
            : '请授权本机通信后重试。';
          return { connected: false, needsReload: allowed, error: lastError };
        }
        lastError = '';
        session = create(tab.id, host);
      }
      if (msg.action === 'share') {
        if (!session) throw Error('连接已断开');
        session.share(msg.token, msg.jpeg);
      }
      if (msg.action === 'decline') session?.discardVisual();
      if (msg.action === 'pick' && session?.state.connected) session.page.postMessage({ action: 'pick' });
      if (msg.action === 'stop') session?.stop();
      if (msg.action === 'reject') session?.reset();
      if (msg.action === 'approve') {
        const current = session;
        if (!current?.state.preview || !current.state.request || current.state.request !== msg.request)
          throw Error('预览已变更，请重新确认');
        const preset = current.state.preview;
        await changePreset({ install: preset }, host);
        if (session === current && current.state.preview === preset) current.reset();
      }
      return session?.state ?? { connected: false, error: lastError };
    })().then(respond, (e) => respond({ connected: false, error: e.message }));
    return true;
  });
  chrome.permissions.onRemoved.addListener(({ origins }) => {
    if (origins?.length) session?.stop();
  });
}
