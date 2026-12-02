// Converts already downloaded JPG/PNG photos in public/photos to WebP (2 sizes),
// deletes the originals and updates photo paths in src/data/places.json.
// Safe to run repeatedly: npm run photos:optimize
import fs from 'fs';
import path from 'path';
import { DATA_FILE, PHOTO_DIR } from './lib.mjs';
import { saveWebp } from './photos.mjs';

const sizeOf = (files) => files.reduce((sum, f) => sum + fs.statSync(path.join(PHOTO_DIR, f)).size, 0);
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

const sources = fs.readdirSync(PHOTO_DIR).filter((f) => /\.(jpe?g|png)$/i.test(f));
const before = sizeOf(sources);
console.log(`Converting ${sources.length} photos (${mb(before)})…`);

let done = 0;
for (const file of sources) {
  const id = file.replace(/\.[^.]+$/, '');
  const src = path.join(PHOTO_DIR, file);
  try {
    await saveWebp(id, fs.readFileSync(src));
    fs.unlinkSync(src);
  } catch (e) {
    console.warn(`  ${file}: ${e.message}`);
  }
  if (++done % 50 === 0) console.log(`  ${done}/${sources.length}`);
}

// Point places.json at the .webp files.
const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
let updated = 0;
for (const p of data.places) {
  if (p.photo && !p.photo.endsWith('.webp')) {
    const webp = p.photo.replace(/\.[^.]+$/, '.webp');
    if (fs.existsSync(path.join(PHOTO_DIR, path.basename(webp)))) {
      p.photo = webp;
      updated++;
    }
  }
}
fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

const webps = fs.readdirSync(PHOTO_DIR).filter((f) => f.endsWith('.webp'));
const full = webps.filter((f) => !f.endsWith('-sm.webp'));
const small = webps.filter((f) => f.endsWith('-sm.webp'));
console.log(`\nDone. places.json paths updated: ${updated}`);
console.log(`Before: ${mb(before)} JPG`);
console.log(`After:  ${mb(sizeOf(full))} (900px) + ${mb(sizeOf(small))} (480px) WebP`);
