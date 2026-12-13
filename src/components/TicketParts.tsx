// Szczegóły lotu z przesiadkami: kolejne odcinki, czasy przesiadek i przejazd przy zmianie lotniska.
import { label } from '../lib/airports';
import { addDays, diffDays, fmtWeekday } from '../lib/dates';
import { departAfter, fmtMinutes } from '../lib/itinerary';
import { useData, useUI } from '../lib/store';
import type { Option, OptionSegment } from '../lib/types';
import { TransitBox, type TransitValue } from './TransitBox';
import { Icon, MODE_ICON } from './ui';

const toMin = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);

/** Minuty między przylotem odcinka `a` a wylotem odcinka `b` (gdy znane są dni i godziny). */
export function waitMinutes(a: OptionSegment, b: OptionSegment): number | null {
  const x = toMin(a.arrTime), y = toMin(b.depTime);
  if (x == null || y == null || !a.arrDate || !b.depDate) return null;
  return diffDays(a.arrDate, b.depDate) * 1440 + y - x;
}

function duration(s: OptionSegment): string | null {
  const x = toMin(s.depTime), y = toMin(s.arrTime);
  if (x == null || y == null || !s.depDate || !s.arrDate) return null;
  const m = diffDays(s.depDate, s.arrDate) * 1440 + y - x;
  return m > 0 ? fmtMinutes(m) : null;
}

/** Odcinki biletu z przesiadkami – dla listy lotów i trasy. */
export function FlightSegments({ option }: { option: Option }) {
  const data = useData();
  const ui = useUI();
  const segs = option.segments ?? [];
  if (segs.length < 2) return null;

  const saveSeg = (i: number, v: TransitValue) => {
    const next = segs.map((x, k) => (k === i ? {
      ...x, mode: v.mode, depDate: v.date, arrDate: v.depTime && v.arrTime && v.arrTime < v.depTime ? addDays(v.date, 1) : v.date,
      depTime: v.depTime, arrTime: v.arrTime, price: v.price, carrier: v.carrier, links: v.links,
    } : x));
    data.updateOption(option.id, { segments: next });
    ui.toast(`Zapisano przejazd ${label(segs[i].from)} → ${label(segs[i].to)}`);
  };

  return (
    <div className="ticket" onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
      {segs.map((s, i) => {
        const prev = segs[i - 1];
        const prevFlight = [...segs.slice(0, i)].reverse().find(x => !x.transfer);
        const nextFlight = segs.slice(i + 1).find(x => !x.transfer);
        const wait = prev && !s.transfer && !prev.transfer ? waitMinutes(prev, s) : null;
        const dur = duration(s);
        return (
          <div key={i} className="ticket-step">
            {wait != null && (
              <div className={`ticket-wait tiny ${wait < (option.selfTransfer ? 120 : 45) ? 'warn' : 'muted'}`}>
                przesiadka {fmtMinutes(wait)} · {label(s.from)}{wait < (option.selfTransfer ? 120 : 45) ? ' · krótka!' : ''}
              </div>
            )}
            <div className={`ticket-part ${s.transfer ? 'transfer' : ''}`}>
              <div className="row small" style={{ gap: 6, flexWrap: 'wrap', rowGap: 2 }}>
                <Icon name={MODE_ICON[s.mode]} size={12} className="muted" />
                <b className="nowrap">{s.from} → {s.to}</b>
                {s.transfer
                  ? <span className="tag warn">zmiana lotniska</span>
                  : <span className="mono muted nowrap">{s.depDate ? fmtWeekday(s.depDate) : ''} {s.depTime ?? ''}{s.arrTime ? `–${s.arrTime}` : ''}{s.depDate && s.arrDate && s.arrDate !== s.depDate ? ` +${diffDays(s.depDate, s.arrDate)}` : ''}</span>}
                <div className="grow" />
                {!s.transfer && dur && <span className="tiny muted nowrap">{dur}</span>}
              </div>
              {!s.transfer && (s.carrier || s.flight) && (
                <div className="tiny muted">{label(s.from)} → {label(s.to)} · {[s.carrier, s.flight].filter(Boolean).join(' · ')}</div>
              )}
              {s.transfer && (
                <>
                  <div className="tiny muted">
                    {label(s.from)} → {label(s.to)}
                    {prevFlight && nextFlight ? ` · ${fmtMinutes(waitMinutes(prevFlight, nextFlight) ?? 0)} między lotami` : ''}
                    {nextFlight?.depTime ? ` · wylot z ${s.to} o ${nextFlight.depTime}` : ''}
                  </div>
                  <TransitBox
                    from={s.from} to={s.to} airport
                    {...(prevFlight?.arrDate ? departAfter(prevFlight.arrDate, prevFlight.arrTime) : { date: s.depDate ?? option.dateFrom })}
                    value={s.price != null || s.links?.length ? {
                      mode: s.mode, date: s.depDate ?? option.dateFrom, depTime: s.depTime, arrTime: s.arrTime,
                      price: s.price ?? null, currency: option.currency, carrier: s.carrier, links: s.links ?? [],
                    } : undefined}
                    onSave={v => saveSeg(i, v)}
                  />
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
