import { blockPrefix, blockedCreators } from '../lib/galleryBlocks';
import { AgentPresets, useLibrary } from './AgentPresets';
import { selected, parseForHost } from '../lib/presets';
import { widgetSource, type Preset } from '../lib/recipe';
import { SidebarTools } from './XOptions';
import React, { useCallback, useEffect, useState } from 'react';
import { X, Upload } from 'lucide-react';

import {
  type Recipe,
  type RecipeStore,
  RECIPES_KEY,
  loadStore,
  allRecipes,
  stateOf,
  updateState,
  parseAuthorKey,
} from '../lib/recipe';

interface Site {
  host: string;
  tabId: number;
  url: string;
}

export function Recipes({
  site,
  flash,
  granted,
}: {
  granted?: boolean;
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

  const importRaw = (raw: unknown) => {
    try {
      if (!site) throw Error('请在目标网站打开');
      setDraft(parseForHost(raw, site.host));
      return true;
    } catch (e) {
      flash((e as Error).message, true);
      return false;
    }
  };

  const onPasteImport = () => {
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
    if (importRaw(raw)) setPaste('');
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
    importRaw(raw);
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

  const active = draft || current;
  const sources = active ? active.widgets.map(widgetSource) : [];
  const r = allRecipes(store).find((r) => r.id === 'x');
  const st = stateOf(store, 'x');
  return (
    <>
      {site && (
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

      {site?.host === 'x.com' && !draft && <GalleryBlacklist />}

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
                <button className="action-btn x-add-btn" type="button" onClick={() => addFollow(r)}>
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
      {!draft && (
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
              className="action-btn x-add-btn recipe-import"
              type="button"
              disabled={!paste.trim()}
              onClick={onPasteImport}
            >
              导入
            </button>

            <p className="rule-hint">仅支持 Capx v3 配方。预览满意后再安装。</p>
          </section>
        </>
      )}
    </>
  );
}

function GalleryBlacklist() {
  const [keys, setKeys] = useState<string[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    const refresh = () => blockedCreators().then(items => setKeys(items.sort())).catch(() => setError(true));
    const listen = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && Object.keys(changes).some(k => k.startsWith(blockPrefix))) void refresh();
    };
    chrome.storage.onChanged.addListener(listen);
    void refresh();
    return () => chrome.storage.onChanged.removeListener(listen);
  }, []);
  if (!keys.length && !error) return null;
  return (
    <details className="card">
      <summary>画廊黑名单 · {keys.length}</summary>
      <p>{error ? '读取或恢复失败，请重新打开插件。' : '仅在本机画廊隐藏，不影响 X 账号。'}</p>
      <div className="x-follow-list">
        {keys.map(key => (
          <span className="x-follow" key={key}>
            @{key}
            <button type="button" aria-label={'恢复 @' + key}
              onClick={() => chrome.storage.local.remove(blockPrefix + key).catch(() => setError(true))}>
              恢复
            </button>
          </span>
        ))}
      </div>
    </details>
  );
}
