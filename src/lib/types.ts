export type Mode = 'flight' | 'bus' | 'train' | 'ferry' | 'car';

export interface PricePoint {
  at: string; // ISO datetime
  price: number;
}

/** Jedna znaleziona opcja przejazdu (lot, autobus…) – krawędź grafu. */
export interface Option {
  id: string;
  from: string; // kod IATA
  to: string;
  mode: Mode;
  /** Pierwszy możliwy dzień wylotu (YYYY-MM-DD). */
  dateFrom: string;
  /** Ostatni możliwy dzień wylotu. Równy dateFrom dla konkretnego terminu. */
  dateTo: string;
  depTime?: string; // HH:MM
  arrTime?: string; // HH:MM
  /** O ile dni po wylocie jest przylot (lot nocny = 1). */
  arrDayShift?: number;
  /** Liczba przesiadek (0 = bezpośredni, brak = nie wiadomo). */
  stops?: number;
  /** Lotniska przesiadkowe, jeśli znane. */
  via?: string[];
  price: number | null;
  currency: string;
  carrier?: string;
  links: string[];
  notes?: string;
  /** Dodatkowy koszt bagażu w tej samej walucie co cena. */
  baggage?: number;
  starred?: boolean;
  /** Grupa (folder), do której należy lot. */
  group?: string;
  /** Odcinki biletu z przesiadkami (loty i przejazdy przy zmianie lotniska), jeśli znane. */
  segments?: OptionSegment[];
  /** Przesiadka na własne ryzyko (osobne rezerwacje / zmiana lotniska). */
  selfTransfer?: boolean;
  /** @deprecated stary zapis: bilet rozbity na osobne opcje – przenoszony do `segments` przy wczytaniu. */
  ticket?: TicketPart;
  /** @deprecated stary zapis przejazdu w rozbitym bilecie. */
  transfer?: boolean;
  createdAt: string;
  checkedAt: string;
  priceHistory: PricePoint[];
}

/** Jeden odcinek biletu: lot albo przejazd lądem między lotniskami. */
export interface OptionSegment {
  from: string;
  to: string;
  mode: Mode;
  depDate?: string;
  depTime?: string;
  arrDate?: string;
  arrTime?: string;
  carrier?: string;
  flight?: string;
  /** Przejazd przy zmianie lotniska (do uzupełnienia przez użytkownika). */
  transfer?: boolean;
  /** Dodatkowy koszt odcinka (np. autobus między lotniskami) w walucie opcji. */
  price?: number | null;
  links?: string[];
}

export interface TicketPart {
  id: string;
  /** Kolejność w bilecie (od 0) i liczba odcinków. */
  leg: number;
  of: number;
  /** Cena całego biletu (w walucie odcinka). */
  total?: number | null;
  /** Przesiadka na własne ryzyko (osobne rezerwacje, „lot łączony”). */
  selfTransfer?: boolean;
}

export interface TripLeg {
  optionId: string;
  date: string; // wybrany dzień wylotu
}

/** Miasto na trasie. Odcinek prowadzi z poprzedniego przystanku do tego. */
export interface TripStop {
  code: string;
  /** Lot, którym docierasz tutaj – wybrany ręcznie. Brak = dobierany automatycznie z zapisanych lotów. */
  optionId?: string;
  /** Wybrany dzień wylotu na ten odcinek (dla lotów z okresem). */
  date?: string;
  /** „Muszę tu być” od–do (włącznie). */
  mustFrom?: string;
  mustTo?: string;
}

export type LoopMode = 'none' | 'start' | 'country';

export interface Trip {
  id: string;
  name: string;
  color: string;
  stops: TripStop[];
  /** Najwcześniejszy / najpóźniejszy dzień wylotu z pierwszego miasta. */
  startFrom?: string;
  startTo?: string;
  /** Powrót: do miasta startu albo dowolnego lotniska w kraju startu. */
  loop?: LoopMode;
  /** Ręcznie wybrany lot powrotny. */
  loopPin?: { optionId: string; date?: string };
  notes?: string;
}

/** Para miast do sprawdzenia w wyszukiwarkach. */
export interface WatchItem {
  id: string;
  from: string;
  to: string;
  /** YYYY-MM albo YYYY-MM-DD */
  when?: string;
  done?: boolean;
  createdAt: string;
}

export interface CityInfo {
  /** Koszt noclegu za noc w walucie bazowej. */
  nightly?: number;
  notes?: string;
}

export interface Board {
  id: string;
  name: string;
  options: Option[];
  trips: Trip[];
  /** Klucz: kod lotniska. */
  cities: Record<string, CityInfo>;
  watch?: WatchItem[];
  /** Grupy (foldery) lotów, np. „Japonia 2027”, „Weekendy”. */
  groups?: FlightGroup[];
  createdAt: string;
  /** Ostatnia zmiana (do synchronizacji między urządzeniami). */
  updatedAt?: string;
}

export interface FlightGroup {
  id: string;
  name: string;
  color: string;
}

export interface Settings {
  currency: string;
  tpToken: string;
  minStay: number;
  maxStay: number;
  transferKm: number;
  defaultNightly: number;
  staleDays: number;
  homeAirport: string;
  mapStyle: 'voyager' | 'light' | 'dark';
  theme: 'light' | 'dark';
  /** Wersja domyślnego wyglądu (do jednorazowej zmiany ustawień po aktualizacji). */
  uiRev?: number;
}
