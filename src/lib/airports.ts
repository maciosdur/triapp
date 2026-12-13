import raw from '../data/airports.json';
import { haversine } from './geo';

export interface Airport {
  code: string;
  name: string;
  city: string; // nazwa miasta do wyświetlania (po polsku, jeśli znamy)
  cityEn: string;
  country: string; // ISO-2
  lat: number;
  lon: number;
  size: number; // 3 duże, 2 średnie, 1 małe
  /** Liczba bezpośrednich połączeń (0 = brak danych / brak lotów pasażerskich). */
  routes: number;
}

// Polskie nazwy miast dla popularnych lotnisk (OurAirports podaje często nazwę gminy, np. „Otopeni”).
const PL_CITY = `WAW Warszawa|WMI Warszawa|KRK Kraków|KTW Katowice|GDN Gdańsk|WRO Wrocław|POZ Poznań|LCJ Łódź|RZE Rzeszów|LUZ Lublin|SZZ Szczecin|BZG Bydgoszcz|SZY Olsztyn|IEG Zielona Góra|RDO Radom
OTP Bukareszt|BBU Bukareszt|CLJ Kluż-Napoka|TSR Timișoara|IAS Jassy|SBZ Sybin|CND Konstanca|SUJ Satu Mare|OMR Oradea|TGM Târgu Mureș|BCM Bacău|CRA Krajowa
LHR Londyn|LGW Londyn|STN Londyn|LTN Londyn|LCY Londyn|SEN Londyn|MAN Manchester|EDI Edynburg|GLA Glasgow|BHX Birmingham|LPL Liverpool|BRS Bristol|NCL Newcastle|LBA Leeds|EMA Nottingham|BFS Belfast|DUB Dublin|ORK Cork|SNN Shannon|ABZ Aberdeen
CDG Paryż|ORY Paryż|BVA Paryż Beauvais|NCE Nicea|MRS Marsylia|LYS Lyon|TLS Tuluza|BOD Bordeaux|NTE Nantes|BIQ Biarritz|MPL Montpellier|BSL Bazylea|GNB Grenoble
FCO Rzym|CIA Rzym|MXP Mediolan|LIN Mediolan|BGY Bergamo|VCE Wenecja|TSF Treviso|NAP Neapol|BLQ Bolonia|PSA Piza|FLR Florencja|TRN Turyn|GOA Genua|BRI Bari|BDS Brindisi|CTA Katania|PMO Palermo|CAG Cagliari|OLB Olbia|AHO Alghero|VRN Werona|TRS Triest|PSR Pescara|SUF Lamezia Terme|FAE Wyspy Owcze|AOI Ankona|RMI Rimini|CUF Cuneo|PEG Perugia|TPS Trapani|CIY Comiso
MAD Madryt|BCN Barcelona|GRO Girona|REU Reus|VLC Walencja|AGP Malaga|ALC Alicante|SVQ Sewilla|PMI Palma de Mallorca|IBZ Ibiza|MAH Minorka|BIO Bilbao|SDR Santander|SCQ Santiago de Compostela|VGO Vigo|ZAZ Saragossa|GRX Grenada|LEI Almería|RMU Murcja|TFS Teneryfa|TFN Teneryfa|LPA Gran Canaria|ACE Lanzarote|FUE Fuerteventura|SPC La Palma|OVD Oviedo|XRY Jerez
LIS Lizbona|OPO Porto|FAO Faro|FNC Madera|PDL Azory
BER Berlin|HAM Hamburg|MUC Monachium|FRA Frankfurt|HHN Frankfurt-Hahn|DUS Düsseldorf|NRN Weeze|CGN Kolonia|STR Stuttgart|NUE Norymberga|DTM Dortmund|BRE Brema|HAJ Hanower|LEJ Lipsk|DRS Drezno|FMM Memmingen|FKB Karlsruhe|PAD Paderborn|SCN Saarbrücken
AMS Amsterdam|EIN Eindhoven|RTM Rotterdam|BRU Bruksela|CRL Bruksela Charleroi|LGG Liège|ANR Antwerpia|LUX Luksemburg
VIE Wiedeń|SZG Salzburg|INN Innsbruck|GRZ Graz|LNZ Linz|KLU Klagenfurt
ZRH Zurych|GVA Genewa|BRN Berno
PRG Praga|BRQ Brno|OSR Ostrawa|PED Pardubice|BTS Bratysława|KSC Koszyce|BUD Budapeszt|DEB Debreczyn
LJU Lublana|ZAG Zagrzeb|SPU Split|DBV Dubrownik|ZAD Zadar|PUY Pula|RJK Rijeka|OSI Osijek
BEG Belgrad|INI Nisz|SJJ Sarajewo|TZL Tuzla|BNX Banja Luka|OMO Mostar|TGD Podgorica|TIV Tivat|SKP Skopje|OHD Ochryda|TIA Tirana|PRN Prisztina
SOF Sofia|VAR Warna|BOJ Burgas|PDV Płowdiw
ATH Ateny|SKG Saloniki|HER Heraklion (Kreta)|CHQ Chania (Kreta)|RHO Rodos|CFU Korfu|KGS Kos|JTR Santoryn|JMK Mykonos|ZTH Zakintos|EFL Kefalonia|PVK Preweza|KLX Kalamata|VOL Wolos|PFO Pafos|LCA Larnaka|ECN Nikozja
MLA Malta
IST Stambuł|SAW Stambuł|AYT Antalya|DLM Dalaman|BJV Bodrum|ADB Izmir|ESB Ankara|ASR Kayseri|NAV Kapadocja|TZX Trabzon
CPH Kopenhaga|BLL Billund|AAL Aalborg|AAR Aarhus|ARN Sztokholm|NYO Sztokholm Skavsta|BMA Sztokholm|GOT Göteborg|MMX Malmö|OSL Oslo|TRF Oslo Torp|BGO Bergen|TRD Trondheim|SVG Stavanger|TOS Tromsø|HEL Helsinki|TMP Tampere|TKU Turku|RVN Rovaniemi|KEF Reykjavík|BOO Bodø
VNO Wilno|KUN Kowno|PLQ Połąga|RIX Ryga|TLL Tallinn
KIV Kiszyniów|TBS Tbilisi|KUT Kutaisi|BUS Batumi|EVN Erywań|GYD Baku
TLV Tel Awiw|ETM Ejlat|AMM Amman|AQJ Akaba|BEY Bejrut|CAI Kair|HRG Hurghada|SSH Szarm el-Szejk|RMF Marsa Alam|RAK Marrakesz|CMN Casablanca|AGA Agadir|FEZ Fez|TNG Tanger|RBA Rabat|TUN Tunis|NBE Enfidha|DJE Dżerba|MIR Monastyr|ALG Algier
DXB Dubaj|DWC Dubaj|SHJ Szardża|AUH Abu Zabi|DOH Doha|BAH Bahrajn|MCT Maskat|RUH Rijad|JED Dżudda`;

const PL: Record<string, string> = {};
/** Główne lotnisko danego miasta (pierwsze na liście), np. OTP dla Bukaresztu. */
const PRIMARY = new Set<string>();
const seenCity = new Set<string>();
for (const line of PL_CITY.split('\n'))
  for (const item of line.split('|')) {
    const i = item.indexOf(' ');
    const code = item.slice(0, i).trim(), city = item.slice(i + 1).trim();
    PL[code] = city;
    const base = city.split(' ')[0];
    if (!seenCity.has(base)) { seenCity.add(base); PRIMARY.add(code); }
  }

// Lotniska, których brakuje w danych (np. brak flagi scheduled_service).
const EXTRA: [string, string, string, string, number, number, number][] = [
  ['KIV', 'Chișinău International Airport', 'Chișinău', 'MD', 46.9277, 28.931, 3],
];

function cleanCity(municipality: string, name: string): string {
  let c = municipality.split(',')[0].replace(/\s*\(.*\)\s*/g, '').trim();
  if (!c) c = name.replace(/(International )?Airport.*$/i, '').trim();
  return c;
}

export const AIRPORT_LIST: Airport[] = [...(raw as any[]), ...EXTRA]
  .filter((r, i, arr) => arr.findIndex(x => x[0] === r[0]) === i)
  .map(r => {
    const cityEn = r[8] || cleanCity(r[2], r[1]);
    return { code: r[0], name: r[1], cityEn, city: PL[r[0]] ?? cityEn, country: r[3], lat: r[4], lon: r[5], size: r[6], routes: r[7] ?? 0 };
  });

export const AIRPORTS = new Map(AIRPORT_LIST.map(a => [a.code, a]));

/** Ranking lotnisk świata wg liczby bezpośrednich połączeń (0 = największe). */
export const WORLD_RANK = new Map(
  AIRPORT_LIST.filter(a => a.routes > 0).sort((a, b) => b.routes - a.routes || b.size - a.size).map((a, i) => [a.code, i]),
);
/** Największe lotnisko każdego kraju – zawsze widoczne na mapie. */
export const COUNTRY_TOP = new Set(
  [...AIRPORT_LIST.filter(a => a.routes > 0).reduce((m, a) => {
    const p = m.get(a.country);
    if (!p || a.routes > p.routes) m.set(a.country, a);
    return m;
  }, new Map<string, Airport>()).values()].map(a => a.code),
);

/** Kody miejskie (Skyscanner, Travelpayouts) → lotniska. */
export const METRO: Record<string, string[]> = {
  LON: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'], LOND: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'],
  PAR: ['CDG', 'ORY', 'BVA'], PARI: ['CDG', 'ORY', 'BVA'],
  MIL: ['MXP', 'LIN', 'BGY'], MILA: ['MXP', 'LIN', 'BGY'],
  ROM: ['FCO', 'CIA'], ROME: ['FCO', 'CIA'],
  STO: ['ARN', 'NYO', 'BMA'], STOC: ['ARN', 'NYO', 'BMA'],
  BUH: ['OTP', 'BBU'], BUCH: ['OTP', 'BBU'],
  WAR: ['WAW', 'WMI'], WARS: ['WAW', 'WMI'],
  OSL: ['OSL', 'TRF'], OSLO: ['OSL', 'TRF'],
  IST: ['IST', 'SAW'], ISTA: ['IST', 'SAW'],
  BER: ['BER'], BERL: ['BER'],
  BRU: ['BRU', 'CRL'], BRUS: ['BRU', 'CRL'],
  VCE: ['VCE', 'TSF'], VENI: ['VCE', 'TSF'],
  TCI: ['TFS', 'TFN'], TENE: ['TFS', 'TFN'],
  NYC: ['JFK', 'EWR', 'LGA'], NYCA: ['JFK', 'EWR', 'LGA'],
  TYO: ['HND', 'NRT'], TYOA: ['HND', 'NRT'],
  MOW: ['SVO', 'DME', 'VKO'], MOSC: ['SVO', 'DME', 'VKO'],
  DXB: ['DXB', 'DWC'], DUBA: ['DXB', 'DWC'],
  REK: ['KEF'], REYK: ['KEF'],
  BUD: ['BUD'], BUDA: ['BUD'],
  FRA: ['FRA', 'HHN'], FRAN: ['FRA', 'HHN'],
  GLA: ['GLA', 'PIK'], BELF: ['BFS', 'BHD'], BFS: ['BFS', 'BHD'],
  MAN: ['MAN'], CHIA: ['ORD', 'MDW'], CHI: ['ORD', 'MDW'],
};

export function resolveCode(code: string | undefined | null): string | null {
  if (!code) return null;
  const c = code.toUpperCase();
  if (c.length === 3 && AIRPORTS.has(c)) return c;
  const m = METRO[c];
  if (m) return m.find(x => AIRPORTS.has(x)) ?? null;
  return null;
}

let displayNames: Intl.DisplayNames | null = null;
try { displayNames = new Intl.DisplayNames(['pl'], { type: 'region' }); } catch { displayNames = null; }

export function countryName(iso: string): string {
  try { return displayNames?.of(iso) ?? iso; } catch { return iso; }
}

export function flag(iso: string): string {
  if (!/^[A-Z]{2}$/.test(iso)) return '';
  return String.fromCodePoint(...[...iso].map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim();
}

// Polskie nazwy krajów do wyszukiwania (np. „Rumunia”).
const countryIndex: { iso: string; n: string }[] = [];
for (const iso of new Set(AIRPORT_LIST.map(a => a.country))) countryIndex.push({ iso, n: normalize(countryName(iso)) });

const index = AIRPORT_LIST.map(a => ({
  a,
  city: normalize(a.city),
  cityEn: normalize(a.cityEn),
  name: normalize(a.name),
}));

export function searchAirports(q: string, limit = 8): Airport[] {
  const n = normalize(q);
  if (!n) return [];
  const up = q.trim().toUpperCase();
  const countries = new Set(countryIndex.filter(c => c.n.startsWith(n) && n.length >= 3).map(c => c.iso));
  const scored: { a: Airport; s: number }[] = [];
  for (const it of index) {
    let s = 0;
    if (it.a.code === up) s = 1000;
    else if (it.city === n || it.cityEn === n) s = 500;
    else if (it.city.startsWith(n) || it.cityEn.startsWith(n)) s = 300;
    else if (it.name.startsWith(n)) s = 200;
    else if (n.length >= 3 && (it.name.includes(n) || it.city.includes(n) || it.cityEn.includes(n))) s = 100;
    else if (countries.has(it.a.country)) s = 50;
    if (s) scored.push({ a: it.a, s: s + it.a.size * 20 + (PL[it.a.code] ? 15 : 0) + (PRIMARY.has(it.a.code) ? 25 : 0) });
  }
  scored.sort((x, y) => y.s - x.s);
  return scored.slice(0, limit).map(x => x.a);
}

/** Najlepsze dopasowanie nazwy miasta (np. z linku Kiwi) do lotniska. */
export function bestAirportFor(q: string): Airport | null {
  return searchAirports(q, 1)[0] ?? null;
}

export function distanceKm(a: string, b: string): number {
  const A = AIRPORTS.get(a), B = AIRPORTS.get(b);
  if (!A || !B) return Infinity;
  if (a === b) return 0;
  return haversine(A.lat, A.lon, B.lat, B.lon);
}

export function nearbyAirports(code: string, km: number, minSize = 1): { a: Airport; km: number }[] {
  const A = AIRPORTS.get(code);
  if (!A) return [];
  const out: { a: Airport; km: number }[] = [];
  for (const b of AIRPORT_LIST) {
    if (b.code === code || b.size < minSize) continue;
    const d = haversine(A.lat, A.lon, b.lat, b.lon);
    if (d <= km) out.push({ a: b, km: d });
  }
  return out.sort((x, y) => x.km - y.km);
}

export function label(code: string): string {
  const a = AIRPORTS.get(code);
  return a ? a.city : code;
}

export function isSameCity(a: string, b: string): boolean {
  if (a === b) return true;
  const A = AIRPORTS.get(a), B = AIRPORTS.get(b);
  return !!A && !!B && A.city === B.city && A.country === B.country;
}

// Strefa Schengen + UE – do ostrzeżeń o kontroli granicznej.
export const SCHENGEN = new Set('AT BE BG CZ DK EE FI FR DE GR HU IS IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH HR'.split(' '));
export const EU = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' '));
