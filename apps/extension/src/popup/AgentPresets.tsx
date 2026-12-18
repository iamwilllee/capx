import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/flatpack/dialog';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Radio } from '@base-ui/react/radio';
import { Ellipsis, Plus, ArrowLeft } from 'lucide-react';
import { WebPulseEditor, WidgetEditor, InlineEditor, Choice, names } from './WidgetEditor';
import { marketURL } from '../lib/catalog';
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
  creators: '本机博主名单',
  inspiration: '灵感收藏',
  rediscover: '随机回顾',
  collection: '本地清单',
  favorites: '常看博主',
  topics: '话题',
  'quick-links': '快捷链接',
};
const types = {
  pulse: '任务与对话（网页右侧）',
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
  if (failed) return <p className="rule-hint warn">无法读取旧配方，请重新打开工作台。</p>;
  const available = items.filter(
    ({ preset }) => !library.items.some((p) => p.id === preset.id && samePreset(p, preset)),
  );
  if (!available.length) return null;
  return (
    <details>
      <summary>找回旧配方</summary>
      <p className="rule-hint">以下来自本机旧库。预览后确认启用，或导出文件备份。</p>
      {available.map(({ preset, source }, index) => (
        <div className="market-item" key={index}>
          <div className="market-text">
            <strong>
              {preset.name} · v{preset.version}
            </strong>
            <div className="rule-hint">
              {source} · {preset.id}
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => review(preset)}>
            查看配方
          </Button>
          <Button size="sm" variant="secondary" onClick={() => download(preset)}>
            导出
          </Button>
        </div>
      ))}
    </details>
  );
}

function ForkPreset({
  parent,
  review,
  tabId,
}: {
  parent: Preset;
  review: (p: Preset) => void;
  tabId?: number;
}) {
  const [error, setError] = useState('');
  const [elements, setElements] = useState(parent.elements ?? []);
  const initialReading = parent.reading ? (parent.timeline ?? 'following') : 'off';
  const [reading, setReading] = useState(initialReading);
  const [widgets, setWidgets] = useState(parent.widgets);
  const [name, setName] = useState(parent.name.slice(0, 57) + ' · 我的版');
  const [width, setWidth] = useState(String(parent.layout.feedWidth));
  const [size, setSize] = useState(String(parent.styles?.postText?.fontSize ?? ''));
  const [id] = useState(() => 'local-' + crypto.randomUUID());
  const edited =
    JSON.stringify(elements) !== JSON.stringify(parent.elements ?? []) ||
    reading !== initialReading ||
    name !== parent.name.slice(0, 57) + ' · 我的版' ||
    width !== String(parent.layout.feedWidth) ||
    size !== String(parent.styles?.postText?.fontSize ?? '') ||
    JSON.stringify(widgets) !== JSON.stringify(parent.widgets);
  const [live, setLive] = useState(false);
  const build = React.useCallback(
    () =>
      derivePreset(parent, {
        extends: parent.id,
        id,
        name: name.trim(),
        version: '1.0.0',
        layout: { feedWidth: Number(width) },
        widgets,
        ...(parent.elements || elements.length ? { elements } : {}),
        ...(reading === initialReading
          ? {}
          : reading === 'off'
            ? { reading: false }
            : { reading: true, timeline: reading }),
        ...(size ? { styles: { postText: { fontSize: Number(size) } } } : {}),
      }),
    [parent, id, name, width, widgets, size, reading, elements],
  );

  const port = useRef<chrome.runtime.Port | null>(null);
  useEffect(() => {
    if (!live || !tabId) return;
    let closed = false;
    void ensureRecipeInjected(tabId)
      .then((result) => {
        if (closed) return;
        if (!result.ok) throw Error(result.error);
        const channel = chrome.tabs.connect(tabId, { name: PREVIEW_PORT, frameId: 0 });
        port.current = channel;
        channel.onDisconnect.addListener(() => {
          if (!closed) {
            setLive(false);
            setError('预览连接已关闭，请刷新页面后重试');
          }
        });
        channel.onMessage.addListener((reply) => {
          if (!closed && !reply.ok) {
            setLive(false);
            setError(reply.error || '预览失败');
          }
        });
        setConnected(true);
      })
      .catch((e) => {
        if (!closed) {
          setLive(false);
          setError(e.message);
        }
      });
    return () => {
      closed = true;
      port.current?.disconnect();
      port.current = null;
      setConnected(false);
    };
  }, [live, tabId]);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!live || !connected) return;
    const timer = setTimeout(() => {
      try {
        port.current?.postMessage(build());
        setError('');
      } catch (err) {
        setError((err as Error).message);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [build, connected, live]);

  return (
    <div
      data-move-input={edited ? '' : undefined}
      data-move-preview={live ? '' : undefined}
      className="fork-preset"
    >
      <p className="rule-hint">继承 {parent.name} 的设置，另存为独立配方。原配方保持不变。</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          try {
            setLive(false);
            review(build());
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <label>
          新配方名称
          <Input
            size="sm"
            name="name"
            required
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          内容宽度 (px)
          <Input
            size="sm"
            name="width"
            type="number"
            required
            min={480}
            max={1200}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
          />
        </label>
        <label>
          正文字号 (px)
          <Input
            size="sm"
            name="size"
            type="number"
            min={12}
            max={26}
            placeholder="沿用原设置"
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
        </label>
        <InlineEditor items={elements} change={setElements} />
        {parent.base === 'web' && (
          <WebPulseEditor host={parent.hosts[0]} items={widgets} change={setWidgets} />
        )}
        <Switch label="实时预览" checked={live} disabled={!tabId} onCheckedChange={setLive} />
        {parent.base === 'x' && (
          <>
            <label>
              阅读工具
              <Choice
                label="阅读工具"
                value={reading}
                choices={{ off: '关闭', following: '正在关注', 'for-you': '为你推荐' }}
                change={(v) => setReading(v as typeof reading)}
              />
            </label>
            <WidgetEditor items={widgets} change={setWidgets} />
            <p className="rule-hint">
              预览会把画廊、清单等组件内容展示在 X 页面，网站脚本可读取。Pulse
              预览只显示位置，启用后需手动连接 Codex。
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="rule-hint warn">
            {error}
          </p>
        )}
        <Button type="submit">生成新配方</Button>
      </form>
    </div>
  );
}

export function AgentPresets({
  manage,
  onImport,
  library,
  host,
  tabId,
  draft,
  review,
  clear,
  flash,
}: {
  manage?: boolean;
  onImport?: () => void;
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
  const [editing, edit] = useState<Preset | null>(null);
  const [removing, remove] = useState<Preset | null>(null);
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
  if (!draft && manage)
    return (
      <section className="data-tools">
        <h2>数据管理</h2>
        <Button variant="outline" size="sm" disabled={!library.history?.length} onClick={() => apply('undo')}>
          回滚上次操作
        </Button>
        {host === 'x.com' && review && <LegacyXPresets library={library} review={review} />}
        {review && !!library.revisions?.length && (
          <details>
            <summary>版本历史</summary>
            {library.revisions.map(({ preset, at }, i) => (
              <div key={i} className="market-item">
                <div className="market-text">
                  <strong>
                    {preset.name} · v{preset.version}
                  </strong>
                  <p className="rule-hint">
                    {new Date(at).toLocaleString()} · {preset.layout.feedWidth} px
                  </p>
                </div>
                <Button variant="secondary" size="sm" disabled={!tabId} onClick={() => review(preset)}>
                  预览旧版
                </Button>
              </div>
            ))}
          </details>
        )}
      </section>
    );
  if (!draft && editing && review)
    return (
      <section className="data-tools">
        <Button size="sm" variant="secondary" onClick={() => edit(null)}>
          <ArrowLeft size={15} />
          返回配方
        </Button>
        <ForkPreset
          tabId={tabId}
          parent={editing}
          review={(p) => {
            edit(null);
            review(p);
          }}
        />
      </section>
    );
  return (
    <section
      className={draft ? 'card agent-presets' : 'recipe-library'}
      data-move-preview={preview !== 'idle' ? '' : undefined}
      data-move-input={draft && review && !manage ? '' : undefined}
    >
      <div className="library-heading">
        <h2>{draft ? '配方详情' : '我的配方'}</h2>
        {!draft && onImport && (
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label="导入配方"
            title="导入配方"
            onClick={onImport}
          >
            <Plus size={17} />
          </Button>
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
              启用后进入 X 首页会优先打开「{draft.timeline === 'for-you' ? '为你推荐' : '正在关注'}
              」。可隐藏转帖，标记首条可见帖子。阅读标记仅保存在本机。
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
            <dd>
              {draft.hosts[0] === 'github.com' && draft.widgets.some((w) => w.type === 'pulse')
                ? '跟随网站'
                : draft.layout.feedWidth + ' px'}
            </dd>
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
            <p className="rule-hint">仅展示你手动导入的本机名单，X 网页脚本可读取。</p>
          )}
          {draft.widgets.some((w) => w.type !== 'pulse' && widgetSource(w) !== 'creators') && (
            <p className="rule-hint">预览和启用时，所选组件的本机内容会显示在 X 页面，网站脚本可读取。</p>
          )}
          {draft.widgets.some((w) => w.type === 'pulse') && (
            <p className="rule-hint">
              {draft.hosts[0] === 'github.com'
                ? '点右下角「GitHub Pilot」查看近期任务，进入仓库可关联本机项目。'
                : draft.hosts[0] === 'www.youtube.com'
                  ? '在视频播放页右下角点「学习工作台」，选择会话后可整理笔记。'
                  : draft.base === 'x'
                    ? '在 X 首页点「任务与对话」连接 Codex。'
                    : '在页面右下角点「Pulse」连接 Codex。'}
            </p>
          )}
          {preview === 'shown' && <MissingRegions keys={missing} />}
          {existing && (
            <p className="rule-hint warn">
              将替换 {existing.name} v{existing.version}，旧版会保留在「设置 → 版本历史」。
            </p>
          )}
          <p className="rule-hint">
            {!tabId
              ? '请先启用本站后导入。'
              : preview === 'shown'
                ? '临时预览中。关闭工作台即可还原。'
                : '预览只影响当前标签，安装后适用于 ' + host + '。'}
          </p>
          <div className="preset-actions">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                stop();
                clear();
              }}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!tabId || preview === 'loading'}
              onClick={preview === 'shown' ? stop : show}
            >
              {preview === 'shown' ? '查看原样' : preview === 'loading' ? '应用中…' : '预览效果'}
            </Button>
            <Button
              size="sm"

              disabled={preview !== 'shown'}
              onClick={() => apply({ install: draft })}
            >
              {existing ? '替换并启用' : '安装并启用'}
            </Button>
          </div>
        </>
      ) : (
        <>
          {!library.items.length && (
            <p className="empty">还没有保存配方。可以从市场试用，或点右上角的 ＋ 导入。</p>
          )}
          {!tabId && !!library.items.length && <p className="rule-hint">请先在「本站」启用网站权限。</p>}
          {/* Flatpack radio structure, with a separate menu outside each label. */}
          <RadioGroup
            data-slot="radio-group"
            className="recipe-options"
            aria-label="本站配方"
            value={active?.id ?? ''}
            onValueChange={(id) => {
              if (tabId && id && id !== active?.id) void apply({ activate: String(id) });
            }}
          >
            {[...library.items]
              .sort((a, b) => Number(b === active) - Number(a === active))
              .map((p) => {
                const enabled = p === active;
                const summary =
                  p.widgets.map((w) => names[widgetSource(w)]).join(' · ') ||
                  (p.base === 'x' ? '精简时间线' : host);
                return (
                  <div className="library-row" key={p.id} data-selected={enabled}>
                    <label className="library-select" data-slot="radio" data-disabled={!enabled && !tabId}>
                      <Radio.Root value={p.id} disabled={!enabled && !tabId} aria-label={p.name}>
                        <Radio.Indicator
                          keepMounted
                          data-slot="radio-circle"
                          render={(props, state) => (
                            <span {...props} data-state={state.checked ? 'checked' : 'unchecked'}>
                              {state.checked && <span data-slot="radio-dot" />}
                            </span>
                          )}
                        />
                      </Radio.Root>
                      <span data-slot="radio-label">
                        <strong>{p.name}</strong>
                        <small>{summary}</small>
                      </span>
                    </label>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        hideChevron
                        render={<Button variant="ghost" size="icon-sm" aria-label={p.name + ' 的操作'} />}
                      >
                        <Ellipsis size={18} />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <div className="menu-meta">
                          {p.id} · v{p.version}
                        </div>
                        {review && (
                          <DropdownMenuItem onSelect={() => edit(p)}>
                            {enabled ? '基于当前配方改造' : '基于此配方改造'}
                          </DropdownMenuItem>
                        )}
                        {enabled && (
                          <DropdownMenuItem onSelect={() => apply({ activate: null })}>停用</DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => download(p)}>导出</DropdownMenuItem>
                        {!p.widgets.some((w) => widgetSource(w) === 'creators') && (
                          <DropdownMenuItem
                            onSelect={() => {
                              download(p);
                              void chrome.tabs.create({ url: marketURL + '/submit' });
                            }}
                          >
                            投稿
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => remove(p)}>
                          移除
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
          </RadioGroup>
          <Dialog
            open={!!removing}
            onOpenChange={(open) => {
              if (!open) remove(null);
            }}
          >
            <DialogContent>
              <DialogTitle>移除配方？</DialogTitle>
              <DialogDescription>将从本站移除「{removing?.name}」。本机名单会保留。</DialogDescription>
              <DialogFooter>
                <Button variant="secondary" size="sm" onClick={() => remove(null)}>
                  取消
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    if (removing) void apply({ remove: removing.id });
                    remove(null);
                  }}
                >
                  移除
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </section>
  );
}
