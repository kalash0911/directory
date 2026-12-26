/* eslint-disable no-undef */
import fs from 'fs';
import { resolve } from 'path';

const srcDir = resolve(__dirname, 'src');

/** Pages to build: every src/*.html (except index.html, added separately) + generated src/place/<slug>/index.html. */
export function htmlFiles() {
  const top = fs.readdirSync(srcDir).filter((file) => file.endsWith('.html') && file !== 'index.html');
  const placeDir = resolve(srcDir, 'place');
  const places = fs.existsSync(placeDir)
    ? fs.readdirSync(placeDir).filter((d) => fs.existsSync(resolve(placeDir, d, 'index.html'))).map((d) => `place/${d}/index.html`)
    : [];
  return [...top, ...places];
}
