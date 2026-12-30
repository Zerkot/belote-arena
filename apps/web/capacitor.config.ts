// Configuration de l'appli mobile (iOS / Android) via Capacitor.
// `npm run build:mobile` construit le site embarqué (dist-mobile), qui parle au serveur en ligne :
// mêmes comptes, mêmes cotes que sur le web. Voir le README, partie « Appli téléphone ».
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'fr.lecapot.app',
  appName: 'Le Capot',
  webDir: 'dist-mobile',
  backgroundColor: '#171c2c',
  android: { allowMixedContent: false },
  ios: { contentInset: 'always' },
  plugins: {
    // Texte clair dans la barre d'état, sur le fond sombre de l'appli
    StatusBar: { style: 'DARK', backgroundColor: '#171c2c', overlaysWebView: false },
    SplashScreen: { launchShowDuration: 700, launchAutoHide: true, backgroundColor: '#171c2c', showSpinner: false },
  },
};

export default config;
