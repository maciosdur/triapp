// Pobiera bazę lotnisk z OurAirports (domena publiczna) i zapisuje odchudzony JSON.
// Uruchom: npm run data
import { writeFileSync } from 'node:fs';

const BASE = 'https://davidmegginson.github.io/ourairports-data/';

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...data] = rows;
  return data.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const [airportsCsv, countriesCsv] = await Promise.all(
  ['airports.csv', 'countries.csv'].map(f => fetch(BASE + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.text(); }))
);

const countries = {};
for (const c of parseCSV(countriesCsv)) countries[c.code] = c.name;

const airports = parseCSV(airportsCsv)
  .filter(a => a.iata_code && /^[A-Z]{3}$/.test(a.iata_code) && a.scheduled_service === 'yes'
    && (a.type === 'large_airport' || a.type === 'medium_airport' || a.type === 'small_airport'))
  .map(a => [
    a.iata_code,
    a.name,
    a.municipality || '',
    a.iso_country,
    Math.round(+a.latitude_deg * 1e4) / 1e4,
    Math.round(+a.longitude_deg * 1e4) / 1e4,
    a.type === 'large_airport' ? 3 : a.type === 'medium_airport' ? 2 : 1,
  ]);

// usuń duplikaty IATA (zostaw większe lotnisko)
const byCode = new Map();
for (const a of airports) { const p = byCode.get(a[0]); if (!p || p[6] < a[6]) byCode.set(a[0], a); }

writeFileSync(new URL('../src/data/airports.json', import.meta.url), JSON.stringify([...byCode.values()]));
writeFileSync(new URL('../src/data/countries.json', import.meta.url), JSON.stringify(countries));
console.log('airports:', byCode.size, 'countries:', Object.keys(countries).length);
