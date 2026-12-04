import { z } from "zod";

/**
 * Schematy wyjścia narzędzi analitycznych (`outputSchema` w MCP). Narzędzie zwraca te dane jako `structuredContent`,
 * a w tekście – opis i ten sam JSON. SDK sprawdza `structuredContent` z tym schematem przy każdym udanym wywołaniu,
 * więc schemat musi przepuścić każdą odpowiedź (błędy – `isError` – nie mają `structuredContent`).
 *
 * Każde nowe pole raportu trzeba dopisać do schematu: sprawdzenie Zod po stronie serwera przepuszcza nieznane pola,
 * ale schemat JSON ogłaszany w `tools/list` ma `additionalProperties: false`, a klient MCP sprawdza nim odpowiedź.
 * Typy raportów z `src/analysis/` muszą dać się
 * przypisać do typów z tych schematów – pilnuje tego kompilator w miejscach, gdzie narzędzia budują wynik.
 * Pole `wynik` odróżnia warianty odpowiedzi jednego narzędzia (np. raport albo „nie znaleziono”).
 */

const rejestr = z.enum(["P", "S"]);

/** Data z API KRS (dd.mm.yyyy) albo `null`, gdy jej brak. */
const date = z.string().nullable();

const statusAssessment = z
  .enum(["BRAK_SYGNALOW", "OSTRZEZENIA", "KRYTYCZNE", "WYKRESLONY", "NIEUSTALONA"])
  .describe("Ocena: BRAK_SYGNALOW, OSTRZEZENIA, KRYTYCZNE, WYKRESLONY (podmiot wykreślony z rejestru) albo NIEUSTALONA");

const record = z.record(z.string(), z.unknown());
const stringRecord = z.record(z.string(), z.string());

const notFound = z.object({
  wynik: z.literal("nie_znaleziono"),
  krs: z.string(),
  sprawdzoneRejestry: z.array(rejestr),
  uwagi: z.array(z.string()).optional(),
});

// Check_KRS_Status

const signal = z.object({
  kod: z.string().describe("Kod sygnału, np. LIKWIDACJA, UPADLOSC, NIP_UCHYLONY"),
  waga: z.enum(["krytyczny", "ostrzezenie", "informacja"]),
  dzial: z.number().int().optional().describe("Dział odpisu, z którego pochodzi sygnał"),
  opis: z.string(),
  szczegoly: record.optional(),
});

export const statusReportSchema = z.object({
  krs: z.string(),
  rejestr,
  nazwa: z.string().nullable(),
  formaPrawna: z.string().nullable(),
  ocena: statusAssessment,
  podsumowanie: z.string(),
  stanZDnia: date,
  dataRejestracjiWKRS: date,
  dataOstatniegoWpisu: date,
  sygnaly: z.array(signal),
  sprawozdaniaFinansowe: z
    .object({
      ostatnieZlozone: z.object({ zaOkres: z.string(), dataZlozenia: date }).nullable(),
      oczekiwaneZaRokObrotowyDo: z.string(),
    })
    .optional(),
  uwagi: z.array(z.string()),
});

export const statusOutputSchema = z.discriminatedUnion("wynik", [
  statusReportSchema.extend({ wynik: z.literal("raport") }),
  notFound,
]);
export type StatusOutput = z.infer<typeof statusOutputSchema>;

// Get_KRS_Entity_Profile

export const profileReportSchema = z.object({
  krs: z.string(),
  rejestr,
  nazwa: z.string().nullable(),
  formaPrawna: z.string().nullable(),
  identyfikatory: stringRecord.describe("NIP, REGON, status NIP i data decyzji, jeśli KRS je podaje"),
  stanZDnia: date,
  dataRejestracjiWKRS: date,
  status: z.object({ ocena: statusAssessment, podsumowanie: z.string(), sygnaly: z.array(z.string()) }),
  siedziba: z.string().optional(),
  adres: z.string().optional(),
  kontakt: stringRecord.optional(),
  kapital: stringRecord.optional(),
  reprezentacja: record.optional(),
  organNadzoru: z.array(z.object({ nazwa: z.string(), liczbaCzlonkow: z.number().int() })).optional(),
  wlasciciele: record.optional(),
  dzialalnosc: record.optional(),
  organizacja: record.optional(),
  inne: record.optional(),
  uwagi: z.array(z.string()),
});

export const profileOutputSchema = z.discriminatedUnion("wynik", [
  profileReportSchema.extend({ wynik: z.literal("karta") }),
  notFound,
]);
export type ProfileOutput = z.infer<typeof profileOutputSchema>;

// Get_KRS_Entry_History

const entryRef = z.object({ numerWpisu: z.number().int(), dataWpisu: date });

export const entryListSchema = z.object({
  krs: z.string(),
  rejestr,
  nazwa: z.string().nullable(),
  stanZDnia: date,
  liczbaWpisow: z.number().int(),
  pierwszyWpis: entryRef.nullable(),
  ostatniWpis: entryRef.nullable(),
  filtr: z.object({ odDaty: z.string().optional(), limit: z.number().int() }),
  pominieto: z.number().int().describe("Wpisy spełniające filtr, ale pominięte z powodu limitu (starsze niż zwrócone)"),
  wpisy: z.array(
    z.object({
      numerWpisu: z.number().int(),
      dataWpisu: date,
      opis: z.string().nullable(),
      sygnatura: z.string().optional(),
      dataUprawomocnienia: z.string().optional(),
      zmienionePola: z.array(z.string()).describe("Ścieżki pól w `dane` bez indeksów list, np. dzial2.reprezentacja.sklad"),
    })
  ),
  uwagi: z.array(z.string()),
});

export const entryChangesSchema = z.object({
  krs: z.string(),
  rejestr,
  nazwa: z.string().nullable(),
  wpis: z.object({
    numerWpisu: z.number().int(),
    dataWpisu: date,
    opis: z.string().nullable(),
    sygnatura: z.string().optional(),
    sad: z.string().optional(),
    dataUprawomocnienia: z.string().optional(),
  }),
  poprzedniWpis: z.number().int().nullable(),
  nastepnyWpis: z.number().int().nullable(),
  zmiany: z.array(
    z.object({
      pole: z.string(),
      wprowadzono: z.array(z.unknown()).optional(),
      wykreslono: z.array(z.unknown()).optional(),
      zmieniono: z
        .array(z.object({ dotyczy: z.unknown().optional(), przed: z.unknown().optional(), po: z.unknown().optional() }))
        .optional(),
      pominieto: z.number().int().optional(),
    })
  ),
  pominietoWartosci: z.number().int(),
  uwagi: z.array(z.string()),
});

export const entryHistoryOutputSchema = z.discriminatedUnion("wynik", [
  entryListSchema.extend({ wynik: z.literal("lista") }),
  entryChangesSchema.extend({ wynik: z.literal("wpis") }),
  z.object({
    wynik: z.literal("brak_wpisu"),
    krs: z.string(),
    rejestr,
    numerWpisu: z.number().int(),
    ostatniNumerWpisu: z.number().int().nullable().describe("Wpisy mają numery od 1 do tej wartości"),
  }),
  notFound,
]);
export type EntryHistoryOutput = z.infer<typeof entryHistoryOutputSchema>;

// Check_KRS_Watchlist

export const watchlistOutputSchema = z.object({
  zakres: z.object({ od: z.string(), do: z.string(), liczbaDni: z.number().int() }),
  liczbaPodmiotow: z.number().int(),
  zmiany: z.array(
    z.object({
      krs: z.string(),
      nazwa: z.string().nullable().optional(),
      rejestr: rejestr.optional(),
      dni: z.array(z.string()).describe("Dni z zakresu, w których numer był w biuletynie (RRRR-MM-DD)"),
      ostatniWpis: z
        .object({
          numer: z.number().int().nullable(),
          data: date,
          opis: z.string().optional(),
          sygnatura: z.string().optional(),
          sad: z.string().optional(),
          dataUprawomocnienia: z.string().optional(),
          wZakresie: z.boolean().nullable(),
        })
        .nullable()
        .optional(),
      ocena: statusAssessment.optional(),
      podsumowanie: z.string().optional(),
      blad: z.string().optional(),
    })
  ),
  bezZmian: z.array(z.string()),
  niepobraneDni: z.array(z.object({ data: z.string(), blad: z.string() })),
  uwagi: z.array(z.string()),
});
export type WatchlistOutput = z.infer<typeof watchlistOutputSchema>;
