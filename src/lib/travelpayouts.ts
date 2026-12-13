import { resolveCode } from './airports';
import { monthEnd, monthStart } from './dates';

export interface TPTicket {
  origin: string;
  destination: string;
  price: number;
  date: string;
  airline?: string;
  transfers?: number;
  link?: string;
}

class AuthError extends Error {}

async function tp(path: string, token: string): Promise<any> {
  const sep = path.includes('?') ? '&' : '?';
  const urls = [`/tp${path}${sep}token=${encodeURIComponent(token)}`, `https://api.travelpayouts.com${path}${sep}token=${encodeURIComponent(token)}`];
  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: { 'X-Access-Token': token } });
      if (r.status === 401 || r.status === 403) throw new AuthError('Nieprawidłowy token Travelpayouts – sprawdź go w Ustawieniach.');
      if (r.status === 429) throw new AuthError('Przekroczono limit zapytań Travelpayouts – spróbuj za chwilę.');
      const ct = r.headers.get('content-type') ?? '';
      if (!ct.includes('json')) { lastErr = new Error(`Brak odpowiedzi JSON (${r.status})`); continue; }
      const j = await r.json();
      if (!r.ok || j.success === false) throw new Error(j.error || j.message || `Błąd API (${r.status})`);
      return j;
    } catch (e) {
      if (e instanceof AuthError) throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Nie udało się połączyć z Travelpayouts');
}

function toTicket(x: any): TPTicket | null {
  const origin = resolveCode(x.origin_airport) ?? resolveCode(x.origin);
  const destination = resolveCode(x.destination_airport) ?? resolveCode(x.destination);
  if (!origin || !destination || !x.price) return null;
  return {
    origin, destination, price: Number(x.price), date: String(x.departure_at).slice(0, 10),
    airline: x.airline, transfers: x.transfers, link: x.link ? `https://www.aviasales.com${x.link}` : undefined,
  };
}

/** Najtańsze bilety z danego miasta w danym miesiącu (do różnych miejsc). */
export async function cheapestFrom(origin: string, month: string, token: string, currency = 'pln', directOnly = false): Promise<TPTicket[]> {
  const j = await tp(`/aviasales/v3/prices_for_dates?origin=${origin}&departure_at=${month.slice(0, 7)}&one_way=true&direct=${directOnly}&sorting=price&limit=1000&currency=${currency.toLowerCase()}`, token);
  const best = new Map<string, TPTicket>();
  for (const x of j.data ?? []) {
    const t = toTicket(x);
    if (!t) continue;
    const p = best.get(t.destination);
    if (!p || t.price < p.price) best.set(t.destination, t);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}

/** Najniższa cena na każdy dzień miesiąca dla trasy. */
export async function calendar(origin: string, destination: string, month: string, token: string, currency = 'pln'): Promise<Record<string, TPTicket>> {
  const j = await tp(`/aviasales/v3/grouped_prices?origin=${origin}&destination=${destination}&departure_at=${month.slice(0, 7)}&group_by=departure_at&currency=${currency.toLowerCase()}`, token);
  const out: Record<string, TPTicket> = {};
  const a = monthStart(month), b = monthEnd(month);
  for (const [day, x] of Object.entries(j.data ?? {})) {
    const t = toTicket({ ...(x as any), origin: (x as any).origin ?? origin, destination: (x as any).destination ?? destination });
    if (t && day >= a && day <= b) out[day] = t;
  }
  return out;
}
