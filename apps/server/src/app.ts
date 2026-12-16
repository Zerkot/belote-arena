import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { apiRouter } from './api.js';
import { Tokens } from './auth.js';
import { openDb } from './db.js';
import { Lobby, LobbyOptions } from './lobby.js';
import { Store } from './store.js';

export interface AppOptions {
  dbFile: string;
  secret?: string;
  webDist?: string;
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
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use('/api', apiRouter(store, tokens));

  if (opts.webDist && fs.existsSync(opts.webDist)) {
    app.use(express.static(opts.webDist, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(opts.webDist!, 'index.html'));
    });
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
  io.on('connection', (socket) => lobby.onConnection(socket, socket.data.user));

  return {
    app,
    server,
    io,
    store,
    lobby,
    close: () => {
      lobby.close();
      io.close();
      server.close();
      db.close();
    },
  };
}
