import { catalog, openHub, pendingKey } from '../lib/catalog';
import github from '../../../../skills/capx/assets/github-focus.capx.json';
import youtube from '../../../../skills/capx/assets/youtube-focus.capx.json';
import reddit from '../../../../skills/capx/assets/reddit-focus.capx.json';
import reader from '../../../../skills/capx/assets/x-reader.capx.json';
import creator from '../../../../skills/capx/assets/x-creator.capx.json';
import { validHost, parsePreset, type Preset } from '../lib/recipe';
import { McpPanel } from './McpPanel';
import { AgentPresets, useLibrary } from './AgentPresets';
import { selected } from '../lib/presets';
import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Store,
  BookOpenText,
  BookOpen,
  PenLine,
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
import { type HistoryItem, getFullImage, clearFullImages } from '../lib/history';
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
import {
  MARKET_ORIGIN,
  editsForHost,
  removeEdit,
  setEditEnabled,
  clearEdits,
  type EditSpec,
} from '../lib/recipe';
import { DesignCard } from './DesignCard';

interface Site {
  host: string;
  origin: string;
  url: string;
  tabId: number;
}

export function App() {
  const [view, setView] = useState('本站');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [toast, setToast] = useState<{ msg: string; warn?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState('');
  // 隐藏功能状态
  const [site, setSite] = useState<Site | null>(null);
  const [granted, setGranted] = useState(false);
  const [rules, setRules] = useState<HideRule[]>([]);
  const [allRules, setAllRules] = useState<HideRuleMap>({});
  const [probes, setProbes] = useState<Record<string, RuleProbe | null>>({});
  const [showAll, setShowAll] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editsOff, setEditsOff] = useState(false);
  const [edits, setEdits] = useState<EditSpec[]>([]);
  const [editInfo, setEditInfo] = useState<{
    applied: number;
    paused?: number;
    error?: string | null;
  } | null>(null);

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

  const refreshHistory = useCallback(async () => {
    const store = (await browser.storage.local.get({ capxHistory: [] })) as {
      capxHistory: HistoryItem[];
    };
    setHistory(store.capxHistory || []);
  }, []);

  /** 问页面：当前有多少改造真的生效了、有没有被站点顶掉 */
  const refreshEditStatus = useCallback(async (tabId: number) => {
    try {
      const r = await browser.tabs.sendMessage(tabId, { type: 'capx:edit-status' });
      if (r?.ok) {
        setEditsOff(!!r.off);
        setEditInfo({ applied: r.applied || 0, paused: r.paused || 0, error: r.error || null });
      }
    } catch {
      setEditInfo(null);
    } // 页面没注入，说不了状态
  }, []);

  const refreshRules = useCallback(async (host: string) => {
    const list = await getRulesForHost(host);
    setRules(list);
    setAllRules(await getAllRules());
    setEdits(await editsForHost(host));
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
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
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
            o !== MARKET_ORIGIN &&
            (o.startsWith(u.protocol + '//') || o.startsWith('*://')) &&
            originCovers(o, s.host),
        );
      } catch {
        /* ignore */
      }
      setGranted(ok);
      const list = await refreshRules(s.host);
      // 打开弹窗时校准一次动态注册（防止 service worker 未启动导致注册缺失）
      if (ok) {
        try {
          await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' });
        } catch {
          /* ignore */
        }
        void probeRules(s.tabId, list);
        void refreshEditStatus(s.tabId);
      }
    } catch {
      setSite(null);
    }
  }, [refreshRules, probeRules, refreshEditStatus]);

  useEffect(() => {
    refreshHistory();
    setVersion(browser.runtime.getManifest().version);
    void loadSite();

    const onChanged = (changes: any, area: string) => {
      if (area === 'local' && changes.capxHistory) refreshHistory();
      if (area === 'local' && changes.capxRecipes) {
        void browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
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
  }, [refreshHistory, refreshRules, loadSite]);
  const clearHistory = async () => {
    await browser.storage.local.set({ capxHistory: [] } as any);
    await clearFullImages();
    await refreshHistory();
    flash('历史记录已清空');
  };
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
    const { ok, removed } = await disableSite(site.tabId, site.host, [MARKET_ORIGIN]);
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
  const [note, setNote] = useState('');
  useEffect(() => {
    void chrome.storage.local.get('capxXNote').then((data) => setNote(String(data?.capxXNote ?? '')));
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
      window.close();
    } catch {
      flash('请刷新页面后再选择元素', true);
    } finally {
      setPicking(false);
    }
  };
  const toggleEditsOff = async () => {
    if (!site) return;
    const next = !editsOff;
    try {
      await browser.tabs.sendMessage(site.tabId, { type: 'capx:edit-off', off: next });
      setEditsOff(next);
      if (!next) void refreshEditStatus(site.tabId);
      flash(next ? '已关闭本站全部改造，页面恢复原样' : '已恢复本站改造');
    } catch {
      flash('当前页面未注入，刷新后再试', true);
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
  const example =
    eligible &&
    site.host !== 'x.com' &&
    ([github, youtube, reddit].find((p) => p.hosts[0] === site.host) ?? {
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
  const [draft, setDraft] = useState<Preset | null>(null);
  useEffect(() => {
    if (!site || !eligible || !granted || !chrome.storage.session) return;
    const key = pendingKey(site.tabId);
    let cancelled = false;
    void chrome.storage.session.get(key).then((data) => {
      const trial = data[key] as { id: string; until: number } | undefined;
      if (cancelled || !trial) return;
      const item = catalog.find((c) => c.host === site.host && c.preset.id === trial.id);
      if (item && trial.until > Date.now()) setDraft(item.preset);
      void chrome.storage.session.remove(key);
    });
    return () => {
      cancelled = true;
    };
  }, [site?.tabId, site?.host, eligible, granted]);
  const [legacyKey, setLegacyKey] = useState(false);
  useEffect(() => {
    void chrome.storage.local.get('capxAiConfig').then((data) => setLegacyKey(Boolean(data?.capxAiConfig)));
  }, []);

  const home = view === '本站';
  const current = eligible ? selected(library) : undefined;
  const allHosts = Object.keys(allRules).filter((h) => allRules[h]?.length);
  const go = (target: string) => {
    restore();
    setDraft(null);
    setView(target);
  };
  const examples = eligible && site.host === 'x.com' ? [reader, creator] : example ? [example] : [];
  return (
    <div className="wrap">
      <header className="hd">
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
        <button className="icon-btn settings" aria-label="设置" onClick={() => go('设置')}>
          <Settings size={17} />
        </button>
      </header>
      {((home && !draft && !original) || view === '本站推荐配方') && (
        <nav className="hub-links">
          <button onClick={() => openHub('market', site?.host)}>
            <Store size={15} />
            配方市场
          </button>
          <button onClick={() => openHub('guide', site?.host)}>
            <BookOpenText size={15} />
            使用说明
          </button>
        </nav>
      )}
      {home &&
        (!site ? (
          <p className="empty">请在普通网页打开 Capx。</p>
        ) : !granted ? (
          <section className="card">
            <h2>改造 {site.host}</h2>
            <p>授权后，配方会在每次访问时自动生效。</p>
            <button className="grant-btn" onClick={onEnableSite} disabled={busy}>
              <Power size={14} />
              启用本站
            </button>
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
            <DesignCard preset={current} host={site.host} original={original} />
            <div className="compare-row">
              <button onClick={compare} aria-pressed={original}>
                <Eye size={15} />
                {original ? '返回我的设计' : '查看原站'}
              </button>
              <button onClick={() => go('我的配方')}>切换配方</button>
            </div>
            {original ? (
              <p className="rule-hint">正在查看原站，关闭弹窗后恢复。</p>
            ) : (
              <div className="commands">
                {eligible && <McpPanel resume={setDraft} host={site.host} tabId={site.tabId} />}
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
          {examples.map((p) => (
            <button
              className="sample"
              key={p.id}
              onClick={() => {
                go('本站');
                setDraft(parsePreset(p));
              }}
            >
              {p === reader || p === creator ? (
                <span className="x-edition">
                  <span className="edition-icon">
                    {p === reader ? <BookOpen size={20} /> : <PenLine size={20} />}
                  </span>
                  <span>
                    <strong>{p.name}</strong>
                    <span className="edition-audience">{p === reader ? '非会员' : '会员'}</span>
                    <span className="edition-info">
                      {p === reader
                        ? '保留原版布局，隐藏会员入口、创作入口和订阅提示。'
                        : '保留会员和创作入口，隐藏推广、订阅提示、热门趋势和推荐关注。'}
                    </span>
                  </span>
                  <ChevronRight size={16} />
                </span>
              ) : (
                <DesignCard host={site!.host} preset={parsePreset(p)} sample />
              )}
            </button>
          ))}
        </>
      )}
      {(view === '我的配方' || view === '本站推荐配方') && (
        <Recipes discover={view === '本站推荐配方'} granted={granted} site={site} flash={flash} />
      )}
      {view === '我的配方' && site && (rules.length > 0 || edits.length > 0 || allHosts.length > 0) && (
        <details className="saved-rules">
          <summary>本机改造 · {rules.length + edits.length} 项</summary>
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">本站隐藏规则</h2>
              {rules.length > 0 && (
                <span className="head-actions">
                  <button className="link" type="button" onClick={reapplyRules}>
                    重新应用
                  </button>
                  <button className="link" type="button" onClick={clearRules}>
                    清空
                  </button>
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
          {edits.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2 className="card-title">本站改造</h2>
                <span className="head-actions">
                  <button className="link" type="button" onClick={toggleEditsOff}>
                    {editsOff ? '恢复改造' : '全部关闭'}
                  </button>
                  <button
                    className="link"
                    type="button"
                    onClick={async () => {
                      if (!site) return;
                      await clearEdits(site.host);
                      await refreshRules(site.host);
                      void refreshEditStatus(site.tabId);
                      flash('本站改造已清空');
                    }}
                  >
                    清空
                  </button>
                </span>
              </div>
              <div className="rule-list">
                {edits.map((e) => (
                  <div key={e.id} className={'rule-item' + (e.enabled === false ? ' off' : '')}>
                    <button
                      className="rule-power"
                      type="button"
                      title={e.enabled === false ? '启用' : '临时禁用'}
                      aria-label={e.enabled === false ? '启用' : '临时禁用'}
                      onClick={async () => {
                        if (!site) return;
                        await setEditEnabled(site.host, e.id, e.enabled === false);
                        await refreshRules(site.host);
                        void refreshEditStatus(site.tabId);
                      }}
                    >
                      {e.enabled === false ? (
                        <ShieldOff size={13} aria-hidden />
                      ) : (
                        <ShieldCheck size={13} aria-hidden />
                      )}
                    </button>
                    <div className="rule-main">
                      <code className="rule-selector" title={e.selector || '整页样式'}>
                        {{ remove: '删除', style: '改样式', replace: '替换', insert: '插入' }[e.action]} ·{' '}
                        {e.selector || '整页'}
                      </code>
                      <span className="rule-meta">
                        {e.reason || e.label}
                        {e.origin === 'ai' ? ' · AI' : ''}
                        {e.enabled === false ? ' · 已禁用' : ''}
                      </span>
                    </div>
                    <button
                      className="rule-del"
                      type="button"
                      title="删除并还原"
                      aria-label="删除并还原"
                      onClick={async () => {
                        if (!site) return;
                        await removeEdit(site.host, e.id);
                        await refreshRules(site.host);
                        void refreshEditStatus(site.tabId);
                        flash('已删除，对应改动已还原');
                      }}
                    >
                      <Trash2 size={13} aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
              {editInfo && (
                <p className={'rule-hint' + (editInfo.error ? ' warn' : '')}>
                  {editsOff
                    ? '当前已全部关闭，页面是原样。点「恢复改造」重新生效。'
                    : `页面上生效 ${editInfo.applied} 处${editInfo.paused ? ` · ${editInfo.paused} 条被页面顶掉已暂停` : ''}`}
                  {editInfo.error ? ` · ${editInfo.error}` : ''}
                </p>
              )}
              {!editInfo && edits.length > 0 && (
                <p className="rule-hint">当前页面未注入，看不到实际生效情况。刷新页面后再打开弹窗。</p>
              )}
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2 className="card-title">所有站点</h2>
              {allHosts.length > 0 && (
                <button className="link" type="button" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? '收起' : `${allHosts.length} 个站点`}
                </button>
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
          {granted && (
            <button className="command" onClick={onDisableSite}>
              <PowerOff size={16} />
              停用本站
            </button>
          )}
          {note && (
            <details className="card">
              <summary>旧版笔记</summary>
              <pre style={{ whiteSpace: 'pre-wrap' }}>{note}</pre>
            </details>
          )}
          {legacyKey && (
            <section className="card">
              <p>内置 AI 已停用，旧版连接配置仍存于本机。</p>
              <button
                className="link"
                onClick={async () => {
                  if (!confirm('确定移除本机保存的旧版 AI 连接配置和密钥？')) return;
                  await chrome.storage.local.remove('capxAiConfig');
                  setLegacyKey(false);
                }}
              >
                移除旧版 AI 配置
              </button>
            </section>
          )}
          {history.length > 0 && (
            <details className="card">
              <summary>旧版截图 · 导出原图（{history.length}）</summary>
              <p>卸载前请逐张保存。清空记录不会删除已下载的文件。</p>
              {history.map((item) => (
                <button
                  className="link"
                  key={item.id}
                  onClick={async () => {
                    const url = await getFullImage(item.id);
                    if (!url?.startsWith('data:image/')) return flash('原图不可用', true);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download =
                      item.name.split('/').pop() ||
                      'capx-' + item.at + (url.startsWith('data:image/jpeg') ? '.jpg' : '.png');
                    a.click();
                  }}
                >
                  <img width="90" src={item.thumb} alt="下载原图" />
                </button>
              ))}
              <button
                className="link"
                onClick={() => {
                  if (confirm('确定清空所有旧版截图？此操作不可撤销。')) void clearHistory();
                }}
              >
                清空记录
              </button>
            </details>
          )}

          <footer className="ft">Capx · v{version}</footer>
        </>
      )}
      {toast && <div className={'toast' + (toast.warn ? ' warn' : '')}>{toast.msg}</div>}
    </div>
  );
}
