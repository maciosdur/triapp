import { useEffect } from 'react';
import { AccountButton, LoginGate, PasswordRecovery } from './components/Account';
import { CityPanel } from './components/CityPanel';
import { CompareModal } from './components/CompareModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BulkAdd, OptionEditor } from './components/Editors';
import { ExplorePanel } from './components/ExplorePanel';
import { FlightsPanel } from './components/FlightsPanel';
import { MapView } from './components/MapView';
import { SettingsPanel } from './components/SettingsPanel';
import { Timeline } from './components/Timeline';
import { TripsPanel } from './components/TripsPanel';
import { AirportInput, Icon } from './components/ui';
import { startCloud } from './lib/cloud';
import { fetchRates } from './lib/currency';
import { today } from './lib/dates';
import { readShareHash } from './lib/io';
import { extractUrls } from './lib/linkParser';
import { useBoard, useData, useUI, type Tab } from './lib/store';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'flights', label: 'Loty', icon: 'list' },
  { id: 'trips', label: 'Trasy', icon: 'route' },
  { id: 'explore', label: 'Odkrywaj', icon: 'compass' },
  { id: 'settings', label: 'Ustawienia', icon: 'gear' },
];

function isTyping(e: Event) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

export function App() {
  const ui = useUI();
  const data = useData();
  const board = useBoard();

  // kursy walut raz dziennie
  const theme = useData(s => s.settings.theme);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { startCloud(); }, []);
  useEffect(() => {
    if (data.ratesDate === today()) return;
    fetchRates().then(r => r && useData.getState().setRates(r));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // projekt udostępniony linkiem
  useEffect(() => {
    const shared = readShareHash();
    if (!shared) return;
    history.replaceState(null, '', location.pathname);
    if (confirm(`Otworzyć udostępniony projekt „${shared.name}” (${shared.options.length} lotów)? Zostanie dodany jako nowy projekt.`)) {
      useData.getState().importBoard(shared);
      useUI.getState().toast(`Zaimportowano „${shared.name}”`);
    }
  }, []);

  // wklejanie linków w dowolnym miejscu + skróty klawiszowe
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e) || useUI.getState().bulkText !== null || useUI.getState().editing) return;
      const t = e.clipboardData?.getData('text') ?? '';
      if (!t.trim()) return;
      if (extractUrls(t).length || /[A-Za-z]{3}.*\d/.test(t)) { e.preventDefault(); useUI.getState().setBulkText(t); }
    };
    const onKey = (e: KeyboardEvent) => {
      const s = useUI.getState();
      if ((e.ctrlKey || e.metaKey) && !isTyping(e) && !s.editing && s.bulkText === null) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); if (useData.getState().undo()) s.toast('Cofnięto'); return; }
        if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); if (useData.getState().redo()) s.toast('Ponowiono'); return; }
      }
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey || s.editing || s.bulkText !== null) return;
      if (e.key === 'Escape') { if (s.compareOpen) s.setCompareOpen(false); else if (s.pick) s.setPick(null); else if (s.planning) s.setPlanning(false); else if (s.peek) s.setPeek(null); else if (s.city) s.setCity(null); else if (s.pair) s.setPair(null); else s.setPreviewLegs(null); }
      else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); s.setEditing({}); }
      else if (e.key === 't' || e.key === 'T') s.setTimelineOpen(!s.timelineOpen);
      else if (e.key === 'c' || e.key === 'C') s.setPick(s.pick ? null : s.peek ? [s.peek] : s.city ? [s.city] : []);
      else if (e.key === 'p' || e.key === 'P') { s.setPlanning(!s.planning); if (!s.planning) s.setTab('trips'); }
      else if (['1', '2', '3', '4'].includes(e.key)) s.setTab(TABS[Number(e.key) - 1].id);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('paste', onPaste); window.removeEventListener('keydown', onKey); };
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <button className="btn ghost icon mobile-only" onClick={() => ui.setSidebarOpen(!ui.sidebarOpen)}><Icon name="menu" /></button>
        <div className="logo">
          <svg className="logo-mark" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#8e9dff" /><path d="M7 22 Q16 5 25 17" stroke="#0c0f1d" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeDasharray="0.1 4.4" /><circle cx="7" cy="22" r="3" fill="#0c0f1d" /><circle cx="25" cy="17" r="3" fill="#0c0f1d" /></svg>
          Trapp
        </div>
        <select className="input board-select hide-sm" value={data.activeId} onChange={e => data.switchBoard(e.target.value)} title="Projekt podróży">
          {data.boards.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <div className="spacer" />
        <div className="top-search">
          <AirportInput value={null} placeholder="Szukaj miasta…" onChange={c => { if (c) { ui.setPeek(c); ui.focus([c]); } }} />
        </div>
        <button className="btn ghost icon hide-sm" title="Cofnij (Ctrl+Z)" onClick={() => data.undo()}><Icon name="undo" /></button>
        <button className="btn ghost icon hide-sm" title="Ponów (Ctrl+Y)" onClick={() => data.redo()}><Icon name="redo" /></button>
        <span className="top-sep hide-sm" />
        <button className={`btn ghost ${ui.pick ? 'on' : ''}`} title="Połącz 2 miasta – linki do wyszukiwarek (C)" onClick={() => ui.setPick(ui.pick ? null : ui.peek ? [ui.peek] : ui.city ? [ui.city] : [])}>
          <Icon name="route" /> <span className="hide-md">Połącz</span>
        </button>
        <button className={`btn ghost ${ui.planning ? 'on' : ''}`} title="Klikaj miasta na mapie, by ułożyć trasę (P)" onClick={() => { ui.setPlanning(!ui.planning); ui.setTab('trips'); }}>
          <Icon name="pin" /> <span className="hide-md">Planuj trasę</span>
        </button>
        <button className="btn primary" onClick={() => ui.setBulkText('')}><Icon name="paste" /> <span className="hide-sm">Wklej linki</span></button>
        <AccountButton />
      </header>
      <div className="main">
        <aside className={`sidebar ${ui.sidebarOpen ? '' : 'closed'}`}>
          <nav className="tabs">
            {TABS.map(t => (
              <button key={t.id} className={`tab ${ui.tab === t.id ? 'active' : ''}`} onClick={() => ui.setTab(t.id)}>
                <Icon name={t.icon} size={15} />{t.label}
                {t.id === 'flights' && board.options.length > 0 && <span className="badge">{board.options.length}</span>}
                {t.id === 'trips' && board.trips.length > 0 && <span className="badge">{board.trips.length}</span>}
              </button>
            ))}
          </nav>
          <ErrorBoundary key={ui.tab} name={TABS.find(t => t.id === ui.tab)!.label}>
            {ui.tab === 'flights' && <FlightsPanel />}
            {ui.tab === 'trips' && <TripsPanel />}
            {ui.tab === 'explore' && <ExplorePanel />}
            {ui.tab === 'settings' && <SettingsPanel />}
          </ErrorBoundary>
        </aside>
        <section className="stage">
          <ErrorBoundary name="Mapa"><MapView /></ErrorBoundary>
          <ErrorBoundary name="Oś czasu"><Timeline /></ErrorBoundary>
          {ui.city && <ErrorBoundary key={ui.city} name="Miasto"><CityPanel /></ErrorBoundary>}
        </section>
      </div>
      <button className="btn primary mobile-only view-toggle" onClick={() => ui.setSidebarOpen(!ui.sidebarOpen)}>
        <Icon name={ui.sidebarOpen ? 'pin' : 'list'} /> {ui.sidebarOpen ? 'Mapa' : 'Lista'}
      </button>
      <OptionEditor />
      <CompareModal />
      <BulkAdd />
      <PasswordRecovery />
      <LoginGate />
      <div className="toasts">
        {ui.toasts.map(t => (
          <div key={t.id} className="toast">
            <span>{t.text}</span>
            {t.action && <button className="btn sm" onClick={() => { t.action!.run(); ui.dismiss(t.id); }}>{t.action.label}</button>}
            <button className="btn sm ghost icon" onClick={() => ui.dismiss(t.id)}><Icon name="close" size={12} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
