import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { App } from './App';
import { LocalGame, LocalSave } from './game/local';
import { setHotSave } from './launch';
import { store } from './state';
import './styles.css';

interface Hot {
  data?: { local?: LocalSave };
  ready?: (fn: (data: { local?: LocalSave }) => void) => void;
  snapshot?: (fn: () => unknown) => void;
}
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function start(data: { local?: LocalSave } = {}) {
  if (data.local) setHotSave(data.local);
  createRoot(document.getElementById('root')!).render(
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>,
  );
}

hot?.snapshot?.(() => {
  const g = store.get().game;
  return g instanceof LocalGame && !g.get()?.over ? { local: g.save() } : {};
});
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
