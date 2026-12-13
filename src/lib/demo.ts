import { addDays, today } from './dates';
import { searchLinks } from './searchLinks';
import type { Mode, Option } from './types';

type Row = [string, string, number, number, number, string, Mode?, string?, string?];

// [skąd, dokąd, dzień od startu, długość okresu (dni), cena PLN, przewoźnik, tryb, wylot, przylot]
const ROWS: Row[] = [
  ['WAW', 'OTP', 0, 0, 119, 'Wizz Air', 'flight', '06:10', '08:55'],
  ['WMI', 'OTP', 3, 0, 89, 'Ryanair', 'flight', '21:15', '23:59'],
  ['KTW', 'CLJ', 1, 0, 79, 'Wizz Air', 'flight', '14:30', '16:50'],
  ['OTP', 'CLJ', 4, 0, 99, 'TAROM', 'flight', '18:00', '19:05'],
  ['OTP', 'SOF', 3, 0, 95, 'FlixBus', 'bus', '08:00', '15:30'],
  ['CLJ', 'BUD', 4, 6, 65, 'Wizz Air'],
  ['OTP', 'ATH', 5, 0, 189, 'Aegean', 'flight', '11:20', '13:00'],
  ['OTP', 'NAP', 3, 0, 145, 'Wizz Air', 'flight', '09:40', '11:05'],
  ['SOF', 'ATH', 7, 0, 99, 'Ryanair', 'flight', '17:25', '19:00'],
  ['SOF', 'TIA', 6, 3, 135, 'Wizz Air'],
  ['SOF', 'NAP', 8, 0, 159, 'Wizz Air', 'flight', '10:05', '11:15'],
  ['ATH', 'NAP', 10, 0, 109, 'Ryanair', 'flight', '15:50', '16:55'],
  ['ATH', 'TIA', 9, 0, 129, 'Wizz Air', 'flight', '12:40', '13:45'],
  ['TIA', 'BRI', 10, 4, 59, 'Wizz Air'],
  ['BRI', 'NAP', 12, 6, 45, 'FlixBus', 'bus'],
  ['NAP', 'BUD', 13, 0, 139, 'Wizz Air', 'flight', '19:10', '21:05'],
  ['NAP', 'KRK', 14, 0, 129, 'Ryanair', 'flight', '13:20', '15:35'],
  ['FCO', 'WAW', 15, 2, 159, 'Wizz Air'],
  ['BUD', 'WAW', 15, 4, 99, 'LOT'],
  ['BUD', 'KTW', 16, 0, 39, 'FlixBus', 'bus', '07:00', '14:20'],
];

export function demoOptions(): Omit<Option, 'id' | 'createdAt' | 'checkedAt' | 'priceHistory'>[] {
  const start = addDays(today(), 40);
  return ROWS.map(([from, to, day, span, price, carrier, mode = 'flight', depTime, arrTime]) => {
    const dateFrom = addDays(start, day);
    return {
      from, to, mode, dateFrom, dateTo: addDays(dateFrom, span), price, currency: 'PLN', carrier, depTime, arrTime,
      links: [searchLinks(from, to, dateFrom, mode)[0].url],
      notes: span ? `Tania cena w dowolny dzień tego okresu` : undefined,
    };
  });
}
