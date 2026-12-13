// Pobiera bazę połączeń lotniczych (github.com/Jonty/airline-route-data, aktualizowana co tydzień)
// i zapisuje:
//  - src/data/routes.json   – bezpośrednie połączenia z każdego lotniska (kompaktowo),
//  - src/data/carriers.json – kody przewoźników → nazwy,
//  - uzupełnia src/data/airports.json o liczbę połączeń (ranking wielkości), angielską nazwę miasta
//    i lotniska, których brakowało w OurAirports.
// Uruchom: npm run routes   (opcjonalnie: node scripts/build-routes.mjs ścieżka/do/airline_routes.json)
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = 'https://raw.githubusercontent.com/Jonty/airline-route-data/main/airline_routes.json';
const file = process.argv[2];
const data = file ? JSON.parse(readFileSync(file, 'utf8')) : await fetch(SRC).then(r => { if (!r.ok) throw new Error('routes ' + r.status); return r.json(); });

const airportsUrl = new URL('../src/data/airports.json', import.meta.url);
// wiersz: [kod, nazwa, gmina, kraj, lat, lon, rozmiar, liczbaPołączeń?, miastoEn?]
const rows = JSON.parse(readFileSync(airportsUrl, 'utf8')).map(r => r.slice(0, 7));
const byCode = new Map(rows.map(r => [r[0], r]));

const routes = {};
const carriers = {};
let added = 0;
for (const [code, a] of Object.entries(data)) {
  if (!/^[A-Z]{3}$/.test(code)) continue;
  const list = (a.routes ?? []).filter(r => /^[A-Z]{3}$/.test(r.iata));
  let row = byCode.get(code);
  if (!row && list.length) {
    row = [code, a.name, a.city_name ?? '', a.country_code, Math.round(+a.latitude * 1e4) / 1e4, Math.round(+a.longitude * 1e4) / 1e4, 1];
    rows.push(row); byCode.set(code, row); added++;
  }
  if (!row) continue;
  row[7] = list.length;
  if (a.city_name) row[8] = a.city_name;
  if (!list.length) continue;
  routes[code] = list.map(r => {
    const cs = (r.carriers ?? []).map(c => { if (c.iata) carriers[c.iata] ??= c.name; return c.iata; }).filter(Boolean);
    return `${r.iata},${r.min ?? ''},${cs.join('+')}`;
  }).join(';');
}

writeFileSync(airportsUrl, JSON.stringify(rows));
writeFileSync(new URL('../src/data/routes.json', import.meta.url), JSON.stringify(routes));
writeFileSync(new URL('../src/data/carriers.json', import.meta.url), JSON.stringify(carriers));
console.log('lotniska z połączeniami:', Object.keys(routes).length, '· dodane lotniska:', added, '· przewoźnicy:', Object.keys(carriers).length);
