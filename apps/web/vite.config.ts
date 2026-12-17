import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode demo` produit une seule page HTML autonome (jeu hors-ligne contre l'IA).
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    plugins: [
      react(),
      demo
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg'],
            manifest: {
              name: 'Belote Arena',
              short_name: 'Belote Arena',
              description: 'Belote en ligne classée : cote Glicko-2, rangs, classements.',
              lang: 'fr',
              theme_color: '#312e2b',
              background_color: '#312e2b',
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
      outDir: demo ? 'dist-demo' : 'dist',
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
