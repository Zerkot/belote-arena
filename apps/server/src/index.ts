import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const env = process.env;
const here = path.dirname(fileURLToPath(import.meta.url));
// Certains hébergeurs (alwaysdata…) imposent l'adresse et le port d'écoute.
const port = Number(env.PORT ?? env.ALWAYSDATA_HTTPD_PORT ?? 3001);
const host = env.IP || env.ALWAYSDATA_HTTPD_IP || undefined;
const dbFile = path.resolve(env.DB_FILE ?? 'data/belote.db');
const webDist = path.resolve(env.WEB_DIST ?? path.join(here, '../../web/dist'));

// Accès à la page Statistiques : variable ADMIN_USERS, ou fichier admins.txt posé à côté du serveur
// par le déploiement (variable GitHub ADMIN_USERS). Pseudos séparés par des virgules.
const adminFile = path.join(here, 'admins.txt');
const adminList = env.ADMIN_USERS ?? (fs.existsSync(adminFile) ? fs.readFileSync(adminFile, 'utf8') : '');

const { server, close } = createApp({ dbFile, webDist, secret: env.APP_SECRET, publicUrl: env.PUBLIC_URL, admins: adminList.split(/[,\n]/) });

server.listen(port, host, () => {
  console.log(`♠ La Capote — serveur prêt sur ${host ? `[${host}]` : 'localhost'}:${port}`);
});
process.on('uncaughtException', (e) => console.error('[uncaught]', e));
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log('Arrêt…');
    close();
    process.exit(0);
  });
}
