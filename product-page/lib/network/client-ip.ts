import 'server-only';
import { BlockList, isIP } from 'node:net';

// Cloudflare's published reverse-proxy ranges, verified 2026-12-18.
// https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6
const cloudflare = new BlockList();
for (const subnet of [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
  '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
  '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
]) {
  const [address, prefix] = subnet.split('/');
  cloudflare.addSubnet(address, Number(prefix), isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

function validIp(value: string | null | undefined): string | undefined {
  const address = value?.trim();
  return address && !address.includes('%') && isIP(address) ? address : undefined;
}

function isCloudflare(address: string | undefined): boolean {
  return !!address && cloudflare.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

/** Only Vercel's platform-owned peer header can establish trust in Cloudflare.
 * CF headers alone, later XFF hops and arbitrary hosts never establish trust.
 */
export function readClientIp(headers: Pick<Headers, 'get'>, onVercel = process.env.VERCEL === '1'): string | undefined {
  const forwarded = validIp(headers.get('x-forwarded-for')?.split(',')[0]);
  if (!onVercel) return forwarded;
  const peer = validIp(headers.get('x-vercel-forwarded-for'));
  if (isCloudflare(peer)) {
    const original = validIp(headers.get('cf-connecting-ip'));
    // Pseudo IPv4 must remain Off; never send its artificial Class E addresses.
    if (original && isIP(original) === 4 && Number(original.split('.')[0]) >= 240) return undefined;
    return original; // Missing/invalid original IP must not become the proxy's IP.
  }
  return isCloudflare(forwarded) ? undefined : forwarded;
}
