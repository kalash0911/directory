/* eslint-disable no-undef */
import { resolve } from 'path';
import { defineConfig } from 'vite';
import handlebars from 'vite-plugin-handlebars';
import { htmlFiles } from './getHTMLFileNames';

const input = { main: resolve(__dirname, 'src/index.html') };
htmlFiles.forEach((file) => {
  input[file.replace('.html', '')] = resolve(__dirname, 'src', file);
});

export default defineConfig({
  base: '/directory',
  root: 'src',
  publicDir: '../public',
  // .env lives in the project root; only VITE_* variables reach the browser code.
  envDir: __dirname,
  // MapLibre starts its tile worker as an ES module (see src/js/map-base.ts).
  worker: { format: 'es' },
  plugins: [
    handlebars({ partialDirectory: resolve(__dirname, 'src/templates') }),
  ],
  build: {
    rollupOptions: {
      input,
    },
    outDir: '../dist/',
    emptyOutDir: true,
    minify: false,
    cssMinify: false,
  },
});
