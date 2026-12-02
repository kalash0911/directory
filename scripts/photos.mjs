// Photo optimisation shared by the collector and the one-off converter.
// Each photo is stored as two WebP files:
//   photos/<id>.webp     — 900px wide, for the place dialog
//   photos/<id>-sm.webp  — 480px wide, for cards (the frontend derives this name)
import path from 'path';
import sharp from 'sharp';
import { PHOTO_DIR } from './lib.mjs';

export const PHOTO_SIZES = [
  { suffix: '', width: 900, quality: 74 },
  { suffix: '-sm', width: 480, quality: 70 },
];

/** Writes both WebP sizes for `id` from an image buffer/path. Returns the main photo path for places.json. */
export async function saveWebp(id, input) {
  for (const { suffix, width, quality } of PHOTO_SIZES) {
    await sharp(input)
      .rotate() // respect EXIF orientation
      .resize({ width, withoutEnlargement: true })
      .webp({ quality, effort: 5 })
      .toFile(path.join(PHOTO_DIR, `${id}${suffix}.webp`));
  }
  return `photos/${id}.webp`;
}
