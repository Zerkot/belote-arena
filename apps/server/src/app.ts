import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { ApiHooks, apiRouter } from './api.js';
import { Tokens } from './auth.js';
import { openDb } from './db.js';
import { Lobby, LobbyOptions } from './lobby.js';
import { Store } from './store.js';

export interface AppOptions {
  dbFile: string;
  secret?: string;
  webDist?: string;
  /** Adresse publique du site (https://…), pour le référencement. Sinon déduite de la requête. */
  publicUrl?: string;
  /** Pseudos qui ont accès à la page Statistiques (variable ADMIN_USERS, séparés par des virgules). */
  admins?: string[];
  lobby?: LobbyOptions;
}

function loadSecret(dbFile: string, explicit?: string) {
  if (explicit) return explicit;
  if (dbFile === ':memory:') return crypto.randomBytes(32).toString('hex');
  const file = path.join(path.dirname(path.resolve(dbFile)), '.secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

export function createApp(opts: AppOptions) {
  const db = openDb(opts.dbFile);
  const store = new Store(db);
  const tokens = new Tokens(loadSecret(opts.dbFile, opts.secret));

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  // L'appli mobile (Capacitor) tourne sur une autre origine : on autorise le CORS pour l'API.
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  // Branchés sur le lobby une fois celui-ci créé (plus bas)
  const hooks: ApiHooks = { isPlaying: () => false, onDeleted: () => {}, live: () => ({ online: 0, playing: 0 }) };
  app.use('/api', apiRouter(store, tokens, hooks, opts.admins));

  // Référencement : robots.txt, sitemap.xml et page d'accueil avec l'adresse publique.
  const siteUrl = (req: express.Request) =>
    (opts.publicUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl(req)}/sitemap.xml\n`);
  });
  app.get('/sitemap.xml', (req, res) => {
    res
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl(req)}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
      );
  });

  if (opts.webDist && fs.existsSync(opts.webDist)) {
    const indexFile = path.join(opts.webDist, 'index.html');
    const indexHtml = fs.readFileSync(indexFile, 'utf8');
    const sendIndex = (req: express.Request, res: express.Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(indexHtml.replaceAll('__SITE_URL__', siteUrl(req)));
    };
    app.get('/', sendIndex);
    app.get('/index.html', sendIndex);
    app.use(express.static(opts.webDist, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api|\/socket\.io).*/, sendIndex);
  }

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: true, credentials: true }, pingInterval: 10_000, pingTimeout: 8_000 });

  io.use((socket, next) => {
    const uid = tokens.verify(socket.handshake.auth?.token);
    const user = uid ? store.userById(uid) : undefined;
    if (!user) return next(new Error('unauthorized'));
    socket.data.user = user;
    next();
  });

  const lobby = new Lobby(io, store, opts.lobby);
  hooks.isPlaying = (uid) => lobby.isPlaying(uid);
  hooks.onDeleted = (uid, friends) => lobby.dropUser(uid, friends);
  hooks.live = () => lobby.onlineStats();
  store.pruneVisits();
  // Joueurs restés connectés après minuit : comptés aussi le nouveau jour ; ménage des visites
  const activeTimer = setInterval(() => {
    lobby.markConnectedActive();
    store.pruneVisits();
  }, 10 * 60_000);
  activeTimer.unref();
  io.on('connection', (socket) => lobby.onConnection(socket, socket.data.user));

  return {
    app,
    server,
    io,
    store,
    lobby,
    close: () => {
      clearInterval(activeTimer);
      lobby.close();
      io.close();
      server.close();
      db.close();
    },
  };
}
