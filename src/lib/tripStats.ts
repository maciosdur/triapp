import { distanceKm } from './airports';
import { analyzeTrip, type Ctx, type TripAnalysis } from './planner';
import { resolveTrip, type TripResolution } from './tripPlan';
import type { Option, Trip } from './types';

/** Polska odmiana: plural(2, ['noc', 'noce', 'nocy']) → 'noce'. */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  if (n === 1) return one;
  const d = n % 10, t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

const toMin = (t?: string) => (t && /^\d{1,2}:\d{2}$/.test(t) ? Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]) : null);

/** Czas lotu w minutach: z godzin (czas lokalny, więc w przybliżeniu) albo szacunek z odległości. */
export function travelMinutes(o: Option): { min: number; exact: boolean } {
  const d = toMin(o.depTime), a = toMin(o.arrTime);
  if (d != null && a != null) {
    const m = a + (o.arrDayShift ?? 0) * 1440 - d;
    if (m > 20 && m < 2500) return { min: m, exact: true };
  }
  const km = distanceKm(o.from, o.to);
  const speed = o.mode === 'flight' ? 780 : o.mode === 'train' ? 110 : o.mode === 'ferry' ? 35 : 70;
  return { min: Math.round((km / speed) * 60 + (o.mode === 'flight' ? 35 : 15) + (o.stops ?? 0) * 110), exact: false };
}

export const fmtDuration = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;

export interface TripStats {
  res: TripResolution;
  an: TripAnalysis;
  nights: number;
  transfers: number;
  airMinutes: number;
  airExact: boolean;
  perDay: number | null;
  cities: string[];
}

export function tripStats(trip: Trip, ctx: Ctx, opts: { staleDays: number; nightly: (code: string) => number }): TripStats {
  const res = resolveTrip(trip, ctx);
  const an = analyzeTrip(res, ctx, opts);
  let nights = 0, transfers = 0, airMinutes = 0, airExact = true;
  for (const l of an.legs) {
    if (l.nights && l.nights > 0) nights += l.nights;
    transfers += l.option.stops ?? 0;
    const t = travelMinutes(l.option);
    airMinutes += t.min;
    if (!t.exact) airExact = false;
  }
  return {
    res, an, nights, transfers, airMinutes, airExact,
    perDay: an.days > 0 ? an.total / an.days : null,
    cities: trip.stops.map(s => s.code),
  };
}
