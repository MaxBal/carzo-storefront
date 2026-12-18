import { corporateWorkerAuthorized } from '@/lib/corporate/worker';
import { corporateJson } from '@/lib/corporate/http';
import { cleanupWholesaleRequests } from '@/lib/wholesale/runtime';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!corporateWorkerAuthorized(request)) return new Response(null, { status: 401 });
  try { return corporateJson({ cleaned: await cleanupWholesaleRequests() }); }
  catch { return corporateJson({ ok: false }, 503); }
}
