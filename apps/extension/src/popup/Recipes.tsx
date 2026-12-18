import { Button, buttonProps } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { openHub } from '../lib/catalog';
import { ArrowLeft, ArrowUpRight, ChevronRight, Users, Store } from 'lucide-react';
import { fillGalleryImages, galleryKey, normalizeGallery, loadGallery } from '../lib/gallery';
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
  manage = false,
  site,
  flash,
  granted,
}: {
  manage?: boolean;
  granted?: boolean;
  site: Site | null;
  flash: (msg: string, warn?: boolean) => void;
}) {
  const [panel, show] = useState<'list' | 'local' | 'import'>('list');
  const [store, setStore] = useState<RecipeStore>({ installed: [], state: {} });
  const library = useLibrary(site?.host);
  const current = site?.host === 'x.com' && selected(library);
  const [draft, setDraft] = useState<Preset | null>(null);
  const [rosterCount, setRosterCount] = useState<number | null>(null);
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

  const usesRoster =
    (panel === 'local' || !!draft) &&
    (draft || current || undefined)?.widgets.some((w) => widgetSource(w) === 'creators');
  useEffect(() => {
    if (!usesRoster) return;
    let live = true;
    const update = () =>
      void loadGallery()
        .then((data) => {
          if (live) setRosterCount(data?.rows?.length ?? 0);
        })
        .catch(() => {
          if (live) setRosterCount(-1);
        });
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && changes[galleryKey]) update();
    };
    update();
    chrome.storage.onChanged.addListener(changed);
    return () => {
      live = false;
      chrome.storage.onChanged.removeListener(changed);
    };
  }, [usesRoster]);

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
      {(paste.trim() || Object.values(inputs).some((value) => value.trim())) && (
        <span hidden data-move-input="" />
      )}
      {!site && <p className="empty">请先打开一个网站。</p>}
      {site && (panel === 'list' || draft) && (
        <AgentPresets
          manage={manage}
          onImport={() => show('import')}
          review={setDraft}
          host={site.host}
          library={library}
          tabId={granted && new URL(site.url).origin === 'https://' + site.host ? site.tabId : undefined}
          draft={draft}
          clear={() => {
            setDraft(null);
            show('list');
          }}
          flash={flash}
        />
      )}

      {!manage && site && !draft && panel === 'list' && (
        <div className="library-links">
          {site.host === 'x.com' && (
            <Button variant="secondary" onClick={() => show('local')}>
              <Users size={16} />
              管理本机内容
              <ChevronRight size={15} />
            </Button>
          )}
          <Button variant="secondary" onClick={() => openHub('market', site.host)}>
            <Store size={16} />
            浏览配方市场
            <ArrowUpRight size={15} />
          </Button>
        </div>
      )}
      {!draft && panel !== 'list' && (
        <div className="library-heading">
          <Button size="sm" variant="secondary" onClick={() => show('list')}>
            <ArrowLeft size={15} />
            返回配方
          </Button>
          <h2>{panel === 'local' ? '本机内容' : '导入配方'}</h2>
        </div>
      )}
      {panel === 'local' && !draft && <GalleryBlacklist />}

      {(panel === 'local' || draft) &&
        active &&
        active.base === 'x' &&
        r &&
        sources.some(
          (source) => source !== 'inspiration' && source !== 'rediscover' && source !== 'pulse',
        ) && (
          <details className="data-tools" open={!draft} key={active.id}>
            <summary>{draft ? active.name + ' · 本机内容' : active.name}</summary>
            {sources.includes('creators') && (
              <>
                <p className="rule-hint">
                  {rosterCount == null
                    ? '正在检查本机名单…'
                    : rosterCount < 0
                      ? '本机名单读取失败'
                      : '本机名单 · ' + rosterCount + ' 位博主'}{' '}
                  · 各配方共用，展示的内容可被 X 读取。
                </p>
                <label>
                  导入博主名单或补充图片（JSON）
                  <input
                    className="roster-file"
                    type="file"
                    accept=".json"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      event.target.value = '';
                      try {
                        if (file.size > 4000000) throw Error();
                        const raw = JSON.parse(await file.text());
                        const existing = await loadGallery();
                        if (raw?.type === 'capx-gallery-images') {
                          if (!existing) return flash('请先导入博主名单', true);
                          const { rows, added } = fillGalleryImages(existing.rows, raw.images);
                          if (!added) return flash('没有匹配的缺失图片');
                          if (
                            !confirm(
                              `补充 ${added} 张头像和封面？保留现有名单和图片，展示的图片可被 X 读取。`,
                            )
                          )
                            return;
                          await chrome.storage.local.set({ [galleryKey]: { rows } });
                          flash(`已补充 ${added} 张图片，刷新 X 后生效`);
                          return;
                        }
                        const rows = normalizeGallery(raw);
                        const hasImages = rows.some((row) => row.avatar || row.cover);
                        if (
                          !hasImages &&
                          raw.some(
                            (row: any) => row?.avatar_url || row?.cover_url || row?.avatar || row?.cover,
                          ) &&
                          !confirm('未找到内嵌图片。外部链接不会加载，画廊将显示首字母和渐变背景。继续导入？')
                        )
                          return;
                        if (
                          existing &&
                          !confirm(
                            '替换所有画廊共用的本机名单（当前 ' +
                              (existing.rows?.length ?? 0) +
                              ' 位，新名单 ' +
                              rows.length +
                              ' 位）？',
                          )
                        )
                          return;
                        await chrome.storage.local.set({ [galleryKey]: { rows } });
                        flash('已导入 ' + rows.length + ' 位博主，刷新 X 后生效');
                      } catch {
                        flash('请检查名单格式、大小（最多 4 MB）和剩余空间');
                      }
                    }}
                  />
                </label>
                <Button size="sm" variant="secondary"
                  disabled={!rosterCount}
                  onClick={async () => {
                    if (!confirm('移除本机导入的博主名单？')) return;
                    await chrome.storage.local.remove(galleryKey);
                    flash('已移除，刷新 X 后生效');
                  }}
                >
                  移除本机名单
                </Button>
              </>
            )}
            {(sources.includes('favorites') || sources.includes('creators')) && (
              <>
                <h3>常看博主</h3>
                <div className="x-add">
                  <Input
                    size="sm"
                    className="x-input"
                    value={inputs[r.id] || ''}
                    placeholder="@用户名 或主页链接"
                    onChange={(e) => setInputs((m) => ({ ...m, [r.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void addFollow(r);
                    }}
                  />
                  <Button size="sm" onClick={() => addFollow(r)}>
                    添加
                  </Button>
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
      {!draft && panel === 'import' && (
        <>
          <section className="import-panel">
            <div className="card-head">
              <h2>配方 JSON</h2>
              <label className="file-link" {...buttonProps({ variant: 'secondary', size: 'sm' })}>
                <Upload size={11} aria-hidden /> 从文件导入
                <input type="file" accept="application/json,.json" className="sr-only" onChange={onFile} />
              </label>
            </div>
            <Textarea
              className="recipe-paste"
              aria-label="配方 JSON"
              value={paste}
              placeholder="或粘贴别人分享的配方 JSON"
              onChange={(e) => setPaste(e.target.value)}
              rows={3}
            />
            <Button className="recipe-import" type="button" disabled={!paste.trim()} onClick={onPasteImport}>
              导入
            </Button>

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
    const refresh = () =>
      blockedCreators()
        .then((items) => setKeys(items.sort()))
        .catch(() => setError(true));
    const listen = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && Object.keys(changes).some((k) => k.startsWith(blockPrefix))) void refresh();
    };
    chrome.storage.onChanged.addListener(listen);
    void refresh();
    return () => chrome.storage.onChanged.removeListener(listen);
  }, []);

  return (
    <details className="data-tools">
      <summary>画廊黑名单 · {keys.length}</summary>
      <p>{error ? '读取或恢复失败，请重新打开插件。' : '仅在本机画廊隐藏，不影响 X 账号。'}</p>
      <div className="x-follow-list">
        {keys.map((key) => (
          <span className="x-follow" key={key}>
            @{key}
            <Button size="sm" variant="secondary"
              aria-label={'恢复 @' + key}
              onClick={() => chrome.storage.local.remove(blockPrefix + key).catch(() => setError(true))}
            >
              恢复
            </Button>
          </span>
        ))}
      </div>
    </details>
  );
}
