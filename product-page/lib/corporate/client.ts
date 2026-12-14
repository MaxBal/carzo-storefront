import type { CorporateResponse, LogoDescriptor, RequestCredential } from './types';
import { logoMetadataError } from './validation';

export async function checkClientLogo(file: File): Promise<string | null> {
  const error = logoMetadataError(file);
  if (error) return error;
  const bytes = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const pdf = /^%PDF-\d\.\d/.test(text);
  const svg = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/.test(text);
  const ext = file.name.split('.').pop()?.toLowerCase();
  return ext === 'png' && png || (ext === 'jpg' || ext === 'jpeg') && jpeg || ext === 'pdf' && pdf || ext === 'svg' && svg
    ? null : 'Вміст файлу не відповідає формату PNG, JPG, SVG або PDF.';
}
export function createCredential(): RequestCredential {
  const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  return { id: crypto.randomUUID(), secret };
}
export async function describeLogo(file: File): Promise<LogoDescriptor> {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return { name: file.name, size: file.size, type: file.type,
    sha256: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') };
}
export async function corporatePost(path: 'prepare' | 'submit', body: unknown): Promise<CorporateResponse> {
  const response = await fetch(`/api/corporate/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json() as CorporateResponse;
  if (typeof result?.ok !== 'boolean') throw new Error('CORPORATE_RESPONSE_UNAVAILABLE');
  return result;
}
export async function uploadCorporateLogo(url: string, file: File): Promise<void> {
  const body = new FormData();
  body.append('cacheControl', '0');
  body.append('', file);
  const response = await fetch(url, { method: 'PUT', headers: { 'x-upsert': 'false' }, body });
  // A prior upload may have completed before its connection was interrupted.
  // Finalization validates the stored bytes and SHA-256 before accepting it.
  if (!response.ok && response.status !== 409) throw new Error('CORPORATE_UPLOAD_UNAVAILABLE');
}
