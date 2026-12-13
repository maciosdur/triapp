import { AIRPORTS, countryName } from './airports';
import { monthEnd, monthStart } from './dates';
import type { Mode } from './types';
import { CITY_EN } from './topAirports';

export interface SearchLink {
  name: string;
  url: string;
}

const yymmdd = (iso: string) => iso.slice(2).replace(/-/g, '');
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Nazwy krajów w adresach Kiwi, gdy różnią się od nazw z Intl.
const KIWI_COUNTRY: Record<string, string> = {
  CZ: 'czech-republic', TR: 'turkey', BA: 'bosnia-and-herzegovina', MK: 'north-macedonia', MD: 'moldova', RU: 'russia',
  GB: 'united-kingdom', US: 'united-states', KR: 'south-korea', CV: 'cape-verde', CI: 'ivory-coast',
};

/** Miasto po angielsku: z listy głównych lotnisk, inaczej gmina z OurAirports bez dopisków („Luton, Luton”, „Lamezia Terme (CZ)”). */
export function cityEnglish(code: string): string {
  const a = AIRPORTS.get(code);
  return CITY_EN.get(code) ?? (a ? a.cityEn.replace(/\s*\(.*?\)/g, '').split(',')[0].replace(/ Island$/, '').trim() : code);
}

export function kiwiSlug(code: string): string {
  const a = AIRPORTS.get(code);
  if (!a) return code.toLowerCase();
  let country = KIWI_COUNTRY[a.country];
  if (!country) {
    try { country = slug(new Intl.DisplayNames(['en'], { type: 'region' }).of(a.country) ?? a.country); } catch { country = a.country.toLowerCase(); }
  }
  return `${slug(cityEnglish(code))}-${country}`;
}

/** Linki do wyszukiwarek dla danej trasy i dnia. */
export function searchLinks(from: string, to: string, date: string, mode: Mode = 'flight'): SearchLink[] {
  const A = AIRPORTS.get(from), B = AIRPORTS.get(to);
  const f = from.toLowerCase(), t = to.toLowerCase();
  if (mode !== 'flight') {
    const ca = A ? cityEnglish(from) : from, cb = B ? cityEnglish(to) : to;
    const d = date.split('-').reverse().join('.');
    return [
      { name: 'Rome2rio', url: `https://www.rome2rio.com/map/${encodeURIComponent(ca)}/${encodeURIComponent(cb)}` },
      { name: 'Omio', url: `https://www.omio.pl/search?departure=${encodeURIComponent(ca)}&arrival=${encodeURIComponent(cb)}&date=${date}` },
      { name: 'FlixBus', url: `https://www.flixbus.pl/?departureDate=${d}` },
      { name: 'Google Maps', url: `https://www.google.com/maps/dir/${encodeURIComponent(ca)}/${encodeURIComponent(cb)}/data=!4m2!4m1!3e3` },
    ];
  }
  return [
    { name: 'Skyscanner', url: `https://www.skyscanner.pl/transport/loty/${f}/${t}/${yymmdd(date)}/?adultsv2=1&cabinclass=economy&rtn=0` },
    { name: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${from} to ${to} on ${date} one way`)}&hl=pl&curr=PLN` },
    { name: 'Kiwi', url: `https://www.kiwi.com/pl/search/results/${kiwiSlug(from)}/${kiwiSlug(to)}/${date}/no-return` },
    { name: 'Kayak', url: `https://www.kayak.pl/flights/${from}-${to}/${date}?sort=price_a` },
    { name: 'Azair', url: `https://www.azair.eu/azfin.php?searchtype=flexi&tp=0&isOneway=oneway&srcAirport=${encodeURIComponent(`[${from}]`)}&dstAirport=${encodeURIComponent(`[${to}]`)}&depdate=${date.split('-').reverse().join('.')}&arrdate=${date.split('-').reverse().join('.')}&minDaysStay=1&maxDaysStay=8&currency=PLN&adults=1&lang=pl` },
  ];
}

 /** Linki do wyszukiwarek dla trasy w dowolny dzień miesiąca (YYYY-MM). */
export function monthSearchLinks(from: string, to: string, month: string): SearchLink[] {
  const a = monthStart(month), b = monthEnd(month);
  const oym = a.slice(2, 4) + a.slice(5, 7);
  const f = from.toLowerCase(), t = to.toLowerCase();
  const dmy = (iso: string) => iso.split('-').reverse().join('.');
  return [
    { name: 'Skyscanner', url: `https://www.skyscanner.pl/transport/loty/${f}/${t}/?adultsv2=1&cabinclass=economy&rtn=0&oym=${oym}&selectedoday=01` },
    { name: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${from} to ${to} in ${a.slice(0, 7)} one way`)}&hl=pl&curr=PLN` },
    { name: 'Kiwi', url: `https://www.kiwi.com/pl/search/results/${kiwiSlug(from)}/${kiwiSlug(to)}/${a}_${b}/no-return` },
    { name: 'Azair', url: `https://www.azair.eu/azfin.php?searchtype=flexi&tp=0&isOneway=oneway&srcAirport=${encodeURIComponent(`[${from}]`)}&dstAirport=${encodeURIComponent(`[${to}]`)}&depdate=${dmy(a)}&arrdate=${dmy(b)}&currency=PLN&adults=1&lang=pl` },
  ];
}

/** Linki do „lotów wszędzie” z danego lotniska w danym miesiącu. */
export function exploreLinks(from: string, month: string): SearchLink[] {
  const a = monthStart(month), b = monthEnd(month);
  const oym = a.slice(2, 4) + a.slice(5, 7);
  return [
    { name: 'Skyscanner – wszędzie', url: `https://www.skyscanner.pl/transport/loty-z/${from.toLowerCase()}/?adultsv2=1&cabinclass=economy&rtn=0&oym=${oym}` },
    { name: 'Google Flights – Explore', url: `https://www.google.com/travel/explore?q=${encodeURIComponent(`flights from ${from} in ${a.slice(0, 7)} one way`)}&hl=pl&curr=PLN` },
    { name: 'Kiwi – dokądkolwiek', url: `https://www.kiwi.com/pl/search/tiles/${kiwiSlug(from)}/anywhere/${a}_${b}/no-return` },
    { name: 'Azair – dokądkolwiek', url: `https://www.azair.eu/azfin.php?searchtype=flexi&tp=0&isOneway=oneway&srcAirport=${encodeURIComponent(`[${from}]`)}&dstAirport=Anywhere&depdate=${a.split('-').reverse().join('.')}&arrdate=${b.split('-').reverse().join('.')}&currency=PLN&lang=pl` },
    { name: 'FlightConnections', url: `https://www.flightconnections.com/flights-from-${from.toLowerCase()}` },
  ];
}

export function cityLinks(code: string): SearchLink[] {
  const a = AIRPORTS.get(code);
  if (!a) return [];
  const q = encodeURIComponent(`${cityEnglish(code)}, ${countryName(a.country)}`);
  return [
    { name: 'Wikivoyage', url: `https://pl.wikivoyage.org/w/index.php?search=${encodeURIComponent(a.city)}` },
    { name: 'Google Maps', url: `https://www.google.com/maps/search/${q}` },
    { name: 'Booking', url: `https://www.booking.com/searchresults.pl.html?ss=${q}` },
    { name: 'Hostelworld', url: `https://www.hostelworld.com/search?search_keywords=${q}` },
    { name: 'Atrakcje (Google)', url: `https://www.google.com/search?q=${encodeURIComponent(`${a.city} co zobaczyć`)}` },
  ];
}

/** Linki do przejazdu między lotniskami (zmiana lotniska w czasie przesiadki): autobusy, pociągi, transfery. */
export function transferLinks(from: string, to: string, date: string): SearchLink[] {
  const A = AIRPORTS.get(from), B = AIRPORTS.get(to);
  const an = A ? `${A.name} (${from})` : from, bn = B ? `${B.name} (${to})` : to;
  const ca = A ? cityEnglish(from) : from, cb = B ? cityEnglish(to) : to;
  const d = date.split('-').reverse().join('.');
  const links: SearchLink[] = [
    { name: 'Google Maps', url: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(an)}&destination=${encodeURIComponent(bn)}&travelmode=transit` },
    { name: 'Rome2rio', url: `https://www.rome2rio.com/map/${encodeURIComponent(A?.name ?? from)}/${encodeURIComponent(B?.name ?? to)}` },
    { name: 'FlixBus', url: `https://www.flixbus.pl/?departureDate=${d}` },
  ];
  if (ca !== cb) links.push({ name: 'Omio', url: `https://www.omio.pl/search?departure=${encodeURIComponent(ca)}&arrival=${encodeURIComponent(cb)}&date=${date}` });
  links.push({ name: 'Google', url: `https://www.google.com/search?q=${encodeURIComponent(`${from} ${to} airport transfer bus shuttle`)}` });
  return links;
}
