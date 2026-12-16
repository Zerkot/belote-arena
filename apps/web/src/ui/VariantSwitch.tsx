import { VARIANTS, VARIANT_NAME } from '@belote/engine';
import { setVariant, useApp } from '../state';

/** Bascule Belote / Coinche, partagée par toutes les pages. */
export function VariantSwitch({ big }: { big?: boolean }) {
  const variant = useApp((s) => s.variant);
  return (
    <div className={`variant-switch${big ? ' big' : ''}`} role="tablist" aria-label="Variante">
      {VARIANTS.map((v) => (
        <button key={v} role="tab" aria-selected={variant === v} className={variant === v ? 'on' : ''} onClick={() => setVariant(v)}>
          {VARIANT_NAME[v]}
        </button>
      ))}
    </div>
  );
}
