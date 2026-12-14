// Vite config for the instructor dashboard.
// - The build goes straight into the Spring server's static folder; the server serves it at /dashboard/.
// - `npm run dev` proxies /api and /ws to the mock server (mock/server.mjs, port 8787) or to a real server:
//     EDU_SERVER=http://192.168.0.10:8080 npm run dev
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

const target = (process.env.EDU_SERVER || 'http://localhost:8787').replace(/\/+$/, '');

export default defineConfig({
  base: '/dashboard/',
  plugins: [preact()],
  build: {
    outDir: fileURLToPath(new URL('../server/src/main/resources/static/dashboard', import.meta.url)),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target, changeOrigin: true },
      '/ws': { target: target.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
    },
  },
});
