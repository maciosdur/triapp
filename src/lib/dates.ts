// Daty trzymamy jako 'YYYY-MM-DD' i liczymy w UTC, żeby uniknąć problemów ze strefami czasowymi.

const DAY = 86400000;

export function toDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function today(): string {
  const n = new Date();
  return toISO(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())));
}

export function addDays(iso: string, n: number): string {
  return toISO(new Date(toDate(iso).getTime() + n * DAY));
}

export function diffDays(a: string, b: string): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY);
}

export function isValidISO(s: string | undefined | null): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = toDate(s);
  return !isNaN(d.getTime()) && toISO(d) === s;
}

export function maxDate(a: string, b: string) { return a > b ? a : b; }
export function minDate(a: string, b: string) { return a < b ? a : b; }

const MONTHS_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const WEEKDAYS = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

export function monthName(m: number) { return MONTHS[m]; }

export function weekday(iso: string) { return WEEKDAYS[toDate(iso).getUTCDay()]; }

export function fmt(iso: string, withYear = false): string {
  const d = toDate(iso);
  const s = `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
  return withYear ? `${s} ${d.getUTCFullYear()}` : s;
}

export function fmtWeekday(iso: string): string {
  return `${weekday(iso)}, ${fmt(iso)}`;
}

export function fmtRange(a: string, b: string): string {
  if (a === b) return fmt(a);
  const da = toDate(a), db = toDate(b);
  if (da.getUTCMonth() === db.getUTCMonth() && da.getUTCFullYear() === db.getUTCFullYear())
    return `${da.getUTCDate()}–${db.getUTCDate()} ${MONTHS_SHORT[db.getUTCMonth()]}`;
  return `${fmt(a)} – ${fmt(b)}`;
}

/** Dni pomiędzy a i b włącznie. */
export function eachDay(a: string, b: string): string[] {
  const out: string[] = [];
  for (let d = a; d <= b && out.length < 1000; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Pierwszy dzień miesiąca; przyjmuje 'YYYY-MM' lub 'YYYY-MM-DD'. */
export function monthStart(iso: string) { return iso.slice(0, 7) + '-01'; }

export function monthEnd(iso: string) {
  const d = toDate(monthStart(iso));
  return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/** Uzupełnia rok dla daty bez roku: wybiera najbliższy przyszły termin. */
export function inferYear(day: number, month: number, ref = today()): string | null {
  const y = Number(ref.slice(0, 4));
  for (const yy of [y, y + 1]) {
    const iso = `${yy}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (isValidISO(iso) && diffDays(ref, iso) >= -30) return iso;
  }
  return null;
}

export function relativeAge(isoDateTime: string): string {
  const days = Math.floor((Date.now() - new Date(isoDateTime).getTime()) / DAY);
  if (days <= 0) return 'dziś';
  if (days === 1) return 'wczoraj';
  if (days < 7) return `${days} dni temu`;
  if (days < 30) return `${Math.floor(days / 7)} tyg. temu`;
  return `${Math.floor(days / 30)} mies. temu`;
}

export function ageDays(isoDateTime: string): number {
  return (Date.now() - new Date(isoDateTime).getTime()) / DAY;
}
