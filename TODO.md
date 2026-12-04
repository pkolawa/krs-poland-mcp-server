# TODO

> Wygenerowano przez /recognize — 2026-05-17
> Fokus: jakość kodu

## Krytyczne
- [x] Wyekstrahować wspólny schemat Zod (KRS + rejestr) do `src/schemas/krs.ts` — duplikacja w `currentExtract.ts` i `fullExtract.ts`

## Ważne
- [x] Stworzyć generyczną fabrykę tool handlerów w `src/tools/` — `currentExtract.ts` i `fullExtract.ts` to prawie identyczne pliki, różnią się tylko typem odpisu i tekstem
- [x] Rozbudować interfejs `KrsExtract` w `src/types/krs.ts` — dodać sekcje `odpis.dane.dzial1-6` na podstawie faktycznej struktury API zamiast `[key: string]: unknown`
- [x] Zsynchronizować wersję w `src/server.ts` z `package.json` — rozwiązane hookiem `version` (`scripts/sync-version.mjs`), preflightem i testem w `src/server.test.ts`
- [x] Usunąć puste `_meta: {}` z odpowiedzi w `src/tools/currentExtract.ts` i `fullExtract.ts`
- [x] Dodać testy unit dla `src/utils/format.ts` — edge cases: brak danych, puste obiekty, tylko `nazwa`

## Drobne usprawnienia
- [x] Dodać test rejestracji narzędzi MCP w `src/server.ts`
- [x] Rozważyć lepsze formatowanie odpowiedzi — wyciąganie kluczowych danych (nazwa, NIP, adres, zarząd) zamiast zwracania surowego JSON — `Get_KRS_Entity_Profile`

## Kolejne kroki (zweryfikowane 2026-11-13)
- [x] Migracja ESLint 8 → 9/10 (flat config) — ESLint 8 nie jest już wspierany; usunie też podatności w devDependencies — ESLint 10 w 1.5.1
- [x] `Check_KRS_Status`: sygnał dla `statusNip: "UCHYLONY"` (API podaje status i datę decyzji; dziś widać go tylko w karcie podmiotu) — `NIP_UCHYLONY` (krytyczny), `NIP_UNIEWAZNIONY`, `NIP_PRZYWROCONY`
- [ ] Zasoby MCP (resources) z odpisami, np. `krs://P/0000019193/aktualny`
- [ ] Porównanie kilku podmiotów (karta/status obok siebie)
- [x] Filtr działów dla `Get_Full_KRS_Record` (np. tylko `dzial2`) – odpis pełny dużej spółki ma setki tysięcy znaków — parametr `dzialy` w obu narzędziach odpisu, JSON bez wcięć

## Wersja 2.0.0
- [x] Migracja na SDK MCP v2 (`@modelcontextprotocol/server` 2.4) i `engines` Node ≥ 22 – Node 18 i 20 są po końcu wsparcia
- [x] Ustrukturyzowane odpowiedzi (`outputSchema` + `structuredContent`) w narzędziach analitycznych; tekst bez JSON-a z wcięciami — `src/schemas/output.ts`, pole `wynik`
- [x] Czytelne tytuły narzędzi (`title` to dziś slugi, np. `get-krs-current-extract`) — np. „KRS status and risk signals”
- [x] Przerwa techniczna API KRS (200 ze stroną HTML „Przerwa techniczna”) – rozpoznać i od razu zwrócić błąd zamiast
      ponawiać po 30 s i 60 s (klient MCP przerywa wywołanie po 60 s) — błąd po jednym zapytaniu, narzędzia mówią o przerwie
