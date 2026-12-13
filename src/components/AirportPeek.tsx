import { useEffect, useMemo, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { AIRPORTS, countryName, flag, SCHENGEN } from '../lib/airports';
import { money } from '../lib/currency';
import { addDays, today } from '../lib/dates';
import { useRoutePrices } from '../lib/routePrices';
import { directRoutes } from '../lib/routes';
import { planAdd, useBoard, useData, useUI } from '../lib/store';
import { plural } from '../lib/tripStats';
import { Icon } from './ui';

/** Małe okienko po kliknięciu w lotnisko: najważniejsze informacje i szybkie akcje. */
export function AirportPeek({ map }: { map: maplibregl.Map | null }) {
  const code = useUI(s => s.peek);
  const setPeek = useUI(s => s.setPeek);
  const board = useBoard();
  const currency = useData(s => s.settings.currency);
  const activeTrip = useData(s => s.activeTripId);
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const [routes, setRoutes] = useState<number | null>(null);
  const a = code ? AIRPORTS.get(code) : null;
  const from = useMemo(() => addDays(today(), 14), []);
  const prices = useRoutePrices(code, from);

  useEffect(() => {
    if (!map || !a) { setPt(null); return; }
    const upd = () => { const p = map.project([a.lon, a.lat]); setPt({ x: p.x, y: p.y }); };
    upd();
    map.on('move', upd);
    return () => { map.off('move', upd); };
  }, [map, a]);

  useEffect(() => {
    if (!code) return;
    let alive = true;
    setRoutes(null);
    directRoutes(code).then(r => alive && setRoutes(r.length));
    return () => { alive = false; };
  }, [code]);

  if (!a || !code || !pt) return null;
  const mine = board.options.filter(o => o.from === code || o.to === code).length;
  const cheapest = [...prices.entries()].sort((x, y) => x[1].price - y[1].price).slice(0, 3);
  const below = pt.y < 250;
  const ui = useUI.getState();

  return (
    <div className={`peek float ${below ? 'below' : ''}`} style={{ left: pt.x, top: pt.y }} onClick={e => e.stopPropagation()}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="title ellipsis">{flag(a.country)} {a.city}</div>
          <div className="tiny muted ellipsis">{a.code} · {countryName(a.country)}{SCHENGEN.has(a.country) ? '' : ' · poza Schengen'}</div>
        </div>
        <button className="btn sm ghost icon" onClick={() => setPeek(null)} title="Zamknij (Esc)"><Icon name="close" size={13} /></button>
      </div>
      <div className="tiny muted">
        {routes == null ? '…' : routes ? `${routes} ${plural(routes, ['kierunek', 'kierunki', 'kierunków'])} bez przesiadek` : 'brak danych o lotach'}
        {mine > 0 && <> · {mine} {plural(mine, ['Twój lot', 'Twoje loty', 'Twoich lotów'])}</>}
      </div>
      {cheapest.length > 0 && (
        <div className="row wrap" style={{ gap: 4 }}>
          {cheapest.map(([to, p]) => (
            <span key={to} className="chip click" onClick={() => ui.setPick([code, to])} title={p.src === 'mine' ? 'Twój zapisany lot' : 'Cena z Travelpayouts – może być nieaktualna'}>
              {AIRPORTS.get(to)?.city ?? to} <b>{p.src === 'tp' ? '~' : ''}{money(p.price, currency)}</b>
            </span>
          ))}
        </div>
      )}
      <div className="acts">
        <button className="btn sm primary" onClick={() => ui.setPick([code])}><Icon name="route" size={13} /> Połącz z…</button>
        <button className="btn sm" onClick={() => { planAdd(code); setPeek(null); ui.toast(`${a.city} – dodano do trasy`); }}><Icon name="plus" size={13} /> {activeTrip ? 'Do trasy' : 'Nowa trasa'}</button>
        <button className="btn sm" onClick={() => { ui.setEditing({ from: code, mode: 'flight' }); }}><Icon name="plane" size={13} /> Dodaj lot</button>
        <button className="btn sm" onClick={() => { ui.setCity(code); setPeek(null); }}><Icon name="info" size={13} /> Szczegóły</button>
      </div>
    </div>
  );
}
