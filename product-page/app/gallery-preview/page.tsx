import { notFound, redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

/** Keep the old review link useful, but show the actual, complete product page. */
export default function GalleryPreview({ searchParams }: { searchParams: { design?: string; size?: string } }) {
  if (process.env.VERCEL_ENV !== 'preview') notFound();
  const design = ['2-0', '3-0', '4-0'].includes(searchParams.design ?? '') ? searchParams.design! : '2-0';
  const size = ['s', 'm', 'l', 'xl'].includes(searchParams.size?.toLowerCase() ?? '') ? searchParams.size!.toLowerCase() : 'l';
  redirect(`/case/design/${size}/${design}`);
}
