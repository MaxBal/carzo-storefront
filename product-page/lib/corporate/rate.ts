import 'server-only';
import { createHash } from 'node:crypto';

const buckets = new Map<string, { count: number; expires: number }>();
/** First layer only; the proposed database reservation enforces durable quotas. */
export function allowCorporateRequest(ip: string, now = Date.now()): boolean {
  buckets.forEach((value, key) => { if (value.expires <= now) buckets.delete(key); });
  const key = createHash('sha256').update(ip).digest('hex');
  const current = buckets.get(key);
  if (current) { current.count++; return current.count <= 40; }
  if (buckets.size >= 2000) return false;
  buckets.set(key, { count: 1, expires: now + 600_000 }); return true;
}
