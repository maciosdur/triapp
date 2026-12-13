// Przejazd lądem (autobus, pociąg, transfer między lotniskami): szukanie w Google Maps i zapis z wklejonego linku.
import { useEffect, useState } from 'react';
import { AIRPORTS, label } from '../lib/airports';
import { money } from '../lib/currency';
import { fmtWeekday } from '../lib/dates';
import { parseLink } from '../lib/linkParser';
import { expandShortLink, isMapsDirLink, isMapsShortLink, mapsTransitUrl, parseMapsDir, shortPlace } from '../lib/mapsLink';
import { cityEnglish } from '../lib/searchLinks';
import { useData, useUI } from '../lib/store';
import type { Mode, Option } from '../lib/types';
import { Icon, MODE_ICON, MODE_LABEL } from './ui';

const GROUND: Mode[] = ['bus', 'train', 'ferry', 'car'];

function hostName(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (/goo\.gl|google\./.test(h)) return 'Google Maps';
    if (/flixbus/.test(h)) return 'FlixBus';
    return h.split('.')[0];
  } catch { return 'link'; }
}

/** Nazwa miejsca dla wyszukiwarek: lotnisko (przy zmianie lotniska) albo miasto. */
function placeName(code: string, airport: boolean): string {
  const a = AIRPORTS.get(code);
  if (!a) return code;
  return airport ? `${a.name} ${code}` : cityEnglish(code);
}

/** Zapisany przejazd: osobna opcja albo odcinek biletu. */
export interface TransitValue {
  mode: Mode;
  date: string;
  depTime?: string;
  arrTime?: string;
  price: number | null;
  currency: string;
  carrier?: string;
  links: string[];
}

export function TransitBox({ from, to, date, time, option, value, airport = false, onSaved, onSave }: {
  from: string;
  to: string;
  /** Dzień przejazdu (albo szacowany). */
  date: string;
  /** Najwcześniejsza godzina wyjazdu (np. przylot poprzedniego lotu). */
  time?: string;
  /** Istniejący przejazd do uzupełnienia. */
  option?: Option;
  /** Szukaj między lotniskami (a nie centrami miast). */
  airport?: boolean;
  onSaved?: (id: string, date: string) => void;
  /** Zapisany przejazd w bilecie (zamiast `option`). */
  value?: TransitValue;
  /** Własny zapis (np. odcinek biletu) – wtedy nic nie trafia do listy lotów. */
  onSave?: (v: TransitValue) => void;
}) {
  const data = useData();
  const ui = useUI();
  const currency = useData(s => s.settings.currency);
  const cur: TransitValue | undefined = value ?? (option ? {
    mode: option.mode, date: option.dateFrom, depTime: option.depTime, arrTime: option.arrTime, price: option.price,
    currency: option.currency, carrier: option.carrier, links: option.links,
  } : undefined);
  const saved = !!cur && (cur.links.length > 0 || cur.price != null);
  const [editing, setEditing] = useState(!saved);
  const [link, setLink] = useState(cur?.links[0] ?? '');
  const [day, setDay] = useState(saved ? cur!.date : date);
  const [dep, setDep] = useState(cur?.depTime ?? '');
  const [arr, setArr] = useState(cur?.arrTime ?? '');
  const [price, setPrice] = useState(cur?.price != null ? String(cur.price) : '');
  const [mode, setMode] = useState<Mode>(cur && cur.mode !== 'flight' ? cur.mode : 'bus');
  const [carrier, setCarrier] = useState(cur?.carrier ?? '');
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!saved) setDay(date); }, [date, saved]);

  const readLink = async (url: string) => {
    url = url.trim();
    if (!/^https?:\/\//.test(url)) return;
    let full = url;
    if (isMapsShortLink(url)) {
      setBusy(true);
      full = (await expandShortLink(url)) ?? url;
      setBusy(false);
    }
    if (isMapsDirLink(full)) {
      const r = parseMapsDir(full);
      if (!r) { setInfo('Nie udało się odczytać trasy z linku – uzupełnij godziny ręcznie.'); return; }
      const keepDay = (!!value || !!onSave) && !!r.date && r.date !== day;
      if (r.date && !keepDay) setDay(r.date);
      if (r.time && r.timeKind === 'dep') setDep(r.time);
      if (r.time && r.timeKind === 'arr') setArr(r.time);
      if (r.mode !== 'bus') setMode(r.mode);
      const off = [r.from.code && r.from.code !== from ? r.from : null, r.to.code && r.to.code !== to ? r.to : null].filter(Boolean);
      setInfo(`Google Maps: ${shortPlace(r.from.name)} → ${shortPlace(r.to.name)}${r.date ? ` · ${fmtWeekday(r.date)}` : ''}${r.time ? ` · ${r.timeKind === 'arr' ? 'przyjazd' : 'wyjazd'} ${r.time}` : ''}${off.length ? ' · inne miejsca niż ten odcinek – sprawdź' : ''}.${keepDay ? ` W linku jest inny dzień – zostawiam ${fmtWeekday(day)} z biletu.` : ''} Wpisz godziny i cenę wybranego połączenia.`);
      return;
    }
    const p = parseLink(full);
    if (p.dateFrom) setDay(p.dateFrom);
    if (p.mode !== 'flight') setMode(p.mode);
    if (p.carrier) setCarrier(p.carrier);
    if (p.price != null) setPrice(String(p.price));
    setInfo(`${p.source}${p.dateFrom ? ` · ${fmtWeekday(p.dateFrom)}` : ''} – wpisz godziny i cenę.`);
  };

  const save = () => {
    const n = price.trim() ? Number(price.replace(',', '.')) : null;
    const shift = dep && arr && arr < dep ? 1 : undefined;
    const fields = {
      mode, dateFrom: day, dateTo: day, depTime: dep || undefined, arrTime: arr || undefined, arrDayShift: shift,
      price: n != null && !Number.isNaN(n) ? n : null, currency: cur?.currency ?? currency,
      carrier: carrier.trim() || undefined,
      links: link.trim() ? [link.trim(), ...(cur?.links ?? []).filter(l => l !== link.trim())] : cur?.links ?? [],
    };
    if (onSave) {
      onSave({ mode, date: day, depTime: fields.depTime, arrTime: fields.arrTime, price: fields.price, currency: fields.currency, carrier: fields.carrier, links: fields.links });
    } else if (option) {
      data.updateOption(option.id, fields);
      onSaved?.(option.id, day);
    } else {
      const [id] = data.addOptions([{ from, to, ...fields }]);
      onSaved?.(id, day);
    }
    ui.toast(`Zapisano przejazd ${label(from)} → ${label(to)}`);
    setEditing(false);
  };

  const a = placeName(from, airport), b = placeName(to, airport);
  const search = (
    <div className="row wrap" style={{ gap: 5 }}>
      <a className="btn sm primary" href={mapsTransitUrl(a, b, day, time)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>
        <Icon name="search" size={12} /> Google Maps · {fmtWeekday(day)}{time ? ` od ${time}` : ''}
      </a>
      <a className="btn sm ghost" href={`https://www.flixbus.pl/?departureDate=${day.split('-').reverse().join('.')}`} target="_blank" rel="noreferrer">FlixBus</a>
      <a className="btn sm ghost" href={`https://www.rome2rio.com/map/${encodeURIComponent(airport ? AIRPORTS.get(from)?.name ?? from : cityEnglish(from))}/${encodeURIComponent(airport ? AIRPORTS.get(to)?.name ?? to : cityEnglish(to))}`} target="_blank" rel="noreferrer">Rome2rio</a>
    </div>
  );

  if (!editing && cur && saved) {
    return (
      <div className="transit saved" onClick={e => e.stopPropagation()}>
        <div className="row small" style={{ gap: 6 }}>
          <Icon name={MODE_ICON[cur.mode]} size={13} className="muted" />
          <b className="nowrap">{fmtWeekday(cur.date)}</b>
          {cur.depTime && <span className="mono muted nowrap">{cur.depTime}{cur.arrTime ? `–${cur.arrTime}` : ''}</span>}
          {cur.carrier && <span className="muted ellipsis">{cur.carrier}</span>}
          <div className="grow" />
          {cur.price != null && <b>{money(cur.price, cur.currency)}</b>}
        </div>
        <div className="row" style={{ gap: 5 }}>
          {cur.links.slice(0, 2).map(l => <a key={l} className="btn sm ghost" href={l} target="_blank" rel="noreferrer"><Icon name="ext" size={12} /> {hostName(l)}</a>)}
          <div className="grow" />
          <button className="btn sm ghost" onClick={() => setEditing(true)}><Icon name="edit" size={12} /> Zmień</button>
        </div>
      </div>
    );
  }

  return (
    <div className="transit" onClick={e => e.stopPropagation()}>
      {search}
      <div className="transit-form">
        <input
          className="input sm"
          placeholder="Wklej link z Google Maps albo FlixBus…"
          value={link}
          onChange={e => setLink(e.target.value)}
          onPaste={e => { const t = e.clipboardData.getData('text'); e.preventDefault(); setLink(t.trim()); readLink(t); }}
          onBlur={() => link && !info && readLink(link)}
        />
        {busy && <div className="tiny muted">Odczytuję link…</div>}
        {info && <div className="tiny muted">{info}</div>}
        <div className="transit-grid">
          <label>Środek<select className="input sm" value={mode} onChange={e => setMode(e.target.value as Mode)}>
            {GROUND.map(m => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </select></label>
          <label>Dzień<input type="date" className="input sm" value={day} onChange={e => e.target.value && setDay(e.target.value)} /></label>
          <label>Odjazd<input type="time" className="input sm" value={dep} onChange={e => setDep(e.target.value)} /></label>
          <label>Przyjazd<input type="time" className="input sm" value={arr} onChange={e => setArr(e.target.value)} /></label>
          <label>Przewoźnik<input className="input sm" value={carrier} onChange={e => setCarrier(e.target.value)} placeholder="np. Terravision" /></label>
          <label>Cena ({cur?.currency ?? currency})<input className="input sm" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="0" /></label>
        </div>
        <div className="row" style={{ gap: 5, justifyContent: 'flex-end' }}>
          {saved && <button className="btn sm ghost" onClick={() => setEditing(false)}>Anuluj</button>}
          <button className="btn sm primary" onClick={save}><Icon name="check" size={12} /> Zapisz przejazd</button>
        </div>
      </div>
    </div>
  );
}
