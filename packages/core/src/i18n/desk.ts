// The Desk's words the server writes for clients (docs/plan.md §1.39, v0.12 "Client words"): why
// an item waits for approval, and who approves what (Settings, Approvals). Six languages, like the
// release words; the translations are marked for a fluent speaker's review.
// TODO(review): es, fr, pt-BR, it and de need a fluent speaker's read.
import type { WhyCode } from "../permissions/explain";
import type { Locale } from "./locale";

type WriteVerb = "create" | "update" | "delete";

export interface DeskRuleParts {
  /** The tool or connector, as people name it ("QuickBooks Online"); null for any. */
  what: string | null;
  verb: WriteVerb | null;
  /** "USD 2000.00", or null. */
  amount: string | null;
  /** The agent's name as the client sees it, or null for any agent. */
  agent: string | null;
}

export interface DeskWords {
  /** One short line per reason a change waits. */
  why: Record<Exclude<WhyCode, "stage">, string>;
  stage: { trial: string; signoff: string };
  /** The approver rules chose who approves. */
  byRule: string;
  team: {
    /** A viewer: sees, approves nothing. */
    viewer: string;
    /** The client admin: what no rule sends elsewhere. */
    everythingElse: string;
    /** One rule that sends changes to this person, in plain words. */
    rule(parts: DeskRuleParts): string;
  };
}

export const DESK_WORDS: Record<Locale, DeskWords> = {
  en: {
    why: {
      step: "This step needs your approval.",
      matrix: "Your settings for this tool ask for approval.",
      grant: "This agent's access to the tool asks for approval.",
      mode: "This agent only suggests changes.",
      person: "The person it reaches asked to see changes first.",
      always: "A change like this one is always signed by a person.",
      held: "It is on a safety hold while we fix a problem we found.",
      retry_reworded:
        "We already made a similar change in this step; check it isn't the same before signing.",
      retry_unconfirmed:
        "An earlier try of this change may have gone through; check your tool before signing.",
      draft: "This run goes on with a fix we drafted: every change it makes needs your approval.",
    },
    stage: {
      trial: "The agent is in its trial: every change needs approval.",
      signoff: "The agent is waiting for your approval to go live: every change needs approval.",
    },
    byRule: "Your approval rules send it to you.",
    team: {
      viewer: "Sees everything, approves nothing.",
      everythingElse: "Every change no rule sends to someone else.",
      rule: ({ what, verb, amount, agent }) =>
        `${[
          verb === "create"
            ? "New records"
            : verb === "update"
              ? "Updates"
              : verb === "delete"
                ? "Deletions"
                : "Changes",
          what ? `in ${what}` : null,
          amount ? `over ${amount}` : null,
          agent ? `by ${agent}` : null,
        ]
          .filter(Boolean)
          .join(" ")}.`,
    },
  },
  es: {
    why: {
      step: "Este paso necesita su aprobación.",
      matrix: "Su configuración de esta herramienta pide aprobación.",
      grant: "El acceso de este agente a la herramienta pide aprobación.",
      mode: "Este agente solo sugiere cambios.",
      person: "La persona a la que llega pidió ver los cambios antes.",
      always: "Un cambio como este siempre lo firma una persona.",
      held: "Está en una pausa de seguridad mientras arreglamos un problema que encontramos.",
      retry_reworded:
        "Ya hicimos un cambio parecido en este paso; compruebe que no es el mismo antes de aprobar.",
      retry_unconfirmed:
        "Un intento anterior de este cambio puede haberse hecho; revise su herramienta antes de aprobar.",
      draft:
        "Esta ejecución sigue con un arreglo que preparamos: cada cambio que hace necesita su aprobación.",
    },
    stage: {
      trial: "El agente está en su prueba: cada cambio necesita aprobación.",
      signoff: "El agente espera su aprobación para empezar: cada cambio necesita aprobación.",
    },
    byRule: "Sus reglas de aprobación se lo envían a usted.",
    team: {
      viewer: "Lo ve todo, no aprueba nada.",
      everythingElse: "Todo cambio que ninguna regla envía a otra persona.",
      rule: ({ what, verb, amount, agent }) =>
        `${[
          verb === "create"
            ? "Registros nuevos"
            : verb === "update"
              ? "Actualizaciones"
              : verb === "delete"
                ? "Eliminaciones"
                : "Cambios",
          what ? `en ${what}` : null,
          amount ? `de más de ${amount}` : null,
          agent ? `de ${agent}` : null,
        ]
          .filter(Boolean)
          .join(" ")}.`,
    },
  },
  fr: {
    why: {
      step: "Cette étape demande votre approbation.",
      matrix: "Vos réglages pour cet outil demandent une approbation.",
      grant: "L'accès de cet agent à l'outil demande une approbation.",
      mode: "Cet agent ne fait que suggérer des changements.",
      person: "La personne concernée a demandé à voir les changements avant.",
      always: "Un changement comme celui-ci est toujours signé par une personne.",
      held: "Il est en pause de sécurité le temps que nous corrigions un problème trouvé.",
      retry_reworded:
        "Nous avons déjà fait un changement semblable à cette étape ; vérifiez que ce n'est pas le même avant d'approuver.",
      retry_unconfirmed:
        "Un essai précédent de ce changement a peut-être abouti ; vérifiez votre outil avant d'approuver.",
      draft:
        "Cette exécution continue avec une correction que nous avons préparée : chaque changement demande votre approbation.",
    },
    stage: {
      trial: "L'agent est en période d'essai : chaque changement demande une approbation.",
      signoff:
        "L'agent attend votre approbation pour démarrer : chaque changement demande une approbation.",
    },
    byRule: "Vos règles d'approbation vous l'envoient.",
    team: {
      viewer: "Voit tout, n'approuve rien.",
      everythingElse: "Tout changement qu'aucune règle n'envoie à quelqu'un d'autre.",
      rule: ({ what, verb, amount, agent }) =>
        `${[
          verb === "create"
            ? "Nouveaux enregistrements"
            : verb === "update"
              ? "Mises à jour"
              : verb === "delete"
                ? "Suppressions"
                : "Changements",
          what ? `dans ${what}` : null,
          amount ? `de plus de ${amount}` : null,
          agent ? `par ${agent}` : null,
        ]
          .filter(Boolean)
          .join(" ")}.`,
    },
  },
  "pt-BR": {
    why: {
      step: "Esta etapa precisa da sua aprovação.",
      matrix: "Suas configurações desta ferramenta pedem aprovação.",
      grant: "O acesso deste agente à ferramenta pede aprovação.",
      mode: "Este agente só sugere mudanças.",
      person: "A pessoa que recebe pediu para ver as mudanças antes.",
      always: "Uma mudança como esta é sempre assinada por uma pessoa.",
      held: "Está em uma pausa de segurança enquanto corrigimos um problema que encontramos.",
      retry_reworded:
        "Já fizemos uma mudança parecida nesta etapa; confira se não é a mesma antes de aprovar.",
      retry_unconfirmed:
        "Uma tentativa anterior desta mudança pode ter sido feita; confira sua ferramenta antes de aprovar.",
      draft:
        "Esta execução continua com uma correção que preparamos: cada mudança precisa da sua aprovação.",
    },
    stage: {
      trial: "O agente está em teste: cada mudança precisa de aprovação.",
      signoff: "O agente aguarda sua aprovação para começar: cada mudança precisa de aprovação.",
    },
    byRule: "Suas regras de aprovação enviam isto para você.",
    team: {
      viewer: "Vê tudo, não aprova nada.",
      everythingElse: "Toda mudança que nenhuma regra envia para outra pessoa.",
      rule: ({ what, verb, amount, agent }) =>
        `${[
          verb === "create"
            ? "Novos registros"
            : verb === "update"
              ? "Atualizações"
              : verb === "delete"
                ? "Exclusões"
                : "Mudanças",
          what ? `em ${what}` : null,
          amount ? `acima de ${amount}` : null,
          agent ? `de ${agent}` : null,
        ]
          .filter(Boolean)
          .join(" ")}.`,
    },
  },
  it: {
    why: {
      step: "Questo passaggio richiede la sua approvazione.",
      matrix: "Le sue impostazioni per questo strumento chiedono un'approvazione.",
      grant: "L'accesso di questo agente allo strumento chiede un'approvazione.",
      mode: "Questo agente suggerisce soltanto modifiche.",
      person: "La persona interessata ha chiesto di vedere prima le modifiche.",
      always: "Una modifica come questa la firma sempre una persona.",
      held: "È in pausa di sicurezza mentre risolviamo un problema che abbiamo trovato.",
      retry_reworded:
        "Abbiamo già fatto una modifica simile in questo passaggio; controlli che non sia la stessa prima di approvare.",
      retry_unconfirmed:
        "Un tentativo precedente di questa modifica potrebbe essere andato a buon fine; controlli il suo strumento prima di approvare.",
      draft:
        "Questa esecuzione continua con una correzione che abbiamo preparato: ogni modifica richiede la sua approvazione.",
    },
    stage: {
      trial: "L'agente è in prova: ogni modifica richiede un'approvazione.",
      signoff:
        "L'agente aspetta la tua approvazione per partire: ogni modifica richiede un'approvazione.",
    },
    byRule: "Le sue regole di approvazione lo inviano a lei.",
    team: {
      viewer: "Vede tutto, non approva nulla.",
      everythingElse: "Ogni modifica che nessuna regola invia a qualcun altro.",
      rule: ({ what, verb, amount, agent }) =>
        `${[
          verb === "create"
            ? "Nuovi record"
            : verb === "update"
              ? "Aggiornamenti"
              : verb === "delete"
                ? "Eliminazioni"
                : "Modifiche",
          what ? `in ${what}` : null,
          amount ? `oltre ${amount}` : null,
          agent ? `di ${agent}` : null,
        ]
          .filter(Boolean)
          .join(" ")}.`,
    },
  },
  de: {
    why: {
      step: "Dieser Schritt braucht Ihre Freigabe.",
      matrix: "Ihre Einstellungen für dieses Tool verlangen eine Freigabe.",
      grant: "Der Zugriff dieses Agenten auf das Tool verlangt eine Freigabe.",
      mode: "Dieser Agent schlägt Änderungen nur vor.",
      person: "Die betroffene Person möchte Änderungen vorher sehen.",
      always: "Eine Änderung wie diese unterschreibt immer ein Mensch.",
      held: "Er ist angehalten, während wir ein gefundenes Problem beheben.",
      retry_reworded:
        "Wir haben in diesem Schritt schon eine ähnliche Änderung gemacht; prüfen Sie vor der Freigabe, dass es nicht dieselbe ist.",
      retry_unconfirmed:
        "Ein früherer Versuch dieser Änderung ist vielleicht schon durchgegangen; prüfen Sie Ihr Tool vor der Freigabe.",
      draft:
        "Dieser Lauf geht mit einer Korrektur weiter, die wir entworfen haben: Jede Änderung braucht Ihre Freigabe.",
    },
    stage: {
      trial: "Der Agent ist in der Probephase: Jede Änderung braucht eine Freigabe.",
      signoff:
        "Der Agent wartet auf Ihre Freigabe für den Start: Jede Änderung braucht eine Freigabe.",
    },
    byRule: "Ihre Freigaberegeln senden es an Sie.",
    team: {
      viewer: "Sieht alles, gibt nichts frei.",
      everythingElse: "Jede Änderung, die keine Regel an jemand anderen sendet.",
      rule: ({ what, verb, amount, agent }) =>
        `${[
          verb === "create"
            ? "Neue Datensätze"
            : verb === "update"
              ? "Aktualisierungen"
              : verb === "delete"
                ? "Löschungen"
                : "Änderungen",
          what ? `in ${what}` : null,
          amount ? `über ${amount}` : null,
          agent ? `von ${agent}` : null,
        ]
          .filter(Boolean)
          .join(" ")}.`,
    },
  },
};

/** The lines that say why an item waits, in the reader's language. */
export function whyLines(
  why: {
    reasons: readonly WhyCode[];
    stage?: "trial" | "signoff" | undefined;
    route?: { source: string } | undefined;
  },
  locale: Locale,
): string[] {
  const w = DESK_WORDS[locale];
  const lines = why.reasons.map((code) =>
    code === "stage" ? w.stage[why.stage ?? "trial"] : w.why[code],
  );
  if (why.route?.source === "rule") lines.push(w.byRule);
  return lines;
}
