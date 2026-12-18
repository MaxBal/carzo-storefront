import { corporateWorkerAuthorized } from '@/lib/corporate/worker';
import { corporateJson } from '@/lib/corporate/http';
import { getWholesaleService } from '@/lib/wholesale/runtime';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!corporateWorkerAuthorized(request)) return new Response(null, { status: 401 });
  try { const service = await getWholesaleService(); return corporateJson({ processed: await service.deliverNext() }); }
  catch { return corporateJson({ ok: false }, 503); }
}
