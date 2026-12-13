import { useEffect, useMemo, useState } from 'react';
import { AIRPORTS, countryName, flag, label, normalize } from '../lib/airports';
import { priceScale } from '../lib/colors';
import { money } from '../lib/currency';
import { fmtRange } from '../lib/dates';
import { carriersMatch, inSchengen } from '../lib/filters';
import { useRoutePrices } from '../lib/routePrices';
import { directRoutes, type Route } from '../lib/routes';
import { useData, useUI } from '../lib/store';
import { fmtDuration } from '../lib/tripStats';
import { Icon, Spinner } from './ui';

/** „Dokąd dalej?” – bezpośrednie kierunki z ostatniego miasta trasy, od najtańszych. */
export function NextStops({ from, date, onAdd }: { from: string; date: string; onAdd: (code: string) => void }) {
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const filter = useUI(s => s.filter);
  const currency = useData(s => s.settings.currency);
  const hasToken = useData(s => !!s.settings.tpToken);
  const prices = useRoutePrices(from, date);

  useEffect(() => {
    let alive = true;
    setRoutes(null);
    directRoutes(from).then(r => alive && setRoutes(r));
    return () => { alive = false; };
  }, [from]);

  const rows = useMemo(() => {
    const list = (routes ?? []).filter(r => carriersMatch(r.carriers, filter) && (!filter.schengen || inSchengen(r.to)));
    const nq = normalize(q);
    const out = list
      .map(r => ({ r, p: prices.get(r.to) }))
      .filter(({ r }) => {
        if (!nq) return true;
        const a = AIRPORTS.get(r.to)!;
        return normalize(`${a.city} ${a.cityEn} ${a.code} ${countryName(a.country)}`).includes(nq);
      });
    // Twoje loty i ceny z Travelpayouts na górze, potem reszta od najkrótszych
    return out.sort((a, b) => (a.p ? 0 : 1) - (b.p ? 0 : 1) || (a.p?.price ?? 0) - (b.p?.price ?? 0) || (a.r.minutes ?? 9999) - (b.r.minutes ?? 9999));
  }, [routes, prices, q, filter]);

  const color = useMemo(() => priceScale(rows.map(x => x.p?.price).filter((p): p is number => p != null)), [rows]);
  const priced = rows.filter(x => x.p).length;
  const shown = all || q ? rows : rows.slice(0, 10);

  return (
    <div className="section">
      <div className="row between">
        <span className="h">Dokąd dalej z: {label(from)}</span>
        <span className="tiny faint">{fmtRange(date, date)}</span>
      </div>
      {routes === null ? <div className="row small muted"><Spinner /> Ładuję połączenia…</div> : rows.length === 0 && !q ? (
        <div className="small muted">Brak lotów bezpośrednich w bazie{filter.carriers.length || filter.schengen ? ' przy włączonych filtrach' : ''}.</div>
      ) : (
        <>
          {rows.length > 10 && <input className="input sm" placeholder={`Szukaj wśród ${rows.length} kierunków…`} value={q} onChange={e => setQ(e.target.value)} />}
          <div className="next-list">
            {shown.map(({ r, p }) => {
              const a = AIRPORTS.get(r.to)!;
              return (
                <div key={r.to} className="next-row" onClick={() => onAdd(r.to)} title="Dodaj jako kolejne miasto trasy">
                  <span className="dot" style={{ background: p ? color(p.price) : 'var(--line-2)' }} />
                  <span className="grow ellipsis"><b>{flag(a.country)} {a.city}</b> <span className="code">{a.code}</span></span>
                  {r.minutes != null && <span className="tiny faint mono">{fmtDuration(r.minutes)}</span>}
                  {p ? (
                    <span className="price small" style={{ color: color(p.price) }} title={p.src === 'mine' ? 'Cena z Twoich zapisanych lotów' : `Cena z Travelpayouts, ${fmtRange(p.date, p.date)} – może być nieaktualna`}>
                      {p.src === 'tp' ? '~' : ''}{money(p.price, currency)}
                    </span>
                  ) : <span className="tiny faint">—</span>}
                  <Icon name="plus" size={14} className="faint" />
                </div>
              );
            })}
          </div>
          <div className="row between">
            <span className="tiny faint">
              {priced ? `${priced} z ceną` : 'Brak cen'}{hasToken ? '' : ' · dodaj token Travelpayouts w Ustawieniach, by widzieć ceny wszystkich kierunków'}
            </span>
            {!all && !q && rows.length > 10 && <button className="link tiny" onClick={() => setAll(true)}>wszystkie ({rows.length})</button>}
          </div>
        </>
      )}
    </div>
  );
}
