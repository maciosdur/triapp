import { describe, expect, it } from 'vitest';
import { isMapsShortLink, mapsTransitUrl, parseMapsDir } from '../lib/mapsLink';
import { parseBulk } from '../lib/linkParser';

const FULL = 'https://www.google.com/maps/dir/Port+lotniczy+Mediolan-Malpensa,+21010+Ferno+VA,+W%C5%82ochy/Port+Lotniczy+Bergamo+-+Orio+al+Serio,+Via+Aeroporto,+13,+24050+Orio+al+Serio+BG,+W%C5%82ochy/@45.5768932,8.8841633,10z/am=t/data=!4m18!4m17!1m5!1m1!1s0x478661757c84a7b7:0xa3f10a57a0c77efe!2m2!1d8.7282345!2d45.6227139!1m5!1m1!1s0x4781506f9e32830d:0x177c7faf1030082!2m2!1d9.7074055!2d45.668978!2m3!6e0!7e2!8j1799625600!3e3?entry=tts';

describe('Google Maps', () => {
  it('rozpoznaje krótki link', () => {
    expect(isMapsShortLink('https://maps.app.goo.gl/EpSCNADYY65r6w6H8')).toBe(true);
    expect(isMapsShortLink('https://example.com/x')).toBe(false);
  });
  it('odczytuje lotniska, dzień i tryb z trasy', () => {
    const r = parseMapsDir(FULL)!;
    expect([r.from.code, r.to.code, r.date, r.time, r.mode]).toEqual(['MXP', 'BGY', '2027-01-11', undefined, 'bus']);
  });
  it('miasto (dworzec) → najbliższe lotnisko z lotami', () => {
    const r = parseMapsDir('https://www.google.com/maps/dir/Milano+Centrale/Bergamo/data=!4m8!4m7!1m2!1d9.2046!2d45.4862!1m2!1d9.6696!2d45.6983!3e3')!;
    expect(['LIN', 'MXP', 'BGY']).toContain(r.from.code);
    expect(r.to.code).toBe('BGY');
  });
  it('wklejony pełny link → przejazd autobusem', () => {
    const [d] = parseBulk(FULL);
    expect([d.from, d.to, d.mode, d.dateFrom, d.source]).toEqual(['MXP', 'BGY', 'bus', '2027-01-11', 'Google Maps']);
  });
  it('link do wyszukania z godziną', () => {
    const u = mapsTransitUrl('Malpensa', 'Bergamo', '2027-01-12', '23:59');
    const r = parseMapsDir(u)!;
    expect([r.date, r.time, r.timeKind]).toEqual(['2027-01-12', '23:59', 'dep']);
  });
});
