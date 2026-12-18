export const galleryKey = 'capx:local-roster';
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
export function normalizeGallery(raw: unknown): Creator[] {
  if (!Array.isArray(raw) || raw.length > 5000) throw Error('名单格式错误');
  const people = new Map<string, Creator>();
  for (const row of raw) {
    const handle = row?.screen_name;
    if (
      typeof handle !== 'string' ||
      !/^\w{1,15}$/.test(handle) ||
      (row.is_blocked ?? 0) !== 0 ||
      (row.is_suspended ?? 0) !== 0
    )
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
    const avatar = localImage(row.avatar);
    const cover = localImage(row.cover);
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

function localImage(value: unknown) {
  if (
    typeof value === 'string' &&
    value.length <= 250000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/i.test(value)
  )
    return value;
}

// Only fill missing images. Never create accounts or change roster metadata from a patch.
export function fillGalleryImages(current: Creator[], images: unknown) {
  const byHandle = new Map(normalizeGallery(images).map((row) => [row.handle.toLowerCase(), row]));
  let added = 0;
  const rows = current.map((row) => {
    const source = byHandle.get(row.handle.toLowerCase());
    if (!source) return row;
    const next = { ...row };
    for (const key of ['avatar', 'cover'] as const) {
      if (!row[key] && source[key]) {
        next[key] = source[key];
        added++;
      }
    }
    return next;
  });
  return { rows, added };
}

export async function loadGallery() {
  const stored = (await chrome.storage.local.get(galleryKey))[galleryKey];
  if (stored == null) return null;
  if (typeof stored !== 'object' || !('rows' in stored) || !Array.isArray(stored.rows))
    throw Error('本机名单格式异常');
  return { rows: stored.rows as Creator[] };
}
