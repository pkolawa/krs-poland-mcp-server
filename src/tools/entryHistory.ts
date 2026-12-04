import { z } from "zod";
import { fetchKrsExtractFromRegisters } from "../utils/api.js";
import { KrsExtract } from "../types/krs.js";
import { krsLookupInputSchema, Rejestr, registersToCheck } from "../schemas/krs.js";
import { plural } from "../analysis/status.js";
import {
  DEFAULT_ENTRY_LIMIT,
  describeEntry,
  EntryChanges,
  EntryList,
  getEntries,
  listEntries,
  MAX_ENTRY_LIMIT,
  parseDateInput,
} from "../analysis/history.js";
import { entryHistoryOutputSchema, EntryHistoryOutput } from "../schemas/output.js";
import { apiFailureMessage, errorResult, structuredResult } from "./result.js";

export interface EntryHistoryArgs {
  krs: string;
  rejestr?: Rejestr;
  odDaty?: string;
  numerWpisu?: number;
  limit?: number;
}


function entityLabel(report: { nazwa: string | null; krs: string; rejestr: Rejestr }): string {
  return `${report.nazwa ?? "Nieznana nazwa"} (KRS ${report.krs}, rejestr ${report.rejestr})`;
}

function listResult(list: EntryList) {
  const range =
    list.pierwszyWpis && list.ostatniWpis
      ? ` (pierwszy z ${list.pierwszyWpis.dataWpisu ?? "?"}, ostatni nr ${list.ostatniWpis.numerWpisu} z ${list.ostatniWpis.dataWpisu ?? "?"})`
      : "";
  const scope = list.filtr.odDaty ? ` od ${list.filtr.odDaty}` : "";
  const shown = list.wpisy.length
    ? `Pokazano ${plural(list.wpisy.length, "najnowszy wpis", "najnowsze wpisy", "najnowszych wpisów")}${scope}` +
      (list.pominieto
        ? `, pominięto ${plural(list.pominieto, "starszy", "starsze", "starszych")} (zwiększ limit lub zawęź odDaty)`
        : "") +
      ". Co zmienił konkretny wpis: podaj numerWpisu."
    : `Brak wpisów${scope}.`;
  const output: EntryHistoryOutput = { wynik: "lista", ...list };
  return structuredResult(`Historia wpisów – ${entityLabel(list)}\nWpisów w KRS: ${list.liczbaWpisow}${range}. ${shown}`, output);
}

function entryResult(changes: EntryChanges) {
  const { wpis } = changes;
  const output: EntryHistoryOutput = { wynik: "wpis", ...changes };
  return structuredResult(
    `Wpis nr ${wpis.numerWpisu} z ${wpis.dataWpisu ?? "?"} – ${wpis.opis ?? "bez opisu"}\n${entityLabel(changes)}`,
    output
  );
}

function render(extract: KrsExtract, rejestr: Rejestr, args: EntryHistoryArgs) {
  const { krs, numerWpisu } = args;
  if (numerWpisu !== undefined) {
    const changes = describeEntry(extract, rejestr, krs, numerWpisu);
    if (changes) return entryResult(changes);
    // getEntries accepts numeric strings too – the output schema wants a number.
    const lastEntry = getEntries(extract).at(-1);
    const last = lastEntry ? Number(lastEntry.numerWpisu) : null;
    const output: EntryHistoryOutput = { wynik: "brak_wpisu", krs, rejestr, numerWpisu, ostatniNumerWpisu: last };
    return structuredResult(
      `Odpis pełny KRS ${krs} (rejestr ${rejestr}) nie zawiera wpisu nr ${numerWpisu}` +
        (last !== null ? ` – wpisy mają numery od 1 do ${last}.` : " – odpis nie zawiera listy wpisów."),
      output
    );
  }
  const odDaty = args.odDaty ? (parseDateInput(args.odDaty) ?? undefined) : undefined;
  return listResult(listEntries(extract, rejestr, krs, { odDaty, limit: args.limit }));
}

/**
 * Historia wpisów podmiotu w KRS wyliczona z odpisu pełnego: lista wpisów (od najnowszego) z polami,
 * których dotyczyły, albo – dla podanego numeru wpisu – wartości, które ten wpis wprowadził i wykreślił.
 * Odpis pełny istnieje także dla podmiotów wykreślonych. Bez podanego rejestru sprawdza kolejno P i S.
 */
export const getKrsEntryHistoryTool = {
  schema: {
    ...krsLookupInputSchema,
    odDaty: z
      .string()
      .regex(/^(\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})$/, "Data w formacie dd.mm.yyyy lub yyyy-mm-dd")
      .refine((value) => parseDateInput(value) !== null, "Taka data nie istnieje")
      .optional()
      .describe("Pokaż tylko wpisy dokonane tego dnia lub później (dd.mm.yyyy albo yyyy-mm-dd)."),
    numerWpisu: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("Numer wpisu – zwraca, co ten wpis wprowadził, wykreślił i zmienił. Pozostałe filtry są wtedy pomijane."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_ENTRY_LIMIT)
      .optional()
      .describe(`Maksymalna liczba wpisów na liście, od najnowszego (domyślnie ${DEFAULT_ENTRY_LIMIT}, maks. ${MAX_ENTRY_LIMIT}).`),
  },
  outputSchema: entryHistoryOutputSchema,
  handler: async (args: EntryHistoryArgs) => {
    const { krs, rejestr } = args;
    const registers = registersToCheck(rejestr);
    const result = await fetchKrsExtractFromRegisters<KrsExtract, Rejestr>("OdpisPelny", krs, registers);

    if (result.status === "ok") return render(result.data, result.rejestr, args);
    if (result.status === "error") {
      return errorResult(`Nie udało się pobrać odpisu pełnego dla KRS ${krs} – ${apiFailureMessage(result.reason)}`);
    }
    const output: EntryHistoryOutput = { wynik: "nie_znaleziono", krs, sprawdzoneRejestry: registers };
    return structuredResult(`Nie znaleziono podmiotu o numerze KRS ${krs} w rejestrze ${registers.join(" ani ")}.`, output);
  },
};
