import { useEffect, useMemo, useRef, useState } from 'react';
import { label } from '../lib/airports';
import { money } from '../lib/currency';
import { addDays, diffDays, eachDay, fmtRange, maxDate, minDate, toDate, today } from '../lib/dates';
import { useDerived } from '../lib/derived';
import { arrivalDate } from '../lib/planner';
import { useData, useUI } from '../lib/store';
import type { Option } from '../lib/types';
import { AirportLabel, Icon, Seg } from './ui';

const LABEL_W = 178;
const ROW_H = 34;

export function Timeline() {
  const { board, options: visible, pairs, color, price, trip, res, tripLegs: legs, candidates, settings, fmtPrice } = useDerived();
  const ui = useUI();
  const data = useData();
  const [dayW, setDayW] = useState<'22' | '34' | '50'>('34');
  const DW = Number(dayW);
  const [height, setHeight] = useState(290);
  const scrollRef = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(board.options.map(o => [o.id, o])), [board.options]);

  const tripLegs = useMemo(() => legs.map(l => ({ leg: l, o: byId.get(l.optionId) })).filter(x => x.o) as { leg: { optionId: string; date: string }; o: Option }[], [legs, byId]);
  const candMap = useMemo(() => new Map(candidates.map(c => [c.option.id, c])), [candidates]);
  // tryb budowania trasy tylko na zakładce Trasy – na innych oś czasu służy do przeglądania
  const tripMode = !!trip && ui.tab === 'trips';
  const building = tripMode && tripLegs.length > 0;

  const [start, end] = useMemo(() => {
    let a = today(), b = addDays(today(), 30);
    if (board.options.length) {
      a = board.options.reduce((m, o) => minDate(m, o.dateFrom), board.options[0].dateFrom);
      b = board.options.reduce((m, o) => maxDate(m, o.dateTo), board.options[0].dateTo);
    }
    for (const t of tripLegs) { a = minDate(a, t.leg.date); b = maxDate(b, t.leg.date); }
    a = addDays(a, -2); b = addDays(b, 4);
    if (diffDays(a, b) < 28) b = addDays(a, 28);
    return [a, b];
  }, [board.options, tripLegs]);
  const days = useMemo(() => eachDay(start, end), [start, end]);
  const x = (iso: string) => diffDays(start, iso) * DW;

  const rows = useMemo(() => [...pairs].sort((a, b) => a.minDate.localeCompare(b.minDate) || a.from.localeCompare(b.from)), [pairs]);

  // przewiń do pierwszego lotu
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !scrollRef.current || !board.options.length) return;
    scrolled.current = true;
    const first = board.options.reduce((m, o) => minDate(m, o.dateFrom), board.options[0].dateFrom);
    scrollRef.current.scrollLeft = Math.max(0, x(maxDate(first, today())) - DW * 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.options.length]);

  // w trybie trasy przewiń do ostatniego odcinka, żeby było widać okno na kolejny lot
  const lastLegDate = tripMode ? tripLegs[tripLegs.length - 1]?.leg.date : undefined;
  useEffect(() => {
    if (!lastLegDate || !scrollRef.current) return;
    scrollRef.current.scrollTo({ left: Math.max(0, x(lastLegDate) - DW * 4), behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastLegDate, tripMode, ui.timelineOpen]);

  const lastArr = building ? (() => { const t = tripLegs[tripLegs.length - 1]; return { code: t.o.to, date: arrivalDate(t.o, t.leg.date) }; })() : null;

  const onOptClick = (o: Option, e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const span = diffDays(o.dateFrom, o.dateTo);
    const clickedDay = addDays(o.dateFrom, Math.max(0, Math.min(span, Math.floor((e.clientX - rect.left) / DW))));
    if (trip && tripMode) {
      if (legs.some(l => l.optionId === o.id)) { ui.setPair(`${o.from}>${o.to}`); return; }
      if (!legs.length) {
        data.addLeg(trip.id, { optionId: o.id, date: clickedDay });
        ui.toast(`Start trasy: ${label(o.from)} → ${label(o.to)}, ${fmtRange(clickedDay, clickedDay)}`);
        return;
      }
      const c = candMap.get(o.id);
      if (c) {
        const day = clickedDay >= c.lo && clickedDay <= c.hi ? clickedDay : c.lo;
        data.addLeg(trip.id, { optionId: o.id, date: day });
        ui.toast(`Dodano: ${label(o.from)} → ${label(o.to)}, ${fmtRange(day, day)}`, { label: 'Cofnij', run: () => data.undo() });
        return;
      }
      ui.toast(`Ten lot nie pasuje do trasy (pobyt ${settings.minStay}–${settings.maxStay} dni, dojazd do ${settings.transferKm} km).`);
    }
    ui.setPair(`${o.from}>${o.to}`);
    ui.setTab('flights');
  };

  // ——— Przeciąganie wybranego dnia odcinka ———
  type Drag = { stop: number; orig: string; date: string; option: Option | null; x: number; y: number; nights: string };
  const [drag, setDrag] = useState<Drag | null>(null);
  const startDrag = (e: React.MouseEvent, leg: { optionId: string; date: string }) => {
    if (!trip || !res) return;
    const seg = res.segs.find(sg => sg.option?.id === leg.optionId);
    if (!seg) return;
    e.preventDefault(); e.stopPropagation();
    const prevSeg = res.segs[res.segs.indexOf(seg) - 1];
    const nextSeg = res.segs[res.segs.indexOf(seg) + 1];
    const x0 = e.clientX;
    const cur = byId.get(leg.optionId)!;
    const compute = (date: string): Drag => {
      const fits = (o: Option) => o.dateFrom <= date && o.dateTo >= date;
      const option = fits(cur) ? cur : seg.all.filter(fits).sort((a, b) => (price(a) ?? 1e9) - (price(b) ?? 1e9))[0] ?? null;
      const parts: string[] = [];
      if (prevSeg?.arrive) { const n = diffDays(prevSeg.arrive, date); parts.push(`${n < 0 ? 'konflikt' : `${n} n.`} w ${label(seg.from)}`); }
      if (nextSeg?.date && option) { const n = diffDays(arrivalDate(option, date), nextSeg.date); parts.push(`${n < 0 ? 'konflikt' : `${n} n.`} w ${label(seg.to)}`); }
      return { stop: seg.stop, orig: leg.date, date, option, x: 0, y: 0, nights: parts.join(' · ') };
    };
    let last: Drag = { ...compute(leg.date), x: e.clientX, y: e.clientY };
    setDrag(last);
    const move = (ev: MouseEvent) => {
      const d = Math.round((ev.clientX - x0) / DW);
      last = { ...compute(addDays(leg.date, d)), x: ev.clientX, y: ev.clientY };
      setDrag(last);
    };
    const up = () => {
      window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
      setDrag(null);
      if (last.date === last.orig) return;
      if (!last.option) { ui.toast(`Brak zapisanego lotu ${label(seg.from)} → ${label(seg.to)} w dniu ${fmtRange(last.date, last.date)}`); return; }
      data.pinSeg(trip.id, last.stop, last.option.id, last.date);
      ui.toast(`${label(seg.from)} → ${label(seg.to)}: ${fmtRange(last.date, last.date)}${last.option.id !== leg.optionId ? ' (inny lot)' : ''}`, { label: 'Cofnij', run: () => data.undo() });
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const startResize = (e: React.MouseEvent) => {
    const y0 = e.clientY, h0 = height;
    const move = (ev: MouseEvent) => setHeight(Math.max(120, Math.min(window.innerHeight - 200, h0 - (ev.clientY - y0))));
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const width = days.length * DW;
  const todayX = x(today());

  return (
    <div className={`timeline ${ui.timelineOpen ? 'open' : ''}`} style={{ ['--tl-h' as string]: `${height}px` }}>
      {ui.timelineOpen && <div className="tl-resize" onMouseDown={startResize} title="Przeciągnij, aby zmienić wysokość" />}
      <div className="tl-head">
        <Icon name="timeline" className="muted" />
        <b>Oś czasu</b>
        <span className="small muted hide-sm">
          {building
            ? <>Przeciągaj ramki, by zmienić dzień · klik w <span style={{ color: 'var(--accent)' }}>podświetlony</span> lot dodaje go do trasy</>
            : tripMode ? <>Kliknij lot, by zacząć od niego trasę</> : <>{visible.length} {visible.length === 1 ? 'lot' : 'lotów'}{visible.length < board.options.length ? ` z ${board.options.length} (filtr)` : ''}</>}
        </span>
        <div className="grow" />
        {ui.timelineOpen && <>
          <Seg value={dayW} onChange={setDayW} options={[{ value: '22', label: 'S' }, { value: '34', label: 'M' }, { value: '50', label: 'L' }]} />
          <button className="btn sm" onClick={() => { if (scrollRef.current) scrollRef.current.scrollLeft = Math.max(0, todayX - DW * 3); }}>dziś</button>
        </>}
        <button className="btn sm ghost icon" onClick={() => ui.setTimelineOpen(!ui.timelineOpen)} title={ui.timelineOpen ? 'Zwiń' : 'Rozwiń'}><Icon name={ui.timelineOpen ? 'down' : 'up'} /></button>
      </div>
      {drag && (
        <div className="tl-tip float" style={{ left: drag.x, top: drag.y }}>
          <b>{fmtRange(drag.date, drag.date)}</b>{' '}
          {drag.option ? <span>· {fmtPrice(price(drag.option))}{drag.option.carrier ? ` · ${drag.option.carrier}` : ''}{drag.option.id !== res?.segs.find(sg => sg.stop === drag.stop)?.option?.id ? ' · inny lot' : ''}</span> : <span style={{ color: 'var(--err)' }}>· brak lotu tego dnia</span>}
          {drag.nights && <div className="tiny muted">{drag.nights}</div>}
        </div>
      )}
      {ui.timelineOpen && (
        <div className="tl-scroll" ref={scrollRef}>
          {rows.length === 0 ? <div className="empty small">Tu pojawią się Twoje loty na osi czasu.</div> : (
            <div className="tl-grid" style={{ width: LABEL_W + width }}>
              <div className="tl-header">
                <div className="tl-corner" style={{ width: LABEL_W }}>trasa</div>
                {days.map(d => {
                  const dt = toDate(d);
                  const we = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
                  const first = dt.getUTCDate() === 1 || dt.getUTCDate() === 15 || d === start;
                  return (
                    <div key={d} className={`tl-day ${we ? 'we' : ''} ${d === today() ? 'today' : ''}`} style={{ width: DW, paddingTop: 14 }}>
                      {first && <span className="m">{dt.toLocaleDateString('pl-PL', { month: 'short' })}</span>}
                      {DW >= 30 || dt.getUTCDate() % 2 === 1 ? dt.getUTCDate() : ''}
                    </div>
                  );
                })}
              </div>
              <div style={{ position: 'relative' }}>
                {/* tło: weekendy, dziś, okno następnego lotu, pobyty */}
                <div style={{ position: 'absolute', left: LABEL_W, top: 0, bottom: 0, width, pointerEvents: 'none' }}>
                  {days.map(d => { const w = toDate(d).getUTCDay(); return (w === 0 || w === 6) ? <div key={d} className="tl-col-we" style={{ left: x(d), width: DW }} /> : null; })}
                  {todayX >= 0 && todayX <= width && <div className="tl-today" style={{ left: todayX }} />}
                  {tripLegs.map((t, i) => {
                    const next = tripLegs[i + 1];
                    if (!next) return null;
                    const a = arrivalDate(t.o, t.leg.date);
                    return <div key={i} className="tl-stay" style={{ left: x(a) + DW / 2, width: Math.max(2, x(next.leg.date) - x(a)), background: trip!.color }} />;
                  })}
                  {tripMode && trip!.stops.filter(st => st.mustFrom).map((st, i) => (
                    <div key={'m' + i} className="tl-must" style={{ left: x(st.mustFrom!), width: (diffDays(st.mustFrom!, st.mustTo ?? st.mustFrom!) + 1) * DW }} title={`Muszę być w ${label(st.code)}`} />
                  ))}
                  {lastArr && (
                    <div className="tl-window" style={{ left: x(addDays(lastArr.date, settings.minStay)), width: (settings.maxStay - settings.minStay + 1) * DW }} />
                  )}
                </div>
                {rows.map(g => {
                  const sel = ui.pair === g.key;
                  return (
                    <div key={g.key} className="tl-row" style={{ height: ROW_H }}>
                      <div className={`tl-rowlabel ${sel ? 'sel' : ''}`} style={{ width: LABEL_W, flex: `0 0 ${LABEL_W}px` }}
                        onClick={() => { ui.setPair(sel ? null : g.key); ui.focus([g.from, g.to]); }} title={`${label(g.from)} → ${label(g.to)}`}>
                        <span className="ellipsis"><AirportLabel code={g.from} showCode={false} showFlag={false} /></span>
                        <span className="faint">→</span>
                        <span className="ellipsis"><AirportLabel code={g.to} showCode={false} showFlag={false} /></span>
                      </div>
                      <div className="tl-cells" style={{ width, height: ROW_H }}>
                        {g.options.map(o => {
                          const inTrip = tripMode && legs.find(l => l.optionId === o.id);
                          const cand = candMap.get(o.id);
                          const cls = ['tl-opt', o.dateFrom !== o.dateTo ? 'range' : '', o.mode !== 'flight' ? 'bus' : '',
                            ui.hoverOption === o.id ? 'hl' : '',
                            building ? (inTrip ? 'intrip' : cand ? 'cand' : 'dim') : '',
                          ].join(' ');
                          const w = (diffDays(o.dateFrom, o.dateTo) + 1) * DW - 4;
                          const p = price(o);
                          return (
                            <div key={o.id} className={cls}
                              style={{ left: x(o.dateFrom) + 2, width: w, background: color(p), ['--trip' as string]: trip?.color }}
                              title={`${label(o.from)} → ${label(o.to)}\n${fmtRange(o.dateFrom, o.dateTo)}${o.depTime ? ` · ${o.depTime}${o.arrTime ? `–${o.arrTime}` : ''}` : ''}${o.stops ? ` · ${o.stops} przes.${o.via?.length ? ` (${o.via.join(', ')})` : ''}` : o.stops === 0 ? ' · bezpośredni' : ''}\n${money(p, settings.currency)}${o.carrier ? ` · ${o.carrier}` : ''}${cand ? `\nPasuje: ${fmtRange(cand.lo, cand.hi)}` : ''}`}
                              onClick={e => onOptClick(o, e)}
                              onDoubleClick={() => ui.setEditing(o)}
                              onMouseEnter={() => ui.setHoverOption(o.id)}
                              onMouseLeave={() => ui.setHoverOption(null)}
                            >
                              {w >= 30 ? money(p, settings.currency).replace(' zł', w < 56 ? '' : ' zł') : ''}
                            </div>
                          );
                        })}
                        {tripMode && tripLegs.filter(t => `${t.o.from}>${t.o.to}` === g.key).map(t => {
                          const dr = drag && drag.orig === t.leg.date && drag.stop === res?.segs.find(sg => sg.option?.id === t.leg.optionId)?.stop ? drag : null;
                          return (
                            <div key={t.leg.optionId} className={`tl-chosen ${dr ? 'dragging' : ''} ${dr && !dr.option ? 'bad' : ''}`}
                              style={{ left: x(dr ? dr.date : t.leg.date), width: DW, borderColor: dr && !dr.option ? 'var(--err)' : trip!.color }}
                              title={`${fmtRange(t.leg.date, t.leg.date)} – przeciągnij, aby zmienić dzień`}
                              onMouseDown={e => startDrag(e, t.leg)} />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
