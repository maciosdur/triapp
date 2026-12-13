import { AIRPORTS, SCHENGEN } from './airports';
import { NO_GROUP, type MapFilter } from './store';
import type { Option } from './types';

/** Grupy przewoźników – spółki-córki liczą się jak marka matka. */
export const CARRIER_FAMILIES: { name: string; re: RegExp }[] = [
  { name: 'Ryanair', re: /ryanair|buzz|malta air|lauda/i },
  { name: 'Wizz Air', re: /wizz/i },
  { name: 'easyJet', re: /easy ?jet/i },
  { name: 'Vueling', re: /vueling/i },
  { name: 'Norwegian', re: /norwegian/i },
  { name: 'Eurowings', re: /eurowings/i },
  { name: 'Transavia', re: /transavia/i },
  { name: 'Volotea', re: /volotea/i },
  { name: 'Pegasus', re: /pegasus/i },
  { name: 'Jet2', re: /jet2/i },
  { name: 'LOT', re: /^lot\b|polish airlines/i },
];

export function carrierFamily(name: string | undefined): string | null {
  if (!name) return null;
  return CARRIER_FAMILIES.find(f => f.re.test(name))?.name ?? null;
}

export const filterActive = (f: MapFilter) => f.direct || f.schengen || f.carriers.length > 0;

export const inSchengen = (code: string) => SCHENGEN.has(AIRPORTS.get(code)?.country ?? '');

/** Czy nazwa przewoźnika (jedna lub kilka) pasuje do wybranych rodzin. */
export function carriersMatch(names: string[], f: MapFilter): boolean {
  if (!f.carriers.length) return true;
  return names.some(n => n.split(/\s*\+\s*|,\s*/).some(x => f.carriers.includes(carrierFamily(x) ?? '')));
}

/** Filtr dat i grupy – dotyczy listy, mapy i osi czasu (trasy biorą wszystkie loty). */
export function optionInView(o: Option, f: MapFilter, group: string | null, todayIso: string): boolean {
  if (group === NO_GROUP ? !!o.group : group && o.group !== group) return false;
  if (f.from && o.dateTo < f.from) return false;
  if (f.to && o.dateFrom > f.to) return false;
  if (f.hidePast && o.dateTo < todayIso) return false;
  return true;
}

export function optionPasses(o: Option, f: MapFilter): boolean {
  if (f.direct && (o.stops ?? 0) > 0) return false;
  if (f.schengen && !(inSchengen(o.from) && inSchengen(o.to))) return false;
  if (f.carriers.length && o.mode === 'flight' && !carriersMatch([o.carrier ?? ''], f)) return false;
  return true;
}
