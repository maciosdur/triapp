import { useMemo, useState } from 'react';
import { FlightSegments } from './TicketParts';
import { AIRPORTS, label, normalize } from '../lib/airports';
import { money } from '../lib/currency';
import { ageDays, fmtRange, fmtWeekday, relativeAge, today } from '../lib/dates';
import { groupPairs, useDerived } from '../lib/derived';
import { demoOptions } from '../lib/demo';
import { fmtHours, groundHours } from '../lib/geo';
import { feasibleWindow, arrivalDate } from '../lib/planner';
import { searchLinks } from '../lib/searchLinks';
import { NO_GROUP, useBoard, useData, useUI } from '../lib/store';
import { DateFilter, GroupBar, GroupPicker } from './Groups';
import type { Option } from '../lib/types';
import { AirportLabel, Icon, MODE_ICON, Sparkline } from './ui';
import { StalePrices, WatchList } from './Checklists';

type Sort = 'date' | 'price' | 'route' | 'added';

export function FlightsPanel() {
  const { board, options, price, color, settings, trip, tripLegs } = useDerived();
  const ui = useUI();
  const data = useData();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('date');
  const [onlyStar, setOnlyStar] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const n = normalize(q);
    return options.filter(o => {
      if (onlyStar && !o.starred) return false;
      if (!n) return true;
      const A = AIRPORTS.get(o.from), B = AIRPORTS.get(o.to);
      const hay = normalize(`${o.from} ${o.to} ${A?.city} ${B?.city} ${A?.cityEn} ${B?.cityEn} ${o.carrier ?? ''} ${o.notes ?? ''}`);
      return n.split(' ').every(w => hay.includes(w));
    });
  }, [options, q, onlyStar]);

  const groups = useMemo(() => {
    let gs = groupPairs(filtered, price);
    if (ui.pair) gs = gs.filter(g => g.key === ui.pair);
    const cmp: Record<Sort, (a: typeof gs[0], b: typeof gs[0]) => number> = {
      date: (a, b) => a.minDate.localeCompare(b.minDate),
      price: (a, b) => (a.min ?? 1e9) - (b.min ?? 1e9),
      route: (a, b) => label(a.from).localeCompare(label(b.from), 'pl') || label(a.to).localeCompare(label(b.to), 'pl'),
      added: (a, b) => Math.max(...b.options.map(o => +new Date(o.createdAt))) - Math.max(...a.options.map(o => +new Date(o.createdAt))),
    };
    return gs.sort(cmp[sort]);
  }, [filtered, price, sort, ui.pair]);

  const del = (o: Option) => {
    data.deleteOptions([o.id]);
    ui.toast(`Usunięto ${label(o.from)} → ${label(o.to)}`, { label: 'Cofnij', run: () => data.undo() });
  };

  // czy opcja pasuje jako następny odcinek aktywnej trasy
  const byId = new Map(board.options.map(o => [o.id, o]));
  const lastLeg = tripLegs[tripLegs.length - 1];
  const lastOpt = lastLeg ? byId.get(lastLeg.optionId) : undefined;
  const fitsTrip = (o: Option) => {
    if (!trip) return null;
    if (tripLegs.some(l => l.optionId === o.id)) return 'in';
    if (!lastOpt || !lastLeg) return { lo: o.dateFrom };
    const w = feasibleWindow(lastOpt.to, arrivalDate(lastOpt, lastLeg.date), lastOpt.arrTime, o, { options: [], price, minStay: settings.minStay, maxStay: settings.maxStay, transferKm: settings.transferKm });
    return w;
  };

  const pairGroup = ui.pair ? groupPairs(board.options, price).find(g => g.key === ui.pair) : null;

  return (
    <div className="panel">
      {board.options.length === 0 ? (
        <>
          <div className="paste-box" onClick={() => ui.setBulkText('')} role="button">
            <div className="ico"><Icon name="paste" size={20} /></div>
            <div className="grow">
              <div className="bold" style={{ color: 'var(--text)' }}>Wklej linki do lotów</div>
              <div className="small">Skyscanner, Kiwi, Google Flights, Ryanair, Wizz… kilka naraz. Albo <kbd>Ctrl</kbd>+<kbd>V</kbd> w dowolnym miejscu.</div>
            </div>
          </div>
          <div className="steps">
            <div><span>1</span><span>Znajdź tani lot w wyszukiwarce i skopiuj link – trafi na mapę jako linia z ceną.</span></div>
            <div><span>2</span><span>Tę samą trasę możesz mieć w kilku terminach albo jako okres, w którym jest tanio.</span></div>
            <div><span>3</span><span>W zakładce <b>Trasy</b> klikasz miasta po kolei, a loty dopasowują się same.</span></div>
          </div>
          <div className="row">
            <button className="btn grow" onClick={() => ui.setEditing({})}><Icon name="plus" /> Dodaj ręcznie</button>
            <button className="btn ghost" onClick={() => { data.addOptions(demoOptions()); ui.toast('Dodano przykładowe loty'); }}><Icon name="sparkle" /> Przykład</button>
          </div>
          <WatchList />
        </>
      ) : (
        <>
          <div className="row">
            <button className="btn grow" onClick={() => ui.setBulkText('')} title="Albo Ctrl+V w dowolnym miejscu"><Icon name="paste" /> Wklej linki</button>
            <button className="btn" onClick={() => ui.setEditing({})} title="N"><Icon name="plus" /> Ręcznie</button>
          </div>
          <StalePrices />
          <WatchList />
          <div className="col" style={{ gap: 8 }}>
            <div className="row">
              <div className="ac grow">
                <input className="input" placeholder="Szukaj miasta, przewoźnika…" value={q} onChange={e => setQ(e.target.value)} />
              </div>
              <select className="input" style={{ width: 'auto' }} value={sort} onChange={e => setSort(e.target.value as Sort)} title="Sortowanie">
                <option value="date">wg daty</option>
                <option value="price">wg ceny</option>
                <option value="route">wg miasta</option>
                <option value="added">ostatnio dodane</option>
              </select>
              <button className={`btn icon ${onlyStar ? 'active' : ''}`} onClick={() => setOnlyStar(!onlyStar)} title="Tylko oznaczone gwiazdką"><Icon name={onlyStar ? 'star' : 'starO'} /></button>
            </div>
            <GroupBar />
            <DateFilter />
          </div>

          {pairGroup && (
            <div className="card accent col" style={{ gap: 8 }}>
              <div className="row between">
                <div className="route grow" style={{ flexWrap: 'wrap' }}><AirportLabel code={pairGroup.from} /><span className="arrow">→</span><AirportLabel code={pairGroup.to} /></div>
                <button className="btn sm ghost icon" title="Pokaż wszystkie trasy" onClick={() => ui.setPair(null)}><Icon name="close" size={14} /></button>
              </div>
              <div className="small muted">
                {Math.round(pairGroup.km)} km · {pairGroup.options.length} {pairGroup.options.length === 1 ? 'opcja' : 'opcje'} · najtaniej {money(pairGroup.min, settings.currency)}
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="tiny muted">Inne terminy:</span>
                {searchLinks(pairGroup.from, pairGroup.to, pairGroup.minDate, [...pairGroup.modes][0] as Option['mode']).map(l => (
                  <a key={l.name} className="chip click" href={l.url} target="_blank" rel="noreferrer">{l.name}</a>
                ))}
              </div>
              <button className="btn sm" onClick={() => ui.setEditing({ from: pairGroup.from, to: pairGroup.to, mode: [...pairGroup.modes][0] as Option['mode'] })}><Icon name="plus" size={14} /> Dodaj inny termin tej trasy</button>
            </div>
          )}

          <div className="col" style={{ gap: 10 }}>
            {groups.length === 0 && (
              <div className="empty small">
                {ui.group && ui.group !== NO_GROUP && !board.options.some(o => o.group === ui.group)
                  ? <>W tej grupie nie ma jeszcze lotów.<br />Wklej nowe loty – trafią tutaj – albo przenieś istniejące ikoną <Icon name="folder" size={12} /> przy locie.</>
                  : 'Nic nie pasuje do filtrów.'}
              </div>
            )}
            {groups.map(g => {
              const isCol = collapsed.has(g.key) && ui.pair !== g.key;
              return (
                <div key={g.key} className={`group ${ui.pair === g.key ? 'sel' : ''}`}>
                  <div className="group-head" onClick={() => { ui.setPair(ui.pair === g.key ? null : g.key); ui.focus([g.from, g.to]); }}>
                    <span className="dot" style={{ background: color(g.min) }} />
                    <div className="route grow">
                      <span className="ellipsis"><AirportLabel code={g.from} showCode={false} /></span>
                      <span className="arrow">→</span>
                      <span className="ellipsis"><AirportLabel code={g.to} showCode={false} /></span>
                    </div>
                    <span className="price" style={{ color: color(g.min) }}>{money(g.min, settings.currency)}</span>
                    {(board.groups?.length ?? 0) > 0 && <GroupPicker ids={g.options.map(o => o.id)} current={g.options.every(o => o.group === g.options[0].group) ? g.options[0].group : undefined} />}
                    <button className="btn sm ghost icon" title={isCol ? 'Rozwiń' : 'Zwiń'} onClick={e => {
                      e.stopPropagation();
                      const n = new Set(collapsed); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); setCollapsed(n);
                    }}><Icon name={isCol ? 'down' : 'up'} size={14} /></button>
                  </div>
                  {!isCol && g.options.map(o => (
                    <OptionRow key={o.id} o={o} col={color(price(o))} base={price(o)} fit={fitsTrip(o)} onDelete={() => del(o)} />
                  ))}
                  {isCol && <div className="tiny muted" style={{ padding: '0 11px 8px 28px' }}>{g.options.length} opcji · {fmtRange(g.minDate, g.maxDate)}</div>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function OptionRow({ o, col, base, fit, onDelete }: { o: Option; col: string; base: number | null; fit: null | 'in' | { lo: string } ; onDelete: () => void }) {
  const ui = useUI();
  const data = useData();
  const settings = useData(s => s.settings);
  const activeTripId = useData(s => s.activeTripId);
  const stale = ageDays(o.checkedAt) > settings.staleDays;
  const past = o.dateTo < today();
  const range = o.dateFrom !== o.dateTo;
  const [details, setDetails] = useState(false);
  const grp = useBoard().groups?.find(g => g.id === o.group);
  return (
    <div
      className={`opt ${ui.hoverOption === o.id ? 'hl' : ''}`}
      onMouseEnter={() => ui.setHoverOption(o.id)}
      onMouseLeave={() => ui.setHoverOption(null)}
      onDoubleClick={() => ui.setEditing(o)}
      style={{ opacity: past ? 0.5 : 1 }}
    >
      <div className="bar" style={{ background: col }} />
      <div className="opt-main">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', rowGap: 3 }}>
          <Icon name={MODE_ICON[o.mode]} size={13} className="muted" />
          <span className="bold nowrap">{range ? fmtRange(o.dateFrom, o.dateTo) : fmtWeekday(o.dateFrom)}</span>
          {range && <span className="tag info">okres</span>}
          {o.depTime && <span className="small muted mono nowrap">{o.depTime}{o.arrTime ? `–${o.arrTime}` : ''}{o.arrDayShift ? ` +${o.arrDayShift}` : ''}</span>}
          {o.stops != null && (o.stops === 0
            ? <span className="tag ok" title="Lot bezpośredni">bezp.</span>
            : <span className="tag warn" title={o.via?.length ? `Przesiadka: ${o.via.map(label).join(', ')}` : 'Lot z przesiadką'}>{o.stops} przes.{o.via?.length ? ` · ${o.via.join(', ')}` : ''}</span>)}
          {o.segments?.some(x => x.transfer) && <span className="tag warn" title="Trzeba samemu dojechać na drugie lotnisko">zmiana lotniska</span>}
          {o.starred && <Icon name="star" size={12} className="star" />}
          {grp && !ui.group && <span className="gtag" style={{ '--gc': grp.color } as React.CSSProperties}>{grp.name}</span>}
        </div>
        <div className="row small muted" style={{ gap: 6 }}>
          {o.carrier && <><span className="ellipsis">{o.carrier}</span><span className="faint">·</span></>}
          <span className={stale ? '' : 'faint'} style={stale ? { color: 'var(--warn)' } : {}} title={`Cena sprawdzona ${new Date(o.checkedAt).toLocaleString('pl-PL')}`}>
            {relativeAge(o.checkedAt)}
          </span>
          {o.priceHistory.length > 1 && <Sparkline values={o.priceHistory.map(p => p.price)} width={44} height={14} color={col} />}
          {past && <span className="tag err">minął</span>}
        </div>
        {(o.links.length > 0 || o.notes) && (
          <div className="opt-links ellipsis">
            {o.links.slice(0, 3).map((l, i) => {
              let host = 'link';
              try { host = new URL(l).hostname.replace(/^www\./, '').split('.')[0]; } catch { /* zostaw */ }
              return <a key={i} href={l} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>↗ {host}</a>;
            })}
            {o.notes && <span className="tiny muted" title={o.notes}>📝 {o.notes}</span>}
          </div>
        )}
        {o.segments && o.segments.length > 1 && (
          <button className={`btn sm ghost seg-toggle ${details ? 'on' : ''}`} onClick={e => { e.stopPropagation(); setDetails(!details); }}>
            <Icon name="route" size={12} /> {[o.segments[0].from, ...o.segments.map(x => x.to)].join(' → ')}
          </button>
        )}
        {fit && fit !== 'in' && activeTripId && (
          <button className="btn sm" style={{ alignSelf: 'flex-start', marginTop: 3, borderColor: 'var(--accent)', color: 'var(--accent)' }} onClick={() => {
            data.addLeg(activeTripId, { optionId: o.id, date: fit.lo });
            ui.toast(`Dodano do trasy: ${label(o.from)} → ${label(o.to)}`);
          }}><Icon name="plus" size={12} /> do trasy ({fmtRange(fit.lo, fit.lo)})</button>
        )}
        {fit === 'in' && <span className="tag ok" style={{ alignSelf: 'flex-start' }}>w trasie</span>}
      </div>
      <div className="col" style={{ alignItems: 'flex-end', gap: 3 }}>
        <span className="price" style={{ color: col, fontSize: 15 }}>{o.price == null ? '—' : money(base, settings.currency)}</span>
        {o.price != null && o.currency !== settings.currency && <span className="tiny muted">{money(o.price, o.currency)}</span>}
        <div className="opt-actions">
          <GroupPicker ids={[o.id]} current={o.group} />
          <button className="btn sm ghost icon" title={o.starred ? 'Usuń gwiazdkę' : 'Oznacz gwiazdką'} onClick={() => data.updateOption(o.id, { starred: !o.starred })}><Icon name={o.starred ? 'star' : 'starO'} size={13} className={o.starred ? 'star' : ''} /></button>
          <button className="btn sm ghost icon" title="Inny termin (kopia)" onClick={() => { const id = data.duplicateOption(o.id); const c = id && useData.getState().board().options.find(x => x.id === id); if (c) ui.setEditing(c); }}><Icon name="copy" size={13} /></button>
          <button className="btn sm ghost icon" title="Edytuj" onClick={() => ui.setEditing(o)}><Icon name="edit" size={13} /></button>
          <button className="btn sm ghost icon danger" title="Usuń" onClick={onDelete}><Icon name="trash" size={13} /></button>
        </div>
      </div>
      {details && o.segments && <div className="opt-details"><FlightSegments option={o} /></div>}
    </div>
  );
}

export function transferText(km: number) {
  return `${Math.round(km)} km · ok. ${fmtHours(groundHours(km))}`;
}
