# Storefront media and initial loading

`ManagedProductImage` uses responsive Next.js/Sharp derivatives for public R2 images
under `https://media.carzo.com.ua/content/`. Other CMS hosts and private asset API
paths retain their original behavior. A failed optimized request retries the original
image before showing the existing placeholder. Quality defaults to 85. The 60s
minimum image cache TTL allows unversioned CMS image replacements to propagate;
upstream cache headers can extend it. Version URLs when replacing an object.

Seat-back protectors have checked-in derivatives in `public/media/seat-back-protector`:
160px gallery/design thumbnails and 480/768/960px responsive photos. Desktop/mobile
layout and cropping stay unchanged, and the original R2 image is the largest srcset
candidate. Only exact versioned URLs in `lib/content/protector-image-variants.json`
match. New CMS URLs fall back to the normal public-image path.

To replace protector media, bump the image revision in `lib/seat-back-protector.ts`
and `scripts/build-protector-images.py`, then run the script with Python, Pillow and
curl. Review the generated files and manifest together. Generated file names contain
the encoded file's hash and size; `/media/seat-back-protector/*` can therefore be
cached immutably for a year. This is a maintenance command, not a network-dependent
build step. No R2 upload or database change is required.

The homepage's decorative loop attaches its video URL only within 200px of the
viewport. It pauses offscreen/in background tabs and retains muted inline autoplay.
The lightweight poster was extracted from the approved original loop. Update its
hashed local filename if replacing the poster. Main gallery/instruction videos still
load only when Play is clicked.

Closed informational, logo, benefit, video and car-mat dialogs are split into chunks
loaded on interaction. Their UI and order submission handlers are unchanged. Clarity
starts through Next's `lazyOnload` strategy; Meta PageView/conversion dispatch and
consent logic are unchanged.

The public slug lookup embeds published variants, option groups and choices in one
PostgREST request. All four status filters remain in place. It uses the existing
admin client's `no-store` fetch, shares the commerce mapper, and adds no price cache.
Checkout still loads and validates authoritative prices independently. Local PGlite
tests cover draft descendants, current price edits, mixed discounts, logos and CRM
payloads without creating remote orders.
