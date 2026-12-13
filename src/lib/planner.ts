import { AIRPORTS, EU, SCHENGEN, distanceKm, isSameCity, label, countryName } from './airports';
import { addDays, ageDays, diffDays, maxDate, minDate, today } from './dates';
import { fmtHours, groundHours } from './geo';
import { fmtMinutes } from './itinerary';
import type { Option, TripLeg } from './types';

export interface Ctx {
  options: Option[];
  /** Cena opcji w walucie bazowej (z bagażem) albo null, gdy nieznana. */
  price: (o: Option) => number | null;
  minStay: number;
  maxStay: number;
  transferKm: number;
}

export function arrivalDate(o: Option, date: string): string {
  return addDays(date, o.arrDayShift ?? 0);
}

function toMin(t?: string): number | null {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Zakres dni, w których można wziąć opcję `o` po przylocie do `arrCode` w dniu `arrDate`. */
export function feasibleWindow(arrCode: string, arrDate: string, arrTime: string | undefined, o: Option, ctx: Ctx, mustTo?: string): { lo: string; hi: string; km: number } | null {
  const km = distanceKm(arrCode, o.from);
  if (km > ctx.transferKm) return null;
  let lo = maxDate(o.dateFrom, addDays(arrDate, ctx.minStay));
  let stayHi = addDays(arrDate, ctx.maxStay);
  // „muszę tu być do dnia X” – wylot najwcześniej w dniu X, pobyt może być dłuższy niż zwykle
  if (mustTo) { lo = maxDate(lo, mustTo); stayHi = maxDate(stayHi, addDays(mustTo, Math.max(0, ctx.maxStay - ctx.minStay))); }
  const hi = minDate(o.dateTo, stayHi);
  // przesiadka tego samego dnia: potrzeba czasu na transfer
  if (lo === arrDate) {
    const a = toMin(arrTime), d = toMin(o.depTime);
    const need = 120 + (km > 0 ? groundHours(km) * 60 : 0);
    if (a == null || d == null || d - a < need) lo = addDays(lo, 1);
  }
  return lo <= hi ? { lo, hi, km } : null;
}

export interface Candidate { option: Option; lo: string; hi: string; km: number }

/** Opcje, które pasują jako następny odcinek po ostatnim odcinku trasy. */
export function nextCandidates(legs: TripLeg[], ctx: Ctx): Candidate[] {
  const byId = new Map(ctx.options.map(o => [o.id, o]));
  const last = legs[legs.length - 1];
  const lastOpt = last && byId.get(last.optionId);
  if (!lastOpt) return [];
  const arr = arrivalDate(lastOpt, last.date);
  const used = new Set(legs.map(l => l.optionId));
  const out: Candidate[] = [];
  for (const o of ctx.options) {
    if (used.has(o.id)) continue;
    const w = feasibleWindow(lastOpt.to, arr, lastOpt.arrTime, o, ctx);
    if (w) out.push({ option: o, ...w });
  }
  return out.sort((a, b) => (ctx.price(a.option) ?? 1e9) - (ctx.price(b.option) ?? 1e9));
}

/** Opcje, które mogłyby poprzedzać pierwszy odcinek trasy. */
export function prevCandidates(legs: TripLeg[], ctx: Ctx): Candidate[] {
  const byId = new Map(ctx.options.map(o => [o.id, o]));
  const first = legs[0];
  const firstOpt = first && byId.get(first.optionId);
  if (!firstOpt) return [];
  const used = new Set(legs.map(l => l.optionId));
  const out: Candidate[] = [];
  for (const o of ctx.options) {
    if (used.has(o.id)) continue;
    const km = distanceKm(o.to, firstOpt.from);
    if (km > ctx.transferKm) continue;
    const shift = o.arrDayShift ?? 0;
    const lo = maxDate(o.dateFrom, addDays(first.date, -ctx.maxStay - shift));
    const hi = minDate(o.dateTo, addDays(first.date, -ctx.minStay - shift));
    if (lo <= hi) out.push({ option: o, lo, hi: hi, km });
  }
  return out.sort((a, b) => (ctx.price(a.option) ?? 1e9) - (ctx.price(b.option) ?? 1e9));
}

// ——— Automatyczne szukanie tras ———

export interface PlanParams {
  startCodes: string[];
  startFrom: string;
  startTo: string;
  minLegs: number;
  maxLegs: number;
  endCodes: string[];
  mustCountries: string[];
  maxBudget: number | null;
  noRepeat: boolean;
  maxDays: number | null;
  /** Zakończ w dowolnym lotnisku kraju startu. */
  endCountry?: boolean;
  /** Miasta, w których trzeba być w danych dniach. */
  mustStops?: MustStop[];
}

export interface MustStop { code: string; from: string; to: string }

export interface Plan {
  legs: TripLeg[];
  total: number;
  unknown: number;
  countries: string[];
  cities: string[];
  start: string;
  end: string;
  days: number;
  groundKm: number;
}

export type PlanSort = 'price' | 'countries' | 'days' | 'perDay';

const cityKey = (code: string) => { const a = AIRPORTS.get(code); return a ? `${a.city}|${a.country}` : code; };

export function findPlans(p: PlanParams, ctx: Ctx, maxNodes = 250000): { plans: Plan[]; truncated: boolean } {
  const plans: Plan[] = [];
  let nodes = 0;
  let truncated = false;
  const near = (a: string, codes: string[]) => codes.some(c => distanceKm(a, c) <= ctx.transferKm);
  const nearOne = (a: string, c: string) => a === c || isSameCity(a, c) || distanceKm(a, c) <= ctx.transferKm;
  const must = p.mustStops ?? [];
  const mustAt = (code: string) => must.find(m => nearOne(code, m.code));
  const outgoing = new Map<string, Option[]>();
  for (const o of ctx.options) {
    if (!outgoing.has(o.from)) outgoing.set(o.from, []);
    outgoing.get(o.from)!.push(o);
  }
  const departureAirports = [...outgoing.keys()];
  const nearCache = new Map<string, string[]>();
  const departuresNear = (code: string) => {
    let r = nearCache.get(code);
    if (!r) { r = departureAirports.filter(d => distanceKm(code, d) <= ctx.transferKm); nearCache.set(code, r); }
    return r;
  };

  const legs: TripLeg[] = [];
  const opts: Option[] = [];
  const visited: string[] = [];

  const record = () => {
    const first = opts[0], last = opts[opts.length - 1];
    if (p.endCodes.length && !near(last.to, p.endCodes)) return;
    if (p.endCountry && AIRPORTS.get(last.to)?.country !== AIRPORTS.get(first.from)?.country) return;
    for (const m of p.mustStops ?? []) {
      const ok = opts.some((o, i) => {
        if (!nearOne(o.to, m.code)) return false;
        if (arrivalDate(o, legs[i].date) > m.from) return false;
        const nx = legs[i + 1];
        return !nx || nx.date >= m.to;
      }) || (nearOne(first.from, m.code) && legs[0].date >= m.to);
      if (!ok) return;
    }
    const countries = [...new Set(opts.map(o => AIRPORTS.get(o.to)?.country).filter(Boolean) as string[])];
    if (p.mustCountries.some(c => !countries.includes(c) && AIRPORTS.get(first.from)?.country !== c)) return;
    let total = 0, unknown = 0, groundKm = 0;
    opts.forEach((o, i) => {
      const pr = ctx.price(o);
      if (pr == null) unknown++; else total += pr;
      if (i > 0) groundKm += distanceKm(opts[i - 1].to, o.from);
    });
    if (p.maxBudget != null && total > p.maxBudget) return;
    const start = legs[0].date;
    const end = arrivalDate(last, legs[legs.length - 1].date);
    const days = diffDays(start, end) + 1;
    if (p.maxDays != null && days > p.maxDays) return;
    plans.push({
      legs: legs.map(l => ({ ...l })), total, unknown, countries,
      cities: [first.from, ...opts.map(o => o.to)], start, end, days, groundKm,
    });
  };

  const dfs = () => {
    if (++nodes > maxNodes) { truncated = true; return; }
    if (legs.length >= p.minLegs) record();
    if (legs.length >= p.maxLegs) return;
    const lastOpt = opts[opts.length - 1];
    const lastLeg = legs[legs.length - 1];
    const arr = arrivalDate(lastOpt, lastLeg.date);
    // wymagany termin, którego już nie da się zdążyć – nie ma sensu szukać dalej
    for (const m of must) {
      const seen = opts.some((o, i) => nearOne(o.to, m.code) && arrivalDate(o, legs[i].date) <= m.from) || nearOne(opts[0].from, m.code);
      if (!seen && arr > m.from) return;
    }
    const here = mustAt(lastOpt.to);
    for (const dep of departuresNear(lastOpt.to)) {
      for (const o of outgoing.get(dep)!) {
        if (opts.includes(o)) continue;
        const k = cityKey(o.to);
        const backToStart = k === visited[0];
        if (p.noRepeat && visited.includes(k) && !(backToStart && (p.endCodes.length ? near(o.to, p.endCodes) : true))) continue;
        const w = feasibleWindow(lastOpt.to, arr, lastOpt.arrTime, o, ctx, here && arr <= here.from ? here.to : undefined);
        if (!w) continue;
        if (p.maxBudget != null) {
          const cur = opts.reduce((s, x) => s + (ctx.price(x) ?? 0), 0) + (ctx.price(o) ?? 0);
          if (cur > p.maxBudget) continue;
        }
        legs.push({ optionId: o.id, date: w.lo }); opts.push(o); visited.push(k);
        dfs();
        legs.pop(); opts.pop(); visited.pop();
        if (truncated) return;
        // dodatkowo spróbuj najpóźniejszego dnia, gdy okno jest szerokie (dłuższy pobyt)
        if (w.hi !== w.lo && o.dateFrom !== o.dateTo) {
          legs.push({ optionId: o.id, date: w.hi }); opts.push(o); visited.push(k);
          dfs();
          legs.pop(); opts.pop(); visited.pop();
          if (truncated) return;
        }
      }
    }
  };

  for (const o of ctx.options) {
    if (p.startCodes.length && !near(o.from, p.startCodes)) continue;
    const lo = maxDate(o.dateFrom, p.startFrom), hi = minDate(o.dateTo, p.startTo);
    if (lo > hi) continue;
    legs.push({ optionId: o.id, date: lo }); opts.push(o); visited.push(cityKey(o.from), cityKey(o.to));
    dfs();
    legs.pop(); opts.pop(); visited.length = 0;
    if (truncated) break;
  }
  return { plans, truncated };
}

export function sortPlans(plans: Plan[], by: PlanSort): Plan[] {
  const arr = [...plans];
  const cmp: Record<PlanSort, (a: Plan, b: Plan) => number> = {
    price: (a, b) => a.unknown - b.unknown || a.total - b.total || b.legs.length - a.legs.length,
    countries: (a, b) => b.countries.length - a.countries.length || a.total - b.total,
    days: (a, b) => b.days - a.days || a.total - b.total,
    perDay: (a, b) => a.total / a.days - b.total / b.days,
  };
  return arr.sort(cmp[by]);
}

/** Usuwa trasy, które są tylko początkiem innej znalezionej trasy o tej samej kolejności miast. */
export function dedupePlans(plans: Plan[]): Plan[] {
  const seen = new Set<string>();
  const out: Plan[] = [];
  for (const p of plans) {
    const key = p.legs.map(l => l.optionId).join('>');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

// ——— Analiza zapisanej trasy ———

export interface Warning { level: 'error' | 'warn' | 'info'; text: string; leg?: number }

export interface LegView {
  leg: TripLeg;
  option: Option;
  arrive: string;
  price: number | null;
  /** Noclegi w miejscu docelowym przed następnym odcinkiem (null dla ostatniego). */
  nights: number | null;
  /** Odległość do lotniska następnego odcinka. */
  transferKm: number | null;
}

export interface TripAnalysis {
  legs: LegView[];
  flights: number;
  unknownPrices: number;
  lodging: number;
  ground: number;
  total: number;
  start: string | null;
  end: string | null;
  days: number;
  countries: string[];
  warnings: Warning[];
}

export function analyzeTrip(
  trip: { legs: TripLeg[] },
  ctx: Ctx,
  opts: { staleDays: number; nightly: (code: string) => number },
): TripAnalysis {
  const byId = new Map(ctx.options.map(o => [o.id, o]));
  const legs: LegView[] = [];
  const warnings: Warning[] = [];
  trip.legs.forEach((leg, i) => {
    const o = byId.get(leg.optionId);
    if (!o) { warnings.push({ level: 'error', text: `Odcinek ${i + 1} został usunięty z grafu.`, leg: i }); return; }
    legs.push({ leg, option: o, arrive: arrivalDate(o, leg.date), price: ctx.price(o), nights: null, transferKm: null });
  });

  let flights = 0, unknownPrices = 0, lodging = 0, ground = 0;
  const now = today();
  legs.forEach((l, i) => {
    const o = l.option;
    const name = `${label(o.from)} → ${label(o.to)}`;
    if (l.price == null) {
      unknownPrices++;
      warnings.push(o.transfer
        ? { level: 'info', text: `${name}: dojazd między lotniskami – sprawdź autobus lub pociąg i wpisz cenę.`, leg: i }
        : { level: 'warn', text: `${name}: brak ceny.`, leg: i });
    }
    else flights += l.price;
    if (l.leg.date < o.dateFrom || l.leg.date > o.dateTo)
      warnings.push({ level: 'error', text: `${name}: wybrany dzień jest poza okresem, w którym znalazłeś tę cenę.`, leg: i });
    if (l.leg.date < now) warnings.push({ level: 'error', text: `${name}: termin już minął.`, leg: i });
    if (ageDays(o.checkedAt) > opts.staleDays)
      warnings.push({ level: 'info', text: `${name}: cena sprawdzona ponad ${opts.staleDays} dni temu – warto ją odświeżyć.`, leg: i });
    // zmiana lotniska wewnątrz biletu z przesiadkami
    (o.segments ?? []).forEach((sg, k, all) => {
      if (!sg.transfer) return;
      const before = all.slice(0, k).reverse().find(x => !x.transfer), after = all.slice(k + 1).find(x => !x.transfer);
      const a2 = toMin(before?.arrTime), d2 = toMin(after?.depTime);
      const gap = a2 != null && d2 != null && before?.arrDate && after?.depDate ? diffDays(before.arrDate, after.depDate) * 1440 + d2 - a2 : null;
      warnings.push({
        level: gap != null && gap < 240 ? 'error' : 'warn',
        text: `Zmiana lotniska ${sg.from} → ${sg.to}${gap != null ? `: ${fmtMinutes(gap)} na dojazd` : ''} – przesiadka na własne ryzyko${sg.price == null ? '; wpisz przejazd w szczegółach lotu' : ''}.`,
        leg: i,
      });
    });
    const arr = toMin(o.arrTime), dep = toMin(o.depTime);
    if (arr != null && (arr >= 23 * 60 || (o.arrDayShift ?? 0) > 0 && arr < 6 * 60))
      warnings.push({ level: 'info', text: `${name}: przylot w nocy (${o.arrTime}) – zaplanuj nocleg albo transport.`, leg: i });
    if (dep != null && dep < 6 * 60 + 30)
      warnings.push({ level: 'info', text: `${name}: wczesny wylot (${o.depTime}) – sprawdź dojazd na lotnisko.`, leg: i });

    const next = legs[i + 1];
    // kolejne części jednego biletu: przesiadka już opisana w bilecie, bez ostrzeżeń o „osobnych biletach”
    if (next && o.ticket && next.option.ticket?.id === o.ticket.id) {
      l.nights = Math.max(0, diffDays(l.arrive, next.leg.date));
      l.transferKm = 0;
      const after = legs[i + 2];
      if (next.option.transfer && after && after.option.ticket?.id === o.ticket.id) {
        const a2 = toMin(o.arrTime), d2 = toMin(after.option.depTime);
        const gap = a2 != null && d2 != null ? diffDays(l.arrive, after.leg.date) * 1440 + d2 - a2 : null;
        warnings.push({
          level: gap != null && gap < 240 ? 'error' : 'warn',
          text: `Zmiana lotniska ${o.to} → ${after.option.from}${gap != null ? `: ${fmtMinutes(gap)} na dojazd` : ''} – przesiadka na własne ryzyko.`,
          leg: i + 1,
        });
      }
      // noc w trakcie przesiadki (na lotnisku / w drodze) – bez noclegu
      return;
    }
    if (next) {
      l.nights = diffDays(l.arrive, next.leg.date);
      l.transferKm = distanceKm(o.to, next.option.from);
      if (l.nights < 0) warnings.push({ level: 'error', text: `Konflikt dat: ${label(next.option.from)} – wylot przed przylotem.`, leg: i + 1 });
      else if (l.nights === 0) {
        const a2 = toMin(o.arrTime), d2 = toMin(next.option.depTime);
        if (a2 == null || d2 == null) warnings.push({ level: 'warn', text: `${label(o.to)}: przesiadka tego samego dnia na osobnych biletach – sprawdź godziny.`, leg: i + 1 });
        else if (d2 - a2 < 150) warnings.push({ level: 'error', text: `${label(o.to)}: tylko ${d2 - a2} min na przesiadkę na osobnych biletach.`, leg: i + 1 });
      }
      if (l.transferKm > 0 && !isSameCity(o.to, next.option.from)) {
        const km = Math.round(l.transferKm);
        if (l.transferKm > ctx.transferKm)
          warnings.push({ level: 'error', text: `Przerwa w trasie: przylot – ${label(o.to)}, następny wylot – ${label(next.option.from)} (${km} km). Dodaj przejazd.`, leg: i + 1 });
        else
          warnings.push({ level: 'info', text: `Dojazd lądem ${label(o.to)} → ${label(next.option.from)}: ${km} km, ok. ${fmtHours(groundHours(km))}.`, leg: i + 1 });
        ground += Math.max(40, km * 0.35);
      } else if (o.to !== next.option.from) {
        warnings.push({ level: 'info', text: `${label(o.to)}: zmiana lotniska (${o.to} → ${next.option.from}).`, leg: i + 1 });
        ground += 30;
      }
      if (l.nights > 0) lodging += l.nights * opts.nightly(o.to);
    }
  });

  const countries = [...new Set(legs.map(l => AIRPORTS.get(l.option.to)?.country).filter(Boolean) as string[])];
  for (const c of countries) {
    if (!SCHENGEN.has(c))
      warnings.push({ level: 'info', text: `${countryName(c)} jest poza strefą Schengen${EU.has(c) ? '' : ' i UE'} – sprawdź wymagany dokument${EU.has(c) ? '' : ', wizę i roaming'}.` });
  }
  const start = legs[0]?.leg.date ?? null;
  const end = legs.length ? legs[legs.length - 1].arrive : null;
  return {
    legs, flights, unknownPrices, lodging, ground, total: flights + lodging + ground,
    start, end, days: start && end ? diffDays(start, end) + 1 : 0, countries, warnings,
  };
}
