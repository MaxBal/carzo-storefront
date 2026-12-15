import { corporateWorkerAuthorized } from '@/lib/corporate/worker';
import { getCorporateService } from '@/lib/corporate/runtime';
import { corporateJson } from '@/lib/corporate/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!corporateWorkerAuthorized(request)) return new Response(null, { status: 401 });
  try { const service = await getCorporateService(); return corporateJson({ processed: await service.deliverNext() }); }
  catch { return corporateJson({ ok: false }, 503); }
}
