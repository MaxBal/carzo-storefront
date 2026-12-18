import 'server-only';
import { isIP } from 'node:net';
import { corporateJson, corporateSameOrigin } from '@/lib/corporate/http';
import { allowCorporateRequest } from '@/lib/corporate/rate';
import { getWholesaleService } from './runtime';
import { WHOLESALE_UNAVAILABLE } from './service';

export async function handleWholesaleRequest(request: Request): Promise<Response> {
  if (!corporateSameOrigin(request)) return corporateJson({ ok: false, message: 'Не вдалося перевірити джерело запиту.' }, 403);
  const rawIp = (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip = isIP(rawIp) ? rawIp : 'unknown';
  if (!allowCorporateRequest(`wholesale:${ip}`)) return corporateJson({ ok: false, message: 'Забагато спроб. Спробуйте пізніше.' }, 429);
  let body: unknown;
  try {
    if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) throw new Error('INVALID_BODY');
    const reader = request.body.getReader(), chunks: Uint8Array[] = []; let length = 0;
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      length += value.length;
      if (length > 16_384) { await reader.cancel(); throw new Error('INVALID_BODY'); }
      chunks.push(value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { return corporateJson({ ok: false, message: 'Перевірте дані заявки.' }, 400); }
  try {
    const service = await getWholesaleService();
    const result = await service.submit(body, ip);
    return corporateJson(result, result.ok ? 200 : 422);
  } catch { return corporateJson({ ok: false, message: WHOLESALE_UNAVAILABLE }, 503); }
}
