// Composer sa table contre l'IA : un personnage et un Elo pour chacun des 3 autres joueurs.
import { useState } from 'react';
import { BOT_ELO_MAX, BOT_ELO_MIN, MODES, ModeId, modesOf, tierFor } from '@belote/engine';
import { CHARACTERS, Character, charById, characterFor, clampElo, eloLabel } from '../game/characters';
import type { BotSeat, TableSetup } from '../game/local';
import { CharacterAvatar } from '../ui/CharacterAvatar';
import { VariantSwitch } from '../ui/VariantSwitch';
import { hasLocalSave, resumeLocal, startPractice } from '../launch';
import { safeStorage, sameSpeedIn, useApp } from '../state';
import { ModeIcon } from '../game/Table';

const KEY = 'ba.table';
type BotIndex = 1 | 2 | 3;
/** Siège moteur → place à l'écran (toi en bas). */
const PLACES: { seat: BotIndex; pos: 'left' | 'top' | 'right'; role: string }[] = [
  { seat: 2, pos: 'top', role: 'Partenaire' },
  { seat: 1, pos: 'left', role: 'Adversaire de gauche' },
  { seat: 3, pos: 'right', role: 'Adversaire de droite' },
];
const roleOf = (s: BotIndex) => PLACES.find((p) => p.seat === s)!.role;

/** Forme les 3 sièges à partir de 3 Elo, avec des personnages différents. */
function build(elos: Record<BotIndex, number>): TableSetup {
  const taken: string[] = [];
  const seat = (s: BotIndex): BotSeat => {
    const elo = clampElo(elos[s]);
    const c = characterFor(elo, taken);
    taken.push(c.id);
    return { char: c.id, elo };
  };
  // Le partenaire d'abord : c'est lui qu'on règle le plus souvent
  const p = seat(2);
  const l = seat(1);
  const r = seat(3);
  return [null, l, p, r];
}

function loadSetup(): TableSetup {
  try {
    const raw = safeStorage.get(KEY);
    if (raw) {
      const s = JSON.parse(raw) as TableSetup;
      if (Array.isArray(s) && s.length === 4 && [1, 2, 3].every((i) => charById(s[i]?.char) && typeof s[i]?.elo === 'number')) return s;
    }
  } catch {
    /* réglage illisible : valeurs par défaut */
  }
  return build({ 1: 800, 2: 1200, 3: 800 });
}

const PRESETS: { name: string; hint: string; elos: Record<BotIndex, number> }[] = [
  { name: 'Découverte', hint: 'Tout le monde débute', elos: { 1: 300, 2: 400, 3: 300 } },
  { name: 'Équilibré', hint: 'Tous à 1000', elos: { 1: 1000, 2: 1000, 3: 1000 } },
  { name: 'Coaching', hint: 'Un expert avec toi', elos: { 1: 600, 2: 1800, 3: 600 } },
  { name: 'Défi', hint: 'Adversaires redoutables', elos: { 1: 1800, 2: 1200, 3: 2000 } },
];

export function BotsSetup() {
  const variant = useApp((s) => s.variant);
  const lastMode = useApp((s) => s.lastMode);
  const [picked, setPicked] = useState<ModeId>(() => {
    const m = safeStorage.get('ba.practiceMode');
    return m && m in MODES ? (m as ModeId) : lastMode;
  });
  const mode = sameSpeedIn(picked, variant);
  const [setup, setSetup] = useState<TableSetup>(loadSetup);
  const [sel, setSel] = useState<BotIndex>(2);
  const cur = setup[sel]!;
  const curChar = charById(cur.char)!;

  const save = (s: TableSetup) => {
    setSetup(s);
    safeStorage.set(KEY, JSON.stringify(s));
  };
  const othersTaken = (s: BotIndex) => ([1, 2, 3] as BotIndex[]).filter((i) => i !== s).map((i) => setup[i]!.char);
  const setElo = (elo: number) => {
    const e = clampElo(elo);
    const c = characterFor(e, othersTaken(sel));
    const next = setup.slice() as TableSetup;
    next[sel] = { char: c.id, elo: e };
    save(next);
  };
  const pick = (c: Character) => {
    const next = setup.slice() as TableSetup;
    // Le personnage est déjà assis ailleurs : on échange les places
    const other = ([1, 2, 3] as BotIndex[]).find((i) => i !== sel && setup[i]!.char === c.id);
    if (other) next[other] = setup[sel];
    next[sel] = { char: c.id, elo: c.elo };
    save(next);
  };
  const random = () => {
    const r = () => BOT_ELO_MIN + Math.random() * (BOT_ELO_MAX - BOT_ELO_MIN);
    save(build({ 1: r(), 2: r(), 3: r() }));
  };
  const oppAvg = Math.round((setup[1]!.elo + setup[3]!.elo) / 2);

  return (
    <main className="page band bots">
      <div className="page-head">
        <div>
          <h1>Jouer contre l'IA</h1>
          <p className="muted">Choisis le niveau de ton partenaire et de chaque adversaire. Entraînement : ta cote ne bouge pas.</p>
        </div>
        <VariantSwitch />
      </div>

      <div className="bt-layout">
        <div className="bt-table">
          <div className="bt-felt">
            {PLACES.map((p) => {
              const b = setup[p.seat]!;
              const c = charById(b.char)!;
              return (
                <button key={p.seat} className={`bt-seat ${p.pos}${sel === p.seat ? ' on' : ''}${p.seat === 2 ? ' us' : ' them'}`} onClick={() => setSel(p.seat)} aria-pressed={sel === p.seat}>
                  <CharacterAvatar c={c} size={64} />
                  <span className="bt-name">{c.name}</span>
                  <span className="bt-elo" style={{ ['--tier' as string]: tierFor(b.elo).color }}>
                    {b.elo}
                  </span>
                  <span className="bt-role">{p.role}</span>
                </button>
              );
            })}
            <div className="bt-seat bottom me" aria-hidden="true">
              <span className="bt-me">Toi</span>
            </div>
            <div className="bt-vs">
              <span className="us">Nous · {setup[2]!.elo}</span>
              <span className="them">Eux · moy. {oppAvg}</span>
            </div>
          </div>
        </div>

        <div className="panel bt-panel">
          <div className="bt-cur">
            <CharacterAvatar c={curChar} size={88} />
            <div>
              <span className={`bt-tag ${sel === 2 ? 'us' : 'them'}`}>{roleOf(sel)}</span>
              <h2>{curChar.name}</h2>
              <p className="muted">{curChar.blurb}</p>
            </div>
          </div>

          <div className="bt-slider">
            <div className="bt-slider-head">
              <button className="btn ghost small" onClick={() => setElo(cur.elo - 50)} aria-label="Baisser de 50">
                −
              </button>
              <span className="bt-big">
                <b>{cur.elo}</b> Elo <small>{eloLabel(cur.elo)}</small>
              </span>
              <button className="btn ghost small" onClick={() => setElo(cur.elo + 50)} aria-label="Monter de 50">
                +
              </button>
            </div>
            <input
              type="range"
              min={BOT_ELO_MIN}
              max={BOT_ELO_MAX}
              step={50}
              value={cur.elo}
              onChange={(e) => setElo(Number(e.target.value))}
              aria-label={`Elo de ${curChar.name}`}
              style={{ ['--pct' as string]: `${((cur.elo - BOT_ELO_MIN) / (BOT_ELO_MAX - BOT_ELO_MIN)) * 100}%` }}
            />
            <div className="bt-scale" aria-hidden="true">
              <span>{BOT_ELO_MIN}</span>
              <span>{(BOT_ELO_MIN + BOT_ELO_MAX) / 2}</span>
              <span>{BOT_ELO_MAX}</span>
            </div>
          </div>

          <h3 className="set-h">Personnages</h3>
          <div className="bt-chars">
            {CHARACTERS.map((c) => {
              const at = ([1, 2, 3] as BotIndex[]).find((i) => setup[i]!.char === c.id);
              return (
                <button key={c.id} className={`bt-char${at === sel ? ' on' : ''}${at && at !== sel ? ' used' : ''}`} onClick={() => pick(c)} title={c.blurb}>
                  <CharacterAvatar c={c} size={52} />
                  <b>{c.name}</b>
                  <small>{c.elo}</small>
                  {at && at !== sel && <em>{at === 2 ? 'partenaire' : at === 1 ? 'gauche' : 'droite'}</em>}
                </button>
              );
            })}
          </div>

          <h3 className="set-h">Tables toutes prêtes</h3>
          <div className="bt-presets">
            {PRESETS.map((p) => (
              <button key={p.name} className="btn ghost small" onClick={() => save(build(p.elos))} title={p.hint}>
                {p.name}
              </button>
            ))}
            <button className="btn ghost small" onClick={random}>
              Au hasard
            </button>
          </div>

          <h3 className="set-h">Partie en</h3>
          <div className="seg bt-len" role="tablist" aria-label="Nombre de points">
            {modesOf(variant).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                className={mode === m ? 'on' : ''}
                onClick={() => {
                  setPicked(m);
                  safeStorage.set('ba.practiceMode', m);
                }}
              >
                <ModeIcon id={m} /> {MODES[m].name}
              </button>
            ))}
          </div>

          <button className="cc-btn primary bt-go" onClick={() => startPractice(setup, mode)}>
            <span>
              <b>Lancer la partie</b>
              <small>
                Avec {charById(setup[2]!.char)!.name} contre {charById(setup[1]!.char)!.name} et {charById(setup[3]!.char)!.name}
              </small>
            </span>
          </button>
          {hasLocalSave() && (
            <button className="btn ghost" onClick={resumeLocal}>
              Reprendre la partie en cours
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
