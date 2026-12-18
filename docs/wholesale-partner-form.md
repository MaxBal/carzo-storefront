# Wholesale partner applications

`/wholesale` opens `WholesalePartnerModal` from its existing CTA. The drawer uses
the corporate form styles, `PhoneInput`, viewport/keyboard handling and focus
behavior. Corporate components and the hero stylesheet remain unchanged.

## Input rules

Name, Ukrainian phone number, company, a sales type and monthly quantity (or
“Поки не визначились”) are required. Online sales require at least one channel;
links are optional and can be entered on separate lines. Offline sales require
store name and location. International markets require countries. The shared
client/server schema discards inactive fields before validation and storage.

## Delivery

`POST /api/wholesale/submit` validates same-origin JSON, body size, honeypot,
elapsed time and input. It reuses the corporate Telegram recipient resolver and
transport; no CRM adapter is called. A separate `wholesale_requests` table and
RPCs provide durable rate limits, content deduplication and an exclusive lease.

The browser generates a random request capability and reuses it with the same
data after a lost response. Confirmed Telegram rejections can retry with backoff.
Ambiguous sends or missing persisted receipts become `uncertain` and are not
automatically posted again. Success is shown after a confirmed receipt is saved.

The existing server-only B2B configuration is reused:

- `CORPORATE_REQUESTS_ENABLED`
- `CORPORATE_REQUEST_SECRET`
- `CORPORATE_DELIVERY_SECRET`
- Existing Supabase and case Telegram credentials/settings

No new Vercel variables are required. Shared Production-backed Preview remains
blocked; isolated Preview delivery still requires the existing test-recipient
configuration. No credentials or customer contacts are logged or bundled.

## Database and workers

Migration `20261218173635_wholesale_partner_intake.sql` creates only wholesale
resources. RLS is enabled and forced; `anon` and `authenticated` have no table or
RPC access. Only `service_role` has privileges. The deliberate absence of public
policies keeps the intake private.

`carzo-wholesale-deliver` invokes `/api/wholesale/deliver` every minute;
`carzo-wholesale-cleanup` invokes `/api/wholesale/cleanup` daily. Both authenticate
with the existing Vault `corporate_delivery_secret`. The migration initially
pauses these two jobs; enable them after the Production endpoints are verified.
Existing corporate jobs are never modified. Delivered records expire after
30 days. Uncertain records remain available for delivery review.

## Verification

Run `pnpm run test:wholesale`, `pnpm run test:corporate`, TypeScript, lint and
the production build. Test UI and conditional payloads with mocked Telegram.
The full release check uses one clearly labelled technical application and
verifies its `delivered` status/message receipt; repeating that same capability
must not create a second Telegram message.

The page is intentionally not linked from Header or Footer yet.
