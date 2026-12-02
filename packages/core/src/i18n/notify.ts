// Notification words in each language (ARCHITECTURE §11.3, docs/plan.md §1.37). The Worker writes
// them, so they live here beside the release words. Fixed sentences with counts and one link;
// never a record's field (a vendor, an amount, a subject). Translations are marked for a fluent
// speaker's review, like the timeline's.
import type { Locale } from "./locale";

/** Counts a sentence may use; whole numbers, already formatted for the language. */
export interface NotifyNumbers {
  n: string;
  runs: string;
  changes: string;
  credits: string;
  /** v0.25 (§10.26): how many of the items continue a conversation with an area owner. */
  followUps: string;
  /** The week's Monday, written out for the language. */
  week: string;
}

export interface NotifyWords {
  itemsWaiting: {
    subject(count: number, x: NotifyNumbers): string;
    action: string;
    /**
     * v0.25 (§10.26): the one item is a follow-up in a run's conversation with its owner (`only`),
     * or some of several are (`line`, by how many).
     */
    followUp: { only: string; line(count: number, x: NotifyNumbers): string };
    /** What they are, by what each asks of you: "3 to approve · 2 questions · 30 to check". */
    kinds(c: { approve: string; answer: string; check: string }): string;
    /** The heading over the list of agents and how many each asks. */
    byAgent: string;
  };
  weeklyTable: {
    subject(x: NotifyNumbers): string;
    line(x: NotifyNumbers): string;
    action: string;
  };
  reconnect: { subject: string; line: string; action: string };
  credits: { subject(block: number, x: NotifyNumbers): string; line: string; action: string };
  leadMessage: {
    toClient(count: number, x: NotifyNumbers): string;
    toLead(count: number, x: NotifyNumbers): string;
    action: string;
  };
  signoff: { subject: string; line: string; action: string };
  /** §1.124: the lead replied on one of the client's requests (an issue or an ask). */
  issueUpdate: { subject: string; action: string };
  /** The email's last line. */
  footer: string;
}

// Reviewed by: nobody yet (needs a fluent speaker for es, fr, pt-BR, it, de).
export const NOTIFY_WORDS: Record<Locale, NotifyWords> = {
  en: {
    itemsWaiting: {
      subject: (c, x) =>
        c === 1 ? "1 item waits for you in Mezonas" : `${x.n} items wait for you in Mezonas`,
      action: "Open your inbox",
      followUp: {
        only: "A follow-up question waits for you in Mezonas",
        line: (c, x) =>
          c === 1
            ? "1 of them follows up on a conversation you are already in."
            : `${x.followUps} of them follow up on conversations you are already in.`,
      },
      kinds: (c) =>
        [
          c.approve !== "0" ? `${c.approve} to approve` : null,
          c.answer !== "0" ? `${c.answer} ${c.answer === "1" ? "question" : "questions"}` : null,
          c.check !== "0" ? `${c.check} to check` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      byAgent: "From your agents",
    },
    weeklyTable: {
      subject: (x) => `Your weekly summary for the week of ${x.week}`,
      line: (x) => `Last week: ${x.runs} runs done, ${x.changes} changes to your tools.`,
      action: "Open the weekly summary",
    },
    reconnect: {
      subject: "An account needs you to sign in again",
      line: "One of your connected tools stopped working. Sign in to it again so your agents keep going.",
      action: "Open your accounts",
    },
    credits: {
      subject: (b, x) =>
        b === 0
          ? "You have used this month's included credits"
          : `You have used ${x.credits} credits beyond this month's included ones`,
      line: "Your settings say what happens next.",
      action: "Open your settings",
    },
    leadMessage: {
      toClient: (c, x) =>
        c === 1
          ? "You have a new message from your Mezonas lead"
          : `You have ${x.n} new messages from your Mezonas lead`,
      toLead: (c, x) =>
        c === 1 ? "A client sent you a new message" : `A client sent you ${x.n} new messages`,
      action: "Read and reply",
    },
    signoff: {
      subject: "An agent waits for your approval to go live",
      line: "See what it did during its trial and approve it in your inbox.",
      action: "Open your inbox",
    },
    issueUpdate: {
      subject: "Your Mezonas lead replied to your request",
      action: "Read and reply",
    },
    footer: "This email is from Mezonas. You choose which emails you get in your settings.",
  },
  es: {
    itemsWaiting: {
      subject: (c, x) =>
        c === 1 ? "1 elemento le espera en Mezonas" : `${x.n} elementos le esperan en Mezonas`,
      action: "Abrir su bandeja",
      followUp: {
        only: "Una pregunta de seguimiento le espera en Mezonas",
        line: (c, x) =>
          c === 1
            ? "1 de ellos sigue una conversación en la que ya participa."
            : `${x.followUps} de ellos siguen conversaciones en las que ya participa.`,
      },
      kinds: (c) =>
        [
          c.approve !== "0" ? `${c.approve} por aprobar` : null,
          c.answer !== "0" ? `${c.answer} ${c.answer === "1" ? "pregunta" : "preguntas"}` : null,
          c.check !== "0" ? `${c.check} por revisar` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      byAgent: "De sus agentes",
    },
    weeklyTable: {
      subject: (x) => `Su resumen de la semana del ${x.week}`,
      line: (x) =>
        `La semana pasada: ${x.runs} ejecuciones hechas, ${x.changes} cambios en sus herramientas.`,
      action: "Abrir el resumen semanal",
    },
    reconnect: {
      subject: "Una cuenta necesita que vuelva a iniciar sesión",
      line: "Una de sus herramientas conectadas dejó de funcionar. Vuelva a iniciar sesión para que sus agentes sigan.",
      action: "Abrir sus cuentas",
    },
    credits: {
      subject: (b, x) =>
        b === 0
          ? "Ha usado los créditos incluidos este mes"
          : `Ha usado ${x.credits} créditos más allá de los incluidos este mes`,
      line: "Su configuración indica lo que pasa ahora.",
      action: "Abrir su configuración",
    },
    leadMessage: {
      toClient: (c, x) =>
        c === 1
          ? "Tiene un mensaje nuevo de su responsable en Mezonas"
          : `Tiene ${x.n} mensajes nuevos de su responsable en Mezonas`,
      toLead: (c, x) =>
        c === 1
          ? "Un cliente le envió un mensaje nuevo"
          : `Un cliente le envió ${x.n} mensajes nuevos`,
      action: "Leer y responder",
    },
    signoff: {
      subject: "Un agente espera su aprobación para empezar",
      line: "Vea lo que hizo durante su prueba y apruébelo en su bandeja.",
      action: "Abrir su bandeja",
    },
    issueUpdate: {
      subject: "Su responsable en Mezonas respondió a su solicitud",
      action: "Leer y responder",
    },
    footer: "Este correo es de Mezonas. Usted elige qué correos recibe en su configuración.",
  },
  fr: {
    itemsWaiting: {
      subject: (c, x) =>
        c === 1
          ? "1 élément vous attend dans Mezonas"
          : `${x.n} éléments vous attendent dans Mezonas`,
      action: "Ouvrir votre boîte de réception",
      followUp: {
        only: "Une question de suivi vous attend dans Mezonas",
        line: (c, x) =>
          c === 1
            ? "1 d'entre eux fait suite à une conversation à laquelle vous participez déjà."
            : `${x.followUps} d'entre eux font suite à des conversations auxquelles vous participez déjà.`,
      },
      kinds: (c) =>
        [
          c.approve !== "0" ? `${c.approve} à approuver` : null,
          c.answer !== "0" ? `${c.answer} ${c.answer === "1" ? "question" : "questions"}` : null,
          c.check !== "0" ? `${c.check} à vérifier` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      byAgent: "De vos agents",
    },
    weeklyTable: {
      subject: (x) => `Votre bilan de la semaine du ${x.week}`,
      line: (x) =>
        `La semaine dernière : ${x.runs} exécutions faites, ${x.changes} modifications dans vos outils.`,
      action: "Ouvrir le bilan de la semaine",
    },
    reconnect: {
      subject: "Un compte vous demande de vous reconnecter",
      line: "Un de vos outils connectés ne fonctionne plus. Reconnectez-vous pour que vos agents continuent.",
      action: "Ouvrir vos comptes",
    },
    credits: {
      subject: (b, x) =>
        b === 0
          ? "Vous avez utilisé les crédits inclus ce mois-ci"
          : `Vous avez utilisé ${x.credits} crédits au-delà de ceux inclus ce mois-ci`,
      line: "Vos paramètres indiquent la suite.",
      action: "Ouvrir vos paramètres",
    },
    leadMessage: {
      toClient: (c, x) =>
        c === 1
          ? "Vous avez un nouveau message de votre responsable Mezonas"
          : `Vous avez ${x.n} nouveaux messages de votre responsable Mezonas`,
      toLead: (c, x) =>
        c === 1
          ? "Un client vous a envoyé un nouveau message"
          : `Un client vous a envoyé ${x.n} nouveaux messages`,
      action: "Lire et répondre",
    },
    signoff: {
      subject: "Un agent attend votre approbation pour démarrer",
      line: "Voyez ce qu'il a fait pendant son essai et approuvez-le dans votre boîte de réception.",
      action: "Ouvrir votre boîte de réception",
    },
    issueUpdate: {
      subject: "Votre responsable Mezonas a répondu à votre demande",
      action: "Lire et répondre",
    },
    footer:
      "Cet e-mail vient de Mezonas. Vous choisissez les e-mails que vous recevez dans vos paramètres.",
  },
  "pt-BR": {
    itemsWaiting: {
      subject: (c, x) =>
        c === 1 ? "1 item espera por você no Mezonas" : `${x.n} itens esperam por você no Mezonas`,
      action: "Abrir sua caixa de entrada",
      followUp: {
        only: "Uma pergunta de acompanhamento espera por você no Mezonas",
        line: (c, x) =>
          c === 1
            ? "1 deles continua uma conversa da qual você já participa."
            : `${x.followUps} deles continuam conversas das quais você já participa.`,
      },
      kinds: (c) =>
        [
          c.approve !== "0" ? `${c.approve} para aprovar` : null,
          c.answer !== "0" ? `${c.answer} ${c.answer === "1" ? "pergunta" : "perguntas"}` : null,
          c.check !== "0" ? `${c.check} para verificar` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      byAgent: "Dos seus agentes",
    },
    weeklyTable: {
      subject: (x) => `Seu resumo da semana de ${x.week}`,
      line: (x) =>
        `Semana passada: ${x.runs} execuções feitas, ${x.changes} alterações nas suas ferramentas.`,
      action: "Abrir o resumo semanal",
    },
    reconnect: {
      subject: "Uma conta precisa que você entre de novo",
      line: "Uma das suas ferramentas conectadas parou de funcionar. Entre de novo para que seus agentes continuem.",
      action: "Abrir suas contas",
    },
    credits: {
      subject: (b, x) =>
        b === 0
          ? "Você usou os créditos incluídos deste mês"
          : `Você usou ${x.credits} créditos além dos incluídos deste mês`,
      line: "Suas configurações dizem o que acontece agora.",
      action: "Abrir suas configurações",
    },
    leadMessage: {
      toClient: (c, x) =>
        c === 1
          ? "Você tem uma nova mensagem do seu responsável na Mezonas"
          : `Você tem ${x.n} novas mensagens do seu responsável na Mezonas`,
      toLead: (c, x) =>
        c === 1
          ? "Um cliente enviou uma nova mensagem"
          : `Um cliente enviou ${x.n} novas mensagens`,
      action: "Ler e responder",
    },
    signoff: {
      subject: "Um agente espera sua aprovação para começar",
      line: "Veja o que ele fez durante o teste e aprove na sua caixa de entrada.",
      action: "Abrir sua caixa de entrada",
    },
    issueUpdate: {
      subject: "Seu responsável na Mezonas respondeu à sua solicitação",
      action: "Ler e responder",
    },
    footer: "Este e-mail é do Mezonas. Você escolhe quais e-mails recebe nas suas configurações.",
  },
  it: {
    itemsWaiting: {
      subject: (c, x) =>
        c === 1 ? "1 elemento ti aspetta in Mezonas" : `${x.n} elementi ti aspettano in Mezonas`,
      action: "Apri la posta in arrivo",
      followUp: {
        only: "Una domanda di seguito ti aspetta in Mezonas",
        line: (c, x) =>
          c === 1
            ? "1 di questi continua una conversazione a cui partecipi già."
            : `${x.followUps} di questi continuano conversazioni a cui partecipi già.`,
      },
      kinds: (c) =>
        [
          c.approve !== "0" ? `${c.approve} da approvare` : null,
          c.answer !== "0" ? `${c.answer} ${c.answer === "1" ? "domanda" : "domande"}` : null,
          c.check !== "0" ? `${c.check} da controllare` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      byAgent: "Dai suoi agenti",
    },
    weeklyTable: {
      subject: (x) => `Il tuo riepilogo della settimana del ${x.week}`,
      line: (x) =>
        `La settimana scorsa: ${x.runs} esecuzioni fatte, ${x.changes} modifiche ai tuoi strumenti.`,
      action: "Apri il riepilogo settimanale",
    },
    reconnect: {
      subject: "Un account ti chiede di accedere di nuovo",
      line: "Uno dei tuoi strumenti collegati ha smesso di funzionare. Accedi di nuovo perché i tuoi agenti continuino.",
      action: "Apri i tuoi account",
    },
    credits: {
      subject: (b, x) =>
        b === 0
          ? "Hai usato i crediti inclusi questo mese"
          : `Hai usato ${x.credits} crediti oltre quelli inclusi questo mese`,
      line: "Le tue impostazioni dicono cosa succede ora.",
      action: "Apri le impostazioni",
    },
    leadMessage: {
      toClient: (c, x) =>
        c === 1
          ? "Hai un nuovo messaggio dal tuo referente Mezonas"
          : `Hai ${x.n} nuovi messaggi dal tuo referente Mezonas`,
      toLead: (c, x) =>
        c === 1
          ? "Un cliente ti ha inviato un nuovo messaggio"
          : `Un cliente ti ha inviato ${x.n} nuovi messaggi`,
      action: "Leggi e rispondi",
    },
    signoff: {
      subject: "Un agente aspetta la tua approvazione per partire",
      line: "Guarda cosa ha fatto durante la prova e approva dalla posta in arrivo.",
      action: "Apri la posta in arrivo",
    },
    issueUpdate: {
      subject: "Il tuo referente Mezonas ha risposto alla tua richiesta",
      action: "Leggi e rispondi",
    },
    footer: "Questa email è di Mezonas. Scegli quali email ricevere nelle impostazioni.",
  },
  de: {
    itemsWaiting: {
      subject: (c, x) =>
        c === 1
          ? "1 Eintrag wartet in Mezonas auf Sie"
          : `${x.n} Einträge warten in Mezonas auf Sie`,
      action: "Posteingang öffnen",
      followUp: {
        only: "Eine Rückfrage wartet in Mezonas auf Sie",
        line: (c, x) =>
          c === 1
            ? "1 davon setzt ein Gespräch fort, an dem Sie schon beteiligt sind."
            : `${x.followUps} davon setzen Gespräche fort, an denen Sie schon beteiligt sind.`,
      },
      kinds: (c) =>
        [
          c.approve !== "0" ? `${c.approve} zu genehmigen` : null,
          c.answer !== "0" ? `${c.answer} ${c.answer === "1" ? "Frage" : "Fragen"}` : null,
          c.check !== "0" ? `${c.check} zu prüfen` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      byAgent: "Von Ihren Agenten",
    },
    weeklyTable: {
      subject: (x) => `Ihre Wochenübersicht für die Woche vom ${x.week}`,
      line: (x) =>
        `Letzte Woche: ${x.runs} Durchläufe erledigt, ${x.changes} Änderungen in Ihren Tools.`,
      action: "Wochenübersicht öffnen",
    },
    reconnect: {
      subject: "Ein Konto braucht eine neue Anmeldung",
      line: "Eines Ihrer verbundenen Tools funktioniert nicht mehr. Melden Sie sich neu an, damit Ihre Agenten weiterarbeiten.",
      action: "Ihre Konten öffnen",
    },
    credits: {
      subject: (b, x) =>
        b === 0
          ? "Sie haben die in diesem Monat enthaltenen Credits verbraucht"
          : `Sie haben ${x.credits} Credits über die in diesem Monat enthaltenen hinaus verbraucht`,
      line: "Ihre Einstellungen sagen, wie es weitergeht.",
      action: "Einstellungen öffnen",
    },
    leadMessage: {
      toClient: (c, x) =>
        c === 1
          ? "Sie haben eine neue Nachricht von Ihrer Ansprechperson bei Mezonas"
          : `Sie haben ${x.n} neue Nachrichten von Ihrer Ansprechperson bei Mezonas`,
      toLead: (c, x) =>
        c === 1
          ? "Ein Kunde hat Ihnen eine neue Nachricht geschickt"
          : `Ein Kunde hat Ihnen ${x.n} neue Nachrichten geschickt`,
      action: "Lesen und antworten",
    },
    signoff: {
      subject: "Ein Agent wartet auf Ihre Freigabe für den Start",
      line: "Sehen Sie, was er in der Testphase getan hat, und geben Sie ihn in Ihrem Posteingang frei.",
      action: "Posteingang öffnen",
    },
    issueUpdate: {
      subject: "Ihr Ansprechpartner bei Mezonas hat auf Ihre Anfrage geantwortet",
      action: "Lesen und antworten",
    },
    footer:
      "Diese E-Mail kommt von Mezonas. Welche E-Mails Sie bekommen, wählen Sie in Ihren Einstellungen.",
  },
};
