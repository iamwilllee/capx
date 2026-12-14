// Source: https://nv-pu-sa.pages.dev/runtime-config.json (2026-12-13).
// Never accept a URL supplied by an imported preset or a page.
const source = 'https://img.boomboom.nyc.mn/data/archive.json';
const key = 'capxGalleryV2';
const ttl = 6 * 3600000;
interface Creator {
  handle: string;
  name: string;
  followers: number;
  avatar?: string;
  cover?: string;
  bio?: string;
  verified?: boolean;
  protected?: boolean;
}
interface Gallery {
  rows: Creator[];
  at: number;
}

export function normalizeGallery(raw: unknown): Creator[] {
  if (!Array.isArray(raw)) throw Error('名单格式错误');
  const people = new Map<string, Creator>();
  for (const row of raw) {
    const handle = row?.screen_name;
    if (typeof handle !== 'string' || !/^\w{1,15}$/.test(handle) || row.is_blocked !== 0 || row.is_suspended !== 0)
      continue;
    const name =
      typeof row.name === 'string'
        ? row.name
            .replace(/[\p{Cc}\p{Cf}]/gu, '')
            .trim()
            .slice(0, 60)
        : '';
    const followers =
      Number.isSafeInteger(row.followers_count) && row.followers_count >= 0 ? row.followers_count : 0;
    const person: Creator = { handle, name: name || handle, followers };
    const avatar = mediaKey(row.avatar_url, 'avatars');
    const cover = mediaKey(row.cover_url, 'covers');
    if (avatar) person.avatar = avatar;
    if (cover) person.cover = cover;
    if (row.protected === true || row.protected === 1) person.protected = true;
    if (row.verified === 1 || row.verified === true) person.verified = true;
    if (typeof row.description === 'string')
      person.bio = row.description
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
        .trim()
        .slice(0, 140);
    people.set(handle.toLowerCase(), person);
  }
  if (!people.size) throw Error('名单为空');
  return [...people.values()].sort((a, b) => b.followers - a.followers);
}

async function refresh() {
  const cached = (await chrome.storage.local.get(key))[key] as Gallery | undefined;
  if (cached && Date.now() - cached.at < ttl) return cached;
  try {
    const response = await fetch(source, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('归档不可用');
    const data = { rows: normalizeGallery(await response.json()), at: Date.now() };
    await chrome.storage.local.set({ [key]: data }).catch(() => {});
    return data;
  } catch {
    return cached ? { ...cached, stale: true } : null;
  }
}
let pending: ReturnType<typeof refresh> | undefined;
export function loadGallery() {
  return (pending ??= refresh().finally(() => {
    pending = undefined;
  }));
}

const imageKey = /^(avatars|covers)\/[a-zA-Z0-9_-]{1,90}\.jpg$/;
function mediaKey(raw: unknown, folder: string) {
  if (typeof raw !== 'string' || !raw.startsWith('/api/media?')) return;
  const value = new URLSearchParams(raw.slice('/api/media?'.length)).get('key');
  if (value?.startsWith(folder + '/') && imageKey.test(value)) return value;
}

// X restricts third-party image origins. Request only archived stills via the worker.
export async function galleryImage(value: unknown) {
  if (typeof value !== 'string' || !imageKey.test(value)) return null;
  const response = await fetch(new URL('/' + value, source), {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || Number(response.headers.get('content-length')) > 2000000) return null;
  const blob = await response.blob();
  if (blob.size > 2000000 || !/^image\/(jpeg|png|webp)$/.test(blob.type)) return null;
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}
