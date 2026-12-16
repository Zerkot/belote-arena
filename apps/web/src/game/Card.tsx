import { Card, RANK_LABEL, SUIT_SYMBOL, Suit, isRed, rankOf, suitOf } from '@belote/engine';

export function CardFace({ card }: { card: Card }) {
  const r = rankOf(card);
  const s = suitOf(card);
  const face = r === 'J' || r === 'Q' || r === 'K';
  return (
    <div className={`card ${isRed(s) ? 'red' : 'black'}${face ? ' face' : ''}`} aria-label={cardName(card)}>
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

export function CardBack({ small }: { small?: boolean }) {
  return <div className={`card back${small ? ' small' : ''}`} />;
}

const RANK_NAME: Record<string, string> = { '7': 'Sept', '8': 'Huit', '9': 'Neuf', T: 'Dix', J: 'Valet', Q: 'Dame', K: 'Roi', A: 'As' };
const SUIT_FULL: Record<Suit, string> = { S: 'pique', H: 'cœur', D: 'carreau', C: 'trèfle' };
export const cardName = (c: Card) => `${RANK_NAME[rankOf(c)]} de ${SUIT_FULL[suitOf(c)]}`;

export function SuitIcon({ suit }: { suit: Suit }) {
  return <span className={`suit ${isRed(suit) ? 'red' : 'black'}`}>{SUIT_SYMBOL[suit]}</span>;
}
