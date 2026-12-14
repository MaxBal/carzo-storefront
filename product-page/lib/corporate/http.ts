import 'server-only';
import { isIP } from 'node:net';
import { CORPORATE_UNAVAILABLE } from './service';
import { getCorporateService } from './runtime';
import { allowCorporateRequest } from './rate';

export function corporateJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export function corporateSameOrigin(request: Request): boolean {
  try {
    const raw = request.headers.get('origin');
    if (!raw) return false;
    const origin = new URL(raw);
    // Next can construct request.url with its internal hostname (e.g. localhost).
    // Host is the browser-facing target; do not trust arbitrary forwarded hosts.
    const host = request.headers.get('host') ?? new URL(request.url).host;
    return ['http:', 'https:'].includes(origin.protocol) && origin.origin === raw && origin.host === host.toLowerCase();
  } catch { return false; }
}
async function readJson(request: Request): Promise<unknown> {
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) throw new Error('INVALID_BODY');
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const { value, done } = await reader.read(); if (done) break;
    length += value.length;
    if (length > 16_384) { await reader.cancel(); throw new Error('INVALID_BODY'); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function handleCorporateRequest(request: Request, action: 'prepare' | 'submit'): Promise<Response> {
  if (!corporateSameOrigin(request)) return corporateJson({ ok: false, message: 'Не вдалося перевірити джерело запиту.' }, 403);
  const rawIp = (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip = isIP(rawIp) ? rawIp : 'unknown';
  if (!allowCorporateRequest(ip)) return corporateJson({ ok: false, message: 'Забагато спроб. Спробуйте пізніше.' }, 429);
  let body: unknown;
  try { body = await readJson(request); } catch { return corporateJson({ ok: false, message: 'Перевірте дані заявки.' }, 400); }
  try {
    const service = await getCorporateService();
    const result = action === 'prepare' ? await service.prepare(body, ip) : await service.submit(body);
    return corporateJson(result, result.ok ? 200 : 422);
  } catch {
    // Never log request bodies, raw provider errors, URLs, tokens or contacts.
    return corporateJson({ ok: false, message: CORPORATE_UNAVAILABLE }, 503);
  }
}
