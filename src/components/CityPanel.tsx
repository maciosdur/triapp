import { useEffect, useMemo, useState } from 'react';
import { AIRPORTS, countryName, flag, label, nearbyAirports, SCHENGEN } from '../lib/airports';
import { addDays, fmtRange, today } from '../lib/dates';
import { useDerived } from '../lib/derived';
import { fmtHours, groundHours } from '../lib/geo';
import { arrivalDate } from '../lib/planner';
import { cityLinks, searchLinks } from '../lib/searchLinks';
import { planAdd, useData, useUI } from '../lib/store';
import { attractions, citySummary, type CitySummary, type Place } from '../lib/wiki';
import { climate, type Climate } from '../lib/weather';
import { AirportLabel, Icon, Spinner } from './ui';
import { DirectRoutes } from './DirectRoutes';

export function CityPanel() {
  const code = useUI(s => s.city);
  const setCity = useUI(s => s.setCity);
  const ui = useUI();
  const data = useData();
  const { board, trip, tripLegs, settings, price, color, fmtPrice } = useDerived();
  const a = code ? AIRPORTS.get(code) : null;
  const [sum, setSum] = useState<CitySummary | null | undefined>(undefined);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [clim, setClim] = useState<Climate | null | undefined>(undefined);

  // daty pobytu: z aktywnej trasy albo z zapisanych lotów do tego miasta
  const stay = useMemo(() => {
    if (!code) return null;
    const byId = new Map(board.options.map(o => [o.id, o]));
    if (trip) {
      for (let i = 0; i < tripLegs.length; i++) {
        const o = byId.get(tripLegs[i].optionId);
        if (o?.to === code) {
          const arr = arrivalDate(o, tripLegs[i].date);
          const next = tripLegs[i + 1];
          return { from: arr, to: next ? next.date : addDays(arr, settings.maxStay) };
        }
      }
    }
    const inbound = board.options.filter(o => o.to === code && o.dateTo >= today()).sort((x, y) => x.dateFrom.localeCompare(y.dateFrom))[0];
    if (inbound) return { from: inbound.dateFrom, to: addDays(inbound.dateFrom, settings.maxStay) };
    return { from: addDays(today(), 30), to: addDays(today(), 36) };
  }, [code, trip, tripLegs, board.options, settings.maxStay]);

  useEffect(() => {
    if (!a) return;
    let alive = true;
    setSum(undefined); setPlaces(null); setClim(undefined);
    citySummary(a.code).then(s => {
      if (!alive) return;
      setSum(s);
      const lat = s?.lat ?? a.lat, lon = s?.lon ?? a.lon;
      attractions(lat, lon, 'pl', s?.title).then(p => (p.length >= 4 ? p : attractions(lat, lon, 'en', a.cityEn))).then(p => alive && setPlaces(p)).catch(() => alive && setPlaces([]));
    }).catch(() => alive && setSum(null));
    return () => { alive = false; };
  }, [a?.code]);

  useEffect(() => {
    if (!a || !stay) return;
    let alive = true;
    climate(a.lat, a.lon, stay.from, stay.to).then(c => alive && setClim(c));
    return () => { alive = false; };
  }, [a?.code, stay?.from, stay?.to]);

  if (!a || !code) return null;
  const out = board.options.filter(o => o.from === code);
  const inn = board.options.filter(o => o.to === code);
  const near = nearbyAirports(code, settings.transferKm, 1).slice(0, 10);
  const info = board.cities[code] ?? {};

  return (
    <div className="city-panel">
      <div className="city-hero" style={sum?.image ? { backgroundImage: `url(${sum.image})` } : undefined}>
        <button className="btn icon close" onClick={() => setCity(null)}><Icon name="close" /></button>
        <div className="title">
          <div className="h2" style={{ fontSize: 22 }}>{flag(a.country)} {a.city}</div>
          <div className="small muted">{a.name} · {a.code} · {countryName(a.country)}{!SCHENGEN.has(a.country) ? ' · poza Schengen' : ''}</div>
        </div>
      </div>
      <div className="panel">
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="btn sm primary" title="Wybierz na mapie drugie miasto (albo Shift+klik w nie)" onClick={() => ui.setPick([code])}><Icon name="route" size={13} /> Połącz z…</button>
          <button className="btn sm" onClick={() => { planAdd(code); ui.toast(`${a.city} – dodano do trasy`); }}><Icon name="plus" size={13} /> Do trasy</button>
          <button className="btn sm" onClick={() => ui.setEditing({ from: code, mode: 'flight' })}><Icon name="plane" size={13} /> Lot stąd</button>
          <button className="btn sm ghost" onClick={() => ui.setTab('explore')} title="Najtańsze kierunki stąd"><Icon name="compass" size={13} /></button>
          <button className="btn sm ghost" onClick={() => ui.focus([code])} title="Pokaż na mapie"><Icon name="pin" size={13} /></button>
        </div>

        {(out.length > 0 || inn.length > 0) && (
          <div className="col" style={{ gap: 6 }}>
            <div className="h">Twoje połączenia</div>
            {[...inn.map(o => ({ o, dir: 'in' as const })), ...out.map(o => ({ o, dir: 'out' as const }))].sort((x, y) => x.o.dateFrom.localeCompare(y.o.dateFrom)).map(({ o, dir }) => (
              <div key={o.id} className="row small" style={{ cursor: 'pointer' }} onClick={() => { ui.setPair(`${o.from}>${o.to}`); ui.setTab('flights'); }}
                onMouseEnter={() => ui.setHoverOption(o.id)} onMouseLeave={() => ui.setHoverOption(null)}>
                <span className="dot" style={{ background: color(price(o)) }} />
                <span className="faint" style={{ width: 14 }}>{dir === 'in' ? '←' : '→'}</span>
                <span className="grow ellipsis">{dir === 'in' ? `z ${label(o.from)}` : `do ${label(o.to)}`}</span>
                <span className="muted nowrap">{fmtRange(o.dateFrom, o.dateTo)}</span>
                <span className="price">{fmtPrice(price(o))}</span>
              </div>
            ))}
          </div>
        )}

        <DirectRoutes code={code} />

        <div className="card col" style={{ gap: 4 }}>
          <div className="row between">
            <span className="h">Pogoda {stay ? fmtRange(stay.from, stay.to) : ''}</span>
            {clim === undefined && <Spinner />}
          </div>
          {clim ? (
            <div className="row" style={{ gap: 14 }} title="Ten sam okres rok wcześniej (Open-Meteo)">
              <span className="h2">{Math.round(clim.tmax)}°<span className="muted small" style={{ fontWeight: 500 }}> / {Math.round(clim.tmin)}°</span></span>
              <span className="small muted">deszcz w {clim.rainDays} z {clim.days} dni</span>
            </div>
          ) : clim === null && <div className="small muted">Brak danych.</div>}
        </div>

        <div className="grid2">
          <label className="field"><span>Nocleg / noc ({settings.currency})</span>
            <input className="input sm" inputMode="decimal" placeholder={String(settings.defaultNightly)} value={info.nightly ?? ''} onChange={e => data.setCity(code, { nightly: e.target.value ? Number(e.target.value) : undefined })} />
          </label>
          <label className="field"><span>Notatka</span>
            <input className="input sm" placeholder="np. hostel X, co zjeść" value={info.notes ?? ''} onChange={e => data.setCity(code, { notes: e.target.value || undefined })} />
          </label>
        </div>

        {sum === undefined ? <div className="row small muted"><Spinner /> Ładuję opis…</div> : sum && (
          <div className="col" style={{ gap: 4 }}>
            <div className="small" style={{ lineHeight: 1.55 }}>{sum.extract.length > 480 ? sum.extract.slice(0, 480) + '…' : sum.extract}</div>
            <a className="tiny" href={sum.url} target="_blank" rel="noreferrer">Wikipedia ↗</a>
          </div>
        )}

        <div className="col" style={{ gap: 6 }}>
          <div className="h">Co zobaczyć w okolicy</div>
          {places === null ? <div className="row small muted"><Spinner /> Szukam atrakcji…</div> : places.length === 0 ? <div className="small muted">Brak danych.</div> : (
            <div className="places">
              {places.map(p => (
                <a key={p.url} className="place" href={p.url} target="_blank" rel="noreferrer">
                  <div className="img" style={p.image ? { backgroundImage: `url(${p.image})` } : undefined} />
                  <div className="t">{p.title}</div>
                  {p.description && <div className="d">{p.description}</div>}
                </a>
              ))}
            </div>
          )}
          <div className="row wrap" style={{ gap: 5 }}>
            {cityLinks(code).map(l => <a key={l.name} className="chip click" href={l.url} target="_blank" rel="noreferrer">{l.name} ↗</a>)}
          </div>
        </div>

        <div className="col" style={{ gap: 6 }}>
          <div className="h">Lotniska w promieniu {settings.transferKm} km</div>
          {near.length === 0 && <div className="small muted">Brak innych lotnisk w pobliżu.</div>}
          {near.map(({ a: b, km }) => (
            <div key={b.code} className="row small">
              <span className="grow ellipsis" style={{ cursor: 'pointer' }} onClick={() => setCity(b.code)}><AirportLabel code={b.code} /></span>
              <span className="muted nowrap">{Math.round(km)} km · ~{fmtHours(groundHours(km))}</span>
              <a className="btn sm ghost" href={searchLinks(code, b.code, stay?.from ?? today(), 'bus')[0].url} target="_blank" rel="noreferrer" title="Jak dojechać">🚌</a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
