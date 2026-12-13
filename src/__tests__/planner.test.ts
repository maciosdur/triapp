import { describe, expect, it } from 'vitest';
import { analyzeTrip, findPlans, nextCandidates, type Ctx } from '../lib/planner';
import type { Option } from '../lib/types';

let n = 0;
const opt = (from: string, to: string, dateFrom: string, price: number, dateTo = dateFrom, extra: Partial<Option> = {}): Option => ({
  id: `o${++n}`, from, to, mode: 'flight', dateFrom, dateTo, price, currency: 'PLN', links: [],
  createdAt: new Date().toISOString(), checkedAt: new Date().toISOString(), priceHistory: [], ...extra,
});

const options = [
  opt('WAW', 'OTP', '2030-10-01', 100),
  opt('OTP', 'SOF', '2030-10-03', 80),
  opt('OTP', 'ATH', '2030-10-10', 200), // za późno (pobyt 2–4)
  opt('SOF', 'ATH', '2030-10-05', 90, '2030-10-09'), // okres
  opt('ATH', 'NAP', '2030-10-09', 70),
  opt('CIA', 'WAW', '2030-10-12', 120), // Rzym Ciampino – 190 km od Neapolu
];
const ctx: Ctx = { options, price: o => o.price, minStay: 2, maxStay: 4, transferKm: 250 };

describe('planner', () => {
  it('nextCandidates respektuje długość pobytu', () => {
    const c = nextCandidates([{ optionId: options[0].id, date: '2030-10-01' }], ctx);
    expect(c.map(x => x.option.to)).toEqual(['SOF']);
  });
  it('okres: wybiera najwcześniejszy pasujący dzień', () => {
    const c = nextCandidates([{ optionId: options[0].id, date: '2030-10-01' }, { optionId: options[1].id, date: '2030-10-03' }], ctx);
    expect(c[0].option.to).toBe('ATH');
    expect(c[0].lo).toBe('2030-10-05');
    expect(c[0].hi).toBe('2030-10-07');
  });
  it('findPlans znajduje pełną trasę z dojazdem lądem do innego lotniska', () => {
    const r = findPlans({ startCodes: ['WAW'], startFrom: '2030-10-01', startTo: '2030-10-02', minLegs: 4, maxLegs: 6, endCodes: ['WAW'], mustCountries: [], maxBudget: null, noRepeat: true, maxDays: null }, ctx);
    expect(r.plans.length).toBeGreaterThan(0);
    const best = r.plans.sort((a, b) => a.total - b.total)[0];
    expect(best.cities).toEqual(['WAW', 'OTP', 'SOF', 'ATH', 'NAP', 'WAW']);
    expect(best.groundKm).toBeGreaterThan(100);
  });
  it('budżet odcina drogie trasy', () => {
    const r = findPlans({ startCodes: ['WAW'], startFrom: '2030-10-01', startTo: '2030-10-02', minLegs: 2, maxLegs: 6, endCodes: [], mustCountries: [], maxBudget: 200, noRepeat: true, maxDays: null }, ctx);
    expect(r.plans.every(p => p.total <= 200)).toBe(true);
  });
  it('analyzeTrip liczy koszty i ostrzega o konflikcie dat', () => {
    const trip = { id: 't', name: 'x', color: '#fff', legs: [{ optionId: options[0].id, date: '2030-10-01' }, { optionId: options[1].id, date: '2030-10-03' }] };
    const a = analyzeTrip(trip, ctx, { staleDays: 7, nightly: () => 100 });
    expect(a.flights).toBe(180);
    expect(a.lodging).toBe(200);
    const bad = analyzeTrip({ ...trip, legs: [{ optionId: options[1].id, date: '2030-10-03' }, { optionId: options[0].id, date: '2030-10-01' }] }, ctx, { staleDays: 7, nightly: () => 100 });
    expect(bad.warnings.some(w => w.level === 'error')).toBe(true);
  });
});
