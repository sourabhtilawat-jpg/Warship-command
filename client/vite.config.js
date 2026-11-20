import { defineConfig } from 'vite';
export default defineConfig({
  root: '.',
  define: { __PARTY__: false },
  resolve: { alias: [{ find: './party_host.js', replacement: new URL('./src/party_host_stub.js', import.meta.url).pathname }] },
  server: { port: 5173, fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3000', '/ws': { target: 'ws://localhost:3000', ws: true } } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500, target: 'es2020' },
});
