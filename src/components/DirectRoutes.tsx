import { useEffect, useMemo, useState } from 'react';
import { AIRPORTS, countryName, flag, normalize } from '../lib/airports';
import { addDays, today } from '../lib/dates';
import { directRoutes, type Route } from '../lib/routes';
import { monthSearchLinks } from '../lib/searchLinks';
import { planAdd, useUI } from '../lib/store';
import { carriersMatch, inSchengen } from '../lib/filters';
import { Icon, Spinner } from './ui';

const fmtMin = (m: number | null) => (m == null ? '' : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`);

/** Wszystkie bezpośrednie połączenia z lotniska, pogrupowane po krajach. */
export function DirectRoutes({ code }: { code: string }) {
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const showRoutes = useUI(s => s.showRoutes);
  const filter = useUI(s => s.filter);
  const setShowRoutes = useUI(s => s.setShowRoutes);
  const month = addDays(today(), 30).slice(0, 7);

  useEffect(() => {
    let alive = true;
    setRoutes(null); setAll(false); setQ('');
    directRoutes(code).then(r => alive && setRoutes(r));
    return () => { alive = false; };
  }, [code]);

  const groups = useMemo(() => {
    if (!routes) return [];
    const nq = normalize(q);
    const m = new Map<string, Route[]>();
    for (const r of routes) {
      if (!carriersMatch(r.carriers, filter) || (filter.schengen && !inSchengen(r.to))) continue;
      const a = AIRPORTS.get(r.to)!;
      if (nq && !normalize(`${a.city} ${a.cityEn} ${a.code} ${countryName(a.country)} ${r.carriers.join(' ')}`).includes(nq)) continue;
      m.set(a.country, [...(m.get(a.country) ?? []), r]);
    }
    return [...m.entries()].sort((x, y) => y[1].length - x[1].length);
  }, [routes, q, filter]);

  const total = routes?.length ?? 0;
  const countries = new Set(routes?.map(r => AIRPORTS.get(r.to)!.country)).size;
  let shown = 0;
  const LIMIT = 40;

  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row between">
        <div className="h">Bezpośrednie loty stąd {routes && <span className="muted">({total} · {countries} {countries === 1 ? 'kraj' : 'krajów'})</span>}</div>
        <label className="row tiny muted" style={{ gap: 4, cursor: 'pointer' }}>
          <input type="checkbox" checked={showRoutes} onChange={e => setShowRoutes(e.target.checked)} /> na mapie
        </label>
      </div>
      {routes === null ? <div className="row small muted"><Spinner /> Ładuję połączenia…</div> : total === 0 ? <div className="small muted">Brak danych o lotach z tego lotniska.</div> : (
        <>
          {total > 12 && <input className="input sm" placeholder="Filtruj: miasto, kraj, linia (np. Ryanair)" value={q} onChange={e => setQ(e.target.value)} />}
          <div className="routes-list">
            {groups.map(([country, rs]) => {
              if (!all && shown >= LIMIT) return null;
              return (
                <div key={country} className="routes-group">
                  <div className="tiny muted">{flag(country)} {countryName(country)} · {rs.length}</div>
                  {rs.map(r => {
                    if (!all && shown >= LIMIT) return null;
                    shown++;
                    const a = AIRPORTS.get(r.to)!;
                    const sky = monthSearchLinks(code, r.to, month)[0];
                    return (
                      <div key={r.to} className="route-row small">
                        <span className="grow ellipsis" style={{ cursor: 'pointer' }} title="Otwórz to miasto" onClick={() => useUI.getState().setCity(r.to)}>
                          <b>{a.city}</b> <span className="code">{a.code}</span>
                        </span>
                        <span className="tiny muted ellipsis" style={{ maxWidth: 120 }} title={r.carriers.join(', ')}>{r.carriers.slice(0, 2).join(', ')}{r.carriers.length > 2 ? ` +${r.carriers.length - 2}` : ''}</span>
                        <span className="tiny muted nowrap mono">{fmtMin(r.minutes)}</span>
                        <span className="acts">
                          <a className="btn sm ghost icon" href={sky.url} target="_blank" rel="noreferrer" title="Szukaj w Skyscannerze (cały przyszły miesiąc)"><Icon name="search" size={13} /></a>
                          <button className="btn sm ghost icon" title="Połącz te 2 miasta" onClick={() => useUI.getState().setPick([code, r.to])}><Icon name="route" size={13} /></button>
                          <button className="btn sm ghost icon" title="Dodaj do trasy" onClick={() => { planAdd(r.to); useUI.getState().toast(`${a.city} – dodano do trasy`); }}><Icon name="plus" size={13} /></button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {!all && routes.length > LIMIT && !q && <button className="btn sm ghost" onClick={() => setAll(true)}>Pokaż wszystkie ({total})</button>}
          <div className="tiny faint">Połączenia sezonowe mogą nie latać w wybranym terminie.</div>
        </>
      )}
    </div>
  );
}
