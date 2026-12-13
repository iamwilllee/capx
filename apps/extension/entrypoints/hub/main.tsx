import { useState, useEffect, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Download,
  Search,
  Store,
  ArrowRight,
  PenLine,
  BookOpenText,
  Code2,
  Play,
  MessagesSquare,
  Library,
  GalleryHorizontal,
  Columns3,
  PanelsTopLeft,
} from 'lucide-react';
import { catalog, pendingKey } from '../../src/lib/catalog';
import { readLibrary } from '../../src/lib/presets';
import './style.css';

const icons: Record<string, typeof Store> = {
  'x-reader': BookOpenText,
  'x-creator': PenLine,
  'github-focus': Code2,
  'youtube-focus': Play,
  'reddit-focus': MessagesSquare,
  'x-library': Library,
  'x-gallery-duo': GalleryHorizontal,
  'x-free-wide': Columns3,
  'x-premium-studio': PanelsTopLeft,
};
const hosts = [...new Set(catalog.map((item) => item.host))];
const source = new URLSearchParams(location.search).get('site');
const current = hosts.find((h) => h === source);
const short = (host: string) => host.replace(/^www\./, '');
type Entry = (typeof catalog)[number];
async function launch(item: Entry) {
  const { host, preset } = item;
  const origin = 'https://' + host;
  // Only reuse a matching site when Chrome exposes its URL to the extension.
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const candidates = tabs.filter((t) => t.url?.startsWith(origin + '/'));
  const existing = candidates.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  const tab =
    existing ??
    (await chrome.tabs.create({ active: false, url: origin + (host === 'x.com' ? '/home' : '/') }));
  if (!tab.id) throw Error('无法打开站点');
  await chrome.storage.session.set({
    [pendingKey(tab.id)]: { id: preset.id, until: Date.now() + 10 * 60_000 },
  });
  await chrome.tabs.update(tab.id, { active: true });
}
function Market() {
  const [host, choose] = useState('');
  const [query, search] = useState('');
  const [status, show] = useState('');
  const [active, setActive] = useState<Record<string, string | null>>({});
  useEffect(() => {
    async function refresh() {
      const pairs = await Promise.all(hosts.map(async (h) => [h, (await readLibrary(h)).active]));
      setActive(Object.fromEntries(pairs));
    }
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const items = catalog.filter(
    (c) =>
      (!host || c.host === host) &&
      [c.host, c.preset.name, c.description].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <main>
      <div className="heading">
        <div>
          <h1>配方市场</h1>
          <p>点「去网站试用」，再打开目标页的 Capx，点「预览效果」。</p>
        </div>
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="搜索配方"
            placeholder="搜索网站或配方"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <div className="filters">
        {['', ...hosts].map((h) => (
          <button key={h} aria-pressed={h === host} onClick={() => choose(h)}>
            {h ? short(h) : '全部'}
            {h && current === h ? ' · 本站' : ''}
          </button>
        ))}
        <small>{items.length} 款内置配方</small>
      </div>
      {status && <p role="status">{status}</p>}
      <section className="grid">
        {items.map((item) => {
          const { preset: p, host: h, color, description } = item;
          const Icon = icons[p.id] ?? Store;
          return (
            <article key={p.id} style={{ '--tint': color } as CSSProperties}>
              <div className="top">
                <i>
                  <Icon size={24} />
                </i>
                <span>{short(h)}</span>
                {active[h] === p.id && <small>已启用</small>}
              </div>
              <h2>{p.name.replace(/^.*? · /, (m) => (p.base === 'web' ? '' : m))}</h2>
              <p>{description}</p>
              <div className="actions">
                <button
                  onClick={async () => {
                    try {
                      await launch(item);
                      show('已打开 ' + h + '。请在目标标签页点 Capx → 预览效果，10 分钟内有效。');
                    } catch {
                      show('无法切换到目标页。可下载配方后在目标网站导入。');
                    }
                  }}
                >
                  去网站试用 <ArrowUpRight size={15} />
                </button>
                <a
                  download={p.id + '.capx.json'}
                  href={
                    'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(p, null, 2))
                  }
                  title="下载配方文件"
                  aria-label={'下载' + p.name}
                >
                  <Download size={16} />
                </a>
              </div>
            </article>
          );
        })}
      </section>
      {!items.length && (
        <div className="empty">
          没有匹配的配方。
          <button
            onClick={() => {
              search('');
              choose('');
            }}
          >
            显示全部
          </button>
        </div>
      )}
      <footer>
        到达目标网站后，点浏览器工具栏的
        Capx，首次使用先启用本站，再点「预览效果」。市场随插件更新，支持离线浏览。
      </footer>
    </main>
  );
}
function Snippet({ text, code = false }: { text: string; code?: boolean }) {
  const [state, set] = useState('复制');
  return (
    <div className={'snippet' + (code ? ' code' : '')}>
      <pre>{text}</pre>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set('已复制');
          } catch {
            set('请手动复制');
          }
          setTimeout(() => set('复制'), 2500);
        }}
      >
        {state === '已复制' ? <Check size={14} /> : <Copy size={14} />}
        {state}
      </button>
    </div>
  );
}
const setup = [
  'pnpm install --frozen-lockfile',
  'pnpm ext:build',
  'node apps/mcp/install.mjs ' + chrome.runtime.id,
  'codex mcp add capx -- "$(command -v node)" "$PWD/apps/mcp/server.mjs"',
].join(' &&\n');
function Guide() {
  return (
    <main className="guide">
      <h1>使用说明</h1>
      <p>第一次使用？先试一款配方，再让自己的 Agent 改细节。</p>
      <section>
        <h2>先试用一款配方</h2>
        <p>
          从<a href="#market">配方市场</a>点「去网站试用」。在打开的网站上，点工具栏里的
          Capx。首次使用点「启用本站」并允许访问，接着点「预览效果」。
        </p>
        <p>
          预览时关闭弹窗会还原。点「安装并启用」后，配方会用于这个域名。用「查看原站」临时对比，或在「切换配方」里停用、导出和回滚。
        </p>
      </section>
      <section>
        <h2>用本地 Agent 改配方</h2>
        <p>用 Codex 对话描述需求，Capx 负责在浏览器里预览。MCP 是两者之间的本机连接。</p>
        <details>
          <summary>首次配置本机连接 · 已配置可跳过</summary>
          <p>
            当前安装脚本适用于 macOS 和 Google Chrome。需要 Capx 项目源码、Node 22.18+、pnpm 和 Codex
            CLI。先在终端进入项目根目录。下面的命令会安装依赖、构建插件、注册当前扩展 ID 和 Codex MCP 服务。
          </p>
          <Snippet code text={setup} />
          <p>
            在 Chrome 扩展管理页重新加载 Capx，刷新目标网页，打开新的 Codex 对话。移动项目或更换扩展 ID
            后需重新配置。其他支持 stdio 的客户端可用 Node 运行项目里的 apps/mcp/server.mjs。
          </p>
        </details>
        <ol>
          <li>
            <h3>在要改的网站上连接</h3>
            <p>
              打开目标网页，点 Capx → 启用本站 → 连接我的 Agent，允许本机通信。看到「Agent
              已连接」后，保持网页打开。只连接当前标签，刷新、关闭或 30 分钟后需要重连。
            </p>
          </li>
          <li>
            <h3>复制这段话，发到 Codex 对话里</h3>
            <p>以 X 为例，先在 X 启用一款配方。打开新的 Codex 对话，粘贴并发送下方指令，保留已连接的网页。</p>
            <Snippet text="请用 capx MCP 确认当前连接的是 x.com，读取正在使用的配方，保留其他设置。把帖子正文调到 18px、行高 165%，隐藏热门趋势。先预览给我看，不要保存。" />
            <p>只想改某一处？点「选择页面元素」，点中目标后选「交给 Agent」，再把下面这句话发给它。</p>
            <Snippet text="请用 capx MCP 检查我刚选中的元素，只把这个元素的字号加大 2px，保留其余配方设置，先给我预览。" />
          </li>
          <li>
            <h3>看网页效果，确认后再保存</h3>
            <p>不满意就继续说要改哪里。满意后发送下面的指令，再打开目标网页的 Capx，点「确认保存并启用」。</p>
            <Snippet text="请用 capx MCP 对当前预览发起保存请求，等我在插件里确认。" />
          </li>
        </ol>
        <p className="note">
          只连接你信任的本机程序。连接后可读取站点域名、布局、样式、所选元素路径和配方。页面图片需要逐次确认，分享前请检查私信和账号信息。
        </p>
      </section>
      <section>
        <h2>常见问题</h2>
        <details>
          <summary>刷新后去哪找 Agent 草稿？</summary>
          <p>每个域名只保留最近一次成功的 MCP 预览。刷新或撤销会结束页面效果，草稿仍留在本机。打开 Capx，点「继续预览 → 预览效果」，确认启用后会清除对应草稿。也可以直接删除草稿。</p>
          <Snippet text="请用 capx MCP 读取当前站点 get_preset 的 draft，基于草稿继续调整并预览。如果没有草稿，请先告诉我。" />
        </details>
        <details>
          <summary>怎么恢复配方旧版？</summary>
          <p>点「切换配方」，在对应配方下展开「版本历史」，选择「预览旧版 → 预览效果 → 替换并启用」。每个配方最多保留 10 个不同的旧版，恢复前的版本也会留下。组件清单不会回退。</p>
        </details>
        <details>
          <summary>连接失败或 Codex 找不到 capx</summary>
          <p>
            先在终端运行 codex mcp get capx 检查配置。找不到服务时按上方步骤配置，再新建 Codex
            对话。提示本机接口不可用时重新加载 Capx
            并刷新网页。提示找不到本机服务时，在项目根目录执行下面的命令，再连接。
          </p>
          <Snippet code text={'node apps/mcp/install.mjs ' + chrome.runtime.id} />
        </details>
        <details>
          <summary>没有配置 MCP，也能请 Agent 修改吗？</summary>
          <p>
            可以。在「切换配方」中导出已保存的 JSON，交给 Agent
            修改，要求保留原有格式和域名。回到目标网站，在「切换配方 →
            从文件导入」选择新文件，预览后再安装。同一 ID 会替换旧版本。
          </p>
        </details>
        <details>
          <summary>怎么分享配方或管理组件数据？</summary>
          <p>
            导出配方文件发给朋友即可。市场只展示内置配方，没有在线投稿。启用带组件的 X
            配方后，在「切换配方」里展开「本机内容」管理。名单和链接不会随配方导出，但显示在网页上的内容可被网站读取。
          </p>
        </details>
      </section>
      <a className="back" href="#market">
        去配方市场 <ArrowRight size={16} />
      </a>
    </main>
  );
}
function Hub() {
  const [guide, set] = useState(location.hash === '#guide');
  useEffect(() => {
    function change() {
      set(location.hash === '#guide');
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return (
    <>
      <header>
        <nav>
          <b>
            <img src="/icon/32.png" width="26" height="26" alt="" /> Capx
          </b>
          <a aria-current={!guide ? 'page' : undefined} href="#market">
            <Store size={17} />
            配方市场
          </a>
          <a aria-current={guide ? 'page' : undefined} href="#guide">
            <BookOpen size={17} />
            使用说明
          </a>
        </nav>
      </header>
      {guide ? <Guide /> : <Market />}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Hub />);
