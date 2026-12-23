import 'server-only';
import { cookieValue, META_CONSENT_COOKIE } from '@/lib/meta/context';
import { getMetaPublicConfig, metaHostAllowed } from '@/lib/meta/config';
import { isMetaTrackingEnabled } from '@/lib/meta/preference';
import { readUtmCookie, type MarketingUtm } from './utm';

/** Honor the same marketing preference, host and browser privacy signals as Meta. */
export function readMarketingUtm(headers: Pick<Headers, 'get'>): MarketingUtm | null {
  const config = getMetaPublicConfig();
  if (!config || headers.get('sec-gpc') === '1' || headers.get('dnt') === '1'
    || !isMetaTrackingEnabled(cookieValue(headers, META_CONSENT_COOKIE))) return null;
  const origin = headers.get('origin'), referer = headers.get('referer');
  if (!origin || !referer || !metaHostAllowed(origin, config) || !metaHostAllowed(referer, config)
    || new URL(origin).origin !== new URL(referer).origin) return null;
  return readUtmCookie(headers.get('cookie') ?? '');
}
