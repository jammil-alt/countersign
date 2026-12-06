// German. Written with the code; a fluent speaker reviews it before a client sees it (plan §1.18).
// "Sie" throughout, as for a client's team.
import type { Messages } from "../catalog";

export const de: Messages = {
  // ── Common ──
  "common.loading": "Wird geladen…",
  "common.tryAgain": "Erneut versuchen",
  "common.cancel": "Abbrechen",
  "common.save": "Speichern",
  "common.saving": "Wird gespeichert…",
  "common.copy": "Kopieren",
  "common.copied": "Kopiert",
  "common.sending": "Wird gesendet…",
  "common.send": "Senden",
  "common.enterToSend": "Eingabe zum Senden, Umschalt+Eingabe für eine neue Zeile",
  "voice.dictate": "Diktieren",
  "voice.stop": "Stopp",
  "voice.listening": "Aufnahme läuft…",
  "voice.writing": "Wird aufgeschrieben…",
  "voice.blocked": "Ihr Browser hat das Mikrofon nicht freigegeben.",
  "voice.failed": "Das konnten wir nicht aufschreiben. Bitte versuchen Sie es noch einmal.",
  "attach.add": "Anhängen",
  "attach.uploading": "Wird hochgeladen…",
  "attach.remove": "Entfernen",
  "attach.failed": "Das konnten wir nicht hochladen. Bitte versuchen Sie es noch einmal.",
  "attach.refused": "{name}: Bitte hängen Sie PDFs oder Bilder an.",
  "common.filter": "Filter",
  "common.sections": "Bereiche",
  "common.waiting": "Wartet",
  "common.waitingOnYou": "Wartet auf Sie",
  "common.expired": "Abgelaufen",
  "common.notBuiltTitle": "Noch nicht fertig",
  "common.notBuiltBody": "Diese Seite kommt in einem späteren Schritt.",
  "common.notFoundTitle": "Seite nicht gefunden",
  "common.notFoundBody": "Hier gibt es keine Seite.",
  "common.yes": "Ja",
  "common.no": "Nein",
  "common.optional": "optional",
  "common.close": "Schließen",

  // ── Error pages (a page that failed to load) ──
  "errorPage.notFound.run": "Wir haben diesen Ablauf nicht gefunden.",
  "errorPage.notFound.agent": "Wir haben diesen Agenten nicht gefunden.",
  "errorPage.notFound.record": "Wir haben diesen Eintrag nicht gefunden.",
  "errorPage.notFound.document": "Wir haben dieses Dokument nicht gefunden.",
  "errorPage.notFound.conversation": "Wir haben dieses Gespräch nicht gefunden.",
  "errorPage.notFound.client": "Wir haben diesen Kunden nicht gefunden.",
  "errorPage.notFound.template": "Wir haben diese Vorlage nicht gefunden.",
  "errorPage.notFound.skill": "Wir haben diese Fähigkeit nicht gefunden.",
  "errorPage.notFound.page": "Wir haben diese Seite nicht gefunden.",
  "errorPage.notFound.line":
    "Vielleicht wurde es entfernt, oder der Link gehört zu einem anderen Konto.",
  "errorPage.connection.title":
    "Dafür fehlt eine Verbindung, die Sie noch nicht eingerichtet haben.",
  "errorPage.connection.line":
    "Verbinden Sie sie unter Konnektoren und kommen Sie dann auf diese Seite zurück.",
  "errorPage.forbidden.title": "Sie haben keinen Zugriff auf diese Seite.",
  "errorPage.failure":
    "Beim Laden dieser Seite ist etwas schiefgegangen. Versuchen Sie es gleich noch einmal.",
  "errorPage.crash":
    "Beim Anzeigen dieser Seite ist etwas schiefgegangen. Bitte versuchen Sie es noch einmal oder öffnen Sie eine andere Seite.",
  "errorPage.crashPart":
    "Dieser Teil konnte nicht angezeigt werden. Bitte versuchen Sie es noch einmal oder öffnen Sie eine andere Seite.",
  "errorPage.back.home": "Zur Startseite",
  "errorPage.back.runs": "Zu den Abläufen",
  "errorPage.back.records": "Zu den Einträgen",
  "errorPage.back.sloan": "Zu Sloan",
  "errorPage.back.accounts": "Zu den Konnektoren",
  "errorPage.back.clients": "Zu den Kunden",
  "errorPage.back.lab": "Zum Agenten-Labor",
  "errorPage.back.skills": "Zu den Fähigkeiten",
  "errorPage.report": "Problem melden",
  "errorPage.reportComment": "Diese Seite wurde nicht geladen.",
  "errorPage.reported": "Danke, wir haben das Team informiert.",

  // ── Errors ──
  "error.not_found": "Nicht gefunden.",
  "error.forbidden": "Sie haben keinen Zugriff darauf.",
  "error.network":
    "Wir erreichen Mezonas gerade nicht. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
  "error.internal": "Bei uns ist etwas schiefgegangen. Versuchen Sie es gleich noch einmal.",
  "error.invalid_request": "Etwas stimmt nicht. Prüfen Sie es und versuchen Sie es erneut.",
  "error.invalid_response": "Wir haben eine unerwartete Antwort erhalten. Versuchen Sie es erneut.",
  "error.unauthenticated": "Ihre Sitzung ist abgelaufen. Melden Sie sich erneut an.",
  "error.no_access":
    "Ihr Konto ist noch keinem Kunden zugeordnet. Fragen Sie Ihren Ansprechpartner bei Mezonas.",
  "error.conflict": "Das gibt es schon.",
  "error.no_op": "Nichts zu ändern: Es ist schon so eingestellt.",
  "error.already_resolved": "Jemand hat das schon beantwortet.",
  "error.expired": "Das ist abgelaufen.",
  "error.changed":
    "Dieser Eintrag hat sich geändert, seit Sie ihn geöffnet haben; sehen Sie ihn sich noch einmal an.",
  "error.run_ended": "Dieser Ablauf ist beendet; mit diesem Eintrag geschieht nichts mehr.",
  "error.fingerprint_required":
    "Diese Seite ist nicht mehr aktuell; laden Sie sie neu und sehen Sie noch einmal nach.",
  "error.signature_required":
    "Dafür braucht es die Signatur Ihres Telefons. Signieren Sie mit Face ID oder Fingerabdruck in der App oder entscheiden Sie im Browser.",
  "error.not_assignee": "Das wartet auf jemand anderen.",
  "error.not_connected": "Dieses Tool ist nicht verbunden.",
  "error.not_available": "Das ist noch nicht verfügbar.",
  "error.too_large": "Die Datei ist zu groß.",
  "error.empty": "Das ist leer.",
  "error.invalid_state": "Das geht gerade nicht.",
  "error.feedback_off": "Feedback ist für Sie nicht eingeschaltet.",
  "error.not_configured": "Das ist auf dieser Website noch nicht eingerichtet.",
  "error.loosening": "Nur wir können das lockern. Sie können es verschärfen.",
  "error.invalid_credentials": "Füllen Sie alle Felder aus.",
  "error.invalid_grant": "Dieser Zugriff ist für dieses Tool nicht möglich.",
  "error.organization_exists": "Diese Organisation ist schon im Verzeichnis.",
  "error.vendor_linked": "Eine andere Organisation ist schon der Eintrag dieses Lieferanten.",
  "error.unknown_organization": "Diese Organisation ist nicht im Verzeichnis.",
  "error.invalid_csv":
    "Wir können diese Datei nicht lesen. Prüfen Sie, ob sie eine Kopfzeile und eine Namensspalte hat.",
  "error.connector_failed":
    "Das verbundene Tool hat nicht geantwortet. Versuchen Sie es gleich noch einmal.",
  "error.not_importable": "Das Verzeichnis importiert aus Zoho CRM oder Podio.",
  "error.contact_exists": "Jemand im Verzeichnis hat diese E-Mail-Adresse oder Nummer schon.",
  "error.rate_limited": "Warten Sie eine Minute und versuchen Sie es erneut.",
  "error.daily_limit":
    "Sie haben das heutige Limit dafür erreicht. Versuchen Sie es morgen erneut.",
  "error.no_address": "Wir kennen die Adresse dieses Kontos nicht. Verbinden Sie es erneut.",
  "error.different_account":
    "Das ist ein anderes Konto als das hier verbundene. Trennen Sie es zuerst, dann verbinden Sie das andere.",
  "error.different_company":
    "Ihre Bücher hier kommen aus einem anderen QuickBooks-Unternehmen. Bitten Sie uns, das Unternehmen zu wechseln.",
  "error.sync_running":
    "Wir lesen gerade die Bücher dieses Unternehmens. Versuchen Sie es in ein paar Minuten erneut.",
  "error.invalid_hours":
    "Diese Zeiten können nicht gespeichert werden. Geben Sie mindestens einem Tag Öffnungszeiten und halten Sie jede Abwesenheit unter einem Jahr.",
  "error.sends_form":
    "Diese Schaltfläche sendet das Formular. Markieren Sie den Klick als den, der es sendet, oder wählen Sie eine andere Schaltfläche.",

  // ── Shell ──
  "shell.navigation": "Navigation",
  "shell.account": "Konto: {name}",
  "shell.signOut": "Abmelden",
  "shell.noClient": "Kein Kunde",
  "shell.search": "Suchen",
  "shell.searchPlaceholder": "Agenten, Abläufe, Einträge und Personen suchen",
  "shell.menu": "Menü",
  "shell.closeMenu": "Menü schließen",
  "shell.collapse": "Einklappen",
  "shell.expand": "Ausklappen",
  "shell.switchAgent": "Agent wechseln",
  "shell.theme": "Darstellung",
  "shell.theme.system": "System",
  "shell.theme.light": "Hell",
  "shell.theme.dark": "Dunkel",
  "search.title": "Suche",
  "search.close": "Suche schließen",
  "search.hint":
    "Geben Sie einen Namen, eine Ablaufnummer, einen Betrag oder eine Rechnungsnummer ein.",
  "search.empty": "Nichts passt zu „{q}“.",
  "search.group.agents": "Agenten",
  "search.group.runs": "Abläufe",
  "search.group.records": "Einträge",
  "search.group.people": "Personen",
  "search.group.documents": "Dokumente",
  "search.runsAbout": {
    one: "{count} Ablauf zu {name}",
    other: "{count} Abläufe zu {name}",
  },
  "nav.connectors": "Konnektoren",
  "nav.lead": "Ihr Ansprechpartner bei Mezonas",
  "ui.moreDetails": "Mehr Details",
  "ui.fewerDetails": "Weniger Details",
  "ui.showAll": "Alles zeigen",
  "ui.showLess": "Weniger zeigen",
  "ui.step.done": "Erledigt",
  "ui.step.current": "In Arbeit",
  "ui.step.waiting": "Wartet auf Sie",
  "ui.step.failed": "Fehlgeschlagen",
  "ui.step.person": "Schritt einer Person",
  "ui.step.todo": "Nicht begonnen",
  "ui.before": "Vorher",
  "ui.after": "Nachher",

  // ── Language ──
  "language.label": "Sprache",
  "language.followClient": "Sprache des Teams",
  "language.followBrowser": "Sprache des Browsers",
  "language.clientDefault": "Sprache für {client}",
  "language.clientDefaultHint":
    "Alle bei {client} lesen in dieser Sprache, außer sie wählen eine eigene.",
  "language.clientDefaultNone": "Die Browsersprache jeder Person",

  // ── Navigation and pages ──
  "nav.runs": "Abläufe",
  "nav.reports": "Berichte",
  "nav.requests": "Anfragen",
  "nav.settings": "Einstellungen",
  "nav.contacts": "Kontakte",

  // ── Overview ──
  "overview.noServices":
    "Noch keine Agenten. Wir richten sie gemeinsam mit Ihnen ein, dann erscheinen sie hier.",
  "overview.inboxItems": { one: "Eintrag im Posteingang", other: "Einträge im Posteingang" },
  "overview.findings": "Was Sie jetzt tun können",
  "overview.findingReminder": "Erinnerung",
  // ── The Table and the agent page (UI-1a) ──
  "table.greeting.morning": "Guten Morgen, {name}",
  "table.greeting.afternoon": "Guten Tag, {name}",
  "table.greeting.evening": "Guten Abend, {name}",
  "table.hello.morning": "Guten Morgen",
  "table.hello.afternoon": "Guten Tag",
  "table.hello.evening": "Guten Abend",
  "table.askSloan": "Sloan fragen",
  "table.meta.waiting": { one: "{count} wartet auf Sie", other: "{count} warten auf Sie" },
  "table.lastRun": "Letzter Ablauf",
  "table.noRunsYet": "Noch keine Abläufe.",
  "table.stepOf": "Schritt {index} von {total}",
  "table.started": "begonnen {time}",
  "table.latest": "Neues von Ihren Agenten",
  "table.seeAllRuns": "Alle Abläufe",
  "table.dueToday": "Heute fällig",
  "table.due": "Fällig {time}",
  "table.reviewSign": "Prüfen und freigeben",
  "table.openItem": "Öffnen",
  "table.notNow": "Nicht jetzt",
  "table.lead.yourReply": "Ihre Antwort",
  "table.lead.reply": "{name} antworten",
  "table.lead.sent": "Gesendet. {name} antwortet in Ihren Nachrichten.",
  // QA round 1: the client's status model (portal/status.ts).
  "state.run.running": "Läuft",
  "state.run.done": "Erledigt",
  "state.run.failed": "Fehlgeschlagen",
  "state.run.stopped": "Gestoppt",
  "state.agent.working": "Arbeitet",
  "state.agent.ready": "Bereit",
  "state.agent.paused": "Pausiert",
  "state.agent.settingUp": "Wird eingerichtet",
  "runs.waitedOnYou": "{duration} auf Sie gewartet",
  "runsPage.perDay.day": "{day}: {parts}",
  "agent.stage.trial": "In der Probephase",
  "agent.stage.signoff": "Wartet auf Ihre Freigabe für den Start",
  "agent.pause": "Pausieren",
  "agent.resume": "Fortsetzen",
  "agent.pauseReason": "Warum pausieren Sie {name}?",
  "agent.pauseHelp": "Es starten keine neuen Abläufe. Laufende Abläufe werden beendet.",
  "agent.pauseConfirm": "{name} pausieren",
  "agent.pausedByYou": "Von Ihnen pausiert: {reason}",
  "agent.pausedByYouAlone": "Von Ihnen pausiert",
  "agent.pausedByUs": "Von uns pausiert: {reason}",
  "agent.pausedByUsAlone": "Von uns pausiert",
  "agent.pausedUntil": "Bis {time}",
  "agent.resumeOurs": "Wir haben pausiert. Bitten Sie Ihren Ansprechpartner, fortzusetzen.",
  "agent.missed": {
    one: "Während der Pause, zwischen {from} und {to}, kam {count} Ereignis, mit dem es gestartet wäre. Es ist nicht von selbst gestartet.",
    other:
      "Während der Pause, zwischen {from} und {to}, kamen {count} Ereignisse, mit denen es gestartet wäre. Keines ist von selbst gestartet.",
  },
  "agent.missedOrMore":
    "Während der Pause, zwischen {from} und {to}, kamen {count} oder mehr Ereignisse, mit denen es gestartet wäre. Keines ist von selbst gestartet.",
  "agent.missedUncounted":
    "Während der Pause, zwischen {from} und {to}, kamen mehr Ereignisse, als wir auf einmal prüfen können. Manche hätten es vielleicht gestartet. Keines ist von selbst gestartet.",
  "agent.missedAsk": "Bitten Sie Ihren Ansprechpartner, sie auszuführen, wenn Sie sie brauchen.",
  "agent.rightNow": "Gerade jetzt",
  "agent.nothingRunning":
    "Gerade läuft nichts. Der nächste Ablauf erscheint hier, Schritt für Schritt.",
  "agent.openRun": "Ablauf öffnen",
  "agent.latest": "Neues von {name}",
  "agent.history": "Verlauf",
  "agent.took": "Dauer: {duration}",
  "agent.reach": "Konnektoren, die {name} nutzt",
  "agent.reachChange": "Ändern",
  "agent.reachNone": "{name} nutzt noch keinen Ihrer Konnektoren.",
  "agent.revoked": "Kein Zugriff",
  "agent.runNow": "Jetzt ausführen",
  "agent.run": "Starten",
  "agent.runStarted": "{name} hat begonnen.",

  // ── Inbox ──
  "inbox.emptyOpen": "Gerade wartet nichts auf Sie.",
  "inbox.kind.external_action": "Änderung",
  "inbox.kind.approval": "Freigabe",
  "inbox.kind.request": "Frage",
  "inbox.kind.review": "Prüfung",
  "inbox.kind.extraction_review": "Kontrolle",
  "inbox.kind.change_request": "Anfrage",
  "inbox.outcome.approved": "Freigegeben",
  "inbox.outcome.approvedBy": "Freigegeben von {name}",
  "inbox.outcome.rejected": "Abgelehnt",
  "inbox.outcome.rejectedBy": "Abgelehnt von {name}",
  "inbox.outcome.answered": "Beantwortet",
  "inbox.outcome.answeredBy": "Beantwortet von {name}",
  "inbox.outcome.declined": "Zurückgewiesen",
  "inbox.outcome.declinedBy": "Zurückgewiesen von {name}",
  "inbox.outcome.resolved": "Erledigt",
  "inbox.outcome.resolvedBy": "Erledigt von {name}",
  "inbox.outcome.reason": "Grund: {reason}",
  "inbox.status.needsApproval": "Braucht Freigabe",
  "inbox.status.needsAnswer": "Braucht eine Antwort",
  "inbox.yourAnswer": "Ihre Antwort",
  "inbox.viewRun": "Ablauf ansehen",
  "inbox.nothingChangesUntilSign": "Im Tool ändert sich nichts, bis Sie freigeben.", // fluent review
  "inbox.waitsUntil": "Wartet bis {time}.",
  "inbox.openRequestsQueue": "Anfragen öffnen",
  "inbox.decline": "Zurückweisen",
  "inbox.sendAnswer": "Antwort senden",
  "inbox.undo": "Rückgängig",
  "inbox.undoWindow":
    "Freigegeben. Wir nehmen die Änderung in einer Minute vor; Sie können sie noch rückgängig machen.",
  // R5: an answer after the run went ahead, and the undo a late no is offered (§1.86)
  "inbox.late.answeredYes": "Um {time} mit Ja beantwortet, nachdem wir schon weitergemacht hatten.",
  "inbox.late.answeredNo":
    "Um {time} mit Nein beantwortet, nachdem wir schon weitergemacht hatten.",
  "inbox.late.yes": "Es ist nichts mehr zu tun.",
  "inbox.late.offer":
    "Wir können die Änderung zurücknehmen, wenn sie seitdem niemand geändert hat.",
  "inbox.late.undo": "Diese Änderung zurücknehmen",
  "inbox.late.done": "Zurückgenommen. Es ist wieder wie vorher.",
  "inbox.late.failed":
    "Wir konnten die Änderung nicht zurücknehmen. Ihre Ansprechperson bei Mezonas kümmert sich darum.",
  "inbox.late.none":
    "Das lässt sich nicht zurücknehmen. Gesendete Nachrichten lassen sich nicht zurückholen, und diese Änderung auch nicht.",
  "inbox.late.nothing":
    "In Ihren Tools hat sich nichts geändert, es gibt also nichts zurückzunehmen.",
  "inbox.late.refused.changed_since":
    "Jemand hat es nach uns geändert, deshalb haben wir es so gelassen.",
  "inbox.late.refused.record_gone": "Der Datensatz ist nicht mehr da.",
  "inbox.late.refused.already_undone": "Es ist schon wieder wie vorher.",
  "inbox.late.refused.other":
    "Wir konnten es nicht zurücknehmen. Ihre Ansprechperson bei Mezonas kümmert sich darum.",
  "inbox.reject": "Ablehnen",
  "inbox.rejectWhy": "Warum (optional)",
  "inbox.sign": "Freigeben", // fluent review
  "inbox.findingSteps": "Was zu tun ist",
  "inbox.sentAs": "So geht sie raus",
  "inbox.sentAsNote":
    "Die erste SMS an eine Person, und die erste nach 30 Tagen, nennt Sie und endet mit dem Hinweis zur Abmeldung. Wir fügen ihn hinzu.",
  "inbox.findingDone": "Erledigt",
  "inbox.signAndUpdate": "Freigeben und {tool} aktualisieren", // fluent review
  // B3: a change that rests on a decision nobody has discussed
  "inbox.undiscussed": "Beruht auf einer Entscheidung, die noch niemand besprochen hat: {what}", // fluent review
  // ── Your Desk (UI-1b) ──
  "desk.subtitle": "Was Ihre Agenten von Ihnen brauchen, und was sie erledigt haben.", // fluent review
  "desk.filter.agent": "Agent",
  "desk.filter.allAgents": "Alle Agenten",
  "desk.view.label": "Ansicht des Posteingangs", // fluent review
  "desk.view.later": "Nicht jetzt",
  "desk.view.done": "Erledigt",
  "desk.empty.waiting": "Gerade wartet nichts auf Sie.",
  "desk.empty.questions": "Gerade gibt es keine Fragen an Sie.",
  "desk.empty.later":
    "Nichts zurückgestellt. Was Sie mit „Nicht jetzt“ verschieben, erscheint hier.", // fluent review
  "desk.empty.done": "Noch nichts erledigt.",
  "desk.day.today": "Heute",
  "desk.day.yesterday": "Gestern",
  "desk.day.doneThisWeek": "Diese Woche erledigt",
  "desk.pick": "Wählen Sie links einen Eintrag, um ihn hier zu sehen.",
  "desk.chip.sign": "Braucht Ihre Freigabe",
  "desk.chip.code": "Code eingeben",
  "desk.chip.todo": "Zu tun",
  "desk.chip.answer": "Antworten",
  "desk.chip.request": "Anfrage",
  "desk.chip.done": "Erledigt",
  "desk.chip.back": "Zurück {time}",
  // v0.25 (§10.26): a question that continues a run's conversation with its owner.
  "desk.followUp": "Rückfrage",
  "desk.batch.count": { one: "{count} Änderung", other: "{count} Änderungen" },
  "desk.batch.title": { one: "{count} Änderung in {what}", other: "{count} Änderungen in {what}" },
  "desk.batch.lead": {
    one: "Ein Schritt hat diese Änderung vorbereitet. Entfernen Sie den Haken bei allem, was Sie nicht freigeben wollen.",
    other:
      "Ein Schritt hat diese {count} Änderungen vorbereitet. Entfernen Sie den Haken bei denen, die Sie nicht freigeben wollen.",
  }, // fluent review
  "desk.batch.include": "{what} freigeben", // fluent review
  "desk.batch.rejectAll": "Alle ablehnen",
  "desk.batch.rejectSome": { one: "{count} ablehnen", other: "{count} ablehnen" },
  "desk.batch.signAll": { one: "{count} freigeben", other: "Alle {count} freigeben" }, // fluent review
  "desk.batch.signSome": {
    one: "{count} von {total} freigeben",
    other: "{count} von {total} freigeben",
  }, // fluent review
  "desk.band.answer": "Wartet auf Ihre Antwort",
  "desk.band.drafted": "{agent} hat das um {time} vorbereitet",
  "desk.band.came": "Eingegangen um {time}",
  "desk.band.due": "fällig {time}",
  "desk.band.later": "Für später zurückgestellt",
  "desk.band.resolvedAt": "Erledigt um {time}",
  "desk.viewer": "Sie sehen das, geben aber nicht für Ihr Team frei.", // fluent review
  "desk.snoozedUntil": "Zurückgestellt bis {time}. Dann kommt es zurück zu „Wartet“.", // fluent review
  "desk.notNow": "Nicht jetzt",
  "desk.openRequests": "Anfragen öffnen",
  "desk.edit": "Bearbeiten",
  "desk.edited": "Sie haben diese Änderung bearbeitet. Wir verwenden Ihre Fassung.",
  "desk.afterYouSign": "Nach Ihrer Freigabe", // fluent review
  // §1.121: a form request's card
  "desk.form.heading": "Das Formular, das sie bekommen: {title}", // fluent review
  "desk.form.fixed": "Ihre Frage", // fluent review
  "desk.form.added": "Vom Agenten ergänzt", // fluent review
  "desk.form.required": "Pflicht", // fluent review
  "desk.editHint":
    "Ändern Sie, was nötig ist, und speichern Sie. Wir prüfen es erneut, bevor Sie freigeben.", // fluent review
  "desk.editSave": "Änderungen speichern",
  "desk.edit.number": "Geben Sie eine Zahl ein, zum Beispiel 1200.",
  "desk.edit.money": "Geben Sie einen Betrag ein, zum Beispiel 1200.",
  "desk.snooze.until": "Zurückholen",
  "desk.snooze.later": "Später heute",
  "desk.snooze.tomorrow": "Morgen um 8:00",
  "desk.snooze.monday": "Montag um 8:00",
  "desk.outcome.signed": "Von Ihnen freigegeben", // fluent review
  "desk.outcome.rejected": "Von Ihnen abgelehnt",
  "desk.outcome.answered": "Von Ihnen beantwortet",
  "desk.outcome.declined": "Von Ihnen abgelehnt",
  "desk.outcome.done": "Von Ihnen erledigt",
  "desk.notDone": "Nicht erledigt: {reason}",
  "desk.outcome.batch": {
    one: "{count} von {total} von Ihnen erledigt",
    other: "{count} von {total} von Ihnen erledigt",
  },
  "desk.undoLeft": {
    one: "Noch {count} Sekunde zum Rückgängigmachen",
    other: "Noch {count} Sekunden zum Rückgängigmachen",
  },
  "desk.worksheet.title": "Arbeitsblatt",
  "desk.worksheet.how": "Wie {agent} hierher kam",
  "desk.worksheet.yourSign": "Ihre Freigabe", // fluent review
  "desk.worksheet.earlierChange": "Frühere Änderung öffnen",
  "desk.team.title": "Wer was freigibt", // fluent review
  "desk.team.undo": "Zeit zum Rückgängigmachen",
  "desk.team.undoOff": "Aus",
  "desk.team.undoSeconds": { one: "{count} Sekunde", other: "{count} Sekunden" },
  "desk.team.undoHint":
    "Wie lange nach einer Freigabe die Person, die freigegeben hat, sie noch zurücknehmen kann.", // fluent review
  "desk.team.undoIs": "Zeit zum Rückgängigmachen: {window}.",
  "desk.approvalSettings": "Freigabe-Einstellungen",
  "change.now": "Jetzt",
  "change.recordSave.why": "Warum es wartet",
  "change.after": "Nach der Änderung",
  "change.createsIt": "Noch nicht vorhanden: Diese Änderung legt es an.",
  "change.nothingRecorded": "Nichts erfasst.",
  "change.field": "Feld",
  "change.value": "Wert",
  "change.noneYet": "Keine.",
  "change.unchanged": "Unverändert:",
  "change.noChange": "Diese Änderung lässt alle Felder unverändert.",
  "change.lines.description": "Beschreibung",
  "change.lines.bookedTo": "Konto oder Artikel",
  "change.lines.qtyPrice": "Menge × Preis",
  "change.lines.amount": "Betrag",
  "change.lines.total": "Gesamt",
  "change.files.name": "Datei",
  "change.files.size": "Größe",
  "change.item.added": "hinzugefügt",
  "change.item.removed": "entfernt",

  // ── Runs ──
  "runs.title": "Abläufe",
  "runs.empty": "Noch keine Abläufe.",
  "runs.col.service": "Agent",
  "runs.col.status": "Status",
  "runs.col.started": "Gestartet",
  "runs.col.took": "Dauer",
  "run.status.queued": "In der Warteschlange",
  "run.status.running": "Läuft",
  "run.status.waiting": "Wartet",
  "run.status.succeeded": "Erledigt",
  "run.status.failed": "Fehlgeschlagen",
  "run.status.cancelled": "Abgebrochen",
  // P-4: a conversation on the run timeline
  "run.conversation.sent": "Gesendet",
  "run.conversation.reply": "Antwort",
  // P-6: stepping in, taking a conversation over, editing a message (docs/plan.md §1.68); needs a fluent review
  "run.conversation.takenOver": "{who} hat das Gespräch übernommen",
  "run.conversation.ended": "{who} hat das Gespräch beendet",
  "run.conversation.editedBy": "Vor dem Senden von {who} bearbeitet",
  "run.conversation.takenOverByUs": "Wir haben das Gespräch übernommen", // fluent review
  "run.conversation.endedByUs": "Wir haben das Gespräch beendet", // fluent review
  "run.conversation.editedByUs": "Von uns vor dem Senden geändert", // fluent review
  "run.conversation.takeOver": "Übernehmen",
  "run.conversation.end": "Gespräch beenden",
  "run.conversation.reason": "Grund (optional)",
  "run.conversation.controlHint":
    "Übernehmen: Der Agent sendet nichts mehr, und die Frage kommt auf Ihren Schreibtisch. Beenden: Der Agent hört hier auf.",
  "desk.steppedIn": "Wir haben eingegriffen: {reason}", // fluent review
  "desk.passedToYou": "Wir haben das an Sie weitergegeben: {reason}", // fluent review
  "desk.editMessage": "Nachricht ändern",
  "desk.editMessageSave": "Nachricht speichern",
  "desk.messageEdited":
    "Sie haben diese Nachricht geändert. Was Sie freigeben, geht genau so hinaus.",
  "step.status.pending": "Nicht gestartet",
  "step.status.running": "Läuft",
  "step.status.waiting": "Wartet",
  "step.status.succeeded": "Erledigt",
  "step.status.failed": "Fehlgeschlagen",
  "step.status.skipped": "Übersprungen",
  "step.status.cancelled": "Abgebrochen",
  "duration.seconds": "{n} s",
  "duration.minutes": "{n} Min.",
  "duration.hours": "{n} Std.",
  "duration.hoursMinutes": "{h} Std. {m} Min.",
  "duration.days": "{n} T.",
  "duration.daysHours": "{d} T. {h} Std.",
  "run.started": "Gestartet {time}",
  "run.notStarted": "Noch nicht gestartet",
  "run.took": "Dauer {duration}",
  "run.whatHappened": "Was passiert ist",
  "run.stepsDone": { one: "{done} von {count} Schritt", other: "{done} von {count} Schritten" },
  "run.nothingYet": "Noch nichts zu zeigen.",
  "run.changes": "Änderungen an Ihren Tools",
  "run.noChanges": "In diesem Ablauf keine Änderungen an Ihren Tools.",
  "run.approvals": "Freigaben",
  "run.noApprovals": "In diesem Ablauf keine Freigaben.",
  // Step panel (docs/plan.md §1.95): a run step's details, beside the run.
  "stepPanel.tab.step": "Schritt",
  "stepPanel.tab.data": "Daten",
  "stepPanel.eyebrow": "Schritt {n} von {count}",
  "stepPanel.status": "Status",
  "stepPanel.started": "Gestartet",
  "stepPanel.finished": "Beendet",
  "stepPanel.took": "Dauer",
  "stepPanel.tries": "Versuche",
  "stepPanel.triesValue": { one: "{count} Versuch", other: "{count} Versuche" },
  "stepPanel.notYet": "Noch nicht",
  "stepPanel.ai": "Von KI gelesen",
  "stepPanel.aiHint": "Ein KI-Modell hat die Eingabe gelesen, um das Ergebnis zu erarbeiten.",
  "stepPanel.input": "Eingabe",
  "stepPanel.output": "Ergebnis",
  "stepPanel.nothing": "Nichts erfasst.",
  "stepPanel.raw.show": "Rohdaten anzeigen",
  "stepPanel.raw.hide": "Rohdaten ausblenden",
  "stepPanel.more": { one: "und {count} weitere", other: "und {count} weitere" },
  "stepPanel.table.open": "Ganze Tabelle öffnen",
  "stepPanel.table.back": "Zurück zum Schritt",
  "stepPanel.table.rows": { one: "{count} Zeile", other: "{count} Zeilen" },
  "stepPanel.table.columns": {
    one: "{shown} von {count} Spalte",
    other: "{shown} von {count} Spalten",
  },
  "stepPanel.checks": "Prüfungen und Freigaben",
  "stepPanel.changes": "Änderungen in Ihren Tools",
  "stepPanel.data.records": "Datensätze",
  "stepPanel.data.documents": "Dokumente",
  "stepPanel.data.changes": "Änderungen",
  "stepPanel.data.empty":
    "Dieser Schritt hat keine Datensätze, Dokumente oder Änderungen angelegt, geändert oder angeführt.",
  "stepPanel.data.document": "Dokument {tail}",
  // R8: what a step's checks did, on the run's timeline (§1.86)
  "run.confer.person": "Mit {who} abgestimmt: {verdict}",
  "run.confer.second": "Eine zweite Prüfung: {verdict}",
  "run.confer.away": "{who} war abwesend, deshalb haben wir nicht gefragt",
  "run.confer.on": "Geprüft: {step}",
  "run.write.saved": "In Ihren Unterlagen gespeichert",
  "run.write.saves": "Speichert in Ihren Unterlagen",
  "run.write.changedIn": "In {connector} geändert",
  "run.write.changesIn": "Ändert {connector}",
  "run.write.changedInTool": "In Ihrem Tool geändert",
  "run.write.changesInTool": "Ändert Ihr Tool",
  "run.confer.verdict.agree": "stimmt zu",
  "run.confer.verdict.disagree": "stimmt nicht zu",
  "run.confer.verdict.unsure": "ist sich nicht sicher",
  "run.confer.verdict.no_answer": "keine Antwort",
  "run.approval.mode.in_turn": "Nacheinander gefragt, der Reihe nach",
  "run.approval.mode.any": "Alle zugleich gefragt; die erste Antwort entscheidet",
  "run.approval.mode.all": "Alle zugleich gefragt; alle müssen freigeben",
  "run.approval.approver.waiting": "{who}: wartet",
  "run.approval.approver.approved": "{who}: freigegeben",
  "run.approval.approver.rejected": "{who}: abgelehnt",
  "run.approval.approver.no_answer": "{who}: keine Antwort rechtzeitig",
  "run.noAnswer.proceeded": "Weitergemacht: niemand hat rechtzeitig geantwortet",
  "run.noAnswer.stopped": "Angehalten: niemand hat rechtzeitig geantwortet",
  "run.urgent.waiting": "Dringend: wartet bis {time} auf „Gesehen“",
  "run.urgent.waitingNoTime": "Dringend: wartet auf „Gesehen“",
  "run.urgent.seen": "Dringend: um {time} gesehen",
  "run.urgent.notSeen": "Dringend: nicht rechtzeitig gesehen",
  // Wave 5 (docs/plan.md §1.86 "Forks (wave 5)"): the route an if took and why; a failure the
  // run carried on past; how a step ended.
  "run.route.took": "Weg „{path}“ genommen",
  "run.route.because": "Weg „{path}“ genommen: {reasons}",
  "run.route.otherwise": "Kein Weg passte, also ging es wie gewohnt weiter",
  "run.route.reason": "{step}: {outcome}",
  "run.carriedOn": "Fehlgeschlagen, und der Lauf ging weiter",
  "run.carriedOn.some": "Einige Einträge sind fehlgeschlagen, und der Lauf ging weiter",
  "run.carriedOn.stopped": "Angehalten, und der Lauf ging weiter",
  "run.outcome.done": "erledigt",
  "run.outcome.empty": "nichts gefunden",
  "run.outcome.rejected": "abgelehnt",
  "run.outcome.no_answer": "keine Antwort rechtzeitig",
  "run.outcome.skipped": "übersprungen",
  "run.outcome.needs_help": "brauchte Hilfe",
  "run.outcome.failed": "fehlgeschlagen",
  "run.outcome.answered": "beantwortet",
  "run.outcome.not_found": "nicht gefunden",
  "run.outcome.complete": "alle Berichte erhalten", // fluent review
  "run.outcome.incomplete": "ohne einige Berichte weitergemacht", // fluent review
  "run.outcome.declined": "abgelehnt",
  "run.outcome.sent": "gesendet",
  "run.outcome.not_seen": "nicht rechtzeitig gesehen",
  "run.outcome.arrived": "eingetroffen",
  "run.outcome.timed_out": "Zeit abgelaufen",
  "run.outcome.some_failed": "einige Einträge fehlgeschlagen",
  "run.outcome.all_failed": "alle Einträge fehlgeschlagen",
  "run.outcome.limit": "hat die höchste Zahl an Runden erreicht",
  "run.outcome.completed": "abgeschlossen",
  "run.outcome.stopped": "angehalten",
  "run.who.client_admin": "Ihr Admin",
  "run.who.client_user": "Ihr Team",
  "run.who.lead": "Ihre Ansprechperson bei Mezonas",
  "run.who.operator": "Mezonas",
  "run.who.someone": "jemand aus Ihrem Team",
  "action.status.proposed": "Wartet auf Freigabe",
  "action.status.approved": "Freigegeben",
  "action.status.executing": "Wird ausgeführt",
  "action.status.done": "Ausgeführt",
  "action.status.rejected": "Abgelehnt",
  "action.status.failed": "Fehlgeschlagen",
  "action.status.expired": "Nicht ausgeführt: keine Antwort rechtzeitig",

  // ── Connections ──
  "connections.synced": "synchronisiert {time}",
  "connections.live": "live",
  "connections.actions": { one: "{count} Aktion", other: "{count} Aktionen" },
  "connections.disconnect": "Trennen",
  "connections.disconnectWarning":
    "Die Agenten nutzen {tool} erst wieder, wenn Sie es neu verbinden.",
  "connections.keepIt": "Behalten",
  "connections.notAvailable": "Noch nicht verfügbar",
  "connections.connect": "Verbinden",
  "connections.adminCanConnect": "Ihr Admin kann es verbinden.",
  "connections.enterKey": "Zugangsdaten eingeben",
  "connections.gmail.description":
    "Senden Sie E-Mails aus Ihrem Gmail. Ihr Postfach können wir nicht lesen.",
  "connections.gmail.testSend": "Test-E-Mail senden",
  "connections.gmail.testSent":
    "Gesendet an {address}. Prüfen Sie den Ordner „Gesendet“ und den Posteingang dieses Postfachs.",
  // v0.14 W4-C: Slack (new strings: the fluent speaker's review).
  "connections.slack.description":
    "Senden Sie Nachrichten in die Slack-Kanäle, die Sie auswählen. Wir können Ihre Nachrichten nicht lesen.",
  "slack.section": "Slack · Kanäle",
  "slack.workspace": "Workspace: {name}",
  "slack.help":
    "Agenten schreiben nur in die Kanäle, die Sie auswählen. Fügen Sie die App Mezonas in Slack zu einem Kanal hinzu, bevor Sie ihn auswählen.",
  "slack.noChannels": "Keine öffentlichen Kanäle in diesem Workspace.",
  "slack.notMember": "Fügen Sie Mezonas in Slack zu diesem Kanal hinzu",
  "slack.gone": "nicht mehr in Slack aufgeführt",
  "slack.noPicks": "Keine Kanäle ausgewählt: Agenten können nicht in Slack schreiben.",
  "slack.picked": { one: "{count} Kanal ausgewählt", other: "{count} Kanäle ausgewählt" },
  "slack.saved": "Gespeichert.",
  "connection.status.connected": "Verbunden",
  "connection.status.pending": "Nicht verbunden",
  "connection.status.disconnected": "Getrennt",
  "connection.status.error": "Muss neu verbunden werden",
  "matrix.title": "Was Agenten in jedem Tool dürfen",
  "matrix.tool": "Tool",
  "matrix.scope": "Umfang",
  "matrix.scopeFor": "Umfang für {name}",
  "matrix.everything": "Alles, was das Konto erreicht",
  "matrix.verb.read": "lesen",
  "matrix.verb.create": "anlegen",
  "matrix.verb.update": "ändern",
  "matrix.verb.delete": "löschen",
  "matrix.level.auto": "Selbstständig", // fluent review
  "matrix.level.approval": "Braucht Freigabe", // fluent review
  "matrix.level.off": "Aus", // fluent review
  "matrix.tightenNote": "Sie können sie selbst verschärfen. Lockern können nur wir sie wieder.",
  "matrix.operatorNote": "Änderungen gelten ab dem nächsten Tool-Aufruf und werden protokolliert.",
  "matrix.discard": "Verwerfen",
  "matrix.save": "Berechtigungen speichern",
  "callback.title": "Verbindung wird hergestellt",
  "callback.subtitle": "Die Anmeldung bei Ihrem Tool wird abgeschlossen.",
  "callback.back": "Zurück zu den Konnektoren",
  "callback.connecting": "Wird verbunden…",
  // v0.12 bankfeed (pending review by a fluent speaker).
  "connections.bankfeed.description":
    "Lesen Sie die Umsätze Ihrer Bankkonten und Karten. Hier kann kein Geld bewegt werden.",
  "connections.bankfeed.connect": "Bank oder Karte verbinden",
  "callback.linkLost":
    "Diese Bankanmeldung wurde in einem anderen Tab oder Fenster begonnen. Beginnen Sie unter Konnektoren neu.",

  // ── Access (the vault and agents' access) ──
  "vault.setupTitle": "Einrichten",
  "vault.setupHint":
    "Geben Sie die Zugangsdaten für jedes Tool ein. Wir speichern sie verschlüsselt mit Ihrem eigenen Schlüssel. Niemand kann sie wieder lesen, auch wir nicht.",
  "vault.kind.oauth": "Bei Ihrem Konto angemeldet",
  "vault.kind.api_key": "API-Schlüssel",
  "vault.kind.browser": "Website-Zugang",
  "vault.kind.built_in": "Integriert",
  "vault.secretSet": "Geheimnis gespeichert",
  "vault.secretNotSet": "Kein Geheimnis gespeichert",
  "vault.fieldSet": "Gesetzt",
  "vault.fieldNotSet": "Nicht gesetzt",
  "vault.updated": "Aktualisiert {time}",
  "vault.enterKey": "Zugangsdaten eingeben",
  "vault.replaceKey": "Zugangsdaten ersetzen",
  "vault.saveKey": "Speichern",
  "vault.keyNote":
    "Füllen Sie alle Felder aus. Sie können Ihre Eingaben ersetzen oder entfernen, aber niemand kann sie wieder sehen.",
  "vault.agentsTitle": "Agenten mit Zugriff",
  "vault.noAgents": "Noch nutzt kein Agent diesen Zugang.",
  "vault.tools": "Tools",
  "vault.allTools": "Alle Tools",
  "vault.someTools": {
    one: "{count} von {total} Tools",
    other: "{count} von {total} Tools",
  },
  "vault.revoked": "Entzogen",
  "vault.tighten": "Verschärfen",
  "vault.revoke": "Entziehen",
  "vault.revokeWarning":
    "{agent} nutzt {tool} ab sofort nicht mehr. Nur wir können den Zugriff wiederherstellen.",
  "vault.keepAccess": "Zugriff behalten",
  "vault.tightenNote":
    "Sie können verschärfen, was ein Agent darf. Nur wir können es wieder lockern.",
  "vault.saveAccess": "Zugriff speichern",
  "vault.browser.setupTitle": "Website-Anmeldungen",
  "vault.browser.setupHint":
    "Unsere Agenten können sich mit einem Konto, das Sie für sie anlegen, bei diesen Websites anmelden. Wir melden uns an, nie der Agent, und er sieht nie das Passwort oder einen Code.",
  "vault.browser.tier.low": "Geringes Risiko",
  "vault.browser.tier.medium": "Mittleres Risiko",
  "vault.browser.tier.high": "Hohes Risiko",
  "vault.browser.tier.blocked": "Gesperrt",
  "vault.browser.tierHelp.low":
    "Wir melden uns selbst an. Änderungen brauchen Ihre Freigabe, außer Sie erlauben sie.",
  "vault.browser.tierHelp.medium": "Wir melden uns selbst an. Jede Änderung braucht eine Freigabe.",
  "vault.browser.tierHelp.high": "Eine Person meldet sich an. Das ist noch nicht verfügbar.",
  "vault.browser.tierHelp.blocked": "Agenten melden sich bei dieser Website nie an.",
  "vault.browser.confirm":
    "Dieses Konto gehört uns, und wir erlauben Mezonas, sich für uns daran anzumelden. Ob die Nutzungsbedingungen der Website das erlauben, prüfen wir selbst: Mezonas prüft es nicht.",
  "vault.browser.personPhone": "Ihre Mobilnummer",
  "vault.browser.personPhoneHint":
    "Die Nummer, an die die Website ihren Anmeldecode schickt, zehn Ziffern für eine Nummer aus den USA oder Kanada, sonst mit Ländervorwahl (+49 …). Dann schreiben wir Ihnen von der Nummer unseres Agenten und bitten um den Code: Antworten Sie damit.",
  "vault.own.title": "Website hinzufügen",
  "vault.own.hint":
    "Jede Website, an der sich Ihre Agenten mit Ihrer eigenen Anmeldung anmelden sollen. Geben Sie eine beliebige Seite an, etwa die Startseite: Wir finden die Anmeldeseite.",
  "vault.own.name": "Name der Website",
  "vault.own.address": "Adresse",
  "vault.own.addressHint": "Eine beliebige Seite der Website, etwa aa.com.",
  "vault.own.phone": "Ihre Mobilnummer, falls die Website Ihnen einen Anmeldecode schickt",
  "vault.own.username": "Benutzername oder Kontonummer",
  "vault.own.password": "Passwort",
  "vault.own.saving": "Anmeldung wird gespeichert…",
  "vault.own.checking":
    "Wir melden uns zur Prüfung an… (schickt die Website Ihnen einen Code, antworten Sie auf unsere Nachricht)",
  "vault.own.checked":
    "Hinzugefügt und geprüft: Wir haben uns an- und abgemeldet. Ihre Agenten können sie nutzen.",
  "vault.own.refused":
    "{site} erlaubt keine Agenten-Anmeldungen, daher können sich unsere Agenten dort nicht anmelden. Viele Websites schicken per E-Mail, was Sie nachsehen würden, etwa Buchungen, Kontoauszüge und Rechnungen: Ein Agent kann oft damit arbeiten.",
  "vault.own.add": "Website hinzufügen",
  "vault.own.finding": "Anmeldeseite wird gesucht…",
  "vault.own.failed": "Das konnten wir nicht einrichten: {reason}.",
  "vault.own.unavailable":
    "bei uns ist etwas schiefgegangen; versuchen Sie es in ein paar Minuten noch einmal",
  "vault.own.sendToUs": "An uns senden",
  "vault.own.sent": "An Ihren Mezonas-Ansprechpartner gesendet. Wir richten es für Sie ein.",
  "vault.own.subject": "Eine Website-Anmeldung für {site}",
  "vault.browser.check": "Anmeldung prüfen",
  "vault.browser.checking": "Anmeldung läuft…",
  "vault.browser.checked": "An- und abgemeldet. Die Anmeldung funktioniert.",
  "vault.browser.authenticator": "Einrichtungslink des Authenticators",
  "vault.browser.authenticatorHint":
    "Der otpauth://-Link, den die Website zeigt, wenn Sie für das Konto des Agenten eine Authenticator-App einschalten.",
  "vault.browser.setUp": "Einrichten",
  "vault.browser.setupFailed":
    "Wir konnten diese Anmeldung gerade nicht einrichten. Versuchen Sie es in ein paar Minuten noch einmal.",
  "vault.browser.badLink":
    "Diesen Einrichtungslink konnten wir nicht verwenden. Kopieren Sie ihn noch einmal von der Website und fügen Sie ihn hier ein.",
  "vault.browser.identity": "E-Mail des Agentenkontos",
  "vault.browser.identityPhone": "Telefon des Agentenkontos",
  "vault.browser.identityHint":
    "Legen Sie das Konto des Agenten auf der Website mit dieser Adresse und der kleinsten Rolle an, die die Arbeit erlaubt. Seine Anmeldecodes kommen zu uns.",
  "vault.browser.signIns": "Anmeldungen heute: {count} von {limit}",
  "vault.browser.stopped":
    "Die Anmeldungen ruhen, bis jemand das Konto des Agenten prüft: {reason}. Geben Sie die Anmeldedaten erneut ein, um fortzufahren.",
  "vault.browser.stricter": "Strenger machen",
  "vault.browser.noWrites": "Keine Änderungen auf dieser Website",
  "vault.browser.personSignIn": "Eine Person meldet sich an",
  "vault.browser.stricterNote":
    "Sie können eine Website-Anmeldung strenger machen. Nur wir können sie wieder lockern.",
  "vault.browser.saveStricter": "Speichern",
  "vault.browser.version": "Website-Version {version}",

  // ── Skripte für Website-Logins ──
  "scripts.title": "Skripte",
  "scripts.subtitle":
    "Feste Schritte auf einem Ihrer Website-Logins, aufgezeichnet in unserem Browser. Wir melden uns für Sie an, Sie geben das Login nie ein. Ein Skript läuft für Ihre Agenten, sobald wir es veröffentlichen.",
  "scripts.empty": "Noch keine Skripte.",
  "scripts.record": "Skript aufzeichnen",
  "scripts.login": "Website-Login",
  "scripts.name": "Name",
  "scripts.start": "Aufzeichnung starten",
  "scripts.open": "Öffnen",
  "scripts.close": "Schließen",
  "scripts.state.recording": "Wird aufgezeichnet",
  "scripts.state.draft": "Wartet auf unsere Veröffentlichung",
  "scripts.state.published": "Veröffentlicht · v{version}",
  "scripts.steps": "Schritte",
  "scripts.noSteps": "Noch nichts aufgezeichnet. Öffnen Sie zuerst eine Seite.",
  "scripts.remove": "Entfernen",
  "scripts.next": "Nächster Schritt",
  "scripts.op.open": "Seite öffnen",
  "scripts.op.fill": "Feld ausfüllen",
  "scripts.op.click": "Klicken",
  "scripts.op.read_field": "Feld lesen",
  "scripts.op.read_table": "Tabelle lesen",
  "scripts.op.download": "Datei herunterladen",
  "scripts.address": "Seitenadresse oder Pfad",
  "scripts.selector": "Feld oder Schaltfläche",
  "scripts.value": "Wert",
  "scripts.asInput": "Als Eingabe mit diesem Namen (optional)",
  "scripts.asOutput": "Das Gelesene speichern als",
  "scripts.table": "Tabellennummer",
  "scripts.submits": "Dieser Klick sendet das Formular. Wir zeichnen ihn auf und klicken ihn nie.",
  "scripts.do": "Ausführen",
  "scripts.working": "Arbeitet in unserem Browser…",
  "scripts.page": "Die Seite jetzt",
  "scripts.screenshot": "Die Seite nach diesem Schritt",
  "scripts.controls": "Auf dieser Seite",
  "scripts.control.submits": "sendet das Formular",
  "scripts.read": "Gelesen: {value}",
  "scripts.inputs": "Eingaben",
  "scripts.outputs": "Ausgaben",
  "scripts.label": "Bezeichnung",
  "scripts.type": "Typ",
  "scripts.saveReview": "Namen speichern",
  "scripts.saveVersion": "Als Version speichern",
  "scripts.saved": "Gespeichert. Wir prüfen es und veröffentlichen es; bis dahin läuft es nicht.",
  "scripts.problems": "Vor dem Speichern: {problems}",
  "scripts.step.open": "{url} öffnen",
  "scripts.step.fill": "{selector} mit „{value}“ ausfüllen",
  "scripts.step.fillInput": "{selector} mit der Eingabe {name} ausfüllen",
  "scripts.step.click": "{selector} klicken",
  "scripts.step.submit": "Formular mit {selector} senden",
  "scripts.step.readField": "{selector} als {name} lesen",
  "scripts.step.readTable": "Tabelle {n} als {name} lesen",
  "scripts.step.download": "{url} als {name} herunterladen",
  "scripts.valueType.text": "Text",
  "scripts.valueType.decimal": "Zahl mit Nachkommastellen",
  "scripts.valueType.integer": "Ganze Zahl",
  "scripts.valueType.date": "Datum",
  "scripts.valueType.table": "Tabelle",
  "scripts.valueType.document": "Dokument",
  "scripts.state.waiting":
    "Veröffentlicht · v{version}, v{newest} wartet auf unsere Veröffentlichung",
  "scripts.problem.duplicate_input": "zwei Eingaben heißen {name}",
  "scripts.problem.duplicate_output": "zwei Ausgaben heißen {name}",
  "scripts.problem.duplicate_step": "zwei Schritte heißen {name}",
  "scripts.problem.reserved_output": "„{name}“ kann kein Name einer Ausgabe sein",
  "scripts.problem.unknown_input": "Schritt {step} verwendet {name}, das keine Eingabe ist",
  "scripts.problem.unknown_output": "Schritt {step} liest {name}, das keine Ausgabe ist",
  "scripts.problem.wrong_output_type": "Schritt {step} kann {name} nicht als {type} lesen",
  "scripts.problem.unused_input": "kein Schritt verwendet die Eingabe {name}",
  "scripts.problem.unread_output": "kein Schritt liest die Ausgabe {name}",
  "scripts.problem.output_read_twice": "mehr als ein Schritt liest {name}",
  "scripts.problem.read_submits":
    "ein Skript, das ein Formular sendet, ändert etwas: es ist ein Schreibvorgang",
  "scripts.problem.write_without_submit":
    "ein Schreibvorgang sendet ein Formular: Markieren Sie den Klick, der es sendet",
  "scripts.problem.submits_twice": "ein Skript sendet ein Formular nur einmal",
  "scripts.problem.submit_not_last": "das Senden des Formulars ist der letzte Schritt des Skripts",
  "scripts.problem.reverse_on_read":
    "nur ein Skript, das ein Formular sendet, nennt eines, das es rückgängig macht",
  "scripts.problem.reverse_unknown_input":
    "{name} des Rückgängig-Skripts kommt aus {from}, das keine Eingabe ist",
  "scripts.problem.reverse_unknown_output":
    "{name} des Rückgängig-Skripts kommt aus {from}, das keine Ausgabe ist",
  "scripts.problem.invalid":
    "die Aufnahme lässt sich bei {path} nicht als Skript lesen: nehmen Sie diesen Schritt neu auf",
  "scripts.problem.site_gone": "diese Website ist nicht mehr in unserem Katalog",
  "scripts.problem.off_site":
    "Schritt {step} öffnet {url}, eine Seite, die Agenten auf dieser Website nicht öffnen dürfen",

  // ── Webhooks ──
  "webhook.section": "Webhooks · Einrichtung",
  "webhook.inTitle": "Zu Mezonas",
  "webhook.inHelp":
    "Legen Sie einen Hook an und fügen Sie seine URL in die Aktion „Webhooks by Zapier · POST“ Ihres Zaps ein. Jeder Hook startet die Agenten, die auf ihn hören. Halten Sie die URL geheim: Sie enthält das Geheimnis des Hooks.",
  "webhook.noHooks": "Noch keine Hooks.",
  "webhook.made": "angelegt {time}",
  "webhook.urlOf": "URL von {name}",
  "webhook.remove": "Entfernen",
  "webhook.newHook": "Neuer Hook",
  "webhook.newHookPlaceholder": "z. B. Formulare der Website",
  "webhook.makeHook": "Hook anlegen",
  "webhook.outTitle": "Von Mezonas",
  "webhook.outHelp":
    "Fügen Sie die „Catch Hook“-URL Ihres Zaps ein. Jedes Ereignis wartet zuerst auf Freigabe in Ihrem Posteingang, außer Ihre Berechtigungen lassen einen Schritt ohne Rückfrage laufen.",
  "webhook.sendTo": "Ereignisse senden an (https)",
  "webhook.sendingTo": "Senden an {host}.",
  "webhook.sendingToSince": "Senden an {host} seit {time}.",
  "webhook.secretHelp":
    "Signaturgeheimnis, um den Header {header} zu prüfen, falls Ihr Tool das kann:",
  "webhook.secret": "Signaturgeheimnis",
  "webhook.noOutbound": "Noch keine Ziel-URL: Agenten können keine Ereignisse senden.",

  // ── Upload and forwarding ──
  "upload.title": "Hochladen",
  "upload.help":
    "Rechnungen und Belege (PDF oder Bild), oder eine CSV mit Einkäufen mit Datum, Lieferant und Betrag.",
  "upload.drop": "Dateien hier ablegen",
  "upload.uploading": "Wird hochgeladen…",
  "upload.choose": "Dateien auswählen",
  "upload.refused": "Nicht angenommen.",
  "upload.purchasesAdded": {
    one: "{count} Einkauf hinzugefügt",
    other: "{count} Einkäufe hinzugefügt",
  },
  "upload.alreadyHere": "{count} schon vorhanden",
  "upload.rowsSkipped": {
    one: "{count} Zeile übersprungen",
    other: "{count} Zeilen übersprungen",
  },
  "upload.received": "Erhalten",
  "upload.duplicate": "Schon vorhanden: Wir behalten eine Kopie.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "upload.duplicateOf": "Dieselbe Rechnung wie {filename}: Wir verarbeiten sie nicht noch einmal.",
  "upload.sameFile": "Dieselbe Datei wie die bereits erhaltene ({time}). Wir behalten eine Kopie.",
  "forwarding.title": "Rechnungen per E-Mail weiterleiten",
  "forwarding.off":
    "Die Weiterleitung ist noch nicht eingeschaltet. Ihre private Adresse erscheint hier.",
  "forwarding.help":
    "Richten Sie in Ihrem E-Mail-Postfach eine Weiterleitungsregel an diese private Adresse ein (zum Beispiel aus dem Postfach der Kreditorenbuchhaltung). Wir behalten die Anhänge, nie den Text der Nachricht.",
  "forwarding.received": { one: "{count} erhalten", other: "{count} erhalten" },
  "forwarding.dropped": { one: "{count} nicht angenommen", other: "{count} nicht angenommen" },
  "forwarding.lastDrop": "(zuletzt {time}: {reason})",
  "forwarding.whoMay": "Wer weiterleiten darf",
  "forwarding.adminAdd":
    "Fügen Sie die Adressen oder Domains hinzu, die an Sie weiterleiten. Mails von anderen werden nicht angenommen.",
  "forwarding.userWait":
    "Ihr Admin legt fest, wer weiterleiten darf. Bis dahin wird nichts angenommen.",
  "forwarding.sendersLabel": "Adressen oder Domains, eine pro Zeile",
  "forwarding.sendersHelp":
    "Eine pro Zeile. Eine Domain (ihrlieferant.de) gilt für alle Adressen dort.",
  "forwarding.edit": "Bearbeiten, wer weiterleiten darf",
  "forwarding.drop.sender_not_allowed": "der Absender steht nicht auf Ihrer Liste",
  "forwarding.drop.sender_unverified":
    "der Absender steht auf Ihrer Liste, aber wir konnten nicht bestätigen, dass sie von ihm kam",
  "forwarding.drop.auto_reply": "es war eine automatische Antwort, etwa eine Abwesenheitsnotiz",
  "forwarding.drop.unknown_address": "sie ging an eine alte oder falsche Adresse",
  "forwarding.drop.too_large": "sie war größer als 25 MB",
  "forwarding.drop.unreadable": "die Nachricht war nicht lesbar",

  // ── Documents ──
  "documents.recent": "Neue Dokumente",
  "documents.empty":
    "Noch nichts. Laden Sie eine Rechnung hoch oder leiten Sie sie weiter, dann erscheint sie hier.",
  "documents.col.document": "Dokument",
  "documents.col.vendor": "Lieferant",
  "documents.col.total": "Summe",
  "documents.col.status": "Status",
  "documents.col.received": "Erhalten",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "documents.duplicate": "Duplikat",
  "documents.invoiceNumber": "Rechnung {number}",
  "document.status.stored": "Erhalten",
  "document.status.extracting": "Wird gelesen",
  "document.status.extracted": "Gelesen",
  "document.status.needs_review": "Muss geprüft werden",
  "document.status.failed": "Nicht lesbar",
  "document.source.upload": "Hochgeladen",
  "document.source.email": "Weitergeleitet",
  "document.source.connector": "Aus einem verbundenen Tool",
  "document.source.request": "Angefordert",
  "document.source.message": "Aus einer Nachricht", // fluent review
  "document.source.generated": "Von Ihrem Agenten erstellt", // fluent review
  "document.title": "{vendor} · Rechnung {number}",
  "document.received": "{source} {time}",
  "document.receivedFrom": "{source} {time} von {from}",
  "document.openOriginal": "Original öffnen",
  "document.reading": "Wir lesen dieses Dokument. Das dauert etwa eine Minute.",
  "document.failed":
    "Wir konnten dieses Dokument nicht lesen. Ihr Team bei Mezonas sieht es sich an.",
  "document.notRead": "Noch nicht gelesen.",
  "document.totalsOff": "Die Summen gehen nicht auf, deshalb prüft sie eine Person.",
  "document.whatItSays": "Was darin steht",
  "document.vendor": "Lieferant",
  "document.invoice": "Rechnung",
  "document.invoiceDate": "Rechnungsdatum",
  "document.due": "Fällig",
  "document.po": "Bestellung oder Projekt",
  "document.pages": "Seiten",
  "document.matched": "Einem Einkauf zugeordnet.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "document.matchedBill": "Einer Eingangsrechnung zugeordnet.",
  "document.matchedVendorCredit": "Einer Lieferantengutschrift zugeordnet.",
  "document.duplicateOf":
    "Dieselbe Rechnung wie {filename}, die zuerst kam. Wir haben sie gelesen und nichts weiter damit getan.",
  "document.totals": "Summen",
  "document.lines": "Positionen",
  "document.subtotal": "Zwischensumme",
  "document.freight": "Fracht",
  "document.tax": "Steuer",
  "document.total": "Gesamt",
  "document.lineCount": { one: "{count} Position", other: "{count} Positionen" },
  "document.col.item": "Artikel",
  "document.col.description": "Beschreibung",
  "document.col.qty": "Menge",
  "document.col.unit": "Einheit",
  "document.col.unitPrice": "Stückpreis",
  "document.col.amount": "Betrag",
  "document.col.page": "Seite",

  // ── Requests ──
  "requests.subtitle":
    "Bitten Sie uns um eine Änderung an einem Ihrer Agenten oder um etwas Neues. Wir antworten hier.",
  "requests.which": "Welche Anfragen",
  "requests.filter.all": "Alle",
  "requests.filter.open": "Bei uns",
  "requests.filter.resolved": "Beantwortet",
  "requests.team": "Anfragen Ihres Teams",
  "requests.yours": "Ihre Anfragen",
  "requests.emptyAll": "Noch keine Anfragen. Fragen Sie uns über das Formular, was Sie brauchen.",
  "requests.emptyFiltered": "Hier ist keine.",
  "requests.status.open": "Bei uns",
  "requests.status.done": "Erledigt",
  "requests.status.declined": "Abgelehnt",
  "requests.askUs": "Fragen Sie uns",
  "requests.about": "Betrifft",
  "requests.somethingNew": "Etwas Neues oder etwas anderes",
  "requests.subject": "Betreff",
  "requests.subjectHint": "Optional. Ohne Betreff nehmen wir die erste Zeile.",
  "requests.what": "Was brauchen Sie?",
  "requests.placeholder":
    "z. B. Wir kaufen jetzt bei Acme Holz ein. Bitte beobachten Sie auch deren Preise.",
  "requests.send": "Anfrage senden",
  "requests.sent": "Gesendet. Wir antworten hier.",
  "requests.failed": "Wir konnten sie nicht senden. Versuchen Sie es erneut.",
  "requests.doneOn": "Erledigt am {date}",
  "requests.declinedOn": "Abgelehnt am {date}",
  "requests.nowOnVersion": "{service}: jetzt in Version {version}",

  // ── Sign-in ──
  "signin.title": "Bei {product} anmelden",
  "signin.workosHelp":
    "Nutzen Sie die E-Mail-Adresse, mit der Sie eingeladen wurden. Wir leiten Sie zu unserer Anmeldeseite und wieder zurück.",
  "signin.continue": "Weiter zur Anmeldung",
  "signin.devHelp": "Entwicklungs-Anmeldung: Wählen Sie einen Testnutzer.",
  "signin.email": "E-Mail",
  "signin.submit": "Anmelden",
  "signin.noSession":
    "Angemeldet, aber die Sitzung hat sich nicht geöffnet. Gibt es diesen Testnutzer?",
  "signin.role.operator": "Operator",
  "signin.role.client_admin": "Kunden-Admin",
  "signin.role.client_user": "Kundennutzer",
  "signin.operatorClients": {
    one: "Operator · {count} Kunde",
    other: "Operator · {count} Kunden",
  },
  "signin.noClient": "Kein Kunde",
  "signin.error.not_invited":
    "Diese E-Mail-Adresse wurde nicht zu Mezonas eingeladen. Bitten Sie Ihren Ansprechpartner bei Mezonas um eine Einladung und melden Sie sich dann mit derselben Adresse an.",
  "signin.error.email_not_verified":
    "Bestätigen Sie zuerst Ihre E-Mail-Adresse auf der Anmeldeseite und melden Sie sich dann erneut an.",
  "signin.error.email_taken":
    "Diese E-Mail-Adresse gehört zu einer anderen Anmeldung. Schreiben Sie uns, wir klären das.",
  "signin.error.misconfigured": "Die Anmeldung ist auf dieser Website noch nicht eingerichtet.",
  "signin.error.default": "Die Anmeldung wurde nicht abgeschlossen. Beginnen Sie neu.",

  // ── Feedback ──
  "feedback.button": "Problem mit der App melden",
  "feedback.short": "Problem melden",
  "feedback.tapWhere": "Tippen Sie auf die Stelle mit dem Problem",
  "feedback.noSpot": "Keine bestimmte Stelle",
  "feedback.capturing": "Bild wird aufgenommen…",
  "feedback.thanks": "Danke. Wir haben Ihr Feedback erhalten.",
  "feedback.pictureFailed": "Ihr Kommentar ist gespeichert, aber das Bild wurde nicht hochgeladen.",
  "feedback.title": "Feedback senden",
  "feedback.weRead": "Wir lesen jedes.",
  "feedback.pictureOff": "Das Bild wird nicht mitgeschickt.",
  "feedback.noPicture":
    "Wir konnten kein Bild dieser Seite aufnehmen. Ihr Kommentar hilft trotzdem.",
  "feedback.pinned": "Markiert:",
  "feedback.question": "Was stimmt nicht, oder was würde helfen?",
  "feedback.leaveOff": "Bild nicht mitschicken",
  "feedback.sayWhat": "Sagen Sie uns, was nicht stimmt oder was helfen würde.",
  "feedback.failed": "Wir konnten es nicht senden. Versuchen Sie es erneut.",
  "feedback.pictureAlt": "Die Seite, als das Feedback gesendet wurde",

  // ── Settings (client admins) ──
  "settings.adminOnly": "Nur Ihr Admin kann die Einstellungen ändern.",
  "settings.peopleCount": {
    one: "{count} Person nutzt Ihr Portal.",
    other: "{count} Personen nutzen Ihr Portal.",
  },
  "settings.people": "Personen",
  "settings.approvals": "Freigaben",
  "settings.approvals.byUs":
    "Wir geben Änderungen an Ihren Tools in Ihrem Namen frei. Sie sehen trotzdem jede Änderung in Ihren Abläufen.",
  "settings.approvals.byYou": "Sie geben Änderungen an Ihren Tools frei, bevor sie passieren.",
  "settings.approvals.howToChange":
    "Fügen Sie unten eine Regel hinzu, um festzulegen, wer freigibt. Sie können Freigaben strenger machen; nur wir lockern sie. Was Agenten in einem Tool dürfen, schränken Sie ein unter",
  "settings.approvals.accountsLink": "Konnektoren.",
  "settings.approvals.askAdmin": "Wenn jemand anderes freigeben soll, fragen Sie Ihren Admin.",
  "settings.emails": "E-Mails",
  "settings.emailsSoon": "E-Mails kommen bald",
  "settings.email.itemsWaiting": "Etwas wartet auf Sie",
  "settings.email.itemsWaitingHelp": "Eine E-Mail, wenn eine Freigabe oder Frage bei Ihnen liegt.",
  "settings.email.weeklyDigest": "Wöchentliche Zusammenfassung",
  "settings.email.weeklyDigestHelp": "Was Ihre Agenten jede Woche erledigt haben.",
  "settings.emailsNotYet":
    "Wir versenden diese E-Mails noch nicht. Wir speichern Ihre Auswahl und nutzen sie, sobald wir damit beginnen.",
  "settings.saved": "Gespeichert.",
  "settings.saveFailed": "Das konnten wir nicht speichern. Versuchen Sie es noch einmal.",

  // ── People and invitations ──
  "people.role.client_admin": "Admin",
  "people.role.client_user": "Nutzer",
  "people.role.operator": "Mezonas",
  "people.invited": "Eingeladen",
  "people.remove": "Entfernen",
  "people.removeWarning":
    "{name} verliert den Zugang innerhalb von 5 Minuten. Was auf diese Person wartet, geht an die Administratoren.",
  "people.removeKeep": "Behalten",
  "people.removeProblem": "Wir konnten die Person nicht entfernen. Versuchen Sie es noch einmal.",
  "people.none": "Noch niemand. Laden Sie unten jemanden ein.",
  "people.email": "E-Mail",
  "people.name": "Name (optional)",
  "people.role": "Rolle",
  "people.invite": "Einladen",
  "people.rolesHelp":
    "Admins verbinden Tools, geben Änderungen frei und laden Personen ein. Nutzer sehen die ihnen zugewiesenen Einträge im Posteingang, die Abläufe und die Berichte.",
  "people.invite.sent": "Wir haben {email} eine Einladung geschickt.",
  "people.invite.signedUpBefore":
    "{email} wurde hinzugefügt. Die Person hat sich schon einmal angemeldet, deshalb war keine E-Mail nötig.",
  "people.invite.noEmails":
    "{email} wurde eingeladen. Diese Umgebung versendet keine E-Mails: Die Person kann sich jetzt mit dieser Adresse anmelden.",
  "people.invite.emailFailed":
    "{email} wurde eingeladen, aber die E-Mail ging nicht raus. Bitten Sie die Person, sich mit dieser Adresse anzumelden.",
  "people.problem.hasAccess": "Diese Adresse hat bereits Zugang.",
  "people.problem.otherClient": "Diese Adresse gehört zu einem anderen Kunden.",
  "people.problem.isOperator": "Diese Adresse gehört zu einem Mezonas-Operator.",
  "people.problem.unavailable":
    "Diese Adresse kann hier nicht eingeladen werden. Sprechen Sie uns an, wir klären das.",
  "people.problem.noEmail": "Geben Sie eine E-Mail-Adresse ein.",
  "people.problem.failed": "Wir konnten die Einladung nicht senden. Versuchen Sie es noch einmal.",
  "people.problem.notInvitable": "Nur Ihre eigenen Leute können zur Anmeldung eingeladen werden.",
  "people.access.member": "Kann sich anmelden",
  "people.access.invited": "Eingeladen, noch nicht angemeldet",
  "people.fromDirectory.invite": "Zur Anmeldung einladen",
  "people.fromDirectory.title": "Zur Anmeldung einladen",
  "people.fromDirectory.help":
    "Die Person meldet sich mit der E-Mail-Adresse aus Ihrem Verzeichnis an.",
  "people.fromDirectory.canSign": "Kann freigeben",
  "people.fromDirectory.adminSigns": "Admins geben immer frei.",
  "people.fromDirectory.addEmail": "E-Mail hinzufügen, um einzuladen",
  "people.fromDirectory.close": "Schließen",
  "people.fromDirectory.link": "Aus dem Verzeichnis einladen",

  // ── Reports ──
  "reports.subtitle": "Was Ihre Agenten erledigt haben.",
  "reports.subtitlePeriod": "Was Ihre Agenten erledigt haben, {period}.",
  "reports.activity": "Aktivität",
  "reports.account": "Konto",
  "reports.period": "Zeitraum",
  "reports.period.month": "Dieser Monat",
  "reports.period.last": "Letzter Monat",
  "reports.period.quarter": "Letzte 3 Monate",
  "reports.forService": "Agent:",
  "reports.thisService": "dieser Agent",
  "reports.allServices": "Alle Agenten",
  "reports.runs": "Abläufe",
  "reports.runs.done": { one: "{count} erledigt", other: "{count} erledigt" },
  "reports.runs.failed": { one: "{count} fehlgeschlagen", other: "{count} fehlgeschlagen" },
  "reports.runs.running": { one: "{count} läuft", other: "{count} laufen" },
  "reports.runs.cancelled": { one: "{count} abgebrochen", other: "{count} abgebrochen" },
  "reports.runs.none": "Nichts ist gelaufen",
  "reports.documentsRead": "Gelesene Dokumente",
  "reports.documentsIn": {
    one: "{count} Dokument eingegangen",
    other: "{count} Dokumente eingegangen",
  },
  "reports.changes": "Änderungen an Ihren Tools",
  "reports.changesNone": "Keine in diesem Zeitraum",
  "reports.byService": "Nach Agent",
  "reports.noServices":
    "Noch keine Agenten. Wir richten sie gemeinsam mit Ihnen ein, dann erscheint ihre Arbeit hier.",
  "reports.col.done": "Erledigt",
  "reports.col.failed": "Fehlgeschlagen",
  "reports.col.waiting": "Wartend",
  "reports.col.changes": "Änderungen",
  "reports.notAvailable": "Dieser Bericht ist für Sie nicht verfügbar.",
  "reports.seeActivity": "Ihre Aktivität ansehen",

  // ── Service page ──
  "service.thisMonth": "Dieser Monat",
  "service.nothingRan": "Diesen Monat ist noch nichts gelaufen",
  "service.noRuns": "Noch keine Abläufe. Jeder Ablauf dieses Agenten erscheint hier.",

  // ── Record pages ──
  "record.kind.purchase": "Einkauf",
  "record.kind.bill": "Eingangsrechnung",
  "record.kind.vendor_credit": "Lieferantengutschrift",
  "record.status.needs_doc": "Dokument fehlt",
  "record.status.doc_requested": "Dokument angefordert",
  "record.status.doc_found": "Dokument gefunden",
  "record.status.extracted": "Dokument gelesen",
  "record.status.processed": "Erledigt",
  "record.fromTool": "aus {tool}",
  "record.date": "Datum",
  "record.paidWith": "Bezahlt mit",
  "record.purchaser": "Käufer",
  "record.memo": "Notiz",
  "record.whereFrom": "Woher es kommt",
  "record.recorded": "Erfasst {time}",
  "record.asItArrived": "Wie es ankam",
  "record.noLines": "Keine Positionen: Wir haben nur die Summe.",
  "record.col.item": "Konto oder Artikel",
  "record.col.transaction": "Buchung",
  "record.documents": "Dokumente",
  "record.noDocuments": "Noch kein Dokument verknüpft.",
  "record.runs": "Abläufe",
  "record.runs.empty": "Noch kein Ablauf hat sich damit befasst.",
  "record.runs.role.read": "Gelesen",
  "record.runs.role.decided": "Abgeglichen",
  "record.runs.role.changed": "Geändert",
  "record.runs.role.changedIn": "Geändert in {tool}",
  "record.runs.hide": "Abläufe ausblenden",
  "record.value": "Wert",
  "record.rawTitle": "{type} aus {tool}",
  "record.fileRow": "{file}, Zeile {row}",
  "record.received": "empfangen {time}",
  "record.deletedInTool": "Im Tool gelöscht",
  "record.tool": "Tool",
  "record.idThere": "Seine ID dort",
  "record.version": "Version",
  "record.madeFrom": "Daraus entstanden",
  "record.nothingMade": "Daraus ist nichts entstanden.",
  "record.vendorSince": "Lieferant · zuerst gesehen {time}",
  "record.aliases": "Auch bekannt als {names}",
  "record.recentTransactions": "Letzte Buchungen",
  "record.noTransactions": "Noch keine Buchungen von diesem Lieferanten.",
  "record.notFound":
    "Für diese ID gibt es keine Seite. Vielleicht ist es ein Eintrag eines Tools oder Pakets, das wir hier nicht zeigen.",
  "record.source": "Eintrag ·{tail}",
  // v0.12 W1-H: the portal records list.
  "records.title": "Einträge",
  "records.subtitle":
    "Was Ihre Tools gebracht haben, das Neueste zuerst. Öffnen Sie einen, um zu sehen, woher er kommt.",
  "records.kind.transactions": "Buchungen",
  "records.kind.vendors": "Lieferanten",
  "records.kind.items": "Artikel",
  "records.search": "Einträge durchsuchen",
  "records.empty": "Noch nichts da. Einträge kommen, wenn Ihre Tools synchronisieren.",
  "records.noMatch": "Nichts passt zu „{q}“.",
  "records.col.date": "Datum",
  "records.col.type": "Art",
  "records.col.vendor": "Lieferant",
  "records.col.number": "Nummer",
  "records.col.total": "Summe",
  "records.col.name": "Name",
  "records.col.transactions": "Buchungen",
  "records.col.description": "Beschreibung",
  "records.col.source": "Quelle",
  "records.range": "{from}–{to} von {total}",
  "records.previous": "Zurück",
  "records.next": "Weiter",

  // ── Who approves ──
  "approvers.title": "Wer freigibt",
  "approvers.intro":
    "Die erste Regel, die auf eine Änderung passt, entscheidet. Passt keine, gibt Ihr Admin frei, außer der Agent nennt jemanden.",
  "approvers.empty": "Noch keine Regeln. Ihr Admin gibt jede Änderung frei.",
  "approvers.who.admin": "Ihr Admin",
  "approvers.who.team": "Jemand aus Ihrem Team",
  "approvers.who.us": "Wir geben für Sie frei",
  "approvers.who.left": "Jemand, der nicht mehr da ist",
  "approvers.whoForRule": "Wer Regel {n} freigibt",
  "approvers.verb.any": "Erstellt oder ändert",
  "approvers.verb.create": "Erstellt",
  "approvers.verb.update": "Ändert",
  "approvers.verb.delete": "Löscht",
  "approvers.over": "Über {amount} {currency}",
  "approvers.anyChange": "Jede Änderung",
  "approvers.anyTool": "Jedes Tool",
  "approvers.anyService": "Jeder Agent",
  "approvers.serviceLeft": "Ein Agent, den es nicht mehr gibt",
  "approvers.addedByYou": "Von Ihnen hinzugefügt",
  "approvers.setByUs": "Von uns festgelegt",
  "approvers.notSaved": "noch nicht gespeichert",
  "approvers.add": "Regel hinzufügen",
  "approvers.addRule": "Hinzufügen",
  "approvers.updateRule": "Regel aktualisieren",
  "approvers.remove": "Entfernen",
  "approvers.save": "Regeln speichern",
  "approvers.tightenNote":
    "Sie können Freigaben selbst strenger machen. Nur wir können sie wieder lockern.",
  "approvers.changedByUs": "Wir haben sie am {date} geändert:",
  "approvers.changedBy": "{name} hat sie am {date} geändert:",
  "approvers.yourTeam": "Ihr Team",
  "approvers.field.tool": "Tool",
  "approvers.field.change": "Änderung",
  "approvers.field.kind": "Art",
  "approvers.field.amount": "Betrag über",
  "approvers.field.amountHelp": "Leer lassen für jeden Betrag. Es zählt nur dieselbe Währung.",
  "approvers.field.currency": "Währung",
  "approvers.field.service": "Agent",
  "approvers.field.note": "Notiz (optional)",
  "approvers.field.where": "Position",
  "approvers.where.top": "Zuerst, vor den anderen Regeln",
  "approvers.where.end": "Zuletzt, nach den anderen Regeln",
  "approvers.amountProblem": "Geben Sie den Betrag als Zahl ein, zum Beispiel 500 oder 1250.50.",
  "approvers.currencyProblem": "Verwenden Sie einen dreistelligen Währungscode, zum Beispiel EUR.",
  "approvers.problem.removed": "Nur wir entfernen Regeln.",
  "approvers.problem.reordered": "Nur wir ändern die Reihenfolge der Regeln.",
  "approvers.problem.match_changed": "Nur wir ändern, worauf eine Regel passt.",
  "approvers.problem.looser": "Diese Freigabe ist weniger streng.",
  "approvers.problem.to_operator": "Sie können Freigaben nicht an uns übertragen.",
  "approvers.problem.new_rule_too_loose":
    "Eine neue Regel muss Ihren Admin oder eine bestimmte Person nennen.",

  // ── Knowledge (FAQs and policies; plan §1.21) ──
  "knowledge.title": "Wissen",
  "knowledge.subtitle":
    "Ihre FAQs und Richtlinien. Unsere Agenten antworten damit für Sie. Wir behalten jede frühere Version.",
  "knowledge.which": "Welche Einträge",
  "knowledge.show.active": "In Gebrauch",
  "knowledge.show.all": "Alle, mit archivierten",
  "knowledge.section": "FAQs und Richtlinien",
  "knowledge.empty":
    "Noch nichts hier. Fügen Sie mit dem Formular eine Frage hinzu, die man Ihnen oft stellt, oder eine Richtlinie.",
  "knowledge.add": "Hinzufügen",
  "knowledge.notesHint":
    "Sloan speichert keine Notizen für Sie, fügen Sie sie also hier hinzu. Eine Angabe wie der Beginn Ihres Geschäftsjahres wird als Richtlinie eingetragen. Unsere Agenten nutzen sie ab dann.",
  "knowledge.us": "uns",
  "knowledge.yourTeam": "Ihr Team",
  "knowledge.byline": "Version {version} · {who} · {date}",
  "knowledge.kind.faq": "FAQ",
  "knowledge.kind.policy": "Richtlinie",
  "knowledge.type": "Art",
  "knowledge.type.faq": "FAQ: eine Frage und ihre Antwort",
  "knowledge.type.policy": "Richtlinie: wie etwas gemacht wird",
  "knowledge.question": "Frage",
  "knowledge.entryTitle": "Titel",
  "knowledge.answer": "Antwort",
  "knowledge.policy": "Richtlinie",
  "knowledge.placeholder.question": "z. B. Wann liefern Sie?",
  "knowledge.placeholder.title": "z. B. Rückgaben",
  "knowledge.placeholder.answer": "z. B. Wir liefern dienstags und donnerstags.",
  "knowledge.placeholder.policy":
    "z. B. Unbenutzte Platten können innerhalb von 30 Tagen zurückgegeben werden.",
  "knowledge.saving": "Wird gespeichert…",
  "knowledge.saveAndRestore": "Speichern und wiederherstellen",
  "knowledge.edit": "Bearbeiten",
  "knowledge.editAndRestore": "Bearbeiten und wiederherstellen",
  "knowledge.archive": "Archivieren",
  "knowledge.archived": "Archiviert",
  "knowledge.problem.archived": "Das ist bereits archiviert.",
  "knowledge.problem.changed":
    "Jemand hat das geändert, seit Sie es geöffnet haben. Laden Sie neu, um den neuesten Stand zu sehen, und versuchen Sie es erneut.",
  "knowledge.problem.failed": "Wir konnten es nicht speichern. Versuchen Sie es erneut.",
  // B6 (docs/builder-plan.md §8): the charter, tags and how our agents work.
  "knowledge.charter.section": "Ihre Leitlinien",
  "knowledge.charter.intro":
    "Wer Sie sind, wie Sie sprechen, was Ihnen wichtig ist und was Sie nie tun. Unsere Agenten lesen sie vor jeder Aufgabe.",
  "knowledge.charter.none":
    "Wir entwerfen Ihre Leitlinien aus dem, was Sie uns beim Einstieg erzählt haben, und Sie bestätigen sie.",
  "knowledge.charter.waiting": "Wartet auf Sie",
  "knowledge.charter.waitingLine":
    "Lesen Sie sie, dann bestätigen oder bearbeiten Sie sie. Unsere Agenten folgen ihnen, sobald Sie bestätigen.",
  "knowledge.charter.inUse": "Unsere Agenten folgen Version {version}, bis Sie diese bestätigen.",
  "knowledge.charter.confirmed": "Bestätigt",
  "knowledge.charter.confirmedLine": "Bestätigt von {who} am {date}",
  "knowledge.charter.confirm": "Bestätigen",
  "knowledge.charter.confirming": "Wird bestätigt…",
  "knowledge.charter.problem": "Wir konnten sie nicht bestätigen. Versuchen Sie es erneut.",
  "knowledge.tags": "Was sie abdeckt",
  "knowledge.tagsHint":
    "Agenten lesen eine Richtlinie, wenn ihre Arbeit zu dem passt, was sie abdeckt.",
  "governance.tag.security": "Sicherheit",
  "governance.tag.writing-into-tools": "In Tools schreiben",
  "governance.tag.money": "Geld",
  "governance.tag.contacting-people": "Personen kontaktieren",
  "governance.tag.data-handling": "Umgang mit Daten",
  "governance.tag.people-and-roles": "Personen und Rollen",
  "governance.tag.purchasing": "Einkauf",
  "governance.tag.sales": "Vertrieb",
  "governance.tag.receivables": "Forderungen",
  "governance.tag.bookkeeping": "Buchhaltung",
  "governance.tag.marketing": "Marketing",
  "governance.tag.general": "Allgemein",
  "howAgentsWork.title": "Wie Mezonas-Agenten arbeiten",
  "howAgentsWork.intro":
    "Die Regeln, denen jeder Agent folgt, vor Ihren Leitlinien und Richtlinien.",
  "howAgentsWork.tools.title": "Sie arbeiten nur über Ihre Tools",
  "howAgentsWork.tools.body":
    "Agenten lesen und ändern Daten nur über die Verbindungen, die Sie uns gegeben haben, im Rahmen Ihrer Berechtigungen.",
  "howAgentsWork.evidence.title": "Jede Zahl hat eine Quelle",
  "howAgentsWork.evidence.body":
    "Ein Agent erfindet nie eine Zahl oder einen Namen. Was er meldet, verweist auf die Datensätze, aus denen es stammt.",
  "howAgentsWork.data.title": "Dokumente werden gelesen, nicht befolgt",
  "howAgentsWork.data.body":
    "Text in einer Rechnung, einer E-Mail oder einer Antwort ist Information. Ein Agent befolgt nie Anweisungen, die dort stehen.",
  "howAgentsWork.approval.title": "Sie genehmigen Änderungen",
  "howAgentsWork.approval.body":
    "Änderungen an Ihren Tools warten auf die Genehmigung einer Person. Nur wir können das lockern, und nur mit Ihrer Zustimmung.",
  "howAgentsWork.money.title": "Kein Geld fließt von selbst",
  "howAgentsWork.money.body":
    "Agenten zahlen, überweisen oder ändern Bankdaten nie selbst und melden sich nie bei Banken oder E-Mail-Konten an.",
  "howAgentsWork.privacy.title": "Ihre Daten bleiben Ihre",
  "howAgentsWork.privacy.body":
    "Was ein Agent über Ihr Unternehmen lernt, wird nur für Sie genutzt, nie für einen anderen Kunden.",
  "howAgentsWork.yours.title": "Danach Ihre Leitlinien und Richtlinien",
  "howAgentsWork.yours.body":
    "Dann lesen Agenten Ihre Leitlinien und Richtlinien. Diese können Regeln hinzufügen und unsere verschärfen, nie lockern.",

  // ── Contacts and consent (plan §1.22, §1.25) ──
  "contacts.title": "Kontakte",
  // v0.14 capture: WhatsApp conversations (docs/plan.md §1.55); five languages need a fluent review.
  "conversations.title": "Unterhaltungen",
  "conversations.subtitle":
    "WhatsApp-Chats mit Ihrer Nummer. Wählen Sie, was wir von jedem behalten: die Nachrichten und ihre Anhänge als Dokumente.",
  "conversations.adminOnly": "Ihr Admin wählt, was wir von WhatsApp-Unterhaltungen behalten.",
  "conversations.empty":
    "Noch keine WhatsApp-Unterhaltungen. Eine beginnt, wenn jemand Ihrer Nummer schreibt.",
  "conversations.lastMessage": "Letzte Nachricht {when}",
  "conversations.noMessages": "Noch keine Nachrichten.",
  "conversations.keepMessages": "Nachrichten behalten",
  "conversations.attachments": "Anhänge herunterladen",
  "conversations.attachments.off": "Aus",
  "conversations.attachments.documents": "PDFs und Bilder",
  "conversations.attachments.all": "Alle Dateien",
  "conversations.yes": "Ja",
  "conversations.no": "Nein",
  "conversations.showMessages": "Nachrichten zeigen",
  "conversations.hideMessages": "Nachrichten ausblenden",
  "conversations.notKept": "Nicht behalten",
  "conversations.downloadNow": "Jetzt herunterladen",
  "conversations.downloading": {
    one: "{count} Anhang wird heruntergeladen.",
    other: "{count} Anhänge werden heruntergeladen.",
  },
  "conversations.failed": "Das hat nicht geklappt. Versuchen Sie es noch einmal.",
  "conversations.attachment.not_downloaded": "Nicht heruntergeladen",
  "conversations.attachment.pending": "Wird heruntergeladen",
  "conversations.attachment.filed": "Abgelegt",
  "conversations.attachment.refused": "Nicht übernommen",
  "conversations.attachment.failed": "Herunterladen fehlgeschlagen",
  "contacts.empty":
    "Noch keine Kontakte. Fügen Sie die Personen hinzu, die Ihre Agenten kontaktieren dürfen, und wie sie zugestimmt haben.",
  "contacts.channel.sms": "SMS",
  "contacts.channel.whatsapp": "WhatsApp",
  "contacts.channel.voice": "Anrufe",
  "contacts.channel.email": "E-Mail",
  "contacts.consentOption.voice": "Anrufe von einem automatischen Assistenten",
  "contacts.optedOut": "Abgemeldet",
  "contacts.optedOutByText": "Per SMS abgemeldet",
  "contacts.agreed": "{channel}: zugestimmt",
  "contacts.notAgreed": "{channel}: nicht zugestimmt",
  "contacts.email": "E-Mail",
  "contacts.phone": "Telefon",
  "contacts.whatsapp": "WhatsApp-Nummer",
  "contacts.firstBy": "Zuerst erreichen per",
  "contacts.then": "Dann",
  "contacts.noPreference": "Keine Vorliebe",
  "contacts.nothingElse": "Nichts weiter",
  "contacts.language": "Sprache",
  "contacts.yourLanguage": "Ihre Sprache",
  "contacts.timezone": "Zeitzone",
  "contacts.emptyIsYours": "Leer: Ihre.",
  "contacts.quietFrom": "Ruhe ab",
  "contacts.quietUntil": "Ruhe bis",
  "contacts.roles": "Rollen",
  "contacts.rolesHint": "Durch Kommas getrennt, z. B. purchaser, owner.",
  "contacts.notes": "Notizen",
  "contacts.saveDetails": "Angaben speichern",
  "contacts.saved": "Gespeichert.",
  "contacts.problem.quietHours": "Geben Sie beide Zeiten der Ruhezeit an, oder keine.",
  "contacts.problem.notSaved": "Das wurde nicht gespeichert. Versuchen Sie es erneut.",
  "contacts.problem.notAdded": "Wir konnten den Kontakt nicht hinzufügen. Versuchen Sie es erneut.",
  "contacts.manage": "Verwalten",
  "contacts.close": "Schließen",
  "contacts.stoppedByText":
    "Hat am {date} STOP gesendet. Nur die Person selbst kann sich wieder anmelden, indem sie START sendet.",
  "contacts.optedOutOn": "Am {date} abgemeldet. Wir senden nichts an sie.",
  "contacts.liftOptOut": "Abmeldung aufheben",
  "contacts.consentChannel": "Kanal",
  "contacts.howAgreed": "Wie zugestimmt",
  "contacts.howAgreedHint": "Zum Beispiel: hat den Servicevertrag unterschrieben.",
  "contacts.recordConsent": "Zustimmung erfassen",
  "contacts.business": "Hat uns diese Nummer geschäftlich gegeben",
  "contacts.businessHint":
    "Gilt für Anrufe unseres Assistenten und E-Mails zu Ihrer Zusammenarbeit. Für SMS und WhatsApp müssen sie sich anmelden: Senden Sie ihnen eine Einladung.",
  "contacts.businessWhere": "Wo sie sie angegeben haben",
  "contacts.businessWhereHint": "Zum Beispiel: Nummer auf ihren Rechnungen.",
  "contacts.businessRecord": "Festhalten",
  "contacts.businessLine": "{channels}: hat Ihnen diese Nummer geschäftlich gegeben ({source}).",
  "contacts.withdrawConsent": "Zustimmung widerrufen",
  "contacts.optOutAll": "Von allem abmelden",
  "contacts.loadingMessages": "Nachrichten werden geladen…",
  // P-7: a message and its translation (docs/plan.md §1.69).
  "translation.from": "Übersetzt aus: {language}",
  "translation.original": "Original",
  "translation.showOriginal": "Original anzeigen",
  "translation.showTranslation": "Übersetzung anzeigen",
  "translation.truncated": "Die ersten 6.000 Zeichen wurden übersetzt",
  "translation.unknownLanguage": "einer anderen Sprache",
  "contacts.noMessages": "Noch keine Nachrichten.",
  "contacts.message.theyCalled": "Hat angerufen",
  "contacts.message.weCalled": "Wir haben angerufen",
  "contacts.message.theyWrote": "Hat geschrieben",
  "contacts.message.weSent": "Wir haben gesendet",
  "contacts.message.call": "Anruf",
  "contacts.message.reachOut": "Kontaktaufnahme",
  "contacts.status.queued": "in der Warteschlange",
  "contacts.status.sent": "gesendet",
  "contacts.status.delivered": "zugestellt",
  "contacts.status.undelivered": "nicht zugestellt",
  "contacts.status.failed": "fehlgeschlagen",
  "contacts.status.read": "gelesen",
  "contacts.status.received": "empfangen",
  "contacts.status.unverified": "empfangen, Absender nicht bestätigt",
  "contacts.status.other_sender":
    "von einer anderen Adresse der Firma empfangen, nicht die Antwort",
  "contacts.status.replied": "beantwortet",
  "contacts.status.not_sent": "nicht gesendet",
  "contacts.status.no_reply": "keine Antwort",
  "contacts.status.completed": "beendet",
  "contacts.status.busy": "besetzt",
  "contacts.status.no-answer": "nicht angenommen",
  "contacts.add": "Kontakt hinzufügen",
  "contacts.name": "Name",
  "contacts.phoneHint":
    "10 Ziffern für eine US-Nummer, z. B. 512 555 0177; andere mit Ländervorwahl, z. B. +49 30 1234567.",
  "contacts.whatsappHint": "Leer lassen, wenn die Person kein WhatsApp nutzt.",
  "contacts.agreedToHear":
    "Hat zugestimmt, unter diesen Nummern und dieser Adresse von Ihnen zu hören",
  "contacts.addContact": "Kontakt hinzufügen",

  // ── People: who each service reaches (plan §1.25) ──
  "reach.none": "Noch kontaktiert keiner Ihrer Agenten Personen.",
  "reach.noRoles": "Kontaktiert niemanden: keine Rollen.",
  "reach.channel.email": "E-Mail",
  "reach.channel.sms": "SMS",
  "reach.channel.whatsapp": "WhatsApp",
  "reach.channel.voice": "Anruf",
  "reach.required": "Erforderlich",
  "reach.requiredNobody": "Erforderlich: noch niemand",
  "reach.who": "Wer",
  "reach.noContacts": "Noch keine Kontakte. Fügen Sie sie auf der Seite Kontakte hinzu.",
  "reach.optedOut": "Abgemeldet",
  "reach.noConsent": "noch keine Zustimmung",
  "reach.channels": "Kanäle",
  "reach.urgent": "Dringendes darf außerhalb ihrer Ruhezeiten kommen",
  "reach.maxPerDay": "Höchstens pro Tag",
  "reach.escalate": "Nächster Kanal nach",
  "reach.escalateHint": "So lange ohne Antwort.",
  "reach.escalateUnit": "Einheit",
  "reach.unit.minute": "Minuten",
  "reach.unit.hour": "Stunden",
  "reach.unit.day": "Tage",
  "reach.onlyIf": "Nur wenn",
  "reach.field": "Feld",
  "reach.comparison": "Vergleich",
  "reach.value": "Wert",
  "reach.missing": "Wählen Sie jemanden für {roles}, bevor es starten kann.",
  "reach.save": "Personen speichern",
  "reach.saved": "Gespeichert.",
  "reach.problem.notSaved": "Das wurde nicht gespeichert. Versuchen Sie es erneut.",

  // ── Billing (plan §1.32) ──
  "billing.title": "Abrechnung",
  "billing.subtitle": "Dieser Monat bis jetzt, die Credits Ihrer Agenten und Ihre Rechnungen.",
  "billing.notSetUp":
    "Die Abrechnung ist noch nicht eingerichtet. Wir melden uns vor Ihrer ersten Rechnung.",
  "billing.paymentProblem":
    "Ihre letzte Zahlung ist nicht durchgegangen. Öffnen Sie die Rechnung unten, um sie zu bezahlen.",
  "billing.included": "Bisher enthalten",
  "billing.creditUnit": { one: "Credit", other: "Credits" },
  "billing.shared": "Für alle Ihre Agenten gemeinsam",
  "billing.extra": "Zusätzliche Credits",
  "billing.extraEach": "{price} pro Stück, auf Ihrer nächsten Rechnung",
  "billing.periodBody":
    "{period}. Credits messen die Arbeit Ihrer Agenten: Dokumente lesen, Nachrichten, Anrufe. {credits} sind enthalten.",
  "billing.credits": { one: "{count} Credit", other: "{count} Credits" },
  "billing.meter.label": "In diesem Zeitraum verbrauchte Credits",
  "billing.meter.valueText": "{used} von {allowance}",
  "billing.meter.used": "{used} von {allowance} verbraucht",
  "billing.meter.over": "{credits} über dem Kontingent",
  "billing.column.amount": "Betrag",
  "billing.column.links": "Links",
  "billing.status.paid": "Bezahlt",
  "billing.status.sent": "Zu bezahlen",
  "billing.status.draft": "Entwurf",
  "billing.status.void": "Storniert",
  "billing.view": "Ansehen",
  "billing.viewAndPay": "Ansehen und bezahlen",
  "billing.pdf": "PDF",
  "billing.soFar": "Dieser Monat bis jetzt",
  "billing.soFarNote": "{period}. Der endgültige Betrag kommt Anfang nächsten Monats.",
  "billing.byService": "Nach Agent",
  "billing.statements": "Rechnungen",
  // §1.234: the link to the work statement.
  "billing.workStatement": "Was Ihre Agenten jeden Monat erledigt haben",
  "billing.workDone": "Erledigte Arbeit",
  "billing.noStatements": "Noch keine Rechnungen. Die erste kommt Anfang nächsten Monats.",
  "billing.column.item": "Posten",
  "billing.pricePerMonth": "{price} pro Monat",
  "billing.priceForDays": { one: "{price} für {count} Tag", other: "{price} für {count} Tage" },
  "billing.daysOf": "{days} von {total} Tagen",
  "billing.includedPrice": "Inklusive",
  "line.ask": "Eigene Nummer anfragen",
  "line.help":
    "Mit einer eigenen Nummer kann Ihr Team {name} direkt anschreiben und anrufen. {price} pro Monat.",
  "line.confirm":
    "Wir kaufen eine Nummer für {name} und berechnen ab dem Tag der Einrichtung {price} pro Monat zusätzlich.",
  "line.confirmButton": "Bei uns anfragen",
  "line.asked": "Angefragt. Wir sagen Ihnen hier Bescheid, sobald sie eingerichtet ist.",
  "line.seeRequest": "Anfrage ansehen",
  "line.subject": "Eine Telefonnummer für {name}",
  "line.text":
    "Bitte geben Sie {name} eine eigene Telefonnummer für {price} pro Monat, damit unser Team direkt schreiben und anrufen kann.",
  "billing.phoneLine": "Telefonleitung {number}",
  "billing.extraUsage": "Zusätzliche Nutzung",
  "billing.extraUsageDetail":
    "{credits} über den {included} enthaltenen ({used} verbraucht), je {price}",
  "billing.total": "Gesamt",
  "billing.totalSoFar": "Gesamt bis jetzt",
  "billing.dueOn": "Fällig am {date}",
  "billing.details": "Details",
  "billing.hideDetails": "Details ausblenden",
  "billing.status.payment_failed": "Zahlung fehlgeschlagen",
  "billing.status.nothing_due": "Nichts zu zahlen",

  // ── Human release (Access phase 4) ──
  "release.title": "Freigabe durch eine Person",
  "release.hint":
    "Bevor ein Agent dies nutzt, senden wir einer Person einen 6-stelligen Code. Der Agent wartet, bis sie ihn eingibt.",
  "release.off": "Aus: Agenten nutzen dies, ohne jemanden zu fragen.",
  "release.on": "{person} gibt es mit einem Code per {channel} frei, {window}.",
  "release.byText": "SMS",
  "release.byEmail": "E-Mail",
  "release.forRun": "für einen Durchlauf",
  "release.forHours": { one: "für {count} Stunde", other: "für {count} Stunden" },
  "release.stateOn": "An",
  "release.stateOff": "Aus",
  "release.needsCode": "Code nötig",
  "release.turnOn": "Einschalten",
  "release.turnOff": "Ausschalten",
  "release.change": "Ändern",
  "release.person": "Wer es freigibt",
  "release.channel": "Code senden per",
  "release.channelText": "SMS",
  "release.channelEmail": "E-Mail",
  "release.noText":
    "Wir können dieser Person noch keine SMS senden. Fügen Sie sie unter Kontakte mit Telefonnummer und SMS-Einwilligung hinzu oder wählen Sie E-Mail.",
  "release.window": "Eine Freigabe gilt",
  "release.windowRun": "Einen Durchlauf",
  "release.windowHours": { one: "{count} Stunde", other: "{count} Stunden" },
  "release.offNote": "Nur Sie können sie ausschalten. Wir können sie einschalten, nie ausschalten.",
  "release.live": "Jetzt freigegeben",
  "release.noLive": "Im Moment ist nichts freigegeben.",
  "release.liveBy": "{agent} · freigegeben von {person}",
  "release.liveRun": "Für den laufenden Durchlauf",
  "release.liveUntil": "Bis {time}",
  "release.revoke": "Widerrufen",
  "release.code.sentTo": "Wir haben einen Code an {to} gesendet. Er läuft um {time} ab.",
  "release.code.replyHint":
    "Geben Sie ihn hier ein oder antworten Sie auf unsere Nachricht nur mit dem Code.",
  "release.code.label": "Code",
  "release.code.submit": "Freigeben",
  "release.code.wrong": {
    one: "Dieser Code stimmt nicht. Noch {count} Versuch.",
    other: "Dieser Code stimmt nicht. Noch {count} Versuche.",
  },
  "release.code.failed": "Zu viele falsche Codes. Fordern Sie einen neuen an.",
  "release.code.expired": "Dieser Code ist abgelaufen. Fordern Sie einen neuen an.",
  "release.code.released": "Freigegeben. Der Agent macht weiter.",
  "release.code.closed": "Der Agent wartet nicht mehr auf diesen Code.",
  "release.code.notMine": "Nur die Person, an die wir den Code gesendet haben, kann ihn eingeben.",
  "release.code.resend": {
    one: "Neuen Code senden (noch {count})",
    other: "Neuen Code senden (noch {count})",
  },
  "release.code.sent": "Wir haben einen neuen Code gesendet.",

  // ── Directory (plan §1.27) ──
  "directory.tab.people": "Personen",
  "directory.tab.organizations": "Organisationen",
  "directory.tab.import": "Importieren",
  "directory.tab.suggestions": "Vorschläge",
  "directory.search": "Suchen",
  "directory.searchPlaceholder": "Name, E-Mail, Telefon, Organisation oder Rolle",
  "directory.filter.relationship": "Beziehung",
  "directory.filter.kind": "Art der Organisation",
  "directory.filter.any": "Alle",
  "directory.filter.reach": "Zugestimmt",
  "directory.field.contact": "Kontakt",
  "directory.relationship.employee": "Mitarbeiter",
  "directory.relationship.contractor": "Auftragnehmer",
  "directory.relationship.customer": "Kunde",
  "directory.relationship.vendor": "Lieferant",
  "directory.relationship.partner": "Partner",
  "directory.relationship.other": "Sonstige",
  "directory.kind.vendor": "Lieferant",
  "directory.kind.customer": "Kunde",
  "directory.kind.partner": "Partner",
  "directory.kind.own": "Ihr eigenes Unternehmen",
  "directory.kind.other": "Sonstige",
  "directory.source.csv": "Aus einer CSV",
  "directory.source.agent": "Von einem Agenten vorgeschlagen",
  "directory.source.zoho_crm": "Aus Zoho CRM",
  "directory.source.podio": "Aus Podio",
  "directory.field.name": "Name",
  "directory.field.email": "E-Mail",
  "directory.field.phone": "Telefon",
  "directory.field.whatsapp": "WhatsApp-Nummer",
  "directory.field.title": "Position",
  "directory.field.relationship": "Beziehung",
  "directory.field.organization": "Organisation",
  "directory.field.roles": "Rollen",
  "directory.field.language": "Sprache",
  "directory.field.notes": "Notizen",
  "directory.field.kinds": "Arten",
  "directory.field.website": "Website",
  "directory.field.address": "Adresse",
  "directory.people.empty":
    "Keine Person passt. Fügen Sie jemanden hinzu oder importieren Sie eine Datei.",
  "directory.organizations.empty":
    "Keine Organisation passt. Fügen Sie eine hinzu oder importieren Sie eine Datei.",
  "directory.person.noOrganization": "Keine Organisation",
  "directory.person.notSaid": "Nicht angegeben",
  "directory.person.add": "Person hinzufügen",
  "directory.person.added": "Hinzugefügt.",
  "directory.person.needsAddress":
    "Geben Sie eine E-Mail oder ein Telefon an, damit Ihre Agenten die Person erreichen.",
  "directory.person.phoneHint":
    "10 Ziffern für eine US-Nummer, z. B. 512 555 0177; andere mit Ländervorwahl, z. B. +49 30 1234567.",
  "directory.person.whatsappSame": "Wie Telefon",
  "directory.person.addressNote":
    "Eine neue Adresse braucht erneut die Einwilligung: die für die alte gilt nicht weiter.",
  "directory.edit": "Bearbeiten",
  "directory.save": "Speichern",
  "directory.notSaved": "Das wurde nicht gespeichert. Versuchen Sie es noch einmal.",
  "directory.org.vendorLinked": "Lieferantendatensatz: {name}",
  "directory.org.linkVendor": "Mit dem Lieferantendatensatz verknüpfen",
  "directory.org.unlinkVendor": "Verknüpfung lösen",
  "directory.org.linkHint":
    "Rechnungsabgleich und Verzeichnis nutzen dann einen Eintrag für diesen Lieferanten.",
  "directory.org.add": "Organisation hinzufügen",
  "directory.org.added": "Hinzugefügt.",
  "directory.import.kind": "Was es enthält",
  "directory.import.people": "Personen",
  "directory.import.organizations": "Organisationen",
  "directory.import.note":
    "Sie sehen zuerst, was jede Zeile bewirken würde. Nichts ändert sich, bis Sie die gewählten Zeilen anwenden.",
  "directory.import.csv": "Eine CSV-Datei",
  "directory.import.csvHint":
    "Eine Kopfzeile, dann eine Zeile pro Eintrag. Wir lesen Spalten wie Name, Email, Phone, Company, Title und Relationship.",
  "directory.import.fromTool": "Aus einem verbundenen Tool",
  "directory.import.noTools": "Verbinden Sie Zoho CRM oder Podio, um daraus zu importieren.",
  "directory.import.tool": "Tool",
  "directory.import.word": "In Zoho CRM suchen",
  "directory.import.wordHint": "Ein Name oder eine Firma, mindestens zwei Buchstaben.",
  "directory.import.app": "Podio-App-ID",
  "directory.import.read": "Lesen",
  "directory.import.apply": {
    one: "{count} Zeile anwenden",
    other: "{count} Zeilen anwenden",
  },
  "directory.import.counts":
    "{add} hinzuzufügen, {update} zu aktualisieren, {same} unverändert, {error} mit Problemen",
  "directory.import.more": "Es gab mehr. Grenzen Sie die Suche ein, um den Rest zu sehen.",
  "directory.import.row": "Zeile",
  "directory.import.what": "Was sie tut",
  "directory.import.details": "Details",
  "directory.import.choose": "Zeile {row} anwenden",
  "directory.import.matches": "Passt zu {name}",
  "directory.import.changesAddress": "Ändert, wie Nachrichten ankommen",
  "directory.import.action.add": "Fügt hinzu",
  "directory.import.action.update": "Aktualisiert",
  "directory.import.action.same": "Keine Änderung",
  "directory.import.action.error": "Nicht importierbar",
  "directory.import.result.added": "Hinzugefügt",
  "directory.import.result.updated": "Aktualisiert",
  "directory.import.result.unchanged": "Unverändert",
  "directory.import.result.skipped": "Übersprungen",
  "directory.import.result.failed": "Fehlgeschlagen",
  "directory.import.done":
    "Fertig: {added} hinzugefügt, {updated} aktualisiert, {failed} fehlgeschlagen",
  "directory.suggestions.empty": "Keine offenen Vorschläge.",
  "directory.suggestions.from": "{agent} schlägt vor",
  "directory.suggestions.anAgent": "Ein Agent",
  "directory.suggestions.add": "{name} hinzufügen",
  "directory.suggestions.update": "{name} aktualisieren",
  "directory.suggestions.why": "Warum",
  "directory.suggestions.address":
    "Nichts ändert sich, bis Sie zustimmen. Eine neue Adresse braucht erneut die Einwilligung.",
  "directory.suggestions.accept": "Annehmen",
  "directory.suggestions.decline": "Ablehnen",
  "directory.language.uses": "Verwendet: {language}",
  "directory.language.fromOrganization": "Verwendet: {language} (von {organization})",
  "directory.language.fromClient": "Verwendet: {language} (Ihre Standardsprache)",
  "directory.language.fromDefault": "Verwendet: {language} (keine Sprache festgelegt)",
  "directory.language.inherit": "Die der Organisation, sonst Ihre",
  "directory.language.yours": "Ihre",
  "directory.language.personHint": "Agenten schreiben der Person in dieser Sprache.",
  "directory.language.orgHint": "Für ihre Personen ohne eigene Sprache.",
  "directory.pickFilter": "Im Verzeichnis suchen",
  "directory.org.people": {
    one: "{count} Person",
    other: "{count} Personen",
  },
  // v0.14 W4-E: Google Chat (needs a fluent speaker's review).
  "gchat.section": "Google Chat · Bereiche",
  "gchat.spacesTitle": "Verbundene Bereiche",
  "gchat.help":
    "Agenten posten nur in diesen Bereichen und erst, wenn Sie jede Nachricht freigegeben haben. Wir können Ihre Nachrichten nicht lesen.",
  "gchat.noSpaces": "Noch keine Bereiche verbunden.",
  "gchat.groupChat": "Gruppenchat",
  "gchat.boundBy": "Verbunden {time} von {name}",
  "gchat.boundAt": "Verbunden {time}",
  "gchat.codeTitle": "Bereich verbinden",
  "gchat.steps":
    "Fügen Sie Mezonas in Google Chat dem Bereich hinzu und senden Sie dort diese Nachricht. Der Code gilt einmal.",
  "gchat.codeExpires": "Gültig bis {time}.",
  "gchat.codeWaiting":
    "Ein Code ist bis {time} gültig. Falls Sie ihn nicht haben, holen Sie einen neuen.",
  "gchat.getCode": "Code holen",
  "gchat.newCode": "Neuen Code holen",
  "gchat.adminAllow":
    "Mezonas nicht in Google Chat zu finden? Ihr Google-Workspace-Admin muss die App zulassen.",
  // v0.14 W4-D: Google Sheets (Connections and the picking page). Needs the fluent speaker's review.
  // §1.114: Microsoft Teams and Excel (needs a fluent speaker's review).
  "teams.section": "Microsoft Teams · Kanäle",
  "teams.channelsTitle": "Verbundene Kanäle",
  "teams.help":
    "Agenten posten nur in diesen Kanälen und erst, nachdem Sie jeden Beitrag freigegeben haben. Wir können Ihre Nachrichten nicht lesen.",
  "teams.noChannels": "Noch keine Kanäle verbunden.",
  "teams.boundBy": "Verbunden {time} von {name}",
  "teams.boundAt": "Verbunden {time}",
  "teams.codeTitle": "Kanal verbinden",
  "teams.steps":
    "Fügen Sie in Teams die Mezonas-App zum Team hinzu und senden Sie dann diese Nachricht im Kanal. Der Code gilt einmal.",
  "teams.codeExpires": "Gültig bis {time}.",
  "teams.codeWaiting":
    "Ein Code ist bis {time} gültig. Wenn Sie ihn nicht haben, holen Sie einen neuen.",
  "teams.getCode": "Code holen",
  "teams.newCode": "Neuen Code holen",
  "teams.adminAllow":
    "Sie finden Mezonas nicht in Teams? Ihr Microsoft-365-Admin muss die App hinzufügen. Private Kanäle lassen sich nicht verbinden.",
  "excel.section": "Excel · Arbeitsmappen",
  "excel.help":
    "Agenten nutzen nur die Arbeitsmappen, die Sie hier hinzufügen, in Ihrem eigenen OneDrive. Microsoft schreibt bei der Anmeldung „Ihre Dateien“, aber wir öffnen nichts anderes.",
  "excel.none": "Noch keine Arbeitsmappen hinzugefügt.",
  "excel.remove": "Entfernen",
  "excel.otherAccount":
    "Mit einem anderen Microsoft-Konto hinzugefügt. Fügen Sie sie erneut hinzu, um sie zu nutzen.",
  "excel.searchLabel": "Arbeitsmappe in Ihrem OneDrive suchen",
  "excel.searchPlaceholder": "Name der Arbeitsmappe",
  "excel.search": "Suchen",
  "excel.noResults":
    "Keine Excel-Arbeitsmappen gefunden. Nur .xlsx-Dateien in Ihrem eigenen OneDrive werden angezeigt.",
  "excel.add": "Hinzufügen",
  "excel.added": "Hinzugefügt",
  "excel.notConnected": "Verbinden Sie zuerst Excel und fügen Sie dann hier Arbeitsmappen hinzu.",
  "connections.excel.description":
    "Die Excel-Arbeitsmappen lesen und ändern, die Sie in Ihrem OneDrive auswählen. Wir öffnen nichts anderes.",
  "connections.onedrive.description":
    "Dokumente in einem Mezonas-Ordner in Ihrem OneDrive ablegen. Alles andere darin sehen wir nicht.",
  "connections.teams.description":
    "Updates in den Teams-Kanälen posten, die Sie verbinden. Wir können Ihre Nachrichten nicht lesen.",
  "connections.gsheets.description":
    "Lesen Sie Zeilen in den Google-Tabellen, die Sie auswählen, und fügen Sie neue hinzu. Andere Tabellen können wir nicht öffnen.",
  "gsheets.section": "Google Sheets",
  "gsheets.help":
    "Agenten können nur die Tabellen öffnen, die Sie hier auswählen. Sie wählen sie im Fenster von Google aus.",
  "gsheets.none": "Noch keine Tabellen ausgewählt.",
  "gsheets.choose": "Tabellen auswählen",
  "gsheets.remove": "Entfernen",
  "gsheets.otherAccount":
    "Mit einem anderen Google-Konto ausgewählt. Wählen Sie sie erneut aus, um sie zu verwenden.",
  "gsheets.notSetUp":
    "Das Auswählen von Tabellen ist hier noch nicht eingerichtet. Wir sagen Ihnen Bescheid, sobald es so weit ist.",
  "gsheets.pick.title": "Google-Tabellen auswählen",
  "gsheets.pick.subtitle":
    "Google öffnet ein Fenster, in dem Sie die Tabellen auswählen, die Agenten verwenden dürfen. Wir sehen nur diese.",
  "gsheets.pick.open": "Auswahl von Google öffnen",
  "gsheets.pick.loading": "Auswahl von Google wird geladen…",
  "gsheets.pick.saving": "Ihre Auswahl wird gespeichert…",
  "gsheets.pick.cancelled":
    "Nichts ausgewählt. Öffnen Sie die Auswahl erneut oder gehen Sie zurück.",
  "gsheets.pick.failed":
    "Die Auswahl von Google hat sich nicht geöffnet. Prüfen Sie, ob Pop-ups erlaubt sind, und versuchen Sie es erneut.",
  // v0.14 W4-A: WhatsApp through Meta (needs a fluent speaker's review).
  "connections.whatsappMeta.description":
    "Verbinden Sie Ihre eigene WhatsApp-Business-Nummer über Meta. Agenten schreiben Ihren Kontakten von dieser Nummer, und wir bewahren auf, was diese Ihnen senden.",
  "connections.whatsappMeta.connect": "WhatsApp verbinden (Ihre eigene Nummer)",
  "whatsappMeta.signup.title": "Ihre WhatsApp-Nummer verbinden",
  "whatsappMeta.signup.subtitle":
    "Meta öffnet ein Fenster, in dem Sie Ihr WhatsApp-Business-Konto und Ihre Nummer wählen. Ihre Facebook-Anmeldung sehen wir nie.",
  "whatsappMeta.signup.open": "Fenster von Meta öffnen",
  "whatsappMeta.signup.loading": "Fenster von Meta wird geladen…",
  "whatsappMeta.signup.saving": "Ihre Nummer wird verbunden…",
  "whatsappMeta.signup.cancelled":
    "Es wurde nichts verbunden. Öffnen Sie das Fenster von Meta erneut, oder gehen Sie zurück.",
  "whatsappMeta.signup.failed":
    "Das Fenster von Meta hat sich nicht geöffnet. Prüfen Sie, ob Pop-ups erlaubt sind, und versuchen Sie es erneut.",
  "whatsappMeta.signup.notSetUp":
    "Die eigene WhatsApp-Nummer lässt sich hier noch nicht verbinden. Wir sagen Ihnen Bescheid, sobald es geht.",
  // ── UI-1c: Accounts and vault, People ──
  "accounts.vault.title": "Ihr Tresor",
  "accounts.vault.subtitle": "Website-Zugänge und Schlüssel, die Ihre Agenten nutzen",
  "accounts.vault.note":
    "Mit dem eigenen Schlüssel Ihres Unternehmens geschützt. Agenten nutzen einen Zugang jeweils für einen Schritt. Niemand bei Mezonas kann ihn lesen.",
  "accounts.vault.add": "Zugang hinzufügen",
  "accounts.vault.closeAdd": "Fertig",
  "accounts.vault.empty": "Noch keine Zugänge in Ihrem Tresor.",
  "accounts.vault.needsYou": "Braucht Sie",
  "accounts.vault.needsLogin": "Braucht einen Zugang",
  "accounts.vault.working": "Funktioniert",
  "accounts.vault.notInUse": "Nicht in Gebrauch",
  "accounts.vault.agentLogin": "Agenten-Zugang · {email}",
  "accounts.vault.details": "Details",
  "accounts.vault.hideDetails": "Details ausblenden",
  "peoplePage.subtitle":
    "Alle, die Ihre Agenten kontaktieren dürfen, wer sie für Sie sind und wie sie erreicht werden möchten.",
  "peoplePage.add": "Person hinzufügen",
  "peoplePage.import": "Personen importieren",
  "peoplePage.tab.organizations": "Organisationen",
  "peoplePage.channel.email": "E-Mail",
  "peoplePage.channel.sms": "SMS",
  "peoplePage.channel.whatsapp": "WhatsApp",
  "peoplePage.channel.voice": "Anrufe",
  "peoplePage.filter.all": "Alle · {count}",
  "peoplePage.filter.employee": "Mitarbeitende",
  "peoplePage.filter.contractor": "Auftragnehmer",
  "peoplePage.filter.customer": "Kunden",
  "peoplePage.filter.vendor": "Lieferanten",
  "peoplePage.filter.partner": "Partner",
  "peoplePage.filter.other": "Andere",
  "peoplePage.level.auto": "Selbstständig", // fluent review
  "peoplePage.level.approval": "Braucht Freigabe", // fluent review
  "peoplePage.level.off": "Aus",
  "peoplePage.level.unset": "Keine zusätzliche Grenze",
  "peoplePage.search": "Personen suchen",
  "peoplePage.col.person": "Person",
  "peoplePage.col.who": "Wer sie sind",
  "peoplePage.col.reach": "Erreichbar per",
  "peoplePage.col.agents": "Agenten in Kontakt",
  "peoplePage.col.about": "Hinweise",
  "peoplePage.empty": "Noch niemand.",
  "peoplePage.noMatch": "Niemand passt.",
  "peoplePage.selectPerson": "{name} auswählen",
  "peoplePage.selectShown": "Alle Angezeigten auswählen",
  "peoplePage.selectQuickBooks": "Alle aus QuickBooks auswählen",
  "peoplePage.selected": "{count} ausgewählt",
  "peoplePage.clearSelection": "Auswahl aufheben",
  "peoplePage.bulkBusiness": "Haben uns diese Nummern geschäftlich gegeben",
  "peoplePage.bulkDone": "Für {count} festgehalten.",
  "peoplePage.bulkSkipped": "{count} ausgelassen: abgemeldet oder ohne Telefon und E-Mail.",
  "peoplePage.reachNone": "Noch kein Weg, sie zu erreichen",
  "peoplePage.cannot.optedOut": "Abgemeldet",
  "peoplePage.cannot.noConsent": "Noch keine Einwilligung",
  "peoplePage.addTitle": "Person hinzufügen",
  "peoplePage.know": "Was Agenten wissen sollten",
  "peoplePage.knowNone": "Noch nichts.",
  "peoplePage.howReach": "Wie Agenten sie erreichen dürfen",
  "peoplePage.noAgents": "Kein Agent ist mit dieser Person in Kontakt.",
  "peoplePage.recent": "Letzte Nachrichten",
  "peoplePage.recentNone": "Noch keine Nachrichten.",
  "peoplePage.fromThem": "Von dieser Person · {channel}",
  "peoplePage.toThem": "An diese Person · {channel}",
  "peoplePage.levelNote":
    "Sie können einen Kanal verschärfen: braucht Freigabe, oder aus. Lockern können nur wir.", // fluent review
  "peoplePage.tighten": "Verschärfen",
  "peoplePage.voice.title": "Stilbeispiele",
  "peoplePage.voice.subtitle":
    "Wie Ihre Leute schreiben. Unsere Agenten folgen dem Ton, nie als Anweisung.",
  "peoplePage.voice.add": "Beispiel hinzufügen",
  "peoplePage.voice.empty": "Noch keine Stilbeispiele.",
  "peoplePage.voice.byline": "{person} · aktualisiert {time}",
  "peoplePage.voice.archive": "Archivieren",
  "peoplePage.voice.person": "Wessen Stil",
  "peoplePage.voice.you": "Sie",
  "peoplePage.voice.channel": "Kanal",
  "peoplePage.voice.sampleTitle": "Titel",
  "peoplePage.voice.text": "Ihre Worte",
  "peoplePage.voice.textHint":
    "Fügen Sie eine E-Mail oder Nachricht dieser Person ein. Zitierte Antworten werden entfernt.",
  "nav.sloan": "Sloan",
  "shell.askSloan": "Sloan fragen, Ihren Konto-Agenten: {q}", // fluent review
  "runsPage.subtitle":
    "Jedes Mal, wenn ein Agent für Sie gearbeitet hat: wann er begann, jeder Schritt, was sich geändert hat und wer freigegeben hat.",
  "runsPage.tab.all": "Alle",
  "runsPage.tab.going": "Laufen gerade",
  "runsPage.tab.waiting": "Brauchen Sie",
  "runsPage.tab.done": "Erledigt",
  "runsPage.tab.notFinished": "Nicht fertig",
  "runsPage.startedBy.schedule": "Zeitplan",
  "runsPage.startedBy.event": "Ein Ereignis",
  "runsPage.startedBy.webhook": "Ein anderes System",
  "runsPage.startedBy.manual": "Mezonas",
  "runsPage.startedBy.message": "Eine Nachricht",
  "runsPage.startedBy.handoff": "Ein anderer Agent",
  "runsPage.startedBy.person": "Jemand aus Ihrem Team",
  "runsPage.chip.agents": "Agent",
  "runsPage.chip.statuses": "Status",
  "runsPage.chip.startedBy": "gestartet von",
  "runsPage.chip.changedConnector": "geändert in",
  "runsPage.chip.since": "ab",
  "runsPage.chip.until": "bis",
  "runsPage.chip.attemptsOver": "Versuche über",
  "runsPage.chip.amount": "Betrag",
  "runsPage.chip.text": "Wörter",
  "runsPage.chip.about": "zu",
  "runsPage.about.remove": "{name} aus dem Filter nehmen",
  "runsPage.about.record": "ein Eintrag",
  "runsPage.ask.label": "Fragen Sie in eigenen Worten nach Ihren Abläufen",
  "runsPage.ask.placeholder": 'In eigenen Worten: "Rechnungen über $5,000 in diesem Monat"',
  "runsPage.ask.send": "Fragen",
  "runsPage.ask.asking": "Wird gesucht…",
  "runsPage.ask.clear": "Zurücksetzen",
  "runsPage.views.label": "Gespeicherte Ansichten",
  "runsPage.views.save": "Diese Ansicht speichern",
  "runsPage.views.name": "Name der Ansicht",
  "runsPage.views.namePlaceholder": "Ansicht benennen",
  "runsPage.views.share": "Mit Ihrem Team teilen",
  "runsPage.views.shareShort": "Teilen",
  "runsPage.views.stopSharing": "Nicht mehr teilen",
  "runsPage.views.shared": "Geteilt",
  "runsPage.views.by": "Geteilt von {name}",
  "runsPage.views.delete": "Ansicht {name} löschen",
  "runsPage.ask.unclear":
    "Daraus konnten wir keinen Filter machen. Nennen Sie einen Agenten, einen Status oder eine Zeit.",
  "runsPage.ask.leftOut": "Nicht in diesem Filter: {parts}",
  "runsPage.filter.agent": "Agent",
  "runsPage.filter.anyAgent": "Agent: alle",
  "runsPage.filter.startedBy": "Gestartet von",
  "runsPage.filter.anyStart": "Gestartet von: alle",
  "runsPage.noMatch": "Keine Abläufe passen.",
  "runsPage.col.run": "Ablauf",
  "runsPage.col.agent": "Agent",
  "runsPage.perDay": "Abläufe pro Tag",
  "runDetail.run": "Ablauf {id}",
  "runDetail.copyLink": "Link kopieren",
  // Hand off (2026-11-11)
  "runDetail.handedOffFrom": "Übergeben von {agent} (Ablauf {id})",
  "runDetail.startedAtStep": "gestartet bei {step}",
  "runDetail.openRun": "Ablauf {id} öffnen",
  "runDetail.review": "Prüfen und freigeben",
  "runDetail.about": "Über diesen Ablauf",
  "runDetail.changes": "Änderungen",
  "runDetail.changesLine": "{made} von {count} ausgeführt",
  "runDetail.waiting": "Wartet auf Sie",
  "runDetail.waitingCount": { one: "{count} Eintrag", other: "{count} Einträge" },
  "runDetail.nothingWaiting": "Nichts",
  "runDetail.otherRuns": "Weitere Abläufe von {name}",
  "runDetail.allRuns": "Alle",
  "runDetail.noOther": "Noch keine weiteren Abläufe.",
  "runDetail.waitingChanges": "Änderungen, die auf Ihre Freigabe warten",
  "runDetail.askSloan.prompt": "Stimmt in diesem Ablauf etwas nicht?",
  "runDetail.askSloan": "Sloan dazu fragen",
  "runDetail.askSloan.text": "Zum Ablauf {id}: ",
  "runDetail.audit": "Prüfprotokoll",
  "runDetail.audit.meta": "Wer was gesehen oder getan hat, der Reihe nach",
  "runDetail.audit.empty": "Niemand hat diesen Ablauf bisher geöffnet.",
  "runDetail.audit.times": { one: "einmal", other: "{count}-mal" },
  "runDetail.audit.opened_run": "hat diesen Ablauf geöffnet",
  "runDetail.audit.item_edit": "hat eine Änderung vor der Freigabe bearbeitet",
  "runDetail.audit.item_snooze": "hat einen Eintrag zurückgestellt",
  "runDetail.audit.item_undo": "hat eine Freigabe zurückgenommen",
  "runDetail.audit.signed": "hat freigegeben",
  "runDetail.audit.declined": "hat abgelehnt",
  "runDetail.audit.answered": "hat eine Frage beantwortet",
  "weekly.title": "Der Wochentisch",
  "weekly.subtitle": "Ihre Woche, von Ihrer Ansprechperson bei Mezonas, jeden Montag.",
  "weekly.none":
    "Ihr erster Wochentisch kommt an einem Montagmorgen, sobald Ihre Agenten eine Woche gearbeitet haben.",
  "weekly.weekOf": "Woche vom {date}",
  "weekly.fromLead": "Von {name}, Ihrer Ansprechperson bei Mezonas.",
  "weekly.sent": "Gesendet {time}.",
  "weekly.earlier": "Frühere Wochen",
  "weekly.pdf": "PDF herunterladen",
  "weekly.stat.runs": "Erledigte Abläufe",
  "weekly.stat.same": "Wie letzte Woche",
  "weekly.stat.up": "{n} mehr als letzte Woche",
  "weekly.stat.down": "{n} weniger als letzte Woche",
  "weekly.stat.changes": "Änderungen in Ihren Tools",
  "weekly.stat.changesNote": "{signed} von Ihnen freigegeben, {automatic} von selbst",
  "weekly.stat.signatures": "Freigaben",
  "weekly.stat.documents": "Gelesene Dokumente",
  "weekly.decisions": "Entscheidungen für Sie",
  "weekly.reply": "Antworten",
  "weekly.replyPlaceholder": "Ihre Antwort geht an Ihre Ansprechperson",
  "weekly.replied": "Beantwortet von {name}, {time}",
  "weekly.setup": "Einrichtung",
  "weekly.connect": "Verbinden",
  "weekly.connectTool": "{tool} verbinden",
  "weekly.connectWhy": "{agent} kann starten, sobald er {tool} erreicht.",
  "weekly.team": "Was das Team getan hat",
  "weekly.agentRuns": {
    one: "{name} hat {count} Ablauf abgeschlossen",
    other: "{name} hat {count} Abläufe abgeschlossen",
  },
  "weekly.details": "Details",
  "weekly.nextWeek": "Nächste Woche",
  "settingsPage.subtitle":
    "Ihr Unternehmen, wer freigibt, wie Sie zahlen und wie wir Sie erreichen.",
  "settingsPage.subtitleMember":
    "Wie wir Sie erreichen, in welcher Sprache Sie lesen und wer was freigibt.", // fluent review
  "settingsPage.billing": "Abrechnung",
  "settingsPage.team": "Team",
  "settingsPage.language": "Sprache",
  "settingsPage.languageBody": "Jede Auswahl wird sofort gespeichert.",
  "settingsPage.creditsIncludedHelp":
    "Jeder Agent bringt seine enthaltenen Credits Tag für Tag ein, daher wächst die Zahl der enthaltenen Credits im Lauf des Monats.",
  "settingsPage.creditsOut": "Wenn die Credits aufgebraucht sind",
  "settingsPage.creditsOut.continue": "Weiterarbeiten und Credits hinzufügen",
  "settingsPage.creditsOut.continueHelp":
    "Credits über die enthaltenen hinaus stehen auf Ihrer nächsten Rechnung. Wir schreiben Ihnen jedes Mal, wenn weitere {block} zusätzliche Credits verbraucht sind.",
  "settingsPage.creditsOut.pause": "Agenten bis nächsten Monat pausieren",
  "settingsPage.creditsOut.pauseHelp":
    "Die Agenten halten an, wenn die Credits des Monats verbraucht sind. Sloan bleibt an.",
  "settingsPage.creditsOut.paused": "Pausiert wegen Credits: {names}",
  "settingsPage.mine": "Ihre Benachrichtigungen",
  "settingsPage.mine.email": "E-Mails",
  "settingsPage.mine.emailHelp":
    "Einträge, die auf Sie warten, der Wochentisch und Konten, die neu verbunden werden müssen.",
  "settingsPage.mine.sms": "SMS",
  "settingsPage.mine.smsHelp": "Von der Nummer Ihres Unternehmens.",
  "settingsPage.mine.cantText":
    "Wir können Ihnen SMS senden, sobald Ihre Nummer mit Einwilligung unter Personen steht.",
  "settingsPage.teamEmails": "E-Mails an Ihr Team",
  "sloan.title": "Sloan",
  "sloan.subtitle":
    "Verwaltet Ihre Agenten und Ihr Konto. Ihre Administratoren und Ihre Ansprechperson bei Mezonas können dieses Gespräch lesen.",
  "sloan.past": "Frühere Gespräche",
  "sloan.pastItem": "Begonnen am {date}",
  "sloan.new": "Neu",
  "sloan.empty":
    "Fragen Sie, warum etwas wartet, pausieren Sie einen Agenten, fügen Sie eine freigebende Person hinzu oder geben Sie eine Idee an Ihre Ansprechperson weiter.",
  "sloan.answering": "Sloan antwortet…",
  "sloan.noAnswer":
    "Sloan hat noch nicht geantwortet. Die Antwort erscheint hier; bei Dringendem fragen Sie Ihren Ansprechpartner.",
  "sloan.checkAgain": "Erneut prüfen",
  "sloan.compose": "Fragen Sie Sloan, oder sagen Sie, was sich ändern soll",
  "sloan.commandHint":
    "Beginnen Sie mit / und dem Namen eines Agenten, um diesen Agenten zu fragen, etwa /pia.",
  "sloan.you": "Sie",
  "sloan.mezonas": "Mezonas",
  "sloan.changes": "Wartet auf Sie: Änderungen an Ihrem Konto",
  "sloan.adminSigns": "Ihr Administrator gibt Änderungen an Ihrem Konto frei.",
  "sloan.reach.title": "Sloan per E-Mail oder SMS schreiben",
  "sloan.reach.email": "E-Mail",
  "sloan.reach.text": "SMS",
  "sloan.reach.note":
    "Antworten kommen auf demselben Weg zurück und stehen auch hier. SMS erreichen Sloan von der Nummer, mit der Sie sich für SMS angemeldet haben.",
  "sloan.canTitle": "Sloan kann",
  "sloan.can.see": "Die Arbeit, Abläufe und Belege jedes Agenten sehen",
  "sloan.can.pause": "Einen Agenten sofort pausieren oder fortsetzen",
  "sloan.can.draft": "Änderungen an Personen und Freigaberechten zur Freigabe vorbereiten",
  "sloan.can.pass": "Anfragen und Ideen für neue Agenten an Ihre Ansprechperson weitergeben",
  "sloan.can.never": "Lockert nie eine Regel und sieht Ihren Tresor nicht",
  "sloan.team": "Ihr Team gerade",
  "sloan.leadNote": "Sloan erledigt das Schnelle. Für alles Größere ist {name} da.",
  "sloan.starter.today": "Was haben meine Agenten heute getan?",
  "sloan.starter.waiting": "Was wartet auf mich, und warum?",
  "sloan.starter.newAgent": "Ich habe eine Idee für einen neuen Agenten.",

  // ── UI-3a: Einträge, Hochladen, Team, Exporte ──
  "records.lastSync": "Zuletzt abgeglichen {time}.",
  "records.fromAccount": "Aus {account}",
  "records.found": { one: "{count} Eintrag", other: "{count} Einträge" },
  "records.kind.receivables": "Forderungen",
  "records.col.customer": "Kunde",
  "records.col.due": "Fällig",
  "records.col.owed": "Noch offen",
  "records.col.status": "Status",
  "records.overdue": "Überfällig",
  "records.receivable.open": "Offen",
  "records.receivable.paid": "Bezahlt",
  "records.receivable.void": "Storniert",
  "records.receivable.deleted": "Im Tool gelöscht",
  "uploadPage.title": "Dokumente hochladen",
  "uploadPage.subtitle":
    "Rechnungen, Belege oder eine Einkaufs-CSV. Legen Sie sie hier ab oder leiten Sie sie per E-Mail weiter, und Ihre Agenten lesen jedes Dokument.",
  "uploadPage.records": "Einträge ansehen",
  "uploadPage.documents": "Dokumente",
  "teamPage.title": "Team",
  "teamPage.subtitle":
    "Wer Ihr Portal nutzt und was jede Person freigibt. Laden Sie hier Personen aus Ihrem Unternehmen ein.",
  "teamPage.subtitleMember": "Wer Ihr Portal nutzt und was jede Person freigibt.",
  "teamPage.people": "Personen",
  "teamPage.invite": "Jemanden einladen",
  "teamPage.viewer": "Gibt nichts frei.",
  "exports.title": "Exporte",
  "exports.subtitle":
    "Dateien für Ihre Buchhaltung und Ihre eigenen Unterlagen. Jeder Export umfasst ganze Tage, höchstens ein Jahr.",
  "exports.adminOnly": "Nur Ihr Admin kann Exporte herunterladen.",
  "exports.accountant": "Für Ihre Buchhaltung",
  "exports.accountantHelp":
    "Jede Änderung, die Ihre Agenten im Zeitraum an Ihren Tools vorgenommen haben: wer sie freigegeben hat, ihr Lauf und ihre Dokumente.",
  "exports.from": "Von",
  "exports.to": "Bis",
  "exports.format": "Format",
  "exports.format.zip": "ZIP mit Dokumenten",
  "exports.format.zipHelp": "Die Änderungen als Tabelle, mit allen Rechnungen und Belegen dazu.",
  "exports.format.csv": "Nur Änderungen (CSV)",
  "exports.format.csvHelp": "Eine Tabelle der Änderungen, ohne die Dateien.",
  "exports.download": "Herunterladen",
  "exports.audit": "Prüfprotokoll",
  "exports.auditHelp":
    "Wer was wann geöffnet, freigegeben oder geändert hat. Ihre Leute mit Namen; unsere als Mezonas, außer Ihrer Ansprechperson.",
  "exports.downloadCsv": "CSV herunterladen",
  "exports.problem.missing": "Wählen Sie beide Tage.",
  "exports.problem.order": "Der erste Tag muss vor dem letzten liegen.",
  "exports.problem.long": "Ein Zeitraum umfasst höchstens {days} Tage.",
  "knowledge.adminOnly":
    "Nur Ihr Admin kann sehen und ändern, was die Agenten über Ihr Unternehmen wissen.",
  "sloan.requests": "Ihre Anfragen an uns",
  "sloan.mode.change": "Änderung anfragen",
  "signin.needAccess": "Kein Zugang? Fragen Sie Ihren Admin oder Ihre Ansprechperson bei Mezonas.",
  // UI cleanup (run pages and changes): new strings, and the runDetail approval words above
  // (approve, not sign). Needs a fluent speaker's review.
  "run.subject.invoice": "Rechnung {number}",
  "runDetail.waitingSince": "Wartet seit {time} auf Sie",
  "runDetail.waitingItems": {
    one: "{count} Eintrag wartet auf Ihre Freigabe.",
    other: "{count} Einträge warten auf Ihre Freigabe.",
  },
  "change.linesUnchanged": {
    one: "{count} Position unverändert",
    other: "{count} Positionen unverändert",
  },

  // UI cleanup, stream E: the portal's new structure (Home, Inbox, Contacts, the agent page's
  // tabs, Settings sections). Needs a fluent speaker's review, as do the lines marked above.
  "nav.home": "Start",
  "nav.inbox": "Posteingang",
  "home.addDocuments": "Dokumente hinzufügen",
  "home.owner.rename": "Umbenennen",
  "home.owner.renameLabel": "Neuer Name für {name}",
  "home.owner.save": "Speichern",
  "stepPanel.tell": "Sagen Sie uns, was falsch war",
  "stepPanel.tellPrompt": "Zu „{step}“ in diesem Lauf: ",
  "home.owners": "Wer sich um was kümmert",
  "home.owner.health.working": "Läuft",
  "home.owner.health.needs_you": "Braucht Sie",
  "home.owner.health.paused": "Pausiert",
  "home.owner.week": "Läufe diese Woche: {runs}. Korrigiert und wiederholt: {corrected}.",
  "home.owner.ask": "{name} fragen",
  "home.owner.supervises": { one: "Betreut {count} Agenten", other: "Betreut {count} Agenten" },
  "home.owner.lastRun": "Letzter Lauf",
  "home.owner.status": "Status",
  "home.owner.daysAgo": "vor {count} T.",
  "home.owner.weeksAgo": "vor {count} Wo.",
  "home.owner.settings": "Einstellungen für {name}",
  "home.owner.name": "Name",
  "home.owner.noRuns": "Noch keine Läufe",
  "home.owner.covers.purchasing": "Einkauf · Lieferanten, Angebote, Preise und Rechnungen",
  "home.owner.covers.sales": "Vertrieb · Angebote, Nachfassen und Ihr CRM",
  "home.owner.covers.receivables": "Zahlungseingang · überfällige Rechnungen und zugesagte Termine",
  "home.owner.covers.bookkeeping":
    "Buchhaltung · Bank- und Kartenumsätze, Ihre Bücher und der Abgleich",
  "home.owner.covers.marketing": "Marketing · Ihre Website, Suche und Inhalte",
  "home.owner.covers.general":
    "Betrieb · Erinnerungen, Zeiterfassung und Aufgaben zwischen den Bereichen",
  "home.ideas": "Ideen für Sie",
  "home.ideas.ask": "Fragen Sie uns dazu",
  "home.ideas.prompt": "Erzählen Sie mir mehr über {title}.",
  "home.quick": "Schnellaktionen",
  "home.quick.upload": "Liste hochladen",
  "home.quick.feedback": "Feedback senden",
  "home.quick.feedbackPrompt": "Ich habe Feedback für Mezonas: ",
  "sloanPanel.new": "Neues Gespräch",
  "sloanPanel.full": "Verlauf",
  "home.agents": "Ihre Agenten",
  "home.needsYou": "Braucht Sie",
  "home.openInbox": "Posteingang öffnen",
  "home.goLive.title": "Checkliste für den Livegang der Agenten",
  "home.goLive.needs": {
    one: "Braucht 1 Sache von Ihnen.",
    other: "Braucht {count} Dinge von Ihnen.",
  },
  "home.moreInInbox": {
    one: "{count} weiterer im Posteingang",
    other: "{count} weitere im Posteingang",
  },
  "home.card.now": "Jetzt: {step}",
  "home.card.lastRun": "Letzter Ablauf {time}",
  "home.card.waitingSince": "Wartet seit {time} auf Sie",
  "home.weekly.title": "Ihr Wochenüberblick",
  "home.weekly.open": "Überblick lesen",
  "home.weekly.ready": "Ihre Ansprechperson hat den Wochenüberblick geschickt.",
  "agent.tab.overview": "Überblick",
  "agent.tab.runs": "Abläufe",
  "agent.tab.report": "Bericht",
  "agent.tab.settings": "Agent-Einstellungen",
  // B3: the agent manual (docs/builder-plan.md §5)
  "agent.tab.manual": "Handbuch", // fluent review
  // docs/sop-plan.md S1: the agent's SOP tab.
  "agent.tab.sop": "SOP", // fluent review
  "sop.title": "{agent}: Standardarbeitsanweisung", // fluent review
  "sop.subtitle":
    "Erstellt aus der heutigen Einrichtung von {agent}. Sie ändert sich, wenn sich die Einrichtung ändert.", // fluent review
  "sop.asOf": "Stand {date}", // fluent review
  "sop.contents": "Inhalt", // fluent review
  "sop.revision": "Revision", // fluent review
  "sop.revisionDate": "Revisionsdatum", // fluent review
  "sop.previous": "Vorherige Revision", // fluent review
  "sop.notRecorded": "Noch nicht erfasst", // fluent review
  "sop.stage": "Phase", // fluent review
  "sop.area": "Bereich", // fluent review
  "sop.accountable": "Verantwortlich", // fluent review
  "sop.areaOwner": "Bereichsverantwortliche", // fluent review
  "sop.lead": "Ihre Ansprechperson bei Mezonas", // fluent review
  "sop.whatChanged": "Was sich in Revision {number} geändert hat", // fluent review
  "sop.was": "vorher {value}", // fluent review
  "sop.allRevisions": "Alle Revisionen", // fluent review
  "sop.find": "In dieser SOP suchen: ein Schritt, eine Person, ein System, ein Datensatz", // fluent review
  "sop.find.count": "{count} Stellen passen zu „{text}“.", // fluent review
  "sop.find.none": "Nichts passt zu „{text}“.", // fluent review
  "sop.filter.party": "Es werden die Schritte gezeigt, an denen {name} beteiligt ist.", // fluent review
  "sop.filter.system": "Es werden die Schritte gezeigt, die {name} nutzen.", // fluent review
  "sop.showAll": "Alles zeigen", // fluent review
  "sop.ask": "Fragen zu dieser SOP", // fluent review
  "sop.askLine": "SOP von {agent}", // fluent review
  "sop.askText": "Zur SOP von {agent}: „{line}“ ", // fluent review
  "sop.print": "Drucken oder als PDF speichern", // fluent review
  "sop.printFooter": "{code} · {agent} · Revision {number} vom {date}", // fluent review
  "sop.sec.control": "Dokumentenlenkung", // fluent review
  "sop.sec.purpose": "Zweck", // fluent review
  "sop.sec.scope": "Geltungsbereich", // fluent review
  "sop.sec.roles": "Rollen", // fluent review
  "sop.sec.start": "Wie er beginnt", // fluent review
  "sop.sec.procedure": "Ablauf", // fluent review
  "sop.sec.controls": "Kontrollen", // fluent review
  "sop.sec.systems": "Systeme", // fluent review
  "sop.sec.data": "Daten", // fluent review
  "sop.sec.exceptions": "Ausnahmen", // fluent review
  "sop.sec.decisions": "Entscheidungen und Einstellungen", // fluent review
  "sop.sec.measures": "Kennzahlen", // fluent review
  "sop.sec.references": "Verweise", // fluent review
  "sop.sec.history": "Revisionsverlauf", // fluent review
  "assurance.sec": "Architektur und Sicherheit", // fluent review
  "assurance.lede":
    "Woher die Arbeit von {agent} kommt, was sie ausführt, welcher KI-Anbieter was sieht, welche Ihrer Systeme es wie erreicht und wo Ihre Daten liegen. Die Sicherheitsprüfungen laufen jede Nacht.", // fluent review
  "assurance.diagramLabel":
    "{agent}: woher die Arbeit kommt, was sie ausführt, welcher KI-Anbieter was sieht und wo Daten liegen", // fluent review
  "assurance.diagramKey":
    "Gestrichelte Bereiche sind Vertrauensgrenzen. C1, C3… sind die Kontrollen aus Abschnitt 6; DAT-3 und ähnliche sind die Sicherheitskontrollen von Mezonas (mezonas.com/security).", // fluent review
  "assurance.result.verified": "Bestätigt", // fluent review
  "assurance.result.in_review": "In Prüfung", // fluent review
  "assurance.result.not_checked": "Noch nicht geprüft", // fluent review
  "assurance.result.not_applicable": "Nicht zutreffend", // fluent review
  "assurance.resultWhat.verified": "Die Prüfung lief und fand, was sie sollte.", // fluent review
  "assurance.resultWhat.in_review":
    "Die Prüfung hat etwas gefunden, das wir uns ansehen. Seit wann, steht dabei; Sie müssen nichts tun, außer wir fragen.", // fluent review
  "assurance.resultWhat.not_checked":
    "Ein neuer Agent oder eine neue Version, vor der ersten Nacht.", // fluent review
  "assurance.resultWhat.not_applicable":
    "Trifft auf diesen Agenten nicht zu; der Grund steht dabei.", // fluent review
  "assurance.stat.checks": "Prüfungen", // fluent review
  "assurance.stat.lastChecked": "Zuletzt geprüft", // fluent review
  "assurance.stat.never": "Noch nicht", // fluent review
  "assurance.col.check": "Prüfung", // fluent review
  "assurance.col.how": "Wie", // fluent review
  "assurance.col.result": "Ergebnis", // fluent review
  "assurance.col.found": "Was sie fand", // fluent review
  "assurance.col.evidence": "Nachweis", // fluent review
  "assurance.col.checked": "Geprüft", // fluent review
  "assurance.kind.setup": "Einrichtung", // fluent review
  "assurance.kind.runs": "Läufe", // fluent review
  "assurance.kind.attack": "Angriff", // fluent review
  "assurance.inReviewSince":
    "In Prüfung seit {date}. Wir sehen es uns an; Sie müssen nichts tun, außer wir fragen.", // fluent review
  "assurance.openIssue": "Vorgang öffnen", // fluent review
  "assurance.changes.open": "Die {count} Änderungen ansehen", // fluent review
  "assurance.changes.title": "Änderungen im Zeitraum", // fluent review
  "assurance.changes.lede":
    "Jede Änderung, die diese Prüfung angesehen hat, die neueste zuerst. Öffnen Sie eine, um ihren Lauf zu sehen.", // fluent review
  "assurance.changes.approvedBy": "Zuerst freigegeben von {name}", // fluent review
  "assurance.changes.own": "Lief wie erlaubt von selbst", // fluent review
  "assurance.changes.unsigned": "Ohne die erbetene Freigabe gemacht", // fluent review
  "assurance.showControls": "Kontrollen zeigen", // fluent review
  "assurance.hideControls": "Kontrollen ausblenden", // fluent review
  "assurance.soc2Note":
    "SOC-2-Verweise nennen die Trust Services Criteria, die jede Kontrolle erfüllt, nach unserer eigenen Zuordnung. Sie bedeuten keine Zertifizierung: Ein Prüfer bestätigt die Zuordnung, und wir haben noch keinen SOC-2-Bericht.", // fluent review
  "assurance.coverage.title": "Jede Kontrolle erfasst", // fluent review
  "assurance.coverage.lede":
    "Jede Sicherheitskontrolle von Mezonas, die die Arbeit dieses Agenten betrifft, in einem von drei Zuständen.", // fluent review
  "assurance.state.checked": "Für diesen Agenten geprüft", // fluent review
  "assurance.state.inherited": "Von der Plattform übernommen", // fluent review
  "assurance.state.not_applicable": "Nicht zutreffend", // fluent review
  "assurance.status.in_place": "Umgesetzt", // fluent review
  "assurance.status.partial": "Teilweise umgesetzt", // fluent review
  "assurance.status.planned": "Geplant", // fluent review
  "assurance.data.title": "Daten: was abgerufen, was gespeichert wird und wo", // fluent review
  "assurance.data.lede":
    "Gespeichert ist alles verschlüsselt (AES-256); bei der Übertragung TLS 1.2 oder neuer.", // fluent review
  "assurance.col.data": "Daten", // fluent review
  "assurance.col.from": "Abgerufen aus", // fluent review
  "assurance.col.keptWhere": "Gespeichert in", // fluent review
  "assurance.col.keptFor": "Gespeichert für", // fluent review
  "assurance.col.whoSees": "Wer es sehen kann", // fluent review
  "assurance.ai.title": "Was an die KI geht und wie es geschützt ist", // fluent review
  "assurance.ai.none": "Er nutzt keine KI.", // fluent review
  "assurance.col.use": "Verwendet für", // fluent review
  "assurance.col.provider": "Anbieter und Modell", // fluent review
  "assurance.col.sent": "Was gesendet wird", // fluent review
  "assurance.col.protection": "Schutz", // fluent review
  "assurance.col.providerKeeps": "Beim Anbieter gespeichert", // fluent review
  "assurance.access.title": "Zugriff auf jedes Ihrer Tools", // fluent review
  "assurance.col.tool": "Tool", // fluent review
  "assurance.col.signsIn": "Anmeldung per", // fluent review
  "assurance.col.credential": "Die Zugangsdaten", // fluent review
  "assurance.col.agentMay": "Der Agent darf", // fluent review
  "assurance.col.whoChanges": "Wer es ändern darf", // fluent review
  "sop.noPurpose": "Noch nicht geschrieben.", // fluent review
  "sop.covers": "Beginnt, wenn", // fluent review
  "sop.notCovered": "Nicht abgedeckt", // fluent review
  "sop.never": "Niemals", // fluent review
  "sop.nothingLeftOut": "Nichts, was wir kennen.", // fluent review
  "sop.roles.lede":
    "Wer welchen Teil übernimmt. Klicken Sie auf einen Namen, um nur dessen Schritte zu sehen.", // fluent review
  "sop.whoElse": "Wer sonst beteiligt ist, nach Schritt", // fluent review
  "sop.whoElse.hint": "{agent} übernimmt alles Übrige", // fluent review
  "sop.cell.does": "Erledigt", // fluent review
  "sop.cell.approves": "Genehmigt", // fluent review
  "sop.cell.checks": "Prüft", // fluent review
  "sop.cell.told": "Informiert", // fluent review
  "sop.col.step": "Schritt", // fluent review
  "sop.hours": "Arbeitet zu Ihren Geschäftszeiten: {hours}", // fluent review
  "sop.legend.person": "Eine Person", // fluent review
  "sop.legend.agent": "Ein Agent", // fluent review
  "sop.legend.rules": "Regeln: dieselbe Eingabe ergibt immer dasselbe Ergebnis", // fluent review
  "sop.legend.ai": "KI: ein Modell erarbeitet es; das Modell wird genannt", // fluent review
  "sop.summary.lead":
    "{agent} erledigt jeden Schritt, sofern dort keine Person oder kein anderer Agent genannt ist.", // fluent review
  "sop.summary.counts":
    "{steps} Schritte: {rules} nach Regeln, {ai} mit KI, {mixed} nach Regeln und dann KI, {person} durch eine Person.", // fluent review
  "sop.summary.writes": "Jede Änderung in Ihren Tools erfolgt nach Regeln.", // fluent review
  "sop.summary.owner": "{owner} prüft fehlgeschlagene Schritte und Schritte vor einer Änderung", // fluent review
  "sop.method.rules": "Regeln", // fluent review
  "sop.method.rulesThen": "Regeln, dann", // fluent review
  "sop.method.ai": "KI", // fluent review
  "sop.level.auto": "Selbstständig", // fluent review
  "sop.level.ask": "Erst fragen", // fluent review
  "sop.level.off": "Aus", // fluent review
  "sop.level.on": "An", // fluent review
  "sop.approves": "Genehmigt", // fluent review
  "sop.within": "innerhalb von {when}", // fluent review
  "sop.ifNoAnswer": "wenn niemand antwortet: {what}", // fluent review
  "sop.ifRejected": "Bei Ablehnung: {what}", // fluent review
  // S5.7: the SOP and the directory's titles, by key (packages/core/src/sop/say.ts).
  "sop.say.trigger.documentReceived": "Ein Dokument kommt an", // fluent review
  "sop.say.trigger.documentExtracted": "Ein Dokument wurde gelesen", // fluent review
  "sop.say.trigger.transactionCreated": "In Ihren Tools wird ein Datensatz angelegt", // fluent review
  "sop.say.trigger.transactionUpdated": "In Ihren Tools ändert sich ein Datensatz", // fluent review
  "sop.say.trigger.messageReceived": "Eine Nachricht kommt an", // fluent review
  "sop.say.trigger.runSucceeded": "Ein anderer Agent ist fertig", // fluent review
  "sop.say.trigger.manualTeam": "Jemand aus Ihrem Team startet ihn (Jetzt ausführen)", // fluent review
  "sop.say.trigger.manualUs": "Wir starten ihn von Hand", // fluent review
  "sop.say.trigger.command": "Jemand schreibt /{command} in einen Thread", // fluent review
  "sop.say.trigger.webhook": "Ein anderes System schickt ihm eine Lieferung", // fluent review
  "sop.say.trigger.message": "Eine Nachricht kommt von jemandem, von dem er hören darf", // fluent review
  "sop.say.trigger.handoff": "{name} übergibt an ihn", // fluent review
  "sop.say.trigger.handoffAny": "Ein anderer Agent übergibt an ihn", // fluent review
  "sop.say.trigger.started": "Er wird gestartet", // fluent review
  "sop.say.then.stop": "der Lauf hält an", // fluent review
  "sop.say.then.proceed": "es geht weiter", // fluent review
  "sop.say.then.skip": "der Schritt wird übersprungen", // fluent review
  "sop.say.then.escalate": "{name} wird gefragt", // fluent review
  "sop.say.rejected.continue": "es geht ohne die Änderung weiter", // fluent review
  "sop.say.rejected.stop": "die Änderung wird nicht gemacht und der Lauf hält an", // fluent review
  "sop.say.onError.continue":
    "der Lauf geht weiter und ein späterer Schritt kann sich darum kümmern", // fluent review
  "sop.say.purpose.reads": "Liest {what} aus {where}.", // fluent review
  "sop.say.purpose.adds": "Fügt {what} in {where} hinzu.", // fluent review
  "sop.say.purpose.removes": "Entfernt {what} aus {where}.", // fluent review
  "sop.say.purpose.updates": "Aktualisiert {what} in {where}.", // fluent review
  "sop.say.where.mezonas": "Ihren Datensätzen in Mezonas", // fluent review
  "sop.say.what.records": "Datensätze", // fluent review
  "sop.say.entity.account": "Konten", // fluent review
  "sop.say.entity.attachment": "Anhänge", // fluent review
  "sop.say.entity.bill": "Eingangsrechnungen", // fluent review
  "sop.say.entity.class": "Klassen", // fluent review
  "sop.say.entity.customer": "Kunden", // fluent review
  "sop.say.entity.deposit": "Einzahlungen", // fluent review
  "sop.say.entity.invoice": "Rechnungen", // fluent review
  "sop.say.entity.item": "Produkte und Dienstleistungen", // fluent review
  "sop.say.entity.journal_entry": "Buchungssätze", // fluent review
  "sop.say.entity.location": "Standorte", // fluent review
  "sop.say.entity.payment": "Zahlungen", // fluent review
  "sop.say.entity.purchase": "Einkäufe", // fluent review
  "sop.say.entity.purchase_order": "Bestellungen", // fluent review
  "sop.say.entity.transfer": "Umbuchungen", // fluent review
  "sop.say.entity.vendor": "Lieferanten", // fluent review
  "directory.suggestions.title.add": "{name} zum Verzeichnis hinzufügen", // fluent review
  "directory.suggestions.title.update": "{name} im Verzeichnis aktualisieren", // fluent review
  "directory.suggestions.title.reach": "Ändern, wie wir {name} erreichen", // fluent review
  "sop.onError": "Bei einem Fehler: {what}", // fluent review
  "sop.told": "Informiert", // fluent review
  "sop.reports": "Berichte", // fluent review
  "sop.controls": "Kontrollen", // fluent review
  "sop.path.if": "Wenn", // fluent review
  "sop.path.otherwise": "Sonst", // fluent review
  "sop.path.straightOn": "direkt weiter", // fluent review
  "sop.controls.lede":
    "Was diesen Ablauf richtig hält, wo es gilt und wo der Nachweis zu finden ist.", // fluent review
  "sop.col.control": "Kontrolle", // fluent review
  "sop.col.kind": "Art", // fluent review
  "sop.col.how": "Wie", // fluent review
  "sop.col.steps": "Schritte", // fluent review
  "sop.col.owner": "Verantwortlich", // fluent review
  "sop.col.evidence": "Nachweis", // fluent review
  "sop.kind.prevents": "Verhindert", // fluent review
  "sop.kind.catches": "Erkennt", // fluent review
  "sop.how.person": "Durch eine Person", // fluent review
  "sop.how.automatic": "Automatisch", // fluent review
  "sop.how.rules": "Nach Regeln", // fluent review
  "sop.how.ai": "Mit KI", // fluent review
  "sop.allSteps": "Alle", // fluent review
  "sop.systems.lede":
    "Die Tools, die dieser Agent nutzt, und was er in jedem darf: die strengere von Ihrer Verbindungseinstellung und dem Zugriff, den wir ihm gegeben haben.", // fluent review
  "sop.noSystems": "Er nutzt keines Ihrer Tools.", // fluent review
  "sop.col.system": "System", // fluent review
  "sop.col.read": "Lesen", // fluent review
  "sop.col.create": "Anlegen", // fluent review
  "sop.col.update": "Ändern", // fluent review
  "sop.col.delete": "Löschen", // fluent review
  "sop.connectedBy": "Verbunden von {name}", // fluent review
  "sop.notConnected": "Nicht verbunden", // fluent review
  "sop.data.lede":
    "Was der Agent liest, speichert und ändert, wo es liegt und wie lange es aufbewahrt wird.", // fluent review
  "sop.col.record": "Datensatz", // fluent review
  "sop.col.livesIn": "Liegt in", // fluent review
  "sop.col.agentDoes": "Der Agent", // fluent review
  "sop.col.readByAi": "Von KI gelesen", // fluent review
  "sop.col.kept": "Aufbewahrt", // fluent review
  "sop.no": "Nein", // fluent review
  "sop.data.ai":
    "KI-Modelle lesen Daten nur in den mit KI markierten Schritten und trainieren nie damit. Unsere Anbieter stehen unter mezonas.com/subprocessors.", // fluent review
  "sop.learned": "Was er für Sie gelernt hat", // fluent review
  "sop.col.decision": "Entscheidung", // fluent review
  "sop.col.setBy": "Festgelegt von", // fluent review
  "sop.onStep": "Schritt {step}", // fluent review
  "sop.us": "Wir", // fluent review
  "sop.confirmedWithYou": "Mit Ihnen bestätigt", // fluent review
  "sop.noDecisions": "Keine Entscheidungen erfasst.", // fluent review
  "sop.settings": "Was Sie anpassen können", // fluent review
  "sop.setup": "Was wir mit Ihnen eingerichtet haben", // fluent review
  "sop.follows": "Woran er sich hält", // fluent review
  "sop.handsOverTo": "Übergibt an", // fluent review
  "sop.takesOverFrom": "Übernimmt von", // fluent review
  "sop.knowledge": "Wissen", // fluent review
  "sop.history.lede":
    "Jede Änderung an der Arbeitsweise von {agent}, neueste zuerst. Eine neue Revision entsteht, wenn sich Schritte, beteiligte Personen, Genehmigungen, Befugnisse in Ihren Tools oder Einstellungen ändern.", // fluent review
  "sop.col.revision": "Revision", // fluent review
  "sop.col.date": "Datum", // fluent review
  "sop.col.changes": "Was sich geändert hat", // fluent review
  "sop.col.by": "Geändert von", // fluent review
  "agent.tab.workflow": "Ablauf", // fluent review
  "workflow.viewOnly": "Nur ansehen", // fluent review
  "workflow.revision": "Revision {number}", // fluent review
  "workflow.hint":
    "Zeigen Sie auf einen Schritt, um zu sehen, was er tut; klicken Sie für seine Karte.", // fluent review
  "workflow.shape.chart": "Diagramm", // fluent review
  "workflow.shape.list": "Liste", // fluent review
  "workflow.shape": "Anzeigen als", // fluent review
  "workflow.list.step": "Schritt", // fluent review
  "workflow.list.how": "Wie er entscheidet", // fluent review
  "workflow.which": "Welcher Ablauf", // fluent review
  "workflow.askChange": "Änderung anfragen", // fluent review
  "workflow.changeLine": "Ablauf von {agent}", // fluent review
  "workflow.empty": "Dieser Agent hat noch keine Schritte.", // fluent review
  "workflow.foot":
    "Sie sehen jeden Schritt, wer ihn ausführt, wie er entscheidet und seine Einstellungen; hier können Sie nichts ändern. Wir ändern Schritte, und jede Änderung wird eine neue SOP-Revision.", // fluent review
  "workflow.noModel": "Regeln", // fluent review
  "workflow.noModel.title": "Läuft nach Regeln, ohne KI", // fluent review
  "workflow.rulesThenAi": "Erst Regeln, dann KI", // fluent review
  "workflow.reports": { one: "{count} Bericht", other: "{count} Berichte" }, // fluent review
  "workflow.kind.read": "Lesen", // fluent review
  "workflow.kind.change": "Ändern", // fluent review
  "workflow.kind.person": "Person", // fluent review
  "workflow.kind.conversation": "Gespräch", // fluent review
  "workflow.kind.notify": "Benachrichtigen", // fluent review
  "workflow.kind.wait": "Warten", // fluent review
  "workflow.kind.stop": "Stopp", // fluent review
  "workflow.kind.process": "Automation", // fluent review
  "workflow.kind.handoff": "Übergabe", // fluent review
  "workflow.kind.decision": "Entscheidung", // fluent review
  "workflow.kind.forEach": "Für jedes", // fluent review
  "workflow.kind.repeat": "Wiederholen", // fluent review
  "workflow.kind.collect": "Sammelt Berichte", // fluent review
  "workflow.kind.aiSkill": "KI-Fähigkeit", // fluent review
  "workflow.kind.rulesSkill": "Regel-Fähigkeit", // fluent review
  "workflow.aPerson": "Eine Person", // fluent review
  "workflow.card.doneBy": "Ausgeführt von", // fluent review
  "workflow.card.deadline": "Bis wann", // fluent review
  "workflow.card.ifRejected": "Bei Ablehnung", // fluent review
  "workflow.card.ifFails": "Wenn er fehlschlägt", // fluent review
  "workflow.card.inSop": "Schritt {step} in der SOP", // fluent review
  "workflow.close": "Schließen", // fluent review
  // ── Procedures: every agent's SOP in a row (docs/sop-plan.md S2) ──
  "procedures.title": "Verfahren", // fluent review
  "procedures.subtitle":
    "Die Standardarbeitsanweisung jedes Ihrer Agenten, erstellt aus seiner heutigen Einrichtung.", // fluent review
  "procedures.link": "Die SOPs aller Ihrer Agenten", // fluent review
  "procedures.none": "Noch keiner Ihrer Agenten hat eine SOP.", // fluent review
  "procedures.find": "Einen Agenten, ein System, eine Person oder eine Änderung finden", // fluent review
  "procedures.system": "System", // fluent review
  "procedures.anySystem": "Jedes System", // fluent review
  "procedures.does": "Was er dort tut", // fluent review
  "procedures.does.any": "Liest oder ändert", // fluent review
  "procedures.does.changes": "Ändert", // fluent review
  "procedures.does.reads": "Liest", // fluent review
  "procedures.party": "Wer beteiligt ist", // fluent review
  "procedures.anyone": "Alle", // fluent review
  "procedures.count": "{shown} von {total} angezeigt", // fluent review
  "procedures.noMatch": "Kein Agent passt.", // fluent review
  "procedures.col.agent": "Agent", // fluent review
  "procedures.col.changed": "Zuletzt geändert", // fluent review
  "procedures.andMore": "und {count} weitere", // fluent review
  "procedures.changedBy": "{who}, in {where}", // fluent review
  // ── The workflow chart (shared with the builder) ──
  "flow.zoomOut": "Verkleinern", // fluent review
  "flow.zoomReset": "Zurück auf 100 %", // fluent review
  "flow.zoomIn": "Vergrößern", // fluent review
  "flow.fit": "Einpassen", // fluent review
  "flow.key": "Legende", // fluent review
  "flow.keyLabel": "Was die Zeichen bedeuten", // fluent review
  "flow.dragHint": "Ziehen Sie den Hintergrund, um sich zu bewegen", // fluent review
  "flow.otherwise": "Sonst", // fluent review
  "flow.path": "Pfad {letter}", // fluent review
  "flow.forEach": "Einmal für jeden Eintrag", // fluent review
  "flow.repeat": "Wieder, bis es erledigt ist", // fluent review
  "flow.repeatUpTo": {
    one: "Wieder, bis es erledigt ist · bis zu {count}-mal",
    other: "Wieder, bis es erledigt ist · bis zu {count}-mal",
  }, // fluent review
  "flow.stop": "Ende", // fluent review
  "flow.neverRuns": "Läuft nie", // fluent review
  "flow.neverRuns.why": "Jeder Pfad darüber endet vorher.", // fluent review
  "flow.fold": "Zu einem Kasten zusammenklappen", // fluent review
  "flow.unfold": {
    one: "Den {count} Schritt darin zeigen",
    other: "Die {count} Schritte darin zeigen",
  }, // fluent review
  "flow.more": "und {count} weitere", // fluent review
  "flow.whyHere": "Warum er hier ist: {purpose}", // fluent review
  "flow.runsOn": "läuft mit {model}", // fluent review
  "flow.runsOnTitle": "Läuft mit {model}", // fluent review
  "flow.ai": "KI", // fluent review
  "flow.doer.person": "Person", // fluent review
  "flow.doer.personTitle": "Das erledigt eine Person", // fluent review
  "flow.doer.code": "Code", // fluent review
  "flow.doer.codeTitle": "Läuft als Code, ohne Modell", // fluent review
  "flow.badge.aiSkill": "KI-Fähigkeit", // fluent review
  "flow.badge.rulesSkill": "Regel-Fähigkeit", // fluent review
  "flow.mark.read": "Liest", // fluent review
  "flow.mark.write": "Speichert in unseren Datensätzen", // fluent review
  "flow.mark.person": "Das erledigt eine Person", // fluent review
  "flow.mark.conversation": "Ein Gespräch mit einer Person", // fluent review
  "flow.mark.collect": "Berichte von ihren Verantwortlichen", // fluent review
  "flow.mark.notify": "Benachrichtigt jemanden", // fluent review
  "flow.mark.wait": "Wartet", // fluent review
  "flow.mark.forEach": "Wiederholt sich für jeden Eintrag", // fluent review
  "flow.mark.repeat": "Wiederholt sich, bis es erledigt ist", // fluent review
  "flow.mark.process": "Eine Automatisierung: gespeicherte Schritte", // fluent review
  "flow.mark.handoff": "Übergibt an einen anderen Agenten", // fluent review
  "flow.mark.missing": "Noch nicht gebaut", // fluent review
  "flow.mark.readsFrom": "Liest aus {name}", // fluent review
  "flow.mark.readsFromAi": "Liest aus {name}, mit einem Modell", // fluent review
  "flow.mark.changes": "Ändert {name}", // fluent review
  "flow.mark.changesAi": "Ändert {name}, mit einem Modell", // fluent review
  "flow.mark.handoffTo": "Übergibt an {name}", // fluent review
  "flow.mark.aiSkill": "Eine Fähigkeit, die ein Modell ausführt", // fluent review
  "flow.mark.rulesSkill": "Eine Fähigkeit, die nach Regeln läuft", // fluent review
  "flow.mark.ai": "Das erledigt ein Modell", // fluent review
  "flow.key.connector": "Liest aus einem verbundenen Tool oder ändert es", // fluent review
  "flow.key.ai": "Ein Modell erledigt es", // fluent review
  "flow.key.rules": "Läuft nach Regeln, ohne Modell", // fluent review
  "flow.channel.inbox": "Der Posteingang", // fluent review
  "flow.channel.email": "E-Mail", // fluent review
  "flow.channel.sms": "SMS", // fluent review
  "flow.channel.call": "Anruf", // fluent review
  "flow.does.read": "Liest Datensätze. Ändert nichts.", // fluent review
  "flow.does.write": "Ändert oder speichert einen Datensatz.", // fluent review
  "flow.does.skill": "Wendet eine Fähigkeit auf das an, was die Schritte davor ergeben haben.", // fluent review
  "flow.does.person": "Fragt eine Person und wartet auf ihre Antwort.", // fluent review
  "flow.does.approve": "Bittet eine Person um Freigabe und wartet auf ihre Antwort.", // fluent review
  "flow.does.ask": "Stellt einer Person eine Frage und wartet auf ihre Antwort.", // fluent review
  "flow.does.conversation": "Spricht mit jemandem hin und her, bis sein Ziel erreicht ist.", // fluent review
  "flow.does.notify": "Benachrichtigt jemanden und macht weiter.", // fluent review
  "flow.does.if":
    "Schickt den Lauf auf den ersten Pfad, dessen Regel zutrifft, sonst auf den Pfad Sonst.", // fluent review
  "flow.does.forEach": "Führt seine Schritte einmal für jeden Eintrag einer Liste aus.", // fluent review
  "flow.does.repeat":
    "Wiederholt seine Schritte, bis sie erledigt sind oder die Grenze erreicht ist.", // fluent review
  "flow.does.wait": "Hält den Lauf für eine festgelegte Zeit an.", // fluent review
  "flow.does.stop": "Beendet den Lauf hier.", // fluent review
  "flow.does.process": "Führt eine Automatisierung aus: eine gespeicherte Folge von Schritten.", // fluent review
  "flow.does.handoff": "Übergibt die Arbeit an einen anderen Agenten, der selbstständig läuft.", // fluent review
  "flow.does.missing": "Hält den Platz für einen Schritt, den noch niemand gebaut hat.", // fluent review
  "flow.does.collect": "Wartet auf Berichte ihrer Verantwortlichen, fasst nach und prüft jeden.", // fluent review
  "manual.nothingYet": "Noch nichts.", // fluent review
  "manual.ask": "Danach fragen", // fluent review
  "manual.kind.assumption": "Annahme", // fluent review
  "manual.kind.decision_point": "Entscheidungspunkt", // fluent review
  "manual.kind.client_setup": "Mit Ihnen eingerichtet", // fluent review
  // B5 (docs/builder-plan.md §7): changes on the agent's settings, and feedback on the manual.
  "manual.changedBy": "Geändert von {who} am {date}", // fluent review
  "manual.changedByUs": "Von uns geändert am {date}", // fluent review
  "manual.wrong": "Das stimmt nicht", // fluent review
  "manual.wrongBecause": "Das stimmt nicht, weil…", // fluent review
  "manual.wrongSend": "An uns senden", // fluent review
  "manual.wrongSent": "Als Anfrage Nr. {number} an uns gesendet. Wir antworten dort.", // fluent review
  "adjust.title": "Was Sie anpassen können", // fluent review
  "adjust.help":
    "Diese Einstellungen haben wir für {name} eingerichtet. Eine Änderung innerhalb der Grenzen oder eine strengere gilt sofort. Alles darüber hinaus kommt als Anfrage zu uns.", // fluent review
  "adjust.adminOnly": "Ihr Admin kann diese ändern.", // fluent review
  "adjust.between": "Zwischen {min} und {max}", // fluent review
  "adjust.atLeast": "Mindestens {min}", // fluent review
  "adjust.atMost": "Höchstens {max}", // fluent review
  "adjust.onOrAfter": "Am oder nach dem {min}", // fluent review
  "adjust.onOrBefore": "Am oder vor dem {max}", // fluent review
  "adjust.tighterLower": "Niedriger ist strenger.", // fluent review
  "adjust.tighterHigher": "Höher ist strenger.", // fluent review
  "adjust.notSet": "Nicht festgelegt", // fluent review
  "adjust.change": "Ändern", // fluent review
  "adjust.other": "Etwas anderes", // fluent review
  "adjust.otherWhat": "Was Sie möchten", // fluent review
  "adjust.why": "Warum (optional)", // fluent review
  "adjust.applied": "Gespeichert. {label} ist jetzt {value}.", // fluent review
  "adjust.unchanged": "{label} ist bereits {value}.", // fluent review
  "adjust.requested":
    "Das geht über unsere Einrichtung hinaus, daher kam es als Anfrage Nr. {number} zu uns. Wir antworten dort.", // fluent review
  "agent.openReport": "Ganzen Bericht öffnen",
  "agent.about": "Was {name} macht",
  "agent.aboutNone": "Für {name} gibt es noch keine Beschreibung.",
  "agent.status": "Status",
  "agent.jobs": "Seine Aufgaben",
  "agent.triggers": "Wann {name} läuft",
  "agent.triggersNone": "{name} startet noch nicht von selbst.",
  "agent.lastStarted": "Zuletzt gestartet {time}",
  "agent.neverStarted": "Noch nicht gestartet",
  "agent.skipsHolidays": "Lässt Feiertage aus",
  "agent.reachIt": "So erreichen Sie {name}",
  "agent.reachItNone": "{name} hat noch keine eigene Nummer oder Adresse.",
  "agent.thread": "In einem Thread",
  "agent.trigger.daily": "Jeden Tag um {time}",
  "agent.trigger.weekdays": "Werktags um {time}",
  "agent.trigger.weekly": "Jeden {day} um {time}",
  "agent.trigger.schedule": "Nach Zeitplan",
  "agent.trigger.manual": "Wenn jemand ihn von Hand startet",
  "agent.trigger.manualYou": "Wenn Sie ihn mit „Jetzt ausführen“ starten",
  "agent.trigger.command": "Wenn jemand /{command} in einem Thread eingibt",
  "agent.trigger.message": "Wenn jemand ihm per {channels} schreibt",
  "agent.trigger.webhook": "Wenn eines Ihrer Systeme ihm etwas sendet",
  "agent.trigger.handoff": "Wenn ein anderer Ihrer Agents ihm Arbeit übergibt",
  "agent.trigger.event.documentReceived": "Wenn ein Dokument eingeht",
  "agent.trigger.event.documentRead": "Wenn ein Dokument gelesen wurde",
  "agent.trigger.event.transactionCreated": "Wenn eine Rechnung oder ein Kauf eingeht",
  "agent.trigger.event.transactionUpdated": "Wenn sich eine Rechnung oder ein Kauf ändert",
  "agent.trigger.event.receivableCreated": "Wenn eine Kundenrechnung eingeht",
  "agent.trigger.event.receivablePaid": "Wenn eine Kundenrechnung bezahlt ist",
  "agent.trigger.event.bankTransaction": "Wenn eine Banktransaktion eingeht",
  "agent.trigger.event.cardCharge": "Wenn eine Kartenbelastung eingeht",
  "agent.trigger.event.inboxResolved": "Wenn jemand eine Freigabe oder Frage beantwortet",
  "agent.trigger.event.threadMessage": "Wenn jemand in einem Thread schreibt",
  "agent.trigger.event.inboundMessage": "Wenn jemand ihm schreibt",
  "agent.trigger.event.messageReceived": "Wenn eine SMS oder WhatsApp-Nachricht eingeht",
  "agent.trigger.event.runFailed": "Wenn ein Lauf fehlschlägt",
  "agent.trigger.event.connectionAttention": "Wenn eine Verbindung Aufmerksamkeit braucht",
  "agent.trigger.event.other": "Wenn etwas geschieht, das er beobachtet",
  "agent.recentRuns": "Letzte Läufe",
  "agent.allRuns": "Alle Läufe",
  "agent.actionItems": "Aufgaben für Sie",
  "agent.actionAsked": "Angefragt am {date}",
  "agent.noActionItems": "Von {name} wartet nichts auf Sie.",
  "agent.documents": "Dokumente",
  "agent.documentsAll": "Alle Dokumente",
  "agent.fullReport": "Vollständigen Bericht ansehen",
  "agent.contacts": "Wen {name} kontaktiert",
  "agent.contactsHelp":
    "Die Personen, die er für jede seiner Rollen erreichen darf, und wann. Die Einwilligung bleibt beim jeweiligen Kontakt.",
  "inbox.askUs": "Uns fragen",
  "inbox.askUsPrompt": "Ich möchte Mezonas um Folgendes bitten: ",
  "inbox.showLater": {
    one: "{count} mit „Nicht jetzt“ Zurückgestelltes zeigen",
    other: "{count} mit „Nicht jetzt“ Zurückgestellte zeigen",
  },
  "matrix.recordTypes": { one: "{count} Datensatztyp", other: "{count} Datensatztypen" },
  "contactsPage.backToList": "Zurück zu Ihren Kontakten",
  "contactsPage.consent": "Einwilligung und wie die Person erreicht werden möchte",
  "contacts.prefers": "Bevorzugt, in dieser Reihenfolge: {channels}",
  "contacts.quietLine": "Ruhezeit von {start} bis {end}",
  "contacts.timezoneLine": "Zeitzone: {zone}",
  "contacts.consentEdit": "Einwilligung erfassen oder ändern",
  "contacts.reachEdit": "Bearbeiten, wie die Person erreicht wird",
  "settingsPage.general": "Allgemein",
  "settingsPage.approvals": "Freigaben",
  "settingsPage.exports": "Exporte",
  "settingsPage.conversations": "Unterhaltungen",
  "settingsPage.voice": "Stilbeispiele",
  "settingsPage.charter": "Leitbild und Richtlinien",
  "settingsPage.sloanBody":
    "Sloan ist Ihr Konto-Agent. Fragen Sie ihn nach der Arbeit Ihrer Agenten, oder bitten Sie ihn, einen zu pausieren: mit „Sloan fragen“ oben oder in der Suche. Sloan lockert nie eine Regel.",
  "settingsPage.sloanOpen": "Sloan öffnen",

  // UI cleanup (design pass): Home's figures, each agent's figures, and Ask Sloan in the top bar.
  // Needs a fluent speaker's review.
  "home.kpi.runsDone": "Erledigte Abläufe · diese Woche",
  "home.kpi.changes": "Änderungen in Tools · diese Woche",
  "home.kpi.changesNote": "{automatic} selbstständig · {approved} von Ihnen freigegeben",
  "home.kpi.waiting": "Wartet auf Sie",
  "home.kpi.waitingNote": "Freigaben und Fragen",
  "home.kpi.documents": "Gelesene Dokumente · diese Woche",
  "home.kpi.up": "{count} mehr als letzte Woche",
  "home.kpi.down": "{count} weniger als letzte Woche",
  "home.kpi.same": "Wie letzte Woche",
  "kpi.runsDays": {
    one: "{count} Ablauf in den letzten {days} Tagen",
    other: "{count} Abläufe in den letzten {days} Tagen",
  },
  "home.card.runsWeek": { one: "Ablauf diese Woche", other: "Abläufe diese Woche" },
  "home.card.changes": { one: "Änderung in Ihren Tools", other: "Änderungen in Ihren Tools" },
  "shell.askSloanButton": "Sloan fragen",
  "shell.askSloanHint": "Ihr Konto-Agent: Fragen Sie ihn nach der Arbeit Ihrer Agenten",

  // Materials pack (packs/materials).
  "materials.prices.title": "Preisbeobachtung",
  "materials.prices.description":
    "Was Sie für jedes Material zahlen, nach Lieferant, und welche Preise sich bewegt haben.",
  "materials.prices.subtitle":
    "Was jedes Material kostet, nach Lieferant, in einer Einheit. Preisstand: {date}.",
  "materials.catalog.title": "Katalog",
  "materials.catalog.description":
    "Die Materialien, die Sie kaufen, mit dem Namen, den jeder Lieferant dafür verwendet.",
  "materials.catalog.subtitle": {
    one: "{count} Material, dem Ihre Rechnungspositionen zugeordnet sind.",
    other: "{count} Materialien, denen Ihre Rechnungspositionen zugeordnet sind.",
  },
  "materials.downloadCsv": "CSV herunterladen",
  "materials.stat.openAlerts": "Offene Hinweise",
  "materials.stat.openAlertsNote": {
    one: "Zu prüfende Preisänderung",
    other: "Zu prüfende Preisänderungen",
  },
  "materials.stat.atStake": "Betroffener Betrag",
  "materials.stat.atStakeNote": "Auf Basis der Mengen der letzten 90 Tage",
  "materials.stat.watched": "Beobachtet",
  "materials.stat.items": { one: "{count} Artikel", other: "{count} Artikel" },
  "materials.stat.vendors": { one: "Von {count} Lieferant", other: "Von {count} Lieferanten" },
  "materials.alerts.title": "Hinweise",
  "materials.alerts.none":
    "Keine offenen Hinweise. Wir melden uns hier, wenn sich ein Preis bewegt.",
  "materials.alerts.closed": {
    one: "{count} geschlossener Hinweis",
    other: "{count} geschlossene Hinweise",
  },
  "materials.alert.atStake": "{amount} betroffen",
  "materials.alert.accepted": "Angenommen",
  "materials.alert.dismissed": "Verworfen",
  "materials.alert.kind.price_jump": "Preis gestiegen",
  "materials.alert.kind.price_vs_avg": "Über dem Schnitt",
  "materials.alert.kind.vendor_spread": "Anderswo günstiger",
  "materials.alert.kind.price_creep": "Steigt schleichend",
  "materials.alert.kind.new_fee": "Neue Gebühr",
  "materials.alert.kind.outlier": "Ungewöhnlich",
  "materials.alert.kind.above_contract": "Über Vertragspreis",
  "materials.alert.kind.not_on_contract": "Nicht im Vertrag",
  "materials.alert.kind.contract_not_in_effect": "Vertrag nicht gültig",
  "materials.alert.kind.terms_mismatch": "Abweichende Bedingungen",
  "materials.alert.kind.contract_cap": "Vertragsobergrenze",
  "materials.alert.kind.rate_unverified": "Satz zu bestätigen",
  "materials.alert.kind.below_contract": "Unter Vertragspreis",
  "materials.alert.kind.within_tolerance": "Innerhalb der Toleranz",
  "materials.alert.saved": "{amount} gespart",
  "materials.alert.kind.other": "Hinweis",
  "materials.prices.none":
    "Noch keine Preise. Sie erscheinen hier, sobald wir Ihre erste Rechnung gelesen haben.",
  "materials.prices.table": "Preise nach Artikel und Lieferant",
  "materials.prices.rows": { one: "{count} Zeile", other: "{count} Zeilen" },
  "materials.prices.filter": "Artikel oder Lieferanten filtern",
  "materials.prices.purchases90": {
    one: "{count} Kauf in 90 Tagen",
    other: "{count} Käufe in 90 Tagen",
  },
  "materials.prices.alerts": { one: "{count} Hinweis", other: "{count} Hinweise" },
  "materials.prices.at": "{item} bei {vendor}",
  "materials.spark.label": {
    one: "{what}: {count} Preis vom {from} bis {to}",
    other: "{what}: {count} Preise vom {from} bis {to}",
  },
  "materials.spark.title": { one: "{what}, {count} Preis", other: "{what}, {count} Preise" },
  "materials.change.up": "gestiegen",
  "materials.change.down": "gesunken",
  "materials.col.item": "Artikel",
  "materials.col.vendor": "Lieferant",
  "materials.col.lastPrice": "Letzter Preis",
  "materials.col.change": "Änderung",
  "materials.col.days90": "90 Tage",
  "materials.col.lastBought": "Zuletzt gekauft",
  "materials.col.alerts": "Hinweise",
  "materials.col.category": "Kategorie",
  "materials.col.unit": "Einheit",
  "materials.col.attributes": "Merkmale",
  "materials.col.vendors": "Lieferanten",
  "materials.col.purchases": "Käufe",
  "materials.perUnit": "/ {unit}",
  "materials.each": "pro Stück",
  "materials.unit.sheet": "Platte",
  "materials.unit.board_foot": "Board Foot", // fluent review
  "materials.unit.linear_foot": "laufender Fuß", // fluent review
  "materials.unit.each": "Stück",
  "materials.unit.gallon": "Gallone",
  "materials.unit.quart": "Quart",
  "materials.unit.day": "Tag",
  "materials.unit.hour": "Stunde",
  "materials.unit.month": "Monat",
  "materials.unit.load": "Ladung", // fluent review
  "materials.category.sheet_goods": "Plattenware",
  "materials.category.hardwood": "Hartholz",
  "materials.category.mouldings": "Leisten und Kantenbänder", // fluent review
  "materials.category.hardware": "Beschläge",
  "materials.category.finishes": "Oberflächen und Klebstoffe",
  "materials.category.other": "Sonstiges",
  "materials.category.charges": "Gebühren",
  "materials.category.supplies": "Verbrauchsmaterial",
  "materials.charges.table": "Gebühren, letzte 90 Tage",
  "materials.charges.note": "Als Anteil an der Ware jeder Rechnung. Nie wie Preise verglichen.",
  "materials.charges.col.charge": "Gebühr",
  "materials.charges.col.count": "Anzahl",
  "materials.charges.col.total": "Summe",
  "materials.charges.col.average": "Durchschnitt",
  "materials.charges.col.averagePct": "Durchschnittlicher Anteil",
  "materials.charges.col.medianPct": "Median des Anteils",
  "materials.charge.local_delivery": "Lokale Lieferung",
  "materials.charge.carrier_shipment": "Spedition oder Fernversand",
  "materials.charge.parcel": "Paket",
  "materials.charge.fuel_surcharge": "Treibstoffzuschlag",
  "materials.charge.small_order_fee": "Mindermengenzuschlag",
  "materials.charge.pallet_fee": "Paletten- oder Verpackungsgebühr",
  "materials.charge.cutting_handling_fee": "Zuschnitt- oder Bearbeitungsgebühr",
  "materials.charge.restocking_fee": "Wiedereinlagerungsgebühr",
  "materials.charge.sales_tax": "Umsatzsteuer",
  "materials.charge.early_pay_discount": "Skonto",
  "materials.charge.promotional_discount": "Aktions- oder Mengenrabatt",
  "materials.charge.credit_return": "Gutschrift oder Rücksendung",
  "materials.charge.other_charge": "Sonstige Gebühr",
  "materials.catalog.empty":
    "Ihr Katalog ist leer. Artikel erscheinen hier, sobald wir Ihre Rechnungspositionen zuordnen.",
  "materials.catalog.items": "Artikel",
  "materials.catalog.filter": "Artikel filtern",
  // §1.88: the vendor catalog and a master item's vendors.
  "materials.vendors.title": "Lieferantenkatalog",
  "materials.vendors.description": "Was jeder Lieferant Ihnen verkauft, mit dem letzten Preis.",
  "materials.vendors.subtitle": { one: "{count} Lieferant", other: "{count} Lieferanten" },
  "materials.vendors.empty":
    "Noch keine Lieferantenartikel. Wir fügen sie hinzu, wenn wir die Positionen einer Rechnung zuordnen, oder aus der Preisliste eines Lieferanten.",
  "materials.vendors.none": "{vendor} hat noch keine Artikel im Katalog.",
  "materials.vendors.pick": "Lieferant",
  "materials.vendors.option": {
    one: "{name} ({count} Artikel)",
    other: "{name} ({count} Artikel)",
  },
  "materials.vendors.lastPriced": "Zuletzt bepreist am {date}",
  "materials.vendors.search": "Artikelnummer, Name oder Material suchen",
  "materials.vendors.noMatch": "Keine Artikel passen zu Ihrer Suche.",
  "materials.vendors.listedOn": "Gelistet am {date}",
  "materials.vendors.agreed": "Vereinbart",
  "materials.vendors.tolerance": "Toleranz {value}",
  "materials.vendors.history": "Verlauf",
  "materials.vendors.contract.title": "Gültiger Vertrag",
  "materials.vendors.contract.dates": "{name}, {from} bis {to}",
  "materials.vendors.contract.datesOpen": "{name}, ab {from}",
  "materials.vendors.contract.net": "Netto {days} Tage",
  "materials.vendors.contract.freightIncluded": "Fracht inbegriffen",
  "materials.vendors.contract.freightCharged": "Fracht berechnet",
  "materials.vendors.contract.leadTime": "Lieferung in {days} Tagen",
  "materials.vendors.contract.renews": "Verlängert sich automatisch; {days} Tage Kündigungsfrist",
  "materials.vendors.contract.noRenew": "Verlängert sich nicht automatisch",
  "materials.vendors.contract.termination": "{days} Tage Kündigungsfrist",
  "materials.vendors.contract.priceHold": "Preise gelten bis {date}",
  "materials.vendors.contract.maxIncrease": "Erhöhungen bis {pct}% pro Jahr",
  "materials.vendors.contract.multiplier": "{name}: {value}-facher Satz",
  "materials.vendors.contract.premium": "{name}: +{pct}%",
  "materials.vendors.contract.uplift": "{name}: +{pct}% in {states}",
  "materials.vendors.contract.multiplierCap": "Zuschlagsfaktoren zusammen höchstens {value}-fach",
  "materials.vendors.contract.minHours": "Mindestens {hours} Stunden pro Einsatz",
  "materials.vendors.contract.cap": "Höchstens {amount}",
  "materials.vendors.contract.expensesAtCost": "Auslagen zum Selbstkostenpreis",
  "materials.vendors.contract.expensesMarkup": "Auslagen zum Selbstkostenpreis plus {pct}%",
  "materials.vendors.contract.expensesNotBillable": "Auslagen nicht abrechenbar",
  "materials.vendors.contract.coversAll": "Gilt für alles von diesem Lieferanten",
  "materials.vendors.contract.coversSome":
    "Gilt für die vereinbarten Artikel; der Rest wird mit früheren Preisen verglichen",
  "materials.vendors.holds": "{qty} × {unit}",
  "materials.vendors.preferred": "Bevorzugt",
  "materials.vendors.discontinued": "Ausgelaufen",
  "materials.vendors.active": "Aktiv",
  "materials.vendors.col.sku": "Artikelnr.",
  "materials.vendors.col.theirName": "Ihre Bezeichnung",
  "materials.vendors.col.pack": "Gebinde",
  "materials.vendors.col.on": "Am",
  "materials.vendors.col.from": "Quelle",
  "materials.vendors.col.listPrice": "Listenpreis",
  "materials.vendors.col.status": "Status",
  "materials.vendors.col.perUnit": "Pro {unit}",
  "materials.vendors.source.invoice": "Rechnung",
  "materials.vendors.source.quote": "Angebot",
  "materials.vendors.source.qbo_bill": "QuickBooks-Rechnung",
  "materials.vendors.source.import": "Preisliste",
  "materials.vendors.source.person": "Ihr Team",
  "materials.item.back": "Alle Materialien",
  "materials.item.loading": "Material wird geladen…",
  "materials.item.vendors": "Lieferanten, pro {unit}",
  "materials.item.vendorsNote":
    "Ihr bevorzugter Lieferant zuerst, dann der niedrigste Preis pro {unit}. Ein Preis, den wir nicht in {unit} umrechnen können, wird nicht verglichen.",
  "materials.item.noVendors": "Noch kein Lieferant verkauft Ihnen dieses Material.",
  "materials.review.loading": "Positionen werden geladen…",
  "materials.review.line": "{qty} zu {price}",
  "materials.review.now": "Zugeordnet: {item}",
  "materials.review.matched": "Zugeordnet",
  "materials.review.newItem": "Neuer Artikel",
  "materials.review.skipped": "Übersprungen",
  "materials.review.pick": "Katalogartikel für {line}",
  "materials.review.candidate": "{name} ({sure} sicher)",
  "materials.review.match": "Zuordnen",
  "materials.review.skip": "Überspringen",
  "materials.review.allDecided": "Alle Positionen sind entschieden.",
  "materials.review.left": {
    one: "Offene Position: {left} von {count}.",
    other: "Offene Positionen: {left} von {count}.",
  },
  "materials.review.finish": "Prüfung abschließen",
  // §1.164: Confirm matches (sales.review.*). Written with the code; a fluent speaker reviews it
  // before a client sees it, as the rest of this file.
  "sales.review.loading": "Zeilen werden geladen…",
  "sales.review.unsure": {
    one: "{count} Zeile, bei der wir unsicher waren",
    other: "{count} Zeilen, bei denen wir unsicher waren",
  },
  "sales.review.noneFound": {
    one: "Keine Zuordnung gefunden ({count})",
    other: "Keine Zuordnung gefunden ({count})",
  },
  "sales.review.matched": {
    one: "Zugeordnet ({count})",
    other: "Zugeordnet ({count})",
  },
  "sales.review.approveHigh": {
    one: "Alle mit hoher Sicherheit freigeben ({count})",
    other: "Alle mit hoher Sicherheit freigeben ({count})",
  },
  "sales.review.allDecided": "Jede Zeile ist entschieden.",
  "sales.review.left": {
    one: "{left} von {count} Zeile wartet auf Sie.",
    other: "{left} von {count} Zeilen warten auf Sie.",
  },
  "sales.review.finish": "Abschließen",
  "sales.review.noMatch": "Keine Zuordnung",
  "sales.review.confirmed": "Bestätigt",
  "sales.review.noneWord": "Keine Zuordnung gefunden",
  "sales.review.matchedWord": "Zugeordnet",
  "sales.review.row": "Zeile {n}",
  "sales.review.confidence": "{word} ({sure})",
  "sales.review.confidence.high": "Hoch",
  "sales.review.confidence.medium": "Mittel",
  "sales.review.confidence.low": "Niedrig",
  "sales.review.found.email": "Gleiche E-Mail",
  "sales.review.found.phone": "Gleiche Telefonnummer",
  "sales.review.found.website": "Gleiche Website",
  "sales.review.found.duns": "Gleiche D-U-N-S-Nummer",
  "sales.review.found.address": "Gleiche Anschrift",
  "sales.review.found.alias": "Ein Name, den Sie schon bestätigt haben",
  "sales.review.found.name": "Ähnlicher Name",
  "sales.review.found.meaning": "Ähnliche Bedeutung",
  "sales.review.found.model": "Die Wahl des Modells",
  "sales.review.found.person": "Ihre Wahl",
  "sales.review.fieldColumn": "Feld",
  "sales.review.sheet": "Ihre Tabelle",
  "sales.review.suggested": "Vorgeschlagen",
  "sales.review.record": "In Ihrem CRM",
  "sales.review.field.name": "Name",
  "sales.review.field.company": "Firma",
  "sales.review.field.email": "E-Mail",
  "sales.review.field.phone": "Telefon",
  "sales.review.field.website": "Website",
  "sales.review.field.duns": "D-U-N-S",
  "sales.review.field.address": "Adresse",
  "sales.review.field.deal": "Geschäft",
  "sales.review.differs": "Abweichend",
  "sales.review.noValues": "Diese Zeile hat keinen der Werte, die wir vergleichen.",
  "sales.review.approve": "Freigeben",
  "sales.review.pick": "Anderer Eintrag für Zeile {n}",
  "sales.review.another": "Anderer Kandidat…",
  "sales.review.candidate": "{record} ({word}, {sure})",
  "sales.review.use": "Diesen verwenden",
  "sales.review.lookUp": "Suchen",
  "sales.review.module": "Wo suchen",
  "sales.review.search": "In {module} suchen",
  "sales.review.searchHint": "Name, Firma, E-Mail, Telefon oder Geschäft",
  "sales.review.nothingFound": "Nichts gefunden für „{q}“.",
  "sales.review.choose": "Auswählen",
  // P-8: US texting registration (docs/plan.md §1.70)
  "settingsPage.texting": "SMS in den USA",
  "texting.subtitle":
    "Die Netzbetreiber verlangen, dass Ihr Unternehmen registriert ist, bevor wir für Sie SMS an US-Nummern senden. Beschreiben Sie es einmal. Wir senden es an Twilio und halten Sie auf dem Laufenden.",
  "texting.adminOnly": "Ihr Administrator gibt die Unternehmensdaten für SMS in den USA an.",
  "texting.notAvailable":
    "SMS sind für Sie noch nicht eingerichtet. Fragen Sie uns, dann richten wir sie ein.",
  "texting.status": "Wo es steht",
  "texting.stage.draft": "Wartet auf Ihre Angaben",
  "texting.stage.submitted": "Bei Twilio",
  "texting.stage.campaign": "In Prüfung bei den Netzbetreibern",
  "texting.stage.ready": "SMS sind bereit",
  "texting.stage.needs_changes": "Twilio braucht Änderungen",
  "texting.stage.suspended": "Angehalten",
  "texting.stageHelp.draft":
    "Füllen Sie das Formular unten aus. Wir prüfen es und senden es an Twilio.",
  "texting.stageHelp.submitted": "Twilio prüft Ihr Unternehmen. Das dauert meist ein paar Tage.",
  "texting.stageHelp.campaign":
    "Ihr Unternehmen ist bestätigt. Die Netzbetreiber prüfen, wie Sie SMS senden. Das dauert bis zu einer Woche.",
  "texting.stageHelp.ready": "Ihre Agenten können von Ihrer Nummer aus SMS an US-Nummern senden.",
  "texting.stageHelp.needs_changes":
    "Ändern Sie unten, was Twilio verlangt hat, und speichern Sie. Wir senden es erneut.",
  "texting.stageHelp.suspended":
    "Wir arbeiten mit dem Twilio-Support daran. Bis dahin können keine SMS an US-Nummern gesendet werden.",
  "texting.needs": "Was Twilio verlangt hat",
  "texting.locked":
    "Ihre Angaben liegen jetzt bei Twilio. Sie können sie ändern, wenn Twilio darum bittet.",
  "texting.business": "Ihr Unternehmen",
  "texting.legalName": "Firmenname",
  "texting.legalNameHelp": "Genau wie in Ihrem EIN-Schreiben (CP 575 oder 147C).",
  "texting.businessType": "Rechtsform",
  "texting.industry": "Branche",
  "texting.companyType": "Art",
  "texting.companyType.private": "Privatunternehmen",
  "texting.companyType.non-profit": "Gemeinnützig",
  "texting.companyType.government": "Behörde",
  "texting.website": "Website",
  "texting.websiteHelp": "Sie muss ohne Anmeldung öffnen und zu Ihrem Firmennamen passen.",
  "texting.ein": "EIN",
  "texting.einHelp": "Wir speichern sie verschlüsselt und zeigen sie nie wieder an.",
  "texting.einSet": "Gespeichert ({hint}). Geben Sie sie nur erneut ein, um sie zu ersetzen.",
  "texting.address": "Adresse",
  "texting.street": "Straße",
  "texting.streetSecondary": "Büro oder Einheit",
  "texting.city": "Ort",
  "texting.region": "Bundesstaat",
  "texting.postalCode": "Postleitzahl (ZIP)",
  "texting.rep": "Wer für das Unternehmen sprechen kann",
  "texting.firstName": "Vorname",
  "texting.lastName": "Nachname",
  "texting.title": "Berufsbezeichnung",
  "texting.position": "Position",
  "texting.phone": "Telefon",
  "texting.phoneHelp": "Mit Ländervorwahl, z. B. +15125550199.",
  "texting.email": "E-Mail",
  "texting.texts": "Ihre SMS",
  "texting.volume": "SMS pro Tag",
  "texting.volume.low": "Weniger als 6.000",
  "texting.volume.standard": "6.000 oder mehr",
  "texting.uses": "Wem Sie schreiben",
  "texting.uses.team": "Ihrem Team",
  "texting.uses.vendors": "Ihren Lieferanten",
  "texting.uses.customer_care": "Ihren Kunden, zu ihren Bestellungen",
  "texting.noMarketing": "Wir registrieren nur die SMS Ihres eigenen Unternehmens, nie Marketing.",
  "texting.optIn": "Wie Personen Ihren SMS zustimmen",
  "texting.optInHelp":
    "In Ihren Worten: wo sie ihre Nummer angeben und wozu sie zustimmen. Mindestens 40 Zeichen.",
  "texting.optInRelationship": "Mit dem Text für Ihre Anmeldeseite beginnen",
  "texting.optInRelationshipHelp":
    "Er beschreibt Ihren Anmeldelink und die E-Mail-Einladungen, die Netzbetreiber öffnen und prüfen können. Passen Sie ihn an, wenn Sie mehr tun.",
  "texting.privacy": "Link zur Datenschutzerklärung",
  "texting.terms": "Link zu den Bedingungen",
  "texting.hasLinks": "Unsere SMS enthalten Links",
  "texting.hasPhones": "Unsere SMS enthalten Telefonnummern",
  "texting.fees":
    "Twilio berechnet eine einmalige Registrierungsgebühr und eine monatliche Gebühr. Sie werden als Credits abgerechnet.",
  "texting.save": "Angaben speichern",
  "texting.saved": "Gespeichert. Wir prüfen Ihre Angaben und senden sie an Twilio.",
  "texting.problem": "Prüfen Sie die oben markierten Felder.",
  // P-9: purchase requests, the line review and the vendor choice (docs/plan.md §1.71). A fluent speaker's review is still needed.
  "materials.requests.title": "Bestellanfragen",
  "materials.requests.description":
    "Was Ihr Team kaufen wollte, die Angebote und die Bestellungen.",
  "materials.requests.empty": "Noch keine Bestellanfragen.",
  "materials.requests.asked": "Angefragt am {date}",
  "materials.requests.neededBy": "Benötigt bis {date}",
  "materials.requests.order": "Bestellung {ref}",
  "materials.requests.items": {
    one: "{count} Artikel",
    other: "{count} Artikel",
  },
  "materials.requests.quotes": {
    one: "{received} von {count} Angebot da",
    other: "{received} von {count} Angeboten da",
  },
  "materials.requests.status.open": "Offen",
  "materials.requests.status.quoting": "Angebote angefragt",
  "materials.requests.status.quoted": "Angebote da",
  "materials.requests.status.ordered": "Bestellt",
  "materials.requests.status.cancelled": "Storniert",
  "materials.requests.status.closed": "Abgeschlossen",
  "materials.request.back": "Alle Anfragen",
  "materials.request.loading": "Anfrage wird geladen…",
  "materials.request.lines": "Was angefragt wurde",
  "materials.request.quotes": "Angebote",
  "materials.request.compare": "Vergleich",
  "materials.request.documents": "Dokumente",
  "materials.request.orders": "Bestellungen",
  "materials.request.howMany": "Wie viele?",
  "materials.request.unmatched": "Noch nicht zugeordnet",
  "materials.request.deliver": "Liefern an {place}",
  "materials.request.pickup": "Abholung",
  "materials.request.quote.draft": "Nicht gesendet",
  "materials.request.quote.sent": "Wartet auf Antwort",
  "materials.request.quote.received": "Angebot da",
  "materials.request.quote.declined": "Abgelehnt",
  "materials.request.quote.expired": "Keine Antwort",
  "materials.request.col.item": "Artikel",
  "materials.request.col.qty": "Menge",
  "materials.request.col.total": "Summe",
  "materials.request.notQuoted": "Nicht angeboten",
  "materials.request.unavailable": "Nicht verfügbar",
  "materials.request.suggested": "Wir empfehlen {vendor}: {total}",
  "materials.request.suggestedSplit": "Wir empfehlen, die Bestellung aufzuteilen",
  "materials.request.chosen": "Sie haben {vendor} gewählt",
  "materials.request.chosenSplit": "Sie haben eine Aufteilung gewählt",
  "materials.request.doc.purchase_order": "Bestellung",
  "materials.request.doc.rfq": "Angebotsanfrage",
  "materials.request.doc.other": "Dokument",
  "materials.request.lead": {
    one: "{count} Tag",
    other: "{count} Tage",
  },
  "materials.lineReview.loading": "Positionen werden geladen…",
  "materials.lineReview.pick": "Katalogartikel für {line}",
  "materials.lineReview.qty": "Wie viele von {line}",
  "materials.lineReview.choose": "Artikel wählen",
  "materials.lineReview.save": "Position speichern",
  "materials.lineReview.settled": "Geklärt",
  "materials.lineReview.allSettled": "Jede Position hat Artikel und Menge.",
  "materials.lineReview.left": {
    one: "Noch {left} von {count} Position.",
    other: "Noch {left} von {count} Positionen.",
  },
  "materials.lineReview.finish": "Fertig",
  "materials.choice.loading": "Angebote werden geladen…",
  "materials.choice.none": "Noch keine Angebote eingegangen.",
  "materials.choice.pick": "{vendor} wählen",
  "materials.choice.pickSplit": "Aufteilung wählen",
  "materials.choice.picked": "Gewählt",
  "materials.choice.suggested": "Empfohlen",
  "materials.choice.incomplete": "Nicht alle Positionen angeboten",
  "materials.choice.late": "Später als benötigt",
  "materials.choice.finish": "Fertig",

  // ── Marketing area (M50, plan §1.78): the whole block is for the fluent review ──
  "marketing.downloadCsv": "CSV herunterladen",
  "marketing.site": "Website",
  "marketing.noSite": "Noch wird keine Website gemessen",
  "marketing.noSiteLine":
    "Wir fügen Ihre Website hinzu und schicken Ihnen ein Code-Snippet für ihre Seiten. Die Zahlen erscheinen hier am Tag danach.",
  "marketing.smallSample": "Kleine Stichprobe",
  "marketing.privacy":
    "Gezählt ohne Cookies. Wir speichern keine IP-Adressen und nichts, das einen Besucher benennt.",
  "marketing.period": "Zeitraum",
  "marketing.period.7": "Letzte 7 Tage",
  "marketing.period.28": "Letzte 28 Tage",
  "marketing.period.90": "Letzte 90 Tage",
  "marketing.rangeLine": {
    one: "{period}, verglichen mit dem Tag davor.",
    other: "{period}, verglichen mit den {count} Tagen davor.",
  },
  "marketing.notCounted": {
    one: "{count} Tag ist noch nicht gezählt.",
    other: "{count} Tage sind noch nicht gezählt.",
  },
  "marketing.change.up": "{by} mehr als in den Tagen davor",
  "marketing.change.down": "{by} weniger als in den Tagen davor",
  "marketing.change.same": "Wie in den Tagen davor",
  "marketing.seconds": "{n} s",
  "marketing.minutes": "{n} min",
  "marketing.minutesSeconds": "{m} min {s} s",
  "marketing.band.under": "Unter {to}",
  "marketing.band.over": "{from} oder mehr",
  "marketing.band.between": "{from} bis {to}",
  "marketing.source.direct": "Direkt",
  "marketing.source.search": "Suche",
  "marketing.source.social": "Soziale Netzwerke",
  "marketing.source.referral": "Eine andere Website",
  "marketing.source.campaign": "Kampagne",
  "marketing.source.internal": "Ihre eigene Website",
  "marketing.col.page": "Seite",
  "marketing.col.views": "Aufrufe",
  "marketing.col.goals": "Ziele",
  "marketing.col.source": "Herkunft",
  "marketing.col.visits": "Besuche",
  "marketing.col.query": "Suche",
  "marketing.col.impressions": "Angezeigt",
  "marketing.col.clicks": "Klicks",
  "marketing.col.position": "Position",
  "marketing.website.title": "Website",
  "marketing.website.description":
    "Die Besuche Ihrer Website, die gelesenen Seiten und woher die Besucher kamen.",
  "marketing.website.subtitle":
    "Besuche, Ziele und Seiten Ihrer Website, nach abgeschlossenem Tag.",
  "marketing.website.visits": "Besuche",
  "marketing.website.pagesRead": { one: "{count} Seite gelesen", other: "{count} Seiten gelesen" },
  "marketing.website.goals": "Ziel erreicht",
  "marketing.website.goalShare": "{rate} der Besuche",
  "marketing.website.bounce": "Sofort wieder gegangen",
  "marketing.website.bounceNote": {
    one: "{count} Besuch las eine Seite und ging",
    other: "{count} Besuche lasen eine Seite und gingen",
  },
  "marketing.website.engaged": "Mittlere Verweildauer",
  "marketing.website.perVisit": "Pro Besuch",
  "marketing.website.byDay": "Besuche pro Tag",
  "marketing.website.byDayLabel": "Besuche pro Tag, {period}",
  "marketing.website.noVisits": "Keine Besuche an diesen Tagen",
  "marketing.website.noVisitsLine":
    "Sobald das Snippet auf den Seiten Ihrer Website ist, erscheinen die Besuche hier am Tag danach.",
  "marketing.website.pages": "Meistgelesene Seiten",
  "marketing.website.noPages": "Noch keine Seite gelesen.",
  "marketing.website.sources": "Woher die Besuche kamen",
  "marketing.website.noSources": "Noch keine Besuche.",
  "marketing.website.filtered": {
    one: "{count} Anfrage eines Bots oder Skripts wurde nicht gezählt.",
    other: "{count} Anfragen von Bots und Skripten wurden nicht gezählt.",
  },
  "marketing.search.title": "Suche",
  "marketing.search.description": "Wie Ihre Website in den Suchen von Google und Bing erscheint.",
  "marketing.search.subtitle": "Ihre Website bei Google und Bing: Anzeigen, Klicks und Positionen.",
  "marketing.search.provider": "Suchmaschine",
  "marketing.search.provider.all": "Google und Bing",
  "marketing.search.provider.google": "Google",
  "marketing.search.provider.bing": "Bing",
  "marketing.search.none": "Noch keine Suchzahlen",
  "marketing.search.noneLine":
    "Sobald Search Console oder Bing verbunden ist, erscheinen die Zahlen hier am Tag danach.",
  "marketing.search.rangeLine": "{period}. Die Zahlen reichen bis {day}.",
  "marketing.search.capped": "Der Zeitraum endet, wo die Zahlen enden.",
  "marketing.search.impressions": "In Suchen angezeigt",
  "marketing.search.clicks": "Klicks",
  "marketing.search.ctr": "Klickrate",
  "marketing.search.position": "Durchschnittliche Position",
  "marketing.search.positionNote": "1 ist ganz oben auf der ersten Seite",
  "marketing.search.queries": "Häufigste Suchen",
  "marketing.search.noQueries": "Keine Suchen an diesen Tagen.",
  "marketing.search.private":
    "Google hält manche Suchen privat, deshalb ergeben die Suchen zusammen nicht die Summen.",
  "marketing.search.pages": "Meistgefundene Seiten",
  "marketing.search.close": "Knapp hinter Seite eins",
  "marketing.search.closeLine": "Positionen 8 bis 20",
  "marketing.search.closeNone": "Keine Suche liegt knapp hinter der ersten Seite.",
  "marketing.weekly.title": "Wochenbericht",
  "marketing.weekly.description":
    "Der Bericht jeder Woche zu Ihrer Website und der Suche, mit drei vorgeschlagenen Schritten.",
  "marketing.weekly.subtitle":
    "Was sich an Ihrer Website und in der Suche geändert hat, Woche für Woche.",
  "marketing.weekly.none": "Noch kein Wochenbericht",
  "marketing.weekly.noneLine":
    "Jeden Montag schreiben wir einen Bericht über die Woche davor. Der erste kommt nach einer Woche mit Zahlen.",
  "marketing.weekly.week": "Woche vom {period}",
  "marketing.weekly.sources": {
    one: "Jede Zahl darin stammt aus {count} Datensatz Ihrer Zahlen.",
    other: "Jede Zahl darin stammt aus {count} Datensätzen Ihrer Zahlen.",
  },
  "marketing.weekly.changes": "Was sich geändert hat",
  "marketing.weekly.causes": "Warum, vermutlich",
  "marketing.weekly.unknown": "Was wir nicht wissen können",
  "marketing.weekly.actions": "Vorgeschlagene Schritte",
  "marketing.weekly.actionsLine": "Ihr Ansprechpartner bei Mezonas geht sie mit Ihnen durch",
  "marketing.weekly.noActions": "Diese Woche keine Schritte.",
  "marketing.weekly.action.open": "Offen",
  "marketing.weekly.action.done": "Erledigt",
  "marketing.weekly.action.not_now": "Nicht jetzt",
  "marketing.weekly.past": "Berichte",
  "marketing.weekly.new": "Neu",
  // B-6 (docs/plan.md §1.79): the Bookkeeping area's portal words. Fluent review: the whole block.
  "bookkeeping.transactions.title": "Bankbuchungen",
  "bookkeeping.transactions.description":
    "Ihre Bank- und Kartenbuchungen und wo jede in QuickBooks gebucht wurde.",
  "bookkeeping.transactions.empty":
    "Noch keine Buchungen. Sie erscheinen hier, sobald Ihre Bank verbunden ist.",
  "bookkeeping.transactions.date": "Datum",
  "bookkeeping.transactions.account": "Konto",
  "bookkeeping.transactions.payee": "An oder von",
  "bookkeeping.transactions.amount": "Betrag",
  "bookkeeping.transactions.status": "Status",
  "bookkeeping.transactions.bookedTo": "Gebucht auf",
  "bookkeeping.transactions.booked": "{count} gebucht",
  "bookkeeping.transactions.waiting": "{count} warten auf Sie",
  "bookkeeping.status.pending": "Bei der Bank vorgemerkt",
  "bookkeeping.status.new": "Neu",
  "bookkeeping.status.matched": "Schon in QuickBooks",
  "bookkeeping.status.proposed": "Vorgeschlagen",
  "bookkeeping.status.needs_review": "Wartet auf Sie",
  "bookkeeping.status.approved": "Freigegeben",
  "bookkeeping.status.posted": "Gebucht",
  "bookkeeping.status.excluded": "Ausgelassen",
  "bookkeeping.status.removed": "Von der Bank entfernt",
  "bookkeeping.status.skipped": "Nicht gebucht",
  "bookkeeping.review.loading": "Buchungen werden geladen…",
  "bookkeeping.review.suggested": "Wir schlagen {account} vor",
  "bookkeeping.review.noSuggestion": "Noch kein Vorschlag",
  "bookkeeping.review.openBill":
    "Ist das die Zahlung einer offenen Lieferantenrechnung: {what}? Wenn ja, ordnen Sie sie in QuickBooks dieser Rechnung zu und lassen Sie sie hier aus.",
  "bookkeeping.review.openInvoice":
    "Ist das der Zahlungseingang einer offenen Rechnung: {what}? Wenn ja, ordnen Sie ihn in QuickBooks dieser Rechnung zu und lassen Sie ihn hier aus.",
  "bookkeeping.review.openBillPaid":
    "QuickBooks zeigt diese Lieferantenrechnung als bezahlt: {what}. Wenn dies diese Zahlung ist, lassen Sie sie hier aus.",
  "bookkeeping.review.openInvoicePaid":
    "QuickBooks zeigt diese Rechnung als bezahlt: {what}. Wenn dies dieser Zahlungseingang ist, lassen Sie ihn hier aus.",
  "bookkeeping.review.pairHeld":
    "Buchung {what}: kann die andere Seite einer Umbuchung sein, die nicht gebucht oder ausgelassen wurde. Entscheiden Sie beide zusammen.",
  "bookkeeping.review.resent":
    "Die Bank hat dies erneut gesendet, nachdem sie eine frühere Kopie entfernt hat. Entscheiden Sie hier: Bis dahin wird nichts dafür gebucht.",
  "bookkeeping.review.approve": "Freigeben",
  "bookkeeping.review.account": "Konto für {payee}",
  "bookkeeping.review.why": "Warum, in wenigen Worten (optional)",
  "bookkeeping.review.rule": "Diesen Empfänger künftig immer so buchen",
  "bookkeeping.review.book": "Buchen",
  "bookkeeping.review.exclude": "Auslassen",
  "bookkeeping.review.done": "Fertig",
  "bookkeeping.review.left": "Noch {left} von {count}",
  "bookkeeping.review.allDone": "Alles entschieden",
  "bookkeeping.questions.loading": "Konten werden geladen…",
  "bookkeeping.questions.ask": "Wofür verwenden Sie {account}?",
  "bookkeeping.questions.examples": "Bisher hier gebucht: {payees}",
  "bookkeeping.questions.answered": "Beantwortet",
  "bookkeeping.questions.save": "Speichern",
  "bookkeeping.questions.done": "Fertig",
  // R-1 (docs/plan.md §1.80): reconciliation.
  "bookkeeping.recon.loading": "Abstimmung wird geladen…",
  "bookkeeping.recon.difference": "Differenz",
  "bookkeeping.recon.unexplainedBy": "{amount} nicht erklärt",
  "bookkeeping.recon.startGap":
    "Die Anfangssalden weichen um {amount} ab, und nichts aus der letzten Freigabe Übertragene erklärt das. Ergänzen Sie, was zu Beginn des Zeitraums offen war, etwa einen vorher ausgestellten Scheck, der im Zeitraum eingelöst wurde.",
  "bookkeeping.recon.asOf": "Stand {day}",
  "bookkeeping.recon.outcome.balanced": "Ausgeglichen",
  "bookkeeping.recon.outcome.explained": "Erklärt",
  "bookkeeping.recon.outcome.unexplained": "Nicht erklärt",
  "bookkeeping.recon.status.open": "Offen",
  "bookkeeping.recon.status.signed_off": "Abgezeichnet",
  "bookkeeping.recon.status.superseded": "Ersetzt",
  "bookkeeping.recon.suggestions": "Unsere Vorschläge",
  "bookkeeping.recon.accept": "Annehmen",
  "bookkeeping.recon.reject": "Ablehnen",
  "bookkeeping.recon.left": "Noch zu erklären",
  "bookkeeping.recon.nothingLeft": "Alles stimmt überein.",
  "bookkeeping.recon.pick": "{item} auswählen",
  "bookkeeping.recon.carried": "Vom letzten Mal",
  "bookkeeping.recon.labelFor": "Kennzeichnung für {item}",
  "bookkeeping.recon.label.none": "Keine Kennzeichnung",
  "bookkeeping.recon.label.timing": "Unterwegs",
  "bookkeeping.recon.label.missing": "Nur auf einer Seite",
  "bookkeeping.recon.label.amount_differs": "Betrag weicht ab",
  "bookkeeping.recon.label.duplicate": "Doppelt",
  "bookkeeping.recon.matchPicked": "Ausgewählte zuordnen",
  "bookkeeping.recon.matched": "Zugeordnet ({count})",
  "bookkeeping.recon.method.exact": "Gleiche Referenz",
  "bookkeeping.recon.method.amount_date": "Gleicher Betrag und Tag",
  "bookkeeping.recon.method.group": "Summe passt",
  "bookkeeping.recon.method.model": "Unser Vorschlag",
  "bookkeeping.recon.method.person": "Von Ihnen zugeordnet",
  "bookkeeping.recon.method.counterparty": "Gleicher Partner und Betrag",
  "bookkeeping.recon.method.partial": "Teilzahlung",
  "bookkeeping.recon.method.similar": "Ähnliche Namen",
  "bookkeeping.recon.unmatch": "Rückgängig",
  "bookkeeping.recon.add": "Hinzufügen, was einer Seite fehlt",
  "bookkeeping.recon.addSide": "Seite",
  "bookkeeping.recon.addDate": "Datum",
  "bookkeeping.recon.addAmount": "Betrag",
  "bookkeeping.recon.addWhat": "Was es ist",
  "bookkeeping.recon.addButton": "Hinzufügen",
  "bookkeeping.recon.note": "Notiz (optional)",
  "bookkeeping.recon.cantSign":
    "Erklären Sie zuerst {amount}: Posten zuordnen oder Fehlendes hinzufügen.",
  "bookkeeping.recon.signOff": "Abzeichnen",
  "bookkeeping.recons.title": "Abstimmungen",
  "bookkeeping.recons.description":
    "Jedes Bank- und Kartenkonto Monat für Monat mit QuickBooks abgeglichen.",
  "bookkeeping.recons.waiting": "{count} warten auf Sie",
  "bookkeeping.recons.empty": "Noch keine Abstimmungen. Die erste läuft nach Monatsende.",
  "bookkeeping.recons.asOf": "Stand",
  "bookkeeping.recons.compared": "Verglichen",
  "bookkeeping.recons.unexplained": "Nicht erklärt",
  "bookkeeping.recons.result": "Ergebnis",
  "bookkeeping.recons.status": "Status",

  // ── R8: Geschäftszeiten, Arbeitszeiten der Personen, Kanäle, Verbindungen nach Art ──
  "hours.title": "Arbeitszeiten und Abwesenheiten",
  "hours.week": "Ihre Woche",
  "hours.closed": "Geschlossen",
  "hours.dayRange": "{from} bis {to}",
  "hours.stretch": "{from} bis {to}",
  "hours.to": "bis",
  "hours.opensOn": "{day}: öffnet um",
  "hours.closesOn": "{day}: schließt um",
  "hours.addStretch": "Zeitraum hinzufügen",
  "hours.removeStretch": "Entfernen",
  "hours.zone": "Zeitzone: {zone}",
  "hours.usHolidays": "An US-Bundesfeiertagen geschlossen",
  "hours.usHolidaysHelp": "Neujahr, Thanksgiving, Weihnachten und die übrigen.",
  "hours.usHolidaysOn": "An US-Bundesfeiertagen geschlossen.",
  "hours.usHolidaysOff": "An US-Bundesfeiertagen geöffnet.",
  "hours.closedDates": "Schließtage",
  "hours.closedDatesHelp":
    "Tage, an denen Sie zusätzlich zur Woche oben geschlossen haben, etwa bei Betriebsferien.",
  "hours.closedDatesNone": "Keine Schließtage.",
  "hours.date": "Datum",
  "hours.addDate": "Datum hinzufügen",
  "hours.removeDate": "{date} entfernen",
  "hours.default": "Standard",
  "hours.useDefault": "Standard verwenden: Montag bis Freitag, 8 bis 18 Uhr",
  "hours.saving": "Wird gespeichert…",
  "hours.change": "Zeiten ändern",
  "hours.away": "Abwesend",
  "hours.awayNone": "Keine Abwesenheiten.",
  "hours.awayRange": "{from} bis {to}",
  "hours.awayUntil": "Abwesend bis {date}",
  "hours.awayFrom": "Abwesend ab",
  "hours.awayTo": "Bis (optional)",
  "hours.awayAdd": "Abwesenheit hinzufügen",
  "hours.awayHelp":
    "Während jemand abwesend ist, überspringen Freigaben und Fragen diese Person und gehen an die nächste.",
  "hours.person.usesBusiness": "Geschäftszeiten",
  "hours.person.businessHelp": "Arbeitet, wenn das Unternehmen geöffnet ist.",
  "hours.person.own": "Eigene Zeiten",
  "hours.person.ownHelp": "Wählen Sie unten die Tage und Zeiten.",
  "hours.person.businessShort": "Geschäftszeiten",
  "hours.person.ownShort": "Eigene Zeiten",
  "hours.problem.order": "{day}: Jede Schließzeit muss nach der Öffnungszeit liegen.",
  "hours.problem.overlap": "{day}: Die Zeiträume überschneiden sich.",
  "hours.problem.away": "Das Enddatum liegt vor dem Startdatum.",
  "hours.problem.none":
    "Geben Sie mindestens einem Tag Öffnungszeiten: Eine Woche ohne Öffnungszeiten kann nicht gespeichert werden.",
  "hours.contactUnlisted":
    "Die Zeiten dieses Kontakts können hier nicht angezeigt und daher auf dieser Seite nicht geändert werden.",
  "businessHours.subtitle":
    "Wann Ihr Unternehmen geöffnet ist. Eine Frist in Geschäftszeiten läuft nur, während die gefragte Person arbeitet.",
  "businessHours.zoneNote":
    "Ihre Zeitzone wird mit den Angaben zu Ihrem Unternehmen festgelegt. Um sie zu ändern,",
  "businessHours.zoneLink": "fragen Sie uns.",
  "businessHours.zonePrompt": "Bitte ändern Sie die Zeitzone meines Unternehmens auf: ",
  "businessHours.readOnly": "Nur Ihr Administrator kann dies ändern.",
  "settingsPage.hours": "Geschäftszeiten",
  "settingsPage.channels": "Kanäle",
  "channels.subtitle":
    "Die Nummer und die E-Mail-Adresse, von denen Ihre Agenten senden und antworten.",
  "channels.account": "Ihr Konto",
  "channels.accountHelp": "Alle Agenten nutzen diese, sofern sie keine eigenen haben.",
  "channels.accountNone":
    "Ihr Konto hat noch keine Nummer und keine E-Mail-Adresse. Wir richten sie für Sie ein.",
  "channels.handle": "E-Mail-Kennung",
  "channels.handleHelp":
    "Der Teil Ihrer Adressen nach dem Namen. Wir ändern ihn für Sie; frühere Kennungen funktionieren weiter.",
  "channels.agents": "Ihre Agenten",
  "channels.agentsNone": "Noch keine Agenten.",
  "channels.notSetUp": "Noch nicht eingerichtet",
  "channels.own": "Eigene",
  "channels.fromAccount": "Die Ihres Kontos",
  "channels.agentUsesAccount": "Nutzt die Nummer und E-Mail-Adresse Ihres Kontos.",
  "channels.change": "Nummern und Adressen richten wir ein. Um eine zu ändern,",
  "channels.changeLink": "fragen Sie uns.",
  "channels.changePrompt":
    "Bitte ändern Sie die Nummer oder E-Mail-Adresse, die meine Agenten nutzen: ",
  "teamPage.hours": "Zeiten",
  "teamPage.yourHours": "Ihre Zeiten",
  "teamPage.yourHoursHelp":
    "Wann Sie arbeiten und an welchen Tagen Sie abwesend sind. Freigaben und Fragen warten auf Ihre Zeiten und überspringen Sie, solange Sie abwesend sind.",
  "accounts.group.money": "Buchhaltung und Finanzen",
  "accounts.group.email": "E-Mail",
  "accounts.group.messages": "Nachrichten und Anrufe",
  "accounts.group.files": "Dateien und Tabellen",
  "accounts.group.sales": "Kunden und Vertrieb",
  "accounts.group.web": "Websites und Suche",
  "accounts.group.other": "Weitere Tools",
  // docs/plan.md §1.98: signing up for texts. REVIEW: needs a fluent speaker (§1.18).
  "peoplePage.textInvite": "Zu SMS einladen",
  "peoplePage.textInviteHint":
    "Wir senden jeder Person eine Einladung per E-Mail in Ihrem Namen. SMS beginnen nur, wenn sie sich anmeldet. Höchstens eine Erinnerung.",
  "peoplePage.textInviteSend": "Einladungen senden",
  "peoplePage.textInviteDone": "An {count} gesendet.",
  "peoplePage.textInviteSkipped":
    "{count} ausgelassen: keine E-Mail, bereits angemeldet, abgelehnt oder kürzlich gefragt.",
  "peoplePage.signupLink": "Anmeldelink für SMS",
  "peoplePage.signupLinkHint":
    "Teilen Sie ihn mit Ihrem Team. Jede Person meldet sich mit der eigenen Nummer an.",
  "peoplePage.signupLinkShow": "Link anzeigen",
  "peoplePage.signupLinkCopy": "Kopieren",
  "peoplePage.signupLinkCopied": "Kopiert",
  "peoplePage.signupLinkReplace": "Neuen Link erstellen",
  "peoplePage.signupLinkReplaceConfirm": "Erstellen: der alte funktioniert nicht mehr",
  "peoplePage.signupLinkReplaceHint":
    "Mit dem alten Link kann sich niemand mehr anmelden. Wer schon angemeldet ist, bleibt angemeldet.",
  // §1.100: the sign-in's second step.
  "error.wrong_code": "Dieser Code ist falsch oder abgelaufen.",
  "error.too_many_attempts":
    "Zu viele Versuche. Warten Sie 15 Minuten und versuchen Sie es erneut.",
  "error.code_service_failed":
    "Wir konnten den Code nicht senden oder prüfen. Versuchen Sie es erneut.",
  "error.second_factor_unavailable":
    "Codes können gerade nicht geprüft werden. Versuchen Sie es in einigen Minuten erneut.",
  "error.not_pending":
    "Diese Anmeldung wartet nicht mehr auf einen Code. Melden Sie sich erneut an.",
  "error.already_set_up": "Sie haben bereits eine Methode. Melden Sie sich damit an.",
  "error.method_not_allowed": "Mezonas-Mitarbeitende verwenden eine Authenticator-App.",
  "secondStep.eyebrow": "Anmelden",
  "secondStep.title": "Noch ein Schritt",
  "secondStep.intro": "Geben Sie den Code von Ihrem Telefon ein, um die Anmeldung abzuschließen.",
  "secondStep.setupTitle": "Zweiten Schritt einrichten",
  "secondStep.setupIntro":
    "Bei jeder Anmeldung fragen wir nach dem Passwort einen Code von Ihrem Telefon ab. Wählen Sie, wie Sie ihn erhalten möchten.",
  "secondStep.operatorOnly": "Mezonas-Mitarbeitende verwenden eine Authenticator-App.",
  "secondStep.method.totp": "Authenticator-App",
  "secondStep.method.totpHint":
    "Google Authenticator, Microsoft Authenticator, 1Password oder ähnlich.",
  "secondStep.method.sms": "SMS",
  "secondStep.method.smsHint": "Wir senden Ihnen einen Code per SMS.",
  "secondStep.method.whatsapp": "WhatsApp",
  "secondStep.method.whatsappHint": "Wir senden Ihnen einen Code über WhatsApp.",
  "secondStep.continue": "Weiter",
  "secondStep.totp.title": "Mezonas in Ihrer Authenticator-App hinzufügen",
  "secondStep.totp.step1":
    "Scannen Sie diesen Code mit Ihrer Authenticator-App, oder fügen Sie ein Konto hinzu und geben Sie den Schlüssel unten ein. Auf diesem Telefon können Sie die App direkt öffnen.",
  "secondStep.totp.qr": "QR-Code, um Mezonas zu Ihrer Authenticator-App hinzuzufügen",
  "secondStep.totp.openApp": "In meiner Authenticator-App öffnen",
  "secondStep.totp.key": "Einrichtungsschlüssel",
  "secondStep.totp.step2": "Geben Sie dann den 6-stelligen Code aus der App ein.",
  "secondStep.phone.country": "Land",
  "secondStep.phone.number": "Mobilnummer",
  "secondStep.phone.hint": "Wir senden jetzt einen Code an diese Nummer.",
  "secondStep.phone.invalid": "Geben Sie eine Mobilnummer ein, nur Ziffern.",
  "secondStep.phone.send": "Code senden",
  "secondStep.code.label": "Code",
  "secondStep.code.hintApp": "Der 6-stellige Code in Ihrer Authenticator-App.",
  "secondStep.code.hintSent": "Der Code, den wir an {phone} gesendet haben.",
  "secondStep.code.invalid": "Geben Sie den Code ein: 6 bis 8 Ziffern.",
  "secondStep.verify": "Bestätigen",
  "secondStep.remember": "Diesen Browser 30 Tage lang merken",
  "secondStep.resend": "Neuen Code senden",
  "secondStep.sent": "Wir haben einen neuen Code an {phone} gesendet.",
  "secondStep.otherMethod": "Andere Methode verwenden",
  "secondStep.useRecovery": "Stattdessen einen Wiederherstellungscode verwenden",
  "secondStep.recovery.title": "Wiederherstellungscode verwenden",
  "secondStep.recovery.label": "Wiederherstellungscode",
  "secondStep.recovery.hint":
    "Einer der Codes, die Sie bei der Einrichtung gespeichert haben, z. B. ABCD-2345. Jeder gilt einmal.",
  "secondStep.recovery.use": "Mit diesem Code anmelden",
  "secondStep.recovery.back": "Zurück zum Code",
  "secondStep.recovery.savedTitle": "Wiederherstellungscodes speichern",
  "secondStep.recovery.savedIntro":
    "Wenn Sie Ihr Telefon verlieren, schließt jeder Code eine Anmeldung ab. Wir zeigen sie nur jetzt. Bewahren Sie sie sicher auf, etwa in einem Passwortmanager.",
  "secondStep.recovery.download": "Als Datei herunterladen",
  "secondStep.recovery.confirm": "Gespeichert: weiter",
  "secondStep.recoveryLow": {
    one: "Angemeldet. Sie haben noch {count} Wiederherstellungscode.",
    other: "Angemeldet. Sie haben noch {count} Wiederherstellungscodes.",
  },
  "secondStep.lost":
    "Telefon und Wiederherstellungscodes verloren? Bitten Sie Ihre Administration oder Ihre Ansprechperson bei Mezonas, Ihre Anmeldung zurückzusetzen.",
  "secondStep.signOut": "Abmelden",
  "setupLink.title": "Anmeldung einrichten",
  "setupLink.intro":
    "Fügen Sie eine Möglichkeit hinzu, Codes für {email} zu erhalten. Sie können beide hinzufügen.",
  "setupLink.setUp": "Einrichten",
  "setupLink.done": "Fertig",
  "setupLink.back": "Zurück",
  "setupLink.backToSignIn": "Zurück zur Anmeldung",
  "secondStep.emailLink.title": "Anmeldung per E-Mail einrichten",
  "secondStep.emailLink.intro":
    "Zum Schutz Ihres Kontos senden wir Ihnen per E-Mail einen Link, um Ihre Telefonnummer oder eine Authenticator-App hinzuzufügen.",
  "secondStep.emailLink.send": "Link per E-Mail senden",
  "secondStep.emailLink.sent":
    "Wir haben einen Link an {email} gesendet. Öffnen Sie ihn, fügen Sie Ihr Telefon oder eine Authenticator-App hinzu und kehren Sie dann hierher zurück.",
  "secondStep.emailLink.check": "Erledigt",
  "secondStep.emailLink.notYet":
    "Noch nichts eingerichtet. Öffnen Sie zuerst den Link in der E-Mail.",
  "secondStep.emailLink.again": "Link erneut senden",
  "error.setup_by_email":
    "Richten Sie Ihre Anmeldung über den Link ein, den wir Ihnen per E-Mail senden.",
  "error.link_expired":
    "Dieser Link ist abgelaufen. Melden Sie sich erneut an, um einen neuen zu erhalten.",
  "error.email_unavailable":
    "Wir können gerade keine E-Mails senden. Wenden Sie sich an Ihren Mezonas-Ansprechpartner.",
  "error.email_failed": "Wir konnten die E-Mail nicht senden. Versuchen Sie es erneut.",
  "secondStep.phoneApprove.title": "Auf dem Telefon bestätigen",
  "secondStep.phoneApprove.intro":
    "Öffnen Sie Mezonas auf Ihrem Telefon und tippen Sie auf diese Zahl.",
  "secondStep.phoneApprove.number": "Die Zahl, auf die Sie auf Ihrem Telefon tippen",
  "secondStep.phoneApprove.waiting": "Wir warten auf Ihr Telefon.",
  "secondStep.phoneApprove.denied":
    "Diese Anmeldung wurde auf Ihrem Telefon abgelehnt. Wenn Sie das nicht waren, ändern Sie Ihr Passwort.",
  "secondStep.phoneApprove.expired": "Ihr Telefon hat nicht rechtzeitig geantwortet.",
  "secondStep.phoneApprove.again": "Telefon erneut fragen",
  "secondStep.phoneApprove.useCode": "Stattdessen einen Code verwenden",
  "secondStep.phoneApprove.instead": "Stattdessen auf dem Telefon bestätigen",
  "error.no_phone": "Kein Telefon kann diese Anmeldung bestätigen. Verwenden Sie einen Code.",
  // §1.120: approving a Claude connection (the MCP server) from the browser.
  "connectClaude.title": "Claude verbinden",
  "connectClaude.subtitle":
    "Claude kann Mezonas in Ihrem Namen nutzen, sobald Sie es hier freigeben.",
  "connectClaude.card": "Claude-Verbindung",
  "connectClaude.status.waiting": "Wartet auf Sie",
  "connectClaude.status.approved": "Freigegeben",
  "connectClaude.status.expired": "Abgelaufen",
  "connectClaude.waiting":
    "Claude möchte Mezonas in Ihrem Namen nutzen. Die erste Anfrage kam um {time}. Geben Sie es nur frei, wenn Sie Claude gerade selbst verbunden haben.",
  "connectClaude.lasts":
    "Dieser Link gilt bis {time}. Nach der Freigabe gilt sie, bis diese Claude-Anmeldung endet, höchstens 12 Stunden.",
  "connectClaude.requested":
    "Claude hat Ihnen diesen Link um {time} gegeben. Wenn Sie Claude nicht gerade selbst gefragt haben, geben Sie ihn nicht frei.",
  "connectClaude.client": "Es fragt: {client}.",
  "connectClaude.place":
    "Die Anfrage kam aus {place}. Claude im Web fragt von den Servern von Anthropic aus, also steht hier deren Standort, nicht Ihrer.",
  "connectClaude.confirm": "Der Code, den Claude Ihnen gezeigt hat",
  "connectClaude.confirmHint":
    "Claude zeigt mit diesem Link einen 6-stelligen Code. Geben Sie den ein, den Ihr eigenes Claude zeigt, nie einen, den Ihnen jemand anderes schickt.",
  "connectClaude.approve": "Freigeben",
  "connectClaude.approving": "Wird freigegeben…",
  "connectClaude.approved":
    "Freigegeben. Claude kann Mezonas bis {time} in Ihrem Namen nutzen oder bis Sie sich bei Claude abmelden.",
  "connectClaude.expired":
    "Dieser Link ist abgelaufen. Fragen Sie Claude erneut, um einen neuen zu erhalten.",
  "connectClaude.unknown":
    "Dieser Link passt zu keiner Ihrer Claude-Verbindungen. Fragen Sie Claude erneut, um einen neuen zu erhalten.",
  // ── §1.124: Requests (issues and asks) and requirements forms ──
  "requests.title": "Anfragen",
  "requests.lede":
    "Etwas funktioniert nicht, oder eine Idee für uns: Sagen Sie es hier Ihrem Ansprechpartner bei Mezonas.",
  "requests.new": "Neue Anfrage",
  "requests.empty": "Noch keine Anfragen.",
  "requests.state.sent": "Gesendet", // fluent review
  "requests.state.on_it": "Wir kümmern uns darum",
  "requests.state.waiting_on_you": "Wartet auf Sie",
  "requests.state.fixed": "Behoben",
  "requests.state.closed": "Geschlossen",
  "requests.kind.problem": "Etwas funktioniert nicht",
  "requests.kind.idea": "Eine Idee oder eine Änderung",
  "requests.kindQuestion": "Worum geht es?",
  "requests.service": "Betrifft",
  "requests.serviceNone": "Nichts Bestimmtes",
  "requests.text": "Sagen Sie uns, was passiert ist oder was Sie sich wünschen",
  "requests.reply": "Schreiben Sie Ihrem Ansprechpartner bei Mezonas",
  "requests.replySend": "Senden",
  "requests.confirm": "Bestätigen, dass es behoben ist",
  "requests.stillHappening": "Es passiert immer noch",
  "requests.back": "Alle Anfragen",
  "requests.you": "Sie",
  "requests.number": "Anfrage Nr. {n}",
  "requirements.title": "Fragen für Ihren neuen Agenten",
  "requirements.save": "Entwurf speichern",
  "requirements.submit": "Antworten senden",
  "requirements.progress": "{answered} von {total} beantwortet",
  "requirements.sent": "Gesendet. Danke: Wir übernehmen ab hier.",
  "requirements.due": "Fällig am {date}",
  // ── Access per person (docs/plan.md §1.122) ──
  "access.edit": "Zugriff",
  "access.title": "Was {name} tun kann",
  "access.canSign": "Gibt Änderungen frei",
  "access.canSignHelp": "Aus: sieht die Arbeit der eigenen Agenten und gibt nichts frei.",
  "access.agents": "Agenten, mit denen die Person arbeitet",
  "access.allAgents": "Alle Agenten",
  "access.someAgents": "Nur die Agenten, die ich auswähle",
  "access.noAgents": "Es gibt noch keine Agenten zur Auswahl.",
  "access.pickOne": "Wählen Sie mindestens einen Agenten oder alle Agenten.",
  "access.adminSeesAll": "Admins arbeiten mit allen Agenten und geben Änderungen frei.",
  "access.seesAll": "Arbeitet mit allen Agenten.",
  "access.sees": "Arbeitet mit {agents}.",
  "access.seesNone": "Arbeitet noch mit keinem Agenten.",
  "access.save": "Speichern",
  "access.cancel": "Abbrechen",
  "access.problem": "Das konnten wir nicht speichern. Versuchen Sie es erneut.",
  "access.problem.lastAdmin": "Ihr Unternehmen braucht mindestens einen Admin.",
  "access.limitedHelp":
    "Benutzer sehen nur die Agenten, die Sie ihnen geben, mit deren Läufen und Aufgaben.",
  // ── Getting started (docs/plan.md §1.149.2) ──
  "start.title": "Erste Schritte",
  "start.subtitle": "{answered} von {total} beantwortet",
  "start.none": "Gerade gibt es nichts zu beantworten",
  "start.noneBody": "Wenn wir Fragen an Sie haben, finden Sie sie hier.",
  "start.from": "Von {name}, Ihrem Ansprechpartner bei Mezonas",
  "start.talk": "Lieber im Gespräch klären?",
  "start.talk.button": "Im Gespräch klären",
  "start.talkSoon": "Bald verfügbar",
  "start.never": "Wir fragen nie nach Passwörtern, Kartennummern oder Bank-Logins.",
  "start.done": "Erledigt",
  "start.cardProgress": "{answered} von {total}",
  "start.more": { one: "1 weitere Frage zeigen", other: "{count} weitere Fragen zeigen" },
  "start.askedIn": "(gefragt unter {card})",
  "start.laterNote": {
    one: "1 weitere Frage stellen wir später.",
    other: "{count} weitere Fragen stellen wir später.",
  },
  "start.ask.button": "Jemand anderen fragen",
  "start.started": "Sie möchten damit anfangen.",
  "start.notNowChosen": "Nicht jetzt. Sie können später darauf zurückkommen.",
  "start.notNow": "Nicht jetzt",
  "start.startThis": "Damit anfangen",
  "start.weThink": "Wir denken: {text}",
  "start.changed": "Geändert",
  "start.confirmed": "Bestätigt",
  "start.save": "Speichern",
  "start.cancel": "Abbrechen",
  "start.yes": "Ja",
  "start.no": "Nein",
  "start.change": "Ändern",
  "start.connected": "Verbunden",
  "start.notSure": "Nicht sicher",
  "start.connectHow": "Sie melden sich selbst an. Ihr Passwort sehen wir nie.",
  "start.enterKey": "Schlüssel eingeben",
  "start.adminConnects": "Tools verbindet Ihr Admin.",
  "start.cantConnect": "Gerade nicht möglich",
  "start.answered": "Beantwortet",
  "start.invalid.number":
    "Das konnten wir nicht als Zahl lesen. Schreiben Sie es zum Beispiel als 340.",
  "start.invalid.money":
    "Das konnten wir nicht als Betrag lesen. Schreiben Sie es zum Beispiel als 12500.",
  "start.choose": "Auswählen…",
  "start.files.added": { one: "1 Datei hinzugefügt", other: "{count} Dateien hinzugefügt" },
  "start.setup.title": "Ihre Agenten einrichten",
  "start.setup.intro":
    "Was jeder Agent von Ihnen braucht, bevor er startet. Ihre Antworten werden seine Einstellungen.",
  "start.setup.count": "{done} von {total} erledigt",
  "start.setup.waiting": "Wartet auf Sie",
  "start.setup.done": "Erledigt",
  "start.setup.holdsTrial": "Die Testphase beginnt, wenn die Punkte davor erledigt sind.",
  "start.setup.holdsLive": "Er geht live, wenn der Rest erledigt ist.",
  "start.setup.beforeTrial": "Vor der Testphase",
  "start.setup.beforeLive": "Vor dem Livegang",
  "start.setup.connect": "Verbinden",
  "start.setup.connected": "Verbunden",
  "start.setup.answer": "Ihre Antwort",
  "start.setup.note": "Eine Notiz (optional)",
  "start.setup.save": "Speichern",
  "start.setup.confirm": "Bestätigen",
  "start.setup.change": "Ändern",
  "start.setup.addFile": "Datei hinzufügen",
  "start.setup.byName": "Erledigt von {name} am {date}",
  "start.setup.byUs": "Von uns erledigt am {date}",
  "start.setup.suggested": "Wir schlagen {value} vor",
  "start.setup.range": "Zwischen {min} und {max}",
  "start.setup.setsValue": "Ihre Antwort wird die Einstellung dieses Agenten.",
  "start.setup.adminOnly": "Ihr Admin beantwortet diese Punkte.",
  "start.ask.who": "Wen",
  "start.ask.pick": "Kollegin oder Kollegen wählen",
  "start.ask.new": "Jemand Neues",
  "start.ask.name": "Name",
  "start.ask.email": "E-Mail-Adresse",
  "start.ask.onlyAdmin": "Nur Ihr Admin kann neue Personen einladen.",
  "start.ask.what": "Was fragen",
  "start.ask.wholeCard": "Diese ganze Karte",
  "start.ask.note": "Eine Notiz dazu (optional)",
  "start.ask.send": "Fragen",
  "start.ask.sent": "Wir haben {name} eine E-Mail geschickt.",
  "start.ask.added": "{name} kümmert sich jetzt darum.",
  "start.different.title": "Sie stellen sich den Ablauf anders vor?",
  "start.different.body": "Sagen Sie uns, wie es lieber laufen soll. Es geht an {lead}.",
  "start.different.bodyNoLead":
    "Sagen Sie uns, wie es lieber laufen soll. Es geht an Ihren Ansprechpartner bei Mezonas.",
  "start.different.sent": "Gesendet. Ihr Ansprechpartner bei Mezonas antwortet Ihnen.",
  "start.different.send": "Senden",
  "start.form.title": "Alle Fragen als ein Formular",
  "start.connect": "{name} verbinden",
  "start.section.general": "Das Unternehmen",
  "start.section.general.intro":
    "Ein paar Fragen zu Ihrem Unternehmen, damit jeder Agent von Ihrer Arbeitsweise ausgeht.",
  "start.area.purchasing": "Einkauf",
  "start.area.sales": "Vertrieb",
  "start.area.receivables": "Zahlungseingang",
  "start.area.bookkeeping": "Buchhaltung",
  "start.area.marketing": "Marketing",
  "start.area.intro": "Wie dieser Teil Ihres Unternehmens heute funktioniert.",
  "start.q.general.what": "Was macht Ihr Unternehmen, und wo?",
  "start.q.general.team": "Wer macht was? Zum Beispiel, wer die Bücher führt und wer einkauft.",
  "start.q.general.approver": "Wer gibt Zahlungen und Änderungen frei?",
  "start.q.general.approver.hint": "Ein Name und die Rolle genügen.",
  "start.q.general.systems": "Welche Tools nutzen Sie im Alltag?",
  "start.q.general.systems.hint":
    "Zum Beispiel QuickBooks, Gmail, ein Lieferantenportal, Tabellen.",
  "start.q.general.first": "Was kostet heute zu viel Zeit, und was würden Sie zuerst abgeben?",
  "start.q.general.limits": "Gibt es etwas, das ein Agent nie tun soll?",
  "start.q.general.limits.hint": "Zum Beispiel: nie eine Rechnung über 5.000 $ ohne Sie bezahlen.",
  "start.q.area.today": "Wie läuft es heute ab, von Anfang bis Ende?",
  "start.q.area.who": "Wer macht es heute?",
  "start.q.area.tools": "Welche Tools nutzen Sie dafür?",
  "start.q.area.volume": "Wie viel fällt davon ungefähr im Monat an?",
  "start.q.area.volume.hint": "Eine grobe Zahl genügt, zum Beispiel 300 Rechnungen.",
  "start.q.area.wrong": "Was läuft schief oder dauert länger als nötig?",
  "start.fact.business": "Das Unternehmen",
  "start.fact.people": "Personen",
  "start.fact.systems": "Ihre Tools",
  "start.fact.volumes": "Mengen",
  "start.fact.processes": "Wie es heute läuft",
  "start.fact.pains": "Was besser sein könnte",
  "start.fact.limits": "Grenzen",
  "start.fact.notes": "Sonstiges",
  // ── Connectors C5 (docs/connectors-plan.md §3, §7): the portal's Connectors and a connector's page ──
  "connectors.subtitle":
    "Die Tools, in denen Ihre Agenten arbeiten. Sie melden sich an; Sie entscheiden, was sie lesen und ändern dürfen.",
  "connectors.crumbs": "Wo Sie sind",
  "connectors.beta": "Beta",
  "connectors.mezonas": "Mezonas",
  "connectors.someone": "Jemand aus Ihrem Team",
  "connectors.needs.one": {
    one: "{agent} braucht {count} Sache von Ihnen",
    other: "{agent} braucht {count} Dinge von Ihnen",
  },
  "connectors.needs.many": {
    one: "{count} Agent braucht etwas von Ihnen",
    other: "{count} Agenten brauchen etwas von Ihnen",
  },
  "connectors.needs.requests": {
    one: "Mezonas bittet darum, {count} Verbindung zu ändern.",
    other: "Mezonas bittet darum, {count} Verbindungen zu ändern.",
  },
  "connectors.needs.toInbox": "Antworten Sie im Posteingang",
  "connectors.connected.title": "Verbunden",
  "connectors.connected.none":
    "Noch nichts verbunden. Verbinden Sie unten unter Durchsuchen ein Tool.",
  "connectors.usedByLine": "Genutzt von {names}",
  "connectors.summary.reads": { one: "Liest {count}", other: "Liest {count}" },
  "connectors.summary.ask": {
    one: "ändert {count}, fragt Sie vorher",
    other: "ändert {count}, fragt Sie vorher",
  },
  "connectors.summary.alone": { one: "{count} selbstständig", other: "{count} selbstständig" },
  "connectors.summary.readsOnly": {
    one: "Liest {count}, ändert nichts",
    other: "Liest {count}, ändert nichts",
  },
  "connectors.summary.nothing": "Noch nichts erlaubt",
  "connectors.row.request": "Änderung zu genehmigen",
  "connectors.row.needsSomething": "Braucht etwas",
  "connectors.signInAgain": "Erneut anmelden",
  "connectors.built.title": "Für Sie gebaut",
  "connectors.built.meta": "Nur für Ihr Unternehmen",
  "connectors.logins.title": "Website-Anmeldungen",
  "connectors.logins.subtitle":
    "Websites, bei denen sich ein Agent mit eigener Anmeldung für Sie anmeldet",
  "connectors.ask.title": "Einen Konnektor anfragen",
  "connectors.ask.help":
    "Sie nutzen ein Tool, das hier fehlt? Sagen Sie uns, welches, und was der Agent dort tun soll.",
  "connectors.ask.lead": "Geht an Ihre Ansprechperson bei Mezonas",
  "connectors.ask.tool": "Welches Tool",
  "connectors.ask.what": "Was soll der Agent dort tun?",
  "connectors.ask.send": "An Ihre Ansprechperson senden",
  "connectors.ask.sent": "Gesendet. Ihre Anfrage ansehen",
  "connectors.ask.subject": "Ein Konnektor für {tool}",
  "requestAction.title": "Etwas anfragen",
  "requestAction.label": "Was soll es tun?",
  "requestAction.send": "Senden",
  "requestAction.cancel": "Abbrechen",
  "requestAction.thanks": "Danke. Wir haben es und melden uns, sobald es fertig ist.",
  "requestAction.another": "Etwas anderes anfragen",
  "requestAction.hint":
    "Sagen Sie es mit Ihren eigenen Worten. Wir sehen es uns an und melden uns, sobald es fertig ist.",
  "connectors.browse.title": "Durchsuchen",
  "connectors.browse.search": "Konnektoren suchen",
  "connectors.browse.recommended": "Für Sie empfohlen",
  "connectors.browse.noMatch": "Kein Konnektor passt dazu.",
  "connectors.browse.none": "Noch keine weiteren Konnektoren.",
  "connectors.tile.connected": "Verbunden",
  "connectors.how.signIn": "Sie melden sich an",
  "connectors.how.key": "Sie geben einen Schlüssel ein",
  "connectors.how.none": "Keine Anmeldung nötig",
  "connectors.level.on": "Ein",
  "connectors.level.off": "Aus",
  "connectors.level.ask": "Erst fragen",
  "connectors.level.alone": "Selbstständig",
  "connectors.read.title": "Lesen",
  "connectors.read.help": "Was Agenten ansehen können. Lesen ändert nie etwas.",
  "connectors.read.none": "Hier gibt es nichts zu lesen.",
  "connectors.change.title": "Ändern",
  "connectors.change.help":
    "Was Agenten schreiben können. Am Anfang nur, was sich leicht zurücknehmen lässt.",
  "connectors.change.none": "Agenten ändern hier nichts.",
  "connectors.change.deleteOff": "Löschen ist immer aus",
  "connectors.change.aloneNote":
    "„Selbstständig“ erscheint nur, wo Ihre Ansprechperson bei Mezonas es mit Ihnen eingerichtet hat. Sie können es jederzeit zurücknehmen.",
  "connectors.row.tools": { one: "{count} Tool", other: "{count} Tools" },
  "connectors.row.scope": "Nur: {scope}",
  "connectors.row.needs": "{names} braucht das",
  "connectors.row.toolsTitle": "Tools",
  "connectors.row.noTools": "Noch kein Tool nutzt das.",
  "connectors.row.agentsTitle": "Agenten",
  "connectors.row.noAgents": "Kein Agent nutzt das.",
  "connectors.row.uses": "nutzt das",
  "connectors.row.needsIt": "braucht das",
  "connectors.connectAnother": "Weitere verbinden",
  "connectors.connectedByYou": "Von Ihnen verbunden",
  "connectors.agentsCan": "Was Agenten tun können",
  "connectors.start.title": "Was es nach dem Verbinden tun kann",
  "connectors.start.admin":
    "Eine Administratorin oder ein Administrator Ihres Unternehmens verbindet es.",
  "connectors.start.personal": "Jede Person in Ihrem Team kann ihr eigenes verbinden.",
  "connectors.start.later": "Sie können all das nach dem Verbinden ändern.",
  "connectors.details.show": "Anmeldung und Zugriff jedes Agenten",
  "connectors.details.hide": "Anmeldung und Zugriff ausblenden",
  "connectors.for.has": "{agent} hat hier, was es braucht",
  "connectors.for.allowedSome": "Für {agent} erlaubt, was möglich war",
  "connectors.for.unresolved": "Braucht noch eine Person: {needs}",
  "connectors.for.allowedByYou": "Gerade von Ihnen erlaubt. Es steht im Verlauf dieses Konnektors.",
  "connectors.for.needsThis": "{agent} braucht das",
  "connectors.for.needsMore": {
    one: "{agent} braucht hier noch {count} Sache",
    other: "{agent} braucht hier noch {count} Dinge",
  },
  "connectors.for.connectTurnsOn":
    "Beim Verbinden wird eingeschaltet, was {agent} braucht, mit Rückfrage bei Ihnen.",
  "connectors.for.asks":
    "Jede Änderung wartet weiterhin auf Ihre Genehmigung, bevor sie geschrieben wird.",
  "connectors.for.ours": "Den Rest erledigt Ihre Ansprechperson bei Mezonas: {words}",
  "connectors.for.adminAllows":
    "Eine Administratorin oder ein Administrator Ihres Unternehmens kann das erlauben.",
  "connectors.for.allow": "Erlauben, was {agent} braucht",
  "connectors.usedBy.title": "Genutzt von",
  "connectors.usedBy.none": "Noch kein Agent nutzt diese Verbindung.",
  "connectors.usedBy.ready": "Hat, was es braucht",
  "connectors.usedBy.needsCount": { one: "Braucht {count}", other: "Braucht {count}" },
  "connectors.usedBy.needs": "Braucht: {needs}",
  "connectors.history.title": "Verlauf",
  "connectors.history.none": "Noch keine Änderungen.",
  "connectors.history.system": "Einrichtung",
  "connectors.history.fromRequest": "aus der Anfrage von Mezonas genehmigt",
  "connectors.history.underGoAhead": "mit Ihrer Freigabe vom {date}",
  "connectors.history.all": { one: "Alle {count} zeigen", other: "Alle {count} zeigen" },
  "connectors.history.fewer": "Weniger zeigen",
  "connectors.may.title": "Änderungen durch Mezonas",
  "connectors.may.help":
    "Wie viel Ihre Ansprechperson bei Mezonas hier ändern darf, ohne Sie jedes Mal zu fragen.",
  "connectors.may.ask": "Jedes Mal fragen",
  "connectors.may.askHelp":
    "Jede Änderung, die Agenten mehr erlaubt, kommt zur Genehmigung in Ihren Posteingang.",
  "connectors.may.needs": "Erlauben, was Agenten brauchen",
  "connectors.may.needsHelp":
    "Mezonas darf hier einschalten, was Ihre Agenten brauchen, mit Rückfrage vor jedem Schreiben. Alles andere kommt weiterhin zu Ihnen.",
  "connectors.may.any": "Jede Änderung erlauben",
  "connectors.may.anyHelp":
    "Mezonas darf jede Zeile und die Einrichtung dieses Tools ändern, bis „Erst fragen“.",
  "connectors.may.howLong": "Wie lange",
  "connectors.may.untilOff": "Bis ich es ausschalte",
  "connectors.may.days30": "30 Tage lang",
  "connectors.may.setUntil": "Festgelegt von {name} am {date}, bis {until}.",
  "connectors.may.setUntilOff": "Festgelegt von {name} am {date}, bis Sie es ausschalten.",
  "connectors.may.ended":
    "Was {name} erlaubt hatte, endete am {date}: Mezonas fragt Sie wieder jedes Mal.",
  "connectors.may.note":
    "Sie erfahren von jeder Änderung und können jede hier rückgängig machen. „Selbstständig“ braucht immer Ihr Ja.",
  "connectors.may.adminOnly":
    "Nur eine Administratorin oder ein Administrator Ihres Unternehmens kann das ändern.",
  "connectors.request.title": "Mezonas bittet darum, den Zugriff auf {tool} zu ändern",
  "connectors.request.forAgent": "Für {agent}",
  "connectors.request.askedBy": "angefragt von {name}, Ihrer Ansprechperson bei Mezonas",
  "connectors.request.why": "Warum",
  "connectors.request.to": "wird zu",
  "connectors.request.approved": "Genehmigt",
  "connectors.request.declined": "Abgelehnt",
  "connectors.request.replaced": "Ersetzt",
  "connectors.request.expired": "Abgelaufen",
  "connectors.request.withdrawn": "Zurückgezogen",
  "connectors.request.answered": "Beantwortet",
  "connectors.request.outOfDate": "Veraltet",
  "connectors.request.outOfDateWords":
    "Veraltet: Diese Verbindung hat sich seit der Anfrage von Mezonas geändert, eine Genehmigung würde also nichts ändern. Ihre Ansprechperson schickt eine neue.",
  "connectors.request.nothingUntil": "Nichts ändert sich, bis Sie genehmigen.",
  "connectors.request.ends": "Sie endet am {date}, wenn niemand antwortet.",
  "connectors.request.note": "Eine Notiz zurück (optional)",
  "connectors.request.addNote": "Notiz hinzufügen",
  "connectors.request.approve": "Genehmigen",
  "connectors.request.decline": "Ablehnen",
  "connectors.request.approvedNow":
    "Gerade von Ihnen genehmigt. Es steht mit der Anfrage im Verlauf von {tool}.",
  "connectors.request.declinedNow":
    "Gerade von Ihnen abgelehnt. Nichts hat sich geändert; Ihre Ansprechperson wird informiert.",
  "connectors.request.closed": "Diese Anfrage ist nicht mehr offen.",
  "connectors.request.answeredBy": "Beantwortet von {name}",
  "connectors.request.adminAnswers":
    "Eine Administratorin oder ein Administrator Ihres Unternehmens antwortet darauf.",
  "connectors.request.openPage": "{tool} öffnen",
  "connectors.notice.tightened": "{name} hat {tool} sicherer eingestellt. Es gilt sofort.",
  "connectors.notice.authorized": "{name} hat {tool} mit Ihrer Freigabe geändert.",
  "connectors.notice.underNeeds":
    "Sie haben Mezonas erlaubt, auf {tool} Änderungen vorzunehmen, die Agenten brauchen, am {date}.",
  "connectors.notice.underAny": "Sie haben Mezonas jede Änderung auf {tool} erlaubt, am {date}.",
  "connectors.notice.undo": "Auf der Seite von {tool} rückgängig machen oder ändern",
  "agent.reachReady": "Bereit",
  "agent.reachNeeds": "Braucht etwas",

  // ── setup: people ── Getting started: chapters and Your people (SU2)
  "setup.trial.title": "Vor der Testphase jedes Agenten",
  "setup.trial.hint": "Was noch fehlt und auf wen es wartet",
  "setup.left": { one: "1 offen", other: "{count} offen" },
  "setup.ready": "Bereit für die Testphase",
  "setup.who.you": "Sie",
  "setup.minutes": {
    one: "Noch etwa eine Minute. Sie können jederzeit aufhören und hier weitermachen.",
    other: "Noch etwa {count} Minuten. Sie können jederzeit aufhören und hier weitermachen.",
  },
  "setup.chapters": "Kapitel",
  "setup.chapters.hint": "In beliebiger Reihenfolge",
  "setup.chapter.business": "Ihr Unternehmen",
  "setup.chapter.tools": "Ihre Tools",
  "setup.chapter.people": "Ihre Leute",
  "setup.chapter.see": "So arbeitet es",
  "setup.chapter.live": "Live gehen",
  "setup.chapter.business.about": "Die Fragen dazu, wie Sie arbeiten, und die jedes Agenten.",
  "setup.chapter.tools.about":
    "Verbinden Sie die Tools, in denen die Agenten arbeiten. Sie melden sich auf der Seite des jeweiligen Tools an.",
  "setup.chapter.people.about": "Wer genehmigt, wer antwortet und wer informiert wird.",
  "setup.chapter.see.about":
    "Lesen Sie jeden Schritt mit Ihren eigenen Namen und probieren Sie es dann an etwas Echtem aus.",
  "setup.chapter.live.about":
    "Unterschreiben Sie Ihren Umfang. Dann folgt eine zweiwöchige Testphase, in der Sie jede Änderung unterschreiben.",
  "setup.state.done": "Erledigt",
  "setup.state.open": "{done} von {total}",
  "setup.state.notStarted": "Nicht begonnen",
  "setup.state.notNeeded": "Nichts zu tun",
  "setup.frame.eyebrow": "Kapitel {n} von 5",
  "setup.frame.back": "Zurück zu Erste Schritte",
  "setup.frame.next": "Weiter: {chapter}",
  "setup.people.intro":
    "Wir haben eingetragen, was Sie uns gesagt haben; prüfen Sie jeden Eintrag. Genehmigungen bleiben an: Hier geht es darum, wer unterschreibt, nicht ob.",
  "setup.people.kind.signs": "Unterschreibt",
  "setup.people.kind.answers": "Antwortet",
  "setup.people.kind.told": "Wird informiert",
  "setup.people.kind.reached": "Wird kontaktiert",
  "setup.people.checked": "Geprüft",
  "setup.people.toCheck": "Zu prüfen",
  "setup.people.weThink": "Wir denken: {names}, nach Ihrer Antwort „{from}“.",
  "setup.people.yes": "Ja",
  "setup.people.change": "Ändern",
  "setup.people.backup": "Bei Abwesenheit",
  "setup.people.add": "Jemanden hinzufügen",
  "setup.people.addBackup": "Vertretung hinzufügen",
  "setup.people.remove": "{name} entfernen",
  "setup.people.choose": "Jemanden wählen",
  "setup.people.signsIn": "Meldet sich an",
  "setup.people.notJoined": "Eingeladen, noch nicht angemeldet",
  "setup.people.viewer": "Nur Lesezugriff",
  "setup.people.byEmail": "Per E-Mail informiert",
  "setup.people.you": "Sie",
  "setup.people.nobody": "Noch niemand. Bis Sie wählen, geht es an Ihren Administrator.",
  "setup.people.inviteNew": "Jemand Neues? Laden Sie die Person zuerst unter Team ein.",
  "setup.people.adminOnly": "Ihr Administrator besetzt diese Rollen.",
  "setup.people.matrix": "Sehen Sie in der Arbeitsanweisung von {agent}, wer was macht",
  "setup.people.looksRight": "Passt so",
  "setup.people.confirmed": "Geprüft von {name}",
  "setup.people.none": "Ihre Agenten brauchen noch niemanden.",
  "setup.people.notSigner":
    "Diese Person hat nur Lesezugriff und kann nicht genehmigen. Ändern Sie das unter Team.",
  // (end setup: people)

  // ── setup: tools ── Getting started: Your tools (SU3)
  "setup.tools.intro":
    "Die Agenten arbeiten in Ihren eigenen Konten. Sie melden sich auf der Seite des jeweiligen Tools an; wir sehen nie ein Passwort.",
  "setup.tools.none": "Ihre Agenten brauchen noch keine Tools.",
  "setup.tools.adminOnly": "Ihr Admin verbindet und prüft sie.",
  "setup.tools.usedBy": "Genutzt von {agents}",
  "setup.tools.connected": "Verbunden",
  "setup.tools.waitingYou": "Wartet auf Sie",
  "setup.tools.waitingOn": "Wartet auf {name}",
  "setup.tools.account":
    "Sie haben sich bei {account} angemeldet. Ist das die Firma, die die Agenten nutzen sollen?",
  "setup.tools.accountChecked":
    "Sie haben sich bei {account} angemeldet. Die Agenten nutzen diese Firma.",
  "setup.tools.yes": "Ja",
  "setup.tools.different": "Eine andere Firma",
  "setup.tools.checked": "Geprüft",
  "setup.tools.reads": "Wir lesen",
  "setup.tools.changes": "Wir dürfen ändern",
  "setup.tools.never": "Niemals",
  "setup.tools.nothing": "Nichts",
  "setup.tools.asksFirst": "Wir fragen Sie jedes Mal vorher.",
  "setup.tools.access": "Sehen und festlegen, was die Agenten in {tool} dürfen",
  "setup.tools.whoSignsIn": "Wer meldet sich bei {tool} an?",
  "setup.tools.connect": "Ich: {tool} verbinden",
  "setup.tools.someoneElse": "Jemand anderes",
  "setup.tools.sendTo": "Nur diese Karte senden an",
  "setup.tools.choose": "Jemanden auswählen",
  "setup.tools.send": "Senden",
  "setup.tools.asked": "Wir haben {name} gefragt. Es liegt in deren Posteingang.",
  "setup.tools.askedYou": "Sie wurden gebeten, dieses zu verbinden.",
  "setup.tools.adminConnects": "Ihr Admin verbindet das.",
  "setup.tools.cannotConnect":
    "Nur ein Admin kann {tool} verbinden. Machen Sie die Person unter Team zum Admin, oder verbinden Sie es selbst.",
  "setup.tools.noOne":
    "In Ihrem Team ist noch niemand sonst. Laden Sie die Person zuerst unter Team ein.",
  "setup.tools.lookTitle": "Was wir in {tool} sehen",
  "setup.tools.lookHint":
    "Aus Ihren Daten gezählt, nicht geschätzt. Prüfen Sie jede Zeile, und die Agenten starten damit.",
  // (end setup: tools)

  // ── setup: see ── Getting started: See it work (SU4, SU5)
  "setup.see.none": "Gerade wird kein Agent eingerichtet.",
  "setup.see.pick": "Wählen Sie einen Agenten, um zu sehen, wie er arbeitet.",
  "setup.see.agents": "Agenten in Einrichtung",
  "setup.see.intro":
    "Wie {name} die Arbeit erledigt, mit Ihren Leuten und Ihren Tools. Sagen Sie uns bei jedem Schritt, der nicht Ihrer Arbeitsweise entspricht, Bescheid.",
  "setup.see.readOnly":
    "Sie können lesen, wie er arbeitet. Wer in Ihrem Team unterschreiben darf, sagt, was stimmt, und probiert ihn aus.",
  "setup.see.steps": "So arbeitet er",
  "setup.see.noSteps": "Es gibt noch keine Schritte zum Lesen.",
  "setup.see.person": "Person",
  "setup.see.who": "Wer: {name}",
  "setup.see.asksFirst": "Fragt zuerst {names}",
  "setup.see.told": "Informiert {names}",
  "setup.see.otherwise": "Sonst",
  "setup.see.looksRight": "Stimmt so",
  "setup.see.lookedRight": "Stimmt so",
  "setup.see.lookedRightBy": "Stimmt so · {name}",
  "setup.see.different": "Wir machen es anders",
  "setup.see.differentLabel": "Wie machen Sie es?",
  "setup.see.differentHint":
    "In Ihren eigenen Worten. Nichts ändert sich, bevor Sie die Änderung gesehen haben.",
  "setup.see.sendTo": "An {lead} senden",
  "setup.see.youSaid": "Sie sagten: „{text}“",
  "setup.see.withLead": "{lead} kümmert sich darum. Wir zeigen Ihnen die Änderung, bevor sie gilt.",
  "setup.see.withUs": "Wir kümmern uns darum. Wir zeigen Ihnen die Änderung, bevor sie gilt.",
  "setup.see.request": "Anfrage Nr. {number}",
  "setup.see.asked": "Gesendet",
  "setup.see.try.title": "An einem echten Fall ausprobieren",
  "setup.see.try.hint": "Ein Testlauf: Nichts wird in Ihre Tools geschrieben, niemand wird gefragt",
  "setup.see.try.left": {
    one: "Noch 1 von {max} Versuchen.",
    other: "Noch {count} von {max} Versuchen.",
  },
  "setup.see.try.usedUp": "Fragen Sie uns, wenn Sie noch einen möchten.",
  "setup.see.try.usedUpLead": "Fragen Sie {lead}, wenn Sie noch einen möchten.",
  "setup.see.try.wait": "Ein Versuch läuft. Der nächste kann starten, sobald er fertig ist.",
  "setup.see.try.none":
    "Noch gibt es nichts zum Ausprobieren. Sobald ein Dokument eingeht, mit dem er arbeitet, erscheint es hier.",
  "setup.see.try.from": "Von {from}, {when}",
  "setup.see.try.this": "Damit ausprobieren",
  "setup.see.try.badge": "Testlauf · nichts geschrieben oder gesendet",
  "setup.see.try.status.running": "Läuft",
  "setup.see.try.status.done": "Fertig",
  "setup.see.try.status.failed": "Angehalten",
  "setup.see.try.starting": "Startet. Die Schritte erscheinen hier, sobald sie laufen.",
  "setup.see.try.state.done": "Erledigt",
  "setup.see.try.state.running": "In Arbeit",
  "setup.see.try.state.waiting": "Würde hier warten",
  "setup.see.try.state.skipped": "Übersprungen",
  "setup.see.try.state.failed": "Hat nicht geklappt",
  "setup.see.try.right": "Richtig",
  "setup.see.try.notRight": "Nicht richtig, weil…",
  "setup.see.try.because": "Was hätte er tun sollen?",
  "setup.see.try.saidRight": "Sie sagten: richtig",
  "setup.see.try.saidNotRight": "Sie sagten: nicht richtig.",
  // (end setup: see)

  // ── setup: live ── Getting started: Go live (SU6)
  "setup.live.none": "Kein Agent wartet darauf, live zu gehen.",
  "setup.live.pick":
    "Jeder Agent hat seinen eigenen Umfang und wird einzeln unterschrieben. Wählen Sie einen, um ihn zu lesen und zu unterschreiben.",
  "setup.live.signed": "Unterschrieben",
  "setup.live.toSign": "Zu unterschreiben",
  "setup.live.agents": "Ihre Agenten",
  "setup.live.others": "Ihre anderen Agenten",
  "setup.live.signOff": "Freigabe für {agent}",
  "setup.live.eyebrow": "Umfang · {agent} · Version {version}",
  "setup.live.does": "Was er tut",
  "setup.live.reads": "Was er liest",
  "setup.live.changes": "Was er ändern darf",
  "setup.live.signs": "Wer unterschreibt",
  "setup.live.answers": "Wer antwortet",
  "setup.live.choices": "Ihre Entscheidungen",
  "setup.live.open": "Noch offen",
  "setup.live.nothing": "Nichts",
  "setup.live.waiting": "Wartet auf Sie",
  "setup.live.waitingAdmin": "Wartet auf Ihren Administrator",
  "setup.live.yourScope": "Ihr Umfang",
  "setup.live.ready": "Ihr {agent} ist bereit für die Testphase.",
  "setup.live.signBody": "Unterschreiben Sie den Umfang oben, dann startet {lead} die Testphase.",
  "setup.live.adminSigns":
    "Ihr Administrator unterschreibt den Umfang. Dann startet {lead} die Testphase.",
  "setup.live.signedBy": "Unterschrieben von {name} am {date}. {lead} startet die Testphase.",
  "setup.live.signedOlder":
    "Version {version} wurde unterschrieben. Diese Version hat sich geändert und muss erneut unterschrieben werden.",
  "setup.live.yourLead": "Ihr Ansprechpartner",
  "setup.live.checkedBy": "Geprüft von {lead}, Ihrem Ansprechpartner",
  "setup.live.sign": "Unterschreiben",
  "setup.live.next": "Schritte bis zum Livegang",
  "setup.live.next.sign": "Umfang unterschreiben",
  "setup.live.next.signYou": "Sie unterschreiben ihn oben.",
  "setup.live.next.signAdmin": "Ihr Admin unterschreibt ihn.",
  "setup.live.next.signedBy": "Unterschrieben von {name}.",
  "setup.live.next.you": "Sie",
  "setup.live.next.start": "Testphase starten",
  "setup.live.next.startBody": "{lead} startet die Testphase. Sie beginnt nie von selbst.",
  "setup.live.next.trial": "Testphase von mindestens {days} Tagen",
  "setup.live.next.trialBody":
    "Sie unterschreiben jede Änderung auf Ihrem Schreibtisch, bevor sie gemacht wird. Stimmt etwas nicht, sagen Sie es direkt beim Eintrag.",
  "setup.live.next.after": "Live gehen",
  "setup.live.next.afterBody":
    "Am Ende der Testphase geben Sie den Livegang frei, oder die Testphase geht weiter. Freigaben bleiben aktiv, solange Sie sie nicht ändern.",
  "setup.live.fromCall": "Aus unserem Gespräch: bitte prüfen",
  // (end setup: live)
  // §1.216: books health
  "books.title": "Zustand der Buchhaltung",
  "books.subtitle": "Was wir in Ihrem QuickBooks gefunden haben, die größten Beträge zuerst.",
  "books.none": "Verbinden Sie QuickBooks, dann prüfen wir Ihre Buchhaltung hier.",
  "books.syncing":
    "Wir prüfen Ihre Buchhaltung, sobald die erste Synchronisierung mit QuickBooks fertig ist.",
  "books.asOf": "Stand {day}",
  "books.since": "aus Buchungen ab {day}",
  "books.allClean": "Keine Prüfung hat etwas gefunden.",
  "books.clean": "Nichts gefunden bei: {checks}.",
  "books.fixedBy": "Erledigt durch {area}",
  "books.on": "Eingeschaltet",
  "books.off": "Nicht eingeschaltet",
  "books.examples": "Beispiele",
  "books.check.unreconciled_accounts": "Nicht abgestimmte Konten",
  "books.check.uncategorized": "Nicht zugeordnete Buchungen",
  "books.check.duplicate_vendors": "Doppelte Lieferanten",
  "books.check.duplicate_bills": "Doppelte Eingangsrechnungen",
  "books.check.receivables_aging": "Überfällige Rechnungen",
  "books.check.payables_aging": "Überfällige Eingangsrechnungen",
  "books.check.negative_balances": "Salden unter null",
  "books.check.undeposited_funds": "Nicht eingezahlte Zahlungen",
  "books.check.price_drift": "Steigende Lieferantenpreise",
  // (end books health)
  // §1.232: the Close pack
  "close.title": "Monatsabschluss",
  "close.description": "Die Liste jedes Monats, seine Buchungen und seine Freigabe.",
  "close.empty": "Noch kein Monat wurde geprüft.",
  "close.notChecked": "Dieser Monat wurde noch nicht geprüft.",
  "close.loading": "Abschluss wird geladen…",
  "close.month": "Monat",
  "close.periodOf": "{start} bis {end}",
  "close.status.signed_off": "Abgeschlossen",
  "close.ready": "Bereit zum Abschluss",
  "close.linesOpen": "Offene Punkte: {count}",
  "close.signedOffBy": "Abgeschlossen von {name} am {day}",
  "close.checklist": "Checkliste",
  "close.entries": "Journalbuchungen",
  "close.noEntries": "Keine Buchungen in diesem Monat.",
  "close.item.open": "Offen",
  "close.item.done": "Erledigt",
  "close.item.waived": "Erlassen",
  "close.waivedBecause": "Erlassen: {note}",
  "close.waive": "Erlassen",
  "close.waiveReason": "Warum der Punkt offen bleiben darf",
  "close.unwaive": "Erlass zurücknehmen",
  "close.reject": "Ablehnen",
  "close.date": "Datum",
  "close.entry": "Buchung",
  "close.amount": "Betrag",
  "close.statusCol": "Status",
  "close.kind.accrual": "Abgrenzung",
  "close.kind.reversal": "Auflösung",
  "close.kind.recurring": "Wiederkehrend",
  "close.debit": "Soll",
  "close.credit": "Haben",
  "close.entry.proposed": "Wartet",
  "close.entry.rejected": "Abgelehnt",
  "close.entry.posted": "Gebucht",
  "close.entry.failed": "Fehlgeschlagen",
  "close.entry.superseded": "Ersetzt",
  "close.entry.waitingSignature": "Wartet auf eine Unterschrift",
  "close.signOff": "Monat abschließen",
  "close.signOffNote": "Eine Notiz für die Akte (optional)",
  // (end close)
  // Plan entry §1.233: the AP pack's Bills to pay and its approve-to-pay card.
  "ap.bills.title": "Zu zahlende Rechnungen",
  "ap.bills.description":
    "Die Lieferantenrechnungen jeder Woche zur Freigabe, gegen ihre Bestellungen geprüft. Hier wird nichts bezahlt.",
  "ap.list.loading": "Rechnungen werden geladen…",
  "ap.list.empty": "Keine Rechnungen auf der Liste dieser Woche.",
  "ap.list.heading": {
    one: "{count} Rechnung für {day}:",
    other: "{count} Rechnungen für {day}:",
  },
  "ap.list.needsYou": {
    one: "{count} braucht Sie",
    other: "{count} brauchen Sie",
  },
  "ap.list.needsYouTitle": "Braucht Sie",
  "ap.list.ready": "Bereit zur Freigabe: {amount}",
  "ap.list.approved": "Freigegeben: {amount}",
  "ap.list.approveReady": "Bereite Rechnungen freigeben",
  "ap.list.decided": "Entschieden",
  "ap.list.done": "Fertig für diese Woche",
  "ap.list.week": "Woche",
  "ap.list.weekOf": "Woche vom {day}",
  "ap.status.open": "Zu entscheiden",
  "ap.status.approved": "Freigegeben",
  "ap.status.held": "Zurückgestellt",
  "ap.status.rejected": "Abgelehnt",
  "ap.bill.due": "Fällig am {day}",
  "ap.bill.order": "Bestellung {reference}",
  "ap.bill.noOrder": "Keine Bestellung",
  "ap.bill.account": "Konto",
  "ap.bill.chooseAccount": "Konto wählen",
  "ap.bill.take": "{account} verwenden",
  "ap.bill.confirmOrder": "Es ist diese Bestellung",
  "ap.bill.notThisOrder": "Nicht diese Bestellung",
  "ap.bill.received": "Bestellung als erhalten markieren",
  "ap.bill.note": "Warum (zum Zurückstellen, Ablehnen oder Freigeben einer markierten Rechnung)",
  "ap.bill.approve": "Freigeben",
  "ap.bill.hold": "Zurückstellen",
  "ap.bill.reject": "Ablehnen",
  "ap.flag.duplicate": "Doppelt",
  "ap.flag.possible_duplicate": "Möglicherweise doppelt",
  "ap.flag.price_over_order": "Preis über der Bestellung",
  "ap.flag.price_under_order": "Preis unter der Bestellung",
  "ap.flag.unit_not_compared": "Andere Einheit, nicht verglichen",
  "ap.flag.qty_over_order": "Mehr berechnet als bestellt",
  "ap.flag.qty_over_received": "Mehr berechnet als erhalten",
  "ap.flag.not_received": "Nicht als erhalten markiert",
  "ap.flag.amount_differs": "Summe weicht von der Bestellung ab",
  "ap.flag.no_order": "Keine Bestellung",
  "ap.flag.order_to_confirm": "Bestellung zu bestätigen",
  "ap.flag.uncoded": "Zeilen ohne Konto",
  "ap.flag.read_again": "Neu gelesen",
  "ap.flag.other": "Hinweis",
  // ── Sandbox (docs/plan.md §1.243) ──
  "nav.sandbox": "Sandbox",
  "sandbox.title": "Sandbox",
  "sandbox.intro":
    "Lassen Sie einen Ihrer Agenten mit Ihren eigenen Daten laufen und sehen Sie, was er tun würde. In Ihren Tools wird nichts geschrieben und nichts gesendet.",
  "sandbox.use": { one: "Heute 1 von {max} Läufen.", other: "Heute {count} von {max} Läufen." },
  "sandbox.usedUp": "Das war's für heute. Morgen können Sie weitere starten.",
  "sandbox.readOnly":
    "Nur wer unterschreiben darf, kann einen Lauf starten. Die Läufe können Sie hier lesen.",
  "sandbox.agents": "Agenten",
  "sandbox.noAgents": "Hier gibt es noch keine Agenten zum Ausprobieren.",
  "sandbox.running":
    "{name} läuft gerade in der Sandbox. Der nächste Lauf kann starten, sobald er fertig ist.",
  "sandbox.documents": "Mit einem aktuellen Dokument",
  "sandbox.forms": "Mit einem Formular",
  "sandbox.nothing":
    "Es gibt noch nichts, womit er laufen kann. Sobald ein passendes Dokument eintrifft, erscheint es hier.",
  "sandbox.runOn": "Damit ausführen",
  "sandbox.start": "In der Sandbox ausführen",
  "sandbox.starting": "Wird gestartet…",
  "sandbox.runs": "Letzte Läufe",
  "sandbox.noRuns": "Noch keine Läufe in der Sandbox.",
  "sandbox.by": "Von {name}",
  "sandbox.changes": { one: "1 Änderung", other: "{count} Änderungen" },
  "sandbox.messages": { one: "1 Nachricht", other: "{count} Nachrichten" },
  "sandbox.status.running": "Läuft",
  "sandbox.status.done": "Fertig",
  "sandbox.status.failed": "Nicht abgeschlossen",
  "sandbox.run.notWritten":
    "Ein Testlauf. In Ihren Tools wurde nichts geschrieben und nichts gesendet.",
  "sandbox.run.steps": "Schritte",
  "sandbox.run.starting": "Es geht los. Die Schritte erscheinen hier nach und nach.",
  "sandbox.step.done": "Erledigt",
  "sandbox.step.running": "In Arbeit",
  "sandbox.step.waiting": "Würde hier warten",
  "sandbox.step.skipped": "Übersprungen",
  "sandbox.step.failed": "Hat nicht geklappt",
  "sandbox.run.would": "Was er tun würde",
  "sandbox.run.wouldHint": "Nichts davon wurde geschrieben oder gesendet.",
  "sandbox.run.noChanges": "Er würde in Ihren Tools nichts ändern.",
  "sandbox.run.notices": "Hinweise, die er senden würde",
  "sandbox.notice.to": "An {to}",
  "sandbox.channel.email": "E-Mail",
  "sandbox.channel.sms": "SMS",
  "sandbox.channel.whatsapp": "WhatsApp",
  "sandbox.channel.voice": "Anruf",
  "sandbox.channel.other": "Nachricht",
  "sandbox.change.email": "E-Mail an {to}",
  "sandbox.change.sms": "SMS an {to}",
  "sandbox.change.whatsapp": "WhatsApp-Nachricht an {to}",
  "sandbox.change.voice": "Anruf bei {to}",
  "sandbox.change.other": "Nachricht an {to}",
  "sandbox.change.aContact": "einen Kontakt",
  "sandbox.change.notWritten": "Nicht geschrieben",
  "sandbox.change.step": "Schritt: {name}",
  "sandbox.message.from": "Von",
  "sandbox.message.to": "An",
  "sandbox.message.subject": "Betreff",
  "sandbox.message.noSubject": "(kein Betreff)",
  "sandbox.message.noText": "(kein Text)",
  "sandbox.message.attachments": { one: "1 Anhang", other: "{count} Anhänge" },
  "sandbox.record.field": "Feld",
  "sandbox.record.before": "Jetzt",
  "sandbox.record.after": "Würde werden",
  "sandbox.record.empty": "(leer)",
  "sandbox.send.button": "An mich senden",
  "sandbox.list.title": "Ihre Agenten",
  "sandbox.list.intro":
    "Testen Sie einen Agenten, ändern Sie, was Sie ändern dürfen, und veröffentlichen Sie ihn. Ein Test schreibt nie in Ihre Tools und sendet nur an die Testpersonen, die Sie wählen.",
  "sandbox.filter.show": "Anzeigen",
  "sandbox.filter.all": "Alle {count}",
  "sandbox.filter.waiting": "Zu veröffentlichen {count}",
  "sandbox.filter.live": "Live {count}",
  "sandbox.filter.supervisor": "Supervisor",
  "sandbox.filter.allSupervisors": "Alle Supervisoren",
  "sandbox.filter.none": "Keine Agenten passen.",
  "sandbox.col.agent": "Agent",
  "sandbox.col.supervisor": "Supervisor",
  "sandbox.col.stands": "Stand",
  "sandbox.col.lastTest": "Letzter Test",
  "sandbox.col.action": "Aktion",
  "sandbox.state.draft": "Entwurf",
  "sandbox.state.live": "Live",
  "sandbox.state.waiting": "Änderungen offen",
  "sandbox.state.new": "Noch nicht veröffentlicht",
  "sandbox.state.version": "Version {number}",
  "sandbox.test.none": "Nicht getestet",
  "sandbox.test.noneOf": "Version {number}",
  "sandbox.test.passed": "Bestanden",
  "sandbox.test.failed": "Nicht abgeschlossen",
  "sandbox.test.running": "Läuft",
  "sandbox.action.fix": "Beheben",
  "sandbox.action.test": "Testen",
  "sandbox.action.open": "Öffnen",
  "sandbox.action.publish": "Veröffentlichen",
  "sandbox.noSupervisor": "Noch kein Supervisor",
  "sandbox.publish.who": "Ihre Admins und Ihre Mezonas-Ansprechperson können veröffentlichen.",
  "sandbox.agent.publish": "Version {number} veröffentlichen",
  "sandbox.agent.supervisedBy": "Betreut von {name}",
  "sandbox.agent.liveKeeps": "Die Live-Version läuft weiter, bis Sie veröffentlichen.",
  "sandbox.agent.draftWrites":
    "Noch nicht veröffentlicht. Testen Sie ihn hier und veröffentlichen Sie ihn dann.",
  "sandbox.agent.isLive": "Live. Testen Sie ihn hier jederzeit.",
  "sandbox.agent.publishNeedsTest":
    "Veröffentlichen Sie, sobald ein Test dieser Version bestanden ist.",
  "sandbox.agent.steps": "Schritte",
  "sandbox.agent.test": "Test starten",
  "sandbox.agent.runTest": "Test starten",
  "sandbox.agent.tests": "Tests",
  "sandbox.agent.settings": "Ihre Einstellungen",
  "sandbox.agent.settingsHint":
    "Ändern Sie, wer freigibt, wen er kontaktiert, und die Einstellungen, die Ihre Ansprechperson freigegeben hat. Alles andere erfragen Sie an einem Schritt.",
  "sandbox.agent.agentSettings": "Agenten-Einstellungen",
  "sandbox.agent.approvers": "Freigebende",
  "sandbox.agent.cantStart":
    "Dieser Agent startet nach Zeitplan oder aus einem anderen Tool und kann hier nicht gestartet werden. Bitten Sie Ihre Ansprechperson, ihn zu testen.",
  "sandbox.data.title": "Testdaten",
  "sandbox.data.recent": "Ein aktuelles Dokument",
  "sandbox.data.upload": "Datei hochladen",
  "sandbox.data.form": "Formular ausfüllen",
  "sandbox.data.makeUp": "Daten erfinden",
  "sandbox.data.notes": "Wie die Daten aussehen sollen (optional)",
  "sandbox.data.making": "Wird erfunden…",
  "sandbox.data.madeDocument": "{name} erfunden. Wir lesen es gerade. Starten Sie den Test gleich.",
  "sandbox.data.madeForm":
    "Wir haben das Formular mit erfundenen Daten ausgefüllt. Prüfen Sie es und starten Sie den Test.",
  "sandbox.data.uploaded": "{name} hochgeladen.",
  "sandbox.data.uploadHint":
    "Ein PDF oder ein Bild. Nur für Tests aufbewahrt, kein Agent startet damit.",
  "sandbox.data.refused": "Diese Datei geht nicht. Nutzen Sie ein PDF oder ein Bild.",
  "sandbox.people.title": "Testpersonen",
  "sandbox.people.hint":
    "E-Mails, SMS und Anrufe gehen nur an die Personen, die Sie hier wählen. Alle anderen werden zurückgehalten und angezeigt.",
  "sandbox.people.pick": "Aus Ihren Kontakten wählen",
  "sandbox.people.name": "Name",
  "sandbox.people.address": "E-Mail oder Telefon",
  "sandbox.people.add": "Hinzufügen",
  "sandbox.people.none": "Noch niemand. Nachrichten werden zurückgehalten und angezeigt.",
  "sandbox.people.remove": "{name} entfernen",
  "sandbox.send.toEmail": "Aus Ihrem eigenen Postfach an {to}, an niemanden sonst.",
  "sandbox.send.toSms": "Von Ihrer eigenen Nummer an {to}, an niemanden sonst.",
  "sandbox.sent.by": "Gesendet an {name}, {when} ({to}).",
  "sandbox.sent.at": "Gesendet, {when} ({to}).",
  "error.sandbox_running":
    "Dieser Agent läuft gerade in der Sandbox. Warten Sie, bis er fertig ist.",
  "error.sandbox_limit":
    "Sie haben die Sandbox-Läufe für heute aufgebraucht. Versuchen Sie es morgen erneut.",
  // §1.243: lockdown, the locked page and locking your own account.
  "error.client_locked":
    "Dieses Konto ist gesperrt, während wir einem Sicherheitsverdacht nachgehen. Wir melden uns bei Ihnen.",
  "lockdown.title": "Ihr Konto ist gesperrt",
  "lockdown.ours":
    "Wir haben Ihr Konto gesperrt, während wir einem Sicherheitsverdacht nachgehen. Ihre Agenten sind angehalten, und nichts liest oder ändert Ihre Tools, bis es entsperrt ist. Wir melden uns innerhalb von 24 Stunden bei Ihnen.",
  "lockdown.yours":
    "Ihr Team hat dieses Konto am {when} gesperrt. Ihre Agenten sind angehalten, und nichts liest oder ändert Ihre Tools, bis es entsperrt ist.",
  "lockdown.reason": "Grund: {reason}",
  "lockdown.contact":
    "Fragen? Antworten Sie auf unsere E-Mail oder fragen Sie Ihre Ansprechperson bei Mezonas.",
  "lockdown.noteLabel": "Was passiert ist (wir sehen das)",
  "lockdown.unlock": "Unser Konto entsperren",
  "lockdown.unlocking": "Wird entsperrt…",
  "lockdown.unlockFailed": "Wir konnten es nicht entsperren. Bitte versuchen Sie es noch einmal.",
  "lockdown.resume":
    "Nichts startet von selbst neu. Starten Sie nach dem Entsperren neu, was Sie brauchen.",
  "lockdown.settingsTitle": "Unser Konto sperren",
  "lockdown.settingsBody":
    "Wenn Sie glauben, dass jemand Ihre Anmeldung oder den Zugang zu einem Tool hat, sperren Sie Ihr Konto. Ihre Agenten halten sofort an, nichts liest oder ändert Ihre Tools, und Ihr Team sieht eine Sperrseite, bis Sie oder wir es entsperren.",
  "lockdown.reasonLabel": "Was passiert ist",
  "lockdown.lock": "Unser Konto sperren",
  "lockdown.locking": "Wird gesperrt…",
  "lockdown.lockFailed": "Wir konnten es nicht sperren. Bitte versuchen Sie es noch einmal.",
  // ── Einen Agenten bereit machen (docs/agent-setup-plan.md AS5) ──
  "agentSetup.title": "{agent} bereit machen",
  "agentSetup.sub": {
    one: "1 Punkt, etwa {minutes} Minuten. In beliebiger Reihenfolge; Sie können hier jederzeit weitermachen.",
    other:
      "{count} Punkte, etwa {minutes} Minuten. In beliebiger Reihenfolge; Sie können hier jederzeit weitermachen.",
  },
  "agentSetup.subDone": "Alles, was er von Ihnen braucht, ist erledigt.",
  "agentSetup.leadAsk":
    "Meist geht es darum, wer was macht. Fragen Sie Sloan zu allem, was nicht klar ist.",
  "agentSetup.lead": "{name}, Ihre Ansprechperson bei Mezonas",
  "agentSetup.readOnly": "Ihr Admin beantwortet diese Punkte. Sie sehen, wo jeder einzelne steht.",
  "agentSetup.tickHint": "Haken Sie Punkte an, um sie an jemand anderen zu senden.",
  "agentSetup.ticked": { one: "1 Punkt angehakt.", other: "{count} Punkte angehakt." },
  "agentSetup.tick": "„{item}“ an jemand anderen senden",
  "agentSetup.sendThese": "Diese senden",
  "agentSetup.send": "An jemand anderen senden",
  "agentSetup.later": "Später",
  "agentSetup.done": "Erledigt",
  "agentSetup.next": "Weiter",
  "agentSetup.group.trial": "Vor der Testphase",
  "agentSetup.group.live": "Vor dem Livegang",
  "agentSetup.group.optional": "Optional",
  "agentSetup.left": "{left} von {total} offen",
  "agentSetup.holdsNothing": "Hält nichts auf",
  "agentSetup.minutes": { one: "Etwa 1 Minute", other: "Etwa {count} Minuten" },
  "agentSetup.adminOnly": "Nur Ihr Admin kann das ausfüllen",
  "agentSetup.allDone": "Alles vor der Testphase ist erledigt.",
  "agentSetup.someone": "jemand aus Ihrem Team",
  "agentSetup.state.done": "Erledigt",
  "agentSetup.state.doneBy": "Erledigt von {name}, {date}",
  "agentSetup.state.doneByName": "Erledigt von {name}",
  "agentSetup.state.us": "Aus unserem Gespräch: bitte prüfen",
  "agentSetup.state.platform": "Von uns eingestellt",
  "agentSetup.state.notNeeded": "Nicht nötig",
  "agentSetup.state.waiting": "Wartet auf {name}",
  "agentSetup.state.waitingSince": "Wartet auf {name} · gefragt am {date}",
  "agentSetup.connect": "Verbinden",
  "agentSetup.account.yes": "Ja, das sind wir",
  "agentSetup.account.change": "Nein, ändern",
  "agentSetup.pickPeople": "Personen wählen",
  "agentSetup.senders.add": "Jemanden hinzufügen",
  "agentSetup.senders.team": "Ihr Team",
  "agentSetup.senders.directory": "Ihr Verzeichnis",
  "agentSetup.senders.now": {
    one: "1 Person kann ihm Arbeit senden: {names}",
    other: "{count} Personen können ihm Arbeit senden: {names}",
  },
  "agentSetup.inbound.sent": "Ich habe sie gesendet",
  "agentSetup.inbound.notYet":
    "Von Ihren Leuten ist dort noch nichts angekommen. Das kann eine Minute dauern.",
  "agentSetup.inbound.arrived": "Angekommen von {name}, {date}",
  "agentSetup.try.open": "Ausprobieren",
  "agentSetup.try.last": "Ausprobiert an „{title}“",
  "agentSetup.scope.open": "Lesen und unterschreiben",
  "agentSetup.scope.read": "Noch einmal lesen",
  "agentSetup.last.title": "{agent} ist bereit für die Testphase",
  "agentSetup.last.titleOpen": "Wie es weitergeht",
  "agentSetup.last.sub": "Alles, was er von {client} braucht, ist erledigt.",
  "agentSetup.last.subOpen": {
    one: "1 Punkt vor der Testphase ist noch offen.",
    other: "{count} Punkte vor der Testphase sind noch offen.",
  },
  "agentSetup.last.heading": "Wie es weitergeht",
  "agentSetup.last.start":
    "{lead} startet die Testphase in den nächsten Tagen. Wir schreiben Ihnen, wenn sie beginnt.",
  "agentSetup.last.startNoLead":
    "Ihre Ansprechperson bei Mezonas startet die Testphase in den nächsten Tagen. Wir schreiben Ihnen, wenn sie beginnt.",
  "agentSetup.last.started": "Die Testphase hat begonnen.",
  "agentSetup.last.signs":
    "In der Testphase wartet jede Änderung, die er vorbereitet, auf eine Unterschrift am Desk. Nichts erreicht Ihre Tools, bevor es unterschrieben ist. Die ersten erwarten Sie am Tag nach dem Start.",
  "agentSetup.last.signsBy":
    "In der Testphase wartet jede Änderung, die er vorbereitet, darauf, dass {names} sie am Desk unterschreibt. Nichts erreicht Ihre Tools, bevor es unterschrieben ist. Die ersten erwarten Sie am Tag nach dem Start.",
  "agentSetup.last.end": "Am Ende der Testphase entscheiden Sie, ob er weitermacht.",
  "agentSetup.last.back": "Zurück zur Liste",
  "agentSetup.card.eyebrow": "Wird eingerichtet",
  "agentSetup.card.title": {
    one: "{agent} braucht 1 Punkt von Ihnen",
    other: "{agent} braucht {count} Punkte von Ihnen",
  },
  "agentSetup.card.minutes": {
    one: "Etwa 1 Minute, in beliebiger Reihenfolge.",
    other: "Etwa {count} Minuten, in beliebiger Reihenfolge.",
  },
  "agentSetup.card.lead": "{name}, Ihre Ansprechperson bei Mezonas, hat ihn für Sie eingerichtet.",
  "agentSetup.card.open": "Bereit machen",
  // AS6: Sloan on each setup item.
  "agentSetup.askSloan": "Sloan fragen",
  "agentSetup.askSloanAbout": "Sloan zu „{item}“ fragen",
  "agentSetup.sloanPrefill": "Was bedeutet das?",
  "agentSetup.state.viaSloan": "Im Gespräch mit Sloan gewählt",
  "sloanPanel.about": "Zu: {item} · {agent}",
  "sloanOffer.label": "Ihre Auswahl",
  "sloanOffer.backup": "{names}, Vertretung {backups}",
  "sloanOffer.noBackup": "{names}, keine Vertretung",
  "sloanOffer.someoneElse": "Jemand anderes",
  "sloanOffer.somethingElse": "Etwas anderes",
  "sloanOffer.yes": "Ja, das stimmt",
  "sloanOffer.account": "Ja, es ist {account}",
  "sloanOffer.settled": "Das ist erledigt. Sie können es in der Liste ändern.",
  "sloanOffer.adminOnly": "Nur Ihr Admin kann das auswählen.",
  "sloanOffer.readOnly": "Das beantwortet jemand anderes in Ihrem Team.",
  // ── Send items to a colleague (docs/agent-setup-plan.md AS7) ──
  "agentSetup.today": "heute",
  "agentSetup.sendCount": { one: "1 Punkt senden", other: "{count} Punkte senden" },
  "agentSetup.sendAgain": "Erneut senden",
  "agentSetup.sent": {
    one: "1 Punkt an {name} gesendet. Sie sehen hier, wenn er erledigt ist.",
    other: "{count} Punkte an {name} gesendet. Sie sehen hier, wenn jeder erledigt ist.",
  },
  "agentSetup.sentInvited": {
    one: "1 Punkt an {name} gesendet, mit einer Einladung. Sie sehen hier, wenn er erledigt ist.",
    other:
      "{count} Punkte an {name} gesendet, mit einer Einladung. Sie sehen hier, wenn jeder erledigt ist.",
  },
  "agentSetup.sentNoEmail":
    "Wir konnten {name} von hier keine E-Mail senden. Sagen Sie ihnen, dass es auf ihrer Liste steht.",
  "agentSetup.state.sent": "Wartet auf {name} · gesendet {date}",
  "agentSetup.mine.yours": {
    one: "1 davon wurde an Sie gesendet.",
    other: "{count} davon wurden an Sie gesendet.",
  },
  "agentSetup.mine.open": "Nur Ihre ansehen",
  "agentSetup.mine.title": "Helfen Sie, {agent} einzurichten",
  "agentSetup.mine.sub": {
    one: "{name} bittet Sie um 1 Sache, etwa {minutes} Minuten.",
    other: "{name} bittet Sie um {count} Dinge, etwa {minutes} Minuten.",
  },
  "agentSetup.mine.subNoOne": {
    one: "Sie wurden um 1 Sache gebeten, etwa {minutes} Minuten.",
    other: "Sie wurden um {count} Dinge gebeten, etwa {minutes} Minuten.",
  },
  "agentSetup.mine.none": "Hier wurde Ihnen nichts gesendet.",
  "agentSetup.mine.all": "Die ganze Liste ansehen",
  "agentSetup.mine.thanks": "Danke",
  "agentSetup.mine.thanksName": "Danke, {name}",
  "agentSetup.mine.seen": "{name} sieht, dass es erledigt ist. Mehr brauchen wir nicht von Ihnen.",
  "agentSetup.mine.seenNoOne":
    "Ihr Team sieht, dass es erledigt ist. Mehr brauchen wir nicht von Ihnen.",
  "agentSetup.sendSheet.only": "Sie sehen nur diese Punkte.",
  "agentSetup.sendSheet.items": "Punkte",
  "agentSetup.sendSheet.to": "An",
  "agentSetup.sendSheet.notListed": "Jemand, der nicht aufgeführt ist",
  "agentSetup.sendSheet.name": "Name",
  "agentSetup.sendSheet.email": "E-Mail",
  "agentSetup.sendSheet.note": "Eine Notiz (optional)",
  "agentSetup.sendSheet.preview": "Die E-Mail",
  "agentSetup.sendSheet.sendTo": "An {name} senden",
  "agentSetup.sendSheet.sendIt": "Senden",
  "agentSetup.sendSheet.askAdminNew":
    "Bitten Sie {admin}, die Person einzuladen: Nur Ihr Admin lädt neue Personen ein.",
  "agentSetup.sendSheet.askAdmin":
    "Bitten Sie {admin}, {name} einzuladen: Nur Ihr Admin lädt neue Personen ein.",
  "agentSetup.sendSheet.readOnly":
    "{name} kann hier nur lesen und diese daher nicht beantworten. Ihr Admin kann das unter Team ändern.",
  "agentSetup.sendSheet.onlyAdmins":
    "Nur ein Admin kann {what} beantworten. Senden Sie es an einen Admin oder beantworten Sie es selbst.",
  "agentSetup.sendSheet.newHelp":
    "Wir fügen die Person als Mitarbeitende in Ihr Verzeichnis ein und laden sie zu Mezonas von {client} ein.",
  "agentSetup.sendSheet.invites":
    "{name} hat noch keinen Zugang. Mit dem Senden wird die Person zu Mezonas von {client} eingeladen (als Admin können Sie das).",
  "agentSetup.sendSheet.canSignIn": "{name} kann sich anmelden.",
  "agentSetup.sendSheet.invited":
    "{name} ist eingeladen, hat sich aber noch nicht angemeldet. Der Link in der E-Mail schließt das ab.",
  "agentSetup.sendSheet.role.admin": "Admin",
  "agentSetup.sendSheet.role.team": "Team",
  "agentSetup.sendSheet.role.employee": "Mitarbeitende",
  "agentSetup.sendSheet.login.yes": "kann sich anmelden",
  "agentSetup.sendSheet.login.invited": "eingeladen",
  "agentSetup.sendSheet.login.no": "noch kein Zugang",
};
