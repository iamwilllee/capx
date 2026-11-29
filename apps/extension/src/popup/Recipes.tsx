import React, { useCallback, useEffect, useState } from 'react';
import { X, Download, Upload, Store, Trash2, Copy, RefreshCw, Power } from 'lucide-react';
import { Row, Toggle } from './ui';
import {
  type Recipe, type RecipeStore, type MarketEntry,
  RECIPES_KEY, MARKET_ORIGIN,
  loadStore, allRecipes, recipesForHost, stateOf, updateState,
  installRecipe, uninstallRecipe, validateRecipe, isBuiltin, isLocal, hostOrigins, parseAuthorKey, shareable,
  fetchMarketIndex, fetchMarketRecipe, reportInstall, submitUrl,
} from '../lib/recipe';
import { ensureRecipeInjected, probeRecipe, type RecipeDiag } from '../lib/hideInject';

interface Site { host: string; tabId: number }

/**
 * 站点配方的两块界面，嵌在「本站改造」页签里：
 * - part="site"：本站配方提供的开关（隐藏推广 / 名单卡片 / 专注模式）
 * - part="library"：配方市场与「我的配方」（导入、导出、提交、卸载）
 */
export function Recipes({ part, site, flash }: { part: 'site' | 'library'; site: Site | null; flash: (msg: string, warn?: boolean) => void }) {
  const [store, setStore] = useState<RecipeStore>({ installed: [], state: {} });
  const [paste, setPaste] = useState('');
  const [market, setMarket] = useState<MarketEntry[] | null>(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketErr, setMarketErr] = useState('');
  const [busyId, setBusyId] = useState('');
  const [inputs, setInputs] = useState<Record<string, string>>({});

  const refresh = useCallback(() => { void loadStore().then(setStore); }, []);

  useEffect(() => {
    refresh();
    const onChanged = (changes: any, area: string) => {
      if (area === 'local' && changes[RECIPES_KEY]) refresh();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [refresh]);

  // 本站有「功能」的配方（本机拾取规则另有列表展示，不在这里重复）
  const hereRecipes = site
    ? recipesForHost(store, site.host).filter((r) => !isLocal(r.id) && (r.item || r.hideBlocks?.length || r.slot))
    : [];

  /** 授权配方涉及的站点 → 注册脚本 → 让当前标签页立即生效。必须在点击事件里最先调用（用户手势）。 */
  const authorize = async (recipe: Recipe): Promise<boolean> => {
    let ok = false;
    try { ok = await browser.permissions.request({ origins: hostOrigins(recipe.hosts) }); } catch { ok = false; }
    if (!ok) return false;
    try { await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' }); } catch { /* ignore */ }
    return true;
  };

  const injectIfHere = async (recipe: Recipe) => {
    if (!site) return;
    const h = site.host.toLowerCase();
    if (recipe.hosts.some((x) => h === x || h.endsWith('.' + x))) await ensureRecipeInjected(site.tabId);
  };

  const hasPermission = async (recipe: Recipe) => {
    try { return await browser.permissions.contains({ origins: hostOrigins(recipe.hosts) }); } catch { return false; }
  };

  const enableHere = async (recipe: Recipe) => {
    setBusyId(recipe.id);
    const ok = await authorize(recipe);
    if (ok) { await injectIfHere(recipe); flash('已授权，配方生效中'); }
    else flash('未获得授权', true);
    setBusyId('');
  };

  const importRaw = async (raw: unknown) => {
    // 先同步校验（保持用户手势），再请求授权，最后写入
    const v = validateRecipe(raw);
    if (!v.ok) { flash(v.error, true); return false; }
    if (isBuiltin(v.recipe.id)) { flash('该 id 是内置配方，不能覆盖', true); return false; }
    const ok = await authorize(v.recipe);
    if (!ok) { flash('未授权站点，配方已取消导入', true); return false; }
    const res = await installRecipe(v.recipe);
    if (!res.ok) { flash(res.error, true); return false; }
    await injectIfHere(res.recipe);
    flash(`已导入「${res.recipe.name}」`);
    return true;
  };

  const onPasteImport = async () => {
    let raw: unknown;
    try { raw = JSON.parse(paste); } catch { flash('不是合法的 JSON', true); return; }
    if (await importRaw(raw)) setPaste('');
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 100_000) { flash('文件太大，不像是配方', true); return; }
    let raw: unknown;
    try { raw = JSON.parse(await file.text()); } catch { flash('不是合法的 JSON', true); return; }
    await importRaw(raw);
  };

  const onExport = async (r: Recipe) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(shareable(r), null, 2));
      flash('配方 JSON 已复制，可粘贴分享');
    } catch { flash('复制失败', true); }
  };

  const openMarket = async () => {
    setMarketBusy(true); setMarketErr('');
    let ok = false;
    try { ok = await browser.permissions.request({ origins: [MARKET_ORIGIN] }); } catch { ok = false; }
    if (!ok) { setMarketBusy(false); setMarketErr('需要授权访问配方市场（仅用于下载配方文件）'); return; }
    try { setMarket(await fetchMarketIndex()); }
    catch (e: any) { setMarketErr(e?.message || '加载市场失败'); }
    setMarketBusy(false);
  };

  const installFromMarket = async (entry: MarketEntry) => {
    setBusyId(entry.id);
    // 授权必须最先发起；用 entry 里的 hosts 预授权，再下载并按配方正文复核
    let ok = false;
    try { ok = await browser.permissions.request({ origins: hostOrigins(entry.hosts) }); } catch { ok = false; }
    if (!ok) { setBusyId(''); flash('未授权站点，已取消', true); return; }
    try {
      const raw = await fetchMarketRecipe(entry.id);
      const v = validateRecipe(raw);
      if (!v.ok) { flash('配方未通过校验：' + v.error, true); setBusyId(''); return; }
      // 配方正文的 hosts 必须被刚才授权的范围覆盖，防止索引与正文不一致
      if (!v.recipe.hosts.every((h) => entry.hosts.includes(h))) { flash('配方域名与市场索引不一致，已拒绝', true); setBusyId(''); return; }
      const res = await installRecipe(v.recipe);
      if (!res.ok) { flash(res.error, true); setBusyId(''); return; }
      try { await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' }); } catch { /* ignore */ }
      await injectIfHere(res.recipe);
      void reportInstall(res.recipe.id);
      flash(`已安装「${res.recipe.name}」`);
    } catch (e: any) {
      flash(e?.message || '安装失败', true);
    }
    setBusyId('');
  };

  const addFollow = async (r: Recipe) => {
    const key = parseAuthorKey(inputs[r.id] || '');
    if (!key) { flash('用户名格式不对', true); return; }
    const st = stateOf(store, r.id);
    if (st.follows.some((f) => f.key === key)) { flash('已经在名单里了', true); return; }
    await updateState(r.id, { follows: [...st.follows, { key, addedAt: Date.now() }] });
    setInputs((m) => ({ ...m, [r.id]: '' }));
  };

  const [perm, setPerm] = useState<Record<string, boolean>>({});
  useEffect(() => {
    void (async () => {
      const out: Record<string, boolean> = {};
      for (const r of hereRecipes) out[r.id] = await hasPermission(r);
      setPerm(out);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.installed.length, site?.host]);

  // 诊断：授权后探测引擎状态；引擎没在运行就自动注入一次（页面是装扩展前打开的常见情况）
  const [diag, setDiag] = useState<Record<string, RecipeDiag | null>>({});
  const runDiag = useCallback(async () => {
    if (!site) return;
    const out: Record<string, RecipeDiag | null> = {};
    for (const r of recipesForHost(store, site.host)) {
      if (!perm[r.id] || !hereRecipes.some((x) => x.id === r.id)) continue;
      let d = await probeRecipe(site.tabId, r);
      if (d && !d.engine && stateOf(store, r.id).enabled) {
        await ensureRecipeInjected(site.tabId);
        await new Promise((res) => setTimeout(res, 500));
        d = await probeRecipe(site.tabId, r);
      }
      out[r.id] = d;
    }
    setDiag(out);
  }, [site, store, perm]);
  useEffect(() => { void runDiag(); }, [runDiag]);

  const installedIds = new Set(allRecipes(store).map((r) => r.id));

  if (part === 'site') {
    if (!site || hereRecipes.length === 0) return null;
    return (
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">本站配方</h2>
          <span className="site-host">{site.host}</span>
        </div>
        {hereRecipes.map((r) => {
          const st = stateOf(store, r.id);
          const authorized = perm[r.id];
          return (
            <div className="recipe-block" key={r.id}>
              <div className="recipe-name">{r.name}</div>
              {r.description && <p className="rule-hint">{r.description}</p>}
              {authorized && diag[r.id] && (
                <p className={'rule-hint' + (diag[r.id]!.engine ? '' : ' warn')}>
                  {diag[r.id]!.engine ? '引擎运行中' : st.enabled ? '引擎未运行，请刷新页面' : '配方已停用'}
                  {` · 条目 ${diag[r.id]!.items}`}
                  {r.post ? ` · 内容 ${diag[r.id]!.posts}` : ''}
                  {r.slot ? ` · 侧栏位置${diag[r.id]!.slot ? '已找到' : '未找到'}` : ''}
                  {r.slot && st.widget ? ` · 名单卡片${diag[r.id]!.widget ? '已显示' : '未显示'}` : ''}
                  {` · 已折叠 ${diag[r.id]!.hidden}`}
                  {' '}<button className="link" type="button" onClick={() => void runDiag()}><RefreshCw size={10} aria-hidden /> 重新检测</button>
                </p>
              )}
              {!authorized ? (
                <button className="grant-btn" type="button" disabled={busyId === r.id} onClick={() => enableHere(r)}>
                  <Power size={14} aria-hidden /> {busyId === r.id ? '授权中…' : '授权本站并启用'}
                </button>
              ) : (
                <>
                  <Row label="启用此配方"><Toggle checked={st.enabled} onChange={(v) => updateState(r.id, { enabled: v })} label="启用此配方" /></Row>
                  {(r.adLabels?.length || r.adSelectors?.length) ? (
                    <Row label="隐藏推广" hint="识别推广标记并折叠">
                      <Toggle checked={st.hideAds} onChange={(v) => updateState(r.id, { hideAds: v })} label="隐藏推广" />
                    </Row>
                  ) : null}
                  {r.slot && (
                    <Row label={`页面内「${r.listTitle || '名单'}」卡片`} hint="显示在页面里">
                      <Toggle checked={st.widget} onChange={(v) => updateState(r.id, { widget: v })} label="页面内名单卡片" />
                    </Row>
                  )}
                  {r.id === 'x' && (
                    <Row label="瀑布流（实验）" hint="首页改成多列卡片，点卡片看详情">
                      <Toggle checked={!!st.masonry} onChange={(v) => updateState(r.id, { masonry: v })} label="瀑布流" />
                    </Row>
                  )}
                  {r.authorRef && (
                    <>
                      <Row label="专注模式" hint="信息流只显示名单里的人">
                        <Toggle checked={st.focus} onChange={(v) => updateState(r.id, { focus: v })} label="专注模式" />
                      </Row>
                      <div className="x-add">
                        <input
                          className="text-input x-input"
                          value={inputs[r.id] || ''}
                          placeholder="@用户名 或主页链接"
                          onChange={(e) => setInputs((m) => ({ ...m, [r.id]: e.target.value }))}
                          onKeyDown={(e) => { if (e.key === 'Enter') void addFollow(r); }}
                        />
                        <button className="ai-btn x-add-btn" type="button" onClick={() => addFollow(r)}>添加</button>
                      </div>
                      {st.follows.length > 0 && (
                        <div className="x-follow-list">
                          {st.follows.map((f) => (
                            <span className="x-follow" key={f.key}>
                              @{f.key}
                              <button type="button" aria-label={'移除 @' + f.key} onClick={() => updateState(r.id, { follows: st.follows.filter((x) => x.key !== f.key) })}>
                                <X size={11} aria-hidden />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </section>
    );
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">配方市场</h2>
          <span className="head-actions">
            {market && <button className="link" type="button" onClick={openMarket}><RefreshCw size={11} aria-hidden /> 刷新</button>}
          </span>
        </div>
        {market === null ? (
          <>
            <p className="site-desc">配方是只含选择器的数据文件，不含代码。浏览市场需要联网下载配方列表，仅在你点击后才会请求。你自己的配方也可以提交到市场，审核通过后其他人能一键安装。</p>
            <button className="grant-btn" type="button" onClick={openMarket} disabled={marketBusy}>
              <Store size={14} aria-hidden /> {marketBusy ? '加载中…' : '浏览配方市场'}
            </button>
            {marketErr && <p className="rule-hint warn">{marketErr}</p>}
          </>
        ) : market.length === 0 ? (
          <p className="empty">市场里还没有配方。</p>
        ) : (
          <div className="market-list">
            {market.map((m) => (
              <div className="market-item" key={m.id}>
                <div className="market-text">
                  <span className="recipe-name">{m.name}</span>
                  <span className="rule-hint">{m.hosts.join('、')}{m.author ? ` · ${m.author}` : ''}</span>
                  {m.description && <span className="rule-hint">{m.description}</span>}
                </div>
                {installedIds.has(m.id) && (isBuiltin(m.id) || store.installed.find((r) => r.id === m.id)?.version === m.version) ? (
                  <span className="tag-done">{isBuiltin(m.id) ? '内置' : '已安装'}</span>
                ) : (
                  <button className="ai-btn market-btn" type="button" disabled={busyId === m.id} onClick={() => installFromMarket(m)}>
                    <Download size={12} aria-hidden /> {busyId === m.id ? '安装中' : installedIds.has(m.id) ? '更新' : '一键导入'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {marketErr && market !== null && <p className="rule-hint warn">{marketErr}</p>}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">我的配方</h2>
          <label className="link file-link">
            <Upload size={11} aria-hidden /> 从文件导入
            <input type="file" accept="application/json,.json" hidden onChange={onFile} />
          </label>
        </div>
        <div className="market-list">
          {allRecipes(store).filter((r) => !isLocal(r.id) || r.hide?.length).map((r) => (
            <div className="market-item" key={r.id}>
              <div className="market-text">
                <span className="recipe-name">{r.name}{isBuiltin(r.id) && <span className="tag-done">内置</span>}{isLocal(r.id) && <span className="tag-done">本机</span>}</span>
                <span className="rule-hint">{r.hosts.join('、')}{r.hide?.length ? ` · ${r.hide.length} 条隐藏规则` : ''}</span>
              </div>
              <span className="head-actions">
                <button className="link" type="button" title="复制配方 JSON" onClick={() => onExport(r)}><Copy size={11} aria-hidden /> 导出</button>
                {!isBuiltin(r.id) && (
                  <button className="link" type="button" title="在市场网站提交这份配方（需要审核）" onClick={() => { void browser.tabs.create({ url: submitUrl(r) }); }}><Upload size={11} aria-hidden /> 提交</button>
                )}
                {!isBuiltin(r.id) && (
                  <button className="link" type="button" title="卸载" onClick={() => {
                    if (isLocal(r.id) && !window.confirm(`删除「${r.name}」？其中 ${r.hide?.length ?? 0} 条隐藏规则会一起删除。`)) return;
                    void uninstallRecipe(r.id); flash(isLocal(r.id) ? '已删除' : '已卸载');
                  }}><Trash2 size={11} aria-hidden /></button>
                )}
              </span>
            </div>
          ))}
        </div>
        <textarea
          className="text-input recipe-paste"
          value={paste}
          placeholder="或粘贴别人分享的配方 JSON"
          onChange={(e) => setPaste(e.target.value)}
          rows={3}
        />
        <button className="ai-btn x-add-btn recipe-import" type="button" disabled={!paste.trim()} onClick={onPasteImport}>导入</button>
        <p className="rule-hint">导入前会校验：只接受选择器与文字，不执行任何脚本；并需要你授权配方里列出的站点。</p>
      </section>
    </>
  );
}
