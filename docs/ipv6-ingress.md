# IPv6 ingress for carzo.com.ua

Status: application verification is prepared; public IPv6 is enabled only after the Cloudflare zone changes below. No arbitrary AAAA target, artificial IP or browser IP lookup is used.

## Why Cloudflare

Cloudflare accepts IPv6 on proxied records and connects to the existing Vercel origin over IPv4. An external IPv6 probe confirmed that, in this deployment, application `x-forwarded-for` still contained an IPv4 proxy address. Automatic provider recognition alone did not preserve the address in that application header.

The server accepts `CF-Connecting-IP` only when running on Vercel and Vercel's platform-owned `x-vercel-forwarded-for` identifies a peer in Cloudflare's official reverse-proxy CIDRs. On other hosts or direct non-Cloudflare requests, CF headers cannot establish trust; the original Vercel XFF behavior applies. Missing/invalid original addresses behind a recognized Cloudflare peer are omitted instead of substituting the proxy. Artificial Pseudo IPv4 addresses are rejected. Native IPv4 and IPv6 are kept unchanged. No IP is logged by this reader.

The allowlist in `lib/network/client-ip.ts` was checked against https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6 on 2026-12-18. Review it when Cloudflare publishes range changes. This trust model depends on Vercel owning its peer header; do not set `VERCEL=1` on an arbitrary untrusted/self-hosted ingress.

Checkout, customer-discount, Nova Poshta autocomplete and B2B intake use the same reader for existing per-IP limits/hashes so visitors are not grouped under a shared Cloudflare proxy address. Thresholds, consent, pricing and order/submission logic are unchanged.

## Configure the existing Cloudflare zone

Record existing values before changing settings. Preserve all DNS targets and unrelated DNS, mail, R2/media and verification records.

1. **SSL/TLS → Overview:** use **Full (strict)**. The existing Vercel origin must have a valid certificate for `carzo.com.ua` and `www.carzo.com.ua` before proxying.
2. **Network:** IPv6 Compatibility must be **On**; **Pseudo IPv4** must be **Off** so native IPv6 is retained. Do not enable **Overwrite Headers**. Ensure the **Remove visitor IP headers** managed transform is disabled for this traffic.
3. **Caching → Cache Rules:** bypass Cloudflare cache for `(http.host in {"carzo.com.ua" "www.carzo.com.ua"})` initially. Do not alter media.carzo.com.ua caching. Vercel's own CDN remains in use. Never use Cache Everything for checkout, API or personalized pages.
4. **DNS → Records:** set the existing A/ALIAS/CNAME records for the apex (`@` / `carzo.com.ua`) and `www` to **Proxied** (orange cloud). Keep their current values exactly as shown in the zone. Do not add a guessed AAAA address; Cloudflare publishes its IPv6 addresses automatically.
5. Preserve the HTTP Host and TLS hostname at the origin. Do not create Origin Rules that replace them with another domain. Confirm existing redirects/WAF/Workers do not change visitor IPs or block application/server calls.
6. Certificate renewal and platform validation paths must reach Vercel without cache or added redirects: `http://<domain>/.well-known/acme-challenge/*` and `https://<domain>/.well-known/vercel/*`. Review existing Cloudflare redirects and rules for these exceptions.

DNS-only records do not activate Cloudflare IPv6 compatibility. Adding AAAA to an IPv4-only origin does not provide IPv6 support.

## Verify before calling the task complete

- Public DNS must return A and AAAA for both hostnames after propagation.
- Test HTTPS over both families with certificate verification enabled.
- Open `https://carzo.com.ua/api/network/ip-version` on an IPv6-capable connection: expect `{"ipVersion":6}`. IPv4-only clients must continue returning `4`. `null` means no valid address reached the shared reader.
- For external IPv6 measurements, `/.well-known/globalping-ip-version` provides the same response using the exact same handler. Globalping's public API explicitly permits `.well-known` paths without credentials; use HTTPS, `ipVersion: 6` and GET. Require an IPv6 `resolvedAddress`, valid TLS, HTTP 200 and body `{"ipVersion":6}` to confirm the entire ingress path. A successful homepage request alone is not sufficient.
- The route uses the same reader as CAPI, returns no full IP and writes nothing to storage or analytics. Responses must not be cached by Cloudflare or Vercel. An IPv6 address in DNS or a `CF-Ray` header alone is not proof of the visitor IP arriving correctly.
- Test homepage, products, gallery/media, cart, checkout quote, certificate/redirect paths and server API reachability. Do not submit a synthetic Purchase to production Meta. Observe subsequent legitimate events for the recommendation's update; disappearance is not guaranteed or immediate.
- If the IPv6 request reaches Cloudflare but the route does not report `6`, inspect the attested peer/header handling rather than adding an untrusted-header fallback. Cloudflare's server IP must not be sent as the customer's IP.

## Rollback

Return apex and `www` records to their original DNS-only state, keeping original DNS targets. Restore any other changed zone settings from the recorded values. Verify direct Vercel HTTPS and both checkout/server paths. No Supabase migration or analytics replay is needed.

## Official references

- [Cloudflare IPv6 compatibility](https://developers.cloudflare.com/network/ipv6-compatibility/)
- [Cloudflare visitor headers and Pseudo IPv4](https://developers.cloudflare.com/fundamentals/reference/http-request-headers/)
- [Vercel reverse proxy / Verified Proxy Lite](https://vercel.com/docs/security/reverse-proxy)
- [Vercel request headers](https://vercel.com/docs/headers/request-headers)
