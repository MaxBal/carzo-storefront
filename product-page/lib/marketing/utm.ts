/** Only campaign labels, never a full landing URL, referrer or click identifier. */
export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
export const AD_EXTRA_KEYS = ['utm_id', 'ad_id', 'placement'] as const;
export const ATTRIBUTION_KEYS = [...UTM_KEYS, ...AD_EXTRA_KEYS] as const;
export type MarketingUtm = Partial<Record<typeof ATTRIBUTION_KEYS[number], string>>;
export const UTM_COOKIE = 'carzo_utm_v1';
export const UTM_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const MAX_COOKIE_LENGTH = 3500;

export function normalizeUtm(input: unknown): MarketingUtm | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const result: MarketingUtm = {};
  for (const key of ATTRIBUTION_KEYS) {
    const raw = (input as Record<string, unknown>)[key];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    // Unexpanded ad macros and malformed values are not attribution evidence.
    if (!value || value.length > 255 || /[\u0000-\u001f\u007f-\u009f<>{}]/u.test(value)) continue;
    try { encodeURIComponent(value); } catch { continue; } // Reject unpaired Unicode surrogates.
    result[key] = value;
  }
  return Object.keys(result).length ? result : null;
}

export function utmFromSearch(search: string): MarketingUtm | null {
  const params = new URLSearchParams(search);
  return normalizeUtm(Object.fromEntries(ATTRIBUTION_KEYS.map(key => [key, params.getAll(key).length === 1 ? params.get(key) : null])));
}

export function encodeUtmCookie(utm: MarketingUtm, now = Date.now()): string | null {
  const normalized = normalizeUtm(utm);
  if (!normalized) return null;
  const encoded = encodeURIComponent(JSON.stringify({ v: 1, capturedAt: now, utm: normalized }));
  return encoded.length <= MAX_COOKIE_LENGTH ? encoded : null;
}

export function readUtmCookie(cookieHeader: string, now = Date.now()): MarketingUtm | null {
  const raw = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(`${UTM_COOKIE}=`))?.slice(UTM_COOKIE.length + 1);
  if (!raw || raw.length > MAX_COOKIE_LENGTH) return null;
  try {
    const value = JSON.parse(decodeURIComponent(raw));
    if (value?.v !== 1 || !Number.isSafeInteger(value.capturedAt) || value.capturedAt > now + 5 * 60 * 1000
      || now - value.capturedAt >= UTM_MAX_AGE_SECONDS * 1000) return null;
    return normalizeUtm(value.utm);
  } catch { return null; }
}
