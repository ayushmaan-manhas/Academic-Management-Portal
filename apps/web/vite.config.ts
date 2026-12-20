import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build, defineConfig, type Plugin } from 'vite';

// What the built website may load, and from where. A Content Security Policy is a list
// the browser enforces: anything not on it (a script slipped into the page, a request to
// an unknown server) is refused. It is the second line of defence if text from a person
// were ever shown as HTML by mistake.
//
// - Scripts: our own files, and the small scripts written into index.html. Each of
//   those is allowed by the hash of its exact text, worked out below at build time.
// - Styles: our own files, plus inline styles, which React and the map set on elements.
// - Connections: our own API (the live connection included) and the two map services.
// - Images: our own, ones made in memory (private files are shown from memory), and the
//   fallback map's picture tiles.
// - Workers: the map draws its tiles in a background worker.
const POLICY = (scriptHashes: string[]): string =>
  [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org",
    "font-src 'self' data:",
    "connect-src 'self' https://tiles.openfreemap.org https://tile.openstreetmap.org",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

// Writes the policy into the built index.html. Development is left alone: Vite's own
// live-reload scripts would not pass it.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'study-shack:content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
        const hashes = inlineScripts.map(
          ([, code]) =>
            `'sha256-${createHash('sha256')
              .update(code ?? '')
              .digest('base64')}'`,
        );
        return [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY(hashes) },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}

// The fonts every page uses at once. The other alphabets' files load when a page needs them.
const SHELL_FONT = /^\/assets\/(inter|unbounded)-latin(-ext)?-wght-normal-[^/]+\.woff2$/;
// Files from public/ that the installed app needs with no connection.
const SHELL_PUBLIC = [
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/badge-96.png',
];

// Builds the service worker (src/pwa/service-worker.ts) into dist/sw.js, once the site
// itself is built. It is a second, tiny build on purpose:
// - a service worker must be one plain script at a fixed address, not a hashed chunk
//   that imports others;
// - it has to know the names of the files that were just built, to save the app's
//   shell and to tell this build's files from an older build's.
function serviceWorker(): Plugin {
  let root = '';
  let outDir = '';
  let minify = true;
  let failed = false;
  return {
    name: 'study-shack:service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
      minify = config.build.minify !== false;
    },
    buildEnd(error) {
      failed = Boolean(error);
    },
    async closeBundle() {
      if (failed) return;
      const html = readFileSync(path.join(outDir, 'index.html'), 'utf8');
      const assets = readdirSync(path.join(outDir, 'assets'))
        .map((name) => `/assets/${name}`)
        .sort();
      // What index.html itself asks for: the first script and the stylesheet.
      const first = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
        ([, url]) => url ?? '',
      );
      const shell = [
        ...new Set([
          '/index.html',
          ...first,
          ...assets.filter((url) => SHELL_FONT.test(url)),
          ...SHELL_PUBLIC,
        ]),
      ];
      // A new version whenever the page, a built file (its name holds a hash of its
      // contents) or a saved file from public/ changes.
      const hash = createHash('sha256').update(html).update(assets.join('\n'));
      for (const url of SHELL_PUBLIC) hash.update(readFileSync(path.join(outDir, url)));
      const version = hash.digest('hex').slice(0, 12);

      await build({
        configFile: false,
        root,
        publicDir: false,
        logLevel: 'warn',
        define: {
          __SW_VERSION__: JSON.stringify(version),
          __SW_SHELL__: JSON.stringify(shell),
          __SW_ASSETS__: JSON.stringify(assets),
        },
        build: {
          outDir,
          emptyOutDir: false,
          minify,
          lib: {
            entry: path.resolve(root, 'src/pwa/service-worker.ts'),
            formats: ['iife'],
            name: 'studyShackWorker',
            fileName: () => 'sw.js',
          },
        },
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy(), serviceWorker()],
  server: {
    port: 5173,
    // In development the browser calls /api on :5173 and Vite forwards it to the API on :4000.
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      // The live connection (Socket.io) starts as a normal request and is then upgraded
      // to a WebSocket; `ws: true` lets the proxy pass that upgrade through.
      '/socket.io': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        ws: true,
      },
      // Branch photos are served by the API from its storage folder.
      '/uploads': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
