import { handleCorporateRequest } from '@/lib/corporate/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) { return handleCorporateRequest(request, 'prepare'); }
