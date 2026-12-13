// Grupy (foldery) lotów i filtr dat nad listą lotów.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtRange, today } from '../lib/dates';
import { GROUP_COLORS, NO_GROUP, useBoard, useData, useUI } from '../lib/store';
import { Icon } from './ui';

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open, close]);
  return ref;
}

/** Pasek grup: Wszystkie · grupy · Bez grupy · + Grupa; edycja wybranej grupy. */
export function GroupBar() {
  const board = useBoard();
  const data = useData();
  const ui = useUI();
  const groups = board.groups ?? [];
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of board.options) { const k = o.group && groups.some(g => g.id === o.group) ? o.group : NO_GROUP; m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  }, [board.options, groups]);

  // wybrana grupa mogła zostać usunięta (albo to inny projekt)
  useEffect(() => {
    if (ui.group && ui.group !== NO_GROUP && !groups.some(g => g.id === ui.group)) ui.setGroup(null);
  }, [ui.group, groups]);

  const active = groups.find(g => g.id === ui.group);

  const create = () => {
    if (!name.trim()) { setAdding(false); return; }
    const id = data.addGroup(name);
    ui.setGroup(id);
    setName(''); setAdding(false);
    ui.toast(`Utworzono grupę „${name.trim()}” – nowe loty wklejone teraz trafią do niej`);
  };

  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="groupbar">
        <button className={`gchip ${!ui.group ? 'on' : ''}`} onClick={() => ui.setGroup(null)}>
          Wszystkie <small>{board.options.length}</small>
        </button>
        {groups.map(g => (
          <button key={g.id} className={`gchip ${ui.group === g.id ? 'on' : ''}`} style={{ '--gc': g.color } as React.CSSProperties}
            onClick={() => { ui.setGroup(ui.group === g.id ? null : g.id); setEditing(false); }}
            onDoubleClick={() => { ui.setGroup(g.id); setEditing(true); }} title="Kliknij dwa razy, by zmienić nazwę">
            <span className="gdot" />{g.name} <small>{counts.get(g.id) ?? 0}</small>
          </button>
        ))}
        {groups.length > 0 && (counts.get(NO_GROUP) ?? 0) > 0 && (
          <button className={`gchip ${ui.group === NO_GROUP ? 'on' : ''}`} onClick={() => ui.setGroup(ui.group === NO_GROUP ? null : NO_GROUP)}>
            Bez grupy <small>{counts.get(NO_GROUP)}</small>
          </button>
        )}
        {adding ? (
          <input className="input sm gname" autoFocus placeholder="np. Japonia 2027" value={name}
            onChange={e => setName(e.target.value)} onBlur={create}
            onKeyDown={e => { if (e.key === 'Enter') create(); if (e.key === 'Escape') { setName(''); setAdding(false); } }} />
        ) : (
          <button className="gchip add" onClick={() => setAdding(true)} title="Nowa grupa lotów"><Icon name="plus" size={12} /> Grupa</button>
        )}
        {active && !editing && <button className="gchip add" onClick={() => setEditing(true)} title="Zmień nazwę, kolor albo usuń grupę"><Icon name="edit" size={12} /></button>}
      </div>
      {active && editing && (
        <div className="group-edit">
          <input className="input sm grow" value={active.name} onChange={e => data.updateGroup(active.id, { name: e.target.value })} />
          <div className="row" style={{ gap: 3 }}>
            {GROUP_COLORS.map(c => (
              <button key={c} className={`swatch ${active.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => data.updateGroup(active.id, { color: c })} />
            ))}
          </div>
          <button className="btn sm ghost icon danger" title="Usuń grupę (loty zostaną, bez grupy)" onClick={() => {
            const n = counts.get(active.id) ?? 0;
            data.deleteGroup(active.id); ui.setGroup(null); setEditing(false);
            ui.toast(`Usunięto grupę „${active.name}”${n ? ` – ${n} lotów jest teraz bez grupy` : ''}`, { label: 'Cofnij', run: () => data.undo() });
          }}><Icon name="trash" size={13} /></button>
          <button className="btn sm ghost" onClick={() => setEditing(false)}>Gotowe</button>
        </div>
      )}
    </div>
  );
}

/** Miesiące, własny zakres dat i ukrywanie minionych lotów. */
export function DateFilter() {
  const board = useBoard();
  const ui = useUI();
  const f = ui.filter;
  const [custom, setCustom] = useState(!!(f.from || f.to));
  const now = today();
  const past = board.options.filter(o => o.dateTo < now).length;

  const months = useMemo(() => {
    const s = new Set<string>();
    for (const o of board.options) if (!f.hidePast || o.dateTo >= now) { s.add(o.dateFrom.slice(0, 7)); s.add(o.dateTo.slice(0, 7)); }
    return [...s].sort();
  }, [board.options, f.hidePast, now]);

  const anyDate = !!(ui.monthFilter || f.from || f.to);

  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 5 }}>
        <span className={`chip click ${!anyDate ? 'on' : ''}`} onClick={() => { ui.setMonthFilter(null); setCustom(false); }}>każdy termin</span>
        {months.length > 1 && months.map(m => (
          <span key={m} className={`chip click ${ui.monthFilter === m ? 'on' : ''}`} onClick={() => { ui.setMonthFilter(ui.monthFilter === m ? null : m); setCustom(false); }}>
            {new Date(m + '-01').toLocaleDateString('pl-PL', { month: 'short', year: m.slice(0, 4) !== now.slice(0, 4) ? '2-digit' : undefined })}
          </span>
        ))}
        <span className={`chip click ${custom ? 'on' : ''}`} onClick={() => {
          if (custom) { ui.setFilter({ from: '', to: '' }); setCustom(false); } else { ui.setMonthFilter(null); setCustom(true); }
        }}><Icon name="calendar" size={11} /> {f.from || f.to ? fmtRange(f.from || f.to, f.to || f.from) : 'zakres'}</span>
        {past > 0 && (
          <span className={`chip click ${!f.hidePast ? 'on' : ''}`} onClick={() => ui.setFilter({ hidePast: !f.hidePast })}
            title={f.hidePast ? 'Pokaż loty, których termin minął' : 'Ukryj loty, których termin minął'}>
            {f.hidePast ? `+ ${past} minionych` : 'z minionymi'}
          </span>
        )}
      </div>
      {custom && (
        <div className="row" style={{ gap: 6 }}>
          <input type="date" className="input sm grow" value={f.from} onChange={e => ui.setFilter({ from: e.target.value })} title="Od" />
          <span className="muted">–</span>
          <input type="date" className="input sm grow" value={f.to} min={f.from || undefined} onChange={e => ui.setFilter({ to: e.target.value })} title="Do" />
        </div>
      )}
    </div>
  );
}

/** Przycisk „do grupy” – dla jednego lotu albo całej trasy (wielu lotów). */
export function GroupPicker({ ids, current, small = true }: { ids: string[]; current?: string; small?: boolean }) {
  const board = useBoard();
  const data = useData();
  const ui = useUI();
  const groups = board.groups ?? [];
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const ref = useOutside(open, () => setOpen(false));
  const cur = groups.find(g => g.id === current);

  const move = (gid: string | null, label: string) => {
    data.setOptionsGroup(ids, gid);
    ui.toast(ids.length > 1 ? `${ids.length} lotów → ${label}` : `Lot → ${label}`, { label: 'Cofnij', run: () => data.undo() });
    setOpen(false);
  };

  return (
    <div className="gpick" ref={ref} onClick={e => e.stopPropagation()}>
      <button className={`btn ${small ? 'sm' : ''} ghost icon`} title={cur ? `Grupa: ${cur.name} – zmień` : 'Dodaj do grupy'} onClick={() => setOpen(!open)}
        style={cur ? { color: cur.color } : undefined}>
        <Icon name="folder" size={13} />
      </button>
      {open && (
        <div className="fmenu float gmenu">
          <div className="tiny muted" style={{ padding: '2px 8px 4px' }}>{ids.length > 1 ? `Przenieś ${ids.length} lotów do:` : 'Przenieś do grupy:'}</div>
          {groups.map(g => (
            <button key={g.id} className={`gitem ${g.id === current ? 'on' : ''}`} onClick={() => move(g.id, g.name)}>
              <span className="gdot" style={{ background: g.color }} />{g.name}
              {g.id === current && <Icon name="check" size={12} />}
            </button>
          ))}
          {current && <button className="gitem" onClick={() => move(null, 'bez grupy')}><span className="gdot" style={{ background: 'transparent', border: '1px solid var(--muted)' }} />Bez grupy</button>}
          <form className="row" style={{ gap: 4, padding: '4px 4px 2px' }} onSubmit={e => {
            e.preventDefault();
            if (!name.trim()) return;
            const id = data.addGroup(name);
            data.setOptionsGroup(ids, id);
            ui.toast(`Nowa grupa „${name.trim()}”`);
            setName(''); setOpen(false);
          }}>
            <input className="input sm grow" placeholder="+ nowa grupa…" value={name} onChange={e => setName(e.target.value)} />
            {name.trim() && <button className="btn sm primary">OK</button>}
          </form>
        </div>
      )}
    </div>
  );
}

/** Wybór grupy dla nowych lotów (okno wklejania, edytor). */
export function GroupSelect({ value, onChange }: { value: string | undefined; onChange: (g: string | undefined) => void }) {
  const groups = useBoard().groups ?? [];
  if (!groups.length) return null;
  return (
    <select className="input sm" style={{ width: 'auto' }} value={value ?? ''} onChange={e => onChange(e.target.value || undefined)} title="Grupa">
      <option value="">bez grupy</option>
      {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
    </select>
  );
}
