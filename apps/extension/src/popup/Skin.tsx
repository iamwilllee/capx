import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Palette, ImagePlus, X as XIcon } from 'lucide-react';
import { Row, Toggle, Segmented } from './ui';
import {
  type Recipe, type RecipeStore, type Theme,
  RECIPES_KEY, loadStore, recipesForHost, localRecipeId, stateOf, updateLocalSkin, skinImageKey,
} from '../lib/recipe';

interface Site { host: string; tabId: number }

/** 预设：只给颜色与透明度；「玻璃」适合配背景图 */
const PRESETS: { id: string; name: string; theme: Partial<Theme> }[] = [
  { id: 'deep', name: '深海', theme: { bg: '#0b1220', surface: '#121b2f', text: '#e6edf7', muted: '#8a9ab5', border: '#22304d', accent: '#5b9dff', surfaceAlpha: 1, blur: 0 } },
  { id: 'forest', name: '墨绿', theme: { bg: '#0e1a16', surface: '#13231e', text: '#dde8e2', muted: '#86a095', border: '#1f352d', accent: '#3fbf8a', surfaceAlpha: 1, blur: 0 } },
  { id: 'paper', name: '暖纸', theme: { bg: '#efe6d2', surface: '#f8f2e4', text: '#3a2f23', muted: '#7d6c57', border: '#e0d2b6', accent: '#b35c1e', surfaceAlpha: 1, blur: 0 } },
  { id: 'mist', name: '雾白', theme: { bg: '#eef1f5', surface: '#ffffff', text: '#1d2330', muted: '#66707f', border: '#dfe4ea', accent: '#3b6cf6', surfaceAlpha: 1, blur: 0 } },
  { id: 'glass', name: '玻璃', theme: { bg: '#101418', surface: '#0d1117', text: '#f0f3f6', muted: '#a3adb8', border: '#2a323c', accent: '#58a6ff', surfaceAlpha: 0.72, blur: 18 } },
];

const FONTS: { value: string; label: string }[] = [
  { value: '', label: '站点默认' },
  { value: 'system-ui, -apple-system, "Segoe UI", sans-serif', label: '系统无衬线' },
  { value: '"PingFang SC", "Microsoft YaHei", sans-serif', label: '苹方 / 雅黑' },
  { value: '"Songti SC", "Noto Serif SC", "SimSun", serif', label: '宋体' },
  { value: '"Kaiti SC", "STKaiti", "KaiTi", serif', label: '楷体' },
  { value: 'Georgia, "Times New Roman", serif', label: '衬线 Georgia' },
  { value: '"SF Mono", Menlo, Consolas, monospace', label: '等宽' },
];

const COLOR_FIELDS: { key: 'bg' | 'surface' | 'text' | 'muted' | 'border' | 'accent'; label: string }[] = [
  { key: 'bg', label: '背景' },
  { key: 'surface', label: '卡片' },
  { key: 'text', label: '正文' },
  { key: 'muted', label: '次要' },
  { key: 'border', label: '边框' },
  { key: 'accent', label: '主题色' },
];

/** 压缩背景图：长边不超过 2400px，转 JPEG。背景图只存在本机 */
async function compressImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let q = 0.85;
  let url = canvas.toDataURL('image/jpeg', q);
  while (url.length > 3_000_000 && q > 0.4) { q -= 0.15; url = canvas.toDataURL('image/jpeg', q); }
  return url;
}

/** 「本站改造」页签里的换肤区块。设置存进本站本机配方的 theme / css */
export function Skin({ site, flash, layout }: { layout: boolean; site: Site; flash: (msg: string, warn?: boolean) => void }) {
  const [store, setStore] = useState<RecipeStore>({ installed: [], state: {} });
  const [image, setImage] = useState('');
  const [cssDraft, setCssDraft] = useState<string | null>(null);
  const timer = useRef<number>(0);
  const localId = localRecipeId(site.host);
  const imgKey = skinImageKey(localId);

  const refresh = useCallback(() => {
    void loadStore().then(setStore);
    void browser.storage.local.get(imgKey).then((r) => setImage(typeof r[imgKey] === 'string' ? (r[imgKey] as string) : ''));
  }, [imgKey]);

  useEffect(() => {
    refresh();
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && (changes[RECIPES_KEY] || changes[imgKey])) refresh();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [refresh, imgKey]);

  const recipes = recipesForHost(store, site.host);
  const local = recipes.find((r) => r.id === localId);
  const skinRecipe: Recipe | undefined = recipes.find((r) => r.skin && stateOf(store, r.id).enabled);
  const skin = skinRecipe?.skin;
  const theme: Theme = { enabled: false, ...(local?.theme || {}) };

  // 改动先更新界面，再节流写入存储（拖动滑块、取色时不会频繁整块重写）
  const save = (patch: Partial<Theme>, immediate = false) => {
    setStore((s) => {
      const next = structuredClone(s);
      let l = next.installed.find((r) => r.id === localId);
      if (!l) { l = { schema: 1, id: localId, name: `${site.host} · 我的改造`, hosts: [site.host], hide: [] }; next.installed.push(l); }
      l.theme = { enabled: false, ...(l.theme || {}), ...patch };
      return next;
    });
    window.clearTimeout(timer.current);
    const run = () => void updateLocalSkin(site.host, { theme: patch });
    if (immediate) run(); else timer.current = window.setTimeout(run, 200);
  };

  const applyPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    save({ ...p.theme, preset: id, recolor: true }, true);
  };

  const onImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { flash('请选择图片文件', true); return; }
    try {
      const url = await compressImage(file);
      await browser.storage.local.set({ [imgKey]: url });
      // 背景图通常需要半透明卡片才看得见
      save({ image: true, ...(theme.surfaceAlpha == null || theme.surfaceAlpha >= 1 ? { surfaceAlpha: 0.75, blur: 16 } : {}) }, true);
      flash(`背景图已设置（${Math.round(url.length / 1024)} KB，只存在本机）`);
    } catch {
      flash('图片读取失败', true);
    }
  };

  const removeImage = async () => {
    await browser.storage.local.remove(imgKey);
    save({ image: false }, true);
  };

  const applyCss = async () => {
    if (cssDraft === null) return;
    await updateLocalSkin(site.host, { css: cssDraft });
    setCssDraft(null);
    flash('自定义 CSS 已应用（只在本机生效，不会随配方导出）');
  };

  const mode = theme.mode ?? '';

  if (layout) return <section className="card">
    <h2 className="card-title">阅读布局</h2>
    {!skin?.content ? <p>本站暂无专属布局，可在美化中调整字体。</p> : <>
      <Row label="自定义内容宽度" hint="与美化共用换肤开关">
        <Toggle checked={theme.enabled && typeof theme.width==='number'} label="自定义内容宽度"
          onChange={on=>save(on ? {enabled:true,width:theme.width??800} : {width:undefined},true)}/>
      </Row>
      {theme.enabled && typeof theme.width==='number' && <Row label={theme.width+' px'} stacked>
        <input className="skin-range" type="range" min={480} max={1200} step={20} value={theme.width}
          onChange={e=>save({width:+e.target.value})} aria-label="内容宽度"/>
      </Row>}
    </>}
  </section>;
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Palette size={13} aria-hidden /> 换肤</h2>
        <Toggle checked={theme.enabled} onChange={(v) => save({ enabled: v }, true)} label="启用换肤" />
      </div>
      {!theme.enabled ? (
        <p className="rule-hint">
          {skin ? '换背景、配色、字体、内容宽度，还可以写自定义 CSS。随时关掉，页面完全还原。' : '本站没有换肤知识，只能换字体、背景图和写自定义 CSS；配色替换需要配方支持。'}
        </p>
      ) : (
        <>
          {skin?.probes && (
            <div className="skin-presets" role="group" aria-label="预设">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" className={'skin-chip' + (theme.preset === p.id ? ' on' : '')} onClick={() => applyPreset(p.id)}>
                  <span className="skin-dot" style={{ background: `linear-gradient(135deg, ${p.theme.bg} 50%, ${p.theme.accent} 50%)` }} />
                  {p.name}
                </button>
              ))}
            </div>
          )}

          {skin?.nativeMode && (
            <Row label="站点原生明暗" hint="切换后页面会刷新一次">
              <Segmented
                value={mode as '' | 'light' | 'dim' | 'dark'}
                label="站点原生明暗"
                options={[
                  { value: '', label: '不改' },
                  ...(skin.nativeMode.options.light ? [{ value: 'light' as const, label: '浅' }] : []),
                  ...(skin.nativeMode.options.dim ? [{ value: 'dim' as const, label: '暗' }] : []),
                  ...(skin.nativeMode.options.dark ? [{ value: 'dark' as const, label: '黑' }] : []),
                ]}
                onChange={(v) => save({ mode: v || undefined }, true)}
              />
            </Row>
          )}

          {skin?.probes && (
            <Row label="替换颜色" hint="关掉时只改字体、宽度和背景图">
              <Toggle checked={theme.recolor !== false} onChange={(v) => save({ recolor: v }, true)} label="替换颜色" />
            </Row>
          )}

          {skin?.probes && theme.recolor !== false && (
            <div className="skin-colors">
              {COLOR_FIELDS.map((f) => (
                <label key={f.key} className="skin-color">
                  <input
                    type="color"
                    value={theme[f.key] || '#888888'}
                    onChange={(e) => save({ [f.key]: e.target.value, preset: 'custom' })}
                    aria-label={f.label}
                  />
                  <span>{f.label}</span>
                  {theme[f.key] && (
                    <button type="button" className="skin-clear" aria-label={`${f.label}用站点原色`} title="用站点原色" onClick={() => save({ [f.key]: undefined, preset: 'custom' }, true)}>
                      <XIcon size={9} aria-hidden />
                    </button>
                  )}
                </label>
              ))}
            </div>
          )}

          <Row label="背景图" hint={image ? '只存在本机，不随配方导出' : '上传一张本地图片'}>
            <span className="skin-image">
              {image && <img src={image} alt="" />}
              <label className="link file-link">
                <ImagePlus size={11} aria-hidden /> {image ? '更换' : '上传'}
                <input type="file" accept="image/*" hidden onChange={onImage} />
              </label>
              {image && <button className="link" type="button" onClick={removeImage}>移除</button>}
            </span>
          </Row>

          <Row label={`卡片不透明度 ${Math.round((theme.surfaceAlpha ?? 1) * 100)}%`} hint="低于 100% 才能透出背景" stacked>
            <input className="skin-range" type="range" min={20} max={100} value={Math.round((theme.surfaceAlpha ?? 1) * 100)}
              onChange={(e) => save({ surfaceAlpha: +e.target.value / 100, preset: 'custom' })} aria-label="卡片不透明度" />
          </Row>
          {(theme.surfaceAlpha ?? 1) < 1 && (
            <Row label={`毛玻璃 ${theme.blur ?? 0}px`} stacked>
              <input className="skin-range" type="range" min={0} max={40} value={theme.blur ?? 0}
                onChange={(e) => save({ blur: +e.target.value, preset: 'custom' })} aria-label="毛玻璃" />
            </Row>
          )}

          <Row label="字体" hint="只用本机已安装的字体，不下载任何字体">
            <select className="text-input skin-select" value={theme.font || ''} onChange={(e) => save({ font: e.target.value || undefined }, true)} aria-label="字体">
              {FONTS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
            </select>
          </Row>

          <details className="skin-advanced">
            <summary>自定义 CSS（仅本机）</summary>
            <textarea
              className="text-input recipe-paste"
              rows={5}
              spellCheck={false}
              placeholder={'/* 例如 */\n[data-testid="primaryColumn"] { border-radius: 16px; }'}
              value={cssDraft ?? local?.css ?? ''}
              onChange={(e) => setCssDraft(e.target.value)}
            />
            <button className="ai-btn x-add-btn recipe-import" type="button" disabled={cssDraft === null} onClick={applyCss}>应用</button>
            <p className="rule-hint">只在你的浏览器生效。导出、提交配方时会自动去掉（CSS 能借 url() 把页面内容发到外部）。</p>
          </details>
        </>
      )}
    </section>
  );
}
