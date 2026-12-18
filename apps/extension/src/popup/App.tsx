import { Backup } from './Backup';
import { Button } from '@/components/ui/button';
import { activeQuery } from '../lib/sourceWindow';
import { catalog, onlineCatalog, openHub, pendingKey } from '../lib/catalog';
import { validHost, newer, parsePreset, type Preset } from '../lib/recipe';
import { McpPanel } from './McpPanel';
import { AgentPresets, useLibrary } from './AgentPresets';
import { parseForHost, selected } from '../lib/presets';
import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Activity,
  Sparkles,
  Store,
  BookOpenText,
  BookOpen,
  Images,
  Trash2,
  Settings,
  ArrowLeft,
  Eye,
  Compass,
  ChevronRight,
  MousePointer2,
  ShieldOff,
  ShieldCheck,
  Globe2,
  Power,
  PowerOff,
} from 'lucide-react';
import {
  type HideRule,
  type HideRuleMap,
  getRulesForHost,
  getAllRules,
  removeHideRule,
  clearHideRules,
  setRuleEnabled,
} from '../lib/hideRules';
import {
  disableSite,
  originCovers,
  ensureHideInjected,
  ensureRecipeInjected,
  startHidePicking,
  probeRule,
  type RuleProbe,
} from '../lib/hideInject';
import { Recipes } from './Recipes';
import { DesignCard } from './DesignCard';

interface Site {
  host: string;
  origin: string;
  url: string;
  tabId: number;
}

export function App({section, navigate}: {section?:string; navigate?:(target:string)=>void} = {}) {
  const [local, setLocal] = useState('本站');
  const view = section ?? local;
  const setView = navigate ?? setLocal;
  const [toast, setToast] = useState<{ msg: string; warn?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState('');
  // 隐藏功能状态
  const [site, setSite] = useState<Site | null>(null);
  const [missingUrl, setMissingUrl] = useState(false);
  const [granted, setGranted] = useState(false);
  const [rules, setRules] = useState<HideRule[]>([]);
  const [allRules, setAllRules] = useState<HideRuleMap>({});
  const [probes, setProbes] = useState<Record<string, RuleProbe | null>>({});
  const [showAll, setShowAll] = useState(false);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = mq.matches ? 'dark' : 'light';
      document.documentElement.setAttribute('data-capx-theme', resolved);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  const flash = useCallback((msg: string, warn = false) => {
    setToast({ msg, warn });
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const refreshRules = useCallback(async (host: string) => {
    const list = await getRulesForHost(host);
    setRules(list);
    setAllRules(await getAllRules());
    return list;
  }, []);

  /** 实测每条规则在当前页面的命中情况，让「没生效」不再是黑盒 */
  const probeRules = useCallback(async (tabId: number, list: HideRule[]) => {
    const out: Record<string, RuleProbe | null> = {};
    for (const r of list) {
      out[r.id] = await probeRule(tabId, r.selector, r.scope, r.anchor, r.tag);
    }
    setProbes(out);
  }, []);

  // 读取当前标签页与授权状态
  const loadSite = useCallback(async () => {
    const [tab] = await browser.tabs.query(activeQuery);
    setMissingUrl(!!tab?.id && !tab.url);
    if (!tab?.id || !tab.url) {
      setSite(null);
      return;
    }
    try {
      const u = new URL(tab.url);
      if (!/^https?:$/.test(u.protocol)) {
        setSite(null);
        return;
      }
      const s: Site = { host: u.hostname, origin: u.origin + '/*', url: tab.url, tabId: tab.id };
      setSite(s);
      let ok = false;
      // 任何一条覆盖本站的授权都算（启用配方时申请的可能是 https://*.x.com/*）
      try {
        const all = (await browser.permissions.getAll()).origins || [];
        ok = all.some(
          (o) =>
            (o.startsWith(u.protocol + '//') || o.startsWith('*://')) &&
            originCovers(o, s.host),
        );
      } catch {
        /* ignore */
      }
      setGranted(ok);
      const list = await refreshRules(s.host);
      // 打开工作台时校准一次动态注册（防止 service worker 未启动导致注册缺失）
      if (ok) {
        try {
          await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' });
        } catch {
          /* ignore */
        }
        void probeRules(s.tabId, list);
      }
    } catch {
      setSite(null);
    }
  }, [refreshRules, probeRules]);

  useEffect(() => {
    setVersion(browser.runtime.getManifest().version);
    void loadSite();

    const onChanged = (changes: any, area: string) => {
      if (area === 'local' && changes.capxRecipes) {
        void browser.tabs.query(activeQuery).then(([tab]) => {
          try {
            const h = tab?.url ? new URL(tab.url).hostname : '';
            if (h) void refreshRules(h);
          } catch {
            /* ignore */
          }
        });
      }
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [refreshRules, loadSite]);
  // ---------- 隐藏 ----------
  const onEnableSite = async () => {
    if (!site) return;
    setBusy(true);
    let ok = false;
    try {
      ok = await browser.permissions.request({ origins: [site.origin] });
    } catch {
      ok = false;
    }
    if (!ok) {
      setBusy(false);
      flash('未获得授权，无法启用本站', true);
      return;
    }
    try {
      await browser.tabs.sendMessage(site.tabId, { type: 'capx:site-on' });
    } catch {
      /* 首次启用 */
    }
    const injected = await ensureHideInjected(site.tabId);
    await ensureRecipeInjected(site.tabId);
    // 关键：注册未来导航自动注入（刷新后靠它生效），并让已打开的当前页立即注入
    try {
      await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' });
    } catch {
      /* ignore */
    }
    setBusy(false);
    if (!injected.ok) {
      flash(injected.error || '注入失败', true);
      return;
    }
    setGranted(true);
    flash('已启用 · 本站设置会自动应用');
  };

  const onDisableSite = async () => {
    if (!site) return;
    // 配方市场的授权不跟着撤销
    const { ok, removed } = await disableSite(site.tabId, site.host);
    try {
      await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' });
    } catch {
      /* ignore */
    }
    setGranted(false);
    setView('本站');
    setDraft(null);
    flash(
      ok
        ? `已停用本站：页面已还原，撤销了 ${removed.length} 项站点授权`
        : '页面已还原，但未能撤销授权，请在浏览器扩展设置里手动关闭',
      !ok,
    );
  };

  const comparePort = useRef<chrome.runtime.Port | null>(null);
  const [original, setOriginal] = useState(false);
  useEffect(() => {
    return () => comparePort.current?.disconnect();
  }, []);
  function restore() {
    comparePort.current?.disconnect();
    comparePort.current = null;
    setOriginal(false);
  }
  async function compare() {
    if (!site) return;
    if (comparePort.current) {
      restore();
      return;
    }
    try {
      const ready = await ensureRecipeInjected(site.tabId);
      if (!ready.ok) throw Error(ready.error);
      const port = chrome.tabs.connect(site.tabId, { name: 'capx:original', frameId: 0 });
      comparePort.current = port;
      port.onDisconnect.addListener(() => {
        if (comparePort.current === port) {
          restore();
          flash('请刷新页面后重试', true);
        }
      });
      port.onMessage.addListener((m) => {
        if (m.error) {
          restore();
          flash(m.error, true);
        } else setOriginal(true);
      });
    } catch {
      flash('请刷新页面后重试', true);
    }
  }
  const onPick = async () => {
    if (!site) return;
    setPicking(true);
    try {
      if (!eligible) {
        const res = await startHidePicking(site.tabId);
        if (!res.ok) throw Error(res.error);
      } else {
        const ready = await Promise.all([ensureRecipeInjected(site.tabId), ensureHideInjected(site.tabId)]);
        if (!ready.every((r) => r.ok)) throw Error();
        const res = await chrome.tabs.sendMessage(site.tabId, { type: 'capx:choose' });
        if (!res?.ok) throw Error();
      }
      if (navigate) flash('请在网页上选择元素，Esc 退出');
      else window.close();
    } catch {
      flash('请刷新页面后再选择元素', true);
    } finally {
      setPicking(false);
    }
  };
  const deleteRule = async (host: string, id: string) => {
    await removeHideRule(host, id);
    if (site) {
      const list = await refreshRules(site.host);
      void probeRules(site.tabId, list);
    }
    flash('规则已删除，对应元素会恢复显示');
  };

  const toggleRule = async (rule: HideRule) => {
    await setRuleEnabled(rule.host, rule.id, rule.enabled === false);
    if (site) {
      const list = await refreshRules(site.host);
      void probeRules(site.tabId, list);
    }
  };

  const clearRules = async () => {
    if (!site) return;
    await clearHideRules(site.host);
    await refreshRules(site.host);
    setProbes({});
    flash('本站隐藏规则已清空');
  };

  /** 强制让当前页面重新应用规则，并刷新诊断结果 */
  const reapplyRules = async () => {
    if (!site) return;
    try {
      await browser.tabs.sendMessage(site.tabId, { type: 'capx:hide-apply' });
    } catch {
      /* ignore */
    }
    await new Promise((r) => setTimeout(r, 250));
    void probeRules(site.tabId, rules);
    flash('已重新应用规则');
  };

  const eligible = site && validHost(site.host) && new URL(site.url).origin === 'https://' + site.host;
  const library = useLibrary(eligible ? site.host : undefined);
  const [items, setItems] = useState(catalog);
  const [status, setStatus] = useState('正在更新…');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (view !== '本站推荐配方' || !eligible) return;
    let cancelled = false;
    setStatus('正在更新…');
    onlineCatalog().then((remote) => {
      if (cancelled) return;
      setItems(remote);
      setStatus('在线目录');
    }).catch(() => {
      if (cancelled) return;
      setItems(catalog);
      setStatus('离线 · 内置配方');
    });
    return () => { cancelled = true; };
  }, [view, eligible, refresh]);
  const examples = items.filter(item => item.host === site?.host)
    .map(({preset, description}) => ({preset, description}));
  const priority = (id: string) => id === 'x-reader' ? 0 : id === 'x-gallery-duo' ? 1 : id === 'x-pulse' ? 2 : 3;
  examples.sort((a, b) => priority(a.preset.id) - priority(b.preset.id));
  if (eligible && site.host !== 'x.com' && !examples.length) {
    const preset = parsePreset({
      schema: 3,
      base: 'web',
      hosts: [site.host],
      id: 'web-reader',
      name: '舒适阅读',
      version: '1.0.0',
      layout: { feedWidth: 820 },
      theme: {},
      hide: [],
      widgets: [],
      styles: { postText: { fontSize: 18, lineHeight: 170 }, code: { radius: 10 } },
    });
    examples.push({ preset, description: '' });
  }
  const update = (p: Preset) => {
    const old = library.items.find(item => item.id === p.id);
    return old && newer(p.version, old.version) ? '新版 v' + p.version : '';
  };
  const [draft, setDraft] = useState<Preset | null>(null);
  useEffect(() => {
    if (!site || !eligible || !granted || !chrome.storage.session) return;
    const key = pendingKey(site.tabId);
    let cancelled = false;
    void chrome.storage.session.get(key).then((data) => {
      const trial = data[key] as { preset: unknown; until: number } | undefined;
      if (cancelled || !trial) return;
      if (trial.until > Date.now()) {
        try { setDraft(parseForHost(trial.preset,site.host)); } catch { /* stale or mismatched trial */ }
      }
      void chrome.storage.session.remove(key);
    });
    return () => {
      cancelled = true;
    };
  }, [site?.tabId, site?.host, eligible, granted]);
  const home = view === '本站';
  const current = eligible ? selected(library) : undefined;
  const allHosts = Object.keys(allRules).filter((h) => allRules[h]?.length);
  const go = (target: string) => {
    restore();
    setDraft(null);
    setView(target);
  };
  return (
    <div className="wrap" data-move-preview={original ? "" : undefined}>
      {(!navigate || draft || view === '本站推荐配方') && <header className="hd">
        {home && !draft ? (
          <>
            <img className="brand-mark" src="/icon/32.png" alt="" />
            <b className="wordmark">Capx</b>
            <span className="domain">{site?.host}</span>
          </>
        ) : (
          <>
            <button className="icon-btn" aria-label="返回本站" onClick={() => go('本站')}>
              <ArrowLeft size={18} />
            </button>
            <strong>{draft ? '试用配方' : view}</strong>
          </>
        )}
        {!navigate && <button className="icon-btn settings" aria-label="设置" onClick={() => go('设置')}>
          <Settings size={17} />
        </button>}
      </header>}
      {((home && !draft && !original) || view === '本站推荐配方') && (
        <nav className="hub-links">
          <Button size="sm" variant="secondary" onClick={() => void chrome.tabs.create({url: chrome.runtime.getURL('ideas.html') + (site ? '#from-' + site.tabId : '')})}>
            <Sparkles size={15} />灵感库
          </Button>
          <Button size="sm" variant="secondary" onClick={() => openHub('market', site?.host)}>
            <Store size={15} />
            配方市场
          </Button>
          {!navigate && site && chrome.sidePanel && <Button size="sm" variant="secondary" onClick={() => {
            void chrome.sidePanel.open({tabId:site.tabId}).then(()=>window.close()).catch(()=>flash('请在 Chrome 侧边栏打开 Capx'));
          }}><Activity size={15} />打开工作台</Button>}
          <Button size="sm" variant="secondary" onClick={() => openHub('guide')}>
            <BookOpenText size={15} />
            使用说明
          </Button>
        </nav>
      )}
      {home &&
        (!site ? (
          <p className="empty">{missingUrl
            ? '暂时无法读取当前网址。点击浏览器工具栏上的 Capx 图标识别本站，或按 Alt + Shift + X。'
            : '请打开普通网页，浏览器内部页面不支持改造。'}</p>
        ) : !granted ? (
          <section className="card">
            <h2>改造 {site.host}</h2>
            <p>授权后，配方会在每次访问时自动生效。</p>
            <Button onClick={onEnableSite} disabled={busy}>
              <Power size={14} />
              启用本站
            </Button>
          </section>
        ) : draft ? (
          <AgentPresets
            host={site.host}
            library={library}
            tabId={site.tabId}
            draft={draft}
            clear={() => setDraft(null)}
            flash={flash}
          />
        ) : (
          <>
            {navigate ? (
              <section className="site-summary">
                <div>
                  <Globe2 size={14} />
                  <span className="domain" title={site.host}>{site.host}</span>
                  <small>{original ? '临时查看' : current ? '已启用' : '本站设置'}</small>
                </div>
                <h2>{original ? '原始页面' : current?.name ?? '未选择配方'}</h2>
              </section>
            ) : (
              <DesignCard preset={current} host={site.host} original={original} />
            )}
            <div className="compare-row">
              <Button variant="outline" onClick={compare} aria-pressed={original}>
                <Eye size={15} />
                {original ? '返回我的设计' : '查看原站'}
              </Button>
              <Button onClick={() => go('我的配方')}>切换配方</Button>
            </div>
            {original ? (
              <p className="rule-hint">正在查看原站，关闭工作台后恢复。</p>
            ) : (
              <div className="commands">
                {eligible && (
                  <McpPanel pendingOnly={!!navigate} resume={setDraft} host={site.host} tabId={site.tabId} />
                )}
                {eligible && navigate && (
                  <button className="command" onClick={() => go('Agent')}>
                    <Sparkles size={17} />
                    用 Agent 改造本站
                    <ChevronRight size={15} />
                  </button>
                )}
                <button className="command" onClick={onPick} disabled={picking}>
                  <MousePointer2 size={17} />
                  {eligible ? '选择页面元素' : '隐藏页面元素'}
                  <ChevronRight size={15} />
                </button>
                <button className="command" onClick={() => go('本站推荐配方')}>
                  <Compass size={17} />
                  本站推荐配方
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
          </>
        ))}
      {view === '本站推荐配方' && (
        <>
          <div className="card-head">
            <small role="status">{status}</small>
            <Button size="sm" variant="secondary" onClick={() => setRefresh(n => n + 1)}>刷新</Button>
          </div>
          {examples.map(({ preset: p, description }) => (
            <button
              className="sample"
              key={p.id}
              onClick={() => {
                go('本站');
                setDraft(p);
              }}
            >
              {p.id === 'x-reader' || p.id === 'x-gallery-duo' || p.id === 'x-pulse' || p.id === 'github-pilot' || p.id === 'youtube-focus' ? (
                <span className="x-edition">
                  <span className="edition-icon">
                    {p.id === 'x-reader' ? <BookOpen size={20} /> : p.id === 'x-pulse' || p.id === 'github-pilot' || p.id === 'youtube-focus' ? <Activity size={20} /> : <Images size={20} />}
                  </span>
                  <span>
                    <strong>{p.name}</strong>
                    <span className="edition-audience">{p.id === 'x-reader' ? '阅读' : p.id === 'youtube-focus' ? '学习笔记' : p.id === 'github-pilot' ? '项目分析' : p.id === 'x-pulse' ? '本机对话' : '双画廊'}</span>
                    <span className="edition-info">{description}</span>
                  </span>
                  <ChevronRight size={16} />
                </span>
              ) : (
                <DesignCard host={site!.host} preset={p} sample />
              )}
              {update(p) && <small>{update(p)}</small>}
            </button>
          ))}
        </>
      )}
      {view === '我的配方' && <Recipes granted={granted} site={site} flash={flash} />}
      {home && !draft && !original && site && (rules.length > 0 || allHosts.length > 0) && (
        <details className="saved-rules">
          <summary>本机改造 · {rules.length} 项</summary>
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">本站隐藏规则</h2>
              {rules.length > 0 && (
                <span className="head-actions">
                  <Button size="sm" variant="secondary" type="button" onClick={reapplyRules}>
                    重新应用
                  </Button>
                  <Button size="sm" variant="secondary" type="button" onClick={clearRules}>
                    清空
                  </Button>
                </span>
              )}
            </div>
            {!site ? (
              <p className="empty">当前页面不支持。</p>
            ) : rules.length === 0 ? (
              <p className="empty">本站暂无隐藏项。</p>
            ) : (
              <div className="rule-list">
                {rules.map((rule) => {
                  const p = probes[rule.id];
                  // 诊断：匹配 0 = 选择器失效；匹配>0 但仍可见 = 未生效
                  let status: { text: string; kind: 'ok' | 'stale' | 'miss' } | null = null;
                  if (p && p.matches >= 0 && rule.enabled !== false) {
                    if (p.matches === 0)
                      status = { text: '当前页匹配 0 个 · 选择器已失效，建议重新拾取', kind: 'stale' };
                    else if (p.visible > 0)
                      status = { text: `匹配 ${p.matches} 个，仍有 ${p.visible} 个未隐藏`, kind: 'miss' };
                    else
                      status = {
                        text: `匹配 ${p.matches} 个 · 已全部隐藏${p.viaAnchor ? '（靠文本匹配）' : ''}`,
                        kind: 'ok',
                      };
                  }
                  return (
                    <div key={rule.id} className={'rule-item' + (rule.enabled === false ? ' off' : '')}>
                      <button
                        className="rule-power"
                        type="button"
                        title={rule.enabled === false ? '启用规则' : '临时禁用规则'}
                        aria-label={rule.enabled === false ? '启用规则' : '临时禁用规则'}
                        onClick={() => toggleRule(rule)}
                      >
                        {rule.enabled === false ? (
                          <ShieldOff size={13} aria-hidden />
                        ) : (
                          <ShieldCheck size={13} aria-hidden />
                        )}
                      </button>
                      <div className="rule-main">
                        <code className="rule-selector" title={rule.selector}>
                          {rule.selector}
                        </code>
                        <span className="rule-meta">
                          {rule.label}
                          {rule.fromRecipe ? ` · 来自配方「${rule.fromRecipe}」` : ''}
                          {rule.scope === 'shadow' ? ' · Shadow DOM' : ''}
                          {rule.enabled === false ? ' · 已禁用' : ''}
                        </span>
                        {status && <span className={'rule-status ' + status.kind}>{status.text}</span>}
                      </div>
                      <button
                        className="rule-del"
                        type="button"
                        title="删除规则"
                        aria-label="删除规则"
                        onClick={() => deleteRule(rule.host, rule.id)}
                      >
                        <Trash2 size={13} aria-hidden />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">所有站点</h2>
              {allHosts.length > 0 && (
                <Button size="sm" variant="secondary" type="button" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? '收起' : `${allHosts.length} 个站点`}
                </Button>
              )}
            </div>
            {allHosts.length === 0 ? (
              <p className="empty">还没有任何站点的隐藏规则。</p>
            ) : showAll ? (
              <div className="all-hosts">
                {allHosts.map((h) => (
                  <div key={h} className="host-group">
                    <div className="host-name">
                      <Globe2 size={12} aria-hidden /> {h}
                    </div>
                    {(allRules[h] || []).map((rule) => (
                      <div key={rule.id} className="host-rule">
                        <code title={rule.selector}>{rule.selector}</code>
                        <button
                          className="rule-del"
                          type="button"
                          title="删除规则"
                          aria-label="删除规则"
                          onClick={() => deleteRule(h, rule.id)}
                        >
                          <Trash2 size={12} aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">点右上角展开，查看和管理所有站点的规则。</p>
            )}
          </section>
        </details>
      )}
      {view === '设置' && (
        <>
          <Backup />
          {site && <Recipes manage granted={granted} site={site} flash={flash}/>}
          {navigate && (
            <>
              <h2 className="settings-heading">外部 Agent</h2>
              {eligible && granted ? (
                <div className="commands">
                  <McpPanel host={site.host} tabId={site.tabId} />
                </div>
              ) : (
                <p className="rule-hint">请先在 HTTPS 网站启用 Capx。</p>
              )}
            </>
          )}
          <Button variant="outline" onClick={async () => {
            try {
              await navigator.clipboard.writeText('curl -fsSL https://capx.iamwilllee.com/install.sh | bash -s -- --id ' + chrome.runtime.id);
              flash('已复制带当前扩展 ID 的安装命令');
            } catch {
              flash('复制失败，请允许剪贴板访问后重试', true);
            }
          }}>
            复制本机安装命令
          </Button>
          {granted && (
            <Button variant="outline" onClick={onDisableSite}>
              <PowerOff size={16} />
              停用本站
            </Button>
          )}
          {navigate && (
            <Button variant="secondary" onClick={() => openHub('guide')}>
              <BookOpenText size={15} />
              使用说明
            </Button>
          )}
          <footer className="ft">Capx · v{version}</footer>
        </>
      )}
      {toast && <div className={'toast' + (toast.warn ? ' warn' : '')}>{toast.msg}</div>}
    </div>
  );
}
