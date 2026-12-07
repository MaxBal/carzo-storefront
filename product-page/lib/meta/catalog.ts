import type { ContentSource } from '@/lib/content/types';
import { getProductCatalog } from '@/lib/content/resolver';
import { buildMetaDescription, buildProductTitle, buildProductUrl } from '@/lib/product-data';

function xml(value: string | number): string {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function httpsUrl(value: string, origin: string): string {
  const url = new URL(value, origin);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid catalog URL');
  return url.toString();
}

/** Unbranded case variants only. IDs match the existing Pixel and CAPI content_ids. */
export function buildMetaCaseCatalog(source: ContentSource, origin: string): string {
  if (source.editorialFallbackUsed) throw new Error('Catalog media unavailable');
  const catalog = getProductCatalog(source);
  const items: string[] = [];

  for (const design of catalog.designs) {
    for (const size of catalog.sizes) {
      const variants = source.variants.filter(item => item.designSlug === design.slug && item.size === size.id);
      if (!variants.length) continue;
      if (variants.length !== 1) throw new Error('Duplicate catalog variant');
      const variant = variants[0];
      if (!Number.isFinite(variant.price) || variant.price <= 0) throw new Error('Invalid catalog price');

      const photos = source.galleryImages
        .filter(image => image.designSlug === design.slug && image.size === size.id && !image.isPlaceholder && image.src)
        .sort((a, b) => a.sort - b.sort);
      const images = Array.from(new Set(photos.map(image => httpsUrl(image.src, origin))));
      if (!images.length) throw new Error(`Catalog photo unavailable: ${design.slug}:${size.id}`);

      const params = { designSlug: design.slug, size: size.id, brandId: 'none' };
      const onSale = Number.isFinite(variant.oldPrice) && variant.oldPrice > variant.price;
      const fields: Array<[string, string | number]> = [
        ['id', `case:${design.slug}:${size.id.toLowerCase()}`],
        ['title', buildProductTitle(params, catalog)],
        ['description', `${buildMetaDescription(params, catalog)} Розмір: ${size.widthCm}×${size.heightCm}×${size.depthCm} см. Без логотипу автомобіля.`],
        ['link', httpsUrl(buildProductUrl(params, catalog), origin)],
        ['image_link', images[0]],
        ['availability', variant.inStock ? 'in stock' : 'out of stock'],
        ['condition', 'new'],
        ['price', `${(onSale ? variant.oldPrice : variant.price).toFixed(2)} UAH`],
        ...(onSale ? [['sale_price', `${variant.price.toFixed(2)} UAH`] as [string, string]] : []),
        ['brand', 'CARZO'],
        ['item_group_id', `case:${design.slug}`],
        ['size', size.id],
        ['color', 'Чорний'],
        ['material', 'Автомобільна еко-шкіра'],
        ['product_type', 'Автоаксесуари > Органайзери в багажник > Автокейси'],
        ['custom_label_0', `Carzo ${design.version}`],
        ['custom_label_1', size.id],
        ...images.slice(1, 11).map(image => ['additional_image_link', image] as [string, string]),
      ];
      items.push(`    <item>\n${fields.map(([name, value]) => `      <g:${name}>${xml(value)}</g:${name}>`).join('\n')}\n    </item>`);
    }
  }

  // An outage must not become a successful empty import that removes every product.
  if (!items.length) throw new Error('Catalog is empty');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>CARZO — автокейси без логотипів</title>
    <link>${xml(httpsUrl('/', origin))}</link>
    <description>Автокейси CARZO: ціни, наявність та фотографії з сайту.</description>
${items.join('\n')}
  </channel>
</rss>\n`;
}
