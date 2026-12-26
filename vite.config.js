/* eslint-disable no-undef */
import { resolve } from 'path';
import { defineConfig } from 'vite';
import handlebars from 'vite-plugin-handlebars';
import { htmlFiles } from './getHTMLFileNames';
import { loadSite, prepare } from './scripts/prepare.mjs';

// Merge content/ edits into the data and generate one page per place (src/place/<slug>/index.html)
// before Vite collects the pages to build.
await prepare();
const site = loadSite();

const input = { main: resolve(__dirname, 'src/index.html') };
htmlFiles().forEach((file) => {
  input[file.replace(/\.html$/, '').replace(/\/index$/, '').replace(/\//g, '-')] = resolve(__dirname, 'src', file);
});

/** Dev: re-run prepare when content/, the place template or the data change, then reload the browser. */
const norm = (p) => p.replace(/\\/g, '/');
const watchContent = () => ({
  name: 'watch-content',
  configureServer(server) {
    const extra = ['content', 'src/layouts'].map((d) => resolve(__dirname, d));
    const triggers = [...extra, resolve(__dirname, 'src/templates'), resolve(__dirname, 'src/data/places.json')].map(norm);
    server.watcher.add(extra);
    let timer;
    server.watcher.on('all', (_event, file) => {
      if (!triggers.some((t) => norm(file).startsWith(t))) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await prepare({ quiet: false });
        server.ws.send({ type: 'full-reload' });
      }, 150);
    });
  },
});

export default defineConfig({
  base: site.basePath,
  root: 'src',
  publicDir: '../public',
  // .env lives in the project root; only VITE_* variables reach the browser code.
  envDir: __dirname,
  // MapLibre starts its tile worker as an ES module (see src/js/map-base.ts).
  worker: { format: 'es' },
  plugins: [
    // {{site.*}} in templates = content/site.config.json
    handlebars({ partialDirectory: resolve(__dirname, 'src/templates'), context: { site } }),
    watchContent(),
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
