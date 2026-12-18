import { writeIdea } from '../src/lib/ideas';
import { setupBackups } from '../src/lib/backup';
/// <reference types="chrome" />
// Capx background service worker
import { launch, onlineCatalog } from '../src/lib/catalog';
import { loadGallery } from '../src/lib/gallery';
import { setupBridge } from '../src/lib/mcpBridge';
import { defineBackground } from 'wxt/utils/define-background';

/** 动态注册脚本的稳定 id（origin 含特殊字符，做安全化） */
function hideScriptId(originPattern: string): string {
  return 'capx-hide-' + originPattern.replace(/[^a-zA-Z0-9]/g, '_');
}

/**
 * 按「已授权的站点」动态注册隐藏 content script。
 * registerContentScripts 由浏览器保证在每次页面加载（含刷新）时注入，
 * 不受 service worker 生命周期 / 导航竞态影响；撤销授权时注销。
 * 当前已打开的标签页由 popup 里的 ensureHideInjected 单独处理。
 */
async function syncHideScripts() {
  if (!chrome.scripting?.registerContentScripts) return;
  let origins: string[] = [];
  try { origins = (await chrome.permissions.getAll()).origins || []; } catch { return; }

  const registrations = origins
    .filter((o) => /^https?:\/\//.test(o))
    .map((o) => ({
      id: hideScriptId(o),
      matches: [o],
      // 路径必须相对扩展根目录（不要前导斜杠），否则注册会失败。
      // 配方引擎每个授权站点都注册：当前站点没有启用的配方时它立即空闲。
      js: ['content-scripts/hide.js', 'content-scripts/recipe.js'],
      css: ['content-scripts/hide.css', 'content-scripts/recipe.css'],
      runAt: 'document_idle' as const,
    }));

  try {
    const existing = await chrome.scripting.getRegisteredContentScripts();
    const wantIds = new Set(registrations.map((r) => r.id));
    const stale = existing
      .filter((s) => s.id.startsWith('capx-hide-') && !wantIds.has(s.id))
      .map((s) => s.id);
    if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale });

    const have = new Set(existing.map((s) => s.id));
    const fresh = registrations.filter((r) => !have.has(r.id));
    if (fresh.length) await chrome.scripting.registerContentScripts(fresh);
    // 升级后已有注册的脚本列表可能是旧的（缺配方引擎），一并更新
    const stay = registrations.filter((r) => have.has(r.id));
    if (stay.length) await chrome.scripting.updateContentScripts(stay);
  } catch (e) {
    console.warn('[capx] syncHideScripts failed', e);
  }
}

export default defineBackground(() => {
  setupBackups();
  setupBridge();
  // Keep an already open panel visible when the user grants activeTab on a new site.
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  chrome.action.onClicked.addListener((tab) => {
    void chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.warn);
  });
  // 授权 / 撤销授权时同步动态注册的隐藏脚本
  chrome.permissions.onAdded.addListener(() => { void syncHideScripts(); });
  chrome.permissions.onRemoved.addListener(() => { void syncHideScripts(); });

  // service worker 每次启动都校准一次（防止注册丢失）
  void syncHideScripts();

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;

    if (msg.type === 'capx:idea-change' && sender.id === chrome.runtime.id) {
      const native = sender.frameId === 0 && sender.origin === 'https://x.com' &&
        ['bookmark', 'like'].includes(msg.change?.kind);
      if (!native && sender.url?.split('#')[0] !== chrome.runtime.getURL('ideas.html')) return;
      void writeIdea(msg.id, msg.change).then(changed => sendResponse({ok:true, changed}),
        e => sendResponse({ok:false, error:e.message}));
      return true;
    }
    if (msg.type === 'capx:ideas-frame' && sender.id === chrome.runtime.id &&
        sender.tab?.id && sender.frameId && sender.url?.split('#')[0] === chrome.runtime.getURL('ideas.html')) {
      void chrome.tabs.sendMessage(sender.tab.id, { ...msg, type: 'capx:ideas-host' }, {frameId:0})
        .then(sendResponse, () => sendResponse(false));
      return true;
    }

    if (msg.type === 'capx:pulse-frame') {
      if (sender.id !== chrome.runtime.id || !sender.tab?.id || !sender.frameId ||
          sender.url?.split('#')[0] !== chrome.runtime.getURL('pulse.html') ||
          !sender.tab.url?.startsWith('https://') || typeof msg.nonce !== 'string') return;
      void chrome.tabs.sendMessage(sender.tab.id, {type:'capx:verify-pulse', nonce:msg.nonce, context:msg.context === true}, {frameId:0})
        .then(result=>sendResponse(result),()=>sendResponse(false));
      return true;
    }

    if (msg.type === 'capx:component-preview') {
      if (sender.id !== chrome.runtime.id || sender.origin !== 'https://capx.iamwilllee.com' ||
          sender.frameId !== 0 || !sender.url || typeof msg.version !== 'string' ||
          !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(msg.version)) return;
      const id = new URL(sender.url).pathname.match(/^\/(?:en\/)?components\/([a-z][a-z0-9-]{0,47})(?:\.html)?$/)?.[1];
      if (!id) return;
      const params = new URLSearchParams({ id, version: msg.version });
      void chrome.tabs.create({url: chrome.runtime.getURL('ideas.html') + '#components?' + params})
        .then(() => sendResponse(true), () => sendResponse(false));
      return true;
    }

    if (msg.type === 'capx:trial') {
      if (sender.id !== chrome.runtime.id || sender.origin !== 'https://capx.iamwilllee.com' ||
          sender.frameId !== 0 || !sender.url) return;
      const id = new URL(sender.url).pathname.match(/^\/(?:en\/)?market\/([a-z][a-z0-9-]{1,47})(?:\.html)?$/)?.[1];
      if (!id) return;
      void onlineCatalog().then(async items => {
        const item = items.find(c => c.preset.id === id && c.preset.version === msg.version);
        if (!item) return false;
        await launch(item);
        return true;
      }).then(sendResponse, () => sendResponse(false));
      return true;
    }

    if (msg.type === 'capx:gallery') {
      if (sender.id !== chrome.runtime.id || sender.origin !== 'https://x.com' || sender.frameId !== 0) return;
      const result = loadGallery();
      result.then(sendResponse, () => sendResponse(null));
      return true;
    }

    if (msg.type === 'capx:sync-hide-scripts') {
      syncHideScripts().then(() => sendResponse({ ok: true }));
      return true;
    }

    return false;
  });
});
