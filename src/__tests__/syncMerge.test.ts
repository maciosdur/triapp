import { describe, expect, it } from 'vitest';
import { mergeData, type CloudData } from '../lib/syncMerge';
import type { Board, Option } from '../lib/types';

const opt = (id: string): Option => ({ id, from: 'WAW', to: 'OTP', mode: 'flight', dateFrom: '2027-01-01', dateTo: '2027-01-01', price: 1, currency: 'PLN', links: [], createdAt: '', checkedAt: '', priceHistory: [] });
const board = (id: string, at: string, opts: string[] = ['x']): Board => ({ id, name: id, options: opts.map(opt), trips: [], cities: {}, createdAt: '', updatedAt: at });
const data = (boards: Board[], extra: Partial<CloudData> = {}): CloudData => ({ v: 1, boards, activeId: boards[0]?.id ?? '', activeTripId: null, settings: { currency: 'PLN' } as CloudData['settings'], deletedBoards: [], ...extra });

describe('synchronizacja – łączenie danych', () => {
  it('pierwsze logowanie w nowej przeglądarce: pusty projekt startowy nie dokleja się do konta', () => {
    const m = mergeData(data([board('fresh', '2027-01-05', [])]), data([board('A', '2027-01-01')]));
    expect(m.boards.map(b => b.id)).toEqual(['A']);
    expect(m.activeId).toBe('A');
  });
  it('loty dodane przed zalogowaniem trafiają na konto', () => {
    const m = mergeData(data([board('local', '2027-01-05')]), data([board('A', '2027-01-01')]));
    expect(m.boards.map(b => b.id)).toEqual(['A', 'local']);
  });
  it('ten sam projekt: wygrywa nowsza zmiana', () => {
    const local = board('A', '2027-01-02', ['x', 'y']);
    const remote = board('A', '2027-01-03', ['x', 'z']);
    expect(mergeData(data([local]), data([remote])).boards[0].options.map(o => o.id)).toEqual(['x', 'z']);
    expect(mergeData(data([remote]), data([local])).boards[0].options.map(o => o.id)).toEqual(['x', 'z']);
  });
  it('usunięty na innym urządzeniu projekt nie wraca', () => {
    const m = mergeData(data([board('A', '1'), board('B', '1')]), data([board('A', '1')], { deletedBoards: ['B'] }));
    expect(m.boards.map(b => b.id)).toEqual(['A']);
    expect(m.deletedBoards).toContain('B');
  });
});
