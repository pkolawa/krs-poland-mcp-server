import { fetchKrsExtractFromRegisters } from "../utils/api.js";
import { KrsExtract } from "../types/krs.js";
import { krsLookupInputSchema, Rejestr, registersToCheck } from "../schemas/krs.js";
import { buildEntityProfile, ProfileReport } from "../analysis/profile.js";
import { profileOutputSchema, ProfileOutput } from "../schemas/output.js";
import { apiFailureMessage, errorResult, structuredResult } from "./result.js";

const STRUCK_OFF_HINT =
  "Podmiot wykreślony z rejestru nie ma karty – jego status i historię pokażą Check_KRS_Status i Get_KRS_Entry_History.";

function profileResult(profile: ProfileReport) {
  const output: ProfileOutput = { wynik: "karta", ...profile };
  return structuredResult(
    `Karta podmiotu – ${profile.nazwa ?? "Nieznana nazwa"} (KRS ${profile.krs}, rejestr ${profile.rejestr})\n` +
      `Status: ${profile.status.ocena} – ${profile.status.podsumowanie}`,
    output
  );
}

/**
 * Karta podmiotu z odpisu aktualnego: identyfikatory, adres, kapitał, reprezentacja, właściciele,
 * działalność i skrót statusu. Bez podanego rejestru sprawdza kolejno P i S.
 */
export const getKrsEntityProfileTool = {
  schema: krsLookupInputSchema,
  outputSchema: profileOutputSchema,
  handler: async (args: { krs: string; rejestr?: Rejestr }) => {
    const { krs, rejestr } = args;
    const registers = registersToCheck(rejestr);
    const result = await fetchKrsExtractFromRegisters<KrsExtract, Rejestr>("OdpisAktualny", krs, registers);

    switch (result.status) {
      case "ok":
        return profileResult(buildEntityProfile(result.data, result.rejestr, krs));
      case "error":
        return errorResult(`Nie udało się pobrać odpisu aktualnego dla KRS ${krs} – ${apiFailureMessage(result.reason)}`);
      case "not_found": {
        const output: ProfileOutput = { wynik: "nie_znaleziono", krs, sprawdzoneRejestry: registers, uwagi: [STRUCK_OFF_HINT] };
        return structuredResult(
          `Nie znaleziono odpisu aktualnego dla KRS ${krs} w rejestrze ${registers.join(" ani ")}. ${STRUCK_OFF_HINT}`,
          output
        );
      }
    }
  },
};
