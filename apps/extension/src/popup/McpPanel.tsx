import { Input } from '@/components/ui/input';
import { openHub } from '../lib/catalog';
import { Button } from '@/components/ui/button';
import { Sparkles, Unplug, History, Undo2, Redo2, MousePointer2, X, RotateCcw, PlugZap } from 'lucide-react';
import { changePreset, readDraft, draftKey, discardDraft, samePreset, type Revision } from '../lib/presets';
import { widgetSource, type Preset } from '../lib/recipe';
import { useState, useEffect, useRef } from 'react';
import type { BridgeStatus } from '../lib/mcpBridge';
import { ensureRecipeInjected } from '../lib/hideInject';
import { useLibrary, MissingRegions, ElementSummary } from './AgentPresets';

// The user first reviews the exact thumbnail locally. No full-size image enters the bridge.
async function thumbnail(tabId: number, host: string) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || new URL(tab.url ?? '').origin !== 'https://' + host) throw Error('请先打开当前标签');
  const [check] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => !!document.querySelector('.capx-pulse-panel:not([hidden])'),
  });
  if (check?.result) throw Error('请先收起网页中的任务与对话，再预览截图');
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

export function McpPanel({
  tabId,
  host,
  resume,
  pendingOnly,
  onReady,
  onTarget,
}: {
  tabId: number;
  host: string;
  pendingOnly?: boolean;
  resume?: (p: Preset) => void;
  onTarget?: (target: string) => void;
  onReady?: (ready: boolean) => void;
}) {
  const owner = useRef<chrome.runtime.Port | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => () => {
    owner.current?.disconnect();
    owner.current = null;
  }, [tabId, host]);

  // Register on demand. A restarted worker may have lost the old panel registration.
  async function registerPanel() {
    owner.current?.disconnect();
    const port = chrome.runtime.connect({ name: 'capx:pulse-design' });
    owner.current = port;
    return new Promise<string>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        port.disconnect();
        reject(Error('工作台连接超时，请重试。'));
      }, 4000);
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        window.clearTimeout(timeout);
        reject(Error('工作台连接中断，请重试。'));
      });
      port.onMessage.addListener((msg) => {
        if (typeof msg?.nonce !== 'string') return;
        window.clearTimeout(timeout);
        resolve(msg.nonce);
      });
    });
  }
  const [status, set] = useState<BridgeStatus>({ connected: false });
  const [reload, setReload] = useState(false);
  const [failure, setFailure] = useState('');
  const library = useLibrary(host);
  const [draft, setDraft] = useState<Revision | null>(null);
  useEffect(() => {
    let live = true;
    const refresh = () =>
      void readDraft(host)
        .then((value) => {
          if (live) setDraft(value);
        })
        .catch(() => live && setFailure('无法读取本站草稿'));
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
  useEffect(() => onReady?.(connected), [connected, onReady]);
  useEffect(() => onTarget?.(status.selection?.target || ''), [onTarget, status.selection?.target]);
  const [copyName, setCopyName] = useState<string>();
  useEffect(() => setCopyName(undefined), [request]);
  const [result, setResult] = useState('');
  async function action(name: string) {
    try {
      if (name !== 'status') {
        setFailure('');
        setResult('');
      }
      if (name === 'review' && token) {
        setShot({ token, url: await thumbnail(tabId, host) });
        return;
      }
      let panelNonce: string | undefined;
      if (name === 'start') {
        setStarting(true);
        setReload(false);
        if (!(await chrome.permissions.request({ permissions: ['nativeMessaging'] })))
          throw Error('未授权本机通信');
        const ready = await ensureRecipeInjected(tabId);
        if (!ready.ok) throw Error(ready.error);
        if (onReady) panelNonce = await registerPanel();
      }
      const reply = await chrome.runtime.sendMessage({
        type: 'capx:mcp',
        design: Boolean(onReady),
        panelNonce,
        windowId: (await chrome.windows?.getCurrent())?.id,
        host,
        tabId,
        action: name,
        request,
        copyName: name === 'approve' ? copyName?.trim() : undefined,
        token,
        jpeg: name === 'share' && shot?.token === token ? shot?.url.split(',')[1] : undefined,
      });
      if (reply?.error && name !== 'status' && name !== 'start') throw Error(reply.error);
      if (onReady && name === 'approve' && reply?.connected) setResult('已保存并启用');
      if (onReady && name === 'reject' && reply?.connected) setResult('已撤销预览');
      if (name === 'start') {
        setReload(!!reply?.needsReload);
        if (!reply?.connected && !reply?.connecting)
          setFailure(reply?.error || '工作台未响应，请重新加载 Capx 并刷新网页。');
      }
      if (reply?.connected && name === 'start') setFailure('');
      if (typeof reply?.connected === 'boolean') set(reply);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      if (name === 'start') setStarting(false);
    }
  }
  useEffect(() => {
    void action('status');
    const timer = setInterval(() => void action('status'), 1000);
    return () => clearInterval(timer);
  }, [tabId, host]);
  const active = library.items.find((p) => p.id === library.active);
  const revisions = library.revisions?.filter((r) => r.preset.id === active?.id) ?? [];
  async function restore(action: 'undo' | 'redo' | Preset) {
    try {
      await changePreset(typeof action === 'string' ? action : { install: action }, host);
      setResult(action === 'undo' ? '已撤销上次操作' : '已恢复');
      setFailure('');
    } catch (e) {
      setFailure((e as Error).message);
    }
  }
  const previous = library.items.find((p) => p.id === preview?.id);
  const showConnection = !pendingOnly || connected || !!failure;
  const canResume = resume && draft && draft.preset.hosts[0] === host && !preview;
  if (!showConnection && !canResume && !token && !preview) return null;
  return (
    <section className="agent-entry">
      {showConnection && (
        <>
          {connected ? (
            <div className="agent-connection">
              <span><PlugZap size={16} /> Agent 已连接</span>
              <Button size="sm" variant="secondary" onClick={() => action('stop')}>
                <Unplug size={14} />断开连接
              </Button>
            </div>
          ) : (
            <Button size="sm" className="agent-connect" disabled={starting || status.connecting} onClick={() => action('start')}>
              <Sparkles size={16} />
              {starting || status.connecting ? '正在连接…' : onReady ? '连接页面以预览' : '连接我的 Agent'}
            </Button>
          )}
          <p className="rule-hint" role={failure || error ? 'alert' : 'status'}>
            {failure ||
              error ||
              (connected
                ? onReady
                  ? '已共享页面布局。刷新或 30 分钟后断开。'
                  : '仅限当前页面，刷新或 30 分钟后断开。'
                : '共享布局、配方、本站草稿和所选元素路径，图片需单独确认。')}
          </p>
        </>
      )}
      {onReady && connected && !token && (
        <div className="preset-actions agent-pick">
          {status.selection && <span title={status.selection.target}>已选 · {status.selection.label}</span>}
          {!status.picking && (
            <Button size="sm" variant="outline" onClick={() => action('pick')}>
              <MousePointer2 size={15} />
              {status.selection ? '重选' : '在页面点选元素'}
            </Button>
          )}
          {(status.picking || status.selection) && (
            <Button size="sm" variant="secondary" onClick={() => action('clear-selection')}>
              <X size={14} />{status.picking ? '取消点选' : '清除选择'}
            </Button>
          )}
        </div>
      )}
      {onReady && !preview && !!(library.history?.length || library.future?.length || revisions.length) && (
        <details className="agent-history">
          <summary><History size={15} />本站修改记录</summary>
          <div className="preset-actions">
            <Button size="sm" variant="secondary" disabled={!library.history?.length} onClick={() => restore('undo')}>
              <Undo2 size={15} />撤销上次操作
            </Button>
            <Button size="sm" variant="secondary" disabled={!library.future?.length} onClick={() => restore('redo')}>
              <Redo2 size={15} />重做
            </Button>
          </div>
          {revisions.map((r) => (
            <Button size="sm" variant="secondary" className="agent-revision" key={r.at} onClick={() => restore(r.preset)}>
              <RotateCcw size={14} />
              <span>恢复 {r.preset.name} · v{r.preset.version}<small>{new Date(r.at).toLocaleString()}</small></span>
            </Button>
          ))}
        </details>
      )}
      {result && !preview && <p role="status">{result}</p>}
      {showConnection && ((!onReady && connected) || (!connected && (failure || error))) && (
        <Button size="sm" variant="secondary" onClick={() => openHub('agent')}>
          {connected ? '查看 Agent 示例指令' : '查看连接步骤'}
        </Button>
      )}
      {reload && !connected && (
        <Button size="sm" variant="secondary" onClick={() => chrome.runtime.reload()}>
          重新加载 Capx
        </Button>
      )}
      {canResume && (
        <div className="market-item">
          <div className="market-text">
            <strong>{draft.preset.name}</strong>
            <p className="rule-hint">本机草稿 · {new Date(draft.at).toLocaleString()}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => resume(draft.preset)}>
            继续预览
          </Button>
          <Button size="sm" variant="secondary"
            onClick={() => {
              if (window.confirm('删除这份本机草稿？已启用的配方不受影响。'))
                void discardDraft(host, draft).catch(() => setFailure('未能删除草稿'));
            }}
          >
            删除
          </Button>
        </div>
      )}
      {token && (
        <div>
          <p>Agent 请求查看当前可视区域，可能包含私信和账号信息。请检查后再发送。</p>
          {shot?.token === token && <img width="100%" alt="待共享的页面缩略图" src={shot.url} />}
          <div className="preset-actions">
            <Button size="sm" variant="secondary" onClick={() => action('decline')}>
              拒绝
            </Button>
            {shot?.token === token ? (
              <Button size="sm" variant="default" onClick={() => action('share')}>
                仅共享这张图
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => action('review')}>
                先在本机查看
              </Button>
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
            <p>博主画廊仅使用你导入的本机名单。</p>
          )}
          <details>
            <summary>查看完整配置</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(preview, null, 2)}
            </pre>
          </details>
          {request && previous && copyName === undefined && (
            <p>
              将替换 {previous.name} v{previous.version}
            </p>
          )}
          {onReady && request && copyName !== undefined && (
            <Input
              aria-label="副本名称"
              maxLength={64}
              value={copyName}
              onChange={(e) => setCopyName(e.target.value)}
            />
          )}
          <div className="preset-actions">
            {onReady && request && (
              <Button size="sm" variant="secondary"
                onClick={() =>
                  setCopyName(copyName === undefined ? preview.name.slice(0, 59) + ' 副本' : undefined)
                }
              >
                {copyName === undefined ? '另存为' : '取消另存'}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => action('reject')}>
              撤销预览
            </Button>
            {request && (
              <Button size="sm"
                variant="default"
                disabled={copyName !== undefined && !copyName.trim()}
                onClick={() => action('approve')}
              >
                {copyName === undefined ? '确认保存并启用' : '保存副本并启用'}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
