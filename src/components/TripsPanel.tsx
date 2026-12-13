import { useEffect, useMemo, useState } from 'react';
import { FlightSegments } from './TicketParts';
import { TransitBox } from './TransitBox';
import { AIRPORTS, countryName, flag, label } from '../lib/airports';
import { addDays, diffDays, fmtRange, fmtWeekday, today } from '../lib/dates';
import { useDerived } from '../lib/derived';
import { download, shareUrl, tripICS, tripText } from '../lib/io';
import { dedupePlans, findPlans, sortPlans, type MustStop, type Plan, type PlanParams, type PlanSort } from '../lib/planner';
import { hasDirect, type Route } from '../lib/routes';
import { monthSearchLinks } from '../lib/searchLinks';
import { TRIP_COLORS, useData, useUI } from '../lib/store';
import { tripTitle, type SegView } from '../lib/tripPlan';
import { fmtDuration, plural, tripStats, travelMinutes } from '../lib/tripStats';
import type { LoopMode, Trip } from '../lib/types';
import { AirportInput, AirportLabel, Field, Icon, Spinner } from './ui';
import { NextStops } from './NextStops';

export function TripsPanel() {
  const { board, trip, ctx, settings, fmtPrice } = useDerived();
  const data = useData();
  const ui = useUI();
  const nightly = (c: string) => board.cities[c]?.nightly ?? settings.defaultNightly;
  const totals = useMemo(
    () => new Map(board.trips.map(t => [t.id, tripStats(t, ctx, { staleDays: settings.staleDays, nightly })])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board.trips, board.cities, ctx, settings],
  );

  return (
    <div className="panel">
      {board.trips.length > 0 && (
        <div className="trip-tabs">
          {board.trips.map(t => {
            const st = totals.get(t.id)!;
            return (
              <span key={t.id} className={`trip-chip ${trip?.id === t.id ? 'on' : ''}`} style={{ ['--trip' as string]: t.color }}
                onClick={() => data.setActiveTrip(trip?.id === t.id ? null : t.id)}>
                <span className="dot" style={{ background: t.color }} />{t.name}
                {st.an.legs.length > 0 && <span className="tiny muted">{fmtPrice(st.an.total)}</span>}
              </span>
            );
          })}
          <button className="btn sm ghost" onClick={() => { data.addTrip(); ui.setPlanning(true); }} title="Nowa trasa"><Icon name="plus" size={14} /> Nowa</button>
          {board.trips.length > 1 && <button className="btn sm ghost" onClick={() => ui.setCompareOpen(true)}><Icon name="list" size={14} /> Porównaj</button>}
        </div>
      )}
      {trip ? <TripEditor trip={trip} /> : <TripsEmpty />}
      <PlannerCard defaultOpen={board.trips.length === 0} />
    </div>
  );
}

function TripsEmpty() {
  const data = useData();
  const ui = useUI();
  const trips = useData(s => s.board().trips.length);
  return (
    <div className="card col" style={{ gap: 12, padding: 18 }}>
      <div className="h2">{trips ? 'Wybierz trasę albo zacznij nową' : 'Zaplanuj trasę'}</div>
      <div className="steps">
        <div><span>1</span><span>Klikaj na mapie miasta w kolejności, w jakiej chcesz je odwiedzić.</span></div>
        <div><span>2</span><span>Loty z Twojej listy dopasują się same – z zachowaniem {data.settings.minStay}–{data.settings.maxStay} dni w każdym mieście.</span></div>
        <div><span>3</span><span>Dla brakujących odcinków dostaniesz gotowe linki do wyszukiwarek.</span></div>
      </div>
      <button className="btn primary" onClick={() => { data.addTrip(); ui.setPlanning(true); }}><Icon name="route" /> Planuj na mapie</button>
    </div>
  );
}

// ——— Edytor trasy ———

function TripEditor({ trip }: { trip: Trip }) {
  const { board, ctx, settings, fmtPrice } = useDerived();
  const data = useData();
  const ui = useUI();
  const [mustOpen, setMustOpen] = useState<number | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const nightly = (code: string) => board.cities[code]?.nightly ?? settings.defaultNightly;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const st = useMemo(() => tripStats(trip, ctx, { staleDays: settings.staleDays, nightly }), [trip, ctx, settings, board.cities]);
  const { res, an } = st;
  const stops = trip.stops;
  const segFor = (stopIdx: number) => res.segs.find(s => s.stop === stopIdx) ?? null;
  const loopSeg = res.segs.find(s => s.loop) ?? null;
  const lastCode = stops[stops.length - 1]?.code;
  const lastSeg = res.segs.filter(s => !s.loop).pop();
  const nextFrom = lastSeg?.arrive ? addDays(lastSeg.arrive, settings.minStay) : lastSeg?.approx ? addDays(lastSeg.approx, settings.minStay) : trip.startFrom ?? addDays(today(), 30);

  const problems = an.warnings.filter(w => w.level !== 'info');
  const infos = an.warnings.filter(w => w.level === 'info');

  const copyText = async () => {
    await navigator.clipboard.writeText(tripText(trip, res.legs, board.options, o => fmtPrice(ctx.price(o))));
    ui.toast('Skopiowano plan podróży');
  };

  return (
    <div className="col" style={{ gap: 16, ['--trip' as string]: trip.color }}>
      <div className="row">
        <input className="input bare bold grow" value={trip.name} onChange={e => data.updateTrip(trip.id, { name: e.target.value })} style={{ fontSize: 16 }} />
        <div className="row" style={{ gap: 4 }}>
          {TRIP_COLORS.slice(0, 6).map(c => (
            <span key={c} className="dot" style={{ background: c, width: 12, height: 12, cursor: 'pointer', boxShadow: trip.color === c ? '0 0 0 2px var(--panel), 0 0 0 3.5px ' + c : 'none' }} onClick={() => data.updateTrip(trip.id, { color: c })} />
          ))}
        </div>
        <button className="btn sm ghost icon danger" title="Usuń trasę" onClick={() => { data.deleteTrip(trip.id); ui.toast('Usunięto trasę', { label: 'Cofnij', run: () => { data.undo(); data.setActiveTrip(trip.id); } }); }}><Icon name="trash" size={14} /></button>
      </div>

      {stops.length > 1 && (
        <div className="summary">
          <div className="stat"><b>{an.legs.length ? `${fmtPrice(an.total)}${an.unknownPrices ? '+' : ''}` : '–'}</b><span>razem{st.perDay ? ` · ${fmtPrice(st.perDay)}/dzień` : ''}</span></div>
          <div className="stat"><b>{an.days || '–'}</b><span>{an.start && an.end ? fmtRange(an.start, an.end) : 'dni'}</span></div>
          <div className="stat"><b style={{ color: res.gaps ? 'var(--warn)' : undefined }}>{res.segs.length - res.gaps}/{res.segs.length}</b><span>{res.gaps ? `brakuje ${res.gaps} ${plural(res.gaps, ['lotu', 'lotów', 'lotów'])}` : 'odcinki z lotem'}</span></div>
        </div>
      )}

      <div className="row wrap" style={{ gap: 6 }}>
        <button className={`btn sm ${ui.planning ? 'on' : ''}`} onClick={() => ui.setPlanning(!ui.planning)} title="Klikaj miasta na mapie, by dopisać je do trasy (P)">
          <Icon name="pin" size={13} /> {ui.planning ? 'Klikasz na mapie…' : 'Dodawaj z mapy'}
        </button>
        {stops.length > 0 && <button className="btn sm ghost" onClick={() => ui.focus(stops.map(s => s.code))}><Icon name="search" size={13} /> Pokaż</button>}
        <TripOptions trip={trip} />
      </div>

      <div className="stops">
        {stops.map((s, i) => {
          const seg = segFor(i + 1);
          const inSeg = segFor(i);
          const next = seg;
          const nights = inSeg?.arrive && next?.date ? diffDays(inSeg.arrive, next.date) : null;
          return (
            <div key={i}>
              <div className="stop">
                <span className="stop-dot">{i + 1}</span>
                <div className="col" style={{ gap: 1, minWidth: 0 }}>
                  <span className="name ellipsis"><AirportLabel code={s.code} /></span>
                  {(s.mustFrom || s.mustTo) && <span className="must"><Icon name="calendar" size={11} /> muszę tu być {fmtRange(s.mustFrom ?? s.mustTo!, s.mustTo ?? s.mustFrom!)}</span>}
                  {i === 0 && !inSeg && (trip.startFrom || trip.startTo) && <span className="tiny muted">wylot {trip.startFrom && trip.startTo ? fmtRange(trip.startFrom, trip.startTo) : trip.startFrom ? `od ${fmtRange(trip.startFrom, trip.startFrom)}` : `do ${fmtRange(trip.startTo!, trip.startTo!)}`}</span>}
                </div>
                <div className="acts">
                  <button className={`btn sm ghost icon ${s.mustFrom ? 'on' : ''}`} title="Muszę tu być w określone dni" onClick={() => setMustOpen(mustOpen === i ? null : i)}><Icon name="calendar" size={13} /></button>
                  <button className="btn sm ghost icon" title="O mieście" onClick={() => ui.setCity(s.code)}><Icon name="info" size={13} /></button>
                  <button className="btn sm ghost icon" disabled={i === 0} title="Wyżej" onClick={() => data.moveStop(trip.id, i, i - 1)}><Icon name="up" size={13} /></button>
                  <button className="btn sm ghost icon" disabled={i === stops.length - 1} title="Niżej" onClick={() => data.moveStop(trip.id, i, i + 1)}><Icon name="down" size={13} /></button>
                  <button className="btn sm ghost icon danger" title="Usuń z trasy" onClick={() => data.removeStop(trip.id, i)}><Icon name="close" size={13} /></button>
                </div>
              </div>
              {mustOpen === i && <MustEditor trip={trip} index={i} onDone={() => setMustOpen(null)} />}
              {(seg || (i === stops.length - 1 && loopSeg)) && (
                <div className={`segbox ${(seg ?? loopSeg)!.option ? 'ok' : 'gap'}`}>
                  {nights != null && nights >= 0 && inSeg?.arrive && (
                    <div className="stay-line">
                      <Icon name="bed" size={13} />
                      <b>{nights} {plural(nights, ['noc', 'noce', 'nocy'])}</b> · {fmtRange(inSeg.arrive, next!.date!)}
                      {nights > 0 && <span className="faint">· ~{fmtPrice(nights * nightly(s.code))}</span>}
                    </div>
                  )}
                  <SegmentView trip={trip} seg={(seg ?? loopSeg)!} />
                </div>
              )}
            </div>
          );
        })}
        {loopSeg && (
          <div className="stop">
            <span className="stop-dot ghost"><Icon name="refresh" size={12} /></span>
            <span className="name">{trip.loop === 'country' ? `${flag(AIRPORTS.get(stops[0].code)?.country ?? '')} Powrót do kraju startu` : <>Powrót: <AirportLabel code={stops[0].code} /></>}</span>
            <span />
          </div>
        )}
        <AddStop trip={trip} />
      </div>

      {stops.length > 0 && lastCode && (
        <NextStops from={lastCode} date={nextFrom} onAdd={code => data.addStop(trip.id, code)} />
      )}

      {an.legs.length > 0 && (
        <div className="section">
          <div className="h">Koszty</div>
          <div className="col" style={{ gap: 2 }}>
            <div className="cost-row"><span>Loty i przejazdy · {an.legs.length}</span><b>{fmtPrice(an.flights)}{an.unknownPrices ? ' + ?' : ''}</b></div>
            <div className="cost-row"><span>Noclegi · {st.nights} {plural(st.nights, ['noc', 'noce', 'nocy'])} (szacunek)</span><b>{fmtPrice(an.lodging)}</b></div>
            {an.ground > 0 && <div className="cost-row"><span>Dojazdy między lotniskami</span><b>{fmtPrice(an.ground)}</b></div>}
            <div className="cost-row total"><span>Razem</span><span>{fmtPrice(an.total)}</span></div>
          </div>
        </div>
      )}

      {(problems.length > 0 || infos.length > 0) && (
        <div className="warn-list">
          {problems.map((w, i) => (
            <div key={i} className="warn-item"><Icon name="warn" size={14} style={{ color: w.level === 'error' ? 'var(--err)' : 'var(--warn)', marginTop: 1 }} /><span>{w.text}</span></div>
          ))}
          {infos.length > 0 && <button className="link tiny" style={{ alignSelf: 'flex-start' }} onClick={() => setShowInfo(!showInfo)}>{showInfo ? 'Ukryj wskazówki' : `${infos.length} ${plural(infos.length, ['wskazówka', 'wskazówki', 'wskazówek'])}`}</button>}
          {showInfo && infos.map((w, i) => (
            <div key={'i' + i} className="warn-item"><Icon name="info" size={14} style={{ color: 'var(--accent)', marginTop: 1 }} /><span>{w.text}</span></div>
          ))}
        </div>
      )}

      {an.legs.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="btn sm ghost" onClick={() => download(`${trip.name}.ics`, tripICS(trip, res.legs, board.options), 'text/calendar')}><Icon name="calendar" size={13} /> Kalendarz</button>
          <button className="btn sm ghost" onClick={copyText}><Icon name="copy" size={13} /> Tekst</button>
          <button className="btn sm ghost" onClick={async () => { await navigator.clipboard.writeText(shareUrl({ ...board, trips: [trip] })); ui.toast('Skopiowano link do udostępnienia'); }}><Icon name="share" size={13} /> Link</button>
          <button className="btn sm ghost" onClick={() => { const id = data.addTrip(`${trip.name} (wariant)`, [], trip.stops); data.updateTrip(id, { loop: trip.loop, startFrom: trip.startFrom, startTo: trip.startTo }); ui.toast('Utworzono wariant – zmień w nim, co chcesz, i porównaj'); }}><Icon name="copy" size={13} /> Wariant</button>
        </div>
      )}
    </div>
  );
}

function TripOptions({ trip }: { trip: Trip }) {
  const data = useData();
  const [open, setOpen] = useState(false);
  const loopLabel: Record<LoopMode, string> = { none: 'bez powrotu', start: 'powrót do startu', country: 'powrót do kraju startu' };
  return (
    <>
      <button className={`btn sm ghost ${open ? 'on' : ''}`} onClick={() => setOpen(!open)}><Icon name="gear" size={13} /> {trip.loop && trip.loop !== 'none' ? loopLabel[trip.loop] : 'Opcje'}</button>
      {open && (
        <div className="card col" style={{ gap: 10, width: '100%' }}>
          <Field label="Powrót">
            <div className="seg">
              {(['none', 'start', 'country'] as LoopMode[]).map(m => (
                <button key={m} className={(trip.loop ?? 'none') === m ? 'on' : ''} onClick={() => data.updateTrip(trip.id, { loop: m, loopPin: undefined })}>{m === 'none' ? 'brak' : m === 'start' ? 'do startu' : 'do kraju'}</button>
              ))}
            </div>
          </Field>
          <div className="grid2">
            <Field label="Wylot najwcześniej"><input type="date" className="input sm" value={trip.startFrom ?? ''} onChange={e => data.updateTrip(trip.id, { startFrom: e.target.value || undefined })} /></Field>
            <Field label="Wylot najpóźniej"><input type="date" className="input sm" value={trip.startTo ?? ''} min={trip.startFrom} onChange={e => data.updateTrip(trip.id, { startTo: e.target.value || undefined })} /></Field>
          </div>
          <StaySettings />
        </div>
      )}
    </>
  );
}

function MustEditor({ trip, index, onDone }: { trip: Trip; index: number; onDone: () => void }) {
  const data = useData();
  const s = trip.stops[index];
  const [from, setFrom] = useState(s.mustFrom ?? '');
  const [to, setTo] = useState(s.mustTo ?? '');
  return (
    <div className="card col" style={{ gap: 8, margin: '2px 0 6px 36px' }}>
      <div className="small">Muszę być w <b>{label(s.code)}</b> w dniach:</div>
      <div className="grid2">
        <input type="date" className="input sm" value={from} onChange={e => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} />
        <input type="date" className="input sm" value={to} min={from} onChange={e => setTo(e.target.value)} />
      </div>
      <div className="row end">
        {(s.mustFrom || s.mustTo) && <button className="btn sm ghost" onClick={() => { data.setStop(trip.id, index, { mustFrom: undefined, mustTo: undefined }); onDone(); }}>Usuń</button>}
        <button className="btn sm primary" disabled={!from} onClick={() => { data.setStop(trip.id, index, { mustFrom: from, mustTo: to || from }); onDone(); }}>Zapisz</button>
      </div>
      <div className="tiny muted">Planer dobierze loty tak, żebyś dotarł najpóźniej {from ? fmtRange(from, from) : 'pierwszego dnia'} i wyleciał nie wcześniej niż {to ? fmtRange(to, to) : 'ostatniego'}.</div>
    </div>
  );
}

function AddStop({ trip }: { trip: Trip }) {
  const data = useData();
  return (
    <div className="add-stop">
      <span className="stop-dot"><Icon name="plus" size={13} /></span>
      <div className="grow"><AirportInput size="sm" value={null} placeholder={trip.stops.length ? 'Dodaj kolejne miasto…' : 'Skąd startujesz?'} onChange={c => c && data.addStop(trip.id, c)} /></div>
    </div>
  );
}

/** Jeden odcinek trasy: dobrany lot albo brak lotu z linkami do wyszukiwarek. */
function SegmentView({ trip, seg }: { trip: Trip; seg: SegView }) {
  const { price, color, fmtPrice } = useDerived();
  const data = useData();
  const ui = useUI();
  const [alts, setAlts] = useState(false);
  const o = seg.option;
  // szczegóły przesiadek domyślnie rozwinięte, gdy trzeba zmienić lotnisko
  const [details, setDetails] = useState(() => !!o?.segments?.some(x => x.transfer));

  if (o && seg.date) {
    const p = price(o);
    const range = o.dateFrom !== o.dateTo;
    const others = seg.fits.filter(f => f.option.id !== o.id);
    const t = travelMinutes(o);
    return (
      <div className="col" style={{ gap: 5 }}>
        <div className="flight" onMouseEnter={() => ui.setHoverOption(o.id)} onMouseLeave={() => ui.setHoverOption(null)}>
          <div className="col" style={{ gap: 2, minWidth: 0 }}>
            <div className="row small" style={{ gap: 6 }}>
              <b>{fmtWeekday(seg.date)}</b>
              {o.depTime && <span className="mono muted">{o.depTime}{o.arrTime ? `–${o.arrTime}` : ''}</span>}
              {!seg.pinned && <span className="tag info" title="Najtańszy pasujący lot z Twojej listy">auto</span>}
            </div>
            <div className="meta">
              {seg.from !== o.from || seg.to !== o.to ? <span>{o.from} → {o.to}</span> : null}
              {o.carrier && <span className="ellipsis" style={{ maxWidth: 140 }}>{o.carrier}</span>}
              {o.stops != null && <span>{o.stops === 0 ? 'bezpośredni' : `${o.stops} ${plural(o.stops, ['przesiadka', 'przesiadki', 'przesiadek'])}`}{o.segments?.some(x => x.transfer) ? ' · zmiana lotniska' : ''}</span>}
              <span>{t.exact ? '' : '~'}{fmtDuration(t.min)}</span>
            </div>
          </div>
          <span className="price" style={{ color: color(p) }}>{fmtPrice(p)}</span>
          <div className="row" style={{ gridColumn: '1 / -1', gap: 4 }}>
            {range && (
              <input type="date" className="input sm" style={{ width: 132 }} value={seg.date} min={o.dateFrom} max={o.dateTo} title="Lot jest tani w całym okresie – wybierz dzień"
                onChange={e => e.target.value && data.pinSeg(trip.id, seg.stop, o.id, e.target.value)} />
            )}
            {o.links[0] && <a className="btn sm ghost" href={o.links[0]} target="_blank" rel="noreferrer"><Icon name="ext" size={12} /> Otwórz</a>}
            {others.length > 0 && <button className={`btn sm ghost ${alts ? 'on' : ''}`} onClick={() => setAlts(!alts)}>Inne · {others.length}</button>}
            <div className="grow" />
            {seg.pinned && <button className="btn sm ghost" title="Wróć do automatycznego doboru" onClick={() => data.pinSeg(trip.id, seg.stop, null)}><Icon name="refresh" size={12} /></button>}
            {o.segments && o.segments.length > 1 && <button className={`btn sm ghost ${details ? 'on' : ''}`} onClick={() => setDetails(!details)}>Przesiadki</button>}
            <button className="btn sm ghost icon" title="Edytuj lot" onClick={() => ui.setEditing(o)}><Icon name="edit" size={12} /></button>
          </div>
        </div>
        {details && <FlightSegments option={o} />}
        {alts && others.slice(0, 8).map(f => (
          <div key={f.option.id} className="next-row" onClick={() => { data.pinSeg(trip.id, seg.stop, f.option.id, f.lo); setAlts(false); }}
            onMouseEnter={() => ui.setHoverOption(f.option.id)} onMouseLeave={() => ui.setHoverOption(null)}>
            <span className="dot" style={{ background: color(price(f.option)) }} />
            <span className="grow ellipsis">{fmtRange(f.lo, f.hi)}{f.option.carrier ? ` · ${f.option.carrier}` : ''}{f.option.from !== seg.from ? ` · z ${f.option.from}` : ''}</span>
            <span className="price">{fmtPrice(price(f.option))}</span>
          </div>
        ))}
      </div>
    );
  }
  return <MissingSeg trip={trip} seg={seg} />;
}

function MissingSeg({ trip, seg }: { trip: Trip; seg: SegView }) {
  const { price, fmtPrice } = useDerived();
  const data = useData();
  const ui = useUI();
  const [direct, setDirect] = useState<Route | null | undefined>(undefined);
  const [ground, setGround] = useState(false);
  const to = seg.to;
  useEffect(() => {
    let alive = true;
    setDirect(undefined);
    hasDirect(seg.from, to).then(r => alive && setDirect(r));
    return () => { alive = false; };
  }, [seg.from, to]);
  const month = seg.approx.slice(0, 7);
  const links = monthSearchLinks(seg.from, to, month);
  const sky = links[0];
  const wrongDate = seg.all.length > 0;
  return (
    <div className="missing">
      <div className="row between small">
        <span><b>{label(seg.from)} → {seg.loop && trip.loop === 'country' ? countryName(AIRPORTS.get(to)?.country ?? '') : label(to)}</b></span>
        <span className="muted tiny">ok. {fmtRange(seg.approx, seg.approx)}</span>
      </div>
      <div className="tiny muted">
        {wrongDate ? `Masz ${seg.all.length} ${plural(seg.all.length, ['lot', 'loty', 'lotów'])} na tej trasie, ale nie pasują terminem.` : 'Brak zapisanego lotu.'}
        {direct === undefined ? '' : direct ? ` Jest lot bezpośredni${direct.minutes ? ` (${fmtDuration(direct.minutes)})` : ''}${direct.carriers.length ? ` – ${direct.carriers.slice(0, 2).join(', ')}` : ''}.` : ' Brak lotu bezpośredniego – szukaj z przesiadką.'}
      </div>
      <div className="row wrap" style={{ gap: 5 }}>
        <a className="btn sm primary" href={sky.url} target="_blank" rel="noreferrer"><Icon name="search" size={12} /> Skyscanner · {new Date(month + '-01').toLocaleDateString('pl-PL', { month: 'long' })}</a>
        {links.slice(1).map(l => <a key={l.name} className="chip" href={l.url} target="_blank" rel="noreferrer">{l.name}</a>)}
      </div>
      <div className="row wrap" style={{ gap: 5 }}>
        <button className="btn sm ghost" onClick={() => ui.setEditing({ from: seg.from, to, mode: 'flight', dateFrom: seg.approx, dateTo: seg.approx, links: [] })}><Icon name="plus" size={12} /> Mam lot</button>
        <button className={`btn sm ghost ${ground ? 'on' : ''}`} onClick={() => setGround(!ground)}><Icon name="bus" size={12} /> Autobus / pociąg</button>
        <button className="btn sm ghost" onClick={() => { data.addWatch([{ from: seg.from, to, when: month }]); ui.toast('Dodano do listy „do sprawdzenia”'); }}><Icon name="starO" size={12} /> Do sprawdzenia</button>
        {wrongDate && seg.all.slice(0, 3).map(o => (
          <button key={o.id} className="chip" title="Użyj mimo to" onClick={() => data.pinSeg(trip.id, seg.stop, o.id, o.dateFrom)}>{fmtRange(o.dateFrom, o.dateTo)} · {fmtPrice(price(o))}</button>
        ))}
      </div>
      {ground && (
        <TransitBox from={seg.from} to={to} date={seg.approx}
          onSaved={(id, day) => { data.pinSeg(trip.id, seg.stop, id, day); setGround(false); }} />
      )}
    </div>
  );
}

function StaySettings() {
  const settings = useData(s => s.settings);
  const setSettings = useData(s => s.setSettings);
  return (
    <div className="row wrap small" style={{ gap: 6 }}>
      <span className="muted">Pobyt</span>
      <input type="number" className="input sm" style={{ width: 50 }} min={0} max={30} value={settings.minStay} onChange={e => setSettings({ minStay: Math.max(0, Number(e.target.value)), maxStay: Math.max(Number(e.target.value), settings.maxStay) })} />
      <span className="muted">–</span>
      <input type="number" className="input sm" style={{ width: 50 }} min={0} max={60} value={settings.maxStay} onChange={e => setSettings({ maxStay: Math.max(settings.minStay, Number(e.target.value)) })} />
      <span className="muted">dni, dojazd do</span>
      <input type="number" className="input sm" style={{ width: 60 }} min={0} max={1500} step={10} value={settings.transferKm} onChange={e => setSettings({ transferKm: Math.max(0, Number(e.target.value)) })} />
      <span className="muted">km</span>
    </div>
  );
}

// ——— Automatyczny planer ———

function PlannerCard({ defaultOpen }: { defaultOpen: boolean }) {
  const { board, ctx, settings, fmtPrice } = useDerived();
  const data = useData();
  const ui = useUI();
  const [open, setOpen] = useState(defaultOpen);
  const firstDate = board.options.reduce((m, o) => (o.dateFrom < m ? o.dateFrom : m), board.options[0]?.dateFrom ?? today());
  const [p, setP] = useState<PlanParams>(() => ({
    startCodes: settings.homeAirport ? [settings.homeAirport] : [],
    startFrom: firstDate < today() ? today() : firstDate,
    startTo: addDays(firstDate < today() ? today() : firstDate, 14),
    minLegs: 3, maxLegs: 7, endCodes: [], mustCountries: [], maxBudget: null, noRepeat: true, maxDays: null, mustStops: [],
  }));
  const [endMode, setEndMode] = useState<'any' | 'start' | 'country' | 'custom'>('any');
  const [sort, setSort] = useState<PlanSort>('price');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ plans: Plan[]; truncated: boolean } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [must, setMust] = useState<MustStop>({ code: '', from: '', to: '' });

  const countries = useMemo(() => [...new Set(board.options.map(o => AIRPORTS.get(o.to)?.country).filter(Boolean) as string[])].sort((a, b) => countryName(a).localeCompare(countryName(b), 'pl')), [board.options]);

  const run = () => {
    setBusy(true); setSel(null); ui.setPreviewLegs(null);
    setTimeout(() => {
      const params: PlanParams = { ...p, endCodes: endMode === 'start' ? p.startCodes : endMode === 'custom' ? p.endCodes : [], endCountry: endMode === 'country' };
      const r = findPlans(params, ctx);
      setRes({ plans: dedupePlans(r.plans), truncated: r.truncated });
      setBusy(false);
    }, 20);
  };

  const sorted = useMemo(() => (res ? sortPlans(res.plans, sort).slice(0, 40) : []), [res, sort]);
  const save = (pl: Plan) => {
    data.addTrip(tripTitle(pl.cities), pl.legs);
    ui.setPreviewLegs(null);
    ui.toast('Zapisano trasę');
  };

  return (
    <div className="section">
      <div className="section-head" onClick={() => setOpen(!open)}>
        <Icon name="sparkle" size={14} style={{ color: 'var(--accent)' }} />
        <span className="h">Automatyczny planer</span>
        <Icon name={open ? 'up' : 'down'} size={16} className="faint" />
      </div>
      {open && (
        <div className="card col" style={{ gap: 12 }}>
          <div className="small muted">Ułoży wszystkie możliwe trasy z lotów, które masz zapisane.</div>
          <Field label="Start z">
            <div className="col" style={{ gap: 5 }}>
              {p.startCodes.length > 0 && (
                <div className="row wrap" style={{ gap: 4 }}>
                  {p.startCodes.map(c => <span key={c} className="chip">{label(c)} <span className="x" onClick={() => setP({ ...p, startCodes: p.startCodes.filter(x => x !== c) })}>×</span></span>)}
                </div>
              )}
              <AirportInput value={null} placeholder={p.startCodes.length ? '+ kolejne lotnisko' : 'skądkolwiek'} size="sm" onChange={c => c && !p.startCodes.includes(c) && setP({ ...p, startCodes: [...p.startCodes, c] })} />
            </div>
          </Field>
          <div className="grid2">
            <Field label="Wylot od"><input type="date" className="input sm" value={p.startFrom} onChange={e => setP({ ...p, startFrom: e.target.value })} /></Field>
            <Field label="Wylot do"><input type="date" className="input sm" value={p.startTo} min={p.startFrom} onChange={e => setP({ ...p, startTo: e.target.value })} /></Field>
          </div>
          <div className="grid3">
            <Field label="Min. lotów"><input type="number" className="input sm" min={1} max={12} value={p.minLegs} onChange={e => setP({ ...p, minLegs: Number(e.target.value), maxLegs: Math.max(p.maxLegs, Number(e.target.value)) })} /></Field>
            <Field label="Maks. lotów"><input type="number" className="input sm" min={1} max={12} value={p.maxLegs} onChange={e => setP({ ...p, maxLegs: Number(e.target.value) })} /></Field>
            <Field label="Budżet"><input className="input sm" inputMode="decimal" placeholder="bez limitu" value={p.maxBudget ?? ''} onChange={e => setP({ ...p, maxBudget: e.target.value ? Number(e.target.value) : null })} /></Field>
          </div>
          <div className="grid2">
            <Field label="Koniec trasy">
              <select className="input sm" value={endMode} onChange={e => setEndMode(e.target.value as typeof endMode)}>
                <option value="any">gdziekolwiek</option>
                <option value="start">w mieście startu</option>
                <option value="country">w kraju startu</option>
                <option value="custom">wybrane lotnisko</option>
              </select>
            </Field>
            <Field label="Maks. dni"><input type="number" className="input sm" min={1} placeholder="bez limitu" value={p.maxDays ?? ''} onChange={e => setP({ ...p, maxDays: e.target.value ? Number(e.target.value) : null })} /></Field>
          </div>
          {endMode === 'custom' && <AirportInput size="sm" value={p.endCodes[0] ?? null} onChange={c => setP({ ...p, endCodes: c ? [c] : [] })} placeholder="Lotnisko końcowe" />}

          <Field label="Muszę być w">
            <div className="col" style={{ gap: 6 }}>
              {(p.mustStops ?? []).map((m, i) => (
                <span key={i} className="chip" style={{ alignSelf: 'flex-start' }}>
                  <Icon name="calendar" size={11} /> {label(m.code)} · {fmtRange(m.from, m.to)}
                  <span className="x" onClick={() => setP({ ...p, mustStops: p.mustStops!.filter((_, k) => k !== i) })}>×</span>
                </span>
              ))}
              <div className="row" style={{ gap: 5 }}>
                <div style={{ flex: 1.2 }}><AirportInput size="sm" value={must.code || null} placeholder="miasto" onChange={c => setMust({ ...must, code: c ?? '' })} /></div>
                <input type="date" className="input sm" style={{ flex: 1 }} value={must.from} onChange={e => setMust({ ...must, from: e.target.value, to: must.to && must.to >= e.target.value ? must.to : e.target.value })} />
                <input type="date" className="input sm" style={{ flex: 1 }} value={must.to} min={must.from} onChange={e => setMust({ ...must, to: e.target.value })} />
                <button className="btn sm" disabled={!must.code || !must.from} onClick={() => { setP({ ...p, mustStops: [...(p.mustStops ?? []), { ...must, to: must.to || must.from }] }); setMust({ code: '', from: '', to: '' }); }}><Icon name="plus" size={12} /></button>
              </div>
            </div>
          </Field>

          {countries.length > 0 && (
            <Field label="Musi odwiedzić kraje">
              <div className="row wrap" style={{ gap: 4 }}>
                {countries.map(c => (
                  <span key={c} className={`chip click ${p.mustCountries.includes(c) ? 'on' : ''}`}
                    onClick={() => setP({ ...p, mustCountries: p.mustCountries.includes(c) ? p.mustCountries.filter(x => x !== c) : [...p.mustCountries, c] })}>{flag(c)} {countryName(c)}</span>
                ))}
              </div>
            </Field>
          )}
          <label className="row small"><input type="checkbox" checked={p.noRepeat} onChange={e => setP({ ...p, noRepeat: e.target.checked })} /> Bez powtarzania miast</label>
          <StaySettings />
          <button className="btn primary" onClick={run} disabled={busy || !board.options.length}>{busy ? <Spinner /> : <Icon name="search" />} Znajdź trasy</button>

          {res && (
            <div className="col" style={{ gap: 8 }}>
              <div className="row between">
                <span className="small muted">{res.plans.length ? `${res.plans.length} tras${res.truncated ? ' (przerwano – zawęź kryteria)' : ''}` : 'Nic nie pasuje. Poluzuj kryteria: dłuższy pobyt, większy promień dojazdu, mniej lotów.'}</span>
                {res.plans.length > 0 && (
                  <select className="input sm" style={{ width: 'auto' }} value={sort} onChange={e => setSort(e.target.value as PlanSort)}>
                    <option value="price">najtańsze</option>
                    <option value="countries">najwięcej krajów</option>
                    <option value="days">najdłuższe</option>
                    <option value="perDay">najtańsze za dzień</option>
                  </select>
                )}
              </div>
              {sorted.map((pl, i) => (
                <div key={i} className={`plan ${sel === i ? 'on' : ''}`}
                  onMouseEnter={() => ui.setPreviewLegs(pl.legs)}
                  onMouseLeave={() => { if (sel === null) ui.setPreviewLegs(null); else ui.setPreviewLegs(sorted[sel]?.legs ?? null); }}
                  onClick={() => { setSel(i); ui.setPreviewLegs(pl.legs); ui.focus(pl.cities); }}>
                  <div className="chain">
                    {pl.cities.map((c, k) => (
                      <span key={k} className="row" style={{ gap: 3 }}>{k > 0 && <span className="sep">›</span>}<span>{label(c)}</span></span>
                    ))}
                  </div>
                  <div className="row between small">
                    <span className="muted">{fmtRange(pl.start, pl.end)} · {pl.days} dni · {pl.countries.length} {plural(pl.countries.length, ['kraj', 'kraje', 'krajów'])}</span>
                    <span className="price">{fmtPrice(pl.total)}{pl.unknown ? ' + ?' : ''}</span>
                  </div>
                  {sel === i && <button className="btn sm primary" onClick={e => { e.stopPropagation(); save(pl); }}><Icon name="check" size={13} /> Zapisz jako trasę</button>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

