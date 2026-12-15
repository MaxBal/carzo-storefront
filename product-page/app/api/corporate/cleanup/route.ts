import { cleanupCorporateRequests } from '@/lib/corporate/runtime';
import { corporateWorkerAuthorized } from '@/lib/corporate/worker';
import { corporateJson } from '@/lib/corporate/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!corporateWorkerAuthorized(request)) return new Response(null, { status: 401 });
  try { const result = await cleanupCorporateRequests(); return corporateJson(result, result.failed ? 503 : 200); }
  catch { return corporateJson({ ok: false }, 503); }
}
