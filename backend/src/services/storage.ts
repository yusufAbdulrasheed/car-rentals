import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { config } from '../config/index.js';

export const UPLOAD_DIR = path.resolve(config.localUploadDir);
export const LOCAL_PREFIX = '/api/uploads/';
export type Folder = 'cars' | 'inspections';

if (config.cloudinary.enabled) {
  // CLOUDINARY_URL is picked up by the SDK on its own; the three-part form is set explicitly.
  if (!process.env['CLOUDINARY_URL']) {
    cloudinary.config({ cloud_name: config.cloudinary.cloudName, api_key: config.cloudinary.apiKey, api_secret: config.cloudinary.apiSecret, secure: true });
  } else {
    cloudinary.config({ secure: true });
  }
}

/** Identify the real format from the file's first bytes; the Content-Type header is not trusted. */
export function sniff(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/** Store an image and return the URL to keep in the database. */
export async function saveImage(buffer: Buffer, ext: 'jpg' | 'png' | 'webp', folder: Folder): Promise<string> {
  if (config.cloudinary.enabled) {
    return new Promise<string>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: `${config.cloudinary.folder}/${folder}`, resource_type: 'image', allowed_formats: ['jpg', 'png', 'webp'], overwrite: false },
        (err, result) => (err || !result ? reject(err ?? new Error('Cloudinary returned no result')) : resolve(result.secure_url)),
      );
      stream.end(buffer);
    });
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer);
  return `${LOCAL_PREFIX}${name}`;
}

/** Cloudinary delivery URLs look like https://res.cloudinary.com/<cloud>/image/upload/v123/<folder>/<id>.jpg */
function cloudinaryPublicId(url: string): string | null {
  const host = /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//;
  if (!host.test(url)) return null;
  const rest = url.replace(host, '');
  // with a version segment (v123/...) anything before it is a transformation and is skipped
  const m = /^(?:[^/]+\/)*?v\d+\/(.+)\.[A-Za-z0-9]+$/.exec(rest) ?? /^(.+)\.[A-Za-z0-9]+$/.exec(rest);
  return m?.[1] ?? null;
}

/** Remove a stored image. Never throws: a photo that is already gone is not an error. */
export async function deleteImage(url: string): Promise<void> {
  try {
    if (url.startsWith(LOCAL_PREFIX)) {
      fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(url)));
    } else if (config.cloudinary.enabled) {
      const id = cloudinaryPublicId(url);
      // only ever delete inside our own folder, so a pasted link to someone else's image can't be removed
      if (id?.startsWith(`${config.cloudinary.folder}/`)) await cloudinary.uploader.destroy(id);
    }
  } catch {
    /* already gone */
  }
}

export async function deleteImages(urls: string[]): Promise<void> {
  await Promise.all(urls.filter(Boolean).map(deleteImage));
}
