// Linki z Google Maps (trasa komunikacją publiczną / autem) → przejazd w grafie.
// maps.app.goo.gl/… to krótki link – rozwija go serwer aplikacji (/api/expand), bo przeglądarka nie może (CORS).
import { AIRPORTS, searchAirports, type Airport } from './airports';
import type { Mode } from './types';

export interface MapsPlace { name: string; lat?: number; lon?: number; code: string | null }

export interface MapsRoute {
  from: MapsPlace;
  to: MapsPlace;
  date?: string;
  time?: string;
  /** Godzina to odjazd („wyjazd o”) albo przyjazd („przyjazd do”). */
  timeKind?: 'dep' | 'arr';
  mode: Mode;
}

const SHORT = /^(maps\.app\.goo\.gl|goo\.gl|g\.co)$/;

export function isMapsShortLink(url: string): boolean {
  try { const u = new URL(url); return SHORT.test(u.hostname) && (u.hostname !== 'goo.gl' || u.pathname.startsWith('/maps')); } catch { return false; }
}

export function isMapsDirLink(url: string): boolean {
  try { const u = new URL(url); return /(^|\.)google\.[a-z.]+$/.test(u.hostname) && (u.pathname.startsWith('/maps/dir') || (u.pathname.startsWith('/maps') && u.searchParams.has('destination'))); } catch { return false; }
}

const AIRPORT_WORDS = /lotnisk|port lotnicz|airport|aeroporto|aeropuerto|a[ée]roport|flughafen|havaliman|luchthaven/i;

function rad(x: number) { return (x * Math.PI) / 180; }
function km(lat1: number, lon1: number, lat2: number, lon2: number) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Najbliższe lotnisko: dla nazw lotnisk – dosłownie najbliższe, dla miast/dworców – najbliższe z lotami. */
export function nearestAirport(lat: number, lon: number, isAirport: boolean): Airport | null {
  let best: Airport | null = null, bestD = Infinity;
  for (const a of AIRPORTS.values()) {
    if (!isAirport && a.routes <= 0 && a.size < 2) continue;
    const d = km(lat, lon, a.lat, a.lon) - (isAirport ? 0 : a.size * 4);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best && bestD < (isAirport ? 15 : 70) ? best : null;
}

function cleanName(s: string): string {
  return decodeURIComponent(s.replace(/\+/g, ' ')).trim();
}

/** Krótka nazwa do wyświetlenia: „Port lotniczy Mediolan-Malpensa, 21010 Ferno VA, Włochy” → „Port lotniczy Mediolan-Malpensa”. */
export function shortPlace(name: string): string {
  return name.split(',')[0].trim();
}

function place(name: string, coords?: [number, number]): MapsPlace {
  let lat = coords?.[1], lon = coords?.[0];
  const ll = name.match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/);
  if (ll && lat == null) { lat = Number(ll[1]); lon = Number(ll[2]); }
  let code: string | null = null;
  if (lat != null && lon != null) code = nearestAirport(lat, lon, AIRPORT_WORDS.test(name))?.code ?? null;
  if (!code && name && !ll) {
    // bez współrzędnych: miasto z adresu („…, 24050 Orio al Serio BG, Włochy” → pierwsza część i miejscowość)
    const parts = name.split(',').map(p => p.replace(/\b\d{2,}[- ]?\d*\b/g, '').trim()).filter(Boolean);
    for (const p of [parts[0], parts[parts.length - 2], parts[1]].filter(Boolean)) {
      const hit = searchAirports(p, 1)[0];
      if (hit) { code = hit.code; break; }
    }
  }
  return { name, lat, lon, code };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Odczytuje skąd, dokąd, dzień i godzinę z pełnego linku Google Maps z trasą. */
export function parseMapsDir(url: string): MapsRoute | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const raw = u.pathname + (u.hash || '');
  let names: string[] = [];
  if (u.searchParams.has('destination')) {
    names = [u.searchParams.get('origin') ?? '', u.searchParams.get('destination') ?? ''];
  } else {
    const seg = u.pathname.replace(/^\/maps\/dir\/?/, '').split('/');
    names = seg.filter(s => s && !s.startsWith('@') && !s.startsWith('data=') && !s.startsWith('am='));
    if (names.length > 2) names = [names[0], names[names.length - 1]];
  }
  names = names.map(cleanName);
  const data = raw.slice(raw.indexOf('data=') >= 0 ? raw.indexOf('data=') : raw.length);
  const coords = [...data.matchAll(/!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/g)].map(m => [Number(m[1]), Number(m[2])] as [number, number]);
  if (names.length < 2 && coords.length < 2) return null;
  const from = place(names[0] ?? '', coords[0]);
  const to = place(names[1] ?? '', coords[coords.length - 1]);

  const travel = Number(data.match(/!3e(\d)/)?.[1] ?? u.searchParams.get('dirflg')?.replace(/[^0-9]/g, '') ?? NaN);
  const flg = u.searchParams.get('travelmode');
  const mode: Mode = travel === 0 || flg === 'driving' ? 'car' : 'bus';
  const r: MapsRoute = { from, to, mode };

  // !8j<sekundy> – wybrany czas („lokalny zapisany jako UTC”), !6e0 = wyjazd o, !6e1 = przyjazd do
  const ts = data.match(/!8j(\d{9,11})/)?.[1];
  if (ts) {
    const d = new Date(Number(ts) * 1000);
    r.date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    if (t !== '00:00') { r.time = t; r.timeKind = data.includes('!6e1') ? 'arr' : 'dep'; }
  }
  return r;
}

/** Rozwija krótki link (maps.app.goo.gl) przez serwer aplikacji. */
export async function expandShortLink(url: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/expand?url=${encodeURIComponent(url)}`);
    if (!r.ok) return null;
    const j = await r.json() as { url?: string };
    return j.url ?? null;
  } catch {
    return null;
  }
}

/** Link do Google Maps z trasą komunikacją publiczną na konkretny dzień i godzinę (wyjazd o). */
export function mapsTransitUrl(fromName: string, toName: string, date?: string, time?: string): string {
  const base = `https://www.google.com/maps/dir/${encodeURIComponent(fromName)}/${encodeURIComponent(toName)}/`;
  if (!date) return base + 'data=!4m2!4m1!3e3';
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time ?? '08:00').split(':').map(Number);
  const ts = Date.UTC(y, m - 1, d, hh, mm) / 1000;
  return base + `data=!4m6!4m5!2m3!6e0!7e2!8j${ts}!3e3`;
}
