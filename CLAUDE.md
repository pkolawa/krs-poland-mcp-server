# KRS Poland MCP Server

Serwer MCP udostępniający dane z publicznego API Krajowego Rejestru Sądowego (KRS) Ministerstwa Sprawiedliwości.

## Architektura

- TypeScript + SDK MCP v2 (`@modelcontextprotocol/server`), transport stdio: `serveStdio(createServer)` w `src/index.ts`.
  `createServer()` (`src/server.ts`) to fabryka wywoływana raz na połączenie; obsługuje klientów z handshake'iem
  `initialize` (MCP 2025-06-18 / 2025-11-25) i MCP 2026-07-28. Narzędzia trzymają kształty Zod (`schema`),
  `z.object()` owija je przy rejestracji. Serwer kończy pracę, gdy klient zamknie stdin
- Sześć narzędzi MCP: odpis aktualny (`Get_Current_KRS_Record`), pełny (`Get_Full_KRS_Record`),
  kontrola statusu z sygnałami ostrzegawczymi (`Check_KRS_Status`), karta podmiotu (`Get_KRS_Entity_Profile`),
  historia wpisów (`Get_KRS_Entry_History`) i obserwowane podmioty (`Check_KRS_Watchlist`: które z ≤50 numerów KRS miały wpis w danym dniu/zakresie ≤31 dni)
- HTTP client: retry (5s/10s backoff – z 10 s timeoutu na próbę mieści się w 60 s timeoutu klienta MCP) tylko dla
  5xx/408/429/błędów sieci; po wyczerpaniu prób `error` z `reason: unavailable`, bez kolejnego URL-a i rejestru.
  404 i 204 → `not_found` bez ponawiania.
  Kolejność URL: query params (działa), potem path params (obecnie zawsze 404 – zapas na zmianę routingu)
- Przerwa techniczna: API potrafi zwrócić HTTP 200 z `text/html` (strona „Przerwa techniczna”, 2026-11-20). Odpowiedź
  inna niż JSON → od razu `error` z `reason` (`maintenance` / `invalid_response`), bez retry, kolejnego URL-a i rejestru
  (ponawianie przekraczało 60 s timeoutu klienta MCP); ta strona z kodem błędu (5xx, 404, 403…) też – 404 z nią
  to nie „nie znaleziono”. Komunikaty narzędzi: `apiFailureMessage` (`src/tools/result.ts`)
- Odpis aktualny podmiotu wykreślonego zwraca 204 – wtedy jedynym źródłem jest odpis pełny (wpis „WYKREŚLENIE…”)
- Biuletyn (`/api/krs/Biuletyn/{RRRR-MM-DD}`): tablica numerów KRS bez zer wiodących, z duplikatami
  (jedna pozycja na zmianę). `fetchBulletin` normalizuje do 10 cyfr i deduplikuje; krótkie retry (2s/5s),
  404/204 to błąd (nie „brak zmian”). Dzień przyszły → `[]`. Parametry `godzinaOd`/`godzinaDo` są najpewniej ignorowane.
  Dzień w biuletynie bywa inny niż data ostatniego wpisu (np. wykreślenie) – stąd `wZakresie` w odpowiedzi
- Historii wpisów API nie wystawia – liczy ją `src/analysis/history.ts` z odpisu pełnego: wersja pola należy
  do wpisu z `nrWpisuWprow` (wprowadzenie) i `nrWpisuWykr` (wykreślenie). Pola elementu listy (członek zarządu,
  kod PKD, oddział) są składane w jedną zmianę; wersje wprowadzone i wykreślone tym samym wpisem są pomijane
  (zmiana netto zero). Odpowiedź ma budżet wartości (~4 tys. znaków), reszta trafia do liczników `pominieto`
- Cache w pamięci (`cached` w `src/utils/api.ts`): wyniki `ok` i `not_found` przez 10 min (`KRS_CACHE_TTL_SECONDS`, 0 = wyłączony),
  maks. 50 ostatnio używanych zapytań; błędy nie są zapamiętywane; równoległe zapytania o ten sam adres dzielą jedno.
  W testach cache czyści `src/test-setup.ts` przed każdym testem
- Prompt MCP `weryfikacja-kontrahenta` (`src/prompts/counterpartyCheck.ts`): karta → status → historia 12 mies. → raport
- CI (`.github/workflows/tests.yml`): lint, typecheck, testy i build na Node 22 i 24 + testy integracyjne;
  `krs-api-integration.yml` codziennie. `engines` deklaruje Node ≥ 22 (SDK v2 wymaga ≥ 20, a Node 20 nie jest już
  wspierany); zbudowany serwer sprawdzony na 24 i 26
- `overrides` w `package.json` wymuszają załatane `glob` (≥ 14.0.2) i `minimatch` (≥ 11.0.1) w narzędziach
  deweloperskich (Jest, ESLint) – do usunięcia, gdy te pakiety same przejdą na nowe wersje. `deepmerge` (Jest)
  nie ma poprawki – niska waga, łączy tylko lokalną konfigurację
- TypeScript 6: `types: ["node", "jest"]` w `tsconfig.json` (domyślnie pusta lista); ts-jest kompiluje do
  CommonJS z `moduleResolution: "Bundler"` (`Node`/node10 jest przestarzałe)
- Build: esbuild do jednego pliku ESM (`build/index.mjs`, target node22); `@modelcontextprotocol/server` i `zod` (v4) są external –
  instalowane z `dependencies`, dzięki czemu serwer i SDK używają tej samej kopii zod

## Komendy

- `npm run build` — unit tests + esbuild bundle
- `npm run test:unit` — testy unit (mockowany fetch)
- `npm run test:integration` — testy z prawdziwym API KRS
- `npm run lint` — ESLint 10 (flat config `eslint.config.mjs`): `src/`, `scripts/`, `build.mjs`
- `npm run typecheck` — TypeScript strict mode

## Wydawanie wersji

1. `npm version patch|minor|major` — hook `version` uruchamia `scripts/sync-version.mjs`
   (aktualizuje `src/server.ts` i `server.json`), tworzy commit i tag.
2. `npm publish` — reszta dzieje się automatycznie:
   - `prepublishOnly`: preflight (sync wersji, blokada duplikatu na npm) → lint → typecheck
     → build → weryfikacja `build/index.mjs`
   - `postpublish`: `git push --follow-tags` + `mcp-publisher publish`
3. Ręcznie zostaje jeden krok, który `postpublish` wypisuje na końcu: przy wydaniu z `main` (po merge'u PR `dev` → `main`)
   przewinięcie `dev` do `main`; przy wydaniu z innej gałęzi – PR do `main`.

Wymagane logowania: `npm login` oraz `mcp-publisher login github` (token rejestru wygasa).

## Konwencje

- Walidacja inputów przez Zod – wspólne schematy w `src/schemas/krs.ts`; rejestr jest opcjonalny we wszystkich
  narzędziach (bez niego sprawdzane są kolejno P i S)
- Każde narzędzie ma `annotations: { readOnlyHint: true, openWorldHint: true }`
- `title` narzędzia to czytelna nazwa dla ludzi po angielsku, zaczynająca się od „KRS” (np. „KRS status and risk signals”),
  a nie slug – klienci MCP pokazują ją zamiast `name`; pilnuje tego test w `src/server.test.ts`
- Wyniki narzędzi przez `structuredResult` / `textResult` / `errorResult` (`src/tools/result.ts`): `isError: true`
  tylko przy niepowodzeniu (błąd API, niepoprawne wejście); „nie znaleziono” to zwykła odpowiedź
- Narzędzia analityczne (status, karta, historia, watchlist) mają `outputSchema` (`src/schemas/output.ts`) i zwracają
  `structuredContent`; tekst to opis, pusta linia i ten sam JSON bez wcięć. Pole `wynik` odróżnia warianty
  (`raport`/`karta`/`lista`/`wpis`/`brak_wpisu`/`nie_znaleziono`), watchlist ma jeden kształt. SDK sprawdza
  `structuredContent` ze schematem przy każdym udanym wywołaniu – niezgodność zamienia odpowiedź w błąd, więc nowe pole
  raportu trzeba dopisać do schematu (testy: `expectStructuredResult` z `src/test-utils.ts` wykrywa pola spoza schematu).
  Surowe odpisy (`Get_Current_KRS_Record`, `Get_Full_KRS_Record`) zwracają tylko tekst z JSON-em API
- API KRS: `https://api-krs.ms.gov.pl/api/krs/{typ}/{krs}?rejestr={P|S}&format=json`
- Odpis aktualny: nagłówek `naglowekA`, pola proste; ostatni wpis tylko jako `numer/data/sygnatura/sąd…OstatniegoWpisu`
  (bez opisu – opis wpisu ma tylko odpis pełny). Odpis pełny: `naglowekP` z listą `wpis`,
  pola jako tablice wersji z `nrWpisuWprow`/`nrWpisuWykr`. Puste pola API zwraca jako `{}`/`[]`
- Dane osobowe (imiona, nazwiska, PESEL) są w API zamaskowane, ale np. `dataUrodzenia` już nie. Narzędzia
  analityczne (status, karta, historia, watchlist) nie zwracają danych osób fizycznych – tylko funkcje, nazwy
  wyłącznie dla podmiotów prawnych (`withoutPersonalData` w `src/analysis/values.ts`). Surowe odpisy
  (`Get_Current_KRS_Record`, `Get_Full_KRS_Record`) zwracają dane tak, jak podaje je API
- Surowe odpisy idą jako JSON bez wcięć (wcięcia podwajają odpis pełny dużej spółki: ~430 tys. → ~210 tys. znaków).
  Parametr `dzialy` (1–6) zostawia wybrane działy; w odpisie pełnym `selectSections` zawęża też `naglowekP.wpis`
  do wpisów, do których odwołują się `nrWpisuWprow`/`nrWpisuWykr` tych działów. Odpisu z cache nie modyfikuje
- Status NIP: `dzial1.danePodmiotu.identyfikatory` ma `statusNip` i `dataDecyzji` (yyyy-mm-dd) tylko po decyzji
  urzędu skarbowego; zmiana wchodzi do KRS zwykłym wpisem. `UCHYLONY` (fikcyjny adres, art. 8c ust. 4 ustawy
  o ewidencji podatników) → sygnał krytyczny; `UNIEWAŻNIONY` (podmiotom z KRS tylko przy wielokrotnym nadaniu,
  art. 8c ust. 2a) → ostrzeżenie; `PRZYWRÓCONY` → informacja; inna wartość → ostrzeżenie `NIP_STATUS`
- Numer KRS: 10 cyfr zaczynających się od 0, rejestr: P (przedsiębiorców) lub S (stowarzyszeń)

## Struktura plików

```
src/index.ts        — entrypoint
src/server.ts       — fabryka serwera (createServer) i rejestracja narzędzi; server.test.ts sprawdza je przez
                      klienta MCP (`@modelcontextprotocol/client`, InMemoryTransport), bez prywatnych pól SDK
src/tools/          — handlery narzędzi MCP (extract.ts: fabryka narzędzi odpisu aktualnego/pełnego i filtr działów;
                      checkStatus.ts eksportuje też lookupEntityStatus,
                      używany przez watchlist.ts)
src/schemas/krs.ts  — wspólne schematy Zod (numer KRS, opcjonalny rejestr) i registersToCheck (P, potem S)
src/schemas/output.ts — schematy wyjścia (outputSchema) narzędzi analitycznych
src/analysis/       — analiza odpisu (status.ts: sygnały z działów 2–6, wykreślenie;
                      history.ts: lista wpisów i zmiany wprowadzone przez wpis;
                      profile.ts: karta podmiotu; values.ts: odczyt pól z pustymi `{}`/`[]`)
src/types/krs.ts    — interfejsy odpowiedzi API KRS
src/utils/api.ts    — HTTP client (fetchKrs → ok / not_found / error), fetchKrsExtractFromRegisters, fetchBulletin
src/utils/format.ts — nagłówek, odczyt nazwy/numeru/ostatniego wpisu z odpisu aktualnego i pełnego
src/utils/concurrency.ts — mapWithConcurrency (mała współbieżność zapytań do API)
src/prompts/         — prompty MCP (counterpartyCheck.ts: weryfikacja kontrahenta)
src/test-setup.ts   — setup Jest (czyszczenie cache przed każdym testem)
src/test-utils.ts   — atrapy odpowiedzi fetch do testów (jsonResponse, htmlResponse ze stroną „Przerwa techniczna”)
                      i expectStructuredResult (structuredContent zgodny z outputSchema i z JSON-em w tekście)
```

@TODO.md
