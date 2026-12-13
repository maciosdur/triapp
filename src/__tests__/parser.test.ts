import { describe, expect, it } from 'vitest';
import { parseBulk, parseDates, parseLink, parsePlaces, parsePrice } from '../lib/linkParser';
import { searchAirports } from '../lib/airports';

describe('parseLink', () => {
  it('Skyscanner – konkretny dzień', () => {
    const d = parseLink('https://www.skyscanner.pl/transport/loty/waw/otp/261015/?adultsv2=1&rtn=0');
    expect([d.from, d.to, d.dateFrom, d.dateTo]).toEqual(['WAW', 'OTP', '2026-10-15', '2026-10-15']);
  });
  it('Skyscanner – cały miesiąc jako okres, kod miejski', () => {
    const d = parseLink('https://www.skyscanner.net/transport/flights/krk/lond/2611/');
    expect(d.from).toBe('KRK');
    expect(d.to).toBe('LHR');
    expect([d.dateFrom, d.dateTo]).toEqual(['2026-11-01', '2026-11-30']);
  });
  it('Skyscanner – w obie strony', () => {
    const d = parseLink('https://www.skyscanner.pl/transport/loty/waw/bud/261015/261020/');
    expect(d.returnDate).toBe('2026-10-20');
  });
  it('Kiwi – polskie nazwy i zakres dat', () => {
    const d = parseLink('https://www.kiwi.com/pl/search/results/bukareszt-rumunia/sofia-bulgaria/2026-10-18_2026-10-22/no-return');
    expect([d.from, d.to, d.dateFrom, d.dateTo]).toEqual(['OTP', 'SOF', '2026-10-18', '2026-10-22']);
  });
  it('Ryanair', () => {
    const d = parseLink('https://www.ryanair.com/pl/pl/trip/flights/select?adults=1&dateOut=2026-11-03&originIata=KRK&destinationIata=NAP&isReturn=false');
    expect([d.from, d.to, d.dateFrom, d.carrier]).toEqual(['KRK', 'NAP', '2026-11-03', 'Ryanair']);
  });
  it('Wizz Air', () => {
    const d = parseLink('https://wizzair.com/pl-pl/booking/select-flight/KTW/CLJ/2026-10-12/null/1/0/0/null');
    expect([d.from, d.to, d.dateFrom]).toEqual(['KTW', 'CLJ', '2026-10-12']);
  });
  it('Google Flights q=', () => {
    const d = parseLink('https://www.google.com/travel/flights?q=Flights%20to%20ATH%20from%20SOF%20on%202026-10-21');
    expect([d.from, d.to, d.dateFrom]).toEqual(['SOF', 'ATH', '2026-10-21']);
  });
  it('Kayak', () => {
    const d = parseLink('https://www.kayak.pl/flights/WAW-TIA/2026-12-01?sort=price_a');
    expect([d.from, d.to, d.dateFrom]).toEqual(['WAW', 'TIA', '2026-12-01']);
  });
  it('Azair', () => {
    const d = parseLink('https://www.azair.eu/azfin.php?srcAirport=Warsaw+%5BWAW%5D&dstAirport=Bari+%5BBRI%5D&depdate=10.11.2026&arrdate=20.11.2026');
    expect([d.from, d.to, d.dateFrom, d.dateTo]).toEqual(['WAW', 'BRI', '2026-11-10', '2026-11-20']);
  });
  it('FlixBus – tylko data, tryb autobus', () => {
    const d = parseLink('https://shop.flixbus.pl/search?departureCity=abc&arrivalCity=def&rideDate=21.10.2026');
    expect([d.mode, d.dateFrom]).toEqual(['bus', '2026-10-21']);
  });
});

describe('tekst', () => {
  it('ceny', () => {
    expect(parsePrice('tylko 89 zł!')).toEqual({ price: 89, currency: 'PLN' });
    expect(parsePrice('€24,99')).toEqual({ price: 24.99, currency: 'EUR' });
    expect(parsePrice('19 EUR')).toEqual({ price: 19, currency: 'EUR' });
    expect(parsePrice('Kraków -> Neapol 12.11 79 zl')).toEqual({ price: 79, currency: 'PLN' });
    expect(parsePrice('1 299 zł')).toEqual({ price: 1299, currency: 'PLN' });
  });
  it('daty', () => {
    expect(parseDates('15-20.10.2026')).toEqual({ from: '2026-10-15', to: '2026-10-20' });
    expect(parseDates('2026-10-15')).toEqual({ from: '2026-10-15', to: '2026-10-15' });
    expect(parseDates('15.10.2026 - 22.10.2026')).toEqual({ from: '2026-10-15', to: '2026-10-22' });
  });
  it('miejsca po polsku', () => {
    expect(parsePlaces('Kraków → Neapol 12.11')).toEqual({ from: 'KRK', to: 'NAP' });
    expect(parsePlaces('OTP SOF bus')).toEqual({ from: 'OTP', to: 'SOF' });
  });
  it('wiele linii naraz', () => {
    const r = parseBulk('https://www.skyscanner.pl/transport/loty/waw/otp/261015/ 89 zł\nKraków → Neapol 12.11.2026 79 zł\n\nśmieci');
    expect(r).toHaveLength(2);
    expect(r[0].price).toBe(89);
    expect(r[1].from).toBe('KRK');
    expect(r[1].dateFrom).toBe('2026-11-12');
  });
});

describe('wyszukiwarka lotnisk', () => {
  it('znajduje po polskiej nazwie', () => {
    expect(searchAirports('Bukareszt')[0].code).toBe('OTP');
    expect(searchAirports('wieden')[0].code).toBe('VIE');
    expect(searchAirports('NAP')[0].code).toBe('NAP');
  });
});

describe('Skyscanner – link do wybranego lotu', () => {
  const url = 'https://www.skyscanner.pl/transport/loty/wro/mara/270201/270213/itinerary/H4sIAAAAAAAA_-Py4_Lh4uLisDQ1MzcxNDUVgrKNLU3Npbg5XvMLMEkwKvBq8CvBOfwaylpsusaGloamRkDawMLI2IrFxNzMwIHRi4ELyTyQGUJIZsPM41UQQJjHqyCEYZ4hyDxTS5B5ALaxcBygAAAA?adultsv2=1&cabinclass=economy&childrenv2=&inboundaltsenabled=false&outboundaltsenabled=false&preferdirects=true&rtn=1&priceSourceId=&priceTrace=%7Bbl%7D%3A202612120450*D*WRO*SUF*20270201*ryan*FR%7C202612120657*D*SUF*WRO*20270213*ryan*FR&qp_prevCurrency=PLN&qp_prevPrice=197&qp_prevProvider=ins_month';
  it('odczytuje lotniska, daty, przewoźnika i cenę', () => {
    const d = parseLink(url);
    expect([d.from, d.to, d.dateFrom, d.returnDate, d.carrier, d.price, d.currency]).toEqual(['WRO', 'SUF', '2027-02-01', '2027-02-13', 'Ryanair', 197, 'PLN']);
  });
  it('tworzy dwa odcinki z połową ceny', () => {
    const r = parseBulk(url);
    expect(r.map(x => [x.from, x.to, x.dateFrom, x.price])).toEqual([['WRO', 'SUF', '2027-02-01', 98.5], ['SUF', 'WRO', '2027-02-13', 98.5]]);
  });
  it('open-jaw: powrót z innego lotniska', () => {
    const r = parseBulk('https://www.skyscanner.pl/transport/loty/wro/mara/270201/270213/?priceTrace=x%3A1*D*WRO*SUF*20270201*ryan*FR%7C2*D*NAP*KTW*20270213*wizz*W6&qp_prevPrice=300&qp_prevCurrency=PLN');
    expect(r[1].from).toBe('NAP');
    expect(r[1].to).toBe('KTW');
    expect(r[1].carrier).toBe('Wizz Air');
  });
});

describe('linki do Kiwi', () => {
  it('używają miasta, a nie gminy lotniska', async () => {
    const { kiwiSlug } = await import('../lib/searchLinks');
    expect(kiwiSlug('KRK')).toBe('krakow-poland');
    expect(kiwiSlug('ATH')).toBe('athens-greece');
    expect(kiwiSlug('PRG')).toBe('prague-czech-republic');
    expect(kiwiSlug('SUF')).toBe('lamezia-terme-italy');
    expect(kiwiSlug('STN')).toBe('london-united-kingdom');
  });
});
