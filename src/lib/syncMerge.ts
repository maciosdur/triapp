// Łączenie danych z przeglądarki i z konta (bez zależności od Supabase – łatwe do testów).
import type { Board, Settings } from './types';

/** Część stanu zapisywana w bazie (token Travelpayouts i kursy walut zostają tylko w przeglądarce). */
export interface CloudData {
  v: 1;
  boards: Board[];
  activeId: string;
  activeTripId: string | null;
  settings: Omit<Settings, 'tpToken'>;
  deletedBoards: string[];
}

/** Łączy dwie wersje: projekty po id, z dwóch tych samych wygrywa nowsza zmiana; usunięte nie wracają. */
export function mergeData(local: CloudData, remote: CloudData, localSettingsWin = false): CloudData {
  const deleted = new Set([...(local.deletedBoards ?? []), ...(remote.deletedBoards ?? [])]);
  const byId = new Map<string, Board>();
  for (const b of remote.boards) if (!deleted.has(b.id)) byId.set(b.id, b);
  for (const b of local.boards) {
    if (deleted.has(b.id)) continue;
    const r = byId.get(b.id);
    // pusty projekt startowy z nowej przeglądarki nie zastępuje niczego i nie dokleja się do konta
    if (!r && !b.options.length && !b.trips.length && !(b.watch?.length) && remote.boards.length) continue;
    if (!r || (b.updatedAt ?? '') > (r.updatedAt ?? '')) byId.set(b.id, b);
  }
  // kolejność: jak w bazie, nowe lokalne na końcu
  const order = [...remote.boards.map(b => b.id), ...local.boards.map(b => b.id)];
  const boards = [...new Set(order)].map(id => byId.get(id)).filter((b): b is Board => !!b);
  const activeId = boards.some(b => b.id === local.activeId) ? local.activeId : boards[0]?.id ?? local.activeId;
  return {
    v: 1, boards, activeId,
    activeTripId: activeId === local.activeId ? local.activeTripId : null,
    settings: localSettingsWin ? { ...remote.settings, ...local.settings } : { ...local.settings, ...remote.settings },
    deletedBoards: [...deleted].slice(-200),
  };
}

