// Logowanie, konto i stan synchronizacji z bazą.
import { useState, type FormEvent } from 'react';
import { cloudConfigured, resetPassword, signIn, signOut, signUp, syncNowManual, updatePassword, useCloud, type SyncStatus } from '../lib/cloud';
import { relativeAge } from '../lib/dates';
import { useData, useUI } from '../lib/store';
import { Icon, Modal } from './ui';

const STATUS: Record<SyncStatus, { text: string; color: string }> = {
  off: { text: 'nie zalogowano', color: 'var(--muted)' },
  loading: { text: 'wczytywanie z konta…', color: 'var(--accent)' },
  saving: { text: 'zapisywanie…', color: 'var(--accent)' },
  synced: { text: 'zapisane na koncie', color: 'var(--ok, #4ade80)' },
  offline: { text: 'offline – zapiszę po powrocie internetu', color: 'var(--warn)' },
  error: { text: 'błąd zapisu', color: 'var(--err, #f87171)' },
};

type Mode = 'in' | 'up' | 'reset';

function AuthForm({ onDone }: { onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null); setMsg(null); setBusy(true);
    try {
      if (mode === 'in') { await signIn(email.trim(), pass); onDone?.(); }
      else if (mode === 'up') {
        const confirm = await signUp(email.trim(), pass);
        if (confirm) setMsg(`Wysłałem link potwierdzający na ${email.trim()}. Kliknij go, a potem zaloguj się tutaj.`);
        else onDone?.();
        setMode('in');
      } else {
        await resetPassword(email.trim());
        setMsg('Jeśli to konto istnieje, dostaniesz maila z linkiem do ustawienia nowego hasła.');
      }
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="col auth-form" onSubmit={submit}>
      <div className="seg-tabs">
        <button type="button" className={mode === 'in' ? 'on' : ''} onClick={() => { setMode('in'); setErr(null); }}>Logowanie</button>
        <button type="button" className={mode === 'up' ? 'on' : ''} onClick={() => { setMode('up'); setErr(null); setMsg(null); }}>Nowe konto</button>
      </div>
      <label className="field"><span>E-mail</span>
        <input className="input" type="email" autoComplete="email" required autoFocus value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      {mode !== 'reset' && (
        <label className="field"><span>Hasło{mode === 'up' ? ' (min. 6 znaków)' : ''}</span>
          <input className="input" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} required minLength={6} value={pass} onChange={e => setPass(e.target.value)} />
        </label>
      )}
      {err && <div className="auth-msg err">{err}</div>}
      {msg && <div className="auth-msg ok">{msg}</div>}
      <button className="btn primary" disabled={busy}>
        {busy ? 'Chwileczkę…' : mode === 'in' ? 'Zaloguj się' : mode === 'up' ? 'Załóż konto' : 'Wyślij link'}
      </button>
      {mode === 'in' && <button type="button" className="linkbtn" onClick={() => { setMode('reset'); setErr(null); }}>Nie pamiętam hasła</button>}
      {mode === 'reset' && <button type="button" className="linkbtn" onClick={() => setMode('in')}>← wróć do logowania</button>}
    </form>
  );
}

/** Ekran startowy, gdy baza jest skonfigurowana, a nikt nie jest zalogowany. */
export function LoginGate() {
  const { ready, session, skipped, setSkipped } = useCloud();
  const hasLocal = useData(s => s.boards.some(b => b.options.length || b.trips.length));
  if (!cloudConfigured || !ready || session || skipped) return null;
  return (
    <div className="login-gate">
      <div className="login-card">
        <div className="logo" style={{ fontSize: 22, justifyContent: 'center' }}>
          <svg className="logo-mark" viewBox="0 0 32 32" style={{ width: 30, height: 30 }}><rect width="32" height="32" rx="9" fill="#8e9dff" /><path d="M7 22 Q16 5 25 17" stroke="#0c0f1d" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeDasharray="0.1 4.4" /><circle cx="7" cy="22" r="3" fill="#0c0f1d" /><circle cx="25" cy="17" r="3" fill="#0c0f1d" /></svg>
          Trapp
        </div>
        <p className="small muted" style={{ textAlign: 'center', margin: '4px 0 14px' }}>
          Zaloguj się, a Twoje loty, trasy i grupy zapiszą się na koncie – na każdym komputerze i telefonie.
        </p>
        <AuthForm />
        {hasLocal && <div className="auth-msg info">Loty zapisane dotąd w tej przeglądarce trafią na Twoje konto po zalogowaniu.</div>}
        <button className="linkbtn" style={{ marginTop: 10 }} onClick={() => setSkipped(true)}>Kontynuuj bez konta (dane tylko w tej przeglądarce)</button>
      </div>
    </div>
  );
}

/** Przycisk konta w górnym pasku. */
export function AccountButton() {
  const { session, status } = useCloud();
  const [open, setOpen] = useState(false);
  const st = STATUS[status];
  return (
    <>
      <button className="btn ghost account-btn" onClick={() => setOpen(true)} title={session ? `${session.user.email} · ${st.text}` : cloudConfigured ? 'Zaloguj się' : 'Konto i zapis danych'}>
        {session ? (
          <>
            <span className="avatar">{(session.user.email ?? '?')[0].toUpperCase()}</span>
            <span className={`sync-dot ${status === 'saving' || status === 'loading' ? 'pulse' : ''}`} style={{ background: st.color }} />
          </>
        ) : (
          <><Icon name="user" /> <span className="hide-md">Zaloguj</span></>
        )}
      </button>
      {open && <AccountModal onClose={() => setOpen(false)} />}
    </>
  );
}

function AccountModal({ onClose }: { onClose: () => void }) {
  const { session, status, error, lastSync } = useCloud();
  const toast = useUI(s => s.toast);
  const boards = useData(s => s.boards);
  const [busy, setBusy] = useState(false);
  const st = STATUS[status];

  if (!cloudConfigured) {
    return (
      <Modal title="Konto i zapis danych" onClose={onClose}>
        <div className="hint">
          Baza danych nie jest jeszcze podłączona, więc dane są tylko w tej przeglądarce. Żeby włączyć logowanie, uzupełnij plik
          <code> .env.local</code> w folderze projektu (adres i klucz projektu Supabase) i uruchom ponownie <code>npm run dev</code>.
          Instrukcja krok po kroku jest w <code>README.md</code>.
        </div>
      </Modal>
    );
  }

  if (!session) {
    return (
      <Modal title="Zaloguj się" onClose={onClose}>
        <AuthForm onDone={onClose} />
      </Modal>
    );
  }

  const n = boards.reduce((s, b) => s + b.options.length, 0);
  return (
    <Modal title="Twoje konto" onClose={onClose} footer={<>
      <button className="btn danger ghost" disabled={busy} onClick={async () => {
        setBusy(true);
        await signOut();
        setBusy(false); onClose();
        toast('Wylogowano – dane są bezpieczne na koncie');
      }}>Wyloguj</button>
      <div className="grow" />
      <button className="btn" disabled={busy} onClick={async () => { setBusy(true); await syncNowManual(); setBusy(false); }}><Icon name="refresh" size={14} /> Synchronizuj teraz</button>
    </>}>
      <div className="row" style={{ gap: 12 }}>
        <span className="avatar big">{(session.user.email ?? '?')[0].toUpperCase()}</span>
        <div className="col" style={{ gap: 2 }}>
          <b>{session.user.email}</b>
          <span className="small" style={{ color: st.color }}><Icon name="cloud" size={12} /> {st.text}{lastSync && status === 'synced' ? ` · ${relativeAge(lastSync)}` : ''}</span>
        </div>
      </div>
      {error && <div className="auth-msg err">{error}</div>}
      <div className="small muted">
        Na koncie: {boards.length} {boards.length === 1 ? 'projekt' : 'projekty'}, {n} lotów. Każda zmiana zapisuje się sama po chwili; inne urządzenia dostają ją, gdy wrócisz do ich karty.
        Kopia jest też w tej przeglądarce, więc bez internetu też możesz pracować.
      </div>
    </Modal>
  );
}

/** Link „zmień hasło” z maila otwiera ten formularz. */
export function PasswordRecovery() {
  const recovery = useCloud(s => s.recovery);
  const toast = useUI(s => s.toast);
  const [pass, setPass] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!recovery) return null;
  const close = () => useCloud.setState({ recovery: false });
  return (
    <Modal title="Ustaw nowe hasło" onClose={close}>
      <form className="col auth-form" onSubmit={async e => {
        e.preventDefault();
        try { await updatePassword(pass); close(); toast('Hasło zmienione'); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
      }}>
        <label className="field"><span>Nowe hasło</span>
          <input className="input" type="password" autoComplete="new-password" minLength={6} required autoFocus value={pass} onChange={e => setPass(e.target.value)} />
        </label>
        {err && <div className="auth-msg err">{err}</div>}
        <button className="btn primary">Zapisz hasło</button>
      </form>
    </Modal>
  );
}
