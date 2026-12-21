import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3001);
const dbFile = process.env.DB_FILE ?? path.resolve(process.cwd(), 'data/belote.db');
const webDist = process.env.WEB_DIST ?? path.resolve(here, '../../web/dist');

const { server, close } = createApp({ dbFile, webDist, secret: process.env.APP_SECRET, publicUrl: process.env.PUBLIC_URL });

server.listen(port, () => {
  console.log(`♠ Belote Arena — serveur prêt sur http://localhost:${port}`);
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
