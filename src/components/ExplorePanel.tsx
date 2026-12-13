import { useEffect, useMemo, useState } from 'react';
import { AIRPORTS, countryName, flag, label, nearbyAirports } from '../lib/airports';
import { scaleColor } from '../lib/colors';
import { money } from '../lib/currency';
import { addDays, eachDay, fmtRange, monthEnd, monthStart, today, toDate } from '../lib/dates';
import { useDerived } from '../lib/derived';
import { fmtHours, groundHours } from '../lib/geo';
import { exploreLinks, searchLinks } from '../lib/searchLinks';
import { useData, useUI } from '../lib/store';
import { calendar, cheapestFrom, type TPTicket } from '../lib/travelpayouts';
import { AirportInput, AirportLabel, Field, Icon, Spinner } from './ui';

export function ExplorePanel() {
  const { board, tripLegs, settings } = useDerived();
  const ui = useUI();
  const data = useData();

  // domyślny punkt startu: zaznaczone miasto → koniec aktywnej trasy → lotnisko domowe
  const tripEnd = useMemo(() => {
    const l = tripLegs[tripLegs.length - 1];
    const o = l && board.options.find(x => x.id === l.optionId);
    return o ? { code: o.to, date: addDays(l!.date, settings.minStay) } : null;
  }, [tripLegs, board.options, settings.minStay]);
  const [origin, setOrigin] = useState<string>(ui.city ?? tripEnd?.code ?? settings.homeAirport ?? 'WAW');
  const [month, setMonth] = useState((tripEnd?.date ?? addDays(today(), 30)).slice(0, 7));
  const [direct, setDirect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [results, setResults] = useState<TPTicket[] | null>(null);
  const [calDest, setCalDest] = useState<string | null>(null);

  useEffect(() => { if (ui.city) setOrigin(ui.city); }, [ui.city]);
  useEffect(() => () => ui.setGhosts([]), []); // eslint-disable-line react-hooks/exhaustive-deps

  const search = async () => {
    if (!settings.tpToken) return;
    setBusy(true); setErr(null); setCalDest(null);
    try {
      const r = await cheapestFrom(origin, month, settings.tpToken, settings.currency, direct);
      setResults(r);
      ui.setGhosts(r.slice(0, 40).map(t => ({ from: t.origin, to: t.destination, price: t.price, date: t.date, link: t.link, airline: t.airline, transfers: t.transfers })));
      ui.focus([origin, ...r.slice(0, 25).map(t => t.destination)]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setResults(null);
    } finally { setBusy(false); }
  };

  const addTicket = (t: TPTicket) => {
    data.addOptions([{
      from: t.origin, to: t.destination, mode: 'flight', dateFrom: t.date, dateTo: t.date, price: t.price, currency: settings.currency,
      carrier: t.airline, links: [searchLinks(t.origin, t.destination, t.date)[0].url, ...(t.link ? [t.link] : [])],
      notes: t.transfers ? `${t.transfers} przesiadka(i)` : undefined,
    }]);
    ui.toast(`Dodano ${label(t.origin)} → ${label(t.destination)} do grafu`);
  };

  const prices = results?.map(r => r.price) ?? [];
  const mn = Math.min(...prices), mx = Math.max(...prices);
  const near = useMemo(() => nearbyAirports(origin, Math.max(settings.transferKm, 200), 2).slice(0, 8), [origin, settings.transferKm]);
  const A = AIRPORTS.get(origin);

  return (
    <div className="panel">
      <div className="grid2">
        <Field label="Skąd"><AirportInput value={origin} onChange={c => c && setOrigin(c)} /></Field>
        <Field label="Miesiąc"><input type="month" className="input" value={month} onChange={e => setMonth(e.target.value)} /></Field>
      </div>
      {tripEnd && tripEnd.code !== origin && (
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setOrigin(tripEnd.code); setMonth(tripEnd.date.slice(0, 7)); }}>↪ Z końca trasy: {label(tripEnd.code)}</button>
      )}

      <div className="card col" style={{ gap: 8 }}>
        <div className="bold">Najtańsze kierunki · {A?.city ?? origin}</div>
        {settings.tpToken ? (
          <>
            <div className="row">
              <label className="row small grow"><input type="checkbox" checked={direct} onChange={e => setDirect(e.target.checked)} /> tylko bezpośrednie</label>
              <button className="btn primary" onClick={search} disabled={busy}>{busy ? <Spinner /> : <Icon name="search" />} Szukaj</button>
            </div>
            <div className="tiny muted">Ceny z Travelpayouts (Aviasales) – z ostatnich wyszukiwań innych osób, więc mogą być nieaktualne. Zawsze potwierdź w wyszukiwarce.</div>
          </>
        ) : (
          <TokenSetup />
        )}
        {err && <div className="small" style={{ color: 'var(--err)' }}>Błąd: {err}</div>}
      </div>

      {results && (
        <div className="col" style={{ gap: 6 }}>
          <div className="row between">
            <span className="small muted">{results.length} kierunków · fioletowe linie na mapie, kliknij cenę, aby dodać</span>
            <button className="btn sm ghost" onClick={() => { setResults(null); ui.setGhosts([]); }}>wyczyść</button>
          </div>
          {results.map(t => {
            const d = AIRPORTS.get(t.destination)!;
            const col = scaleColor(mx > mn ? (t.price - mn) / (mx - mn) : 0.2);
            const exists = board.options.some(o => o.from === t.origin && o.to === t.destination && o.dateFrom <= t.date && o.dateTo >= t.date);
            return (
              <div key={t.destination} className="card tight col" style={{ gap: 4 }}>
                <div className="row">
                  <span className="dot" style={{ background: col }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="bold ellipsis">{flag(d.country)} {d.city} <span className="code">{d.code}</span></div>
                    <div className="tiny muted">{fmtRange(t.date, t.date)} · {t.airline ?? ''}{t.transfers ? ` · ${t.transfers} przes.` : ' · bezpośredni'}</div>
                  </div>
                  <span className="price" style={{ color: col }}>{money(t.price, settings.currency)}</span>
                </div>
                <div className="row wrap" style={{ gap: 4 }}>
                  <button className="btn sm" disabled={exists} onClick={() => addTicket(t)}>{exists ? <><Icon name="check" size={12} /> w grafie</> : <><Icon name="plus" size={12} /> do grafu</>}</button>
                  <button className="btn sm" onClick={() => setCalDest(calDest === t.destination ? null : t.destination)}><Icon name="calendar" size={12} /> kalendarz cen</button>
                  <a className="btn sm ghost" href={searchLinks(t.origin, t.destination, t.date)[0].url} target="_blank" rel="noreferrer">Skyscanner ↗</a>
                  <button className="btn sm ghost" onClick={() => ui.setCity(t.destination)}>o mieście</button>
                </div>
                {calDest === t.destination && <PriceCalendar from={t.origin} to={t.destination} month={month} />}
              </div>
            );
          })}
        </div>
      )}

      <div className="col" style={{ gap: 6 }}>
        <div className="h">Szukaj w wyszukiwarkach „dokądkolwiek”</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {exploreLinks(origin, month).map(l => <a key={l.name} className="chip click" href={l.url} target="_blank" rel="noreferrer">{l.name} ↗</a>)}
        </div>
        <div className="tiny muted">Znalazłeś coś taniego? Skopiuj link i wklej go tutaj (<kbd>Ctrl</kbd>+<kbd>V</kbd>), a lot trafi na mapę.</div>
      </div>

      <RouteCalendar defaultFrom={origin} month={month} />

      {near.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <div className="h">Lotniska w pobliżu · {A?.city}</div>
          <div className="small muted">Często taniej jest wylecieć z sąsiedniego lotniska i dojechać autobusem.</div>
          {near.map(({ a, km }) => (
            <div key={a.code} className="row small">
              <span className="grow ellipsis"><AirportLabel code={a.code} /></span>
              <span className="muted nowrap">{Math.round(km)} km · ~{fmtHours(groundHours(km))}</span>
              <button className="btn sm ghost" onClick={() => setOrigin(a.code)}>stąd</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TokenSetup() {
  const setSettings = useData(s => s.setSettings);
  const [t, setT] = useState('');
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="small muted">
        Do automatycznego wyszukiwania cen potrzebny jest darmowy token <b>Travelpayouts</b> (Aviasales Data API):
        załóż konto na <a href="https://www.travelpayouts.com/" target="_blank" rel="noreferrer">travelpayouts.com</a>, dołącz do programu Aviasales i skopiuj token API z ustawień profilu.
        Token zostaje tylko w tej przeglądarce. Bez niego możesz korzystać z linków poniżej.
      </div>
      <div className="row">
        <input className="input grow" placeholder="Wklej token API" value={t} onChange={e => setT(e.target.value)} />
        <button className="btn" disabled={!t.trim()} onClick={() => setSettings({ tpToken: t.trim() })}>Zapisz</button>
      </div>
    </div>
  );
}

/** Kalendarz najniższych cen dla trasy w danym miesiącu. */
export function PriceCalendar({ from, to, month }: { from: string; to: string; month: string }) {
  const settings = useData(s => s.settings);
  const data = useData();
  const ui = useUI();
  const [m, setM] = useState(month.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [cal, setCal] = useState<Record<string, TPTicket> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { board } = useDerived();

  useEffect(() => {
    if (!settings.tpToken) return;
    let alive = true;
    setBusy(true); setErr(null);
    calendar(from, to, m, settings.tpToken, settings.currency)
      .then(c => { if (alive) setCal(c); })
      .catch(e => { if (alive) setErr(String(e.message ?? e)); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [from, to, m, settings.tpToken, settings.currency]);

  const days = eachDay(monthStart(m + '-01'), monthEnd(m + '-01'));
  const lead = (toDate(days[0]).getUTCDay() + 6) % 7;
  const vals = cal ? Object.values(cal).map(t => t.price) : [];
  const mn = Math.min(...vals), mx = Math.max(...vals);
  const shift = (n: number) => { const d = toDate(m + '-01'); d.setUTCMonth(d.getUTCMonth() + n); setM(d.toISOString().slice(0, 7)); };

  const add = (day: string, t: TPTicket) => {
    data.addOptions([{
      from, to, mode: 'flight', dateFrom: day, dateTo: day, price: t.price, currency: settings.currency, carrier: t.airline,
      links: [searchLinks(from, to, day)[0].url, ...(t.link ? [t.link] : [])],
    }]);
    ui.toast(`Dodano ${label(from)} → ${label(to)}, ${fmtRange(day, day)}`);
  };

  if (!settings.tpToken) return <div className="small muted">Kalendarz cen wymaga tokenu Travelpayouts.</div>;
  return (
    <div className="col" style={{ gap: 6, marginTop: 4 }}>
      <div className="row between">
        <button className="btn sm ghost icon" onClick={() => shift(-1)}><Icon name="up" size={13} style={{ transform: 'rotate(-90deg)' }} /></button>
        <span className="small bold">{new Date(m + '-01').toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })} {busy && <Spinner />}</span>
        <button className="btn sm ghost icon" onClick={() => shift(1)}><Icon name="up" size={13} style={{ transform: 'rotate(90deg)' }} /></button>
      </div>
      {err && <div className="tiny" style={{ color: 'var(--err)' }}>{err}</div>}
      <div className="cal">
        {['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map(d => <div key={d} className="wd">{d}</div>)}
        {Array.from({ length: lead }).map((_, i) => <div key={'e' + i} />)}
        {days.map(d => {
          const t = cal?.[d];
          const inGraph = board.options.some(o => o.from === from && o.to === to && o.dateFrom <= d && o.dateTo >= d);
          return (
            <div key={d} className={`c ${t ? 'has' : ''}`} style={t ? { background: scaleColor(mx > mn ? (t.price - mn) / (mx - mn) : 0.2), outline: inGraph ? '2px solid #fff' : undefined } : undefined}
              title={t ? `${fmtRange(d, d)}: ${money(t.price, settings.currency)}${t.airline ? ` · ${t.airline}` : ''} – kliknij, aby dodać` : ''}
              onClick={() => t && add(d, t)}>
              <span className="n" style={t ? { color: '#06101a' } : undefined}>{Number(d.slice(8))}</span>
              {t && <span className="p">{Math.round(t.price)}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RouteCalendar({ defaultFrom, month }: { defaultFrom: string; month: string }) {
  const settings = useData(s => s.settings);
  const [from, setFrom] = useState<string | null>(defaultFrom);
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => setFrom(defaultFrom), [defaultFrom]);
  if (!settings.tpToken) return null;
  return (
    <div className="card col" style={{ gap: 8 }}>
      <div className="bold">Kalendarz cen dla trasy</div>
      <div className="grid2">
        <AirportInput size="sm" value={from} onChange={setFrom} placeholder="Skąd" />
        <AirportInput size="sm" value={to} onChange={setTo} placeholder="Dokąd" />
      </div>
      {from && to && <PriceCalendar from={from} to={to} month={month} />}
      {from && to && <div className="tiny muted">{countryName(AIRPORTS.get(to)?.country ?? '')} · kliknij dzień, aby dodać lot do grafu</div>}
    </div>
  );
}
