import 'server-only';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { SaxesParser } from 'saxes';
import { MAX_LOGO_BYTES, type LogoDescriptor } from './types';
import { logoMetadataError } from './validation';

export class InvalidCorporateLogo extends Error {
  constructor() { super('Логотип пошкоджено або його вміст не відповідає заявленому формату.'); }
}
export async function validateCorporateLogo(bytes: Uint8Array, descriptor: LogoDescriptor): Promise<string> {
  if (logoMetadataError(descriptor) || bytes.byteLength !== descriptor.size || bytes.byteLength > MAX_LOGO_BYTES ||
      createHash('sha256').update(bytes).digest('hex') !== descriptor.sha256) throw new InvalidCorporateLogo();
  const ext = descriptor.name.split('.').pop()!.toLowerCase();
  try {
    if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
      const metadata = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
      const expected = ext === 'png' ? 'png' : 'jpeg';
      if (metadata.format !== expected || !metadata.width || !metadata.height) throw new InvalidCorporateLogo();
      return `image/${expected}`;
    }
    if (ext === 'svg') {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      let root = false, depth = 0, elements = 0;
      const parser = new SaxesParser({ xmlns: true });
      parser.on('doctype', () => { throw new InvalidCorporateLogo(); });
      parser.on('processinginstruction', () => { throw new InvalidCorporateLogo(); });
      parser.on('error', () => { throw new InvalidCorporateLogo(); });
      parser.on('opentag', tag => {
        if (++depth > 128 || ++elements > 100_000) throw new InvalidCorporateLogo();
        if (!root) {
          if (tag.local !== 'svg' || tag.uri && tag.uri !== 'http://www.w3.org/2000/svg') throw new InvalidCorporateLogo();
          root = true;
        }
        if (['script', 'foreignobject'].includes(tag.local.toLowerCase())) throw new InvalidCorporateLogo();
        for (const attribute of Object.values(tag.attributes)) {
          if (attribute.local.toLowerCase().startsWith('on')) throw new InvalidCorporateLogo();
          if (['href', 'src'].includes(attribute.local.toLowerCase()) && !/^(?:#|data:image\/(?:png|jpeg);base64,)/.test(attribute.value)) throw new InvalidCorporateLogo();
          if (/url\(\s*["']?(?:https?:|\/\/|file:)/i.test(attribute.value)) throw new InvalidCorporateLogo();
        }
      });
      parser.on('closetag', () => { depth--; });
      parser.write(text).close();
      if (!root) throw new InvalidCorporateLogo();
      return 'image/svg+xml';
    }
    if (ext === 'pdf') {
      const header = new TextDecoder('latin1').decode(bytes.subarray(0, 16));
      const text = new TextDecoder('latin1').decode(bytes);
      if (!/^%PDF-[12]\.\d/.test(header) || !/%%EOF\s*$/.test(text.slice(-2048)) ||
        !/\b\d{1,10}[ \t]{1,8}\d{1,5}[ \t]{1,8}obj\b/.test(text) || !/endobj\b/.test(text) || /\/(?:JavaScript|JS|Launch|EmbeddedFile|OpenAction)\b/.test(text)) throw new InvalidCorporateLogo();
      return 'application/pdf';
    }
  } catch { throw new InvalidCorporateLogo(); }
  throw new InvalidCorporateLogo();
}
