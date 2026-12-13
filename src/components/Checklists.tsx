import { useMemo, useState } from 'react';
import { distanceKm, isSameCity, label } from '../lib/airports';
import { ageDays, fmtRange, relativeAge, today } from '../lib/dates';
import { useDerived } from '../lib/derived';
import { monthSearchLinks, searchLinks } from '../lib/searchLinks';
import { useData, useUI } from '../lib/store';
import { resolveTrip } from '../lib/tripPlan';
import { plural } from '../lib/tripStats';
import type { Option } from '../lib/types';
import { AirportInput, Icon } from './ui';

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const fmtWhen = (w?: string) => (!w ? 'dowolny termin' : w.length === 7 ? `${MONTHS[Number(w.slice(5)) - 1]} ${w.slice(0, 4)}` : fmtRange(w, w));
const linkFor = (from: string, to: string, when?: string) =>
  (when && when.length === 10 ? searchLinks(from, to, when) : monthSearchLinks(from, to, when ?? new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 7)))[0].url;

/** Otwiera wiele kart naraz; przeglądarka może zablokować część z nich. */
function openAll(urls: string[]) {
  let blocked = 0;
  for (const u of urls) {
    const w = window.open(u, '_blank');
    if (w) w.opener = null; else blocked++;
  }
  if (blocked) useUI.getState().toast(`Przeglądarka zablokowała ${blocked} ${plural(blocked, ['kartę', 'karty', 'kart'])} – zezwól tej stronie na wyskakujące okna`);
}

interface Row { key: string; from: string; to: string; when?: string; id?: string; done?: boolean; source?: string }

/** Pary miast do sprawdzenia: dodane ręcznie i brakujące odcinki tras. */
export function WatchList() {
  const { board, ctx, price, fmtPrice } = useDerived();
  const data = useData();
  const ui = useUI();
  const [open, setOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const [nf, setNf] = useState<string | null>(null);
  const [nt, setNt] = useState<string | null>(null);
  const [nw, setNw] = useState(new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 7));
  const km = data.settings.transferKm;

  const rows = useMemo(() => {
    const out: Row[] = (board.watch ?? []).map(w => ({ key: w.id, id: w.id, from: w.from, to: w.to, when: w.when, done: w.done }));
    for (const t of board.trips) {
      for (const s of resolveTrip(t, ctx).segs) {
        if (s.option) continue;
        const when = s.approx.slice(0, 7);
        if (out.some(r => r.from === s.from && r.to === s.to && !r.done)) continue;
        out.push({ key: `${t.id}:${s.stop}`, from: s.from, to: s.to, when, source: t.name });
      }
    }
    return out;
  }, [board.watch, board.trips, ctx]);

  const found = (r: Row): Option | null => {
    const match = (a: string, b: string) => a === b || isSameCity(a, b) || distanceKm(a, b) <= km;
    const opts = board.options.filter(o => match(o.from, r.from) && match(o.to, r.to) && o.dateTo >= today() &&
      (!r.when || (r.when.length === 7 ? o.dateFrom.slice(0, 7) <= r.when && o.dateTo.slice(0, 7) >= r.when : o.dateFrom <= r.when && o.dateTo >= r.when)));
    return opts.sort((a, b) => (price(a) ?? 1e9) - (price(b) ?? 1e9))[0] ?? null;
  };

  const todo = rows.filter(r => !r.done && !found(r));
  if (!rows.length && !adding) {
    return (
      <div className="row between">
        <span className="h">Do sprawdzenia</span>
        <button className="btn sm ghost" onClick={() => { setAdding(true); setOpen(true); }}><Icon name="plus" size={12} /> Dodaj parę miast</button>
      </div>
    );
  }

  return (
    <div className="section">
      <div className="section-head" onClick={() => setOpen(!open)}>
        <span className="h">Do sprawdzenia</span>
        {todo.length > 0 && <span className="count">{todo.length}</span>}
        <Icon name={open ? 'up' : 'down'} size={16} className="faint" />
      </div>
      {open && (
        <div className="col" style={{ gap: 2 }}>
          {rows.map(r => {
            const f = found(r);
            return (
              <div key={r.key} className={`watch-row ${r.done ? 'done' : ''}`}>
                {r.id ? <input type="checkbox" checked={!!r.done} title="Sprawdzone" onChange={e => data.updateWatch(r.id!, { done: e.target.checked })} /> : <Icon name="route" size={13} className="faint" />}
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="ellipsis"><b>{label(r.from)}</b> <span className="faint">→</span> <b>{label(r.to)}</b></div>
                  <div className="tiny muted ellipsis">{fmtWhen(r.when)}{r.source ? ` · brakuje w „${r.source}”` : ''}</div>
                </div>
                {f ? <span className="tag ok" title="Masz zapisany lot na tej trasie">{fmtPrice(price(f))}</span> : (
                  <a className="btn sm ghost" href={linkFor(r.from, r.to, r.when)} target="_blank" rel="noreferrer" title="Szukaj w Skyscannerze" onClick={() => r.id && data.updateWatch(r.id, { done: true })}><Icon name="search" size={13} /></a>
                )}
                <button className="btn sm ghost icon" title="Mam lot – dodaj" onClick={() => ui.setEditing({ from: r.from, to: r.to, mode: 'flight', ...(r.when?.length === 10 ? { dateFrom: r.when, dateTo: r.when } : {}) })}><Icon name="plus" size={13} /></button>
                {r.id && <button className="btn sm ghost icon" title="Usuń z listy" onClick={() => data.removeWatch([r.id!])}><Icon name="close" size={12} /></button>}
              </div>
            );
          })}
          {adding ? (
            <div className="card col" style={{ gap: 6, marginTop: 4 }}>
              <div className="grid2">
                <AirportInput size="sm" value={nf} onChange={setNf} placeholder="Skąd" />
                <AirportInput size="sm" value={nt} onChange={setNt} placeholder="Dokąd" />
              </div>
              <div className="row">
                <input type="month" className="input sm grow" value={nw} onChange={e => setNw(e.target.value)} />
                <button className="btn sm ghost" onClick={() => setAdding(false)}>Anuluj</button>
                <button className="btn sm primary" disabled={!nf || !nt} onClick={() => { data.addWatch([{ from: nf!, to: nt!, when: nw || undefined }]); setNt(null); }}>Dodaj</button>
              </div>
            </div>
          ) : (
            <div className="row" style={{ gap: 6, marginTop: 4 }}>
              {todo.length > 0 && <button className="btn sm" onClick={() => {
                openAll(todo.map(r => linkFor(r.from, r.to, r.when)));
                todo.forEach(r => r.id && data.updateWatch(r.id, { done: true }));
              }}><Icon name="ext" size={12} /> Otwórz wszystkie ({todo.length})</button>}
              <button className="btn sm ghost" onClick={() => setAdding(true)}><Icon name="plus" size={12} /> Dodaj</button>
              {rows.some(r => r.done) && <button className="btn sm ghost" onClick={() => data.removeWatch(rows.filter(r => r.done && r.id).map(r => r.id!))}>Usuń sprawdzone</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Loty, których cena była sprawdzana dawno – z szybkim odświeżeniem. */
export function StalePrices() {
  const { board, tripLegs, price, fmtPrice, settings } = useDerived();
  const data = useData();
  const [open, setOpen] = useState(false);
  const inTrip = new Set(tripLegs.map(l => l.optionId));
  const inAnyTrip = useMemo(() => new Set(board.trips.flatMap(t => t.stops.map(s => s.optionId).filter(Boolean) as string[])), [board.trips]);
  const stale = useMemo(
    () => board.options
      .filter(o => o.price != null && o.dateTo >= today() && ageDays(o.checkedAt) > settings.staleDays)
      .sort((a, b) => Number(inAnyTrip.has(b.id) || inTrip.has(b.id)) - Number(inAnyTrip.has(a.id) || inTrip.has(a.id)) || a.checkedAt.localeCompare(b.checkedAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board.options, settings.staleDays, inAnyTrip, tripLegs],
  );
  if (!stale.length) return null;
  const urlOf = (o: Option) => o.links[0] ?? searchLinks(o.from, o.to, o.dateFrom, o.mode)[0].url;

  return (
    <div className="section">
      <div className="section-head" onClick={() => setOpen(!open)}>
        <span className="h">Ceny do odświeżenia</span>
        <span className="count warn">{stale.length}</span>
        <Icon name={open ? 'up' : 'down'} size={16} className="faint" />
      </div>
      {open && (
        <div className="col" style={{ gap: 2 }}>
          <div className="tiny muted" style={{ marginBottom: 4 }}>Sprawdzone ponad {settings.staleDays} {plural(settings.staleDays, ['dzień', 'dni', 'dni'])} temu. Otwórz link, wpisz nową cenę albo potwierdź, że się nie zmieniła.</div>
          {stale.map(o => <StaleRow key={o.id} o={o} url={urlOf(o)} trip={inAnyTrip.has(o.id) || inTrip.has(o.id)} base={fmtPrice(price(o))} />)}
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            <button className="btn sm" onClick={() => openAll(stale.slice(0, 12).map(urlOf))}><Icon name="ext" size={12} /> Otwórz {Math.min(12, stale.length)} linków</button>
            <button className="btn sm ghost" onClick={() => { const now = new Date().toISOString(); stale.forEach(o => data.updateOption(o.id, { checkedAt: now })); }}>Wszystkie aktualne</button>
          </div>
        </div>
      )}
    </div>
  );
}

function StaleRow({ o, url, trip, base }: { o: Option; url: string; trip: boolean; base: string }) {
  const data = useData();
  const ui = useUI();
  const [val, setVal] = useState('');
  const save = () => {
    const n = Number(val.replace(',', '.').replace(/\s/g, ''));
    if (!val || !isFinite(n) || n <= 0) return;
    const diff = n - (o.price ?? n);
    data.updateOption(o.id, { price: n, checkedAt: new Date().toISOString() });
    setVal('');
    ui.toast(diff === 0 ? 'Cena bez zmian' : `${label(o.from)} → ${label(o.to)}: ${diff > 0 ? 'drożej' : 'taniej'} o ${Math.abs(Math.round(diff))} ${o.currency}`);
  };
  return (
    <div className="watch-row" onMouseEnter={() => ui.setHoverOption(o.id)} onMouseLeave={() => ui.setHoverOption(null)}>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="ellipsis"><b>{label(o.from)}</b> <span className="faint">→</span> <b>{label(o.to)}</b> {trip && <span className="tag info">w trasie</span>}</div>
        <div className="tiny muted">{fmtRange(o.dateFrom, o.dateTo)} · {base} · {relativeAge(o.checkedAt)}</div>
      </div>
      <a className="btn sm ghost icon" href={url} target="_blank" rel="noreferrer" title="Otwórz link"><Icon name="ext" size={13} /></a>
      <input className="input sm" style={{ width: 66 }} inputMode="decimal" placeholder="nowa" value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} onBlur={save} title={`Nowa cena (${o.currency}) – Enter`} />
      <button className="btn sm ghost icon" title="Cena aktualna" onClick={() => data.updateOption(o.id, { checkedAt: new Date().toISOString() })}><Icon name="check" size={13} /></button>
    </div>
  );
}
