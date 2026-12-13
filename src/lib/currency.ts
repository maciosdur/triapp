// Kursy: ile PLN kosztuje 1 jednostka waluty. Wartości zapasowe, nadpisywane kursami z api.frankfurter.app.
export const FALLBACK_RATES: Record<string, number> = {
  PLN: 1, EUR: 4.25, USD: 3.75, GBP: 5.0, CHF: 4.6, CZK: 0.17, HUF: 0.0108, RON: 0.85, BGN: 2.17,
  SEK: 0.38, NOK: 0.36, DKK: 0.57, TRY: 0.095, ISK: 0.029, RSD: 0.036, GEL: 1.4, MAD: 0.4, AED: 1.02,
};

export const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'CHF', 'CZK', 'HUF', 'RON', 'BGN', 'SEK', 'NOK', 'DKK', 'TRY'];

export type Rates = Record<string, number>;

export function convert(amount: number, from: string, to: string, rates: Rates): number {
  if (from === to) return amount;
  const a = rates[from] ?? FALLBACK_RATES[from];
  const b = rates[to] ?? FALLBACK_RATES[to];
  if (!a || !b) return amount;
  return (amount * a) / b;
}

export async function fetchRates(): Promise<Rates | null> {
  for (const host of ['/fx/v1', 'https://api.frankfurter.dev/v1']) {
    try {
      const r = await fetch(`${host}/latest?base=PLN`);
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) continue;
      const j = await r.json();
      const out: Rates = { PLN: 1 };
      for (const [k, v] of Object.entries(j.rates as Record<string, number>)) out[k] = 1 / v;
      return out;
    } catch { /* spróbuj następnego */ }
  }
  return null;
}

const SYMBOLS: Record<string, string> = { PLN: 'zł', EUR: '€', USD: '$', GBP: '£' };

export function money(amount: number | null | undefined, cur: string): string {
  if (amount == null || !isFinite(amount)) return '?';
  const n = Math.round(amount);
  const s = n.toLocaleString('pl-PL');
  const sym = SYMBOLS[cur] ?? cur;
  return cur === 'PLN' ? `${s} ${sym}` : cur in SYMBOLS ? `${sym}${s}` : `${s} ${sym}`;
}
