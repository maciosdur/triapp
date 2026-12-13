// Trasa jako lista miast. Loty między kolejnymi miastami są dobierane automatycznie z zapisanych opcji
// (najtańsza kombinacja zgodna z długością pobytu i wymaganymi datami), chyba że wybrano je ręcznie.
import { AIRPORTS, distanceKm, isSameCity } from './airports';
import { addDays, maxDate, minDate, today } from './dates';
import { arrivalDate, feasibleWindow, type Ctx } from './planner';
import type { Option, Trip, TripLeg, TripStop } from './types';

export interface SegFit { option: Option; lo: string; hi: string }

export interface SegView {
  /** Indeks przystanku docelowego (dla powrotu: stops.length). */
  stop: number;
  from: string;
  to: string;
  loop: boolean;
  option: Option | null;
  date: string | null;
  arrive: string | null;
  pinned: boolean;
  /** Wszystkie zapisane loty na tym odcinku (bez względu na termin). */
  all: Option[];
  /** Loty pasujące terminem do poprzedniego odcinka. */
  fits: SegFit[];
  /** Przybliżony dzień wylotu – do linków wyszukiwarek, gdy nie ma lotu. */
  approx: string;
}

export interface TripResolution {
  segs: SegView[];
  legs: TripLeg[];
  /** Brakujące odcinki (bez zapisanego lotu). */
  gaps: number;
}

const near = (a: string, b: string, km: number) => a === b || isSameCity(a, b) || distanceKm(a, b) <= km;

/** Czy lot pasuje do odcinka from → to (z tolerancją dojazdu). */
export function segMatcher(from: string, to: string, loop: Trip['loop'], ctx: Ctx) {
  const country = AIRPORTS.get(to)?.country;
  return (o: Option) =>
    near(o.from, from, ctx.transferKm) &&
    (loop === 'country' ? AIRPORTS.get(o.to)?.country === country || near(o.to, to, ctx.transferKm) : near(o.to, to, ctx.transferKm));
}

interface Prev { code: string; date: string; time?: string; known: boolean }
interface Choice { option: Option | null; date: string | null }
interface Best { score: number; choices: Choice[] }

const GAP = 1e10, UNKNOWN = 1e7;

export function resolveTrip(trip: Trip, ctx: Ctx): TripResolution {
  const stops = trip.stops;
  const byId = new Map(ctx.options.map(o => [o.id, o]));
  type Seg = { stop: number; from: string; to: string; loop: boolean; pin?: { optionId: string; date?: string }; mustTo?: string; mustFrom?: string };
  const segDefs: Seg[] = [];
  for (let i = 1; i < stops.length; i++) {
    segDefs.push({
      stop: i, from: stops[i - 1].code, to: stops[i].code, loop: false,
      pin: stops[i].optionId ? { optionId: stops[i].optionId!, date: stops[i].date } : undefined,
      mustTo: stops[i - 1].mustTo, mustFrom: stops[i].mustFrom,
    });
  }
  const loop = trip.loop && trip.loop !== 'none' && stops.length >= 2 ? trip.loop : null;
  if (loop) {
    segDefs.push({ stop: stops.length, from: stops[stops.length - 1].code, to: stops[0].code, loop: true, pin: trip.loopPin, mustTo: stops[stops.length - 1].mustTo });
  }
  const all = segDefs.map(s => {
    const m = segMatcher(s.from, s.to, s.loop ? loop! : 'none', ctx);
    return ctx.options.filter(m).sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));
  });

  const startLo = trip.startFrom ?? today();
  const startHi = trip.startTo;

  /** Okno wylotu dla lotu `o` po poprzednim odcinku. */
  const windowFor = (k: number, o: Option, prev: Prev | null): { lo: string; hi: string } | null => {
    const s = segDefs[k];
    let lo: string, hi: string;
    if (!prev) {
      lo = maxDate(o.dateFrom, startLo);
      if (s.mustTo) lo = maxDate(lo, s.mustTo);
      hi = startHi ? minDate(o.dateTo, startHi) : o.dateTo;
    } else if (!prev.known) {
      lo = maxDate(o.dateFrom, prev.date);
      if (s.mustTo) lo = maxDate(lo, s.mustTo);
      hi = o.dateTo;
    } else {
      const w = feasibleWindow(prev.code, prev.date, prev.time, o, ctx, s.mustTo);
      if (!w) return null;
      lo = w.lo; hi = w.hi;
    }
    // muszę być w celu najpóźniej w dniu mustFrom
    if (s.mustFrom) hi = minDate(hi, addDays(s.mustFrom, -(o.arrDayShift ?? 0)));
    return lo <= hi ? { lo, hi } : null;
  };

  const approxAfter = (prev: Prev | null, k: number): string => {
    const s = segDefs[k];
    let d = prev ? (prev.known ? addDays(prev.date, ctx.minStay) : prev.date) : startLo < today() ? addDays(today(), 30) : startLo;
    if (!prev && !trip.startFrom) d = addDays(today(), 30);
    if (s.mustTo) d = maxDate(d, s.mustTo);
    return d;
  };

  const memo = new Map<string, Best>();
  const used = new Set<string>();
  let nodes = 0;

  const solve = (k: number, prev: Prev | null): Best => {
    if (k >= segDefs.length) return { score: 0, choices: [] };
    const key = `${k}|${prev ? `${prev.code}|${prev.date}|${prev.time ?? ''}|${prev.known}` : '-'}|${[...used].sort().join(',')}`;
    const hit = memo.get(key);
    if (hit) return hit;
    nodes++;
    const s = segDefs[k];
    let best: Best | null = null;
    const consider = (o: Option, date: string, extra = 0) => {
      used.add(o.id);
      const arr = arrivalDate(o, date);
      const rest = solve(k + 1, { code: o.to, date: arr, time: o.arrTime, known: true });
      used.delete(o.id);
      const p = ctx.price(o);
      const score = rest.score + (p == null ? UNKNOWN : p) + extra;
      if (!best || score < best.score) best = { score, choices: [{ option: o, date }, ...rest.choices] };
    };
    const pinned = s.pin && byId.get(s.pin.optionId);
    if (pinned) {
      const w = windowFor(k, pinned, prev);
      const date = s.pin!.date ?? (w ? w.lo : prev ? maxDate(pinned.dateFrom, minDate(pinned.dateTo, prev.date)) : pinned.dateFrom);
      consider(pinned, date);
    } else if (nodes < 40000) {
      for (const o of all[k]) {
        if (used.has(o.id)) continue;
        const w = windowFor(k, o, prev);
        if (!w) continue;
        consider(o, w.lo);
        // przy wymaganym terminie w celu – spróbuj też przylotu jak najbliżej tego terminu
        if (w.hi !== w.lo && (s.mustFrom || segDefs[k + 1]?.mustTo)) consider(o, w.hi, 0.5);
      }
    }
    // brak lotu na tym odcinku – trasa idzie dalej z szacowaną datą
    const gapNext: Prev = { code: s.to, date: approxAfter(prev, k), known: false };
    const rest = solve(k + 1, gapNext);
    const gapScore = rest.score + GAP;
    if (!best || gapScore < (best as Best).score) best = { score: gapScore, choices: [{ option: null, date: null }, ...rest.choices] };
    memo.set(key, best!);
    return best!;
  };

  const res = solve(0, null);

  const segs: SegView[] = [];
  const legs: TripLeg[] = [];
  let prev: Prev | null = null;
  let gaps = 0;
  segDefs.forEach((s, k) => {
    const c = res.choices[k] ?? { option: null, date: null };
    const fits: SegFit[] = [];
    for (const o of all[k]) {
      const w = windowFor(k, o, prev);
      if (w) fits.push({ option: o, ...w });
    }
    fits.sort((a, b) => (ctx.price(a.option) ?? 1e9) - (ctx.price(b.option) ?? 1e9));
    const approx = c.date ?? approxAfter(prev, k);
    const arrive = c.option && c.date ? arrivalDate(c.option, c.date) : null;
    segs.push({
      stop: s.stop, from: s.from, to: s.to, loop: s.loop, option: c.option, date: c.date, arrive,
      pinned: !!(s.pin && byId.get(s.pin.optionId)), all: all[k], fits, approx,
    });
    if (c.option && c.date) legs.push({ optionId: c.option.id, date: c.date });
    else gaps++;
    prev = c.option && arrive ? { code: c.option.to, date: arrive, time: c.option.arrTime, known: true } : { code: s.to, date: approxAfter(prev, k), known: false };
  });
  // brakujące odcinki przed pierwszym znanym lotem: szacuj wstecz od niego, a nie od „dziś”
  if (!trip.startFrom) {
    const firstKnown = segs.findIndex(sg => sg.date);
    for (let k = firstKnown - 1; k >= 0 && firstKnown > 0; k--) {
      const est = addDays(segs[firstKnown].date!, -ctx.minStay * (firstKnown - k));
      segs[k] = { ...segs[k], approx: maxDate(est, today()) };
    }
  }
  return { segs, legs, gaps };
}

/** Zamienia łańcuch odcinków (np. z automatycznego planera) na listę przystanków z wybranymi lotami. */
export function stopsFromLegs(legs: TripLeg[], options: Option[]): TripStop[] {
  const byId = new Map(options.map(o => [o.id, o]));
  const stops: TripStop[] = [];
  for (const l of legs) {
    const o = byId.get(l.optionId);
    if (!o) continue;
    if (!stops.length) stops.push({ code: o.from });
    stops.push({ code: o.to, optionId: o.id, date: l.date });
  }
  return stops;
}

/** Nazwa trasy z kolejnych miast: „Kraków → Neapol → Ateny”. */
export function tripTitle(codes: string[]): string {
  const names = codes.map(c => AIRPORTS.get(c)?.city ?? c).filter((c, i, a) => i === 0 || c !== a[i - 1]);
  const s = names.join(' → ');
  return s.length > 60 ? s.slice(0, 57) + '…' : s;
}
