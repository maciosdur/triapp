import { useMemo, useState } from 'react';
import { countryName, flag, label } from '../lib/airports';
import { fmtRange } from '../lib/dates';
import { useDerived } from '../lib/derived';
import { useData, useUI } from '../lib/store';
import { fmtDuration, tripStats, type TripStats } from '../lib/tripStats';
import type { Trip } from '../lib/types';
import { Modal } from './ui';

type Row = { label: string; value: (s: TripStats) => number | null; fmt: (s: TripStats) => string; best?: 'min' | 'max'; big?: boolean };

/** Porównanie wariantów tras: cena, noce, przesiadki, czas w podróży. */
export function CompareModal() {
  const open = useUI(s => s.compareOpen);
  const setOpen = useUI(s => s.setCompareOpen);
  if (!open) return null;
  return <CompareInner onClose={() => setOpen(false)} />;
}

function CompareInner({ onClose }: { onClose: () => void }) {
  const { board, ctx, settings, fmtPrice } = useDerived();
  const setActive = useData(s => s.setActiveTrip);
  const ui = useUI();
  const [sel, setSel] = useState<Set<string>>(() => new Set(board.trips.slice(0, 5).map(t => t.id)));
  const nightly = (c: string) => board.cities[c]?.nightly ?? settings.defaultNightly;
  const stats = useMemo(
    () => board.trips.map(t => ({ t, s: tripStats(t, ctx, { staleDays: settings.staleDays, nightly }) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board.trips, ctx, settings, board.cities],
  );
  const cols = stats.filter(x => sel.has(x.t.id));

  const rows: Row[] = [
    { label: 'Razem', value: s => s.an.total, fmt: s => fmtPrice(s.an.total) + (s.an.unknownPrices ? ' + ?' : ''), best: 'min', big: true },
    { label: 'Za dzień', value: s => s.perDay, fmt: s => (s.perDay ? fmtPrice(s.perDay) : '–'), best: 'min' },
    { label: 'Loty i przejazdy', value: s => s.an.flights, fmt: s => fmtPrice(s.an.flights), best: 'min' },
    { label: 'Noclegi (szacunek)', value: s => s.an.lodging, fmt: s => fmtPrice(s.an.lodging), best: 'min' },
    { label: 'Termin', value: () => null, fmt: s => (s.an.start && s.an.end ? fmtRange(s.an.start, s.an.end) : '–') },
    { label: 'Dni', value: s => s.an.days || null, fmt: s => String(s.an.days || '–') },
    { label: 'Noce', value: s => s.nights, fmt: s => String(s.nights) },
    { label: 'Miasta', value: s => s.cities.length, fmt: s => String(s.cities.length), best: 'max' },
    { label: 'Kraje', value: s => s.an.countries.length, fmt: s => s.an.countries.map(flag).join(' ') || '–', best: 'max' },
    { label: 'Loty', value: s => s.an.legs.length, fmt: s => `${s.an.legs.length}${s.res.gaps ? ` (brak ${s.res.gaps})` : ''}` },
    { label: 'Przesiadki', value: s => s.transfers, fmt: s => String(s.transfers), best: 'min' },
    { label: 'Czas w podróży', value: s => s.airMinutes || null, fmt: s => (s.airMinutes ? `${s.airExact ? '' : '~'}${fmtDuration(s.airMinutes)}` : '–'), best: 'min' },
    { label: 'Problemy', value: s => s.an.warnings.filter(w => w.level === 'error').length, fmt: s => String(s.an.warnings.filter(w => w.level === 'error').length || '–'), best: 'min' },
  ];

  const bestOf = (r: Row) => {
    if (!r.best || cols.length < 2) return null;
    const vals = cols.map(c => r.value(c.s)).filter((v): v is number => v != null);
    if (!vals.length) return null;
    const b = r.best === 'min' ? Math.min(...vals) : Math.max(...vals);
    return vals.filter(v => v === b).length === vals.length ? null : b;
  };

  const pick = (t: Trip) => { setActive(t.id); ui.setTab('trips'); onClose(); };

  return (
    <Modal title="Porównanie tras" onClose={onClose} wide>
      <div className="row wrap" style={{ gap: 6 }}>
        {board.trips.map(t => (
          <span key={t.id} className={`chip click ${sel.has(t.id) ? 'on' : ''}`} onClick={() => { const n = new Set(sel); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); setSel(n); }}>
            <span className="dot" style={{ background: t.color }} />{t.name}
          </span>
        ))}
      </div>
      {cols.length === 0 ? <div className="empty small">Zaznacz trasy do porównania.</div> : (
        <div style={{ overflowX: 'auto' }}>
          <table className="compare">
            <thead>
              <tr>
                <th />
                {cols.map(({ t, s }) => (
                  <th key={t.id}>
                    <div className="col" style={{ gap: 4, alignItems: 'flex-end' }}>
                      <button className="link" style={{ color: t.color }} onClick={() => pick(t)}>{t.name}</button>
                      <span className="tiny muted" style={{ fontWeight: 500, whiteSpace: 'normal', maxWidth: 220 }}>{s.cities.map(label).join(' → ')}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const b = bestOf(r);
                return (
                  <tr key={r.label} className={r.big ? 'big' : ''}>
                    <td>{r.label}</td>
                    {cols.map(({ t, s }) => <td key={t.id} className={b != null && r.value(s) === b ? 'best' : ''} title={r.label === 'Kraje' ? s.an.countries.map(countryName).join(', ') : undefined}>{r.fmt(s)}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="tiny faint">Zielone = najlepsza wartość. Czas w podróży z godzin lotów (czas lokalny) albo szacunek z odległości (~).</div>
    </Modal>
  );
}
