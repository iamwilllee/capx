import libraryExample from '../../../../skills/capx/assets/x-library.capx.json';
import { AgentPresets, useLibrary } from './AgentPresets';
import { selected, parseForHost } from '../lib/presets';
import { widgetSource, parsePreset, type Preset } from '../lib/recipe';
import { SidebarTools } from './XOptions';
import React, { useCallback, useEffect, useState } from 'react';
import { X, Upload, Trash2, Copy } from 'lucide-react';

import {
  type Recipe,
  type RecipeStore,
  RECIPES_KEY,
  loadStore,
  allRecipes,
  stateOf,
  updateState,
  installRecipe,
  uninstallRecipe,
  validateRecipe,
  isBuiltin,
  isLocal,
  hostOrigins,
  parseAuthorKey,
  shareable,
} from '../lib/recipe';
import { ensureRecipeInjected } from '../lib/hideInject';

interface Site {
  host: string;
  tabId: number;
  url: string;
}

export function Recipes({
  discover,
  site,
  flash,
  granted,
}: {
  granted?: boolean;
  discover: boolean;
  site: Site | null;
  flash: (msg: string, warn?: boolean) => void;
}) {
  const [store, setStore] = useState<RecipeStore>({ installed: [], state: {} });
  const library = useLibrary(site?.host);
  const current = site?.host === 'x.com' && selected(library);
  const [draft, setDraft] = useState<Preset | null>(null);
  const [paste, setPaste] = useState('');
  const [inputs, setInputs] = useState<Record<string, string>>({});

  const refresh = useCallback(() => {
    void loadStore().then(setStore);
  }, []);

  useEffect(() => {
    refresh();
    const onChanged = (changes: any, area: string) => {
      if (area === 'local' && changes[RECIPES_KEY]) refresh();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [refresh]);

  /** 授权配方涉及的站点 → 注册脚本 → 让当前标签页立即生效。必须在点击事件里最先调用（用户手势）。 */
  const authorize = async (recipe: Recipe): Promise<boolean> => {
    let ok = false;
    try {
      ok = await browser.permissions.request({ origins: hostOrigins(recipe.hosts) });
    } catch {
      ok = false;
    }
    if (!ok) return false;
    try {
      await browser.runtime.sendMessage({ type: 'capx:sync-hide-scripts' });
    } catch {
      /* ignore */
    }
    return true;
  };

  const injectIfHere = async (recipe: Recipe) => {
    if (!site) return;
    const h = site.host.toLowerCase();
    if (recipe.hosts.some((x) => h === x || h.endsWith('.' + x))) await ensureRecipeInjected(site.tabId);
  };

  const importRaw = async (raw: unknown) => {
    if ([2, 3].includes((raw as { schema: number })?.schema)) {
      try {
        if (!site) throw Error('请在目标网站打开');
        setDraft(parseForHost(raw, site.host));
        return true;
      } catch (e) {
        flash((e as Error).message, true);
        return false;
      }
    }
    // 先同步校验（保持用户手势），再请求授权，最后写入
    const v = validateRecipe(raw);
    if (!v.ok) {
      flash(v.error, true);
      return false;
    }
    if (isBuiltin(v.recipe.id)) {
      flash('该 id 是内置配方，不能覆盖', true);
      return false;
    }
    const ok = await authorize(v.recipe);
    if (!ok) {
      flash('未授权站点，配方已取消导入', true);
      return false;
    }
    const res = await installRecipe(v.recipe);
    if (!res.ok) {
      flash(res.error, true);
      return false;
    }
    await injectIfHere(res.recipe);
    flash(`已导入「${res.recipe.name}」`);
    return true;
  };

  const onPasteImport = async () => {
    let raw: unknown;
    if (new TextEncoder().encode(paste).length > 100000) {
      flash('文件过大', true);
      return;
    }
    try {
      raw = JSON.parse(paste);
    } catch {
      flash('不是合法的 JSON', true);
      return;
    }
    if (await importRaw(raw)) setPaste('');
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 100_000) {
      flash('文件太大，不像是配方', true);
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      flash('不是合法的 JSON', true);
      return;
    }
    await importRaw(raw);
  };

  const onExport = async (r: Recipe) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(shareable(r), null, 2));
      flash('配方 JSON 已复制，可粘贴分享');
    } catch {
      flash('复制失败', true);
    }
  };

  const addFollow = async (r: Recipe) => {
    const key = parseAuthorKey(inputs[r.id] || '');
    if (!key) {
      flash('用户名格式不对', true);
      return;
    }
    const st = stateOf(store, r.id);
    if (st.follows.some((f) => f.key === key)) {
      flash('已经在名单里了', true);
      return;
    }
    await updateState(r.id, { follows: [...st.follows, { key, addedAt: Date.now() }] });
    setInputs((m) => ({ ...m, [r.id]: '' }));
  };

  const active = draft || (!discover && current);
  const sources = active ? active.widgets.map(widgetSource) : [];
  const r = allRecipes(store).find((r) => r.id === 'x');
  const st = stateOf(store, 'x');
  const installedIds = new Set(allRecipes(store).map((r) => r.id));
  return (
    <>
      {discover && !draft && granted && site?.host === 'x.com' && (
        <section className="card">
          <div className="card-head">
            <strong>X Library</strong>
            <button className="link" onClick={() => setDraft(parsePreset(libraryExample))}>
              试用阅读清单
            </button>
          </div>
          <p className="rule-hint">左侧阅读清单，右侧话题卡片。试用时可导入清单和添加话题。</p>
        </section>
      )}
      {site && (!discover || draft) && (
        <AgentPresets
          review={setDraft}
          host={site.host}
          library={library}
          tabId={granted && new URL(site.url).origin === 'https://' + site.host ? site.tabId : undefined}
          draft={draft}
          clear={() => setDraft(null)}
          flash={flash}
        />
      )}

      {active && active.base === 'x' && r && !!sources.length && (
        <details className="card" key={active.id}>
          <summary>{active.name} · 本机内容</summary>
          {(sources.includes('favorites') || sources.includes('creators')) && (
            <>
              <h3>常看博主</h3>
              <div className="x-add">
                <input
                  className="text-input x-input"
                  value={inputs[r.id] || ''}
                  placeholder="@用户名 或主页链接"
                  onChange={(e) => setInputs((m) => ({ ...m, [r.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void addFollow(r);
                  }}
                />
                <button className="ai-btn x-add-btn" type="button" onClick={() => addFollow(r)}>
                  添加
                </button>
              </div>
              {st.follows.length > 0 && (
                <div className="x-follow-list">
                  {st.follows.map((f) => (
                    <span className="x-follow" key={f.key}>
                      @{f.key}
                      <button
                        type="button"
                        aria-label={'移除 @' + f.key}
                        onClick={() =>
                          updateState(r.id, { follows: st.follows.filter((x) => x.key !== f.key) })
                        }
                      >
                        <X size={11} aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}

          <SidebarTools state={st} sources={sources} flash={flash} />
        </details>
      )}
      {!draft && !discover && (
        <>
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">导入配方</h2>
              <label className="link file-link">
                <Upload size={11} aria-hidden /> 从文件导入
                <input type="file" accept="application/json,.json" hidden onChange={onFile} />
              </label>
            </div>
            <textarea
              className="text-input recipe-paste"
              value={paste}
              placeholder="或粘贴别人分享的配方 JSON"
              onChange={(e) => setPaste(e.target.value)}
              rows={3}
            />
            <button
              className="ai-btn x-add-btn recipe-import"
              type="button"
              disabled={!paste.trim()}
              onClick={onPasteImport}
            >
              导入
            </button>

            <p className="rule-hint">v2 / v3 先预览，旧版 v1 配方授权后直接安装。</p>
          </section>

          <details>
            <summary>旧版配方</summary>{' '}
            <section className="card">
              <div className="card-head">
                <h2 className="card-title">已安装的旧版配方</h2>
              </div>
              <div className="market-list">
                {allRecipes(store)
                  .filter((r) => !isLocal(r.id) || r.hide?.length)
                  .map((r) => (
                    <div className="market-item" key={r.id}>
                      <div className="market-text">
                        <span className="recipe-name">
                          {r.name}
                          {isBuiltin(r.id) && <span className="tag-done">内置</span>}
                          {isLocal(r.id) && <span className="tag-done">本机</span>}
                        </span>
                        <span className="rule-hint">
                          {r.hosts.join('、')}
                          {r.hide?.length ? ` · ${r.hide.length} 条隐藏规则` : ''}
                        </span>
                      </div>
                      <span className="head-actions">
                        <button
                          className="link"
                          type="button"
                          title="复制配方 JSON"
                          onClick={() => onExport(r)}
                        >
                          <Copy size={11} aria-hidden /> 导出
                        </button>
                        {!isBuiltin(r.id) && (
                          <button
                            className="link"
                            type="button"
                            title="卸载"
                            onClick={() => {
                              if (
                                isLocal(r.id) &&
                                !window.confirm(
                                  `删除「${r.name}」？其中 ${r.hide?.length ?? 0} 条隐藏规则会一起删除。`,
                                )
                              )
                                return;
                              void uninstallRecipe(r.id);
                              flash(isLocal(r.id) ? '已删除' : '已卸载');
                            }}
                          >
                            <Trash2 size={11} aria-hidden />
                          </button>
                        )}
                      </span>
                    </div>
                  ))}
              </div>
              <p className="rule-hint">
                导入前会校验：只接受选择器与文字，不执行任何脚本；并需要你授权配方里列出的站点。
              </p>
            </section>
          </details>
        </>
      )}
    </>
  );
}
