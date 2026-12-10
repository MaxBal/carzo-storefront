# Seat-back protector product pages

Routes: `/products/seat-back-protector-2-0`, `/products/seat-back-protector-3-0`, `/products/seat-back-protector-4-0`.
No navigation/footer links, new rich content, or Meta feed entries are added.

The page reuses the current case header, gallery, logo dialog, benefit cards, quantity and inline buy controls and social/statistics section. Its gallery supplies explicit portrait media in this order: design `01.webp`, design `02.webp`, shared `sizeuniversal.webp` (1080 × 1300), shared `global-video.mp4` with `cover-video.webp`. Desktop keeps a 1080:1300 frame. Mobile frames match each source image’s intrinsic aspect ratio so artwork fills the screen width without cropping or side gutters. Both retain `object-contain`. Existing case galleries retain square frames, cover fitting and their second-position overview video.

Commerce comes only from published `products`, `product_variants`, `product_option_groups`, `product_option_choices`. Missing products return 404; failed reads or incomplete offers never substitute commercial defaults. The existing generic cart, immutable order snapshots, shared quantity discounts, shipping package calculator, Telegram notification and KeyCRM paths handle these lines without synthesizing case sizes/fixations. Product price/stock is verified again at checkout.

The initial additive seed is `supabase/operations/seat-back-protector-catalog.sql`. It creates three products/variants with the following owner-supplied KeyCRM mapping:

| Design | SKU used by order export | CRM product ID | CRM offer ID |
| --- | --- | --- | --- |
| 2.0 | SP2.0 | 239 | 354 |
| 3.0 | SP3.0 | 240 | 355 |
| 4.0 | SP4.0 | 241 | 356 |

Base price: 849 UAH. Compare-at display: 1200 UAH. Shipping profile per unit: 45 × 10 × 10 cm, 1.5 kg. The owner's latest shipping instruction overrides the CSV export's 45 × 12 × 12 cm / 1 kg. Stock availability is the website's `in_stock` setting; this change does not introduce inventory synchronization with KeyCRM.

Logo choices copy the case brand list, current surcharge (290 UAH) and the existing verified badge SKUs. Logo photos/specifications come directly from the shared content source. The protector dialog uses `photoOnly`; cases keep their three tabs. New logo choices or shared surcharge changes must also be kept consistent in the new product option groups. Seed reruns deliberately do not overwrite later catalog edits.

Quantity discount counts eligible units across cases and protectors: 2 → 200 UAH total, 3 → 500 UAH, every extra unit → another 300 UAH. The existing order exporter sends a base protector position by SKU and a separate logo position, preserving the final order discount and amount.

Validation: `node --import tsx --require ./tests/helpers/server-only-stub.cjs tests/seat-back-protector.test.ts` replays migrations + seed locally, proves repeat safety and catalog status gating, checks all 25 logo mappings, portrait media ordering, live price reads, shipping profiles, mixed-cart discounts and the KeyCRM payload. It sends no requests to KeyCRM/Telegram and creates no remote orders. The shared commerce/cart/shipping/KeyCRM and preview-boundary regression tests are also applicable.

The new category is reviewed on the feature branch's Vercel Preview before merging. Production release and menu placement are separate steps. Existing Meta feed remains case-only; analytics/catalog expansion for protectors is separate configuration.

## Autonomous Preview

Vercel Preview renders the public review snapshot in `lib/data/products/seat-back-protector-preview.json`. It requires no database credentials or shared-database opt-in. Its offers have no product/variant IDs and cannot be ordered: the purchase action shows a preview explanation before any cart mutation. Design, logo/photo modals and quantity/discount calculations remain reviewable. The purchase dialog explains the Preview restriction; no notice is inserted between the header and mobile gallery. The snapshot contains public catalog/editorial data only, without customer/order records or credentials.

Every other environment continues through the live published catalog and fails closed on missing configuration or failed reads. Review data is never a production fallback. Test `tests/seat-back-protector-preview.test.ts` with missing credentials and all network access rejected; also verify a production build started with `VERCEL_ENV=preview` and no backend configuration. This specifically covers the environment difference missed by the initial Production-mode fixture checks.

Seat-back protector cards omit the video-review heading/cards and retain the shared CARZO.UA identity and statistics. Case cards keep video reviews. The selected design’s existing dark check circle has a 1px mint outline; the care advantage is simply “Легкий догляд”.

Protector pages use mint borders for selected design/gallery thumbnails and have no mobile sticky buy. Case selectors and sticky buy keep their existing behavior. Both Open Graph and Twitter explicitly identify the protector design and use a JPEG copy of that design’s first approved gallery image under public/social. These social assets override the root case card, without changing the gallery media.

Gallery photos, design selectors and the video poster share an image version query in `lib/seat-back-protector.ts`. Bump it when replacing R2 objects under the same filenames to invalidate browsers' previous image URLs. The video URL and other product categories retain their cache keys. The December 10 compressed upload was verified directly from R2: all eight image objects total 1,442,208 bytes (previously 9,858,014), with unchanged dimensions.
