import { openHub } from '../lib/catalog';
import { Sparkles, ChevronRight, Unplug } from 'lucide-react';
import { readDraft, draftKey, discardDraft, samePreset, type Revision } from '../lib/presets';
import { widgetSource, type Preset } from '../lib/recipe';
import { useState, useEffect } from 'react';
import type { BridgeStatus } from '../lib/mcpBridge';
import { ensureRecipeInjected } from '../lib/hideInject';
import { useLibrary, MissingRegions, ElementSummary } from './AgentPresets';

// The user first reviews the exact thumbnail locally. No full-size image enters the bridge.
async function thumbnail(tabId: number, host: string) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || new URL(tab.url ?? '').origin !== 'https://' + host) throw Error('请先打开当前标签');
  const image = new Image();
  image.src = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 });
  await image.decode();
  const after = await chrome.tabs.get(tabId);
  if (!after.active || after.url !== tab.url) throw Error('标签页已切换');
  const canvas = document.createElement('canvas');
  for (const width of [800, 640, 480, 320]) {
    const scale = Math.min(1, width / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.74);
    if (data.length < 60000) return data;
  }
  throw Error('预览图片过大');
}

export function McpPanel({ tabId, host, resume }: { tabId: number; host: string; resume: (p: Preset) => void }) {
  const [status, set] = useState<BridgeStatus>({ connected: false });
  const [reload, setReload] = useState(false);
  const [failure, setFailure] = useState('');
  const library = useLibrary(host);
  const [draft, setDraft] = useState<Revision | null>(null);
  useEffect(() => {
    let live = true;
    const refresh = () => void readDraft(host).then(value => {
      if (live) setDraft(value);
    }).catch(() => live && setFailure('无法读取本站草稿'));
    const update = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && changes[draftKey(host)]) refresh();
    };
    refresh();
    chrome.storage.onChanged.addListener(update);
    return () => {
      live = false;
      chrome.storage.onChanged.removeListener(update);
    };
  }, [host]);
  const [shot, setShot] = useState<{ token: string; url: string }>();
  const token = status.visualRequest;
  useEffect(() => {
    setShot(undefined);
  }, [token]);
  const { connected, preview, request, error } = status;
  async function action(name: string) {
    try {
      if (name !== 'status') setFailure('');
      if (name === 'review' && token) {
        setShot({ token, url: await thumbnail(tabId, host) });
        return;
      }
      if (name === 'start') {
        if (!(await chrome.permissions.request({ permissions: ['nativeMessaging'] })))
          throw Error('未授权本机通信');
        const ready = await ensureRecipeInjected(tabId);
        if (!ready.ok) throw Error(ready.error);
      }
      const reply = await chrome.runtime.sendMessage({
        type: 'capx:mcp',
        tabId,
        action: name,
        request,
        token,
        jpeg: name === 'share' && shot?.token === token ? shot?.url.split(',')[1] : undefined,
      });
      if (reply?.error && name === 'share') throw Error(reply.error);
      if (name === 'start') setReload(!!reply?.needsReload);
      if (typeof reply?.connected === 'boolean') set(reply);
    } catch (e) {
      setFailure((e as Error).message);
    }
  }
  useEffect(() => {
    void action('status');
    const timer = setInterval(() => void action('status'), 1000);
    return () => clearInterval(timer);
  }, [tabId, host]);
  const previous = library.items.find((p) => p.id === preview?.id);
  return (
    <section className="agent-entry">
      <button className="command" onClick={() => action(connected ? 'stop' : 'start')}>
        <Sparkles size={17} />
        {connected ? (
          <>
            <span>Agent 已连接</span>
            <small>断开连接</small>
            <Unplug size={15} />
          </>
        ) : (
          <>
            连接我的 Agent
            <ChevronRight size={15} />
          </>
        )}
      </button>
      <p className="rule-hint">
        {failure ||
          error ||
          (connected
            ? '仅限当前页面，刷新或 30 分钟后断开。'
            : '共享布局、配方、本站草稿和所选元素路径，图片需单独确认。')}
      </p>
      {(connected || failure || error) && (
        <button className="link" onClick={() => openHub('guide', host)}>
          {connected ? '复制给 Agent 的示例指令' : '查看连接步骤'}
        </button>
      )}
      {reload && !connected && (
        <button className="link" onClick={() => chrome.runtime.reload()}>
          重新加载 Capx
        </button>
      )}
      {draft && draft.preset.hosts[0] === host && !preview && (
        <div className="market-item">
          <div className="market-text">
            <strong>{draft.preset.name}</strong>
            <p className="rule-hint">本机草稿 · {new Date(draft.at).toLocaleString()}</p>
          </div>
          <button className="link" onClick={() => resume(draft.preset)}>继续预览</button>
          <button className="link" onClick={() => {
            if (window.confirm('删除这份本机草稿？已启用的配方不受影响。'))
              void discardDraft(host, draft).catch(() => setFailure('未能删除草稿'));
          }}>删除</button>
        </div>
      )}
      {token && (
        <div>
          <p>Agent 请求查看当前可视区域，可能包含私信和账号信息。请检查后再发送。</p>
          {shot?.token === token && <img width="100%" alt="待共享的页面缩略图" src={shot.url} />}
          <div className="preset-actions">
            <button className="link" onClick={() => action('decline')}>
              拒绝
            </button>
            {shot?.token === token ? (
              <button className="grant-btn" onClick={() => action('share')}>
                仅共享这张图
              </button>
            ) : (
              <button className="link" onClick={() => action('review')}>
                先在本机查看
              </button>
            )}
          </div>
        </div>
      )}
      {preview && (
        <>
          <strong>
            {request ? '请求保存' : '正在预览'} · {preview.name}
          </strong>
          <p>
            {preview.id} v{preview.version} · {preview.layout.feedWidth}px ·{' '}
            {preview.widgets.length + (preview.elements?.filter((e) => e.insert).length ?? 0)} 个组件
          </p>
          {draft && samePreset(draft.preset, preview) && (
            <p className="rule-hint">已存为本机草稿，刷新后可继续预览。</p>
          )}
          <ElementSummary preset={preview} />
          <MissingRegions keys={status.missing} />
          {preview.widgets.some((w) => widgetSource(w) === 'creators') && (
            <p>画廊从 img.boomboom.nyc.mn 读取公开名单，缓存 6 小时。头像和封面按需加载。</p>
          )}
          <details>
            <summary>查看完整配置</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(preview, null, 2)}
            </pre>
          </details>
          {request && previous && (
            <p>
              将替换 {previous.name} v{previous.version}
            </p>
          )}
          <div className="preset-actions">
            <button className="link" onClick={() => action('reject')}>
              撤销预览
            </button>
            {request && (
              <button className="grant-btn" onClick={() => action('approve')}>
                确认保存并启用
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
