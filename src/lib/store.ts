import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Board, FlightGroup, Option, OptionSegment, Settings, Trip, TripLeg, TripStop, CityInfo, WatchItem } from './types';
import { stopsFromLegs } from './tripPlan';
import { FALLBACK_RATES, convert, type Rates } from './currency';
import { addDays, diffDays, today } from './dates';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const GROUP_COLORS = ['#60a5fa', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb923c', '#22d3ee', '#f87171'];

export const TRIP_COLORS = ['#7aa2ff', '#f0abfc', '#5eead4', '#fcd34d', '#fda4af', '#93c5fd', '#c4b5fd', '#fdba74'];

export function newBoard(name: string): Board {
  const now = new Date().toISOString();
  return { id: uid(), name, options: [], trips: [], cities: {}, watch: [], createdAt: now, updatedAt: now };
}

/** Oznacza projekt jako zmieniony teraz (synchronizacja wybiera nowszą wersję). */
const stamp = (b: Board): Board => ({ ...b, updatedAt: new Date().toISOString() });

const DEFAULT_SETTINGS: Settings = {
  currency: 'PLN',
  tpToken: '',
  minStay: 2,
  maxStay: 4,
  transferKm: 150,
  defaultNightly: 120,
  staleDays: 7,
  homeAirport: 'WAW',
  mapStyle: 'voyager',
  theme: 'dark',
  uiRev: 3,
};

interface DataState {
  boards: Board[];
  activeId: string;
  settings: Settings;
  rates: Rates;
  ratesDate: string;
  activeTripId: string | null;
  /** Usunięte projekty (żeby inne urządzenie ich nie przywróciło przy synchronizacji). */
  deletedBoards: string[];

  board: () => Board;
  setSettings: (s: Partial<Settings>) => void;
  setRates: (r: Rates) => void;

  addOptions: (opts: Omit<Option, 'id' | 'createdAt' | 'checkedAt' | 'priceHistory'>[]) => string[];
  updateOption: (id: string, patch: Partial<Option>) => void;
  deleteOptions: (ids: string[]) => void;
  duplicateOption: (id: string) => string | null;

  addTrip: (name?: string, legs?: TripLeg[], stops?: TripStop[]) => string;
  updateTrip: (id: string, patch: Partial<Trip>) => void;
  deleteTrip: (id: string) => void;
  setActiveTrip: (id: string | null) => void;
  /** Dodaje lot jako kolejny (albo pierwszy) odcinek trasy. */
  addLeg: (tripId: string, leg: TripLeg, atStart?: boolean) => void;
  addStop: (tripId: string, code: string, at?: number) => void;
  removeStop: (tripId: string, index: number) => void;
  moveStop: (tripId: string, from: number, to: number) => void;
  setStop: (tripId: string, index: number, patch: Partial<TripStop>) => void;
  /** Ustala lot i dzień odcinka prowadzącego do przystanku `index` (stops.length = powrót). */
  pinSeg: (tripId: string, index: number, optionId: string | null, date?: string) => void;

  addGroup: (name: string) => string;
  updateGroup: (id: string, patch: Partial<FlightGroup>) => void;
  /** Usuwa grupę; loty zostają (bez grupy). */
  deleteGroup: (id: string) => void;
  setOptionsGroup: (ids: string[], group: string | null) => void;

  addWatch: (items: Omit<WatchItem, 'id' | 'createdAt'>[]) => void;
  updateWatch: (id: string, patch: Partial<WatchItem>) => void;
  removeWatch: (ids: string[]) => void;

  setCity: (code: string, info: Partial<CityInfo>) => void;

  createBoard: (name: string) => void;
  renameBoard: (id: string, name: string) => void;
  deleteBoard: (id: string) => void;
  switchBoard: (id: string) => void;
  importBoard: (b: Board) => void;
  replaceBoard: (b: Board) => void;

  undo: () => boolean;
  redo: () => boolean;
}

// Historia zmian (nie zapisywana) – kopie tablicy pojedynczego projektu.
const past: Board[] = [];
const future: Board[] = [];

const first = newBoard('Moja podróż');

export const useData = create<DataState>()(
  persist(
    (set, get) => {
      /** Zmienia aktywny projekt i zapamiętuje poprzedni stan do cofnięcia. */
      const commit = (fn: (b: Board) => Board) => {
        const { boards, activeId } = get();
        const cur = boards.find(b => b.id === activeId)!;
        past.push(cur);
        if (past.length > 80) past.shift();
        future.length = 0;
        const next = stamp(fn(cur));
        set({ boards: boards.map(b => (b.id === activeId ? next : b)) });
      };
      const mapTrip = (id: string, fn: (t: Trip) => Trip) =>
        commit(b => ({ ...b, trips: b.trips.map(t => (t.id === id ? fn(t) : t)) }));

      return {
        boards: [first],
        activeId: first.id,
        settings: DEFAULT_SETTINGS,
        rates: FALLBACK_RATES,
        ratesDate: '',
        activeTripId: null,
        deletedBoards: [],

        board: () => {
          const { boards, activeId } = get();
          return boards.find(b => b.id === activeId) ?? boards[0];
        },
        setSettings: s => set({ settings: { ...get().settings, ...s } }),
        setRates: r => set({ rates: { ...FALLBACK_RATES, ...r }, ratesDate: today() }),

        addOptions: opts => {
          const now = new Date().toISOString();
          const created: Option[] = opts.map(o => ({
            ...o,
            id: uid(),
            createdAt: now,
            checkedAt: now,
            priceHistory: o.price != null ? [{ at: now, price: o.price }] : [],
          }));
          commit(b => ({ ...b, options: [...b.options, ...created] }));
          return created.map(o => o.id);
        },
        addGroup: name => {
          const id = uid();
          commit(b => {
            const used = new Set((b.groups ?? []).map(g => g.color));
            const color = GROUP_COLORS.find(c => !used.has(c)) ?? GROUP_COLORS[(b.groups?.length ?? 0) % GROUP_COLORS.length];
            return { ...b, groups: [...(b.groups ?? []), { id, name: name.trim() || 'Nowa grupa', color }] };
          });
          return id;
        },
        updateGroup: (id, patch) => commit(b => ({ ...b, groups: (b.groups ?? []).map(g => (g.id === id ? { ...g, ...patch } : g)) })),
        deleteGroup: id => commit(b => ({
          ...b,
          groups: (b.groups ?? []).filter(g => g.id !== id),
          options: b.options.map(o => (o.group === id ? { ...o, group: undefined } : o)),
        })),
        setOptionsGroup: (ids, group) => {
          const set_ = new Set(ids);
          commit(b => ({ ...b, options: b.options.map(o => (set_.has(o.id) ? { ...o, group: group ?? undefined } : o)) }));
        },
        updateOption: (id, patch) =>
          commit(b => ({
            ...b,
            options: b.options.map(o => {
              if (o.id !== id) return o;
              const n = { ...o, ...patch };
              if ('price' in patch && patch.price != null && patch.price !== o.price) {
                const now = new Date().toISOString();
                n.priceHistory = [...(o.priceHistory ?? []), { at: now, price: patch.price }].slice(-30);
                n.checkedAt = now;
              }
              if (n.dateTo < n.dateFrom) n.dateTo = n.dateFrom;
              return n;
            }),
          })),
        deleteOptions: ids => {
          const s = new Set(ids);
          commit(b => ({
            ...b,
            options: b.options.filter(o => !s.has(o.id)),
            trips: b.trips.map(t => ({
              ...t,
              stops: t.stops.map(st => (st.optionId && s.has(st.optionId) ? { ...st, optionId: undefined, date: undefined } : st)),
              loopPin: t.loopPin && s.has(t.loopPin.optionId) ? undefined : t.loopPin,
            })),
          }));
        },
        duplicateOption: id => {
          const o = get().board().options.find(x => x.id === id);
          if (!o) return null;
          const copy: Option = { ...o, id: uid(), createdAt: new Date().toISOString(), starred: false };
          commit(b => ({ ...b, options: [...b.options, copy] }));
          return copy.id;
        },

        addTrip: (name, legs = [], stops) => {
          const b = get().board();
          const st = stops ?? stopsFromLegs(legs, b.options);
          const t: Trip = { id: uid(), name: name ?? `Trasa ${b.trips.length + 1}`, color: TRIP_COLORS[b.trips.length % TRIP_COLORS.length], stops: st };
          commit(bb => ({ ...bb, trips: [...bb.trips, t] }));
          set({ activeTripId: t.id });
          return t.id;
        },
        updateTrip: (id, patch) => mapTrip(id, t => ({ ...t, ...patch })),
        deleteTrip: id => {
          commit(b => ({ ...b, trips: b.trips.filter(t => t.id !== id) }));
          if (get().activeTripId === id) set({ activeTripId: null });
        },
        setActiveTrip: id => set({ activeTripId: id }),
        addLeg: (tripId, leg, atStart) => {
          const o = get().board().options.find(x => x.id === leg.optionId);
          if (!o) return;
          mapTrip(tripId, t => {
            const st = [...t.stops];
            if (!st.length) return { ...t, stops: [{ code: o.from }, { code: o.to, optionId: o.id, date: leg.date }] };
            if (atStart) {
              const [first, ...rest] = st;
              return { ...t, stops: [{ code: o.from, mustTo: undefined }, { ...first, optionId: o.id, date: leg.date }, ...rest] };
            }
            const last = st[st.length - 1];
            // lot z innego miasta niż ostatnie na trasie – i tak go dodaj (dojazd lądem zostanie pokazany)
            if (last.code !== o.from && st.length === 1) st[0] = { ...last, code: o.from };
            return { ...t, stops: [...st, { code: o.to, optionId: o.id, date: leg.date }] };
          });
        },
        addStop: (tripId, code, at) => mapTrip(tripId, t => {
          const st = [...t.stops];
          if (at == null || at >= st.length) { if (st[st.length - 1]?.code === code) return t; st.push({ code }); }
          else {
            st.splice(at, 0, { code });
            // odcinek za nowym miastem prowadzi teraz z innego miejsca – wybór lotu przestaje pasować
            if (st[at + 1]) st[at + 1] = { ...st[at + 1], optionId: undefined, date: undefined };
          }
          return { ...t, stops: st };
        }),
        removeStop: (tripId, index) => mapTrip(tripId, t => {
          const st = t.stops.filter((_, i) => i !== index);
          if (st[index]) st[index] = { ...st[index], optionId: undefined, date: undefined };
          if (index === 0 && st[0]) st[0] = { ...st[0], optionId: undefined, date: undefined };
          return { ...t, stops: st, loopPin: index === t.stops.length - 1 ? undefined : t.loopPin };
        }),
        moveStop: (tripId, from, to) => mapTrip(tripId, t => {
          const st = [...t.stops];
          const [x] = st.splice(from, 1);
          st.splice(to, 0, x);
          // po zmianie kolejności loty dobierają się od nowa
          return { ...t, stops: st.map(s => ({ ...s, optionId: undefined, date: undefined })), loopPin: undefined };
        }),
        setStop: (tripId, index, patch) => mapTrip(tripId, t => ({ ...t, stops: t.stops.map((s, i) => (i === index ? { ...s, ...patch } : s)) })),
        pinSeg: (tripId, index, optionId, date) => mapTrip(tripId, t => {
          if (index >= t.stops.length) return { ...t, loopPin: optionId ? { optionId, date } : undefined };
          return { ...t, stops: t.stops.map((s, i) => (i === index ? { ...s, optionId: optionId ?? undefined, date: optionId ? date : undefined } : s)) };
        }),

        addWatch: items => {
          const now = new Date().toISOString();
          commit(b => {
            const cur = b.watch ?? [];
            const fresh = items.filter(x => !cur.some(w => !w.done && w.from === x.from && w.to === x.to && (w.when ?? '') === (x.when ?? '')));
            return { ...b, watch: [...cur, ...fresh.map(x => ({ ...x, id: uid(), createdAt: now }))] };
          });
        },
        updateWatch: (id, patch) => commit(b => ({ ...b, watch: (b.watch ?? []).map(w => (w.id === id ? { ...w, ...patch } : w)) })),
        removeWatch: ids => commit(b => ({ ...b, watch: (b.watch ?? []).filter(w => !ids.includes(w.id)) })),

        setCity: (code, info) => commit(b => ({ ...b, cities: { ...b.cities, [code]: { ...b.cities[code], ...info } } })),

        createBoard: name => {
          const b = newBoard(name);
          past.length = 0; future.length = 0;
          set({ boards: [...get().boards, b], activeId: b.id, activeTripId: null });
        },
        renameBoard: (id, name) => set({ boards: get().boards.map(b => (b.id === id ? stamp({ ...b, name }) : b)) }),
        deleteBoard: id => {
          let boards = get().boards.filter(b => b.id !== id);
          if (!boards.length) boards = [newBoard('Moja podróż')];
          past.length = 0; future.length = 0;
          set({ boards, activeId: get().activeId === id ? boards[0].id : get().activeId, activeTripId: null, deletedBoards: [...get().deletedBoards, id].slice(-200) });
        },
        switchBoard: id => { past.length = 0; future.length = 0; set({ activeId: id, activeTripId: null }); },
        importBoard: b => {
          const copy = stamp({ ...b, id: uid() });
          past.length = 0; future.length = 0;
          set({ boards: [...get().boards, copy], activeId: copy.id, activeTripId: null });
        },
        replaceBoard: b => commit(() => ({ ...b, id: get().activeId })),

        undo: () => {
          const prev = past.pop();
          if (!prev) return false;
          const { boards, activeId } = get();
          future.push(boards.find(b => b.id === activeId)!);
          set({ boards: boards.map(b => (b.id === activeId ? stamp(prev) : b)) });
          return true;
        },
        redo: () => {
          const nx = future.pop();
          if (!nx) return false;
          const { boards, activeId } = get();
          past.push(boards.find(b => b.id === activeId)!);
          set({ boards: boards.map(b => (b.id === activeId ? stamp(nx) : b)) });
          return true;
        },
      };
    },
    {
      name: 'trapp-v1',
      partialize: s => ({ boards: s.boards, activeId: s.activeId, settings: s.settings, rates: s.rates, ratesDate: s.ratesDate, activeTripId: s.activeTripId, deletedBoards: s.deletedBoards }),
      merge: (persisted, current) => {
        const p = persisted as Partial<DataState>;
        const settings = { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) };
        // starsze zapisy (bez motywu) przechodzą na jasny wygląd
        // aktualizacja wyglądu: ciemny interfejs + jasna (kolorowa) mapa
        if ((p?.settings?.uiRev ?? 0) < 3) { settings.theme = 'dark'; settings.mapStyle = 'voyager'; settings.uiRev = 3; }
        // starsze trasy (lista odcinków) → lista miast z wybranymi lotami
        const boards = (p?.boards ?? current.boards).map(safeMergeTickets).map(b => ({
          ...b,
          watch: b.watch ?? [],
          trips: b.trips.map(t => {
            const legacy = t as Trip & { legs?: TripLeg[] };
            if (legacy.stops) return legacy;
            const { legs = [], ...rest } = legacy;
            return { ...rest, stops: stopsFromLegs(legs, b.options) };
          }),
        }));
        return { ...current, ...p, boards, settings, deletedBoards: p?.deletedBoards ?? [] };
      },
    },
  ),
);

/** Dopłaty za odcinki biletu (np. autobus przy zmianie lotniska). */
export function segmentExtras(o: Option): number {
  return o.segments?.reduce((s, x) => s + (x.price ?? 0), 0) ?? 0;
}

/** Stary zapis: bilet z przesiadką rozbity na osobne opcje (ticket) → jedna opcja z odcinkami. */
export function mergeTickets(b: Board): Board {
  const groups = new Map<string, Option[]>();
  for (const o of b.options) if (o.ticket) { const g = groups.get(o.ticket.id) ?? []; g.push(o); groups.set(o.ticket.id, g); }
  if (!groups.size) return b;
  const replaced = new Map<string, string>(); // stare id → nowe id
  const merged: Option[] = [];
  for (const [tid, raw] of groups) {
    const parts = [...raw].sort((x, y) => x.ticket!.leg - y.ticket!.leg);
    const first = parts[0], last = parts[parts.length - 1];
    const flights = parts.filter(x => !x.transfer);
    const total = first.ticket!.total ?? (flights.some(x => x.price != null) ? flights.reduce((s, x) => s + (x.price ?? 0), 0) : null);
    const segments: OptionSegment[] = parts.map(x => ({
      from: x.from, to: x.to, mode: x.mode, depDate: x.dateFrom, depTime: x.depTime, arrDate: addDays(x.dateFrom, x.arrDayShift ?? 0), arrTime: x.arrTime,
      carrier: x.carrier, flight: x.transfer ? undefined : x.notes?.match(/lot ([A-Z0-9]{2} ?\d{1,4})/)?.[1],
      transfer: x.transfer || undefined, price: x.transfer ? x.price : undefined, links: x.transfer && x.links.length ? x.links : undefined,
    }));
    const lastArr = addDays(last.dateFrom, last.arrDayShift ?? 0);
    const o: Option = {
      ...first, id: first.id, to: last.to, mode: 'flight', dateTo: first.dateFrom, arrTime: last.arrTime,
      arrDayShift: diffDays(first.dateFrom, lastArr) || undefined, stops: flights.length - 1,
      via: [...new Set(parts.slice(1).map(x => x.from))],
      price: total, priceHistory: total != null ? [{ at: first.createdAt, price: total }] : [],
      carrier: [...new Set(flights.map(x => x.carrier).filter(Boolean))].join(' + ') || undefined,
      notes: `bilet ${first.from} → ${last.to}${parts.some(x => x.transfer) ? ' · zmiana lotniska' : ''}`,
      segments, selfTransfer: first.ticket!.selfTransfer || parts.some(x => x.transfer) || undefined,
      ticket: undefined, transfer: undefined,
    };
    merged.push(o);
    for (const x of parts) replaced.set(x.id, o.id);
    replaced.set('ticket:' + tid, o.id);
  }
  const fix = (id?: string) => (id && replaced.has(id) ? replaced.get(id)! : id);
  return {
    ...b,
    options: [...b.options.filter(o => !o.ticket), ...merged],
    trips: b.trips.map(t => ({
      ...t,
      stops: t.stops ? t.stops.map(st => (st.optionId ? { ...st, optionId: fix(st.optionId) } : st)) : t.stops,
      loopPin: t.loopPin ? { ...t.loopPin, optionId: fix(t.loopPin.optionId)! } : t.loopPin,
    })),
  };
}

/** Migracja nigdy nie może zgubić danych: przy błędzie zostaje stary zapis, a przed zmianą robimy kopię. */
function safeMergeTickets(b: Board): Board {
  if (!b.options.some(o => o.ticket)) return b;
  try {
    const next = mergeTickets(b);
    try { localStorage.setItem(`trapp-backup-${b.id}`, JSON.stringify({ at: new Date().toISOString(), board: b })); } catch { /* brak miejsca */ }
    return next;
  } catch (e) {
    console.error('Nie udało się połączyć starych biletów – zostawiam dane bez zmian', e);
    return b;
  }
}

/** Aktywny projekt jako hook. */
export function useBoard(): Board {
  return useData(s => s.boards.find(b => b.id === s.activeId) ?? s.boards[0]);
}

/** Funkcja przeliczająca cenę opcji (z bagażem) na walutę bazową. */
export function usePriceFn() {
  const rates = useData(s => s.rates);
  const cur = useData(s => s.settings.currency);
  return (o: Option): number | null =>
    o.price == null ? null : convert(o.price + (o.baggage ?? 0) + segmentExtras(o), o.currency, cur, rates);
}

// ——— Stan interfejsu (nie zapisywany) ———

export type Tab = 'flights' | 'trips' | 'explore' | 'settings';

export interface GhostEdge {
  from: string;
  to: string;
  price: number;
  date: string;
  link?: string;
  airline?: string;
  transfers?: number;
}

export interface Toast { id: string; text: string; action?: { label: string; run: () => void } }

interface UIState {
  tab: Tab;
  setTab: (t: Tab) => void;
  /** Zaznaczona krawędź grafu: "FROM>TO". */
  pair: string | null;
  setPair: (p: string | null) => void;
  city: string | null;
  setCity: (c: string | null) => void;
  hoverOption: string | null;
  setHoverOption: (id: string | null) => void;
  /** Edytowany lot: z `id` – istniejący, bez – nowy (opcjonalnie z wypełnionymi polami). */
  editing: Partial<Option> | null;
  setEditing: (o: Partial<Option> | null) => void;
  bulkText: string | null;
  setBulkText: (t: string | null) => void;
  ghosts: GhostEdge[];
  setGhosts: (g: GhostEdge[]) => void;
  previewLegs: TripLeg[] | null;
  setPreviewLegs: (l: TripLeg[] | null) => void;
  timelineOpen: boolean;
  setTimelineOpen: (v: boolean) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  monthFilter: string | null;
  setMonthFilter: (m: string | null) => void;
  /** Wybrana grupa lotów: id, NO_GROUP albo null (wszystkie). */
  group: string | null;
  setGroup: (g: string | null) => void;
  toasts: Toast[];
  toast: (text: string, action?: Toast['action']) => void;
  dismiss: (id: string) => void;
  flyTo: { codes: string[]; n: number } | null;
  focus: (codes: string[]) => void;
  /** Tryb „połącz 2 miasta”: null = wyłączony, inaczej wybrane dotąd lotniska (0–2). */
  pick: string[] | null;
  setPick: (p: string[] | null) => void;
  /** Pokazuj na mapie bezpośrednie połączenia otwartego lotniska. */
  showRoutes: boolean;
  setShowRoutes: (v: boolean) => void;
  /** Dodaje lotnisko do wyboru (trzecie kliknięcie zaczyna od nowa). */
  pickAdd: (code: string) => void;
  /** Mini-okienko lotniska na mapie. */
  peek: string | null;
  setPeek: (c: string | null) => void;
  /** Planowanie na mapie: kliknięcia w miasta dopisują je do aktywnej trasy. */
  planning: boolean;
  setPlanning: (v: boolean) => void;
  filter: MapFilter;
  setFilter: (f: Partial<MapFilter>) => void;
  compareOpen: boolean;
  setCompareOpen: (v: boolean) => void;
}

export interface MapFilter {
  direct: boolean;
  schengen: boolean;
  /** Rodziny przewoźników (np. 'Ryanair', 'Wizz Air'); puste = wszyscy. */
  carriers: string[];
  /** Zakres dat (RRRR-MM-DD, puste = bez ograniczenia). */
  from: string;
  to: string;
  /** Ukryj loty, których termin już minął. */
  hidePast: boolean;
}

export const NO_GROUP = '__none';

export const useUI = create<UIState>((set, get) => ({
  tab: 'flights',
  setTab: tab => set({ tab, sidebarOpen: true }),
  pair: null,
  setPair: pair => set({ pair }),
  city: null,
  setCity: city => set({ city }),
  hoverOption: null,
  setHoverOption: hoverOption => set({ hoverOption }),
  editing: null,
  setEditing: editing => set({ editing }),
  bulkText: null,
  setBulkText: bulkText => set({ bulkText }),
  ghosts: [],
  setGhosts: ghosts => set({ ghosts }),
  pick: null,
  setPick: pick => set({ pick, peek: null, planning: pick ? false : get().planning }),
  showRoutes: true,
  setShowRoutes: showRoutes => set({ showRoutes }),
  pickAdd: code => {
    const p = get().pick ?? [];
    if (p.length === 1 && p[0] === code) return;
    // trzecie kliknięcie zmienia cel (łatwo porównać kilka kierunków z tego samego miasta)
    if (p.length >= 2) { if (code !== p[0]) set({ pick: [p[0], code] }); return; }
    set({ pick: [...p, code] });
  },
  peek: null,
  setPeek: peek => set({ peek }),
  planning: false,
  setPlanning: planning => set({ planning, pick: planning ? null : get().pick, peek: null }),
  filter: { direct: false, schengen: false, carriers: [], from: '', to: '', hidePast: true },
  setFilter: f => set({ filter: { ...get().filter, ...f } }),
  compareOpen: false,
  setCompareOpen: compareOpen => set({ compareOpen }),
  previewLegs: null,
  setPreviewLegs: previewLegs => set({ previewLegs }),
  timelineOpen: true,
  setTimelineOpen: timelineOpen => set({ timelineOpen }),
  sidebarOpen: true,
  setSidebarOpen: sidebarOpen => set({ sidebarOpen }),
  monthFilter: null,
  setMonthFilter: monthFilter => set({ monthFilter, filter: { ...get().filter, from: '', to: '' } }),
  group: null,
  setGroup: group => set({ group }),
  toasts: [],
  toast: (text, action) => {
    const id = uid();
    set({ toasts: [...get().toasts.slice(-3), { id, text, action }] });
    setTimeout(() => get().dismiss(id), action ? 7000 : 3500);
  },
  dismiss: id => set({ toasts: get().toasts.filter(t => t.id !== id) }),
  flyTo: null,
  focus: codes => set({ flyTo: { codes, n: Date.now() } }),
}));

/** Dopisuje miasto do aktywnej trasy (tworzy trasę, jeśli żadna nie jest wybrana). */
export function planAdd(code: string) {
  const d = useData.getState();
  let id = d.activeTripId;
  if (!id || !d.board().trips.some(t => t.id === id)) id = d.addTrip();
  d.addStop(id, code);
  const ui = useUI.getState();
  if (ui.tab !== 'trips') ui.setTab('trips');
}
