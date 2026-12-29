import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { MODES, isModeId, isVariant } from '@belote/engine';
import { RateLimiter, Tokens, hashPassword, validateCredentials, verifyPassword } from './auth.js';
import { Store, UserRow, toPublicUser } from './store.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: UserRow;
  }
}

export interface ApiHooks {
  /** Joueurs connectés et en partie à l'instant. */
  live(): { online: number; playing: number };
  /** Le joueur est-il en pleine partie ? (on refuse alors de supprimer le compte) */
  isPlaying(uid: number): boolean;
  /** Après suppression d'un compte : déconnecter ses sockets, prévenir ses anciens amis. */
  onDeleted(uid: number, formerFriends: number[]): void;
}

export function apiRouter(store: Store, tokens: Tokens, hooks?: ApiHooks, admins: string[] = []) {
  const r = express.Router();
  const limiter = new RateLimiter(20, 10 * 60_000);
  const hitLimiter = new RateLimiter(300, 10 * 60_000);
  const adminSet = new Set(admins.map((a) => a.trim().toLowerCase()).filter(Boolean));
  const isAdmin = (u: UserRow) => !u.is_guest && adminSet.has(u.username.toLowerCase());
  const me = (u: UserRow) => ({ ...toPublicUser(u), ...(isAdmin(u) ? { isAdmin: true } : {}) });

  const auth = (req: Request, res: Response, next: NextFunction) => {
    const h = req.headers.authorization ?? '';
    const uid = tokens.verify(h.startsWith('Bearer ') ? h.slice(7) : null);
    const user = uid ? store.userById(uid) : undefined;
    if (!user) return res.status(401).json({ error: 'Non connecté' });
    req.user = user;
    next();
  };

  const session = (user: UserRow) => ({ token: tokens.sign(user.id), user: me(user), ratings: store.ratings(user.id) });

  r.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Fréquentation anonyme : un identifiant aléatoire par navigateur, compté une fois par jour.
  r.post('/hit', (req, res) => {
    const { vid, event } = req.body ?? {};
    if (typeof vid !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(vid)) return res.sendStatus(400);
    if (!hitLimiter.allow(`hit:${req.ip}`)) return res.sendStatus(429);
    store.hit(vid, event === 'practice' ? 'practice' : 'visit');
    res.sendStatus(204);
  });

  r.get('/admin/stats', auth, (req, res) => {
    if (!isAdmin(req.user!)) return res.status(403).json({ error: 'Réservé à l’éditeur du site' });
    res.json({ ...store.adminStats(), live: hooks?.live() ?? { online: 0, playing: 0 } });
  });

  r.post('/auth/register', (req, res) => {
    if (!limiter.allow(`reg:${req.ip}`)) return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard' });
    const { username, password } = req.body ?? {};
    const err = validateCredentials(username, password);
    if (err) return res.status(400).json({ error: err });
    if (store.userByName(username)) return res.status(409).json({ error: 'Ce pseudo est déjà pris' });
    const user = store.createUser(username, hashPassword(password), false);
    res.json(session(user));
  });

  r.post('/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    if (!limiter.allow(`login:${req.ip}:${String(username).toLowerCase()}`)) return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard' });
    const user = typeof username === 'string' ? store.userByName(username) : undefined;
    if (!user || user.is_guest || typeof password !== 'string' || !verifyPassword(password, user.pass_hash)) {
      return res.status(401).json({ error: 'Pseudo ou mot de passe incorrect' });
    }
    res.json(session(user));
  });

  r.post('/auth/guest', (req, res) => {
    if (!limiter.allow(`guest:${req.ip}`)) return res.status(429).json({ error: 'Trop de comptes invités, réessaie plus tard' });
    let name: string;
    do name = `Invité-${crypto.randomInt(1000, 99999)}`;
    while (store.userByName(name));
    const user = store.createUser(name, null, true);
    res.json(session(user));
  });

  r.post('/auth/upgrade', auth, (req, res) => {
    const { username, password } = req.body ?? {};
    const err = validateCredentials(username, password);
    if (err) return res.status(400).json({ error: err });
    if (!req.user!.is_guest) return res.status(400).json({ error: 'Compte déjà enregistré' });
    const existing = store.userByName(username);
    if (existing && existing.id !== req.user!.id) return res.status(409).json({ error: 'Ce pseudo est déjà pris' });
    const user = store.upgradeGuest(req.user!.id, username, hashPassword(password));
    res.json(session(user));
  });

  // Suppression du compte (exigée par l'App Store) : mot de passe demandé pour un compte inscrit.
  r.delete('/me', auth, (req, res) => {
    const user = req.user!;
    if (!limiter.allow(`delete:${user.id}`)) return res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard' });
    const { password } = req.body ?? {};
    if (!user.is_guest && (typeof password !== 'string' || !verifyPassword(password, user.pass_hash))) {
      return res.status(401).json({ error: 'Mot de passe incorrect' });
    }
    if (hooks?.isPlaying(user.id)) return res.status(409).json({ error: 'Termine ta partie en cours avant de supprimer ton compte' });
    const friends = store.friendIds(user.id);
    store.deleteUser(user.id);
    hooks?.onDeleted(user.id, friends);
    res.json({ ok: true });
  });

  r.get('/me', auth, (req, res) => {
    store.markActive(req.user!.id);
    res.json({ user: me(req.user!), ratings: store.ratings(req.user!.id) });
  });

  r.get('/leaderboard', (req, res) => {
    // ?variant=belote|coinche (ou l'ancien ?mode=…, ramené à sa variante)
    const q = req.query.variant ?? req.query.mode;
    const variant = isVariant(q) ? q : isModeId(q) ? MODES[q].variant : 'belote';
    res.json({ variant, entries: store.leaderboard(variant) });
  });

  r.get('/profile/:username', (req, res) => {
    const p = store.profile(req.params.username);
    if (!p) return res.status(404).json({ error: 'Joueur introuvable' });
    res.json(p);
  });

  return r;
}
