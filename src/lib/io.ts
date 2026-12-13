import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { AIRPORTS, label } from './airports';
import { addDays } from './dates';
import { arrivalDate } from './planner';
import type { Board, Option, Trip, TripLeg } from './types';

export function download(name: string, content: string, type = 'application/json') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function exportJSON(b: Board) {
  download(`trapp-${b.name.replace(/[^\w-]+/g, '_')}.json`, JSON.stringify({ app: 'trapp', version: 1, board: b }, null, 2));
}

export function parseImport(text: string): Board {
  const j = JSON.parse(text);
  const b = j.board ?? j;
  if (!Array.isArray(b.options)) throw new Error('To nie jest plik Trapp.');
  return { id: '', name: b.name ?? 'Import', options: b.options, trips: b.trips ?? [], cities: b.cities ?? {}, createdAt: b.createdAt ?? new Date().toISOString() };
}

// Udostępnianie: cały projekt skompresowany w adresie (#share=…), bez serwera.
export function shareUrl(b: Board): string {
  const slim = { ...b, options: b.options.map(o => ({ ...o, priceHistory: [] })) };
  return `${location.origin}${location.pathname}#share=${compressToEncodedURIComponent(JSON.stringify(slim))}`;
}

export function readShareHash(): Board | null {
  const m = location.hash.match(/#share=(.+)$/);
  if (!m) return null;
  try { return parseImport(decompressFromEncodedURIComponent(m[1]) ?? ''); } catch { return null; }
}

// ——— Kalendarz (.ics) ———
const esc = (s: string) => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
const d8 = (iso: string) => iso.replace(/-/g, '');

export function tripICS(trip: Trip, legsIn: TripLeg[], options: Option[]): string {
  const byId = new Map(options.map(o => [o.id, o]));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trapp//PL', 'CALSCALE:GREGORIAN'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const legs = legsIn.map(l => ({ l, o: byId.get(l.optionId) })).filter(x => x.o) as { l: TripLeg; o: Option }[];
  legs.forEach(({ l, o }, i) => {
    const title = `${o.mode === 'flight' ? '✈' : '🚌'} ${label(o.from)} → ${label(o.to)}${o.carrier ? ` (${o.carrier})` : ''}`;
    lines.push('BEGIN:VEVENT', `UID:${trip.id}-${i}@trapp`, `DTSTAMP:${stamp}`);
    if (o.depTime) {
      lines.push(`DTSTART:${d8(l.date)}T${o.depTime.replace(':', '')}00`);
      const endDay = arrivalDate(o, l.date);
      lines.push(`DTEND:${d8(endDay)}T${(o.arrTime ?? o.depTime).replace(':', '')}00`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${d8(l.date)}`, `DTEND;VALUE=DATE:${d8(addDays(l.date, 1))}`);
    }
    lines.push(`SUMMARY:${esc(title)}`, `DESCRIPTION:${esc([o.from + ' → ' + o.to, o.price != null ? `${o.price} ${o.currency}` : '', ...o.links, o.notes ?? ''].filter(Boolean).join('\n'))}`, 'END:VEVENT');
    const next = legs[i + 1];
    const arr = arrivalDate(o, l.date);
    if (next && next.l.date > arr) {
      const a = AIRPORTS.get(o.to);
      lines.push('BEGIN:VEVENT', `UID:${trip.id}-stay-${i}@trapp`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(arr)}`, `DTEND;VALUE=DATE:${d8(next.l.date)}`,
        `SUMMARY:${esc(`📍 ${a?.city ?? o.to}`)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function tripText(trip: Trip, legs: TripLeg[], options: Option[], money: (o: Option) => string): string {
  const byId = new Map(options.map(o => [o.id, o]));
  const rows = legs.map((l, i) => {
    const o = byId.get(l.optionId);
    if (!o) return '';
    return `${i + 1}. ${l.date} ${label(o.from)} (${o.from}) → ${label(o.to)} (${o.to}) – ${money(o)}${o.links[0] ? `\n   ${o.links[0]}` : ''}`;
  });
  return `${trip.name}\n\n${rows.filter(Boolean).join('\n')}`;
}
