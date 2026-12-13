/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Connect, Plugin } from 'vite';

// Rozwijanie krótkich linków (maps.app.goo.gl) – przeglądarka nie widzi przekierowań z innej domeny.
const EXPAND_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co)$/;
const expand: Connect.NextHandleFunction = async (req, res, next) => {
  const reqUrl = (req as unknown as { url?: string }).url ?? '';
  if (!reqUrl.startsWith('/api/expand')) return next();
  const send = (code: number, body: object) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
  try {
    let url = new URL(reqUrl, 'http://x').searchParams.get('url') ?? '';
    if (!EXPAND_HOSTS.test(new URL(url).hostname)) return send(400, { error: 'host' });
    for (let i = 0; i < 6; i++) {
      const host = new URL(url).hostname;
      if (!EXPAND_HOSTS.test(host) && !/(^|\.)google\.[a-z.]+$/.test(host)) break;
      const r = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' } });
      const loc = r.headers.get('location');
      if (!loc || r.status < 300 || r.status >= 400) break;
      url = new URL(loc, url).toString();
    }
    send(200, { url });
  } catch {
    send(500, { error: 'expand' });
  }
};
const linkExpander = (): Plugin => ({
  name: 'link-expander',
  configureServer: s => { s.middlewares.use(expand); },
  configurePreviewServer: s => { s.middlewares.use(expand); },
});

// Travelpayouts nie wysyła nagłówków CORS, więc zapytania idą przez proxy serwera deweloperskiego.
const proxy = {
  '/tp': {
    target: 'https://api.travelpayouts.com',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/tp/, ''),
  },
  '/fx': {
    target: 'https://api.frankfurter.dev',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/fx/, ''),
  },
};

export default defineConfig({
  plugins: [react(), linkExpander()],
  // Folder w OneDrive: zdarzenia zmian plików bywają gubione, więc serwer sprawdza pliki cyklicznie.
  server: { port: 5199, strictPort: true, open: true, proxy, watch: { usePolling: true, interval: 400 } },
  preview: { port: 4199, strictPort: true, proxy },
  build: { chunkSizeWarningLimit: 1600 },
  test: { environment: 'node' },
});
