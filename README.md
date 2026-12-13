# Trapp – graf tanich lotów

Aplikacja do planowania podróży „samolotem od miasta do miasta”. Zbierasz tanie loty (i autobusy) jako
**graf na mapie**: każda linia to połączenie z ceną i datami. Potem łączysz je w trasy z pobytem po 2–4 dni w każdym mieście.

## Uruchomienie

```powershell
npm install
npm run dev
```

Otwórz http://localhost:5199. Bez konta dane zapisują się tylko w przeglądarce (localStorage).

## Konto i baza danych (Supabase)

Po zalogowaniu wszystkie projekty, loty, trasy, grupy i ustawienia zapisują się na koncie w bazie Supabase
(darmowy plan wystarcza). Lokalna kopia w przeglądarce zostaje, więc aplikacja działa też bez internetu.

1. Załóż konto na https://supabase.com i utwórz projekt (**New project**, region np. Frankfurt / `eu-central-1`).
2. **SQL Editor → New query**: wklej całą zawartość pliku `supabase/schema.sql` i kliknij **Run**.
   Powstanie tabela `user_state` (jeden wiersz na użytkownika) z zabezpieczeniem: każdy widzi tylko swoje dane,
   oraz `user_state_history` z ostatnimi 30 kopiami zapasowymi.
3. **Authentication → URL Configuration**: w **Site URL** wpisz `http://localhost:5199`
   (i dodaj go w **Redirect URLs**) – stąd będą linki potwierdzające i do zmiany hasła.
4. **Project Settings → API**: skopiuj **Project URL** i klucz **anon public** (albo **publishable**).
   Skopiuj `.env.example` jako `.env.local` i wklej oba:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   Klucz anon jest publiczny z założenia – dane chroni Row Level Security. **Nie** wklejaj klucza `service_role`.
5. Uruchom ponownie `npm run dev`. Pojawi się ekran logowania. Przy pierwszym logowaniu loty zapisane dotąd
   w przeglądarce trafiają na konto.

Synchronizacja: każda zmiana idzie do bazy ~1,5 s po edycji; inne urządzenie pobiera zmiany, gdy wrócisz do jego karty
(albo co minutę). Gdy ten sam projekt zmieniono w dwóch miejscach, wygrywa nowsza wersja całego projektu.
Token Travelpayouts zostaje tylko w przeglądarce.

Wersja produkcyjna: `npm run build`, potem `npm run preview` (http://localhost:4199). Serwer podglądu przekazuje
zapytania do Travelpayouts i kursów walut, bo te API nie pozwalają na zapytania prosto z przeglądarki.

## Co potrafi

- **Wklejanie linków** (przycisk albo `Ctrl+V` w dowolnym miejscu), wiele naraz: Skyscanner (także cały miesiąc jako okres),
  Google Flights, Kiwi, Ryanair, Wizz Air, Kayak/momondo, Azair, eSky, FlixBus. Działają też opisy tekstowe,
  np. `Kraków → Neapol 12.11 79 zł`.
- **Mapa-graf**: łuki w kolorze ceny (zielony = tanio), etykiety z ceną, liczbą terminów i datami; autobusy przerywaną linią.
- **Oś czasu**: każdy lot to pasek na swoim dniu albo w całym okresie, w którym jest tani.
- **Trasy**: klikasz loty na osi czasu, a aplikacja podświetla tylko te, które pasują do pobytu (min–max dni) i dojazdu
  do sąsiedniego lotniska (np. przylot do Bari, wylot z Neapolu). Liczy koszty (loty, bagaż, noclegi, dojazdy),
  pokazuje ostrzeżenia (konflikty dat, nocne przyloty, przesiadki na osobnych biletach, kraje spoza Schengen),
  eksportuje do kalendarza (.ics), tekstu i linku.
- **Automatyczny planer**: przeszukuje cały graf i układa trasy (start, okno dat, liczba odcinków, budżet,
  kraje do odwiedzenia, powrót do startu); sortowanie po cenie, liczbie krajów, długości i cenie za dzień.
- **Odkrywanie**: najtańsze kierunki z miasta i kalendarz cen na każdy dzień (Travelpayouts, darmowy token),
  linki „dokądkolwiek” do Skyscannera, Google Flights, Kiwi i Azair, lotniska w pobliżu.
- **Karta miasta**: opis i atrakcje z Wikipedii, pogoda w terminie pobytu (Open-Meteo), lotniska w promieniu, koszt noclegu.
- Wiele projektów, cofanie zmian (`Ctrl+Z` / `Ctrl+Y`), eksport i import JSON, udostępnianie projektu linkiem, kilka walut.

## Token Travelpayouts (opcjonalny)

1. Załóż konto na https://www.travelpayouts.com/ i dołącz do programu Aviasales.
2. Skopiuj token API z profilu i wklej go w **Ustawienia → Automatyczne ceny**.

Ceny z tego API pochodzą z ostatnich wyszukiwań innych osób, więc przed zakupem trzeba je sprawdzić w wyszukiwarce.

## Dane

- Lotniska: OurAirports (domena publiczna); odświeżenie: `npm run data`
- Mapa: CARTO / OpenStreetMap · opisy: Wikipedia · pogoda: Open-Meteo · kursy walut: Frankfurter (EBC)

## Testy

```powershell
npm test
```
