import { notFound } from 'next/navigation';
import Link from 'next/link';
import ProductGallery from '@/components/ProductGallery';
import type { GalleryImage, ResolvedProductContent } from '@/lib/content/types';
import '@/app/video-modal.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Перегляд галереї CARZO', robots: { index: false, follow: false } };

/** Read-only review surface: only public product media, never available in Production. */
export default async function GalleryPreview({ searchParams }: { searchParams: { design?: string; size?: string } }) {
  if (process.env.VERCEL_ENV !== 'preview') notFound();
  const design = ['2-0', '3-0', '4-0'].includes(searchParams.design ?? '') ? searchParams.design! : '2-0';
  const size = ['S', 'M', 'L', 'XL'].includes(searchParams.size?.toUpperCase() ?? '') ? searchParams.size!.toUpperCase() : 'L';
  const { default: snapshot } = await import('./media-snapshot.json');
  const data = (snapshot as Record<string, { images: GalleryImage[]; richContent: ResolvedProductContent['richContent'] }>)[`${design}:${size}`];
  const href = (nextDesign: string, nextSize: string) => `/gallery-preview?design=${nextDesign}&size=${nextSize}`;
  return <main className="mx-auto max-w-[1280px] bg-white pb-12 text-[#111111]">
    <div className="px-4 pb-5 pt-6">
      <p className="mb-2 text-xs font-medium uppercase tracking-widest text-gray-500">Перегляд галереї</p>
      <h1 className="text-2xl font-semibold tracking-tight">Автокейс {size} Carzo {design.replace('-', '.')}</h1>
      <div className="mt-5 flex flex-wrap gap-2" aria-label="Дизайн">
        {['2-0', '3-0', '4-0'].map(value => <Link key={value} href={href(value, size)} aria-current={value === design ? 'page' : undefined}
          className={`rounded-full border px-4 py-2 text-sm ${value === design ? 'border-[#5ce4ab] bg-black text-[#5ce4ab]' : 'border-gray-200'}`}>Дизайн {value.replace('-', '.')}</Link>)}
      </div>
      <div className="mt-2 flex gap-2" aria-label="Розмір">
        {['S', 'M', 'L', 'XL'].map(value => <Link key={value} href={href(design, value)} aria-current={value === size ? 'page' : undefined}
          className={`rounded-full border px-4 py-2 text-sm ${value === size ? 'border-[#5ce4ab] bg-black text-[#5ce4ab]' : 'border-gray-200'}`}>{value}</Link>)}
      </div>
    </div>
    <div className="md:w-[60%] md:px-4">
      <ProductGallery key={`${design}:${size}`} images={data.images} richContent={data.richContent} selectionKey={`${design}:${size}`} />
    </div>
  </main>;
}
