// v0.13 W2-I: run oversight's words on the client timeline (ARCHITECTURE §10.11; docs/plan.md
// §1.54), in each language. One line per decision, in the platform's words: the client never sees
// the agent's note, a prompt, a model or a cost (invariant 11). Field names and people's names are
// filled in as they are (a field's label comes from the step's input schema, written by us or the
// operator, never by the model).
//
// The lines other than English are drafts for the owner's fluent speakers to review.

import type { OversightActionName } from "../oversight/decision";
import { OWNER_REVIEW_NOT_USED } from "../oversight/flow-fix";
import type { Locale } from "./locale";

export interface OversightWords {
  /** `retry`: the step ran again as it was. */
  triedAgain: string;
  /** `retry_with`, one field changed: "Corrected the vendor name and tried again". */
  correctedField(field: string): string;
  /** `retry_with`, several fields or none we can name. */
  correctedInput: string;
  /** `ask`, to a named person. */
  asked(name: string): string;
  /** `ask`, to a role (no one person). */
  askedTeam: string;
  stopped: string;
  /** `continue` after a checkpoint (v0.13 M32). */
  checked: string;
  /** v0.26 `correct`: the step's result corrected, and the run went on. */
  correctedResult: string;
  /** v0.25: the owner proposed one of the agent's writes, for a person to approve. */
  proposedChange: string;
  /**
   * v0.26 `fix_flow`: the owner drafted a fix to the process so the run could finish, which we
   * (Mezonas) review before it lasts.
   */
  draftedFix: string;
  /**
   * v0.25 `call` (§10.26, build stage 4): the owner started another of the client's processes so
   * the step could finish; that process ran under its own rules.
   */
  calledProcess: string;
  /** Migration 0105: a review whose decision couldn't be used (operator views only). */
  notUsed: string;
  /** An ask's inbox title, before the agent's question: `Before we try "Find the vendor" again`. */
  askTitle(step: string): string;
  /** v0.13 M32: a checkpoint's ask, before the agent's question: `Before we go on from "Read…"`. */
  askCheckTitle(step: string): string;
}

export const OVERSIGHT_WORDS: Record<Locale, OversightWords> = {
  en: {
    triedAgain: "Tried again",
    correctedField: (f) => `Corrected the ${f} and tried again`,
    correctedInput: "Corrected the input and tried again",
    asked: (n) => `Asked ${n}`,
    askedTeam: "Asked your team",
    stopped: "Stopped",
    checked: "Checked and went on",
    correctedResult: "Corrected the result and went on",
    proposedChange: "Proposed a change for your approval",
    draftedFix: "Drafted a fix so the run can finish; Mezonas will review it",
    calledProcess: "Started another of your processes so the step could finish",
    notUsed: "Reviewed the step, but its decision couldn't be used",
    askTitle: (s) => `Before we try "${s}" again`,
    askCheckTitle: (s) => `Before we go on from "${s}"`,
  },
  es: {
    triedAgain: "Se intentó de nuevo",
    correctedField: (f) => `Se corrigió el campo «${f}» y se intentó de nuevo`,
    correctedInput: "Se corrigieron los datos y se intentó de nuevo",
    asked: (n) => `Se preguntó a ${n}`,
    askedTeam: "Se preguntó a su equipo",
    stopped: "Se detuvo",
    checked: "Se revisó y se continuó",
    correctedResult: "Se corrigió el resultado y se continuó",
    proposedChange: "Propusimos un cambio para su aprobación",
    draftedFix: "Preparamos una corrección para que la ejecución termine; Mezonas la revisará",
    calledProcess: "Iniciamos otro de sus procesos para que el paso pudiera terminar",
    notUsed: "Revisamos el paso, pero su decisión no se pudo usar",
    askTitle: (s) => `Antes de volver a intentar «${s}»`,
    askCheckTitle: (s) => `Antes de continuar después de «${s}»`,
  },
  fr: {
    triedAgain: "Nouvel essai",
    correctedField: (f) => `Champ « ${f} » corrigé, puis nouvel essai`,
    correctedInput: "Données corrigées, puis nouvel essai",
    asked: (n) => `Question posée à ${n}`,
    askedTeam: "Question posée à votre équipe",
    stopped: "Arrêté",
    checked: "Vérifié, puis poursuivi",
    correctedResult: "Résultat corrigé, puis poursuivi",
    proposedChange: "Modification proposée pour votre accord",
    draftedFix: "Correctif préparé pour que l'exécution se termine ; Mezonas l'examinera",
    calledProcess: "Lancé un autre de vos processus pour que l'étape puisse se terminer",
    notUsed: "Étape examinée, mais sa décision n'a pas pu être utilisée",
    askTitle: (s) => `Avant de réessayer « ${s} »`,
    askCheckTitle: (s) => `Avant de continuer après « ${s} »`,
  },
  "pt-BR": {
    triedAgain: "Tentamos de novo",
    correctedField: (f) => `Corrigimos o campo "${f}" e tentamos de novo`,
    correctedInput: "Corrigimos os dados e tentamos de novo",
    asked: (n) => `Perguntamos a ${n}`,
    askedTeam: "Perguntamos à sua equipe",
    stopped: "Interrompido",
    checked: "Verificado e seguimos",
    correctedResult: "Resultado corrigido e seguimos",
    proposedChange: "Propusemos uma alteração para sua aprovação",
    draftedFix: "Preparamos uma correção para a execução terminar; a Mezonas vai revisá-la",
    calledProcess: "Iniciamos outro dos seus processos para a etapa poder terminar",
    notUsed: "Revisamos a etapa, mas a decisão não pôde ser usada",
    askTitle: (s) => `Antes de tentar "${s}" de novo`,
    askCheckTitle: (s) => `Antes de seguir depois de "${s}"`,
  },
  it: {
    triedAgain: "Riprovato",
    correctedField: (f) => `Corretto il campo «${f}» e riprovato`,
    correctedInput: "Corretti i dati e riprovato",
    asked: (n) => `Chiesto a ${n}`,
    askedTeam: "Chiesto al vostro team",
    stopped: "Interrotto",
    checked: "Controllato e proseguito",
    correctedResult: "Risultato corretto e proseguito",
    proposedChange: "Proposta una modifica da approvare",
    draftedFix: "Preparata una correzione per finire l'esecuzione; Mezonas la esaminerà",
    calledProcess: "Avviato un altro dei vostri processi perché il passaggio potesse finire",
    notUsed: "Passaggio esaminato, ma la sua decisione non si è potuta usare",
    askTitle: (s) => `Prima di riprovare «${s}»`,
    askCheckTitle: (s) => `Prima di proseguire dopo «${s}»`,
  },
  de: {
    triedAgain: "Erneut versucht",
    correctedField: (f) => `Feld „${f}“ korrigiert und erneut versucht`,
    correctedInput: "Eingaben korrigiert und erneut versucht",
    asked: (n) => `${n} gefragt`,
    askedTeam: "Ihr Team gefragt",
    stopped: "Angehalten",
    checked: "Geprüft und fortgesetzt",
    correctedResult: "Ergebnis korrigiert und fortgesetzt",
    proposedChange: "Änderung zur Freigabe vorgeschlagen",
    draftedFix: "Korrektur entworfen, damit der Lauf fertig wird; Mezonas prüft sie",
    calledProcess: "Einen anderen Ihrer Prozesse gestartet, damit der Schritt fertig wird",
    notUsed: "Schritt geprüft, aber die Entscheidung war nicht verwendbar",
    askTitle: (s) => `Bevor wir „${s}“ erneut versuchen`,
    askCheckTitle: (s) => `Bevor wir nach „${s}“ weitermachen`,
  },
};

/** One decision's line on the client timeline, in the client's language. */
export function oversightLine(
  locale: Locale,
  decision: {
    action: OversightActionName | typeof OWNER_REVIEW_NOT_USED;
    /** `retry_with`: the label of the one field it changed, else null. */
    field?: string | null;
    /** `ask`: the person asked, else null (a role). */
    askedName?: string | null;
  },
): string {
  const w = OVERSIGHT_WORDS[locale] ?? OVERSIGHT_WORDS.en;
  switch (decision.action) {
    case "retry":
      return w.triedAgain;
    case "retry_with":
      return decision.field ? w.correctedField(decision.field) : w.correctedInput;
    case "ask":
      return decision.askedName ? w.asked(decision.askedName) : w.askedTeam;
    case "stop":
      return w.stopped;
    case "continue":
      return w.checked;
    case "correct":
      return w.correctedResult;
    case "change":
      return w.proposedChange;
    case "fix_flow":
      return w.draftedFix;
    case "call":
      return w.calledProcess;
    case OWNER_REVIEW_NOT_USED:
      return w.notUsed;
  }
}
