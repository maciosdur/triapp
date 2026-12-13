// Bezpośrednie połączenia z lotnisk (dane: github.com/Jonty/airline-route-data, odświeżane `npm run routes`).
// Plik jest duży, więc ładowany dopiero przy pierwszym użyciu.
import { AIRPORTS } from './airports';

export interface Route {
  to: string;
  minutes: number | null;
  carriers: string[]; // nazwy
}

let cache: Promise<{ routes: Record<string, string>; carriers: Record<string, string> }> | null = null;

function load() {
  cache ??= Promise.all([import('../data/routes.json'), import('../data/carriers.json')])
    .then(([r, c]) => ({ routes: r.default as Record<string, string>, carriers: c.default as Record<string, string> }));
  return cache;
}

/** Bezpośrednie połączenia z danego lotniska (tylko do lotnisk znanych aplikacji), od najkrótszych. */
export async function directRoutes(code: string): Promise<Route[]> {
  const { routes, carriers } = await load();
  const s = routes[code];
  if (!s) return [];
  return s.split(';').map(x => {
    const [to, min, cs] = x.split(',');
    return { to, minutes: min ? Number(min) : null, carriers: cs ? cs.split('+').map(c => carriers[c] ?? c) : [] };
  }).filter(r => AIRPORTS.has(r.to)).sort((a, b) => (a.minutes ?? 9999) - (b.minutes ?? 9999));
}

/** Czy istnieje bezpośrednie połączenie A → B (wg bazy). */
export async function hasDirect(from: string, to: string): Promise<Route | null> {
  return (await directRoutes(from)).find(r => r.to === to) ?? null;
}
