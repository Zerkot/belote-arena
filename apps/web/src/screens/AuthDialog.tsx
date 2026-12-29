import { FormEvent, useState } from 'react';
import { api } from '../api';
import { connect } from '../net';
import { saveSession, store, toast, useApp } from '../state';
import { Dialog } from '../ui/Dialog';

export function AuthDialog() {
  const session = useApp((s) => s.session);
  const upgrading = !!session?.user.isGuest;
  const [tab, setTab] = useState<'login' | 'register'>(upgrading ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => store.set({ authOpen: false });

  async function run(fn: () => Promise<{ token: string; user: any; ratings: any }>) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fn();
      saveSession({ token: r.token, user: r.user, ratings: r.ratings });
      connect();
      close();
      toast(`Bienvenue ${r.user.username}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (upgrading && tab === 'register') return run(() => api.upgrade(username, password));
    return run(() => (tab === 'login' ? api.login(username, password) : api.register(username, password)));
  }

  return (
    <Dialog title={upgrading ? 'Garde ta progression' : 'Rejoindre La Capote'} onClose={close}>
      <div className="seg full" role="tablist">
        <button role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'on' : ''} onClick={() => setTab('login')}>
          Connexion
        </button>
        <button role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'on' : ''} onClick={() => setTab('register')}>
          {upgrading ? 'Créer mon compte' : 'Inscription'}
        </button>
      </div>
      <form className="form" onSubmit={submit}>
        <label htmlFor="auth-user">Pseudo</label>
        <input id="auth-user" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} maxLength={20} />
        <label htmlFor="auth-pass">Mot de passe</label>
        <input
          id="auth-pass"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
          required
          minLength={6}
        />
        {err && <p className="error">{err}</p>}
        <button className="btn gold big" type="submit" disabled={busy}>
          {tab === 'login' ? 'Se connecter' : upgrading ? 'Enregistrer mon compte' : 'Créer mon compte'}
        </button>
      </form>
      {!session && (
        <>
          <div className="or">ou</div>
          <button className="btn ghost full" disabled={busy} onClick={() => run(() => api.guest())}>
            Jouer en invité (parties non classées)
          </button>
        </>
      )}
    </Dialog>
  );
}
