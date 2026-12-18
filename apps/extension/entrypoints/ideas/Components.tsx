import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Download, NotebookPen, Sparkles, Bookmark } from 'lucide-react';
import {
  componentRows,
  parseComponent,
  parseComponentCatalog,
  newer,
  type ComponentSpec,
} from '@capx/recipe-core';
import { fetchCatalog } from '../../src/lib/marketFetch';
import { type Idea } from '../../src/lib/ideas';

export const componentPrefix = 'capx:component:v1:';
type Installation = { spec: ComponentSpec; enabled: boolean; previous?: ComponentSpec };
export function installations(data: Record<string, unknown>) {
  const list: Installation[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (!key.startsWith(componentPrefix)) continue;
    try {
      const record = value as Installation;
      const spec = parseComponent(record.spec);
      if (componentPrefix + spec.id !== key) continue;
      const previous = record.previous && parseComponent(record.previous);
      list.push({
        spec,
        enabled: record.enabled === true,
        previous: previous?.id === spec.id ? previous : undefined,
      });
    } catch {
      /* A damaged or newer record must not block other components. */
    }
  }
  return list.sort((a, b) => a.spec.id.localeCompare(b.spec.id));
}
type Context = { items: Idea[]; installed: Installation[] };
type Events = { edit: (item: Idea) => void; ask?: (item: Idea) => void; save: (item: Idea) => void };
function View({ spec, items, events }: { spec: ComponentSpec; items: Idea[]; events?: Events }) {
  const rows = componentRows<Idea>(spec, items, ({ title, url }, i) => ({
    name: title,
    url,
    id: String(i),
    at: 0,
  }));
  return (
    <div className={'component-body ' + spec.view}>
      {!rows.length && <p>暂无符合条件的灵感</p>}
      {rows.map((item) => (
        <div className="component-card" key={item.id}>
          <small>{new URL(item.url).hostname}</small>
          <strong>{item.name}</strong>
          {item.note && <p>{item.note}</p>}
          <div className="component-tools">
            {spec.actions.map((action) => {
              switch (action) {
                case 'open':
                  return (
                    <a
                      key={action}
                      title={item.url}
                      href={events ? item.url : undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ArrowUpRight />
                      打开
                    </a>
                  );
                case 'save':
                  return (
                    <button key={action} disabled={!events} onClick={() => events?.save(item)}>
                      <Bookmark />
                      收录
                    </button>
                  );
                case 'edit':
                  return (
                    <button key={action} disabled={!events} onClick={() => events?.edit(item)}>
                      <NotebookPen />
                      写想法
                    </button>
                  );
                case 'ask-agent':
                  return (
                    <button
                      key={action}
                      title="在 X 的 Pulse 中选择并确认"
                      disabled={!events?.ask}
                      onClick={() => events?.ask?.(item)}
                    >
                      <Sparkles />
                      选给 Pulse
                    </button>
                  );
              }
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
export function Components({
  items,
  installed,
  ids,
  events,
  manage,
}: Context & { ids?: string[]; events: Events; manage: () => void }) {
  const records = ids ? ids.map((id) => installed.find((i) => i.spec.id === id)) : installed;
  return (
    <>
      {records.map((record, i) =>
        !record ? (
          <section key={ids![i]}>
            <button onClick={manage}>查看缺少的组件 · {ids![i]}</button>
          </section>
        ) : (
          record.enabled && (
            <section key={record.spec.id}>
              <strong>{record.spec.title}</strong>
              <View spec={record.spec} items={items} events={events} />
            </section>
          )
        ),
      )}
    </>
  );
}
export function ComponentMarket({ items, installed, back }: Context & { back: () => void }) {
  const [catalog, setCatalog] = useState<ComponentSpec[]>([]);
  const [preview, setPreview] = useState<ComponentSpec>();
  const [message, setMessage] = useState('');
  const [state, setState] = useState('加载中…');
  async function refresh() {
    setState('加载中…');
    try {
      const specs = parseComponentCatalog(await fetchCatalog('components'));
      setCatalog(specs);
      const request = new URLSearchParams(location.hash.split('?')[1]);
      if (request.has('id')) {
        const target = specs.find((s) => s.id === request.get('id') && s.version === request.get('version'));
        if (target) setPreview(target);
        else setMessage('该版本已变更或下架，请在目录中重新选择。');
        history.replaceState(null, '', '#components');
      }
      setState(specs.length ? '' : '暂无上架组件');
    } catch {
      setState('暂时无法获取目录。已安装的组件仍可使用。');
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function apply(id: string, next?: Installation) {
    try {
      const key = componentPrefix + id;
      // An older open tab must not silently undo an update or rollback.
      const saved = await navigator.locks.request(key, async () => {
        const current = installations(await chrome.storage.local.get(key))[0];
        const shown = installed.find((i) => i.spec.id === id);
        if (JSON.stringify(current) !== JSON.stringify(shown)) return false;
        if (next) await chrome.storage.local.set({ [key]: next });
        else await chrome.storage.local.remove(key);
        return true;
      });
      if (!saved) return setMessage('组件已变更，请核对后重试');
      setPreview(undefined);
      setMessage(next ? '已保存到本机' : '已卸载，灵感仍保留');
    } catch {
      setMessage('保存失败，请检查扩展存储空间');
    }
  }
  const existing = installed.find((i) => i.spec.id === preview?.id);
  function inspect(spec: ComponentSpec) {
    setPreview(spec);
    setMessage('');
  }
  return (
    <>
      <header>
        <div className="row">
          <h1>组件市场</h1>
          <a href="https://capx.iamwilllee.com/components" target="_blank" rel="noreferrer">
            浏览官网 ↗
          </a>
          <button onClick={back}>
            <ArrowLeft />
            灵感库
          </button>
        </div>
        <p>组件在本机展示灵感或预设链接。更新需要确认，不会自动发送给 Agent。</p>
        <label className="component-import">
          导入本地 JSON
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setPreview(undefined);
              try {
                if (file.size > 100000) throw Error('文件超过 100 KB');
                inspect(parseComponent(JSON.parse(await file.text())));
              } catch (err) {
                setMessage(err instanceof SyntaxError ? 'JSON 格式错误' : (err as Error).message);
              }
            }}
          />
        </label>
        {message && <p role="status">{message}</p>}
      </header>
      <main className="component-market" key={preview?.id}>
        {preview && (
          <section className="component-preview">
            <div className="row">
              <strong>预览 · {preview.title}</strong>
              <button onClick={() => setPreview(undefined)}>关闭预览</button>
            </div>
            <small>
              {preview.id} · v{preview.version} · {preview.source === 'links' ? '组件自带链接' : '本机灵感库'}
            </small>
            <View spec={preview} items={items} />
            <details>
              <summary>查看完整 JSON</summary>
              <pre>{JSON.stringify(preview, null, 2)}</pre>
            </details>
            {existing && !newer(preview.version, existing.spec.version) ? (
              <p>已安装相同或更高版本</p>
            ) : (
              <button
                className="primary"
                onClick={() =>
                  apply(preview.id, {
                    spec: preview,
                    enabled: existing?.enabled ?? true,
                    previous: existing?.spec,
                  })
                }
              >
                <Download />
                {existing ? '确认更新' : '安装并启用'}
              </button>
            )}
          </section>
        )}
        <section>
          <strong>已安装 · {installed.length}</strong>
          {installed.map(({ spec, enabled, previous }) => (
            <div className="component-tools" key={spec.id}>
              <span>
                {spec.title} <small>v{spec.version}</small>
              </span>
              <button onClick={() => inspect(spec)}>预览</button>
              <button onClick={() => apply(spec.id, { spec, enabled: !enabled, previous })}>
                {enabled ? '停用' : '启用'}
              </button>
              {previous && (
                <button onClick={() => apply(spec.id, { spec: previous, enabled })}>
                  回退至 {previous.version}
                </button>
              )}
              <button onClick={() => apply(spec.id)}>卸载</button>
            </div>
          ))}
        </section>
        <section>
          <div className="row">
            <strong>在线目录</strong>
            <button disabled={state === '加载中…'} onClick={refresh}>
              刷新目录
            </button>
          </div>
          {state && <p>{state}</p>}
          {catalog.map((spec) => (
            <div className="row" key={spec.id}>
              <span>
                {spec.title}{' '}
                <small>
                  {spec.id} · v{spec.version}
                </small>
              </span>
              <button onClick={() => inspect(spec)}>预览组件</button>
            </div>
          ))}
        </section>
      </main>
    </>
  );
}
