import { validHost, parsePreset, type Preset } from '@capx/recipe-core';

export function libraryKey(host: string) {
  if (!validHost(host)) throw Error('无效站点');
  return 'capxPresetsV3:' + host;
}
export function parseForHost(raw: unknown, host: string) {
  const preset = parsePreset(raw);
  if (preset.hosts[0] !== host) throw Error('此配方仅适用于 ' + preset.hosts[0]);
  return preset;
}
export const PREVIEW_PORT = 'capx:preview';
type Snapshot = { items: Preset[]; active: string | null };
export type Revision = { preset: Preset; at: number };
export type Library = Snapshot & { revisions?: Revision[]; history?: Snapshot[]; future?: Snapshot[] };
export const emptyLibrary: Library = { items: [], active: null };

export function selected(library: Library) {
  return library.items.find((item) => item.id === library.active);
}

export async function readLibrary(host: string): Promise<Library> {
  const key = libraryKey(host);
  const data = await chrome.storage.local.get(key);
  const library = (data[key] as Library | undefined) ?? emptyLibrary;
  // Pre-component local builds stored X Pulse with an empty widget list.
  if (host === 'x.com') {
    for (const item of library.items) {
      if (item.id === 'x-pulse' && item.version === '1.0.0' && item.widgets?.length === 0)
        item.widgets = [{type: 'pulse', position: 'right'}];
    }
  }
  return library;
}

export type Change = { install: Preset } | { remove: string } | { activate: string | null } | 'undo' | 'redo';

// Keep per-recipe revisions outside the ten site undo snapshots.
export function samePreset(a: Preset, b: Preset) {
  const ordered = (_: string, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v;
  return JSON.stringify(a, ordered) === JSON.stringify(b, ordered);
}

// The old X-only storage key also held schema 3 presets. Never write to it.
export async function readLegacyXPresets() {
  const data = await chrome.storage.local.get(['capxPresetsV2', 'capxPresetsV2:draft']);
  const old = data.capxPresetsV2 as (Library & { previous?: Snapshot }) | undefined;
  const draft = data['capxPresetsV2:draft'] as Revision | undefined;
  const found: { preset: Preset; source: string }[] = [];
  function add(raw: unknown, source: string) {
    let preset: Preset;
    try {
      preset = parseForHost(raw, 'x.com');
    } catch {
      return; // One incompatible entry must not block recovery of the others.
    }
    if (!found.some(item => item.preset.id === preset.id && samePreset(item.preset, preset)))
      found.push({ preset, source });
  }
  if (Array.isArray(old?.items)) {
    for (const item of old.items) add(item, item?.id === old.active ? '上次启用' : '旧配方');
  }
  if (draft) add(draft.preset, '旧草稿');
  if (Array.isArray(old?.revisions))
    for (const revision of old.revisions) add(revision?.preset, '旧版本');
  for (const snapshot of [old?.previous, ...(Array.isArray(old?.history) ? old.history : [])]) {
    if (Array.isArray(snapshot?.items)) for (const item of snapshot.items) add(item, '旧历史');
  }
  return found;
}

export function changeLibrary(current: Library, action: Change): Library {
  const next = transition(current, action);
  if (next === current) return current;
  let revisions = current.revisions ?? [];
  for (const old of current.items) {
    const replacement = next.items.find(p => p.id === old.id);
    if (!replacement || old === replacement || samePreset(old, replacement)) continue;
    const prior = revisions.filter(r => r.preset.id === old.id);
    revisions = [
      { preset: old, at: Date.now() },
      ...prior.filter(r => !samePreset(r.preset, old) && !samePreset(r.preset, replacement)).slice(0, 9),
      ...revisions.filter(r => r.preset.id !== old.id),
    ];
  }
  // Release history once removal is no longer undoable.
  const retained = [next, ...(next.history ?? []), ...(next.future ?? [])].flatMap(s => s?.items.map(p => p.id) ?? []);
  return { ...next, revisions: revisions.filter(r => retained.includes(r.preset.id)) };
}

function transition(current: Library, action: Change): Library {
  const previous = { items: current.items, active: current.active };
  const older = current.history ?? [];
  if (action === 'undo') {
    if (!older[0]) return current;
    return { ...older[0], history: older.slice(1), future: [previous,...(current.future??[])].slice(0,10) };
  }
  if (action==='redo') {
    const [restored,...future]=current.future??[];
    if (!restored) return current;
    return {...restored, history:[previous,...older].slice(0,10),future};
  }
  const history = [previous, ...older].slice(0, 10);
  if ('install' in action) {
    const preset = parsePreset(action.install);
    return {
      items: [preset, ...current.items.filter((p) => p.id !== preset.id)],
      active: preset.id,
      history,
    };
  }
  if ('remove' in action)
    return {
      items: current.items.filter((p) => p.id !== action.remove),
      active: current.active === action.remove ? null : current.active,
      history,
    };
  if (action.activate !== null && !current.items.some((p) => p.id === action.activate))
    throw Error('预设已被移除');
  return { items: current.items, active: action.activate, history };
}

export function draftKey(host: string) {
  return libraryKey(host) + ':draft';
}

export async function readDraft(host: string): Promise<Revision | null> {
  const key = draftKey(host);
  const saved = (await chrome.storage.local.get(key))[key] as Revision | null;
  return saved ? { preset: parseForHost(saved.preset, host), at: saved.at } : null;
}

export function saveDraft(host: string, preset: Preset) {
  return navigator.locks.request(libraryKey(host), async () => {
    const draft = { preset: parseForHost(preset, host), at: Date.now() };
    await chrome.storage.local.set({ [draftKey(host)]: draft });
  });
}

export function discardDraft(host: string, expected: Revision) {
  return navigator.locks.request(libraryKey(host), async () => {
    const draft = await readDraft(host);
    if (draft && draft.at === expected.at && samePreset(draft.preset, expected.preset))
      await chrome.storage.local.remove(draftKey(host));
  });
}

export function changePreset(action: Change, host: string) {
  return navigator.locks.request(libraryKey(host), async () => {
    const install = typeof action !== 'string' && 'install' in action ? parseForHost(action.install, host) : null;
    const next = changeLibrary(await readLibrary(host), action);
    const updates: Record<string, unknown> = { [libraryKey(host)]: next };
    const draft = install && await readDraft(host);
    if (draft && samePreset(draft.preset, install)) updates[draftKey(host)] = null;
    await chrome.storage.local.set(updates);
  });
}
