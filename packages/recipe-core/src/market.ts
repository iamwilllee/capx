import { parsePreset, type Preset } from './preset.ts';

export type MarketItem = { preset: Preset; description: string; color: string; host: string };
export function marketItem(raw: unknown, description: unknown, color: unknown): MarketItem {
  const preset = parsePreset(raw);
  if (preset.widgets.some(w => 'source' in w && w.source === 'creators'))
    throw Error('私人博主名单仅支持本机导入，不能上架市场');
  if (preset.id === 'submit' || preset.id === 'index') throw Error('配方 ID 与市场路径冲突');
  if (typeof description !== 'string' || !description.trim() || description.length > 180)
    throw Error('配方介绍应为 1–180 字符');
  if (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)) throw Error('颜色无效');
  if (new TextEncoder().encode(JSON.stringify(preset, null, 2)).length > 100000) throw Error('配方文件过大');
  return { preset, description, color, host: preset.hosts[0]! };
}

export function newer(version: string, previous: string) {
  const before = previous.split('.').map(Number);
  for (const [i, value] of version.split('.').map(Number).entries()) {
    if (value !== before[i]) return value > before[i]!;
  }
  return false;
}

export function readMarket(raw: unknown): MarketItem[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 1000) throw Error('市场目录格式无效');
  const ids = new Set<string>();
  return raw.map((row) => {
    const item = marketItem(row.preset, row.description, row.color);
    if (ids.has(item.preset.id)) throw Error('重复配方 ID: ' + item.preset.id);
    ids.add(item.preset.id);
    return item;
  });
}
