// Spanish. Written with the code; a fluent speaker reviews it before a client sees it (plan §1.18).
// "Usted" register: formal and plain, as for a client's team.
import type { Messages } from "../catalog";

export const es: Messages = {
  // ── Common ──
  "common.loading": "Cargando…",
  "common.tryAgain": "Intentar de nuevo",
  "common.cancel": "Cancelar",
  "common.save": "Guardar",
  "common.saving": "Guardando…",
  "common.copy": "Copiar",
  "common.copied": "Copiado",
  "common.sending": "Enviando…",
  "common.send": "Enviar",
  "common.enterToSend": "Intro para enviar, Mayús+Intro para una nueva línea",
  "voice.dictate": "Dictar",
  "voice.stop": "Parar",
  "voice.listening": "Escuchando…",
  "voice.writing": "Transcribiendo…",
  "voice.blocked": "Su navegador no nos dejó usar el micrófono.",
  "voice.failed": "No pudimos transcribirlo. Inténtelo de nuevo.",
  "attach.add": "Adjuntar",
  "attach.uploading": "Subiendo…",
  "attach.remove": "Quitar",
  "attach.failed": "No pudimos subirlo. Inténtelo de nuevo.",
  "attach.refused": "{name}: adjunte PDF o imágenes.",
  "common.filter": "Filtro",
  "common.sections": "Secciones",
  "common.waiting": "En espera",
  "common.waitingOnYou": "Le espera a usted",
  "common.expired": "Vencido",
  "common.notBuiltTitle": "Aún no está lista",
  "common.notBuiltBody": "Esta pantalla llega en una próxima etapa.",
  "common.notFoundTitle": "Página no encontrada",
  "common.notFoundBody": "Aquí no hay ninguna página.",
  "common.yes": "Sí",
  "common.no": "No",
  "common.optional": "opcional",
  "common.close": "Cerrar",

  // ── Error pages (a page that failed to load) ──
  "errorPage.notFound.run": "No encontramos esta ejecución.",
  "errorPage.notFound.agent": "No encontramos este agente.",
  "errorPage.notFound.record": "No encontramos este registro.",
  "errorPage.notFound.document": "No encontramos este documento.",
  "errorPage.notFound.conversation": "No encontramos esta conversación.",
  "errorPage.notFound.client": "No encontramos este cliente.",
  "errorPage.notFound.template": "No encontramos esta plantilla.",
  "errorPage.notFound.skill": "No encontramos esta habilidad.",
  "errorPage.notFound.page": "No encontramos esta página.",
  "errorPage.notFound.line": "Puede que se haya eliminado, o que el enlace sea de otra cuenta.",
  "errorPage.connection.title": "Esto necesita una conexión que aún no ha hecho.",
  "errorPage.connection.line": "Conéctela en Conectores y vuelva a esta página.",
  "errorPage.forbidden.title": "No tiene acceso a esta página.",
  "errorPage.failure": "Algo falló al cargar esta página. Inténtelo de nuevo en un momento.",
  "errorPage.crash": "Algo falló al mostrar esta página. Inténtelo de nuevo o vaya a otra página.",
  "errorPage.crashPart": "No pudimos mostrar esta parte. Inténtelo de nuevo o vaya a otra página.",
  "errorPage.back.home": "Ir al inicio",
  "errorPage.back.runs": "Ir a Ejecuciones",
  "errorPage.back.records": "Ir a Registros",
  "errorPage.back.sloan": "Ir a Sloan",
  "errorPage.back.accounts": "Ir a Conectores",
  "errorPage.back.clients": "Ir a Clientes",
  "errorPage.back.lab": "Ir al laboratorio de agentes",
  "errorPage.back.skills": "Ir a Habilidades",
  "errorPage.report": "Informar de un problema",
  "errorPage.reportComment": "Esta página no cargó.",
  "errorPage.reported": "Gracias, ya avisamos al equipo.",

  // ── Errors ──
  "error.not_found": "No se encontró.",
  "error.forbidden": "No tiene acceso a esto.",
  "error.network":
    "No podemos conectar con Mezonas ahora. Revise su conexión e inténtelo de nuevo.",
  "error.internal": "Algo falló de nuestro lado. Inténtelo de nuevo en un momento.",
  "error.invalid_request": "Algo no está bien. Revíselo e inténtelo de nuevo.",
  "error.invalid_response": "Recibimos una respuesta inesperada. Inténtelo de nuevo.",
  "error.unauthenticated": "Su sesión terminó. Inicie sesión de nuevo.",
  "error.no_access":
    "Su cuenta aún no está vinculada a un cliente. Pregunte a su contacto en Mezonas.",
  "error.conflict": "Eso ya existe.",
  "error.no_op": "No hay nada que cambiar: ya está así.",
  "error.already_resolved": "Alguien ya respondió a esto.",
  "error.expired": "Esto ha vencido.",
  "error.changed": "Este elemento cambió desde que lo abrió; vuelva a mirarlo.",
  "error.run_ended": "Esta ejecución terminó; no se hará nada con este elemento.",
  "error.fingerprint_required": "Esta página está desactualizada; recárguela y vuelva a mirar.",
  "error.signature_required":
    "Esto necesita la firma de su teléfono. Fírmelo con Face ID o la huella en la app, o decídalo en un navegador.",
  "error.not_assignee": "Esto espera a otra persona.",
  "error.not_connected": "Esa herramienta no está conectada.",
  "error.not_available": "Eso aún no está disponible.",
  "error.too_large": "Ese archivo es demasiado grande.",
  "error.empty": "Está vacío.",
  "error.invalid_state": "Eso no se puede hacer ahora.",
  "error.feedback_off": "Los comentarios no están activados para usted.",
  "error.not_configured": "Esto aún no está configurado en este sitio.",
  "error.loosening": "Solo nosotros podemos ampliar esto. Usted puede restringirlo.",
  "error.invalid_credentials": "Complete todos los campos.",
  "error.invalid_grant": "Ese acceso no es posible para esta herramienta.",
  "error.organization_exists": "Esa organización ya está en el directorio.",
  "error.vendor_linked": "Otra organización ya es la entrada de este proveedor.",
  "error.unknown_organization": "Esa organización no está en el directorio.",
  "error.invalid_csv":
    "No podemos leer ese archivo. Revise que tenga una fila de encabezados y una columna de nombre.",
  "error.connector_failed":
    "La herramienta conectada no respondió. Inténtelo de nuevo en un momento.",
  "error.not_importable": "El directorio importa desde Zoho CRM o Podio.",
  "error.contact_exists": "Alguien del directorio ya tiene ese correo o ese número.",
  "error.rate_limited": "Espere un minuto e inténtelo de nuevo.",
  "error.daily_limit": "Ha llegado al límite de hoy para esto. Inténtelo de nuevo mañana.",
  "error.no_address": "No sabemos la dirección de esta cuenta. Vuelva a conectarla.",
  "error.different_account":
    "Esta es una cuenta distinta de la que está conectada aquí. Desconéctela primero y luego conecte la otra.",
  "error.different_company":
    "Sus libros aquí vienen de otra empresa de QuickBooks. Pídanos que cambiemos la empresa.",
  "error.sync_running":
    "Estamos leyendo los libros de esta empresa ahora mismo. Inténtelo de nuevo en unos minutos.",
  "error.invalid_hours":
    "No se puede guardar este horario. Indique el horario de al menos un día y que cada ausencia dure menos de un año.",
  "error.sends_form":
    "Este botón envía el formulario. Marque el clic como el que lo envía o elija otro botón.",

  // ── Shell ──
  "shell.navigation": "Navegación",
  "shell.account": "Cuenta: {name}",
  "shell.signOut": "Cerrar sesión",
  "shell.noClient": "Sin cliente",
  "shell.search": "Buscar",
  "shell.searchPlaceholder": "Busque sus agentes, ejecuciones, registros y personas",
  "shell.menu": "Menú",
  "shell.closeMenu": "Cerrar el menú",
  "shell.collapse": "Contraer",
  "shell.expand": "Expandir",
  "shell.switchAgent": "Cambiar de agente",
  "shell.theme": "Tema",
  "shell.theme.system": "Sistema",
  "shell.theme.light": "Claro",
  "shell.theme.dark": "Oscuro",
  "search.title": "Buscar",
  "search.close": "Cerrar la búsqueda",
  "search.hint": "Escriba un nombre, un número de ejecución, un importe o un número de factura.",
  "search.empty": "Nada coincide con «{q}».",
  "search.group.agents": "Agentes",
  "search.group.runs": "Ejecuciones",
  "search.group.records": "Registros",
  "search.group.people": "Personas",
  "search.group.documents": "Documentos",
  "search.runsAbout": {
    one: "{count} ejecución sobre {name}",
    other: "{count} ejecuciones sobre {name}",
  },
  "nav.connectors": "Conectores",
  "nav.lead": "Su responsable en Mezonas",
  "ui.moreDetails": "Más detalles",
  "ui.fewerDetails": "Menos detalles",
  "ui.showAll": "Ver todo",
  "ui.showLess": "Ver menos",
  "ui.step.done": "Hecho",
  "ui.step.current": "En curso",
  "ui.step.waiting": "Esperándole",
  "ui.step.failed": "Falló",
  "ui.step.person": "Paso de una persona",
  "ui.step.todo": "Sin empezar",
  "ui.before": "Antes",
  "ui.after": "Después",

  // ── Language ──
  "language.label": "Idioma",
  "language.followClient": "Idioma del equipo",
  "language.followBrowser": "Idioma del navegador",
  "language.clientDefault": "Idioma de {client}",
  "language.clientDefaultHint": "Todos en {client} leen en este idioma, salvo que elijan otro.",
  "language.clientDefaultNone": "El idioma del navegador de cada persona",

  // ── Navigation and pages ──
  "nav.runs": "Ejecuciones",
  "nav.reports": "Informes",
  "nav.requests": "Solicitudes",
  "nav.settings": "Ajustes",
  "nav.contacts": "Contactos",

  // ── Overview ──
  "overview.noServices": "Aún no hay agentes. Los configuramos con usted y aparecen aquí.",
  "overview.inboxItems": { one: "elemento en su bandeja", other: "elementos en su bandeja" },
  "overview.findings": "Lo que le necesita ahora",
  "overview.findingReminder": "Recordatorio",
  // ── The Table and the agent page (UI-1a) ──
  "table.greeting.morning": "Buenos días, {name}",
  "table.greeting.afternoon": "Buenas tardes, {name}",
  "table.greeting.evening": "Buenas noches, {name}",
  "table.hello.morning": "Buenos días",
  "table.hello.afternoon": "Buenas tardes",
  "table.hello.evening": "Buenas noches",
  "table.askSloan": "Preguntar a Sloan",
  "table.meta.waiting": { one: "{count} le espera", other: "{count} le esperan" },
  "table.lastRun": "Última ejecución",
  "table.noRunsYet": "Aún no hay ejecuciones.",
  "table.stepOf": "Paso {index} de {total}",
  "table.started": "empezó {time}",
  "table.latest": "Lo último de sus agentes",
  "table.seeAllRuns": "Ver todas las ejecuciones",
  "table.dueToday": "Vence hoy",
  "table.due": "Vence {time}",
  "table.reviewSign": "Revisar y aprobar",
  "table.openItem": "Abrir",
  "table.notNow": "Ahora no",
  "table.lead.yourReply": "Su respuesta",
  "table.lead.reply": "Responder a {name}",
  "table.lead.sent": "Enviado. {name} le responde en sus mensajes.",
  // QA round 1: the client's status model (portal/status.ts).
  "state.run.running": "En curso",
  "state.run.done": "Hecho",
  "state.run.failed": "Falló",
  "state.run.stopped": "Detenido",
  "state.agent.working": "Trabajando",
  "state.agent.ready": "Listo",
  "state.agent.paused": "En pausa",
  "state.agent.settingUp": "En configuración",
  "runs.waitedOnYou": "Esperó {duration} por usted",
  "runsPage.perDay.day": "{day}: {parts}",
  "agent.stage.trial": "En prueba",
  "agent.stage.signoff": "Espera su aprobación para empezar",
  "agent.pause": "Pausar",
  "agent.resume": "Reanudar",
  "agent.pauseReason": "¿Por qué pausa a {name}?",
  "agent.pauseHelp": "No empiezan ejecuciones nuevas. Las que ya están en curso terminan.",
  "agent.pauseConfirm": "Pausar a {name}",
  "agent.pausedByYou": "Pausado por usted: {reason}",
  "agent.pausedByYouAlone": "Pausado por usted",
  "agent.pausedByUs": "Pausado por nosotros: {reason}",
  "agent.pausedByUsAlone": "Pausado por nosotros",
  "agent.pausedUntil": "Hasta {time}",
  "agent.resumeOurs": "Lo pausamos nosotros. Pida a su responsable que lo reanude.",
  "agent.missed": {
    one: "Mientras estaba en pausa, entre {from} y {to}, llegó {count} evento con el que habría empezado. No empezó solo.",
    other:
      "Mientras estaba en pausa, entre {from} y {to}, llegaron {count} eventos con los que habría empezado. Ninguno empezó solo.",
  },
  "agent.missedOrMore":
    "Mientras estaba en pausa, entre {from} y {to}, llegaron {count} o más eventos con los que habría empezado. Ninguno empezó solo.",
  "agent.missedUncounted":
    "Mientras estaba en pausa, entre {from} y {to}, llegaron más eventos de los que podemos revisar de una vez. Algunos pueden ser de los que lo habrían hecho empezar. Ninguno empezó solo.",
  "agent.missedAsk": "Pida a su responsable que los ejecute si los necesita.",
  "agent.rightNow": "Ahora mismo",
  "agent.nothingRunning": "Nada en curso ahora. La próxima ejecución aparece aquí, paso a paso.",
  "agent.openRun": "Abrir la ejecución",
  "agent.latest": "Lo último de {name}",
  "agent.history": "Historial",
  "agent.took": "Duró {duration}",
  "agent.reach": "Conectores que usa {name}",
  "agent.reachChange": "Cambiar",
  "agent.reachNone": "{name} todavía no usa ninguno de sus conectores.",
  "agent.revoked": "Sin acceso",
  "agent.runNow": "Ejecutar ahora",
  "agent.run": "Empezar",
  "agent.runStarted": "{name} empezó.",

  // ── Inbox ──
  "inbox.emptyOpen": "Nada le espera ahora.",
  "inbox.kind.external_action": "Cambio",
  "inbox.kind.approval": "Aprobación",
  "inbox.kind.request": "Pregunta",
  "inbox.kind.review": "Revisión",
  "inbox.kind.extraction_review": "Comprobación",
  "inbox.kind.change_request": "Solicitud",
  "inbox.outcome.approved": "Aprobado",
  "inbox.outcome.approvedBy": "Aprobado por {name}",
  "inbox.outcome.rejected": "Rechazado",
  "inbox.outcome.rejectedBy": "Rechazado por {name}",
  "inbox.outcome.answered": "Respondido",
  "inbox.outcome.answeredBy": "Respondido por {name}",
  "inbox.outcome.declined": "Declinado",
  "inbox.outcome.declinedBy": "Declinado por {name}",
  "inbox.outcome.resolved": "Resuelto",
  "inbox.outcome.resolvedBy": "Resuelto por {name}",
  "inbox.outcome.reason": "Motivo: {reason}",
  "inbox.status.needsApproval": "Necesita aprobación",
  "inbox.status.needsAnswer": "Necesita una respuesta",
  "inbox.yourAnswer": "Su respuesta",
  "inbox.viewRun": "Ver la ejecución",
  "inbox.nothingChangesUntilSign": "Nada cambia en la herramienta hasta que usted lo apruebe.",
  "inbox.waitsUntil": "Espera hasta {time}.",
  "inbox.openRequestsQueue": "Abrir la cola de solicitudes",
  "inbox.decline": "Declinar",
  "inbox.sendAnswer": "Enviar respuesta",
  "inbox.undo": "Deshacer",
  "inbox.undoWindow": "Aprobado. Hacemos el cambio en un minuto; todavía puede deshacerlo.",
  // R5: an answer after the run went ahead, and the undo a late no is offered (§1.86)
  "inbox.late.answeredYes": "Respondió que sí a las {time}, después de que ya habíamos seguido.",
  "inbox.late.answeredNo": "Respondió que no a las {time}, después de que ya habíamos seguido.",
  "inbox.late.yes": "No hay nada más que hacer.",
  "inbox.late.offer": "Podemos deshacer el cambio, si nadie lo ha modificado desde entonces.",
  "inbox.late.undo": "Deshacer este cambio",
  "inbox.late.done": "Deshecho. Volvimos a dejarlo como estaba.",
  "inbox.late.failed": "No pudimos deshacer el cambio. Su responsable en Mezonas lo revisará.",
  "inbox.late.none":
    "Esto no se puede deshacer. Los mensajes enviados no se pueden retirar, y este cambio tampoco.",
  "inbox.late.nothing": "No cambió nada en sus herramientas, así que no hay nada que deshacer.",
  "inbox.late.refused.changed_since":
    "Alguien lo cambió después de nosotros, así que lo dejamos como está.",
  "inbox.late.refused.record_gone": "El registro ya no existe.",
  "inbox.late.refused.already_undone": "Ya está como estaba.",
  "inbox.late.refused.other": "No pudimos deshacerlo. Su responsable en Mezonas lo revisará.",
  "inbox.reject": "Rechazar",
  "inbox.rejectWhy": "Por qué (opcional)",
  "inbox.sign": "Aprobar",
  "inbox.findingSteps": "Qué hacer",
  "inbox.sentAs": "Como se enviará",
  "inbox.sentAsNote":
    "El primer mensaje a una persona, y el primero tras 30 días, le nombra a usted y termina con cómo darse de baja. Lo añadimos nosotros.",
  "inbox.findingDone": "Hecho",
  "inbox.signAndUpdate": "Aprobar y actualizar {tool}",
  // B3: a change that rests on a decision nobody has discussed
  "inbox.undiscussed": "Se basa en una decisión que nadie ha hablado todavía: {what}", // fluent review
  // ── Your Desk (UI-1b) ──
  "desk.subtitle": "Lo que sus agentes necesitan de usted y lo que han hecho.", // fluent review
  "desk.filter.agent": "Agente",
  "desk.filter.allAgents": "Todos los agentes",
  "desk.view.label": "Vista de la bandeja", // fluent review
  "desk.view.later": "Ahora no",
  "desk.view.done": "Hecho",
  "desk.empty.waiting": "Ahora mismo nada le espera.",
  "desk.empty.questions": "Ahora mismo no hay preguntas para usted.",
  "desk.empty.later": "Nada apartado. Lo que deje con «Ahora no» aparece aquí.", // fluent review
  "desk.empty.done": "Todavía no hay nada hecho.",
  "desk.day.today": "Hoy",
  "desk.day.yesterday": "Ayer",
  "desk.day.doneThisWeek": "Hecho esta semana",
  "desk.pick": "Elija un elemento a la izquierda para verlo aquí.",
  "desk.chip.sign": "Necesita su aprobación",
  "desk.chip.code": "Introducir código",
  "desk.chip.todo": "Por hacer",
  "desk.chip.answer": "Responder",
  "desk.chip.request": "Solicitud",
  "desk.chip.done": "Hecho",
  "desk.chip.back": "Vuelve {time}",
  // v0.25 (§10.26): a question that continues a run's conversation with its owner.
  "desk.followUp": "Seguimiento",
  "desk.batch.count": { one: "{count} cambio", other: "{count} cambios" },
  "desk.batch.title": { one: "{count} cambio en {what}", other: "{count} cambios en {what}" },
  "desk.batch.lead": {
    one: "Un paso preparó este cambio. Desmarque lo que no quiera aprobar.",
    other: "Un paso preparó estos {count} cambios. Desmarque los que no quiera aprobar.",
  },
  "desk.batch.include": "Aprobar {what}",
  "desk.batch.rejectAll": "Rechazar todos",
  "desk.batch.rejectSome": { one: "Rechazar {count}", other: "Rechazar {count}" },
  "desk.batch.signAll": { one: "Aprobar {count}", other: "Aprobar los {count}" },
  "desk.batch.signSome": { one: "Aprobar {count} de {total}", other: "Aprobar {count} de {total}" },
  "desk.band.answer": "Espera su respuesta",
  "desk.band.drafted": "{agent} lo preparó a las {time}",
  "desk.band.came": "Llegó a las {time}",
  "desk.band.due": "vence {time}",
  "desk.band.later": "Apartado para más tarde",
  "desk.band.resolvedAt": "Hecho a las {time}",
  "desk.viewer": "Puede verlo, pero no aprueba por su equipo.",
  "desk.snoozedUntil": "Apartado hasta {time}. Entonces vuelve a «En espera».", // fluent review
  "desk.notNow": "Ahora no",
  "desk.openRequests": "Abrir solicitudes",
  "desk.edit": "Editar",
  "desk.edited": "Usted editó este cambio. Usamos su versión.",
  "desk.afterYouSign": "Después de aprobar",
  // §1.121: a form request's card
  "desk.form.heading": "El formulario que recibirán: {title}", // fluent review
  "desk.form.fixed": "Pregunta suya", // fluent review
  "desk.form.added": "Añadida por el agente", // fluent review
  "desk.form.required": "obligatoria", // fluent review
  "desk.editHint":
    "Cambie lo que necesite y guarde. Lo comprobamos de nuevo antes de que lo apruebe.",
  "desk.editSave": "Guardar cambios",
  "desk.edit.number": "Escriba un número, por ejemplo 1200.",
  "desk.edit.money": "Escriba un importe, por ejemplo 1200.",
  "desk.snooze.until": "Que vuelva",
  "desk.snooze.later": "Más tarde hoy",
  "desk.snooze.tomorrow": "Mañana a las 8:00",
  "desk.snooze.monday": "El lunes a las 8:00",
  "desk.outcome.signed": "Aprobado por usted",
  "desk.outcome.rejected": "Rechazado por usted",
  "desk.outcome.answered": "Respondido por usted",
  "desk.outcome.declined": "Declinado por usted",
  "desk.outcome.done": "Hecho por usted",
  "desk.notDone": "No se hizo: {reason}",
  "desk.outcome.batch": {
    one: "{count} de {total} hecho por usted",
    other: "{count} de {total} hechos por usted",
  },
  "desk.undoLeft": {
    one: "{count} segundo para deshacer",
    other: "{count} segundos para deshacer",
  },
  "desk.worksheet.title": "Hoja de trabajo",
  "desk.worksheet.how": "Cómo llegó {agent} hasta aquí",
  "desk.worksheet.yourSign": "Su aprobación",
  "desk.worksheet.earlierChange": "Abrir el cambio anterior",
  "desk.team.title": "Quién aprueba qué",
  "desk.team.undo": "Margen para deshacer",
  "desk.team.undoOff": "Desactivado",
  "desk.team.undoSeconds": { one: "{count} segundo", other: "{count} segundos" },
  "desk.team.undoHint": "Cuánto tiempo después de aprobar puede quien aprobó retirarlo.",
  "desk.team.undoIs": "Margen para deshacer: {window}.",
  "desk.approvalSettings": "Ajustes de aprobación",
  "change.now": "Ahora",
  "change.recordSave.why": "Por qué espera",
  "change.after": "Después del cambio",
  "change.createsIt": "Aún no existe: este cambio lo crea.",
  "change.nothingRecorded": "No hay nada registrado.",
  "change.field": "Campo",
  "change.value": "Valor",
  "change.noneYet": "Ninguno.",
  "change.unchanged": "Sin cambios:",
  "change.noChange": "Este cambio deja todos los campos como están.",
  "change.lines.description": "Descripción",
  "change.lines.bookedTo": "Cuenta o producto",
  "change.lines.qtyPrice": "Cant. × precio",
  "change.lines.amount": "Importe",
  "change.lines.total": "Total",
  "change.files.name": "Archivo",
  "change.files.size": "Tamaño",
  "change.item.added": "añadido",
  "change.item.removed": "quitado",

  // ── Runs ──
  "runs.title": "Ejecuciones",
  "runs.empty": "Aún no hay ejecuciones.",
  "runs.col.service": "Agente",
  "runs.col.status": "Estado",
  "runs.col.started": "Inicio",
  "runs.col.took": "Duración",
  "run.status.queued": "En cola",
  "run.status.running": "En curso",
  "run.status.waiting": "En espera",
  "run.status.succeeded": "Hecho",
  "run.status.failed": "Falló",
  "run.status.cancelled": "Cancelado",
  // P-4: a conversation on the run timeline
  "run.conversation.sent": "Enviado",
  "run.conversation.reply": "Respuesta",
  // P-6: stepping in, taking a conversation over, editing a message (docs/plan.md §1.68); needs a fluent review
  "run.conversation.takenOver": "{who} tomó la conversación",
  "run.conversation.ended": "{who} terminó la conversación",
  "run.conversation.editedBy": "Editado por {who} antes de enviarse",
  "run.conversation.takenOverByUs": "Tomamos la conversación", // fluent review
  "run.conversation.endedByUs": "Terminamos la conversación", // fluent review
  "run.conversation.editedByUs": "Lo cambiamos antes de enviarlo", // fluent review
  "run.conversation.takeOver": "Tomar la conversación",
  "run.conversation.end": "Terminar la conversación",
  "run.conversation.reason": "Motivo (opcional)",
  "run.conversation.controlHint":
    "Tomarla: el agente no envía nada más y la pregunta llega a su escritorio. Terminarla: el agente se detiene aquí.",
  "desk.steppedIn": "Intervenimos: {reason}", // fluent review
  "desk.passedToYou": "Le pasamos esto: {reason}", // fluent review
  "desk.editMessage": "Cambiar el mensaje",
  "desk.editMessageSave": "Guardar el mensaje",
  "desk.messageEdited": "Usted cambió este mensaje. Lo que apruebe es exactamente lo que se envía.",
  "step.status.pending": "Sin empezar",
  "step.status.running": "En curso",
  "step.status.waiting": "En espera",
  "step.status.succeeded": "Hecho",
  "step.status.failed": "Falló",
  "step.status.skipped": "Omitido",
  "step.status.cancelled": "Cancelado",
  "duration.seconds": "{n} s",
  "duration.minutes": "{n} min",
  "duration.hours": "{n} h",
  "duration.hoursMinutes": "{h} h {m} min",
  "duration.days": "{n} d",
  "duration.daysHours": "{d} d {h} h",
  "run.started": "Empezó {time}",
  "run.notStarted": "Aún no ha empezado",
  "run.took": "duró {duration}",
  "run.whatHappened": "Qué pasó",
  "run.stepsDone": { one: "{done} de {count} paso", other: "{done} de {count} pasos" },
  "run.nothingYet": "Aún no hay nada que mostrar.",
  "run.changes": "Cambios en sus herramientas",
  "run.noChanges": "Esta ejecución no hizo cambios en sus herramientas.",
  "run.approvals": "Aprobaciones",
  "run.noApprovals": "Esta ejecución no tuvo aprobaciones.",
  // Step panel (docs/plan.md §1.95): a run step's details, beside the run.
  "stepPanel.tab.step": "Paso",
  "stepPanel.tab.data": "Datos",
  "stepPanel.eyebrow": "Paso {n} de {count}",
  "stepPanel.status": "Estado",
  "stepPanel.started": "Inicio",
  "stepPanel.finished": "Fin",
  "stepPanel.took": "Duración",
  "stepPanel.tries": "Intentos",
  "stepPanel.triesValue": { one: "{count} intento", other: "{count} intentos" },
  "stepPanel.notYet": "Todavía no",
  "stepPanel.ai": "Leído por IA",
  "stepPanel.aiHint": "Un modelo de IA leyó lo que entró para obtener lo que salió.",
  "stepPanel.input": "Lo que entró",
  "stepPanel.output": "Lo que salió",
  "stepPanel.nothing": "No hay nada registrado.",
  "stepPanel.raw.show": "Ver datos sin formato",
  "stepPanel.raw.hide": "Ocultar datos sin formato",
  "stepPanel.more": { one: "y {count} más", other: "y {count} más" },
  "stepPanel.table.open": "Abrir la tabla completa",
  "stepPanel.table.back": "Volver al paso",
  "stepPanel.table.rows": { one: "{count} fila", other: "{count} filas" },
  "stepPanel.table.columns": {
    one: "Se ven {shown} de {count} columna",
    other: "Se ven {shown} de {count} columnas",
  },
  "stepPanel.checks": "Revisiones y aprobaciones",
  "stepPanel.changes": "Cambios en sus herramientas",
  "stepPanel.data.records": "Registros",
  "stepPanel.data.documents": "Documentos",
  "stepPanel.data.changes": "Cambios",
  "stepPanel.data.empty": "Este paso no creó, cambió ni citó registros, documentos o cambios.",
  "stepPanel.data.document": "Documento {tail}",
  // R8: what a step's checks did, on the run's timeline (§1.86)
  "run.confer.person": "Consultado con {who}: {verdict}",
  "run.confer.second": "Una segunda revisión: {verdict}",
  "run.confer.away": "{who} estaba ausente, así que no preguntamos",
  "run.confer.on": "Revisado: {step}",
  "run.write.saved": "Guardado en sus registros",
  "run.write.saves": "Guarda en sus registros",
  "run.write.changedIn": "Cambiado en {connector}",
  "run.write.changesIn": "Cambia {connector}",
  "run.write.changedInTool": "Cambiado en su herramienta",
  "run.write.changesInTool": "Cambia su herramienta",
  "run.confer.verdict.agree": "está de acuerdo",
  "run.confer.verdict.disagree": "no está de acuerdo",
  "run.confer.verdict.unsure": "no está seguro",
  "run.confer.verdict.no_answer": "sin respuesta",
  "run.approval.mode.in_turn": "Preguntamos de uno en uno, en orden",
  "run.approval.mode.any": "Preguntamos a todos a la vez; decide la primera respuesta",
  "run.approval.mode.all": "Preguntamos a todos a la vez; todos deben aprobar",
  "run.approval.approver.waiting": "{who}: esperando",
  "run.approval.approver.approved": "{who}: aprobado",
  "run.approval.approver.rejected": "{who}: rechazado",
  "run.approval.approver.no_answer": "{who}: sin respuesta a tiempo",
  "run.noAnswer.proceeded": "Seguimos: nadie respondió a tiempo",
  "run.noAnswer.stopped": "Detenido: nadie respondió a tiempo",
  "run.urgent.waiting": "Urgente: esperando «Visto» hasta las {time}",
  "run.urgent.waitingNoTime": "Urgente: esperando «Visto»",
  "run.urgent.seen": "Urgente: visto a las {time}",
  "run.urgent.notSeen": "Urgente: no se vio a tiempo",
  // Wave 5 (docs/plan.md §1.86 "Forks (wave 5)"): the route an if took and why; a failure the
  // run carried on past; how a step ended.
  "run.route.took": "Tomó el camino «{path}»",
  "run.route.because": "Tomó el camino «{path}»: {reasons}",
  "run.route.otherwise": "Ningún camino coincidió, así que siguió como siempre",
  "run.route.reason": "{step}: {outcome}",
  "run.carriedOn": "Falló, y la ejecución siguió",
  "run.carriedOn.some": "Algunos elementos fallaron, y la ejecución siguió",
  "run.carriedOn.stopped": "Se detuvo, y la ejecución siguió",
  "run.outcome.done": "hecho",
  "run.outcome.empty": "no encontró nada",
  "run.outcome.rejected": "rechazado",
  "run.outcome.no_answer": "sin respuesta a tiempo",
  "run.outcome.skipped": "omitido",
  "run.outcome.needs_help": "necesitó ayuda",
  "run.outcome.failed": "falló",
  "run.outcome.answered": "respondido",
  "run.outcome.not_found": "no lo encontró",
  "run.outcome.complete": "recibió todos los informes", // fluent review
  "run.outcome.incomplete": "siguió sin algunos informes", // fluent review
  "run.outcome.declined": "rechazado",
  "run.outcome.sent": "enviado",
  "run.outcome.not_seen": "no se vio a tiempo",
  "run.outcome.arrived": "llegó",
  "run.outcome.timed_out": "se acabó el tiempo",
  "run.outcome.some_failed": "fallaron algunos elementos",
  "run.outcome.all_failed": "fallaron todos los elementos",
  "run.outcome.limit": "llegó a su máximo de rondas",
  "run.outcome.completed": "completado",
  "run.outcome.stopped": "detenido",
  "run.who.client_admin": "su administrador",
  "run.who.client_user": "su equipo",
  "run.who.lead": "su responsable en Mezonas",
  "run.who.operator": "Mezonas",
  "run.who.someone": "alguien de su equipo",
  "action.status.proposed": "Esperando aprobación",
  "action.status.approved": "Aprobado",
  "action.status.executing": "En proceso",
  "action.status.done": "Hecho",
  "action.status.rejected": "Rechazado",
  "action.status.failed": "Falló",
  "action.status.expired": "No se hizo: nadie respondió a tiempo",

  // ── Connections ──
  "connections.synced": "sincronizado {time}",
  "connections.live": "en vivo",
  "connections.actions": { one: "{count} acción", other: "{count} acciones" },
  "connections.disconnect": "Desconectar",
  "connections.disconnectWarning":
    "Los agentes dejan de usar {tool} hasta que la vuelva a conectar.",
  "connections.keepIt": "Mantenerla",
  "connections.notAvailable": "Aún no disponible",
  "connections.connect": "Conectar",
  "connections.adminCanConnect": "Su administrador puede conectarla.",
  "connections.enterKey": "Ingresar su acceso",
  "connections.gmail.description": "Envíe correos desde su Gmail. No podemos leer su buzón.",
  "connections.gmail.testSend": "Enviar un correo de prueba",
  "connections.gmail.testSent":
    "Enviado a {address}. Revise la carpeta Enviados y la bandeja de entrada de ese buzón.",
  // v0.14 W4-C: Slack (new strings: the fluent speaker's review).
  "connections.slack.description":
    "Publique mensajes en los canales de Slack que elija. No podemos leer sus mensajes.",
  "slack.section": "Slack · canales",
  "slack.workspace": "Espacio de trabajo: {name}",
  "slack.help":
    "Los agentes publican solo en los canales que elija. Agregue la app Mezonas a un canal en Slack antes de elegirlo.",
  "slack.noChannels": "No hay canales públicos en este espacio de trabajo.",
  "slack.notMember": "Agregue Mezonas a este canal en Slack",
  "slack.gone": "ya no aparece en Slack",
  "slack.noPicks": "Ningún canal elegido: los agentes no pueden publicar en Slack.",
  "slack.picked": { one: "{count} canal elegido", other: "{count} canales elegidos" },
  "slack.saved": "Guardado.",
  "connection.status.connected": "Conectada",
  "connection.status.pending": "Sin conectar",
  "connection.status.disconnected": "Desconectada",
  "connection.status.error": "Hay que volver a conectarla",
  "matrix.title": "Lo que los agentes pueden hacer en cada herramienta",
  "matrix.tool": "Herramienta",
  "matrix.scope": "Alcance",
  "matrix.scopeFor": "Alcance de {name}",
  "matrix.everything": "Todo lo que alcanza la cuenta",
  "matrix.verb.read": "leer",
  "matrix.verb.create": "crear",
  "matrix.verb.update": "actualizar",
  "matrix.verb.delete": "eliminar",
  "matrix.level.auto": "Por su cuenta", // fluent review
  "matrix.level.approval": "Necesita aprobación", // fluent review
  "matrix.level.off": "Desactivado", // fluent review
  "matrix.tightenNote": "Usted puede restringirlos. Solo nosotros podemos volver a ampliarlos.",
  "matrix.operatorNote": "Los cambios se aplican en la próxima llamada y quedan registrados.",
  "matrix.discard": "Descartar",
  "matrix.save": "Guardar permisos",
  "callback.title": "Conectando",
  "callback.subtitle": "Terminando el inicio de sesión en su herramienta.",
  "callback.back": "Volver a Conectores",
  "callback.connecting": "Conectando…",
  // v0.12 bankfeed (pending review by a fluent speaker).
  "connections.bankfeed.description":
    "Lea los movimientos de sus cuentas bancarias y tarjetas. Nada aquí puede mover dinero.",
  "connections.bankfeed.connect": "Conectar banco o tarjeta",
  "callback.linkLost":
    "Este inicio de sesión bancario empezó en otra pestaña o ventana. Vuelva a empezar desde Conectores.",

  // ── Access (the vault and agents' access) ──
  "vault.setupTitle": "Configurar",
  "vault.setupHint":
    "Ingrese el acceso de cada herramienta. Lo guardamos cifrado con su propia clave. Nadie puede volver a leerlo, ni siquiera nosotros.",
  "vault.kind.oauth": "Sesión iniciada en su cuenta",
  "vault.kind.api_key": "Clave de API",
  "vault.kind.browser": "Acceso a un sitio web",
  "vault.kind.built_in": "Incluida",
  "vault.secretSet": "Secreto guardado",
  "vault.secretNotSet": "Sin secreto guardado",
  "vault.fieldSet": "Guardado",
  "vault.fieldNotSet": "Sin completar",
  "vault.updated": "Actualizado {time}",
  "vault.enterKey": "Ingresar el acceso",
  "vault.replaceKey": "Reemplazar el acceso",
  "vault.saveKey": "Guardar",
  "vault.keyNote":
    "Complete todos los campos. Puede reemplazar o quitar lo que ingrese, pero nadie podrá verlo de nuevo.",
  "vault.agentsTitle": "Agentes que pueden usarla",
  "vault.noAgents": "Ningún agente la usa todavía.",
  "vault.tools": "Herramientas",
  "vault.allTools": "Todas las herramientas",
  "vault.someTools": {
    one: "{count} de {total} herramientas",
    other: "{count} de {total} herramientas",
  },
  "vault.revoked": "Revocado",
  "vault.tighten": "Restringir",
  "vault.revoke": "Revocar",
  "vault.revokeWarning":
    "{agent} deja de usar {tool} de inmediato. Solo nosotros podemos devolverle el acceso.",
  "vault.keepAccess": "Mantener el acceso",
  "vault.tightenNote":
    "Usted puede restringir lo que hace un agente. Solo nosotros podemos ampliarlo de nuevo.",
  "vault.saveAccess": "Guardar el acceso",
  "vault.browser.setupTitle": "Accesos a sitios web",
  "vault.browser.setupHint":
    "Nuestros agentes pueden entrar en estos sitios con una cuenta que usted crea para ellos. Entramos nosotros, nunca el agente, y nunca ve la contraseña ni un código.",
  "vault.browser.tier.low": "Riesgo bajo",
  "vault.browser.tier.medium": "Riesgo medio",
  "vault.browser.tier.high": "Riesgo alto",
  "vault.browser.tier.blocked": "Bloqueado",
  "vault.browser.tierHelp.low":
    "Entramos por nuestra cuenta. Los cambios necesitan su aprobación, salvo que usted los permita.",
  "vault.browser.tierHelp.medium": "Entramos por nuestra cuenta. Cada cambio necesita aprobación.",
  "vault.browser.tierHelp.high": "Entra una persona. Todavía no está disponible.",
  "vault.browser.tierHelp.blocked": "Los agentes nunca entran en este sitio.",
  "vault.browser.confirm":
    "Esta cuenta es nuestra y damos permiso a Mezonas para iniciar sesión en ella por nosotros. Si las condiciones del sitio lo permiten nos toca comprobarlo a nosotros: Mezonas no lo verifica.",
  "vault.browser.personPhone": "Su número de móvil",
  "vault.browser.personPhoneHint":
    "El número al que el sitio envía su código de acceso, diez dígitos si es de EE. UU. o Canadá; si no, con el prefijo del país (+34 …). Cuando lo envíe, le escribiremos desde el número de nuestro agente para pedirle el código: responda con él.",
  "vault.own.title": "Añadir un sitio web",
  "vault.own.hint":
    "Cualquier sitio web en el que sus agentes deban iniciar sesión con su propio acceso. Indique cualquier página, como la de inicio: encontramos la página de acceso.",
  "vault.own.name": "Nombre del sitio",
  "vault.own.address": "Su dirección",
  "vault.own.addressHint": "Cualquier página del sitio, como aa.com.",
  "vault.own.phone": "Su móvil, si el sitio le envía un código de acceso",
  "vault.own.username": "Usuario o número de cuenta",
  "vault.own.password": "Contraseña",
  "vault.own.saving": "Guardando el acceso…",
  "vault.own.checking":
    "Iniciando sesión para comprobarlo… (si el sitio le envía un código, responda a nuestro mensaje)",
  "vault.own.checked":
    "Añadido y comprobado: iniciamos y cerramos sesión. Sus agentes pueden usarlo.",
  "vault.own.refused":
    "{site} no permite accesos de agentes, así que nuestros agentes no pueden iniciar sesión allí. Muchos sitios envían por correo lo que usted consultaría, como reservas, extractos y facturas: un agente a menudo puede trabajar con eso.",
  "vault.own.add": "Añadir sitio",
  "vault.own.finding": "Buscando la página de acceso…",
  "vault.own.failed": "No pudimos configurarlo: {reason}.",
  "vault.own.unavailable": "algo falló por nuestra parte; inténtelo de nuevo en unos minutos",
  "vault.own.sendToUs": "Enviárnoslo",
  "vault.own.sent": "Enviado a su responsable en Mezonas. Lo configuraremos por usted.",
  "vault.own.subject": "Un acceso web para {site}",
  "vault.browser.check": "Comprobar el acceso",
  "vault.browser.checking": "Iniciando sesión…",
  "vault.browser.checked": "Sesión iniciada y cerrada. El acceso funciona.",
  "vault.browser.authenticator": "Enlace de configuración del autenticador",
  "vault.browser.authenticatorHint":
    "El enlace otpauth:// que muestra el sitio al activar una app de autenticación para la cuenta del agente.",
  "vault.browser.setUp": "Configurar",
  "vault.browser.setupFailed":
    "No pudimos configurar este acceso ahora. Inténtelo de nuevo en unos minutos.",
  "vault.browser.badLink":
    "No pudimos usar ese enlace de configuración. Cópielo de nuevo desde el sitio y péguelo aquí.",
  "vault.browser.identity": "Correo de la cuenta del agente",
  "vault.browser.identityPhone": "Teléfono de la cuenta del agente",
  "vault.browser.identityHint":
    "Cree la cuenta del agente en el sitio con esta dirección y el rol más pequeño que haga el trabajo. Sus códigos de acceso nos llegan a nosotros.",
  "vault.browser.signIns": "Accesos de hoy: {count} de {limit}",
  "vault.browser.stopped":
    "Los accesos están detenidos hasta que alguien revise la cuenta del agente: {reason}. Vuelva a introducir el acceso para reanudar.",
  "vault.browser.stricter": "Hacerlo más estricto",
  "vault.browser.noWrites": "Sin cambios en este sitio",
  "vault.browser.personSignIn": "Entra una persona",
  "vault.browser.stricterNote":
    "Puede hacer más estricto un acceso a un sitio web. Solo nosotros podemos volver a flexibilizarlo.",
  "vault.browser.saveStricter": "Guardar",
  "vault.browser.version": "Versión del sitio {version}",

  // ── Scripts de accesos a sitios web ──
  "scripts.title": "Scripts",
  "scripts.subtitle":
    "Pasos fijos en uno de sus accesos a sitios web, grabados en nuestro navegador. Iniciamos sesión por usted, así que nunca escribe el acceso. Un script funciona para sus agentes cuando lo publicamos.",
  "scripts.empty": "Aún no hay scripts.",
  "scripts.record": "Grabar un script",
  "scripts.login": "Acceso al sitio web",
  "scripts.name": "Nombre",
  "scripts.start": "Empezar a grabar",
  "scripts.open": "Abrir",
  "scripts.close": "Cerrar",
  "scripts.state.recording": "Grabando",
  "scripts.state.draft": "Esperando a que lo publiquemos",
  "scripts.state.published": "Publicado · v{version}",
  "scripts.steps": "Pasos",
  "scripts.noSteps": "Aún no hay nada grabado. Abra una página para empezar.",
  "scripts.remove": "Quitar",
  "scripts.next": "Siguiente paso",
  "scripts.op.open": "Abrir una página",
  "scripts.op.fill": "Rellenar un campo",
  "scripts.op.click": "Hacer clic",
  "scripts.op.read_field": "Leer un campo",
  "scripts.op.read_table": "Leer una tabla",
  "scripts.op.download": "Descargar un archivo",
  "scripts.address": "Dirección o ruta de la página",
  "scripts.selector": "Campo o botón",
  "scripts.value": "Valor",
  "scripts.asInput": "Convertirlo en una entrada llamada (opcional)",
  "scripts.asOutput": "Guardar lo leído como",
  "scripts.table": "Número de tabla",
  "scripts.submits": "Este clic envía el formulario. Lo grabamos y nunca lo pulsamos.",
  "scripts.do": "Hacerlo",
  "scripts.working": "Trabajando en nuestro navegador…",
  "scripts.page": "La página ahora",
  "scripts.screenshot": "La página después de este paso",
  "scripts.controls": "En esta página",
  "scripts.control.submits": "envía el formulario",
  "scripts.read": "Leído: {value}",
  "scripts.inputs": "Entradas",
  "scripts.outputs": "Salidas",
  "scripts.label": "Etiqueta",
  "scripts.type": "Tipo",
  "scripts.saveReview": "Guardar los nombres",
  "scripts.saveVersion": "Guardar como versión",
  "scripts.saved": "Guardado. Lo revisamos y lo publicamos; no funciona hasta entonces.",
  "scripts.problems": "Antes de guardarlo: {problems}",
  "scripts.step.open": "Abrir {url}",
  "scripts.step.fill": "Rellenar {selector} con «{value}»",
  "scripts.step.fillInput": "Rellenar {selector} con la entrada {name}",
  "scripts.step.click": "Hacer clic en {selector}",
  "scripts.step.submit": "Enviar el formulario con {selector}",
  "scripts.step.readField": "Leer {selector} como {name}",
  "scripts.step.readTable": "Leer la tabla {n} como {name}",
  "scripts.step.download": "Descargar {url} como {name}",
  "scripts.valueType.text": "Texto",
  "scripts.valueType.decimal": "Número con decimales",
  "scripts.valueType.integer": "Número entero",
  "scripts.valueType.date": "Fecha",
  "scripts.valueType.table": "Tabla",
  "scripts.valueType.document": "Documento",
  "scripts.state.waiting": "Publicado · v{version}, v{newest} esperando a que lo publiquemos",
  "scripts.problem.duplicate_input": "dos entradas se llaman {name}",
  "scripts.problem.duplicate_output": "dos salidas se llaman {name}",
  "scripts.problem.duplicate_step": "dos pasos se llaman {name}",
  "scripts.problem.reserved_output": "“{name}” no puede ser el nombre de una salida",
  "scripts.problem.unknown_input": "el paso {step} usa {name}, que no es una entrada",
  "scripts.problem.unknown_output": "el paso {step} lee {name}, que no es una salida",
  "scripts.problem.wrong_output_type": "el paso {step} no puede leer {name} como {type}",
  "scripts.problem.unused_input": "ningún paso usa la entrada {name}",
  "scripts.problem.unread_output": "ningún paso lee la salida {name}",
  "scripts.problem.output_read_twice": "más de un paso lee {name}",
  "scripts.problem.read_submits": "un script que envía un formulario cambia algo: es una escritura",
  "scripts.problem.write_without_submit":
    "una escritura envía un formulario: marque el clic que lo envía",
  "scripts.problem.submits_twice": "un script envía un formulario una sola vez",
  "scripts.problem.submit_not_last": "enviar el formulario es el último paso del script",
  "scripts.problem.reverse_on_read":
    "solo un script que envía un formulario nombra otro que lo deshace",
  "scripts.problem.reverse_unknown_input":
    "{name} del script que deshace viene de {from}, que no es una entrada",
  "scripts.problem.reverse_unknown_output":
    "{name} del script que deshace viene de {from}, que no es una salida",
  "scripts.problem.invalid":
    "la grabación no se puede leer como script en {path}: vuelva a grabar ese paso",
  "scripts.problem.site_gone": "este sitio ya no está en nuestro catálogo",
  "scripts.problem.off_site":
    "el paso {step} abre {url}, una página que los agentes no pueden abrir en este sitio",

  // ── Webhooks ──
  "webhook.section": "Webhooks · configuración",
  "webhook.inTitle": "Hacia Mezonas",
  "webhook.inHelp":
    'Cree un hook y pegue su URL en la acción "Webhooks by Zapier · POST" de su Zap. Cada hook pone en marcha los agentes que lo escuchan. Mantenga la URL en privado: lleva el secreto del hook.',
  "webhook.noHooks": "Aún no hay hooks.",
  "webhook.made": "creado {time}",
  "webhook.urlOf": "URL de {name}",
  "webhook.remove": "Quitar",
  "webhook.newHook": "Nuevo hook",
  "webhook.newHookPlaceholder": "p. ej., formularios del sitio web",
  "webhook.makeHook": "Crear hook",
  "webhook.outTitle": "Desde Mezonas",
  "webhook.outHelp":
    'Pegue la URL "Catch Hook" de su Zap. Cada evento espera aprobación en su bandeja, salvo que sus permisos dejen que un paso se ejecute sin preguntar.',
  "webhook.sendTo": "Enviar eventos a (https)",
  "webhook.sendingTo": "Enviando a {host}.",
  "webhook.sendingToSince": "Enviando a {host} desde {time}.",
  "webhook.secretHelp":
    "Secreto de firma, para comprobar la cabecera {header} si su herramienta puede:",
  "webhook.secret": "Secreto de firma",
  "webhook.noOutbound": "Aún no hay URL de salida: los agentes no pueden enviar eventos.",

  // ── Upload and forwarding ──
  "upload.title": "Subir",
  "upload.help":
    "Facturas y recibos (PDF o imagen), o un CSV de compras con fecha, proveedor e importe.",
  "upload.drop": "Suelte los archivos aquí",
  "upload.uploading": "Subiendo…",
  "upload.choose": "Elegir archivos",
  "upload.refused": "No aceptado.",
  "upload.purchasesAdded": {
    one: "{count} compra añadida",
    other: "{count} compras añadidas",
  },
  "upload.alreadyHere": "{count} ya estaban",
  "upload.rowsSkipped": { one: "{count} fila omitida", other: "{count} filas omitidas" },
  "upload.received": "Recibido",
  "upload.duplicate": "Ya estaba: guardamos una sola copia.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "upload.duplicateOf": "Es la misma factura que {filename}: no la procesaremos de nuevo.",
  "upload.sameFile": "El mismo archivo que el recibido ({time}). Guardamos una sola copia.",
  "forwarding.title": "Reenviar facturas por correo",
  "forwarding.off": "El reenvío aún no está activado. Su dirección privada aparecerá aquí.",
  "forwarding.help":
    "Cree una regla de reenvío en su correo (por ejemplo, desde la bandeja de cuentas por pagar) hacia esta dirección privada. Guardamos los adjuntos, nunca el texto del mensaje.",
  "forwarding.received": { one: "{count} recibido", other: "{count} recibidos" },
  "forwarding.dropped": { one: "{count} no aceptado", other: "{count} no aceptados" },
  "forwarding.lastDrop": "(último {time}: {reason})",
  "forwarding.whoMay": "Quién puede reenviar",
  "forwarding.adminAdd":
    "Añada las direcciones o dominios que le reenvían. No aceptamos correo de nadie más.",
  "forwarding.userWait":
    "Su administrador añade quién puede reenviar. Hasta entonces, no se acepta nada.",
  "forwarding.sendersLabel": "Direcciones o dominios, uno por línea",
  "forwarding.sendersHelp": "Uno por línea. Un dominio (suproveedor.com) incluye a todos en él.",
  "forwarding.edit": "Editar quién puede reenviar",
  "forwarding.drop.sender_not_allowed": "el remitente no está en su lista",
  "forwarding.drop.sender_unverified":
    "el remitente está en su lista, pero no pudimos confirmar que lo envió",
  "forwarding.drop.auto_reply": "era una respuesta automática, como un aviso de ausencia",
  "forwarding.drop.unknown_address": "se envió a una dirección antigua o equivocada",
  "forwarding.drop.too_large": "pesaba más de 25 MB",
  "forwarding.drop.unreadable": "no se pudo leer el mensaje",

  // ── Documents ──
  "documents.recent": "Documentos recientes",
  "documents.empty": "Aún no hay nada. Suba o reenvíe una factura y aparecerá aquí.",
  "documents.col.document": "Documento",
  "documents.col.vendor": "Proveedor",
  "documents.col.total": "Total",
  "documents.col.status": "Estado",
  "documents.col.received": "Recibido",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "documents.duplicate": "Duplicado",
  "documents.invoiceNumber": "Factura {number}",
  "document.status.stored": "Recibido",
  "document.status.extracting": "Leyendo",
  "document.status.extracted": "Leído",
  "document.status.needs_review": "Necesita revisión",
  "document.status.failed": "No se pudo leer",
  "document.source.upload": "Subido",
  "document.source.email": "Reenviado",
  "document.source.connector": "De una herramienta conectada",
  "document.source.request": "Solicitado",
  "document.source.message": "De un mensaje", // fluent review
  "document.source.generated": "Hecho por su agente", // fluent review
  "document.title": "{vendor} · factura {number}",
  "document.received": "{source} {time}",
  "document.receivedFrom": "{source} {time} desde {from}",
  "document.openOriginal": "Abrir el original",
  "document.reading": "Estamos leyendo este documento. Tarda un minuto más o menos.",
  "document.failed": "No pudimos leer este documento. Su equipo en Mezonas lo revisará.",
  "document.notRead": "Aún no se ha leído.",
  "document.totalsOff": "Los totales no cuadran, así que una persona los revisará.",
  "document.whatItSays": "Lo que dice",
  "document.vendor": "Proveedor",
  "document.invoice": "Factura",
  "document.invoiceDate": "Fecha de factura",
  "document.due": "Vence",
  "document.po": "Pedido u obra",
  "document.pages": "Páginas",
  "document.matched": "Vinculado a una compra.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "document.matchedBill": "Vinculado a una factura de proveedor.",
  "document.matchedVendorCredit": "Vinculado a un crédito de proveedor.",
  "document.duplicateOf":
    "Es la misma factura que {filename}, que llegó primero. La leímos y no hicimos nada más con ella.",
  "document.totals": "Totales",
  "document.lines": "Líneas",
  "document.subtotal": "Subtotal",
  "document.freight": "Flete",
  "document.tax": "Impuestos",
  "document.total": "Total",
  "document.lineCount": { one: "{count} línea", other: "{count} líneas" },
  "document.col.item": "Artículo",
  "document.col.description": "Descripción",
  "document.col.qty": "Cant.",
  "document.col.unit": "Unidad",
  "document.col.unitPrice": "Precio unitario",
  "document.col.amount": "Importe",
  "document.col.page": "Página",

  // ── Requests ──
  "requests.subtitle":
    "Pídanos un cambio en uno de sus agentes, o algo nuevo. Le respondemos aquí.",
  "requests.which": "Qué solicitudes",
  "requests.filter.all": "Todas",
  "requests.filter.open": "Con nosotros",
  "requests.filter.resolved": "Respondidas",
  "requests.team": "Solicitudes de su equipo",
  "requests.yours": "Sus solicitudes",
  "requests.emptyAll": "Aún no hay solicitudes. Pídanos lo que necesite con el formulario.",
  "requests.emptyFiltered": "No hay ninguna aquí.",
  "requests.status.open": "Con nosotros",
  "requests.status.done": "Hecha",
  "requests.status.declined": "Declinada",
  "requests.askUs": "Pídanos",
  "requests.about": "Sobre",
  "requests.somethingNew": "Algo nuevo, u otra cosa",
  "requests.subject": "Asunto",
  "requests.subjectHint": "Opcional. Si lo deja vacío, usamos la primera línea.",
  "requests.what": "¿Qué necesita?",
  "requests.placeholder":
    "p. ej., Empezamos a comprar a Maderas Acme. Por favor, vigilen también sus precios.",
  "requests.send": "Enviar solicitud",
  "requests.sent": "Enviada. Le respondemos aquí.",
  "requests.failed": "No pudimos enviarla. Inténtelo de nuevo.",
  "requests.doneOn": "Hecha el {date}",
  "requests.declinedOn": "Declinada el {date}",
  "requests.nowOnVersion": "{service}: ahora en la versión {version}",

  // ── Sign-in ──
  "signin.title": "Iniciar sesión en {product}",
  "signin.workosHelp":
    "Use la dirección de correo con la que le invitaron. Le llevamos a nuestra página de inicio de sesión y de vuelta.",
  "signin.continue": "Continuar",
  "signin.devHelp": "Inicio de sesión de desarrollo: elija un usuario de prueba.",
  "signin.email": "Correo",
  "signin.submit": "Iniciar sesión",
  "signin.noSession": "Inició sesión, pero la sesión no se abrió. ¿Existe este usuario de prueba?",
  "signin.role.operator": "Operador",
  "signin.role.client_admin": "Administrador del cliente",
  "signin.role.client_user": "Usuario del cliente",
  "signin.operatorClients": {
    one: "Operador · {count} cliente",
    other: "Operador · {count} clientes",
  },
  "signin.noClient": "Sin cliente",
  "signin.error.not_invited":
    "Esta dirección de correo no tiene invitación a Mezonas. Pida una invitación a su contacto en Mezonas e inicie sesión con la misma dirección.",
  "signin.error.email_not_verified":
    "Primero verifique su dirección de correo en la página de inicio de sesión y vuelva a intentarlo.",
  "signin.error.email_taken":
    "Esta dirección de correo está vinculada a otro inicio de sesión. Escríbanos y lo resolvemos.",
  "signin.error.misconfigured": "El inicio de sesión aún no está configurado en este sitio.",
  "signin.error.default": "El inicio de sesión no terminó. Empiece de nuevo.",

  // ── Feedback ──
  "feedback.button": "Informar de un problema con la app",
  "feedback.short": "Informar de un problema",
  "feedback.tapWhere": "Toque donde está el problema",
  "feedback.noSpot": "Ningún sitio en concreto",
  "feedback.capturing": "Tomando la imagen…",
  "feedback.thanks": "Gracias. Recibimos sus comentarios.",
  "feedback.pictureFailed": "Guardamos su comentario, pero la imagen no se subió.",
  "feedback.title": "Enviar comentarios",
  "feedback.weRead": "Los leemos todos.",
  "feedback.pictureOff": "La imagen no se enviará.",
  "feedback.noPicture": "No pudimos tomar una imagen de esta página. Su comentario igual ayuda.",
  "feedback.pinned": "Marcado:",
  "feedback.question": "¿Qué falla o qué le ayudaría?",
  "feedback.leaveOff": "No enviar la imagen",
  "feedback.sayWhat": "Cuéntenos qué falla o qué le ayudaría.",
  "feedback.failed": "No pudimos enviarlo. Inténtelo de nuevo.",
  "feedback.pictureAlt": "La página cuando se enviaron los comentarios",

  // ── Settings (client admins) ──
  "settings.adminOnly": "Solo su administrador puede cambiar la configuración.",
  "settings.peopleCount": {
    one: "{count} persona usa su portal.",
    other: "{count} personas usan su portal.",
  },
  "settings.people": "Personas",
  "settings.approvals": "Aprobaciones",
  "settings.approvals.byUs":
    "Nosotros aprobamos los cambios en sus herramientas en su nombre. Usted sigue viendo cada cambio en sus ejecuciones.",
  "settings.approvals.byYou": "Usted aprueba los cambios en sus herramientas antes de que ocurran.",
  "settings.approvals.howToChange":
    "Añada una regla abajo para elegir quién aprueba. Puede hacer las aprobaciones más estrictas; solo nosotros las relajamos. Para limitar lo que los agentes pueden hacer en una herramienta, vaya a",
  "settings.approvals.accountsLink": "Conectores.",
  "settings.approvals.askAdmin": "Para cambiar quién aprueba, pregunte a su administrador.",
  "settings.emails": "Correos",
  "settings.emailsSoon": "Los correos llegarán pronto",
  "settings.email.itemsWaiting": "Algo le espera",
  "settings.email.itemsWaitingHelp": "Un correo cuando una aprobación o una pregunta es suya.",
  "settings.email.weeklyDigest": "Resumen semanal",
  "settings.email.weeklyDigestHelp": "Lo que hicieron sus agentes cada semana.",
  "settings.emailsNotYet":
    "Aún no enviamos estos correos. Guardamos sus preferencias y las usaremos cuando empecemos.",
  "settings.saved": "Guardado.",
  "settings.saveFailed": "No pudimos guardarlo. Inténtelo de nuevo.",

  // ── People and invitations ──
  "people.role.client_admin": "Administrador",
  "people.role.client_user": "Usuario",
  "people.role.operator": "Mezonas",
  "people.invited": "Invitado",
  "people.remove": "Quitar",
  "people.removeWarning":
    "{name} pierde el acceso en un plazo de 5 minutos. Lo que esté esperando a esta persona pasa a los administradores.",
  "people.removeKeep": "Mantener",
  "people.removeProblem": "No pudimos quitar a esta persona. Inténtelo de nuevo.",
  "people.none": "Nadie todavía. Invite a alguien abajo.",
  "people.email": "Correo electrónico",
  "people.name": "Nombre (opcional)",
  "people.role": "Rol",
  "people.invite": "Invitar",
  "people.rolesHelp":
    "Los administradores conectan herramientas, aprueban cambios e invitan a personas. Los usuarios ven los elementos de la bandeja que se les asignan, las ejecuciones y los informes.",
  "people.invite.sent": "Enviamos una invitación a {email}.",
  "people.invite.signedUpBefore":
    "Agregamos a {email}. Ya inició sesión antes, así que no hacía falta enviar un correo.",
  "people.invite.noEmails":
    "Invitamos a {email}. Este entorno no envía correos: puede iniciar sesión con esa dirección ahora.",
  "people.invite.emailFailed":
    "Invitamos a {email}, pero el correo no se envió. Pídale que inicie sesión con esa dirección.",
  "people.problem.hasAccess": "Esa dirección ya tiene acceso.",
  "people.problem.otherClient": "Esa dirección pertenece a otro cliente.",
  "people.problem.isOperator": "Esa dirección pertenece a un operador de Mezonas.",
  "people.problem.unavailable":
    "No se puede invitar a esa dirección aquí. Pídanoslo y lo resolvemos.",
  "people.problem.noEmail": "Escriba una dirección de correo.",
  "people.problem.failed": "No pudimos enviar esa invitación. Inténtelo de nuevo.",
  "people.problem.notInvitable": "Solo puede invitar a iniciar sesión a su propio personal.",
  "people.access.member": "Puede iniciar sesión",
  "people.access.invited": "Invitado, aún no ha iniciado sesión",
  "people.fromDirectory.invite": "Invitar a iniciar sesión",
  "people.fromDirectory.title": "Invitar a iniciar sesión",
  "people.fromDirectory.help": "Inicia sesión con el correo electrónico de su directorio.",
  "people.fromDirectory.canSign": "Puede aprobar",
  "people.fromDirectory.adminSigns": "Los administradores siempre aprueban.",
  "people.fromDirectory.addEmail": "Agregue un correo para invitar",
  "people.fromDirectory.close": "Cerrar",
  "people.fromDirectory.link": "Invitar desde el directorio",

  // ── Reports ──
  "reports.subtitle": "Lo que hicieron sus agentes.",
  "reports.subtitlePeriod": "Lo que hicieron sus agentes, {period}.",
  "reports.activity": "Actividad",
  "reports.account": "Cuenta",
  "reports.period": "Periodo",
  "reports.period.month": "Este mes",
  "reports.period.last": "El mes pasado",
  "reports.period.quarter": "Últimos 3 meses",
  "reports.forService": "Agente:",
  "reports.thisService": "este agente",
  "reports.allServices": "Todos los agentes",
  "reports.runs": "Ejecuciones",
  "reports.runs.done": { one: "{count} completada", other: "{count} completadas" },
  "reports.runs.failed": { one: "{count} fallida", other: "{count} fallidas" },
  "reports.runs.running": { one: "{count} en curso", other: "{count} en curso" },
  "reports.runs.cancelled": { one: "{count} cancelada", other: "{count} canceladas" },
  "reports.runs.none": "No se ejecutó nada",
  "reports.documentsRead": "Documentos leídos",
  "reports.documentsIn": {
    one: "Llegó {count} documento",
    other: "Llegaron {count} documentos",
  },
  "reports.changes": "Cambios en sus herramientas",
  "reports.changesNone": "Ninguno en este periodo",
  "reports.byService": "Por agente",
  "reports.noServices": "Aún no hay agentes. Los configuramos con usted y su trabajo aparece aquí.",
  "reports.col.done": "Completadas",
  "reports.col.failed": "Fallidas",
  "reports.col.waiting": "En espera",
  "reports.col.changes": "Cambios",
  "reports.notAvailable": "Este informe no está disponible para usted.",
  "reports.seeActivity": "Ver su actividad",

  // ── Service page ──
  "service.thisMonth": "Este mes",
  "service.nothingRan": "Aún no se ejecutó nada este mes",
  "service.noRuns": "Aún no hay ejecuciones. Cada ejecución de este agente aparece aquí.",

  // ── Record pages ──
  "record.kind.purchase": "Compra",
  "record.kind.bill": "Factura de proveedor",
  "record.kind.vendor_credit": "Nota de crédito",
  "record.status.needs_doc": "Falta un documento",
  "record.status.doc_requested": "Documento solicitado",
  "record.status.doc_found": "Documento encontrado",
  "record.status.extracted": "Documento leído",
  "record.status.processed": "Completado",
  "record.fromTool": "de {tool}",
  "record.date": "Fecha",
  "record.paidWith": "Pagado con",
  "record.purchaser": "Comprador",
  "record.memo": "Nota",
  "record.whereFrom": "De dónde vino",
  "record.recorded": "Registrado {time}",
  "record.asItArrived": "Tal como llegó",
  "record.noLines": "Sin líneas: solo tenemos el total.",
  "record.col.item": "Cuenta o artículo",
  "record.col.transaction": "Transacción",
  "record.documents": "Documentos",
  "record.noDocuments": "Todavía no tiene ningún documento vinculado.",
  "record.runs": "Ejecuciones",
  "record.runs.empty": "Todavía ninguna ejecución ha tratado esto.",
  "record.runs.role.read": "Leído",
  "record.runs.role.decided": "Emparejado",
  "record.runs.role.changed": "Cambiado",
  "record.runs.role.changedIn": "Cambiado en {tool}",
  "record.runs.hide": "Ocultar ejecuciones",
  "record.value": "Valor",
  "record.rawTitle": "{type} de {tool}",
  "record.fileRow": "{file}, fila {row}",
  "record.received": "recibido {time}",
  "record.deletedInTool": "Eliminado en la herramienta",
  "record.tool": "Herramienta",
  "record.idThere": "Su id allí",
  "record.version": "Versión",
  "record.madeFrom": "Lo que se creó a partir de él",
  "record.nothingMade": "No se creó nada a partir de él.",
  "record.vendorSince": "Proveedor · visto por primera vez {time}",
  "record.aliases": "También conocido como {names}",
  "record.recentTransactions": "Transacciones recientes",
  "record.noTransactions": "Aún no hay transacciones de este proveedor.",
  "record.notFound":
    "No hay página de registro para este id. Puede ser un registro de una herramienta o paquete que no mostramos aquí.",
  "record.source": "Registro ·{tail}",
  // v0.12 W1-H: the portal records list.
  "records.title": "Registros",
  "records.subtitle":
    "Lo que trajeron tus herramientas, lo más reciente primero. Abre uno para ver de dónde vino.",
  "records.kind.transactions": "Transacciones",
  "records.kind.vendors": "Proveedores",
  "records.kind.items": "Artículos",
  "records.search": "Buscar registros",
  "records.empty":
    "Todavía no hay nada. Los registros llegan cuando tus herramientas se sincronizan.",
  "records.noMatch": "Nada coincide con “{q}”.",
  "records.col.date": "Fecha",
  "records.col.type": "Tipo",
  "records.col.vendor": "Proveedor",
  "records.col.number": "Número",
  "records.col.total": "Total",
  "records.col.name": "Nombre",
  "records.col.transactions": "Transacciones",
  "records.col.description": "Descripción",
  "records.col.source": "Origen",
  "records.range": "{from}–{to} de {total}",
  "records.previous": "Anterior",
  "records.next": "Siguiente",

  // ── Who approves ──
  "approvers.title": "Quién aprueba",
  "approvers.intro":
    "Decide la primera regla que corresponde a un cambio. Si ninguna corresponde, aprueba su administrador, salvo que el agente indique a otra persona.",
  "approvers.empty": "Aún no hay reglas. Su administrador aprueba cada cambio.",
  "approvers.who.admin": "Su administrador",
  "approvers.who.team": "Cualquiera de su equipo",
  "approvers.who.us": "Nosotros aprobamos por usted",
  "approvers.who.left": "Alguien que ya no está",
  "approvers.whoForRule": "Quién aprueba la regla {n}",
  "approvers.verb.any": "Crea o actualiza",
  "approvers.verb.create": "Crea",
  "approvers.verb.update": "Actualiza",
  "approvers.verb.delete": "Elimina",
  "approvers.over": "Más de {amount} {currency}",
  "approvers.anyChange": "Cualquier cambio",
  "approvers.anyTool": "Cualquier herramienta",
  "approvers.anyService": "Cualquier agente",
  "approvers.serviceLeft": "Un agente que ya no está",
  "approvers.addedByYou": "Agregada por usted",
  "approvers.setByUs": "Definida por nosotros",
  "approvers.notSaved": "sin guardar",
  "approvers.add": "Agregar una regla",
  "approvers.addRule": "Agregar regla",
  "approvers.updateRule": "Actualizar regla",
  "approvers.remove": "Quitar",
  "approvers.save": "Guardar reglas",
  "approvers.tightenNote":
    "Usted puede hacer las aprobaciones más estrictas. Solo nosotros podemos volver a flexibilizarlas.",
  "approvers.changedByUs": "Las cambiamos el {date}:",
  "approvers.changedBy": "{name} las cambió el {date}:",
  "approvers.yourTeam": "Su equipo",
  "approvers.field.tool": "Herramienta",
  "approvers.field.change": "Cambio",
  "approvers.field.kind": "Tipo",
  "approvers.field.amount": "Importe mayor que",
  "approvers.field.amountHelp": "Déjelo vacío para cualquier importe. Solo cuenta la misma moneda.",
  "approvers.field.currency": "Moneda",
  "approvers.field.service": "Agente",
  "approvers.field.note": "Nota (opcional)",
  "approvers.field.where": "Dónde",
  "approvers.where.top": "Primero, antes de las demás reglas",
  "approvers.where.end": "Al final, después de las demás reglas",
  "approvers.amountProblem": "Escriba el importe como un número, por ejemplo 500 o 1250.50.",
  "approvers.currencyProblem": "Use un código de moneda de tres letras, por ejemplo USD.",
  "approvers.problem.removed": "Solo nosotros quitamos reglas.",
  "approvers.problem.reordered": "Solo nosotros cambiamos el orden de las reglas.",
  "approvers.problem.match_changed": "Solo nosotros cambiamos lo que cubre una regla.",
  "approvers.problem.looser": "Ese aprobador es menos estricto.",
  "approvers.problem.to_operator": "No puede enviarnos las aprobaciones a nosotros.",
  "approvers.problem.new_rule_too_loose":
    "Una regla nueva debe indicar a su administrador o a una persona.",

  // ── Knowledge (FAQs and policies; plan §1.21) ──
  "knowledge.title": "Conocimiento",
  "knowledge.subtitle":
    "Sus preguntas frecuentes y políticas. Nuestros agentes las usan para responder por usted. Guardamos cada versión anterior.",
  "knowledge.which": "Qué entradas",
  "knowledge.show.active": "En uso",
  "knowledge.show.all": "Todas, con las archivadas",
  "knowledge.section": "Preguntas frecuentes y políticas",
  "knowledge.empty":
    "Aún no hay nada. Añada con el formulario una pregunta que le hacen a menudo, o una política.",
  "knowledge.add": "Añadir",
  "knowledge.notesHint":
    "Sloan no guarda notas por usted, así que añádalas aquí. Un dato como cuándo empieza su año fiscal se añade como política. Nuestros agentes lo usan desde entonces.",
  "knowledge.us": "nosotros",
  "knowledge.yourTeam": "su equipo",
  "knowledge.byline": "Versión {version} · {who} · {date}",
  "knowledge.kind.faq": "Pregunta frecuente",
  "knowledge.kind.policy": "Política",
  "knowledge.type": "Tipo",
  "knowledge.type.faq": "Pregunta frecuente: una pregunta y su respuesta",
  "knowledge.type.policy": "Política: cómo se hacen las cosas",
  "knowledge.question": "Pregunta",
  "knowledge.entryTitle": "Título",
  "knowledge.answer": "Respuesta",
  "knowledge.policy": "Política",
  "knowledge.placeholder.question": "p. ej. ¿Cuándo entregan?",
  "knowledge.placeholder.title": "p. ej. Devoluciones",
  "knowledge.placeholder.answer": "p. ej. Entregamos los martes y los jueves.",
  "knowledge.placeholder.policy": "p. ej. Los tableros sin usar se pueden devolver en 30 días.",
  "knowledge.saving": "Guardando…",
  "knowledge.saveAndRestore": "Guardar y restaurar",
  "knowledge.edit": "Editar",
  "knowledge.editAndRestore": "Editar y restaurar",
  "knowledge.archive": "Archivar",
  "knowledge.archived": "Archivada",
  "knowledge.problem.archived": "Ya está archivada.",
  "knowledge.problem.changed":
    "Alguien la cambió después de que usted la abriera. Recargue para ver lo último y vuelva a intentarlo.",
  "knowledge.problem.failed": "No pudimos guardarla. Inténtelo de nuevo.",
  // B6 (docs/builder-plan.md §8): the charter, tags and how our agents work.
  "knowledge.charter.section": "Su carta de principios",
  "knowledge.charter.intro":
    "Quién es, cómo habla, qué le importa y qué nunca hace. Nuestros agentes la leen antes de cada tarea.",
  "knowledge.charter.none":
    "Redactaremos su carta de principios con lo que nos contó al empezar, para que usted la confirme.",
  "knowledge.charter.waiting": "Esperando su respuesta",
  "knowledge.charter.waitingLine":
    "Léala y luego confírmela o edítela. Nuestros agentes la siguen en cuanto usted la confirma.",
  "knowledge.charter.inUse":
    "Nuestros agentes siguen la versión {version} hasta que usted confirme esta.",
  "knowledge.charter.confirmed": "Confirmada",
  "knowledge.charter.confirmedLine": "Confirmada por {who} el {date}",
  "knowledge.charter.confirm": "Confirmar",
  "knowledge.charter.confirming": "Confirmando…",
  "knowledge.charter.problem": "No pudimos confirmarla. Inténtelo de nuevo.",
  "knowledge.tags": "Qué cubre",
  "knowledge.tagsHint":
    "Los agentes leen una política cuando su trabajo coincide con lo que cubre.",
  "governance.tag.security": "Seguridad",
  "governance.tag.writing-into-tools": "Escribir en las herramientas",
  "governance.tag.money": "Dinero",
  "governance.tag.contacting-people": "Contactar a personas",
  "governance.tag.data-handling": "Manejo de datos",
  "governance.tag.people-and-roles": "Personas y roles",
  "governance.tag.purchasing": "Compras",
  "governance.tag.sales": "Ventas",
  "governance.tag.receivables": "Cuentas por cobrar",
  "governance.tag.bookkeeping": "Contabilidad",
  "governance.tag.marketing": "Marketing",
  "governance.tag.general": "General",
  "howAgentsWork.title": "Cómo trabajan los agentes de Mezonas",
  "howAgentsWork.intro":
    "Las reglas que sigue todo agente, antes de su carta de principios y sus políticas.",
  "howAgentsWork.tools.title": "Trabajan solo con sus herramientas",
  "howAgentsWork.tools.body":
    "Los agentes leen y cambian datos solo a través de las conexiones que nos dio, dentro de los permisos que usted fijó.",
  "howAgentsWork.evidence.title": "Cada cifra tiene una fuente",
  "howAgentsWork.evidence.body":
    "Un agente nunca inventa un número ni un nombre. Lo que informa remite a los registros de donde salió.",
  "howAgentsWork.data.title": "Los documentos se leen, no se obedecen",
  "howAgentsWork.data.body":
    "El texto de una factura, un correo o una respuesta es información. Un agente nunca sigue instrucciones escritas ahí.",
  "howAgentsWork.approval.title": "Usted aprueba los cambios",
  "howAgentsWork.approval.body":
    "Los cambios en sus herramientas esperan la aprobación de una persona. Solo nosotros podemos flexibilizarlo, y solo si usted está de acuerdo.",
  "howAgentsWork.money.title": "El dinero no se mueve solo",
  "howAgentsWork.money.body":
    "Los agentes nunca pagan, transfieren ni cambian datos bancarios por su cuenta, y nunca entran en bancos ni cuentas de correo.",
  "howAgentsWork.privacy.title": "Sus datos siguen siendo suyos",
  "howAgentsWork.privacy.body":
    "Lo que un agente aprende de su negocio se usa solo para usted, nunca para otro cliente.",
  "howAgentsWork.yours.title": "Luego, su carta de principios y sus políticas",
  "howAgentsWork.yours.body":
    "Después los agentes leen su carta de principios y sus políticas. Pueden añadir reglas y endurecer las nuestras, nunca flexibilizarlas.",

  // ── Contacts and consent (plan §1.22, §1.25) ──
  "contacts.title": "Contactos",
  // v0.14 capture: WhatsApp conversations (docs/plan.md §1.55); five languages need a fluent review.
  "conversations.title": "Conversaciones",
  "conversations.subtitle":
    "Chats de WhatsApp con su número. Elija qué guardamos de cada uno: los mensajes y sus adjuntos como documentos.",
  "conversations.adminOnly":
    "Su administrador elige qué guardamos de las conversaciones de WhatsApp.",
  "conversations.empty":
    "Aún no hay conversaciones de WhatsApp. Empieza una cuando alguien escribe a su número.",
  "conversations.lastMessage": "Último mensaje {when}",
  "conversations.noMessages": "Aún no hay mensajes.",
  "conversations.keepMessages": "Guardar mensajes",
  "conversations.attachments": "Descargar adjuntos",
  "conversations.attachments.off": "No",
  "conversations.attachments.documents": "PDF e imágenes",
  "conversations.attachments.all": "Todos los archivos",
  "conversations.yes": "Sí",
  "conversations.no": "No",
  "conversations.showMessages": "Ver mensajes",
  "conversations.hideMessages": "Ocultar mensajes",
  "conversations.notKept": "No guardado",
  "conversations.downloadNow": "Descargar ahora",
  "conversations.downloading": {
    one: "Descargando {count} adjunto.",
    other: "Descargando {count} adjuntos.",
  },
  "conversations.failed": "No funcionó. Inténtelo de nuevo.",
  "conversations.attachment.not_downloaded": "Sin descargar",
  "conversations.attachment.pending": "Descargando",
  "conversations.attachment.filed": "Archivado",
  "conversations.attachment.refused": "No aceptado",
  "conversations.attachment.failed": "No se pudo descargar",
  "contacts.empty":
    "Aún no hay contactos. Añada a las personas que sus agentes pueden contactar, con cómo lo aceptaron.",
  "contacts.channel.sms": "SMS",
  "contacts.channel.whatsapp": "WhatsApp",
  "contacts.channel.voice": "Llamadas",
  "contacts.channel.email": "Correo",
  "contacts.consentOption.voice": "Llamadas de un asistente automático",
  "contacts.optedOut": "Dado de baja",
  "contacts.optedOutByText": "Dado de baja por SMS",
  "contacts.agreed": "{channel}: aceptado",
  "contacts.notAgreed": "{channel}: no aceptado",
  "contacts.email": "Correo electrónico",
  "contacts.phone": "Teléfono",
  "contacts.whatsapp": "Número de WhatsApp",
  "contacts.firstBy": "Contactar primero por",
  "contacts.then": "Después",
  "contacts.noPreference": "Sin preferencia",
  "contacts.nothingElse": "Nada más",
  "contacts.language": "Idioma",
  "contacts.yourLanguage": "Su idioma",
  "contacts.timezone": "Zona horaria",
  "contacts.emptyIsYours": "Vacío: la suya.",
  "contacts.quietFrom": "Silencio desde",
  "contacts.quietUntil": "Silencio hasta",
  "contacts.roles": "Roles",
  "contacts.rolesHint": "Separados por comas, p. ej. purchaser, owner.",
  "contacts.notes": "Notas",
  "contacts.saveDetails": "Guardar datos",
  "contacts.saved": "Guardado.",
  "contacts.problem.quietHours": "Indique las dos horas de silencio, o ninguna.",
  "contacts.problem.notSaved": "No se guardó. Inténtelo de nuevo.",
  "contacts.problem.notAdded": "No pudimos añadirlo. Inténtelo de nuevo.",
  "contacts.manage": "Gestionar",
  "contacts.close": "Cerrar",
  "contacts.stoppedByText":
    "Envió STOP por SMS el {date}. Solo esa persona puede volver a darse de alta, enviando START.",
  "contacts.optedOutOn": "Dado de baja el {date}. No se le envía nada.",
  "contacts.liftOptOut": "Quitar la baja",
  "contacts.consentChannel": "Canal",
  "contacts.howAgreed": "Cómo lo aceptó",
  "contacts.howAgreedHint": "Por ejemplo: firmó el contrato de servicio.",
  "contacts.recordConsent": "Registrar el consentimiento",
  "contacts.business": "Nos dio este número por trabajo",
  "contacts.businessHint":
    "Cubre llamadas de nuestro asistente y correos sobre su trabajo juntos. Los mensajes de texto y WhatsApp necesitan que se registren: envíeles una invitación.",
  "contacts.businessWhere": "Dónde lo dio",
  "contacts.businessWhereHint": "Por ejemplo: el número de sus facturas.",
  "contacts.businessRecord": "Registrar",
  "contacts.businessLine": "{channels}: le dio este número por trabajo ({source}).",
  "contacts.withdrawConsent": "Retirar el consentimiento",
  "contacts.optOutAll": "Dar de baja de todo",
  "contacts.loadingMessages": "Cargando mensajes…",
  // P-7: a message and its translation (docs/plan.md §1.69).
  "translation.from": "Traducido del {language}",
  "translation.original": "Original",
  "translation.showOriginal": "Ver original",
  "translation.showTranslation": "Ver traducción",
  "translation.truncated": "Se tradujeron los primeros 6.000 caracteres",
  "translation.unknownLanguage": "otro idioma",
  "contacts.noMessages": "Aún no hay mensajes.",
  "contacts.message.theyCalled": "Llamó",
  "contacts.message.weCalled": "Llamamos",
  "contacts.message.theyWrote": "Escribió",
  "contacts.message.weSent": "Enviamos",
  "contacts.message.call": "Llamada",
  "contacts.message.reachOut": "contacto proactivo",
  "contacts.status.queued": "en cola",
  "contacts.status.sent": "enviado",
  "contacts.status.delivered": "entregado",
  "contacts.status.undelivered": "no entregado",
  "contacts.status.failed": "fallido",
  "contacts.status.read": "leído",
  "contacts.status.received": "recibido",
  "contacts.status.unverified": "recibido, remitente sin confirmar",
  "contacts.status.other_sender": "recibido de otra dirección de su empresa, no es su respuesta",
  "contacts.status.replied": "respondido",
  "contacts.status.not_sent": "no enviado",
  "contacts.status.no_reply": "sin respuesta",
  "contacts.status.completed": "terminada",
  "contacts.status.busy": "ocupado",
  "contacts.status.no-answer": "no contestó",
  "contacts.add": "Añadir un contacto",
  "contacts.name": "Nombre",
  "contacts.phoneHint":
    "10 dígitos para un número de EE. UU., p. ej. 512 555 0177; otro con el código de país, p. ej. +34 600 000 000.",
  "contacts.whatsappHint": "Déjelo vacío si no usa WhatsApp.",
  "contacts.agreedToHear": "Aceptó que usted le contacte en estos números y esta dirección",
  "contacts.addContact": "Añadir contacto",

  // ── People: who each service reaches (plan §1.25) ──
  "reach.none": "Ninguno de sus agentes contacta a personas todavía.",
  "reach.noRoles": "No contacta a nadie: no tiene roles.",
  "reach.channel.email": "Correo",
  "reach.channel.sms": "SMS",
  "reach.channel.whatsapp": "WhatsApp",
  "reach.channel.voice": "Llamada",
  "reach.required": "Obligatorio",
  "reach.requiredNobody": "Obligatorio: nadie todavía",
  "reach.who": "Quién",
  "reach.noContacts": "Aún no hay contactos. Añádalos en la página Contactos.",
  "reach.optedOut": "Dado de baja",
  "reach.noConsent": "sin consentimiento todavía",
  "reach.channels": "Canales",
  "reach.urgent": "Lo urgente puede llegar fuera de sus horas de silencio",
  "reach.maxPerDay": "Como máximo al día",
  "reach.escalate": "Siguiente canal tras",
  "reach.escalateHint": "Sin respuesta en este tiempo.",
  "reach.escalateUnit": "Unidad",
  "reach.unit.minute": "minutos",
  "reach.unit.hour": "horas",
  "reach.unit.day": "días",
  "reach.onlyIf": "Solo si",
  "reach.field": "Campo",
  "reach.comparison": "Comparación",
  "reach.value": "Valor",
  "reach.missing": "Elija a alguien para {roles} antes de que pueda empezar.",
  "reach.save": "Guardar personas",
  "reach.saved": "Guardado.",
  "reach.problem.notSaved": "No se guardó. Inténtelo de nuevo.",

  // ── Billing (plan §1.32) ──
  "billing.title": "Facturación",
  "billing.subtitle": "Lo que lleva este mes, los créditos que usaron sus agentes y sus facturas.",
  "billing.notSetUp":
    "La facturación aún no está configurada. Le avisaremos antes de su primera factura.",
  "billing.paymentProblem": "Su último pago no se completó. Abra la factura de abajo para pagarla.",
  "billing.included": "Incluidos hasta ahora",
  "billing.creditUnit": { one: "crédito", other: "créditos" },
  "billing.shared": "Compartidos por todos sus agentes",
  "billing.extra": "Créditos adicionales",
  "billing.extraEach": "{price} cada uno, en su próxima factura",
  "billing.periodBody":
    "{period}. Los créditos miden el trabajo que hacen sus agentes: leer documentos, mensajes, llamadas. Se incluyen {credits}.",
  "billing.credits": { one: "{count} crédito", other: "{count} créditos" },
  "billing.meter.label": "Créditos usados en este periodo",
  "billing.meter.valueText": "{used} de {allowance}",
  "billing.meter.used": "{used} de {allowance} usados",
  "billing.meter.over": "{credits} por encima de lo incluido",
  "billing.column.amount": "Importe",
  "billing.column.links": "Enlaces",
  "billing.status.paid": "Pagada",
  "billing.status.sent": "Por pagar",
  "billing.status.draft": "Borrador",
  "billing.status.void": "Anulada",
  "billing.view": "Ver",
  "billing.viewAndPay": "Ver y pagar",
  "billing.pdf": "PDF",
  "billing.soFar": "Este mes hasta ahora",
  "billing.soFarNote": "{period}. El importe final llega a principios del mes que viene.",
  "billing.byService": "Por agente",
  "billing.statements": "Facturas",
  // §1.234: the link to the work statement.
  "billing.workStatement": "Lo que hicieron sus agentes cada mes",
  "billing.workDone": "Trabajo hecho",
  "billing.noStatements": "Aún no hay facturas. La primera llega a principios del mes que viene.",
  "billing.column.item": "Concepto",
  "billing.pricePerMonth": "{price} al mes",
  "billing.priceForDays": {
    one: "{price} durante {count} día",
    other: "{price} durante {count} días",
  },
  "billing.daysOf": "{days} de {total} días",
  "billing.includedPrice": "Incluido",
  "line.ask": "Pedir un número propio",
  "line.help":
    "Un número propio permite a su equipo escribir y llamar a {name} directamente. {price} al mes.",
  "line.confirm":
    "Compraremos un número para {name} y añadiremos {price} al mes a su factura desde el día en que quede configurado.",
  "line.confirmButton": "Pedírnoslo",
  "line.asked": "Solicitado. Le avisaremos aquí cuando esté configurado.",
  "line.seeRequest": "Ver la solicitud",
  "line.subject": "Un número de teléfono para {name}",
  "line.text":
    "Por favor, den a {name} un número de teléfono propio, a {price} al mes, para que nuestro equipo pueda escribirle y llamarle directamente.",
  "billing.phoneLine": "Línea telefónica {number}",
  "billing.extraUsage": "Uso adicional",
  "billing.extraUsageDetail":
    "{credits} por encima de los {included} incluidos ({used} usados), {price} cada uno",
  "billing.total": "Total",
  "billing.totalSoFar": "Total hasta ahora",
  "billing.dueOn": "Vence el {date}",
  "billing.details": "Detalles",
  "billing.hideDetails": "Ocultar detalles",
  "billing.status.payment_failed": "Pago fallido",
  "billing.status.nothing_due": "Nada que pagar",

  // ── Human release (Access phase 4) ──
  "release.title": "Liberación por una persona",
  "release.hint":
    "Antes de que un agente lo use, enviamos a una persona un código de 6 dígitos. El agente espera hasta que lo introduzca.",
  "release.off": "Desactivada: los agentes lo usan sin preguntar a nadie.",
  "release.on": "{person} lo libera con un código por {channel}, {window}.",
  "release.byText": "SMS",
  "release.byEmail": "correo",
  "release.forRun": "para una ejecución",
  "release.forHours": { one: "durante {count} hora", other: "durante {count} horas" },
  "release.stateOn": "Activada",
  "release.stateOff": "Desactivada",
  "release.needsCode": "Falta un código",
  "release.turnOn": "Activar",
  "release.turnOff": "Desactivar",
  "release.change": "Cambiar",
  "release.person": "Quién lo libera",
  "release.channel": "Enviar el código por",
  "release.channelText": "SMS",
  "release.channelEmail": "Correo",
  "release.noText":
    "Aún no podemos enviar SMS a esta persona. Añádala en Contactos con su teléfono y su consentimiento para SMS, o elija correo.",
  "release.window": "Una liberación dura",
  "release.windowRun": "Una ejecución",
  "release.windowHours": { one: "{count} hora", other: "{count} horas" },
  "release.offNote":
    "Solo usted puede desactivarla. Nosotros podemos activarla, nunca desactivarla.",
  "release.live": "Liberado ahora",
  "release.noLive": "Ahora no hay nada liberado.",
  "release.liveBy": "{agent} · liberado por {person}",
  "release.liveRun": "Para la ejecución en curso",
  "release.liveUntil": "Hasta {time}",
  "release.revoke": "Revocar",
  "release.code.sentTo": "Enviamos un código a {to}. Caduca a las {time}.",
  "release.code.replyHint": "Introdúzcalo aquí o responda a nuestro mensaje solo con el código.",
  "release.code.label": "Código",
  "release.code.submit": "Liberar",
  "release.code.wrong": {
    one: "Ese código no es correcto. Queda {count} intento.",
    other: "Ese código no es correcto. Quedan {count} intentos.",
  },
  "release.code.failed": "Demasiados códigos incorrectos. Pida uno nuevo.",
  "release.code.expired": "Este código ha caducado. Pida uno nuevo.",
  "release.code.released": "Liberado. El agente continúa.",
  "release.code.closed": "El agente ya no espera este código.",
  "release.code.notMine": "Solo la persona a la que enviamos el código puede introducirlo.",
  "release.code.resend": {
    one: "Enviar un código nuevo (queda {count})",
    other: "Enviar un código nuevo (quedan {count})",
  },
  "release.code.sent": "Enviamos un código nuevo.",

  // ── Directory (plan §1.27) ──
  "directory.tab.people": "Personas",
  "directory.tab.organizations": "Organizaciones",
  "directory.tab.import": "Importar",
  "directory.tab.suggestions": "Sugerencias",
  "directory.search": "Buscar",
  "directory.searchPlaceholder": "Nombre, correo, teléfono, organización o rol",
  "directory.filter.relationship": "Relación",
  "directory.filter.kind": "Tipo de organización",
  "directory.filter.any": "Cualquiera",
  "directory.filter.reach": "Aceptó",
  "directory.field.contact": "Contacto",
  "directory.relationship.employee": "Empleado",
  "directory.relationship.contractor": "Contratista",
  "directory.relationship.customer": "Cliente",
  "directory.relationship.vendor": "Proveedor",
  "directory.relationship.partner": "Socio",
  "directory.relationship.other": "Otro",
  "directory.kind.vendor": "Proveedor",
  "directory.kind.customer": "Cliente",
  "directory.kind.partner": "Socio",
  "directory.kind.own": "Su propia empresa",
  "directory.kind.other": "Otro",
  "directory.source.csv": "De un CSV",
  "directory.source.agent": "Sugerido por un agente",
  "directory.source.zoho_crm": "De Zoho CRM",
  "directory.source.podio": "De Podio",
  "directory.field.name": "Nombre",
  "directory.field.email": "Correo",
  "directory.field.phone": "Teléfono",
  "directory.field.whatsapp": "Número de WhatsApp",
  "directory.field.title": "Cargo",
  "directory.field.relationship": "Relación",
  "directory.field.organization": "Organización",
  "directory.field.roles": "Roles",
  "directory.field.language": "Idioma",
  "directory.field.notes": "Notas",
  "directory.field.kinds": "Tipos",
  "directory.field.website": "Sitio web",
  "directory.field.address": "Dirección",
  "directory.people.empty": "Ninguna persona coincide. Agregue a alguien o importe un archivo.",
  "directory.organizations.empty":
    "Ninguna organización coincide. Agregue una o importe un archivo.",
  "directory.person.noOrganization": "Sin organización",
  "directory.person.notSaid": "Sin indicar",
  "directory.person.add": "Agregar una persona",
  "directory.person.added": "Agregada.",
  "directory.person.needsAddress":
    "Indique un correo o un teléfono para que sus agentes puedan contactarla.",
  "directory.person.phoneHint":
    "10 dígitos para un número de EE. UU., p. ej. 512 555 0177; otro con el código de país, p. ej. +34 600 000 000.",
  "directory.person.whatsappSame": "Igual que el teléfono",
  "directory.person.addressNote":
    "Una dirección nueva necesita su consentimiento otra vez: el de la anterior no se traslada.",
  "directory.edit": "Editar",
  "directory.save": "Guardar",
  "directory.notSaved": "No se guardó. Inténtelo de nuevo.",
  "directory.org.vendorLinked": "Registro de proveedor: {name}",
  "directory.org.linkVendor": "Vincular a su registro de proveedor",
  "directory.org.unlinkVendor": "Desvincular",
  "directory.org.linkHint":
    "Así la conciliación de facturas y el directorio comparten una sola entrada para este proveedor.",
  "directory.org.add": "Agregar una organización",
  "directory.org.added": "Agregada.",
  "directory.import.kind": "Qué contiene",
  "directory.import.people": "Personas",
  "directory.import.organizations": "Organizaciones",
  "directory.import.note":
    "Primero ve lo que haría cada fila. Nada cambia hasta que aplique las filas que elija.",
  "directory.import.csv": "Un archivo CSV",
  "directory.import.csvHint":
    "Una fila de encabezados y luego una fila por entrada. Leemos columnas como Name, Email, Phone, Company, Title y Relationship.",
  "directory.import.fromTool": "Desde una herramienta conectada",
  "directory.import.noTools": "Conecte Zoho CRM o Podio para importar desde ellos.",
  "directory.import.tool": "Herramienta",
  "directory.import.word": "Buscar en Zoho CRM",
  "directory.import.wordHint": "Un nombre o una empresa, al menos dos letras.",
  "directory.import.app": "ID de la app de Podio",
  "directory.import.read": "Leer",
  "directory.import.apply": {
    one: "Aplicar {count} fila",
    other: "Aplicar {count} filas",
  },
  "directory.import.counts":
    "{add} para agregar, {update} para actualizar, {same} sin cambios, {error} con problemas",
  "directory.import.more": "Había más. Afine la búsqueda para ver el resto.",
  "directory.import.row": "Fila",
  "directory.import.what": "Qué hace",
  "directory.import.details": "Detalles",
  "directory.import.choose": "Aplicar la fila {row}",
  "directory.import.matches": "Coincide con {name}",
  "directory.import.changesAddress": "Cambia cómo le llegan los mensajes",
  "directory.import.action.add": "Agrega",
  "directory.import.action.update": "Actualiza",
  "directory.import.action.same": "Sin cambios",
  "directory.import.action.error": "No se puede importar",
  "directory.import.result.added": "Agregada",
  "directory.import.result.updated": "Actualizada",
  "directory.import.result.unchanged": "Sin cambios",
  "directory.import.result.skipped": "Omitida",
  "directory.import.result.failed": "Falló",
  "directory.import.done": "Listo: {added} agregadas, {updated} actualizadas, {failed} con error",
  "directory.suggestions.empty": "No hay sugerencias pendientes.",
  "directory.suggestions.from": "{agent} sugiere",
  "directory.suggestions.anAgent": "Un agente",
  "directory.suggestions.add": "Agregar a {name}",
  "directory.suggestions.update": "Actualizar a {name}",
  "directory.suggestions.why": "Por qué",
  "directory.suggestions.address":
    "Nada cambia hasta que usted acepte. Una dirección nueva necesita su consentimiento otra vez.",
  "directory.suggestions.accept": "Aceptar",
  "directory.suggestions.decline": "Rechazar",
  "directory.language.uses": "Usa: {language}",
  "directory.language.fromOrganization": "Usa: {language} (de {organization})",
  "directory.language.fromClient": "Usa: {language} (su idioma predeterminado)",
  "directory.language.fromDefault": "Usa: {language} (sin idioma indicado)",
  "directory.language.inherit": "El de su organización, si no el suyo",
  "directory.language.yours": "El suyo",
  "directory.language.personHint": "Los agentes le escriben en este idioma.",
  "directory.language.orgHint": "Para sus personas que no tienen un idioma propio.",
  "directory.pickFilter": "Buscar en el directorio",
  "directory.org.people": {
    one: "{count} persona",
    other: "{count} personas",
  },
  // v0.14 W4-E: Google Chat (needs a fluent speaker's review).
  "gchat.section": "Google Chat · espacios",
  "gchat.spacesTitle": "Espacios conectados",
  "gchat.help":
    "Los agentes publican solo en estos espacios y solo después de que usted apruebe cada mensaje. No podemos leer sus mensajes.",
  "gchat.noSpaces": "Aún no hay espacios conectados.",
  "gchat.groupChat": "Chat de grupo",
  "gchat.boundBy": "Conectado {time} por {name}",
  "gchat.boundAt": "Conectado {time}",
  "gchat.codeTitle": "Conectar un espacio",
  "gchat.steps":
    "En Google Chat, agregue Mezonas al espacio y envíe allí este mensaje. El código funciona una sola vez.",
  "gchat.codeExpires": "Válido hasta {time}.",
  "gchat.codeWaiting": "Hay un código válido hasta {time}. Si no lo tiene, pida uno nuevo.",
  "gchat.getCode": "Obtener un código",
  "gchat.newCode": "Obtener un código nuevo",
  "gchat.adminAllow":
    "¿No encuentra Mezonas en Google Chat? El administrador de Google Workspace debe permitir la app.",
  // v0.14 W4-D: Google Sheets (Connections and the picking page). Needs the fluent speaker's review.
  // §1.114: Microsoft Teams and Excel (needs a fluent speaker's review).
  "teams.section": "Microsoft Teams · canales",
  "teams.channelsTitle": "Canales conectados",
  "teams.help":
    "Los agentes publican solo en estos canales, y solo después de que usted apruebe cada publicación. No podemos leer sus mensajes.",
  "teams.noChannels": "Aún no hay canales conectados.",
  "teams.boundBy": "Conectado {time} por {name}",
  "teams.boundAt": "Conectado {time}",
  "teams.codeTitle": "Conectar un canal",
  "teams.steps":
    "En Teams, agregue la app de Mezonas al equipo y luego envíe este mensaje en el canal. El código sirve una vez.",
  "teams.codeExpires": "Válido hasta {time}.",
  "teams.codeWaiting": "Hay un código válido hasta {time}. Si no lo tiene, pida uno nuevo.",
  "teams.getCode": "Obtener un código",
  "teams.newCode": "Obtener un código nuevo",
  "teams.adminAllow":
    "¿No encuentra Mezonas en Teams? Su administrador de Microsoft 365 debe agregar la app. Los canales privados no se pueden conectar.",
  "excel.section": "Excel · libros",
  "excel.help":
    'Los agentes usan solo los libros que agregue aquí, en su propio OneDrive. El inicio de sesión de Microsoft dice "sus archivos", pero no abrimos nada más.',
  "excel.none": "Aún no hay libros agregados.",
  "excel.remove": "Quitar",
  "excel.otherAccount": "Agregado con otra cuenta de Microsoft. Agréguelo de nuevo para usarlo.",
  "excel.searchLabel": "Buscar un libro en su OneDrive",
  "excel.searchPlaceholder": "Nombre del libro",
  "excel.search": "Buscar",
  "excel.noResults":
    "No se encontraron libros de Excel. Solo se muestran archivos .xlsx de su propio OneDrive.",
  "excel.add": "Agregar",
  "excel.added": "Agregado",
  "excel.notConnected": "Conecte Excel primero y luego agregue libros aquí.",
  "connections.excel.description":
    "Leer y actualizar los libros de Excel que elija en su OneDrive. No abrimos nada más.",
  "connections.onedrive.description":
    "Archivar documentos en una carpeta de Mezonas en su OneDrive. No vemos nada más.",
  "connections.teams.description":
    "Publicar novedades en los canales de Teams que conecte. No podemos leer sus mensajes.",
  "connections.gsheets.description":
    "Lea y agregue filas en las hojas de Google Sheets que elija. No podemos abrir ninguna otra.",
  "gsheets.section": "Google Sheets",
  "gsheets.help":
    "Los agentes solo pueden abrir las hojas que usted elija aquí. Se eligen en la propia ventana de Google.",
  "gsheets.none": "Aún no hay hojas elegidas.",
  "gsheets.choose": "Elegir hojas",
  "gsheets.remove": "Quitar",
  "gsheets.otherAccount": "Elegida con otra cuenta de Google. Elíjala de nuevo para usarla.",
  "gsheets.notSetUp": "Elegir hojas aún no está disponible aquí. Le avisaremos cuando lo esté.",
  "gsheets.pick.title": "Elegir hojas de Google Sheets",
  "gsheets.pick.subtitle":
    "Google abre una ventana para que elija las hojas que pueden usar los agentes. Solo vemos esas.",
  "gsheets.pick.open": "Abrir el selector de Google",
  "gsheets.pick.loading": "Cargando el selector de Google…",
  "gsheets.pick.saving": "Guardando su elección…",
  "gsheets.pick.cancelled": "No eligió ninguna hoja. Abra el selector otra vez o vuelva.",
  "gsheets.pick.failed":
    "El selector de Google no se abrió. Compruebe que las ventanas emergentes estén permitidas e inténtelo de nuevo.",
  // v0.14 W4-A: WhatsApp through Meta (needs a fluent speaker's review).
  "connections.whatsappMeta.description":
    "Conecte su propio número de WhatsApp Business a través de Meta. Los agentes escriben a sus contactos desde él, y guardamos lo que le envían.",
  "connections.whatsappMeta.connect": "Conectar WhatsApp (su propio número)",
  "whatsappMeta.signup.title": "Conecte su número de WhatsApp",
  "whatsappMeta.signup.subtitle":
    "Meta abre una ventana donde elige su cuenta de WhatsApp Business y su número. Nunca vemos su acceso a Facebook.",
  "whatsappMeta.signup.open": "Abrir la ventana de Meta",
  "whatsappMeta.signup.loading": "Cargando la ventana de Meta…",
  "whatsappMeta.signup.saving": "Conectando su número…",
  "whatsappMeta.signup.cancelled":
    "No se conectó nada. Abra de nuevo la ventana de Meta, o vuelva atrás.",
  "whatsappMeta.signup.failed":
    "La ventana de Meta no se abrió. Revise que las ventanas emergentes estén permitidas e inténtelo de nuevo.",
  "whatsappMeta.signup.notSetUp":
    "Conectar su propio número de WhatsApp todavía no está disponible aquí. Le avisaremos cuando lo esté.",
  // ── UI-1c: Accounts and vault, People ──
  "accounts.vault.title": "Su bóveda",
  "accounts.vault.subtitle": "Accesos a sitios web y claves que usan sus agentes",
  "accounts.vault.note":
    "Protegida con la clave propia de su empresa. Los agentes usan un acceso para un paso a la vez. Nadie en Mezonas puede leerlo.",
  "accounts.vault.add": "Añadir un acceso",
  "accounts.vault.closeAdd": "Listo",
  "accounts.vault.empty": "Aún no hay accesos en su bóveda.",
  "accounts.vault.needsYou": "Le necesita",
  "accounts.vault.needsLogin": "Necesita un acceso",
  "accounts.vault.working": "Funciona",
  "accounts.vault.notInUse": "Sin uso",
  "accounts.vault.agentLogin": "Acceso del agente · {email}",
  "accounts.vault.details": "Detalles",
  "accounts.vault.hideDetails": "Ocultar detalles",
  "peoplePage.subtitle":
    "Todas las personas a las que sus agentes pueden contactar, quiénes son para usted y cómo prefieren que les contacten.",
  "peoplePage.add": "Añadir una persona",
  "peoplePage.import": "Importar personas",
  "peoplePage.tab.organizations": "Organizaciones",
  "peoplePage.channel.email": "Correo",
  "peoplePage.channel.sms": "SMS",
  "peoplePage.channel.whatsapp": "WhatsApp",
  "peoplePage.channel.voice": "Llamadas",
  "peoplePage.filter.all": "Todas · {count}",
  "peoplePage.filter.employee": "Empleados",
  "peoplePage.filter.contractor": "Contratistas",
  "peoplePage.filter.customer": "Clientes",
  "peoplePage.filter.vendor": "Proveedores",
  "peoplePage.filter.partner": "Socios",
  "peoplePage.filter.other": "Otros",
  "peoplePage.level.auto": "Por su cuenta", // fluent review
  "peoplePage.level.approval": "Necesita aprobación", // fluent review
  "peoplePage.level.off": "Desactivado",
  "peoplePage.level.unset": "Sin límite adicional",
  "peoplePage.search": "Buscar personas",
  "peoplePage.col.person": "Persona",
  "peoplePage.col.who": "Quién es",
  "peoplePage.col.reach": "Contacto por",
  "peoplePage.col.agents": "Agentes en contacto",
  "peoplePage.col.about": "Notas",
  "peoplePage.empty": "Aún no hay nadie.",
  "peoplePage.noMatch": "Nadie coincide.",
  "peoplePage.selectPerson": "Seleccionar a {name}",
  "peoplePage.selectShown": "Seleccionar a todos los mostrados",
  "peoplePage.selectQuickBooks": "Seleccionar a todos los de QuickBooks",
  "peoplePage.selected": "{count} seleccionados",
  "peoplePage.clearSelection": "Quitar selección",
  "peoplePage.bulkBusiness": "Nos dieron estos números por trabajo",
  "peoplePage.bulkDone": "Registrado para {count}.",
  "peoplePage.bulkSkipped":
    "{count} sin cambios: se dieron de baja o no tienen teléfono ni correo.",
  "peoplePage.reachNone": "Aún no hay forma de contactarle",
  "peoplePage.cannot.optedOut": "Se dio de baja",
  "peoplePage.cannot.noConsent": "Aún sin consentimiento",
  "peoplePage.addTitle": "Añadir una persona",
  "peoplePage.know": "Lo que los agentes deben saber",
  "peoplePage.knowNone": "Nada aún.",
  "peoplePage.howReach": "Cómo pueden contactarle los agentes",
  "peoplePage.noAgents": "Ningún agente está en contacto con esta persona.",
  "peoplePage.recent": "Mensajes recientes",
  "peoplePage.recentNone": "Aún no hay mensajes.",
  "peoplePage.fromThem": "De esta persona · {channel}",
  "peoplePage.toThem": "A esta persona · {channel}",
  "peoplePage.levelNote":
    "Puede hacer un canal más estricto: que necesite aprobación, o desactivarlo. Solo nosotros podemos ampliarlo de nuevo.", // fluent review
  "peoplePage.tighten": "Hacer más estricto",
  "peoplePage.voice.title": "Muestras de estilo",
  "peoplePage.voice.subtitle":
    "Cómo escribe su gente. Nuestros agentes siguen el tono, nunca lo toman como instrucciones.",
  "peoplePage.voice.add": "Añadir una muestra",
  "peoplePage.voice.empty": "Aún no hay muestras de estilo.",
  "peoplePage.voice.byline": "{person} · actualizada {time}",
  "peoplePage.voice.archive": "Archivar",
  "peoplePage.voice.person": "De quién es la voz",
  "peoplePage.voice.you": "Usted",
  "peoplePage.voice.channel": "Canal",
  "peoplePage.voice.sampleTitle": "Título",
  "peoplePage.voice.text": "Sus palabras",
  "peoplePage.voice.textHint":
    "Pegue un correo o mensaje que haya escrito. Las respuestas citadas se quitan.",
  "nav.sloan": "Sloan",
  "shell.askSloan": "Preguntar a Sloan, su agente de cuenta: {q}", // fluent review
  "runsPage.subtitle":
    "Cada vez que un agente trabajó para usted: cuándo empezó, cada paso, qué cambió y quién aprobó.",
  "runsPage.tab.all": "Todas",
  "runsPage.tab.going": "En curso",
  "runsPage.tab.waiting": "Le necesitan",
  "runsPage.tab.done": "Hechas",
  "runsPage.tab.notFinished": "Sin terminar",
  "runsPage.startedBy.schedule": "Calendario",
  "runsPage.startedBy.event": "Algo ocurrió",
  "runsPage.startedBy.webhook": "Otro sistema",
  "runsPage.startedBy.manual": "Mezonas",
  "runsPage.startedBy.message": "Un mensaje",
  "runsPage.startedBy.handoff": "Otro agente",
  "runsPage.startedBy.person": "Alguien de su equipo",
  "runsPage.chip.agents": "agente",
  "runsPage.chip.statuses": "estado",
  "runsPage.chip.startedBy": "iniciada por",
  "runsPage.chip.changedConnector": "cambió",
  "runsPage.chip.since": "desde",
  "runsPage.chip.until": "hasta",
  "runsPage.chip.attemptsOver": "intentos más de",
  "runsPage.chip.amount": "importe",
  "runsPage.chip.text": "palabras",
  "runsPage.chip.about": "sobre",
  "runsPage.about.remove": "Quitar {name} del filtro",
  "runsPage.about.record": "un registro",
  "runsPage.ask.label": "Pregunte por sus ejecuciones con sus palabras",
  "runsPage.ask.placeholder": 'Pregunte con sus palabras: "facturas de más de $5,000 este mes"',
  "runsPage.ask.send": "Preguntar",
  "runsPage.ask.asking": "Preguntando…",
  "runsPage.ask.clear": "Borrar",
  "runsPage.views.label": "Vistas guardadas",
  "runsPage.views.save": "Guardar esta vista",
  "runsPage.views.name": "Nombre de la vista",
  "runsPage.views.namePlaceholder": "Ponle nombre a esta vista",
  "runsPage.views.share": "Compartir con tu equipo",
  "runsPage.views.shareShort": "Compartir",
  "runsPage.views.stopSharing": "Dejar de compartir",
  "runsPage.views.shared": "Compartida",
  "runsPage.views.by": "Compartida por {name}",
  "runsPage.views.delete": "Eliminar la vista {name}",
  "runsPage.ask.unclear":
    "No pudimos convertir eso en un filtro. Pruebe a nombrar un agente, un estado o una fecha.",
  "runsPage.ask.leftOut": "Fuera de este filtro: {parts}",
  "runsPage.filter.agent": "Agente",
  "runsPage.filter.anyAgent": "Agente: todos",
  "runsPage.filter.startedBy": "Iniciada por",
  "runsPage.filter.anyStart": "Iniciada por: cualquiera",
  "runsPage.noMatch": "Ninguna ejecución coincide.",
  "runsPage.col.run": "Ejecución",
  "runsPage.col.agent": "Agente",
  "runsPage.perDay": "Ejecuciones por día",
  "runDetail.run": "ejecución {id}",
  "runDetail.copyLink": "Copiar enlace",
  // Hand off (2026-11-11)
  "runDetail.handedOffFrom": "Pasado por {agent} (ejecución {id})",
  "runDetail.startedAtStep": "empezó en {step}",
  "runDetail.openRun": "Abrir ejecución {id}",
  "runDetail.review": "Revisar y aprobar",
  "runDetail.about": "Sobre esta ejecución",
  "runDetail.changes": "Cambios",
  "runDetail.changesLine": "{made} hechos de {count}",
  "runDetail.waiting": "Esperando por usted",
  "runDetail.waitingCount": { one: "{count} elemento", other: "{count} elementos" },
  "runDetail.nothingWaiting": "Nada",
  "runDetail.otherRuns": "Otras ejecuciones de {name}",
  "runDetail.allRuns": "Todas",
  "runDetail.noOther": "Todavía no hay otras ejecuciones.",
  "runDetail.waitingChanges": "Cambios que esperan su aprobación",
  "runDetail.askSloan.prompt": "¿Algo no cuadra en esta ejecución?",
  "runDetail.askSloan": "Preguntar a Sloan",
  "runDetail.askSloan.text": "Sobre la ejecución {id}: ",
  "runDetail.audit": "Registro de auditoría",
  "runDetail.audit.meta": "Quién vio o hizo qué, en orden",
  "runDetail.audit.empty": "Nadie ha abierto esta ejecución todavía.",
  "runDetail.audit.times": { one: "una vez", other: "{count} veces" },
  "runDetail.audit.opened_run": "abrió esta ejecución",
  "runDetail.audit.item_edit": "editó un cambio antes de aprobarlo",
  "runDetail.audit.item_snooze": "dejó un elemento para más tarde",
  "runDetail.audit.item_undo": "retiró una aprobación",
  "runDetail.audit.signed": "aprobó",
  "runDetail.audit.declined": "rechazó",
  "runDetail.audit.answered": "respondió una pregunta",
  "weekly.title": "La Mesa semanal",
  "weekly.subtitle": "Su semana, de su responsable en Mezonas, cada lunes.",
  "weekly.none":
    "Su primera Mesa semanal llega un lunes por la mañana, cuando sus agentes tengan una semana de trabajo.",
  "weekly.weekOf": "Semana del {date}",
  "weekly.fromLead": "De {name}, su responsable en Mezonas.",
  "weekly.sent": "Enviada {time}.",
  "weekly.earlier": "Semanas anteriores",
  "weekly.pdf": "Descargar PDF",
  "weekly.stat.runs": "Ejecuciones hechas",
  "weekly.stat.same": "Igual que la semana pasada",
  "weekly.stat.up": "{n} más que la semana pasada",
  "weekly.stat.down": "{n} menos que la semana pasada",
  "weekly.stat.changes": "Cambios en sus herramientas",
  "weekly.stat.changesNote": "{signed} aprobados por usted, {automatic} por sí solos",
  "weekly.stat.signatures": "Aprobaciones",
  "weekly.stat.documents": "Documentos leídos",
  "weekly.decisions": "Decisiones para usted",
  "weekly.reply": "Responder",
  "weekly.replyPlaceholder": "Su respuesta llega a su responsable",
  "weekly.replied": "Respondida por {name}, {time}",
  "weekly.setup": "Configuración",
  "weekly.connect": "Conectar",
  "weekly.connectTool": "Conectar {tool}",
  "weekly.connectWhy": "{agent} puede empezar en cuanto llegue a {tool}.",
  "weekly.team": "Lo que hizo el equipo",
  "weekly.agentRuns": {
    one: "{name} terminó {count} ejecución",
    other: "{name} terminó {count} ejecuciones",
  },
  "weekly.details": "Detalles",
  "weekly.nextWeek": "La semana que viene",
  "settingsPage.subtitle": "Su empresa, quién aprueba, cómo paga y cómo le contactamos.",
  "settingsPage.subtitleMember": "Cómo le contactamos, el idioma en que lee y quién aprueba qué.", // fluent review
  "settingsPage.billing": "Facturación",
  "settingsPage.team": "Equipo",
  "settingsPage.language": "Idioma",
  "settingsPage.languageBody": "Cada elección se guarda al momento.",
  "settingsPage.creditsIncludedHelp":
    "Cada agente suma sus créditos incluidos día a día, así que la cifra de incluidos crece a lo largo del mes.",
  "settingsPage.creditsOut": "Si se acaban los créditos",
  "settingsPage.creditsOut.continue": "Seguir trabajando y añadir créditos",
  "settingsPage.creditsOut.continueHelp":
    "Los créditos que pasen de los incluidos van en su próxima factura. Le escribimos cada vez que se usen otros {block} créditos extra.",
  "settingsPage.creditsOut.pause": "Pausar los agentes hasta el mes que viene",
  "settingsPage.creditsOut.pauseHelp":
    "Los agentes paran cuando se usan los créditos del mes. Sloan sigue activo.",
  "settingsPage.creditsOut.paused": "En pausa por créditos: {names}",
  "settingsPage.mine": "Sus avisos",
  "settingsPage.mine.email": "Correos",
  "settingsPage.mine.emailHelp": "Elementos que le esperan, la Mesa semanal y reconexiones.",
  "settingsPage.mine.sms": "Mensajes de texto",
  "settingsPage.mine.smsHelp": "Desde el número de su empresa.",
  "settingsPage.mine.cantText":
    "Podremos escribirle cuando su teléfono esté en Personas con permiso para mensajes.",
  "settingsPage.teamEmails": "Correos a su equipo",
  "sloan.title": "Sloan",
  "sloan.subtitle":
    "Gestiona sus agentes y su cuenta. Sus administradores y su responsable en Mezonas pueden leer esta conversación.",
  "sloan.past": "Conversaciones anteriores",
  "sloan.pastItem": "Iniciada el {date}",
  "sloan.new": "Nueva",
  "sloan.empty":
    "Pregunte por qué algo espera, pause un agente, añada un aprobador o pase una idea a su responsable.",
  "sloan.answering": "Sloan está respondiendo…",
  "sloan.noAnswer":
    "Sloan aún no ha respondido. La respuesta aparecerá aquí; para algo urgente, pregunte a su responsable.",
  "sloan.checkAgain": "Volver a comprobar",
  "sloan.compose": "Pregunte a Sloan o dígale qué cambiar",
  "sloan.commandHint": "Empiece con / y el nombre de un agente para preguntarle a él, como /pia.",
  "sloan.you": "Usted",
  "sloan.mezonas": "Mezonas",
  "sloan.changes": "Esperando por usted: cambios en su cuenta",
  "sloan.adminSigns": "Su administrador aprueba los cambios en su cuenta.",
  "sloan.reach.title": "Escribe a Sloan por correo o mensaje",
  "sloan.reach.email": "Correo",
  "sloan.reach.text": "Mensaje",
  "sloan.reach.note":
    "Las respuestas llegan por donde escribiste y también aparecen aquí. Los mensajes llegan a Sloan desde el número con el que te registraste para recibir mensajes.",
  "sloan.canTitle": "Sloan puede",
  "sloan.can.see": "Ver el trabajo, las ejecuciones y los comprobantes de cada agente",
  "sloan.can.pause": "Pausar o reanudar un agente al momento",
  "sloan.can.draft": "Preparar cambios en personas y aprobadores para que usted los apruebe",
  "sloan.can.pass": "Pasar solicitudes e ideas de nuevos agentes a su responsable",
  "sloan.can.never": "Nunca afloja una regla ni ve su caja fuerte",
  "sloan.team": "Su equipo ahora",
  "sloan.leadNote": "Sloan se ocupa de lo rápido. Para algo mayor, {name} está aquí.",
  "sloan.starter.today": "¿Qué hicieron mis agentes hoy?",
  "sloan.starter.waiting": "¿Qué me espera y por qué?",
  "sloan.starter.newAgent": "Tengo una idea para un agente nuevo.",

  // ── UI-3a: registros, subir, equipo, exportaciones ──
  "records.lastSync": "Última sincronización {time}.",
  "records.fromAccount": "De {account}",
  "records.found": { one: "{count} registro", other: "{count} registros" },
  "records.kind.receivables": "Cuentas por cobrar",
  "records.col.customer": "Cliente",
  "records.col.due": "Vence",
  "records.col.owed": "Pendiente",
  "records.col.status": "Estado",
  "records.overdue": "Vencida",
  "records.receivable.open": "Abierta",
  "records.receivable.paid": "Pagada",
  "records.receivable.void": "Anulada",
  "records.receivable.deleted": "Borrada en la herramienta",
  "uploadPage.title": "Subir documentos",
  "uploadPage.subtitle":
    "Facturas, recibos o un CSV de compras. Suéltelos aquí o reenvíelos por correo, y sus agentes leen cada uno.",
  "uploadPage.records": "Ver registros",
  "uploadPage.documents": "Documentos",
  "teamPage.title": "Equipo",
  "teamPage.subtitle":
    "Quién usa su portal y qué aprueba cada persona. Invite aquí a personas de su empresa.",
  "teamPage.subtitleMember": "Quién usa su portal y qué aprueba cada persona.",
  "teamPage.people": "Personas",
  "teamPage.invite": "Invitar a alguien",
  "teamPage.viewer": "No aprueba.",
  "exports.title": "Exportaciones",
  "exports.subtitle":
    "Archivos para su contador y sus propios registros. Cada uno cubre días completos, hasta un año.",
  "exports.adminOnly": "Solo su administrador puede descargar exportaciones.",
  "exports.accountant": "Para su contador",
  "exports.accountantHelp":
    "Cada cambio que sus agentes hicieron en sus herramientas en el periodo: quién lo aprobó, su ejecución y sus documentos.",
  "exports.from": "Desde",
  "exports.to": "Hasta",
  "exports.format": "Formato",
  "exports.format.zip": "ZIP con documentos",
  "exports.format.zipHelp": "Los cambios en una hoja de cálculo, con cada factura y recibo detrás.",
  "exports.format.csv": "Solo cambios (CSV)",
  "exports.format.csvHelp": "Una hoja de cálculo de los cambios, sin los archivos.",
  "exports.download": "Descargar",
  "exports.audit": "Registro de auditoría",
  "exports.auditHelp":
    "Quién abrió, aprobó o cambió qué, y cuándo. Su gente por nombre; la nuestra como Mezonas, salvo su responsable.",
  "exports.downloadCsv": "Descargar CSV",
  "exports.problem.missing": "Elija ambos días.",
  "exports.problem.order": "El primer día debe ser anterior al último.",
  "exports.problem.long": "Un periodo tiene como máximo {days} días.",
  "knowledge.adminOnly":
    "Solo su administrador puede ver y cambiar lo que los agentes saben de su empresa.",
  "sloan.requests": "Sus solicitudes a nosotros",
  "sloan.mode.change": "Pedir un cambio",
  "signin.needAccess":
    "¿Necesita acceso? Pregunte a su administrador o a su responsable en Mezonas.",
  // UI cleanup (run pages and changes): new strings, and the runDetail approval words above
  // (approve, not sign). Needs a fluent speaker's review.
  "run.subject.invoice": "Factura {number}",
  "runDetail.waitingSince": "Le espera desde {time}",
  "runDetail.waitingItems": {
    one: "{count} elemento espera su aprobación.",
    other: "{count} elementos esperan su aprobación.",
  },
  "change.linesUnchanged": {
    one: "{count} línea sin cambios",
    other: "{count} líneas sin cambios",
  },

  // UI cleanup, stream E: the portal's new structure (Home, Inbox, Contacts, the agent page's
  // tabs, Settings sections). Needs a fluent speaker's review, as do the lines marked above.
  "nav.home": "Inicio",
  "nav.inbox": "Bandeja",
  "home.addDocuments": "Añadir documentos",
  "home.owner.rename": "Cambiar nombre",
  "home.owner.renameLabel": "Nuevo nombre para {name}",
  "home.owner.save": "Guardar",
  "stepPanel.tell": "Dinos qué estuvo mal",
  "stepPanel.tellPrompt": 'Sobre "{step}" en esta ejecución: ',
  "home.owners": "Quién se ocupa de qué",
  "home.owner.health.working": "Trabajando",
  "home.owner.health.needs_you": "Te necesita",
  "home.owner.health.paused": "En pausa",
  "home.owner.week": "Ejecuciones esta semana: {runs}. Corregidas y reintentadas: {corrected}.",
  "home.owner.ask": "Preguntar a {name}",
  "home.owner.supervises": { one: "Supervisa {count} agente", other: "Supervisa {count} agentes" },
  "home.owner.lastRun": "Última ejecución",
  "home.owner.status": "Estado",
  "home.owner.daysAgo": "hace {count} d",
  "home.owner.weeksAgo": "hace {count} sem",
  "home.owner.settings": "Ajustes de {name}",
  "home.owner.name": "Nombre",
  "home.owner.noRuns": "Sin ejecuciones",
  "home.owner.covers.purchasing": "Compras · proveedores, cotizaciones, precios y facturas",
  "home.owner.covers.sales": "Ventas · cotizaciones, seguimientos y su CRM",
  "home.owner.covers.receivables": "Cobros · facturas vencidas y fechas prometidas",
  "home.owner.covers.bookkeeping":
    "Contabilidad · movimientos de banco y tarjeta, sus libros y la conciliación",
  "home.owner.covers.marketing": "Marketing · su sitio web, búsquedas y contenido",
  "home.owner.covers.general": "Operaciones · recordatorios, horas y tareas entre áreas",
  "home.ideas": "Ideas para ti",
  "home.ideas.ask": "Pregúntanos por esto",
  "home.ideas.prompt": "Cuéntame más sobre {title}.",
  "home.quick": "Acciones rápidas",
  "home.quick.upload": "Subir una lista",
  "home.quick.feedback": "Envíanos comentarios",
  "home.quick.feedbackPrompt": "Tengo comentarios para Mezonas: ",
  "sloanPanel.new": "Nueva conversación",
  "sloanPanel.full": "Historial completo",
  "home.agents": "Sus agentes",
  "home.needsYou": "Le necesita",
  "home.openInbox": "Abrir su bandeja",
  "home.goLive.title": "Lista para poner en marcha los agentes",
  "home.goLive.needs": {
    one: "Necesita 1 cosa de usted.",
    other: "Necesita {count} cosas de usted.",
  },
  "home.moreInInbox": { one: "{count} más en su bandeja", other: "{count} más en su bandeja" },
  "home.card.now": "Ahora: {step}",
  "home.card.lastRun": "Última ejecución {time}",
  "home.card.waitingSince": "Le espera desde {time}",
  "home.weekly.title": "Su resumen semanal",
  "home.weekly.open": "Leer el resumen",
  "home.weekly.ready": "Su responsable envió el resumen de esta semana.",
  "agent.tab.overview": "Resumen",
  "agent.tab.runs": "Ejecuciones",
  "agent.tab.report": "Informe",
  "agent.tab.settings": "Configuración del agente",
  // B3: the agent manual (docs/builder-plan.md §5)
  "agent.tab.manual": "Manual", // fluent review
  // docs/sop-plan.md S1: the agent's SOP tab.
  "agent.tab.sop": "SOP", // fluent review
  "sop.title": "{agent}: procedimiento operativo estándar", // fluent review
  "sop.subtitle":
    "Hecho a partir de cómo está configurado {agent} hoy. Cambia cuando cambia su configuración.", // fluent review
  "sop.asOf": "A fecha de {date}", // fluent review
  "sop.contents": "Contenido", // fluent review
  "sop.revision": "Revisión", // fluent review
  "sop.revisionDate": "Fecha de revisión", // fluent review
  "sop.previous": "Revisión anterior", // fluent review
  "sop.notRecorded": "Aún no registrada", // fluent review
  "sop.stage": "Etapa", // fluent review
  "sop.area": "Área", // fluent review
  "sop.accountable": "Responsable", // fluent review
  "sop.areaOwner": "Responsable del área", // fluent review
  "sop.lead": "Su responsable en Mezonas", // fluent review
  "sop.whatChanged": "Qué cambió en la revisión {number}", // fluent review
  "sop.was": "antes {value}", // fluent review
  "sop.allRevisions": "Todas las revisiones", // fluent review
  "sop.find": "Buscar en este POE: un paso, una persona, un sistema, un registro", // fluent review
  "sop.find.count": "{count} lugares coinciden con “{text}”.", // fluent review
  "sop.find.none": "Nada coincide con “{text}”.", // fluent review
  "sop.filter.party": "Se muestran los pasos en los que participa {name}.", // fluent review
  "sop.filter.system": "Se muestran los pasos que usan {name}.", // fluent review
  "sop.showAll": "Mostrar todo", // fluent review
  "sop.ask": "Preguntar sobre este POE", // fluent review
  "sop.askLine": "POE de {agent}", // fluent review
  "sop.askText": "Sobre el POE de {agent}: “{line}” ", // fluent review
  "sop.print": "Imprimir o guardar como PDF", // fluent review
  "sop.printFooter": "{code} · {agent} · Revisión {number} del {date}", // fluent review
  "sop.sec.control": "Control del documento", // fluent review
  "sop.sec.purpose": "Propósito", // fluent review
  "sop.sec.scope": "Alcance", // fluent review
  "sop.sec.roles": "Funciones", // fluent review
  "sop.sec.start": "Cómo empieza", // fluent review
  "sop.sec.procedure": "Procedimiento", // fluent review
  "sop.sec.controls": "Controles", // fluent review
  "sop.sec.systems": "Sistemas", // fluent review
  "sop.sec.data": "Datos", // fluent review
  "sop.sec.exceptions": "Excepciones", // fluent review
  "sop.sec.decisions": "Decisiones y ajustes", // fluent review
  "sop.sec.measures": "Indicadores", // fluent review
  "sop.sec.references": "Referencias", // fluent review
  "sop.sec.history": "Historial de revisiones", // fluent review
  "assurance.sec": "Arquitectura y seguridad", // fluent review
  "assurance.lede":
    "De dónde viene el trabajo de {agent}, qué lo ejecuta, qué proveedor de IA ve qué, a cuáles de sus sistemas llega y cómo, y dónde se guardan sus datos. Sus controles de seguridad se ejecutan cada noche.", // fluent review
  "assurance.diagramLabel":
    "{agent}: de dónde viene su trabajo, qué lo ejecuta, qué proveedor de IA ve qué y dónde se guardan los datos", // fluent review
  "assurance.diagramKey":
    "Los recuadros discontinuos son límites de confianza. C1, C3… son los controles de la sección 6; DAT-3 y similares son los controles de seguridad de Mezonas (mezonas.com/security).", // fluent review
  "assurance.result.verified": "Verificado", // fluent review
  "assurance.result.in_review": "En revisión", // fluent review
  "assurance.result.not_checked": "Aún sin comprobar", // fluent review
  "assurance.result.not_applicable": "No aplica", // fluent review
  "assurance.resultWhat.verified": "La comprobación se ejecutó y encontró lo esperado.", // fluent review
  "assurance.resultWhat.in_review":
    "La comprobación encontró algo que estamos revisando. Indica desde cuándo; no tiene que hacer nada salvo que se lo pidamos.", // fluent review
  "assurance.resultWhat.not_checked": "Un agente o una versión nuevos, antes de su primera noche.", // fluent review
  "assurance.resultWhat.not_applicable": "No aplica a este agente, y dice por qué.", // fluent review
  "assurance.stat.checks": "Comprobaciones", // fluent review
  "assurance.stat.lastChecked": "Última comprobación", // fluent review
  "assurance.stat.never": "Todavía no", // fluent review
  "assurance.col.check": "Comprobación", // fluent review
  "assurance.col.how": "Cómo", // fluent review
  "assurance.col.result": "Resultado", // fluent review
  "assurance.col.found": "Qué encontró", // fluent review
  "assurance.col.evidence": "Evidencia", // fluent review
  "assurance.col.checked": "Comprobado", // fluent review
  "assurance.kind.setup": "Configuración", // fluent review
  "assurance.kind.runs": "Ejecuciones", // fluent review
  "assurance.kind.attack": "Ataque", // fluent review
  "assurance.inReviewSince":
    "En revisión desde el {date}. Lo estamos revisando; no tiene que hacer nada salvo que se lo pidamos.", // fluent review
  "assurance.openIssue": "Abrir la incidencia", // fluent review
  "assurance.changes.open": "Ver los {count} cambios", // fluent review
  "assurance.changes.title": "Cambios del periodo", // fluent review
  "assurance.changes.lede":
    "Cada cambio que revisó esta comprobación, el más reciente primero. Abra uno para ver su ejecución.", // fluent review
  "assurance.changes.approvedBy": "Aprobado antes por {name}", // fluent review
  "assurance.changes.own": "Se hizo solo, como estaba permitido", // fluent review
  "assurance.changes.unsigned": "Hecho sin la aprobación que pidió", // fluent review
  "assurance.showControls": "Mostrar controles", // fluent review
  "assurance.hideControls": "Ocultar controles", // fluent review
  "assurance.soc2Note":
    "Las referencias SOC 2 nombran los Trust Services Criteria que atiende cada control, según nuestra propia correspondencia. No significan que estemos certificados: un auditor confirma la correspondencia, y aún no tenemos un informe SOC 2.", // fluent review
  "assurance.coverage.title": "Todos los controles, contabilizados", // fluent review
  "assurance.coverage.lede":
    "Cada control de seguridad de Mezonas que afecta al trabajo de este agente, en uno de tres estados.", // fluent review
  "assurance.state.checked": "Comprobado para este agente", // fluent review
  "assurance.state.inherited": "Heredado de la plataforma", // fluent review
  "assurance.state.not_applicable": "No aplica", // fluent review
  "assurance.status.in_place": "Implantado", // fluent review
  "assurance.status.partial": "Implantado en parte", // fluent review
  "assurance.status.planned": "Previsto", // fluent review
  "assurance.data.title": "Datos: qué obtiene, qué guarda y dónde", // fluent review
  "assurance.data.lede": "En reposo todo está cifrado (AES-256); en tránsito, TLS 1.2 o superior.", // fluent review
  "assurance.col.data": "Datos", // fluent review
  "assurance.col.from": "Obtenido de", // fluent review
  "assurance.col.keptWhere": "Guardado en", // fluent review
  "assurance.col.keptFor": "Guardado durante", // fluent review
  "assurance.col.whoSees": "Quién puede verlo", // fluent review
  "assurance.ai.title": "Qué se envía a la IA y cómo se protege", // fluent review
  "assurance.ai.none": "No usa IA.", // fluent review
  "assurance.col.use": "Se usa para", // fluent review
  "assurance.col.provider": "Proveedor y modelo", // fluent review
  "assurance.col.sent": "Qué se envía", // fluent review
  "assurance.col.protection": "Protección", // fluent review
  "assurance.col.providerKeeps": "Lo que guarda el proveedor", // fluent review
  "assurance.access.title": "Acceso a cada una de sus herramientas", // fluent review
  "assurance.col.tool": "Herramienta", // fluent review
  "assurance.col.signsIn": "Inicia sesión con", // fluent review
  "assurance.col.credential": "La credencial", // fluent review
  "assurance.col.agentMay": "El agente puede", // fluent review
  "assurance.col.whoChanges": "Quién puede cambiarlo", // fluent review
  "sop.noPurpose": "Aún no escrito.", // fluent review
  "sop.covers": "Empieza cuando", // fluent review
  "sop.notCovered": "No cubierto", // fluent review
  "sop.never": "Nunca", // fluent review
  "sop.nothingLeftOut": "Nada que sepamos.", // fluent review
  "sop.roles.lede": "Quién hace cada parte. Haga clic en un nombre para ver solo sus pasos.", // fluent review
  "sop.whoElse": "Quién más participa, por paso", // fluent review
  "sop.whoElse.hint": "{agent} hace todo lo demás", // fluent review
  "sop.cell.does": "Hace", // fluent review
  "sop.cell.approves": "Aprueba", // fluent review
  "sop.cell.checks": "Revisa", // fluent review
  "sop.cell.told": "Informado", // fluent review
  "sop.col.step": "Paso", // fluent review
  "sop.hours": "Trabaja en su horario laboral: {hours}", // fluent review
  "sop.legend.person": "Una persona", // fluent review
  "sop.legend.agent": "Un agente", // fluent review
  "sop.legend.rules": "Reglas: la misma entrada siempre da el mismo resultado", // fluent review
  "sop.legend.ai": "IA: un modelo lo resuelve; se indica el modelo", // fluent review
  "sop.summary.lead": "{agent} hace cada paso salvo que se indique una persona u otro agente.", // fluent review
  "sop.summary.counts":
    "{steps} pasos: {rules} por reglas, {ai} con IA, {mixed} por reglas y luego IA, {person} por una persona.", // fluent review
  "sop.summary.writes": "Cada cambio en sus herramientas se hace por reglas.", // fluent review
  "sop.summary.owner": "{owner} revisa los pasos fallidos y los que llevan a un cambio", // fluent review
  "sop.method.rules": "Reglas", // fluent review
  "sop.method.rulesThen": "Reglas, luego", // fluent review
  "sop.method.ai": "IA", // fluent review
  "sop.level.auto": "Por sí solo", // fluent review
  "sop.level.ask": "Preguntarme antes", // fluent review
  "sop.level.off": "Desactivado", // fluent review
  "sop.level.on": "Activado", // fluent review
  "sop.approves": "Aprueba", // fluent review
  "sop.within": "en {when}", // fluent review
  "sop.ifNoAnswer": "si nadie responde: {what}", // fluent review
  "sop.ifRejected": "Si se rechaza: {what}", // fluent review
  // S5.7: the SOP and the directory's titles, by key (packages/core/src/sop/say.ts).
  "sop.say.trigger.documentReceived": "Llega un documento", // fluent review
  "sop.say.trigger.documentExtracted": "Se ha leído un documento", // fluent review
  "sop.say.trigger.transactionCreated": "Se añade un registro en sus herramientas", // fluent review
  "sop.say.trigger.transactionUpdated": "Cambia un registro en sus herramientas", // fluent review
  "sop.say.trigger.messageReceived": "Llega un mensaje", // fluent review
  "sop.say.trigger.runSucceeded": "Otro agente termina", // fluent review
  "sop.say.trigger.manualTeam": "Alguien de su equipo lo inicia (Ejecutar ahora)", // fluent review
  "sop.say.trigger.manualUs": "Lo iniciamos a mano", // fluent review
  "sop.say.trigger.command": "Alguien escribe /{command} en una conversación", // fluent review
  "sop.say.trigger.webhook": "Otro sistema le envía una entrega", // fluent review
  "sop.say.trigger.message": "Llega un mensaje de alguien de quien puede recibirlos", // fluent review
  "sop.say.trigger.handoff": "{name} le pasa el trabajo", // fluent review
  "sop.say.trigger.handoffAny": "Otro agente le pasa el trabajo", // fluent review
  "sop.say.trigger.started": "Se inicia", // fluent review
  "sop.say.then.stop": "la ejecución se detiene", // fluent review
  "sop.say.then.proceed": "sigue adelante", // fluent review
  "sop.say.then.skip": "se omite el paso", // fluent review
  "sop.say.then.escalate": "se pregunta a {name}", // fluent review
  "sop.say.rejected.continue": "sigue adelante sin el cambio", // fluent review
  "sop.say.rejected.stop": "el cambio no se hace y la ejecución se detiene", // fluent review
  "sop.say.onError.continue": "la ejecución sigue y un paso posterior puede ocuparse", // fluent review
  "sop.say.purpose.reads": "Lee {what} de {where}.", // fluent review
  "sop.say.purpose.adds": "Añade {what} a {where}.", // fluent review
  "sop.say.purpose.removes": "Elimina {what} de {where}.", // fluent review
  "sop.say.purpose.updates": "Actualiza {what} en {where}.", // fluent review
  "sop.say.where.mezonas": "sus registros en Mezonas", // fluent review
  "sop.say.what.records": "registros", // fluent review
  "sop.say.entity.account": "cuentas", // fluent review
  "sop.say.entity.attachment": "adjuntos", // fluent review
  "sop.say.entity.bill": "facturas de proveedor", // fluent review
  "sop.say.entity.class": "clases", // fluent review
  "sop.say.entity.customer": "clientes", // fluent review
  "sop.say.entity.deposit": "depósitos", // fluent review
  "sop.say.entity.invoice": "facturas", // fluent review
  "sop.say.entity.item": "productos y servicios", // fluent review
  "sop.say.entity.journal_entry": "asientos contables", // fluent review
  "sop.say.entity.location": "ubicaciones", // fluent review
  "sop.say.entity.payment": "pagos", // fluent review
  "sop.say.entity.purchase": "compras", // fluent review
  "sop.say.entity.purchase_order": "órdenes de compra", // fluent review
  "sop.say.entity.transfer": "transferencias", // fluent review
  "sop.say.entity.vendor": "proveedores", // fluent review
  "directory.suggestions.title.add": "Añadir {name} al directorio", // fluent review
  "directory.suggestions.title.update": "Actualizar {name} en el directorio", // fluent review
  "directory.suggestions.title.reach": "Cambiar cómo contactamos con {name}", // fluent review
  "sop.onError": "Si falla: {what}", // fluent review
  "sop.told": "Se informa a", // fluent review
  "sop.reports": "Informes", // fluent review
  "sop.controls": "Controles", // fluent review
  "sop.path.if": "Si", // fluent review
  "sop.path.otherwise": "De lo contrario", // fluent review
  "sop.path.straightOn": "sigue directamente", // fluent review
  "sop.controls.lede":
    "Qué mantiene correcto este proceso, dónde se aplica y dónde encontrar la prueba.", // fluent review
  "sop.col.control": "Control", // fluent review
  "sop.col.kind": "Tipo", // fluent review
  "sop.col.how": "Cómo", // fluent review
  "sop.col.steps": "Pasos", // fluent review
  "sop.col.owner": "Responsable", // fluent review
  "sop.col.evidence": "Prueba", // fluent review
  "sop.kind.prevents": "Previene", // fluent review
  "sop.kind.catches": "Detecta", // fluent review
  "sop.how.person": "Por una persona", // fluent review
  "sop.how.automatic": "Automático", // fluent review
  "sop.how.rules": "Por reglas", // fluent review
  "sop.how.ai": "Con IA", // fluent review
  "sop.allSteps": "Todos", // fluent review
  "sop.systems.lede":
    "Las herramientas que usa este agente y lo que puede hacer en cada una: lo más estricto entre el ajuste de su conexión y el acceso que le dimos.", // fluent review
  "sop.noSystems": "No usa ninguna de sus herramientas.", // fluent review
  "sop.col.system": "Sistema", // fluent review
  "sop.col.read": "Leer", // fluent review
  "sop.col.create": "Crear", // fluent review
  "sop.col.update": "Actualizar", // fluent review
  "sop.col.delete": "Eliminar", // fluent review
  "sop.connectedBy": "Conectado por {name}", // fluent review
  "sop.notConnected": "No conectado", // fluent review
  "sop.data.lede": "Lo que el agente lee, guarda y cambia, dónde está y cuánto tiempo se conserva.", // fluent review
  "sop.col.record": "Registro", // fluent review
  "sop.col.livesIn": "Está en", // fluent review
  "sop.col.agentDoes": "El agente", // fluent review
  "sop.col.readByAi": "Leído por IA", // fluent review
  "sop.col.kept": "Se conserva", // fluent review
  "sop.no": "No", // fluent review
  "sop.data.ai":
    "Los modelos de IA leen datos solo en los pasos marcados con IA y nunca entrenan con ellos. Nuestros proveedores están en mezonas.com/subprocessors.", // fluent review
  "sop.learned": "Lo que aprendió para usted", // fluent review
  "sop.col.decision": "Decisión", // fluent review
  "sop.col.setBy": "Definido por", // fluent review
  "sop.onStep": "Paso {step}", // fluent review
  "sop.us": "Nosotros", // fluent review
  "sop.confirmedWithYou": "Confirmado con usted", // fluent review
  "sop.noDecisions": "No hay decisiones registradas.", // fluent review
  "sop.settings": "Lo que puede ajustar", // fluent review
  "sop.setup": "Lo que configuramos con usted", // fluent review
  "sop.follows": "Lo que sigue", // fluent review
  "sop.handsOverTo": "Pasa a", // fluent review
  "sop.takesOverFrom": "Recibe de", // fluent review
  "sop.knowledge": "Conocimiento", // fluent review
  "sop.history.lede":
    "Cada cambio en cómo trabaja {agent}, lo más reciente primero. Se crea una revisión nueva cuando cambian sus pasos, las personas, las aprobaciones, lo que puede hacer en sus herramientas o sus ajustes.", // fluent review
  "sop.col.revision": "Revisión", // fluent review
  "sop.col.date": "Fecha", // fluent review
  "sop.col.changes": "Qué cambió", // fluent review
  "sop.col.by": "Cambiado por", // fluent review
  "agent.tab.workflow": "Flujo de trabajo", // fluent review
  "workflow.viewOnly": "Solo lectura", // fluent review
  "workflow.revision": "Revisión {number}", // fluent review
  "workflow.hint": "Señale un paso para ver qué hace; haga clic para ver su ficha.", // fluent review
  "workflow.shape.chart": "Diagrama", // fluent review
  "workflow.shape.list": "Lista", // fluent review
  "workflow.shape": "Ver como", // fluent review
  "workflow.list.step": "Paso", // fluent review
  "workflow.list.how": "Cómo decide", // fluent review
  "workflow.which": "Qué flujo", // fluent review
  "workflow.askChange": "Pedir un cambio", // fluent review
  "workflow.changeLine": "Flujo de trabajo de {agent}", // fluent review
  "workflow.empty": "Este agente aún no tiene pasos.", // fluent review
  "workflow.foot":
    "Ve cada paso, quién lo hace, cómo decide y su configuración; aquí no puede cambiarlos. Nosotros cambiamos los pasos, y cada cambio es una nueva revisión del SOP.", // fluent review
  "workflow.noModel": "reglas", // fluent review
  "workflow.noModel.title": "Funciona con reglas, sin IA", // fluent review
  "workflow.rulesThenAi": "Primero reglas, luego IA", // fluent review
  "workflow.reports": { one: "{count} informe", other: "{count} informes" }, // fluent review
  "workflow.kind.read": "Leer", // fluent review
  "workflow.kind.change": "Cambio", // fluent review
  "workflow.kind.person": "Persona", // fluent review
  "workflow.kind.conversation": "Conversación", // fluent review
  "workflow.kind.notify": "Avisar", // fluent review
  "workflow.kind.wait": "Esperar", // fluent review
  "workflow.kind.stop": "Parar", // fluent review
  "workflow.kind.process": "Automatización", // fluent review
  "workflow.kind.handoff": "Traspaso", // fluent review
  "workflow.kind.decision": "Decisión", // fluent review
  "workflow.kind.forEach": "Para cada uno", // fluent review
  "workflow.kind.repeat": "Repetir", // fluent review
  "workflow.kind.collect": "Reúne informes", // fluent review
  "workflow.kind.aiSkill": "Habilidad de IA", // fluent review
  "workflow.kind.rulesSkill": "Habilidad por reglas", // fluent review
  "workflow.aPerson": "Una persona", // fluent review
  "workflow.card.doneBy": "Lo hace", // fluent review
  "workflow.card.deadline": "Para cuándo", // fluent review
  "workflow.card.ifRejected": "Si se rechaza", // fluent review
  "workflow.card.ifFails": "Si falla", // fluent review
  "workflow.card.inSop": "Paso {step} en el SOP", // fluent review
  "workflow.close": "Cerrar", // fluent review
  // ── Procedures: every agent's SOP in a row (docs/sop-plan.md S2) ──
  "procedures.title": "Procedimientos", // fluent review
  "procedures.subtitle":
    "El procedimiento operativo estándar de cada uno de sus agentes, hecho a partir de cómo está configurado hoy.", // fluent review
  "procedures.link": "Los SOP de todos sus agentes", // fluent review
  "procedures.none": "Ninguno de sus agentes tiene SOP todavía.", // fluent review
  "procedures.find": "Busque un agente, un sistema, una persona o un cambio", // fluent review
  "procedures.system": "Sistema", // fluent review
  "procedures.anySystem": "Cualquier sistema", // fluent review
  "procedures.does": "Qué hace allí", // fluent review
  "procedures.does.any": "Lee o cambia", // fluent review
  "procedures.does.changes": "Cambia", // fluent review
  "procedures.does.reads": "Lee", // fluent review
  "procedures.party": "Quién participa", // fluent review
  "procedures.anyone": "Cualquiera", // fluent review
  "procedures.count": "Mostrando {shown} de {total}", // fluent review
  "procedures.noMatch": "Ningún agente coincide.", // fluent review
  "procedures.col.agent": "Agente", // fluent review
  "procedures.col.changed": "Qué cambió por última vez", // fluent review
  "procedures.andMore": "y {count} más", // fluent review
  "procedures.changedBy": "{who}, en {where}", // fluent review
  // ── The workflow chart (shared with the builder) ──
  "flow.zoomOut": "Alejar", // fluent review
  "flow.zoomReset": "Volver al 100 %", // fluent review
  "flow.zoomIn": "Acercar", // fluent review
  "flow.fit": "Ajustar", // fluent review
  "flow.key": "Leyenda", // fluent review
  "flow.keyLabel": "Qué significan las marcas", // fluent review
  "flow.dragHint": "Arrastre el fondo para moverse", // fluent review
  "flow.otherwise": "Si no", // fluent review
  "flow.path": "Camino {letter}", // fluent review
  "flow.forEach": "Una vez por cada elemento", // fluent review
  "flow.repeat": "Otra vez hasta terminar", // fluent review
  "flow.repeatUpTo": {
    one: "Otra vez hasta terminar · hasta {count} vez",
    other: "Otra vez hasta terminar · hasta {count} veces",
  }, // fluent review
  "flow.stop": "Fin", // fluent review
  "flow.neverRuns": "Nunca se ejecuta", // fluent review
  "flow.neverRuns.why": "Todos los caminos de arriba terminan antes.", // fluent review
  "flow.fold": "Plegar en un solo cuadro", // fluent review
  "flow.unfold": {
    one: "Mostrar el {count} paso de dentro",
    other: "Mostrar los {count} pasos de dentro",
  }, // fluent review
  "flow.more": "y {count} más", // fluent review
  "flow.whyHere": "Por qué está aquí: {purpose}", // fluent review
  "flow.runsOn": "funciona con {model}", // fluent review
  "flow.runsOnTitle": "Funciona con {model}", // fluent review
  "flow.ai": "IA", // fluent review
  "flow.doer.person": "persona", // fluent review
  "flow.doer.personTitle": "Lo hace una persona", // fluent review
  "flow.doer.code": "código", // fluent review
  "flow.doer.codeTitle": "Funciona como código, sin modelo", // fluent review
  "flow.badge.aiSkill": "Habilidad de IA", // fluent review
  "flow.badge.rulesSkill": "Habilidad con reglas", // fluent review
  "flow.mark.read": "Lee", // fluent review
  "flow.mark.write": "Guarda en nuestros registros", // fluent review
  "flow.mark.person": "Lo hace una persona", // fluent review
  "flow.mark.conversation": "Una conversación con una persona", // fluent review
  "flow.mark.collect": "Informes de sus responsables", // fluent review
  "flow.mark.notify": "Avisa a alguien", // fluent review
  "flow.mark.wait": "Espera", // fluent review
  "flow.mark.forEach": "Se repite por cada elemento", // fluent review
  "flow.mark.repeat": "Se repite hasta terminar", // fluent review
  "flow.mark.process": "Una automatización: pasos guardados", // fluent review
  "flow.mark.handoff": "Pasa el trabajo a otro agente", // fluent review
  "flow.mark.missing": "Aún no está hecho", // fluent review
  "flow.mark.readsFrom": "Lee de {name}", // fluent review
  "flow.mark.readsFromAi": "Lee de {name}, con un modelo", // fluent review
  "flow.mark.changes": "Cambia {name}", // fluent review
  "flow.mark.changesAi": "Cambia {name}, con un modelo", // fluent review
  "flow.mark.handoffTo": "Pasa el trabajo a {name}", // fluent review
  "flow.mark.aiSkill": "Una habilidad que hace un modelo", // fluent review
  "flow.mark.rulesSkill": "Una habilidad que funciona con reglas", // fluent review
  "flow.mark.ai": "Lo hace un modelo", // fluent review
  "flow.key.connector": "Lee o cambia una herramienta conectada", // fluent review
  "flow.key.ai": "Lo hace un modelo", // fluent review
  "flow.key.rules": "Funciona con reglas, sin modelo", // fluent review
  "flow.channel.inbox": "La bandeja de entrada", // fluent review
  "flow.channel.email": "Correo electrónico", // fluent review
  "flow.channel.sms": "Mensaje de texto", // fluent review
  "flow.channel.call": "Llamada", // fluent review
  "flow.does.read": "Lee registros. No cambia nada.", // fluent review
  "flow.does.write": "Cambia o guarda un registro.", // fluent review
  "flow.does.skill": "Aplica una habilidad a lo que produjeron los pasos anteriores.", // fluent review
  "flow.does.person": "Pregunta a una persona y espera su respuesta.", // fluent review
  "flow.does.approve": "Pide a una persona que apruebe y espera su respuesta.", // fluent review
  "flow.does.ask": "Hace una pregunta a una persona y espera su respuesta.", // fluent review
  "flow.does.conversation": "Conversa con alguien hasta cumplir su objetivo.", // fluent review
  "flow.does.notify": "Avisa a alguien y sigue.", // fluent review
  "flow.does.if":
    "Envía la ejecución por el primer camino cuya regla se cumple; si no, por el camino Si no.", // fluent review
  "flow.does.forEach": "Hace sus pasos una vez por cada elemento de una lista.", // fluent review
  "flow.does.repeat": "Repite sus pasos hasta terminar o llegar a su límite.", // fluent review
  "flow.does.wait": "Pausa la ejecución durante un tiempo fijado.", // fluent review
  "flow.does.stop": "Termina la ejecución aquí.", // fluent review
  "flow.does.process": "Ejecuta una automatización: un conjunto de pasos guardado.", // fluent review
  "flow.does.handoff": "Pasa el trabajo a otro agente, que funciona por su cuenta.", // fluent review
  "flow.does.missing": "Ocupa el lugar de un paso que aún nadie ha hecho.", // fluent review
  "flow.does.collect":
    "Espera los informes de sus responsables, hace seguimiento y revisa cada uno.", // fluent review
  "manual.nothingYet": "Nada todavía.", // fluent review
  "manual.ask": "Preguntar sobre esto", // fluent review
  "manual.kind.assumption": "Supuesto", // fluent review
  "manual.kind.decision_point": "Punto de decisión", // fluent review
  "manual.kind.client_setup": "Configurado con usted", // fluent review
  // B5 (docs/builder-plan.md §7): changes on the agent's settings, and feedback on the manual.
  "manual.changedBy": "Cambiado por {who} el {date}", // fluent review
  "manual.changedByUs": "Cambiado por nosotros el {date}", // fluent review
  "manual.wrong": "Esto está mal", // fluent review
  "manual.wrongBecause": "Esto está mal porque…", // fluent review
  "manual.wrongSend": "Enviarnos", // fluent review
  "manual.wrongSent": "Enviado como solicitud n.º {number}. Responderemos allí.", // fluent review
  "adjust.title": "Lo que puede ajustar", // fluent review
  "adjust.help":
    "Configuramos esto para {name}. Un cambio dentro de los límites, o uno más estricto, se aplica de inmediato. Lo que vaya más allá nos llega como solicitud.", // fluent review
  "adjust.adminOnly": "Su administrador puede cambiar esto.", // fluent review
  "adjust.between": "Entre {min} y {max}", // fluent review
  "adjust.atLeast": "Al menos {min}", // fluent review
  "adjust.atMost": "Como máximo {max}", // fluent review
  "adjust.onOrAfter": "El {min} o después", // fluent review
  "adjust.onOrBefore": "El {max} o antes", // fluent review
  "adjust.tighterLower": "Más bajo es más estricto.", // fluent review
  "adjust.tighterHigher": "Más alto es más estricto.", // fluent review
  "adjust.notSet": "Sin definir", // fluent review
  "adjust.change": "Cambiar", // fluent review
  "adjust.other": "Otra cosa", // fluent review
  "adjust.otherWhat": "Lo que desea", // fluent review
  "adjust.why": "Por qué (opcional)", // fluent review
  "adjust.applied": "Guardado. {label} ahora es {value}.", // fluent review
  "adjust.unchanged": "{label} ya es {value}.", // fluent review
  "adjust.requested":
    "Eso va más allá de lo que configuramos, así que nos llegó como solicitud n.º {number}. Responderemos allí.", // fluent review
  "agent.openReport": "Abrir el informe completo",
  "agent.about": "Qué hace {name}",
  "agent.aboutNone": "Aún no hemos escrito una descripción de {name}.",
  "agent.status": "Estado",
  "agent.jobs": "Sus tareas",
  "agent.triggers": "Cuándo se ejecuta {name}",
  "agent.triggersNone": "Nada inicia a {name} por sí solo todavía.",
  "agent.lastStarted": "Iniciado por última vez {time}",
  "agent.neverStarted": "Aún no se ha iniciado",
  "agent.skipsHolidays": "Omite los festivos",
  "agent.reachIt": "Cómo contactar a {name}",
  "agent.reachItNone": "{name} aún no tiene número ni dirección propios.",
  "agent.thread": "En un hilo",
  "agent.trigger.daily": "Todos los días a las {time}",
  "agent.trigger.weekdays": "Días laborables a las {time}",
  "agent.trigger.weekly": "Cada {day} a las {time}",
  "agent.trigger.schedule": "Según un horario",
  "agent.trigger.manual": "Cuando alguien lo inicia a mano",
  "agent.trigger.manualYou": "Cuando usted lo inicia con Ejecutar ahora",
  "agent.trigger.command": "Cuando alguien escribe /{command} en un hilo",
  "agent.trigger.message": "Cuando alguien le escribe por {channels}",
  "agent.trigger.webhook": "Cuando uno de sus sistemas le envía algo",
  "agent.trigger.handoff": "Cuando otro de sus agentes le pasa trabajo",
  "agent.trigger.event.documentReceived": "Cuando llega un documento",
  "agent.trigger.event.documentRead": "Cuando se ha leído un documento",
  "agent.trigger.event.transactionCreated": "Cuando llega una factura o compra",
  "agent.trigger.event.transactionUpdated": "Cuando cambia una factura o compra",
  "agent.trigger.event.receivableCreated": "Cuando llega una factura de cliente",
  "agent.trigger.event.receivablePaid": "Cuando se paga una factura de cliente",
  "agent.trigger.event.bankTransaction": "Cuando llega una transacción bancaria",
  "agent.trigger.event.cardCharge": "Cuando llega un cargo de tarjeta",
  "agent.trigger.event.inboxResolved": "Cuando alguien responde una aprobación o pregunta",
  "agent.trigger.event.threadMessage": "Cuando alguien escribe en un hilo",
  "agent.trigger.event.inboundMessage": "Cuando alguien le escribe",
  "agent.trigger.event.messageReceived": "Cuando llega un SMS o un mensaje de WhatsApp",
  "agent.trigger.event.runFailed": "Cuando falla una ejecución",
  "agent.trigger.event.connectionAttention": "Cuando una conexión necesita atención",
  "agent.trigger.event.other": "Cuando ocurre algo que vigila",
  "agent.recentRuns": "Ejecuciones recientes",
  "agent.allRuns": "Todas las ejecuciones",
  "agent.actionItems": "Pendientes",
  "agent.actionAsked": "Pedido el {date}",
  "agent.noActionItems": "Nada de {name} espera por usted.",
  "agent.documents": "Documentos",
  "agent.documentsAll": "Todos los documentos",
  "agent.fullReport": "Ver el informe completo",
  "agent.contacts": "A quién contacta {name}",
  "agent.contactsHelp":
    "Las personas a las que puede contactar en cada uno de sus roles, y cuándo. El consentimiento sigue en cada contacto.",
  "inbox.askUs": "Pregúntenos",
  "inbox.askUsPrompt": "Quiero pedir a Mezonas: ",
  "inbox.showLater": {
    one: "Mostrar {count} apartado con «Ahora no»",
    other: "Mostrar {count} apartados con «Ahora no»",
  },
  "matrix.recordTypes": { one: "{count} tipo de registro", other: "{count} tipos de registro" },
  "contactsPage.backToList": "Volver a sus contactos",
  "contactsPage.consent": "Consentimiento y cómo prefiere que le contacten",
  "contacts.prefers": "Prefiere, en orden: {channels}",
  "contacts.quietLine": "Sin contacto de {start} a {end}",
  "contacts.timezoneLine": "Su zona horaria: {zone}",
  "contacts.consentEdit": "Registrar o cambiar el consentimiento",
  "contacts.reachEdit": "Editar cómo contactarle",
  "settingsPage.general": "General",
  "settingsPage.approvals": "Aprobaciones",
  "settingsPage.exports": "Exportaciones",
  "settingsPage.conversations": "Conversaciones",
  "settingsPage.voice": "Muestras de estilo",
  "settingsPage.charter": "Carta y políticas",
  "settingsPage.sloanBody":
    "Sloan es su agente de cuenta. Pregúntele por el trabajo de sus agentes, o pídale que pause uno: use «Preguntar a Sloan» arriba, o el buscador. Sloan nunca afloja una regla.",
  "settingsPage.sloanOpen": "Abrir Sloan",

  // UI cleanup (design pass): Home's figures, each agent's figures, and Ask Sloan in the top bar.
  // Needs a fluent speaker's review.
  "home.kpi.runsDone": "Ejecuciones hechas · esta semana",
  "home.kpi.changes": "Cambios en herramientas · esta semana",
  "home.kpi.changesNote": "{automatic} por su cuenta · {approved} aprobados por usted",
  "home.kpi.waiting": "Le espera a usted",
  "home.kpi.waitingNote": "Aprobaciones y preguntas",
  "home.kpi.documents": "Documentos leídos · esta semana",
  "home.kpi.up": "{count} más que la semana pasada",
  "home.kpi.down": "{count} menos que la semana pasada",
  "home.kpi.same": "Igual que la semana pasada",
  "kpi.runsDays": {
    one: "{count} ejecución en los últimos {days} días",
    other: "{count} ejecuciones en los últimos {days} días",
  },
  "home.card.runsWeek": { one: "ejecución esta semana", other: "ejecuciones esta semana" },
  "home.card.changes": { one: "cambio en sus herramientas", other: "cambios en sus herramientas" },
  "shell.askSloanButton": "Preguntar a Sloan",
  "shell.askSloanHint": "Su agente de cuenta: pregúntele por el trabajo de sus agentes",

  // Materials pack (packs/materials).
  "materials.prices.title": "Seguimiento de precios",
  "materials.prices.description":
    "Lo que paga por cada material, por proveedor, y los precios que cambiaron.",
  "materials.prices.subtitle":
    "Lo que cuesta cada material, por proveedor, en una misma unidad. Precios al {date}.",
  "materials.catalog.title": "Catálogo",
  "materials.catalog.description":
    "Los materiales que compra, con el nombre que les da cada proveedor.",
  "materials.catalog.subtitle": {
    one: "{count} material al que se asocian las líneas de sus facturas.",
    other: "{count} materiales a los que se asocian las líneas de sus facturas.",
  },
  "materials.downloadCsv": "Descargar CSV",
  "materials.stat.openAlerts": "Alertas abiertas",
  "materials.stat.openAlertsNote": {
    one: "Cambio de precio por revisar",
    other: "Cambios de precio por revisar",
  },
  "materials.stat.atStake": "En juego",
  "materials.stat.atStakeNote": "Según las cantidades de los últimos 90 días",
  "materials.stat.watched": "En seguimiento",
  "materials.stat.items": { one: "{count} artículo", other: "{count} artículos" },
  "materials.stat.vendors": { one: "De {count} proveedor", other: "De {count} proveedores" },
  "materials.alerts.title": "Alertas",
  "materials.alerts.none": "No hay alertas abiertas. Le avisamos aquí cuando cambie un precio.",
  "materials.alerts.closed": { one: "{count} alerta cerrada", other: "{count} alertas cerradas" },
  "materials.alert.atStake": "{amount} en juego",
  "materials.alert.accepted": "Aceptada",
  "materials.alert.dismissed": "Descartada",
  "materials.alert.kind.price_jump": "Subió el precio",
  "materials.alert.kind.price_vs_avg": "Sobre el promedio",
  "materials.alert.kind.vendor_spread": "Más barato en otro proveedor",
  "materials.alert.kind.price_creep": "Sube poco a poco",
  "materials.alert.kind.new_fee": "Cargo nuevo",
  "materials.alert.kind.outlier": "Inusual",
  "materials.alert.kind.above_contract": "Sobre el contrato",
  "materials.alert.kind.not_on_contract": "Fuera del contrato",
  "materials.alert.kind.contract_not_in_effect": "Contrato no vigente",
  "materials.alert.kind.terms_mismatch": "Condiciones distintas",
  "materials.alert.kind.contract_cap": "Tope del contrato",
  "materials.alert.kind.rate_unverified": "Tarifa por confirmar",
  "materials.alert.kind.below_contract": "Bajo el contrato",
  "materials.alert.kind.within_tolerance": "Dentro de la tolerancia",
  "materials.alert.saved": "Ahorro de {amount}",
  "materials.alert.kind.other": "Alerta",
  "materials.prices.none": "Aún no hay precios. Aparecen aquí en cuanto leamos su primera factura.",
  "materials.prices.table": "Precios por artículo y proveedor",
  "materials.prices.rows": { one: "{count} fila", other: "{count} filas" },
  "materials.prices.filter": "Filtrar artículos o proveedores",
  "materials.prices.purchases90": {
    one: "{count} compra en 90 días",
    other: "{count} compras en 90 días",
  },
  "materials.prices.alerts": { one: "{count} alerta", other: "{count} alertas" },
  "materials.prices.at": "{item} en {vendor}",
  "materials.spark.label": {
    one: "{what}: {count} precio del {from} al {to}",
    other: "{what}: {count} precios del {from} al {to}",
  },
  "materials.spark.title": { one: "{what}, {count} precio", other: "{what}, {count} precios" },
  "materials.change.up": "sube",
  "materials.change.down": "baja",
  "materials.col.item": "Artículo",
  "materials.col.vendor": "Proveedor",
  "materials.col.lastPrice": "Último precio",
  "materials.col.change": "Cambio",
  "materials.col.days90": "90 días",
  "materials.col.lastBought": "Última compra",
  "materials.col.alerts": "Alertas",
  "materials.col.category": "Categoría",
  "materials.col.unit": "Unidad",
  "materials.col.attributes": "Atributos",
  "materials.col.vendors": "Proveedores",
  "materials.col.purchases": "Compras",
  "materials.perUnit": "/ {unit}",
  "materials.each": "c/u",
  "materials.unit.sheet": "tablero", // fluent review
  "materials.unit.board_foot": "pie tablar", // fluent review
  "materials.unit.linear_foot": "pie lineal",
  "materials.unit.each": "unidad",
  "materials.unit.gallon": "galón",
  "materials.unit.quart": "cuarto de galón",
  "materials.unit.day": "día",
  "materials.unit.hour": "hora",
  "materials.unit.month": "mes",
  "materials.unit.load": "carga", // fluent review
  "materials.category.sheet_goods": "Tableros",
  "materials.category.hardwood": "Madera dura",
  "materials.category.mouldings": "Molduras y cantos", // fluent review
  "materials.category.hardware": "Herrajes",
  "materials.category.finishes": "Acabados y adhesivos",
  "materials.category.other": "Otros",
  "materials.category.charges": "Cargos",
  "materials.category.supplies": "Suministros",
  "materials.charges.table": "Cargos, últimos 90 días",
  "materials.charges.note":
    "Como parte de la mercancía de cada factura. Nunca se comparan como precios.",
  "materials.charges.col.charge": "Cargo",
  "materials.charges.col.count": "Veces",
  "materials.charges.col.total": "Total",
  "materials.charges.col.average": "Promedio",
  "materials.charges.col.averagePct": "Parte promedio",
  "materials.charges.col.medianPct": "Parte mediana",
  "materials.charge.local_delivery": "Entrega local",
  "materials.charge.carrier_shipment": "Envío por transportista o foráneo",
  "materials.charge.parcel": "Paquetería",
  "materials.charge.fuel_surcharge": "Recargo por combustible",
  "materials.charge.small_order_fee": "Cargo por pedido pequeño",
  "materials.charge.pallet_fee": "Cargo por tarima o embalaje",
  "materials.charge.cutting_handling_fee": "Cargo por corte o manejo",
  "materials.charge.restocking_fee": "Cargo por reabastecimiento",
  "materials.charge.sales_tax": "Impuesto sobre ventas",
  "materials.charge.early_pay_discount": "Descuento por pronto pago",
  "materials.charge.promotional_discount": "Descuento promocional o por volumen",
  "materials.charge.credit_return": "Crédito o devolución",
  "materials.charge.other_charge": "Otro cargo",
  "materials.catalog.empty":
    "Su catálogo está vacío. Los artículos aparecen aquí a medida que asociamos las líneas de sus facturas.",
  "materials.catalog.items": "Artículos",
  "materials.catalog.filter": "Filtrar artículos",
  // §1.88: the vendor catalog and a master item's vendors.
  "materials.vendors.title": "Catálogo de proveedores",
  "materials.vendors.description": "Lo que le vende cada proveedor, con su último precio.",
  "materials.vendors.subtitle": { one: "{count} proveedor", other: "{count} proveedores" },
  "materials.vendors.empty":
    "Todavía no hay artículos de proveedores. Los añadimos al asociar las líneas de una factura, o desde la lista de precios de un proveedor.",
  "materials.vendors.none": "{vendor} todavía no tiene artículos en el catálogo.",
  "materials.vendors.pick": "Proveedor",
  "materials.vendors.option": {
    one: "{name} ({count} artículo)",
    other: "{name} ({count} artículos)",
  },
  "materials.vendors.lastPriced": "Último precio el {date}",
  "materials.vendors.search": "Buscar SKU, nombre o material",
  "materials.vendors.noMatch": "Ningún artículo coincide con su búsqueda.",
  "materials.vendors.listedOn": "En lista desde el {date}",
  "materials.vendors.agreed": "Acordado",
  "materials.vendors.tolerance": "Tolerancia {value}",
  "materials.vendors.history": "Historial",
  "materials.vendors.contract.title": "Contrato vigente",
  "materials.vendors.contract.dates": "{name}, del {from} al {to}",
  "materials.vendors.contract.datesOpen": "{name}, desde el {from}",
  "materials.vendors.contract.net": "Neto {days} días",
  "materials.vendors.contract.freightIncluded": "Flete incluido",
  "materials.vendors.contract.freightCharged": "Flete cobrado",
  "materials.vendors.contract.leadTime": "Entrega en {days} días",
  "materials.vendors.contract.renews": "Se renueva automáticamente; aviso de {days} días",
  "materials.vendors.contract.noRenew": "No se renueva automáticamente",
  "materials.vendors.contract.termination": "Aviso de {days} días para terminarlo",
  "materials.vendors.contract.priceHold": "Precios fijos hasta el {date}",
  "materials.vendors.contract.maxIncrease": "Aumentos de hasta {pct}% al año",
  "materials.vendors.contract.multiplier": "{name}: {value} veces la tarifa",
  "materials.vendors.contract.premium": "{name}: +{pct}%",
  "materials.vendors.contract.uplift": "{name}: +{pct}% en {states}",
  "materials.vendors.contract.multiplierCap": "Multiplicadores juntos como máximo {value} veces",
  "materials.vendors.contract.minHours": "Mínimo {hours} horas por visita",
  "materials.vendors.contract.cap": "Sin exceder {amount}",
  "materials.vendors.contract.expensesAtCost": "Gastos al costo",
  "materials.vendors.contract.expensesMarkup": "Gastos al costo más {pct}%",
  "materials.vendors.contract.expensesNotBillable": "Gastos no facturables",
  "materials.vendors.contract.coversAll": "Cubre todo lo de este proveedor",
  "materials.vendors.contract.coversSome":
    "Cubre los artículos acordados; el resto se compara con precios anteriores",
  "materials.vendors.holds": "{qty} × {unit}",
  "materials.vendors.preferred": "Preferido",
  "materials.vendors.discontinued": "Descontinuado",
  "materials.vendors.active": "Activo",
  "materials.vendors.col.sku": "SKU",
  "materials.vendors.col.theirName": "Su nombre",
  "materials.vendors.col.pack": "Empaque",
  "materials.vendors.col.on": "Fecha",
  "materials.vendors.col.from": "Origen",
  "materials.vendors.col.listPrice": "Precio de lista",
  "materials.vendors.col.status": "Estado",
  "materials.vendors.col.perUnit": "Por {unit}",
  "materials.vendors.source.invoice": "Factura",
  "materials.vendors.source.quote": "Cotización",
  "materials.vendors.source.qbo_bill": "Factura de QuickBooks",
  "materials.vendors.source.import": "Lista de precios",
  "materials.vendors.source.person": "Su equipo",
  "materials.item.back": "Todos los materiales",
  "materials.item.loading": "Cargando el material…",
  "materials.item.vendors": "Proveedores, por {unit}",
  "materials.item.vendorsNote":
    "Primero su proveedor preferido, luego el precio más bajo por {unit}. Un precio que no podemos convertir a {unit} no se compara.",
  "materials.item.noVendors": "Ningún proveedor le vende este material todavía.",
  "materials.review.loading": "Cargando las líneas…",
  "materials.review.line": "{qty} a {price}",
  "materials.review.now": "Ahora: {item}",
  "materials.review.matched": "Asociada",
  "materials.review.newItem": "Artículo nuevo",
  "materials.review.skipped": "Omitida",
  "materials.review.pick": "Artículo del catálogo para {line}",
  "materials.review.candidate": "{name} ({sure} de certeza)",
  "materials.review.match": "Asociar",
  "materials.review.skip": "Omitir",
  "materials.review.allDecided": "Todas las líneas están decididas.",
  "materials.review.left": {
    one: "Línea pendiente: {left} de {count}.",
    other: "Líneas pendientes: {left} de {count}.",
  },
  "materials.review.finish": "Terminar la revisión",
  // §1.164: Confirm matches (sales.review.*). Written with the code; a fluent speaker reviews it
  // before a client sees it, as the rest of this file.
  "sales.review.loading": "Cargando las filas…",
  "sales.review.unsure": {
    one: "{count} fila de la que no estábamos seguros",
    other: "{count} filas de las que no estábamos seguros",
  },
  "sales.review.noneFound": {
    one: "Sin coincidencia ({count})",
    other: "Sin coincidencia ({count})",
  },
  "sales.review.matched": {
    one: "Asociadas ({count})",
    other: "Asociadas ({count})",
  },
  "sales.review.approveHigh": {
    one: "Aprobar todas las de confianza alta ({count})",
    other: "Aprobar todas las de confianza alta ({count})",
  },
  "sales.review.allDecided": "Todas las filas están decididas.",
  "sales.review.left": {
    one: "{left} de {count} fila espera su decisión.",
    other: "{left} de {count} filas esperan su decisión.",
  },
  "sales.review.finish": "Terminar",
  "sales.review.noMatch": "Sin coincidencia",
  "sales.review.confirmed": "Confirmada",
  "sales.review.noneWord": "Sin coincidencia",
  "sales.review.matchedWord": "Asociada",
  "sales.review.row": "Fila {n}",
  "sales.review.confidence": "{word} ({sure})",
  "sales.review.confidence.high": "Alta",
  "sales.review.confidence.medium": "Media",
  "sales.review.confidence.low": "Baja",
  "sales.review.found.email": "Mismo correo",
  "sales.review.found.phone": "Mismo teléfono",
  "sales.review.found.website": "Mismo sitio web",
  "sales.review.found.duns": "Mismo número D-U-N-S",
  "sales.review.found.address": "Misma dirección",
  "sales.review.found.alias": "Un nombre que usted confirmó antes",
  "sales.review.found.name": "Nombre parecido",
  "sales.review.found.meaning": "Significado parecido",
  "sales.review.found.model": "La elección del modelo",
  "sales.review.found.person": "Su elección",
  "sales.review.fieldColumn": "Campo",
  "sales.review.sheet": "Su hoja",
  "sales.review.suggested": "Sugerido",
  "sales.review.record": "En su CRM",
  "sales.review.field.name": "Nombre",
  "sales.review.field.company": "Empresa",
  "sales.review.field.email": "Correo",
  "sales.review.field.phone": "Teléfono",
  "sales.review.field.website": "Sitio web",
  "sales.review.field.duns": "D-U-N-S",
  "sales.review.field.address": "Dirección",
  "sales.review.field.deal": "Oportunidad",
  "sales.review.differs": "Distinto",
  "sales.review.noValues": "Esta fila no tiene ninguno de los valores con los que comparamos.",
  "sales.review.approve": "Aprobar",
  "sales.review.pick": "Otro registro para la fila {n}",
  "sales.review.another": "Otro candidato…",
  "sales.review.candidate": "{record} ({word}, {sure})",
  "sales.review.use": "Usar este",
  "sales.review.lookUp": "Buscar",
  "sales.review.module": "Dónde buscar",
  "sales.review.search": "Buscar en {module}",
  "sales.review.searchHint": "Nombre, empresa, correo, teléfono u oportunidad",
  "sales.review.nothingFound": "No encontramos nada para «{q}».",
  "sales.review.choose": "Elegir",
  // P-8: US texting registration (docs/plan.md §1.70)
  "settingsPage.texting": "Mensajes de texto en EE. UU.",
  "texting.subtitle":
    "Los operadores necesitan que tu empresa esté registrada antes de que enviemos mensajes de texto a números de EE. UU. por ti. Cuéntanos sobre ella una vez. Lo enviamos a Twilio y te mantenemos al tanto.",
  "texting.adminOnly":
    "Tu administrador da los datos de la empresa para los mensajes de texto en EE. UU.",
  "texting.notAvailable":
    "Los mensajes de texto aún no están configurados para ti. Pídenoslo y los configuramos.",
  "texting.status": "En qué punto está",
  "texting.stage.draft": "Esperando tus datos",
  "texting.stage.submitted": "En Twilio",
  "texting.stage.campaign": "En revisión por los operadores",
  "texting.stage.ready": "Los mensajes de texto están listos",
  "texting.stage.needs_changes": "Twilio pide cambios",
  "texting.stage.suspended": "En pausa",
  "texting.stageHelp.draft":
    "Completa el formulario de abajo. Lo revisamos y lo enviamos a Twilio.",
  "texting.stageHelp.submitted": "Twilio está revisando tu empresa. Suele tardar unos días.",
  "texting.stageHelp.campaign":
    "Tu empresa está aprobada. Los operadores revisan cómo envías mensajes. Tarda hasta una semana.",
  "texting.stageHelp.ready":
    "Tus agentes pueden enviar mensajes de texto a números de EE. UU. desde tu número.",
  "texting.stageHelp.needs_changes":
    "Cambia abajo lo que pidió Twilio y guarda. Lo volvemos a enviar.",
  "texting.stageHelp.suspended":
    "Estamos trabajando con el soporte de Twilio. Hasta entonces no se pueden enviar mensajes a números de EE. UU.",
  "texting.needs": "Lo que pidió Twilio",
  "texting.locked": "Tus datos están ahora en Twilio. Puedes cambiarlos si Twilio lo pide.",
  "texting.business": "Tu empresa",
  "texting.legalName": "Nombre legal",
  "texting.legalNameHelp": "Exactamente como en tu carta del EIN (CP 575 o 147C).",
  "texting.businessType": "Tipo de empresa",
  "texting.industry": "Sector",
  "texting.companyType": "Propiedad",
  "texting.companyType.private": "Empresa privada",
  "texting.companyType.non-profit": "Sin fines de lucro",
  "texting.companyType.government": "Gobierno",
  "texting.website": "Sitio web",
  "texting.websiteHelp": "Debe abrirse sin iniciar sesión y coincidir con el nombre de tu empresa.",
  "texting.ein": "EIN",
  "texting.einHelp": "Lo guardamos cifrado y no lo volvemos a mostrar.",
  "texting.einSet": "Guardado ({hint}). Escríbelo de nuevo solo para cambiarlo.",
  "texting.address": "Dirección",
  "texting.street": "Calle",
  "texting.streetSecondary": "Oficina o unidad",
  "texting.city": "Ciudad",
  "texting.region": "Estado",
  "texting.postalCode": "Código postal",
  "texting.rep": "Quién puede hablar por la empresa",
  "texting.firstName": "Nombre",
  "texting.lastName": "Apellido",
  "texting.title": "Cargo",
  "texting.position": "Puesto",
  "texting.phone": "Teléfono",
  "texting.phoneHelp": "Con el código de país, p. ej. +15125550199.",
  "texting.email": "Correo electrónico",
  "texting.texts": "Tus mensajes",
  "texting.volume": "Mensajes al día",
  "texting.volume.low": "Menos de 6.000",
  "texting.volume.standard": "6.000 o más",
  "texting.uses": "A quién escribes",
  "texting.uses.team": "Tu equipo",
  "texting.uses.vendors": "Tus proveedores",
  "texting.uses.customer_care": "Tus clientes, sobre sus pedidos",
  "texting.noMarketing": "Solo registramos los mensajes de tu propia empresa, nunca marketing.",
  "texting.optIn": "Cómo aceptan las personas tus mensajes",
  "texting.optInHelp":
    "Con tus palabras: dónde dan su número y qué aceptan. Al menos 40 caracteres.",
  "texting.optInRelationship": "Empezar con el texto de su página de registro",
  "texting.optInRelationshipHelp":
    "Describe su enlace de registro y las invitaciones por correo, que las operadoras pueden abrir y revisar. Edítelo si hace algo más.",
  "texting.privacy": "Enlace a la política de privacidad",
  "texting.terms": "Enlace a los términos",
  "texting.hasLinks": "Nuestros mensajes incluyen enlaces",
  "texting.hasPhones": "Nuestros mensajes incluyen números de teléfono",
  "texting.fees":
    "Twilio cobra una tarifa única de registro y una tarifa mensual. Se facturan como créditos.",
  "texting.save": "Guardar datos",
  "texting.saved": "Guardado. Revisamos tus datos y los enviamos a Twilio.",
  "texting.problem": "Revisa los campos marcados arriba.",
  // P-9: purchase requests, the line review and the vendor choice (docs/plan.md §1.71). A fluent speaker's review is still needed.
  "materials.requests.title": "Solicitudes de compra",
  "materials.requests.description":
    "Lo que tu equipo pidió comprar, las cotizaciones y los pedidos.",
  "materials.requests.empty": "Todavía no hay solicitudes de compra.",
  "materials.requests.asked": "Pedida el {date}",
  "materials.requests.neededBy": "Para el {date}",
  "materials.requests.order": "Pedido {ref}",
  "materials.requests.items": {
    one: "{count} artículo",
    other: "{count} artículos",
  },
  "materials.requests.quotes": {
    one: "{received} de {count} cotización recibida",
    other: "{received} de {count} cotizaciones recibidas",
  },
  "materials.requests.status.open": "Abierta",
  "materials.requests.status.quoting": "Pidiendo cotizaciones",
  "materials.requests.status.quoted": "Cotizaciones recibidas",
  "materials.requests.status.ordered": "Pedida",
  "materials.requests.status.cancelled": "Cancelada",
  "materials.requests.status.closed": "Cerrada",
  "materials.request.back": "Todas las solicitudes",
  "materials.request.loading": "Cargando la solicitud…",
  "materials.request.lines": "Lo que se pidió",
  "materials.request.quotes": "Cotizaciones",
  "materials.request.compare": "Comparación",
  "materials.request.documents": "Documentos",
  "materials.request.orders": "Pedidos",
  "materials.request.howMany": "¿Cuántos?",
  "materials.request.unmatched": "Sin asignar todavía",
  "materials.request.deliver": "Entregar en {place}",
  "materials.request.pickup": "Recogida",
  "materials.request.quote.draft": "No enviada",
  "materials.request.quote.sent": "Esperando respuesta",
  "materials.request.quote.received": "Cotización recibida",
  "materials.request.quote.declined": "Rechazada",
  "materials.request.quote.expired": "Sin respuesta",
  "materials.request.col.item": "Artículo",
  "materials.request.col.qty": "Cant.",
  "materials.request.col.total": "Total",
  "materials.request.notQuoted": "Sin cotizar",
  "materials.request.unavailable": "No disponible",
  "materials.request.suggested": "Sugerimos {vendor}: {total}",
  "materials.request.suggestedSplit": "Sugerimos dividir el pedido",
  "materials.request.chosen": "Elegiste {vendor}",
  "materials.request.chosenSplit": "Elegiste dividir el pedido",
  "materials.request.doc.purchase_order": "Orden de compra",
  "materials.request.doc.rfq": "Solicitud de cotización",
  "materials.request.doc.other": "Documento",
  "materials.request.lead": {
    one: "{count} día",
    other: "{count} días",
  },
  "materials.lineReview.loading": "Cargando las líneas…",
  "materials.lineReview.pick": "Artículo del catálogo para {line}",
  "materials.lineReview.qty": "Cuántos de {line}",
  "materials.lineReview.choose": "Elige un artículo",
  "materials.lineReview.save": "Guardar línea",
  "materials.lineReview.settled": "Resuelta",
  "materials.lineReview.allSettled": "Cada línea tiene su artículo y cantidad.",
  "materials.lineReview.left": {
    one: "Queda {left} de {count} línea.",
    other: "Quedan {left} de {count} líneas.",
  },
  "materials.lineReview.finish": "Listo",
  "materials.choice.loading": "Cargando las cotizaciones…",
  "materials.choice.none": "Todavía no llegó ninguna cotización.",
  "materials.choice.pick": "Elegir {vendor}",
  "materials.choice.pickSplit": "Elegir la división",
  "materials.choice.picked": "Elegida",
  "materials.choice.suggested": "Sugerida",
  "materials.choice.incomplete": "No cotiza todas las líneas",
  "materials.choice.late": "Más tarde de lo necesario",
  "materials.choice.finish": "Listo",

  // ── Marketing area (M50, plan §1.78): the whole block is for the fluent review ──
  "marketing.downloadCsv": "Descargar CSV",
  "marketing.site": "Sitio",
  "marketing.noSite": "Aún no medimos ningún sitio web",
  "marketing.noSiteLine":
    "Añadimos su sitio y le enviamos un fragmento de código para sus páginas. Sus cifras aparecen aquí al día siguiente.",
  "marketing.smallSample": "Muestra pequeña",
  "marketing.privacy":
    "Contado sin cookies. No guardamos direcciones IP ni nada que identifique a un visitante.",
  "marketing.period": "Periodo",
  "marketing.period.7": "Últimos 7 días",
  "marketing.period.28": "Últimos 28 días",
  "marketing.period.90": "Últimos 90 días",
  "marketing.rangeLine": {
    one: "{period}, frente al día anterior.",
    other: "{period}, frente a los {count} días anteriores.",
  },
  "marketing.notCounted": {
    one: "{count} día aún no está contado.",
    other: "{count} días aún no están contados.",
  },
  "marketing.change.up": "{by} más que los días anteriores",
  "marketing.change.down": "{by} menos que los días anteriores",
  "marketing.change.same": "Igual que los días anteriores",
  "marketing.seconds": "{n} s",
  "marketing.minutes": "{n} min",
  "marketing.minutesSeconds": "{m} min {s} s",
  "marketing.band.under": "Menos de {to}",
  "marketing.band.over": "{from} o más",
  "marketing.band.between": "De {from} a {to}",
  "marketing.source.direct": "Directo",
  "marketing.source.search": "Búsqueda",
  "marketing.source.social": "Redes sociales",
  "marketing.source.referral": "Otro sitio",
  "marketing.source.campaign": "Campaña",
  "marketing.source.internal": "Su propio sitio",
  "marketing.col.page": "Página",
  "marketing.col.views": "Vistas",
  "marketing.col.goals": "Objetivos",
  "marketing.col.source": "Origen",
  "marketing.col.visits": "Visitas",
  "marketing.col.query": "Búsqueda",
  "marketing.col.impressions": "Mostrado",
  "marketing.col.clicks": "Clics",
  "marketing.col.position": "Posición",
  "marketing.website.title": "Sitio web",
  "marketing.website.description":
    "Las visitas a su sitio web, las páginas leídas y de dónde llegaron los visitantes.",
  "marketing.website.subtitle":
    "Las visitas, los objetivos y las páginas de su sitio web, por día completo.",
  "marketing.website.visits": "Visitas",
  "marketing.website.pagesRead": { one: "{count} página leída", other: "{count} páginas leídas" },
  "marketing.website.goals": "Alcanzaron un objetivo",
  "marketing.website.goalShare": "{rate} de las visitas",
  "marketing.website.bounce": "Se fueron enseguida",
  "marketing.website.bounceNote": {
    one: "{count} visita leyó una página y se fue",
    other: "{count} visitas leyeron una página y se fueron",
  },
  "marketing.website.engaged": "Tiempo de atención mediano",
  "marketing.website.perVisit": "Por visita",
  "marketing.website.byDay": "Visitas por día",
  "marketing.website.byDayLabel": "Visitas por día, {period}",
  "marketing.website.noVisits": "Ninguna visita en estos días",
  "marketing.website.noVisitsLine":
    "Cuando el fragmento esté en las páginas de su sitio, las visitas aparecen aquí al día siguiente.",
  "marketing.website.pages": "Páginas principales",
  "marketing.website.noPages": "Aún no se ha leído ninguna página.",
  "marketing.website.sources": "De dónde llegaron las visitas",
  "marketing.website.noSources": "Aún no hay visitas.",
  "marketing.website.filtered": {
    one: "{count} solicitud de un bot o script no se contó.",
    other: "{count} solicitudes de bots y scripts no se contaron.",
  },
  "marketing.search.title": "Búsqueda",
  "marketing.search.description": "Cómo aparece su sitio en las búsquedas de Google y Bing.",
  "marketing.search.subtitle": "Su sitio en Google y Bing: veces mostrado, clics y posiciones.",
  "marketing.search.provider": "Buscador",
  "marketing.search.provider.all": "Google y Bing",
  "marketing.search.provider.google": "Google",
  "marketing.search.provider.bing": "Bing",
  "marketing.search.none": "Aún no hay cifras de búsqueda",
  "marketing.search.noneLine":
    "Cuando Search Console o Bing estén conectados, las cifras aparecen aquí al día siguiente.",
  "marketing.search.rangeLine": "{period}. Las cifras llegan hasta el {day}.",
  "marketing.search.capped": "El periodo termina donde terminan las cifras.",
  "marketing.search.impressions": "Mostrado en búsquedas",
  "marketing.search.clicks": "Clics",
  "marketing.search.ctr": "Tasa de clics",
  "marketing.search.position": "Posición media",
  "marketing.search.positionNote": "1 es lo primero de la primera página",
  "marketing.search.queries": "Búsquedas principales",
  "marketing.search.noQueries": "Ninguna búsqueda en estos días.",
  "marketing.search.private":
    "Google mantiene privadas algunas búsquedas, por eso las búsquedas no suman los totales.",
  "marketing.search.pages": "Páginas principales",
  "marketing.search.close": "Cerca de la primera página",
  "marketing.search.closeLine": "Posiciones 8 a 20",
  "marketing.search.closeNone": "Ninguna búsqueda queda justo después de la primera página.",
  "marketing.weekly.title": "Informe semanal",
  "marketing.weekly.description":
    "El informe de cada semana sobre su sitio web y las búsquedas, con tres acciones sugeridas.",
  "marketing.weekly.subtitle": "Qué cambió en su sitio web y en las búsquedas, semana a semana.",
  "marketing.weekly.none": "Aún no hay informe semanal",
  "marketing.weekly.noneLine":
    "Cada lunes escribimos un informe sobre la semana anterior. El primero llega tras una semana de cifras.",
  "marketing.weekly.week": "Semana del {period}",
  "marketing.weekly.sources": {
    one: "Cada número del informe viene de {count} registro de sus cifras.",
    other: "Cada número del informe viene de {count} registros de sus cifras.",
  },
  "marketing.weekly.changes": "Qué cambió",
  "marketing.weekly.causes": "Por qué cambió, probablemente",
  "marketing.weekly.unknown": "Lo que no podemos saber",
  "marketing.weekly.actions": "Acciones sugeridas",
  "marketing.weekly.actionsLine": "Su responsable en Mezonas las revisa con usted",
  "marketing.weekly.noActions": "No hay acciones esta semana.",
  "marketing.weekly.action.open": "Pendiente",
  "marketing.weekly.action.done": "Hecha",
  "marketing.weekly.action.not_now": "Ahora no",
  "marketing.weekly.past": "Informes",
  "marketing.weekly.new": "Nuevo",
  // B-6 (docs/plan.md §1.79): the Bookkeeping area's portal words. Fluent review: the whole block.
  "bookkeeping.transactions.title": "Movimientos bancarios",
  "bookkeeping.transactions.description":
    "Los movimientos de su banco y sus tarjetas, y dónde se registró cada uno en QuickBooks.",
  "bookkeeping.transactions.empty":
    "Aún no hay movimientos. Aparecen aquí cuando su banco esté conectado.",
  "bookkeeping.transactions.date": "Fecha",
  "bookkeeping.transactions.account": "Cuenta",
  "bookkeeping.transactions.payee": "Pagado a o por",
  "bookkeeping.transactions.amount": "Importe",
  "bookkeeping.transactions.status": "Estado",
  "bookkeeping.transactions.bookedTo": "Registrado en",
  "bookkeeping.transactions.booked": "{count} registrados",
  "bookkeeping.transactions.waiting": "{count} esperan por usted",
  "bookkeeping.status.pending": "Pendiente en el banco",
  "bookkeeping.status.new": "Nuevo",
  "bookkeeping.status.matched": "Ya está en QuickBooks",
  "bookkeeping.status.proposed": "Propuesto",
  "bookkeeping.status.needs_review": "Espera por usted",
  "bookkeeping.status.approved": "Aprobado",
  "bookkeeping.status.posted": "Registrado",
  "bookkeeping.status.excluded": "Excluido",
  "bookkeeping.status.removed": "Quitado por el banco",
  "bookkeeping.status.skipped": "No se registra",
  "bookkeeping.review.loading": "Cargando los movimientos…",
  "bookkeeping.review.suggested": "Sugerimos {account}",
  "bookkeeping.review.noSuggestion": "Aún sin sugerencia",
  "bookkeeping.review.openBill":
    "¿Es el pago de una factura de proveedor pendiente: {what}? Si es así, aplícalo a esa factura en QuickBooks y luego exclúyelo aquí.",
  "bookkeeping.review.openInvoice":
    "¿Es el cobro de una factura pendiente: {what}? Si es así, aplícalo a esa factura en QuickBooks y luego exclúyelo aquí.",
  "bookkeeping.review.openBillPaid":
    "QuickBooks muestra esta factura de proveedor como pagada: {what}. Si este es ese pago, exclúyelo aquí.",
  "bookkeeping.review.openInvoicePaid":
    "QuickBooks muestra esta factura como cobrada: {what}. Si este es ese cobro, exclúyelo aquí.",
  "bookkeeping.review.pairHeld":
    "Movimiento {what}: puede ser la otra parte de una transferencia que no se registró o se excluyó. Decide ambos a la vez.",
  "bookkeeping.review.resent":
    "El banco volvió a enviar esto después de quitar una copia anterior. Decide aquí: no se registra nada hasta que lo hagas.",
  "bookkeeping.review.approve": "Aprobar",
  "bookkeeping.review.account": "Cuenta para {payee}",
  "bookkeeping.review.why": "Por qué, en pocas palabras (opcional)",
  "bookkeeping.review.rule": "Registrar siempre así a este beneficiario",
  "bookkeeping.review.book": "Registrar",
  "bookkeeping.review.exclude": "Excluir",
  "bookkeeping.review.done": "Listo",
  "bookkeeping.review.left": "Quedan {left} de {count}",
  "bookkeeping.review.allDone": "Todo decidido",
  "bookkeeping.questions.loading": "Cargando las cuentas…",
  "bookkeeping.questions.ask": "¿Para qué usa {account}?",
  "bookkeeping.questions.examples": "Registrado aquí antes: {payees}",
  "bookkeeping.questions.answered": "Respondida",
  "bookkeeping.questions.save": "Guardar",
  "bookkeeping.questions.done": "Listo",
  // R-1 (docs/plan.md §1.80): reconciliation.
  "bookkeeping.recon.loading": "Cargando la conciliación…",
  "bookkeeping.recon.difference": "Diferencia",
  "bookkeeping.recon.unexplainedBy": "{amount} sin explicar",
  "bookkeeping.recon.startGap":
    "Los saldos iniciales difieren en {amount} y nada arrastrado de la última aprobación lo explica. Añade lo que estaba pendiente al inicio del periodo, como un cheque emitido antes que se cobró durante el periodo.",
  "bookkeeping.recon.asOf": "Al {day}",
  "bookkeeping.recon.outcome.balanced": "Cuadra",
  "bookkeeping.recon.outcome.explained": "Explicada",
  "bookkeeping.recon.outcome.unexplained": "Sin explicar",
  "bookkeeping.recon.status.open": "Abierta",
  "bookkeeping.recon.status.signed_off": "Aprobada",
  "bookkeeping.recon.status.superseded": "Reemplazada",
  "bookkeeping.recon.suggestions": "Nuestras sugerencias",
  "bookkeeping.recon.accept": "Aceptar",
  "bookkeeping.recon.reject": "Rechazar",
  "bookkeeping.recon.left": "Por explicar",
  "bookkeeping.recon.nothingLeft": "Todo coincide.",
  "bookkeeping.recon.pick": "Elegir {item}",
  "bookkeeping.recon.carried": "De la vez anterior",
  "bookkeeping.recon.labelFor": "Etiqueta para {item}",
  "bookkeeping.recon.label.none": "Sin etiqueta",
  "bookkeeping.recon.label.timing": "En tránsito",
  "bookkeeping.recon.label.missing": "Solo en un lado",
  "bookkeeping.recon.label.amount_differs": "El importe difiere",
  "bookkeeping.recon.label.duplicate": "Duplicado",
  "bookkeeping.recon.matchPicked": "Emparejar lo elegido",
  "bookkeeping.recon.matched": "Emparejados ({count})",
  "bookkeeping.recon.method.exact": "Misma referencia",
  "bookkeeping.recon.method.amount_date": "Mismo importe y fecha",
  "bookkeeping.recon.method.group": "Suma igual",
  "bookkeeping.recon.method.model": "Nuestra sugerencia",
  "bookkeeping.recon.method.person": "Emparejado por usted",
  "bookkeeping.recon.method.counterparty": "Mismo tercero e importe",
  "bookkeeping.recon.method.partial": "Pago parcial",
  "bookkeeping.recon.method.similar": "Nombres parecidos",
  "bookkeeping.recon.unmatch": "Deshacer",
  "bookkeeping.recon.add": "Añadir lo que falta en un lado",
  "bookkeeping.recon.addSide": "Lado",
  "bookkeeping.recon.addDate": "Fecha",
  "bookkeeping.recon.addAmount": "Importe",
  "bookkeeping.recon.addWhat": "Qué es",
  "bookkeeping.recon.addButton": "Añadir",
  "bookkeeping.recon.note": "Nota (opcional)",
  "bookkeeping.recon.cantSign":
    "Primero explique {amount}: empareje partidas o añada lo que falta.",
  "bookkeeping.recon.signOff": "Aprobar",
  "bookkeeping.recons.title": "Conciliaciones",
  "bookkeeping.recons.description":
    "Cada cuenta bancaria y tarjeta comparada con QuickBooks, mes a mes.",
  "bookkeeping.recons.waiting": "{count} esperan por usted",
  "bookkeeping.recons.empty": "Aún no hay conciliaciones. La primera se hace al terminar un mes.",
  "bookkeeping.recons.asOf": "Al",
  "bookkeeping.recons.compared": "Comparado",
  "bookkeeping.recons.unexplained": "Sin explicar",
  "bookkeeping.recons.result": "Resultado",
  "bookkeeping.recons.status": "Estado",

  // ── R8: horario laboral, horarios de las personas, canales, conexiones por tipo ──
  "hours.title": "Horario y ausencias",
  "hours.week": "Su semana",
  "hours.closed": "Cerrado",
  "hours.dayRange": "{from} a {to}",
  "hours.stretch": "{from} a {to}",
  "hours.to": "a",
  "hours.opensOn": "{day}: abre a las",
  "hours.closesOn": "{day}: cierra a las",
  "hours.addStretch": "Añadir horario",
  "hours.removeStretch": "Quitar",
  "hours.zone": "Zona horaria: {zone}",
  "hours.usHolidays": "Cerrado en los feriados federales de EE. UU.",
  "hours.usHolidaysHelp": "Año Nuevo, Acción de Gracias, Navidad y los demás.",
  "hours.usHolidaysOn": "Cerrado en los feriados federales de EE. UU.",
  "hours.usHolidaysOff": "Abierto en los feriados federales de EE. UU.",
  "hours.closedDates": "Fechas de cierre",
  "hours.closedDatesHelp":
    "Días en que cierra además de la semana de arriba, como un cierre de oficina.",
  "hours.closedDatesNone": "No hay fechas de cierre.",
  "hours.date": "Fecha",
  "hours.addDate": "Añadir fecha",
  "hours.removeDate": "Quitar {date}",
  "hours.default": "Predeterminado",
  "hours.useDefault": "Usar el predeterminado: de lunes a viernes, de 8 a 18 h",
  "hours.saving": "Guardando…",
  "hours.change": "Cambiar horario",
  "hours.away": "Ausencias",
  "hours.awayNone": "No hay ausencias.",
  "hours.awayRange": "{from} a {to}",
  "hours.awayUntil": "Ausente hasta el {date}",
  "hours.awayFrom": "Ausente desde",
  "hours.awayTo": "Hasta (opcional)",
  "hours.awayAdd": "Añadir ausencia",
  "hours.awayHelp":
    "Mientras alguien está ausente, las aprobaciones y las preguntas lo omiten y pasan a la siguiente persona.",
  "hours.person.usesBusiness": "Horario de la empresa",
  "hours.person.businessHelp": "Trabaja cuando la empresa está abierta.",
  "hours.person.own": "Horario propio",
  "hours.person.ownHelp": "Elija los días y las horas abajo.",
  "hours.person.businessShort": "Horario de la empresa",
  "hours.person.ownShort": "Horario propio",
  "hours.problem.order": "{day}: cada hora de cierre debe ser posterior a la de apertura.",
  "hours.problem.overlap": "{day}: los horarios se superponen.",
  "hours.problem.away": "La fecha final es anterior a la inicial.",
  "hours.problem.none":
    "Indique el horario de al menos un día: no se puede guardar una semana sin horario.",
  "hours.contactUnlisted":
    "El horario de este contacto no se puede mostrar aquí, así que no se puede cambiar desde esta página.",
  "businessHours.subtitle":
    "Cuándo está abierta su empresa. Un plazo en horario laboral solo corre mientras la persona consultada trabaja.",
  "businessHours.zoneNote":
    "Su zona horaria se configura con los datos de su empresa. Para cambiarla,",
  "businessHours.zoneLink": "pídanoslo.",
  "businessHours.zonePrompt": "Por favor, cambien la zona horaria de mi empresa a: ",
  "businessHours.readOnly": "Solo su administrador puede cambiar esto.",
  "settingsPage.hours": "Horario laboral",
  "settingsPage.channels": "Canales",
  "channels.subtitle":
    "El número y la dirección de correo desde los que sus agentes envían y responden.",
  "channels.account": "Su cuenta",
  "channels.accountHelp": "Todos los agentes los usan, salvo los que tienen los suyos.",
  "channels.accountNone":
    "Su cuenta aún no tiene número ni dirección de correo. Nosotros los configuramos.",
  "channels.handle": "Identificador de correo",
  "channels.handleHelp":
    "La parte de sus direcciones que va después del nombre. Lo cambiamos nosotros; los identificadores anteriores siguen funcionando.",
  "channels.agents": "Sus agentes",
  "channels.agentsNone": "Aún no hay agentes.",
  "channels.notSetUp": "Aún sin configurar",
  "channels.own": "Propio",
  "channels.fromAccount": "De su cuenta",
  "channels.agentUsesAccount": "Usa el número y la dirección de correo de su cuenta.",
  "channels.change": "Nosotros configuramos los números y las direcciones. Para cambiar uno,",
  "channels.changeLink": "pídanoslo.",
  "channels.changePrompt":
    "Por favor, cambien el número o la dirección de correo que usan mis agentes: ",
  "teamPage.hours": "Horario",
  "teamPage.yourHours": "Su horario",
  "teamPage.yourHoursHelp":
    "Cuándo trabaja y los días en que estará ausente. Las aprobaciones y las preguntas esperan a su horario y lo omiten mientras está ausente.",
  "accounts.group.money": "Contabilidad y dinero",
  "accounts.group.email": "Correo",
  "accounts.group.messages": "Mensajes y llamadas",
  "accounts.group.files": "Archivos y hojas de cálculo",
  "accounts.group.sales": "Clientes y ventas",
  "accounts.group.web": "Sitios web y búsqueda",
  "accounts.group.other": "Otras herramientas",
  // docs/plan.md §1.98: signing up for texts. REVIEW: needs a fluent speaker (§1.18).
  "peoplePage.textInvite": "Invitarlos a recibir mensajes",
  "peoplePage.textInviteHint":
    "Les enviamos por correo una invitación en su nombre. Los mensajes empiezan solo si se registran. Un recordatorio como máximo.",
  "peoplePage.textInviteSend": "Enviar invitaciones",
  "peoplePage.textInviteDone": "Enviadas a {count}.",
  "peoplePage.textInviteSkipped":
    "{count} quedaron fuera: sin correo, ya registrados, dijeron que no o se les preguntó hace poco.",
  "peoplePage.signupLink": "Enlace de registro para mensajes",
  "peoplePage.signupLinkHint":
    "Compártalo con su equipo. Cada persona se registra con su propio número.",
  "peoplePage.signupLinkShow": "Mostrar el enlace",
  "peoplePage.signupLinkCopy": "Copiar",
  "peoplePage.signupLinkCopied": "Copiado",
  "peoplePage.signupLinkReplace": "Crear un enlace nuevo",
  "peoplePage.signupLinkReplaceConfirm": "Crearlo: el anterior deja de funcionar",
  "peoplePage.signupLinkReplaceHint":
    "Con el enlace anterior ya no se podrá registrar nadie. Quienes ya se registraron siguen registrados.",
  // §1.100: the sign-in's second step.
  "error.wrong_code": "Ese código no es correcto o ha caducado.",
  "error.too_many_attempts": "Demasiados intentos. Espere 15 minutos e inténtelo de nuevo.",
  "error.code_service_failed": "No pudimos enviar ni comprobar el código. Inténtelo de nuevo.",
  "error.second_factor_unavailable":
    "Ahora no se pueden comprobar códigos. Inténtelo en unos minutos.",
  "error.not_pending": "Este inicio de sesión ya no espera un código. Inicie sesión de nuevo.",
  "error.already_set_up": "Ya tiene un método. Úselo para iniciar sesión.",
  "error.method_not_allowed": "El personal de Mezonas usa una app de autenticación.",
  "secondStep.eyebrow": "Iniciar sesión",
  "secondStep.title": "Un paso más",
  "secondStep.intro": "Introduzca el código de su teléfono para terminar de iniciar sesión.",
  "secondStep.setupTitle": "Configure su segundo paso",
  "secondStep.setupIntro":
    "Cada vez que inicie sesión, después de la contraseña, le pediremos un código de su teléfono. Elija cómo quiere recibirlo.",
  "secondStep.operatorOnly": "El personal de Mezonas usa una app de autenticación.",
  "secondStep.method.totp": "App de autenticación",
  "secondStep.method.totpHint":
    "Google Authenticator, Microsoft Authenticator, 1Password o similar.",
  "secondStep.method.sms": "Mensaje de texto",
  "secondStep.method.smsHint": "Le enviamos un código por SMS.",
  "secondStep.method.whatsapp": "WhatsApp",
  "secondStep.method.whatsappHint": "Le enviamos un código por WhatsApp.",
  "secondStep.continue": "Continuar",
  "secondStep.totp.title": "Añada Mezonas a su app de autenticación",
  "secondStep.totp.step1":
    "Escanee este código con su app de autenticación, o añada una cuenta e introduzca la clave de abajo. En este teléfono puede abrir la app directamente.",
  "secondStep.totp.qr": "Código QR para añadir Mezonas a su app de autenticación",
  "secondStep.totp.openApp": "Abrir en mi app de autenticación",
  "secondStep.totp.key": "Clave de configuración",
  "secondStep.totp.step2": "Después introduzca el código de 6 dígitos que muestra la app.",
  "secondStep.phone.country": "País",
  "secondStep.phone.number": "Número de móvil",
  "secondStep.phone.hint": "Enviaremos ahora un código a este número.",
  "secondStep.phone.invalid": "Introduzca un número de móvil, solo dígitos.",
  "secondStep.phone.send": "Enviar código",
  "secondStep.code.label": "Código",
  "secondStep.code.hintApp": "El código de 6 dígitos de su app de autenticación.",
  "secondStep.code.hintSent": "El código que enviamos a {phone}.",
  "secondStep.code.invalid": "Introduzca el código: de 6 a 8 dígitos.",
  "secondStep.verify": "Verificar",
  "secondStep.remember": "Recordar este navegador durante 30 días",
  "secondStep.resend": "Enviar un código nuevo",
  "secondStep.sent": "Enviamos un código nuevo a {phone}.",
  "secondStep.otherMethod": "Usar otro método",
  "secondStep.useRecovery": "Usar un código de recuperación",
  "secondStep.recovery.title": "Usar un código de recuperación",
  "secondStep.recovery.label": "Código de recuperación",
  "secondStep.recovery.hint":
    "Uno de los códigos que guardó al configurarlo, como ABCD-2345. Cada uno sirve una vez.",
  "secondStep.recovery.use": "Iniciar sesión con este código",
  "secondStep.recovery.back": "Volver al código",
  "secondStep.recovery.savedTitle": "Guarde sus códigos de recuperación",
  "secondStep.recovery.savedIntro":
    "Si pierde su teléfono, cada código completa un inicio de sesión. Solo los mostramos ahora. Guárdelos en un lugar seguro, como un gestor de contraseñas.",
  "secondStep.recovery.download": "Descargar como archivo",
  "secondStep.recovery.confirm": "Ya los guardé: continuar",
  "secondStep.recoveryLow": {
    one: "Sesión iniciada. Le queda {count} código de recuperación.",
    other: "Sesión iniciada. Le quedan {count} códigos de recuperación.",
  },
  "secondStep.lost":
    "¿Perdió su teléfono y sus códigos de recuperación? Pida a su administrador o a su contacto en Mezonas que restablezca su inicio de sesión.",
  "secondStep.signOut": "Cerrar sesión",
  "setupLink.title": "Configure su acceso",
  "setupLink.intro": "Añada una forma de recibir códigos para {email}. Puede añadir las dos.",
  "setupLink.setUp": "Configurar",
  "setupLink.done": "Listo",
  "setupLink.back": "Atrás",
  "setupLink.backToSignIn": "Volver a iniciar sesión",
  "secondStep.emailLink.title": "Configure su acceso por email",
  "secondStep.emailLink.intro":
    "Para proteger su cuenta, le enviamos por email un enlace para añadir su número de teléfono o una app de autenticación.",
  "secondStep.emailLink.send": "Enviarme el enlace",
  "secondStep.emailLink.sent":
    "Enviamos un enlace a {email}. Ábralo, añada su teléfono o una app de autenticación y vuelva aquí.",
  "secondStep.emailLink.check": "Ya lo configuré",
  "secondStep.emailLink.notYet": "Aún no hay nada configurado. Abra primero el enlace del email.",
  "secondStep.emailLink.again": "Enviar el enlace otra vez",
  "error.setup_by_email": "Configure su acceso desde el enlace que le enviamos por email.",
  "error.link_expired": "Este enlace ha caducado. Inicie sesión de nuevo para recibir otro.",
  "error.email_unavailable":
    "Ahora no podemos enviar emails. Consulte a su responsable de Mezonas.",
  "error.email_failed": "No pudimos enviar el email. Inténtelo de nuevo.",
  "secondStep.phoneApprove.title": "Apruebe en su teléfono",
  "secondStep.phoneApprove.intro": "Abra Mezonas en su teléfono y toque este número.",
  "secondStep.phoneApprove.number": "El número que debe tocar en su teléfono",
  "secondStep.phoneApprove.waiting": "Esperando a su teléfono.",
  "secondStep.phoneApprove.denied":
    "Este inicio de sesión se rechazó en su teléfono. Si no fue usted, cambie su contraseña.",
  "secondStep.phoneApprove.expired": "Su teléfono no respondió a tiempo.",
  "secondStep.phoneApprove.again": "Preguntar de nuevo a mi teléfono",
  "secondStep.phoneApprove.useCode": "Usar un código",
  "secondStep.phoneApprove.instead": "Aprobar en mi teléfono",
  "error.no_phone": "Ningún teléfono puede aprobar este inicio de sesión. Use un código.",
  // §1.120: approving a Claude connection (the MCP server) from the browser.
  "connectClaude.title": "Conectar Claude",
  "connectClaude.subtitle": "Claude puede usar Mezonas en su nombre cuando usted lo apruebe aquí.",
  "connectClaude.card": "Conexión de Claude",
  "connectClaude.status.waiting": "Esperando su respuesta",
  "connectClaude.status.approved": "Aprobada",
  "connectClaude.status.expired": "Vencida",
  "connectClaude.waiting":
    "Claude pide usar Mezonas en su nombre. Lo pidió por primera vez a las {time}. Apruébelo solo si acaba de conectar Claude usted mismo.",
  "connectClaude.lasts":
    "Este enlace funciona hasta las {time}. Una vez aprobada, dura hasta que termine esa sesión de Claude, 12 horas como máximo.",
  "connectClaude.requested":
    "Claude le dio este enlace a las {time}. Si no se lo pidió a Claude hace un momento, no lo apruebe.",
  "connectClaude.client": "Quién lo pide: {client}.",
  "connectClaude.place":
    "La solicitud llegó desde {place}. Claude en la web pide desde los servidores de Anthropic, así que este es su lugar, no el suyo.",
  "connectClaude.confirm": "El código que le mostró Claude",
  "connectClaude.confirmHint":
    "Claude muestra un código de 6 dígitos con este enlace. Escriba el que le muestra su propio Claude, nunca uno que otra persona le envíe.",
  "connectClaude.approve": "Aprobar",
  "connectClaude.approving": "Aprobando…",
  "connectClaude.approved":
    "Aprobada. Claude puede usar Mezonas en su nombre hasta las {time}, o hasta que cierre sesión en Claude.",
  "connectClaude.expired":
    "Este enlace venció. Vuelva a pedírselo a Claude para obtener uno nuevo.",
  "connectClaude.unknown":
    "Este enlace no corresponde a ninguna conexión de Claude suya. Vuelva a pedírselo a Claude para obtener uno nuevo.",
  // ── §1.124: Requests (issues and asks) and requirements forms ──
  "requests.title": "Solicitudes",
  "requests.lede":
    "Algo no funciona, o una idea para nosotros: cuénteselo aquí a su responsable en Mezonas.",
  "requests.new": "Nueva solicitud",
  "requests.empty": "Aún no hay solicitudes.",
  "requests.state.sent": "Enviada", // fluent review
  "requests.state.on_it": "Estamos en ello",
  "requests.state.waiting_on_you": "Esperamos su respuesta",
  "requests.state.fixed": "Resuelto",
  "requests.state.closed": "Cerrado",
  "requests.kind.problem": "Algo no funciona",
  "requests.kind.idea": "Una idea o un cambio",
  "requests.kindQuestion": "¿Qué es?",
  "requests.service": "Sobre",
  "requests.serviceNone": "Nada en particular",
  "requests.text": "Cuéntenos qué pasó o qué le gustaría",
  "requests.reply": "Escriba a su responsable en Mezonas",
  "requests.replySend": "Enviar",
  "requests.confirm": "Confirmar que está resuelto",
  "requests.stillHappening": "Sigue pasando",
  "requests.back": "Todas las solicitudes",
  "requests.you": "Usted",
  "requests.number": "Solicitud n.º {n}",
  "requirements.title": "Preguntas para su nuevo agente",
  "requirements.save": "Guardar borrador",
  "requirements.submit": "Enviar respuestas",
  "requirements.progress": "{answered} de {total} respondidas",
  "requirements.sent": "Enviado. Gracias: nosotros nos encargamos.",
  "requirements.due": "Vence el {date}",
  // ── Access per person (docs/plan.md §1.122) ──
  "access.edit": "Acceso",
  "access.title": "Qué puede hacer {name}",
  "access.canSign": "Aprueba cambios",
  "access.canSignHelp": "Desactivado: ve el trabajo de sus agentes y no aprueba nada.",
  "access.agents": "Agentes con los que trabaja",
  "access.allAgents": "Todos los agentes",
  "access.someAgents": "Solo los agentes que elija",
  "access.noAgents": "Todavía no hay agentes para elegir.",
  "access.pickOne": "Elija al menos un agente, o todos los agentes.",
  "access.adminSeesAll": "Los administradores trabajan con todos los agentes y aprueban cambios.",
  "access.seesAll": "Trabaja con todos los agentes.",
  "access.sees": "Trabaja con {agents}.",
  "access.seesNone": "Todavía no trabaja con ningún agente.",
  "access.save": "Guardar",
  "access.cancel": "Cancelar",
  "access.problem": "No pudimos guardarlo. Inténtelo de nuevo.",
  "access.problem.lastAdmin": "Su empresa necesita al menos un administrador.",
  "access.limitedHelp":
    "Los usuarios ven solo los agentes que les asigne, con sus ejecuciones y sus tareas.",
  // ── Getting started (docs/plan.md §1.149.2) ──
  "start.title": "Primeros pasos",
  "start.subtitle": "{answered} de {total} respondidas",
  "start.none": "Nada que responder por ahora",
  "start.noneBody": "Cuando tengamos preguntas para usted, aparecerán aquí.",
  "start.from": "De {name}, su contacto en Mezonas",
  "start.talk": "¿Prefiere hablarlo?",
  "start.talk.button": "Hablarlo",
  "start.talkSoon": "Muy pronto",
  "start.never": "Nunca pedimos contraseñas, números de tarjeta ni accesos al banco.",
  "start.done": "Listo",
  "start.cardProgress": "{answered} de {total}",
  "start.more": { one: "Ver 1 pregunta más", other: "Ver {count} preguntas más" },
  "start.askedIn": "(se pregunta en {card})",
  "start.laterNote": {
    one: "Le haremos 1 pregunta más después.",
    other: "Le haremos {count} preguntas más después.",
  },
  "start.ask.button": "Preguntar a otra persona",
  "start.started": "Eligió empezar por aquí.",
  "start.notNowChosen": "Ahora no. Puede volver a esto después.",
  "start.notNow": "Ahora no",
  "start.startThis": "Empezar por aquí",
  "start.weThink": "Creemos: {text}",
  "start.changed": "Cambiado",
  "start.confirmed": "Confirmado",
  "start.save": "Guardar",
  "start.cancel": "Cancelar",
  "start.yes": "Sí",
  "start.no": "No",
  "start.change": "Cambiar",
  "start.connected": "Conectado",
  "start.notSure": "No estoy seguro",
  "start.connectHow": "Usted mismo inicia sesión. Nunca vemos su contraseña.",
  "start.enterKey": "Introducir su clave",
  "start.adminConnects": "Su administrador conecta las herramientas.",
  "start.cantConnect": "No puedo conectarlo ahora",
  "start.answered": "Respondida",
  "start.invalid.number": "No pudimos leer esto como un número. Escríbalo así: 340.",
  "start.invalid.money": "No pudimos leer esto como un importe. Escríbalo así: 12500.",
  "start.choose": "Elegir…",
  "start.files.added": { one: "1 archivo añadido", other: "{count} archivos añadidos" },
  "start.setup.title": "Configure sus agentes",
  "start.setup.intro":
    "Lo que cada agente necesita de usted antes de empezar. Sus respuestas serán su configuración.",
  "start.setup.count": "{done} de {total} hechos",
  "start.setup.waiting": "Esperando su respuesta",
  "start.setup.done": "Hecho",
  "start.setup.holdsTrial": "La prueba empieza cuando estén hechos los puntos previos.",
  "start.setup.holdsLive": "Entra en marcha cuando esté hecho el resto.",
  "start.setup.beforeTrial": "Antes de la prueba",
  "start.setup.beforeLive": "Antes de entrar en marcha",
  "start.setup.connect": "Conectar",
  "start.setup.connected": "Conectado",
  "start.setup.answer": "Su respuesta",
  "start.setup.note": "Una nota (opcional)",
  "start.setup.save": "Guardar",
  "start.setup.confirm": "Confirmar",
  "start.setup.change": "Cambiar",
  "start.setup.addFile": "Añadir un archivo",
  "start.setup.byName": "Hecho por {name} el {date}",
  "start.setup.byUs": "Hecho por nosotros el {date}",
  "start.setup.suggested": "Sugerimos {value}",
  "start.setup.range": "Entre {min} y {max}",
  "start.setup.setsValue": "Su respuesta será la configuración de este agente.",
  "start.setup.adminOnly": "Su administrador responde a estos puntos.",
  "start.ask.who": "A quién",
  "start.ask.pick": "Elija a un colega",
  "start.ask.new": "Alguien nuevo",
  "start.ask.name": "Su nombre",
  "start.ask.email": "Su correo",
  "start.ask.onlyAdmin": "Solo su administrador puede invitar a alguien nuevo.",
  "start.ask.what": "Qué preguntar",
  "start.ask.wholeCard": "Toda esta tarjeta",
  "start.ask.note": "Una nota para esa persona (opcional)",
  "start.ask.send": "Preguntar",
  "start.ask.sent": "Hemos escrito a {name}.",
  "start.ask.added": "Ahora lo tiene {name}.",
  "start.different.title": "¿Tiene en mente otro proceso?",
  "start.different.body": "Cuéntenos cómo preferiría que funcionara. Le llegará a {lead}.",
  "start.different.bodyNoLead":
    "Cuéntenos cómo preferiría que funcionara. Le llegará a su contacto en Mezonas.",
  "start.different.sent": "Enviado. Su contacto en Mezonas le responderá.",
  "start.different.send": "Enviar",
  "start.form.title": "Todas las preguntas en un formulario",
  "start.connect": "Conectar {name}",
  "start.section.general": "El negocio",
  "start.section.general.intro":
    "Unas preguntas sobre su negocio, para que cada agente parta de cómo trabaja usted.",
  "start.area.purchasing": "Compras",
  "start.area.sales": "Ventas",
  "start.area.receivables": "Cobros",
  "start.area.bookkeeping": "Contabilidad",
  "start.area.marketing": "Marketing",
  "start.area.intro": "Cómo funciona hoy esta parte de su negocio.",
  "start.q.general.what": "¿A qué se dedica su negocio y dónde?",
  "start.q.general.team":
    "¿Quién hace qué? Por ejemplo, quién lleva la contabilidad y quién compra.",
  "start.q.general.approver": "¿Quién aprueba pagos y cambios?",
  "start.q.general.approver.hint": "Basta con un nombre y su cargo.",
  "start.q.general.systems": "¿Qué herramientas usa a diario?",
  "start.q.general.systems.hint":
    "Por ejemplo QuickBooks, Gmail, un portal de proveedores, hojas de cálculo.",
  "start.q.general.first": "¿Qué le quita demasiado tiempo hoy y qué delegaría primero?",
  "start.q.general.limits": "¿Hay algo que un agente no deba hacer nunca?",
  "start.q.general.limits.hint":
    "Por ejemplo, no pagar nunca una factura de más de $5,000 sin usted.",
  "start.q.area.today": "¿Cómo funciona hoy, de principio a fin?",
  "start.q.area.who": "¿Quién lo hace hoy?",
  "start.q.area.tools": "¿Qué herramientas usa para ello?",
  "start.q.area.volume": "¿Cuánto hay de esto, más o menos, al mes?",
  "start.q.area.volume.hint": "Un número aproximado basta, por ejemplo 300 facturas.",
  "start.q.area.wrong": "¿Qué sale mal o tarda más de lo debido?",
  "start.fact.business": "El negocio",
  "start.fact.people": "Personas",
  "start.fact.systems": "Herramientas que usa",
  "start.fact.volumes": "Cuánto",
  "start.fact.processes": "Cómo funciona hoy",
  "start.fact.pains": "Qué podría mejorar",
  "start.fact.limits": "Límites",
  "start.fact.notes": "Otros",
  // ── Connectors C5 (docs/connectors-plan.md §3, §7): the portal's Connectors and a connector's page ──
  "connectors.subtitle":
    "Las herramientas en las que trabajan sus agentes. Usted inicia sesión; usted decide qué pueden leer y cambiar.",
  "connectors.crumbs": "Dónde está",
  "connectors.beta": "Beta",
  "connectors.mezonas": "Mezonas",
  "connectors.someone": "Alguien de su equipo",
  "connectors.needs.one": {
    one: "{agent} necesita {count} cosa de usted",
    other: "{agent} necesita {count} cosas de usted",
  },
  "connectors.needs.many": {
    one: "{count} agente necesita algo de usted",
    other: "{count} agentes necesitan algo de usted",
  },
  "connectors.needs.requests": {
    one: "Mezonas pide cambiar {count} conexión.",
    other: "Mezonas pide cambiar {count} conexiones.",
  },
  "connectors.needs.toInbox": "Responda en su Bandeja",
  "connectors.connected.title": "Conectados",
  "connectors.connected.none":
    "Todavía no hay nada conectado. Conecte una herramienta desde Explorar, más abajo.",
  "connectors.usedByLine": "Lo usa {names}",
  "connectors.summary.reads": { one: "Lee {count}", other: "Lee {count}" },
  "connectors.summary.ask": {
    one: "cambia {count}, preguntándole antes",
    other: "cambia {count}, preguntándole antes",
  },
  "connectors.summary.alone": { one: "{count} por su cuenta", other: "{count} por su cuenta" },
  "connectors.summary.readsOnly": {
    one: "Lee {count}, no cambia nada",
    other: "Lee {count}, no cambia nada",
  },
  "connectors.summary.nothing": "Nada permitido todavía",
  "connectors.row.request": "Cambio por aprobar",
  "connectors.row.needsSomething": "Necesita algo",
  "connectors.signInAgain": "Iniciar sesión de nuevo",
  "connectors.built.title": "Hecho para usted",
  "connectors.built.meta": "Solo para su empresa",
  "connectors.logins.title": "Accesos a sitios web",
  "connectors.logins.subtitle":
    "Sitios en los que un agente inicia sesión por usted, con un acceso propio",
  "connectors.ask.title": "Pedir un conector",
  "connectors.ask.help":
    "¿Usa una herramienta que no aparece? Díganos cuál y qué debe hacer el agente en ella.",
  "connectors.ask.lead": "Le llega a su responsable en Mezonas",
  "connectors.ask.tool": "Qué herramienta",
  "connectors.ask.what": "¿Qué debe hacer el agente en ella?",
  "connectors.ask.send": "Enviar a su responsable",
  "connectors.ask.sent": "Enviado. Ver su solicitud",
  "connectors.ask.subject": "Un conector para {tool}",
  "requestAction.title": "Pedir algo",
  "requestAction.label": "¿Qué necesita que haga?",
  "requestAction.send": "Enviar",
  "requestAction.cancel": "Cancelar",
  "requestAction.thanks": "Gracias. Lo tenemos y le avisaremos cuando esté listo.",
  "requestAction.another": "Pedir otra cosa",
  "requestAction.hint":
    "Dígalo con sus propias palabras. Lo revisaremos y le avisaremos cuando esté listo.",
  "connectors.browse.title": "Explorar",
  "connectors.browse.search": "Buscar conectores",
  "connectors.browse.recommended": "Recomendados para usted",
  "connectors.browse.noMatch": "Ningún conector coincide.",
  "connectors.browse.none": "Todavía no hay más conectores que mostrarle.",
  "connectors.tile.connected": "Conectado",
  "connectors.how.signIn": "Usted inicia sesión",
  "connectors.how.key": "Usted introduce una clave",
  "connectors.how.none": "Sin inicio de sesión",
  "connectors.level.on": "Activado",
  "connectors.level.off": "Desactivado",
  "connectors.level.ask": "Preguntarme antes",
  "connectors.level.alone": "Por su cuenta",
  "connectors.read.title": "Leer",
  "connectors.read.help": "Lo que los agentes pueden consultar. Leer nunca cambia nada.",
  "connectors.read.none": "Nada que leer aquí.",
  "connectors.change.title": "Cambiar",
  "connectors.change.help":
    "Lo que los agentes pueden escribir. Empieza bajo: solo lo que es fácil de deshacer.",
  "connectors.change.none": "Los agentes no cambian nada aquí.",
  "connectors.change.deleteOff": "Eliminar siempre está desactivado",
  "connectors.change.aloneNote":
    '"Por su cuenta" solo aparece donde su responsable en Mezonas lo configuró con usted. Siempre puede volver atrás.',
  "connectors.row.tools": { one: "{count} herramienta", other: "{count} herramientas" },
  "connectors.row.scope": "Solo: {scope}",
  "connectors.row.needs": "{names} lo necesita",
  "connectors.row.toolsTitle": "Herramientas",
  "connectors.row.noTools": "Ninguna herramienta lo usa todavía.",
  "connectors.row.agentsTitle": "Agentes",
  "connectors.row.noAgents": "Ningún agente lo usa.",
  "connectors.row.uses": "lo usa",
  "connectors.row.needsIt": "lo necesita",
  "connectors.connectAnother": "Conectar otra",
  "connectors.connectedByYou": "Conectado por usted",
  "connectors.agentsCan": "Lo que pueden hacer los agentes",
  "connectors.start.title": "Lo que podrá hacer una vez conectado",
  "connectors.start.admin": "Lo conecta un administrador de su empresa.",
  "connectors.start.personal": "Cualquier persona de su equipo puede conectar la suya.",
  "connectors.start.later": "Puede cambiar todo esto después de conectar.",
  "connectors.details.show": "Inicio de sesión y acceso de cada agente",
  "connectors.details.hide": "Ocultar inicio de sesión y acceso",
  "connectors.for.has": "{agent} tiene lo que necesita aquí",
  "connectors.for.allowedSome": "Permitido lo posible para {agent}",
  "connectors.for.unresolved": "Aún necesita a una persona: {needs}",
  "connectors.for.allowedByYou":
    "Permitido por usted ahora mismo. Aparece en el historial de este conector.",
  "connectors.for.needsThis": "{agent} lo necesita",
  "connectors.for.needsMore": {
    one: "{agent} necesita {count} cosa más aquí",
    other: "{agent} necesita {count} cosas más aquí",
  },
  "connectors.for.connectTurnsOn":
    "Al conectar se activa lo que {agent} necesita, preguntándole antes.",
  "connectors.for.asks": "Cada uno sigue esperando su aprobación antes de escribirse.",
  "connectors.for.ours": "Su responsable en Mezonas hace el resto: {words}",
  "connectors.for.adminAllows": "Un administrador de su empresa puede permitirlo.",
  "connectors.for.allow": "Permitir lo que {agent} necesita",
  "connectors.usedBy.title": "Lo usan",
  "connectors.usedBy.none": "Ningún agente usa esta conexión todavía.",
  "connectors.usedBy.ready": "Tiene lo que necesita",
  "connectors.usedBy.needsCount": { one: "Necesita {count}", other: "Necesita {count}" },
  "connectors.usedBy.needs": "Necesita: {needs}",
  "connectors.history.title": "Historial",
  "connectors.history.none": "Todavía no hay cambios.",
  "connectors.history.system": "Configuración",
  "connectors.history.fromRequest": "aprobado a partir de la solicitud de Mezonas",
  "connectors.history.underGoAhead": "con su permiso del {date}",
  "connectors.history.all": { one: "Ver los {count}", other: "Ver los {count}" },
  "connectors.history.fewer": "Ver menos",
  "connectors.may.title": "Cambios de Mezonas",
  "connectors.may.help":
    "Cuánto puede cambiar aquí su responsable en Mezonas sin preguntarle cada vez.",
  "connectors.may.ask": "Preguntarme cada vez",
  "connectors.may.askHelp":
    "Cada cambio que deja a los agentes hacer más llega a su Bandeja para aprobarlo.",
  "connectors.may.needs": "Permitir lo que los agentes necesitan",
  "connectors.may.needsHelp":
    "Mezonas puede activar aquí lo que sus agentes necesitan, preguntándole antes de cada escritura. Todo lo demás sigue llegándole a usted.",
  "connectors.may.any": "Permitir cualquier cambio",
  "connectors.may.anyHelp":
    'Mezonas puede cambiar cualquier fila y la configuración de esta herramienta, hasta "Preguntarme antes".',
  "connectors.may.howLong": "Durante cuánto tiempo",
  "connectors.may.untilOff": "Hasta que lo desactive",
  "connectors.may.days30": "Durante 30 días",
  "connectors.may.setUntil": "Lo configuró {name} el {date}, hasta el {until}.",
  "connectors.may.setUntilOff": "Lo configuró {name} el {date}, hasta que lo desactive.",
  "connectors.may.ended":
    "Lo que permitió {name} terminó el {date}: Mezonas vuelve a preguntarle cada vez.",
  "connectors.may.note":
    'Se le avisa de cada cambio y puede deshacer cualquiera aquí. "Por su cuenta" siempre necesita su sí.',
  "connectors.may.adminOnly": "Solo un administrador de su empresa puede cambiarlo.",
  "connectors.request.title": "Mezonas pide cambiar el acceso a {tool}",
  "connectors.request.forAgent": "Para {agent}",
  "connectors.request.askedBy": "lo pide {name}, su responsable en Mezonas",
  "connectors.request.why": "Por qué",
  "connectors.request.to": "pasa a",
  "connectors.request.approved": "Aprobado",
  "connectors.request.declined": "Rechazado",
  "connectors.request.replaced": "Reemplazado",
  "connectors.request.expired": "Caducado",
  "connectors.request.withdrawn": "Retirado",
  "connectors.request.answered": "Respondido",
  "connectors.request.outOfDate": "Desactualizado",
  "connectors.request.outOfDateWords":
    "Desactualizado: esta conexión cambió desde que Mezonas lo pidió, así que aprobarlo no cambiaría nada. Su responsable le enviará uno nuevo.",
  "connectors.request.nothingUntil": "No cambia nada hasta que lo apruebe.",
  "connectors.request.ends": "Termina el {date} si nadie responde.",
  "connectors.request.note": "Una nota de respuesta (opcional)",
  "connectors.request.addNote": "Añadir una nota",
  "connectors.request.approve": "Aprobar",
  "connectors.request.decline": "Rechazar",
  "connectors.request.approvedNow":
    "Aprobado por usted ahora mismo. Aparece en el historial de {tool} con la solicitud.",
  "connectors.request.declinedNow":
    "Rechazado por usted ahora mismo. No cambió nada; se avisa a su responsable.",
  "connectors.request.closed": "Esta solicitud ya no está abierta.",
  "connectors.request.answeredBy": "Respondido por {name}",
  "connectors.request.adminAnswers": "Responde un administrador de su empresa.",
  "connectors.request.openPage": "Abrir {tool}",
  "connectors.notice.tightened": "{name} hizo {tool} más seguro. Se aplicó al momento.",
  "connectors.notice.authorized": "{name} cambió {tool} con su permiso.",
  "connectors.notice.underNeeds":
    "Usted permitió a Mezonas hacer los cambios que necesitan los agentes en {tool}, {date}.",
  "connectors.notice.underAny":
    "Usted permitió a Mezonas hacer cualquier cambio en {tool}, {date}.",
  "connectors.notice.undo": "Deshacerlo o cambiarlo en la página de {tool}",
  "agent.reachReady": "Listo",
  "agent.reachNeeds": "Necesita algo",

  // ── setup: people ── Getting started: chapters and Your people (SU2)
  "setup.trial.title": "Antes de la prueba de cada agente",
  "setup.trial.hint": "Lo que falta y a quién se espera",
  "setup.left": { one: "Falta 1", other: "Faltan {count}" },
  "setup.ready": "Listo para su prueba",
  "setup.who.you": "usted",
  "setup.minutes": {
    one: "Falta alrededor de un minuto. Puede parar cuando quiera y seguir aquí.",
    other: "Faltan unos {count} minutos. Puede parar cuando quiera y seguir aquí.",
  },
  "setup.chapters": "Capítulos",
  "setup.chapters.hint": "En cualquier orden",
  "setup.chapter.business": "Su negocio",
  "setup.chapter.tools": "Sus herramientas",
  "setup.chapter.people": "Su equipo",
  "setup.chapter.see": "Véalo funcionar",
  "setup.chapter.live": "Ponerlo en marcha",
  "setup.chapter.business.about": "Las preguntas sobre cómo trabaja y las de cada agente.",
  "setup.chapter.tools.about":
    "Conecte las herramientas en las que trabajan los agentes. Usted inicia sesión en la página de cada una.",
  "setup.chapter.people.about": "Quién aprueba, quién responde y a quién se le avisa.",
  "setup.chapter.see.about":
    "Lea cada paso con sus propios nombres y luego pruébelo con algo real.",
  "setup.chapter.live.about":
    "Firme su alcance. Luego, una prueba de dos semanas en la que usted firma cada cambio.",
  "setup.state.done": "Hecho",
  "setup.state.open": "{done} de {total}",
  "setup.state.notStarted": "Sin empezar",
  "setup.state.notNeeded": "Nada que hacer",
  "setup.frame.eyebrow": "Capítulo {n} de 5",
  "setup.frame.back": "Volver a Primeros pasos",
  "setup.frame.next": "Siguiente: {chapter}",
  "setup.people.intro":
    "Completamos lo que nos dijo; revise cada uno. Las aprobaciones siguen activas: esto decide quién firma, no si se firma.",
  "setup.people.kind.signs": "Firma",
  "setup.people.kind.answers": "Responde",
  "setup.people.kind.told": "Recibe avisos",
  "setup.people.kind.reached": "Contactado",
  "setup.people.checked": "Revisado",
  "setup.people.toCheck": "Por revisar",
  "setup.people.weThink": "Creemos que: {names}, por su respuesta «{from}».",
  "setup.people.yes": "Sí",
  "setup.people.change": "Cambiar",
  "setup.people.backup": "Si no está",
  "setup.people.add": "Agregar a alguien",
  "setup.people.addBackup": "Agregar un suplente",
  "setup.people.remove": "Quitar a {name}",
  "setup.people.choose": "Elija a alguien",
  "setup.people.signsIn": "Inicia sesión",
  "setup.people.notJoined": "Invitado, aún no ha iniciado sesión",
  "setup.people.viewer": "Solo puede ver",
  "setup.people.byEmail": "Avisado por correo",
  "setup.people.you": "Usted",
  "setup.people.nobody": "Nadie todavía. Hasta que elija, le llega a su administrador.",
  "setup.people.inviteNew": "¿Alguien nuevo? Invítelo primero en Equipo.",
  "setup.people.adminOnly": "Su administrador completa estos puestos.",
  "setup.people.matrix": "Vea quién hace qué en el procedimiento de {agent}",
  "setup.people.looksRight": "Está bien",
  "setup.people.confirmed": "Revisado por {name}",
  "setup.people.none": "Sus agentes aún no necesitan a nadie asignado.",
  "setup.people.notSigner": "Solo puede ver, así que no puede aprobar. Cámbielo en Equipo.",
  // (end setup: people)

  // ── setup: tools ── Getting started: Your tools (SU3)
  "setup.tools.intro":
    "Los agentes trabajan en sus propias cuentas. Usted inicia sesión en la página de cada herramienta; nunca vemos una contraseña.",
  "setup.tools.none": "Sus agentes todavía no necesitan ninguna herramienta.",
  "setup.tools.adminOnly": "Su administrador las conecta y las revisa.",
  "setup.tools.usedBy": "La usa {agents}",
  "setup.tools.connected": "Conectada",
  "setup.tools.waitingYou": "Esperando por usted",
  "setup.tools.waitingOn": "Esperando a {name}",
  "setup.tools.account": "Inició sesión en {account}. ¿Es la empresa que deben usar los agentes?",
  "setup.tools.accountChecked": "Inició sesión en {account}. Los agentes usan esa empresa.",
  "setup.tools.yes": "Sí",
  "setup.tools.different": "Otra empresa",
  "setup.tools.checked": "Revisado",
  "setup.tools.reads": "Leeremos",
  "setup.tools.changes": "Podemos cambiar",
  "setup.tools.never": "Nunca",
  "setup.tools.nothing": "Nada",
  "setup.tools.asksFirst": "Le preguntamos antes, cada vez.",
  "setup.tools.access": "Ver y ajustar lo que pueden hacer los agentes en {tool}",
  "setup.tools.whoSignsIn": "¿Quién inicia sesión en {tool}?",
  "setup.tools.connect": "Yo: conectar {tool}",
  "setup.tools.someoneElse": "Otra persona",
  "setup.tools.sendTo": "Enviar solo esta tarjeta a",
  "setup.tools.choose": "Elija a alguien",
  "setup.tools.send": "Enviar",
  "setup.tools.asked": "Se lo pedimos a {name}. Está en su bandeja.",
  "setup.tools.askedYou": "Le pidieron que conecte esta.",
  "setup.tools.adminConnects": "Su administrador la conecta.",
  "setup.tools.cannotConnect":
    "Solo un administrador puede conectar {tool}. Hágalo administrador en Equipo o conéctela usted.",
  "setup.tools.noOne": "Todavía no hay nadie más en su equipo. Invítelo primero en Equipo.",
  "setup.tools.lookTitle": "Lo que vemos en {tool}",
  "setup.tools.lookHint":
    "Contado a partir de sus registros, no supuesto. Revise cada uno y los agentes parten de ahí.",
  // (end setup: tools)

  // ── setup: see ── Getting started: See it work (SU4, SU5)
  "setup.see.none": "Ahora no se está preparando ningún agente.",
  "setup.see.pick": "Elija un agente para ver cómo trabaja.",
  "setup.see.agents": "Agentes en preparación",
  "setup.see.intro":
    "Cómo hará {name} el trabajo, con su gente y sus herramientas. Díganos en cualquier paso que no sea como lo hacen ustedes.",
  "setup.see.readOnly":
    "Puede leer cómo trabaja. Alguien de su equipo que pueda firmar dice qué está bien y lo prueba.",
  "setup.see.steps": "Cómo trabaja",
  "setup.see.noSteps": "Todavía no hay pasos que leer.",
  "setup.see.person": "Persona",
  "setup.see.who": "Quién: {name}",
  "setup.see.asksFirst": "Pregunta antes a {names}",
  "setup.see.told": "Avisa a {names}",
  "setup.see.otherwise": "En otro caso",
  "setup.see.looksRight": "Está bien",
  "setup.see.lookedRight": "Está bien",
  "setup.see.lookedRightBy": "Está bien · {name}",
  "setup.see.different": "Lo hacemos de otra forma",
  "setup.see.differentLabel": "¿Cómo lo hacen ustedes?",
  "setup.see.differentHint": "Con sus propias palabras. Nada cambia hasta que vea el cambio.",
  "setup.see.sendTo": "Enviar a {lead}",
  "setup.see.youSaid": "Usted dijo: «{text}»",
  "setup.see.withLead": "{lead} se encarga. Le mostraremos el cambio antes de usarlo.",
  "setup.see.withUs": "Nos encargamos. Le mostraremos el cambio antes de usarlo.",
  "setup.see.request": "Solicitud n.º {number}",
  "setup.see.asked": "Enviado",
  "setup.see.try.title": "Pruébelo con uno real",
  "setup.see.try.hint":
    "Una prueba: no se escribe nada en sus herramientas y no se pregunta a nadie",
  "setup.see.try.left": {
    one: "Le queda 1 de {max} pruebas.",
    other: "Le quedan {count} de {max} pruebas.",
  },
  "setup.see.try.usedUp": "Pídanos otra si la necesita.",
  "setup.see.try.usedUpLead": "Pida otra a {lead} si la necesita.",
  "setup.see.try.wait": "Hay una prueba en curso. La siguiente puede empezar cuando termine.",
  "setup.see.try.none":
    "Todavía no hay nada con qué probarlo. Cuando llegue un documento con el que trabaje, aparecerá aquí.",
  "setup.see.try.from": "De {from}, {when}",
  "setup.see.try.this": "Probar con este",
  "setup.see.try.badge": "Prueba · nada escrito ni enviado",
  "setup.see.try.status.running": "En curso",
  "setup.see.try.status.done": "Terminada",
  "setup.see.try.status.failed": "Se detuvo",
  "setup.see.try.starting": "Empezando. Los pasos aparecen aquí a medida que avanza.",
  "setup.see.try.state.done": "Hecho",
  "setup.see.try.state.running": "Trabajando",
  "setup.see.try.state.waiting": "Esperaría aquí",
  "setup.see.try.state.skipped": "Omitido",
  "setup.see.try.state.failed": "No funcionó",
  "setup.see.try.right": "Correcto",
  "setup.see.try.notRight": "No es correcto porque…",
  "setup.see.try.because": "¿Qué debería haber hecho?",
  "setup.see.try.saidRight": "Usted dijo: correcto",
  "setup.see.try.saidNotRight": "Usted dijo: no es correcto.",
  // (end setup: see)

  // ── setup: live ── Getting started: Go live (SU6)
  "setup.live.none": "Ningún agente espera para ponerse en marcha.",
  "setup.live.pick":
    "Cada agente tiene su propio alcance y se firma por separado. Elija uno para leerlo y firmarlo.",
  "setup.live.signed": "Firmado",
  "setup.live.toSign": "Por firmar",
  "setup.live.agents": "Sus agentes",
  "setup.live.others": "Sus otros agentes",
  "setup.live.signOff": "Aprobación de {agent}",
  "setup.live.eyebrow": "Alcance · {agent} · versión {version}",
  "setup.live.does": "Qué hace",
  "setup.live.reads": "Qué lee",
  "setup.live.changes": "Qué puede cambiar",
  "setup.live.signs": "Quién firma",
  "setup.live.answers": "Quién responde",
  "setup.live.choices": "Sus elecciones",
  "setup.live.open": "Aún pendiente",
  "setup.live.nothing": "Nada",
  "setup.live.waiting": "Esperando su firma",
  "setup.live.waitingAdmin": "Esperando a su administrador",
  "setup.live.yourScope": "Su alcance",
  "setup.live.ready": "Su {agent} está listo para su prueba.",
  "setup.live.signBody": "Firme el alcance de arriba y {lead} inicia la prueba.",
  "setup.live.adminSigns": "Su administrador firma el alcance. Luego {lead} inicia la prueba.",
  "setup.live.signedBy": "Firmado por {name} el {date}. {lead} inicia la prueba.",
  "setup.live.signedOlder":
    "Se firmó la versión {version}. Esta versión cambió, así que necesita otra firma.",
  "setup.live.yourLead": "su responsable",
  "setup.live.checkedBy": "Revisado por {lead}, su responsable",
  "setup.live.sign": "Firmar",
  "setup.live.next": "Pasos para ponerlo en marcha",
  "setup.live.next.sign": "Firmar el alcance",
  "setup.live.next.signYou": "Usted lo firma arriba.",
  "setup.live.next.signAdmin": "Su administrador lo firma.",
  "setup.live.next.signedBy": "Firmado por {name}.",
  "setup.live.next.you": "Usted",
  "setup.live.next.start": "Iniciar la prueba",
  "setup.live.next.startBody": "{lead} inicia la prueba. Nunca empieza sola.",
  "setup.live.next.trial": "Prueba de al menos {days} días",
  "setup.live.next.trialBody":
    "Usted firma cada cambio en su escritorio antes de que se haga. Si algo está mal, dígalo en el elemento.",
  "setup.live.next.after": "Puesta en marcha",
  "setup.live.next.afterBody":
    "Al final de la prueba, usted aprueba su puesta en marcha, o la prueba sigue. Las aprobaciones siguen activas salvo que usted las cambie.",
  "setup.live.fromCall": "De nuestra llamada: revíselo, por favor",
  // (end setup: live)
  // §1.216: books health
  "books.title": "Salud de la contabilidad",
  "books.subtitle": "Lo que encontramos en su QuickBooks, primero lo de más dinero.",
  "books.none": "Conecte QuickBooks y revisaremos su contabilidad aquí.",
  "books.syncing":
    "Revisamos su contabilidad cuando termine la primera sincronización de QuickBooks.",
  "books.asOf": "Al {day}",
  "books.since": "con registros desde el {day}",
  "books.allClean": "Todas las revisiones salieron limpias.",
  "books.clean": "Nada encontrado en: {checks}.",
  "books.fixedBy": "Lo resuelve {area}",
  "books.on": "Activado",
  "books.off": "Sin activar",
  "books.examples": "Ejemplos",
  "books.check.unreconciled_accounts": "Cuentas sin conciliar",
  "books.check.uncategorized": "Transacciones sin categoría",
  "books.check.duplicate_vendors": "Proveedores duplicados",
  "books.check.duplicate_bills": "Facturas duplicadas",
  "books.check.receivables_aging": "Facturas de clientes vencidas",
  "books.check.payables_aging": "Facturas de proveedores vencidas",
  "books.check.negative_balances": "Saldos bajo cero",
  "books.check.undeposited_funds": "Fondos sin depositar",
  "books.check.price_drift": "Precios de proveedores al alza",
  // (end books health)
  // §1.232: the Close pack
  "close.title": "Cierre de mes",
  "close.description": "La lista de cada mes, sus asientos y su aprobación final.",
  "close.empty": "Todavía no se ha revisado ningún mes.",
  "close.notChecked": "Este mes todavía no se ha revisado.",
  "close.loading": "Cargando el cierre…",
  "close.month": "Mes",
  "close.periodOf": "Del {start} al {end}",
  "close.status.signed_off": "Cerrado",
  "close.ready": "Listo para cerrar",
  "close.linesOpen": "Líneas abiertas: {count}",
  "close.signedOffBy": "Cerrado por {name} el {day}",
  "close.checklist": "Lista de cierre",
  "close.entries": "Asientos de diario",
  "close.noEntries": "No hay asientos este mes.",
  "close.item.open": "Abierta",
  "close.item.done": "Hecha",
  "close.item.waived": "Dispensada",
  "close.waivedBecause": "Dispensada: {note}",
  "close.waive": "Dispensar",
  "close.waiveReason": "Por qué puede quedar abierta",
  "close.unwaive": "Retirar la dispensa",
  "close.reject": "Rechazar",
  "close.date": "Fecha",
  "close.entry": "Asiento",
  "close.amount": "Importe",
  "close.statusCol": "Estado",
  "close.kind.accrual": "Devengo",
  "close.kind.reversal": "Reversión",
  "close.kind.recurring": "Recurrente",
  "close.debit": "Debe",
  "close.credit": "Haber",
  "close.entry.proposed": "En espera",
  "close.entry.rejected": "Rechazado",
  "close.entry.posted": "Registrado",
  "close.entry.failed": "Falló",
  "close.entry.superseded": "Reemplazado",
  "close.entry.waitingSignature": "Esperando una firma",
  "close.signOff": "Cerrar el mes",
  "close.signOffNote": "Una nota para el registro (opcional)",
  // (end close)
  // Plan entry §1.233: the AP pack's Bills to pay and its approve-to-pay card.
  "ap.bills.title": "Facturas por pagar",
  "ap.bills.description":
    "Las facturas de proveedores de cada semana para aprobar, comparadas con sus pedidos. Aquí no se paga nada.",
  "ap.list.loading": "Cargando las facturas…",
  "ap.list.empty": "No hay facturas en la lista de esta semana.",
  "ap.list.heading": {
    one: "{count} factura para el {day}:",
    other: "{count} facturas para el {day}:",
  },
  "ap.list.needsYou": {
    one: "{count} le necesita",
    other: "{count} le necesitan",
  },
  "ap.list.needsYouTitle": "Le necesitan",
  "ap.list.ready": "Listas para aprobar: {amount}",
  "ap.list.approved": "Aprobadas: {amount}",
  "ap.list.approveReady": "Aprobar las facturas listas",
  "ap.list.decided": "Decididas",
  "ap.list.done": "Listo por esta semana",
  "ap.list.week": "Semana",
  "ap.list.weekOf": "Semana del {day}",
  "ap.status.open": "Por decidir",
  "ap.status.approved": "Aprobada",
  "ap.status.held": "En espera",
  "ap.status.rejected": "Rechazada",
  "ap.bill.due": "Vence el {day}",
  "ap.bill.order": "Pedido {reference}",
  "ap.bill.noOrder": "Sin pedido",
  "ap.bill.account": "Cuenta",
  "ap.bill.chooseAccount": "Elija una cuenta",
  "ap.bill.take": "Usar {account}",
  "ap.bill.confirmOrder": "Es este pedido",
  "ap.bill.notThisOrder": "No es este pedido",
  "ap.bill.received": "Marcar el pedido como recibido",
  "ap.bill.note": "Por qué (para poner en espera, rechazar o aprobar una factura marcada)",
  "ap.bill.approve": "Aprobar",
  "ap.bill.hold": "Poner en espera",
  "ap.bill.reject": "Rechazar",
  "ap.flag.duplicate": "Duplicada",
  "ap.flag.possible_duplicate": "Posible duplicado",
  "ap.flag.price_over_order": "Precio por encima del pedido",
  "ap.flag.price_under_order": "Precio por debajo del pedido",
  "ap.flag.unit_not_compared": "Otra unidad, no comparada",
  "ap.flag.qty_over_order": "Más facturado que pedido",
  "ap.flag.qty_over_received": "Más facturado que recibido",
  "ap.flag.not_received": "No marcado como recibido",
  "ap.flag.amount_differs": "El total difiere del pedido",
  "ap.flag.no_order": "Sin orden de compra",
  "ap.flag.order_to_confirm": "Pedido por confirmar",
  "ap.flag.uncoded": "Líneas sin cuenta",
  "ap.flag.read_again": "Leída de nuevo",
  "ap.flag.other": "Aviso",
  // ── Sandbox (docs/plan.md §1.243) ──
  "nav.sandbox": "Entorno de pruebas",
  "sandbox.title": "Entorno de pruebas",
  "sandbox.intro":
    "Ejecute uno de sus agentes con sus propios datos y vea lo que haría. No se escribe nada en sus herramientas y no se envía nada.",
  "sandbox.use": { one: "1 de {max} ejecuciones hoy.", other: "{count} de {max} ejecuciones hoy." },
  "sandbox.usedUp": "Eso es todo por hoy. Mañana puede ejecutar más.",
  "sandbox.readOnly":
    "Solo quienes pueden firmar pueden iniciar una ejecución. Aquí puede leer las ejecuciones.",
  "sandbox.agents": "Agentes",
  "sandbox.noAgents": "Aún no hay agentes que ejecutar aquí.",
  "sandbox.running":
    "{name} se está ejecutando en el entorno de pruebas. La siguiente ejecución puede empezar cuando termine.",
  "sandbox.documents": "Con un documento reciente",
  "sandbox.forms": "Con un formulario",
  "sandbox.nothing":
    "Aún no hay nada con qué ejecutarlo. Cuando llegue un documento con el que trabaja, aparecerá aquí.",
  "sandbox.runOn": "Ejecutar con este",
  "sandbox.start": "Ejecutar en el entorno de pruebas",
  "sandbox.starting": "Iniciando…",
  "sandbox.runs": "Ejecuciones recientes",
  "sandbox.noRuns": "Aún no hay ejecuciones de prueba.",
  "sandbox.by": "Por {name}",
  "sandbox.changes": { one: "1 cambio", other: "{count} cambios" },
  "sandbox.messages": { one: "1 mensaje", other: "{count} mensajes" },
  "sandbox.status.running": "En curso",
  "sandbox.status.done": "Terminada",
  "sandbox.status.failed": "No terminó",
  "sandbox.run.notWritten":
    "Una ejecución de prueba. No se escribió nada en sus herramientas y no se envió nada.",
  "sandbox.run.steps": "Pasos",
  "sandbox.run.starting": "Empezando. Los pasos aparecen aquí a medida que avanza.",
  "sandbox.step.done": "Hecho",
  "sandbox.step.running": "Trabajando",
  "sandbox.step.waiting": "Esperaría aquí",
  "sandbox.step.skipped": "Omitido",
  "sandbox.step.failed": "No funcionó",
  "sandbox.run.would": "Lo que haría",
  "sandbox.run.wouldHint": "Nada de esto se escribió ni se envió.",
  "sandbox.run.noChanges": "No cambiaría nada en sus herramientas.",
  "sandbox.run.notices": "Avisos que enviaría",
  "sandbox.notice.to": "Para {to}",
  "sandbox.channel.email": "Correo",
  "sandbox.channel.sms": "SMS",
  "sandbox.channel.whatsapp": "WhatsApp",
  "sandbox.channel.voice": "Llamada",
  "sandbox.channel.other": "Mensaje",
  "sandbox.change.email": "Correo para {to}",
  "sandbox.change.sms": "SMS para {to}",
  "sandbox.change.whatsapp": "Mensaje de WhatsApp para {to}",
  "sandbox.change.voice": "Llamada a {to}",
  "sandbox.change.other": "Mensaje para {to}",
  "sandbox.change.aContact": "un contacto",
  "sandbox.change.notWritten": "No escrito",
  "sandbox.change.step": "Paso: {name}",
  "sandbox.message.from": "De",
  "sandbox.message.to": "Para",
  "sandbox.message.subject": "Asunto",
  "sandbox.message.noSubject": "(sin asunto)",
  "sandbox.message.noText": "(sin texto)",
  "sandbox.message.attachments": { one: "1 adjunto", other: "{count} adjuntos" },
  "sandbox.record.field": "Campo",
  "sandbox.record.before": "Ahora",
  "sandbox.record.after": "Quedaría",
  "sandbox.record.empty": "(vacío)",
  "sandbox.send.button": "Enviármelo",
  "sandbox.list.title": "Sus agentes",
  "sandbox.list.intro":
    "Pruebe un agente, cambie lo que le corresponde, y publíquelo. Una prueba nunca escribe en sus herramientas y solo envía a las personas de prueba que elija.",
  "sandbox.filter.show": "Mostrar",
  "sandbox.filter.all": "Todos {count}",
  "sandbox.filter.waiting": "Por publicar {count}",
  "sandbox.filter.live": "Activos {count}",
  "sandbox.filter.supervisor": "Supervisor",
  "sandbox.filter.allSupervisors": "Todos los supervisores",
  "sandbox.filter.none": "Ningún agente coincide.",
  "sandbox.col.agent": "Agente",
  "sandbox.col.supervisor": "Supervisor",
  "sandbox.col.stands": "Dónde está",
  "sandbox.col.lastTest": "Última prueba",
  "sandbox.col.action": "Acción",
  "sandbox.state.draft": "Borrador",
  "sandbox.state.live": "Activo",
  "sandbox.state.waiting": "Cambios pendientes",
  "sandbox.state.new": "Aún no publicado",
  "sandbox.state.version": "Versión {number}",
  "sandbox.test.none": "Sin probar",
  "sandbox.test.noneOf": "Versión {number}",
  "sandbox.test.passed": "Superada",
  "sandbox.test.failed": "No terminó",
  "sandbox.test.running": "En curso",
  "sandbox.action.fix": "Corregir",
  "sandbox.action.test": "Probar",
  "sandbox.action.open": "Abrir",
  "sandbox.action.publish": "Publicar",
  "sandbox.noSupervisor": "Aún sin supervisor",
  "sandbox.publish.who": "Pueden publicar sus administradores y su responsable de Mezonas.",
  "sandbox.agent.publish": "Publicar la versión {number}",
  "sandbox.agent.supervisedBy": "Supervisado por {name}",
  "sandbox.agent.liveKeeps": "La versión activa sigue funcionando hasta que publique.",
  "sandbox.agent.draftWrites": "Aún no publicado. Pruébelo aquí y luego publíquelo.",
  "sandbox.agent.isLive": "Activo. Pruébelo aquí cuando quiera.",
  "sandbox.agent.publishNeedsTest": "Publique cuando una prueba de esta versión se supere.",
  "sandbox.agent.steps": "Pasos",
  "sandbox.agent.test": "Hacer una prueba",
  "sandbox.agent.runTest": "Hacer la prueba",
  "sandbox.agent.tests": "Pruebas",
  "sandbox.agent.settings": "Sus ajustes",
  "sandbox.agent.settingsHint":
    "Cambie quién aprueba, a quién contacta y los ajustes que su responsable le abrió. Para lo demás, pregunte en un paso.",
  "sandbox.agent.agentSettings": "Ajustes del agente",
  "sandbox.agent.approvers": "Aprobadores",
  "sandbox.agent.cantStart":
    "Este agente empieza con un horario o desde otra herramienta, así que no se inicia aquí. Pida a su responsable que lo pruebe.",
  "sandbox.data.title": "Datos de prueba",
  "sandbox.data.recent": "Un documento reciente",
  "sandbox.data.upload": "Subir un archivo",
  "sandbox.data.form": "Rellenar el formulario",
  "sandbox.data.makeUp": "Inventar datos",
  "sandbox.data.notes": "Cómo deben ser los datos (opcional)",
  "sandbox.data.making": "Inventando…",
  "sandbox.data.madeDocument":
    "Inventado {name}. Lo estamos leyendo. Haga la prueba en un momento.",
  "sandbox.data.madeForm":
    "Rellenamos el formulario con datos inventados. Revíselo y haga la prueba.",
  "sandbox.data.uploaded": "Subido {name}.",
  "sandbox.data.uploadHint":
    "Un PDF o una imagen. Se guarda solo para pruebas, así que ningún agente empieza con él.",
  "sandbox.data.refused": "Ese archivo no sirve. Use un PDF o una imagen.",
  "sandbox.people.title": "Personas de prueba",
  "sandbox.people.hint":
    "Correos, mensajes y llamadas van solo a las personas que elija aquí. Los demás se retienen y se muestran.",
  "sandbox.people.pick": "Elegir de sus contactos",
  "sandbox.people.name": "Nombre",
  "sandbox.people.address": "Correo o teléfono",
  "sandbox.people.add": "Añadir",
  "sandbox.people.none": "Nadie todavía. Los mensajes se retienen y se muestran.",
  "sandbox.people.remove": "Quitar a {name}",
  "sandbox.send.toEmail": "Desde su propio buzón a {to}, y a nadie más.",
  "sandbox.send.toSms": "Desde su propio número a {to}, y a nadie más.",
  "sandbox.sent.by": "Enviado a {name}, {when} ({to}).",
  "sandbox.sent.at": "Enviado, {when} ({to}).",
  "error.sandbox_running":
    "Este agente se está ejecutando en el entorno de pruebas. Espere a que termine.",
  "error.sandbox_limit": "Ha usado las ejecuciones de prueba de hoy. Inténtelo de nuevo mañana.",
  // §1.243: lockdown, the locked page and locking your own account.
  "error.client_locked":
    "Esta cuenta está bloqueada mientras revisamos un posible problema de seguridad. Nos pondremos en contacto con usted.",
  "lockdown.title": "Su cuenta está bloqueada",
  "lockdown.ours":
    "Hemos bloqueado su cuenta mientras revisamos un posible problema de seguridad. Sus agentes están detenidos y nada lee ni cambia sus herramientas hasta que se desbloquee. Nos pondremos en contacto con usted en 24 horas.",
  "lockdown.yours":
    "Su equipo bloqueó esta cuenta el {when}. Sus agentes están detenidos y nada lee ni cambia sus herramientas hasta que se desbloquee.",
  "lockdown.reason": "Motivo: {reason}",
  "lockdown.contact": "¿Preguntas? Responda a nuestro correo o pregunte a su contacto en Mezonas.",
  "lockdown.noteLabel": "Qué pasó (lo vemos nosotros)",
  "lockdown.unlock": "Desbloquear nuestra cuenta",
  "lockdown.unlocking": "Desbloqueando…",
  "lockdown.unlockFailed": "No pudimos desbloquearla. Inténtelo de nuevo.",
  "lockdown.resume":
    "Nada se reinicia solo. Una vez desbloqueada, vuelva a iniciar lo que necesite.",
  "lockdown.settingsTitle": "Bloquear nuestra cuenta",
  "lockdown.settingsBody":
    "Si cree que alguien tiene su acceso o el de una herramienta, bloquee su cuenta. Sus agentes se detienen de inmediato, nada lee ni cambia sus herramientas y su equipo ve una página de cuenta bloqueada hasta que usted o nosotros la desbloqueemos.",
  "lockdown.reasonLabel": "Qué pasó",
  "lockdown.lock": "Bloquear nuestra cuenta",
  "lockdown.locking": "Bloqueando…",
  "lockdown.lockFailed": "No pudimos bloquearla. Inténtelo de nuevo.",
  // ── Preparar un agente (docs/agent-setup-plan.md AS5) ──
  "agentSetup.title": "Preparar {agent}",
  "agentSetup.sub": {
    one: "1 cosa, unos {minutes} minutos. En cualquier orden; puede parar y seguir aquí.",
    other: "{count} cosas, unos {minutes} minutos. En cualquier orden; puede parar y seguir aquí.",
  },
  "agentSetup.subDone": "Todo lo que necesita de usted está hecho.",
  "agentSetup.leadAsk":
    "Casi todo es quién hace qué. Pregunte a Sloan sobre cualquier cosa que no esté clara.",
  "agentSetup.lead": "{name}, su responsable en Mezonas",
  "agentSetup.readOnly": "Su administrador responde a estos puntos. Puede ver cómo va cada uno.",
  "agentSetup.tickHint": "Marque puntos para enviarlos a otra persona.",
  "agentSetup.ticked": { one: "1 punto marcado.", other: "{count} puntos marcados." },
  "agentSetup.tick": "Enviar «{item}» a otra persona",
  "agentSetup.sendThese": "Enviar estos",
  "agentSetup.send": "Enviar a otra persona",
  "agentSetup.later": "Más tarde",
  "agentSetup.done": "Hecho",
  "agentSetup.next": "Siguiente",
  "agentSetup.group.trial": "Antes de la prueba",
  "agentSetup.group.live": "Antes de ponerlo en marcha",
  "agentSetup.group.optional": "Opcional",
  "agentSetup.left": "Faltan {left} de {total}",
  "agentSetup.holdsNothing": "No detiene nada",
  "agentSetup.minutes": { one: "Alrededor de 1 minuto", other: "Alrededor de {count} minutos" },
  "agentSetup.adminOnly": "Solo su administrador puede completarlo",
  "agentSetup.allDone": "Todo lo de antes de la prueba está hecho.",
  "agentSetup.someone": "alguien de su equipo",
  "agentSetup.state.done": "Hecho",
  "agentSetup.state.doneBy": "Hecho por {name}, {date}",
  "agentSetup.state.doneByName": "Hecho por {name}",
  "agentSetup.state.us": "De nuestra llamada: revíselo, por favor",
  "agentSetup.state.platform": "Lo configuramos nosotros",
  "agentSetup.state.notNeeded": "No hace falta",
  "agentSetup.state.waiting": "Esperando a {name}",
  "agentSetup.state.waitingSince": "Esperando a {name} · pedido el {date}",
  "agentSetup.connect": "Conectar",
  "agentSetup.account.yes": "Sí, somos nosotros",
  "agentSetup.account.change": "No, cambiarla",
  "agentSetup.pickPeople": "Elegir personas",
  "agentSetup.senders.add": "Añadir a alguien",
  "agentSetup.senders.team": "Su equipo",
  "agentSetup.senders.directory": "Su directorio",
  "agentSetup.senders.now": {
    one: "1 persona puede enviarle trabajo: {names}",
    other: "{count} personas pueden enviarle trabajo: {names}",
  },
  "agentSetup.inbound.sent": "Ya lo envié",
  "agentSetup.inbound.notYet": "Todavía no ha llegado nada de su gente. Puede tardar un minuto.",
  "agentSetup.inbound.arrived": "Llegó de {name}, {date}",
  "agentSetup.try.open": "Probarlo",
  "agentSetup.try.last": "Probado con «{title}»",
  "agentSetup.scope.open": "Leer y firmar",
  "agentSetup.scope.read": "Leerlo de nuevo",
  "agentSetup.last.title": "{agent} está listo para su prueba",
  "agentSetup.last.titleOpen": "Qué pasa ahora",
  "agentSetup.last.sub": "Todo lo que necesita de {client} está hecho.",
  "agentSetup.last.subOpen": {
    one: "Queda 1 cosa abierta antes de la prueba.",
    other: "Quedan {count} cosas abiertas antes de la prueba.",
  },
  "agentSetup.last.heading": "Qué pasa ahora",
  "agentSetup.last.start":
    "{lead} inicia la prueba en uno o dos días. Le escribiremos cuando empiece.",
  "agentSetup.last.startNoLead":
    "Su responsable en Mezonas inicia la prueba en uno o dos días. Le escribiremos cuando empiece.",
  "agentSetup.last.started": "Su prueba ha empezado.",
  "agentSetup.last.signs":
    "Durante la prueba, cada cambio que prepara espera una firma en el Desk. Nada llega a sus herramientas antes de firmarse. Espere los primeros el día después de que empiece la prueba.",
  "agentSetup.last.signsBy":
    "Durante la prueba, cada cambio que prepara espera a que {names} lo firme en el Desk. Nada llega a sus herramientas antes de firmarse. Espere los primeros el día después de que empiece la prueba.",
  "agentSetup.last.end": "Al final de la prueba, usted decide si continúa.",
  "agentSetup.last.back": "Volver a la lista",
  "agentSetup.card.eyebrow": "En preparación",
  "agentSetup.card.title": {
    one: "{agent} necesita 1 cosa de usted",
    other: "{agent} necesita {count} cosas de usted",
  },
  "agentSetup.card.minutes": {
    one: "Alrededor de 1 minuto, en cualquier orden.",
    other: "Alrededor de {count} minutos, en cualquier orden.",
  },
  "agentSetup.card.lead": "{name}, su responsable en Mezonas, lo preparó para usted.",
  "agentSetup.card.open": "Prepararlo",
  // AS6: Sloan on each setup item.
  "agentSetup.askSloan": "Preguntar a Sloan",
  "agentSetup.askSloanAbout": "Preguntar a Sloan sobre «{item}»",
  "agentSetup.sloanPrefill": "¿Qué significa esto?",
  "agentSetup.state.viaSloan": "Elegido en una conversación con Sloan",
  "sloanPanel.about": "Sobre: {item} · {agent}",
  "sloanOffer.label": "Sus opciones",
  "sloanOffer.backup": "{names}, suplente {backups}",
  "sloanOffer.noBackup": "{names}, sin suplente",
  "sloanOffer.someoneElse": "Otra persona",
  "sloanOffer.somethingElse": "Otra cosa",
  "sloanOffer.yes": "Sí, es correcto",
  "sloanOffer.account": "Sí, es {account}",
  "sloanOffer.settled": "Esto ya está hecho. Puede cambiarlo en la lista.",
  "sloanOffer.adminOnly": "Solo su administrador puede elegir esto.",
  "sloanOffer.readOnly": "Otra persona de su equipo responde esto.",
  // ── Send items to a colleague (docs/agent-setup-plan.md AS7) ──
  "agentSetup.today": "hoy",
  "agentSetup.sendCount": { one: "Enviar 1 punto", other: "Enviar {count} puntos" },
  "agentSetup.sendAgain": "Enviar de nuevo",
  "agentSetup.sent": {
    one: "Enviamos 1 punto a {name}. Lo verá hecho aquí.",
    other: "Enviamos {count} puntos a {name}. Verá cada uno hecho aquí.",
  },
  "agentSetup.sentInvited": {
    one: "Enviamos 1 punto a {name}, con una invitación. Lo verá hecho aquí.",
    other: "Enviamos {count} puntos a {name}, con una invitación. Verá cada uno hecho aquí.",
  },
  "agentSetup.sentNoEmail":
    "No pudimos enviar un correo a {name} desde aquí. Dígale que está en su lista.",
  "agentSetup.state.sent": "Esperando a {name} · enviado {date}",
  "agentSetup.mine.yours": {
    one: "1 de estos se le envió a usted.",
    other: "{count} de estos se le enviaron a usted.",
  },
  "agentSetup.mine.open": "Ver solo los suyos",
  "agentSetup.mine.title": "Ayude a configurar {agent}",
  "agentSetup.mine.sub": {
    one: "{name} le pide 1 cosa, unos {minutes} minutos.",
    other: "{name} le pide {count} cosas, unos {minutes} minutos.",
  },
  "agentSetup.mine.subNoOne": {
    one: "Le pidieron 1 cosa, unos {minutes} minutos.",
    other: "Le pidieron {count} cosas, unos {minutes} minutos.",
  },
  "agentSetup.mine.none": "Aquí no se le envió nada.",
  "agentSetup.mine.all": "Ver toda la lista",
  "agentSetup.mine.thanks": "Gracias",
  "agentSetup.mine.thanksName": "Gracias, {name}",
  "agentSetup.mine.seen": "{name} puede ver que está hecho. No necesitamos nada más de usted.",
  "agentSetup.mine.seenNoOne":
    "Su equipo puede ver que está hecho. No necesitamos nada más de usted.",
  "agentSetup.sendSheet.only": "Solo verá estos puntos.",
  "agentSetup.sendSheet.items": "Puntos",
  "agentSetup.sendSheet.to": "Para",
  "agentSetup.sendSheet.notListed": "Alguien que no está en la lista",
  "agentSetup.sendSheet.name": "Su nombre",
  "agentSetup.sendSheet.email": "Su correo",
  "agentSetup.sendSheet.note": "Una nota (opcional)",
  "agentSetup.sendSheet.preview": "El correo",
  "agentSetup.sendSheet.sendTo": "Enviar a {name}",
  "agentSetup.sendSheet.sendIt": "Enviar",
  "agentSetup.sendSheet.askAdminNew":
    "Pida a {admin} que la invite: solo su administrador invita a alguien nuevo.",
  "agentSetup.sendSheet.askAdmin":
    "Pida a {admin} que invite a {name}: solo su administrador invita a alguien nuevo.",
  "agentSetup.sendSheet.readOnly":
    "{name} solo puede leer aquí, así que no puede responder esto. Su administrador puede cambiarlo en Equipo.",
  "agentSetup.sendSheet.onlyAdmins":
    "Solo un administrador puede responder {what}. Envíelo a un administrador o respóndalo usted.",
  "agentSetup.sendSheet.newHelp":
    "La agregamos a su directorio como empleada y la invitamos al Mezonas de {client}.",
  "agentSetup.sendSheet.invites":
    "{name} aún no tiene acceso. Al enviar, se le invita al Mezonas de {client} (usted es administrador, así que puede).",
  "agentSetup.sendSheet.canSignIn": "{name} puede iniciar sesión.",
  "agentSetup.sendSheet.invited":
    "{name} está invitado pero aún no ha iniciado sesión. El enlace del correo lo completa.",
  "agentSetup.sendSheet.role.admin": "administrador",
  "agentSetup.sendSheet.role.team": "equipo",
  "agentSetup.sendSheet.role.employee": "empleado",
  "agentSetup.sendSheet.login.yes": "puede iniciar sesión",
  "agentSetup.sendSheet.login.invited": "invitado",
  "agentSetup.sendSheet.login.no": "sin acceso aún",
};
