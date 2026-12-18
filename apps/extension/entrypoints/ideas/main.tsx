import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight,
  Bookmark,
  Blocks,
  Check,
  Heart,
  NotebookPen,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { changeIdea, ideaPrefix, linkIdea, syncBookmarks, syncLikes, type Idea } from '../../src/lib/ideas';
import { Components, ComponentMarket, installations, componentPrefix } from './Components';
import './style.css';

const embedded = window.parent !== window;
const nonce = location.hash.slice(1);
const host = (action: string) => chrome.runtime.sendMessage({ type: 'capx:ideas-frame', nonce, action });
type Status = {
  components?: string[];
  pulse: boolean;
  kind?: 'bookmark' | 'like';
  count?: number;
  error?: string;
};
const filters = ['全部', '收藏', '喜欢', '有想法'];
const calendar = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' });
const source = (item: Idea) => (item.handle ? '@' + item.handle : new URL(item.url).hostname);

function Library({ initial }: { initial: Status }) {
  const [status, setStatus] = useState(initial);
  const [items, setItems] = useState<Idea[]>([]);
  const [prefs, setPrefs] = useState({ bookmarks: true, likes: false });
  const [current, setCurrent] = useState<{ url: string; title: string }>();
  const [removing, setRemoving] = useState('');
  useEffect(() => {
    if (embedded || !/^from-\d+$/.test(nonce)) return;
    void chrome.tabs
      .get(Number(nonce.slice(5)))
      .then((tab) => {
        if (!tab.url || !/^https?:/.test(tab.url)) return;
        const url = new URL(tab.url);
        setCurrent({ url: url.origin + url.pathname, title: tab.title || url.hostname });
      })
      .catch(() => {});
  }, []);
  const [mode, setMode] = useState(!embedded && nonce.split('?')[0] === 'components' ? 'components' : '');
  const [installed, setInstalled] = useState<ReturnType<typeof installations>>([]);
  const [filter, setFilter] = useState(0);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [edit, setEdit] = useState<Idea>();
  const [selected, setSelected] = useState<string[]>([]);
  const [limit, setLimit] = useState(20);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let revision = 0;
    async function load() {
      const n = ++revision;
      const local = chrome.storage.local;
      const keys = local.getKeys ? await local.getKeys() : Object.keys(await local.get(null));
      const ids = keys.filter((k) => k.startsWith(ideaPrefix));
      const data = await local.get([
        ...keys.filter((k) => k.startsWith(componentPrefix)),
        ...ids,
        syncBookmarks,
        syncLikes,
      ]);
      if (n !== revision) return;
      const rows = ids.map((k) => data[k] as Idea).filter(Boolean);
      setInstalled(installations(data));
      setItems(rows.sort((a, b) => (b.at || 0) - (a.at || 0)));
      setSelected((prev) => prev.filter((id) => !!data[ideaPrefix + id]));
      setPrefs({ bookmarks: data[syncBookmarks] !== false, likes: data[syncLikes] === true });
    }
    const refresh = () => void load().catch(() => setMessage('读取失败，请刷新重试'));
    let timer = 0;
    const listen = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (
        !Object.keys(changes).some(
          (k) =>
            k.startsWith(componentPrefix) ||
            k.startsWith(ideaPrefix) ||
            k === syncBookmarks ||
            k === syncLikes,
        )
      )
        return;
      clearTimeout(timer);
      if (Object.keys(changes).some((k) => k.startsWith(componentPrefix))) refresh();
      else timer = window.setTimeout(refresh, 80);
    };
    chrome.storage.local.onChanged.addListener(listen);
    refresh();
    const updateStatus = (event: MessageEvent) => {
      if (event.source !== parent || event.data?.type !== 'capx:ideas-refresh' || event.data.nonce !== nonce)
        return;
      void host('status').then((s) => s && setStatus(s));
    };
    if (embedded) window.addEventListener('message', updateStatus);
    return () => {
      chrome.storage.local.onChanged.removeListener(listen);
      clearTimeout(timer);
      window.removeEventListener('message', updateStatus);
    };
  }, []);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await work();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const visible = items.filter(
    (i) =>
      [true, i.bookmark || i.manual !== false, i.like, i.note][filter] &&
      [i.name, source(i), i.url, i.note, ...(i.tags || [])]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const toggle = (name: string) => {
    setMode(mode === name ? '' : name);
    setMessage('');
  };
  const manage = () => {
    if (embedded) void chrome.tabs.create({ url: chrome.runtime.getURL('ideas.html#components') });
    else toggle('components');
  };
  if (!embedded && mode === 'components')
    return <ComponentMarket items={items} installed={installed} back={() => toggle('components')} />;
  const importing = status.count !== undefined;
  return (
    <>
      <header>
        <div className="row">
          <h1>
            灵感库 <small>{items.length}</small>
          </h1>
          <button title="组件市场" onClick={manage}>
            <Blocks />
            {!embedded && '组件市场'}
          </button>
          <button title="添加网页" onClick={() => toggle('add')}>
            <Plus />
          </button>
          <button title="收录设置" aria-pressed={mode === 'settings'} onClick={() => toggle('settings')}>
            <Settings2 />
          </button>
          {embedded && (
            <button
              title="打开完整灵感库"
              onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('ideas.html') })}
            >
              <ArrowUpRight />
            </button>
          )}
        </div>
        <label className="query">
          <Search />
          <input
            type="search"
            placeholder="搜索内容、想法或标签"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(20);
            }}
          />
        </label>
        <nav>
          {filters.map((f, i) => (
            <button
              key={f}
              aria-pressed={i === filter}
              onClick={() => {
                setFilter(i);
                setLimit(20);
              }}
            >
              {f}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {current && mode !== 'add' && (
          <section>
            <button onClick={() => toggle('add')}>收藏当前页 · {new URL(current.url).hostname}</button>
          </section>
        )}
        {mode === 'settings' && (
          <section>
            <strong>X 收录设置</strong>
            {(
              [
                ['bookmarks', syncBookmarks, '自动收录书签'],
                ['likes', syncLikes, '自动收录喜欢'],
              ] as const
            ).map(([key, id, label]) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    void run(async () => {
                      await chrome.storage.local.set({ [id]: checked });
                    });
                  }}
                />
                {label}
              </label>
            ))}
            <p>
              在启用 Pulse 或灵感画廊的 X 页面生效。取消标记会保留笔记和标签。已启用的私人仓库备份也包含灵感。
            </p>
            <a href="https://x.com/i/bookmarks" target="_blank" rel="noreferrer">
              去 X 书签页导入 ↗
            </a>
            <p>打开自己的「喜欢」页也可手动导入。</p>
          </section>
        )}
        {mode === 'add' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              void run(async () => {
                const item = await linkIdea(String(fields.get('url')), String(fields.get('title')));
                const changed = await changeIdea(item.id, { kind: 'link', item });
                setMessage(changed ? '已收录网页' : '已在灵感库中');
                setFilter(0);
                setSearch('');
                setMode('');
              });
            }}
          >
            <strong>添加网页</strong>
            {current && <p>请核对标题和链接。默认省略查询参数与片段，可自行补充。</p>}
            <input
              name="url"
              defaultValue={current?.url}
              required
              type="url"
              placeholder="https://…"
              maxLength={2048}
            />
            <input name="title" defaultValue={current?.title} placeholder="标题（可选）" maxLength={200} />
            <button className="primary" disabled={busy}>
              保存链接
            </button>
          </form>
        )}
        {status.kind && (
          <section>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const result = await host(importing ? 'stop' : 'start');
                  if (!result) throw Error('页面已变化，请重试');
                  if (importing) setMessage('已停止导入，共更新 ' + (result.total ?? status.count) + ' 条');
                  setStatus(result);
                })
              }
            >
              {importing
                ? '停止导入 · 已更新 ' + status.count
                : '导入已加载的' + (status.kind === 'like' ? '喜欢' : '书签')}
            </button>
            <p>导入时可继续向下滚动，离开页面自动停止。</p>
          </section>
        )}
        {(message || status.error) && (
          <button className="notice" onClick={() => setMessage('')}>
            {message || status.error}
          </button>
        )}
        {!mode && !filter && !search && (
          <Components
            items={items}
            installed={installed}
            ids={status.components}
            manage={manage}
            events={{
              edit: setEdit,
              ask: status.pulse
                ? (item) => {
                    void host('select');
                    setSelected((ids) => (ids.includes(item.id) ? ids : [...ids, item.id]));
                  }
                : undefined,
              save: (row) =>
                run(async () => {
                  const item = await linkIdea(row.url, row.name);
                  const changed = await changeIdea(item.id, { kind: 'link', item });
                  setMessage(changed ? '已收录网页' : '已在灵感库中');
                }),
            }}
          />
        )}
        {!visible.length && (
          <div className="empty">
            <Bookmark />
            <strong>{items.length ? '没有匹配的灵感' : '从第一条灵感开始'}</strong>
            <p>
              {items.length
                ? '试试其他关键词或分类。'
                : embedded && location.ancestorOrigins[0] === 'https://x.com' && prefs.bookmarks
                  ? '在 X 点书签，帖子就会出现在这里。'
                  : '点上方 ＋ 保存一个网页链接。'}
            </p>
            {!items.length && <button onClick={() => toggle('settings')}>收录设置与历史导入</button>}
          </div>
        )}
        {visible.slice(0, limit).map((item) => {
          const checked = selected.includes(item.id);
          return (
            <article key={item.id}>
              <div className="row meta">
                {status.pulse && (
                  <button
                    aria-label={'选择 ' + item.name}
                    aria-pressed={checked}
                    className="pick"
                    onClick={() => {
                      if (!checked) void host('select');
                      setSelected(checked ? selected.filter((id) => id !== item.id) : [...selected, item.id]);
                    }}
                  >
                    {checked && <Check />}
                  </button>
                )}
                <strong>{source(item)}</strong>
                {item.at && <small>{calendar.format(item.at)}</small>}
                {item.bookmark && <Bookmark aria-label="X 书签" />}
                {item.like && <Heart aria-label="X 喜欢" />}
              </div>
              <a className="card" href={item.url} target="_blank" rel="noreferrer">
                {item.cover && <img referrerPolicy="no-referrer" loading="lazy" alt="" src={item.cover} />}
                <span>{item.name}</span>
              </a>
              {item.note && <blockquote>{item.note}</blockquote>}
              {item.tags?.map((tag) => (
                <button
                  className="tag"
                  key={tag}
                  onClick={() => {
                    setFilter(0);
                    setSearch(tag);
                  }}
                >
                  #{tag}
                </button>
              ))}
              <div className="row">
                <button
                  onClick={() => {
                    setMessage('');
                    setEdit(item);
                  }}
                >
                  <NotebookPen />
                  {item.note || item.tags?.length ? '编辑' : '添加想法'}
                </button>
                {removing === item.id ? (
                  <>
                    <button onClick={() => setRemoving('')}>取消</button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await changeIdea(item.id, { kind: 'delete' });
                          setRemoving('');
                        })
                      }
                    >
                      移除含笔记
                    </button>
                  </>
                ) : (
                  <button title="从灵感库移除" onClick={() => setRemoving(item.id)}>
                    <Trash2 />
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {visible.length > limit && <button onClick={() => setLimit(limit + 20)}>加载更多</button>}
      </main>
      {status.pulse && selected.length > 0 && (
        <footer className="row">
          <button onClick={() => setSelected([])}>取消</button>
          <button
            disabled={busy}
            className="primary"
            onClick={() =>
              run(async () => {
                const token = await host('offer');
                if (!token) throw Error('请打开当前页面的 Pulse 后重试');
                await chrome.storage.session.set({ ['capx:offer:' + token]: selected });
                setSelected([]);
                setMessage('已交给 Pulse，请选择会话并插入草稿。');
              })
            }
          >
            <Sparkles />
            交给 Pulse · {selected.length}
          </button>
        </footer>
      )}
      {edit && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => setEdit(undefined)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void run(async () => {
                const tags = String(data.get('tags'))
                  .split(/[，,\s#]+/)
                  .filter(Boolean);
                if (tags.length > 12 || tags.some((t) => t.length > 32))
                  throw Error('最多 12 个标签，每个不超过 32 字');
                await changeIdea(edit.id, { kind: 'edit', note: String(data.get('note')), tags });
                setEdit(undefined);
              });
            }}
          >
            <div className="row">
              <strong>我的想法</strong>
              <button aria-label="关闭" type="button" onClick={() => setEdit(undefined)}>
                <X />
              </button>
            </div>
            <p>{edit.name.slice(0, 100)}</p>
            <textarea
              autoFocus
              name="note"
              rows={5}
              defaultValue={edit.note}
              maxLength={1500}
              placeholder="哪里值得借鉴？"
            />
            <input name="tags" defaultValue={edit.tags?.join(' ')} placeholder="标签，用空格或逗号分隔" />
            {message && <small>{message}</small>}
            <button className="primary" disabled={busy}>
              保存想法
            </button>
          </form>
        </dialog>
      )}
    </>
  );
}

async function mount() {
  if (
    embedded &&
    (window.parent !== window.top || !nonce || !location.ancestorOrigins[0]?.startsWith('https://'))
  )
    return;
  const initial = embedded ? await host('status') : { pulse: false };
  if (!initial) return;
  document.body.className = embedded ? 'embedded' : 'standalone';
  createRoot(document.getElementById('root')!).render(<Library initial={initial} />);
}
void mount();
