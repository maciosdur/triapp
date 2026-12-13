import { AIRPORTS, countryName } from './airports';

export interface CitySummary { title: string; extract: string; image?: string; url: string; lat?: number; lon?: number }
export interface Place { title: string; description?: string; image?: string; url: string; dist?: number }

const cache = new Map<string, Promise<any>>();
function getJSON(url: string): Promise<any> {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))));
  return cache.get(url)!;
}

async function plTitle(cityEn: string): Promise<string | null> {
  const j = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(cityEn)}&prop=langlinks&lllang=pl&redirects=1&format=json&origin=*`);
  const pages = Object.values(j?.query?.pages ?? {}) as any[];
  return pages[0]?.langlinks?.[0]?.['*'] ?? null;
}

async function summary(lang: string, title: string): Promise<CitySummary | null> {
  try {
    const j = await getJSON(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
    if (j.type === 'disambiguation' || !j.extract) return null;
    return {
      title: j.title, extract: j.extract, image: j.thumbnail?.source,
      url: j.content_urls?.desktop?.page ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      lat: j.coordinates?.lat, lon: j.coordinates?.lon,
    };
  } catch { return null; }
}

export async function citySummary(code: string): Promise<CitySummary | null> {
  const a = AIRPORTS.get(code);
  if (!a) return null;
  // znamy polską nazwę miasta (a nie np. gminy z lotniskiem) – szukamy jej najpierw
  if (a.city !== a.cityEn) {
    const pl = a.city.replace(/\s*\(.*\)/, '').replace(/ (Beauvais|Charleroi|Skavsta|Torp|Modlin)$/, '');
    const s = await summary('pl', pl);
    if (s) return s;
  }
  try {
    const t = await plTitle(a.cityEn);
    if (t) { const s = await summary('pl', t); if (s) return s; }
  } catch { /* spróbuj dalej */ }
  return (await summary('pl', a.city)) ?? (await summary('en', a.cityEn)) ?? (await summary('en', `${a.cityEn}, ${countryName(a.country)}`));
}

const SKIP = /ulica|ulicy|aleja|przystanek|stacja (kolejowa|metra)|osiedle|dzielnica|gmina|parafia|szkoła|liceum|sołectwo|wieś|okręg|powiat|państwo|królestwo|księstwo|prowincja|region|metropolia|miasto (w|we|na)|stolica|street|station|district|neighbourhood|school|metro|tram|bus stop|constituency|ward\b|electoral|kingdom|province|comune|city in|capital of/i;

export async function attractions(lat: number, lon: number, lang = 'pl', exclude = ''): Promise<Place[]> {
  const j = await getJSON(`https://${lang}.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat}%7C${lon}&ggsradius=10000&ggslimit=60&prop=pageimages%7Cdescription%7Cinfo%7Ccoordinates&piprop=thumbnail&pithumbsize=320&format=json&origin=*`);
  const pages = Object.values(j?.query?.pages ?? {}) as any[];
  return pages
    .filter(p => !SKIP.test(`${p.title} ${p.description ?? ''}`) && p.title !== exclude)
    .sort((a, b) => (b.thumbnail ? 1 : 0) - (a.thumbnail ? 1 : 0) || b.length - a.length)
    .slice(0, 12)
    .map(p => ({
      title: p.title, description: p.description, image: p.thumbnail?.source,
      url: `https://${lang}.wikipedia.org/?curid=${p.pageid}`,
    }));
}
