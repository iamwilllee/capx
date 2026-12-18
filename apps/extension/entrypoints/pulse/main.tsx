import { ideaPrefix, ideaPrompt, type Idea } from '../../src/lib/ideas';
import '../../src/styles/theme';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowLeft, ArrowUp, Check, ChevronRight, Power, RefreshCw, Search } from 'lucide-react';
import '../../src/popup/popup.css';
import '../sidepanel/style.css';
import { Binding, instruction, QuickActions, bindingKey, quote, type Project, type Page } from './Pilot';
import type { Shortcut } from '../../src/lib/recipe';
type Task = {
  workspace?: string;
  id: string;
  name: string;
  project: string;
  updated: number;
  status: string;
};
type ChatLine = { mine: boolean; text: string };
type Reply = {
  chat?: ChatLine[];
  id: number;
  tasks?: Task[];
  messages?: string[];
  queued?: boolean;
  projects?: Project[];
  created?: Task;
  error?: string;
};
const clock = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const theme = matchMedia('(prefers-color-scheme: dark)');
const apply = () => (document.documentElement.dataset.capxTheme = theme.matches ? 'dark' : 'light');
apply();
theme.addEventListener('change', apply);

function Pulse({ page }: { page: Page }) {
  const site = page.project ? page : undefined;
  const [projects, setProjects] = useState<Project[]>([]);
  const [bound, setBound] = useState('');
  const project = projects.find((p) => p.key === bound);
  useEffect(() => {
    if (!site) return;
    const key = bindingKey(site);
    void chrome.storage.local
      .get(key)
      .then((data) => setBound(typeof data[key] === 'string' ? data[key] : ''));
  }, [site]);
  async function bind(value: string) {
    if (!site) return;
    const key = bindingKey(site);
    try {
      if (value) await chrome.storage.local.set({ [key]: value });
      else await chrome.storage.local.remove(key);
      setBound(value);
      setSearch('');
      setFilter('全部');
      fail('');
    } catch {
      fail('无法保存关联，请重试。');
    }
  }
  useEffect(() => () => port.current?.disconnect(), []);
  const [filter, setFilter] = useState<'全部' | '需处理' | '进行中'>('全部');
  const port = useRef<chrome.runtime.Port | null>(null);
  const next = useRef(0);
  const pending = useRef<{ id: number; action: string; target?: string; conversation: boolean } | null>(null);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [search, setSearch] = useState('');
  const [selected, select] = useState<Task | null>(null);
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [ideas, setIdeas] = useState<string[]>([]);
  useEffect(() => {
    if (page.origin !== 'https://x.com') return;
    const key = 'capx:offer:' + location.hash.slice(1);
    const receive = (ids: unknown) => {
      if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string')) return;
      setIdeas(ids);
      void chrome.storage.session.remove(key);
    };
    const listen = (changes: Record<string, chrome.storage.StorageChange>) => receive(changes[key]?.newValue);
    chrome.storage.session.onChanged.addListener(listen);
    void chrome.storage.session.get(key).then(data => receive(data[key] as string[]));
    return () => chrome.storage.session.onChanged.removeListener(listen);
  }, [page.origin]);
  async function insertIdeas() {
    const keys = ideas.map(id => ideaPrefix + id);
    const data = await chrome.storage.local.get(keys);
    const items = keys.map(key => data[key] as Idea);
    if (items.some(item => !item)) return fail('部分灵感已移除，请重新选择。');
    const material = ideaPrompt(items);
    if (draft.length + material.length + (draft ? 1 : 0) > 4000)
      return fail('合并后超过 4000 字，请减少选择或缩短草稿。');
    setDraft(current => [current, material].filter(Boolean).join('\n'));
    setIdeas([]);
    fail('');
  }
  const [draft, setDraft] = useState('');
  const [confirming, confirm] = useState(false);
  const [notice, notify] = useState('');
  const [error, fail] = useState('');
  const [sent, setSent] = useState('');
  const [updated, setUpdated] = useState('');
  const bodySent = useRef('');
  const active = useRef('');
  const currentWorkspace = useRef('');
  currentWorkspace.current = bound;
  const thread = useRef<HTMLElement>(null);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [sent, messages.at(-1)?.text]);
  const text = draft.trim();
  function ask(action: string, target?: string, body?: string, conversation = true) {
    if (!port.current || pending.current) return;
    const id = ++next.current;
    pending.current = { id, action, target, conversation };
    setBusy(true);
    port.current.postMessage({
      id,
      action,
      pilot: !!site,
      workspace: project?.key,
      threadId: target,
      text: body,
      conversation: action === 'read' && conversation,
    });
  }
  function reset() {
    bodySent.current = '';
    active.current = '';
    select(null);
    setMessages([]);
    setSent('');

    setDraft('');
    confirm(false);
    notify('');
    fail('');
  }
  function disconnect() {
    const current = port.current;
    port.current = null;
    current?.disconnect();
    reset();
    setTasks([]);
    setProjects([]);
    setOnline(false);
    setBusy(false);
    pending.current = null;
    setSearch('');
    setFilter('全部');
    setUpdated('');
  }
  async function connect() {
    if (port.current) return;
    fail('');
    try {
      if (!(await chrome.permissions.request({ permissions: ['nativeMessaging'] })))
        return fail('未授权本机通信，请再次点击连接并允许 Chrome 的请求。');
      if (typeof chrome.runtime.connectNative !== 'function')
        return fail('本机通信权限尚未生效，请刷新网页后重新连接。');
      if (port.current) return;
      const host = chrome.runtime.connectNative('com.capx.pulse');
      port.current = host;
      let opening = true;
      const timeout = window.setTimeout(() => {
        if (host !== port.current || !opening) return;
        disconnect();
        fail('读取 Codex 任务超时，请检查本机服务后重试。');
      }, 15000);
      host.onDisconnect.addListener(() => {
        window.clearTimeout(timeout);
        const reason = chrome.runtime.lastError?.message;
        if (host !== port.current) return;
        const uncertain = ['queue', 'pilot-start'].includes(pending.current?.action || '');
        disconnect();
        fail(
          uncertain
            ? '连接中断，请先检查 Codex 是否收到消息。'
            : reason || '本机连接已断开，请检查 Capx 本机服务和 Codex CLI。',
        );
      });
      host.onMessage.addListener((reply: Reply) => {
        const job = pending.current;
        if (port.current !== host || job?.id !== reply.id) return;
        if (opening) {
          window.clearTimeout(timeout);
          if (!Array.isArray(reply.tasks) || reply.error) {
            disconnect();
            fail(reply.error || '未收到 Codex 任务列表，请重试。');
            return;
          }
          opening = false;
          setOnline(true);
        }
        pending.current = null;
        setBusy(false);
        if (job.target && job.target !== active.current) return;
        if (reply.error) {
          fail(reply.error);
          confirm(false);
          return;
        }
        setUpdated(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
        if (reply.projects) setProjects(reply.projects);
        if (reply.created) {
          select(reply.created);
          active.current = reply.created.id;
          setTasks((rows) => [reply.created!, ...rows]);
          setSent(bodySent.current);
          setDraft('');
          confirm(false);
          notify('已新建只读分析会话，保持面板打开以查看回复。');
          ask('read', reply.created.id);
        }
        if (reply.tasks) {
          setTasks(reply.tasks);
          if (active.current) {
            const task = reply.tasks.find((t) => t.id === active.current);
            if (!task || (site && task.workspace !== currentWorkspace.current)) {
              reset();
              fail('该任务已不在最近任务中，请重新选择。');
              return;
            }
            select(task);
            // Use the current panel mode even when the native connection predates a recipe switch.
            ask('read', task.id, undefined, job.conversation);
          }
        }
        if (reply.messages) setMessages(reply.messages.map((text) => ({ mine: false, text })));
        if (reply.chat) {
          setMessages(reply.chat);
          const latest = reply.chat.filter((line) => line.mine).at(-1);
          if (bodySent.current && latest?.text === bodySent.current.slice(-1200)) {
            setSent('');
            notify('');
          }
        }
        if (reply.queued) {
          setSent(bodySent.current);
          setDraft('');

          confirm(false);
          fail('');
          notify('已排队 · 由原会话处理，未运行的任务可能需要在 Codex 中打开。');
        }
      });
      ask('list');
    } catch {
      disconnect();
      fail('请允许与本机应用通信，并检查是否已安装 Capx 本机服务。');
    }
  }

  function refresh() {
    ask('list');
  }
  useEffect(() => {
    if (!online || selected?.id === '') return;
    const timer = setInterval(() => {
      if (!document.hidden && !confirming) refresh();
    }, 12000);
    return () => clearInterval(timer);
  }, [online, confirming, selected?.id]);
  useEffect(() => {
    if (!online) return;
    const timer = setTimeout(() => {
      disconnect();
      fail('连接已满 30 分钟，请重新连接。');
    }, 1800000);
    return () => clearTimeout(timer);
  }, [online]);
  const fresh = selected?.id === '';
  async function includePage(newChat: boolean, key?: Shortcut) {
    if (newChat && !project) return;
    const [title, prompt] = instruction(page, key);
    const target = active.current;
    try {
      const ref = page.context && (!newChat || key) ? await quote(page) : null;
      if (!port.current || active.current !== target) return;
      const material = [prompt, ref?.text].filter(Boolean).join('\n');
      if (newChat && project) {
        reset();
        select({
          id: '',
          name: title,
          project: project.label,
          workspace: project.key,
          status: '新建只读会话',
          updated: 0,
        });
      }
      const body = (newChat || !text ? '' : text + '\n') + material;
      if (body.length > 4000) return fail('引用后超过 4000 字，请缩短消息或选中更短的片段。');
      setDraft(body);
      if (ref && !ref.snippet) fail('未识别到正文，仅附上链接。请粘贴需要分析的内容。');
      else fail('');
    } catch (e) {
      fail((e as Error).message);
    }
  }
  async function submit() {
    if (active.current !== selected?.id || pending.current || !port.current) return;
    bodySent.current = text;
    if (site && (!project || selected.workspace !== project.key)) return fail('请重新选择项目。');
    if (fresh) ask('pilot-start', undefined, text);
    else ask('queue', selected.id, text);
  }
  const scoped = site ? tasks.filter((t) => project && t.workspace === project.key) : tasks;
  const groups = {
    全部: scoped,
    需处理: scoped.filter((t) => ['等待回复', '等待授权', '异常'].includes(t.status)),
    进行中: scoped.filter((t) => t.status === '进行中'),
  };
  const shown = groups[filter].filter((t) =>
    (t.project + ' ' + t.name).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <>
      {online && (
        <header style={{ paddingRight: 44 }}>
          <span>{page.label} · 已连接 Codex</span>
          <button
            aria-label="刷新"
            disabled={busy || confirming || fresh}
            onClick={() => {
              fail('');
              refresh();
            }}
          >
            <RefreshCw size={16} />
          </button>
          <button aria-label="断开连接" disabled={busy} onClick={disconnect}>
            <Power size={17} />
          </button>
        </header>
      )}
      {ideas.length > 0 && !confirming && <div className="idea-offer">
        <span>{ideas.length} 条灵感 · {selected ? '待引用' : online ? '请选择会话' : '请连接后选择会话'}</span>
        {selected && <button disabled={busy} onClick={() => void insertIdeas()}>插入草稿</button>}
        <button onClick={() => setIdeas([])}>取消</button>
      </div>}
      {error && <p role="alert">{error}</p>}
      {!online ? (
        <main className="welcome">
          <Activity size={34} />
          <h1>{page.label === 'Pulse' ? '任务与对话' : page.label}</h1>
          <p>
            {site
              ? site.repo + ' · 连接后从近期任务中选择本机项目。'
              : page.kind === '视频'
                ? '选择一个 Codex 会话，引用视频片段整理笔记。打开视频文字记录可引用字幕，否则使用标题和简介。'
                : '连接本机 Codex，查看最近任务，给指定会话追加消息。选中任务后显示最近两轮问答。'}
          </p>
          <Button size="sm" className="primary" onClick={connect} disabled={busy}>
            {busy ? '正在连接…' : '连接 Codex'} <ChevronRight size={17} />
          </Button>
          <p className="hint">需要支持 queue 的 Codex CLI 和新版 Capx 本机服务。连接 30 分钟后自动断开。</p>
        </main>
      ) : !selected ? (
        <main>
          {site && (
            <Binding
              site={site}
              projects={projects}
              project={project}
              bind={bind}
              busy={busy}
              start={() => includePage(true, page.actions[0])}
            />
          )}
          {(!site || project) && (
            <>
              {page.kind === '动态' && <p className="hint">GitHub 动态页显示全部近期任务。进入仓库后可关联本机项目。</p>}
              <div className="task-tools">
                <div className="line">
                  <h2>{page.kind === '视频' ? '选择学习会话' : '最近任务'}</h2>
                  <small>{busy ? '读取中…' : updated + ' 更新'}</small>
                </div>
                <Input
                  leading={<Search size={15} />}
                  size="sm"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索项目或任务"
                />

                <div className="filters" role="group" aria-label="任务状态">
                  {Object.entries(groups).map(([name, rows]) => (
                    <button
                      key={name}
                      aria-pressed={filter === name}
                      onClick={() => setFilter(name as keyof typeof groups)}
                    >
                      {name} {rows.length}
                    </button>
                  ))}
                </div>
                <p className="hint">每 12 秒刷新。「最近活动」表示无法确认实时状态。</p>
              </div>
              {!busy && !shown.length && <p>没有匹配的本机会话。</p>}
              {shown.map((t) => (
                <button
                  className="task"
                  key={t.id}
                  onClick={() => {
                    if (pending.current) return;
                    reset();
                    select(t);
                    active.current = t.id;
                    ask('read', t.id);
                  }}
                >
                  <div>
                    <small>
                      {t.project} · {clock.format(t.updated * 1000)}
                    </small>
                    <b>{t.name}</b>
                    <small className={t.status === '最近活动' ? '' : 'live'}>
                      {t.status} · {t.id.slice(-6)}
                    </small>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))}
            </>
          )}
        </main>
      ) : (
        <>
          <button
            className="target"
            disabled={busy || confirming}
            onClick={() => {
              reset();
              ask('list');
            }}
          >
            <ArrowLeft size={17} />
            <div>
              <small>
                {selected.project} · {fresh ? '新会话' : selected.id.slice(-6)}
              </small>
              <b>{selected.name}</b>
            </div>
          </button>
          <main ref={thread}>
            <div className="line">
              <h2>{selected.status}</h2>
              <small>{busy ? '处理中…' : updated + ' 更新'}</small>
            </div>
            {!fresh && !busy && !messages.length && <p className="hint">最近两轮没有可显示的回复。</p>}
            {fresh && <p className="hint">请核对下方引用，删除私密信息或密钥。可直接编辑分析要求。</p>}
            {messages.map((m, i) => (
              <article key={i} className={m.mine ? 'mine' : undefined}>
                {m.text}
              </article>
            ))}
            {sent && <article className="mine">{sent}</article>}
            {notice && (
              <p role="status">
                <Check size={14} /> {notice}
              </p>
            )}
          </main>
          <footer>
            {confirming ? (
              <>
                <h2>发给 {selected.name}？</h2>
                <small>
                  {selected.project} · {fresh ? '新会话' : selected.id.slice(-6)}
                </small>
                <pre>{text}</pre>
                <p className="hint">
                  {fresh
                    ? '将在该项目新建只读分析会话并消耗模型额度。请确认引用中没有密钥。'
                    : '将加入原会话队列，可能消耗模型额度并使用该任务的工具权限。消息会作为本机 CLI 参数传递，请勿填写密钥。'}
                </p>
                <div className="line">
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => confirm(false)}>
                    返回编辑
                  </Button>
                  <Button size="sm" className="primary" disabled={busy} onClick={submit}>
                    确认发送
                  </Button>
                </div>
              </>
            ) : (
              <>
                <QuickActions page={page} disabled={busy} run={(key) => includePage(false, key)} />
                <Textarea
                  rows={3}
                  maxLength={4000}
                  placeholder="给这个 Codex 会话发消息…"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <div className="line">
                  <small>{text.length}/4000</small>
                  <Button
                    size="sm"
                    className="primary"
                    disabled={busy || !text || text.length > 4000}
                    onClick={() => {
                      fail('');
                      confirm(true);
                    }}
                  >
                    核对 <ArrowUp size={15} />
                  </Button>
                </div>
              </>
            )}
          </footer>
        </>
      )}
    </>
  );
}

// Only the frame mounted by Capx's top-frame content script may show tasks.
if (
  window.parent !== window &&
  window.top === window.parent &&
  location.ancestorOrigins[0]?.startsWith('https://')
) {
  const nonce = location.hash.slice(1);
  void chrome.runtime.sendMessage({ type: 'capx:pulse-frame', nonce }).then((page) => {
    if (page?.origin !== location.ancestorOrigins[0] || !Array.isArray(page.actions)) return;
    createRoot(document.getElementById('root')!).render(
      <div className={page.label === 'Pulse' ? 'pulse' : 'pulse pilot-frame'}>
        <Pulse page={page} />
      </div>,
    );
  });
}
