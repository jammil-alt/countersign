// The platform's own words on the client timeline (docs/plan.md §1.18), in each language.
import type { Locale } from "./locale";

/**
 * What the executor writes after a step's operator-written label on the client timeline, when the
 * step has no summary of its own: "Check the bill: done". The label stays as the operator wrote it;
 * durations (`2 days`) and path names are the operator's too.
 */
export interface TimelineWords {
  done: string;
  failed: string;
  approved: string;
  notApproved: string;
  /** v0.25 (§10.26): the area owner's change, made so a step could finish. */
  ownerChange: string;
  /** v0.26 (§10.26): a draft fix to the flow, being tested on the run's inputs. */
  flowFixTesting: string;
  /** v0.26: a draft fix that passed its test: the run goes on on it. */
  flowFixPassed: string;
  /** v0.26: a draft fix that wasn't used (refused, or its test didn't pass). */
  flowFixNotUsed: string;
  answered: string;
  declined: string;
  waitingForApproval: string;
  waitingForAnswer: string;
  /** A conversation or reach-out waiting for the contact's reply. */
  waitingForReply: string;
  /** A step waiting for a person to release a vault item with a code (docs/plan.md §1.26). */
  waitingForRelease: string;
  needsOperator: string;
  noAnswerInTime: string;
  /** The fork's fallback path, which the operator does not name. */
  otherwise: string;
  sent: string;
  /**
   * A test run's write, recorded as proposed and never made (ARCHITECTURE §10.4), from the step's
   * operator-written name: "Would itemize the bill (test run, not written)". `standIn`: later
   * steps got the tool's stand-in values for what it would have returned (docs/plan.md §1.94).
   */
  wouldWrite(step: string, standIn?: boolean): string;
  /**
   * A test run's read or skill that couldn't be tried on what a write the test never made would
   * have returned: "Would read the bill (test run, after a change not written)".
   */
  wouldAfterUnwritten(step: string): string;
  /** A test run's notify step, which sends nothing: "Would say what changed (test run, not sent)". */
  wouldSend(step: string): string;
  /**
   * A workflow output its End delivers, quoting the output's name as written (it is a noun phrase,
   * so it never follows "Would" bare): `Would send “The bill, itemized” (test run, not sent)`,
   * live `Sent “The bill, itemized”`. A write output keeps its action's words.
   */
  delivered(kind: DeliveredKind, name: string, testRun: boolean): string;
  stopped: Record<"succeeded" | "failed" | "cancelled", string>;
  items(n: number): string;
  waiting(duration: string): string;
  waited(duration: string): string;
  /** v0.17: a repeat's line: "done after 2 rounds", or "stopped after 3 rounds" at its limit. */
  rounds(n: number, done: boolean): string;
  /** M61: an `if` its agent decided: "Pia chose: Get two quotes". */
  chose(agent: string, path: string): string;
  /** M61: the agent wasn't sure, and a person picked: "Pia wasn't sure, so it asked: Get two quotes". */
  askedThenTook(agent: string, path: string): string;
  /** M61: the agent wasn't sure, and the run took the otherwise path. */
  unsure(agent: string): string;
  // Hand off (owner, 2026-11-11)
  /** A hand-off step that started another agent's run: "Handed off to Price checker (run R-1a2b3c)". */
  handedOff(agent: string, run: string): string;
  /** A test run's hand-off, which starts nothing: "Would hand off to Price checker at 5 · Itemize the invoice (test run, nothing started)". */
  wouldHandOff(agent: string, at: string): string;
  /** A hand-off to an agent that isn't started: "Price checker isn't started, so the hand-off didn't run". */
  handOffNotStarted(agent: string): string;
}

/** What an End's output does: a report is sent, a save saved, a hand off handed off, pass on passed on. */
export type DeliveredKind = "report" | "save" | "handoff" | "pass_on";

/** Per kind: the test run's phrase before the name, its note after it, and the live phrase. */
type DeliveredPhrases = Record<DeliveredKind, [would: string, note: string, live: string]>;

/** `Would send “X” (test run, not sent)` / `Sent “X”`, from one language's phrases. */
const deliveredIn =
  (p: DeliveredPhrases) =>
  (kind: DeliveredKind, name: string, test: boolean): string =>
    test ? `${p[kind][0]} “${name}” (${p[kind][1]})` : `${p[kind][2]} “${name}”`;

/**
 * "Itemize the bill" → "itemize the bill", to follow "Would". A first word that isn't a plain
 * capitalised word (QuickBooks, QBO, a single letter) keeps its case.
 */
function afterWould(step: string): string {
  return /^[A-Z][a-z]+\b/.test(step) ? step.charAt(0).toLowerCase() + step.slice(1) : step;
}

const plural = (locale: Locale, n: number, one: string, other: string) =>
  `${n} ${new Intl.PluralRules(locale).select(n) === "one" ? one : other}`;

export const TIMELINE_WORDS: Record<Locale, TimelineWords> = {
  en: {
    done: "done",
    failed: "failed",
    approved: "approved",
    notApproved: "not approved",
    ownerChange: "a change so it can finish",
    flowFixTesting: "Testing a draft fix on this run's inputs",
    flowFixPassed: "A draft fix passed its test; the run goes on on it",
    flowFixNotUsed: "A draft fix wasn't used",
    answered: "answered",
    declined: "declined",
    waitingForApproval: "waiting for approval",
    waitingForAnswer: "waiting for an answer",
    waitingForReply: "waiting for a reply",
    waitingForRelease: "waiting for a code",
    needsOperator: "needs the operator",
    noAnswerInTime: "no answer in time",
    otherwise: "Otherwise",
    sent: "sent",
    wouldWrite: (s, standIn) =>
      `Would ${afterWould(s)} (test run, not written${standIn ? "; stand-in values" : ""})`,
    wouldAfterUnwritten: (s) => `Would ${afterWould(s)} (test run, after a change not written)`,
    wouldSend: (s) => `Would ${afterWould(s)} (test run, not sent)`,
    delivered: deliveredIn({
      report: ["Would send", "test run, not sent", "Sent"],
      save: ["Would save", "test run, not saved", "Saved"],
      handoff: ["Would hand off", "test run, not handed off", "Handed off"],
      pass_on: ["Would pass on", "test run, not passed on", "Passed on"],
    }),
    stopped: { succeeded: "succeeded", failed: "failed", cancelled: "cancelled" },
    items: (n) => plural("en", n, "item", "items"),
    waiting: (d) => `waiting ${d}`,
    waited: (d) => `waited ${d}`,
    rounds: (n, done) =>
      `${done ? "done after" : "stopped after"} ${plural("en", n, "round", "rounds")}`,
    chose: (a, p) => `${a} chose: ${p}`,
    askedThenTook: (a, p) => `${a} wasn't sure, so it asked: ${p}`,
    unsure: (a) => `${a} wasn't sure: otherwise`,
    handedOff: (a, r) => `Handed off to ${a} (run ${r})`,
    wouldHandOff: (a, at) => `Would hand off to ${a} at ${at} (test run, nothing started)`,
    handOffNotStarted: (a) => `${a} isn't started, so the hand-off didn't run`,
  },
  es: {
    done: "hecho",
    failed: "falló",
    approved: "aprobado",
    notApproved: "no aprobado",
    ownerChange: "un cambio para poder terminar",
    flowFixTesting: "Probando una corrección con los datos de esta ejecución",
    flowFixPassed: "Una corrección pasó su prueba; la ejecución sigue con ella",
    flowFixNotUsed: "No se usó una corrección",
    answered: "respondido",
    declined: "rechazado",
    waitingForApproval: "esperando aprobación",
    waitingForAnswer: "esperando una respuesta",
    waitingForReply: "esperando una contestación",
    waitingForRelease: "esperando un código",
    needsOperator: "lo revisa nuestro equipo",
    noAnswerInTime: "sin respuesta a tiempo",
    otherwise: "En otro caso",
    sent: "enviado",
    wouldWrite: (s, standIn) =>
      `Propuesto: ${s} (prueba, sin escribir${standIn ? "; valores de muestra" : ""})`,
    wouldAfterUnwritten: (s) => `Propuesto: ${s} (prueba, tras un cambio sin escribir)`,
    wouldSend: (s) => `Propuesto: ${s} (prueba, sin enviar)`,
    delivered: deliveredIn({
      report: ["Se enviaría", "prueba, sin enviar", "Enviado"],
      save: ["Se guardaría", "prueba, sin guardar", "Guardado"],
      handoff: ["Se pasaría", "prueba, sin pasar", "Pasado"],
      pass_on: ["Se trasladaría", "prueba, sin trasladar", "Trasladado"],
    }),
    stopped: { succeeded: "terminado", failed: "falló", cancelled: "cancelado" },
    items: (n) => plural("es", n, "elemento", "elementos"),
    waiting: (d) => `esperando ${d}`,
    waited: (d) => `esperó ${d}`,
    rounds: (n, done) =>
      `${done ? "terminado tras" : "detenido tras"} ${plural("es", n, "ronda", "rondas")}`,
    chose: (a, p) => `${a} eligió: ${p}`,
    askedThenTook: (a, p) => `${a} no estaba seguro, así que preguntó: ${p}`,
    unsure: (a) => `${a} no estaba seguro: en otro caso`,
    handedOff: (a, r) => `Pasado a ${a} (ejecución ${r})`,
    wouldHandOff: (a, at) => `Se pasaría a ${a} en ${at} (prueba, no se inició nada)`,
    handOffNotStarted: (a) => `${a} no está iniciado, así que no se pasó el trabajo`,
  },
  fr: {
    done: "terminé",
    failed: "échec",
    approved: "approuvé",
    notApproved: "non approuvé",
    ownerChange: "une modification pour pouvoir terminer",
    flowFixTesting: "Test d'un correctif sur les données de cette exécution",
    flowFixPassed: "Un correctif a passé son test ; l'exécution continue avec lui",
    flowFixNotUsed: "Un correctif n'a pas été utilisé",
    answered: "répondu",
    declined: "refusé",
    waitingForApproval: "en attente d'approbation",
    waitingForAnswer: "en attente d'une réponse",
    waitingForReply: "en attente d'un retour",
    waitingForRelease: "en attente d'un code",
    needsOperator: "notre équipe s'en occupe",
    noAnswerInTime: "pas de réponse à temps",
    otherwise: "Sinon",
    sent: "envoyé",
    wouldWrite: (s, standIn) =>
      `Proposé : ${s} (test, rien n'est écrit${standIn ? " ; valeurs fictives" : ""})`,
    wouldAfterUnwritten: (s) => `Proposé : ${s} (test, après une modification non écrite)`,
    wouldSend: (s) => `Proposé : ${s} (test, rien n'est envoyé)`,
    delivered: deliveredIn({
      report: ["Enverrait", "test, non envoyé", "Envoyé"],
      save: ["Enregistrerait", "test, non enregistré", "Enregistré"],
      handoff: ["Transmettrait", "test, non transmis", "Transmis"],
      pass_on: ["Ferait suivre", "test, non suivi", "Suivi"],
    }),
    stopped: { succeeded: "terminé", failed: "échec", cancelled: "annulé" },
    items: (n) => plural("fr", n, "élément", "éléments"),
    waiting: (d) => `en attente : ${d}`,
    waited: (d) => `attendu : ${d}`,
    rounds: (n, done) =>
      `${done ? "terminé après" : "arrêté après"} ${plural("fr", n, "tour", "tours")}`,
    chose: (a, p) => `${a} a choisi : ${p}`,
    askedThenTook: (a, p) => `${a} n'était pas sûr, donc a demandé : ${p}`,
    unsure: (a) => `${a} n'était pas sûr : sinon`,
    handedOff: (a, r) => `Transmis à ${a} (exécution ${r})`,
    wouldHandOff: (a, at) => `Serait transmis à ${a} à l'étape ${at} (test, rien n'est lancé)`,
    handOffNotStarted: (a) => `${a} n'est pas démarré : le travail n'a pas été transmis`,
  },
  "pt-BR": {
    done: "concluído",
    failed: "falhou",
    approved: "aprovado",
    notApproved: "não aprovado",
    ownerChange: "uma alteração para poder concluir",
    flowFixTesting: "Testando uma correção com os dados desta execução",
    flowFixPassed: "Uma correção passou no teste; a execução segue com ela",
    flowFixNotUsed: "Uma correção não foi usada",
    answered: "respondido",
    declined: "recusado",
    waitingForApproval: "aguardando aprovação",
    waitingForAnswer: "aguardando uma resposta",
    waitingForReply: "aguardando um retorno",
    waitingForRelease: "aguardando um código",
    needsOperator: "nossa equipe vai verificar",
    noAnswerInTime: "sem resposta a tempo",
    otherwise: "Caso contrário",
    sent: "enviado",
    wouldWrite: (s, standIn) =>
      `Proposto: ${s} (teste, nada gravado${standIn ? "; valores fictícios" : ""})`,
    wouldAfterUnwritten: (s) => `Proposto: ${s} (teste, após uma alteração não gravada)`,
    wouldSend: (s) => `Proposto: ${s} (teste, nada enviado)`,
    delivered: deliveredIn({
      report: ["Enviaria", "teste, não enviado", "Enviado"],
      save: ["Salvaria", "teste, não salvo", "Salvo"],
      handoff: ["Repassaria", "teste, não repassado", "Repassado"],
      pass_on: ["Encaminharia", "teste, não encaminhado", "Encaminhado"],
    }),
    stopped: { succeeded: "concluído", failed: "falhou", cancelled: "cancelado" },
    items: (n) => plural("pt-BR", n, "item", "itens"),
    waiting: (d) => `aguardando ${d}`,
    waited: (d) => `aguardou ${d}`,
    rounds: (n, done) =>
      `${done ? "concluído após" : "parado após"} ${plural("pt-BR", n, "rodada", "rodadas")}`,
    chose: (a, p) => `${a} escolheu: ${p}`,
    askedThenTook: (a, p) => `${a} não tinha certeza, então perguntou: ${p}`,
    unsure: (a) => `${a} não tinha certeza: caso contrário`,
    handedOff: (a, r) => `Passado para ${a} (execução ${r})`,
    wouldHandOff: (a, at) => `Passaria para ${a} em ${at} (teste, nada iniciado)`,
    handOffNotStarted: (a) => `${a} não está ativo, então o trabalho não foi passado`,
  },
  it: {
    done: "fatto",
    failed: "non riuscito",
    approved: "approvato",
    notApproved: "non approvato",
    ownerChange: "una modifica per poter finire",
    flowFixTesting: "Prova di una correzione sui dati di questa esecuzione",
    flowFixPassed: "Una correzione ha superato la prova; l'esecuzione prosegue con essa",
    flowFixNotUsed: "Una correzione non è stata usata",
    answered: "risposto",
    declined: "rifiutato",
    waitingForApproval: "in attesa di approvazione",
    waitingForAnswer: "in attesa di una risposta",
    waitingForReply: "in attesa di un riscontro",
    waitingForRelease: "in attesa di un codice",
    needsOperator: "se ne occupa il nostro team",
    noAnswerInTime: "nessuna risposta in tempo",
    otherwise: "Altrimenti",
    sent: "inviato",
    wouldWrite: (s, standIn) =>
      `Proposto: ${s} (prova, non scritto${standIn ? "; valori fittizi" : ""})`,
    wouldAfterUnwritten: (s) => `Proposto: ${s} (prova, dopo una modifica non scritta)`,
    wouldSend: (s) => `Proposto: ${s} (prova, non inviato)`,
    delivered: deliveredIn({
      report: ["Invierebbe", "prova, non inviato", "Inviato"],
      save: ["Salverebbe", "prova, non salvato", "Salvato"],
      handoff: ["Passerebbe", "prova, non passato", "Passato"],
      pass_on: ["Inoltrerebbe", "prova, non inoltrato", "Inoltrato"],
    }),
    stopped: { succeeded: "completato", failed: "non riuscito", cancelled: "annullato" },
    items: (n) => plural("it", n, "elemento", "elementi"),
    waiting: (d) => `in attesa: ${d}`,
    waited: (d) => `atteso: ${d}`,
    rounds: (n, done) =>
      `${done ? "completato dopo" : "fermato dopo"} ${plural("it", n, "giro", "giri")}`,
    chose: (a, p) => `${a} ha scelto: ${p}`,
    askedThenTook: (a, p) => `${a} non era sicuro, quindi ha chiesto: ${p}`,
    unsure: (a) => `${a} non era sicuro: altrimenti`,
    handedOff: (a, r) => `Passato a ${a} (esecuzione ${r})`,
    wouldHandOff: (a, at) => `Passerebbe a ${a} al passo ${at} (prova, nulla avviato)`,
    handOffNotStarted: (a) => `${a} non è avviato, quindi il lavoro non è stato passato`,
  },
  de: {
    done: "erledigt",
    failed: "fehlgeschlagen",
    approved: "freigegeben",
    notApproved: "nicht freigegeben",
    ownerChange: "eine Änderung, damit es weitergeht",
    flowFixTesting: "Eine Korrektur wird mit den Daten dieses Laufs getestet",
    flowFixPassed: "Eine Korrektur hat ihren Test bestanden; der Lauf geht damit weiter",
    flowFixNotUsed: "Eine Korrektur wurde nicht verwendet",
    answered: "beantwortet",
    declined: "abgelehnt",
    waitingForApproval: "wartet auf Freigabe",
    waitingForAnswer: "wartet auf eine Antwort",
    waitingForReply: "wartet auf eine Rückmeldung",
    waitingForRelease: "wartet auf einen Code",
    needsOperator: "unser Team kümmert sich",
    noAnswerInTime: "keine Antwort rechtzeitig",
    otherwise: "Sonst",
    sent: "gesendet",
    wouldWrite: (s, standIn) =>
      `Vorgeschlagen: ${s} (Testlauf, nicht geschrieben${standIn ? "; Platzhalterwerte" : ""})`,
    wouldAfterUnwritten: (s) =>
      `Vorgeschlagen: ${s} (Testlauf, nach einer nicht geschriebenen Änderung)`,
    wouldSend: (s) => `Vorgeschlagen: ${s} (Testlauf, nicht gesendet)`,
    delivered: deliveredIn({
      report: ["Würde senden", "Test, nicht gesendet", "Gesendet"],
      save: ["Würde speichern", "Test, nicht gespeichert", "Gespeichert"],
      handoff: ["Würde übergeben", "Test, nicht übergeben", "Übergeben"],
      pass_on: ["Würde weitergeben", "Test, nicht weitergegeben", "Weitergegeben"],
    }),
    stopped: { succeeded: "abgeschlossen", failed: "fehlgeschlagen", cancelled: "abgebrochen" },
    items: (n) => plural("de", n, "Eintrag", "Einträge"),
    waiting: (d) => `wartet: ${d}`,
    waited: (d) => `gewartet: ${d}`,
    rounds: (n, done) =>
      `${done ? "fertig nach" : "angehalten nach"} ${plural("de", n, "Runde", "Runden")}`,
    chose: (a, p) => `${a} hat gewählt: ${p}`,
    askedThenTook: (a, p) => `${a} war unsicher und hat gefragt: ${p}`,
    unsure: (a) => `${a} war unsicher: sonst`,
    handedOff: (a, r) => `Übergeben an ${a} (Ablauf ${r})`,
    wouldHandOff: (a, at) => `Würde an ${a} bei ${at} übergeben (Testlauf, nichts gestartet)`,
    handOffNotStarted: (a) => `${a} ist nicht gestartet, daher wurde nicht übergeben`,
  },
};
