import { useMemo } from 'react';
import { distanceKm } from './airports';
import { priceScale } from './colors';
import { money } from './currency';
import { fmtRange, today } from './dates';
import { nextCandidates, type Ctx } from './planner';
import { useBoard, useData, usePriceFn, useUI } from './store';
import type { Option, Trip } from './types';
import { optionInView, optionPasses } from './filters';
import { resolveTrip, type TripResolution } from './tripPlan';

export interface PairGroup {
  key: string;
  from: string;
  to: string;
  options: Option[];
  min: number | null;
  minDate: string;
  maxDate: string;
  km: number;
  modes: Set<string>;
  /** Lotniska po drodze najtańszej opcji (lot z przesiadkami): [skąd, …przesiadki, dokąd]. */
  path?: string[];
}

/** Kolejne lotniska lotu z przesiadkami albo null dla lotu bezpośredniego. */
export function optionPath(o: Option): string[] | null {
  const s = o.segments;
  return s && s.length > 1 ? [s[0].from, ...s.map(x => x.to)] : null;
}

export function groupPairs(options: Option[], price: (o: Option) => number | null): PairGroup[] {
  const m = new Map<string, PairGroup>();
  for (const o of options) {
    const key = `${o.from}>${o.to}`;
    let g = m.get(key);
    if (!g) {
      g = { key, from: o.from, to: o.to, options: [], min: null, minDate: o.dateFrom, maxDate: o.dateTo, km: distanceKm(o.from, o.to), modes: new Set() };
      m.set(key, g);
    }
    g.options.push(o);
    g.modes.add(o.mode);
    const p = price(o);
    if (p != null && (g.min == null || p < g.min)) g.min = p;
    if (o.dateFrom < g.minDate) g.minDate = o.dateFrom;
    if (o.dateTo > g.maxDate) g.maxDate = o.dateTo;
  }
  for (const g of m.values()) {
    g.options.sort((a, b) => a.dateFrom.localeCompare(b.dateFrom) || (price(a) ?? 1e9) - (price(b) ?? 1e9));
    const best = [...g.options].sort((a, b) => (price(a) ?? 1e9) - (price(b) ?? 1e9))[0];
    g.path = (best && optionPath(best)) ?? undefined;
  }
  return [...m.values()];
}

/** Wspólne wyliczenia dla mapy, listy i osi czasu. */
export function useDerived() {
  const board = useBoard();
  const settings = useData(s => s.settings);
  const activeTripId = useData(s => s.activeTripId);
  const monthFilter = useUI(s => s.monthFilter);
  const filter = useUI(s => s.filter);
  const group = useUI(s => s.group);
  const price = usePriceFn();

  const options = useMemo(
    () => board.options.filter(o =>
      (!monthFilter || (o.dateFrom.slice(0, 7) <= monthFilter && o.dateTo.slice(0, 7) >= monthFilter)) && optionPasses(o, filter) && optionInView(o, filter, group, today())),
    [board.options, monthFilter, filter, group],
  );

  const color = useMemo(() => priceScale(board.options.map(price).filter((p): p is number => p != null)), [board.options, price]);
  const pairs = useMemo(() => groupPairs(options, price), [options, price]);

  const ctx: Ctx = useMemo(
    () => ({ options: board.options, price, minStay: settings.minStay, maxStay: settings.maxStay, transferKm: settings.transferKm }),
    [board.options, price, settings.minStay, settings.maxStay, settings.transferKm],
  );

  const trip: Trip | null = board.trips.find(t => t.id === activeTripId) ?? null;
  const res: TripResolution | null = useMemo(() => (trip ? resolveTrip(trip, ctx) : null), [trip, ctx]);
  const tripLegs = res?.legs ?? EMPTY;
  const candidates = useMemo(() => (tripLegs.length ? nextCandidates(tripLegs, ctx) : []), [tripLegs, ctx]);

  const fmtPrice = (p: number | null) => money(p, settings.currency);
  const fmtOpt = (o: Option) => money(price(o), settings.currency);

  return { board, settings, options, pairs, price, color, ctx, trip, res, tripLegs, candidates, fmtPrice, fmtOpt };
}

const EMPTY: never[] = [];

export function pairDates(g: PairGroup) {
  return fmtRange(g.minDate, g.maxDate);
}
