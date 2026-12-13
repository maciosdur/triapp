import { useRef } from 'react';
import { CURRENCIES, fetchRates } from '../lib/currency';
import { demoOptions } from '../lib/demo';
import { exportJSON, parseImport, shareUrl } from '../lib/io';
import { useBoard, useData, useUI } from '../lib/store';
import { AirportInput, Field, Icon, Seg } from './ui';

export function SettingsPanel() {
  const data = useData();
  const board = useBoard();
  const ui = useUI();
  const s = data.settings;
  const file = useRef<HTMLInputElement>(null);

  const onImport = async (f: File) => {
    try {
      const b = parseImport(await f.text());
      data.importBoard(b);
      ui.toast(`Zaimportowano „${b.name}”`);
    } catch (e) {
      ui.toast(`Nie udało się zaimportować: ${e instanceof Error ? e.message : e}`);
    }
  };

  return (
    <div className="panel">
      <div className="col" style={{ gap: 8 }}>
        <div className="h">Projekty podróży</div>
        {data.boards.map(b => (
          <div key={b.id} className="row">
            <input type="radio" checked={b.id === data.activeId} onChange={() => data.switchBoard(b.id)} />
            <input className="input sm grow" value={b.name} onChange={e => data.renameBoard(b.id, e.target.value)} />
            <span className="tiny muted nowrap">{b.options.length} lotów</span>
            <button className="btn sm ghost icon danger" title="Usuń projekt" onClick={() => {
              if (confirm(`Usunąć projekt „${b.name}” razem z ${b.options.length} lotami? Tego nie da się cofnąć.`)) data.deleteBoard(b.id);
            }}><Icon name="trash" size={13} /></button>
          </div>
        ))}
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => data.createBoard(`Podróż ${data.boards.length + 1}`)}><Icon name="plus" size={13} /> Nowy projekt</button>
      </div>

      <hr className="sep" />
      <div className="h">Planowanie</div>
      <div className="grid2">
        <Field label="Min. dni w mieście"><input type="number" className="input" min={0} value={s.minStay} onChange={e => data.setSettings({ minStay: Number(e.target.value), maxStay: Math.max(s.maxStay, Number(e.target.value)) })} /></Field>
        <Field label="Maks. dni w mieście"><input type="number" className="input" min={s.minStay} value={s.maxStay} onChange={e => data.setSettings({ maxStay: Number(e.target.value) })} /></Field>
        <Field label="Dojazd między lotniskami (km)"><input type="number" className="input" min={0} step={10} value={s.transferKm} onChange={e => data.setSettings({ transferKm: Number(e.target.value) })} /></Field>
        <Field label="Domyślny nocleg / noc"><input type="number" className="input" min={0} value={s.defaultNightly} onChange={e => data.setSettings({ defaultNightly: Number(e.target.value) })} /></Field>
        <Field label="Lotnisko domowe"><AirportInput value={s.homeAirport} onChange={c => c && data.setSettings({ homeAirport: c })} /></Field>
        <Field label="Cena nieaktualna po (dniach)"><input type="number" className="input" min={1} value={s.staleDays} onChange={e => data.setSettings({ staleDays: Number(e.target.value) })} /></Field>
        <Field label="Waluta">
          <select className="input" value={s.currency} onChange={e => data.setSettings({ currency: e.target.value })}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
        </Field>
        <Field label="Wygląd panelu">
          <Seg value={s.theme} onChange={v => data.setSettings({ theme: v })} options={[{ value: 'light', label: 'Jasny' }, { value: 'dark', label: 'Ciemny' }]} />
        </Field>
        <Field label="Mapa">
          <Seg value={s.mapStyle} onChange={v => data.setSettings({ mapStyle: v })} options={[{ value: 'voyager', label: 'Kolorowa' }, { value: 'light', label: 'Jasna' }, { value: 'dark', label: 'Ciemna' }]} />
        </Field>
      </div>
      <div className="row small muted">
        Kursy walut: {data.ratesDate ? `z ${data.ratesDate}` : 'przybliżone'}
        <button className="btn sm ghost" onClick={async () => { const r = await fetchRates(); if (r) { data.setRates(r); ui.toast('Zaktualizowano kursy walut'); } else ui.toast('Nie udało się pobrać kursów'); }}><Icon name="refresh" size={13} /></button>
      </div>

      <hr className="sep" />
      <div className="h">Automatyczne ceny (Travelpayouts)</div>
      <Field label="Token API">
        <input className="input" type="password" placeholder="wklej token z travelpayouts.com" value={s.tpToken} onChange={e => data.setSettings({ tpToken: e.target.value.trim() })} />
      </Field>
      <div className="tiny muted">Darmowy token z <a href="https://www.travelpayouts.com/" target="_blank" rel="noreferrer">travelpayouts.com</a> (program Aviasales) włącza wyszukiwanie najtańszych kierunków i kalendarz cen. Zapytania idą przez lokalny serwer aplikacji.</div>

      <hr className="sep" />
      <div className="h">Dane</div>
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => exportJSON(board)}><Icon name="download" size={13} /> Eksport JSON</button>
        <button className="btn sm" onClick={() => file.current?.click()}><Icon name="upload" size={13} /> Import JSON</button>
        <button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(shareUrl(board)); ui.toast('Skopiowano link – otwórz go na innym urządzeniu lub wyślij znajomym'); }}><Icon name="share" size={13} /> Link do projektu</button>
        <button className="btn sm" onClick={() => { data.addOptions(demoOptions()); ui.toast('Dodano przykładowe loty'); }}><Icon name="sparkle" size={13} /> Dodaj przykładowe</button>
        <button className="btn sm danger" onClick={() => {
          if (board.options.length && !confirm(`Usunąć wszystkie ${board.options.length} lotów i trasy z projektu „${board.name}”? Możesz to cofnąć przez Ctrl+Z.`)) return;
          data.replaceBoard({ ...board, options: [], trips: [] });
          ui.toast('Wyczyszczono projekt', { label: 'Cofnij', run: () => data.undo() });
        }}><Icon name="trash" size={13} /> Wyczyść</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
      </div>
      <div className="tiny muted">Wszystko zapisuje się automatycznie w tej przeglądarce. Link do projektu zawiera całe dane (bez serwera).</div>

      <hr className="sep" />
      <div className="h">Skróty klawiszowe</div>
      <div className="small muted" style={{ lineHeight: 1.9 }}>
        <kbd>Ctrl</kbd>+<kbd>V</kbd> wklej linki · <kbd>N</kbd> nowy lot · <kbd>T</kbd> oś czasu · <kbd>1</kbd>–<kbd>4</kbd> zakładki<br />
        <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> cofnij / ponów · <kbd>Esc</kbd> zamknij / odznacz<br />
        <kbd>P</kbd> planuj trasę na mapie · <kbd>C</kbd> połącz 2 miasta · <kbd>Shift</kbd>+klik – połącz z zaznaczonym
      </div>
      <div className="tiny faint">Dane lotnisk: OurAirports · mapa: © CARTO, © OpenStreetMap · opisy: Wikipedia · pogoda: Open-Meteo · kursy: Frankfurter (EBC)</div>
    </div>
  );
}
