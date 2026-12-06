// Italian. Written with the code; a fluent speaker reviews it before a client sees it (plan §1.18).
// Informal "tu", as most Italian business software addresses its users.
import type { Messages } from "../catalog";

export const it: Messages = {
  // ── Common ──
  "common.loading": "Caricamento…",
  "common.tryAgain": "Riprova",
  "common.cancel": "Annulla",
  "common.save": "Salva",
  "common.saving": "Salvataggio…",
  "common.copy": "Copia",
  "common.copied": "Copiato",
  "common.sending": "Invio…",
  "common.send": "Invia",
  "common.enterToSend": "Invio per inviare, Maiusc+Invio per andare a capo",
  "voice.dictate": "Detta",
  "voice.stop": "Ferma",
  "voice.listening": "In ascolto…",
  "voice.writing": "Trascrizione…",
  "voice.blocked": "Il browser non ci ha permesso di usare il microfono.",
  "voice.failed": "Non siamo riusciti a trascriverlo. Riprovi.",
  "attach.add": "Allega",
  "attach.uploading": "Caricamento…",
  "attach.remove": "Rimuovi",
  "attach.failed": "Non siamo riusciti a caricarlo. Riprovi.",
  "attach.refused": "{name}: alleghi PDF o immagini.",
  "common.filter": "Filtro",
  "common.sections": "Sezioni",
  "common.waiting": "In attesa",
  "common.waitingOnYou": "Aspetta te",
  "common.expired": "Scaduto",
  "common.notBuiltTitle": "Non ancora pronta",
  "common.notBuiltBody": "Questa schermata arriva in una prossima fase.",
  "common.notFoundTitle": "Pagina non trovata",
  "common.notFoundBody": "Qui non c'è nessuna pagina.",
  "common.yes": "Sì",
  "common.no": "No",
  "common.optional": "facoltativo",
  "common.close": "Chiudi",

  // ── Error pages (a page that failed to load) ──
  "errorPage.notFound.run": "Non abbiamo trovato questa esecuzione.",
  "errorPage.notFound.agent": "Non abbiamo trovato questo agente.",
  "errorPage.notFound.record": "Non abbiamo trovato questo record.",
  "errorPage.notFound.document": "Non abbiamo trovato questo documento.",
  "errorPage.notFound.conversation": "Non abbiamo trovato questa conversazione.",
  "errorPage.notFound.client": "Non abbiamo trovato questo cliente.",
  "errorPage.notFound.template": "Non abbiamo trovato questo modello.",
  "errorPage.notFound.skill": "Non abbiamo trovato questa competenza.",
  "errorPage.notFound.page": "Non abbiamo trovato questa pagina.",
  "errorPage.notFound.line": "Potrebbe essere stato rimosso, o il link è di un altro account.",
  "errorPage.connection.title": "Serve un collegamento che non hai ancora fatto.",
  "errorPage.connection.line": "Collegalo in Connettori, poi torna su questa pagina.",
  "errorPage.forbidden.title": "Non hai accesso a questa pagina.",
  "errorPage.failure": "Qualcosa è andato storto nel caricare questa pagina. Riprova tra poco.",
  "errorPage.crash":
    "Qualcosa è andato storto nel mostrare questa pagina. Riprova o vai a un'altra pagina.",
  "errorPage.crashPart":
    "Non è stato possibile mostrare questa parte. Riprova o vai a un'altra pagina.",
  "errorPage.back.home": "Vai alla home",
  "errorPage.back.runs": "Vai a Esecuzioni",
  "errorPage.back.records": "Vai a Record",
  "errorPage.back.sloan": "Vai a Sloan",
  "errorPage.back.accounts": "Vai a Connettori",
  "errorPage.back.clients": "Vai a Clienti",
  "errorPage.back.lab": "Vai al laboratorio agenti",
  "errorPage.back.skills": "Vai a Competenze",
  "errorPage.report": "Segnala un problema",
  "errorPage.reportComment": "Questa pagina non si è caricata.",
  "errorPage.reported": "Grazie, abbiamo avvisato il team.",

  // ── Errors ──
  "error.not_found": "Non trovato.",
  "error.forbidden": "Non hai accesso a questo contenuto.",
  "error.network":
    "Non riusciamo a raggiungere Mezonas in questo momento. Controlla la connessione e riprova.",
  "error.internal": "Qualcosa è andato storto da parte nostra. Riprova tra poco.",
  "error.invalid_request": "Qualcosa non va. Controlla e riprova.",
  "error.invalid_response": "Abbiamo ricevuto una risposta inattesa. Riprova.",
  "error.unauthenticated": "La sessione è scaduta. Accedi di nuovo.",
  "error.no_access":
    "Il tuo account non è ancora collegato a un cliente. Chiedi al tuo referente Mezonas.",
  "error.conflict": "Esiste già.",
  "error.no_op": "Niente da cambiare: è già così.",
  "error.already_resolved": "Qualcuno ha già risposto.",
  "error.expired": "È scaduto.",
  "error.changed": "Questa voce è cambiata da quando l'hai aperta; guardala di nuovo.",
  "error.run_ended": "Questa esecuzione è terminata; non verrà fatto nulla con questa voce.",
  "error.fingerprint_required": "Questa pagina non è aggiornata; ricaricala e guarda di nuovo.",
  "error.signature_required":
    "Serve la firma del tuo telefono. Firma con Face ID o l'impronta nell'app, oppure decidi da un browser.",
  "error.not_assignee": "Questo aspetta un'altra persona.",
  "error.not_connected": "Questo strumento non è collegato.",
  "error.not_available": "Non è ancora disponibile.",
  "error.too_large": "Il file è troppo grande.",
  "error.empty": "È vuoto.",
  "error.invalid_state": "Non si può fare in questo momento.",
  "error.feedback_off": "Il feedback non è attivo per te.",
  "error.not_configured": "Non è ancora configurato su questo sito.",
  "error.loosening": "Solo noi possiamo allargarlo. Tu puoi restringerlo.",
  "error.invalid_credentials": "Compila tutti i campi.",
  "error.invalid_grant": "Questo accesso non è possibile per questo strumento.",
  "error.organization_exists": "Questa organizzazione è già nella rubrica.",
  "error.vendor_linked": "Un'altra organizzazione è già la voce di questo fornitore.",
  "error.unknown_organization": "Questa organizzazione non è nella rubrica.",
  "error.invalid_csv":
    "Non riusciamo a leggere questo file. Controlli che abbia una riga di intestazione e una colonna del nome.",
  "error.connector_failed": "Lo strumento collegato non ha risposto. Riprovi tra un momento.",
  "error.not_importable": "La rubrica importa da Zoho CRM o Podio.",
  "error.contact_exists": "Qualcuno nella rubrica ha già questo indirizzo email o numero.",
  "error.rate_limited": "Attendi un minuto e riprova.",
  "error.daily_limit": "Hai raggiunto il limite di oggi per questo. Riprova domani.",
  "error.no_address": "Non conosciamo l'indirizzo di questo account. Collegalo di nuovo.",
  "error.different_account":
    "Questo account è diverso da quello collegato qui. Scollegalo prima, poi collega l'altro.",
  "error.different_company":
    "La tua contabilità qui viene da un'altra azienda QuickBooks. Chiedici di cambiare azienda.",
  "error.sync_running":
    "Stiamo leggendo la contabilità di questa azienda proprio ora. Riprova tra qualche minuto.",
  "error.invalid_hours":
    "Questi orari non possono essere salvati. Indica l'orario di almeno un giorno e tieni ogni assenza sotto un anno.",
  "error.sends_form":
    "Questo pulsante invia il modulo. Segna il clic come quello che lo invia, oppure scegli un altro pulsante.",

  // ── Shell ──
  "shell.navigation": "Navigazione",
  "shell.account": "Account: {name}",
  "shell.signOut": "Esci",
  "shell.noClient": "Nessun cliente",
  "shell.search": "Cerca",
  "shell.searchPlaceholder": "Cerca i tuoi agenti, esecuzioni, registrazioni e persone",
  "shell.menu": "Menu",
  "shell.closeMenu": "Chiudi il menu",
  "shell.collapse": "Comprimi",
  "shell.expand": "Espandi",
  "shell.switchAgent": "Cambia agente",
  "shell.theme": "Tema",
  "shell.theme.system": "Sistema",
  "shell.theme.light": "Chiaro",
  "shell.theme.dark": "Scuro",
  "search.title": "Ricerca",
  "search.close": "Chiudi la ricerca",
  "search.hint": "Scrivi un nome, un numero di esecuzione, un importo o un numero di fattura.",
  "search.empty": "Nessun risultato per «{q}».",
  "search.group.agents": "Agenti",
  "search.group.runs": "Esecuzioni",
  "search.group.records": "Registrazioni",
  "search.group.people": "Persone",
  "search.group.documents": "Documenti",
  "search.runsAbout": {
    one: "{count} esecuzione su {name}",
    other: "{count} esecuzioni su {name}",
  },
  "nav.connectors": "Connettori",
  "nav.lead": "Il tuo referente Mezonas",
  "ui.moreDetails": "Più dettagli",
  "ui.fewerDetails": "Meno dettagli",
  "ui.showAll": "Mostra tutto",
  "ui.showLess": "Mostra meno",
  "ui.step.done": "Fatto",
  "ui.step.current": "In corso",
  "ui.step.waiting": "In attesa di te",
  "ui.step.failed": "Non riuscito",
  "ui.step.person": "Passo di una persona",
  "ui.step.todo": "Non iniziato",
  "ui.before": "Prima",
  "ui.after": "Dopo",

  // ── Language ──
  "language.label": "Lingua",
  "language.followClient": "Lingua del team",
  "language.followBrowser": "Lingua del browser",
  "language.clientDefault": "Lingua di {client}",
  "language.clientDefaultHint":
    "Tutti in {client} leggono in questa lingua, se non ne scelgono un'altra.",
  "language.clientDefaultNone": "La lingua del browser di ciascuno",

  // ── Navigation and pages ──
  "nav.runs": "Esecuzioni",
  "nav.reports": "Report",
  "nav.requests": "Richieste",
  "nav.settings": "Impostazioni",
  "nav.contacts": "Contatti",

  // ── Overview ──
  "overview.noServices": "Ancora nessun agente. Li configuriamo insieme a te e compaiono qui.",
  "overview.inboxItems": {
    one: "elemento nella posta in arrivo",
    other: "elementi nella posta in arrivo",
  },
  "overview.findings": "Cosa serve da te adesso",
  "overview.findingReminder": "Promemoria",
  // ── The Table and the agent page (UI-1a) ──
  "table.greeting.morning": "Buongiorno, {name}",
  "table.greeting.afternoon": "Buon pomeriggio, {name}",
  "table.greeting.evening": "Buonasera, {name}",
  "table.hello.morning": "Buongiorno",
  "table.hello.afternoon": "Buon pomeriggio",
  "table.hello.evening": "Buonasera",
  "table.askSloan": "Chiedi a Sloan",
  "table.meta.waiting": { one: "{count} aspetta te", other: "{count} aspettano te" },
  "table.lastRun": "Ultima esecuzione",
  "table.noRunsYet": "Ancora nessuna esecuzione.",
  "table.stepOf": "Passo {index} di {total}",
  "table.started": "iniziata {time}",
  "table.latest": "Le ultime dai tuoi agenti",
  "table.seeAllRuns": "Vedi tutte le esecuzioni",
  "table.dueToday": "Scade oggi",
  "table.due": "Scade {time}",
  "table.reviewSign": "Controlla e approva",
  "table.openItem": "Apri",
  "table.notNow": "Non ora",
  "table.lead.yourReply": "La tua risposta",
  "table.lead.reply": "Rispondi a {name}",
  "table.lead.sent": "Inviato. {name} ti risponde nei tuoi messaggi.",
  // QA round 1: the client's status model (portal/status.ts).
  "state.run.running": "In corso",
  "state.run.done": "Fatto",
  "state.run.failed": "Non riuscito",
  "state.run.stopped": "Interrotto",
  "state.agent.working": "Al lavoro",
  "state.agent.ready": "Pronto",
  "state.agent.paused": "In pausa",
  "state.agent.settingUp": "In preparazione",
  "runs.waitedOnYou": "Ha aspettato te per {duration}",
  "runsPage.perDay.day": "{day}: {parts}",
  "agent.stage.trial": "In prova",
  "agent.stage.signoff": "Aspetta la tua approvazione per partire",
  "agent.pause": "Metti in pausa",
  "agent.resume": "Riprendi",
  "agent.pauseReason": "Perché metti in pausa {name}?",
  "agent.pauseHelp": "Non partono nuove esecuzioni. Quelle già in corso finiscono.",
  "agent.pauseConfirm": "Metti in pausa {name}",
  "agent.pausedByYou": "In pausa da te: {reason}",
  "agent.pausedByYouAlone": "In pausa da te",
  "agent.pausedByUs": "In pausa da noi: {reason}",
  "agent.pausedByUsAlone": "In pausa da noi",
  "agent.pausedUntil": "Fino a {time}",
  "agent.resumeOurs": "L'abbiamo messo in pausa noi. Chiedi al tuo referente di riprenderlo.",
  "agent.missed": {
    one: "Durante la pausa, tra {from} e {to}, è arrivato {count} evento che l'avrebbe avviato. Non è partito da solo.",
    other:
      "Durante la pausa, tra {from} e {to}, sono arrivati {count} eventi che l'avrebbero avviato. Nessuno è partito da solo.",
  },
  "agent.missedOrMore":
    "Durante la pausa, tra {from} e {to}, sono arrivati {count} o più eventi che l'avrebbero avviato. Nessuno è partito da solo.",
  "agent.missedUncounted":
    "Durante la pausa, tra {from} e {to}, sono arrivati più eventi di quanti possiamo controllarne in una volta. Alcuni forse l'avrebbero avviato. Nessuno è partito da solo.",
  "agent.missedAsk": "Chiedi al tuo referente di eseguirli, se ti servono.",
  "agent.rightNow": "In questo momento",
  "agent.nothingRunning":
    "Niente in corso ora. La prossima esecuzione compare qui, passo per passo.",
  "agent.openRun": "Apri l'esecuzione",
  "agent.latest": "Le ultime da {name}",
  "agent.history": "Cronologia",
  "agent.took": "Durata: {duration}",
  "agent.reach": "Connettori usati da {name}",
  "agent.reachChange": "Modifica",
  "agent.reachNone": "{name} non usa ancora nessuno dei tuoi connettori.",
  "agent.revoked": "Nessun accesso",
  "agent.runNow": "Esegui ora",
  "agent.run": "Avvia",
  "agent.runStarted": "{name} è partito.",

  // ── Inbox ──
  "inbox.emptyOpen": "Al momento non ti aspetta nulla.",
  "inbox.kind.external_action": "Modifica",
  "inbox.kind.approval": "Approvazione",
  "inbox.kind.request": "Domanda",
  "inbox.kind.review": "Revisione",
  "inbox.kind.extraction_review": "Controllo",
  "inbox.kind.change_request": "Richiesta",
  "inbox.outcome.approved": "Approvato",
  "inbox.outcome.approvedBy": "Approvato da {name}",
  "inbox.outcome.rejected": "Rifiutato",
  "inbox.outcome.rejectedBy": "Rifiutato da {name}",
  "inbox.outcome.answered": "Risposto",
  "inbox.outcome.answeredBy": "Risposto da {name}",
  "inbox.outcome.declined": "Declinato",
  "inbox.outcome.declinedBy": "Declinato da {name}",
  "inbox.outcome.resolved": "Risolto",
  "inbox.outcome.resolvedBy": "Risolto da {name}",
  "inbox.outcome.reason": "Motivo: {reason}",
  "inbox.status.needsApproval": "Da approvare",
  "inbox.status.needsAnswer": "Serve una risposta",
  "inbox.yourAnswer": "La tua risposta",
  "inbox.viewRun": "Vedi l'esecuzione",
  "inbox.nothingChangesUntilSign": "Nulla cambia nello strumento finché non approvi.",
  "inbox.waitsUntil": "Aspetta fino a {time}.",
  "inbox.openRequestsQueue": "Apri la coda delle richieste",
  "inbox.decline": "Declina",
  "inbox.sendAnswer": "Invia la risposta",
  "inbox.undo": "Annulla",
  "inbox.undoWindow": "Approvato. Facciamo la modifica tra un minuto; puoi ancora annullarla.",
  // R5: an answer after the run went ahead, and the undo a late no is offered (§1.86)
  "inbox.late.answeredYes": "Risposta sì alle {time}, dopo che eravamo già andati avanti.",
  "inbox.late.answeredNo": "Risposta no alle {time}, dopo che eravamo già andati avanti.",
  "inbox.late.yes": "Non c'è altro da fare.",
  "inbox.late.offer": "Possiamo annullare la modifica, se nessuno l'ha cambiata da allora.",
  "inbox.late.undo": "Annulla questa modifica",
  "inbox.late.done": "Annullata. Abbiamo rimesso tutto com'era.",
  "inbox.late.failed":
    "Non siamo riusciti ad annullare la modifica. Il tuo referente Mezonas se ne occuperà.",
  "inbox.late.none":
    "Non si può annullare. I messaggi inviati non si possono ritirare, e nemmeno questa modifica.",
  "inbox.late.nothing":
    "Non è cambiato nulla nei tuoi strumenti, quindi non c'è niente da annullare.",
  "inbox.late.refused.changed_since":
    "Qualcuno l'ha cambiata dopo di noi, quindi l'abbiamo lasciata così.",
  "inbox.late.refused.record_gone": "Il record non esiste più.",
  "inbox.late.refused.already_undone": "È già tornata com'era.",
  "inbox.late.refused.other":
    "Non siamo riusciti ad annullarla. Il tuo referente Mezonas se ne occuperà.",
  "inbox.reject": "Rifiuta",
  "inbox.rejectWhy": "Perché (facoltativo)",
  "inbox.sign": "Approva",
  "inbox.findingSteps": "Cosa fare",
  "inbox.sentAs": "Come partirà",
  "inbox.sentAsNote":
    "Il primo SMS a una persona, e il primo dopo 30 giorni, riporta il vostro nome e finisce con come disiscriversi. Lo aggiungiamo noi.",
  "inbox.findingDone": "Fatto",
  "inbox.signAndUpdate": "Approva e aggiorna {tool}",
  // B3: a change that rests on a decision nobody has discussed
  "inbox.undiscussed": "Si basa su una decisione che nessuno ha ancora discusso: {what}", // fluent review
  // ── Your Desk (UI-1b) ──
  "desk.subtitle": "Quello che i tuoi agenti ti chiedono, e quello che hanno fatto.", // fluent review
  "desk.filter.agent": "Agente",
  "desk.filter.allAgents": "Tutti gli agenti",
  "desk.view.label": "Vista della posta in arrivo", // fluent review
  "desk.view.later": "Non ora",
  "desk.view.done": "Fatto",
  "desk.empty.waiting": "Al momento niente ti aspetta.",
  "desk.empty.questions": "Al momento non ci sono domande per te.",
  "desk.empty.later": "Niente messo da parte. Quello che rimandi con «Non ora» compare qui.", // fluent review
  "desk.empty.done": "Ancora niente di fatto.",
  "desk.day.today": "Oggi",
  "desk.day.yesterday": "Ieri",
  "desk.day.doneThisWeek": "Fatto questa settimana",
  "desk.pick": "Scegli una voce a sinistra per vederla qui.",
  "desk.chip.sign": "Richiede la tua approvazione",
  "desk.chip.code": "Inserisci il codice",
  "desk.chip.todo": "Da fare",
  "desk.chip.answer": "Rispondi",
  "desk.chip.request": "Richiesta",
  "desk.chip.done": "Fatto",
  "desk.chip.back": "Torna {time}",
  // v0.25 (§10.26): a question that continues a run's conversation with its owner.
  "desk.followUp": "Seguito",
  "desk.batch.count": { one: "{count} modifica", other: "{count} modifiche" },
  "desk.batch.title": { one: "{count} modifica in {what}", other: "{count} modifiche in {what}" },
  "desk.batch.lead": {
    one: "Un passo ha preparato questa modifica. Togli la spunta a quello che non vuoi approvare.",
    other:
      "Un passo ha preparato queste {count} modifiche. Togli la spunta a quelle che non vuoi approvare.",
  },
  "desk.batch.include": "Approva {what}",
  "desk.batch.rejectAll": "Rifiuta tutte",
  "desk.batch.rejectSome": { one: "Rifiuta {count}", other: "Rifiuta {count}" },
  "desk.batch.signAll": { one: "Approva {count}", other: "Approva tutte e {count}" },
  "desk.batch.signSome": { one: "Approva {count} di {total}", other: "Approva {count} di {total}" },
  "desk.band.answer": "Aspetta la tua risposta",
  "desk.band.drafted": "{agent} l'ha preparato alle {time}",
  "desk.band.came": "Arrivato alle {time}",
  "desk.band.due": "scade {time}",
  "desk.band.later": "Messo da parte per dopo",
  "desk.band.resolvedAt": "Fatto alle {time}",
  "desk.viewer": "Puoi vederlo, ma non approvi per il tuo team.",
  "desk.snoozedUntil": "Messo da parte fino a {time}. Poi torna in «In attesa».", // fluent review
  "desk.notNow": "Non ora",
  "desk.openRequests": "Apri le richieste",
  "desk.edit": "Modifica",
  "desk.edited": "Hai cambiato questa modifica. Usiamo la tua versione.",
  "desk.afterYouSign": "Dopo la tua approvazione",
  // §1.121: a form request's card
  "desk.form.heading": "Il modulo che riceveranno: {title}", // fluent review
  "desk.form.fixed": "Domanda vostra", // fluent review
  "desk.form.added": "Aggiunta dall’agente", // fluent review
  "desk.form.required": "obbligatoria", // fluent review
  "desk.editHint": "Cambia quello che serve, poi salva. Lo ricontrolliamo prima che tu approvi.",
  "desk.editSave": "Salva le modifiche",
  "desk.edit.number": "Scrivi un numero, per esempio 1200.",
  "desk.edit.money": "Scrivi un importo, per esempio 1200.",
  "desk.snooze.until": "Fallo tornare",
  "desk.snooze.later": "Più tardi oggi",
  "desk.snooze.tomorrow": "Domani alle 8:00",
  "desk.snooze.monday": "Lunedì alle 8:00",
  "desk.outcome.signed": "Approvato da te",
  "desk.outcome.rejected": "Rifiutato da te",
  "desk.outcome.answered": "Risposto da te",
  "desk.outcome.declined": "Declinato da te",
  "desk.outcome.done": "Fatto da te",
  "desk.notDone": "Non fatto: {reason}",
  "desk.outcome.batch": {
    one: "{count} di {total} fatto da te",
    other: "{count} di {total} fatti da te",
  },
  "desk.undoLeft": { one: "{count} secondo per annullare", other: "{count} secondi per annullare" },
  "desk.worksheet.title": "Foglio di lavoro",
  "desk.worksheet.how": "Come ci è arrivato {agent}",
  "desk.worksheet.yourSign": "La tua approvazione",
  "desk.worksheet.earlierChange": "Apri la modifica precedente",
  "desk.team.title": "Chi approva cosa",
  "desk.team.undo": "Tempo per annullare",
  "desk.team.undoOff": "Disattivato",
  "desk.team.undoSeconds": { one: "{count} secondo", other: "{count} secondi" },
  "desk.team.undoHint":
    "Per quanto tempo dopo un'approvazione chi ha approvato può ancora ritirarla.",
  "desk.team.undoIs": "Tempo per annullare: {window}.",
  "desk.approvalSettings": "Impostazioni di approvazione",
  "change.now": "Ora",
  "change.recordSave.why": "Perché attende",
  "change.after": "Dopo la modifica",
  "change.createsIt": "Non esiste ancora: questa modifica lo crea.",
  "change.nothingRecorded": "Niente di registrato.",
  "change.field": "Campo",
  "change.value": "Valore",
  "change.noneYet": "Nessuno.",
  "change.unchanged": "Invariato:",
  "change.noChange": "Questa modifica lascia tutti i campi come sono.",
  "change.lines.description": "Descrizione",
  "change.lines.bookedTo": "Conto o articolo",
  "change.lines.qtyPrice": "Qtà × prezzo",
  "change.lines.amount": "Importo",
  "change.lines.total": "Totale",
  "change.files.name": "File",
  "change.files.size": "Dimensione",
  "change.item.added": "aggiunto",
  "change.item.removed": "rimosso",

  // ── Runs ──
  "runs.title": "Esecuzioni",
  "runs.empty": "Ancora nessuna esecuzione.",
  "runs.col.service": "Agente",
  "runs.col.status": "Stato",
  "runs.col.started": "Inizio",
  "runs.col.took": "Durata",
  "run.status.queued": "In coda",
  "run.status.running": "In corso",
  "run.status.waiting": "In attesa",
  "run.status.succeeded": "Fatto",
  "run.status.failed": "Non riuscito",
  "run.status.cancelled": "Annullato",
  // P-4: a conversation on the run timeline
  "run.conversation.sent": "Inviato",
  "run.conversation.reply": "Risposta",
  // P-6: stepping in, taking a conversation over, editing a message (docs/plan.md §1.68); needs a fluent review
  "run.conversation.takenOver": "{who} ha preso in mano la conversazione",
  "run.conversation.ended": "{who} ha chiuso la conversazione",
  "run.conversation.editedBy": "Modificato da {who} prima dell'invio",
  "run.conversation.takenOverByUs": "Abbiamo preso in mano la conversazione", // fluent review
  "run.conversation.endedByUs": "Abbiamo chiuso la conversazione", // fluent review
  "run.conversation.editedByUs": "L'abbiamo modificato prima dell'invio", // fluent review
  "run.conversation.takeOver": "Prendi in mano",
  "run.conversation.end": "Chiudi la conversazione",
  "run.conversation.reason": "Motivo (facoltativo)",
  "run.conversation.controlHint":
    "Prendi in mano: l'agente non invia altro e la domanda arriva sulla tua scrivania. Chiudi: l'agente si ferma qui.",
  "desk.steppedIn": "Siamo intervenuti: {reason}", // fluent review
  "desk.passedToYou": "Te l'abbiamo passato: {reason}", // fluent review
  "desk.editMessage": "Cambia il messaggio",
  "desk.editMessageSave": "Salva il messaggio",
  "desk.messageEdited":
    "Hai cambiato questo messaggio. Quello che approvi è esattamente ciò che parte.",
  "step.status.pending": "Non iniziato",
  "step.status.running": "In corso",
  "step.status.waiting": "In attesa",
  "step.status.succeeded": "Fatto",
  "step.status.failed": "Non riuscito",
  "step.status.skipped": "Saltato",
  "step.status.cancelled": "Annullato",
  "duration.seconds": "{n} s",
  "duration.minutes": "{n} min",
  "duration.hours": "{n} h",
  "duration.hoursMinutes": "{h} h {m} min",
  "duration.days": "{n} g",
  "duration.daysHours": "{d} g {h} h",
  "run.started": "Iniziata {time}",
  "run.notStarted": "Non ancora iniziata",
  "run.took": "durata {duration}",
  "run.whatHappened": "Cosa è successo",
  "run.stepsDone": { one: "{done} di {count} passo", other: "{done} di {count} passi" },
  "run.nothingYet": "Ancora niente da mostrare.",
  "run.changes": "Modifiche ai tuoi strumenti",
  "run.noChanges": "Nessuna modifica ai tuoi strumenti in questa esecuzione.",
  "run.approvals": "Approvazioni",
  "run.noApprovals": "Nessuna approvazione in questa esecuzione.",
  // Step panel (docs/plan.md §1.95): a run step's details, beside the run.
  "stepPanel.tab.step": "Passaggio",
  "stepPanel.tab.data": "Dati",
  "stepPanel.eyebrow": "Passaggio {n} di {count}",
  "stepPanel.status": "Stato",
  "stepPanel.started": "Inizio",
  "stepPanel.finished": "Fine",
  "stepPanel.took": "Durata",
  "stepPanel.tries": "Tentativi",
  "stepPanel.triesValue": { one: "{count} tentativo", other: "{count} tentativi" },
  "stepPanel.notYet": "Non ancora",
  "stepPanel.ai": "Letto dall'IA",
  "stepPanel.aiHint": "Un modello di IA ha letto ciò che è entrato per ricavare ciò che è uscito.",
  "stepPanel.input": "Cosa è entrato",
  "stepPanel.output": "Cosa è uscito",
  "stepPanel.nothing": "Niente di registrato.",
  "stepPanel.raw.show": "Mostra i dati grezzi",
  "stepPanel.raw.hide": "Nascondi i dati grezzi",
  "stepPanel.more": { one: "e altri {count}", other: "e altri {count}" },
  "stepPanel.table.open": "Apri la tabella completa",
  "stepPanel.table.back": "Torna al passaggio",
  "stepPanel.table.rows": { one: "{count} riga", other: "{count} righe" },
  "stepPanel.table.columns": {
    one: "{shown} di {count} colonna",
    other: "{shown} di {count} colonne",
  },
  "stepPanel.checks": "Controlli e approvazioni",
  "stepPanel.changes": "Modifiche ai tuoi strumenti",
  "stepPanel.data.records": "Record",
  "stepPanel.data.documents": "Documenti",
  "stepPanel.data.changes": "Modifiche",
  "stepPanel.data.empty":
    "Questo passaggio non ha creato, modificato né citato record, documenti o modifiche.",
  "stepPanel.data.document": "Documento {tail}",
  // R8: what a step's checks did, on the run's timeline (§1.86)
  "run.confer.person": "Verificato con {who}: {verdict}",
  "run.confer.second": "Una seconda verifica: {verdict}",
  "run.confer.away": "{who} era assente, quindi non abbiamo chiesto",
  "run.confer.on": "Verificato: {step}",
  "run.write.saved": "Salvato nei tuoi archivi",
  "run.write.saves": "Salva nei tuoi archivi",
  "run.write.changedIn": "Modificato in {connector}",
  "run.write.changesIn": "Modifica {connector}",
  "run.write.changedInTool": "Modificato nel tuo strumento",
  "run.write.changesInTool": "Modifica il tuo strumento",
  "run.confer.verdict.agree": "è d'accordo",
  "run.confer.verdict.disagree": "non è d'accordo",
  "run.confer.verdict.unsure": "non è sicuro",
  "run.confer.verdict.no_answer": "nessuna risposta",
  "run.approval.mode.in_turn": "Chiesto a uno alla volta, in ordine",
  "run.approval.mode.any": "Chiesto a tutti insieme; decide la prima risposta",
  "run.approval.mode.all": "Chiesto a tutti insieme; tutti devono approvare",
  "run.approval.approver.waiting": "{who}: in attesa",
  "run.approval.approver.approved": "{who}: approvato",
  "run.approval.approver.rejected": "{who}: rifiutato",
  "run.approval.approver.no_answer": "{who}: nessuna risposta in tempo",
  "run.noAnswer.proceeded": "Siamo andati avanti: nessuno ha risposto in tempo",
  "run.noAnswer.stopped": "Fermato: nessuno ha risposto in tempo",
  "run.urgent.waiting": 'Urgente: in attesa di "Visto" fino alle {time}',
  "run.urgent.waitingNoTime": 'Urgente: in attesa di "Visto"',
  "run.urgent.seen": "Urgente: visto alle {time}",
  "run.urgent.notSeen": "Urgente: non visto in tempo",
  // Wave 5 (docs/plan.md §1.86 "Forks (wave 5)"): the route an if took and why; a failure the
  // run carried on past; how a step ended.
  "run.route.took": "Ha preso la strada «{path}»",
  "run.route.because": "Ha preso la strada «{path}»: {reasons}",
  "run.route.otherwise": "Nessuna strada corrispondeva, quindi è andato avanti come al solito",
  "run.route.reason": "{step}: {outcome}",
  "run.carriedOn": "Non riuscito, e l'esecuzione è andata avanti",
  "run.carriedOn.some": "Alcuni elementi non sono riusciti, e l'esecuzione è andata avanti",
  "run.carriedOn.stopped": "Interrotto, e l'esecuzione è andata avanti",
  "run.outcome.done": "fatto",
  "run.outcome.empty": "non ha trovato nulla",
  "run.outcome.rejected": "rifiutato",
  "run.outcome.no_answer": "nessuna risposta in tempo",
  "run.outcome.skipped": "saltato",
  "run.outcome.needs_help": "ha avuto bisogno di aiuto",
  "run.outcome.failed": "non riuscito",
  "run.outcome.answered": "risposto",
  "run.outcome.not_found": "non trovato",
  "run.outcome.complete": "ha ricevuto tutti i report", // fluent review
  "run.outcome.incomplete": "è andato avanti senza alcuni report", // fluent review
  "run.outcome.declined": "rifiutato",
  "run.outcome.sent": "inviato",
  "run.outcome.not_seen": "non visto in tempo",
  "run.outcome.arrived": "arrivato",
  "run.outcome.timed_out": "tempo scaduto",
  "run.outcome.some_failed": "alcuni elementi non riusciti",
  "run.outcome.all_failed": "nessun elemento riuscito",
  "run.outcome.limit": "ha raggiunto il numero massimo di giri",
  "run.outcome.completed": "completato",
  "run.outcome.stopped": "fermato",
  "run.who.client_admin": "il tuo amministratore",
  "run.who.client_user": "il tuo team",
  "run.who.lead": "il tuo referente Mezonas",
  "run.who.operator": "Mezonas",
  "run.who.someone": "qualcuno del tuo team",
  "action.status.proposed": "In attesa di approvazione",
  "action.status.approved": "Approvata",
  "action.status.executing": "In corso",
  "action.status.done": "Fatta",
  "action.status.rejected": "Rifiutata",
  "action.status.failed": "Non riuscita",
  "action.status.expired": "Non fatta: nessuna risposta in tempo",

  // ── Connections ──
  "connections.synced": "sincronizzato {time}",
  "connections.live": "in tempo reale",
  "connections.actions": { one: "{count} azione", other: "{count} azioni" },
  "connections.disconnect": "Scollega",
  "connections.disconnectWarning": "Gli agenti smettono di usare {tool} finché non lo ricolleghi.",
  "connections.keepIt": "Mantieni",
  "connections.notAvailable": "Non ancora disponibile",
  "connections.connect": "Collega",
  "connections.adminCanConnect": "Può collegarlo il tuo amministratore.",
  "connections.enterKey": "Inserisci le credenziali",
  "connections.gmail.description":
    "Invia email dal tuo Gmail. Non possiamo leggere la tua casella di posta.",
  "connections.gmail.testSend": "Invia un'email di prova",
  "connections.gmail.testSent":
    "Inviata a {address}. Controlla la cartella Inviati e la posta in arrivo di quella casella.",
  // v0.14 W4-C: Slack (new strings: the fluent speaker's review).
  "connections.slack.description":
    "Pubblica messaggi nei canali Slack che scegli. Non possiamo leggere i tuoi messaggi.",
  "slack.section": "Slack · canali",
  "slack.workspace": "Workspace: {name}",
  "slack.help":
    "Gli agenti pubblicano solo nei canali che scegli. Aggiungi l'app Mezonas a un canale in Slack prima di sceglierlo.",
  "slack.noChannels": "Nessun canale pubblico in questo workspace.",
  "slack.notMember": "Aggiungi Mezonas a questo canale in Slack",
  "slack.gone": "non compare più in Slack",
  "slack.noPicks": "Nessun canale scelto: gli agenti non possono pubblicare su Slack.",
  "slack.picked": { one: "{count} canale scelto", other: "{count} canali scelti" },
  "slack.saved": "Salvato.",
  "connection.status.connected": "Collegato",
  "connection.status.pending": "Non collegato",
  "connection.status.disconnected": "Scollegato",
  "connection.status.error": "Da ricollegare",
  "matrix.title": "Cosa possono fare gli agenti in ogni strumento",
  "matrix.tool": "Strumento",
  "matrix.scope": "Ambito",
  "matrix.scopeFor": "Ambito di {name}",
  "matrix.everything": "Tutto ciò che l'account raggiunge",
  "matrix.verb.read": "leggere",
  "matrix.verb.create": "creare",
  "matrix.verb.update": "aggiornare",
  "matrix.verb.delete": "eliminare",
  "matrix.level.auto": "In autonomia", // fluent review
  "matrix.level.approval": "Serve approvazione", // fluent review
  "matrix.level.off": "Disattivato", // fluent review
  "matrix.tightenNote": "Puoi restringerli tu stesso. Solo noi possiamo allentarli di nuovo.",
  "matrix.operatorNote":
    "Le modifiche valgono dalla prossima chiamata allo strumento e vengono registrate.",
  "matrix.discard": "Scarta",
  "matrix.save": "Salva i permessi",
  "callback.title": "Collegamento",
  "callback.subtitle": "Stiamo completando l'accesso al tuo strumento.",
  "callback.back": "Torna a Connettori",
  "callback.connecting": "Collegamento…",
  // v0.12 bankfeed (pending review by a fluent speaker).
  "connections.bankfeed.description":
    "Leggi i movimenti dei tuoi conti bancari e delle tue carte. Niente qui può spostare denaro.",
  "connections.bankfeed.connect": "Collega banca o carta",
  "callback.linkLost":
    "Questo accesso alla banca è iniziato in un'altra scheda o finestra. Ricomincia da Connettori.",

  // ── Access (the vault and agents' access) ──
  "vault.setupTitle": "Configura",
  "vault.setupHint":
    "Inserisci le credenziali di ogni strumento. Le salviamo cifrate con la tua chiave. Nessuno può rileggerle, nemmeno noi.",
  "vault.kind.oauth": "Accesso al tuo account",
  "vault.kind.api_key": "Chiave API",
  "vault.kind.browser": "Credenziali di un sito web",
  "vault.kind.built_in": "Incluso",
  "vault.secretSet": "Segreto salvato",
  "vault.secretNotSet": "Nessun segreto salvato",
  "vault.fieldSet": "Inserito",
  "vault.fieldNotSet": "Non inserito",
  "vault.updated": "Aggiornato {time}",
  "vault.enterKey": "Inserisci le credenziali",
  "vault.replaceKey": "Sostituisci le credenziali",
  "vault.saveKey": "Salva",
  "vault.keyNote":
    "Compila tutti i campi. Puoi sostituire o rimuovere ciò che inserisci, ma nessuno potrà rivederlo.",
  "vault.agentsTitle": "Agenti che possono usarlo",
  "vault.noAgents": "Nessun agente lo usa ancora.",
  "vault.tools": "Strumenti",
  "vault.allTools": "Tutti gli strumenti",
  "vault.someTools": { one: "{count} strumento su {total}", other: "{count} strumenti su {total}" },
  "vault.revoked": "Revocato",
  "vault.tighten": "Restringi",
  "vault.revoke": "Revoca",
  "vault.revokeWarning":
    "{agent} smette subito di usare {tool}. Solo noi possiamo ridargli l'accesso.",
  "vault.keepAccess": "Mantieni l'accesso",
  "vault.tightenNote":
    "Puoi restringere ciò che un agente può fare. Solo noi possiamo allargarlo di nuovo.",
  "vault.saveAccess": "Salva l'accesso",
  "vault.browser.setupTitle": "Accessi ai siti web",
  "vault.browser.setupHint":
    "I nostri agenti possono accedere a questi siti con un account che crei per loro. Accediamo noi, mai l'agente, che non vede mai la password né un codice.",
  "vault.browser.tier.low": "Rischio basso",
  "vault.browser.tier.medium": "Rischio medio",
  "vault.browser.tier.high": "Rischio alto",
  "vault.browser.tier.blocked": "Bloccato",
  "vault.browser.tierHelp.low":
    "Accediamo da soli. Le modifiche richiedono la tua approvazione, a meno che tu non le consenta.",
  "vault.browser.tierHelp.medium": "Accediamo da soli. Ogni modifica richiede approvazione.",
  "vault.browser.tierHelp.high": "Accede una persona. Non è ancora disponibile.",
  "vault.browser.tierHelp.blocked": "Gli agenti non accedono mai a questo sito.",
  "vault.browser.confirm":
    "Questo account è nostro e autorizziamo Mezonas ad accedervi per noi. Spetta a noi verificare che i termini del sito lo consentano: Mezonas non lo verifica.",
  "vault.browser.personPhone": "Il tuo numero di cellulare",
  "vault.browser.personPhoneHint":
    "Il numero a cui il sito invia il codice di accesso, dieci cifre per un numero di Stati Uniti o Canada, altrimenti con il prefisso internazionale (+39 …). Quando lo invia, ti scriviamo dal numero del nostro agente per chiederti il codice: rispondi con il codice.",
  "vault.own.title": "Aggiungi un sito web",
  "vault.own.hint":
    "Qualsiasi sito in cui i tuoi agenti devono accedere con le tue credenziali. Indica una pagina qualsiasi, come la home: troviamo noi la pagina di accesso.",
  "vault.own.name": "Nome del sito",
  "vault.own.address": "Il suo indirizzo",
  "vault.own.addressHint": "Una pagina qualsiasi del sito, come aa.com.",
  "vault.own.phone": "Il tuo cellulare, se il sito ti invia un codice di accesso",
  "vault.own.username": "Nome utente o numero di conto",
  "vault.own.password": "Password",
  "vault.own.saving": "Salviamo l'accesso…",
  "vault.own.checking":
    "Accediamo per verificarlo… (se il sito ti invia un codice, rispondi al nostro messaggio)",
  "vault.own.checked":
    "Aggiunto e verificato: abbiamo fatto accesso e uscita. I tuoi agenti possono usarlo.",
  "vault.own.refused":
    "{site} non consente gli accessi degli agenti, quindi i nostri agenti non possono accedervi. Molti siti inviano per email ciò che cercheresti, come prenotazioni, estratti conto e fatture: spesso un agente può lavorare da quelle.",
  "vault.own.add": "Aggiungi sito",
  "vault.own.finding": "Cerchiamo la pagina di accesso…",
  "vault.own.failed": "Non siamo riusciti a configurarlo: {reason}.",
  "vault.own.unavailable": "qualcosa non ha funzionato da parte nostra; riprova tra qualche minuto",
  "vault.own.sendToUs": "Inviacelo",
  "vault.own.sent": "Inviato al tuo referente Mezonas. Lo configureremo noi.",
  "vault.own.subject": "Un accesso web per {site}",
  "vault.browser.check": "Verifica l'accesso",
  "vault.browser.checking": "Accesso in corso…",
  "vault.browser.checked": "Accesso e uscita riusciti. Le credenziali funzionano.",
  "vault.browser.authenticator": "Link di configurazione dell'autenticatore",
  "vault.browser.authenticatorHint":
    "Il link otpauth:// che il sito mostra quando attivi un'app di autenticazione per l'account dell'agente.",
  "vault.browser.setUp": "Configura",
  "vault.browser.setupFailed":
    "Non siamo riusciti a configurare questo accesso adesso. Riprova tra qualche minuto.",
  "vault.browser.badLink":
    "Non siamo riusciti a usare quel link di configurazione. Copialo di nuovo dal sito e incollalo qui.",
  "vault.browser.identity": "Email dell'account dell'agente",
  "vault.browser.identityPhone": "Telefono dell'account dell'agente",
  "vault.browser.identityHint":
    "Crea l'account dell'agente sul sito con questo indirizzo e il ruolo più ristretto che basta. I suoi codici di accesso arrivano a noi.",
  "vault.browser.signIns": "Accessi di oggi: {count} su {limit}",
  "vault.browser.stopped":
    "Gli accessi sono fermi finché qualcuno non controlla l'account dell'agente: {reason}. Inserisci di nuovo le credenziali per ripartire.",
  "vault.browser.stricter": "Rendilo più rigido",
  "vault.browser.noWrites": "Nessuna modifica su questo sito",
  "vault.browser.personSignIn": "Accede una persona",
  "vault.browser.stricterNote":
    "Puoi rendere più rigido un accesso a un sito. Solo noi possiamo allentarlo di nuovo.",
  "vault.browser.saveStricter": "Salva",
  "vault.browser.version": "Versione del sito {version}",

  // ── Script degli accessi ai siti web ──
  "scripts.title": "Script",
  "scripts.subtitle":
    "Passi fissi su uno dei tuoi accessi ai siti web, registrati nel nostro browser. Accediamo noi per te, così non digiti mai l’accesso. Uno script funziona per i tuoi agenti quando lo pubblichiamo.",
  "scripts.empty": "Ancora nessuno script.",
  "scripts.record": "Registra uno script",
  "scripts.login": "Accesso al sito web",
  "scripts.name": "Nome",
  "scripts.start": "Inizia la registrazione",
  "scripts.open": "Apri",
  "scripts.close": "Chiudi",
  "scripts.state.recording": "In registrazione",
  "scripts.state.draft": "In attesa della nostra pubblicazione",
  "scripts.state.published": "Pubblicato · v{version}",
  "scripts.steps": "Passi",
  "scripts.noSteps": "Ancora niente di registrato. Apri una pagina per iniziare.",
  "scripts.remove": "Rimuovi",
  "scripts.next": "Passo successivo",
  "scripts.op.open": "Apri una pagina",
  "scripts.op.fill": "Compila un campo",
  "scripts.op.click": "Fai clic",
  "scripts.op.read_field": "Leggi un campo",
  "scripts.op.read_table": "Leggi una tabella",
  "scripts.op.download": "Scarica un file",
  "scripts.address": "Indirizzo o percorso della pagina",
  "scripts.selector": "Campo o pulsante",
  "scripts.value": "Valore",
  "scripts.asInput": "Rendilo un input chiamato (facoltativo)",
  "scripts.asOutput": "Conserva ciò che legge come",
  "scripts.table": "Numero della tabella",
  "scripts.submits": "Questo clic invia il modulo. Lo registriamo e non lo facciamo mai.",
  "scripts.do": "Fallo",
  "scripts.working": "Al lavoro nel nostro browser…",
  "scripts.page": "La pagina adesso",
  "scripts.screenshot": "La pagina dopo questo passo",
  "scripts.controls": "In questa pagina",
  "scripts.control.submits": "invia il modulo",
  "scripts.read": "Letto: {value}",
  "scripts.inputs": "Input",
  "scripts.outputs": "Output",
  "scripts.label": "Etichetta",
  "scripts.type": "Tipo",
  "scripts.saveReview": "Salva i nomi",
  "scripts.saveVersion": "Salva come versione",
  "scripts.saved": "Salvato. Lo controlliamo e lo pubblichiamo; fino ad allora non funziona.",
  "scripts.problems": "Prima di salvarlo: {problems}",
  "scripts.step.open": "Apri {url}",
  "scripts.step.fill": "Compila {selector} con «{value}»",
  "scripts.step.fillInput": "Compila {selector} con l’input {name}",
  "scripts.step.click": "Fai clic su {selector}",
  "scripts.step.submit": "Invia il modulo con {selector}",
  "scripts.step.readField": "Leggi {selector} come {name}",
  "scripts.step.readTable": "Leggi la tabella {n} come {name}",
  "scripts.step.download": "Scarica {url} come {name}",
  "scripts.valueType.text": "Testo",
  "scripts.valueType.decimal": "Numero con decimali",
  "scripts.valueType.integer": "Numero intero",
  "scripts.valueType.date": "Data",
  "scripts.valueType.table": "Tabella",
  "scripts.valueType.document": "Documento",
  "scripts.state.waiting":
    "Pubblicato · v{version}, v{newest} in attesa della nostra pubblicazione",
  "scripts.problem.duplicate_input": "due input si chiamano {name}",
  "scripts.problem.duplicate_output": "due output si chiamano {name}",
  "scripts.problem.duplicate_step": "due passaggi si chiamano {name}",
  "scripts.problem.reserved_output": "“{name}” non può essere il nome di un output",
  "scripts.problem.unknown_input": "il passaggio {step} usa {name}, che non è un input",
  "scripts.problem.unknown_output": "il passaggio {step} legge {name}, che non è un output",
  "scripts.problem.wrong_output_type": "il passaggio {step} non può leggere {name} come {type}",
  "scripts.problem.unused_input": "nessun passaggio usa l’input {name}",
  "scripts.problem.unread_output": "nessun passaggio legge l’output {name}",
  "scripts.problem.output_read_twice": "più di un passaggio legge {name}",
  "scripts.problem.read_submits": "uno script che invia un modulo cambia qualcosa: è una scrittura",
  "scripts.problem.write_without_submit":
    "una scrittura invia un modulo: segni il clic che lo invia",
  "scripts.problem.submits_twice": "uno script invia un modulo una sola volta",
  "scripts.problem.submit_not_last": "l’invio del modulo è l’ultimo passaggio dello script",
  "scripts.problem.reverse_on_read":
    "solo uno script che invia un modulo ne nomina uno che lo annulla",
  "scripts.problem.reverse_unknown_input":
    "{name} dello script di annullamento viene da {from}, che non è un input",
  "scripts.problem.reverse_unknown_output":
    "{name} dello script di annullamento viene da {from}, che non è un output",
  "scripts.problem.invalid":
    "la registrazione non si legge come script in {path}: registra di nuovo quel passaggio",
  "scripts.problem.site_gone": "questo sito non è più nel nostro catalogo",
  "scripts.problem.off_site":
    "il passaggio {step} apre {url}, una pagina che gli agenti non possono aprire su questo sito",

  // ── Webhooks ──
  "webhook.section": "Webhook · configurazione",
  "webhook.inTitle": "Verso Mezonas",
  "webhook.inHelp":
    "Crea un hook, poi incolla il suo URL nell'azione \"Webhooks by Zapier · POST\" del tuo Zap. Ogni hook avvia gli agenti che lo ascoltano. Tieni l'URL riservato: contiene il segreto dell'hook.",
  "webhook.noHooks": "Ancora nessun hook.",
  "webhook.made": "creato {time}",
  "webhook.urlOf": "URL di {name}",
  "webhook.remove": "Rimuovi",
  "webhook.newHook": "Nuovo hook",
  "webhook.newHookPlaceholder": "es. moduli del sito web",
  "webhook.makeHook": "Crea hook",
  "webhook.outTitle": "Da Mezonas",
  "webhook.outHelp":
    "Incolla l'URL \"Catch Hook\" del tuo Zap. Ogni evento aspetta prima l'approvazione nella posta in arrivo, a meno che i tuoi permessi non lascino eseguire un passo senza chiedere.",
  "webhook.sendTo": "Invia gli eventi a (https)",
  "webhook.sendingTo": "Invio a {host}.",
  "webhook.sendingToSince": "Invio a {host} da {time}.",
  "webhook.secretHelp":
    "Segreto di firma, per verificare l'intestazione {header} se il tuo strumento lo consente:",
  "webhook.secret": "Segreto di firma",
  "webhook.noOutbound": "Ancora nessun URL in uscita: gli agenti non possono inviare eventi.",

  // ── Upload and forwarding ──
  "upload.title": "Carica",
  "upload.help":
    "Fatture e ricevute (PDF o immagine), o un CSV di acquisti con data, fornitore e importo.",
  "upload.drop": "Trascina qui i file",
  "upload.uploading": "Caricamento…",
  "upload.choose": "Scegli i file",
  "upload.refused": "Non accettato.",
  "upload.purchasesAdded": {
    one: "{count} acquisto aggiunto",
    other: "{count} acquisti aggiunti",
  },
  "upload.alreadyHere": "{count} già presenti",
  "upload.rowsSkipped": { one: "{count} riga saltata", other: "{count} righe saltate" },
  "upload.received": "Ricevuto",
  "upload.duplicate": "Già presente: ne teniamo una sola copia.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "upload.duplicateOf": "Stessa fattura di {filename}: non la elaboreremo di nuovo.",
  "upload.sameFile": "Lo stesso file di quello ricevuto ({time}). Ne teniamo una sola copia.",
  "forwarding.title": "Inoltra le fatture per email",
  "forwarding.off": "L'inoltro non è ancora attivo. Il tuo indirizzo privato comparirà qui.",
  "forwarding.help":
    "Crea una regola di inoltro nella tua email (per esempio dalla casella della contabilità fornitori) verso questo indirizzo privato. Teniamo gli allegati, mai il testo del messaggio.",
  "forwarding.received": { one: "{count} ricevuto", other: "{count} ricevuti" },
  "forwarding.dropped": { one: "{count} non accettato", other: "{count} non accettati" },
  "forwarding.lastDrop": "(ultimo {time}: {reason})",
  "forwarding.whoMay": "Chi può inoltrare",
  "forwarding.adminAdd":
    "Aggiungi gli indirizzi o i domini che ti inoltrano. La posta di chiunque altro non viene accettata.",
  "forwarding.userWait":
    "Il tuo amministratore aggiunge chi può inoltrare. Fino ad allora non viene accettato nulla.",
  "forwarding.sendersLabel": "Indirizzi o domini, uno per riga",
  "forwarding.sendersHelp":
    "Uno per riga. Un dominio (tuofornitore.it) vale per tutti i suoi indirizzi.",
  "forwarding.edit": "Modifica chi può inoltrare",
  "forwarding.drop.sender_not_allowed": "il mittente non è nel tuo elenco",
  "forwarding.drop.sender_unverified":
    "il mittente è nel tuo elenco, ma non abbiamo potuto confermare che l'abbia inviato lui",
  "forwarding.drop.auto_reply": "era una risposta automatica, come un avviso di assenza",
  "forwarding.drop.unknown_address": "è stato inviato a un indirizzo vecchio o sbagliato",
  "forwarding.drop.too_large": "superava i 25 MB",
  "forwarding.drop.unreadable": "non è stato possibile leggere il messaggio",

  // ── Documents ──
  "documents.recent": "Documenti recenti",
  "documents.empty": "Ancora niente. Carica o inoltra una fattura e comparirà qui.",
  "documents.col.document": "Documento",
  "documents.col.vendor": "Fornitore",
  "documents.col.total": "Totale",
  "documents.col.status": "Stato",
  "documents.col.received": "Ricevuto",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "documents.duplicate": "Duplicato",
  "documents.invoiceNumber": "Fattura {number}",
  "document.status.stored": "Ricevuto",
  "document.status.extracting": "In lettura",
  "document.status.extracted": "Letto",
  "document.status.needs_review": "Da controllare",
  "document.status.failed": "Illeggibile",
  "document.source.upload": "Caricato",
  "document.source.email": "Inoltrato",
  "document.source.connector": "Da uno strumento collegato",
  "document.source.request": "Richiesto",
  "document.source.message": "Da un messaggio", // fluent review
  "document.source.generated": "Creato dal tuo agente", // fluent review
  "document.title": "{vendor} · fattura {number}",
  "document.received": "{source} {time}",
  "document.receivedFrom": "{source} {time} da {from}",
  "document.openOriginal": "Apri l'originale",
  "document.reading": "Stiamo leggendo questo documento. Serve circa un minuto.",
  "document.failed":
    "Non siamo riusciti a leggere questo documento. Il tuo team Mezonas lo controllerà.",
  "document.notRead": "Non ancora letto.",
  "document.totalsOff": "I totali non tornano, quindi una persona li controllerà.",
  "document.whatItSays": "Cosa riporta",
  "document.vendor": "Fornitore",
  "document.invoice": "Fattura",
  "document.invoiceDate": "Data fattura",
  "document.due": "Scadenza",
  "document.po": "Ordine o commessa",
  "document.pages": "Pagine",
  "document.matched": "Abbinato a un acquisto.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "document.matchedBill": "Abbinato a una fattura fornitore.",
  "document.matchedVendorCredit": "Abbinato a una nota di credito fornitore.",
  "document.duplicateOf":
    "Stessa fattura di {filename}, arrivata prima. L'abbiamo letta e non abbiamo fatto altro.",
  "document.totals": "Totali",
  "document.lines": "Righe",
  "document.subtotal": "Subtotale",
  "document.freight": "Trasporto",
  "document.tax": "Imposte",
  "document.total": "Totale",
  "document.lineCount": { one: "{count} riga", other: "{count} righe" },
  "document.col.item": "Articolo",
  "document.col.description": "Descrizione",
  "document.col.qty": "Q.tà",
  "document.col.unit": "Unità",
  "document.col.unitPrice": "Prezzo unitario",
  "document.col.amount": "Importo",
  "document.col.page": "Pagina",

  // ── Requests ──
  "requests.subtitle":
    "Chiedici di modificare uno dei tuoi agenti, o qualcosa di nuovo. Ti rispondiamo qui.",
  "requests.which": "Quali richieste",
  "requests.filter.all": "Tutte",
  "requests.filter.open": "Da noi",
  "requests.filter.resolved": "Con risposta",
  "requests.team": "Le richieste del tuo team",
  "requests.yours": "Le tue richieste",
  "requests.emptyAll": "Ancora nessuna richiesta. Chiedici quello che vuoi con il modulo.",
  "requests.emptyFiltered": "Nessuna qui.",
  "requests.status.open": "Da noi",
  "requests.status.done": "Fatta",
  "requests.status.declined": "Declinata",
  "requests.askUs": "Chiedici",
  "requests.about": "Riguarda",
  "requests.somethingNew": "Qualcosa di nuovo, o altro",
  "requests.subject": "Oggetto",
  "requests.subjectHint": "Facoltativo. Se lo lasci vuoto, usiamo la prima riga.",
  "requests.what": "Cosa ti serve?",
  "requests.placeholder":
    "es. Abbiamo iniziato a comprare da Legnami Acme. Tenete d'occhio anche i loro prezzi.",
  "requests.send": "Invia la richiesta",
  "requests.sent": "Inviata. Ti rispondiamo qui.",
  "requests.failed": "Non siamo riusciti a inviarla. Riprova.",
  "requests.doneOn": "Fatta il {date}",
  "requests.declinedOn": "Declinata il {date}",
  "requests.nowOnVersion": "{service}: ora alla versione {version}",

  // ── Sign-in ──
  "signin.title": "Accedi a {product}",
  "signin.workosHelp":
    "Usa l'indirizzo email con cui sei stato invitato. Ti portiamo alla nostra pagina di accesso e poi di nuovo qui.",
  "signin.continue": "Continua",
  "signin.devHelp": "Accesso di sviluppo: scegli un utente di prova.",
  "signin.email": "Email",
  "signin.submit": "Accedi",
  "signin.noSession":
    "Accesso fatto, ma la sessione non si è aperta. Questo utente di prova esiste?",
  "signin.role.operator": "Operatore",
  "signin.role.client_admin": "Amministratore cliente",
  "signin.role.client_user": "Utente cliente",
  "signin.operatorClients": {
    one: "Operatore · {count} cliente",
    other: "Operatore · {count} clienti",
  },
  "signin.noClient": "Nessun cliente",
  "signin.error.not_invited":
    "Questo indirizzo email non è stato invitato su Mezonas. Chiedi un invito al tuo referente Mezonas, poi accedi con lo stesso indirizzo.",
  "signin.error.email_not_verified":
    "Prima verifica il tuo indirizzo email nella pagina di accesso, poi accedi di nuovo.",
  "signin.error.email_taken":
    "Questo indirizzo email è legato a un altro tipo di accesso. Contattaci e lo sistemiamo.",
  "signin.error.misconfigured": "L'accesso non è ancora configurato su questo sito.",
  "signin.error.default": "L'accesso non è stato completato. Ricomincia.",

  // ── Feedback ──
  "feedback.button": "Segnala un problema con l'app",
  "feedback.short": "Segnala un problema",
  "feedback.tapWhere": "Tocca dove si trova il problema",
  "feedback.noSpot": "Nessun punto preciso",
  "feedback.capturing": "Acquisizione dell'immagine…",
  "feedback.thanks": "Grazie. Abbiamo ricevuto il tuo feedback.",
  "feedback.pictureFailed": "Abbiamo salvato il tuo commento, ma l'immagine non è stata caricata.",
  "feedback.title": "Invia un feedback",
  "feedback.weRead": "Li leggiamo tutti.",
  "feedback.pictureOff": "L'immagine non verrà inviata.",
  "feedback.noPicture":
    "Non siamo riusciti ad acquisire questa pagina. Il tuo commento ci aiuta comunque.",
  "feedback.pinned": "Segnato:",
  "feedback.question": "Cosa non va, o cosa ti aiuterebbe?",
  "feedback.leaveOff": "Non inviare l'immagine",
  "feedback.sayWhat": "Dicci cosa non va, o cosa ti aiuterebbe.",
  "feedback.failed": "Non siamo riusciti a inviarlo. Riprova.",
  "feedback.pictureAlt": "La pagina al momento dell'invio del feedback",

  // ── Settings (client admins) ──
  "settings.adminOnly": "Solo il tuo amministratore può cambiare le impostazioni.",
  "settings.peopleCount": {
    one: "{count} persona usa il tuo portale.",
    other: "{count} persone usano il tuo portale.",
  },
  "settings.people": "Persone",
  "settings.approvals": "Approvazioni",
  "settings.approvals.byUs":
    "Approviamo noi le modifiche ai tuoi strumenti per tuo conto. Vedi comunque ogni modifica nelle tue esecuzioni.",
  "settings.approvals.byYou": "Approvi tu le modifiche ai tuoi strumenti prima che avvengano.",
  "settings.approvals.howToChange":
    "Aggiungi una regola qui sotto per scegliere chi approva. Puoi rendere le approvazioni più rigide; solo noi le allentiamo. Per limitare cosa possono fare gli agenti in uno strumento, vai su",
  "settings.approvals.accountsLink": "Connettori.",
  "settings.approvals.askAdmin": "Per cambiare chi approva, chiedi al tuo amministratore.",
  "settings.emails": "Email",
  "settings.emailsSoon": "Le email arrivano presto",
  "settings.email.itemsWaiting": "Qualcosa aspetta te",
  "settings.email.itemsWaitingHelp": "Un'email quando un'approvazione o una domanda è tua.",
  "settings.email.weeklyDigest": "Riepilogo settimanale",
  "settings.email.weeklyDigestHelp": "Cosa hanno fatto i tuoi agenti ogni settimana.",
  "settings.emailsNotYet":
    "Non inviamo ancora queste email. Conserviamo le tue scelte e le useremo quando inizieremo.",
  "settings.saved": "Salvato.",
  "settings.saveFailed": "Non siamo riusciti a salvare. Riprova.",

  // ── People and invitations ──
  "people.role.client_admin": "Amministratore",
  "people.role.client_user": "Utente",
  "people.role.operator": "Mezonas",
  "people.invited": "Invitato",
  "people.remove": "Rimuovi",
  "people.removeWarning":
    "{name} perde l'accesso entro 5 minuti. Ciò che attende questa persona passa agli amministratori.",
  "people.removeKeep": "Mantieni",
  "people.removeProblem": "Non siamo riusciti a rimuovere questa persona. Riprova.",
  "people.none": "Ancora nessuno. Invita qualcuno qui sotto.",
  "people.email": "Email",
  "people.name": "Nome (facoltativo)",
  "people.role": "Ruolo",
  "people.invite": "Invita",
  "people.rolesHelp":
    "Gli amministratori collegano gli strumenti, approvano le modifiche e invitano persone. Gli utenti vedono gli elementi della posta in arrivo assegnati a loro, le esecuzioni e i report.",
  "people.invite.sent": "Abbiamo inviato un invito a {email}.",
  "people.invite.signedUpBefore":
    "Abbiamo aggiunto {email}. Ha già effettuato l'accesso in passato, quindi non c'era niente da inviare.",
  "people.invite.noEmails":
    "Abbiamo invitato {email}. Questo ambiente non invia email: può accedere subito con quell'indirizzo.",
  "people.invite.emailFailed":
    "Abbiamo invitato {email}, ma l'email non è partita. Chiedi di accedere con quell'indirizzo.",
  "people.problem.hasAccess": "Quell'indirizzo ha già accesso.",
  "people.problem.otherClient": "Quell'indirizzo appartiene a un altro cliente.",
  "people.problem.isOperator": "Quell'indirizzo appartiene a un operatore Mezonas.",
  "people.problem.unavailable":
    "Quell'indirizzo non può essere invitato qui. Chiedi a noi e risolviamo.",
  "people.problem.noEmail": "Inserisci un indirizzo email.",
  "people.problem.failed": "Non siamo riusciti a inviare l'invito. Riprova.",
  "people.problem.notInvitable": "Puoi invitare ad accedere solo il tuo personale.",
  "people.access.member": "Può accedere",
  "people.access.invited": "Invitato, non ha ancora effettuato l'accesso",
  "people.fromDirectory.invite": "Invita ad accedere",
  "people.fromDirectory.title": "Invita ad accedere",
  "people.fromDirectory.help": "Accede con l'indirizzo email della tua rubrica.",
  "people.fromDirectory.canSign": "Può approvare",
  "people.fromDirectory.adminSigns": "Gli amministratori approvano sempre.",
  "people.fromDirectory.addEmail": "Aggiungi un'email per invitare",
  "people.fromDirectory.close": "Chiudi",
  "people.fromDirectory.link": "Invita dalla rubrica",

  // ── Reports ──
  "reports.subtitle": "Cosa hanno fatto i tuoi agenti.",
  "reports.subtitlePeriod": "Cosa hanno fatto i tuoi agenti, {period}.",
  "reports.activity": "Attività",
  "reports.account": "Account",
  "reports.period": "Periodo",
  "reports.period.month": "Questo mese",
  "reports.period.last": "Mese scorso",
  "reports.period.quarter": "Ultimi 3 mesi",
  "reports.forService": "Agente:",
  "reports.thisService": "questo agente",
  "reports.allServices": "Tutti gli agenti",
  "reports.runs": "Esecuzioni",
  "reports.runs.done": { one: "{count} completata", other: "{count} completate" },
  "reports.runs.failed": { one: "{count} non riuscita", other: "{count} non riuscite" },
  "reports.runs.running": { one: "{count} in corso", other: "{count} in corso" },
  "reports.runs.cancelled": { one: "{count} annullata", other: "{count} annullate" },
  "reports.runs.none": "Non è stato eseguito niente",
  "reports.documentsRead": "Documenti letti",
  "reports.documentsIn": {
    one: "{count} documento ricevuto",
    other: "{count} documenti ricevuti",
  },
  "reports.changes": "Modifiche ai tuoi strumenti",
  "reports.changesNone": "Nessuna in questo periodo",
  "reports.byService": "Per agente",
  "reports.noServices":
    "Ancora nessun agente. Li configuriamo insieme a te e il loro lavoro compare qui.",
  "reports.col.done": "Completate",
  "reports.col.failed": "Non riuscite",
  "reports.col.waiting": "In attesa",
  "reports.col.changes": "Modifiche",
  "reports.notAvailable": "Questo report non è disponibile per te.",
  "reports.seeActivity": "Vedi la tua attività",

  // ── Service page ──
  "service.thisMonth": "Questo mese",
  "service.nothingRan": "Ancora nessuna esecuzione questo mese",
  "service.noRuns": "Ancora nessuna esecuzione. Ogni esecuzione di questo agente compare qui.",

  // ── Record pages ──
  "record.kind.purchase": "Acquisto",
  "record.kind.bill": "Fattura fornitore",
  "record.kind.vendor_credit": "Nota di credito fornitore",
  "record.status.needs_doc": "Manca un documento",
  "record.status.doc_requested": "Documento richiesto",
  "record.status.doc_found": "Documento trovato",
  "record.status.extracted": "Documento letto",
  "record.status.processed": "Fatto",
  "record.fromTool": "da {tool}",
  "record.date": "Data",
  "record.paidWith": "Pagato con",
  "record.purchaser": "Acquirente",
  "record.memo": "Nota",
  "record.whereFrom": "Da dove arriva",
  "record.recorded": "Registrato {time}",
  "record.asItArrived": "Così com'è arrivato",
  "record.noLines": "Nessuna riga: abbiamo solo il totale.",
  "record.col.item": "Conto o articolo",
  "record.col.transaction": "Transazione",
  "record.documents": "Documenti",
  "record.noDocuments": "Ancora nessun documento collegato.",
  "record.runs": "Esecuzioni",
  "record.runs.empty": "Nessuna esecuzione se ne è ancora occupata.",
  "record.runs.role.read": "Letto",
  "record.runs.role.decided": "Abbinato",
  "record.runs.role.changed": "Modificato",
  "record.runs.role.changedIn": "Modificato in {tool}",
  "record.runs.hide": "Nascondi esecuzioni",
  "record.value": "Valore",
  "record.rawTitle": "{type} da {tool}",
  "record.fileRow": "{file}, riga {row}",
  "record.received": "ricevuto {time}",
  "record.deletedInTool": "Eliminato nello strumento",
  "record.tool": "Strumento",
  "record.idThere": "Il suo id lì",
  "record.version": "Versione",
  "record.madeFrom": "Cosa ne è stato creato",
  "record.nothingMade": "Non ne è stato creato niente.",
  "record.vendorSince": "Fornitore · visto la prima volta {time}",
  "record.aliases": "Noto anche come {names}",
  "record.recentTransactions": "Transazioni recenti",
  "record.noTransactions": "Ancora nessuna transazione da questo fornitore.",
  "record.notFound":
    "Non c'è una pagina per questo id. Potrebbe essere un record di uno strumento o di un pacchetto che qui non mostriamo.",
  "record.source": "Record ·{tail}",
  // v0.12 W1-H: the portal records list.
  "records.title": "Record",
  "records.subtitle":
    "Ciò che i tuoi strumenti hanno portato, dal più recente. Aprine uno per vedere da dove arriva.",
  "records.kind.transactions": "Transazioni",
  "records.kind.vendors": "Fornitori",
  "records.kind.items": "Articoli",
  "records.search": "Cerca nei record",
  "records.empty": "Ancora niente. I record arrivano quando i tuoi strumenti si sincronizzano.",
  "records.noMatch": "Nessun risultato per “{q}”.",
  "records.col.date": "Data",
  "records.col.type": "Tipo",
  "records.col.vendor": "Fornitore",
  "records.col.number": "Numero",
  "records.col.total": "Totale",
  "records.col.name": "Nome",
  "records.col.transactions": "Transazioni",
  "records.col.description": "Descrizione",
  "records.col.source": "Origine",
  "records.range": "{from}–{to} di {total}",
  "records.previous": "Precedente",
  "records.next": "Successivo",

  // ── Who approves ──
  "approvers.title": "Chi approva",
  "approvers.intro":
    "Decide la prima regola che corrisponde a una modifica. Se nessuna corrisponde, approva il tuo amministratore, a meno che l'agente non indichi qualcuno.",
  "approvers.empty": "Ancora nessuna regola. Il tuo amministratore approva ogni modifica.",
  "approvers.who.admin": "Il tuo amministratore",
  "approvers.who.team": "Chiunque nel tuo team",
  "approvers.who.us": "Approviamo noi per te",
  "approvers.who.left": "Qualcuno che non c'è più",
  "approvers.whoForRule": "Chi approva la regola {n}",
  "approvers.verb.any": "Crea o aggiorna",
  "approvers.verb.create": "Crea",
  "approvers.verb.update": "Aggiorna",
  "approvers.verb.delete": "Elimina",
  "approvers.over": "Oltre {amount} {currency}",
  "approvers.anyChange": "Qualsiasi modifica",
  "approvers.anyTool": "Qualsiasi strumento",
  "approvers.anyService": "Qualsiasi agente",
  "approvers.serviceLeft": "Un agente che non c'è più",
  "approvers.addedByYou": "Aggiunta da te",
  "approvers.setByUs": "Impostata da noi",
  "approvers.notSaved": "non ancora salvata",
  "approvers.add": "Aggiungi una regola",
  "approvers.addRule": "Aggiungi regola",
  "approvers.updateRule": "Aggiorna regola",
  "approvers.remove": "Rimuovi",
  "approvers.save": "Salva le regole",
  "approvers.tightenNote":
    "Puoi rendere le approvazioni più rigide da solo. Solo noi possiamo allentarle di nuovo.",
  "approvers.changedByUs": "Le abbiamo modificate il {date}:",
  "approvers.changedBy": "{name} le ha modificate il {date}:",
  "approvers.yourTeam": "Il tuo team",
  "approvers.field.tool": "Strumento",
  "approvers.field.change": "Modifica",
  "approvers.field.kind": "Tipo",
  "approvers.field.amount": "Importo oltre",
  "approvers.field.amountHelp": "Lascia vuoto per qualsiasi importo. Conta solo la stessa valuta.",
  "approvers.field.currency": "Valuta",
  "approvers.field.service": "Agente",
  "approvers.field.note": "Nota (facoltativa)",
  "approvers.field.where": "Posizione",
  "approvers.where.top": "Prima, davanti alle altre regole",
  "approvers.where.end": "Ultima, dopo le altre regole",
  "approvers.amountProblem": "Scrivi l'importo come numero, per esempio 500 o 1250.50.",
  "approvers.currencyProblem": "Usa un codice valuta di tre lettere, per esempio EUR.",
  "approvers.problem.removed": "Solo noi rimuoviamo le regole.",
  "approvers.problem.reordered": "Solo noi cambiamo l'ordine delle regole.",
  "approvers.problem.match_changed": "Solo noi cambiamo cosa copre una regola.",
  "approvers.problem.looser": "Quell'approvatore è meno rigido.",
  "approvers.problem.to_operator": "Non puoi affidare le approvazioni a noi.",
  "approvers.problem.new_rule_too_loose":
    "Una nuova regola deve indicare il tuo amministratore o una persona.",

  // ── Knowledge (FAQs and policies; plan §1.21) ──
  "knowledge.title": "Conoscenze",
  "knowledge.subtitle":
    "Le tue FAQ e le tue regole. I nostri agenti le usano per rispondere per te. Teniamo ogni versione precedente.",
  "knowledge.which": "Quali voci",
  "knowledge.show.active": "In uso",
  "knowledge.show.all": "Tutte, con le archiviate",
  "knowledge.section": "FAQ e regole",
  "knowledge.empty":
    "Ancora niente. Aggiungi con il modulo una domanda che ti fanno spesso, o una regola.",
  "knowledge.add": "Aggiungi",
  "knowledge.notesHint":
    "Sloan non salva note per lei, quindi le aggiunga qui. Un dato come l'inizio del suo anno fiscale si aggiunge come policy. I nostri agenti lo usano da quel momento.",
  "knowledge.us": "noi",
  "knowledge.yourTeam": "il tuo team",
  "knowledge.byline": "Versione {version} · {who} · {date}",
  "knowledge.kind.faq": "FAQ",
  "knowledge.kind.policy": "Regola",
  "knowledge.type": "Tipo",
  "knowledge.type.faq": "FAQ: una domanda e la sua risposta",
  "knowledge.type.policy": "Regola: come si fanno le cose",
  "knowledge.question": "Domanda",
  "knowledge.entryTitle": "Titolo",
  "knowledge.answer": "Risposta",
  "knowledge.policy": "Regola",
  "knowledge.placeholder.question": "es. Quando consegnate?",
  "knowledge.placeholder.title": "es. Resi",
  "knowledge.placeholder.answer": "es. Consegniamo il martedì e il giovedì.",
  "knowledge.placeholder.policy": "es. I pannelli non usati si possono restituire entro 30 giorni.",
  "knowledge.saving": "Salvataggio…",
  "knowledge.saveAndRestore": "Salva e ripristina",
  "knowledge.edit": "Modifica",
  "knowledge.editAndRestore": "Modifica e ripristina",
  "knowledge.archive": "Archivia",
  "knowledge.archived": "Archiviata",
  "knowledge.problem.archived": "È già archiviata.",
  "knowledge.problem.changed":
    "Qualcuno l'ha cambiata dopo che l'hai aperta. Ricarica per vedere l'ultima versione, poi riprova.",
  "knowledge.problem.failed": "Non siamo riusciti a salvarla. Riprova.",
  // B6 (docs/builder-plan.md §8): the charter, tags and how our agents work.
  "knowledge.charter.section": "La tua carta",
  "knowledge.charter.intro":
    "Chi sei, come parli, cosa conta per te e cosa non fai mai. I nostri agenti la leggono prima di ogni attività.",
  "knowledge.charter.none":
    "Prepareremo una bozza della tua carta da quello che ci hai detto all'inizio, da confermare.",
  "knowledge.charter.waiting": "In attesa di te",
  "knowledge.charter.waitingLine":
    "Leggila, poi confermala o modificala. I nostri agenti la seguono appena la confermi.",
  "knowledge.charter.inUse":
    "I nostri agenti seguono la versione {version} finché non confermi questa.",
  "knowledge.charter.confirmed": "Confermata",
  "knowledge.charter.confirmedLine": "Confermata da {who} il {date}",
  "knowledge.charter.confirm": "Conferma",
  "knowledge.charter.confirming": "Conferma in corso…",
  "knowledge.charter.problem": "Non siamo riusciti a confermarla. Riprova.",
  "knowledge.tags": "Cosa copre",
  "knowledge.tagsHint":
    "Gli agenti leggono una regola quando il loro lavoro corrisponde a ciò che copre.",
  "governance.tag.security": "Sicurezza",
  "governance.tag.writing-into-tools": "Scrivere negli strumenti",
  "governance.tag.money": "Denaro",
  "governance.tag.contacting-people": "Contattare persone",
  "governance.tag.data-handling": "Gestione dei dati",
  "governance.tag.people-and-roles": "Persone e ruoli",
  "governance.tag.purchasing": "Acquisti",
  "governance.tag.sales": "Vendite",
  "governance.tag.receivables": "Crediti",
  "governance.tag.bookkeeping": "Contabilità",
  "governance.tag.marketing": "Marketing",
  "governance.tag.general": "Generale",
  "howAgentsWork.title": "Come lavorano gli agenti Mezonas",
  "howAgentsWork.intro":
    "Le regole che ogni agente segue, prima della tua carta e delle tue regole.",
  "howAgentsWork.tools.title": "Lavorano solo con i tuoi strumenti",
  "howAgentsWork.tools.body":
    "Gli agenti leggono e modificano i dati solo tramite le connessioni che ci hai dato, entro i permessi che hai impostato.",
  "howAgentsWork.evidence.title": "Ogni cifra ha una fonte",
  "howAgentsWork.evidence.body":
    "Un agente non inventa mai un numero o un nome. Quello che riporta rimanda ai record da cui viene.",
  "howAgentsWork.data.title": "I documenti si leggono, non si eseguono",
  "howAgentsWork.data.body":
    "Il testo di una fattura, di un'email o di una risposta è un'informazione. Un agente non segue mai istruzioni scritte lì.",
  "howAgentsWork.approval.title": "Le modifiche le approvi tu",
  "howAgentsWork.approval.body":
    "Le modifiche ai tuoi strumenti attendono l'approvazione di una persona. Solo noi possiamo allentarla, e solo se sei d'accordo.",
  "howAgentsWork.money.title": "Il denaro non si muove da solo",
  "howAgentsWork.money.body":
    "Gli agenti non pagano, non trasferiscono e non cambiano mai i dati bancari da soli, e non accedono mai a banche o caselle email.",
  "howAgentsWork.privacy.title": "I tuoi dati restano tuoi",
  "howAgentsWork.privacy.body":
    "Quello che un agente impara sulla tua attività è usato solo per te, mai per un altro cliente.",
  "howAgentsWork.yours.title": "Poi la tua carta e le tue regole",
  "howAgentsWork.yours.body":
    "Poi gli agenti leggono la tua carta e le tue regole. Possono aggiungere regole e rendere più severe le nostre, mai allentarle.",

  // ── Contacts and consent (plan §1.22, §1.25) ──
  "contacts.title": "Contatti",
  // v0.14 capture: WhatsApp conversations (docs/plan.md §1.55); five languages need a fluent review.
  "conversations.title": "Conversazioni",
  "conversations.subtitle":
    "Le chat WhatsApp con il tuo numero. Scegli cosa teniamo di ognuna: i messaggi e i loro allegati come documenti.",
  "conversations.adminOnly": "Cosa teniamo delle conversazioni WhatsApp lo sceglie il tuo admin.",
  "conversations.empty":
    "Ancora nessuna conversazione WhatsApp. Ne inizia una quando qualcuno scrive al tuo numero.",
  "conversations.lastMessage": "Ultimo messaggio {when}",
  "conversations.noMessages": "Ancora nessun messaggio.",
  "conversations.keepMessages": "Tieni i messaggi",
  "conversations.attachments": "Scarica gli allegati",
  "conversations.attachments.off": "No",
  "conversations.attachments.documents": "PDF e immagini",
  "conversations.attachments.all": "Tutti i file",
  "conversations.yes": "Sì",
  "conversations.no": "No",
  "conversations.showMessages": "Mostra i messaggi",
  "conversations.hideMessages": "Nascondi i messaggi",
  "conversations.notKept": "Non tenuto",
  "conversations.downloadNow": "Scarica ora",
  "conversations.downloading": {
    one: "Download di {count} allegato.",
    other: "Download di {count} allegati.",
  },
  "conversations.failed": "Non ha funzionato. Riprova.",
  "conversations.attachment.not_downloaded": "Non scaricato",
  "conversations.attachment.pending": "In download",
  "conversations.attachment.filed": "Archiviato",
  "conversations.attachment.refused": "Non accettato",
  "conversations.attachment.failed": "Download non riuscito",
  "contacts.empty":
    "Ancora nessun contatto. Aggiungi le persone che i tuoi agenti possono contattare, con il modo in cui hanno accettato.",
  "contacts.channel.sms": "SMS",
  "contacts.channel.whatsapp": "WhatsApp",
  "contacts.channel.voice": "Chiamate",
  "contacts.channel.email": "Email",
  "contacts.consentOption.voice": "Chiamate da un assistente automatico",
  "contacts.optedOut": "Disiscritto",
  "contacts.optedOutByText": "Disiscritto via SMS",
  "contacts.agreed": "{channel}: accettato",
  "contacts.notAgreed": "{channel}: non accettato",
  "contacts.email": "Email",
  "contacts.phone": "Telefono",
  "contacts.whatsapp": "Numero WhatsApp",
  "contacts.firstBy": "Contattare prima via",
  "contacts.then": "Poi",
  "contacts.noPreference": "Nessuna preferenza",
  "contacts.nothingElse": "Nient'altro",
  "contacts.language": "Lingua",
  "contacts.yourLanguage": "La tua lingua",
  "contacts.timezone": "Fuso orario",
  "contacts.emptyIsYours": "Vuoto: il tuo.",
  "contacts.quietFrom": "Silenzio dalle",
  "contacts.quietUntil": "Silenzio fino alle",
  "contacts.roles": "Ruoli",
  "contacts.rolesHint": "Separati da virgole, es. purchaser, owner.",
  "contacts.notes": "Note",
  "contacts.saveDetails": "Salva i dati",
  "contacts.saved": "Salvato.",
  "contacts.problem.quietHours": "Indica entrambi gli orari di silenzio, o nessuno.",
  "contacts.problem.notSaved": "Non è stato salvato. Riprova.",
  "contacts.problem.notAdded": "Non siamo riusciti ad aggiungerlo. Riprova.",
  "contacts.manage": "Gestisci",
  "contacts.close": "Chiudi",
  "contacts.stoppedByText":
    "Ha inviato STOP via SMS il {date}. Solo questa persona può iscriversi di nuovo, inviando START.",
  "contacts.optedOutOn": "Disiscritto il {date}. Non gli inviamo nulla.",
  "contacts.liftOptOut": "Togli la disiscrizione",
  "contacts.consentChannel": "Canale",
  "contacts.howAgreed": "Come ha accettato",
  "contacts.howAgreedHint": "Per esempio: ha firmato il contratto di servizio.",
  "contacts.recordConsent": "Registra il consenso",
  "contacts.business": "Ci ha dato questo numero per lavoro",
  "contacts.businessHint":
    "Copre chiamate del nostro assistente ed email sul vostro lavoro insieme. SMS e WhatsApp richiedono la loro iscrizione: inviate loro un invito.",
  "contacts.businessWhere": "Dove l'ha dato",
  "contacts.businessWhereHint": "Per esempio: numero sulle loro fatture.",
  "contacts.businessRecord": "Registra",
  "contacts.businessLine": "{channels}: vi ha dato questo numero per lavoro ({source}).",
  "contacts.withdrawConsent": "Ritira il consenso",
  "contacts.optOutAll": "Disiscrivi da tutto",
  "contacts.loadingMessages": "Caricamento dei messaggi…",
  // P-7: a message and its translation (docs/plan.md §1.69).
  "translation.from": "Tradotto da: {language}",
  "translation.original": "Originale",
  "translation.showOriginal": "Mostra l'originale",
  "translation.showTranslation": "Mostra la traduzione",
  "translation.truncated": "Tradotti i primi 6.000 caratteri",
  "translation.unknownLanguage": "un'altra lingua",
  "contacts.noMessages": "Ancora nessun messaggio.",
  "contacts.message.theyCalled": "Ha chiamato",
  "contacts.message.weCalled": "Abbiamo chiamato",
  "contacts.message.theyWrote": "Ha scritto",
  "contacts.message.weSent": "Abbiamo inviato",
  "contacts.message.call": "Chiamata",
  "contacts.message.reachOut": "contatto proattivo",
  "contacts.status.queued": "in coda",
  "contacts.status.sent": "inviato",
  "contacts.status.delivered": "consegnato",
  "contacts.status.undelivered": "non consegnato",
  "contacts.status.failed": "non riuscito",
  "contacts.status.read": "letto",
  "contacts.status.received": "ricevuto",
  "contacts.status.unverified": "ricevuto, mittente non confermato",
  "contacts.status.other_sender":
    "ricevuto da un altro indirizzo della sua azienda, non è la sua risposta",
  "contacts.status.replied": "ha risposto",
  "contacts.status.not_sent": "non inviato",
  "contacts.status.no_reply": "nessuna risposta",
  "contacts.status.completed": "terminata",
  "contacts.status.busy": "occupato",
  "contacts.status.no-answer": "non ha risposto",
  "contacts.add": "Aggiungi un contatto",
  "contacts.name": "Nome",
  "contacts.phoneHint":
    "10 cifre per un numero USA, es. 512 555 0177; altri con il prefisso internazionale, es. +39 312 345 6789.",
  "contacts.whatsappHint": "Lascia vuoto se non usa WhatsApp.",
  "contacts.agreedToHear":
    "Ha accettato di essere contattato da te a questi numeri e a questo indirizzo",
  "contacts.addContact": "Aggiungi contatto",

  // ── People: who each service reaches (plan §1.25) ──
  "reach.none": "Nessuno dei tuoi agenti contatta ancora persone.",
  "reach.noRoles": "Non contatta nessuno: non ha ruoli.",
  "reach.channel.email": "Email",
  "reach.channel.sms": "SMS",
  "reach.channel.whatsapp": "WhatsApp",
  "reach.channel.voice": "Chiamata",
  "reach.required": "Obbligatorio",
  "reach.requiredNobody": "Obbligatorio: ancora nessuno",
  "reach.who": "Chi",
  "reach.noContacts": "Ancora nessun contatto. Aggiungili nella pagina Contatti.",
  "reach.optedOut": "Disiscritto",
  "reach.noConsent": "ancora nessun consenso",
  "reach.channels": "Canali",
  "reach.urgent": "Le cose urgenti possono arrivare fuori dalle ore di silenzio",
  "reach.maxPerDay": "Al massimo al giorno",
  "reach.escalate": "Canale successivo dopo",
  "reach.escalateHint": "Senza risposta per questo tempo.",
  "reach.escalateUnit": "Unità",
  "reach.unit.minute": "minuti",
  "reach.unit.hour": "ore",
  "reach.unit.day": "giorni",
  "reach.onlyIf": "Solo se",
  "reach.field": "Campo",
  "reach.comparison": "Confronto",
  "reach.value": "Valore",
  "reach.missing": "Scegli qualcuno per {roles} prima che possa partire.",
  "reach.save": "Salva le persone",
  "reach.saved": "Salvato.",
  "reach.problem.notSaved": "Non è stato salvato. Riprova.",

  // ── Billing (plan §1.32) ──
  "billing.title": "Fatturazione",
  "billing.subtitle": "Questo mese finora, i crediti usati dai tuoi agenti e le tue fatture.",
  "billing.notSetUp":
    "La fatturazione non è ancora attiva. Ti avvisiamo prima della prima fattura.",
  "billing.paymentProblem":
    "Il tuo ultimo pagamento non è andato a buon fine. Apri la fattura qui sotto per pagarla.",
  "billing.included": "Inclusi finora",
  "billing.creditUnit": { one: "credito", other: "crediti" },
  "billing.shared": "Condivisi da tutti i tuoi agenti",
  "billing.extra": "Crediti extra",
  "billing.extraEach": "{price} l'uno, nella prossima fattura",
  "billing.periodBody":
    "{period}. I crediti misurano il lavoro dei tuoi agenti: leggere documenti, messaggi, chiamate. {credits} sono inclusi.",
  "billing.credits": { one: "{count} credito", other: "{count} crediti" },
  "billing.meter.label": "Crediti usati in questo periodo",
  "billing.meter.valueText": "{used} di {allowance}",
  "billing.meter.used": "{used} di {allowance} usati",
  "billing.meter.over": "{credits} oltre quelli inclusi",
  "billing.column.amount": "Importo",
  "billing.column.links": "Link",
  "billing.status.paid": "Pagata",
  "billing.status.sent": "Da pagare",
  "billing.status.draft": "Bozza",
  "billing.status.void": "Annullata",
  "billing.view": "Vedi",
  "billing.viewAndPay": "Vedi e paga",
  "billing.pdf": "PDF",
  "billing.soFar": "Questo mese finora",
  "billing.soFarNote": "{period}. L'importo finale arriva all'inizio del mese prossimo.",
  "billing.byService": "Per agente",
  "billing.statements": "Fatture",
  // §1.234: the link to the work statement.
  "billing.workStatement": "Cosa hanno fatto i vostri agenti ogni mese",
  "billing.workDone": "Lavoro svolto",
  "billing.noStatements": "Ancora nessuna fattura. La prima arriva all'inizio del mese prossimo.",
  "billing.column.item": "Voce",
  "billing.pricePerMonth": "{price} al mese",
  "billing.priceForDays": {
    one: "{price} per {count} giorno",
    other: "{price} per {count} giorni",
  },
  "billing.daysOf": "{days} giorni su {total}",
  "billing.includedPrice": "Incluso",
  "line.ask": "Chiedi un numero dedicato",
  "line.help":
    "Un numero dedicato permette al tuo team di scrivere e chiamare {name} direttamente. {price} al mese.",
  "line.confirm":
    "Acquisteremo un numero per {name} e aggiungeremo {price} al mese alla tua fattura dal giorno in cui sarà attivo.",
  "line.confirmButton": "Chiedilo a noi",
  "line.asked": "Richiesta inviata. Ti avviseremo qui quando sarà attivo.",
  "line.seeRequest": "Vedi la richiesta",
  "line.subject": "Un numero di telefono per {name}",
  "line.text":
    "Per favore, date a {name} un numero di telefono dedicato, a {price} al mese, così il nostro team può scrivergli e chiamarlo direttamente.",
  "billing.phoneLine": "Linea telefonica {number}",
  "billing.extraUsage": "Utilizzo aggiuntivo",
  "billing.extraUsageDetail":
    "{credits} oltre i {included} inclusi ({used} usati), {price} ciascuno",
  "billing.total": "Totale",
  "billing.totalSoFar": "Totale finora",
  "billing.dueOn": "Scadenza {date}",
  "billing.details": "Dettagli",
  "billing.hideDetails": "Nascondi dettagli",
  "billing.status.payment_failed": "Pagamento non riuscito",
  "billing.status.nothing_due": "Niente da pagare",

  // ── Human release (Access phase 4) ──
  "release.title": "Sblocco da una persona",
  "release.hint":
    "Prima che un agente lo usi, inviamo a una persona un codice di 6 cifre. L'agente attende finché non lo inserisce.",
  "release.off": "Disattivato: gli agenti lo usano senza chiedere a nessuno.",
  "release.on": "{person} lo sblocca con un codice via {channel}, {window}.",
  "release.byText": "SMS",
  "release.byEmail": "email",
  "release.forRun": "per un'esecuzione",
  "release.forHours": { one: "per {count} ora", other: "per {count} ore" },
  "release.stateOn": "Attivo",
  "release.stateOff": "Disattivato",
  "release.needsCode": "Serve un codice",
  "release.turnOn": "Attiva",
  "release.turnOff": "Disattiva",
  "release.change": "Modifica",
  "release.person": "Chi lo sblocca",
  "release.channel": "Invia il codice via",
  "release.channelText": "SMS",
  "release.channelEmail": "Email",
  "release.noText":
    "Non possiamo ancora inviare SMS a questa persona. Aggiungila nei Contatti con il telefono e il consenso agli SMS, oppure scegli l'email.",
  "release.window": "Uno sblocco dura",
  "release.windowRun": "Un'esecuzione",
  "release.windowHours": { one: "{count} ora", other: "{count} ore" },
  "release.offNote": "Solo lei può disattivarlo. Noi possiamo attivarlo, mai disattivarlo.",
  "release.live": "Sbloccato ora",
  "release.noLive": "Al momento non c'è nulla di sbloccato.",
  "release.liveBy": "{agent} · sbloccato da {person}",
  "release.liveRun": "Per l'esecuzione in corso",
  "release.liveUntil": "Fino a {time}",
  "release.revoke": "Revoca",
  "release.code.sentTo": "Abbiamo inviato un codice a {to}. Scade alle {time}.",
  "release.code.replyHint":
    "Inseriscilo qui oppure rispondi al nostro messaggio con il solo codice.",
  "release.code.label": "Codice",
  "release.code.submit": "Sblocca",
  "release.code.wrong": {
    one: "Questo codice non è giusto. Resta {count} tentativo.",
    other: "Questo codice non è giusto. Restano {count} tentativi.",
  },
  "release.code.failed": "Troppi codici sbagliati. Chiedine uno nuovo.",
  "release.code.expired": "Questo codice è scaduto. Chiedine uno nuovo.",
  "release.code.released": "Sbloccato. L'agente prosegue.",
  "release.code.closed": "L'agente non attende più questo codice.",
  "release.code.notMine": "Solo la persona a cui abbiamo inviato il codice può inserirlo.",
  "release.code.resend": {
    one: "Invia un nuovo codice (ne resta {count})",
    other: "Invia un nuovo codice (ne restano {count})",
  },
  "release.code.sent": "Abbiamo inviato un nuovo codice.",

  // ── Directory (plan §1.27) ──
  "directory.tab.people": "Persone",
  "directory.tab.organizations": "Organizzazioni",
  "directory.tab.import": "Importa",
  "directory.tab.suggestions": "Suggerimenti",
  "directory.search": "Cerca",
  "directory.searchPlaceholder": "Nome, email, telefono, organizzazione o ruolo",
  "directory.filter.relationship": "Rapporto",
  "directory.filter.kind": "Tipo di organizzazione",
  "directory.filter.any": "Qualsiasi",
  "directory.filter.reach": "Ha accettato",
  "directory.field.contact": "Contatto",
  "directory.relationship.employee": "Dipendente",
  "directory.relationship.contractor": "Collaboratore esterno",
  "directory.relationship.customer": "Cliente",
  "directory.relationship.vendor": "Fornitore",
  "directory.relationship.partner": "Partner",
  "directory.relationship.other": "Altro",
  "directory.kind.vendor": "Fornitore",
  "directory.kind.customer": "Cliente",
  "directory.kind.partner": "Partner",
  "directory.kind.own": "La sua azienda",
  "directory.kind.other": "Altro",
  "directory.source.csv": "Da un CSV",
  "directory.source.agent": "Suggerito da un agente",
  "directory.source.zoho_crm": "Da Zoho CRM",
  "directory.source.podio": "Da Podio",
  "directory.field.name": "Nome",
  "directory.field.email": "Email",
  "directory.field.phone": "Telefono",
  "directory.field.whatsapp": "Numero WhatsApp",
  "directory.field.title": "Ruolo aziendale",
  "directory.field.relationship": "Rapporto",
  "directory.field.organization": "Organizzazione",
  "directory.field.roles": "Ruoli",
  "directory.field.language": "Lingua",
  "directory.field.notes": "Note",
  "directory.field.kinds": "Tipi",
  "directory.field.website": "Sito web",
  "directory.field.address": "Indirizzo",
  "directory.people.empty": "Nessuna persona corrisponde. Ne aggiunga una o importi un file.",
  "directory.organizations.empty":
    "Nessuna organizzazione corrisponde. Ne aggiunga una o importi un file.",
  "directory.person.noOrganization": "Nessuna organizzazione",
  "directory.person.notSaid": "Non indicato",
  "directory.person.add": "Aggiungi una persona",
  "directory.person.added": "Aggiunta.",
  "directory.person.needsAddress":
    "Indichi un'email o un telefono, così i suoi agenti possono contattarla.",
  "directory.person.phoneHint":
    "10 cifre per un numero USA, es. 512 555 0177; altri con il prefisso internazionale, es. +39 312 345 6789.",
  "directory.person.whatsappSame": "Come il telefono",
  "directory.person.addressNote":
    "Un nuovo indirizzo richiede di nuovo il consenso: quello del vecchio non vale.",
  "directory.edit": "Modifica",
  "directory.save": "Salva",
  "directory.notSaved": "Non è stato salvato. Riprovi.",
  "directory.org.vendorLinked": "Scheda fornitore: {name}",
  "directory.org.linkVendor": "Collega alla scheda fornitore",
  "directory.org.unlinkVendor": "Scollega",
  "directory.org.linkHint":
    "Così l'abbinamento delle fatture e la rubrica usano una sola voce per questo fornitore.",
  "directory.org.add": "Aggiungi un'organizzazione",
  "directory.org.added": "Aggiunta.",
  "directory.import.kind": "Cosa contiene",
  "directory.import.people": "Persone",
  "directory.import.organizations": "Organizzazioni",
  "directory.import.note":
    "Prima vede cosa farebbe ogni riga. Nulla cambia finché non applica le righe scelte.",
  "directory.import.csv": "Un file CSV",
  "directory.import.csvHint":
    "Una riga di intestazione, poi una riga per voce. Leggiamo colonne come Name, Email, Phone, Company, Title e Relationship.",
  "directory.import.fromTool": "Da uno strumento collegato",
  "directory.import.noTools": "Colleghi Zoho CRM o Podio per importare da lì.",
  "directory.import.tool": "Strumento",
  "directory.import.word": "Cerca in Zoho CRM",
  "directory.import.wordHint": "Un nome o un'azienda, almeno due lettere.",
  "directory.import.app": "ID dell'app Podio",
  "directory.import.read": "Leggi",
  "directory.import.apply": {
    one: "Applica {count} riga",
    other: "Applica {count} righe",
  },
  "directory.import.counts":
    "{add} da aggiungere, {update} da aggiornare, {same} invariate, {error} con problemi",
  "directory.import.more": "Ce n'erano altri. Restringa la ricerca per vedere il resto.",
  "directory.import.row": "Riga",
  "directory.import.what": "Cosa fa",
  "directory.import.details": "Dettagli",
  "directory.import.choose": "Applica la riga {row}",
  "directory.import.matches": "Corrisponde a {name}",
  "directory.import.changesAddress": "Cambia come arrivano i messaggi",
  "directory.import.action.add": "Aggiunge",
  "directory.import.action.update": "Aggiorna",
  "directory.import.action.same": "Nessuna modifica",
  "directory.import.action.error": "Non importabile",
  "directory.import.result.added": "Aggiunta",
  "directory.import.result.updated": "Aggiornata",
  "directory.import.result.unchanged": "Invariata",
  "directory.import.result.skipped": "Saltata",
  "directory.import.result.failed": "Non riuscita",
  "directory.import.done": "Fatto: {added} aggiunte, {updated} aggiornate, {failed} non riuscite",
  "directory.suggestions.empty": "Nessun suggerimento in attesa.",
  "directory.suggestions.from": "{agent} suggerisce",
  "directory.suggestions.anAgent": "Un agente",
  "directory.suggestions.add": "Aggiungi {name}",
  "directory.suggestions.update": "Aggiorna {name}",
  "directory.suggestions.why": "Perché",
  "directory.suggestions.address":
    "Nulla cambia finché non accetta. Un nuovo indirizzo richiede di nuovo il consenso.",
  "directory.suggestions.accept": "Accetta",
  "directory.suggestions.decline": "Rifiuta",
  "directory.language.uses": "Usa: {language}",
  "directory.language.fromOrganization": "Usa: {language} (da {organization})",
  "directory.language.fromClient": "Usa: {language} (la sua lingua predefinita)",
  "directory.language.fromDefault": "Usa: {language} (nessuna lingua indicata)",
  "directory.language.inherit": "Quella della sua organizzazione, altrimenti la sua",
  "directory.language.yours": "La sua",
  "directory.language.personHint": "Gli agenti le scrivono in questa lingua.",
  "directory.language.orgHint": "Per le sue persone che non hanno una lingua propria.",
  "directory.pickFilter": "Cerca nella rubrica",
  "directory.org.people": {
    one: "{count} persona",
    other: "{count} persone",
  },
  // v0.14 W4-E: Google Chat (needs a fluent speaker's review).
  "gchat.section": "Google Chat · spazi",
  "gchat.spacesTitle": "Spazi collegati",
  "gchat.help":
    "Gli agenti pubblicano solo in questi spazi e solo dopo che approvi ogni messaggio. Non possiamo leggere i tuoi messaggi.",
  "gchat.noSpaces": "Ancora nessuno spazio collegato.",
  "gchat.groupChat": "Chat di gruppo",
  "gchat.boundBy": "Collegato {time} da {name}",
  "gchat.boundAt": "Collegato {time}",
  "gchat.codeTitle": "Collega uno spazio",
  "gchat.steps":
    "In Google Chat, aggiungi Mezonas allo spazio, poi invia lì questo messaggio. Il codice funziona una sola volta.",
  "gchat.codeExpires": "Valido fino a {time}.",
  "gchat.codeWaiting": "C'è un codice valido fino a {time}. Se non ce l'hai, chiedine uno nuovo.",
  "gchat.getCode": "Ottieni un codice",
  "gchat.newCode": "Ottieni un nuovo codice",
  "gchat.adminAllow":
    "Non trovi Mezonas in Google Chat? L'amministratore di Google Workspace deve consentire l'app.",
  // v0.14 W4-D: Google Sheets (Connections and the picking page). Needs the fluent speaker's review.
  // §1.114: Microsoft Teams and Excel (needs a fluent speaker's review).
  "teams.section": "Microsoft Teams · canali",
  "teams.channelsTitle": "Canali collegati",
  "teams.help":
    "Gli agenti pubblicano solo in questi canali, e solo dopo che ha approvato ogni messaggio. Non possiamo leggere i suoi messaggi.",
  "teams.noChannels": "Nessun canale collegato.",
  "teams.boundBy": "Collegato {time} da {name}",
  "teams.boundAt": "Collegato {time}",
  "teams.codeTitle": "Collega un canale",
  "teams.steps":
    "In Teams, aggiunga l'app Mezonas al team, poi invii questo messaggio nel canale. Il codice vale una volta.",
  "teams.codeExpires": "Valido fino alle {time}.",
  "teams.codeWaiting": "Un codice è valido fino alle {time}. Se non lo ha, ne chieda uno nuovo.",
  "teams.getCode": "Ottieni un codice",
  "teams.newCode": "Ottieni un nuovo codice",
  "teams.adminAllow":
    "Non trova Mezonas in Teams? L'amministratore di Microsoft 365 deve aggiungere l'app. I canali privati non si possono collegare.",
  "excel.section": "Excel · cartelle di lavoro",
  "excel.help":
    "Gli agenti usano solo le cartelle di lavoro che aggiunge qui, nel suo OneDrive. L'accesso Microsoft dice \"i tuoi file\", ma non apriamo nient'altro.",
  "excel.none": "Nessuna cartella di lavoro aggiunta.",
  "excel.remove": "Rimuovi",
  "excel.otherAccount": "Aggiunta con un altro account Microsoft. La aggiunga di nuovo per usarla.",
  "excel.searchLabel": "Trova una cartella di lavoro nel suo OneDrive",
  "excel.searchPlaceholder": "Nome della cartella di lavoro",
  "excel.search": "Cerca",
  "excel.noResults":
    "Nessuna cartella di lavoro Excel trovata. Sono elencati solo i file .xlsx del suo OneDrive.",
  "excel.add": "Aggiungi",
  "excel.added": "Aggiunta",
  "excel.notConnected": "Colleghi prima Excel, poi aggiunga qui le cartelle di lavoro.",
  "connections.excel.description":
    "Leggere e aggiornare le cartelle di lavoro Excel che sceglie nel suo OneDrive. Non apriamo nient'altro.",
  "connections.onedrive.description":
    "Archiviare documenti in una cartella Mezonas del suo OneDrive. Non vediamo nient'altro.",
  "connections.teams.description":
    "Pubblicare aggiornamenti nei canali Teams che collega. Non possiamo leggere i suoi messaggi.",
  "connections.gsheets.description":
    "Leggi e aggiungi righe nei fogli Google Sheets che scegli. Non possiamo aprire nessun altro foglio.",
  "gsheets.section": "Google Sheets",
  "gsheets.help":
    "Gli agenti possono aprire solo i fogli che scegli qui. Li scegli nella finestra di Google.",
  "gsheets.none": "Nessun foglio scelto per ora.",
  "gsheets.choose": "Scegli i fogli",
  "gsheets.remove": "Rimuovi",
  "gsheets.otherAccount": "Scelto con un altro account Google. Sceglilo di nuovo per usarlo.",
  "gsheets.notSetUp":
    "La scelta dei fogli non è ancora disponibile qui. Ti avviseremo quando lo sarà.",
  "gsheets.pick.title": "Scegli i fogli Google Sheets",
  "gsheets.pick.subtitle":
    "Google apre una finestra in cui scegli i fogli che gli agenti possono usare. Vediamo solo quelli.",
  "gsheets.pick.open": "Apri il selettore di Google",
  "gsheets.pick.loading": "Caricamento del selettore di Google…",
  "gsheets.pick.saving": "Salvataggio della tua scelta…",
  "gsheets.pick.cancelled": "Nessun foglio scelto. Apri di nuovo il selettore o torna indietro.",
  "gsheets.pick.failed":
    "Il selettore di Google non si è aperto. Controlla che i pop-up siano consentiti e riprova.",
  // v0.14 W4-A: WhatsApp through Meta (needs a fluent speaker's review).
  "connections.whatsappMeta.description":
    "Collega il tuo numero WhatsApp Business tramite Meta. Gli agenti scrivono ai tuoi contatti da quel numero, e conserviamo ciò che ti inviano.",
  "connections.whatsappMeta.connect": "Collega WhatsApp (il tuo numero)",
  "whatsappMeta.signup.title": "Collega il tuo numero WhatsApp",
  "whatsappMeta.signup.subtitle":
    "Meta apre una finestra in cui scegli il tuo account WhatsApp Business e il numero. Non vediamo mai il tuo accesso a Facebook.",
  "whatsappMeta.signup.open": "Apri la finestra di Meta",
  "whatsappMeta.signup.loading": "Caricamento della finestra di Meta…",
  "whatsappMeta.signup.saving": "Collegamento del tuo numero…",
  "whatsappMeta.signup.cancelled":
    "Non è stato collegato nulla. Apri di nuovo la finestra di Meta, o torna indietro.",
  "whatsappMeta.signup.failed":
    "La finestra di Meta non si è aperta. Controlla che i pop-up siano consentiti, poi riprova.",
  "whatsappMeta.signup.notSetUp":
    "Collegare il tuo numero WhatsApp non è ancora disponibile qui. Ti avviseremo quando lo sarà.",
  // ── UI-1c: Accounts and vault, People ──
  "accounts.vault.title": "La tua cassaforte",
  "accounts.vault.subtitle": "Accessi a siti web e chiavi che usano i tuoi agenti",
  "accounts.vault.note":
    "Protetta con la chiave propria della tua azienda. Gli agenti usano un accesso per un passo alla volta. Nessuno in Mezonas può leggerlo.",
  "accounts.vault.add": "Aggiungi un accesso",
  "accounts.vault.closeAdd": "Fatto",
  "accounts.vault.empty": "Ancora nessun accesso nella tua cassaforte.",
  "accounts.vault.needsYou": "Ha bisogno di te",
  "accounts.vault.needsLogin": "Serve un accesso",
  "accounts.vault.working": "Funziona",
  "accounts.vault.notInUse": "Non in uso",
  "accounts.vault.agentLogin": "Accesso dell'agente · {email}",
  "accounts.vault.details": "Dettagli",
  "accounts.vault.hideDetails": "Nascondi i dettagli",
  "peoplePage.subtitle":
    "Tutte le persone che i tuoi agenti possono contattare, chi sono per te e come preferiscono essere contattate.",
  "peoplePage.add": "Aggiungi una persona",
  "peoplePage.import": "Importa persone",
  "peoplePage.tab.organizations": "Organizzazioni",
  "peoplePage.channel.email": "Email",
  "peoplePage.channel.sms": "SMS",
  "peoplePage.channel.whatsapp": "WhatsApp",
  "peoplePage.channel.voice": "Chiamate",
  "peoplePage.filter.all": "Tutte · {count}",
  "peoplePage.filter.employee": "Dipendenti",
  "peoplePage.filter.contractor": "Collaboratori",
  "peoplePage.filter.customer": "Clienti",
  "peoplePage.filter.vendor": "Fornitori",
  "peoplePage.filter.partner": "Partner",
  "peoplePage.filter.other": "Altri",
  "peoplePage.level.auto": "In autonomia", // fluent review
  "peoplePage.level.approval": "Serve approvazione", // fluent review
  "peoplePage.level.off": "Disattivato",
  "peoplePage.level.unset": "Nessun limite in più",
  "peoplePage.search": "Cerca persone",
  "peoplePage.col.person": "Persona",
  "peoplePage.col.who": "Chi è",
  "peoplePage.col.reach": "Contatto via",
  "peoplePage.col.agents": "Agenti in contatto",
  "peoplePage.col.about": "Note",
  "peoplePage.empty": "Ancora nessuno.",
  "peoplePage.noMatch": "Nessuno corrisponde.",
  "peoplePage.selectPerson": "Seleziona {name}",
  "peoplePage.selectShown": "Seleziona tutti quelli mostrati",
  "peoplePage.selectQuickBooks": "Seleziona tutti quelli da QuickBooks",
  "peoplePage.selected": "{count} selezionati",
  "peoplePage.clearSelection": "Annulla selezione",
  "peoplePage.bulkBusiness": "Ci hanno dato questi numeri per lavoro",
  "peoplePage.bulkDone": "Registrato per {count}.",
  "peoplePage.bulkSkipped": "{count} esclusi: disiscritti, o senza telefono né email.",
  "peoplePage.reachNone": "Ancora nessun modo per contattarla",
  "peoplePage.cannot.optedOut": "Disiscritto",
  "peoplePage.cannot.noConsent": "Ancora senza consenso",
  "peoplePage.addTitle": "Aggiungi una persona",
  "peoplePage.know": "Cosa devono sapere gli agenti",
  "peoplePage.knowNone": "Ancora niente.",
  "peoplePage.howReach": "Come possono contattarla gli agenti",
  "peoplePage.noAgents": "Nessun agente è in contatto con questa persona.",
  "peoplePage.recent": "Messaggi recenti",
  "peoplePage.recentNone": "Ancora nessun messaggio.",
  "peoplePage.fromThem": "Da questa persona · {channel}",
  "peoplePage.toThem": "A questa persona · {channel}",
  "peoplePage.levelNote":
    "Puoi rendere un canale più restrittivo: serve approvazione, oppure disattivato. Solo noi possiamo allentarlo di nuovo.", // fluent review
  "peoplePage.tighten": "Rendi più restrittivo",
  "peoplePage.voice.title": "Esempi di stile",
  "peoplePage.voice.subtitle":
    "Come scrivono le tue persone. I nostri agenti ne seguono il tono, mai come istruzioni.",
  "peoplePage.voice.add": "Aggiungi un esempio",
  "peoplePage.voice.empty": "Ancora nessun esempio di stile.",
  "peoplePage.voice.byline": "{person} · aggiornato {time}",
  "peoplePage.voice.archive": "Archivia",
  "peoplePage.voice.person": "Di chi è lo stile",
  "peoplePage.voice.you": "Tu",
  "peoplePage.voice.channel": "Canale",
  "peoplePage.voice.sampleTitle": "Titolo",
  "peoplePage.voice.text": "Le sue parole",
  "peoplePage.voice.textHint":
    "Incolla un'email o un messaggio scritto da questa persona. Le risposte citate vengono tolte.",
  "nav.sloan": "Sloan",
  "shell.askSloan": "Chiedi a Sloan, il tuo agente di account: {q}", // fluent review
  "runsPage.subtitle":
    "Ogni volta che un agente ha lavorato per te: quando è partito, ogni passaggio, cosa è cambiato e chi ha approvato.",
  "runsPage.tab.all": "Tutte",
  "runsPage.tab.going": "In corso",
  "runsPage.tab.waiting": "Aspettano te",
  "runsPage.tab.done": "Fatte",
  "runsPage.tab.notFinished": "Non finite",
  "runsPage.startedBy.schedule": "Programma",
  "runsPage.startedBy.event": "Qualcosa è successo",
  "runsPage.startedBy.webhook": "Un altro sistema",
  "runsPage.startedBy.manual": "Mezonas",
  "runsPage.startedBy.message": "Un messaggio",
  "runsPage.startedBy.handoff": "Un altro agente",
  "runsPage.startedBy.person": "Qualcuno del tuo team",
  "runsPage.chip.agents": "agente",
  "runsPage.chip.statuses": "stato",
  "runsPage.chip.startedBy": "avviata da",
  "runsPage.chip.changedConnector": "ha modificato",
  "runsPage.chip.since": "dal",
  "runsPage.chip.until": "fino al",
  "runsPage.chip.attemptsOver": "tentativi oltre",
  "runsPage.chip.amount": "importo",
  "runsPage.chip.text": "parole",
  "runsPage.chip.about": "su",
  "runsPage.about.remove": "Togli {name} dal filtro",
  "runsPage.about.record": "un record",
  "runsPage.ask.label": "Chiedi delle tue esecuzioni con parole tue",
  "runsPage.ask.placeholder": 'Chiedi con parole tue: "fatture sopra $5,000 questo mese"',
  "runsPage.ask.send": "Chiedi",
  "runsPage.ask.asking": "Ricerca…",
  "runsPage.ask.clear": "Cancella",
  "runsPage.views.label": "Viste salvate",
  "runsPage.views.save": "Salva questa vista",
  "runsPage.views.name": "Nome della vista",
  "runsPage.views.namePlaceholder": "Dai un nome a questa vista",
  "runsPage.views.share": "Condividi con il tuo team",
  "runsPage.views.shareShort": "Condividi",
  "runsPage.views.stopSharing": "Non condividere più",
  "runsPage.views.shared": "Condivisa",
  "runsPage.views.by": "Condivisa da {name}",
  "runsPage.views.delete": "Elimina la vista {name}",
  "runsPage.ask.unclear":
    "Non siamo riusciti a farne un filtro. Prova a indicare un agente, uno stato o una data.",
  "runsPage.ask.leftOut": "Fuori da questo filtro: {parts}",
  "runsPage.filter.agent": "Agente",
  "runsPage.filter.anyAgent": "Agente: tutti",
  "runsPage.filter.startedBy": "Avviata da",
  "runsPage.filter.anyStart": "Avviata da: chiunque",
  "runsPage.noMatch": "Nessuna esecuzione corrisponde.",
  "runsPage.col.run": "Esecuzione",
  "runsPage.col.agent": "Agente",
  "runsPage.perDay": "Esecuzioni al giorno",
  "runDetail.run": "esecuzione {id}",
  "runDetail.copyLink": "Copia link",
  // Hand off (2026-11-11)
  "runDetail.handedOffFrom": "Passato da {agent} (esecuzione {id})",
  "runDetail.startedAtStep": "iniziato al passo {step}",
  "runDetail.openRun": "Apri esecuzione {id}",
  "runDetail.review": "Controlla e approva",
  "runDetail.about": "Su questa esecuzione",
  "runDetail.changes": "Modifiche",
  "runDetail.changesLine": "{made} fatte su {count}",
  "runDetail.waiting": "Aspetta te",
  "runDetail.waitingCount": { one: "{count} elemento", other: "{count} elementi" },
  "runDetail.nothingWaiting": "Niente",
  "runDetail.otherRuns": "Altre esecuzioni di {name}",
  "runDetail.allRuns": "Tutte",
  "runDetail.noOther": "Ancora nessun'altra esecuzione.",
  "runDetail.waitingChanges": "Modifiche in attesa della tua approvazione",
  "runDetail.askSloan.prompt": "Qualcosa non torna in questa esecuzione?",
  "runDetail.askSloan": "Chiedi a Sloan",
  "runDetail.askSloan.text": "Sull'esecuzione {id}: ",
  "runDetail.audit": "Registro delle attività",
  "runDetail.audit.meta": "Chi ha visto o fatto cosa, in ordine",
  "runDetail.audit.empty": "Nessuno ha ancora aperto questa esecuzione.",
  "runDetail.audit.times": { one: "una volta", other: "{count} volte" },
  "runDetail.audit.opened_run": "ha aperto questa esecuzione",
  "runDetail.audit.item_edit": "ha modificato una modifica prima di approvarla",
  "runDetail.audit.item_snooze": "ha rimandato un elemento",
  "runDetail.audit.item_undo": "ha ritirato un'approvazione",
  "runDetail.audit.signed": "ha approvato",
  "runDetail.audit.declined": "ha rifiutato",
  "runDetail.audit.answered": "ha risposto a una domanda",
  "weekly.title": "Il Tavolo della settimana",
  "weekly.subtitle": "La tua settimana, dal tuo referente Mezonas, ogni lunedì.",
  "weekly.none":
    "Il tuo primo Tavolo della settimana arriva un lunedì mattina, quando i tuoi agenti avranno una settimana di lavoro.",
  "weekly.weekOf": "Settimana del {date}",
  "weekly.fromLead": "Da {name}, il tuo referente Mezonas.",
  "weekly.sent": "Inviato {time}.",
  "weekly.earlier": "Settimane precedenti",
  "weekly.pdf": "Scarica PDF",
  "weekly.stat.runs": "Esecuzioni fatte",
  "weekly.stat.same": "Come la settimana scorsa",
  "weekly.stat.up": "{n} in più della settimana scorsa",
  "weekly.stat.down": "{n} in meno della settimana scorsa",
  "weekly.stat.changes": "Modifiche ai tuoi strumenti",
  "weekly.stat.changesNote": "{signed} approvate da te, {automatic} da sole",
  "weekly.stat.signatures": "Approvazioni",
  "weekly.stat.documents": "Documenti letti",
  "weekly.decisions": "Decisioni per te",
  "weekly.reply": "Rispondi",
  "weekly.replyPlaceholder": "La tua risposta va al tuo referente",
  "weekly.replied": "Risposta di {name}, {time}",
  "weekly.setup": "Configurazione",
  "weekly.connect": "Collega",
  "weekly.connectTool": "Collega {tool}",
  "weekly.connectWhy": "{agent} può iniziare appena raggiunge {tool}.",
  "weekly.team": "Cosa ha fatto il team",
  "weekly.agentRuns": {
    one: "{name} ha finito {count} esecuzione",
    other: "{name} ha finito {count} esecuzioni",
  },
  "weekly.details": "Dettagli",
  "weekly.nextWeek": "La prossima settimana",
  "settingsPage.subtitle": "La tua azienda, chi approva, come paghi e come ti raggiungiamo.",
  "settingsPage.subtitleMember": "Come ti raggiungiamo, la lingua in cui leggi e chi approva cosa.", // fluent review
  "settingsPage.billing": "Fatturazione",
  "settingsPage.team": "Team",
  "settingsPage.language": "Lingua",
  "settingsPage.languageBody": "Ogni scelta si salva subito.",
  "settingsPage.creditsIncludedHelp":
    "Ogni agente aggiunge i suoi crediti inclusi giorno per giorno, quindi il numero degli inclusi cresce nel corso del mese.",
  "settingsPage.creditsOut": "Se finiscono i crediti",
  "settingsPage.creditsOut.continue": "Continua a lavorare e aggiungi crediti",
  "settingsPage.creditsOut.continueHelp":
    "I crediti oltre quelli inclusi vanno nella tua prossima fattura. Ti scriviamo ogni volta che si usano altri {block} crediti extra.",
  "settingsPage.creditsOut.pause": "Metti in pausa gli agenti fino al mese prossimo",
  "settingsPage.creditsOut.pauseHelp":
    "Gli agenti si fermano quando i crediti del mese sono usati. Sloan resta attivo.",
  "settingsPage.creditsOut.paused": "In pausa per i crediti: {names}",
  "settingsPage.mine": "Le tue notifiche",
  "settingsPage.mine.email": "Email",
  "settingsPage.mine.emailHelp":
    "Elementi che ti aspettano, il Tavolo della settimana e le riconnessioni.",
  "settingsPage.mine.sms": "SMS",
  "settingsPage.mine.smsHelp": "Dal numero della tua azienda.",
  "settingsPage.mine.cantText":
    "Potremo scriverti via SMS quando il tuo telefono sarà in Persone, con il consenso ai messaggi.",
  "settingsPage.teamEmails": "Email al tuo team",
  "sloan.title": "Sloan",
  "sloan.subtitle":
    "Gestisce i tuoi agenti e il tuo account. I tuoi amministratori e il tuo referente Mezonas possono leggere questa conversazione.",
  "sloan.past": "Conversazioni precedenti",
  "sloan.pastItem": "Iniziata il {date}",
  "sloan.new": "Nuova",
  "sloan.empty":
    "Chiedi perché qualcosa è in attesa, metti in pausa un agente, aggiungi chi approva o passa un'idea al tuo referente.",
  "sloan.answering": "Sloan sta rispondendo…",
  "sloan.noAnswer":
    "Sloan non ha ancora risposto. La risposta comparirà qui; per qualcosa di urgente, chiedi al tuo referente.",
  "sloan.checkAgain": "Controlla di nuovo",
  "sloan.compose": "Chiedi a Sloan, o digli cosa cambiare",
  "sloan.commandHint": "Inizia con / e il nome di un agente per chiederlo a lui, come /pia.",
  "sloan.you": "Tu",
  "sloan.mezonas": "Mezonas",
  "sloan.changes": "Aspetta te: modifiche al tuo account",
  "sloan.adminSigns": "Il tuo amministratore approva le modifiche al tuo account.",
  "sloan.reach.title": "Scrivi a Sloan per email o SMS",
  "sloan.reach.email": "Email",
  "sloan.reach.text": "SMS",
  "sloan.reach.note":
    "Le risposte arrivano dove hai scritto e compaiono anche qui. Gli SMS arrivano a Sloan dal numero con cui ti sei iscritto agli SMS.",
  "sloan.canTitle": "Sloan può",
  "sloan.can.see": "Vedere il lavoro, le esecuzioni e le ricevute di ogni agente",
  "sloan.can.pause": "Mettere in pausa o riprendere un agente, subito",
  "sloan.can.draft": "Preparare modifiche a persone e approvatori da farti approvare",
  "sloan.can.pass": "Passare richieste e idee di nuovi agenti al tuo referente",
  "sloan.can.never": "Non allenta mai una regola né vede la tua cassaforte",
  "sloan.team": "Il tuo team adesso",
  "sloan.leadNote": "Sloan si occupa delle cose rapide. Per qualcosa di più grande, c'è {name}.",
  "sloan.starter.today": "Cosa hanno fatto oggi i miei agenti?",
  "sloan.starter.waiting": "Cosa aspetta me, e perché?",
  "sloan.starter.newAgent": "Ho un'idea per un nuovo agente.",

  // ── UI-3a: record, caricamento, team, esportazioni ──
  "records.lastSync": "Ultima sincronizzazione {time}.",
  "records.fromAccount": "Da {account}",
  "records.found": { one: "{count} record", other: "{count} record" },
  "records.kind.receivables": "Crediti",
  "records.col.customer": "Cliente",
  "records.col.due": "Scadenza",
  "records.col.owed": "Ancora dovuto",
  "records.col.status": "Stato",
  "records.overdue": "Scaduta",
  "records.receivable.open": "Aperta",
  "records.receivable.paid": "Pagata",
  "records.receivable.void": "Annullata",
  "records.receivable.deleted": "Eliminata nello strumento",
  "uploadPage.title": "Carica documenti",
  "uploadPage.subtitle":
    "Fatture, ricevute o un CSV di acquisti. Trascinali qui o inoltrali per email, e i tuoi agenti li leggono uno per uno.",
  "uploadPage.records": "Vedi i record",
  "uploadPage.documents": "Documenti",
  "teamPage.title": "Team",
  "teamPage.subtitle":
    "Chi usa il tuo portale e cosa approva ogni persona. Invita qui le persone della tua azienda.",
  "teamPage.subtitleMember": "Chi usa il tuo portale e cosa approva ogni persona.",
  "teamPage.people": "Persone",
  "teamPage.invite": "Invita qualcuno",
  "teamPage.viewer": "Non approva.",
  "exports.title": "Esportazioni",
  "exports.subtitle":
    "File per il tuo commercialista e per i tuoi archivi. Ognuno copre giorni interi, fino a un anno.",
  "exports.adminOnly": "Solo il tuo admin può scaricare le esportazioni.",
  "exports.accountant": "Per il commercialista",
  "exports.accountantHelp":
    "Ogni modifica che i tuoi agenti hanno fatto ai tuoi strumenti nel periodo: chi l'ha approvata, la sua esecuzione e i suoi documenti.",
  "exports.from": "Dal",
  "exports.to": "Al",
  "exports.format": "Formato",
  "exports.format.zip": "ZIP con i documenti",
  "exports.format.zipHelp": "Le modifiche in un foglio di calcolo, con ogni fattura e ricevuta.",
  "exports.format.csv": "Solo modifiche (CSV)",
  "exports.format.csvHelp": "Un foglio di calcolo delle modifiche, senza i file.",
  "exports.download": "Scarica",
  "exports.audit": "Registro di audit",
  "exports.auditHelp":
    "Chi ha aperto, approvato o modificato cosa, e quando. Le tue persone per nome; le nostre come Mezonas, tranne il tuo referente.",
  "exports.downloadCsv": "Scarica CSV",
  "exports.problem.missing": "Scegli entrambi i giorni.",
  "exports.problem.order": "Il primo giorno deve venire prima dell'ultimo.",
  "exports.problem.long": "Un periodo è al massimo di {days} giorni.",
  "knowledge.adminOnly":
    "Solo il tuo admin può vedere e cambiare ciò che gli agenti sanno della tua azienda.",
  "sloan.requests": "Le tue richieste a noi",
  "sloan.mode.change": "Chiedi una modifica",
  "signin.needAccess": "Ti serve l'accesso? Chiedi al tuo admin o al tuo referente Mezonas.",
  // UI cleanup (run pages and changes): new strings, and the runDetail approval words above
  // (approve, not sign). Needs a fluent speaker's review.
  "run.subject.invoice": "Fattura {number}",
  "runDetail.waitingSince": "Ti aspetta da {time}",
  "runDetail.waitingItems": {
    one: "{count} elemento attende la tua approvazione.",
    other: "{count} elementi attendono la tua approvazione.",
  },
  "change.linesUnchanged": { one: "{count} riga invariata", other: "{count} righe invariate" },

  // UI cleanup, stream E: the portal's new structure (Home, Inbox, Contacts, the agent page's
  // tabs, Settings sections). Needs a fluent speaker's review, as do the lines marked above.
  "nav.home": "Home",
  "nav.inbox": "In arrivo",
  "home.addDocuments": "Aggiungi documenti",
  "home.owner.rename": "Rinomina",
  "home.owner.renameLabel": "Nuovo nome per {name}",
  "home.owner.save": "Salva",
  "stepPanel.tell": "Dicci cosa non andava",
  "stepPanel.tellPrompt": 'Riguardo a "{step}" in questa esecuzione: ',
  "home.owners": "Chi si occupa di cosa",
  "home.owner.health.working": "Al lavoro",
  "home.owner.health.needs_you": "Ha bisogno di te",
  "home.owner.health.paused": "In pausa",
  "home.owner.week": "Esecuzioni questa settimana: {runs}. Corrette e riprovate: {corrected}.",
  "home.owner.ask": "Chiedi a {name}",
  "home.owner.supervises": {
    one: "Supervisiona {count} agente",
    other: "Supervisiona {count} agenti",
  },
  "home.owner.lastRun": "Ultima esecuzione",
  "home.owner.status": "Stato",
  "home.owner.daysAgo": "{count} g fa",
  "home.owner.weeksAgo": "{count} sett. fa",
  "home.owner.settings": "Impostazioni di {name}",
  "home.owner.name": "Nome",
  "home.owner.noRuns": "Nessuna esecuzione",
  "home.owner.covers.purchasing": "Acquisti · fornitori, preventivi, prezzi e fatture",
  "home.owner.covers.sales": "Vendite · preventivi, solleciti e il suo CRM",
  "home.owner.covers.receivables": "Incassi · fatture scadute e date promesse",
  "home.owner.covers.bookkeeping":
    "Contabilità · movimenti di banca e carta, i suoi libri e la riconciliazione",
  "home.owner.covers.marketing": "Marketing · il suo sito, la ricerca e i contenuti",
  "home.owner.covers.general": "Operazioni · promemoria, fogli ore e attività tra le aree",
  "home.ideas": "Idee per te",
  "home.ideas.ask": "Chiedici di questo",
  "home.ideas.prompt": "Dimmi di più su {title}.",
  "home.quick": "Azioni rapide",
  "home.quick.upload": "Carica un elenco",
  "home.quick.feedback": "Inviaci un commento",
  "home.quick.feedbackPrompt": "Ho un commento per Mezonas: ",
  "sloanPanel.new": "Nuova conversazione",
  "sloanPanel.full": "Cronologia completa",
  "home.agents": "I tuoi agenti",
  "home.needsYou": "Serve a te",
  "home.openInbox": "Apri la posta in arrivo",
  "home.goLive.title": "Lista per mettere in produzione gli agenti",
  "home.goLive.needs": {
    one: "Ha bisogno di 1 cosa da lei.",
    other: "Ha bisogno di {count} cose da lei.",
  },
  "home.moreInInbox": {
    one: "{count} in più nella posta in arrivo",
    other: "{count} in più nella posta in arrivo",
  },
  "home.card.now": "Ora: {step}",
  "home.card.lastRun": "Ultima esecuzione {time}",
  "home.card.waitingSince": "Ti aspetta da {time}",
  "home.weekly.title": "Il tuo riepilogo settimanale",
  "home.weekly.open": "Leggi il riepilogo",
  "home.weekly.ready": "Il tuo referente ha inviato il riepilogo della settimana.",
  "agent.tab.overview": "Panoramica",
  "agent.tab.runs": "Esecuzioni",
  "agent.tab.report": "Report",
  "agent.tab.settings": "Impostazioni dell’agente",
  // B3: the agent manual (docs/builder-plan.md §5)
  "agent.tab.manual": "Manuale", // fluent review
  // docs/sop-plan.md S1: the agent's SOP tab.
  "agent.tab.sop": "SOP", // fluent review
  "sop.title": "{agent}: procedura operativa standard", // fluent review
  "sop.subtitle":
    "Creata da come {agent} è configurato oggi. Cambia quando cambia la configurazione.", // fluent review
  "sop.asOf": "Al {date}", // fluent review
  "sop.contents": "Indice", // fluent review
  "sop.revision": "Revisione", // fluent review
  "sop.revisionDate": "Data di revisione", // fluent review
  "sop.previous": "Revisione precedente", // fluent review
  "sop.notRecorded": "Non ancora registrata", // fluent review
  "sop.stage": "Fase", // fluent review
  "sop.area": "Area", // fluent review
  "sop.accountable": "Responsabile", // fluent review
  "sop.areaOwner": "Responsabile dell'area", // fluent review
  "sop.lead": "Il vostro referente Mezonas", // fluent review
  "sop.whatChanged": "Cosa è cambiato nella revisione {number}", // fluent review
  "sop.was": "prima {value}", // fluent review
  "sop.allRevisions": "Tutte le revisioni", // fluent review
  "sop.find": "Cerca in questa procedura: un passo, una persona, un sistema, un record", // fluent review
  "sop.find.count": "{count} punti corrispondono a “{text}”.", // fluent review
  "sop.find.none": "Nessuna corrispondenza per “{text}”.", // fluent review
  "sop.filter.party": "Sono mostrati i passi a cui partecipa {name}.", // fluent review
  "sop.filter.system": "Sono mostrati i passi che usano {name}.", // fluent review
  "sop.showAll": "Mostra tutto", // fluent review
  "sop.ask": "Chiedi di questa procedura", // fluent review
  "sop.askLine": "Procedura di {agent}", // fluent review
  "sop.askText": "Sulla procedura di {agent}: “{line}” ", // fluent review
  "sop.print": "Stampa o salva come PDF", // fluent review
  "sop.printFooter": "{code} · {agent} · Revisione {number} del {date}", // fluent review
  "sop.sec.control": "Controllo del documento", // fluent review
  "sop.sec.purpose": "Scopo", // fluent review
  "sop.sec.scope": "Ambito", // fluent review
  "sop.sec.roles": "Ruoli", // fluent review
  "sop.sec.start": "Come inizia", // fluent review
  "sop.sec.procedure": "Procedura", // fluent review
  "sop.sec.controls": "Controlli", // fluent review
  "sop.sec.systems": "Sistemi", // fluent review
  "sop.sec.data": "Dati", // fluent review
  "sop.sec.exceptions": "Eccezioni", // fluent review
  "sop.sec.decisions": "Decisioni e impostazioni", // fluent review
  "sop.sec.measures": "Indicatori", // fluent review
  "sop.sec.references": "Riferimenti", // fluent review
  "sop.sec.history": "Cronologia delle revisioni", // fluent review
  "assurance.sec": "Architettura e sicurezza", // fluent review
  "assurance.lede":
    "Da dove arriva il lavoro di {agent}, cosa lo esegue, quale fornitore di IA vede cosa, quali dei vostri sistemi raggiunge e come, e dove sono conservati i vostri dati. I suoi controlli di sicurezza girano ogni notte.", // fluent review
  "assurance.diagramLabel":
    "{agent}: da dove arriva il suo lavoro, cosa lo esegue, quale fornitore di IA vede cosa e dove sono conservati i dati", // fluent review
  "assurance.diagramKey":
    "I riquadri tratteggiati sono confini di fiducia. C1, C3… sono i controlli della sezione 6; DAT-3 e simili sono i controlli di sicurezza di Mezonas (mezonas.com/security).", // fluent review
  "assurance.result.verified": "Verificato", // fluent review
  "assurance.result.in_review": "In revisione", // fluent review
  "assurance.result.not_checked": "Non ancora controllato", // fluent review
  "assurance.result.not_applicable": "Non applicabile", // fluent review
  "assurance.resultWhat.verified": "Il controllo è stato eseguito e ha trovato ciò che doveva.", // fluent review
  "assurance.resultWhat.in_review":
    "Il controllo ha trovato qualcosa che stiamo esaminando. Indica da quando; non deve fare nulla a meno che non glielo chiediamo.", // fluent review
  "assurance.resultWhat.not_checked":
    "Un nuovo agente o una nuova versione, prima della sua prima notte.", // fluent review
  "assurance.resultWhat.not_applicable": "Non si applica a questo agente, e dice perché.", // fluent review
  "assurance.stat.checks": "Controlli", // fluent review
  "assurance.stat.lastChecked": "Ultimo controllo", // fluent review
  "assurance.stat.never": "Non ancora", // fluent review
  "assurance.col.check": "Controllo", // fluent review
  "assurance.col.how": "Come", // fluent review
  "assurance.col.result": "Risultato", // fluent review
  "assurance.col.found": "Cosa ha trovato", // fluent review
  "assurance.col.evidence": "Evidenza", // fluent review
  "assurance.col.checked": "Controllato", // fluent review
  "assurance.kind.setup": "Configurazione", // fluent review
  "assurance.kind.runs": "Esecuzioni", // fluent review
  "assurance.kind.attack": "Attacco", // fluent review
  "assurance.inReviewSince":
    "In revisione dal {date}. Lo stiamo esaminando; non deve fare nulla a meno che non glielo chiediamo.", // fluent review
  "assurance.openIssue": "Apri la segnalazione", // fluent review
  "assurance.changes.open": "Vedi le {count} modifiche", // fluent review
  "assurance.changes.title": "Modifiche del periodo", // fluent review
  "assurance.changes.lede":
    "Ogni modifica esaminata da questo controllo, dalla più recente. Aprine una per vederne l'esecuzione.", // fluent review
  "assurance.changes.approvedBy": "Approvata prima da {name}", // fluent review
  "assurance.changes.own": "Fatta da sola, come consentito", // fluent review
  "assurance.changes.unsigned": "Fatta senza l'approvazione richiesta", // fluent review
  "assurance.showControls": "Mostra i controlli", // fluent review
  "assurance.hideControls": "Nascondi i controlli", // fluent review
  "assurance.soc2Note":
    "I riferimenti SOC 2 indicano i Trust Services Criteria a cui risponde ogni controllo, secondo la nostra corrispondenza. Non significano che siamo certificati: un revisore conferma la corrispondenza, e non abbiamo ancora un rapporto SOC 2.", // fluent review
  "assurance.coverage.title": "Ogni controllo, considerato", // fluent review
  "assurance.coverage.lede":
    "Ogni controllo di sicurezza di Mezonas che riguarda il lavoro di questo agente, in uno di tre stati.", // fluent review
  "assurance.state.checked": "Controllato per questo agente", // fluent review
  "assurance.state.inherited": "Ereditato dalla piattaforma", // fluent review
  "assurance.state.not_applicable": "Non applicabile", // fluent review
  "assurance.status.in_place": "In atto", // fluent review
  "assurance.status.partial": "In parte in atto", // fluent review
  "assurance.status.planned": "Previsto", // fluent review
  "assurance.data.title": "Dati: cosa preleva, cosa conserva e dove", // fluent review
  "assurance.data.lede": "A riposo tutto è cifrato (AES-256); in transito, TLS 1.2 o successivo.", // fluent review
  "assurance.col.data": "Dati", // fluent review
  "assurance.col.from": "Prelevato da", // fluent review
  "assurance.col.keptWhere": "Conservato dove", // fluent review
  "assurance.col.keptFor": "Conservato per", // fluent review
  "assurance.col.whoSees": "Chi può vederlo", // fluent review
  "assurance.ai.title": "Cosa va all'IA e come è protetto", // fluent review
  "assurance.ai.none": "Non usa l'IA.", // fluent review
  "assurance.col.use": "Usato per", // fluent review
  "assurance.col.provider": "Fornitore e modello", // fluent review
  "assurance.col.sent": "Cosa viene inviato", // fluent review
  "assurance.col.protection": "Protezione", // fluent review
  "assurance.col.providerKeeps": "Conservato dal fornitore", // fluent review
  "assurance.access.title": "Accesso a ciascuno dei vostri strumenti", // fluent review
  "assurance.col.tool": "Strumento", // fluent review
  "assurance.col.signsIn": "Accede con", // fluent review
  "assurance.col.credential": "La credenziale", // fluent review
  "assurance.col.agentMay": "L'agente può", // fluent review
  "assurance.col.whoChanges": "Chi può cambiarlo", // fluent review
  "sop.noPurpose": "Non ancora scritto.", // fluent review
  "sop.covers": "Inizia quando", // fluent review
  "sop.notCovered": "Non coperto", // fluent review
  "sop.never": "Mai", // fluent review
  "sop.nothingLeftOut": "Niente che sappiamo.", // fluent review
  "sop.roles.lede": "Chi fa ogni parte. Fate clic su un nome per vedere solo i suoi passi.", // fluent review
  "sop.whoElse": "Chi altro partecipa, per passo", // fluent review
  "sop.whoElse.hint": "{agent} fa tutto il resto", // fluent review
  "sop.cell.does": "Fa", // fluent review
  "sop.cell.approves": "Approva", // fluent review
  "sop.cell.checks": "Controlla", // fluent review
  "sop.cell.told": "Informato", // fluent review
  "sop.col.step": "Passo", // fluent review
  "sop.hours": "Lavora nel vostro orario lavorativo: {hours}", // fluent review
  "sop.legend.person": "Una persona", // fluent review
  "sop.legend.agent": "Un agente", // fluent review
  "sop.legend.rules": "Regole: lo stesso input dà sempre lo stesso risultato", // fluent review
  "sop.legend.ai": "IA: un modello lo elabora; il modello è indicato", // fluent review
  "sop.summary.lead":
    "{agent} esegue ogni passo, salvo che sia indicata una persona o un altro agente.", // fluent review
  "sop.summary.counts":
    "{steps} passi: {rules} con regole, {ai} con IA, {mixed} con regole e poi IA, {person} da una persona.", // fluent review
  "sop.summary.writes": "Ogni modifica ai vostri strumenti avviene con regole.", // fluent review
  "sop.summary.owner": "{owner} rivede i passi falliti e quelli che portano a una modifica", // fluent review
  "sop.method.rules": "Regole", // fluent review
  "sop.method.rulesThen": "Regole, poi", // fluent review
  "sop.method.ai": "IA", // fluent review
  "sop.level.auto": "Da solo", // fluent review
  "sop.level.ask": "Chiedimi prima", // fluent review
  "sop.level.off": "Disattivato", // fluent review
  "sop.level.on": "Attivo", // fluent review
  "sop.approves": "Approva", // fluent review
  "sop.within": "entro {when}", // fluent review
  "sop.ifNoAnswer": "se nessuno risponde: {what}", // fluent review
  "sop.ifRejected": "Se rifiutato: {what}", // fluent review
  // S5.7: the SOP and the directory's titles, by key (packages/core/src/sop/say.ts).
  "sop.say.trigger.documentReceived": "Arriva un documento", // fluent review
  "sop.say.trigger.documentExtracted": "Un documento è stato letto", // fluent review
  "sop.say.trigger.transactionCreated": "Viene aggiunto un record nei vostri strumenti", // fluent review
  "sop.say.trigger.transactionUpdated": "Cambia un record nei vostri strumenti", // fluent review
  "sop.say.trigger.messageReceived": "Arriva un messaggio", // fluent review
  "sop.say.trigger.runSucceeded": "Un altro agente finisce", // fluent review
  "sop.say.trigger.manualTeam": "Qualcuno del vostro team lo avvia (Esegui ora)", // fluent review
  "sop.say.trigger.manualUs": "Lo avviamo a mano", // fluent review
  "sop.say.trigger.command": "Qualcuno scrive /{command} in una conversazione", // fluent review
  "sop.say.trigger.webhook": "Un altro sistema gli invia una consegna", // fluent review
  "sop.say.trigger.message": "Arriva un messaggio da qualcuno da cui può riceverne", // fluent review
  "sop.say.trigger.handoff": "{name} gli passa il lavoro", // fluent review
  "sop.say.trigger.handoffAny": "Un altro agente gli passa il lavoro", // fluent review
  "sop.say.trigger.started": "Viene avviato", // fluent review
  "sop.say.then.stop": "l'esecuzione si ferma", // fluent review
  "sop.say.then.proceed": "si va avanti", // fluent review
  "sop.say.then.skip": "il passaggio viene saltato", // fluent review
  "sop.say.then.escalate": "si chiede a {name}", // fluent review
  "sop.say.rejected.continue": "si va avanti senza la modifica", // fluent review
  "sop.say.rejected.stop": "la modifica non viene fatta e l'esecuzione si ferma", // fluent review
  "sop.say.onError.continue": "l'esecuzione continua e un passaggio successivo può occuparsene", // fluent review
  "sop.say.purpose.reads": "Legge {what} da {where}.", // fluent review
  "sop.say.purpose.adds": "Aggiunge {what} a {where}.", // fluent review
  "sop.say.purpose.removes": "Rimuove {what} da {where}.", // fluent review
  "sop.say.purpose.updates": "Aggiorna {what} in {where}.", // fluent review
  "sop.say.where.mezonas": "i vostri record in Mezonas", // fluent review
  "sop.say.what.records": "record", // fluent review
  "sop.say.entity.account": "conti", // fluent review
  "sop.say.entity.attachment": "allegati", // fluent review
  "sop.say.entity.bill": "fatture fornitori", // fluent review
  "sop.say.entity.class": "classi", // fluent review
  "sop.say.entity.customer": "clienti", // fluent review
  "sop.say.entity.deposit": "depositi", // fluent review
  "sop.say.entity.invoice": "fatture", // fluent review
  "sop.say.entity.item": "prodotti e servizi", // fluent review
  "sop.say.entity.journal_entry": "registrazioni contabili", // fluent review
  "sop.say.entity.location": "sedi", // fluent review
  "sop.say.entity.payment": "pagamenti", // fluent review
  "sop.say.entity.purchase": "acquisti", // fluent review
  "sop.say.entity.purchase_order": "ordini di acquisto", // fluent review
  "sop.say.entity.transfer": "trasferimenti", // fluent review
  "sop.say.entity.vendor": "fornitori", // fluent review
  "directory.suggestions.title.add": "Aggiungere {name} alla rubrica", // fluent review
  "directory.suggestions.title.update": "Aggiornare {name} nella rubrica", // fluent review
  "directory.suggestions.title.reach": "Cambiare come contattiamo {name}", // fluent review
  "sop.onError": "Se non riesce: {what}", // fluent review
  "sop.told": "Informati", // fluent review
  "sop.reports": "Report", // fluent review
  "sop.controls": "Controlli", // fluent review
  "sop.path.if": "Se", // fluent review
  "sop.path.otherwise": "Altrimenti", // fluent review
  "sop.path.straightOn": "si prosegue", // fluent review
  "sop.controls.lede":
    "Cosa mantiene corretto questo processo, dove si applica e dove trovare la prova.", // fluent review
  "sop.col.control": "Controllo", // fluent review
  "sop.col.kind": "Tipo", // fluent review
  "sop.col.how": "Come", // fluent review
  "sop.col.steps": "Passi", // fluent review
  "sop.col.owner": "Responsabile", // fluent review
  "sop.col.evidence": "Prova", // fluent review
  "sop.kind.prevents": "Previene", // fluent review
  "sop.kind.catches": "Rileva", // fluent review
  "sop.how.person": "Da una persona", // fluent review
  "sop.how.automatic": "Automatico", // fluent review
  "sop.how.rules": "Con regole", // fluent review
  "sop.how.ai": "Con IA", // fluent review
  "sop.allSteps": "Tutti", // fluent review
  "sop.systems.lede":
    "Gli strumenti che questo agente usa e cosa può fare in ciascuno: il più restrittivo tra l'impostazione della vostra connessione e l'accesso che gli abbiamo dato.", // fluent review
  "sop.noSystems": "Non usa nessuno dei vostri strumenti.", // fluent review
  "sop.col.system": "Sistema", // fluent review
  "sop.col.read": "Lettura", // fluent review
  "sop.col.create": "Creazione", // fluent review
  "sop.col.update": "Modifica", // fluent review
  "sop.col.delete": "Eliminazione", // fluent review
  "sop.connectedBy": "Collegato da {name}", // fluent review
  "sop.notConnected": "Non collegato", // fluent review
  "sop.data.lede":
    "Cosa l'agente legge, salva e modifica, dove si trova e per quanto tempo è conservato.", // fluent review
  "sop.col.record": "Record", // fluent review
  "sop.col.livesIn": "Si trova in", // fluent review
  "sop.col.agentDoes": "L'agente", // fluent review
  "sop.col.readByAi": "Letto dall'IA", // fluent review
  "sop.col.kept": "Conservato", // fluent review
  "sop.no": "No", // fluent review
  "sop.data.ai":
    "I modelli di IA leggono i dati solo nei passi segnati IA e non vi si addestrano mai. I nostri fornitori sono su mezonas.com/subprocessors.", // fluent review
  "sop.learned": "Cosa ha imparato per voi", // fluent review
  "sop.col.decision": "Decisione", // fluent review
  "sop.col.setBy": "Stabilito da", // fluent review
  "sop.onStep": "Passo {step}", // fluent review
  "sop.us": "Noi", // fluent review
  "sop.confirmedWithYou": "Confermato con voi", // fluent review
  "sop.noDecisions": "Nessuna decisione registrata.", // fluent review
  "sop.settings": "Cosa potete regolare", // fluent review
  "sop.setup": "Cosa abbiamo configurato con voi", // fluent review
  "sop.follows": "Cosa segue", // fluent review
  "sop.handsOverTo": "Passa a", // fluent review
  "sop.takesOverFrom": "Riceve da", // fluent review
  "sop.knowledge": "Conoscenze", // fluent review
  "sop.history.lede":
    "Ogni modifica a come lavora {agent}, dalla più recente. Si crea una nuova revisione quando cambiano i passi, le persone, le approvazioni, cosa può fare nei vostri strumenti o le impostazioni.", // fluent review
  "sop.col.revision": "Revisione", // fluent review
  "sop.col.date": "Data", // fluent review
  "sop.col.changes": "Cosa è cambiato", // fluent review
  "sop.col.by": "Modificato da", // fluent review
  "agent.tab.workflow": "Flusso di lavoro", // fluent review
  "workflow.viewOnly": "Sola lettura", // fluent review
  "workflow.revision": "Revisione {number}", // fluent review
  "workflow.hint": "Punta un passaggio per vedere cosa fa; fai clic per la sua scheda.", // fluent review
  "workflow.shape.chart": "Diagramma", // fluent review
  "workflow.shape.list": "Elenco", // fluent review
  "workflow.shape": "Mostra come", // fluent review
  "workflow.list.step": "Passo", // fluent review
  "workflow.list.how": "Come decide", // fluent review
  "workflow.which": "Quale flusso", // fluent review
  "workflow.askChange": "Chiedi una modifica", // fluent review
  "workflow.changeLine": "Flusso di lavoro di {agent}", // fluent review
  "workflow.empty": "Questo agente non ha ancora passaggi.", // fluent review
  "workflow.foot":
    "Vedi ogni passaggio, chi lo esegue, come decide e le sue impostazioni; qui non puoi modificarli. Siamo noi a modificare i passaggi, e ogni modifica diventa una nuova revisione della SOP.", // fluent review
  "workflow.noModel": "regole", // fluent review
  "workflow.noModel.title": "Funziona con regole, senza IA", // fluent review
  "workflow.rulesThenAi": "Prima le regole, poi l'IA", // fluent review
  "workflow.reports": { one: "{count} report", other: "{count} report" }, // fluent review
  "workflow.kind.read": "Legge", // fluent review
  "workflow.kind.change": "Modifica", // fluent review
  "workflow.kind.person": "Persona", // fluent review
  "workflow.kind.conversation": "Conversazione", // fluent review
  "workflow.kind.notify": "Avvisa", // fluent review
  "workflow.kind.wait": "Attendi", // fluent review
  "workflow.kind.stop": "Stop", // fluent review
  "workflow.kind.process": "Automazione", // fluent review
  "workflow.kind.handoff": "Passaggio", // fluent review
  "workflow.kind.decision": "Decisione", // fluent review
  "workflow.kind.forEach": "Per ciascuno", // fluent review
  "workflow.kind.repeat": "Ripeti", // fluent review
  "workflow.kind.collect": "Raccoglie report", // fluent review
  "workflow.kind.aiSkill": "Abilità IA", // fluent review
  "workflow.kind.rulesSkill": "Abilità a regole", // fluent review
  "workflow.aPerson": "Una persona", // fluent review
  "workflow.card.doneBy": "Eseguito da", // fluent review
  "workflow.card.deadline": "Entro quando", // fluent review
  "workflow.card.ifRejected": "Se rifiutato", // fluent review
  "workflow.card.ifFails": "Se non riesce", // fluent review
  "workflow.card.inSop": "Passaggio {step} nella SOP", // fluent review
  "workflow.close": "Chiudi", // fluent review
  // ── Procedures: every agent's SOP in a row (docs/sop-plan.md S2) ──
  "procedures.title": "Procedure", // fluent review
  "procedures.subtitle":
    "La procedura operativa standard di ciascuno dei tuoi agenti, fatta da come è configurato oggi.", // fluent review
  "procedures.link": "Le SOP di tutti i tuoi agenti", // fluent review
  "procedures.none": "Nessuno dei tuoi agenti ha ancora una SOP.", // fluent review
  "procedures.find": "Trova un agente, un sistema, una persona o una modifica", // fluent review
  "procedures.system": "Sistema", // fluent review
  "procedures.anySystem": "Qualsiasi sistema", // fluent review
  "procedures.does": "Cosa fa lì", // fluent review
  "procedures.does.any": "Legge o modifica", // fluent review
  "procedures.does.changes": "Modifica", // fluent review
  "procedures.does.reads": "Legge", // fluent review
  "procedures.party": "Chi partecipa", // fluent review
  "procedures.anyone": "Chiunque", // fluent review
  "procedures.count": "{shown} di {total} mostrati", // fluent review
  "procedures.noMatch": "Nessun agente corrisponde.", // fluent review
  "procedures.col.agent": "Agente", // fluent review
  "procedures.col.changed": "Ultima modifica", // fluent review
  "procedures.andMore": "e altri {count}", // fluent review
  "procedures.changedBy": "{who}, in {where}", // fluent review
  // ── The workflow chart (shared with the builder) ──
  "flow.zoomOut": "Riduci", // fluent review
  "flow.zoomReset": "Torna al 100%", // fluent review
  "flow.zoomIn": "Ingrandisci", // fluent review
  "flow.fit": "Adatta", // fluent review
  "flow.key": "Legenda", // fluent review
  "flow.keyLabel": "Cosa vogliono dire i simboli", // fluent review
  "flow.dragHint": "Trascina lo sfondo per spostarti", // fluent review
  "flow.otherwise": "Altrimenti", // fluent review
  "flow.path": "Percorso {letter}", // fluent review
  "flow.forEach": "Una volta per ogni elemento", // fluent review
  "flow.repeat": "Di nuovo fino alla fine", // fluent review
  "flow.repeatUpTo": {
    one: "Di nuovo fino alla fine · fino a {count} volta",
    other: "Di nuovo fino alla fine · fino a {count} volte",
  }, // fluent review
  "flow.stop": "Fine", // fluent review
  "flow.neverRuns": "Non viene mai eseguito", // fluent review
  "flow.neverRuns.why": "Tutti i percorsi sopra finiscono prima.", // fluent review
  "flow.fold": "Comprimi in un solo riquadro", // fluent review
  "flow.unfold": {
    one: "Mostra il passaggio all’interno",
    other: "Mostra i {count} passaggi all’interno",
  }, // fluent review
  "flow.more": "e altri {count}", // fluent review
  "flow.whyHere": "Perché è qui: {purpose}", // fluent review
  "flow.runsOn": "funziona con {model}", // fluent review
  "flow.runsOnTitle": "Funziona con {model}", // fluent review
  "flow.ai": "IA", // fluent review
  "flow.doer.person": "persona", // fluent review
  "flow.doer.personTitle": "Lo fa una persona", // fluent review
  "flow.doer.code": "codice", // fluent review
  "flow.doer.codeTitle": "Funziona come codice, senza modello", // fluent review
  "flow.badge.aiSkill": "Abilità IA", // fluent review
  "flow.badge.rulesSkill": "Abilità a regole", // fluent review
  "flow.mark.read": "Legge", // fluent review
  "flow.mark.write": "Salva nei nostri archivi", // fluent review
  "flow.mark.person": "Lo fa una persona", // fluent review
  "flow.mark.conversation": "Una conversazione con una persona", // fluent review
  "flow.mark.collect": "Report dai loro responsabili", // fluent review
  "flow.mark.notify": "Avvisa qualcuno", // fluent review
  "flow.mark.wait": "Attende", // fluent review
  "flow.mark.forEach": "Si ripete per ogni elemento", // fluent review
  "flow.mark.repeat": "Si ripete fino alla fine", // fluent review
  "flow.mark.process": "Un’automazione: passaggi salvati", // fluent review
  "flow.mark.handoff": "Passa il lavoro a un altro agente", // fluent review
  "flow.mark.missing": "Non ancora creato", // fluent review
  "flow.mark.readsFrom": "Legge da {name}", // fluent review
  "flow.mark.readsFromAi": "Legge da {name}, con un modello", // fluent review
  "flow.mark.changes": "Modifica {name}", // fluent review
  "flow.mark.changesAi": "Modifica {name}, con un modello", // fluent review
  "flow.mark.handoffTo": "Passa il lavoro a {name}", // fluent review
  "flow.mark.aiSkill": "Un’abilità svolta da un modello", // fluent review
  "flow.mark.rulesSkill": "Un’abilità che funziona con regole", // fluent review
  "flow.mark.ai": "Lo fa un modello", // fluent review
  "flow.key.connector": "Legge o modifica uno strumento collegato", // fluent review
  "flow.key.ai": "Lo fa un modello", // fluent review
  "flow.key.rules": "Funziona con regole, senza modello", // fluent review
  "flow.channel.inbox": "La posta in arrivo", // fluent review
  "flow.channel.email": "Email", // fluent review
  "flow.channel.sms": "SMS", // fluent review
  "flow.channel.call": "Telefonata", // fluent review
  "flow.does.read": "Legge i record. Non modifica nulla.", // fluent review
  "flow.does.write": "Modifica o salva un record.", // fluent review
  "flow.does.skill": "Applica un’abilità a ciò che hanno prodotto i passaggi precedenti.", // fluent review
  "flow.does.person": "Chiede a una persona e attende la sua risposta.", // fluent review
  "flow.does.approve": "Chiede a una persona di approvare e attende la sua risposta.", // fluent review
  "flow.does.ask": "Fa una domanda a una persona e attende la sua risposta.", // fluent review
  "flow.does.conversation": "Parla con qualcuno finché non raggiunge il suo obiettivo.", // fluent review
  "flow.does.notify": "Avvisa qualcuno e prosegue.", // fluent review
  "flow.does.if":
    "Manda l’esecuzione sul primo percorso la cui regola vale, altrimenti sul percorso Altrimenti.", // fluent review
  "flow.does.forEach": "Esegue i suoi passaggi una volta per ogni elemento di un elenco.", // fluent review
  "flow.does.repeat": "Ripete i suoi passaggi finché non sono finiti o raggiunge il limite.", // fluent review
  "flow.does.wait": "Mette in pausa l’esecuzione per un tempo stabilito.", // fluent review
  "flow.does.stop": "Termina l’esecuzione qui.", // fluent review
  "flow.does.process": "Esegue un’automazione: un insieme di passaggi salvato.", // fluent review
  "flow.does.handoff": "Passa il lavoro a un altro agente, che funziona da solo.", // fluent review
  "flow.does.missing": "Tiene il posto di un passaggio che nessuno ha ancora creato.", // fluent review
  "flow.does.collect": "Attende i report dai responsabili, sollecita e controlla ciascuno.", // fluent review
  "manual.nothingYet": "Ancora niente.", // fluent review
  "manual.ask": "Chiedi su questo", // fluent review
  "manual.kind.assumption": "Ipotesi", // fluent review
  "manual.kind.decision_point": "Punto di decisione", // fluent review
  "manual.kind.client_setup": "Impostato con te", // fluent review
  // B5 (docs/builder-plan.md §7): changes on the agent's settings, and feedback on the manual.
  "manual.changedBy": "Modificato da {who} il {date}", // fluent review
  "manual.changedByUs": "Modificato da noi il {date}", // fluent review
  "manual.wrong": "Questo è sbagliato", // fluent review
  "manual.wrongBecause": "Questo è sbagliato perché…", // fluent review
  "manual.wrongSend": "Inviacelo", // fluent review
  "manual.wrongSent": "Inviato come richiesta n. {number}. Risponderemo lì.", // fluent review
  "adjust.title": "Cosa può regolare", // fluent review
  "adjust.help":
    "Le abbiamo impostate per {name}. Una modifica entro i limiti, o più restrittiva, vale subito. Oltre, ci arriva come richiesta.", // fluent review
  "adjust.adminOnly": "Il suo amministratore può modificarle.", // fluent review
  "adjust.between": "Tra {min} e {max}", // fluent review
  "adjust.atLeast": "Almeno {min}", // fluent review
  "adjust.atMost": "Al massimo {max}", // fluent review
  "adjust.onOrAfter": "Il {min} o dopo", // fluent review
  "adjust.onOrBefore": "Il {max} o prima", // fluent review
  "adjust.tighterLower": "Più basso è più restrittivo.", // fluent review
  "adjust.tighterHigher": "Più alto è più restrittivo.", // fluent review
  "adjust.notSet": "Non impostato", // fluent review
  "adjust.change": "Modifica", // fluent review
  "adjust.other": "Altro", // fluent review
  "adjust.otherWhat": "Cosa desidera", // fluent review
  "adjust.why": "Perché (facoltativo)", // fluent review
  "adjust.applied": "Salvato. {label} ora è {value}.", // fluent review
  "adjust.unchanged": "{label} è già {value}.", // fluent review
  "adjust.requested":
    "Va oltre ciò che abbiamo impostato, quindi ci è arrivato come richiesta n. {number}. Risponderemo lì.", // fluent review
  "agent.openReport": "Apri il rapporto completo",
  "agent.about": "Cosa fa {name}",
  "agent.aboutNone": "Non abbiamo ancora scritto una descrizione di {name}.",
  "agent.status": "Stato",
  "agent.jobs": "I suoi compiti",
  "agent.triggers": "Quando viene eseguito {name}",
  "agent.triggersNone": "Ancora nulla avvia {name} da solo.",
  "agent.lastStarted": "Ultimo avvio {time}",
  "agent.neverStarted": "Non ancora avviato",
  "agent.skipsHolidays": "Salta i festivi",
  "agent.reachIt": "Come contattare {name}",
  "agent.reachItNone": "{name} non ha ancora un numero o un indirizzo suo.",
  "agent.thread": "In una discussione",
  "agent.trigger.daily": "Ogni giorno alle {time}",
  "agent.trigger.weekdays": "Nei giorni feriali alle {time}",
  "agent.trigger.weekly": "Ogni {day} alle {time}",
  "agent.trigger.schedule": "Secondo un programma",
  "agent.trigger.manual": "Quando qualcuno lo avvia a mano",
  "agent.trigger.manualYou": "Quando lo avvii con Esegui ora",
  "agent.trigger.command": "Quando qualcuno scrive /{command} in una discussione",
  "agent.trigger.message": "Quando qualcuno gli scrive via {channels}",
  "agent.trigger.webhook": "Quando uno dei tuoi sistemi gli invia qualcosa",
  "agent.trigger.handoff": "Quando un altro dei tuoi agenti gli passa del lavoro",
  "agent.trigger.event.documentReceived": "Quando arriva un documento",
  "agent.trigger.event.documentRead": "Quando un documento è stato letto",
  "agent.trigger.event.transactionCreated": "Quando arriva una fattura o un acquisto",
  "agent.trigger.event.transactionUpdated": "Quando cambia una fattura o un acquisto",
  "agent.trigger.event.receivableCreated": "Quando arriva una fattura cliente",
  "agent.trigger.event.receivablePaid": "Quando una fattura cliente viene pagata",
  "agent.trigger.event.bankTransaction": "Quando arriva un movimento bancario",
  "agent.trigger.event.cardCharge": "Quando arriva un addebito su carta",
  "agent.trigger.event.inboxResolved": "Quando qualcuno risponde a un’approvazione o a una domanda",
  "agent.trigger.event.threadMessage": "Quando qualcuno scrive in una discussione",
  "agent.trigger.event.inboundMessage": "Quando qualcuno gli scrive",
  "agent.trigger.event.messageReceived": "Quando arriva un SMS o un messaggio WhatsApp",
  "agent.trigger.event.runFailed": "Quando un’esecuzione non riesce",
  "agent.trigger.event.connectionAttention": "Quando una connessione richiede attenzione",
  "agent.trigger.event.other": "Quando succede qualcosa che osserva",
  "agent.recentRuns": "Esecuzioni recenti",
  "agent.allRuns": "Tutte le esecuzioni",
  "agent.actionItems": "Da fare",
  "agent.actionAsked": "Chiesto il {date}",
  "agent.noActionItems": "Niente di {name} aspetta te.",
  "agent.documents": "Documenti",
  "agent.documentsAll": "Tutti i documenti",
  "agent.fullReport": "Vedi il report completo",
  "agent.contacts": "Chi contatta {name}",
  "agent.contactsHelp":
    "Le persone che può contattare per ciascuno dei suoi ruoli, e quando. Il consenso resta su ogni contatto.",
  "inbox.askUs": "Chiedici",
  "inbox.askUsPrompt": "Vorrei chiedere a Mezonas: ",
  "inbox.showLater": {
    one: "Mostra {count} messo da parte con «Non ora»",
    other: "Mostra {count} messi da parte con «Non ora»",
  },
  "matrix.recordTypes": { one: "{count} tipo di record", other: "{count} tipi di record" },
  "contactsPage.backToList": "Torna ai tuoi contatti",
  "contactsPage.consent": "Consenso e come preferisce essere contattata",
  "contacts.prefers": "Preferisce, in ordine: {channels}",
  "contacts.quietLine": "Niente contatti dalle {start} alle {end}",
  "contacts.timezoneLine": "Il suo fuso orario: {zone}",
  "contacts.consentEdit": "Registra o modifica il consenso",
  "contacts.reachEdit": "Modifica come contattarla",
  "settingsPage.general": "Generali",
  "settingsPage.approvals": "Approvazioni",
  "settingsPage.exports": "Esportazioni",
  "settingsPage.conversations": "Conversazioni",
  "settingsPage.voice": "Esempi di stile",
  "settingsPage.charter": "Carta e politiche",
  "settingsPage.sloanBody":
    "Sloan è il tuo agente di account. Chiedigli del lavoro dei tuoi agenti, o di metterne uno in pausa: usa «Chiedi a Sloan» in alto, o la ricerca. Sloan non allenta mai una regola.",
  "settingsPage.sloanOpen": "Apri Sloan",

  // UI cleanup (design pass): Home's figures, each agent's figures, and Ask Sloan in the top bar.
  // Needs a fluent speaker's review.
  "home.kpi.runsDone": "Esecuzioni completate · questa settimana",
  "home.kpi.changes": "Modifiche agli strumenti · questa settimana",
  "home.kpi.changesNote": "{automatic} da sole · {approved} approvate da te",
  "home.kpi.waiting": "Aspetta te",
  "home.kpi.waitingNote": "Approvazioni e domande",
  "home.kpi.documents": "Documenti letti · questa settimana",
  "home.kpi.up": "{count} in più della settimana scorsa",
  "home.kpi.down": "{count} in meno della settimana scorsa",
  "home.kpi.same": "Come la settimana scorsa",
  "kpi.runsDays": {
    one: "{count} esecuzione negli ultimi {days} giorni",
    other: "{count} esecuzioni negli ultimi {days} giorni",
  },
  "home.card.runsWeek": {
    one: "esecuzione questa settimana",
    other: "esecuzioni questa settimana",
  },
  "home.card.changes": { one: "modifica ai tuoi strumenti", other: "modifiche ai tuoi strumenti" },
  "shell.askSloanButton": "Chiedi a Sloan",
  "shell.askSloanHint": "Il tuo agente di account: chiedigli del lavoro dei tuoi agenti",

  // Materials pack (packs/materials).
  "materials.prices.title": "Controllo prezzi",
  "materials.prices.description":
    "Quanto paghi ogni materiale, per fornitore, e i prezzi che sono cambiati.",
  "materials.prices.subtitle":
    "Quanto costa ogni materiale, per fornitore, in un'unica unità. Prezzi al {date}.",
  "materials.catalog.title": "Catalogo",
  "materials.catalog.description":
    "I materiali che acquisti, con il nome che ogni fornitore usa per loro.",
  "materials.catalog.subtitle": {
    one: "{count} materiale a cui sono abbinate le righe delle tue fatture.",
    other: "{count} materiali a cui sono abbinate le righe delle tue fatture.",
  },
  "materials.downloadCsv": "Scarica CSV",
  "materials.stat.openAlerts": "Avvisi aperti",
  "materials.stat.openAlertsNote": {
    one: "Variazione di prezzo da guardare",
    other: "Variazioni di prezzo da guardare",
  },
  "materials.stat.atStake": "In gioco",
  "materials.stat.atStakeNote": "Sulle quantità degli ultimi 90 giorni",
  "materials.stat.watched": "Monitorati",
  "materials.stat.items": { one: "{count} articolo", other: "{count} articoli" },
  "materials.stat.vendors": { one: "Da {count} fornitore", other: "Da {count} fornitori" },
  "materials.alerts.title": "Avvisi",
  "materials.alerts.none": "Nessun avviso aperto. Ti avvisiamo qui quando un prezzo cambia.",
  "materials.alerts.closed": { one: "{count} avviso chiuso", other: "{count} avvisi chiusi" },
  "materials.alert.atStake": "{amount} in gioco",
  "materials.alert.accepted": "Accettato",
  "materials.alert.dismissed": "Ignorato",
  "materials.alert.kind.price_jump": "Prezzo in aumento",
  "materials.alert.kind.price_vs_avg": "Sopra la media",
  "materials.alert.kind.vendor_spread": "Più economico altrove",
  "materials.alert.kind.price_creep": "In lenta crescita",
  "materials.alert.kind.new_fee": "Nuovo costo",
  "materials.alert.kind.outlier": "Insolito",
  "materials.alert.kind.above_contract": "Sopra il contratto",
  "materials.alert.kind.not_on_contract": "Fuori contratto",
  "materials.alert.kind.contract_not_in_effect": "Contratto non in vigore",
  "materials.alert.kind.terms_mismatch": "Condizioni diverse",
  "materials.alert.kind.contract_cap": "Tetto del contratto",
  "materials.alert.kind.rate_unverified": "Tariffa da confermare",
  "materials.alert.kind.below_contract": "Sotto il contratto",
  "materials.alert.kind.within_tolerance": "Entro la tolleranza",
  "materials.alert.saved": "{amount} risparmiati",
  "materials.alert.kind.other": "Avviso",
  "materials.prices.none":
    "Ancora nessun prezzo. Compaiono qui appena leggiamo la tua prima fattura.",
  "materials.prices.table": "Prezzi per articolo e fornitore",
  "materials.prices.rows": { one: "{count} riga", other: "{count} righe" },
  "materials.prices.filter": "Filtra articoli o fornitori",
  "materials.prices.purchases90": {
    one: "{count} acquisto in 90 giorni",
    other: "{count} acquisti in 90 giorni",
  },
  "materials.prices.alerts": { one: "{count} avviso", other: "{count} avvisi" },
  "materials.prices.at": "{item} da {vendor}",
  "materials.spark.label": {
    one: "{what}: {count} prezzo dal {from} al {to}",
    other: "{what}: {count} prezzi dal {from} al {to}",
  },
  "materials.spark.title": { one: "{what}, {count} prezzo", other: "{what}, {count} prezzi" },
  "materials.change.up": "in aumento",
  "materials.change.down": "in calo",
  "materials.col.item": "Articolo",
  "materials.col.vendor": "Fornitore",
  "materials.col.lastPrice": "Ultimo prezzo",
  "materials.col.change": "Variazione",
  "materials.col.days90": "90 giorni",
  "materials.col.lastBought": "Ultimo acquisto",
  "materials.col.alerts": "Avvisi",
  "materials.col.category": "Categoria",
  "materials.col.unit": "Unità",
  "materials.col.attributes": "Attributi",
  "materials.col.vendors": "Fornitori",
  "materials.col.purchases": "Acquisti",
  "materials.perUnit": "/ {unit}",
  "materials.each": "cad.",
  "materials.unit.sheet": "pannello",
  "materials.unit.board_foot": "board foot", // fluent review
  "materials.unit.linear_foot": "piede lineare",
  "materials.unit.each": "pezzo",
  "materials.unit.gallon": "gallone",
  "materials.unit.quart": "quarto di gallone",
  "materials.unit.day": "giorno",
  "materials.unit.hour": "ora",
  "materials.unit.month": "mese",
  "materials.unit.load": "carico", // fluent review
  "materials.category.sheet_goods": "Pannelli",
  "materials.category.hardwood": "Legno duro",
  "materials.category.mouldings": "Modanature e bordi", // fluent review
  "materials.category.hardware": "Ferramenta",
  "materials.category.finishes": "Finiture e adesivi",
  "materials.category.other": "Altro",
  "materials.category.charges": "Spese",
  "materials.category.supplies": "Materiali di consumo",
  "materials.charges.table": "Spese, ultimi 90 giorni",
  "materials.charges.note": "Come quota della merce di ogni fattura. Mai confrontate come prezzi.",
  "materials.charges.col.charge": "Spesa",
  "materials.charges.col.count": "Volte",
  "materials.charges.col.total": "Totale",
  "materials.charges.col.average": "Media",
  "materials.charges.col.averagePct": "Quota media",
  "materials.charges.col.medianPct": "Quota mediana",
  "materials.charge.local_delivery": "Consegna locale",
  "materials.charge.carrier_shipment": "Corriere o spedizione fuori zona",
  "materials.charge.parcel": "Pacco",
  "materials.charge.fuel_surcharge": "Supplemento carburante",
  "materials.charge.small_order_fee": "Spesa per ordine minimo",
  "materials.charge.pallet_fee": "Spesa per bancale o imballo",
  "materials.charge.cutting_handling_fee": "Spesa di taglio o movimentazione",
  "materials.charge.restocking_fee": "Spesa di riassortimento",
  "materials.charge.sales_tax": "Imposta sulle vendite",
  "materials.charge.early_pay_discount": "Sconto per pagamento anticipato",
  "materials.charge.promotional_discount": "Sconto promozionale o per volume",
  "materials.charge.credit_return": "Nota di credito o reso",
  "materials.charge.other_charge": "Altra spesa",
  "materials.catalog.empty":
    "Il tuo catalogo è vuoto. Gli articoli compaiono qui man mano che abbiniamo le righe delle tue fatture.",
  "materials.catalog.items": "Articoli",
  "materials.catalog.filter": "Filtra articoli",
  // §1.88: the vendor catalog and a master item's vendors.
  "materials.vendors.title": "Catalogo fornitori",
  "materials.vendors.description": "Cosa ti vende ogni fornitore, con l'ultimo prezzo.",
  "materials.vendors.subtitle": { one: "{count} fornitore", other: "{count} fornitori" },
  "materials.vendors.empty":
    "Ancora nessun articolo dei fornitori. Li aggiungiamo quando abbiniamo le righe di una fattura, o dal listino di un fornitore.",
  "materials.vendors.none": "{vendor} non ha ancora articoli nel catalogo.",
  "materials.vendors.pick": "Fornitore",
  "materials.vendors.option": {
    one: "{name} ({count} articolo)",
    other: "{name} ({count} articoli)",
  },
  "materials.vendors.lastPriced": "Ultimo prezzo il {date}",
  "materials.vendors.search": "Cerca codice, nome o materiale",
  "materials.vendors.noMatch": "Nessun articolo corrisponde alla ricerca.",
  "materials.vendors.listedOn": "A listino dal {date}",
  "materials.vendors.agreed": "Concordato",
  "materials.vendors.tolerance": "Tolleranza {value}",
  "materials.vendors.history": "Storico",
  "materials.vendors.contract.title": "Contratto in vigore",
  "materials.vendors.contract.dates": "{name}, dal {from} al {to}",
  "materials.vendors.contract.datesOpen": "{name}, dal {from}",
  "materials.vendors.contract.net": "Netto {days} giorni",
  "materials.vendors.contract.freightIncluded": "Trasporto incluso",
  "materials.vendors.contract.freightCharged": "Trasporto addebitato",
  "materials.vendors.contract.leadTime": "Consegna in {days} giorni",
  "materials.vendors.contract.renews": "Si rinnova automaticamente; preavviso di {days} giorni",
  "materials.vendors.contract.noRenew": "Non si rinnova automaticamente",
  "materials.vendors.contract.termination": "Preavviso di {days} giorni per chiuderlo",
  "materials.vendors.contract.priceHold": "Prezzi bloccati fino al {date}",
  "materials.vendors.contract.maxIncrease": "Aumenti fino al {pct}% l'anno",
  "materials.vendors.contract.multiplier": "{name}: {value} volte la tariffa",
  "materials.vendors.contract.premium": "{name}: +{pct}%",
  "materials.vendors.contract.uplift": "{name}: +{pct}% in {states}",
  "materials.vendors.contract.multiplierCap": "Moltiplicatori insieme al massimo {value} volte",
  "materials.vendors.contract.minHours": "Almeno {hours} ore per intervento",
  "materials.vendors.contract.cap": "Non oltre {amount}",
  "materials.vendors.contract.expensesAtCost": "Spese al costo",
  "materials.vendors.contract.expensesMarkup": "Spese al costo più {pct}%",
  "materials.vendors.contract.expensesNotBillable": "Spese non fatturabili",
  "materials.vendors.contract.coversAll": "Copre tutto ciò che vende questo fornitore",
  "materials.vendors.contract.coversSome":
    "Copre gli articoli concordati; il resto è confrontato con i prezzi passati",
  "materials.vendors.holds": "{qty} × {unit}",
  "materials.vendors.preferred": "Preferito",
  "materials.vendors.discontinued": "Fuori produzione",
  "materials.vendors.active": "Attivo",
  "materials.vendors.col.sku": "Codice",
  "materials.vendors.col.theirName": "Il loro nome",
  "materials.vendors.col.pack": "Confezione",
  "materials.vendors.col.on": "Il",
  "materials.vendors.col.from": "Fonte",
  "materials.vendors.col.listPrice": "Prezzo di listino",
  "materials.vendors.col.status": "Stato",
  "materials.vendors.col.perUnit": "Per {unit}",
  "materials.vendors.source.invoice": "Fattura",
  "materials.vendors.source.quote": "Preventivo",
  "materials.vendors.source.qbo_bill": "Fattura QuickBooks",
  "materials.vendors.source.import": "Listino",
  "materials.vendors.source.person": "Il tuo team",
  "materials.item.back": "Tutti i materiali",
  "materials.item.loading": "Caricamento del materiale…",
  "materials.item.vendors": "Fornitori, per {unit}",
  "materials.item.vendorsNote":
    "Prima il fornitore preferito, poi il prezzo più basso per {unit}. Un prezzo che non possiamo convertire in {unit} non viene confrontato.",
  "materials.item.noVendors": "Nessun fornitore ti vende ancora questo materiale.",
  "materials.review.loading": "Caricamento delle righe…",
  "materials.review.line": "{qty} a {price}",
  "materials.review.now": "Abbinata a {item}",
  "materials.review.matched": "Abbinata",
  "materials.review.newItem": "Nuovo articolo",
  "materials.review.skipped": "Saltata",
  "materials.review.pick": "Articolo del catalogo per {line}",
  "materials.review.candidate": "{name} (sicuro al {sure})",
  "materials.review.match": "Abbina",
  "materials.review.skip": "Salta",
  "materials.review.allDecided": "Tutte le righe sono decise.",
  "materials.review.left": {
    one: "Riga da decidere: {left} di {count}.",
    other: "Righe da decidere: {left} di {count}.",
  },
  "materials.review.finish": "Concludi la revisione",
  // §1.164: Confirm matches (sales.review.*). Written with the code; a fluent speaker reviews it
  // before a client sees it, as the rest of this file.
  "sales.review.loading": "Caricamento delle righe…",
  "sales.review.unsure": {
    one: "{count} riga di cui non eravamo sicuri",
    other: "{count} righe di cui non eravamo sicuri",
  },
  "sales.review.noneFound": {
    one: "Nessuna corrispondenza ({count})",
    other: "Nessuna corrispondenza ({count})",
  },
  "sales.review.matched": {
    one: "Abbinate ({count})",
    other: "Abbinate ({count})",
  },
  "sales.review.approveHigh": {
    one: "Approva tutte quelle ad alta fiducia ({count})",
    other: "Approva tutte quelle ad alta fiducia ({count})",
  },
  "sales.review.allDecided": "Tutte le righe sono decise.",
  "sales.review.left": {
    one: "{left} riga su {count} aspetta lei.",
    other: "{left} righe su {count} aspettano lei.",
  },
  "sales.review.finish": "Concludi",
  "sales.review.noMatch": "Nessuna corrispondenza",
  "sales.review.confirmed": "Confermata",
  "sales.review.noneWord": "Nessuna corrispondenza",
  "sales.review.matchedWord": "Abbinata",
  "sales.review.row": "Riga {n}",
  "sales.review.confidence": "{word} ({sure})",
  "sales.review.confidence.high": "Alta",
  "sales.review.confidence.medium": "Media",
  "sales.review.confidence.low": "Bassa",
  "sales.review.found.email": "Stessa email",
  "sales.review.found.phone": "Stesso telefono",
  "sales.review.found.website": "Stesso sito web",
  "sales.review.found.duns": "Stesso numero D-U-N-S",
  "sales.review.found.address": "Stesso indirizzo",
  "sales.review.found.alias": "Un nome che ha confermato prima",
  "sales.review.found.name": "Nome simile",
  "sales.review.found.meaning": "Significato simile",
  "sales.review.found.model": "La scelta del modello",
  "sales.review.found.person": "La sua scelta",
  "sales.review.fieldColumn": "Campo",
  "sales.review.sheet": "Il suo foglio",
  "sales.review.suggested": "Suggerito",
  "sales.review.record": "Nel suo CRM",
  "sales.review.field.name": "Nome",
  "sales.review.field.company": "Azienda",
  "sales.review.field.email": "Email",
  "sales.review.field.phone": "Telefono",
  "sales.review.field.website": "Sito web",
  "sales.review.field.duns": "D-U-N-S",
  "sales.review.field.address": "Indirizzo",
  "sales.review.field.deal": "Trattativa",
  "sales.review.differs": "Diverso",
  "sales.review.noValues": "Questa riga non ha nessuno dei valori che confrontiamo.",
  "sales.review.approve": "Approva",
  "sales.review.pick": "Un altro record per la riga {n}",
  "sales.review.another": "Un altro candidato…",
  "sales.review.candidate": "{record} ({word}, {sure})",
  "sales.review.use": "Usa questo",
  "sales.review.lookUp": "Cerca",
  "sales.review.module": "Dove cercare",
  "sales.review.search": "Cerca in {module}",
  "sales.review.searchHint": "Nome, azienda, email, telefono o trattativa",
  "sales.review.nothingFound": "Nessun risultato per «{q}».",
  "sales.review.choose": "Scegli",
  // P-8: US texting registration (docs/plan.md §1.70)
  "settingsPage.texting": "SMS negli Stati Uniti",
  "texting.subtitle":
    "Gli operatori richiedono che la tua azienda sia registrata prima che inviamo SMS a numeri statunitensi per te. Descrivila una volta. La inviamo a Twilio e ti teniamo aggiornato.",
  "texting.adminOnly":
    "Il tuo amministratore fornisce i dati dell'azienda per gli SMS negli Stati Uniti.",
  "texting.notAvailable":
    "Gli SMS non sono ancora configurati per te. Chiedicelo e li configuriamo.",
  "texting.status": "A che punto è",
  "texting.stage.draft": "In attesa dei tuoi dati",
  "texting.stage.submitted": "Presso Twilio",
  "texting.stage.campaign": "In revisione dagli operatori",
  "texting.stage.ready": "Gli SMS sono pronti",
  "texting.stage.needs_changes": "Twilio chiede modifiche",
  "texting.stage.suspended": "In sospeso",
  "texting.stageHelp.draft": "Compila il modulo qui sotto. Lo controlliamo e lo inviamo a Twilio.",
  "texting.stageHelp.submitted":
    "Twilio sta verificando la tua azienda. Di solito servono alcuni giorni.",
  "texting.stageHelp.campaign":
    "La tua azienda è approvata. Gli operatori stanno esaminando come invii gli SMS. Serve fino a una settimana.",
  "texting.stageHelp.ready":
    "I tuoi agenti possono inviare SMS a numeri statunitensi dal tuo numero.",
  "texting.stageHelp.needs_changes":
    "Modifica qui sotto ciò che Twilio ha chiesto e salva. Lo inviamo di nuovo.",
  "texting.stageHelp.suspended":
    "Stiamo lavorando con il supporto di Twilio. Fino ad allora gli SMS verso numeri statunitensi non possono partire.",
  "texting.needs": "Cosa ha chiesto Twilio",
  "texting.locked": "I tuoi dati ora sono presso Twilio. Puoi modificarli se Twilio lo chiede.",
  "texting.business": "La tua azienda",
  "texting.legalName": "Ragione sociale",
  "texting.legalNameHelp": "Esattamente come sulla lettera dell'EIN (CP 575 o 147C).",
  "texting.businessType": "Forma giuridica",
  "texting.industry": "Settore",
  "texting.companyType": "Natura",
  "texting.companyType.private": "Azienda privata",
  "texting.companyType.non-profit": "Senza scopo di lucro",
  "texting.companyType.government": "Ente pubblico",
  "texting.website": "Sito web",
  "texting.websiteHelp": "Deve aprirsi senza login e corrispondere al nome della tua azienda.",
  "texting.ein": "EIN",
  "texting.einHelp": "Lo conserviamo cifrato e non lo mostriamo più.",
  "texting.einSet": "Salvato ({hint}). Inseriscilo di nuovo solo per sostituirlo.",
  "texting.address": "Indirizzo",
  "texting.street": "Via",
  "texting.streetSecondary": "Ufficio o interno",
  "texting.city": "Città",
  "texting.region": "Stato",
  "texting.postalCode": "CAP (ZIP)",
  "texting.rep": "Chi può parlare per l'azienda",
  "texting.firstName": "Nome",
  "texting.lastName": "Cognome",
  "texting.title": "Qualifica",
  "texting.position": "Ruolo",
  "texting.phone": "Telefono",
  "texting.phoneHelp": "Con il prefisso internazionale, ad es. +15125550199.",
  "texting.email": "Email",
  "texting.texts": "I tuoi SMS",
  "texting.volume": "SMS al giorno",
  "texting.volume.low": "Meno di 6.000",
  "texting.volume.standard": "6.000 o più",
  "texting.uses": "A chi scrivi",
  "texting.uses.team": "Il tuo team",
  "texting.uses.vendors": "I tuoi fornitori",
  "texting.uses.customer_care": "I tuoi clienti, sui loro ordini",
  "texting.noMarketing": "Registriamo solo gli SMS della tua azienda, mai marketing.",
  "texting.optIn": "Come le persone accettano i tuoi SMS",
  "texting.optInHelp":
    "Con parole tue: dove danno il loro numero e cosa accettano. Almeno 40 caratteri.",
  "texting.optInRelationship": "Parti dal testo della tua pagina di iscrizione",
  "texting.optInRelationshipHelp":
    "Descrive il tuo link di iscrizione e gli inviti via email, che gli operatori possono aprire e verificare. Modificalo se fai altro.",
  "texting.privacy": "Link all'informativa sulla privacy",
  "texting.terms": "Link ai termini",
  "texting.hasLinks": "I nostri SMS contengono link",
  "texting.hasPhones": "I nostri SMS contengono numeri di telefono",
  "texting.fees":
    "Twilio addebita una tariffa di registrazione una tantum e una tariffa mensile. Vengono fatturate in crediti.",
  "texting.save": "Salva i dati",
  "texting.saved": "Salvato. Controlliamo i tuoi dati e li inviamo a Twilio.",
  "texting.problem": "Controlla i campi segnalati sopra.",
  // P-9: purchase requests, the line review and the vendor choice (docs/plan.md §1.71). A fluent speaker's review is still needed.
  "materials.requests.title": "Richieste di acquisto",
  "materials.requests.description":
    "Ciò che il tuo team ha chiesto di acquistare, i preventivi e gli ordini.",
  "materials.requests.empty": "Ancora nessuna richiesta di acquisto.",
  "materials.requests.asked": "Chiesta il {date}",
  "materials.requests.neededBy": "Entro il {date}",
  "materials.requests.order": "Ordine {ref}",
  "materials.requests.items": {
    one: "{count} articolo",
    other: "{count} articoli",
  },
  "materials.requests.quotes": {
    one: "{received} di {count} preventivo arrivato",
    other: "{received} di {count} preventivi arrivati",
  },
  "materials.requests.status.open": "Aperta",
  "materials.requests.status.quoting": "Preventivi richiesti",
  "materials.requests.status.quoted": "Preventivi arrivati",
  "materials.requests.status.ordered": "Ordinata",
  "materials.requests.status.cancelled": "Annullata",
  "materials.requests.status.closed": "Chiusa",
  "materials.request.back": "Tutte le richieste",
  "materials.request.loading": "Caricamento della richiesta…",
  "materials.request.lines": "Cosa è stato chiesto",
  "materials.request.quotes": "Preventivi",
  "materials.request.compare": "Confronto",
  "materials.request.documents": "Documenti",
  "materials.request.orders": "Ordini",
  "materials.request.howMany": "Quanti?",
  "materials.request.unmatched": "Non ancora abbinato",
  "materials.request.deliver": "Consegna a {place}",
  "materials.request.pickup": "Ritiro",
  "materials.request.quote.draft": "Non inviata",
  "materials.request.quote.sent": "In attesa di risposta",
  "materials.request.quote.received": "Preventivo arrivato",
  "materials.request.quote.declined": "Rifiutata",
  "materials.request.quote.expired": "Nessuna risposta",
  "materials.request.col.item": "Articolo",
  "materials.request.col.qty": "Qtà",
  "materials.request.col.total": "Totale",
  "materials.request.notQuoted": "Non quotato",
  "materials.request.unavailable": "Non disponibile",
  "materials.request.suggested": "Suggeriamo {vendor}: {total}",
  "materials.request.suggestedSplit": "Suggeriamo di dividere l'ordine",
  "materials.request.chosen": "Hai scelto {vendor}",
  "materials.request.chosenSplit": "Hai scelto di dividere",
  "materials.request.doc.purchase_order": "Ordine d'acquisto",
  "materials.request.doc.rfq": "Richiesta di preventivo",
  "materials.request.doc.other": "Documento",
  "materials.request.lead": {
    one: "{count} giorno",
    other: "{count} giorni",
  },
  "materials.lineReview.loading": "Caricamento delle righe…",
  "materials.lineReview.pick": "Articolo del catalogo per {line}",
  "materials.lineReview.qty": "Quanti di {line}",
  "materials.lineReview.choose": "Scegli un articolo",
  "materials.lineReview.save": "Salva riga",
  "materials.lineReview.settled": "Sistemata",
  "materials.lineReview.allSettled": "Ogni riga ha il suo articolo e la quantità.",
  "materials.lineReview.left": {
    one: "Manca {left} riga su {count}.",
    other: "Mancano {left} righe su {count}.",
  },
  "materials.lineReview.finish": "Fatto",
  "materials.choice.loading": "Caricamento dei preventivi…",
  "materials.choice.none": "Non è ancora arrivato nessun preventivo.",
  "materials.choice.pick": "Scegli {vendor}",
  "materials.choice.pickSplit": "Scegli la divisione",
  "materials.choice.picked": "Scelto",
  "materials.choice.suggested": "Suggerito",
  "materials.choice.incomplete": "Non quota tutte le righe",
  "materials.choice.late": "Più tardi del necessario",
  "materials.choice.finish": "Fatto",

  // ── Marketing area (M50, plan §1.78): the whole block is for the fluent review ──
  "marketing.downloadCsv": "Scarica CSV",
  "marketing.site": "Sito",
  "marketing.noSite": "Non misuriamo ancora nessun sito",
  "marketing.noSiteLine":
    "Aggiungiamo il tuo sito e ti mandiamo un frammento di codice per le sue pagine. I dati compaiono qui il giorno dopo.",
  "marketing.smallSample": "Campione piccolo",
  "marketing.privacy":
    "Contato senza cookie. Non conserviamo indirizzi IP né nulla che identifichi un visitatore.",
  "marketing.period": "Periodo",
  "marketing.period.7": "Ultimi 7 giorni",
  "marketing.period.28": "Ultimi 28 giorni",
  "marketing.period.90": "Ultimi 90 giorni",
  "marketing.rangeLine": {
    one: "{period}, rispetto al giorno prima.",
    other: "{period}, rispetto ai {count} giorni prima.",
  },
  "marketing.notCounted": {
    one: "{count} giorno non è ancora contato.",
    other: "{count} giorni non sono ancora contati.",
  },
  "marketing.change.up": "{by} in più rispetto ai giorni prima",
  "marketing.change.down": "{by} in meno rispetto ai giorni prima",
  "marketing.change.same": "Come i giorni prima",
  "marketing.seconds": "{n} s",
  "marketing.minutes": "{n} min",
  "marketing.minutesSeconds": "{m} min {s} s",
  "marketing.band.under": "Meno di {to}",
  "marketing.band.over": "{from} o più",
  "marketing.band.between": "Da {from} a {to}",
  "marketing.source.direct": "Diretto",
  "marketing.source.search": "Ricerca",
  "marketing.source.social": "Social",
  "marketing.source.referral": "Un altro sito",
  "marketing.source.campaign": "Campagna",
  "marketing.source.internal": "Il tuo sito",
  "marketing.col.page": "Pagina",
  "marketing.col.views": "Visualizzazioni",
  "marketing.col.goals": "Obiettivi",
  "marketing.col.source": "Provenienza",
  "marketing.col.visits": "Visite",
  "marketing.col.query": "Ricerca",
  "marketing.col.impressions": "Mostrato",
  "marketing.col.clicks": "Clic",
  "marketing.col.position": "Posizione",
  "marketing.website.title": "Sito web",
  "marketing.website.description":
    "Le visite al tuo sito, le pagine lette e da dove sono arrivati i visitatori.",
  "marketing.website.subtitle": "Visite, obiettivi e pagine del tuo sito, per giorno concluso.",
  "marketing.website.visits": "Visite",
  "marketing.website.pagesRead": { one: "{count} pagina letta", other: "{count} pagine lette" },
  "marketing.website.goals": "Hanno raggiunto un obiettivo",
  "marketing.website.goalShare": "{rate} delle visite",
  "marketing.website.bounce": "Usciti subito",
  "marketing.website.bounceNote": {
    one: "{count} visita ha letto una pagina ed è uscita",
    other: "{count} visite hanno letto una pagina e sono uscite",
  },
  "marketing.website.engaged": "Tempo di attenzione mediano",
  "marketing.website.perVisit": "Per visita",
  "marketing.website.byDay": "Visite per giorno",
  "marketing.website.byDayLabel": "Visite per giorno, {period}",
  "marketing.website.noVisits": "Nessuna visita in questi giorni",
  "marketing.website.noVisitsLine":
    "Quando il frammento è sulle pagine del tuo sito, le visite compaiono qui il giorno dopo.",
  "marketing.website.pages": "Pagine principali",
  "marketing.website.noPages": "Ancora nessuna pagina letta.",
  "marketing.website.sources": "Da dove sono arrivate le visite",
  "marketing.website.noSources": "Ancora nessuna visita.",
  "marketing.website.filtered": {
    one: "{count} richiesta di un bot o di uno script non è stata contata.",
    other: "{count} richieste di bot e script non sono state contate.",
  },
  "marketing.search.title": "Ricerca",
  "marketing.search.description": "Come compare il tuo sito nelle ricerche di Google e Bing.",
  "marketing.search.subtitle": "Il tuo sito su Google e Bing: volte mostrato, clic e posizioni.",
  "marketing.search.provider": "Motore di ricerca",
  "marketing.search.provider.all": "Google e Bing",
  "marketing.search.provider.google": "Google",
  "marketing.search.provider.bing": "Bing",
  "marketing.search.none": "Ancora nessun dato di ricerca",
  "marketing.search.noneLine":
    "Quando Search Console o Bing è collegato, i dati compaiono qui il giorno dopo.",
  "marketing.search.rangeLine": "{period}. I dati arrivano al {day}.",
  "marketing.search.capped": "Il periodo finisce dove finiscono i dati.",
  "marketing.search.impressions": "Mostrato nelle ricerche",
  "marketing.search.clicks": "Clic",
  "marketing.search.ctr": "Percentuale di clic",
  "marketing.search.position": "Posizione media",
  "marketing.search.positionNote": "1 è la cima della prima pagina",
  "marketing.search.queries": "Ricerche principali",
  "marketing.search.noQueries": "Nessuna ricerca in questi giorni.",
  "marketing.search.private":
    "Google tiene private alcune ricerche, quindi le ricerche non sommano i totali.",
  "marketing.search.pages": "Pagine principali",
  "marketing.search.close": "Vicino alla prima pagina",
  "marketing.search.closeLine": "Posizioni da 8 a 20",
  "marketing.search.closeNone": "Nessuna ricerca è subito dopo la prima pagina.",
  "marketing.weekly.title": "Report settimanale",
  "marketing.weekly.description":
    "Il report di ogni settimana sul tuo sito e sulle ricerche, con tre azioni suggerite.",
  "marketing.weekly.subtitle":
    "Cosa è cambiato sul tuo sito e nelle ricerche, settimana per settimana.",
  "marketing.weekly.none": "Ancora nessun report settimanale",
  "marketing.weekly.noneLine":
    "Ogni lunedì scriviamo un report sulla settimana prima. Il primo arriva dopo una settimana di dati.",
  "marketing.weekly.week": "Settimana del {period}",
  "marketing.weekly.sources": {
    one: "Ogni numero del report viene da {count} record dei tuoi dati.",
    other: "Ogni numero del report viene da {count} record dei tuoi dati.",
  },
  "marketing.weekly.changes": "Cosa è cambiato",
  "marketing.weekly.causes": "Perché, probabilmente",
  "marketing.weekly.unknown": "Cosa non possiamo sapere",
  "marketing.weekly.actions": "Azioni suggerite",
  "marketing.weekly.actionsLine": "Il tuo referente Mezonas le vede con te",
  "marketing.weekly.noActions": "Nessuna azione questa settimana.",
  "marketing.weekly.action.open": "Da fare",
  "marketing.weekly.action.done": "Fatta",
  "marketing.weekly.action.not_now": "Non ora",
  "marketing.weekly.past": "Report",
  "marketing.weekly.new": "Nuovo",
  // B-6 (docs/plan.md §1.79): the Bookkeeping area's portal words. Fluent review: the whole block.
  "bookkeeping.transactions.title": "Movimenti bancari",
  "bookkeeping.transactions.description":
    "I movimenti della tua banca e delle tue carte, e dove ognuno è stato registrato in QuickBooks.",
  "bookkeeping.transactions.empty":
    "Ancora nessun movimento. Compaiono qui quando la tua banca è collegata.",
  "bookkeeping.transactions.date": "Data",
  "bookkeeping.transactions.account": "Conto",
  "bookkeeping.transactions.payee": "Pagato a o da",
  "bookkeeping.transactions.amount": "Importo",
  "bookkeeping.transactions.status": "Stato",
  "bookkeeping.transactions.bookedTo": "Registrato in",
  "bookkeeping.transactions.booked": "{count} registrati",
  "bookkeeping.transactions.waiting": "{count} in attesa di te",
  "bookkeeping.status.pending": "In sospeso in banca",
  "bookkeeping.status.new": "Nuovo",
  "bookkeeping.status.matched": "Già in QuickBooks",
  "bookkeeping.status.proposed": "Proposto",
  "bookkeeping.status.needs_review": "In attesa di te",
  "bookkeeping.status.approved": "Approvato",
  "bookkeeping.status.posted": "Registrato",
  "bookkeeping.status.excluded": "Escluso",
  "bookkeeping.status.removed": "Rimosso dalla banca",
  "bookkeeping.status.skipped": "Non registrato",
  "bookkeeping.review.loading": "Caricamento dei movimenti…",
  "bookkeeping.review.suggested": "Suggeriamo {account}",
  "bookkeeping.review.noSuggestion": "Ancora nessun suggerimento",
  "bookkeeping.review.openBill":
    "È il pagamento di una fattura fornitore aperta: {what}? Se sì, registralo su quella fattura in QuickBooks, poi escludilo qui.",
  "bookkeeping.review.openInvoice":
    "È l'incasso di una fattura aperta: {what}? Se sì, registralo su quella fattura in QuickBooks, poi escludilo qui.",
  "bookkeeping.review.openBillPaid":
    "QuickBooks mostra questa fattura fornitore come pagata: {what}. Se questo è quel pagamento, escludilo qui.",
  "bookkeeping.review.openInvoicePaid":
    "QuickBooks mostra questa fattura come incassata: {what}. Se questo è quell'incasso, escludilo qui.",
  "bookkeeping.review.pairHeld":
    "Movimento {what}: può essere l'altro lato di un giroconto non registrato o escluso. Decidi i due insieme.",
  "bookkeeping.review.resent":
    "La banca lo ha inviato di nuovo dopo aver rimosso una copia precedente. Decidi qui: nulla viene registrato finché non lo fai.",
  "bookkeeping.review.approve": "Approva",
  "bookkeeping.review.account": "Conto per {payee}",
  "bookkeeping.review.why": "Perché, in poche parole (facoltativo)",
  "bookkeeping.review.rule": "Registra sempre così questo beneficiario",
  "bookkeeping.review.book": "Registra",
  "bookkeeping.review.exclude": "Escludi",
  "bookkeeping.review.done": "Fatto",
  "bookkeeping.review.left": "Ne restano {left} su {count}",
  "bookkeeping.review.allDone": "Tutto deciso",
  "bookkeeping.questions.loading": "Caricamento dei conti…",
  "bookkeeping.questions.ask": "Per cosa usi {account}?",
  "bookkeeping.questions.examples": "Già registrato qui: {payees}",
  "bookkeeping.questions.answered": "Risposta data",
  "bookkeeping.questions.save": "Salva",
  "bookkeeping.questions.done": "Fatto",
  // R-1 (docs/plan.md §1.80): reconciliation.
  "bookkeeping.recon.loading": "Caricamento della riconciliazione…",
  "bookkeeping.recon.difference": "Differenza",
  "bookkeeping.recon.unexplainedBy": "{amount} non spiegato",
  "bookkeeping.recon.startGap":
    "I saldi iniziali differiscono di {amount} e nulla di quanto riportato dall'ultima approvazione lo spiega. Aggiungi ciò che era in sospeso all'inizio del periodo, come un assegno emesso prima e incassato durante il periodo.",
  "bookkeeping.recon.asOf": "Al {day}",
  "bookkeeping.recon.outcome.balanced": "In pari",
  "bookkeeping.recon.outcome.explained": "Spiegata",
  "bookkeeping.recon.outcome.unexplained": "Non spiegata",
  "bookkeeping.recon.status.open": "Aperta",
  "bookkeeping.recon.status.signed_off": "Approvata",
  "bookkeeping.recon.status.superseded": "Sostituita",
  "bookkeeping.recon.suggestions": "I nostri suggerimenti",
  "bookkeeping.recon.accept": "Accetta",
  "bookkeeping.recon.reject": "Rifiuta",
  "bookkeeping.recon.left": "Da spiegare",
  "bookkeeping.recon.nothingLeft": "Tutto corrisponde.",
  "bookkeeping.recon.pick": "Scegli {item}",
  "bookkeeping.recon.carried": "Dalla volta scorsa",
  "bookkeeping.recon.labelFor": "Etichetta per {item}",
  "bookkeeping.recon.label.none": "Nessuna etichetta",
  "bookkeeping.recon.label.timing": "In transito",
  "bookkeeping.recon.label.missing": "Solo da un lato",
  "bookkeeping.recon.label.amount_differs": "Importo diverso",
  "bookkeeping.recon.label.duplicate": "Duplicato",
  "bookkeeping.recon.matchPicked": "Abbina gli elementi scelti",
  "bookkeeping.recon.matched": "Abbinati ({count})",
  "bookkeeping.recon.method.exact": "Stesso riferimento",
  "bookkeeping.recon.method.amount_date": "Stesso importo e data",
  "bookkeeping.recon.method.group": "Somma uguale",
  "bookkeeping.recon.method.model": "Il nostro suggerimento",
  "bookkeeping.recon.method.person": "Abbinato da te",
  "bookkeeping.recon.method.counterparty": "Stessa controparte e importo",
  "bookkeeping.recon.method.partial": "Pagamento parziale",
  "bookkeeping.recon.method.similar": "Nomi simili",
  "bookkeeping.recon.unmatch": "Annulla",
  "bookkeeping.recon.add": "Aggiungi ciò che manca da un lato",
  "bookkeeping.recon.addSide": "Lato",
  "bookkeeping.recon.addDate": "Data",
  "bookkeeping.recon.addAmount": "Importo",
  "bookkeeping.recon.addWhat": "Di cosa si tratta",
  "bookkeeping.recon.addButton": "Aggiungi",
  "bookkeeping.recon.note": "Nota (facoltativa)",
  "bookkeeping.recon.cantSign":
    "Prima spiega {amount}: abbina gli elementi o aggiungi ciò che manca.",
  "bookkeeping.recon.signOff": "Approva",
  "bookkeeping.recons.title": "Riconciliazioni",
  "bookkeeping.recons.description":
    "Ogni conto bancario e carta confrontato con QuickBooks, mese per mese.",
  "bookkeeping.recons.waiting": "{count} ti aspettano",
  "bookkeeping.recons.empty": "Ancora nessuna riconciliazione. La prima si fa a fine mese.",
  "bookkeeping.recons.asOf": "Al",
  "bookkeeping.recons.compared": "Confronto",
  "bookkeeping.recons.unexplained": "Non spiegato",
  "bookkeeping.recons.result": "Risultato",
  "bookkeeping.recons.status": "Stato",

  // ── R8: orari di apertura, orari delle persone, canali, collegamenti per tipo ──
  "hours.title": "Orari e assenze",
  "hours.week": "La tua settimana",
  "hours.closed": "Chiuso",
  "hours.dayRange": "da {from} a {to}",
  "hours.stretch": "{from}–{to}",
  "hours.to": "–",
  "hours.opensOn": "{day}: apre alle",
  "hours.closesOn": "{day}: chiude alle",
  "hours.addStretch": "Aggiungi una fascia",
  "hours.removeStretch": "Rimuovi",
  "hours.zone": "Fuso orario: {zone}",
  "hours.usHolidays": "Chiuso nei giorni festivi federali degli Stati Uniti",
  "hours.usHolidaysHelp": "Capodanno, il Ringraziamento, Natale e gli altri.",
  "hours.usHolidaysOn": "Chiuso nei giorni festivi federali degli Stati Uniti.",
  "hours.usHolidaysOff": "Aperto nei giorni festivi federali degli Stati Uniti.",
  "hours.closedDates": "Giorni di chiusura",
  "hours.closedDatesHelp":
    "I giorni in cui sei chiuso oltre alla settimana qui sopra, come una chiusura dell'ufficio.",
  "hours.closedDatesNone": "Nessun giorno di chiusura.",
  "hours.date": "Data",
  "hours.addDate": "Aggiungi la data",
  "hours.removeDate": "Rimuovi {date}",
  "hours.default": "Predefinito",
  "hours.useDefault": "Usa il predefinito: dal lunedì al venerdì, dalle 8 alle 18",
  "hours.saving": "Salvataggio…",
  "hours.change": "Cambia orari",
  "hours.away": "Assenze",
  "hours.awayNone": "Nessuna assenza.",
  "hours.awayRange": "Dal {from} al {to}",
  "hours.awayUntil": "Assente fino al {date}",
  "hours.awayFrom": "Assente dal",
  "hours.awayTo": "Fino al (facoltativo)",
  "hours.awayAdd": "Aggiungi un'assenza",
  "hours.awayHelp":
    "Durante un'assenza, approvazioni e domande saltano la persona e passano alla successiva.",
  "hours.person.usesBusiness": "Orari dell'azienda",
  "hours.person.businessHelp": "Lavora quando l'azienda è aperta.",
  "hours.person.own": "Orari propri",
  "hours.person.ownHelp": "Scegli i giorni e gli orari qui sotto.",
  "hours.person.businessShort": "Orari dell'azienda",
  "hours.person.ownShort": "Orari propri",
  "hours.problem.order": "{day}: ogni orario di chiusura deve venire dopo quello di apertura.",
  "hours.problem.overlap": "{day}: le fasce si sovrappongono.",
  "hours.problem.away": "La data di fine è prima di quella di inizio.",
  "hours.problem.none":
    "Indica l'orario di almeno un giorno: una settimana senza orari di apertura non può essere salvata.",
  "hours.contactUnlisted":
    "Gli orari di questo contatto non possono essere mostrati qui, quindi non si possono modificare da questa pagina.",
  "businessHours.subtitle":
    "Quando la tua azienda è aperta. Una scadenza in orario lavorativo scorre solo mentre la persona interpellata lavora.",
  "businessHours.zoneNote":
    "Il tuo fuso orario si imposta con i dati della tua azienda. Per cambiarlo,",
  "businessHours.zoneLink": "chiedicelo.",
  "businessHours.zonePrompt": "Per favore, cambiate il fuso orario della mia azienda in: ",
  "businessHours.readOnly": "Solo il tuo amministratore può cambiarli.",
  "settingsPage.hours": "Orari di apertura",
  "settingsPage.channels": "Canali",
  "channels.subtitle": "Il numero e l'indirizzo email da cui i tuoi agenti scrivono e rispondono.",
  "channels.account": "Il tuo account",
  "channels.accountHelp": "Tutti gli agenti usano questi, a meno che non abbiano i propri.",
  "channels.accountNone":
    "Il tuo account non ha ancora un numero né un indirizzo email. Li configuriamo noi.",
  "channels.handle": "Identificativo e-mail",
  "channels.handleHelp":
    "La parte dei vostri indirizzi dopo il nome. Lo cambiamo noi; i vecchi identificativi continuano a funzionare.",
  "channels.agents": "I tuoi agenti",
  "channels.agentsNone": "Ancora nessun agente.",
  "channels.notSetUp": "Non ancora configurato",
  "channels.own": "Proprio",
  "channels.fromAccount": "Del tuo account",
  "channels.agentUsesAccount": "Usa il numero e l'indirizzo email del tuo account.",
  "channels.change": "Numeri e indirizzi li configuriamo noi. Per cambiarne uno,",
  "channels.changeLink": "chiedicelo.",
  "channels.changePrompt":
    "Per favore, cambiate il numero o l'indirizzo email che usano i miei agenti: ",
  "teamPage.hours": "Orari",
  "teamPage.yourHours": "I tuoi orari",
  "teamPage.yourHoursHelp":
    "Quando lavori e i giorni in cui sei assente. Approvazioni e domande aspettano i tuoi orari e ti saltano mentre sei assente.",
  "accounts.group.money": "Contabilità e denaro",
  "accounts.group.email": "Email",
  "accounts.group.messages": "Messaggi e chiamate",
  "accounts.group.files": "File e fogli di calcolo",
  "accounts.group.sales": "Clienti e vendite",
  "accounts.group.web": "Siti web e ricerca",
  "accounts.group.other": "Altri strumenti",
  // docs/plan.md §1.98: signing up for texts. REVIEW: needs a fluent speaker (§1.18).
  "peoplePage.textInvite": "Invitali a ricevere SMS",
  "peoplePage.textInviteHint":
    "Inviamo a ciascuno un invito via email a tuo nome. Gli SMS iniziano solo se si iscrivono. Al massimo un promemoria.",
  "peoplePage.textInviteSend": "Invia inviti",
  "peoplePage.textInviteDone": "Inviati a {count}.",
  "peoplePage.textInviteSkipped":
    "{count} esclusi: senza email, già iscritti, hanno rifiutato o chiesti di recente.",
  "peoplePage.signupLink": "Link di iscrizione agli SMS",
  "peoplePage.signupLinkHint":
    "Condividilo con il tuo team. Ognuno si iscrive con il proprio numero.",
  "peoplePage.signupLinkShow": "Mostra il link",
  "peoplePage.signupLinkCopy": "Copia",
  "peoplePage.signupLinkCopied": "Copiato",
  "peoplePage.signupLinkReplace": "Crea un nuovo link",
  "peoplePage.signupLinkReplaceConfirm": "Crealo: quello vecchio smette di funzionare",
  "peoplePage.signupLinkReplaceHint":
    "Con il vecchio link nessuno potrà più iscriversi. Chi è già iscritto resta iscritto.",
  // §1.100: the sign-in's second step.
  "error.wrong_code": "Il codice non è corretto o è scaduto.",
  "error.too_many_attempts": "Troppi tentativi. Attenda 15 minuti e riprovi.",
  "error.code_service_failed": "Non siamo riusciti a inviare o verificare il codice. Riprovi.",
  "error.second_factor_unavailable":
    "Al momento i codici non possono essere verificati. Riprovi tra qualche minuto.",
  "error.not_pending": "Questo accesso non attende più un codice. Acceda di nuovo.",
  "error.already_set_up": "Ha già un metodo. Lo usi per accedere.",
  "error.method_not_allowed": "Il personale Mezonas usa un'app di autenticazione.",
  "secondStep.eyebrow": "Accedi",
  "secondStep.title": "Ancora un passaggio",
  "secondStep.intro": "Inserisca il codice ricevuto sul telefono per completare l'accesso.",
  "secondStep.setupTitle": "Configuri il secondo passaggio",
  "secondStep.setupIntro":
    "A ogni accesso, dopo la password, chiediamo un codice dal suo telefono. Scelga come riceverlo.",
  "secondStep.operatorOnly": "Il personale Mezonas usa un'app di autenticazione.",
  "secondStep.method.totp": "App di autenticazione",
  "secondStep.method.totpHint":
    "Google Authenticator, Microsoft Authenticator, 1Password o simili.",
  "secondStep.method.sms": "SMS",
  "secondStep.method.smsHint": "Le inviamo un codice via SMS.",
  "secondStep.method.whatsapp": "WhatsApp",
  "secondStep.method.whatsappHint": "Le inviamo un codice su WhatsApp.",
  "secondStep.continue": "Continua",
  "secondStep.totp.title": "Aggiunga Mezonas alla sua app di autenticazione",
  "secondStep.totp.step1":
    "Scansioni questo codice con la sua app di autenticazione, oppure aggiunga un account e inserisca la chiave qui sotto. Su questo telefono può aprire l'app direttamente.",
  "secondStep.totp.qr": "Codice QR per aggiungere Mezonas alla sua app di autenticazione",
  "secondStep.totp.openApp": "Apri nella mia app di autenticazione",
  "secondStep.totp.key": "Chiave di configurazione",
  "secondStep.totp.step2": "Poi inserisca il codice a 6 cifre mostrato dall'app.",
  "secondStep.phone.country": "Paese",
  "secondStep.phone.number": "Numero di cellulare",
  "secondStep.phone.hint": "Inviamo ora un codice a questo numero.",
  "secondStep.phone.invalid": "Inserisca un numero di cellulare, solo cifre.",
  "secondStep.phone.send": "Invia codice",
  "secondStep.code.label": "Codice",
  "secondStep.code.hintApp": "Il codice a 6 cifre nella sua app di autenticazione.",
  "secondStep.code.hintSent": "Il codice inviato al {phone}.",
  "secondStep.code.invalid": "Inserisca il codice: da 6 a 8 cifre.",
  "secondStep.verify": "Verifica",
  "secondStep.remember": "Ricorda questo browser per 30 giorni",
  "secondStep.resend": "Invia un nuovo codice",
  "secondStep.sent": "Abbiamo inviato un nuovo codice al {phone}.",
  "secondStep.otherMethod": "Usa un altro metodo",
  "secondStep.useRecovery": "Usa invece un codice di recupero",
  "secondStep.recovery.title": "Usa un codice di recupero",
  "secondStep.recovery.label": "Codice di recupero",
  "secondStep.recovery.hint":
    "Uno dei codici salvati durante la configurazione, ad esempio ABCD-2345. Ognuno vale una volta.",
  "secondStep.recovery.use": "Accedi con questo codice",
  "secondStep.recovery.back": "Torna al codice",
  "secondStep.recovery.savedTitle": "Salvi i codici di recupero",
  "secondStep.recovery.savedIntro":
    "Se perde il telefono, ogni codice completa un accesso. Li mostriamo solo ora. Li conservi in un posto sicuro, come un gestore di password.",
  "secondStep.recovery.download": "Scarica come file",
  "secondStep.recovery.confirm": "Li ho salvati: continua",
  "secondStep.recoveryLow": {
    one: "Accesso eseguito. Le resta {count} codice di recupero.",
    other: "Accesso eseguito. Le restano {count} codici di recupero.",
  },
  "secondStep.lost":
    "Ha perso telefono e codici di recupero? Chieda al suo amministratore o al suo referente Mezonas di reimpostare l'accesso.",
  "secondStep.signOut": "Esci",
  "setupLink.title": "Configuri l'accesso",
  "setupLink.intro":
    "Aggiunga un modo per ricevere i codici per {email}. Può aggiungerli entrambi.",
  "setupLink.setUp": "Configura",
  "setupLink.done": "Fatto",
  "setupLink.back": "Indietro",
  "setupLink.backToSignIn": "Torna all'accesso",
  "secondStep.emailLink.title": "Configuri l'accesso via email",
  "secondStep.emailLink.intro":
    "Per proteggere il suo account, le inviamo via email un link per aggiungere il suo numero di telefono o un'app di autenticazione.",
  "secondStep.emailLink.send": "Inviami il link",
  "secondStep.emailLink.sent":
    "Abbiamo inviato un link a {email}. Lo apra, aggiunga il telefono o un'app di autenticazione e torni qui.",
  "secondStep.emailLink.check": "L'ho configurato",
  "secondStep.emailLink.notYet": "Non è ancora configurato nulla. Apra prima il link nell'email.",
  "secondStep.emailLink.again": "Invia di nuovo il link",
  "error.setup_by_email": "Configuri l'accesso dal link che le inviamo via email.",
  "error.link_expired": "Questo link è scaduto. Acceda di nuovo per riceverne uno nuovo.",
  "error.email_unavailable": "Ora non possiamo inviare email. Si rivolga al suo referente Mezonas.",
  "error.email_failed": "Non siamo riusciti a inviare l'email. Riprovi.",
  "secondStep.phoneApprove.title": "Approvi sul telefono",
  "secondStep.phoneApprove.intro": "Apra Mezonas sul telefono e tocchi questo numero.",
  "secondStep.phoneApprove.number": "Il numero da toccare sul telefono",
  "secondStep.phoneApprove.waiting": "In attesa del telefono.",
  "secondStep.phoneApprove.denied":
    "Questo accesso è stato rifiutato sul telefono. Se non è stato lei, cambi la password.",
  "secondStep.phoneApprove.expired": "Il telefono non ha risposto in tempo.",
  "secondStep.phoneApprove.again": "Chiedere di nuovo al telefono",
  "secondStep.phoneApprove.useCode": "Usare un codice",
  "secondStep.phoneApprove.instead": "Approvare sul telefono",
  "error.no_phone": "Nessun telefono può approvare questo accesso. Usi un codice.",
  // §1.120: approving a Claude connection (the MCP server) from the browser.
  "connectClaude.title": "Collega Claude",
  "connectClaude.subtitle": "Claude può usare Mezonas a Suo nome dopo che Lei lo approva qui.",
  "connectClaude.card": "Connessione di Claude",
  "connectClaude.status.waiting": "In attesa di Lei",
  "connectClaude.status.approved": "Approvata",
  "connectClaude.status.expired": "Scaduta",
  "connectClaude.waiting":
    "Claude chiede di usare Mezonas a Suo nome. La prima richiesta è delle {time}. La approvi solo se ha appena collegato Claude Lei stesso.",
  "connectClaude.lasts":
    "Questo link funziona fino alle {time}. Una volta approvata, dura finché non termina quell'accesso a Claude, al massimo 12 ore.",
  "connectClaude.requested":
    "Claude Le ha dato questo link alle {time}. Se non l'ha chiesto a Claude poco fa, non lo approvi.",
  "connectClaude.client": "Chi lo chiede: {client}.",
  "connectClaude.place":
    "La richiesta è arrivata da {place}. Claude sul web chiede dai server di Anthropic, quindi questo è il loro luogo, non il Suo.",
  "connectClaude.confirm": "Il codice che Claude Le ha mostrato",
  "connectClaude.confirmHint":
    "Claude mostra un codice di 6 cifre con questo link. Scriva quello che mostra il Suo Claude, mai uno che Le manda qualcun altro.",
  "connectClaude.approve": "Approva",
  "connectClaude.approving": "Approvazione…",
  "connectClaude.approved":
    "Approvata. Claude può usare Mezonas a Suo nome fino alle {time}, o finché non esce da Claude.",
  "connectClaude.expired":
    "Questo link è scaduto. Lo chieda di nuovo a Claude per riceverne uno nuovo.",
  "connectClaude.unknown":
    "Questo link non corrisponde a nessuna Sua connessione di Claude. Lo chieda di nuovo a Claude per riceverne uno nuovo.",
  // ── §1.124: Requests (issues and asks) and requirements forms ──
  "requests.title": "Richieste",
  "requests.lede": "Qualcosa non funziona, o un'idea per noi: dillo qui al tuo referente Mezonas.",
  "requests.new": "Nuova richiesta",
  "requests.empty": "Ancora nessuna richiesta.",
  "requests.state.sent": "Inviata", // fluent review
  "requests.state.on_it": "Ce ne stiamo occupando",
  "requests.state.waiting_on_you": "In attesa di te",
  "requests.state.fixed": "Risolto",
  "requests.state.closed": "Chiuso",
  "requests.kind.problem": "Qualcosa non funziona",
  "requests.kind.idea": "Un'idea o una modifica",
  "requests.kindQuestion": "Di cosa si tratta?",
  "requests.service": "Riguarda",
  "requests.serviceNone": "Niente in particolare",
  "requests.text": "Raccontaci cosa è successo, o cosa vorresti",
  "requests.reply": "Scrivi al tuo referente Mezonas",
  "requests.replySend": "Invia",
  "requests.confirm": "Conferma che è risolto",
  "requests.stillHappening": "Succede ancora",
  "requests.back": "Tutte le richieste",
  "requests.you": "Tu",
  "requests.number": "Richiesta n. {n}",
  "requirements.title": "Domande per il tuo nuovo agente",
  "requirements.save": "Salva una bozza",
  "requirements.submit": "Invia le risposte",
  "requirements.progress": "{answered} di {total} con risposta",
  "requirements.sent": "Inviato. Grazie: da qui ci pensiamo noi.",
  "requirements.due": "Scadenza {date}",
  // ── Access per person (docs/plan.md §1.122) ──
  "access.edit": "Accesso",
  "access.title": "Cosa può fare {name}",
  "access.canSign": "Approva le modifiche",
  "access.canSignHelp": "Disattivato: vede il lavoro dei suoi agenti e non approva nulla.",
  "access.agents": "Agenti con cui lavora",
  "access.allAgents": "Tutti gli agenti",
  "access.someAgents": "Solo gli agenti che scelgo",
  "access.noAgents": "Non ci sono ancora agenti da scegliere.",
  "access.pickOne": "Scegli almeno un agente, o tutti gli agenti.",
  "access.adminSeesAll": "Gli admin lavorano con tutti gli agenti e approvano le modifiche.",
  "access.seesAll": "Lavora con tutti gli agenti.",
  "access.sees": "Lavora con {agents}.",
  "access.seesNone": "Non lavora ancora con nessun agente.",
  "access.save": "Salva",
  "access.cancel": "Annulla",
  "access.problem": "Non siamo riusciti a salvarlo. Riprova.",
  "access.problem.lastAdmin": "La tua azienda ha bisogno di almeno un admin.",
  "access.limitedHelp":
    "Gli utenti vedono solo gli agenti che assegni loro, con le loro esecuzioni e attività.",
  // ── Getting started (docs/plan.md §1.149.2) ──
  "start.title": "Per iniziare",
  "start.subtitle": "{answered} di {total} con risposta",
  "start.none": "Niente a cui rispondere per ora",
  "start.noneBody": "Quando avremo domande per te, le troverai qui.",
  "start.from": "Da {name}, il tuo referente Mezonas",
  "start.talk": "Preferisci parlarne?",
  "start.talk.button": "Parliamone",
  "start.talkSoon": "In arrivo",
  "start.never": "Non chiediamo mai password, numeri di carta o accessi alla banca.",
  "start.done": "Fatto",
  "start.cardProgress": "{answered} di {total}",
  "start.more": { one: "Mostra 1 altra domanda", other: "Mostra altre {count} domande" },
  "start.askedIn": "(chiesta in {card})",
  "start.laterNote": {
    one: "Ti faremo 1 altra domanda più avanti.",
    other: "Ti faremo altre {count} domande più avanti.",
  },
  "start.ask.button": "Chiedi a qualcun altro",
  "start.started": "Hai scelto di iniziare da qui.",
  "start.notNowChosen": "Non ora. Puoi tornarci quando vuoi.",
  "start.notNow": "Non ora",
  "start.startThis": "Inizia da qui",
  "start.weThink": "Pensiamo: {text}",
  "start.changed": "Modificato",
  "start.confirmed": "Confermato",
  "start.save": "Salva",
  "start.cancel": "Annulla",
  "start.yes": "Sì",
  "start.no": "No",
  "start.change": "Modifica",
  "start.connected": "Collegato",
  "start.notSure": "Non sono sicuro",
  "start.connectHow": "Accedi tu stesso. Non vediamo mai la tua password.",
  "start.enterKey": "Inserisci la chiave",
  "start.adminConnects": "Gli strumenti li collega il tuo admin.",
  "start.cantConnect": "Non posso collegarlo ora",
  "start.answered": "Con risposta",
  "start.invalid.number": "Non riusciamo a leggerlo come un numero. Scrivilo così: 340.",
  "start.invalid.money": "Non riusciamo a leggerlo come un importo. Scrivilo così: 12500.",
  "start.choose": "Scegli…",
  "start.files.added": { one: "1 file aggiunto", other: "{count} file aggiunti" },
  "start.setup.title": "Configura i tuoi agenti",
  "start.setup.intro":
    "Ciò che ogni agente ti chiede prima di iniziare. Le tue risposte diventano le sue impostazioni.",
  "start.setup.count": "{done} di {total} fatti",
  "start.setup.waiting": "In attesa di te",
  "start.setup.done": "Fatto",
  "start.setup.holdsTrial": "La prova inizia quando i punti prima della prova sono fatti.",
  "start.setup.holdsLive": "Va in produzione quando il resto è fatto.",
  "start.setup.beforeTrial": "Prima della prova",
  "start.setup.beforeLive": "Prima della messa in produzione",
  "start.setup.connect": "Collega",
  "start.setup.connected": "Collegato",
  "start.setup.answer": "La tua risposta",
  "start.setup.note": "Una nota (facoltativa)",
  "start.setup.save": "Salva",
  "start.setup.confirm": "Conferma",
  "start.setup.change": "Modifica",
  "start.setup.addFile": "Aggiungi un file",
  "start.setup.byName": "Fatto da {name} il {date}",
  "start.setup.byUs": "Fatto da noi il {date}",
  "start.setup.suggested": "Suggeriamo {value}",
  "start.setup.range": "Tra {min} e {max}",
  "start.setup.setsValue": "La tua risposta diventa l'impostazione di questo agente.",
  "start.setup.adminOnly": "Il tuo amministratore risponde a questi punti.",
  "start.ask.who": "Chi",
  "start.ask.pick": "Scegli un collega",
  "start.ask.new": "Qualcuno di nuovo",
  "start.ask.name": "Nome",
  "start.ask.email": "Email",
  "start.ask.onlyAdmin": "Solo il tuo admin può invitare qualcuno di nuovo.",
  "start.ask.what": "Cosa chiedere",
  "start.ask.wholeCard": "Tutta questa scheda",
  "start.ask.note": "Una nota per questa persona (facoltativa)",
  "start.ask.send": "Chiedi",
  "start.ask.sent": "Abbiamo scritto a {name}.",
  "start.ask.added": "Ora se ne occupa {name}.",
  "start.different.title": "Hai in mente un altro processo?",
  "start.different.body": "Raccontaci come preferiresti che funzionasse. Arriverà a {lead}.",
  "start.different.bodyNoLead":
    "Raccontaci come preferiresti che funzionasse. Arriverà al tuo referente Mezonas.",
  "start.different.sent": "Inviato. Il tuo referente Mezonas ti risponderà.",
  "start.different.send": "Invia",
  "start.form.title": "Tutte le domande in un modulo",
  "start.connect": "Collega {name}",
  "start.section.general": "L'attività",
  "start.section.general.intro":
    "Qualche domanda sulla tua attività, così ogni agente parte da come lavori.",
  "start.area.purchasing": "Acquisti",
  "start.area.sales": "Vendite",
  "start.area.receivables": "Incassi",
  "start.area.bookkeeping": "Contabilità",
  "start.area.marketing": "Marketing",
  "start.area.intro": "Come funziona oggi questa parte della tua attività.",
  "start.q.general.what": "Di cosa si occupa la tua attività, e dove?",
  "start.q.general.team": "Chi fa cosa? Per esempio, chi tiene la contabilità e chi compra.",
  "start.q.general.approver": "Chi approva pagamenti e modifiche?",
  "start.q.general.approver.hint": "Bastano un nome e il ruolo.",
  "start.q.general.systems": "Quali strumenti usi ogni giorno?",
  "start.q.general.systems.hint":
    "Per esempio QuickBooks, Gmail, un portale fornitori, fogli di calcolo.",
  "start.q.general.first": "Cosa ti porta via troppo tempo oggi, e cosa affideresti per primo?",
  "start.q.general.limits": "C'è qualcosa che un agente non deve mai fare?",
  "start.q.general.limits.hint":
    "Per esempio, non pagare mai una fattura oltre 5.000 $ senza di te.",
  "start.q.area.today": "Come funziona oggi, dall'inizio alla fine?",
  "start.q.area.who": "Chi se ne occupa oggi?",
  "start.q.area.tools": "Quali strumenti usi per questo?",
  "start.q.area.volume": "Quanto ce n'è, più o meno, in un mese?",
  "start.q.area.volume.hint": "Basta un numero indicativo, per esempio 300 fatture.",
  "start.q.area.wrong": "Cosa va storto, o richiede più tempo del dovuto?",
  "start.fact.business": "L'attività",
  "start.fact.people": "Persone",
  "start.fact.systems": "Strumenti che usi",
  "start.fact.volumes": "Quantità",
  "start.fact.processes": "Come funziona oggi",
  "start.fact.pains": "Cosa potrebbe andare meglio",
  "start.fact.limits": "Limiti",
  "start.fact.notes": "Altro",
  // ── Connectors C5 (docs/connectors-plan.md §3, §7): the portal's Connectors and a connector's page ──
  "connectors.subtitle":
    "Gli strumenti in cui lavorano i tuoi agenti. Accedi tu; decidi tu cosa possono leggere e modificare.",
  "connectors.crumbs": "Dove sei",
  "connectors.beta": "Beta",
  "connectors.mezonas": "Mezonas",
  "connectors.someone": "Qualcuno del tuo team",
  "connectors.needs.one": {
    one: "{agent} ha bisogno di {count} cosa da te",
    other: "{agent} ha bisogno di {count} cose da te",
  },
  "connectors.needs.many": {
    one: "{count} agente ha bisogno di qualcosa da te",
    other: "{count} agenti hanno bisogno di qualcosa da te",
  },
  "connectors.needs.requests": {
    one: "Mezonas chiede di modificare {count} connessione.",
    other: "Mezonas chiede di modificare {count} connessioni.",
  },
  "connectors.needs.toInbox": "Rispondi nella tua Posta",
  "connectors.connected.title": "Collegati",
  "connectors.connected.none":
    "Ancora nulla di collegato. Collega uno strumento da Sfoglia, qui sotto.",
  "connectors.usedByLine": "Usato da {names}",
  "connectors.summary.reads": { one: "Legge {count}", other: "Legge {count}" },
  "connectors.summary.ask": {
    one: "modifica {count}, chiedendoti prima",
    other: "modifica {count}, chiedendoti prima",
  },
  "connectors.summary.alone": { one: "{count} da solo", other: "{count} da soli" },
  "connectors.summary.readsOnly": {
    one: "Legge {count}, non modifica nulla",
    other: "Legge {count}, non modifica nulla",
  },
  "connectors.summary.nothing": "Ancora nulla di consentito",
  "connectors.row.request": "Modifica da approvare",
  "connectors.row.needsSomething": "Serve qualcosa",
  "connectors.signInAgain": "Accedi di nuovo",
  "connectors.built.title": "Fatto per te",
  "connectors.built.meta": "Solo per la tua azienda",
  "connectors.logins.title": "Accessi ai siti web",
  "connectors.logins.subtitle": "Siti in cui un agente accede per te, con un accesso tutto suo",
  "connectors.ask.title": "Chiedi un connettore",
  "connectors.ask.help":
    "Usi uno strumento che non è in elenco? Dicci quale e cosa deve farci l'agente.",
  "connectors.ask.lead": "Arriva al tuo referente Mezonas",
  "connectors.ask.tool": "Quale strumento",
  "connectors.ask.what": "Cosa deve farci l'agente?",
  "connectors.ask.send": "Invia al tuo referente",
  "connectors.ask.sent": "Inviata. Vedi la tua richiesta",
  "connectors.ask.subject": "Un connettore per {tool}",
  "requestAction.title": "Chiedi qualcosa",
  "requestAction.label": "Cosa ti serve che faccia?",
  "requestAction.hint":
    "Lo esaminiamo, ti diciamo se esiste già qualcosa che lo fa e ti avvisiamo quando è pronto.",
  "requestAction.send": "Invia",
  "requestAction.cancel": "Annulla",
  "requestAction.thanks": "Grazie. L'abbiamo ricevuto e ti avviseremo quando sarà pronto.",
  "requestAction.another": "Chiedi altro",
  "connectors.browse.title": "Sfoglia",
  "connectors.browse.search": "Cerca connettori",
  "connectors.browse.recommended": "Consigliati per te",
  "connectors.browse.noMatch": "Nessun connettore corrisponde.",
  "connectors.browse.none": "Per ora non ci sono altri connettori da mostrarti.",
  "connectors.tile.connected": "Collegato",
  "connectors.how.signIn": "Accedi tu",
  "connectors.how.key": "Inserisci una chiave",
  "connectors.how.none": "Nessun accesso richiesto",
  "connectors.level.on": "Attivo",
  "connectors.level.off": "Disattivo",
  "connectors.level.ask": "Chiedimi prima",
  "connectors.level.alone": "Da solo",
  "connectors.read.title": "Leggere",
  "connectors.read.help": "Cosa possono consultare gli agenti. Leggere non modifica mai nulla.",
  "connectors.read.none": "Niente da leggere qui.",
  "connectors.change.title": "Modificare",
  "connectors.change.help":
    "Cosa possono scrivere gli agenti. Si parte dal minimo: solo ciò che si annulla facilmente.",
  "connectors.change.none": "Gli agenti non modificano nulla qui.",
  "connectors.change.deleteOff": "L'eliminazione è sempre disattivata",
  "connectors.change.aloneNote":
    '"Da solo" compare solo dove il tuo referente Mezonas l\'ha impostato con te. Puoi sempre tornare indietro.',
  "connectors.row.tools": { one: "{count} strumento", other: "{count} strumenti" },
  "connectors.row.scope": "Solo: {scope}",
  "connectors.row.needs": "{names} ne ha bisogno",
  "connectors.row.toolsTitle": "Strumenti",
  "connectors.row.noTools": "Nessuno strumento lo usa ancora.",
  "connectors.row.agentsTitle": "Agenti",
  "connectors.row.noAgents": "Nessun agente lo usa.",
  "connectors.row.uses": "lo usa",
  "connectors.row.needsIt": "ne ha bisogno",
  "connectors.connectAnother": "Collegane un altro",
  "connectors.connectedByYou": "Collegato da te",
  "connectors.agentsCan": "Cosa possono fare gli agenti",
  "connectors.start.title": "Cosa potrà fare una volta collegato",
  "connectors.start.admin": "Lo collega un amministratore della tua azienda.",
  "connectors.start.personal": "Chiunque nel tuo team può collegare il proprio.",
  "connectors.start.later": "Puoi cambiare tutto dopo il collegamento.",
  "connectors.details.show": "Accesso e permessi di ogni agente",
  "connectors.details.hide": "Nascondi accesso e permessi",
  "connectors.for.has": "{agent} ha ciò che gli serve qui",
  "connectors.for.allowedSome": "Consentito il possibile per {agent}",
  "connectors.for.unresolved": "Serve ancora una persona: {needs}",
  "connectors.for.allowedByYou":
    "Consentito da te proprio ora. Compare nella cronologia di questo connettore.",
  "connectors.for.needsThis": "{agent} ne ha bisogno",
  "connectors.for.needsMore": {
    one: "{agent} ha bisogno di {count} altra cosa qui",
    other: "{agent} ha bisogno di altre {count} cose qui",
  },
  "connectors.for.connectTurnsOn":
    "Collegandolo si attiva ciò che serve a {agent}, chiedendoti prima.",
  "connectors.for.asks": "Ognuna aspetta comunque la tua approvazione prima di essere scritta.",
  "connectors.for.ours": "Il tuo referente Mezonas fa il resto: {words}",
  "connectors.for.adminAllows": "Un amministratore della tua azienda può consentirlo.",
  "connectors.for.allow": "Consenti ciò che serve a {agent}",
  "connectors.usedBy.title": "Usato da",
  "connectors.usedBy.none": "Nessun agente usa ancora questa connessione.",
  "connectors.usedBy.ready": "Ha ciò che gli serve",
  "connectors.usedBy.needsCount": { one: "Ne servono {count}", other: "Ne servono {count}" },
  "connectors.usedBy.needs": "Serve: {needs}",
  "connectors.history.title": "Cronologia",
  "connectors.history.none": "Ancora nessuna modifica.",
  "connectors.history.system": "Configurazione",
  "connectors.history.fromRequest": "approvato dalla richiesta di Mezonas",
  "connectors.history.underGoAhead": "con il tuo consenso del {date}",
  "connectors.history.all": { one: "Mostra tutte ({count})", other: "Mostra tutte ({count})" },
  "connectors.history.fewer": "Mostra meno",
  "connectors.may.title": "Modifiche di Mezonas",
  "connectors.may.help":
    "Quanto può modificare qui il tuo referente Mezonas senza chiedertelo ogni volta.",
  "connectors.may.ask": "Chiedimi ogni volta",
  "connectors.may.askHelp":
    "Ogni modifica che permette agli agenti di fare di più arriva nella tua Posta da approvare.",
  "connectors.may.needs": "Consenti ciò che serve agli agenti",
  "connectors.may.needsHelp":
    "Mezonas può attivare qui ciò che serve ai tuoi agenti, chiedendoti prima di ogni scrittura. Tutto il resto arriva comunque a te.",
  "connectors.may.any": "Consenti qualsiasi modifica",
  "connectors.may.anyHelp":
    'Mezonas può modificare qualsiasi riga e la configurazione di questo strumento, fino a "Chiedimi prima".',
  "connectors.may.howLong": "Per quanto tempo",
  "connectors.may.untilOff": "Finché non lo disattivo",
  "connectors.may.days30": "Per 30 giorni",
  "connectors.may.setUntil": "Impostato da {name} il {date}, fino al {until}.",
  "connectors.may.setUntilOff": "Impostato da {name} il {date}, finché non lo disattivi.",
  "connectors.may.ended":
    "Il consenso di {name} è scaduto il {date}: Mezonas torna a chiederti ogni volta.",
  "connectors.may.note":
    'Ti avvisiamo di ogni modifica e qui puoi annullarne qualsiasi. "Da solo" richiede sempre il tuo sì.',
  "connectors.may.adminOnly": "Solo un amministratore della tua azienda può cambiarlo.",
  "connectors.request.title": "Mezonas chiede di modificare l'accesso a {tool}",
  "connectors.request.forAgent": "Per {agent}",
  "connectors.request.askedBy": "richiesto da {name}, il tuo referente Mezonas",
  "connectors.request.why": "Perché",
  "connectors.request.to": "diventa",
  "connectors.request.approved": "Approvato",
  "connectors.request.declined": "Rifiutato",
  "connectors.request.replaced": "Sostituito",
  "connectors.request.expired": "Scaduto",
  "connectors.request.withdrawn": "Ritirato",
  "connectors.request.answered": "Risposto",
  "connectors.request.outOfDate": "Non aggiornato",
  "connectors.request.outOfDateWords":
    "Non aggiornato: questa connessione è cambiata da quando Mezonas l'ha chiesto, quindi approvarlo non cambierebbe nulla. Il tuo referente ne invierà uno nuovo.",
  "connectors.request.nothingUntil": "Non cambia nulla finché non approvi.",
  "connectors.request.ends": "Scade il {date} se nessuno risponde.",
  "connectors.request.note": "Una nota di risposta (facoltativa)",
  "connectors.request.addNote": "Aggiungi una nota",
  "connectors.request.approve": "Approva",
  "connectors.request.decline": "Rifiuta",
  "connectors.request.approvedNow":
    "Approvato da te proprio ora. Compare nella cronologia di {tool} con la richiesta.",
  "connectors.request.declinedNow":
    "Rifiutato da te proprio ora. Non è cambiato nulla; il tuo referente viene avvisato.",
  "connectors.request.closed": "Questa richiesta non è più aperta.",
  "connectors.request.answeredBy": "Risposto da {name}",
  "connectors.request.adminAnswers": "Risponde un amministratore della tua azienda.",
  "connectors.request.openPage": "Apri {tool}",
  "connectors.notice.tightened": "{name} ha reso {tool} più sicuro. Applicato subito.",
  "connectors.notice.authorized": "{name} ha modificato {tool} con il tuo consenso.",
  "connectors.notice.underNeeds":
    "Hai permesso a Mezonas di fare le modifiche che servono agli agenti su {tool}, il {date}.",
  "connectors.notice.underAny":
    "Hai permesso a Mezonas di fare qualsiasi modifica su {tool}, il {date}.",
  "connectors.notice.undo": "Annullalo o cambialo nella pagina di {tool}",
  "agent.reachReady": "Pronto",
  "agent.reachNeeds": "Serve qualcosa",

  // ── setup: people ── Getting started: chapters and Your people (SU2)
  "setup.trial.title": "Prima della prova di ogni agente",
  "setup.trial.hint": "Cosa manca e chi si aspetta",
  "setup.left": { one: "Ne manca 1", other: "Ne mancano {count}" },
  "setup.ready": "Pronto per la prova",
  "setup.who.you": "lei",
  "setup.minutes": {
    one: "Manca circa un minuto. Può fermarsi quando vuole e riprendere da qui.",
    other: "Mancano circa {count} minuti. Può fermarsi quando vuole e riprendere da qui.",
  },
  "setup.chapters": "Capitoli",
  "setup.chapters.hint": "In qualsiasi ordine",
  "setup.chapter.business": "La sua attività",
  "setup.chapter.tools": "I suoi strumenti",
  "setup.chapter.people": "Le sue persone",
  "setup.chapter.see": "Guardi come lavora",
  "setup.chapter.live": "Messa in funzione",
  "setup.chapter.business.about": "Le domande su come lavora e quelle di ogni agente.",
  "setup.chapter.tools.about":
    "Colleghi gli strumenti in cui lavorano gli agenti. Accede dalla pagina di ciascuno.",
  "setup.chapter.people.about": "Chi approva, chi risponde e chi viene informato.",
  "setup.chapter.see.about":
    "Legga ogni passaggio con i suoi nomi, poi lo provi su qualcosa di reale.",
  "setup.chapter.live.about":
    "Firmi il suo ambito. Poi una prova di due settimane in cui firma ogni modifica.",
  "setup.state.done": "Fatto",
  "setup.state.open": "{done} di {total}",
  "setup.state.notStarted": "Non iniziato",
  "setup.state.notNeeded": "Niente da fare",
  "setup.frame.eyebrow": "Capitolo {n} di 5",
  "setup.frame.back": "Torna a Per iniziare",
  "setup.frame.next": "Avanti: {chapter}",
  "setup.people.intro":
    "Abbiamo compilato ciò che ci ha detto; controlli ognuno. Le approvazioni restano attive: qui si decide chi firma, non se firmare.",
  "setup.people.kind.signs": "Firma",
  "setup.people.kind.answers": "Risponde",
  "setup.people.kind.told": "Informato",
  "setup.people.kind.reached": "Contattato",
  "setup.people.checked": "Controllato",
  "setup.people.toCheck": "Da controllare",
  "setup.people.weThink": "Pensiamo: {names}, dalla sua risposta «{from}».",
  "setup.people.yes": "Sì",
  "setup.people.change": "Modifica",
  "setup.people.backup": "Se è assente",
  "setup.people.add": "Aggiungi qualcuno",
  "setup.people.addBackup": "Aggiungi un sostituto",
  "setup.people.remove": "Rimuovi {name}",
  "setup.people.choose": "Scelga qualcuno",
  "setup.people.signsIn": "Accede",
  "setup.people.notJoined": "Invitato, non ha ancora fatto l'accesso",
  "setup.people.viewer": "Solo visualizzazione",
  "setup.people.byEmail": "Informato per email",
  "setup.people.you": "Lei",
  "setup.people.nobody": "Ancora nessuno. Finché non sceglie, lo riceve il suo amministratore.",
  "setup.people.inviteNew": "Qualcuno di nuovo? Lo inviti prima in Team.",
  "setup.people.adminOnly": "Il suo amministratore assegna questi ruoli.",
  "setup.people.matrix": "Veda chi fa cosa nella procedura di {agent}",
  "setup.people.looksRight": "Va bene",
  "setup.people.confirmed": "Controllato da {name}",
  "setup.people.none": "I suoi agenti non hanno ancora bisogno di nessuno.",
  "setup.people.notSigner": "Può solo visualizzare, quindi non può approvare. Lo cambi in Team.",
  // (end setup: people)

  // ── setup: tools ── Getting started: Your tools (SU3)
  "setup.tools.intro":
    "Gli agenti lavorano nei suoi account. Lei accede dalla pagina di ogni strumento; non vediamo mai una password.",
  "setup.tools.none": "I suoi agenti non hanno ancora bisogno di strumenti.",
  "setup.tools.adminOnly": "Il suo amministratore li collega e li controlla.",
  "setup.tools.usedBy": "Usato da {agents}",
  "setup.tools.connected": "Collegato",
  "setup.tools.waitingYou": "In attesa di lei",
  "setup.tools.waitingOn": "In attesa di {name}",
  "setup.tools.account":
    "Ha effettuato l'accesso a {account}. È l'azienda che gli agenti devono usare?",
  "setup.tools.accountChecked":
    "Ha effettuato l'accesso a {account}. Gli agenti usano quell'azienda.",
  "setup.tools.yes": "Sì",
  "setup.tools.different": "Un'altra azienda",
  "setup.tools.checked": "Controllato",
  "setup.tools.reads": "Leggeremo",
  "setup.tools.changes": "Possiamo modificare",
  "setup.tools.never": "Mai",
  "setup.tools.nothing": "Niente",
  "setup.tools.asksFirst": "Glielo chiediamo prima, ogni volta.",
  "setup.tools.access": "Vedere e impostare cosa possono fare gli agenti in {tool}",
  "setup.tools.whoSignsIn": "Chi accede a {tool}?",
  "setup.tools.connect": "Io: collegare {tool}",
  "setup.tools.someoneElse": "Un'altra persona",
  "setup.tools.sendTo": "Inviare solo questa scheda a",
  "setup.tools.choose": "Scelga qualcuno",
  "setup.tools.send": "Invia",
  "setup.tools.asked": "Lo abbiamo chiesto a {name}. È nella sua casella.",
  "setup.tools.askedYou": "Le è stato chiesto di collegare questo.",
  "setup.tools.adminConnects": "Lo collega il suo amministratore.",
  "setup.tools.cannotConnect":
    "Solo un amministratore può collegare {tool}. Lo renda amministratore in Team, o lo colleghi lei.",
  "setup.tools.noOne": "Nel suo team non c'è ancora nessun altro. Lo inviti prima in Team.",
  "setup.tools.lookTitle": "Cosa vediamo in {tool}",
  "setup.tools.lookHint":
    "Contato dai suoi dati, non indovinato. Controlli ognuno e gli agenti partono da lì.",
  // (end setup: tools)

  // ── setup: see ── Getting started: See it work (SU4, SU5)
  "setup.see.none": "Al momento non si sta configurando nessun agente.",
  "setup.see.pick": "Scelga un agente per vedere come lavora.",
  "setup.see.agents": "Agenti in configurazione",
  "setup.see.intro":
    "Come {name} farà il lavoro, con le sue persone e i suoi strumenti. Ci dica in quale passo non lavorate così.",
  "setup.see.readOnly":
    "Può leggere come lavora. Una persona del suo team che può firmare dice cosa va bene e lo prova.",
  "setup.see.steps": "Come funziona",
  "setup.see.noSteps": "Non ci sono ancora passi da leggere.",
  "setup.see.person": "Persona",
  "setup.see.who": "Chi: {name}",
  "setup.see.asksFirst": "Chiede prima a {names}",
  "setup.see.told": "Avvisa {names}",
  "setup.see.otherwise": "Altrimenti",
  "setup.see.looksRight": "Va bene",
  "setup.see.lookedRight": "Va bene",
  "setup.see.lookedRightBy": "Va bene · {name}",
  "setup.see.different": "Lo facciamo diversamente",
  "setup.see.differentLabel": "Voi come lo fate?",
  "setup.see.differentHint": "Con parole sue. Nulla cambia finché non avrà visto la modifica.",
  "setup.see.sendTo": "Invia a {lead}",
  "setup.see.youSaid": "Ha detto: «{text}»",
  "setup.see.withLead": "Se ne occupa {lead}. Le mostreremo la modifica prima di usarla.",
  "setup.see.withUs": "Ce ne occupiamo noi. Le mostreremo la modifica prima di usarla.",
  "setup.see.request": "Richiesta n. {number}",
  "setup.see.asked": "Inviato",
  "setup.see.try.title": "Lo provi su un caso reale",
  "setup.see.try.hint":
    "Una prova: nulla viene scritto nei suoi strumenti e nessuno viene interpellato",
  "setup.see.try.left": {
    one: "Resta 1 prova su {max}.",
    other: "Restano {count} prove su {max}.",
  },
  "setup.see.try.usedUp": "Ce ne chieda un'altra, se serve.",
  "setup.see.try.usedUpLead": "Ne chieda un'altra a {lead}, se serve.",
  "setup.see.try.wait": "C'è una prova in corso. La prossima può partire quando finisce.",
  "setup.see.try.none":
    "Non c'è ancora nulla su cui provarlo. Quando arriva un documento su cui lavora, compare qui.",
  "setup.see.try.from": "Da {from}, {when}",
  "setup.see.try.this": "Prova questo",
  "setup.see.try.badge": "Prova · nulla scritto né inviato",
  "setup.see.try.status.running": "In corso",
  "setup.see.try.status.done": "Terminata",
  "setup.see.try.status.failed": "Interrotta",
  "setup.see.try.starting": "Si parte. I passi compaiono qui man mano.",
  "setup.see.try.state.done": "Fatto",
  "setup.see.try.state.running": "In corso",
  "setup.see.try.state.waiting": "Aspetterebbe qui",
  "setup.see.try.state.skipped": "Saltato",
  "setup.see.try.state.failed": "Non ha funzionato",
  "setup.see.try.right": "Giusto",
  "setup.see.try.notRight": "Non è giusto perché…",
  "setup.see.try.because": "Cosa avrebbe dovuto fare?",
  "setup.see.try.saidRight": "Ha detto: giusto",
  "setup.see.try.saidNotRight": "Ha detto: non è giusto.",
  // (end setup: see)

  // ── setup: live ── Getting started: Go live (SU6)
  "setup.live.none": "Nessun agente è in attesa della messa in funzione.",
  "setup.live.pick":
    "Ogni agente ha il suo ambito e si firma a parte. Ne scelga uno per leggerlo e firmarlo.",
  "setup.live.signed": "Firmato",
  "setup.live.toSign": "Da firmare",
  "setup.live.agents": "I suoi agenti",
  "setup.live.others": "I suoi altri agenti",
  "setup.live.signOff": "Approvazione di {agent}",
  "setup.live.eyebrow": "Ambito · {agent} · versione {version}",
  "setup.live.does": "Cosa fa",
  "setup.live.reads": "Cosa legge",
  "setup.live.changes": "Cosa può modificare",
  "setup.live.signs": "Chi firma",
  "setup.live.answers": "Chi risponde",
  "setup.live.choices": "Le sue scelte",
  "setup.live.open": "Ancora aperto",
  "setup.live.nothing": "Niente",
  "setup.live.waiting": "In attesa di lei",
  "setup.live.waitingAdmin": "In attesa del suo amministratore",
  "setup.live.yourScope": "Il suo ambito",
  "setup.live.ready": "Il suo {agent} è pronto per la prova.",
  "setup.live.signBody": "Firmi l'ambito qui sopra e {lead} avvia la prova.",
  "setup.live.adminSigns": "Il suo amministratore firma l'ambito. Poi {lead} avvia la prova.",
  "setup.live.signedBy": "Firmato da {name} il {date}. {lead} avvia la prova.",
  "setup.live.signedOlder":
    "È stata firmata la versione {version}. Questa versione è cambiata, quindi va firmata di nuovo.",
  "setup.live.yourLead": "il suo referente",
  "setup.live.checkedBy": "Controllato da {lead}, il suo referente",
  "setup.live.sign": "Firma",
  "setup.live.next": "Passi per entrare in produzione",
  "setup.live.next.sign": "Firmare l'ambito",
  "setup.live.next.signYou": "Lo firma lei qui sopra.",
  "setup.live.next.signAdmin": "Lo firma il suo amministratore.",
  "setup.live.next.signedBy": "Firmato da {name}.",
  "setup.live.next.you": "Lei",
  "setup.live.next.start": "Avviare la prova",
  "setup.live.next.startBody": "{lead} avvia la prova. Non parte mai da sola.",
  "setup.live.next.trial": "Prova di almeno {days} giorni",
  "setup.live.next.trialBody":
    "Lei firma ogni modifica sulla sua scrivania prima che venga fatta. Se qualcosa non va, lo dica sull'elemento.",
  "setup.live.next.after": "Entrata in produzione",
  "setup.live.next.afterBody":
    "Alla fine della prova, lei approva l'entrata in produzione, oppure la prova continua. Le approvazioni restano attive a meno che non le cambi.",
  "setup.live.fromCall": "Dalla nostra chiamata: controlli, per favore",
  // (end setup: live)
  // §1.216: books health
  "books.title": "Salute della contabilità",
  "books.subtitle": "Cosa abbiamo trovato nel tuo QuickBooks, prima gli importi maggiori.",
  "books.none": "Collega QuickBooks e controlliamo qui la tua contabilità.",
  "books.syncing":
    "Controlliamo la tua contabilità quando la prima sincronizzazione di QuickBooks è finita.",
  "books.asOf": "Al {day}",
  "books.since": "su registrazioni dal {day} in poi",
  "books.allClean": "Nessun controllo ha trovato problemi.",
  "books.clean": "Niente trovato in: {checks}.",
  "books.fixedBy": "Lo risolve {area}",
  "books.on": "Attivo",
  "books.off": "Non attivo",
  "books.examples": "Esempi",
  "books.check.unreconciled_accounts": "Conti non riconciliati",
  "books.check.uncategorized": "Transazioni senza categoria",
  "books.check.duplicate_vendors": "Fornitori duplicati",
  "books.check.duplicate_bills": "Fatture fornitori duplicate",
  "books.check.receivables_aging": "Fatture clienti scadute",
  "books.check.payables_aging": "Fatture fornitori scadute",
  "books.check.negative_balances": "Saldi sotto zero",
  "books.check.undeposited_funds": "Fondi non depositati",
  "books.check.price_drift": "Prezzi dei fornitori in aumento",
  // (end books health)
  // §1.232: the Close pack
  "close.title": "Chiusura del mese",
  "close.description": "La lista di ogni mese, le sue scritture e l'approvazione finale.",
  "close.empty": "Nessun mese è stato ancora controllato.",
  "close.notChecked": "Questo mese non è stato ancora controllato.",
  "close.loading": "Caricamento della chiusura…",
  "close.month": "Mese",
  "close.periodOf": "Dal {start} al {end}",
  "close.status.signed_off": "Chiuso",
  "close.ready": "Pronto per la chiusura",
  "close.linesOpen": "Righe aperte: {count}",
  "close.signedOffBy": "Chiuso da {name} il {day}",
  "close.checklist": "Lista di chiusura",
  "close.entries": "Scritture contabili",
  "close.noEntries": "Nessuna scrittura questo mese.",
  "close.item.open": "Aperta",
  "close.item.done": "Fatta",
  "close.item.waived": "Esonerata",
  "close.waivedBecause": "Esonerata: {note}",
  "close.waive": "Esonera",
  "close.waiveReason": "Perché può restare aperta",
  "close.unwaive": "Ritira l'esonero",
  "close.reject": "Rifiuta",
  "close.date": "Data",
  "close.entry": "Scrittura",
  "close.amount": "Importo",
  "close.statusCol": "Stato",
  "close.kind.accrual": "Rateo",
  "close.kind.reversal": "Storno",
  "close.kind.recurring": "Ricorrente",
  "close.debit": "Dare",
  "close.credit": "Avere",
  "close.entry.proposed": "In attesa",
  "close.entry.rejected": "Rifiutata",
  "close.entry.posted": "Registrata",
  "close.entry.failed": "Non riuscita",
  "close.entry.superseded": "Sostituita",
  "close.entry.waitingSignature": "In attesa di una firma",
  "close.signOff": "Chiudi il mese",
  "close.signOffNote": "Una nota per l'archivio (facoltativa)",
  // (end close)
  // Plan entry §1.233: the AP pack's Bills to pay and its approve-to-pay card.
  "ap.bills.title": "Fatture da pagare",
  "ap.bills.description":
    "Le fatture dei fornitori di ogni settimana da approvare, confrontate con i loro ordini. Qui non si paga nulla.",
  "ap.list.loading": "Caricamento delle fatture…",
  "ap.list.empty": "Nessuna fattura nella lista di questa settimana.",
  "ap.list.heading": {
    one: "{count} fattura per il {day}:",
    other: "{count} fatture per il {day}:",
  },
  "ap.list.needsYou": {
    one: "{count} richiede la sua attenzione",
    other: "{count} richiedono la sua attenzione",
  },
  "ap.list.needsYouTitle": "Richiedono la sua attenzione",
  "ap.list.ready": "Pronte da approvare: {amount}",
  "ap.list.approved": "Approvate: {amount}",
  "ap.list.approveReady": "Approva le fatture pronte",
  "ap.list.decided": "Decise",
  "ap.list.done": "Fatto per questa settimana",
  "ap.list.week": "Settimana",
  "ap.list.weekOf": "Settimana del {day}",
  "ap.status.open": "Da decidere",
  "ap.status.approved": "Approvata",
  "ap.status.held": "In sospeso",
  "ap.status.rejected": "Rifiutata",
  "ap.bill.due": "Scade il {day}",
  "ap.bill.order": "Ordine {reference}",
  "ap.bill.noOrder": "Nessun ordine",
  "ap.bill.account": "Conto",
  "ap.bill.chooseAccount": "Scelga un conto",
  "ap.bill.take": "Usa {account}",
  "ap.bill.confirmOrder": "È questo ordine",
  "ap.bill.notThisOrder": "Non è questo ordine",
  "ap.bill.received": "Segna l'ordine come ricevuto",
  "ap.bill.note": "Perché (per sospendere, rifiutare o approvare una fattura segnalata)",
  "ap.bill.approve": "Approva",
  "ap.bill.hold": "Sospendi",
  "ap.bill.reject": "Rifiuta",
  "ap.flag.duplicate": "Duplicata",
  "ap.flag.possible_duplicate": "Possibile duplicato",
  "ap.flag.price_over_order": "Prezzo sopra l'ordine",
  "ap.flag.price_under_order": "Prezzo sotto l'ordine",
  "ap.flag.unit_not_compared": "Altra unità, non confrontata",
  "ap.flag.qty_over_order": "Fatturato più dell'ordinato",
  "ap.flag.qty_over_received": "Fatturato più del ricevuto",
  "ap.flag.not_received": "Non segnato come ricevuto",
  "ap.flag.amount_differs": "Il totale differisce dall'ordine",
  "ap.flag.no_order": "Nessun ordine d'acquisto",
  "ap.flag.order_to_confirm": "Ordine da confermare",
  "ap.flag.uncoded": "Righe senza conto",
  "ap.flag.read_again": "Riletta",
  "ap.flag.other": "Segnalazione",
  // ── Sandbox (docs/plan.md §1.243) ──
  "nav.sandbox": "Sandbox",
  "sandbox.title": "Sandbox",
  "sandbox.intro":
    "Esegui uno dei tuoi agenti sui tuoi dati e guarda cosa farebbe. Nei tuoi strumenti non viene scritto nulla e non viene inviato nulla.",
  "sandbox.use": { one: "1 esecuzione su {max} oggi.", other: "{count} esecuzioni su {max} oggi." },
  "sandbox.usedUp": "Per oggi è tutto. Domani puoi eseguirne altre.",
  "sandbox.readOnly":
    "Solo chi può firmare può avviare un'esecuzione. Qui puoi leggere le esecuzioni.",
  "sandbox.agents": "Agenti",
  "sandbox.noAgents": "Ancora nessun agente da eseguire qui.",
  "sandbox.running":
    "{name} è in esecuzione nella sandbox. La prossima esecuzione può partire quando finisce.",
  "sandbox.documents": "Su un documento recente",
  "sandbox.forms": "Con un modulo",
  "sandbox.nothing":
    "Non c'è ancora nulla su cui eseguirlo. Quando arriva un documento su cui lavora, compare qui.",
  "sandbox.runOn": "Esegui su questo",
  "sandbox.start": "Esegui nella sandbox",
  "sandbox.starting": "Avvio…",
  "sandbox.runs": "Esecuzioni recenti",
  "sandbox.noRuns": "Ancora nessuna esecuzione nella sandbox.",
  "sandbox.by": "Da {name}",
  "sandbox.changes": { one: "1 modifica", other: "{count} modifiche" },
  "sandbox.messages": { one: "1 messaggio", other: "{count} messaggi" },
  "sandbox.status.running": "In corso",
  "sandbox.status.done": "Terminata",
  "sandbox.status.failed": "Interrotta",
  "sandbox.run.notWritten":
    "Un'esecuzione di prova. Nei tuoi strumenti non è stato scritto nulla e non è stato inviato nulla.",
  "sandbox.run.steps": "Passi",
  "sandbox.run.starting": "Si parte. I passi compaiono qui man mano.",
  "sandbox.step.done": "Fatto",
  "sandbox.step.running": "In corso",
  "sandbox.step.waiting": "Aspetterebbe qui",
  "sandbox.step.skipped": "Saltato",
  "sandbox.step.failed": "Non ha funzionato",
  "sandbox.run.would": "Cosa farebbe",
  "sandbox.run.wouldHint": "Niente di questo è stato scritto o inviato.",
  "sandbox.run.noChanges": "Non cambierebbe nulla nei tuoi strumenti.",
  "sandbox.run.notices": "Avvisi che invierebbe",
  "sandbox.notice.to": "A {to}",
  "sandbox.channel.email": "Email",
  "sandbox.channel.sms": "SMS",
  "sandbox.channel.whatsapp": "WhatsApp",
  "sandbox.channel.voice": "Chiamata",
  "sandbox.channel.other": "Messaggio",
  "sandbox.change.email": "Email a {to}",
  "sandbox.change.sms": "SMS a {to}",
  "sandbox.change.whatsapp": "Messaggio WhatsApp a {to}",
  "sandbox.change.voice": "Chiamata a {to}",
  "sandbox.change.other": "Messaggio a {to}",
  "sandbox.change.aContact": "un contatto",
  "sandbox.change.notWritten": "Non scritto",
  "sandbox.change.step": "Passo: {name}",
  "sandbox.message.from": "Da",
  "sandbox.message.to": "A",
  "sandbox.message.subject": "Oggetto",
  "sandbox.message.noSubject": "(nessun oggetto)",
  "sandbox.message.noText": "(nessun testo)",
  "sandbox.message.attachments": { one: "1 allegato", other: "{count} allegati" },
  "sandbox.record.field": "Campo",
  "sandbox.record.before": "Ora",
  "sandbox.record.after": "Diventerebbe",
  "sandbox.record.empty": "(vuoto)",
  "sandbox.send.button": "Invialo a me",
  "sandbox.list.title": "I tuoi agenti",
  "sandbox.list.intro":
    "Prova un agente, cambia ciò che puoi cambiare, poi pubblicalo. Una prova non scrive mai nei tuoi strumenti e invia solo alle persone di prova che scegli.",
  "sandbox.filter.show": "Mostra",
  "sandbox.filter.all": "Tutti {count}",
  "sandbox.filter.waiting": "Da pubblicare {count}",
  "sandbox.filter.live": "Attivi {count}",
  "sandbox.filter.supervisor": "Supervisore",
  "sandbox.filter.allSupervisors": "Tutti i supervisori",
  "sandbox.filter.none": "Nessun agente corrisponde.",
  "sandbox.col.agent": "Agente",
  "sandbox.col.supervisor": "Supervisore",
  "sandbox.col.stands": "A che punto è",
  "sandbox.col.lastTest": "Ultima prova",
  "sandbox.col.action": "Azione",
  "sandbox.state.draft": "Bozza",
  "sandbox.state.live": "Attivo",
  "sandbox.state.waiting": "Modifiche in attesa",
  "sandbox.state.new": "Non ancora pubblicato",
  "sandbox.state.version": "Versione {number}",
  "sandbox.test.none": "Non provato",
  "sandbox.test.noneOf": "Versione {number}",
  "sandbox.test.passed": "Superata",
  "sandbox.test.failed": "Non completata",
  "sandbox.test.running": "In corso",
  "sandbox.action.fix": "Correggi",
  "sandbox.action.test": "Prova",
  "sandbox.action.open": "Apri",
  "sandbox.action.publish": "Pubblica",
  "sandbox.noSupervisor": "Ancora nessun supervisore",
  "sandbox.publish.who": "Possono pubblicare i tuoi amministratori e il tuo referente Mezonas.",
  "sandbox.agent.publish": "Pubblica la versione {number}",
  "sandbox.agent.supervisedBy": "Supervisionato da {name}",
  "sandbox.agent.liveKeeps": "La versione attiva continua a funzionare finché non pubblichi.",
  "sandbox.agent.draftWrites": "Non ancora pubblicato. Provalo qui, poi pubblicalo.",
  "sandbox.agent.isLive": "Attivo. Provalo qui quando vuoi.",
  "sandbox.agent.publishNeedsTest": "Pubblica quando una prova di questa versione è superata.",
  "sandbox.agent.steps": "Passaggi",
  "sandbox.agent.test": "Esegui una prova",
  "sandbox.agent.runTest": "Esegui la prova",
  "sandbox.agent.tests": "Prove",
  "sandbox.agent.settings": "Le tue impostazioni",
  "sandbox.agent.settingsHint":
    "Cambia chi approva, chi contatta e le impostazioni che il tuo referente ti ha aperto. Per il resto, chiedi su un passaggio.",
  "sandbox.agent.agentSettings": "Impostazioni dell'agente",
  "sandbox.agent.approvers": "Approvatori",
  "sandbox.agent.cantStart":
    "Questo agente parte da una pianificazione o da un altro strumento, quindi non si avvia da qui. Chiedi al tuo referente di provarlo.",
  "sandbox.data.title": "Dati di prova",
  "sandbox.data.recent": "Un documento recente",
  "sandbox.data.upload": "Carica un file",
  "sandbox.data.form": "Compila il modulo",
  "sandbox.data.makeUp": "Inventa i dati",
  "sandbox.data.notes": "Come devono essere i dati (facoltativo)",
  "sandbox.data.making": "Sto inventando…",
  "sandbox.data.madeDocument":
    "Inventato {name}. Lo stiamo leggendo. Esegui la prova tra un attimo.",
  "sandbox.data.madeForm":
    "Abbiamo compilato il modulo con dati inventati. Controllalo, poi esegui la prova.",
  "sandbox.data.uploaded": "Caricato {name}.",
  "sandbox.data.uploadHint":
    "Un PDF o un'immagine. Tenuto solo per le prove, quindi nessun agente parte da lì.",
  "sandbox.data.refused": "Quel file non si può usare. Usa un PDF o un'immagine.",
  "sandbox.people.title": "Persone di prova",
  "sandbox.people.hint":
    "Email, SMS e chiamate vanno solo alle persone che scegli qui. Tutti gli altri vengono trattenuti e mostrati.",
  "sandbox.people.pick": "Scegli dai tuoi contatti",
  "sandbox.people.name": "Nome",
  "sandbox.people.address": "Email o telefono",
  "sandbox.people.add": "Aggiungi",
  "sandbox.people.none": "Ancora nessuno. I messaggi vengono trattenuti e mostrati.",
  "sandbox.people.remove": "Rimuovi {name}",
  "sandbox.send.toEmail": "Dalla tua casella a {to}, e a nessun altro.",
  "sandbox.send.toSms": "Dal tuo numero a {to}, e a nessun altro.",
  "sandbox.sent.by": "Inviato a {name}, {when} ({to}).",
  "sandbox.sent.at": "Inviato, {when} ({to}).",
  "error.sandbox_running": "Questo agente è in esecuzione nella sandbox. Aspetta che finisca.",
  "error.sandbox_limit": "Hai usato le esecuzioni nella sandbox di oggi. Riprova domani.",
  // §1.243: lockdown, the locked page and locking your own account.
  "error.client_locked":
    "Questo account è bloccato mentre verifichiamo un problema di sicurezza. Ti contatteremo noi.",
  "lockdown.title": "Il tuo account è bloccato",
  "lockdown.ours":
    "Abbiamo bloccato il tuo account mentre verifichiamo un problema di sicurezza. I tuoi agenti sono fermi e nulla legge o modifica i tuoi strumenti finché non viene sbloccato. Ti contatteremo entro 24 ore.",
  "lockdown.yours":
    "Il tuo team ha bloccato questo account il {when}. I tuoi agenti sono fermi e nulla legge o modifica i tuoi strumenti finché non viene sbloccato.",
  "lockdown.reason": "Motivo: {reason}",
  "lockdown.contact": "Domande? Rispondi alla nostra email o chiedi al tuo referente Mezonas.",
  "lockdown.noteLabel": "Cosa è successo (lo vediamo noi)",
  "lockdown.unlock": "Sblocca il nostro account",
  "lockdown.unlocking": "Sblocco in corso…",
  "lockdown.unlockFailed": "Non siamo riusciti a sbloccarlo. Riprova.",
  "lockdown.resume": "Niente riparte da solo. Una volta sbloccato, riavvia ciò che ti serve.",
  "lockdown.settingsTitle": "Blocca il nostro account",
  "lockdown.settingsBody":
    "Se pensi che qualcuno abbia il tuo accesso o quello di uno strumento, blocca il tuo account. I tuoi agenti si fermano subito, nulla legge o modifica i tuoi strumenti e il tuo team vede una pagina di account bloccato finché tu o noi non lo sblocchiamo.",
  "lockdown.reasonLabel": "Cosa è successo",
  "lockdown.lock": "Blocca il nostro account",
  "lockdown.locking": "Blocco in corso…",
  "lockdown.lockFailed": "Non siamo riusciti a bloccarlo. Riprova.",
  // ── Preparare un agente (docs/agent-setup-plan.md AS5) ──
  "agentSetup.title": "Preparare {agent}",
  "agentSetup.sub": {
    one: "1 cosa, circa {minutes} minuti. In qualsiasi ordine; può fermarsi e riprendere qui.",
    other:
      "{count} cose, circa {minutes} minuti. In qualsiasi ordine; può fermarsi e riprendere qui.",
  },
  "agentSetup.subDone": "Tutto ciò che le serve da lei è fatto.",
  "agentSetup.leadAsk":
    "Si tratta soprattutto di chi fa cosa. Chieda a Sloan qualsiasi cosa non sia chiara.",
  "agentSetup.lead": "{name}, il suo referente Mezonas",
  "agentSetup.readOnly": "Risponde il suo amministratore. Lei vede a che punto è ciascuna voce.",
  "agentSetup.tickHint": "Spunti le voci per inviarle a qualcun altro.",
  "agentSetup.ticked": { one: "1 voce spuntata.", other: "{count} voci spuntate." },
  "agentSetup.tick": "Inviare «{item}» a qualcun altro",
  "agentSetup.sendThese": "Invia queste",
  "agentSetup.send": "Invia a qualcun altro",
  "agentSetup.later": "Più tardi",
  "agentSetup.done": "Fatto",
  "agentSetup.next": "Avanti",
  "agentSetup.group.trial": "Prima della prova",
  "agentSetup.group.live": "Prima dell'avvio",
  "agentSetup.group.optional": "Facoltativo",
  "agentSetup.left": "{left} di {total} da fare",
  "agentSetup.holdsNothing": "Non blocca nulla",
  "agentSetup.minutes": { one: "Circa 1 minuto", other: "Circa {count} minuti" },
  "agentSetup.adminOnly": "Solo il suo amministratore può compilarlo",
  "agentSetup.allDone": "Tutto ciò che precede la prova è fatto.",
  "agentSetup.someone": "qualcuno del suo team",
  "agentSetup.state.done": "Fatto",
  "agentSetup.state.doneBy": "Fatto da {name}, {date}",
  "agentSetup.state.doneByName": "Fatto da {name}",
  "agentSetup.state.us": "Dalla nostra chiamata: lo verifichi",
  "agentSetup.state.platform": "Impostato da noi",
  "agentSetup.state.notNeeded": "Non necessario",
  "agentSetup.state.waiting": "In attesa di {name}",
  "agentSetup.state.waitingSince": "In attesa di {name} · chiesto il {date}",
  "agentSetup.connect": "Collega",
  "agentSetup.account.yes": "Sì, siamo noi",
  "agentSetup.account.change": "No, cambiala",
  "agentSetup.pickPeople": "Scegli persone",
  "agentSetup.senders.add": "Aggiungi qualcuno",
  "agentSetup.senders.team": "Il suo team",
  "agentSetup.senders.directory": "La sua rubrica",
  "agentSetup.senders.now": {
    one: "1 persona può inviargli lavoro: {names}",
    other: "{count} persone possono inviargli lavoro: {names}",
  },
  "agentSetup.inbound.sent": "L'ho inviato",
  "agentSetup.inbound.notYet":
    "Non è ancora arrivato nulla dalle sue persone. Può volerci un minuto.",
  "agentSetup.inbound.arrived": "Arrivato da {name}, {date}",
  "agentSetup.try.open": "Provalo",
  "agentSetup.try.last": "Provato su «{title}»",
  "agentSetup.scope.open": "Leggi e firma",
  "agentSetup.scope.read": "Rileggilo",
  "agentSetup.last.title": "{agent} è pronto per la prova",
  "agentSetup.last.titleOpen": "Cosa succede ora",
  "agentSetup.last.sub": "Tutto ciò che serve da {client} è fatto.",
  "agentSetup.last.subOpen": {
    one: "Prima della prova resta aperta 1 cosa.",
    other: "Prima della prova restano aperte {count} cose.",
  },
  "agentSetup.last.heading": "Cosa succede ora",
  "agentSetup.last.start":
    "{lead} avvia la prova entro un giorno o due. Le scriveremo quando inizia.",
  "agentSetup.last.startNoLead":
    "Il suo referente Mezonas avvia la prova entro un giorno o due. Le scriveremo quando inizia.",
  "agentSetup.last.started": "La prova è iniziata.",
  "agentSetup.last.signs":
    "Durante la prova, ogni modifica che prepara attende una firma sul Desk. Nulla raggiunge i suoi strumenti prima della firma. Si aspetti le prime il giorno dopo l'inizio della prova.",
  "agentSetup.last.signsBy":
    "Durante la prova, ogni modifica che prepara attende che {names} la firmi sul Desk. Nulla raggiunge i suoi strumenti prima della firma. Si aspetti le prime il giorno dopo l'inizio della prova.",
  "agentSetup.last.end": "Alla fine della prova, decide lei se continua.",
  "agentSetup.last.back": "Torna all'elenco",
  "agentSetup.card.eyebrow": "In preparazione",
  "agentSetup.card.title": {
    one: "{agent} ha bisogno di 1 cosa da lei",
    other: "{agent} ha bisogno di {count} cose da lei",
  },
  "agentSetup.card.minutes": {
    one: "Circa 1 minuto, in qualsiasi ordine.",
    other: "Circa {count} minuti, in qualsiasi ordine.",
  },
  "agentSetup.card.lead": "{name}, il suo referente Mezonas, l'ha preparato per lei.",
  "agentSetup.card.open": "Preparalo",
  // AS6: Sloan on each setup item.
  "agentSetup.askSloan": "Chiedi a Sloan",
  "agentSetup.askSloanAbout": "Chiedi a Sloan di “{item}”",
  "agentSetup.sloanPrefill": "Che cosa significa?",
  "agentSetup.state.viaSloan": "Scelto in una conversazione con Sloan",
  "sloanPanel.about": "Su: {item} · {agent}",
  "sloanOffer.label": "Le sue scelte",
  "sloanOffer.backup": "{names}, sostituto {backups}",
  "sloanOffer.noBackup": "{names}, nessun sostituto",
  "sloanOffer.someoneElse": "Un'altra persona",
  "sloanOffer.somethingElse": "Altro",
  "sloanOffer.yes": "Sì, è giusto",
  "sloanOffer.account": "Sì, è {account}",
  "sloanOffer.settled": "Questo è fatto. Può cambiarlo nell'elenco.",
  "sloanOffer.adminOnly": "Solo il suo amministratore può sceglierlo.",
  "sloanOffer.readOnly": "Risponde un'altra persona del suo team.",
  // ── Send items to a colleague (docs/agent-setup-plan.md AS7) ──
  "agentSetup.today": "oggi",
  "agentSetup.sendCount": { one: "Invia 1 voce", other: "Invia {count} voci" },
  "agentSetup.sendAgain": "Invia di nuovo",
  "agentSetup.sent": {
    one: "Inviata 1 voce a {name}. La vedrai fatta qui.",
    other: "Inviate {count} voci a {name}. Vedrai ognuna fatta qui.",
  },
  "agentSetup.sentInvited": {
    one: "Inviata 1 voce a {name}, con un invito. La vedrai fatta qui.",
    other: "Inviate {count} voci a {name}, con un invito. Vedrai ognuna fatta qui.",
  },
  "agentSetup.sentNoEmail":
    "Non siamo riusciti a scrivere a {name} da qui. Digli che è nella sua lista.",
  "agentSetup.state.sent": "In attesa di {name} · inviato {date}",
  "agentSetup.mine.yours": {
    one: "1 di queste è stata inviata a te.",
    other: "{count} di queste sono state inviate a te.",
  },
  "agentSetup.mine.open": "Vedi solo le tue",
  "agentSetup.mine.title": "Aiuta a configurare {agent}",
  "agentSetup.mine.sub": {
    one: "{name} ti chiede 1 cosa, circa {minutes} minuti.",
    other: "{name} ti chiede {count} cose, circa {minutes} minuti.",
  },
  "agentSetup.mine.subNoOne": {
    one: "Ti è stata chiesta 1 cosa, circa {minutes} minuti.",
    other: "Ti sono state chieste {count} cose, circa {minutes} minuti.",
  },
  "agentSetup.mine.none": "Qui non ti è stato inviato nulla.",
  "agentSetup.mine.all": "Vedi tutta la lista",
  "agentSetup.mine.thanks": "Grazie",
  "agentSetup.mine.thanksName": "Grazie, {name}",
  "agentSetup.mine.seen": "{name} vede che è fatto. Non ci serve altro da te.",
  "agentSetup.mine.seenNoOne": "Il tuo team vede che è fatto. Non ci serve altro da te.",
  "agentSetup.sendSheet.only": "Vedranno solo queste voci.",
  "agentSetup.sendSheet.items": "Voci",
  "agentSetup.sendSheet.to": "A",
  "agentSetup.sendSheet.notListed": "Qualcuno che non è in elenco",
  "agentSetup.sendSheet.name": "Nome",
  "agentSetup.sendSheet.email": "Email",
  "agentSetup.sendSheet.note": "Una nota (facoltativa)",
  "agentSetup.sendSheet.preview": "L'email",
  "agentSetup.sendSheet.sendTo": "Invia a {name}",
  "agentSetup.sendSheet.sendIt": "Invia",
  "agentSetup.sendSheet.askAdminNew":
    "Chiedi a {admin} di invitarlo: solo il tuo amministratore invita qualcuno di nuovo.",
  "agentSetup.sendSheet.askAdmin":
    "Chiedi a {admin} di invitare {name}: solo il tuo amministratore invita qualcuno di nuovo.",
  "agentSetup.sendSheet.readOnly":
    "{name} qui può solo leggere, quindi non può rispondere. Il tuo amministratore può cambiarlo in Team.",
  "agentSetup.sendSheet.onlyAdmins":
    "Solo un amministratore può rispondere a {what}. Invialo a un amministratore o rispondi tu.",
  "agentSetup.sendSheet.newHelp":
    "Lo aggiungiamo alla tua rubrica come dipendente e lo invitiamo nel Mezonas di {client}.",
  "agentSetup.sendSheet.invites":
    "{name} non ha ancora un accesso. Inviando lo inviti nel Mezonas di {client} (sei l'amministratore, quindi puoi).",
  "agentSetup.sendSheet.canSignIn": "{name} può accedere.",
  "agentSetup.sendSheet.invited":
    "{name} è invitato ma non ha ancora effettuato l'accesso. Il link nell'email lo completa.",
  "agentSetup.sendSheet.role.admin": "amministratore",
  "agentSetup.sendSheet.role.team": "team",
  "agentSetup.sendSheet.role.employee": "dipendente",
  "agentSetup.sendSheet.login.yes": "può accedere",
  "agentSetup.sendSheet.login.invited": "invitato",
  "agentSetup.sendSheet.login.no": "ancora senza accesso",
};
