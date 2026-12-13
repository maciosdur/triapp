import { describe, expect, it } from 'vitest';
import { findPlans, type Ctx } from '../lib/planner';
import { resolveTrip, stopsFromLegs } from '../lib/tripPlan';
import type { Board, Option, Trip } from '../lib/types';
import { mergeTickets, segmentExtras } from '../lib/store';

let n = 0;
const opt = (from: string, to: string, dateFrom: string, price: number, dateTo = dateFrom, extra: Partial<Option> = {}): Option => ({
  id: `p${++n}`, from, to, mode: 'flight', dateFrom, dateTo, price, currency: 'PLN', links: [],
  createdAt: new Date().toISOString(), checkedAt: new Date().toISOString(), priceHistory: [], ...extra,
});

const options = [
  opt('KRK', 'NAP', '2030-05-01', 150),
  opt('KRK', 'NAP', '2030-05-03', 90),
  opt('NAP', 'ATH', '2030-05-04', 120),
  opt('NAP', 'ATH', '2030-05-06', 200),
  opt('NAP', 'ATH', '2030-05-08', 60),
  opt('ATH', 'KTW', '2030-05-10', 110),
  opt('ATH', 'WAW', '2030-05-11', 80),
];
const ctx: Ctx = { options, price: o => o.price, minStay: 2, maxStay: 4, transferKm: 150 };
const trip = (stops: Trip['stops'], extra: Partial<Trip> = {}): Trip => ({ id: 't', name: 'x', color: '#fff', stops, startFrom: '2030-04-01', ...extra });

describe('resolveTrip', () => {
  it('dobiera najtańszą zgodną kombinację lotów', () => {
    const r = resolveTrip(trip([{ code: 'KRK' }, { code: 'NAP' }, { code: 'ATH' }]), ctx);
    expect(r.gaps).toBe(0);
    // KRK→NAP 3 maja (90) + NAP→ATH 6 maja (200) = 290 jest drożej niż 1 maja + 4 maja (270)? 150+120 = 270 → wygrywa
    // ale 3 maja + 8 maja nie mieści się w 2–4 dniach (5 nocy), więc 60 zł odpada
    const total = r.legs.reduce((s, l) => s + options.find(o => o.id === l.optionId)!.price!, 0);
    expect(total).toBe(270);
  });

  it('wymagany termin w mieście przesuwa wybór lotów', () => {
    // muszę być w Atenach najpóźniej 8 maja → loty 1 maja/4 maja albo 3/6 albo …; wylot z Aten nie wcześniej niż 10 maja
    const r = resolveTrip(trip([{ code: 'KRK' }, { code: 'NAP' }, { code: 'ATH', mustFrom: '2030-05-08', mustTo: '2030-05-10' }, { code: 'KTW' }]), ctx);
    expect(r.gaps).toBe(0);
    const last = options.find(o => o.id === r.legs[2].optionId)!;
    expect(last.to).toBe('KTW');
    expect(r.legs[2].date >= '2030-05-10').toBe(true);
  });

  it('powrót do kraju startu przyjmuje inne lotnisko w tym samym kraju', () => {
    const r = resolveTrip(trip([{ code: 'KRK' }, { code: 'NAP' }, { code: 'ATH' }], { loop: 'country' }), ctx);
    const back = r.segs.find(s => s.loop)!;
    expect(back.option).not.toBeNull();
    expect(['KTW', 'WAW']).toContain(back.option!.to);
  });

  it('brakujący odcinek nie blokuje dalszej trasy', () => {
    const r = resolveTrip(trip([{ code: 'KRK' }, { code: 'BCN' }, { code: 'NAP' }, { code: 'ATH' }]), ctx);
    expect(r.segs[0].option).toBeNull();
    expect(r.segs[1].option).toBeNull();
    expect(r.segs[2].option).not.toBeNull();
    expect(r.gaps).toBe(2);
  });

  it('ręcznie wybrany lot ma pierwszeństwo', () => {
    const pinned = options[0];
    const r = resolveTrip(trip([{ code: 'KRK' }, { code: 'NAP', optionId: pinned.id, date: pinned.dateFrom }]), ctx);
    expect(r.legs[0].optionId).toBe(pinned.id);
    expect(r.segs[0].pinned).toBe(true);
  });

  it('stopsFromLegs zamienia łańcuch lotów na przystanki', () => {
    const st = stopsFromLegs([{ optionId: options[1].id, date: '2030-05-03' }, { optionId: options[4].id, date: '2030-05-08' }], options);
    expect(st.map(s => s.code)).toEqual(['KRK', 'NAP', 'ATH']);
    expect(st[1].optionId).toBe(options[1].id);
  });
});

describe('findPlans – wymagane miasta i powrót do kraju', () => {
  const base = { startCodes: ['KRK'], startFrom: '2030-05-01', startTo: '2030-05-03', minLegs: 3, maxLegs: 3, endCodes: [], mustCountries: [], maxBudget: null, noRepeat: true, maxDays: null };
  it('kończy w kraju startu', () => {
    const r = findPlans({ ...base, endCountry: true }, ctx);
    expect(r.plans.length).toBeGreaterThan(0);
    expect(r.plans.every(p => ['KTW', 'WAW'].includes(p.cities[p.cities.length - 1]))).toBe(true);
  });
  it('respektuje „muszę być w Atenach 8–10 maja”', () => {
    const r = findPlans({ ...base, mustStops: [{ code: 'ATH', from: '2030-05-08', to: '2030-05-10' }] }, ctx);
    expect(r.plans.length).toBeGreaterThan(0);
    for (const p of r.plans) {
      const i = p.cities.indexOf('ATH');
      expect(i).toBeGreaterThan(0);
      const next = p.legs[i];
      if (next) expect(next.date >= '2030-05-10').toBe(true);
    }
  });
});

describe('stary zapis: bilet rozbity na osobne loty → jeden lot z odcinkami', () => {
  const t = (leg: number) => ({ ticket: { id: 'T1', leg, of: 3, total: 245, selfTransfer: true } });
  const parts = [
    opt('SUF', 'MXP', '2030-01-12', 122.5, undefined, { depTime: '22:10', arrTime: '23:59', ...t(0) }),
    { ...opt('MXP', 'BGY', '2030-01-13', 0, undefined, { mode: 'bus', transfer: true, depTime: '05:30', arrTime: '06:40', carrier: 'Terravision', ...t(1) }), price: 25 },
    opt('BGY', 'LPA', '2030-01-13', 122.5, undefined, { depTime: '07:55', arrTime: '11:20', ...t(2) }),
    opt('LPA', 'MAD', '2030-01-16', 90),
  ];
  const board: Board = { id: 'b', name: 'b', createdAt: '', cities: {}, options: parts, trips: [
    { id: 'x', name: 'x', color: '#fff', stops: [{ code: 'SUF' }, { code: 'LPA', optionId: parts[1].id }, { code: 'MAD' }] },
  ] };
  it('łączy części, zachowuje przejazd i przepina trasę', () => {
    const b = mergeTickets(board);
    expect(b.options).toHaveLength(2);
    const o = b.options.find(x => x.from === 'SUF')!;
    expect([o.to, o.price, o.stops, o.via, o.depTime, o.arrTime, o.arrDayShift, o.selfTransfer]).toEqual(['LPA', 245, 1, ['MXP', 'BGY'], '22:10', '11:20', 1, true]);
    expect(o.segments?.map(x => [x.from, x.to, x.mode, x.price ?? null, x.carrier ?? null])).toEqual([
      ['SUF', 'MXP', 'flight', null, null], ['MXP', 'BGY', 'bus', 25, 'Terravision'], ['BGY', 'LPA', 'flight', null, null]]);
    expect(b.trips[0].stops[1].optionId).toBe(o.id);
    expect(segmentExtras(o)).toBe(25);
  });
  it('trasa SUF → LPA → MAD bierze cały bilet bez nocowania w Mediolanie', () => {
    const b = mergeTickets(board);
    const c: Ctx = { options: b.options, price: o => (o.price ?? 0) + segmentExtras(o), minStay: 2, maxStay: 5, transferKm: 30 };
    const r = resolveTrip({ ...b.trips[0], stops: [{ code: 'SUF' }, { code: 'LPA' }, { code: 'MAD' }], startFrom: '2030-01-01' }, c);
    expect(r.gaps).toBe(0);
    expect(r.legs.map(l => l.date)).toEqual(['2030-01-12', '2030-01-16']);
  });
});
