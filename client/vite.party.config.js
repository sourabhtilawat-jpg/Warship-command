// Room-code build: ONE self-contained HTML file. The game server runs inside the host's browser tab (server code + sql.js bundled in).
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import path from 'node:path';
const sh = (f) => path.resolve(import.meta.dirname, '../party/shims', f);
export default defineConfig({
  root: '.',
  define: { __PARTY__: true, global: 'globalThis', 'process.env': 'globalThis.__penv' },
  plugins: [viteSingleFile()],
  publicDir: false,
  resolve: { alias: { 'node:sqlite': sh('sqlite.js'), 'node:crypto': sh('crypto.js'), 'node:fs': sh('fs.js'), 'node:path': sh('path.js'), express: sh('express.js') } },
  build: { outDir: 'dist-party', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 9000, assetsInlineLimit: 100000000 },
});
