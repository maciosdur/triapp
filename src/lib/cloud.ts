// Konto użytkownika i synchronizacja danych z bazą Supabase.
// Dane: jeden wiersz `user_state` na użytkownika (cały stan aplikacji jako JSON) – patrz supabase/schema.sql.
// Lokalna kopia w przeglądarce zostaje (aplikacja działa też offline); zmiany idą do bazy po ~1,5 s.
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { mergeData, type CloudData } from './syncMerge';
export { mergeData, type CloudData };
import { useData } from './store';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloudConfigured = !!(URL && KEY && /^https:\/\//.test(URL));
export const supabase: SupabaseClient | null = cloudConfigured ? createClient(URL!, KEY!) : null;

const OWNER_KEY = 'trapp-sync-owner';   // czyje dane są w przeglądarce
const DIRTY_KEY = 'trapp-sync-dirty';   // są zmiany jeszcze niewysłane do bazy
const SKIP_KEY = 'trapp-no-account';    // „kontynuuj bez konta” w tej sesji

export type SyncStatus = 'off' | 'loading' | 'synced' | 'saving' | 'offline' | 'error';

interface CloudState {
  ready: boolean;
  session: Session | null;
  status: SyncStatus;
  error: string | null;
  lastSync: string | null;
  skipped: boolean;
  /** Otwarto link „zmień hasło” z maila. */
  recovery: boolean;
  setSkipped: (v: boolean) => void;
}

export const useCloud = create<CloudState>(set => ({
  ready: !cloudConfigured,
  session: null,
  status: 'off',
  error: null,
  lastSync: null,
  skipped: sessionStorage.getItem(SKIP_KEY) === '1',
  recovery: false,
  setSkipped: v => { if (v) sessionStorage.setItem(SKIP_KEY, '1'); else sessionStorage.removeItem(SKIP_KEY); set({ skipped: v }); },
}));

function snapshot(): CloudData {
  const s = useData.getState();
  const { tpToken: _t, ...settings } = s.settings;
  return { v: 1, boards: s.boards, activeId: s.activeId, activeTripId: s.activeTripId, settings, deletedBoards: s.deletedBoards };
}

let applying = false;
function apply(d: CloudData) {
  applying = true;
  const cur = useData.getState();
  const boards = d.boards.length ? d.boards : cur.boards;
  useData.setState({
    boards,
    activeId: boards.some(b => b.id === d.activeId) ? d.activeId : boards[0].id,
    activeTripId: d.activeTripId,
    settings: { ...cur.settings, ...d.settings, tpToken: cur.settings.tpToken },
    deletedBoards: d.deletedBoards ?? [],
  });
  applying = false;
}

const same = (a: CloudData, b: CloudData) =>
  JSON.stringify([a.boards, a.settings, a.deletedBoards ?? []]) === JSON.stringify([b.boards, b.settings, b.deletedBoards ?? []]);

let remoteStamp: string | null = null; // updated_at wiersza, który ostatnio widzieliśmy
let timer: ReturnType<typeof setTimeout> | null = null;
let busy: Promise<void> | null = null;

const setStatus = (status: SyncStatus, error: string | null = null) =>
  useCloud.setState(s => ({ status, error, lastSync: status === 'synced' ? new Date().toISOString() : s.lastSync }));

async function fetchRemote(uid: string): Promise<{ data: CloudData; at: string } | null> {
  const { data, error } = await supabase!.from('user_state').select('data, updated_at').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  return data ? { data: data.data as CloudData, at: data.updated_at as string } : null;
}

async function upload(uid: string, d: CloudData) {
  const at = new Date().toISOString();
  const { error } = await supabase!.from('user_state').upsert({ user_id: uid, data: d, updated_at: at, device: navigator.userAgent.slice(0, 120) });
  if (error) throw error;
  remoteStamp = at;
  localStorage.removeItem(DIRTY_KEY);
}

/** Pobiera dane z bazy, łączy z lokalnymi i (jeśli trzeba) odsyła wynik. */
async function syncNow(uid: string, opts: { force?: boolean } = {}) {
  if (busy) { await busy; }
  busy = (async () => {
    try {
      const local = snapshot();
      const owner = localStorage.getItem(OWNER_KEY);
      const dirty = localStorage.getItem(DIRTY_KEY) === '1';
      const remote = await fetchRemote(uid);
      if (!remote) {
        // pierwsze logowanie: obecne dane z przeglądarki zakładają konto w bazie
        setStatus('saving');
        await upload(uid, local);
      } else if (!opts.force && remote.at === remoteStamp && !dirty) {
        // nic nowego
      } else {
        // dane innego konta w tej przeglądarce nie mieszają się z Twoimi
        const merged = owner && owner !== uid ? remote.data : mergeData(local, remote.data, dirty);
        apply(merged);
        remoteStamp = remote.at;
        if (!same(merged, remote.data)) { setStatus('saving'); await upload(uid, merged); }
        else localStorage.removeItem(DIRTY_KEY);
      }
      localStorage.setItem(OWNER_KEY, uid);
      setStatus('synced');
    } catch (e) {
      const m = (e as { message?: string })?.message ?? String(e);
      setStatus(navigator.onLine ? 'error' : 'offline', plError(m));
    } finally {
      busy = null;
    }
  })();
  return busy;
}

function schedulePush() {
  const uid = useCloud.getState().session?.user.id;
  if (!uid) return;
  localStorage.setItem(DIRTY_KEY, '1');
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void syncNow(uid); }, 1500);
}

let started = false;
/** Uruchamia logowanie i synchronizację (raz, przy starcie aplikacji). */
export function startCloud() {
  if (!supabase || started) return;
  started = true;

  supabase.auth.onAuthStateChange((event, session) => {
    const prev = useCloud.getState().session;
    useCloud.setState({ session, ready: true, ...(event === 'PASSWORD_RECOVERY' ? { recovery: true } : {}) });
    if (!session) { setStatus('off'); return; }
    if (event === 'TOKEN_REFRESHED') return;
    if (!prev || prev.user.id !== session.user.id) {
      setStatus('loading');
      // poza callbackiem – Supabase nie lubi zapytań wewnątrz onAuthStateChange
      setTimeout(() => void syncNow(session.user.id, { force: true }), 0);
    }
  });

  // każda zmiana danych → zapis do bazy z opóźnieniem
  useData.subscribe((s, p) => {
    if (applying) return;
    if (s.boards !== p.boards || s.settings !== p.settings || s.activeId !== p.activeId || s.deletedBoards !== p.deletedBoards) schedulePush();
  });

  // powrót do karty / co minutę: sprawdź, czy inne urządzenie czegoś nie zmieniło
  const check = () => {
    const uid = useCloud.getState().session?.user.id;
    if (uid && !timer && document.visibilityState === 'visible') void syncNow(uid);
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  setInterval(check, 60_000);
  // zamykanie karty tuż po zmianie – przeglądarka zapyta, czy na pewno (zmiana jest i tak w lokalnej kopii)
  window.addEventListener('beforeunload', e => { if (timer || useCloud.getState().status === 'saving') e.preventDefault(); });
}

export async function syncNowManual() {
  const uid = useCloud.getState().session?.user.id;
  if (uid) await syncNow(uid, { force: true });
}

const PL_ERRORS: [RegExp, string][] = [
  [/invalid login credentials/i, 'Zły e-mail albo hasło.'],
  [/email not confirmed/i, 'Najpierw potwierdź adres – kliknij link w mailu od Supabase.'],
  [/user already registered/i, 'To konto już istnieje – zaloguj się.'],
  [/password should be at least/i, 'Hasło musi mieć co najmniej 6 znaków.'],
  [/rate limit|too many/i, 'Za dużo prób – odczekaj chwilę.'],
  [/failed to fetch|network/i, 'Brak połączenia z bazą – sprawdź internet.'],
  [/unable to validate email|invalid email/i, 'Niepoprawny adres e-mail.'],
  [/permission denied|42501/i, 'Baza nie pozwala na zapis – uruchom w Supabase (SQL Editor) cały plik supabase/schema.sql jeszcze raz.'],
  [/relation .* does not exist|could not find the table/i, 'W bazie brakuje tabeli – uruchom w Supabase (SQL Editor) plik supabase/schema.sql.'],
];
export const plError = (m: string) => PL_ERRORS.find(([r]) => r.test(m))?.[1] ?? m;

export async function signIn(email: string, password: string) {
  const { error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error) throw new Error(plError(error.message));
}

/** Zwraca true, gdy trzeba jeszcze potwierdzić e-mail. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase!.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
  if (error) throw new Error(plError(error.message));
  return !data.session;
}

export async function resetPassword(email: string) {
  const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  if (error) throw new Error(plError(error.message));
}

export async function updatePassword(password: string) {
  const { error } = await supabase!.auth.updateUser({ password });
  if (error) throw new Error(plError(error.message));
}

/** Wylogowanie: najpierw wysyła niezapisane zmiany, potem czyści dane z tej przeglądarki. */
export async function signOut() {
  const uid = useCloud.getState().session?.user.id;
  if (timer) { clearTimeout(timer); timer = null; }
  if (uid && localStorage.getItem(DIRTY_KEY) === '1') await syncNow(uid);
  await supabase!.auth.signOut();
  localStorage.removeItem(OWNER_KEY);
  localStorage.removeItem(DIRTY_KEY);
  remoteStamp = null;
  applying = true;
  useData.setState({ boards: [{ id: Math.random().toString(36).slice(2, 10), name: 'Moja podróż', options: [], trips: [], cities: {}, watch: [], createdAt: new Date().toISOString() }], activeTripId: null, deletedBoards: [] });
  useData.setState(s => ({ activeId: s.boards[0].id }));
  applying = false;
}
