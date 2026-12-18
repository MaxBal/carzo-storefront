import { isIP } from 'node:net';
import { readClientIp } from '@/lib/network/client-ip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Network verification only: no IP disclosure, persistence or analytics events. */
export function GET(request: Request) {
  const address = readClientIp(request.headers);
  return Response.json({ ipVersion: address ? isIP(address) : null }, { headers: {
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  } });
}
