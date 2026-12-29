// Passage d'une cote par cadence à une cote par variante : les anciennes lignes sont fusionnées.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { Store } from '../src/store.js';

describe('migration des cotes', () => {
  it('fusionne les cotes par cadence en une cote par variante', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capote-'));
    const file = path.join(dir, 'm.db');
    let db = openDb(file);
    const store = new Store(db);
    const u = store.createUser('Ancien', null, false);
    // État d'avant : trois cotes belote et une coinche, schéma en version 2
    db.exec("DELETE FROM ratings; UPDATE schema_version SET v = 2;");
    const ins = db.prepare('INSERT INTO ratings (user_id, mode, rating, rd, vol, games, wins, peak, last_game_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    ins.run(u.id, 'blitz', 1520, 80, 0.06, 4, 3, 1560, 1000);
    ins.run(u.id, 'rapide', 1610, 60, 0.06, 10, 6, 1630, 2000);
    ins.run(u.id, 'classique', 1490, 120, 0.06, 1, 0, 1500, 500);
    ins.run(u.id, 'coinche-rapide', 1450, 90, 0.06, 3, 1, 1510, 1500);
    db.close();

    db = openDb(file);
    const rows = db.prepare('SELECT mode, rating, games, wins, peak FROM ratings WHERE user_id = ? ORDER BY mode').all(u.id) as Record<string, number | string>[];
    expect(rows).toEqual([
      { mode: 'belote', rating: 1610, games: 15, wins: 9, peak: 1630 },
      { mode: 'coinche', rating: 1450, games: 3, wins: 1, peak: 1510 },
    ]);
    expect(new Store(db).ratings(u.id).map((r) => r.variant)).toEqual(['belote', 'coinche']);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
