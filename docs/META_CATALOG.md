# Meta catalog: unbranded CARZO cases

Public scheduled data feed: **https://carzo.com.ua/feeds/meta-cases.xml**.

The feed contains published case size/design variants only. It does not create separate automotive-logo or fixation variants and excludes car mats. Links open the canonical product configuration without a logo. The CARZO manufacturer brand is retained.

Prices, crossed-out regular prices, sale prices, availability, and exact-size gallery photographs come from the same catalog/content repositories as the storefront. `id` matches the existing Pixel/CAPI `content_ids`, for example `case:2-0:m`. Size variants are grouped by design with `item_group_id`, and all prices use UAH. No tracking or checkout behavior changes.

## Connect in Commerce Manager

1. Select the intended CARZO business portfolio and its e-commerce catalog, or create a new e-commerce/product catalog if none exists. Do not replace an unrelated catalog.
2. Open **Catalog → Data sources → Add items → Data feed**, then choose **Use a URL / scheduled feed**.
3. Paste the feed URL above. No username or password is required. Choose an hourly refresh, currency UAH, and the Europe/Kyiv time zone where offered.
4. Run the initial import and check the item count and diagnostics. At initial release, expect 12 products: 3 designs × 4 sizes.
5. Connect the existing CARZO event source / pixel **449610966173734** to this catalog. Verify event/product matching once Meta has processed the import and subsequent existing site events. No extra test Purchase is necessary.

Successful responses use RSS 2.0 XML with the Google product namespace supported by Meta, with up to 60 seconds of CDN caching. Catalog/media errors return HTTP 503 rather than an empty successful feed, so an outage is not presented as removal of all products. The feed is not linked from navigation and is excluded from search indexing via `X-Robots-Tag`.
