import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode demo` produit une seule page HTML autonome (jeu hors-ligne contre l'IA).
// `vite build --mode mobile` produit le site embarqué dans l'appli iOS / Android (dist-mobile),
// qui parle au serveur en ligne (VITE_SERVER_URL, voir .env.mobile).
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  const mobile = mode === 'mobile';
  const serverUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_SERVER_URL ?? '';
  return {
    plugins: [
      react(),
      // Adresse publique du site : remplie par le serveur au moment de servir la page
      // (variable PUBLIC_URL). La démo hors-ligne n'en a pas.
      (demo || mobile) && { name: 'site-url', transformIndexHtml: (html: string) => html.replaceAll('__SITE_URL__', mobile ? serverUrl : '') },
      demo && viteSingleFile(),
      !demo &&
        !mobile &&
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg'],
            manifest: {
              name: 'La Capote · Belote & Coinche',
              short_name: 'La Capote',
              description: 'La Capote : belote et coinche en ligne classées, cote Glicko-2, rangs, classements.',
              lang: 'fr',
              theme_color: '#171c2c',
              background_color: '#171c2c',
              display: 'standalone',
              orientation: 'any',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
              ],
            },
            workbox: {
              navigateFallbackDenylist: [/^\/api/, /^\/socket\.io/],
              globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
            },
          }),
    ],
    build: {
      outDir: demo ? 'dist-demo' : mobile ? 'dist-mobile' : 'dist',
      chunkSizeWarningLimit: 1500,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': 'http://localhost:3001',
        '/socket.io': { target: 'http://localhost:3001', ws: true },
      },
    },
  };
});
