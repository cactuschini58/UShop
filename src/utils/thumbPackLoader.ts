export interface ThumbPackRef {
  pack: number;
  offset: number;
  length: number;
}

const TP_REGEX = /^tp:(\d+):(\d+):(\d+)$/;

const packBufferPromises = new Map<number, Promise<ArrayBuffer>>();
const blobUrlCache = new Map<string, string>();

export function parseThumbPackRef(src?: string | null): ThumbPackRef | null {
  if (!src) return null;
  const match = TP_REGEX.exec(src.trim());
  if (!match) return null;
  const pack = Number(match[1]);
  const offset = Number(match[2]);
  const length = Number(match[3]);
  if (
    !Number.isInteger(pack) ||
    !Number.isInteger(offset) ||
    !Number.isInteger(length) ||
    pack < 0 ||
    offset < 0 ||
    length <= 0
  ) {
    return null;
  }
  return { pack, offset, length };
}

export function isThumbPackRef(src?: string | null): boolean {
  return parseThumbPackRef(src) !== null;
}

export function getCachedThumbUrl(src?: string | null): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  if (!isThumbPackRef(trimmed)) return trimmed;
  return blobUrlCache.get(trimmed) ?? null;
}

function getPackUrl(pack: number): string {
  const base =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}thumb-packs/p${pack}.bin`;
}

function loadPackBuffer(pack: number): Promise<ArrayBuffer> {
  const existing = packBufferPromises.get(pack);
  if (existing) return existing;

  const promise = fetch(getPackUrl(pack))
    .then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to fetch thumb pack p${pack}.bin (${res.status})`);
      }
      return res.arrayBuffer();
    })
    .catch((err) => {
      // Evict failed promise so a later retry can succeed
      packBufferPromises.delete(pack);
      throw err;
    });

  packBufferPromises.set(pack, promise);
  return promise;
}

export async function resolveThumbPackUrl(src?: string | null): Promise<string> {
  if (!src) return '';
  const trimmed = src.trim();
  const parsed = parseThumbPackRef(trimmed);
  if (!parsed) return trimmed;

  const cached = blobUrlCache.get(trimmed);
  if (cached) return cached;

  const buffer = await loadPackBuffer(parsed.pack);
  const end = parsed.offset + parsed.length;
  if (end > buffer.byteLength) {
    throw new Error(`Thumb pack slice out of bounds: ${trimmed}`);
  }

  const slice = buffer.slice(parsed.offset, end);
  const blob = new Blob([slice], { type: 'image/webp' });
  const objectUrl = URL.createObjectURL(blob);
  blobUrlCache.set(trimmed, objectUrl);
  return objectUrl;
}
