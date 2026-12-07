import { getContentSource } from '@/lib/data/content';
import { buildMetaCaseCatalog } from '@/lib/meta/catalog';
import { siteOrigin } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const source = await getContentSource();
    const feed = buildMetaCaseCatalog(source, siteOrigin());
    return new Response(feed, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=60',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch (error) {
    console.error('[meta-catalog] Feed unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return new Response('Catalog temporarily unavailable', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60', 'X-Robots-Tag': 'noindex' },
    });
  }
}
