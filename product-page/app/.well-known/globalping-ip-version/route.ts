// Public measurement services permit .well-known checks without account credentials.
// Reuse the exact CAPI-source diagnostic; no visitor IPs or events are recorded.
export { GET } from '@/app/api/network/ip-version/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
