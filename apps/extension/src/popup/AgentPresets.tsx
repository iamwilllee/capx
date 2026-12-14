import {marketURL} from '../lib/catalog';
import React, { useState, useEffect, useRef } from 'react';
import { derivePreset, validHost, widgetSource, parsePreset, type Preset } from '../lib/recipe';
import { labels } from '../lib/xProfile';
import {
  changePreset,
  emptyLibrary,
  libraryKey,
  PREVIEW_PORT,
  readLibrary,
  readLegacyXPresets,
  samePreset,
  selected,
  type Change,
  type Library,
} from '../lib/presets';
import { ensureRecipeInjected } from '../lib/hideInject';

export function useLibrary(host?: string) {
  const [library, set] = useState(emptyLibrary);
  useEffect(() => {
    set(emptyLibrary);
    if (!validHost(host)) return;
    let live = true;
    const refresh = () =>
      void readLibrary(host).then((value) => {
        if (live) set(value);
      });
    refresh();
    const update = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && changes[libraryKey(host)]) refresh();
    };
    browser.storage.onChanged.addListener(update);
    return () => {
      live = false;
      browser.storage.onChanged.removeListener(update);
    };
  }, [host]);
  return library;
}

function download(preset: Preset) {
  const a = document.createElement('a');
  a.href =
    'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(parsePreset(preset), null, 2));
  a.download = preset.id + '.capx.json';
  a.click();
}

const positions = { left: '左侧留白', right: '右侧留白', sidebar: '右侧栏' };
const sourceNames = {
  creators: '公开博主',
  collection: '本地清单',
  favorites: '常看博主',
  topics: '话题',
  'quick-links': '快捷链接',
};
const types = {
  favorites: '常看博主',
  topics: '关注话题',
  'quick-links': '快捷链接',
};

const webLabels: Record<string, string> = {
  feed: '主内容',
  post: '文章或卡片',
  postText: '正文',
  code: '代码块',
  navigation: '导航',
  sidebar: '侧栏',
  footer: '页脚',
  comments: '评论',
};
export function ElementSummary({ preset }: { preset: Preset }) {
  if (!preset.elements?.length) return null;
  const names = { clock: '时钟', progress: '阅读进度', outline: '目录' };
  return (
    <div className="rule-hint">
      {preset.elements.map((rule, i) => {
        const label = rule.target.includes(':')
          ? '指定元素 ' + (i + 1)
          : (webLabels[rule.target] ?? rule.target);
        const insert = rule.insert;
        return (
          <div key={rule.target}>
            {label}
            {rule.style ? ' · 调整样式' : ''}
            {insert ? ' · ' + (insert.position === 'before' ? '前置' : '后置') + names[insert.type] : ''}
          </div>
        );
      })}
      {preset.elements.some((r) => r.target.includes(':')) && (
        <p>按页面结构定位，保存后对整个域名生效。同一位置的内容变化时可能匹配到其他元素。</p>
      )}
    </div>
  );
}

export function MissingRegions({ keys }: { keys?: string[] }) {
  if (!keys?.length) return null;
  return (
    <p className="rule-hint warn">
      预览时未找到{keys.map((k) => webLabels[k] ?? (k.includes(':') ? '指定元素' : k)).join('、')}
      。这些设置将在匹配的页面生效。
    </p>
  );
}

function LegacyXPresets({ library, review }: { library: Library; review: (p: Preset) => void }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof readLegacyXPresets>>>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void readLegacyXPresets().then(setItems, () => setFailed(true));
  }, []);
  if (failed) return <p className="rule-hint warn">无法读取旧配方，请重新打开弹窗。</p>;
  const available = items.filter(({ preset }) =>
    !library.items.some(p => p.id === preset.id && samePreset(p, preset)));
  if (!available.length) return null;
  return (
    <details>
      <summary>找回旧配方</summary>
      <p className="rule-hint">以下来自本机旧库。预览后确认启用，或导出文件备份。</p>
      {available.map(({ preset, source }, index) => (
        <div className="market-item" key={index}>
          <div className="market-text">
            <strong>{preset.name} · v{preset.version}</strong>
            <div className="rule-hint">{source} · {preset.id}</div>
          </div>
          <button className="link" onClick={() => review(preset)}>查看配方</button>
          <button className="link" onClick={() => download(preset)}>导出</button>
        </div>
      ))}
    </details>
  );
}

function ForkPreset({ parent, review }: { parent: Preset; review: (p: Preset) => void }) {
  const [error, setError] = useState('');
  return (
    <details className="fork-preset">
      <summary>基于当前配方改造</summary>
      <p className="rule-hint">继承 {parent.name} 的设置，另存为独立配方。原配方和后续更新互不影响。</p>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const size = data.get('size');
        try {
          review(derivePreset(parent, {
            extends: parent.id,
            id: 'local-' + crypto.randomUUID(),
            name: String(data.get('name')).trim(),
            version: '1.0.0',
            layout: { feedWidth: Number(data.get('width')) },
            ...(size ? { styles: { postText: { fontSize: Number(size) } } } : {}),
            ...(data.has('removeWidgets') ? { widgets: [] } : {}),
          }));
        } catch (err) {
          setError((err as Error).message);
        }
      }}>
        <label>新配方名称<input className="text-input" name="name" required maxLength={64} defaultValue={parent.name.slice(0, 57) + ' · 我的版'} /></label>
        <label>内容宽度 (px)<input className="text-input" name="width" type="number" required min={480} max={1200} defaultValue={parent.layout.feedWidth} /></label>
        <label>正文字号 (px)<input className="text-input" name="size" type="number" min={12} max={26} placeholder="沿用原设置" defaultValue={parent.styles?.postText?.fontSize} /></label>
        {!!parent.widgets.length && <label>移除附加组件<input type="checkbox" name="removeWidgets" /></label>}
        {error && <p role="alert" className="rule-hint warn">{error}</p>}
        <button type="submit" className="action-btn">生成新配方</button>
      </form>
    </details>
  );
}

export function AgentPresets({
  library,
  host,
  tabId,
  draft,
  review,
  clear,
  flash,
}: {
  host: string;
  library: Library;
  tabId?: number;
  draft: Preset | null;
  review?: (p: Preset) => void;
  clear: () => void;
  flash: (msg: string, warn?: boolean) => void;
}) {
  const port = useRef<chrome.runtime.Port | null>(null);
  const [preview, setPreview] = useState<'idle' | 'loading' | 'shown'>('idle');
  const pending = useRef(0);
  const [missing, setMissing] = useState<string[]>([]);
  const stop = () => {
    pending.current++;
    const prev = port.current;
    port.current = null;
    prev?.disconnect();
    setPreview('idle');
  };
  useEffect(() => {
    stop();
    return stop;
  }, [draft, tabId]);
  useEffect(() => {
    if (preview !== 'loading') return;
    const timeout = window.setTimeout(() => {
      stop();
      flash('预览超时，请刷新页面后重试', true);
    }, 8000);
    return () => window.clearTimeout(timeout);
  }, [preview]);
  const existing = library.items.find((p) => p.id === draft?.id);
  const active = selected(library);
  const show = async () => {
    if (!draft || !tabId) return;
    setPreview('loading');
    const id = ++pending.current;
    try {
      const result = await ensureRecipeInjected(tabId);
      if (id !== pending.current) return;
      if (!result.ok) throw Error(result.error);
      const connection = chrome.tabs.connect(tabId, { name: PREVIEW_PORT, frameId: 0 });
      port.current = connection;
      connection.onDisconnect.addListener(() => {
        if (port.current !== connection) return;
        stop();
        flash('预览连接已关闭，请刷新页面后重试', true);
      });
      connection.onMessage.addListener((reply) => {
        if (port.current !== connection) return;
        if (reply.ok) {
          setPreview('shown');
          setMissing(reply.missing ?? []);
        } else {
          stop();
          flash(/不支持字段/.test(reply.error) ? '页面脚本版本过旧，请刷新网页再预览。' : reply.error, true);
        }
      });
      connection.postMessage(draft);
    } catch (e) {
      stop();
      flash((e as Error).message, true);
    }
  };
  const apply = async (action: Change) => {
    try {
      await changePreset(action, host);
      stop();
      clear();
      flash(action === 'undo' ? '已回滚上次操作' : '配方已更新');
    } catch (e) {
      flash((e as Error).message, true);
    }
  };
  return (
    <section className="card agent-presets">
      <div className="card-head">
        <h2 className="card-title">{draft ? '配方详情' : '已保存的配方'}</h2>
        {!!library.history?.length && !draft && (
          <button className="link" onClick={() => apply('undo')}>
            回滚上次操作
          </button>
        )}
      </div>
      {draft ? (
        <>
          <strong>
            {draft.name} · v{draft.version}
          </strong>
          <p className="rule-hint">
            {draft.hosts[0]} · {draft.id}
            {draft.author ? ' · ' + draft.author : ''}
          </p>
          {draft.reading && (
            <p className="rule-hint">
              启用后进入 X 首页会优先打开「{draft.timeline === 'for-you' ? '为你推荐' : '正在关注'}」。可隐藏转帖，标记首条可见帖子。阅读标记仅保存在本机。
            </p>
          )}
          <ElementSummary preset={draft} />
          {draft.elements?.length ? (
            <details>
              <summary>指定元素 · {draft.elements.length} 项</summary>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {JSON.stringify(draft.elements, null, 2)}
              </pre>
            </details>
          ) : null}
          {draft.styles && (
            <details>
              <summary>区域样式 · {Object.keys(draft.styles).length} 项</summary>
              <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(draft.styles, null, 2)}</pre>
            </details>
          )}
          <dl>
            <dt>隐藏</dt>
            <dd>
              {draft.hide
                .map((key) =>
                  key === 'ads'
                    ? '推广'
                    : key === 'sidebar'
                      ? '侧栏'
                      : key === 'comments'
                        ? '评论'
                        : key === 'footer'
                          ? '页脚'
                          : labels[key].replace(/^隐藏/, ''),
                )
                .join('、') || '无'}
            </dd>
            <dt>{draft.base === 'web' ? '主栏上限' : '信息流'}</dt>
            <dd>{draft.layout.feedWidth} px</dd>
            <dt>配色</dt>
            <dd>
              {!Object.keys(draft.theme).length
                ? '跟随网站'
                : Object.entries(draft.theme).map(([key, color]) => (
                    <span
                      key={key}
                      className="preset-color"
                      title={key + ' ' + color}
                      style={{ background: color }}
                    />
                  ))}
            </dd>
            {Object.entries(positions).map(([key, label]) => {
              const group = draft.widgets.filter((w) => w.position === key);
              return group.length ? (
                <React.Fragment key={key}>
                  <dt>{label}</dt>
                  <dd>
                    {group
                      .map((w) =>
                        'source' in w
                          ? w.title + '（' + sourceNames[w.source] + ' · ' + w.limit + ' 项）'
                          : types[w.type],
                      )
                      .join('、')}
                  </dd>
                </React.Fragment>
              ) : null;
            })}
            {draft.base === 'x' && !draft.widgets.length && (
              <>
                <dt>附加组件</dt>
                <dd>无</dd>
              </>
            )}
          </dl>
          {draft.widgets.some((w) => widgetSource(w) === 'creators') && (
            <p className="rule-hint">
              预览时从 img.boomboom.nyc.mn 读取公开博主名单，缓存 6 小时。按需加载公开头像和封面。
            </p>
          )}
          {draft.widgets.some((w) => widgetSource(w) !== 'creators') && (
            <p className="rule-hint">预览和启用时，所选组件的本机内容会显示在 X 页面，网站脚本可读取。</p>
          )}
          {preview === 'shown' && <MissingRegions keys={missing} />}
          {existing && (
            <p className="rule-hint warn">
              将替换 {existing.name} v{existing.version}，旧版会保留在「切换配方 → 版本历史」。
            </p>
          )}
          <p className="rule-hint">
            {!tabId
              ? '请先启用本站后导入。'
              : preview === 'shown'
                ? '临时预览中。关闭弹窗即可还原。'
                : '预览只影响当前标签，安装后适用于 ' + host + '。'}
          </p>
          <div className="preset-actions">
            <button
              className="link"
              onClick={() => {
                stop();
                clear();
              }}
            >
              取消
            </button>
            <button
              className="action-btn"
              disabled={!tabId || preview === 'loading'}
              onClick={preview === 'shown' ? stop : show}
            >
              {preview === 'shown' ? '查看原样' : preview === 'loading' ? '应用中…' : '预览效果'}
            </button>
            <button
              className="grant-btn"
              disabled={preview !== 'shown'}
              onClick={() => apply({ install: draft })}
            >
              {existing ? '替换并启用' : '安装并启用'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="rule-hint">
            {library.items.length
              ? '点导出即可分享配方，本机内容不会写入文件。'
              : '本站还没有已保存的配方。可以导入文件，或从首页查看本站推荐配方。'}
          </p>
          {host === 'x.com' && review && <LegacyXPresets library={library} review={review} />}
          {active && review && <ForkPreset key={active.id} parent={active} review={review} />}
          {library.items.map((p) => (
            <React.Fragment key={p.id}>
              <div className="market-item">
                <div className="market-text">
                  <strong>{p.name}</strong>
                  <div className="rule-hint">
                    {p.id} · v{p.version}
                  </div>
                </div>
                <div className="head-actions">
                  {active === p ? (
                    <button className="link" onClick={() => apply({ activate: null })}>
                      停用
                    </button>
                  ) : (
                    <button className="link" disabled={!tabId} onClick={() => apply({ activate: p.id })}>
                      启用
                    </button>
                  )}
                  <button className="link" onClick={() => download(p)}>
                    导出
                  </button>
                  <button className="link" title="导出文件后在官网检查并投稿" onClick={() => {
                    download(p);
                    void chrome.tabs.create({url:marketURL+'/submit'});
                  }}>投稿</button>
                  <button className="link" onClick={() => apply({ remove: p.id })}>
                    移除
                  </button>
                </div>
              </div>
              {review && library.revisions?.some(r => r.preset.id === p.id) && (
                <details>
                  <summary>版本历史</summary>
                  <p className="rule-hint">按替换时间排列，最多保留 10 个旧版。预览后可恢复。</p>
                  {library.revisions.filter(r => r.preset.id === p.id).map(({ preset, at }, i) => (
                    <div className="market-item" key={i}>
                      <div className="market-text">
                        <strong>{preset.name} · v{preset.version}</strong>
                        <p className="rule-hint">{new Date(at).toLocaleString()} · {preset.layout.feedWidth} px</p>
                      </div>
                      <button className="link" disabled={!tabId} onClick={() => review(preset)}>预览旧版</button>
                    </div>
                  ))}
                </details>
              )}
            </React.Fragment>
          ))}
        </>
      )}
    </section>
  );
}
