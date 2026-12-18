import 'server-only';
import { isIP } from 'node:net';

/** Vercel owns XFF at ingress, including its supported Verified Proxy providers.
 * Never fall back to client-supplied CF/real-IP headers or later proxy hops.
 */
export function readClientIp(headers: Pick<Headers, 'get'>): string | undefined {
  const address = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return address && isIP(address) ? address : undefined;
}
