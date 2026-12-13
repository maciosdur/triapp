import { describe, expect, it } from 'vitest';
import { enrichDrafts, parseBulk } from '../lib/linkParser';
import { departAfter, parseItineraryText } from '../lib/itinerary';

const TEXT = `Szczegóły lotu
Wylot czw., 11 lut 2027
Wszystkie godziny są podane w czasie lokalnym

Wizz Air Malta

Etap 1, Wizz Air Malta. Wylot z Lamezia Terme o godzinie 07:55. Przylot do Sphinx International o 19:35 11 lutego 2027. Czas trwania podróży: 10 godz. 40 min z 1 przesiadką.
Szczegóły
Lot w ramach 1 etapu realizowany przez Wizz Air Malta. Numer lotu: W46262.

 Wizz Air Malta
 
W46262
Wylot z Lamezia Terme o 07:55 11 lutego 2027.
07:55
SUF Lamezia Terme
Czas trwania lotu 1 godz. 10 min
1 godz. 10 min
Przylot do Rzym Fiumicino o godzinie 09:05 11 lutego 2027.
09:05
FCO Rzym Fiumicino
Długi czas oczekiwania na przesiadkę. 6 godz. 5 min między lotami.
6 godz. 05 min
Połączenie na lotniskuDługie oczekiwanie
Spędź czas komfortowo — [znajdź noclegi w pobliżu Rzym Fiumicino](https://www.skyscanner.pl/hotels/search?checkin=2027-02-11&checkout=2027-02-12&entity_id=95565065&currency=PLN&locale=pl-PL&market=PL&adults=1&rooms=1&source=XSellMap)
Lot w ramach 1 etapu realizowany przez Wizz Air Malta. Numer lotu: W46069.

 Wizz Air Malta
 
W46069
Wylot z Rzym Fiumicino o 15:10 11 lutego 2027.
15:10
FCO Rzym Fiumicino
Czas trwania lotu 3 godz. 25 min
3 godz. 25 min
Przylot do Sphinx International o godzinie 19:35 11 lutego 2027.
19:35
SPX Sphinx International
Lot w ramach 1 etapu kończy się czwartek, 11 lutego 2027.Przylot: czw., 11 lut 2027Czas trwania podróży: 10 godz. 40 min|Czas trwania podróży: 10 godz. 40 min`;

const LINK = 'https://www.skyscanner.pl/transport/loty/mara/spxe/270211/itinerary/H4sIAAAAAAAA_-Oay8jlw8XFxWFpamZubGlqLgRmm5qZGpiZSnFzvOYXYJLgVmDXMFeCczg1WLXYdI0NTC3NjKC0FYuZkZmRA6MXA5cvF5IJQtxcnIaWlubmpkYmhgjj-DW4EMYJayhjMc7AzBJkHADXogJ0oAAAAA==?adultsv2=1&cabinclass=economy&childrenv2=&inboundaltsenabled=false&outboundaltsenabled=false&rtn=0&priceSourceId=&priceTrace=%7Bbl%7D%3A202612011312*I*SUF*SPX*20270211*wivi*W4&qp_prevCurrency=PLN&qp_prevPrice=465&qp_prevProvider=ins_month';

describe('tekst „Szczegóły lotu”', () => {
  it('odczytuje segmenty z przesiadką', () => {
    const j = parseItineraryText(TEXT);
    expect(j).toHaveLength(1);
    expect(j[0].segments.map(s => [s.from, s.to, s.depTime, s.arrTime, s.flight])).toEqual([
      ['SUF', 'FCO', '07:55', '09:05', 'W46262'],
      ['FCO', 'SPX', '15:10', '19:35', 'W46069'],
    ]);
  });
  it('jeden lot SUF → SPX ze szczegółami odcinków', () => {
    const r = parseBulk(TEXT);
    expect(r).toHaveLength(1);
    const d = r[0];
    expect([d.from, d.to, d.dateFrom, d.depTime, d.arrTime, d.stops, d.via]).toEqual(['SUF', 'SPX', '2027-02-11', '07:55', '19:35', 1, ['FCO']]);
    expect(d.segments?.map(x => [x.from, x.to, x.depTime, x.arrTime, x.flight])).toEqual([
      ['SUF', 'FCO', '07:55', '09:05', 'W46262'], ['FCO', 'SPX', '15:10', '19:35', 'W46069']]);
    expect(d.notes).toContain('FCO 6 h 05 min');
    expect(d.link).toBeUndefined(); // link do hoteli jest pomijany
  });
  it('tekst + link: cena i link z linku', () => {
    const r = parseBulk(TEXT + '\n' + LINK);
    expect(r).toHaveLength(1);
    expect([r[0].price, r[0].link]).toEqual([465, LINK]);
  });
  it('lot nocny i przesiadka przez noc zwiększają dzień', () => {
    const j = parseItineraryText('Wylot pt., 5 mar 2027\n22:10\nWAW Warszawa\n01:30\nIST Stambuł\n09:00\nIST Stambuł\n11:00\nDXB Dubaj');
    expect(j[0].segments.map(s => [s.depDate, s.arrDate])).toEqual([['2027-03-05', '2027-03-06'], ['2027-03-06', '2027-03-06']]);
  });
});

describe('link Skyscannera – zakodowany plan lotu', () => {
  it('dociąga godziny, przesiadkę i numery lotów', async () => {
    const [d] = await enrichDrafts(parseBulk(LINK));
    expect([d.from, d.to, d.depTime, d.arrTime, d.stops, d.price, d.carrier]).toEqual(['SUF', 'SPX', '07:55', '19:35', 1, 465, 'Wizz Air']);
    expect(d.notes).toContain('6 h 05 min');
    expect(d.notes).toContain('W4 6262');
  });
  it('bilet w obie strony: godziny dla obu odcinków', async () => {
    const r = await enrichDrafts(parseBulk('https://www.skyscanner.pl/transport/loty/wro/mara/270201/270213/itinerary/H4sIAAAAAAAA_-Py4_Lh4uLisDQ1MzcxNDUVgrKNLU3Npbg5XvMLMEkwKvBq8CvBOfwaylpsusaGloamRkDawMLI2IrFxNzMwIHRi4ELyTyQGUJIZsPM41UQQJjHqyCEYZ4hyDxTS5B5ALaxcBygAAAA?rtn=1&priceTrace=%7Bbl%7D%3A202612120450*D*WRO*SUF*20270201*ryan*FR%7C202612120657*D*SUF*WRO*20270213*ryan*FR&qp_prevCurrency=PLN&qp_prevPrice=197'));
    expect(r.map(x => [x.from, x.depTime, x.arrTime, x.stops])).toEqual([['WRO', '13:15', '15:35', 0], ['SUF', '16:15', '18:35', 0]]);
  });
});

describe('link bez ceny (qp_prevPrice=OneWayNone) sklejony z tekstem', () => {
  const t = `https://www.skyscanner.pl/transport/loty/suf/mlaa/270211/itinerary/H4sIAAAAAAAA_-Oay8jlw8XFxWFpamZubGlqLgRmm5qZGpiZSnFzvOYXYJLgVmDXMFeCczg1WLXYdI0NTC3NjKC0FYuZkZmRA6MXA5cvF5IJQtxcnIZGFmZmFhbG5gjj-DWMEMYJaoiAjDO0NDQ1gtJWLBamZgYg4wAm4ex8oAAAAA==?rtn=0&priceTrace=&qp_prevCurrency=PLN&qp_prevPrice=OneWayNone&qp_prevProvider=ins_monthSzczegóły lotu
Wylot czw., 11 lut 2027
Lot w ramach 1 etapu realizowany przez Wizz Air Malta. Numer lotu: W46262.
07:55
SUF Lamezia Terme
09:05
FCO Rzym Fiumicino
Lot w ramach 1 etapu realizowany przez Ryanair. Numer lotu: FR8560.
15:50
FCO Rzym Fiumicino
17:20
MLA Malta Luqa`;
  it('link przycięty, cena pusta', () => {
    const [d] = parseBulk(t);
    expect([d.from, d.to, d.price, d.link?.endsWith('ins_month'), d.carrier]).toEqual(['SUF', 'MLA', null, true, 'Wizz Air Malta + Ryanair']);
    expect(d.segments?.map(x => x.carrier)).toEqual(['Wizz Air Malta', 'Ryanair']);
  });
  it('z listą ofert: najniższa cena', () => {
    const [d] = parseBulk(t + '\nKiwi.com\n211 zł\nMytrip\n340 zł');
    expect([d.price, d.currency]).toEqual([211, 'PLN']);
  });
});

describe('tekst z Google Flights', () => {
  const GF = `* Wylotczw., 4 mar
958 kg CO2e
14% niższa emisja
2 889 zł
21:50Port lotniczy Ałmaty (ALA)
Czas podróży: 6 godz. 10 min
W nocy
07:00+1Port lotniczy Hongkong (HKG)
Cathay PacificKlasa ekonomicznaAirbus A330CX 680
   * Więcej miejsca na nogi (81 cm)
   * Szacowana emisja: 300 kg CO2e
Czas na przesiadkę: 7 godz. 55 minHongkong (HKG)
Długa przesiadka
14:55+1Port lotniczy Hongkong (HKG)
Czas podróży: 11 godz.
W nocy
06:55+2Port lotniczy Auckland (AKL)
Cathay PacificKlasa ekonomicznaAirbus A350CX 195
   * Filmy na żądanie`;
  it('odczytuje segmenty z przesunięciem dni', () => {
    const [j] = parseItineraryText(GF);
    expect(j.segments.map(s => [s.from, s.to, s.depTime, s.arrTime, s.flight, s.carrier])).toEqual([
      ['ALA', 'HKG', '21:50', '07:00', 'CX 680', 'Cathay Pacific'],
      ['HKG', 'AKL', '14:55', '06:55', 'CX 195', 'Cathay Pacific'],
    ]);
    expect(j.segments[0].depDate.slice(5)).toBe('03-04');
    expect(j.segments[1].arrDate.slice(5)).toBe('03-06');
  });
  it('jeden lot ALA → AKL z ceną i przesiadką w HKG', () => {
    const [d] = parseBulk(GF);
    expect([d.from, d.to, d.depTime, d.arrTime, d.arrDayShift, d.stops, d.via, d.price, d.currency, d.carrier])
      .toEqual(['ALA', 'AKL', '21:50', '06:55', 2, 1, ['HKG'], 2889, 'PLN', 'Cathay Pacific']);
    expect(d.segments?.map(x => [x.from, x.to, x.depDate?.slice(5), x.flight])).toEqual([['ALA', 'HKG', '03-04', 'CX 680'], ['HKG', 'AKL', '03-05', 'CX 195']]);
  });
});

describe('przesiadka ze zmianą lotniska (Skyscanner, lot łączony)', () => {
  const T = `Las Palmas de Gran Canaria
Wylot wt., 12 sty 2027
Wszystkie godziny są podane w czasie lokalnym
Etap 1, Ryanair. Wylot z Lamezia Terme o godzinie 22:10. Przylot do Gran Canaria o 11:20 13 stycznia 2027. Przylot dzień później. Czas trwania podróży: 14 godz. 10 min z 1 przesiadką. Musisz zmienić lotnisko w: Mediolan.
Lot w ramach 1 etapu realizowany przez Ryanair. Numer lotu: FR1437. Realizowany przez Malta Air.
FR1437 | Realizowany przez Malta Air
Wylot z Lamezia Terme o 22:10 12 stycznia 2027.
22:10
SUF Lamezia Terme
Czas trwania lotu 1 godz. 49 min
Przylot do Mediolan Malpensa o godzinie 23:59 12 stycznia 2027.
23:59
MXP Mediolan Malpensa
7 godz. 56 min między lotami. Musisz zmienić lotnisko z Mediolan Malpensa na Mediolan Bergamo w ramach lotu łączonego.
ZMIEŃ LOTNISKO
Spędź czas komfortowo — [znajdź noclegi w pobliżu Mediolan Bergamo](https://www.skyscanner.pl/hotels/search?checkin=2027-01-12&checkout=2027-01-13&entity_id=95565071)
Lot w ramach 1 etapu realizowany przez Ryanair. Numer lotu: FR6091. Realizowany przez Malta Air.
FR6091 | Realizowany przez Malta Air
Wylot z Mediolan Bergamo o 07:55 13 stycznia 2027.
07:55
+1
BGY Mediolan Bergamo
Czas trwania lotu 4 godz. 25 min
Przylot do Gran Canaria o godzinie 11:20 13 stycznia 2027.
11:20
LPA Gran Canaria
Kiwi.com
Łącznie 245 zł.
245 zł
Mytrip
335 zł`;
  it('jeden lot SUF → LPA: dwa loty + przejazd MXP → BGY w odcinkach', () => {
    const r = parseBulk(T);
    expect(r).toHaveLength(1);
    const d = r[0];
    expect([d.from, d.to, d.dateFrom, d.depTime, d.arrTime, d.arrDayShift, d.price, d.selfTransfer]).toEqual(['SUF', 'LPA', '2027-01-12', '22:10', '11:20', 1, 245, true]);
    expect(d.segments?.map(x => [x.from, x.to, x.mode, x.depDate, x.depTime, x.transfer ?? false])).toEqual([
      ['SUF', 'MXP', 'flight', '2027-01-12', '22:10', false],
      ['MXP', 'BGY', 'bus', '2027-01-13', undefined, true], // przylot 23:59 → przejazd 13 sty
      ['BGY', 'LPA', 'flight', '2027-01-13', '07:55', false],
    ]);
    expect(d.notes).toContain('zmiana lotniska MXP → BGY');
  });
});

describe('wyjazd po przylocie', () => {
  it('przylot przed północą przesuwa przejazd na następny dzień', () => {
    expect(departAfter('2027-01-12', '23:59')).toEqual({ date: '2027-01-13', time: '00:29' });
    expect(departAfter('2027-01-12', '14:10')).toEqual({ date: '2027-01-12', time: '14:40' });
    expect(departAfter('2027-01-12', undefined)).toEqual({ date: '2027-01-12' });
  });
});

describe('Google Flights – wybrany lot z dwiema przesiadkami', () => {
  const A = `WrocławWyspy Owcze
W jedną stronęKlasa ekonomiczna
970 zł
Najniższa cena całkowita
Wybrane loty
Monitoruj ceny
Lot docelowyśr., 10 lut
355 kg CO2e
11% wyższa emisja
11:55Port Lotniczy im. Mikołaja Kopernika we Wrocławiu (WRO)
Czas podróży: 1 godz. 45 min
13:40Port lotniczy Amsterdam-Schiphol (AMS)
KLM
Klasa ekonomiczna
Embraer 175KL 1338
Samolot i załoga linii KLM Cityhopper

* Mniej miejsca na nogi (74 cm)
* Szacowana emisja: 135 kg CO2e
* Współczynnik ocieplenia smug kondensacyjnych: niski

Czas na przesiadkę: 1 godz. 40 minAmsterdam (AMS)
15:20Port lotniczy Amsterdam-Schiphol (AMS)
Czas podróży: 1 godz. 20 min
16:40Port lotniczy Kopenhaga-Kastrup (CPH)
KLM
Klasa ekonomiczna
Boeing 737KL 1273

* Średnia ilość miejsca na nogi (76 cm)
* Szacowana emisja: 71 kg CO2e

Czas na przesiadkę: 1 godz. 55 minKopenhaga (CPH)
18:35Port lotniczy Kopenhaga-Kastrup (CPH)
Czas podróży: 2 godz. 15 min
19:50Port lotniczy Vágar (FAE)
Atlantic Airways
Klasa ekonomiczna
Airbus A320RC 459
Często opóźniony o co najmniej 30 minut

* Średnia ilość miejsca na nogi (76 cm)`;
  const B = `* Wylotśr., 10 lut
355 kg CO2e
11% wyższa emisja
970 zł
11:55Port Lotniczy im. Mikołaja Kopernika we Wrocławiu (WRO)
Czas podróży: 1 godz. 45 min
13:40Port lotniczy Amsterdam-Schiphol (AMS)
KLMKlasa ekonomicznaEmbraer 175KL 1338
Samolot i załoga linii KLM Cityhopper
   * Mniej miejsca na nogi (74 cm)
Czas na przesiadkę: 1 godz. 40 minAmsterdam (AMS)
15:20Port lotniczy Amsterdam-Schiphol (AMS)
Czas podróży: 1 godz. 20 min
16:40Port lotniczy Kopenhaga-Kastrup (CPH)
KLMKlasa ekonomicznaBoeing 737KL 1273
   * Średnia ilość miejsca na nogi (76 cm)
Czas na przesiadkę: 1 godz. 55 minKopenhaga (CPH)
18:35Port lotniczy Kopenhaga-Kastrup (CPH)
Czas podróży: 2 godz. 15 min
19:50Port lotniczy Vágar (FAE)
Atlantic AirwaysKlasa ekonomicznaAirbus A320RC 459
Często opóźniony o co najmniej 30 minut`;
  const expected = [
    ['WRO', 'AMS', '02-10', '11:55', '13:40', 'KLM', 'KL 1338'],
    ['AMS', 'CPH', '02-10', '15:20', '16:40', 'KLM', 'KL 1273'],
    ['CPH', 'FAE', '02-10', '18:35', '19:50', 'Atlantic Airways', 'RC 459'],
  ];
  for (const [name, text] of [['kopia ze strony „Wybrane loty”', A], ['kopia z listy wyników', B]] as const) {
    it(name, () => {
      const [j] = parseItineraryText(text);
      expect(j.segments.map(s => [s.from, s.to, s.depDate.slice(5), s.depTime, s.arrTime, s.carrier, s.flight])).toEqual(expected);
      const r = parseBulk(text);
      expect(r).toHaveLength(1);
      expect([r[0].from, r[0].to, r[0].price, r[0].currency, r[0].stops, r[0].via]).toEqual(['WRO', 'FAE', 970, 'PLN', 2, ['AMS', 'CPH']]);
      expect(r[0].segments?.map(x => x.flight)).toEqual(['KL 1338', 'KL 1273', 'RC 459']);
    });
  }
});

describe('Google Flights – tekst z niewidocznymi znakami i godziną w osobnej linii', () => {
  const LRM = '\u200e', NB = '\u00a0';
  const T = `Lot docelowy${NB}śr., 10 lut
11:55${LRM}
Port Lotniczy im. Mikołaja Kopernika we Wrocławiu (WRO)
Czas podróży: 1 godz. 45 min
13:40${LRM}
Port lotniczy Amsterdam-Schiphol (AMS)
KLM
Klasa ekonomiczna
Embraer 175KL${NB}1338
15:20${LRM}Port lotniczy Amsterdam-Schiphol (AMS)
16:40\u202f+1
Port lotniczy Kopenhaga-Kastrup (CPH)
KLMKlasa ekonomicznaBoeing 737KL 1273
970${NB}zł`;
  it('odczytuje loty i cenę', () => {
    const [d] = parseBulk(T);
    expect([d.from, d.to, d.price, d.arrDayShift]).toEqual(['WRO', 'CPH', 970, 1]);
    expect(d.segments?.map(x => [x.from, x.to, x.depTime, x.arrTime, x.carrier, x.flight])).toEqual([
      ['WRO', 'AMS', '11:55', '13:40', 'KLM', 'KL 1338'],
      ['AMS', 'CPH', '15:20', '16:40', 'KLM', 'KL 1273'],
    ]);
  });
});

describe('Google Flights – prawdziwa kopia („Wylot” i data w osobnych liniach)', () => {
  const T = `Wylot
śr., 10 lut
355 kg CO2e
11% wyższa emisja
970 zł

11:55Port Lotniczy im. Mikołaja Kopernika we Wrocławiu (WRO)
Czas podróży: 1 godz. 45 min
13:40Port lotniczy Amsterdam-Schiphol (AMS)
KLMKlasa ekonomicznaEmbraer 175KL 1338
Samolot i załoga linii KLM Cityhopper
Mniej miejsca na nogi (74 cm)
Czas na przesiadkę: 1 godz. 40 minAmsterdam (AMS)

15:20Port lotniczy Amsterdam-Schiphol (AMS)
Czas podróży: 1 godz. 20 min
16:40Port lotniczy Kopenhaga-Kastrup (CPH)
KLMKlasa ekonomicznaBoeing 737KL 1273
Czas na przesiadkę: 1 godz. 55 minKopenhaga (CPH)

18:35Port lotniczy Kopenhaga-Kastrup (CPH)
Czas podróży: 2 godz. 15 min
19:50Port lotniczy Vágar (FAE)
Atlantic AirwaysKlasa ekonomicznaAirbus A320RC 459
Często opóźniony o co najmniej 30 minut
Współczynnik ocieplenia smug kondensacyjnych: wysoki`;
  it('jeden lot WRO → FAE przez AMS i CPH za 970 zł', () => {
    const r = parseBulk(T);
    expect(r).toHaveLength(1);
    expect([r[0].from, r[0].to, r[0].dateFrom?.slice(5), r[0].depTime, r[0].arrTime, r[0].price, r[0].via]).toEqual(['WRO', 'FAE', '02-10', '11:55', '19:50', 970, ['AMS', 'CPH']]);
    expect(r[0].segments).toHaveLength(3);
  });
});
