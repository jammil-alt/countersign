// v0.25 (ARCHITECTURE §10.26, "Who sees what"): a run's conversation with its area owner in the
// platform's words, under the owner's name ("Pia looked up your accounts in QuickBooks Online: 3
// found", "Pia asked you: …"). Every value filled in is a platform fact or a person's own words:
// the owner's question as it was asked, a person's answer, a record type's and a tool's names from
// the connector, a change's card title. Never its note, prompts, model or cost (invariant 11).
//
// The lines other than English are drafts for the owner's fluent speakers to review.

import type { OwnerCallStatus } from "../oversight/call";
import type { OwnerThreadLine } from "../oversight/thread";
import type { Locale } from "./locale";
import { TIMELINE_WORDS } from "./timeline";

interface OwnerThreadWords {
  /** Who acts when the run has no area owner, and who the heading names then. */
  we: string;
  us: string;
  lookedUp(o: string, entity: string | null, source: string | null): string;
  found(count: number): string;
  ownerAsked(o: string, question: string): string;
  stepAsked(step: string | null, question: string): string;
  answered(by: string | null, answer: string): string;
  approved(by: string | null): string;
  declined(by: string | null): string;
  unanswered: string;
  changeWaiting(o: string, what: string): string;
  changeMade(o: string, what: string, by: string | null): string;
  changeDeclined(o: string, what: string, by: string | null): string;
  changeApproved(o: string, what: string, by: string | null): string;
  changeNotMade(o: string, what: string): string;
  /** Build stage 4: "Pia started Create an account on Ledger: done". */
  called(o: string, name: string, status: OwnerCallStatus | "waiting"): string;
  /** The heading over the history, and the line on an earlier item that the conversation went on. */
  heading(o: string): string;
  continued: string;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const OWNER_THREAD_WORDS: Record<Locale, OwnerThreadWords> = {
  en: {
    we: "We",
    us: "us",
    lookedUp: (o, e, s) =>
      e && s
        ? `${o} looked up your ${lower(e)} in ${s}`
        : e
          ? `${o} looked up your ${lower(e)}`
          : s
            ? `${o} looked something up in ${s}`
            : `${o} looked something up`,
    found: (n) => (n === 1 ? "1 found" : `${n} found`),
    ownerAsked: (o, q) => `${o} asked you: ${q}`,
    stepAsked: (s, q) => (s ? `"${s}" asked: ${q}` : `A step asked: ${q}`),
    answered: (by, a) => (by ? `${by} answered: ${a}` : `Answer: ${a}`),
    approved: (by) => (by ? `${by} said yes` : "Said yes"),
    declined: (by) => (by ? `${by} said no` : "Said no"),
    unanswered: "Nobody answered in time",
    changeWaiting: (o, w) => `${o} proposed a change, waiting for approval: ${w}`,
    changeMade: (o, w, by) =>
      by
        ? `${o} made a change after ${by} approved it: ${w}`
        : `${o} made a change after it was approved: ${w}`,
    changeDeclined: (o, w, by) =>
      by
        ? `${o} proposed a change, and ${by} declined it: ${w}`
        : `${o} proposed a change, which was declined: ${w}`,
    changeApproved: (o, w, by) =>
      by
        ? `${o} proposed a change, and ${by} approved it: ${w}`
        : `${o} proposed a change, which was approved: ${w}`,
    changeNotMade: (o, w) => `${o} proposed a change, which wasn't made: ${w}`,
    called: (o, n, s) =>
      ({
        waiting: `${o} started ${n}: waiting for it to finish`,
        succeeded: `${o} started ${n}: done`,
        failed: `${o} started ${n}: failed`,
        cancelled: `${o} started ${n}: stopped`,
        running: `${o} started ${n}: still running`,
        not_started: `${o} couldn't start ${n}`,
        test: `${o} would have started ${n} (test run, nothing started)`,
      })[s],
    heading: (o) => `Your conversation with ${o} about this run`,
    continued: "This conversation went on in a newer item.",
  },
  es: {
    we: "Nosotros",
    us: "nosotros",
    lookedUp: (o, e, s) =>
      e && s
        ? `${o} consultó sus ${lower(e)} en ${s}`
        : e
          ? `${o} consultó sus ${lower(e)}`
          : s
            ? `${o} consultó algo en ${s}`
            : `${o} consultó algo`,
    found: (n) => (n === 1 ? "1 encontrado" : `${n} encontrados`),
    ownerAsked: (o, q) => `${o} le preguntó: ${q}`,
    stepAsked: (s, q) => (s ? `«${s}» preguntó: ${q}` : `Un paso preguntó: ${q}`),
    answered: (by, a) => (by ? `${by} respondió: ${a}` : `Respuesta: ${a}`),
    approved: (by) => (by ? `${by} dijo que sí` : "Se dijo que sí"),
    declined: (by) => (by ? `${by} dijo que no` : "Se dijo que no"),
    unanswered: "Nadie respondió a tiempo",
    changeWaiting: (o, w) => `${o} propuso un cambio, pendiente de aprobación: ${w}`,
    changeMade: (o, w, by) =>
      by
        ? `${o} hizo un cambio después de que ${by} lo aprobara: ${w}`
        : `${o} hizo un cambio después de su aprobación: ${w}`,
    changeDeclined: (o, w, by) =>
      by
        ? `${o} propuso un cambio y ${by} lo rechazó: ${w}`
        : `${o} propuso un cambio, que se rechazó: ${w}`,
    changeApproved: (o, w, by) =>
      by
        ? `${o} propuso un cambio y ${by} lo aprobó: ${w}`
        : `${o} propuso un cambio, que se aprobó: ${w}`,
    changeNotMade: (o, w) => `${o} propuso un cambio, que no se hizo: ${w}`,
    called: (o, n, s) =>
      ({
        waiting: `${o} inició ${n}: esperando a que termine`,
        succeeded: `${o} inició ${n}: hecho`,
        failed: `${o} inició ${n}: falló`,
        cancelled: `${o} inició ${n}: detenido`,
        running: `${o} inició ${n}: sigue en curso`,
        not_started: `${o} no pudo iniciar ${n}`,
        test: `${o} habría iniciado ${n} (ejecución de prueba, no se inició nada)`,
      })[s],
    heading: (o) => `Su conversación con ${o} sobre esta ejecución`,
    continued: "Esta conversación siguió en un elemento más reciente.",
  },
  fr: {
    we: "Nous",
    us: "nous",
    lookedUp: (o, e, s) =>
      e && s
        ? `${o} a consulté vos ${lower(e)} dans ${s}`
        : e
          ? `${o} a consulté vos ${lower(e)}`
          : s
            ? `${o} a consulté une information dans ${s}`
            : `${o} a consulté une information`,
    found: (n) => (n === 1 ? "1 trouvé" : `${n} trouvés`),
    ownerAsked: (o, q) => `${o} vous a demandé : ${q}`,
    stepAsked: (s, q) => (s ? `« ${s} » a demandé : ${q}` : `Une étape a demandé : ${q}`),
    answered: (by, a) => (by ? `${by} a répondu : ${a}` : `Réponse : ${a}`),
    approved: (by) => (by ? `${by} a dit oui` : "Oui"),
    declined: (by) => (by ? `${by} a dit non` : "Non"),
    unanswered: "Personne n'a répondu à temps",
    changeWaiting: (o, w) => `${o} a proposé une modification, en attente d'accord : ${w}`,
    changeMade: (o, w, by) =>
      by
        ? `${o} a fait une modification après l'accord de ${by} : ${w}`
        : `${o} a fait une modification après accord : ${w}`,
    changeDeclined: (o, w, by) =>
      by
        ? `${o} a proposé une modification, refusée par ${by} : ${w}`
        : `${o} a proposé une modification, refusée : ${w}`,
    changeApproved: (o, w, by) =>
      by
        ? `${o} a proposé une modification, acceptée par ${by} : ${w}`
        : `${o} a proposé une modification, acceptée : ${w}`,
    changeNotMade: (o, w) => `${o} a proposé une modification, qui n'a pas été faite : ${w}`,
    called: (o, n, s) =>
      ({
        waiting: `${o} a lancé ${n}: en attente de la fin`,
        succeeded: `${o} a lancé ${n}: terminé`,
        failed: `${o} a lancé ${n}: échec`,
        cancelled: `${o} a lancé ${n}: arrêté`,
        running: `${o} a lancé ${n}: toujours en cours`,
        not_started: `${o} n'a pas pu lancer ${n}`,
        test: `${o} aurait lancé ${n} (exécution de test, rien n'a été lancé)`,
      })[s],
    heading: (o) => `Votre conversation avec ${o} sur cette exécution`,
    continued: "Cette conversation s'est poursuivie dans un élément plus récent.",
  },
  "pt-BR": {
    we: "Nós",
    us: "a gente",
    lookedUp: (o, e, s) =>
      e && s
        ? `${o} consultou seus ${lower(e)} no ${s}`
        : e
          ? `${o} consultou seus ${lower(e)}`
          : s
            ? `${o} consultou algo no ${s}`
            : `${o} consultou algo`,
    found: (n) => (n === 1 ? "1 encontrado" : `${n} encontrados`),
    ownerAsked: (o, q) => `${o} perguntou a você: ${q}`,
    stepAsked: (s, q) => (s ? `"${s}" perguntou: ${q}` : `Uma etapa perguntou: ${q}`),
    answered: (by, a) => (by ? `${by} respondeu: ${a}` : `Resposta: ${a}`),
    approved: (by) => (by ? `${by} disse sim` : "Sim"),
    declined: (by) => (by ? `${by} disse não` : "Não"),
    unanswered: "Ninguém respondeu a tempo",
    changeWaiting: (o, w) => `${o} propôs uma alteração, aguardando aprovação: ${w}`,
    changeMade: (o, w, by) =>
      by
        ? `${o} fez uma alteração depois que ${by} aprovou: ${w}`
        : `${o} fez uma alteração depois da aprovação: ${w}`,
    changeDeclined: (o, w, by) =>
      by
        ? `${o} propôs uma alteração, e ${by} recusou: ${w}`
        : `${o} propôs uma alteração, que foi recusada: ${w}`,
    changeApproved: (o, w, by) =>
      by
        ? `${o} propôs uma alteração, e ${by} aprovou: ${w}`
        : `${o} propôs uma alteração, que foi aprovada: ${w}`,
    changeNotMade: (o, w) => `${o} propôs uma alteração, que não foi feita: ${w}`,
    called: (o, n, s) =>
      ({
        waiting: `${o} iniciou ${n}: aguardando terminar`,
        succeeded: `${o} iniciou ${n}: concluído`,
        failed: `${o} iniciou ${n}: falhou`,
        cancelled: `${o} iniciou ${n}: interrompido`,
        running: `${o} iniciou ${n}: ainda em andamento`,
        not_started: `${o} não conseguiu iniciar ${n}`,
        test: `${o} teria iniciado ${n} (execução de teste, nada foi iniciado)`,
      })[s],
    heading: (o) => `Sua conversa com ${o} sobre esta execução`,
    continued: "Esta conversa continuou em um item mais recente.",
  },
  it: {
    we: "Noi",
    us: "noi",
    lookedUp: (o, e, s) =>
      e && s
        ? `${o} ha consultato i tuoi ${lower(e)} in ${s}`
        : e
          ? `${o} ha consultato i tuoi ${lower(e)}`
          : s
            ? `${o} ha consultato qualcosa in ${s}`
            : `${o} ha consultato qualcosa`,
    found: (n) => (n === 1 ? "1 trovato" : `${n} trovati`),
    ownerAsked: (o, q) => `${o} ti ha chiesto: ${q}`,
    stepAsked: (s, q) => (s ? `"${s}" ha chiesto: ${q}` : `Un passaggio ha chiesto: ${q}`),
    answered: (by, a) => (by ? `${by} ha risposto: ${a}` : `Risposta: ${a}`),
    approved: (by) => (by ? `${by} ha detto sì` : "Sì"),
    declined: (by) => (by ? `${by} ha detto no` : "No"),
    unanswered: "Nessuno ha risposto in tempo",
    changeWaiting: (o, w) => `${o} ha proposto una modifica, in attesa di approvazione: ${w}`,
    changeMade: (o, w, by) =>
      by
        ? `${o} ha fatto una modifica dopo l'approvazione di ${by}: ${w}`
        : `${o} ha fatto una modifica dopo l'approvazione: ${w}`,
    changeDeclined: (o, w, by) =>
      by
        ? `${o} ha proposto una modifica, rifiutata da ${by}: ${w}`
        : `${o} ha proposto una modifica, rifiutata: ${w}`,
    changeApproved: (o, w, by) =>
      by
        ? `${o} ha proposto una modifica, approvata da ${by}: ${w}`
        : `${o} ha proposto una modifica, approvata: ${w}`,
    changeNotMade: (o, w) => `${o} ha proposto una modifica, che non è stata fatta: ${w}`,
    called: (o, n, s) =>
      ({
        waiting: `${o} ha avviato ${n}: in attesa che finisca`,
        succeeded: `${o} ha avviato ${n}: fatto`,
        failed: `${o} ha avviato ${n}: non riuscito`,
        cancelled: `${o} ha avviato ${n}: interrotto`,
        running: `${o} ha avviato ${n}: ancora in corso`,
        not_started: `${o} non è riuscito ad avviare ${n}`,
        test: `${o} avrebbe avviato ${n} (esecuzione di prova, niente avviato)`,
      })[s],
    heading: (o) => `La tua conversazione con ${o} su questa esecuzione`,
    continued: "Questa conversazione è continuata in un elemento più recente.",
  },
  de: {
    we: "Wir",
    us: "uns",
    lookedUp: (o, e, s) =>
      e && s
        ? `${o} hat Ihre ${e} in ${s} nachgesehen`
        : e
          ? `${o} hat Ihre ${e} nachgesehen`
          : s
            ? `${o} hat etwas in ${s} nachgesehen`
            : `${o} hat etwas nachgesehen`,
    found: (n) => (n === 1 ? "1 gefunden" : `${n} gefunden`),
    ownerAsked: (o, q) => `${o} hat Sie gefragt: ${q}`,
    stepAsked: (s, q) => (s ? `„${s}“ hat gefragt: ${q}` : `Ein Schritt hat gefragt: ${q}`),
    answered: (by, a) => (by ? `${by} hat geantwortet: ${a}` : `Antwort: ${a}`),
    approved: (by) => (by ? `${by} hat zugestimmt` : "Zugestimmt"),
    declined: (by) => (by ? `${by} hat abgelehnt` : "Abgelehnt"),
    unanswered: "Niemand hat rechtzeitig geantwortet",
    changeWaiting: (o, w) => `${o} hat eine Änderung vorgeschlagen, sie wartet auf Freigabe: ${w}`,
    changeMade: (o, w, by) =>
      by
        ? `${o} hat eine Änderung vorgenommen, nachdem ${by} sie freigegeben hat: ${w}`
        : `${o} hat eine Änderung nach der Freigabe vorgenommen: ${w}`,
    changeDeclined: (o, w, by) =>
      by
        ? `${o} hat eine Änderung vorgeschlagen, ${by} hat sie abgelehnt: ${w}`
        : `${o} hat eine Änderung vorgeschlagen, sie wurde abgelehnt: ${w}`,
    changeApproved: (o, w, by) =>
      by
        ? `${o} hat eine Änderung vorgeschlagen, ${by} hat sie freigegeben: ${w}`
        : `${o} hat eine Änderung vorgeschlagen, sie wurde freigegeben: ${w}`,
    changeNotMade: (o, w) =>
      `${o} hat eine Änderung vorgeschlagen, sie wurde nicht vorgenommen: ${w}`,
    called: (o, n, s) =>
      ({
        waiting: `${o} hat ${n} gestartet: wartet auf das Ende`,
        succeeded: `${o} hat ${n} gestartet: erledigt`,
        failed: `${o} hat ${n} gestartet: fehlgeschlagen`,
        cancelled: `${o} hat ${n} gestartet: gestoppt`,
        running: `${o} hat ${n} gestartet: läuft noch`,
        not_started: `${o} konnte ${n} nicht starten`,
        test: `${o} hätte ${n} gestartet (Testlauf, nichts gestartet)`,
      })[s],
    heading: (o) => `Ihr Gespräch mit ${o} zu diesem Lauf`,
    continued: "Dieses Gespräch ging in einem neueren Eintrag weiter.",
  },
};

function wordsOf(locale: Locale): OwnerThreadWords {
  return OWNER_THREAD_WORDS[locale] ?? OWNER_THREAD_WORDS.en;
}

/** A line of the conversation in the reader's language, under the owner's name. */
export function ownerThreadText(
  line: OwnerThreadLine,
  owner: string | null,
  locale: Locale = "en",
): string {
  const w = wordsOf(locale);
  const o = owner?.trim() || w.we;
  switch (line.kind) {
    case "looked_up": {
      const base = w.lookedUp(o, line.entity, line.source);
      return line.count === null ? base : `${base}: ${w.found(line.count)}`;
    }
    case "asked":
      return line.from === "owner"
        ? w.ownerAsked(o, line.question)
        : w.stepAsked(line.step, line.question);
    case "answered":
      if (line.answer) return w.answered(line.by, line.answer);
      return line.approved ? w.approved(line.by) : w.declined(line.by);
    case "unanswered":
      return w.unanswered;
    case "called": {
      const name = (TIMELINE_WORDS[locale] ?? TIMELINE_WORDS.en).processOn(
        line.process,
        line.agent,
      );
      return w.called(o, name, line.status);
    }
    case "change":
      switch (line.status) {
        case "waiting":
          return w.changeWaiting(o, line.what);
        case "made":
          return w.changeMade(o, line.what, line.by);
        case "declined":
          return w.changeDeclined(o, line.what, line.by);
        case "approved":
          return w.changeApproved(o, line.what, line.by);
        case "not_made":
          return w.changeNotMade(o, line.what);
      }
  }
}

/** The history's heading: "Your conversation with Pia about this run". */
export function ownerThreadHeading(owner: string | null, locale: Locale = "en"): string {
  const w = wordsOf(locale);
  return w.heading(owner?.trim() || w.us);
}

/** Said on an earlier item of a conversation that went on in a newer one. */
export function ownerThreadContinued(locale: Locale = "en"): string {
  return wordsOf(locale).continued;
}
