import { useEffect, useMemo, useState } from 'react';
import { hasDirect, type Route } from '../lib/routes';
import { AIRPORTS, distanceKm } from '../lib/airports';
import { addDays, today } from '../lib/dates';
import { monthSearchLinks, searchLinks } from '../lib/searchLinks';
import { useDerived } from '../lib/derived';
import { useData, useUI } from '../lib/store';
import { AirportInput, Icon, Seg } from './ui';

const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

/** Karta trybu „połącz 2 miasta”: wybór na mapie → linki do wyszukiwarek. */
export function PickPanel() {
  const pick = useUI(s => s.pick);
  const setPick = useUI(s => s.setPick);
  const { pairs, fmtPrice } = useDerived();
  const [when, setWhen] = useState<'month' | 'day'>('month');
  const [date, setDate] = useState(() => addDays(today(), 30));
  const months = useMemo(() => {
    const out: string[] = [];
    const [y, m] = today().split('-').map(Number);
    for (let i = 0; i < 12; i++) {
      const mm = (m - 1 + i) % 12, yy = y + Math.floor((m - 1 + i) / 12);
      out.push(`${yy}-${String(mm + 1).padStart(2, '0')}`);
    }
    return out;
  }, []);
  const [month, setMonth] = useState(months[1]);
  const [direct, setDirect] = useState<Route | null | undefined>(undefined);
  const key = pick?.length === 2 ? `${pick[0]}>${pick[1]}` : '';
  useEffect(() => {
    if (!key) return;
    let alive = true;
    setDirect(undefined);
    const [a, b] = key.split('>');
    hasDirect(a, b).then(r => alive && setDirect(r));
    return () => { alive = false; };
  }, [key]);
  if (!pick) return null;

  const [from, to] = pick;
  const set = (i: number, code: string | null) => {
    const next = [...pick];
    if (code) next[i] = code; else next.splice(i);
    setPick(next.filter(Boolean));
  };
  const ready = !!from && !!to;
  const links = ready ? (when === 'day' ? searchLinks(from, to, date) : monthSearchLinks(from, to, month)) : [];
  const sky = links.find(l => l.name === 'Skyscanner');
  const known = ready ? pairs.find(p => p.from === from && p.to === to) : undefined;
  const km = ready ? Math.round(distanceKm(from, to)) : 0;

  return (
    <div className="map-overlay pick-panel float">
      <div className="row between">
        <b className="small">Połącz 2 miasta</b>
        <div className="row" style={{ gap: 2 }}>
          {pick.length > 0 && <button className="btn sm ghost" title="Wybierz od nowa" onClick={() => setPick([])}><Icon name="refresh" size={13} /></button>}
          <button className="btn sm ghost" title="Zamknij (Esc)" onClick={() => setPick(null)}><Icon name="close" size={14} /></button>
        </div>
      </div>
      {!ready && (
        <div className="tiny muted">
          {from ? <>Teraz kliknij lotnisko <b>docelowe</b>.</> : <>Kliknij <b>podświetloną kropkę</b> lotniska startu (przybliż mapę, by zobaczyć mniejsze) albo wpisz nazwę poniżej.</>}
        </div>
      )}
      <div className="pick-row">
        <span className="pick-n">1</span>
        <AirportInput size="sm" value={from ?? null} placeholder="Skąd" onChange={c => set(0, c)} />
        <button className="btn sm ghost" title="Zamień kierunek" disabled={!ready} onClick={() => setPick([to, from])}>⇄</button>
      </div>
      <div className="pick-row">
        <span className="pick-n">2</span>
        <AirportInput size="sm" value={to ?? null} placeholder="Dokąd" onChange={c => (from ? set(1, c) : c && setPick([c]))} />
        <span style={{ width: 30 }} />
      </div>
      {ready && (
        <>
          <div className="tiny muted">
            {AIRPORTS.get(from)?.city} → {AIRPORTS.get(to)?.city} · {km} km · kliknij inne lotnisko, by zmienić cel
            {known && <> · <a href="#" onClick={e => { e.preventDefault(); useUI.getState().setPair(known.key); useUI.getState().setTab('flights'); }}>masz {known.options.length} {known.options.length === 1 ? 'lot' : 'loty'} od {fmtPrice(known.min)}</a></>}
          </div>
          {direct !== undefined && (
            <div className={`tiny ${direct ? '' : 'muted'}`}>
              {direct
                ? <>✈ <b>Lot bezpośredni</b>{direct.minutes ? ` · ok. ${Math.floor(direct.minutes / 60)}:${String(direct.minutes % 60).padStart(2, '0')} h` : ''}{direct.carriers.length ? ` · ${direct.carriers.join(', ')}` : ''}</>
                : <>Brak lotu bezpośredniego w bazie – wyszukiwarki pokażą połączenia z przesiadką.</>}
            </div>
          )}
          <div className="row" style={{ gap: 6 }}>
            <Seg value={when} onChange={setWhen} options={[{ value: 'month', label: 'Miesiąc' }, { value: 'day', label: 'Dzień' }]} />
            {when === 'month'
              ? <select className="input sm" value={month} onChange={e => setMonth(e.target.value)}>{months.map(m => <option key={m} value={m}>{MONTHS[Number(m.slice(5)) - 1]} {m.slice(0, 4)}</option>)}</select>
              : <input type="date" className="input sm" value={date} min={today()} onChange={e => e.target.value && setDate(e.target.value)} />}
          </div>
          {sky && <a className="btn primary" href={sky.url} target="_blank" rel="noreferrer" style={{ justifyContent: 'center' }}><Icon name="search" size={15} /> Szukaj w Skyscannerze</a>}
          <div className="row wrap" style={{ gap: 6 }}>
            {links.filter(l => l !== sky).map(l => <a key={l.name} className="chip" href={l.url} target="_blank" rel="noreferrer">{l.name} <Icon name="ext" size={11} /></a>)}
            <button className="chip" title="Kopiuj link do Skyscannera" onClick={() => { if (sky) { navigator.clipboard?.writeText(sky.url); useUI.getState().toast('Skopiowano link do Skyscannera'); } }}><Icon name="copy" size={11} /> kopiuj link</button>
          </div>
          <div className="row" style={{ gap: 6 }}>
          <button className="btn sm ghost" title="Zapisz parę miast na liście „do sprawdzenia”" onClick={() => { useData.getState().addWatch([{ from, to, when: when === 'day' ? date : month }]); useUI.getState().toast('Dodano do listy „do sprawdzenia” (zakładka Loty)'); }}><Icon name="starO" size={13} /> Do sprawdzenia</button>
          <button className="btn sm grow" onClick={() => useUI.getState().setEditing({
            from, to, mode: 'flight', ...(when === 'day' ? { dateFrom: date, dateTo: date } : {}), links: sky ? [sky.url] : [],
          })}><Icon name="plus" size={14} /> Mam lot – dodaj</button>
          </div>
        </>
      )}
    </div>
  );
}
