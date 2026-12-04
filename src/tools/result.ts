import type { KrsErrorReason } from "../utils/api.js";

/** Wynik narzędzia MCP z jednym blokiem tekstu. */
export function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

/**
 * Wynik narzędzia z `outputSchema`: dane jako `structuredContent`, a w tekście opis, pusta linia i ten sam JSON
 * bez wcięć – dla klientów, które czytają tylko tekst (zgodnie z zaleceniem specyfikacji MCP).
 */
export function structuredResult<T extends Record<string, unknown>>(description: string, data: T) {
  return {
    content: [{ type: "text" as const, text: `${description}\n\n${JSON.stringify(data)}` }],
    structuredContent: data,
  };
}

/**
 * Wywołanie, które się nie udało (np. API KRS zwróciło błąd, zakres dat jest niepoprawny). `isError` mówi
 * modelowi, że to nie jest odpowiedź, tylko niepowodzenie, które można poprawić albo powtórzyć.
 * „Nie znaleziono podmiotu” nie jest błędem – to poprawna odpowiedź rejestru.
 */
export function errorResult(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

/**
 * Przyczyna niepowodzenia API KRS do komunikatów narzędzi (po „Nie udało się pobrać … –”).
 * Przy przerwie technicznej mówi modelowi wprost, że ponawianie od razu nic nie da.
 */
export function apiFailureMessage(reason?: KrsErrorReason): string {
  switch (reason) {
    case "maintenance":
      return (
        "API KRS ma przerwę techniczną – zamiast danych zwraca stronę „Przerwa techniczna”. " +
        "Spróbuj ponownie później; ponowienie od razu nic nie da."
      );
    case "invalid_response":
      return (
        "API KRS zwróciło zamiast danych stronę HTML lub inną odpowiedź niebędącą JSON-em – " +
        "serwis jest chwilowo niedostępny (np. przerwa techniczna). Spróbuj ponownie później."
      );
    case "unavailable":
      return "API KRS nie odpowiada lub zwraca błędy serwera mimo ponawiania. Spróbuj ponownie później.";
    default:
      return "API KRS zwróciło błąd. Spróbuj ponownie później.";
  }
}
