import 'server-only';
import { timingSafeEqual } from 'node:crypto';
export function corporateWorkerAuthorized(request: Request): boolean {
  const secret = process.env.CORPORATE_DELIVERY_SECRET ?? '';
  const actual = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return secret.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected);
}
