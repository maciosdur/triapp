// Szczegóły lotu: godziny, przesiadki i numery lotów.
// 1) z zakodowanego planu w linku Skyscannera (/itinerary/H4sI… = gzip + protobuf),
// 2) z tekstu skopiowanego ze strony „Szczegóły lotu” Skyscannera.

import { AIRPORTS, resolveCode } from './airports';
import { addDays, diffDays, inferYear, isValidISO } from './dates';

export interface Segment {
  from?: string; // kod IATA (w linku nieznany – Skyscanner używa własnych identyfikatorów miejsc)
  to?: string;
  depDate: string;
  depTime: string;
  arrDate: string;
  arrTime: string;
  flight?: string;
  carrier?: string;
}

export interface Journey {
  segments: Segment[];
  /** Przesiadka na własne ryzyko / zmiana lotniska („lot łączony”). */
  selfTransfer?: boolean;
}

// ——— Protobuf (minimalny dekoder) ———

type Field = { f: number; t: number; v: number | Uint8Array };

function decodePB(b: Uint8Array): Field[] | null {
  const out: Field[] = [];
  let p = 0;
  const varint = (): number | null => {
    let r = 0, s = 0;
    while (p < b.length) {
      const x = b[p++];
      r += (x & 0x7f) * 2 ** s;
      if (!(x & 0x80)) return r;
      s += 7;
      if (s > 63) return null;
    }
    return null;
  };
  while (p < b.length) {
    const key = varint();
    if (key == null || key === 0) return null;
    const f = Math.floor(key / 8), t = key & 7;
    if (t === 0) { const v = varint(); if (v == null) return null; out.push({ f, t, v }); }
    else if (t === 2) {
      const len = varint();
      if (len == null || p + len > b.length) return null;
      out.push({ f, t, v: b.subarray(p, p + len) });
      p += len;
    } else if (t === 5) { p += 4; } else if (t === 1) { p += 8; } else return null;
  }
  return out;
}

const sub = (fs: Field[], n: number) => fs.filter(x => x.f === n && x.t === 2).map(x => x.v as Uint8Array);
const num = (fs: Field[], n: number) => (fs.find(x => x.f === n && x.t === 0)?.v as number | undefined) ?? 0;
const str = (b?: Uint8Array) => (b ? new TextDecoder().decode(b) : '');
const pad = (n: number) => String(n).padStart(2, '0');

function dateTime(b?: Uint8Array): { date: string; time: string } | null {
  const fs = b && decodePB(b);
  if (!fs) return null;
  const y = num(fs, 1), m = num(fs, 2), d = num(fs, 3);
  const date = `${y}-${pad(m)}-${pad(d)}`;
  if (y < 2000 || !isValidISO(date)) return null;
  return { date, time: `${pad(num(fs, 4))}:${pad(num(fs, 5))}` };
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Dekoduje plan lotu z linku Skyscannera. Zwraca odcinki (tam, powrót) z segmentami. */
export async function decodeSkyscannerItinerary(token: string): Promise<Journey[]> {
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    const top = decodePB(await gunzip(bytes));
    if (!top) return [];
    const journeys: Journey[] = [];
    for (const legBytes of sub(top, 1)) {
      const leg = decodePB(legBytes);
      if (!leg) continue;
      const segments: Segment[] = [];
      for (const segBytes of sub(leg, 1)) {
        const seg = decodePB(segBytes);
        if (!seg) continue;
        const dep = dateTime(sub(seg, 3)[0]), arr = dateTime(sub(seg, 4)[0]);
        if (!dep || !arr) continue;
        segments.push({ depDate: dep.date, depTime: dep.time, arrDate: arr.date, arrTime: arr.time, flight: str(sub(seg, 7)[0]) || undefined });
      }
      if (segments.length) journeys.push({ segments });
    }
    return journeys;
  } catch {
    return [];
  }
}

// ——— Tekst „Szczegóły lotu” ———

const MONTHS: Record<string, number> = {
  sty: 1, lut: 2, mar: 3, kwi: 4, maj: 5, cze: 6, lip: 7, sie: 8, wrz: 9, paz: 10, paź: 10, lis: 11, gru: 12,
  jan: 1, feb: 2, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** „11 lut 2027”, „11 lutego 2027”, „11 Feb 2027” → ISO. */
export function parseWordDate(s: string): string | null {
  const m = s.match(/(\d{1,2})\s+([A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ]{3,})\.?\s+(\d{4})/);
  if (!m) return null;
  const mon = MONTHS[m[2].toLowerCase().slice(0, 3)];
  if (!mon) return null;
  const iso = `${m[3]}-${pad(mon)}-${pad(Number(m[1]))}`;
  return isValidISO(iso) ? iso : null;
}

const TIME = /^(\d{1,2}):(\d{2})$/;
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

// ——— Tekst z Google Flights („21:50Port lotniczy Ałmaty (ALA)”, „07:00+1Port lotniczy Hongkong (HKG)”) ———

/** Usuwa niewidoczne znaki doklejane przy kopiowaniu ze stron (kierunek tekstu, twarde spacje, BOM). */
export function cleanPasted(text: string): string {
  return text
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g, '')
    .replace(/[\u00a0\u2007\u2009\u202f\u2002-\u2006]/g, ' ')
    .replace(/\r\n?/g, '\n');
}

/** Linie tekstu Google Flights; godzina w osobnej linii („11:55” / „Port lotniczy … (WRO)”) jest sklejana z lotniskiem. */
function gfLines(text: string): string[] {
  const raw = cleanPasted(text).split('\n').map(l => l.trim()).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    // „Wylot” / „śr., 10 lut” w dwóch liniach → jedna linia nagłówka
    if (/^[\s*•-]*(wylot|lot docelowy|lot powrotny|lot tam|powrót|powrot|departure|return|outbound)\s*$/i.test(raw[i]) && /\d/.test(raw[i + 1] ?? '')) {
      out.push(`${raw[i]} ${raw[i + 1]}`); i++; continue;
    }
    const t = raw[i].match(/^(\d{1,2}:\d{2})\s*(\+\d)?$/);
    if (t) {
      let j = i + 1;
      let shift = t[2] ?? '';
      if (!shift && /^\+\d$/.test(raw[j] ?? '')) { shift = raw[j]; j++; }
      if (/\([A-Z]{3}\)\s*$/.test(raw[j] ?? '')) { out.push(`${t[1]}${shift}${raw[j]}`); i = j; continue; }
    }
    out.push(raw[i]);
  }
  return out;
}

const GF_STOP = /^\s*(\d{1,2}):(\d{2})\s*(?:\+(\d))?\s*(.*?)\(([A-Z]{3})\)\s*$/;
const GF_HEADER = /^[\s*•-]*(lot docelowy|lot powrotny|lot tam|lot w jedną stronę|wylot|powrót|powrot|departure|return|outbound|selected flight)[\s·•-]*(?:[a-ząćęłńóśźż]{2,4}\.?,?\s*)?(\d{1,2})\s+([a-ząćęłńóśźż]{3,})\.?(?:\s+(\d{4}))?/i;

export function looksLikeGoogleFlights(text: string): boolean {
  return gfLines(text).filter(l => GF_STOP.test(l)).length >= 2;
}

function headerDate(m: RegExpMatchArray): string | null {
  const mon = MONTHS[m[3].toLowerCase().slice(0, 3)];
  if (!mon) return null;
  if (m[4]) { const iso = `${m[4]}-${pad(mon)}-${pad(Number(m[2]))}`; return isValidISO(iso) ? iso : null; }
  return inferYear(Number(m[2]), mon);
}

/** Odczytuje loty z tekstu skopiowanego ze szczegółów lotu w Google Flights. */
export function parseGoogleFlightsText(text: string): Journey[] {
  const lines = gfLines(text);
  const journeys: Journey[] = [];
  let base: string | null = null;
  let stops: { time: string; shift: number; code: string }[] = [];
  let segs: Segment[] = [];
  // linie po odcinku: przewoźnik, klasa i numer lotu – w jednej linii albo w kilku
  let info: string[] = [];
  const flush = () => { if (segs.length) journeys.push({ segments: segs }); segs = []; stops = []; info = []; };
  for (const l of lines) {
    const h = l.match(GF_HEADER);
    if (h && !GF_STOP.test(l)) { flush(); base = headerDate(h); continue; }
    const s = l.match(GF_STOP);
    if (s && base) {
      const code = resolveCode(s[5]) ?? s[5];
      stops.push({ time: `${pad(Number(s[1]))}:${s[2]}`, shift: Number(s[3] ?? 0), code });
      if (stops.length === 2) {
        const [d, a] = stops;
        segs.push({ from: d.code, to: a.code, depDate: addDays(base, d.shift), depTime: d.time, arrDate: addDays(base, a.shift), arrTime: a.time });
        stops = [];
        info = [];
      }
      continue;
    }
    // „Cathay PacificKlasa ekonomicznaAirbus A330CX 680” – przewoźnik i numer lotu ostatniego odcinka
    const seg = segs[segs.length - 1];
    if (seg && !seg.flight && !stops.length && info.length < 6) {
      info.push(l);
      const c = info.join('').match(/^(.+?)(?:Klasa |Economy|Premium|Business|First|Ekonomiczna|Biznes)/i);
      const f = l.match(/([A-Z0-9]{2})\s?(\d{1,4})$/);
      if (c && f && !/^(Czas|Szacowana|Mniej|Średnia|Więcej)/.test(l)) { seg.carrier = c[1].trim(); seg.flight = `${f[1]} ${f[2]}`; }
    }
  }
  flush();
  return journeys;
}

/** Czy tekst wygląda na skopiowane szczegóły lotu (godziny + kody lotnisk)? */
export function looksLikeItinerary(text: string): boolean {
  if (looksLikeGoogleFlights(text)) return true;
  const lines = cleanPasted(text).split(/\r?\n/).map(l => l.trim());
  let hits = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    if (TIME.test(lines[i]) && /^[A-Z]{3}\s+\S/.test(/^\+\d$/.test(lines[i + 1]) ? lines[i + 2] ?? '' : lines[i + 1])) hits++;
  }
  return hits >= 2;
}

/** Odczytuje loty (z przesiadkami) z tekstu „Szczegóły lotu”. */
export function parseItineraryText(text: string): Journey[] {
  if (looksLikeGoogleFlights(text)) return parseGoogleFlightsText(text);
  const lines = cleanPasted(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  // podział na bloki: „Wylot czw., 11 lut 2027”, „Powrót …”, „Outbound …”, „Return …”
  const header = /^(wylot|powrót|powrot|outbound|return|depart)\b[^0-9]{0,20}\d{1,2}\s+[A-Za-ząćęłńóśźż]{3,}\.?\s+\d{4}/i;
  const blocks: { start: string | null; lines: string[] }[] = [];
  let cur: { start: string | null; lines: string[] } = { start: null, lines: [] };
  for (const l of lines) {
    if (header.test(l) && !/\bo\s+(godzinie\s+)?\d{1,2}:\d{2}/.test(l)) {
      if (cur.lines.some(x => TIME.test(x))) blocks.push(cur);
      cur = { start: parseWordDate(l), lines: [] };
    } else cur.lines.push(l);
  }
  blocks.push(cur);

  const journeys: Journey[] = [];
  for (const blk of blocks) {
    const start = blk.start ?? blk.lines.map(parseWordDate).find(Boolean) ?? null;
    if (!start) continue;
    let date: string = start;
    // zdarzenia: godzina + lotnisko
    const events: { time: string; code: string; idx: number }[] = [];
    for (let i = 0; i < blk.lines.length - 1; i++) {
      const t = blk.lines[i].match(TIME);
      // „07:55” / „+1” / „BGY Mediolan Bergamo” – przesunięcie dnia w osobnej linii
      const nextLine = /^\+\d$/.test(blk.lines[i + 1]) ? blk.lines[i + 2] ?? '' : blk.lines[i + 1];
      const c = nextLine.match(/^([A-Z]{3})\s+\S/);
      if (t && c) {
        const code = resolveCode(c[1]) ?? (AIRPORTS.has(c[1]) ? c[1] : null);
        if (code) events.push({ time: `${pad(Number(t[1]))}:${t[2]}`, code, idx: i });
      }
    }
    if (events.length < 2) continue;
    const flights = [...new Set([...blk.lines.join('\n').matchAll(/Numer lotu:\s*([A-Z0-9]{2}\s?\d{1,4})|^([A-Z0-9]{2}\d{2,4})$/gm)].map(m => (m[1] ?? m[2]).replace(/\s/g, '')))];
    const carriers = [...blk.lines.join('\n').matchAll(/realizowany przez ([^.\n]+?)\.\s*Numer lotu/g)].map(m => m[1].trim());
    const fallbackCarrier = blk.lines.find(l => /^(Wizz Air|Ryanair|easyJet|LOT|Lufthansa|Vueling|Aegean|TAROM|Transavia|Eurowings|Volotea|Norwegian|Pegasus|Turkish|SAS|KLM|Air France|ITA|Austrian|Swiss|airBaltic)/i.test(l));

    let prevMin = -1;
    const segs: Segment[] = [];
    const journey: Segment[] = [];
    for (let k = 0; k + 1 < events.length; k += 2) {
      const dep = events[k], arr = events[k + 1];
      // godzina mniejsza od poprzedniej = kolejny dzień (lot nocny, przesiadka przez noc)
      if (prevMin >= 0 && toMin(dep.time) < prevMin) date = addDays(date, 1);
      const depDate = date;
      const arrDate = toMin(arr.time) < toMin(dep.time) ? addDays(depDate, 1) : depDate;
      prevMin = toMin(arr.time);
      date = arrDate;
      const n = segs.length;
      const seg: Segment = {
        from: dep.code, to: arr.code, depDate, depTime: dep.time, arrDate, arrTime: arr.time,
        flight: flights[n], carrier: carriers[n] ?? carriers[0] ?? fallbackCarrier,
      };
      journey.push(seg);
      segs.push(seg);
    }
    if (journey.length) {
      const all = blk.lines.join('\n');
      const self = /ryzyko pasażera|lot(u)? łączon|zmień lotnisko|zmienić lotnisko|self[- ]transfer|change airport/i.test(all)
        || journey.some((sg, i) => i > 0 && journey[i - 1].to !== sg.from);
      journeys.push({ segments: journey, selfTransfer: self || undefined });
    }
  }
  return journeys;
}

// ——— Podsumowanie podróży z segmentów ———

export function layovers(segs: Segment[]): { at?: string; minutes: number }[] {
  const out: { at?: string; minutes: number }[] = [];
  for (let i = 1; i < segs.length; i++) {
    const a = segs[i - 1], b = segs[i];
    const minutes = diffDays(a.arrDate, b.depDate) * 1440 + toMin(b.depTime) - toMin(a.arrTime);
    out.push({ at: b.from ?? a.to, minutes });
  }
  return out;
}

export function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60), mm = m % 60;
  return h ? `${h} h${mm ? ` ${pad(mm)} min` : ''}` : `${mm} min`;
}

/** Pola lotu wynikające z segmentów (godziny, przesiadki, opis). */
export function journeySummary(j: Journey, carrierIata?: string) {
  const s = j.segments, first = s[0], last = s[s.length - 1];
  const lay = layovers(s);
  const via = lay.map(l => l.at).filter((x): x is string => !!x);
  const flights = s.map(x => x.flight).filter(Boolean).map(f => (/^\d+$/.test(f!) && carrierIata ? `${carrierIata} ${f}` : f!));
  const layText = lay.map(l => `${l.at ? `${l.at} ` : ''}${fmtMinutes(l.minutes)}`).join(', ');
  const notes = [
    lay.length ? `${lay.length} ${lay.length === 1 ? 'przesiadka' : 'przesiadki'}: ${layText}` : 'bezpośredni',
    flights.length ? `loty ${flights.join(', ')}` : '',
    lay.some(l => l.minutes < 120) ? 'krótka przesiadka!' : '',
  ].filter(Boolean).join(' · ');
  return {
    from: first.from, to: last.to, date: first.depDate, depTime: first.depTime, arrTime: last.arrTime,
    arrDayShift: diffDays(first.depDate, last.arrDate) || undefined,
    stops: lay.length, via: via.length ? via : undefined, notes,
    carrier: [...new Set(s.map(x => x.carrier).filter(Boolean))].join(' + ') || undefined,
  };
}

/** Najwcześniejszy realny wyjazd po przylocie (wyjście z lotniska): przylot 23:59 → następny dzień 00:29. */
export function departAfter(date: string, time: string | undefined, minutes = 30): { date: string; time?: string } {
  if (!time) return { date };
  const t = toMin(time) + minutes;
  return { date: t >= 1440 ? addDays(date, Math.floor(t / 1440)) : date, time: `${pad(Math.floor((t % 1440) / 60))}:${pad(t % 60)}` };
}
