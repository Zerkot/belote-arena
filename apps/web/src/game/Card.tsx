import { Card, RANK_LABEL, SUIT_SYMBOL, Suit, TRUMP_NAME, Trump, isRed, isSuit, rankOf, suitOf } from '@belote/engine';
import { DeckStyle, INK4, cardSvg } from './cardArt';
import { usePrefs } from '../prefs';

export function CardFace({ card, deck, four }: { card: Card; deck?: DeckStyle; four?: boolean }) {
  const p = usePrefs();
  const d = deck ?? p.deck;
  const f = four ?? p.four;
  if (d !== 'epure') {
    return <div className="card art" aria-label={cardName(card)} dangerouslySetInnerHTML={{ __html: cardSvg(card, f) }} />;
  }
  return <PlainFace card={card} four={f} />;
}

function PlainFace({ card, four }: { card: Card; four: boolean }) {
  const r = rankOf(card);
  const s = suitOf(card);
  const face = r === 'J' || r === 'Q' || r === 'K';
  return (
    <div
      className={`card plain ${isRed(s) ? 'red' : 'black'}${face ? ' face' : ''}`}
      style={four ? { color: INK4[s] } : undefined}
      aria-label={cardName(card)}
    >
      <span className="ix tl">
        <b>{RANK_LABEL[r]}</b>
        <i>{SUIT_SYMBOL[s]}</i>
      </span>
      {face ? (
        <span className="court">
          <b>{RANK_LABEL[r]}</b>
          <i>{SUIT_SYMBOL[s]}</i>
        </span>
      ) : (
        <span className="pip">{SUIT_SYMBOL[s]}</span>
      )}
      <span className="ix br">
        <b>{RANK_LABEL[r]}</b>
        <i>{SUIT_SYMBOL[s]}</i>
      </span>
    </div>
  );
}

/** Petite tuile lisible (valeur + couleur en gros) pour montrer une carte en miniature. */
export function CardTile({ card }: { card: Card }) {
  const p = usePrefs();
  const r = rankOf(card);
  const s = suitOf(card);
  return (
    <span
      className={`card-tile ${isRed(s) ? 'red' : 'black'}`}
      style={p.four ? { color: INK4[s] } : undefined}
      aria-label={cardName(card)}
      title={cardName(card)}
    >
      <b>{RANK_LABEL[r]}</b>
      <i>{SUIT_SYMBOL[s]}</i>
    </span>
  );
}

export function CardBack({ small }: { small?: boolean }) {
  return <div className={`card back${small ? ' small' : ''}`} />;
}

const RANK_NAME: Record<string, string> = { '7': 'Sept', '8': 'Huit', '9': 'Neuf', T: 'Dix', J: 'Valet', Q: 'Dame', K: 'Roi', A: 'As' };
const SUIT_FULL: Record<Suit, string> = { S: 'pique', H: 'cœur', D: 'carreau', C: 'trèfle' };
export const cardName = (c: Card) => `${RANK_NAME[rankOf(c)]} de ${SUIT_FULL[suitOf(c)]}`;

/** Symbole de couleur dans l'interface, avec le nom en option (« ♠ Pique ») pour ne jamais confondre. */
export function SuitIcon({ suit, named }: { suit: Suit; named?: boolean }) {
  return (
    <span className={`suit s-${suit} ${isRed(suit) ? 'red' : 'black'}`} title={SUIT_TITLE[suit]}>
      {SUIT_SYMBOL[suit]}
      {named && <span className="suit-name">{SUIT_TITLE[suit]}</span>}
    </span>
  );
}
export const SUIT_TITLE: Record<Suit, string> = { S: 'Pique', H: 'Cœur', D: 'Carreau', C: 'Trèfle' };

/** Atout : symbole de couleur, ou « TA » / « SA » en coinche. */
export function TrumpIcon({ trump, named }: { trump: Trump; named?: boolean }) {
  if (isSuit(trump)) return <SuitIcon suit={trump} named={named} />;
  return (
    <span className="suit txt" title={TRUMP_NAME[trump]}>
      {named ? TRUMP_NAME[trump] : trump}
    </span>
  );
}
