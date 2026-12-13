// Najważniejsze lotniska Europy (i okolic popularnych w tanich lotach), mniej więcej w kolejności ruchu.
// Zawsze widoczne na mapie. Druga kolumna: miasto po angielsku, tak jak w adresach wyszukiwarek
// (dane OurAirports podają czasem gminę lotniska, np. „Balice” zamiast „Kraków”).
const LIST: [string, string][] = [
  ['LHR', 'London'], ['IST', 'Istanbul'], ['CDG', 'Paris'], ['AMS', 'Amsterdam'], ['MAD', 'Madrid'], ['FRA', 'Frankfurt'],
  ['BCN', 'Barcelona'], ['SAW', 'Istanbul'], ['LGW', 'London'], ['FCO', 'Rome'], ['MUC', 'Munich'], ['PMI', 'Palma de Mallorca'],
  ['AYT', 'Antalya'], ['ORY', 'Paris'], ['LIS', 'Lisbon'], ['DUB', 'Dublin'], ['ZRH', 'Zurich'], ['CPH', 'Copenhagen'],
  ['OSL', 'Oslo'], ['ATH', 'Athens'], ['VIE', 'Vienna'], ['MXP', 'Milan'], ['BER', 'Berlin'], ['STN', 'London'],
  ['MAN', 'Manchester'], ['BRU', 'Brussels'], ['AGP', 'Malaga'], ['ARN', 'Stockholm'], ['HEL', 'Helsinki'], ['WAW', 'Warsaw'],
  ['PRG', 'Prague'], ['GVA', 'Geneva'], ['DUS', 'Dusseldorf'], ['HAM', 'Hamburg'], ['NCE', 'Nice'], ['LTN', 'London'],
  ['ALC', 'Alicante'], ['BUD', 'Budapest'], ['OTP', 'Bucharest'], ['EDI', 'Edinburgh'], ['BGY', 'Bergamo'], ['OPO', 'Porto'],
  ['FAO', 'Faro'], ['TFS', 'Tenerife'], ['LPA', 'Gran Canaria'], ['IBZ', 'Ibiza'], ['SVQ', 'Seville'], ['VLC', 'Valencia'],
  ['BIO', 'Bilbao'], ['NAP', 'Naples'], ['VCE', 'Venice'], ['BLQ', 'Bologna'], ['CTA', 'Catania'], ['PMO', 'Palermo'],
  ['CIA', 'Rome'], ['LIN', 'Milan'], ['BRI', 'Bari'], ['TRN', 'Turin'], ['PSA', 'Pisa'], ['HER', 'Heraklion'],
  ['SKG', 'Thessaloniki'], ['RHO', 'Rhodes'], ['CFU', 'Corfu'], ['JTR', 'Santorini'], ['LCA', 'Larnaca'], ['PFO', 'Paphos'],
  ['MLA', 'Malta'], ['KRK', 'Krakow'], ['GDN', 'Gdansk'], ['KTW', 'Katowice'], ['WRO', 'Wroclaw'], ['POZ', 'Poznan'],
  ['WMI', 'Warsaw'], ['RIX', 'Riga'], ['VNO', 'Vilnius'], ['TLL', 'Tallinn'], ['SOF', 'Sofia'], ['VAR', 'Varna'],
  ['BOJ', 'Burgas'], ['BEG', 'Belgrade'], ['ZAG', 'Zagreb'], ['SPU', 'Split'], ['DBV', 'Dubrovnik'], ['LJU', 'Ljubljana'],
  ['TIA', 'Tirana'], ['SKP', 'Skopje'], ['SJJ', 'Sarajevo'], ['TGD', 'Podgorica'], ['KIV', 'Chisinau'], ['CLJ', 'Cluj-Napoca'],
  ['IAS', 'Iasi'], ['TSR', 'Timisoara'], ['BTS', 'Bratislava'], ['STR', 'Stuttgart'], ['CGN', 'Cologne'], ['HAJ', 'Hanover'],
  ['NUE', 'Nuremberg'], ['BSL', 'Basel'], ['LYS', 'Lyon'], ['MRS', 'Marseille'], ['TLS', 'Toulouse'], ['BOD', 'Bordeaux'],
  ['NTE', 'Nantes'], ['BVA', 'Beauvais'], ['CRL', 'Charleroi'], ['EIN', 'Eindhoven'], ['BHX', 'Birmingham'], ['BRS', 'Bristol'],
  ['GLA', 'Glasgow'], ['LPL', 'Liverpool'], ['NCL', 'Newcastle'], ['BFS', 'Belfast'], ['ORK', 'Cork'], ['KEF', 'Reykjavik'],
  ['BGO', 'Bergen'], ['GOT', 'Gothenburg'], ['BLL', 'Billund'], ['SZG', 'Salzburg'], ['ESB', 'Ankara'], ['ADB', 'Izmir'],
  ['DLM', 'Dalaman'], ['BJV', 'Bodrum'], ['TLV', 'Tel Aviv'], ['FUE', 'Fuerteventura'], ['ACE', 'Lanzarote'], ['MAH', 'Menorca'],
  ['CAG', 'Cagliari'], ['OLB', 'Olbia'], ['SUF', 'Lamezia Terme'], ['TBS', 'Tbilisi'], ['KUT', 'Kutaisi'], ['EVN', 'Yerevan'],
  ['RAK', 'Marrakesh'], ['TFN', 'Tenerife'], ['EMA', 'Nottingham'], ['FMM', 'Memmingen'], ['NYO', 'Stockholm'], ['TRF', 'Oslo'],
  ['LUZ', 'Lublin'], ['RZE', 'Rzeszow'], ['SZZ', 'Szczecin'], ['BZG', 'Bydgoszcz'], ['TSF', 'Venice'], ['CHQ', 'Chania'],
];

export const TOP_RANK = new Map(LIST.map(([c], i) => [c, i]));
export const CITY_EN = new Map(LIST);
