import { useEffect, useMemo, useState } from 'react';
import { AIRPORTS, label } from '../lib/airports';
import { CURRENCIES, money } from '../lib/currency';
import { addDays, fmtRange, isValidISO, today } from '../lib/dates';
import { enrichDrafts, parseBulk, parseLink, parsePrice, type ParsedDraft } from '../lib/linkParser';
import { searchLinks } from '../lib/searchLinks';
import { NO_GROUP, useData, useUI } from '../lib/store';
import { GroupSelect } from './Groups';
import type { Mode, Option } from '../lib/types';
import { AirportInput, Field, Icon, MODE_ICON, MODE_LABEL, Modal, Seg } from './ui';

const MODES: Mode[] = ['flight', 'bus', 'train', 'ferry', 'car'];

type Draft = Omit<Option, 'id' | 'createdAt' | 'checkedAt' | 'priceHistory'> & { id?: string };

function blank(cur: string, p: Partial<Option>): Draft {
  return {
    from: '', to: '', mode: 'flight', dateFrom: '', dateTo: '', price: null, currency: cur, links: [],
    ...p,
  } as Draft;
}

/** Edycja pojedynczego lotu (nowego lub istniejącego). */
export function OptionEditor() {
  const editing = useUI(s => s.editing);
  const setEditing = useUI(s => s.setEditing);
  const toast = useUI(s => s.toast);
  const settings = useData(s => s.settings);
  const data = useData();
  const [d, setD] = useState<Draft>(() => blank(settings.currency, editing ?? {}));
  const [isRange, setIsRange] = useState(false);
  const [newLink, setNewLink] = useState('');
  const [priceText, setPriceText] = useState('');

  useEffect(() => {
    if (!editing) return;
    const g = useUI.getState().group;
    const b = blank(settings.currency, editing.id || editing.group !== undefined || !g || g === NO_GROUP ? editing : { ...editing, group: g });
    setD(b);
    setIsRange(!!b.dateFrom && b.dateTo !== b.dateFrom);
    setPriceText(b.price != null ? String(b.price) : '');
    setNewLink('');
  }, [editing, settings.currency]);

  if (!editing) return null;
  const isNew = !editing.id;
  const set = (p: Partial<Draft>) => setD(x => ({ ...x, ...p }));

  const applyLink = (url: string) => {
    const p = parseLink(url.trim());
    set({
      links: [...d.links, url.trim()],
      from: d.from || p.from || '',
      to: d.to || p.to || '',
      dateFrom: d.dateFrom || p.dateFrom || '',
      dateTo: d.dateTo || p.dateTo || p.dateFrom || '',
      carrier: d.carrier || p.carrier,
      mode: d.from ? d.mode : p.mode,
    });
    if (p.dateFrom && p.dateTo && p.dateTo !== p.dateFrom) setIsRange(true);
    if (p.skyItinerary) enrichDrafts([p]).then(([e]) => {
      if (e.depTime) setD(x => ({ ...x, depTime: x.depTime || e.depTime, arrTime: x.arrTime || e.arrTime, arrDayShift: x.arrDayShift || e.arrDayShift, stops: e.stops, notes: x.notes || e.notes }));
    });
    if (!priceText.trim() && p.price != null) {
      setPriceText(String(p.returnDate ? Math.round(p.price / 2) : p.price));
      if (p.currency) setD(x => ({ ...x, currency: p.currency! }));
    }
    setNewLink('');
  };

  const valid = !!AIRPORTS.get(d.from) && !!AIRPORTS.get(d.to) && isValidISO(d.dateFrom) && (!isRange || isValidISO(d.dateTo));
  const save = () => {
    if (!valid) return;
    let links = d.links;
    if (newLink.trim()) links = [...links, newLink.trim()];
    const pp = priceText.trim() ? parsePrice(priceText + (/[a-zł€$£]/i.test(priceText) ? '' : ' ' + d.currency)) : null;
    const out: Draft = {
      ...d, links, price: pp ? pp.price : null, currency: pp?.currency ?? d.currency,
      dateTo: isRange ? (d.dateTo >= d.dateFrom ? d.dateTo : d.dateFrom) : d.dateFrom,
      arrDayShift: d.arrDayShift || undefined,
    };
    if (isNew) {
      const { id: _id, ...rest } = out;
      data.addOptions([rest]);
      toast(`Dodano ${label(out.from)} → ${label(out.to)}`);
    } else {
      data.updateOption(editing.id!, out);
      toast('Zapisano zmiany');
    }
    setEditing(null);
  };

  const sl = AIRPORTS.get(d.from) && AIRPORTS.get(d.to) && isValidISO(d.dateFrom) ? searchLinks(d.from, d.to, d.dateFrom, d.mode) : [];
  const existing = !isNew ? data.board().options.find(o => o.id === editing.id) : null;

  return (
    <Modal
      title={isNew ? 'Nowy lot / przejazd' : `${label(d.from)} → ${label(d.to)}`}
      onClose={() => setEditing(null)}
      footer={<>
        {!isNew && <button className="btn danger ghost" onClick={() => { data.deleteOptions([editing.id!]); setEditing(null); toast('Usunięto', { label: 'Cofnij', run: () => data.undo() }); }}><Icon name="trash" /> Usuń</button>}
        <div className="grow" />
        <GroupSelect value={d.group} onChange={group => set({ group })} />
        <button className="btn" onClick={() => setEditing(null)}>Anuluj</button>
        <button className="btn primary" disabled={!valid} onClick={save}><Icon name="check" /> {isNew ? 'Dodaj' : 'Zapisz'}</button>
      </>}
    >
      <form onSubmit={e => { e.preventDefault(); save(); }} className="col" style={{ gap: 14 }}>
        <Field label="Link (wklej – reszta uzupełni się sama)">
          <div className="row">
            <input className="input grow" placeholder="https://www.skyscanner.pl/transport/loty/waw/otp/…" value={newLink}
              onChange={e => setNewLink(e.target.value)}
              onPaste={e => { const t = e.clipboardData.getData('text'); if (/^https?:\/\//.test(t.trim())) { e.preventDefault(); applyLink(t); } }} />
            <button type="button" className="btn" disabled={!newLink.trim()} onClick={() => applyLink(newLink)}><Icon name="plus" /></button>
          </div>
          {d.links.length > 0 && (
            <div className="col" style={{ gap: 4, marginTop: 4 }}>
              {d.links.map((l, i) => (
                <div key={i} className="row small">
                  <Icon name="link" size={13} className="muted" />
                  <a className="ellipsis grow" href={l} target="_blank" rel="noreferrer">{l}</a>
                  <button type="button" className="btn sm ghost icon" onClick={() => set({ links: d.links.filter((_, j) => j !== i) })}><Icon name="close" size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </Field>

        <div className="row wrap">
          <Seg value={d.mode} onChange={m => set({ mode: m })} options={MODES.map(m => ({ value: m, label: <><Icon name={MODE_ICON[m]} size={13} />{MODE_LABEL[m]}</> }))} />
        </div>

        <div className="grid2">
          <Field label="Skąd"><AirportInput value={d.from || null} onChange={c => set({ from: c ?? '' })} autoFocus={isNew && !editing.from} /></Field>
          <Field label="Dokąd"><AirportInput value={d.to || null} onChange={c => set({ to: c ?? '' })} /></Field>
        </div>

        <div className="col" style={{ gap: 6 }}>
          <div className="row between">
            <span className="field"><span>Termin</span></span>
            <Seg value={isRange ? 'r' : 'd'} onChange={v => { setIsRange(v === 'r'); if (v === 'r' && d.dateFrom && (!d.dateTo || d.dateTo === d.dateFrom)) set({ dateTo: addDays(d.dateFrom, 6) }); }}
              options={[{ value: 'd', label: 'Konkretny dzień' }, { value: 'r', label: 'Okres (tanio w dowolny dzień)' }]} />
          </div>
          <div className="grid2">
            <input type="date" className="input" value={d.dateFrom} min={addDays(today(), -1)} onChange={e => set({ dateFrom: e.target.value, dateTo: !isRange || e.target.value > d.dateTo ? e.target.value : d.dateTo })} />
            {isRange
              ? <input type="date" className="input" value={d.dateTo} min={d.dateFrom} onChange={e => set({ dateTo: e.target.value })} />
              : <div className="small muted" style={{ alignSelf: 'center' }}>{isValidISO(d.dateFrom) ? new Date(d.dateFrom).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }) : ''}</div>}
          </div>
        </div>

        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr' }}>
          <Field label="Wylot"><input type="time" className="input" value={d.depTime ?? ''} onChange={e => set({ depTime: e.target.value || undefined })} /></Field>
          <Field label="Przylot"><input type="time" className="input" value={d.arrTime ?? ''} onChange={e => set({ arrTime: e.target.value || undefined })} /></Field>
          <Field label="Przesiadki">
            <select className="input" value={d.stops ?? ''} onChange={e => set({ stops: e.target.value === '' ? undefined : Number(e.target.value), via: e.target.value === '0' ? undefined : d.via })}>
              <option value="">nie wiem</option><option value={0}>bezpośredni</option><option value={1}>1</option><option value={2}>2</option><option value={3}>3+</option>
            </select>
          </Field>
          <Field label="Dzień przylotu">
            <select className="input" value={d.arrDayShift ?? 0} onChange={e => set({ arrDayShift: Number(e.target.value) })}>
              <option value={0}>ten sam</option><option value={1}>następny (+1)</option><option value={2}>+2 dni</option>
            </select>
          </Field>
        </div>

        <div className="grid3">
          <Field label="Cena">
            <input className="input" inputMode="decimal" placeholder="np. 89" value={priceText} onChange={e => setPriceText(e.target.value)} />
          </Field>
          <Field label="Waluta">
            <select className="input" value={d.currency} onChange={e => set({ currency: e.target.value })}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Bagaż (dopłata)">
            <input className="input" inputMode="decimal" placeholder="0" value={d.baggage ?? ''} onChange={e => set({ baggage: e.target.value ? Number(e.target.value.replace(',', '.')) || undefined : undefined })} />
          </Field>
        </div>

        <div className="grid2">
          <Field label="Przewoźnik"><input className="input" placeholder="Ryanair, Wizz Air, FlixBus…" value={d.carrier ?? ''} onChange={e => set({ carrier: e.target.value || undefined })} /></Field>
          <Field label="Notatka"><input className="input" placeholder="np. tylko z plecakiem" value={d.notes ?? ''} onChange={e => set({ notes: e.target.value || undefined })} /></Field>
        </div>
        <label className="row small"><input type="checkbox" checked={!!d.starred} onChange={e => set({ starred: e.target.checked })} /> Oznacz gwiazdką (ulubiony)</label>

        {sl.length > 0 && (
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="tiny muted">Sprawdź aktualną cenę:</span>
            {sl.map(l => <a key={l.name} className="chip click" href={l.url} target="_blank" rel="noreferrer">{l.name} ↗</a>)}
          </div>
        )}
        {existing && existing.priceHistory.length > 1 && (
          <div className="small muted">Historia ceny: {existing.priceHistory.map(p => `${money(p.price, existing.currency)} (${new Date(p.at).toLocaleDateString('pl-PL')})`).join(' → ')}</div>
        )}
        {!isNew && <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { data.updateOption(editing.id!, { checkedAt: new Date().toISOString() }); toast('Oznaczono cenę jako aktualną'); }}><Icon name="refresh" size={13} /> Cena nadal aktualna</button>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

// ——— Wklejanie wielu linków ———

interface Row extends ParsedDraft { key: string; include: boolean }

export function BulkAdd() {
  const text = useUI(s => s.bulkText);
  const setText = useUI(s => s.setBulkText);
  const toast = useUI(s => s.toast);
  const focus = useUI(s => s.focus);
  const settings = useData(s => s.settings);
  const addOptions = useData(s => s.addOptions);
  const [rows, setRows] = useState<Row[]>([]);
  const [edited, setEdited] = useState(false);
  const uiGroup = useUI(s => s.group);
  const [group, setGroup] = useState<string | undefined>();
  const open = text !== null;
  // nowe loty trafiają domyślnie do grupy, którą właśnie oglądasz
  useEffect(() => { if (open) setGroup(uiGroup && uiGroup !== NO_GROUP ? uiGroup : undefined); }, [open]);

  const parsed = useMemo(() => (text ? parseBulk(text) : []), [text]);
  useEffect(() => {
    if (edited) return;
    const toRows = (ps: ParsedDraft[]) => ps.map((p, i) => ({ ...p, key: `${i}-${p.raw}`, include: true }));
    setRows(toRows(parsed));
    // linki Skyscannera do wybranego lotu: dociągnij godziny i przesiadki z zakodowanego planu
    let alive = true;
    if (parsed.some(p => p.skyItinerary || p.shortLink)) enrichDrafts(parsed).then(en => { if (alive) setRows(toRows(en)); });
    return () => { alive = false; };
  }, [parsed, edited]);

  if (text === null) return null;
  const upd = (k: string, p: Partial<Row>) => { setEdited(true); setRows(rs => rs.map(r => (r.key === k ? { ...r, ...p } : r))); };
  const ok = (r: Row) => !!r.from && !!r.to && isValidISO(r.dateFrom) && r.from !== r.to;
  const ready = rows.filter(r => r.include && ok(r));

  const add = () => {
    addOptions(ready.map(r => ({
      from: r.from!, to: r.to!, mode: r.mode, dateFrom: r.dateFrom!, dateTo: r.dateTo && r.dateTo >= r.dateFrom! ? r.dateTo : r.dateFrom!,
      price: r.price, currency: r.currency ?? settings.currency, carrier: r.carrier, links: r.link ? [r.link] : [],
      notes: r.notes, depTime: r.depTime, arrTime: r.arrTime, arrDayShift: r.arrDayShift, stops: r.stops, via: r.via,
      segments: r.segments, selfTransfer: r.selfTransfer, group,
    })));
    toast(`Dodano ${ready.length} ${ready.length === 1 ? 'lot' : ready.length < 5 ? 'loty' : 'lotów'} do grafu`);
    focus(ready.flatMap(r => [r.from!, r.to!]));
    setText(null); setEdited(false);
  };

  return (
    <Modal
      wide
      title="Wklej linki lub opisy lotów"
      onClose={() => { setText(null); setEdited(false); }}
      footer={<>
        <span className="small muted grow">{rows.length ? `${ready.length} z ${rows.length} gotowych do dodania${rows.length > ready.length ? ' – uzupełnij czerwone pola' : ''}` : ''}</span>
        <GroupSelect value={group} onChange={setGroup} />
        <button className="btn" onClick={() => { setText(null); setEdited(false); }}>Anuluj</button>
        <button className="btn primary" disabled={!ready.length} onClick={add}><Icon name="plus" /> Dodaj {ready.length || ''}</button>
      </>}
    >
      <textarea
        className="input"
        autoFocus
        rows={5}
        value={text}
        onChange={e => { setText(e.target.value); setEdited(false); }}
        placeholder={'Jeden lot w linii. Możesz dopisać cenę i datę obok linku, np.:\nhttps://www.skyscanner.pl/transport/loty/waw/otp/261015/  89 zł\nhttps://www.kiwi.com/pl/search/results/bukareszt-rumunia/sofia-bulgaria/2026-10-18/no-return 120 zł\nKraków → Neapol 12-20.11 79 zł\nOTP SOF 21.10 bus 95 zł'}
        style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12.5 }}
      />
      {rows.length === 0 && text.trim().length > 20 && (
        <div className="hint" style={{ borderColor: 'var(--warn)' }}>
          <b>Nie rozpoznałem w tym tekście żadnego lotu.</b> Potrzebne są godziny i lotniska z kodem w nawiasie, np. <code>11:55 … (WRO)</code>,
          oraz data („Wylot śr., 10 lut” albo „Lot docelowy …”). Jeśli kopiujesz z Google Flights, rozwiń szczegóły lotu i skopiuj całość od daty do ostatniego lotniska.
        </div>
      )}
      {rows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="draft-table">
            <thead>
              <tr><th></th><th>Skąd</th><th>Dokąd</th><th>Od</th><th>Do (okres)</th><th>Cena</th><th></th><th>Typ</th><th>Źródło</th></tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key} className={ok(r) ? '' : 'bad'}>
                  <td><input type="checkbox" checked={r.include} onChange={e => upd(r.key, { include: e.target.checked })} /></td>
                  <td style={{ minWidth: 150 }}><AirportInput size="sm" value={r.from} onChange={c => upd(r.key, { from: c })} invalid={!r.from} /></td>
                  <td style={{ minWidth: 150 }}><AirportInput size="sm" value={r.to} onChange={c => upd(r.key, { to: c })} invalid={!r.to} /></td>
                  <td><input type="date" className={`input sm ${isValidISO(r.dateFrom) ? '' : 'invalid'}`} value={r.dateFrom ?? ''} onChange={e => upd(r.key, { dateFrom: e.target.value, dateTo: !r.dateTo || r.dateTo < e.target.value ? e.target.value : r.dateTo })} /></td>
                  <td><input type="date" className="input sm" value={r.dateTo ?? ''} min={r.dateFrom ?? undefined} onChange={e => upd(r.key, { dateTo: e.target.value })} /></td>
                  <td style={{ width: 80 }}><input className="input sm" inputMode="decimal" value={r.price ?? ''} placeholder="cena" autoFocus={r.price == null && rows.find(x => x.price == null)?.key === r.key} onChange={e => upd(r.key, { price: e.target.value ? Number(e.target.value.replace(',', '.')) || null : null })} /></td>
                  <td style={{ width: 74 }}>
                    <select className="input sm" value={r.currency ?? settings.currency} onChange={e => upd(r.key, { currency: e.target.value })}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
                  </td>
                  <td>
                    <select className="input sm" value={r.mode} onChange={e => upd(r.key, { mode: e.target.value as Mode })}>{MODES.map(m => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select>
                  </td>
                  <td className="small muted nowrap" title={r.raw}>
                    {r.segments && <div className="row wrap" style={{ gap: 4, marginBottom: 2 }}>
                      <span className="tag info" title={r.segments.map(x => `${x.from} → ${x.to}${x.depTime ? ` ${x.depTime}–${x.arrTime ?? ''}` : ''}${x.flight ? ` ${x.flight}` : ''}`).join('\n')}>
                        {[r.segments[0].from, ...r.segments.map(x => x.to)].join(' → ')}
                      </span>
                      {r.segments.some(x => x.transfer) && <span className="tag warn">zmiana lotniska</span>}
                    </div>}
                    {r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.source} ↗</a> : r.source}
                    {r.dateFrom && r.dateTo && r.dateTo !== r.dateFrom && <div className="tiny">{fmtRange(r.dateFrom, r.dateTo)}</div>}
                    {r.depTime && <div className="tiny mono">{r.depTime}–{r.arrTime}{r.arrDayShift ? ` +${r.arrDayShift}` : ''}{r.stops ? ` · ${r.stops} przes.` : r.stops === 0 ? ' · bezpośredni' : ''}</div>}
                    {(r.carrier || r.notes) && <div className="tiny ellipsis" style={{ maxWidth: 170 }} title={[r.carrier, r.notes].filter(Boolean).join(' · ')}>{[r.carrier, r.notes].filter(Boolean).join(' · ')}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="hint">
        <b>Wskazówki:</b> wyszukiwanie miesiąca w Skyscannerze (np. <code>/waw/otp/2610/</code>) zapisze się jako <b>okres</b>, czyli tanio w dowolny dzień października.
        Linki „w obie strony” tworzą dwa odcinki. FlixBus koduje miasta identyfikatorami, więc miasta trzeba wybrać ręcznie.
        Bez linku też się da: <code>Warszawa → Bukareszt 15.10 89 zł</code>.
      </div>
    </Modal>
  );
}
