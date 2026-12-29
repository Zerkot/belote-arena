import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io as ioc, Socket } from 'socket.io-client';
import { GameOverInfo, GameUpdate, MODES, ProfileResponse, botAction } from '@belote/engine';
import { createApp } from '../src/app.js';

const fast = { trickEnd: 5, handEnd: 5, allPassed: 5, botMin: 1, botMax: 2, afkDelay: 1, grace: 50, deal: 0 };
let ctx: ReturnType<typeof createApp>;
let base = '';

beforeAll(async () => {
  ctx = createApp({ dbFile: ':memory:', secret: 'test', admins: ['alice'], lobby: { casualBotFillMs: 300, timings: fast } });
  await new Promise<void>((r) => ctx.server.listen(0, r));
  base = `http://127.0.0.1:${(ctx.server.address() as AddressInfo).port}`;
});
afterAll(() => ctx.close());

async function post(path: string, body: unknown, token?: string) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

/** Client automatique : joue avec l'IA dès que c'est son tour. */
function autoClient(token: string) {
  const socket: Socket = ioc(base, { auth: { token }, transports: ['websocket'] });
  const over = new Promise<GameOverInfo>((resolve) => socket.on('game:over', resolve));
  let lastKey = '';
  socket.on('game:update', (u: GameUpdate) => {
    const v = u.view;
    if (v.turn !== v.seat || v.seat === null) return;
    const key = `${v.handNumber}-${v.phase}-${v.trick.length}-${v.tricks.length}-${v.bids.length}-${v.auction.length}`;
    if (key === lastKey) return;
    lastKey = key;
    socket.emit('game:action', { roomId: u.meta.roomId, action: botAction(v, 'normal') });
  });
  return { socket, over };
}

describe('serveur', () => {
  it('inscription, connexion et refus des doublons', async () => {
    const r = await post('/api/auth/register', { username: 'Alice', password: 'secret1' });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect((await post('/api/auth/register', { username: 'alice', password: 'secret1' })).status).toBe(409);
    expect((await post('/api/auth/login', { username: 'Alice', password: 'mauvais' })).status).toBe(401);
    expect((await post('/api/auth/login', { username: 'ALICE', password: 'secret1' })).status).toBe(200);
  });

  it('un invité ne peut pas jouer en classé mais peut jouer contre des bots', async () => {
    const g = await post('/api/auth/guest', {});
    expect(g.body.user.isGuest).toBe(true);
    const c = autoClient(g.body.token);
    const err = new Promise<string>((r) => c.socket.on('error:msg', r));
    c.socket.emit('queue:join', { mode: 'blitz', ranked: true });
    expect(await err).toMatch(/compte/);
    c.socket.emit('queue:join', { mode: 'blitz', ranked: false });
    const info = await c.over;
    expect(info.ranked).toBe(false);
    expect(Math.max(...info.scores)).toBeGreaterThanOrEqual(501);
    c.socket.close();
  }, 30_000);

  it('partie classée complète entre 4 joueurs : les cotes évoluent', async () => {
    const tokens: string[] = [];
    for (const name of ['Bob', 'Carla', 'David', 'Emma']) tokens.push((await post('/api/auth/register', { username: name, password: 'motdepasse' })).body.token);
    const clients = tokens.map(autoClient);
    await Promise.all(clients.map((c) => new Promise<void>((r) => c.socket.on("connect", () => r()))));
    for (const c of clients) c.socket.emit('queue:join', { mode: 'blitz', ranked: true });
    const results = await Promise.all(clients.map((c) => c.over));
    const info = results[0]!;
    expect(info.ranked).toBe(true);
    expect(info.ratingChanges).toHaveLength(4);
    const winners = info.ratingChanges.filter((c) => c.seat % 2 === info.winner);
    const losers = info.ratingChanges.filter((c) => c.seat % 2 !== info.winner);
    for (const w of winners) expect(w.delta).toBeGreaterThan(0);
    for (const l of losers) expect(l.delta).toBeLessThan(0);

    const lb = (await (await fetch(`${base}/api/leaderboard?mode=blitz`)).json()) as any;
    expect(lb.entries).toHaveLength(4);
    expect(lb.entries[0].rating).toBeGreaterThan(1500);

    const prof = (await (await fetch(`${base}/api/profile/Bob`)).json()) as ProfileResponse;
    expect(prof.ratings[0]!.games).toBe(1);
    expect(prof.history).toHaveLength(1);
    expect(prof.recent[0]!.ranked).toBe(true);
    expect(prof.stats.hands).toBeGreaterThan(0);
    for (const c of clients) c.socket.close();
  }, 60_000);

  it('coinche classée : contrats, cote séparée de la belote', async () => {
    const tokens: string[] = [];
    for (const name of ['Fanny', 'Gilles', 'Hugo', 'Ines']) tokens.push((await post('/api/auth/register', { username: name, password: 'motdepasse' })).body.token);
    const clients = tokens.map(autoClient);
    await Promise.all(clients.map((c) => new Promise<void>((r) => c.socket.on('connect', () => r()))));
    let sawContract = false;
    clients[0]!.socket.on('game:update', (u: GameUpdate) => {
      if (u.view.contract && u.view.phase === 'playing') sawContract = true;
    });
    for (const c of clients) c.socket.emit('queue:join', { mode: 'coinche-blitz', ranked: true });
    const results = await Promise.all(clients.map((c) => c.over));
    const info = results[0]!;
    expect(info.ranked).toBe(true);
    expect(Math.max(...info.scores)).toBeGreaterThanOrEqual(MODES['coinche-blitz'].targetScore);
    expect(sawContract).toBe(true);
    const lb = (await (await fetch(`${base}/api/leaderboard?variant=coinche`)).json()) as any;
    expect(lb.entries).toHaveLength(4);
    const prof = (await (await fetch(`${base}/api/profile/Fanny`)).json()) as ProfileResponse;
    expect(prof.ratings.map((r) => r.variant)).toEqual(['coinche']);
    for (const c of clients) c.socket.close();
  }, 60_000);

  it('table privée : code, invitation, IA pour compléter', async () => {
    const host = (await post('/api/auth/register', { username: 'Hote', password: 'motdepasse' })).body.token;
    const friend = (await post('/api/auth/register', { username: 'Amie', password: 'motdepasse' })).body.token;
    const h = autoClient(host);
    const f = autoClient(friend);
    const lobby = new Promise<any>((r) => h.socket.on('private:lobby', r));
    h.socket.emit('private:create', { mode: 'blitz' });
    const l = await lobby;
    expect(l.code).toMatch(/^[A-Z0-9]{5}$/);
    const joined = new Promise<any>((r) => f.socket.on('private:lobby', r));
    f.socket.emit('private:join', { code: l.code.toLowerCase() });
    expect((await joined).seats.filter(Boolean)).toHaveLength(2);
    h.socket.emit('private:start');
    const [a, b] = await Promise.all([h.over, f.over]);
    expect(a.ranked).toBe(false);
    expect(a.roomId).toBe(b.roomId);
    h.socket.close();
    f.socket.close();
  }, 60_000);

  it('table privée classée entre amis : 4 inscrits, sans IA, l’ELO compte', async () => {
    const tokens: string[] = [];
    for (const name of ['Pote1', 'Pote2', 'Pote3', 'Pote4']) tokens.push((await post('/api/auth/register', { username: name, password: 'motdepasse' })).body.token);
    const [h, ...others] = tokens.map(autoClient);
    let last: any = null;
    h!.socket.on('private:lobby', (l: any) => (last = l));
    const until = async (f: () => boolean) => {
      for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20));
      expect(f()).toBe(true);
    };
    h!.socket.emit('private:create', { mode: 'blitz' });
    await until(() => !!last);
    h!.socket.emit('private:ranked', { ranked: true });
    await until(() => last.ranked === true);
    // incomplet : refusé
    const err = new Promise<string>((r) => h!.socket.once('error:msg', r));
    h!.socket.emit('private:start');
    expect(await err).toMatch(/4 joueurs/);
    // pas d'IA en classé
    const err2 = new Promise<string>((r) => h!.socket.once('error:msg', r));
    h!.socket.emit('private:bot', { seat: 1 });
    expect(await err2).toMatch(/IA/);
    for (const c of others) c.socket.emit('private:join', { code: last.code });
    await until(() => last.seats.every(Boolean));
    h!.socket.emit('private:start');
    const results = await Promise.all([h!, ...others].map((c) => c.over));
    expect(results[0]!.ranked).toBe(true);
    expect(new Set(results.map((r) => r.roomId)).size).toBe(1);
    const prof = (await (await fetch(`${base}/api/profile/Pote1`)).json()) as ProfileResponse;
    expect(prof.ratings.find((r) => r.variant === 'belote')?.games).toBe(1);
    for (const c of [h!, ...others]) c.socket.close();
  }, 60_000);

  it('statistiques : visites comptées une fois par jour, page réservée aux éditeurs', async () => {
    const hit = (vid: string, event?: string) =>
      fetch(`${base}/api/hit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ vid, event }) });
    expect((await hit('x')).status).toBe(400);
    expect((await hit('appareil-1')).status).toBe(204);
    expect((await hit('appareil-1')).status).toBe(204);
    expect((await hit('appareil-2', 'practice')).status).toBe(204);
    const curieux = (await post('/api/auth/guest', {})).body;
    expect(curieux.user.isAdmin).toBeUndefined();
    expect((await fetch(`${base}/api/admin/stats`, { headers: { authorization: `Bearer ${curieux.token}` } })).status).toBe(403);
    // limite d'inscriptions par adresse atteinte dans ces tests : on reprend le compte d'Alice
    const patron = (await post('/api/auth/login', { username: 'Alice', password: 'secret1' })).body;
    expect(patron.user.isAdmin).toBe(true);
    await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${patron.token}` } });
    const st = (await (await fetch(`${base}/api/admin/stats`, { headers: { authorization: `Bearer ${patron.token}` } })).json()) as any;
    expect(st.days).toHaveLength(30);
    expect(st.periods.today.visitors).toBeGreaterThanOrEqual(2);
    expect(st.periods.today.practice).toBe(1);
    expect(st.periods.today.players).toBeGreaterThanOrEqual(1);
    expect(st.periods.month.signups).toBeGreaterThanOrEqual(10);
    expect(st.live).toBeDefined();
  });

  it('suppression de compte : mot de passe exigé, puis le compte disparaît', async () => {
    const { token } = (await post('/api/auth/register', { username: 'Partant', password: 'motdepasse' })).body;
    const del = (password?: string) =>
      fetch(`${base}/api/me`, { method: 'DELETE', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ password }) });
    expect((await del('mauvais')).status).toBe(401);
    expect((await del('motdepasse')).status).toBe(200);
    expect((await fetch(`${base}/api/profile/Partant`)).status).toBe(404);
    expect((await post('/api/auth/login', { username: 'Partant', password: 'motdepasse' })).status).toBe(401);
    // le pseudo est de nouveau libre
    expect((await post('/api/auth/register', { username: 'Partant', password: 'autremotdepasse' })).status).toBe(200);
  });

  it('refuse un socket sans jeton valide', async () => {
    const s = ioc(base, { auth: { token: 'nope' }, transports: ['websocket'] });
    const err = await new Promise<Error>((r) => s.on('connect_error', r));
    expect(err.message).toBe('unauthorized');
    s.close();
  });

  it('amis : demande, acceptation, présence et invitation à une table privée', async () => {
    const a = (await post('/api/auth/register', { username: 'Amie1', password: 'secret1' })).body;
    const b = (await post('/api/auth/register', { username: 'Amie2', password: 'secret1' })).body;
    const sa: Socket = ioc(base, { auth: { token: a.token }, transports: ['websocket'] });
    const sb: Socket = ioc(base, { auth: { token: b.token }, transports: ['websocket'] });
    const states = { a: null as any, b: null as any };
    sa.on('friends:state', (s) => (states.a = s));
    sb.on('friends:state', (s) => (states.b = s));
    const until = async (f: () => boolean) => {
      for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20));
      expect(f()).toBe(true);
    };
    await until(() => !!states.a && !!states.b);
    sa.emit('friends:request', { username: 'amie2' });
    await until(() => states.b.incoming.some((x: any) => x.username === 'Amie1'));
    expect(states.a.outgoing[0].username).toBe('Amie2');
    sb.emit('friends:accept', { userId: a.user.id });
    await until(() => states.a.friends.length === 1 && states.b.friends.length === 1);
    expect(states.a.friends[0]).toMatchObject({ username: 'Amie2', status: 'online' });
    // invitation : A crée la table et B la reçoit
    const invite = new Promise<any>((r) => sb.on('friends:invite', r));
    const lobbyA = new Promise<any>((r) => sa.on('private:lobby', r));
    sa.emit('friends:invite', { userId: b.user.id, mode: 'coinche-rapide' });
    const inv = await invite;
    expect(inv).toMatchObject({ from: 'Amie1', mode: 'coinche-rapide' });
    expect((await lobbyA).code).toBe(inv.code);
    const lobbyB = new Promise<any>((r) => sb.on('private:lobby', r));
    sb.emit('private:join', { code: inv.code });
    const l = await lobbyB;
    expect(l.seats.filter((x: any) => x && !x.isBot).map((x: any) => x.name).sort()).toEqual(['Amie1', 'Amie2']);
    // retrait
    sb.emit('friends:remove', { userId: a.user.id });
    await until(() => states.a.friends.length === 0 && states.b.friends.length === 0);
    // un invité ne peut pas ajouter d'amis
    const g = (await post('/api/auth/guest', {})).body;
    const sg: Socket = ioc(base, { auth: { token: g.token }, transports: ['websocket'] });
    const err = new Promise<string>((r) => sg.on('error:msg', r));
    sg.emit('friends:request', { username: 'Amie1' });
    expect(await err).toMatch(/compte/);
    sa.disconnect();
    sb.disconnect();
    sg.disconnect();
  });
});

describe('référencement', () => {
  it('sert robots.txt et sitemap.xml avec l’adresse du site', async () => {
    const robots = await (await fetch(base + '/robots.txt')).text();
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain(`Sitemap: ${base}/sitemap.xml`);
    const sitemap = await fetch(base + '/sitemap.xml');
    expect(sitemap.headers.get('content-type')).toContain('xml');
    expect(await sitemap.text()).toContain(`<loc>${base}/</loc>`);
  });
});
