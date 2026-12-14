import { handleCorporateRequest } from '@/lib/corporate/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function POST(request: Request) { return handleCorporateRequest(request, 'submit'); }
