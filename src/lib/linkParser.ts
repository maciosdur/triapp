import { AIRPORTS, bestAirportFor, resolveCode, searchAirports, normalize } from './airports';
import { inferYear, isValidISO, monthEnd } from './dates';
import type { Mode, OptionSegment } from './types';
import { cleanPasted, decodeSkyscannerItinerary, departAfter, journeySummary, looksLikeItinerary, parseItineraryText, type Journey } from './itinerary';
import { expandShortLink, isMapsDirLink, isMapsShortLink, parseMapsDir, shortPlace } from './mapsLink';

export interface ParsedDraft {
  from: string | null;
  to: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  returnDate?: string | null;
  /** Lotniska lotu powrotnego, gdy różnią się od odwróconej trasy tam (open-jaw). */
  returnFrom?: string | null;
  returnTo?: string | null;
  returnCarrier?: string;
  depTime?: string;
  arrTime?: string;
  arrDayShift?: number;
  stops?: number;
  via?: string[];
  notes?: string;
  /** Zakodowany plan lotu Skyscannera (godziny, przesiadki) – odczytywany asynchronicznie. */
  skyItinerary?: string;
  legIndex?: number;
  carrierIata?: string;
  returnCarrierIata?: string;
  price: number | null;
  currency: string | null;
  mode: Mode;
  carrier?: string;
  link?: string;
  source: string;
  raw: string;
  /** Odcinki lotu z przesiadkami (loty i przejazd przy zmianie lotniska). */
  segments?: OptionSegment[];
  /** Przesiadka na własne ryzyko / zmiana lotniska. */
  selfTransfer?: boolean;
  /** Krótki link (maps.app.goo.gl) do rozwinięcia przez serwer. */
  shortLink?: string;
}

/** Szkic przejazdu z linku Google Maps z trasą. */
export function draftFromMaps(fullUrl: string, link = fullUrl): ParsedDraft | null {
  const r = parseMapsDir(fullUrl);
  if (!r) return null;
  const d = empty(link, 'Google Maps', r.mode);
  d.from = r.from.code; d.to = r.to.code;
  if (r.date) d.dateFrom = d.dateTo = r.date;
  if (r.time && r.timeKind === 'dep') d.depTime = r.time;
  if (r.time && r.timeKind === 'arr') d.arrTime = r.time;
  d.notes = `${shortPlace(r.from.name)} → ${shortPlace(r.to.name)}`;
  return d;
}

// bez polskich liter: link sklejony z dalszym tekstem („…ins_monthSzczegóły lotu”) urywa się na nich
const URL_RE = /https?:\/\/[^\s<>"')\u0080-\uffff]+/gi;

export function extractUrls(text: string): string[] {
  return [...text.matchAll(URL_RE)].map(m => m[0].replace(/(Szczeg|Flight|Wylot|Departure)[A-Za-z]*$/, '').replace(/[.,;]+$/, ''));
}

function yymmdd(s: string): string | null {
  if (/^\d{6}$/.test(s)) {
    const iso = `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
    return isValidISO(iso) ? iso : null;
  }
  return null;
}

function dmy(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return isValidISO(iso) ? iso : null;
  }
  return isValidISO(s) ? s : null;
}

// Kody IATA przewoźników → nazwy (Skyscanner podaje je w parametrze priceTrace).
const CARRIERS: Record<string, string> = {
  FR: 'Ryanair', RK: 'Ryanair', W6: 'Wizz Air', W4: 'Wizz Air', W9: 'Wizz Air', '5W': 'Wizz Air', U2: 'easyJet', EC: 'easyJet', DS: 'easyJet',
  LO: 'LOT', VY: 'Vueling', LH: 'Lufthansa', OS: 'Austrian', A3: 'Aegean', RO: 'TAROM', FB: 'Bulgaria Air', LS: 'Jet2', BA: 'British Airways',
  AZ: 'ITA Airways', KL: 'KLM', AF: 'Air France', TK: 'Turkish Airlines', PC: 'Pegasus', DY: 'Norwegian', D8: 'Norwegian', HV: 'Transavia',
  TO: 'Transavia', EW: 'Eurowings', SK: 'SAS', IB: 'Iberia', TP: 'TAP', OU: 'Croatia Airlines', JU: 'Air Serbia', LX: 'Swiss', BT: 'airBaltic',
  V7: 'Volotea', QS: 'Smartwings', XQ: 'SunExpress', EI: 'Aer Lingus', SN: 'Brussels Airlines', AY: 'Finnair', NO: 'Neos', EN: 'Air Dolomiti',
  '6H': 'Israir', LY: 'El Al', RJ: 'Royal Jordanian', MS: 'EgyptAir', AT: 'Royal Air Maroc', FZ: 'flydubai', EK: 'Emirates', QR: 'Qatar Airways',
  H2: 'Sky Airline', '3F': 'FlyOne', '9U': 'Air Moldova', ZB: 'Air Albania', XC: 'Corendon', BJ: 'Nouvelair', TU: 'Tunisair', '2N': 'NextJet',
};

/** Odcinki z parametru priceTrace Skyscannera: „znacznik*D*WRO*SUF*20270201*ryan*FR|…”. */
function skyscannerTrace(trace: string | null): { from: string; to: string; date: string; carrier?: string; iata?: string; direct: boolean }[] {
  if (!trace) return [];
  const body = trace.replace(/^\{[^}]*\}:?/, '');
  const out: { from: string; to: string; date: string; carrier?: string; iata?: string; direct: boolean }[] = [];
  for (const seg of body.split('|')) {
    const p = seg.split('*');
    const i = p.findIndex(x => /^\d{8}$/.test(x));
    if (i < 2) continue;
    const from = resolveCode(p[i - 2]), to = resolveCode(p[i - 1]);
    const date = `${p[i].slice(0, 4)}-${p[i].slice(4, 6)}-${p[i].slice(6, 8)}`;
    if (!from || !to || !isValidISO(date)) continue;
    const iata = p[i + 2]?.toUpperCase();
    const carrier = iata ? CARRIERS[iata] ?? (p[i + 1] ? p[i + 1][0].toUpperCase() + p[i + 1].slice(1) : iata) : undefined;
    out.push({ from, to, date, carrier, iata, direct: p[i - 3] === 'D' });
  }
  return out;
}

function empty(link: string, source: string, mode: Mode = 'flight'): ParsedDraft {
  return { from: null, to: null, dateFrom: null, dateTo: null, price: null, currency: null, mode, link, source, raw: link };
}

function codeIn(s: string | null | undefined): string | null {
  if (!s) return null;
  const br = s.match(/\[([A-Z]{3})\]/);
  if (br) return resolveCode(br[1]);
  const c = s.trim().toUpperCase();
  if (/^[A-Z]{3,4}$/.test(c)) return resolveCode(c);
  return null;
}

/** Odczytuje dane lotu z linku do wyszukiwarki lub przewoźnika. */
export function parseLink(link: string): ParsedDraft {
  let u: URL;
  try { u = new URL(link); } catch { return empty(link, 'nieznane'); }
  const host = u.hostname.replace(/^www\./, '');
  const path = decodeURIComponent(u.pathname);
  const q = u.searchParams;

  // Google Maps: krótki link (rozwijany później) albo pełna trasa /maps/dir/Skąd/Dokąd/…
  if (isMapsShortLink(link)) { const d = empty(link, 'Google Maps', 'bus'); d.shortLink = link; return d; }
  if (isMapsDirLink(link)) return draftFromMaps(link) ?? empty(link, 'Google Maps', 'bus');

  // Skyscanner: /transport/loty/waw/otp/261015/261020/  lub /transport/flights/waw/otp/2610/
  if (host.includes('skyscanner')) {
    const d = empty(link, 'Skyscanner');
    const m = path.match(/\/transport\/[^/]+\/([a-z]{3,4})\/([a-z]{3,4})\/(\d{4,6})?\/?(\d{4,6})?/i);
    if (m) {
      d.from = resolveCode(m[1]);
      d.to = resolveCode(m[2]);
      if (m[3]?.length === 6) { d.dateFrom = d.dateTo = yymmdd(m[3]); }
      else if (m[3]?.length === 4) {
        const start = `20${m[3].slice(0, 2)}-${m[3].slice(2)}-01`;
        if (isValidISO(start)) { d.dateFrom = start; d.dateTo = monthEnd(start); }
      }
      if (m[4]?.length === 6) d.returnDate = yymmdd(m[4]);
    }
    // Link do konkretnego lotu: lotniska, daty i przewoźnik siedzą w priceTrace, cena w qp_prevPrice.
    const legs = skyscannerTrace(q.get('priceTrace'));
    if (legs[0]) {
      d.from = legs[0].from; d.to = legs[0].to;
      d.dateFrom = d.dateTo = legs[0].date;
      d.carrier = legs[0].carrier;
      d.carrierIata = legs[0].iata;
      if (!legs[0].direct) d.notes = 'z przesiadką';
    }
    const it = u.pathname.match(/\/itinerary\/([A-Za-z0-9_\-]+(?:=|%3D)*)/);
    if (it) d.skyItinerary = decodeURIComponent(it[1]);
    if (legs[1]) {
      d.returnDate = legs[1].date;
      d.returnFrom = legs[1].from; d.returnTo = legs[1].to;
      d.returnCarrier = legs[1].carrier;
      d.returnCarrierIata = legs[1].iata;
    }
    const prev = Number(q.get('qp_prevPrice'));
    if (prev > 0) { d.price = prev; d.currency = (q.get('qp_prevCurrency') || 'PLN').toUpperCase(); }
    const oym = q.get('oym');
    if (!d.dateFrom && oym && /^\d{4}$/.test(oym)) {
      const start = `20${oym.slice(0, 2)}-${oym.slice(2)}-01`;
      if (isValidISO(start)) { d.dateFrom = start; d.dateTo = monthEnd(start); }
    }
    return d;
  }

  // Google Flights: ?q=Flights to OTP from WAW on 2026-10-15  lub ?tfs=<protobuf base64>
  if (host.includes('google.') && path.includes('/travel/flights')) {
    const d = empty(link, 'Google Flights');
    const qq = q.get('q');
    if (qq) {
      const from = qq.match(/from\s+([A-Za-z]{3})\b/i), to = qq.match(/to\s+([A-Za-z]{3})\b/i);
      d.from = codeIn(from?.[1]); d.to = codeIn(to?.[1]);
      const date = qq.match(/(\d{4}-\d{2}-\d{2})/);
      if (date) d.dateFrom = d.dateTo = date[1];
    }
    const tfs = q.get('tfs');
    if (tfs) {
      try {
        const bin = atob(tfs.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((tfs.length + 3) % 4));
        const dates = [...bin.matchAll(/\d{4}-\d{2}-\d{2}/g)].map(m => m[0]);
        const codes = [...bin.matchAll(/[\x03]([A-Z]{3})/g)].map(m => m[1]).filter(c => AIRPORTS.has(c) || resolveCode(c));
        if (dates[0]) d.dateFrom = d.dateTo = dates[0];
        if (dates[1]) d.returnDate = dates[1];
        if (codes[0]) d.from = resolveCode(codes[0]);
        if (codes[1]) d.to = resolveCode(codes[1]);
      } catch { /* zły base64 – zostawiamy puste pola */ }
    }
    return d;
  }

  // Kiwi: /pl/search/results/warszawa-polska/bukareszt-rumunia/2026-10-15/no-return
  if (host.includes('kiwi.com')) {
    const d = empty(link, 'Kiwi.com');
    const m = path.match(/\/search\/(?:results|tiles)\/([^/]+)\/([^/]+)\/([^/]+)(?:\/([^/]+))?/);
    if (m) {
      const slug = (s: string) => {
        const code = s.match(/^([a-z]{3})$/i);
        if (code) return resolveCode(code[1]);
        const parts = s.split('-');
        for (let n = parts.length - 1; n >= 1; n--) {
          const a = bestAirportFor(parts.slice(0, n).join(' '));
          if (a) return a.code;
        }
        return null;
      };
      d.from = m[1] === 'anywhere' ? null : slug(m[1]);
      d.to = m[2] === 'anywhere' ? null : slug(m[2]);
      const [a, b] = m[3].split('_');
      if (isValidISO(a)) { d.dateFrom = a; d.dateTo = isValidISO(b) ? b : a; }
      if (m[4] && m[4] !== 'no-return') {
        const r = m[4].split('_')[0];
        if (isValidISO(r)) d.returnDate = r;
      }
    }
    return d;
  }

  // Ryanair: ?originIata=WAW&destinationIata=OTP&dateOut=2026-10-15
  if (host.includes('ryanair')) {
    const d = empty(link, 'Ryanair');
    d.carrier = 'Ryanair';
    d.from = codeIn(q.get('originIata') ?? q.get('origin'));
    d.to = codeIn(q.get('destinationIata') ?? q.get('destination'));
    const out = q.get('dateOut') ?? q.get('outboundDate');
    if (isValidISO(out)) d.dateFrom = d.dateTo = out;
    const back = q.get('dateIn');
    if (isValidISO(back) && q.get('isReturn') === 'true') d.returnDate = back;
    return d;
  }

  // Wizz Air: /pl-pl/booking/select-flight/WAW/OTP/2026-10-15/null/1/0/0/null
  if (host.includes('wizzair')) {
    const d = empty(link, 'Wizz Air');
    d.carrier = 'Wizz Air';
    const m = path.match(/select-flight\/([A-Z]{3})\/([A-Z]{3})\/(\d{4}-\d{2}-\d{2})(?:\/(\d{4}-\d{2}-\d{2}))?/i);
    if (m) {
      d.from = resolveCode(m[1]); d.to = resolveCode(m[2]);
      d.dateFrom = d.dateTo = m[3];
      if (m[4]) d.returnDate = m[4];
    }
    return d;
  }

  // Kayak / momondo: /flights/WAW-OTP/2026-10-15
  if (/kayak|momondo|cheapflights/.test(host)) {
    const d = empty(link, host.includes('momondo') ? 'momondo' : 'Kayak');
    const m = path.match(/\/flight-search\/([A-Z]{3})[^-]*-([A-Z]{3})[^/]*\/(\d{4}-\d{2}-\d{2})(?:\/(\d{4}-\d{2}-\d{2}))?/i)
      ?? path.match(/\/flights\/([A-Z]{3})[^-]*-([A-Z]{3})[^/]*\/(\d{4}-\d{2}-\d{2})(?:\/(\d{4}-\d{2}-\d{2}))?/i);
    if (m) {
      d.from = resolveCode(m[1]); d.to = resolveCode(m[2]); d.dateFrom = d.dateTo = m[3];
      if (m[4]) d.returnDate = m[4];
    }
    return d;
  }

  // Azair: ?srcAirport=Warsaw+[WAW]&dstAirport=Bucharest+[OTP]&depdate=15.10.2026&arrdate=31.10.2026
  if (host.includes('azair')) {
    const d = empty(link, 'Azair');
    d.from = codeIn(q.get('srcAirport'));
    d.to = codeIn(q.get('dstAirport'));
    const a = dmy(q.get('depdate')), b = dmy(q.get('arrdate'));
    if (a) { d.dateFrom = a; d.dateTo = b && b >= a ? b : a; }
    return d;
  }

  // eSky / eDreams / lastminute itp.: /ap/waw/ap/otp, departureDate=
  if (/esky|edreams|opodo|lastminute|trip\.com|kupbilecik|aviasales/.test(host)) {
    const d = empty(link, host.split('.')[0]);
    const m = path.match(/\/(?:ap|mp|c)\/([a-z]{3})\/(?:ap|mp|c)\/([a-z]{3})/i);
    if (m) { d.from = resolveCode(m[1]); d.to = resolveCode(m[2]); }
    const av = path.match(/\/search\/([A-Z]{3})(\d{2})(\d{2})([A-Z]{3})/);
    if (av) {
      d.from = resolveCode(av[1]); d.to = resolveCode(av[4]);
      d.dateFrom = d.dateTo = inferYear(Number(av[2]), Number(av[3]));
    }
    const dep = q.get('departureDate') ?? q.get('depdate') ?? q.get('dateFrom');
    const iso = dmy(dep);
    if (iso) d.dateFrom = d.dateTo = iso;
    return d;
  }

  // FlixBus: rideDate=15.10.2026 (miasta są zakodowane identyfikatorami – trzeba je uzupełnić)
  if (host.includes('flixbus')) {
    const d = empty(link, 'FlixBus', 'bus');
    d.carrier = 'FlixBus';
    const date = dmy(q.get('rideDate'));
    if (date) d.dateFrom = d.dateTo = date;
    return d;
  }

  // Omio / Rome2rio / trainline – dane w ścieżce: /search/Warszawa/Krakow
  if (/omio|rome2rio|trainline|bilkom|intercity|regiojet/.test(host)) {
    const mode: Mode = /rome2rio/.test(host) ? 'bus' : 'train';
    const d = empty(link, host.split('.')[0], mode);
    const m = path.match(/\/(?:map|s|search)\/([^/]+)\/([^/#?]+)/);
    if (m) {
      d.from = bestAirportFor(m[1].replace(/[-_+]/g, ' '))?.code ?? null;
      d.to = bestAirportFor(m[2].replace(/[-_+]/g, ' '))?.code ?? null;
    }
    return d;
  }

  // Ogólny fallback: szukamy kodów IATA i dat w całym adresie
  const d = empty(link, host);
  const all = decodeURIComponent(u.pathname + '?' + u.search);
  const codes = [...all.matchAll(/(?:^|[^A-Za-z])([A-Z]{3})(?=[^A-Za-z]|$)/g)].map(m => m[1]).filter(c => AIRPORTS.has(c));
  if (codes[0]) d.from = codes[0];
  if (codes[1]) d.to = codes[1];
  const date = all.match(/(\d{4}-\d{2}-\d{2})/);
  if (date && isValidISO(date[1])) d.dateFrom = d.dateTo = date[1];
  return d;
}

// ——— Odczyt danych z tekstu (np. „Warszawa → Bukareszt 15-20.10 89 zł”) ———

const CURRENCY_WORDS: [RegExp, string][] = [
  [/zł|pln|zl\b/i, 'PLN'], [/€|eur/i, 'EUR'], [/£|gbp/i, 'GBP'], [/\$|usd/i, 'USD'],
  [/czk|kč/i, 'CZK'], [/huf|ft\b/i, 'HUF'], [/ron|lei/i, 'RON'], [/chf/i, 'CHF'], [/sek/i, 'SEK'], [/nok/i, 'NOK'], [/dkk/i, 'DKK'],
];

export function parsePrice(text: string): { price: number; currency: string | null } | null {
  const num = String.raw`(?:\d{1,3}(?:[  ]\d{3})+|\d+)(?:[.,]\d{1,2})?`;
  const re = new RegExp(String.raw`(€|£|\$)\s?(${num})|(?<![\d.,])(${num})\s?(zł|zl|pln|eur|€|gbp|£|usd|\$|czk|kč|huf|ft|ron|lei|chf|sek|nok|dkk)(?![a-z])`, 'gi');
  for (const m of text.matchAll(re)) {
    const sym = m[1] ?? m[4];
    const digits = (m[2] ?? m[3]).replace(/[\s\u00a0]/g, '').replace(',', '.');
    const price = Number(digits);
    if (!isFinite(price) || price <= 0 || price > 100000) continue;
    const cur = CURRENCY_WORDS.find(([r]) => r.test(sym))?.[1] ?? null;
    return { price, currency: cur };
  }
  return null;
}

export function parseDates(text: string): { from: string; to: string } | null {
  let m = text.match(/(\d{4}-\d{2}-\d{2})(?:\s*(?:-|–|do|\.\.)\s*(\d{4}-\d{2}-\d{2}))?/);
  if (m && isValidISO(m[1])) return { from: m[1], to: m[2] && isValidISO(m[2]) ? m[2] : m[1] };
  // 15.10 – 20.10(.2026) | 15-20.10(.2026) | 15.10(.2026)
  m = text.match(/\b(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\s*(?:-|–|do)\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/);
  if (m) {
    const a = mk(+m[1], +m[2], m[3] ?? m[6]), b = mk(+m[4], +m[5], m[6] ?? m[3]);
    if (a && b) return { from: a, to: b >= a ? b : a };
  }
  m = text.match(/\b(\d{1,2})\s*(?:-|–)\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/);
  if (m) {
    const a = mk(+m[1], +m[3], m[4]), b = mk(+m[2], +m[3], m[4]);
    if (a && b) return { from: a, to: b >= a ? b : a };
  }
  m = text.match(/\b(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\b/);
  if (m) {
    const a = mk(+m[1], +m[2], m[3]);
    if (a) return { from: a, to: a };
  }
  return null;
}

function mk(day: number, month: number, year?: string): string | null {
  if (year) {
    const y = year.length === 2 ? `20${year}` : year;
    const iso = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidISO(iso) ? iso : null;
  }
  return inferYear(day, month);
}

/** Szuka dwóch miejsc w tekście: kodów IATA lub nazw miast rozdzielonych strzałką/myślnikiem. */
export function parsePlaces(text: string): { from: string | null; to: string | null } {
  const clean = text.replace(URL_RE, ' ');
  const codes = [...clean.matchAll(/\b([A-Z]{3})\b/g)].map(m => m[1]).filter(c => AIRPORTS.has(c) && !/^(EUR|PLN|USD|GBP|CZK|HUF|RON|CHF|SEK|NOK|DKK)$/.test(c));
  if (codes.length >= 2) return { from: codes[0], to: codes[1] };
  const parts = clean.split(/\s*(?:→|->|=>|>|–|—|\s-\s|\s+do\s+|\s+to\s+)\s*/i).map(s => s.replace(/[\d.,:/]+.*$/, '').trim()).filter(Boolean);
  if (parts.length >= 2) {
    const f = placeFrom(parts[0]), t = placeFrom(parts[1]);
    if (f || t) return { from: f, to: t };
  }
  return { from: codes[0] ?? null, to: null };
}

function placeFrom(s: string): string | null {
  const words = normalize(s).split(' ').filter(w => w.length > 1 && !/^(z|ze|lot|loty|bus|tani|tanie)$/.test(w));
  for (let n = Math.min(words.length, 3); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      const hit = searchAirports(words.slice(i, i + n).join(' '), 1)[0];
      if (hit && normalize(hit.city).startsWith(words[i])) return hit.code;
    }
  }
  return null;
}

/** Zamienia wklejony tekst (wiele linii/linków) na listę szkiców lotów. */
export function parseBulk(text: string): ParsedDraft[] {
  text = cleanPasted(text);
  if (looksLikeItinerary(text)) return parseItineraryBulk(text);
  const drafts: ParsedDraft[] = [];
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    const urls = extractUrls(line);
    const rest = line.replace(URL_RE, ' ');
    const price = parsePrice(rest);
    const dates = parseDates(rest);
    const places = parsePlaces(rest);
    const isBus = /\b(bus|flix|autobus|pociąg|pociag|train)\b/i.test(rest);
    if (urls.length === 0) {
      if (!places.from && !places.to && !price) continue;
      drafts.push({
        from: places.from, to: places.to, dateFrom: dates?.from ?? null, dateTo: dates?.to ?? null,
        price: price?.price ?? null, currency: price?.currency ?? null, mode: isBus ? 'bus' : 'flight',
        source: 'tekst', raw: line,
      });
      continue;
    }
    for (const url of urls) {
      const d = parseLink(url);
      d.raw = line;
      d.from ??= places.from;
      d.to ??= places.to;
      if (!d.dateFrom && dates) { d.dateFrom = dates.from; d.dateTo = dates.to; }
      if (price && urls.length === 1) { d.price = price.price; d.currency = price.currency; }
      if (isBus && d.mode === 'flight' && d.source === 'tekst') d.mode = 'bus';
      if (d.returnDate) {
        // bilet w obie strony: cena dzielona po połowie na oba odcinki, żeby każdy miał koszt w grafie
        const total = d.price;
        const half = total != null ? Math.round((total / 2) * 100) / 100 : null;
        const note = total != null ? `½ ceny biletu w obie strony (${total} ${d.currency ?? ''})`.trim() : 'część biletu w obie strony';
        drafts.push({ ...d, price: half, notes: [d.notes, note].filter(Boolean).join(' · ') });
        drafts.push({
          ...d, from: d.returnFrom ?? d.to, to: d.returnTo ?? d.from, dateFrom: d.returnDate, dateTo: d.returnDate, returnDate: null,
          carrier: d.returnCarrier ?? d.carrier, carrierIata: d.returnCarrierIata ?? d.carrierIata, legIndex: 1,
          price: half, notes: note, source: d.source + ' (powrót)',
        });
      } else drafts.push(d);
    }
  }
  return drafts;
}

// ——— Szczegóły lotu wklejone jako tekst (opcjonalnie razem z linkiem) ———

function fromJourney(j: Journey, raw: string): ParsedDraft {
  const s = journeySummary(j);
  return {
    from: s.from ?? null, to: s.to ?? null, dateFrom: s.date, dateTo: s.date, price: null, currency: null, mode: 'flight',
    depTime: s.depTime, arrTime: s.arrTime, arrDayShift: s.arrDayShift, stops: s.stops, via: s.via, notes: s.notes,
    carrier: s.carrier, source: 'szczegóły lotu', raw,
  };
}

/** Odcinki biletu: loty z segmentów + przejazd lądem tam, gdzie trzeba zmienić lotnisko. */
export function journeySegments(j: Journey): OptionSegment[] {
  const out: OptionSegment[] = [];
  j.segments.forEach((sg, i) => {
    const prev = j.segments[i - 1];
    if (prev && prev.to && sg.from && prev.to !== sg.from) {
      // przylot tuż przed północą → przejazd realnie następnego dnia
      const day = departAfter(prev.arrDate, prev.arrTime).date;
      out.push({ from: prev.to, to: sg.from, mode: 'bus', transfer: true, depDate: day, arrDate: day, price: null });
    }
    out.push({
      from: sg.from ?? '?', to: sg.to ?? '?', mode: 'flight', depDate: sg.depDate, depTime: sg.depTime,
      arrDate: sg.arrDate, arrTime: sg.arrTime, carrier: sg.carrier, flight: sg.flight,
    });
  });
  return out;
}

/** Lot z przesiadkami → jeden szkic z listą odcinków (gdzie, kiedy, czym). */
function journeyDraft(j: Journey, raw: string): ParsedDraft {
  const d = fromJourney(j, raw);
  if (j.segments.length < 2 || j.segments.some(x => !x.from || !x.to)) return d;
  const segs = journeySegments(j);
  const change = segs.filter(x => x.transfer);
  d.segments = segs;
  d.selfTransfer = j.selfTransfer || change.length > 0 || undefined;
  if (change.length) d.notes = [d.notes, ...change.map(c => `zmiana lotniska ${c.from} → ${c.to}`)].join(' · ');
  return d;
}

function parseItineraryBulk(text: string): ParsedDraft[] {
  const drafts = parseItineraryText(text).map(j => journeyDraft(j, text));
  // ceny z listy ofert skopiowanej razem ze szczegółami („211 zł” w osobnej linii) – bierzemy najniższą
  const price = text.split('\n').filter(l => /^\s*[\d\s.,]+\s?(zł|zl|pln|€|eur)\s*$/i.test(l))
    .map(l => parsePrice(l)).filter((p): p is NonNullable<typeof p> => !!p)
    .sort((a, b) => a.price - b.price)[0];
  for (const url of extractUrls(text)) {
    if (/\/hotels?\//.test(url)) continue; // link do noclegów ze strony lotu
    const p = parseLink(url);
    const hit = drafts.find(d => (p.from && d.from === p.from) || (p.dateFrom && d.dateFrom === p.dateFrom));
    if (!hit) continue;
    hit.link = url; hit.source = p.source;
    if (p.price != null && hit.price == null) { hit.price = drafts.length > 1 && p.returnDate ? Math.round(p.price / 2 * 100) / 100 : p.price; hit.currency = p.currency; }
  }
  if (price && drafts.length === 1 && drafts[0].price == null) { drafts[0].price = price.price; drafts[0].currency = price.currency; }
  return drafts;
}

/** Uzupełnia szkice z linków Skyscannera o godziny i przesiadki z zakodowanego planu lotu. */
export async function enrichDrafts(drafts: ParsedDraft[]): Promise<ParsedDraft[]> {
  const cache = new Map<string, Promise<Journey[]>>();
  return Promise.all(drafts.map(async d => {
    if (d.shortLink) {
      const full = await expandShortLink(d.shortLink);
      const m = full && isMapsDirLink(full) ? draftFromMaps(full, d.shortLink) : null;
      if (!m) return { ...d, shortLink: undefined, notes: [d.notes, 'nie udało się odczytać linku – uzupełnij miasta'].filter(Boolean).join(' · ') };
      return { ...m, from: d.from ?? m.from, to: d.to ?? m.to, dateFrom: d.dateFrom ?? m.dateFrom, dateTo: d.dateTo ?? m.dateTo, price: d.price ?? m.price, currency: d.currency ?? m.currency, raw: d.raw };
    }
    if (!d.skyItinerary) return d;
    if (!cache.has(d.skyItinerary)) cache.set(d.skyItinerary, decodeSkyscannerItinerary(d.skyItinerary));
    const j = (await cache.get(d.skyItinerary)!)[d.legIndex ?? 0];
    if (!j) return d;
    const s = journeySummary(j, d.carrierIata);
    const keep = (d.notes ?? '').split(' · ').filter(n => n && n !== 'z przesiadką');
    return {
      ...d, depTime: s.depTime, arrTime: s.arrTime, arrDayShift: s.arrDayShift, stops: s.stops,
      dateFrom: d.dateFrom ?? s.date, dateTo: d.dateTo ?? s.date,
      notes: [s.notes, ...keep].join(' · '),
    };
  }));
}

