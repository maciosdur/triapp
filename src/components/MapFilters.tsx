import { useEffect, useRef, useState } from 'react';
import { CARRIER_FAMILIES, filterActive } from '../lib/filters';
import { useUI } from '../lib/store';
import { Icon } from './ui';

/** Filtry mapy: loty bezpośrednie, strefa Schengen, przewoźnicy. Działają też na listę lotów, oś czasu i połączenia z lotnisk. */
export function MapFilters() {
  const f = useUI(s => s.filter);
  const setFilter = useUI(s => s.setFilter);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);

  const toggleCarrier = (name: string) => setFilter({ carriers: f.carriers.includes(name) ? f.carriers.filter(c => c !== name) : [...f.carriers, name] });

  return (
    <div className="map-overlay map-filters">
      <button className={`fchip ${f.direct ? 'on' : ''}`} onClick={() => setFilter({ direct: !f.direct })} title="Ukryj loty z przesiadkami">Bez przesiadek</button>
      <button className={`fchip ${f.schengen ? 'on' : ''}`} onClick={() => setFilter({ schengen: !f.schengen })} title="Tylko lotniska w strefie Schengen">Schengen</button>
      <div style={{ position: 'relative' }} ref={ref}>
        <button className={`fchip ${f.carriers.length ? 'on' : ''}`} onClick={() => setOpen(!open)}>
          {f.carriers.length ? f.carriers.length > 2 ? `${f.carriers.length} linie` : f.carriers.join(', ') : 'Przewoźnicy'} <Icon name="down" size={13} />
        </button>
        {open && (
          <div className="fmenu float">
            {CARRIER_FAMILIES.map(c => (
              <label key={c.name}><input type="checkbox" checked={f.carriers.includes(c.name)} onChange={() => toggleCarrier(c.name)} /> {c.name}</label>
            ))}
            {f.carriers.length > 0 && <button className="btn sm ghost" style={{ marginTop: 4 }} onClick={() => setFilter({ carriers: [] })}>Wszyscy przewoźnicy</button>}
          </div>
        )}
      </div>
      {filterActive(f) && <button className="fchip" onClick={() => setFilter({ direct: false, schengen: false, carriers: [] })} title="Wyczyść filtry"><Icon name="close" size={12} /></button>}
    </div>
  );
}
