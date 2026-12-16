// Configuration de l'appli mobile (Android / iOS) via Capacitor.
// 1) Déployer le serveur (voir README) ; 2) builder le web avec VITE_SERVER_URL=https://ton-serveur ;
// 3) `npx cap add android` / `npx cap add ios`, puis `npm run cap:android` / `npm run cap:ios`.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'gg.belotearena.app',
  appName: 'Belote Arena',
  webDir: 'dist',
  backgroundColor: '#082a21',
  android: { allowMixedContent: false },
  ios: { contentInset: 'always' },
};

export default config;
