import 'server-only';
import sharp from 'sharp';
import { MAX_UPLOAD_BYTES } from '@/lib/upload-limits';

/**
 * Uploads are identified by their first bytes, never by name or declared type. SVG is not recognised,
 * so it is always refused. Images are re-encoded, which drops EXIF data (location, device) and anything
 * appended to the file.
 */
export type FileKind = 'jpeg' | 'png' | 'webp' | 'pdf';

export class UploadError extends Error {
  constructor(readonly code: 'unsupported_file' | 'file_too_large') {
    super(code);
    this.name = 'UploadError';
  }
}

const startsWith = (bytes: Uint8Array, signature: number[], at = 0) =>
  signature.every((byte, i) => bytes[at + i] === byte);

export function sniffKind(bytes: Uint8Array): FileKind | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return 'webp';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';
  return null;
}

const decode = (bytes: Uint8Array) =>
  sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate();

function checkSize(bytes: Uint8Array) {
  if (bytes.byteLength === 0) throw new UploadError('unsupported_file');
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new UploadError('file_too_large');
}

/** A square 512px WebP, within the 256 KB limit of the private avatars bucket. */
export async function processAvatar(bytes: Uint8Array): Promise<Buffer> {
  checkSize(bytes);
  const kind = sniffKind(bytes);
  if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp')
    throw new UploadError('unsupported_file');
  try {
    const image = decode(bytes).resize(512, 512, { fit: 'cover', position: 'attention' });
    for (const quality of [82, 68, 50]) {
      const out = await image.clone().webp({ quality }).toBuffer();
      if (out.byteLength <= 256 * 1024) return out;
    }
  } catch {
    throw new UploadError('unsupported_file');
  }
  throw new UploadError('file_too_large');
}

export type ProcessedDocument = {
  data: Buffer;
  extension: 'pdf' | 'jpg' | 'png';
  contentType: string;
};

/** Certificates and licences: PDFs are stored as sent, photos of documents are re-encoded. */
export async function processDocument(bytes: Uint8Array): Promise<ProcessedDocument> {
  checkSize(bytes);
  const kind = sniffKind(bytes);
  if (kind === 'pdf')
    return { data: Buffer.from(bytes), extension: 'pdf', contentType: 'application/pdf' };
  if (kind !== 'jpeg' && kind !== 'png') throw new UploadError('unsupported_file');
  try {
    const image = decode(bytes).resize(3000, 3000, { fit: 'inside', withoutEnlargement: true });
    const data =
      kind === 'jpeg' ? await image.jpeg({ quality: 85 }).toBuffer() : await image.png().toBuffer();
    if (data.byteLength > MAX_UPLOAD_BYTES) throw new UploadError('file_too_large');
    return {
      data,
      extension: kind === 'jpeg' ? 'jpg' : 'png',
      contentType: kind === 'jpeg' ? 'image/jpeg' : 'image/png',
    };
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError('unsupported_file');
  }
}
