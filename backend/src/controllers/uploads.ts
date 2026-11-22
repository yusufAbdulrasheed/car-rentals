import type { Request, Response } from 'express';
import { saveImage, sniff, type Folder } from '../services/storage.js';
import { HttpError } from '../utils/errors.js';

/** Admins upload car photos; admins and drivers upload inspection photos. The file is the raw request body. */
export async function uploadImage(req: Request, res: Response) {
  const folder = (res.locals['query'] as { folder: Folder }).folder;
  if (folder === 'cars' && req.auth?.role !== 'admin') throw HttpError.forbidden();
  const body = req.body as unknown;
  if (!Buffer.isBuffer(body) || body.length === 0) throw HttpError.badRequest('Send the image as the request body (JPEG, PNG or WebP, up to 5 MB)');
  const ext = sniff(body);
  if (!ext) throw HttpError.badRequest('That file is not a JPEG, PNG or WebP image');
  res.status(201).json({ url: await saveImage(body, ext, folder) });
}
