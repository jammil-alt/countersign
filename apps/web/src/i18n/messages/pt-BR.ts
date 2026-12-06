// Portuguese (Brazil), also read by other Portuguese browsers. Written with the code; a fluent
// speaker reviews it before a client sees it (plan §1.18). "Você" throughout.
import type { Messages } from "../catalog";

export const ptBR: Messages = {
  // ── Common ──
  "common.loading": "Carregando…",
  "common.tryAgain": "Tentar de novo",
  "common.cancel": "Cancelar",
  "common.save": "Salvar",
  "common.saving": "Salvando…",
  "common.copy": "Copiar",
  "common.copied": "Copiado",
  "common.sending": "Enviando…",
  "common.send": "Enviar",
  "common.enterToSend": "Enter para enviar, Shift+Enter para uma nova linha",
  "voice.dictate": "Ditar",
  "voice.stop": "Parar",
  "voice.listening": "Ouvindo…",
  "voice.writing": "Transcrevendo…",
  "voice.blocked": "Seu navegador não liberou o microfone.",
  "voice.failed": "Não conseguimos transcrever. Tente de novo.",
  "attach.add": "Anexar",
  "attach.uploading": "Enviando…",
  "attach.remove": "Remover",
  "attach.failed": "Não conseguimos enviar. Tente de novo.",
  "attach.refused": "{name}: anexe PDFs ou imagens.",
  "common.filter": "Filtro",
  "common.sections": "Seções",
  "common.waiting": "Aguardando",
  "common.waitingOnYou": "Aguarda você",
  "common.expired": "Expirado",
  "common.notBuiltTitle": "Ainda não está pronta",
  "common.notBuiltBody": "Esta tela chega em uma próxima etapa.",
  "common.notFoundTitle": "Página não encontrada",
  "common.notFoundBody": "Não há nenhuma página aqui.",
  "common.yes": "Sim",
  "common.no": "Não",
  "common.optional": "opcional",
  "common.close": "Fechar",

  // ── Error pages (a page that failed to load) ──
  "errorPage.notFound.run": "Não encontramos esta execução.",
  "errorPage.notFound.agent": "Não encontramos este agente.",
  "errorPage.notFound.record": "Não encontramos este registro.",
  "errorPage.notFound.document": "Não encontramos este documento.",
  "errorPage.notFound.conversation": "Não encontramos esta conversa.",
  "errorPage.notFound.client": "Não encontramos este cliente.",
  "errorPage.notFound.template": "Não encontramos este modelo.",
  "errorPage.notFound.skill": "Não encontramos esta habilidade.",
  "errorPage.notFound.page": "Não encontramos esta página.",
  "errorPage.notFound.line": "Talvez tenha sido removido, ou o link seja de outra conta.",
  "errorPage.connection.title": "Isto precisa de uma conexão que você ainda não fez.",
  "errorPage.connection.line": "Conecte em Conectores e depois volte a esta página.",
  "errorPage.forbidden.title": "Você não tem acesso a esta página.",
  "errorPage.failure": "Algo deu errado ao carregar esta página. Tente de novo em instantes.",
  "errorPage.crash":
    "Algo deu errado ao mostrar esta página. Tente de novo ou vá para outra página.",
  "errorPage.crashPart":
    "Não foi possível mostrar esta parte. Tente de novo ou vá para outra página.",
  "errorPage.back.home": "Ir para o início",
  "errorPage.back.runs": "Ir para Execuções",
  "errorPage.back.records": "Ir para Registros",
  "errorPage.back.sloan": "Ir para Sloan",
  "errorPage.back.accounts": "Ir para Conectores",
  "errorPage.back.clients": "Ir para Clientes",
  "errorPage.back.lab": "Ir para o laboratório de agentes",
  "errorPage.back.skills": "Ir para Habilidades",
  "errorPage.report": "Relatar um problema",
  "errorPage.reportComment": "Esta página não carregou.",
  "errorPage.reported": "Obrigado, avisamos a equipe.",

  // ── Errors ──
  "error.not_found": "Não encontrado.",
  "error.forbidden": "Você não tem acesso a isto.",
  "error.network":
    "Não conseguimos falar com a Mezonas agora. Verifique sua conexão e tente de novo.",
  "error.internal": "Algo deu errado do nosso lado. Tente de novo em instantes.",
  "error.invalid_request": "Algo não está certo. Confira e tente de novo.",
  "error.invalid_response": "Recebemos uma resposta inesperada. Tente de novo.",
  "error.unauthenticated": "Sua sessão terminou. Entre de novo.",
  "error.no_access":
    "Sua conta ainda não está ligada a um cliente. Fale com seu contato na Mezonas.",
  "error.conflict": "Isso já existe.",
  "error.no_op": "Nada a mudar: já está assim.",
  "error.already_resolved": "Alguém já respondeu a isto.",
  "error.expired": "Isto expirou.",
  "error.changed": "Este item mudou desde que você o abriu; olhe de novo.",
  "error.run_ended": "Esta execução terminou; nada será feito com este item.",
  "error.fingerprint_required": "Esta página está desatualizada; recarregue-a e olhe de novo.",
  "error.signature_required":
    "Isto precisa da assinatura do seu celular. Assine com Face ID ou a digital no app, ou decida em um navegador.",
  "error.not_assignee": "Isto aguarda outra pessoa.",
  "error.not_connected": "Essa ferramenta não está conectada.",
  "error.not_available": "Isso ainda não está disponível.",
  "error.too_large": "Esse arquivo é grande demais.",
  "error.empty": "Está vazio.",
  "error.invalid_state": "Isso não pode ser feito agora.",
  "error.feedback_off": "O feedback não está ativado para você.",
  "error.not_configured": "Isto ainda não está configurado neste site.",
  "error.loosening": "Só nós podemos ampliar isto. Você pode restringir.",
  "error.invalid_credentials": "Preencha todos os campos.",
  "error.invalid_grant": "Esse acesso não é possível para esta ferramenta.",
  "error.organization_exists": "Essa organização já está no diretório.",
  "error.vendor_linked": "Outra organização já é o registro deste fornecedor.",
  "error.unknown_organization": "Essa organização não está no diretório.",
  "error.invalid_csv":
    "Não conseguimos ler esse arquivo. Verifique se ele tem uma linha de cabeçalho e uma coluna de nome.",
  "error.connector_failed": "A ferramenta conectada não respondeu. Tente de novo em instantes.",
  "error.not_importable": "O diretório importa do Zoho CRM ou do Podio.",
  "error.contact_exists": "Alguém no diretório já tem esse e-mail ou esse número.",
  "error.rate_limited": "Aguarde um minuto e tente de novo.",
  "error.daily_limit": "Você chegou ao limite de hoje para isto. Tente de novo amanhã.",
  "error.no_address": "Não sabemos o endereço desta conta. Conecte-a de novo.",
  "error.different_account":
    "Esta conta é diferente da que está conectada aqui. Desconecte-a primeiro e depois conecte a outra.",
  "error.different_company":
    "Seus livros aqui vêm de outra empresa do QuickBooks. Peça para nós trocarmos a empresa.",
  "error.sync_running":
    "Estamos lendo os livros desta empresa agora. Tente de novo em alguns minutos.",
  "error.invalid_hours":
    "Não é possível salvar esses horários. Informe o horário de pelo menos um dia e mantenha cada ausência abaixo de um ano.",
  "error.sends_form":
    "Este botão envia o formulário. Marque o clique como o que o envia ou escolha outro botão.",

  // ── Shell ──
  "shell.navigation": "Navegação",
  "shell.account": "Conta: {name}",
  "shell.signOut": "Sair",
  "shell.noClient": "Sem cliente",
  "shell.search": "Buscar",
  "shell.searchPlaceholder": "Busque seus agentes, execuções, registros e pessoas",
  "shell.menu": "Menu",
  "shell.closeMenu": "Fechar o menu",
  "shell.collapse": "Recolher",
  "shell.expand": "Expandir",
  "shell.switchAgent": "Trocar de agente",
  "shell.theme": "Tema",
  "shell.theme.system": "Sistema",
  "shell.theme.light": "Claro",
  "shell.theme.dark": "Escuro",
  "search.title": "Busca",
  "search.close": "Fechar a busca",
  "search.hint": "Digite um nome, um número de execução, um valor ou um número de fatura.",
  "search.empty": "Nada corresponde a “{q}”.",
  "search.group.agents": "Agentes",
  "search.group.runs": "Execuções",
  "search.group.records": "Registros",
  "search.group.people": "Pessoas",
  "search.group.documents": "Documentos",
  "search.runsAbout": {
    one: "{count} execução sobre {name}",
    other: "{count} execuções sobre {name}",
  },
  "nav.connectors": "Conectores",
  "nav.lead": "Seu responsável na Mezonas",
  "ui.moreDetails": "Mais detalhes",
  "ui.fewerDetails": "Menos detalhes",
  "ui.showAll": "Mostrar tudo",
  "ui.showLess": "Mostrar menos",
  "ui.step.done": "Concluído",
  "ui.step.current": "Em andamento",
  "ui.step.waiting": "Esperando por você",
  "ui.step.failed": "Falhou",
  "ui.step.person": "Etapa de uma pessoa",
  "ui.step.todo": "Não iniciado",
  "ui.before": "Antes",
  "ui.after": "Depois",

  // ── Language ──
  "language.label": "Idioma",
  "language.followClient": "Idioma da equipe",
  "language.followBrowser": "Idioma do navegador",
  "language.clientDefault": "Idioma de {client}",
  "language.clientDefaultHint": "Todos em {client} leem neste idioma, a menos que escolham outro.",
  "language.clientDefaultNone": "O idioma do navegador de cada pessoa",

  // ── Navigation and pages ──
  "nav.runs": "Execuções",
  "nav.reports": "Relatórios",
  "nav.requests": "Solicitações",
  "nav.settings": "Configurações",
  "nav.contacts": "Contatos",

  // ── Overview ──
  "overview.noServices":
    "Ainda não há agentes. Nós os configuramos com você, e eles aparecem aqui.",
  "overview.inboxItems": {
    one: "item na sua caixa de entrada",
    other: "itens na sua caixa de entrada",
  },
  "overview.findings": "O que precisa de você agora",
  "overview.findingReminder": "Lembrete",
  // ── The Table and the agent page (UI-1a) ──
  "table.greeting.morning": "Bom dia, {name}",
  "table.greeting.afternoon": "Boa tarde, {name}",
  "table.greeting.evening": "Boa noite, {name}",
  "table.hello.morning": "Bom dia",
  "table.hello.afternoon": "Boa tarde",
  "table.hello.evening": "Boa noite",
  "table.askSloan": "Perguntar ao Sloan",
  "table.meta.waiting": { one: "{count} aguarda você", other: "{count} aguardam você" },
  "table.lastRun": "Última execução",
  "table.noRunsYet": "Ainda não há execuções.",
  "table.stepOf": "Etapa {index} de {total}",
  "table.started": "começou {time}",
  "table.latest": "Novidades dos seus agentes",
  "table.seeAllRuns": "Ver todas as execuções",
  "table.dueToday": "Vence hoje",
  "table.due": "Vence {time}",
  "table.reviewSign": "Revisar e aprovar",
  "table.openItem": "Abrir",
  "table.notNow": "Agora não",
  "table.lead.yourReply": "Sua resposta",
  "table.lead.reply": "Responder a {name}",
  "table.lead.sent": "Enviado. {name} responde nas suas mensagens.",
  // QA round 1: the client's status model (portal/status.ts).
  "state.run.running": "Em andamento",
  "state.run.done": "Concluído",
  "state.run.failed": "Falhou",
  "state.run.stopped": "Interrompido",
  "state.agent.working": "Trabalhando",
  "state.agent.ready": "Pronto",
  "state.agent.paused": "Pausado",
  "state.agent.settingUp": "Em configuração",
  "runs.waitedOnYou": "Esperou {duration} por você",
  "runsPage.perDay.day": "{day}: {parts}",
  "agent.stage.trial": "Em teste",
  "agent.stage.signoff": "Aguarda sua aprovação para começar",
  "agent.pause": "Pausar",
  "agent.resume": "Retomar",
  "agent.pauseReason": "Por que você está pausando {name}?",
  "agent.pauseHelp": "Nenhuma execução nova começa. As que já estão em andamento terminam.",
  "agent.pauseConfirm": "Pausar {name}",
  "agent.pausedByYou": "Pausado por você: {reason}",
  "agent.pausedByYouAlone": "Pausado por você",
  "agent.pausedByUs": "Pausado por nós: {reason}",
  "agent.pausedByUsAlone": "Pausado por nós",
  "agent.pausedUntil": "Até {time}",
  "agent.resumeOurs": "Nós pausamos. Peça ao seu responsável para retomar.",
  "agent.missed": {
    one: "Durante a pausa, entre {from} e {to}, chegou {count} evento que o teria iniciado. Ele não começou sozinho.",
    other:
      "Durante a pausa, entre {from} e {to}, chegaram {count} eventos que o teriam iniciado. Nenhum começou sozinho.",
  },
  "agent.missedOrMore":
    "Durante a pausa, entre {from} e {to}, chegaram {count} ou mais eventos que o teriam iniciado. Nenhum começou sozinho.",
  "agent.missedUncounted":
    "Durante a pausa, entre {from} e {to}, chegaram mais eventos do que conseguimos verificar de uma vez. Alguns talvez o tivessem iniciado. Nenhum começou sozinho.",
  "agent.missedAsk": "Peça ao seu responsável para executá-los, se precisar.",
  "agent.rightNow": "Agora mesmo",
  "agent.nothingRunning":
    "Nada em andamento agora. A próxima execução aparece aqui, etapa por etapa.",
  "agent.openRun": "Abrir a execução",
  "agent.latest": "Novidades de {name}",
  "agent.history": "Histórico",
  "agent.took": "Levou {duration}",
  "agent.reach": "Conectores que {name} usa",
  "agent.reachChange": "Alterar",
  "agent.reachNone": "{name} ainda não usa nenhum dos seus conectores.",
  "agent.revoked": "Sem acesso",
  "agent.runNow": "Executar agora",
  "agent.run": "Iniciar",
  "agent.runStarted": "{name} começou.",

  // ── Inbox ──
  "inbox.emptyOpen": "Nada aguarda você agora.",
  "inbox.kind.external_action": "Mudança",
  "inbox.kind.approval": "Aprovação",
  "inbox.kind.request": "Pergunta",
  "inbox.kind.review": "Revisão",
  "inbox.kind.extraction_review": "Conferência",
  "inbox.kind.change_request": "Solicitação",
  "inbox.outcome.approved": "Aprovado",
  "inbox.outcome.approvedBy": "Aprovado por {name}",
  "inbox.outcome.rejected": "Rejeitado",
  "inbox.outcome.rejectedBy": "Rejeitado por {name}",
  "inbox.outcome.answered": "Respondido",
  "inbox.outcome.answeredBy": "Respondido por {name}",
  "inbox.outcome.declined": "Recusado",
  "inbox.outcome.declinedBy": "Recusado por {name}",
  "inbox.outcome.resolved": "Resolvido",
  "inbox.outcome.resolvedBy": "Resolvido por {name}",
  "inbox.outcome.reason": "Motivo: {reason}",
  "inbox.status.needsApproval": "Precisa de aprovação",
  "inbox.status.needsAnswer": "Precisa de resposta",
  "inbox.yourAnswer": "Sua resposta",
  "inbox.viewRun": "Ver a execução",
  "inbox.nothingChangesUntilSign": "Nada muda na ferramenta até você aprovar.",
  "inbox.waitsUntil": "Aguarda até {time}.",
  "inbox.openRequestsQueue": "Abrir a fila de solicitações",
  "inbox.decline": "Recusar",
  "inbox.sendAnswer": "Enviar resposta",
  "inbox.undo": "Desfazer",
  "inbox.undoWindow": "Aprovado. Fazemos a mudança em um minuto; você ainda pode desfazer.",
  // R5: an answer after the run went ahead, and the undo a late no is offered (§1.86)
  "inbox.late.answeredYes": "Respondeu sim às {time}, depois que já tínhamos seguido.",
  "inbox.late.answeredNo": "Respondeu não às {time}, depois que já tínhamos seguido.",
  "inbox.late.yes": "Não há mais nada a fazer.",
  "inbox.late.offer": "Podemos desfazer a mudança, se ninguém a alterou desde então.",
  "inbox.late.undo": "Desfazer esta mudança",
  "inbox.late.done": "Desfeito. Voltamos ao que era.",
  "inbox.late.failed":
    "Não conseguimos desfazer a mudança. Seu responsável na Mezonas vai verificar.",
  "inbox.late.none":
    "Isto não pode ser desfeito. Mensagens enviadas não podem ser retiradas, e esta mudança também não.",
  "inbox.late.nothing": "Nada mudou nas suas ferramentas, então não há nada a desfazer.",
  "inbox.late.refused.changed_since": "Alguém alterou depois de nós, então deixamos como está.",
  "inbox.late.refused.record_gone": "O registro não existe mais.",
  "inbox.late.refused.already_undone": "Já está como era.",
  "inbox.late.refused.other": "Não conseguimos desfazer. Seu responsável na Mezonas vai verificar.",
  "inbox.reject": "Rejeitar",
  "inbox.rejectWhy": "Por quê (opcional)",
  "inbox.sign": "Aprovar",
  "inbox.findingSteps": "O que fazer",
  "inbox.sentAs": "Como será enviada",
  "inbox.sentAsNote":
    "A primeira mensagem para uma pessoa, e a primeira depois de 30 dias, cita você e termina com como sair. Nós adicionamos.",
  "inbox.findingDone": "Feito",
  "inbox.signAndUpdate": "Aprovar e atualizar {tool}",
  // B3: a change that rests on a decision nobody has discussed
  "inbox.undiscussed": "Baseado em uma decisão que ninguém discutiu ainda: {what}", // fluent review
  // ── Your Desk (UI-1b) ──
  "desk.subtitle": "O que seus agentes precisam de você, e o que já fizeram.", // fluent review
  "desk.filter.agent": "Agente",
  "desk.filter.allAgents": "Todos os agentes",
  "desk.view.label": "Visualização da caixa de entrada", // fluent review
  "desk.view.later": "Agora não",
  "desk.view.done": "Concluído",
  "desk.empty.waiting": "Nada está esperando por você agora.",
  "desk.empty.questions": "Nenhuma pergunta para você agora.",
  "desk.empty.later": "Nada deixado para depois. O que você adiar com “Agora não” aparece aqui.", // fluent review
  "desk.empty.done": "Nada concluído ainda.",
  "desk.day.today": "Hoje",
  "desk.day.yesterday": "Ontem",
  "desk.day.doneThisWeek": "Concluído esta semana",
  "desk.pick": "Escolha um item à esquerda para vê-lo aqui.",
  "desk.chip.sign": "Precisa da sua aprovação",
  "desk.chip.code": "Digitar código",
  "desk.chip.todo": "A fazer",
  "desk.chip.answer": "Responder",
  "desk.chip.request": "Pedido",
  "desk.chip.done": "Concluído",
  "desk.chip.back": "Volta {time}",
  // v0.25 (§10.26): a question that continues a run's conversation with its owner.
  "desk.followUp": "Acompanhamento",
  "desk.batch.count": { one: "{count} alteração", other: "{count} alterações" },
  "desk.batch.title": { one: "{count} alteração em {what}", other: "{count} alterações em {what}" },
  "desk.batch.lead": {
    one: "Uma etapa preparou esta alteração. Desmarque o que você não quiser aprovar.",
    other: "Uma etapa preparou estas {count} alterações. Desmarque as que você não quiser aprovar.",
  },
  "desk.batch.include": "Aprovar {what}",
  "desk.batch.rejectAll": "Recusar todas",
  "desk.batch.rejectSome": { one: "Recusar {count}", other: "Recusar {count}" },
  "desk.batch.signAll": { one: "Aprovar {count}", other: "Aprovar as {count}" },
  "desk.batch.signSome": { one: "Aprovar {count} de {total}", other: "Aprovar {count} de {total}" },
  "desk.band.answer": "Esperando sua resposta",
  "desk.band.drafted": "{agent} preparou isto às {time}",
  "desk.band.came": "Chegou às {time}",
  "desk.band.due": "vence {time}",
  "desk.band.later": "Deixado para depois",
  "desk.band.resolvedAt": "Concluído às {time}",
  "desk.viewer": "Você pode ver isto, mas não aprova pela sua equipe.",
  "desk.snoozedUntil": "Deixado para depois até {time}. Então volta para “Esperando”.", // fluent review
  "desk.notNow": "Agora não",
  "desk.openRequests": "Abrir pedidos",
  "desk.edit": "Editar",
  "desk.edited": "Você editou esta alteração. Usamos a sua versão.",
  "desk.afterYouSign": "Depois que você aprovar",
  // §1.121: a form request's card
  "desk.form.heading": "O formulário que vão receber: {title}", // fluent review
  "desk.form.fixed": "Sua pergunta", // fluent review
  "desk.form.added": "Adicionada pelo agente", // fluent review
  "desk.form.required": "obrigatória", // fluent review
  "desk.editHint": "Mude o que precisar e salve. Verificamos de novo antes de você aprovar.",
  "desk.editSave": "Salvar alterações",
  "desk.edit.number": "Digite um número, por exemplo 1200.",
  "desk.edit.money": "Digite um valor, por exemplo 1200.",
  "desk.snooze.until": "Trazer de volta",
  "desk.snooze.later": "Mais tarde hoje",
  "desk.snooze.tomorrow": "Amanhã às 8:00",
  "desk.snooze.monday": "Segunda às 8:00",
  "desk.outcome.signed": "Aprovado por você",
  "desk.outcome.rejected": "Recusado por você",
  "desk.outcome.answered": "Respondido por você",
  "desk.outcome.declined": "Recusado por você",
  "desk.outcome.done": "Concluído por você",
  "desk.notDone": "Não feito: {reason}",
  "desk.outcome.batch": {
    one: "{count} de {total} concluída por você",
    other: "{count} de {total} concluídas por você",
  },
  "desk.undoLeft": {
    one: "{count} segundo para desfazer",
    other: "{count} segundos para desfazer",
  },
  "desk.worksheet.title": "Folha de trabalho",
  "desk.worksheet.how": "Como {agent} chegou aqui",
  "desk.worksheet.yourSign": "Sua aprovação",
  "desk.worksheet.earlierChange": "Abrir a mudança anterior",
  "desk.team.title": "Quem aprova o quê",
  "desk.team.undo": "Prazo para desfazer",
  "desk.team.undoOff": "Desligado",
  "desk.team.undoSeconds": { one: "{count} segundo", other: "{count} segundos" },
  "desk.team.undoHint": "Por quanto tempo depois de aprovar quem aprovou ainda pode voltar atrás.",
  "desk.team.undoIs": "Prazo para desfazer: {window}.",
  "desk.approvalSettings": "Configurações de aprovação",
  "change.now": "Agora",
  "change.recordSave.why": "Por que aguarda",
  "change.after": "Depois da mudança",
  "change.createsIt": "Ainda não existe: esta mudança cria.",
  "change.nothingRecorded": "Nada registrado.",
  "change.field": "Campo",
  "change.value": "Valor",
  "change.noneYet": "Nenhum.",
  "change.unchanged": "Sem alteração:",
  "change.noChange": "Esta alteração deixa todos os campos como estão.",
  "change.lines.description": "Descrição",
  "change.lines.bookedTo": "Conta ou item",
  "change.lines.qtyPrice": "Qtd. × preço",
  "change.lines.amount": "Valor",
  "change.lines.total": "Total",
  "change.files.name": "Arquivo",
  "change.files.size": "Tamanho",
  "change.item.added": "adicionado",
  "change.item.removed": "removido",

  // ── Runs ──
  "runs.title": "Execuções",
  "runs.empty": "Ainda não há execuções.",
  "runs.col.service": "Agente",
  "runs.col.status": "Status",
  "runs.col.started": "Início",
  "runs.col.took": "Duração",
  "run.status.queued": "Na fila",
  "run.status.running": "Em andamento",
  "run.status.waiting": "Aguardando",
  "run.status.succeeded": "Concluído",
  "run.status.failed": "Falhou",
  "run.status.cancelled": "Cancelado",
  // P-4: a conversation on the run timeline
  "run.conversation.sent": "Enviado",
  "run.conversation.reply": "Resposta",
  // P-6: stepping in, taking a conversation over, editing a message (docs/plan.md §1.68); needs a fluent review
  "run.conversation.takenOver": "{who} assumiu a conversa",
  "run.conversation.ended": "{who} encerrou a conversa",
  "run.conversation.editedBy": "Editado por {who} antes do envio",
  "run.conversation.takenOverByUs": "Assumimos a conversa", // fluent review
  "run.conversation.endedByUs": "Encerramos a conversa", // fluent review
  "run.conversation.editedByUs": "Alteramos antes do envio", // fluent review
  "run.conversation.takeOver": "Assumir",
  "run.conversation.end": "Encerrar a conversa",
  "run.conversation.reason": "Motivo (opcional)",
  "run.conversation.controlHint":
    "Assumir: o agente não envia mais nada e a pergunta vai para a sua mesa. Encerrar: o agente para aqui.",
  "desk.steppedIn": "Nós intervimos: {reason}", // fluent review
  "desk.passedToYou": "Passamos isto para você: {reason}", // fluent review
  "desk.editMessage": "Alterar a mensagem",
  "desk.editMessageSave": "Salvar a mensagem",
  "desk.messageEdited":
    "Você alterou esta mensagem. O que você aprovar é exatamente o que será enviado.",
  "step.status.pending": "Não iniciado",
  "step.status.running": "Em andamento",
  "step.status.waiting": "Aguardando",
  "step.status.succeeded": "Concluído",
  "step.status.failed": "Falhou",
  "step.status.skipped": "Ignorado",
  "step.status.cancelled": "Cancelado",
  "duration.seconds": "{n} s",
  "duration.minutes": "{n} min",
  "duration.hours": "{n} h",
  "duration.hoursMinutes": "{h} h {m} min",
  "duration.days": "{n} d",
  "duration.daysHours": "{d} d {h} h",
  "run.started": "Iniciou {time}",
  "run.notStarted": "Ainda não começou",
  "run.took": "levou {duration}",
  "run.whatHappened": "O que aconteceu",
  "run.stepsDone": { one: "{done} de {count} etapa", other: "{done} de {count} etapas" },
  "run.nothingYet": "Ainda não há nada para mostrar.",
  "run.changes": "Mudanças nas suas ferramentas",
  "run.noChanges": "Esta execução não fez mudanças nas suas ferramentas.",
  "run.approvals": "Aprovações",
  "run.noApprovals": "Esta execução não teve aprovações.",
  // Step panel (docs/plan.md §1.95): a run step's details, beside the run.
  "stepPanel.tab.step": "Etapa",
  "stepPanel.tab.data": "Dados",
  "stepPanel.eyebrow": "Etapa {n} de {count}",
  "stepPanel.status": "Status",
  "stepPanel.started": "Início",
  "stepPanel.finished": "Fim",
  "stepPanel.took": "Duração",
  "stepPanel.tries": "Tentativas",
  "stepPanel.triesValue": { one: "{count} tentativa", other: "{count} tentativas" },
  "stepPanel.notYet": "Ainda não",
  "stepPanel.ai": "Lido por IA",
  "stepPanel.aiHint": "Um modelo de IA leu o que entrou para chegar ao que saiu.",
  "stepPanel.input": "O que entrou",
  "stepPanel.output": "O que saiu",
  "stepPanel.nothing": "Nada registrado.",
  "stepPanel.raw.show": "Ver dados brutos",
  "stepPanel.raw.hide": "Ocultar dados brutos",
  "stepPanel.more": { one: "e mais {count}", other: "e mais {count}" },
  "stepPanel.table.open": "Abrir a tabela completa",
  "stepPanel.table.back": "Voltar à etapa",
  "stepPanel.table.rows": { one: "{count} linha", other: "{count} linhas" },
  "stepPanel.table.columns": {
    one: "{shown} de {count} coluna",
    other: "{shown} de {count} colunas",
  },
  "stepPanel.checks": "Verificações e aprovações",
  "stepPanel.changes": "Alterações nas suas ferramentas",
  "stepPanel.data.records": "Registros",
  "stepPanel.data.documents": "Documentos",
  "stepPanel.data.changes": "Alterações",
  "stepPanel.data.empty":
    "Esta etapa não criou, alterou nem citou registros, documentos ou alterações.",
  "stepPanel.data.document": "Documento {tail}",
  // R8: what a step's checks did, on the run's timeline (§1.86)
  "run.confer.person": "Verificado com {who}: {verdict}",
  "run.confer.second": "Uma segunda verificação: {verdict}",
  "run.confer.away": "{who} estava ausente, então não perguntamos",
  "run.confer.on": "Verificado: {step}",
  "run.write.saved": "Salvo nos seus registros",
  "run.write.saves": "Salva nos seus registros",
  "run.write.changedIn": "Alterado em {connector}",
  "run.write.changesIn": "Altera {connector}",
  "run.write.changedInTool": "Alterado na sua ferramenta",
  "run.write.changesInTool": "Altera a sua ferramenta",
  "run.confer.verdict.agree": "concorda",
  "run.confer.verdict.disagree": "não concorda",
  "run.confer.verdict.unsure": "não tem certeza",
  "run.confer.verdict.no_answer": "sem resposta",
  "run.approval.mode.in_turn": "Perguntamos um de cada vez, em ordem",
  "run.approval.mode.any": "Perguntamos a todos de uma vez; a primeira resposta decide",
  "run.approval.mode.all": "Perguntamos a todos de uma vez; todos precisam aprovar",
  "run.approval.approver.waiting": "{who}: aguardando",
  "run.approval.approver.approved": "{who}: aprovou",
  "run.approval.approver.rejected": "{who}: rejeitou",
  "run.approval.approver.no_answer": "{who}: sem resposta a tempo",
  "run.noAnswer.proceeded": "Seguimos: ninguém respondeu a tempo",
  "run.noAnswer.stopped": "Parado: ninguém respondeu a tempo",
  "run.urgent.waiting": 'Urgente: aguardando "Visto" até {time}',
  "run.urgent.waitingNoTime": 'Urgente: aguardando "Visto"',
  "run.urgent.seen": "Urgente: visto às {time}",
  "run.urgent.notSeen": "Urgente: não visto a tempo",
  // Wave 5 (docs/plan.md §1.86 "Forks (wave 5)"): the route an if took and why; a failure the
  // run carried on past; how a step ended.
  "run.route.took": "Seguiu o caminho “{path}”",
  "run.route.because": "Seguiu o caminho “{path}”: {reasons}",
  "run.route.otherwise": "Nenhum caminho correspondeu, então seguiu como de costume",
  "run.route.reason": "{step}: {outcome}",
  "run.carriedOn": "Falhou, e a execução continuou",
  "run.carriedOn.some": "Alguns itens falharam, e a execução continuou",
  "run.carriedOn.stopped": "Parou, e a execução continuou",
  "run.outcome.done": "feito",
  "run.outcome.empty": "não encontrou nada",
  "run.outcome.rejected": "recusado",
  "run.outcome.no_answer": "sem resposta a tempo",
  "run.outcome.skipped": "pulado",
  "run.outcome.needs_help": "precisou de ajuda",
  "run.outcome.failed": "falhou",
  "run.outcome.answered": "respondido",
  "run.outcome.not_found": "não encontrou",
  "run.outcome.complete": "recebeu todos os relatórios", // fluent review
  "run.outcome.incomplete": "seguiu sem alguns relatórios", // fluent review
  "run.outcome.declined": "recusado",
  "run.outcome.sent": "enviado",
  "run.outcome.not_seen": "não visto a tempo",
  "run.outcome.arrived": "chegou",
  "run.outcome.timed_out": "tempo esgotado",
  "run.outcome.some_failed": "alguns itens falharam",
  "run.outcome.all_failed": "todos os itens falharam",
  "run.outcome.limit": "chegou ao máximo de rodadas",
  "run.outcome.completed": "concluído",
  "run.outcome.stopped": "parado",
  "run.who.client_admin": "seu administrador",
  "run.who.client_user": "sua equipe",
  "run.who.lead": "seu responsável na Mezonas",
  "run.who.operator": "Mezonas",
  "run.who.someone": "alguém da sua equipe",
  "action.status.proposed": "Aguardando aprovação",
  "action.status.approved": "Aprovado",
  "action.status.executing": "Em andamento",
  "action.status.done": "Feito",
  "action.status.rejected": "Rejeitado",
  "action.status.failed": "Falhou",
  "action.status.expired": "Não feito: sem resposta a tempo",

  // ── Connections ──
  "connections.synced": "sincronizado {time}",
  "connections.live": "ao vivo",
  "connections.actions": { one: "{count} ação", other: "{count} ações" },
  "connections.disconnect": "Desconectar",
  "connections.disconnectWarning": "Os agentes param de usar {tool} até você conectar de novo.",
  "connections.keepIt": "Manter",
  "connections.notAvailable": "Ainda não disponível",
  "connections.connect": "Conectar",
  "connections.adminCanConnect": "Seu administrador pode conectar.",
  "connections.enterKey": "Informar o acesso",
  "connections.gmail.description":
    "Envie e-mails do seu Gmail. Não conseguimos ler sua caixa de entrada.",
  "connections.gmail.testSend": "Enviar um e-mail de teste",
  "connections.gmail.testSent":
    "Enviado para {address}. Confira a pasta Enviados e a caixa de entrada desse endereço.",
  // v0.14 W4-C: Slack (new strings: the fluent speaker's review).
  "connections.slack.description":
    "Publique mensagens nos canais do Slack que você escolher. Não podemos ler suas mensagens.",
  "slack.section": "Slack · canais",
  "slack.workspace": "Workspace: {name}",
  "slack.help":
    "Os agentes publicam só nos canais que você escolher. Adicione o app Mezonas a um canal no Slack antes de escolhê-lo.",
  "slack.noChannels": "Nenhum canal público neste workspace.",
  "slack.notMember": "Adicione o Mezonas a este canal no Slack",
  "slack.gone": "não aparece mais no Slack",
  "slack.noPicks": "Nenhum canal escolhido: os agentes não podem publicar no Slack.",
  "slack.picked": { one: "{count} canal escolhido", other: "{count} canais escolhidos" },
  "slack.saved": "Salvo.",
  "connection.status.connected": "Conectada",
  "connection.status.pending": "Não conectada",
  "connection.status.disconnected": "Desconectada",
  "connection.status.error": "Precisa reconectar",
  "matrix.title": "O que os agentes podem fazer em cada ferramenta",
  "matrix.tool": "Ferramenta",
  "matrix.scope": "Escopo",
  "matrix.scopeFor": "Escopo de {name}",
  "matrix.everything": "Tudo o que a conta alcança",
  "matrix.verb.read": "ler",
  "matrix.verb.create": "criar",
  "matrix.verb.update": "atualizar",
  "matrix.verb.delete": "excluir",
  "matrix.level.auto": "Por conta própria", // fluent review
  "matrix.level.approval": "Precisa de aprovação", // fluent review
  "matrix.level.off": "Desligado", // fluent review
  "matrix.tightenNote": "Você mesmo pode restringir. Só nós podemos afrouxar de novo.",
  "matrix.operatorNote":
    "As mudanças valem a partir da próxima chamada de ferramenta e ficam registradas.",
  "matrix.discard": "Descartar",
  "matrix.save": "Salvar permissões",
  "callback.title": "Conectando",
  "callback.subtitle": "Concluindo a entrada na sua ferramenta.",
  "callback.back": "Voltar para Conectores",
  "callback.connecting": "Conectando…",
  // v0.12 bankfeed (pending review by a fluent speaker).
  "connections.bankfeed.description":
    "Leia as transações das suas contas bancárias e cartões. Nada aqui pode movimentar dinheiro.",
  "connections.bankfeed.connect": "Conectar banco ou cartão",
  "callback.linkLost":
    "Este acesso ao banco começou em outra aba ou janela. Comece de novo em Conectores.",

  // ── Access (the vault and agents' access) ──
  "vault.setupTitle": "Configurar",
  "vault.setupHint":
    "Informe o acesso de cada ferramenta. Guardamos tudo criptografado com a sua própria chave. Ninguém consegue ler de novo, nem nós.",
  "vault.kind.oauth": "Conectado à sua conta",
  "vault.kind.api_key": "Chave de API",
  "vault.kind.browser": "Acesso a um site",
  "vault.kind.built_in": "Incluída",
  "vault.secretSet": "Segredo guardado",
  "vault.secretNotSet": "Nenhum segredo guardado",
  "vault.fieldSet": "Preenchido",
  "vault.fieldNotSet": "Não preenchido",
  "vault.updated": "Atualizado {time}",
  "vault.enterKey": "Informar o acesso",
  "vault.replaceKey": "Substituir o acesso",
  "vault.saveKey": "Salvar",
  "vault.keyNote":
    "Preencha todos os campos. Você pode substituir ou remover o que informar, mas ninguém poderá ver de novo.",
  "vault.agentsTitle": "Agentes que podem usá-la",
  "vault.noAgents": "Nenhum agente usa ainda.",
  "vault.tools": "Ferramentas",
  "vault.allTools": "Todas as ferramentas",
  "vault.someTools": {
    one: "{count} de {total} ferramentas",
    other: "{count} de {total} ferramentas",
  },
  "vault.revoked": "Revogado",
  "vault.tighten": "Restringir",
  "vault.revoke": "Revogar",
  "vault.revokeWarning": "{agent} para de usar {tool} na hora. Só nós podemos devolver o acesso.",
  "vault.keepAccess": "Manter o acesso",
  "vault.tightenNote": "Você pode restringir o que um agente faz. Só nós podemos ampliar de novo.",
  "vault.saveAccess": "Salvar o acesso",
  "vault.browser.setupTitle": "Acessos a sites",
  "vault.browser.setupHint":
    "Nossos agentes podem entrar nestes sites com uma conta que você cria para eles. Quem entra somos nós, nunca o agente, e ele nunca vê a senha nem um código.",
  "vault.browser.tier.low": "Risco baixo",
  "vault.browser.tier.medium": "Risco médio",
  "vault.browser.tier.high": "Risco alto",
  "vault.browser.tier.blocked": "Bloqueado",
  "vault.browser.tierHelp.low":
    "Entramos por conta própria. Mudanças precisam da sua aprovação, a menos que você as permita.",
  "vault.browser.tierHelp.medium": "Entramos por conta própria. Toda mudança precisa de aprovação.",
  "vault.browser.tierHelp.high": "Uma pessoa entra. Isso ainda não está disponível.",
  "vault.browser.tierHelp.blocked": "Os agentes nunca entram neste site.",
  "vault.browser.confirm":
    "Esta conta é nossa e damos permissão à Mezonas para entrar nela por nós. Cabe a nós verificar se os termos do site permitem isso: a Mezonas não verifica.",
  "vault.browser.personPhone": "Seu número de celular",
  "vault.browser.personPhoneHint":
    "O número para o qual o site envia o código de acesso, dez dígitos para um número dos EUA ou do Canadá; senão, com o código do país (+55 …). Quando ele enviar, mandaremos uma mensagem do número do nosso agente pedindo o código: responda com ele.",
  "vault.own.title": "Adicionar um site",
  "vault.own.hint":
    "Qualquer site em que seus agentes devam entrar com o seu próprio login. Informe qualquer página, como a inicial: nós encontramos a página de login.",
  "vault.own.name": "Nome do site",
  "vault.own.address": "Endereço",
  "vault.own.addressHint": "Qualquer página do site, como aa.com.",
  "vault.own.phone": "Seu celular, se o site enviar um código de acesso",
  "vault.own.username": "Usuário ou número da conta",
  "vault.own.password": "Senha",
  "vault.own.saving": "Salvando o login…",
  "vault.own.checking":
    "Entrando para verificar… (se o site enviar um código, responda à nossa mensagem)",
  "vault.own.checked": "Adicionado e verificado: entramos e saímos. Seus agentes podem usá-lo.",
  "vault.own.refused":
    "{site} não permite logins de agentes, então nossos agentes não conseguem entrar lá. Muitos sites enviam por e-mail o que você consultaria, como reservas, extratos e faturas: um agente muitas vezes pode trabalhar a partir deles.",
  "vault.own.add": "Adicionar site",
  "vault.own.finding": "Procurando a página de login…",
  "vault.own.failed": "Não conseguimos configurar: {reason}.",
  "vault.own.unavailable": "algo deu errado do nosso lado; tente de novo em alguns minutos",
  "vault.own.sendToUs": "Enviar para nós",
  "vault.own.sent": "Enviado ao seu responsável na Mezonas. Vamos configurar para você.",
  "vault.own.subject": "Um login de site para {site}",
  "vault.browser.check": "Verificar o login",
  "vault.browser.checking": "Entrando…",
  "vault.browser.checked": "Entrou e saiu. O login funciona.",
  "vault.browser.authenticator": "Link de configuração do autenticador",
  "vault.browser.authenticatorHint":
    "O link otpauth:// que o site mostra quando você ativa um app autenticador para a conta do agente.",
  "vault.browser.setUp": "Configurar",
  "vault.browser.setupFailed":
    "Não conseguimos configurar este acesso agora. Tente de novo em alguns minutos.",
  "vault.browser.badLink":
    "Não conseguimos usar esse link de configuração. Copie de novo no site e cole aqui.",
  "vault.browser.identity": "E-mail da conta do agente",
  "vault.browser.identityPhone": "Telefone da conta do agente",
  "vault.browser.identityHint":
    "Crie a conta do agente no site com este endereço e o menor papel que faça o trabalho. Os códigos de acesso dela chegam até nós.",
  "vault.browser.signIns": "Acessos hoje: {count} de {limit}",
  "vault.browser.stopped":
    "Os acessos estão parados até alguém verificar a conta do agente: {reason}. Informe o acesso de novo para retomar.",
  "vault.browser.stricter": "Deixar mais rígido",
  "vault.browser.noWrites": "Nenhuma mudança neste site",
  "vault.browser.personSignIn": "Uma pessoa entra",
  "vault.browser.stricterNote":
    "Você pode deixar um acesso a site mais rígido. Só nós podemos afrouxá-lo de novo.",
  "vault.browser.saveStricter": "Salvar",
  "vault.browser.version": "Versão do site {version}",

  // ── Scripts dos acessos a sites ──
  "scripts.title": "Scripts",
  "scripts.subtitle":
    "Passos fixos em um dos seus acessos a sites, gravados no nosso navegador. Nós entramos por você, então você nunca digita o acesso. Um script funciona para seus agentes quando o publicamos.",
  "scripts.empty": "Ainda não há scripts.",
  "scripts.record": "Gravar um script",
  "scripts.login": "Acesso ao site",
  "scripts.name": "Nome",
  "scripts.start": "Começar a gravar",
  "scripts.open": "Abrir",
  "scripts.close": "Fechar",
  "scripts.state.recording": "Gravando",
  "scripts.state.draft": "Aguardando nossa publicação",
  "scripts.state.published": "Publicado · v{version}",
  "scripts.steps": "Passos",
  "scripts.noSteps": "Nada gravado ainda. Abra uma página para começar.",
  "scripts.remove": "Remover",
  "scripts.next": "Próximo passo",
  "scripts.op.open": "Abrir uma página",
  "scripts.op.fill": "Preencher um campo",
  "scripts.op.click": "Clicar",
  "scripts.op.read_field": "Ler um campo",
  "scripts.op.read_table": "Ler uma tabela",
  "scripts.op.download": "Baixar um arquivo",
  "scripts.address": "Endereço ou caminho da página",
  "scripts.selector": "Campo ou botão",
  "scripts.value": "Valor",
  "scripts.asInput": "Torná-lo uma entrada chamada (opcional)",
  "scripts.asOutput": "Guardar o que for lido como",
  "scripts.table": "Número da tabela",
  "scripts.submits": "Este clique envia o formulário. Nós o gravamos e nunca clicamos.",
  "scripts.do": "Fazer",
  "scripts.working": "Trabalhando no nosso navegador…",
  "scripts.page": "A página agora",
  "scripts.screenshot": "A página depois deste passo",
  "scripts.controls": "Nesta página",
  "scripts.control.submits": "envia o formulário",
  "scripts.read": "Lido: {value}",
  "scripts.inputs": "Entradas",
  "scripts.outputs": "Saídas",
  "scripts.label": "Rótulo",
  "scripts.type": "Tipo",
  "scripts.saveReview": "Salvar os nomes",
  "scripts.saveVersion": "Salvar como versão",
  "scripts.saved": "Salvo. Nós o revisamos e publicamos; até lá ele não funciona.",
  "scripts.problems": "Antes de salvar: {problems}",
  "scripts.step.open": "Abrir {url}",
  "scripts.step.fill": "Preencher {selector} com “{value}”",
  "scripts.step.fillInput": "Preencher {selector} com a entrada {name}",
  "scripts.step.click": "Clicar em {selector}",
  "scripts.step.submit": "Enviar o formulário com {selector}",
  "scripts.step.readField": "Ler {selector} como {name}",
  "scripts.step.readTable": "Ler a tabela {n} como {name}",
  "scripts.step.download": "Baixar {url} como {name}",
  "scripts.valueType.text": "Texto",
  "scripts.valueType.decimal": "Número com decimais",
  "scripts.valueType.integer": "Número inteiro",
  "scripts.valueType.date": "Data",
  "scripts.valueType.table": "Tabela",
  "scripts.valueType.document": "Documento",
  "scripts.state.waiting": "Publicado · v{version}, v{newest} aguardando nossa publicação",
  "scripts.problem.duplicate_input": "duas entradas se chamam {name}",
  "scripts.problem.duplicate_output": "duas saídas se chamam {name}",
  "scripts.problem.duplicate_step": "duas etapas se chamam {name}",
  "scripts.problem.reserved_output": "“{name}” não pode ser o nome de uma saída",
  "scripts.problem.unknown_input": "a etapa {step} usa {name}, que não é uma entrada",
  "scripts.problem.unknown_output": "a etapa {step} lê {name}, que não é uma saída",
  "scripts.problem.wrong_output_type": "a etapa {step} não pode ler {name} como {type}",
  "scripts.problem.unused_input": "nenhuma etapa usa a entrada {name}",
  "scripts.problem.unread_output": "nenhuma etapa lê a saída {name}",
  "scripts.problem.output_read_twice": "mais de uma etapa lê {name}",
  "scripts.problem.read_submits": "um script que envia um formulário muda algo: é uma escrita",
  "scripts.problem.write_without_submit":
    "uma escrita envia um formulário: marque o clique que o envia",
  "scripts.problem.submits_twice": "um script envia um formulário uma só vez",
  "scripts.problem.submit_not_last": "enviar o formulário é a última etapa do script",
  "scripts.problem.reverse_on_read":
    "só um script que envia um formulário indica outro que o desfaz",
  "scripts.problem.reverse_unknown_input":
    "{name} do script que desfaz vem de {from}, que não é uma entrada",
  "scripts.problem.reverse_unknown_output":
    "{name} do script que desfaz vem de {from}, que não é uma saída",
  "scripts.problem.invalid":
    "a gravação não pode ser lida como script em {path}: grave essa etapa de novo",
  "scripts.problem.site_gone": "este site não está mais no nosso catálogo",
  "scripts.problem.off_site":
    "a etapa {step} abre {url}, uma página que os agentes não podem abrir neste site",

  // ── Webhooks ──
  "webhook.section": "Webhooks · configuração",
  "webhook.inTitle": "Para a Mezonas",
  "webhook.inHelp":
    'Crie um hook e cole a URL dele na ação "Webhooks by Zapier · POST" do seu Zap. Cada hook inicia os agentes que o escutam. Mantenha a URL em sigilo: ela leva o segredo do hook.',
  "webhook.noHooks": "Ainda não há hooks.",
  "webhook.made": "criado {time}",
  "webhook.urlOf": "URL de {name}",
  "webhook.remove": "Remover",
  "webhook.newHook": "Novo hook",
  "webhook.newHookPlaceholder": "ex.: formulários do site",
  "webhook.makeHook": "Criar hook",
  "webhook.outTitle": "Da Mezonas",
  "webhook.outHelp":
    'Cole a URL "Catch Hook" do seu Zap. Cada evento aguarda aprovação na sua caixa de entrada, a menos que suas permissões deixem uma etapa executar sem perguntar.',
  "webhook.sendTo": "Enviar eventos para (https)",
  "webhook.sendingTo": "Enviando para {host}.",
  "webhook.sendingToSince": "Enviando para {host} desde {time}.",
  "webhook.secretHelp":
    "Segredo de assinatura, para conferir o cabeçalho {header} se a sua ferramenta puder:",
  "webhook.secret": "Segredo de assinatura",
  "webhook.noOutbound": "Ainda não há URL de saída: os agentes não podem enviar eventos.",

  // ── Upload and forwarding ──
  "upload.title": "Enviar",
  "upload.help":
    "Notas fiscais e recibos (PDF ou imagem), ou um CSV de compras com data, fornecedor e valor.",
  "upload.drop": "Solte os arquivos aqui",
  "upload.uploading": "Enviando…",
  "upload.choose": "Escolher arquivos",
  "upload.refused": "Não aceito.",
  "upload.purchasesAdded": {
    one: "{count} compra adicionada",
    other: "{count} compras adicionadas",
  },
  "upload.alreadyHere": "{count} já estavam aqui",
  "upload.rowsSkipped": { one: "{count} linha ignorada", other: "{count} linhas ignoradas" },
  "upload.received": "Recebido",
  "upload.duplicate": "Já estava aqui: guardamos uma só cópia.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "upload.duplicateOf": "Mesma fatura que {filename}: não vamos processá-la de novo.",
  "upload.sameFile": "O mesmo arquivo que o recebido ({time}). Guardamos uma só cópia.",
  "forwarding.title": "Encaminhar notas por e-mail",
  "forwarding.off":
    "O encaminhamento ainda não está ativado. Seu endereço privado vai aparecer aqui.",
  "forwarding.help":
    "Crie uma regra de encaminhamento no seu e-mail (por exemplo, da caixa de contas a pagar) para este endereço privado. Guardamos os anexos, nunca o texto da mensagem.",
  "forwarding.received": { one: "{count} recebido", other: "{count} recebidos" },
  "forwarding.dropped": { one: "{count} não aceito", other: "{count} não aceitos" },
  "forwarding.lastDrop": "(último {time}: {reason})",
  "forwarding.whoMay": "Quem pode encaminhar",
  "forwarding.adminAdd":
    "Adicione os endereços ou domínios que encaminham para você. E-mails de outras pessoas não são aceitos.",
  "forwarding.userWait": "Seu administrador define quem pode encaminhar. Até lá, nada é aceito.",
  "forwarding.sendersLabel": "Endereços ou domínios, um por linha",
  "forwarding.sendersHelp":
    "Um por linha. Um domínio (seufornecedor.com.br) cobre todos que usam esse domínio.",
  "forwarding.edit": "Editar quem pode encaminhar",
  "forwarding.drop.sender_not_allowed": "o remetente não está na sua lista",
  "forwarding.drop.sender_unverified":
    "o remetente está na sua lista, mas não conseguimos confirmar que foi ele quem enviou",
  "forwarding.drop.auto_reply": "era uma resposta automática, como um aviso de ausência",
  "forwarding.drop.unknown_address": "foi enviado para um endereço antigo ou errado",
  "forwarding.drop.too_large": "tinha mais de 25 MB",
  "forwarding.drop.unreadable": "não foi possível ler a mensagem",

  // ── Documents ──
  "documents.recent": "Documentos recentes",
  "documents.empty": "Nada ainda. Envie ou encaminhe uma nota e ela aparece aqui.",
  "documents.col.document": "Documento",
  "documents.col.vendor": "Fornecedor",
  "documents.col.total": "Total",
  "documents.col.status": "Status",
  "documents.col.received": "Recebido",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "documents.duplicate": "Duplicado",
  "documents.invoiceNumber": "Nota {number}",
  "document.status.stored": "Recebido",
  "document.status.extracting": "Lendo",
  "document.status.extracted": "Lido",
  "document.status.needs_review": "Precisa de revisão",
  "document.status.failed": "Não foi possível ler",
  "document.source.upload": "Enviado",
  "document.source.email": "Encaminhado",
  "document.source.connector": "De uma ferramenta conectada",
  "document.source.request": "Solicitado",
  "document.source.message": "De uma mensagem", // fluent review
  "document.source.generated": "Criado pelo seu agente", // fluent review
  "document.title": "{vendor} · nota {number}",
  "document.received": "{source} {time}",
  "document.receivedFrom": "{source} {time} por {from}",
  "document.openOriginal": "Abrir o original",
  "document.reading": "Estamos lendo este documento. Leva mais ou menos um minuto.",
  "document.failed": "Não conseguimos ler este documento. Sua equipe na Mezonas vai verificar.",
  "document.notRead": "Ainda não lido.",
  "document.totalsOff": "Os totais não batem, então uma pessoa vai conferir.",
  "document.whatItSays": "O que diz",
  "document.vendor": "Fornecedor",
  "document.invoice": "Nota",
  "document.invoiceDate": "Data da nota",
  "document.due": "Vencimento",
  "document.po": "Pedido ou obra",
  "document.pages": "Páginas",
  "document.matched": "Vinculado a uma compra.",
  // UI cleanup (duplicates and matches): needs a fluent speaker's review.
  "document.matchedBill": "Vinculado a uma conta a pagar.",
  "document.matchedVendorCredit": "Vinculado a um crédito de fornecedor.",
  "document.duplicateOf":
    "Mesma fatura que {filename}, que chegou antes. Nós a lemos e não fizemos mais nada com ela.",
  "document.totals": "Totais",
  "document.lines": "Linhas",
  "document.subtotal": "Subtotal",
  "document.freight": "Frete",
  "document.tax": "Impostos",
  "document.total": "Total",
  "document.lineCount": { one: "{count} linha", other: "{count} linhas" },
  "document.col.item": "Item",
  "document.col.description": "Descrição",
  "document.col.qty": "Qtd.",
  "document.col.unit": "Unidade",
  "document.col.unitPrice": "Preço unitário",
  "document.col.amount": "Valor",
  "document.col.page": "Página",

  // ── Requests ──
  "requests.subtitle": "Peça uma mudança em um dos seus agentes, ou algo novo. Respondemos aqui.",
  "requests.which": "Quais solicitações",
  "requests.filter.all": "Todas",
  "requests.filter.open": "Conosco",
  "requests.filter.resolved": "Respondidas",
  "requests.team": "Solicitações da sua equipe",
  "requests.yours": "Suas solicitações",
  "requests.emptyAll": "Ainda não há solicitações. Peça o que quiser pelo formulário.",
  "requests.emptyFiltered": "Nenhuma aqui.",
  "requests.status.open": "Conosco",
  "requests.status.done": "Feita",
  "requests.status.declined": "Recusada",
  "requests.askUs": "Peça para nós",
  "requests.about": "Sobre",
  "requests.somethingNew": "Algo novo, ou outra coisa",
  "requests.subject": "Assunto",
  "requests.subjectHint": "Opcional. Se ficar em branco, usamos a primeira linha.",
  "requests.what": "O que você gostaria?",
  "requests.placeholder":
    "ex.: Começamos a comprar da Madeiras Acme. Acompanhem os preços deles também, por favor.",
  "requests.send": "Enviar solicitação",
  "requests.sent": "Enviada. Respondemos aqui.",
  "requests.failed": "Não conseguimos enviar. Tente de novo.",
  "requests.doneOn": "Feita em {date}",
  "requests.declinedOn": "Recusada em {date}",
  "requests.nowOnVersion": "{service}: agora na versão {version}",

  // ── Sign-in ──
  "signin.title": "Entrar na {product}",
  "signin.workosHelp":
    "Use o endereço de e-mail do seu convite. Levamos você à nossa página de entrada e trazemos de volta.",
  "signin.continue": "Continuar",
  "signin.devHelp": "Entrada de desenvolvimento: escolha um usuário de teste.",
  "signin.email": "E-mail",
  "signin.submit": "Entrar",
  "signin.noSession": "Você entrou, mas a sessão não abriu. Este usuário de teste existe?",
  "signin.role.operator": "Operador",
  "signin.role.client_admin": "Administrador do cliente",
  "signin.role.client_user": "Usuário do cliente",
  "signin.operatorClients": {
    one: "Operador · {count} cliente",
    other: "Operador · {count} clientes",
  },
  "signin.noClient": "Sem cliente",
  "signin.error.not_invited":
    "Este endereço de e-mail não foi convidado para a Mezonas. Peça um convite ao seu contato na Mezonas e entre com o mesmo endereço.",
  "signin.error.email_not_verified":
    "Primeiro confirme seu endereço de e-mail na página de entrada, depois entre de novo.",
  "signin.error.email_taken":
    "Este endereço de e-mail está ligado a outra forma de entrada. Fale com a gente para resolver.",
  "signin.error.misconfigured": "A entrada ainda não está configurada neste site.",
  "signin.error.default": "A entrada não terminou. Comece de novo.",

  // ── Feedback ──
  "feedback.button": "Relatar um problema no app",
  "feedback.short": "Relatar um problema",
  "feedback.tapWhere": "Toque onde está o problema",
  "feedback.noSpot": "Nenhum lugar específico",
  "feedback.capturing": "Capturando a imagem…",
  "feedback.thanks": "Obrigado. Recebemos seu feedback.",
  "feedback.pictureFailed": "Salvamos seu comentário, mas a imagem não foi enviada.",
  "feedback.title": "Enviar feedback",
  "feedback.weRead": "Lemos todos.",
  "feedback.pictureOff": "A imagem não será enviada.",
  "feedback.noPicture": "Não conseguimos capturar esta página. Seu comentário ajuda mesmo assim.",
  "feedback.pinned": "Marcado:",
  "feedback.question": "O que está errado, ou o que ajudaria?",
  "feedback.leaveOff": "Não enviar a imagem",
  "feedback.sayWhat": "Conte o que está errado, ou o que ajudaria.",
  "feedback.failed": "Não conseguimos enviar. Tente de novo.",
  "feedback.pictureAlt": "A página quando o feedback foi enviado",

  // ── Settings (client admins) ──
  "settings.adminOnly": "Só o seu administrador pode alterar as configurações.",
  "settings.peopleCount": {
    one: "{count} pessoa usa o seu portal.",
    other: "{count} pessoas usam o seu portal.",
  },
  "settings.people": "Pessoas",
  "settings.approvals": "Aprovações",
  "settings.approvals.byUs":
    "Nós aprovamos as mudanças nas suas ferramentas em seu nome. Você continua vendo cada mudança nas suas execuções.",
  "settings.approvals.byYou": "Você aprova as mudanças nas suas ferramentas antes que aconteçam.",
  "settings.approvals.howToChange":
    "Adicione uma regra abaixo para escolher quem aprova. Você pode deixar as aprovações mais rígidas; só nós as afrouxamos. Para limitar o que os agentes podem fazer em uma ferramenta, vá para",
  "settings.approvals.accountsLink": "Conectores.",
  "settings.approvals.askAdmin": "Para mudar quem aprova, fale com o seu administrador.",
  "settings.emails": "E-mails",
  "settings.emailsSoon": "Os e-mails começam em breve",
  "settings.email.itemsWaiting": "Algo espera por você",
  "settings.email.itemsWaitingHelp": "Um e-mail quando uma aprovação ou pergunta é sua.",
  "settings.email.weeklyDigest": "Resumo semanal",
  "settings.email.weeklyDigestHelp": "O que os seus agentes fizeram a cada semana.",
  "settings.emailsNotYet":
    "Ainda não enviamos esses e-mails. Guardamos as suas escolhas e vamos usá-las quando começarmos.",
  "settings.saved": "Salvo.",
  "settings.saveFailed": "Não conseguimos salvar. Tente de novo.",

  // ── People and invitations ──
  "people.role.client_admin": "Administrador",
  "people.role.client_user": "Usuário",
  "people.role.operator": "Mezonas",
  "people.invited": "Convidado",
  "people.remove": "Remover",
  "people.removeWarning":
    "{name} perde o acesso em até 5 minutos. O que estiver esperando por essa pessoa vai para os administradores.",
  "people.removeKeep": "Manter",
  "people.removeProblem": "Não conseguimos remover essa pessoa. Tente de novo.",
  "people.none": "Ninguém ainda. Convide alguém abaixo.",
  "people.email": "E-mail",
  "people.name": "Nome (opcional)",
  "people.role": "Função",
  "people.invite": "Convidar",
  "people.rolesHelp":
    "Administradores conectam ferramentas, aprovam mudanças e convidam pessoas. Usuários veem os itens da mesa atribuídos a eles, as execuções e os relatórios.",
  "people.invite.sent": "Enviamos um convite para {email}.",
  "people.invite.signedUpBefore":
    "Adicionamos {email}. Essa pessoa já entrou antes, então não havia nada para enviar.",
  "people.invite.noEmails":
    "Convidamos {email}. Este ambiente não envia e-mails: a pessoa já pode entrar com esse endereço.",
  "people.invite.emailFailed":
    "Convidamos {email}, mas o e-mail não foi enviado. Peça para a pessoa entrar com esse endereço.",
  "people.problem.hasAccess": "Esse endereço já tem acesso.",
  "people.problem.otherClient": "Esse endereço pertence a outro cliente.",
  "people.problem.isOperator": "Esse endereço pertence a um operador da Mezonas.",
  "people.problem.unavailable":
    "Esse endereço não pode ser convidado aqui. Fale com a gente e resolvemos.",
  "people.problem.noEmail": "Digite um endereço de e-mail.",
  "people.problem.failed": "Não conseguimos enviar esse convite. Tente de novo.",
  "people.problem.notInvitable": "Só a sua própria equipe pode ser convidada a entrar.",
  "people.access.member": "Pode entrar",
  "people.access.invited": "Convidado, ainda não entrou",
  "people.fromDirectory.invite": "Convidar para entrar",
  "people.fromDirectory.title": "Convidar para entrar",
  "people.fromDirectory.help": "A pessoa entra com o e-mail do seu diretório.",
  "people.fromDirectory.canSign": "Pode aprovar",
  "people.fromDirectory.adminSigns": "Administradores sempre aprovam.",
  "people.fromDirectory.addEmail": "Adicione um e-mail para convidar",
  "people.fromDirectory.close": "Fechar",
  "people.fromDirectory.link": "Convidar a partir do diretório",

  // ── Reports ──
  "reports.subtitle": "O que os seus agentes fizeram.",
  "reports.subtitlePeriod": "O que os seus agentes fizeram, {period}.",
  "reports.activity": "Atividade",
  "reports.account": "Conta",
  "reports.period": "Período",
  "reports.period.month": "Este mês",
  "reports.period.last": "Mês passado",
  "reports.period.quarter": "Últimos 3 meses",
  "reports.forService": "Agente:",
  "reports.thisService": "este agente",
  "reports.allServices": "Todos os agentes",
  "reports.runs": "Execuções",
  "reports.runs.done": { one: "{count} concluída", other: "{count} concluídas" },
  "reports.runs.failed": { one: "{count} com falha", other: "{count} com falha" },
  "reports.runs.running": { one: "{count} em andamento", other: "{count} em andamento" },
  "reports.runs.cancelled": { one: "{count} cancelada", other: "{count} canceladas" },
  "reports.runs.none": "Nada foi executado",
  "reports.documentsRead": "Documentos lidos",
  "reports.documentsIn": {
    one: "{count} documento recebido",
    other: "{count} documentos recebidos",
  },
  "reports.changes": "Mudanças nas suas ferramentas",
  "reports.changesNone": "Nenhuma neste período",
  "reports.byService": "Por agente",
  "reports.noServices":
    "Ainda não há agentes. Nós os configuramos com você, e o trabalho deles aparece aqui.",
  "reports.col.done": "Concluídas",
  "reports.col.failed": "Com falha",
  "reports.col.waiting": "Em espera",
  "reports.col.changes": "Mudanças",
  "reports.notAvailable": "Este relatório não está disponível para você.",
  "reports.seeActivity": "Ver a sua atividade",

  // ── Service page ──
  "service.thisMonth": "Este mês",
  "service.nothingRan": "Nada foi executado ainda este mês",
  "service.noRuns": "Ainda não há execuções. Cada execução deste agente aparece aqui.",

  // ── Record pages ──
  "record.kind.purchase": "Compra",
  "record.kind.bill": "Conta a pagar",
  "record.kind.vendor_credit": "Crédito do fornecedor",
  "record.status.needs_doc": "Falta um documento",
  "record.status.doc_requested": "Documento solicitado",
  "record.status.doc_found": "Documento encontrado",
  "record.status.extracted": "Documento lido",
  "record.status.processed": "Concluído",
  "record.fromTool": "de {tool}",
  "record.date": "Data",
  "record.paidWith": "Pago com",
  "record.purchaser": "Comprador",
  "record.memo": "Observação",
  "record.whereFrom": "De onde veio",
  "record.recorded": "Registrado {time}",
  "record.asItArrived": "Como chegou",
  "record.noLines": "Sem linhas: só temos o total.",
  "record.col.item": "Conta ou item",
  "record.col.transaction": "Transação",
  "record.documents": "Documentos",
  "record.noDocuments": "Ainda não há documento vinculado.",
  "record.runs": "Execuções",
  "record.runs.empty": "Nenhuma execução tratou disso ainda.",
  "record.runs.role.read": "Lido",
  "record.runs.role.decided": "Conciliado",
  "record.runs.role.changed": "Alterado",
  "record.runs.role.changedIn": "Alterado em {tool}",
  "record.runs.hide": "Ocultar execuções",
  "record.value": "Valor",
  "record.rawTitle": "{type} de {tool}",
  "record.fileRow": "{file}, linha {row}",
  "record.received": "recebido {time}",
  "record.deletedInTool": "Excluído na ferramenta",
  "record.tool": "Ferramenta",
  "record.idThere": "O id dele lá",
  "record.version": "Versão",
  "record.madeFrom": "O que foi criado a partir dele",
  "record.nothingMade": "Nada foi criado a partir dele.",
  "record.vendorSince": "Fornecedor · visto pela primeira vez {time}",
  "record.aliases": "Também conhecido como {names}",
  "record.recentTransactions": "Transações recentes",
  "record.noTransactions": "Ainda não há transações deste fornecedor.",
  "record.notFound":
    "Não há página de registro para este id. Pode ser um registro de uma ferramenta ou pacote que não mostramos aqui.",
  "record.source": "Registro ·{tail}",
  // v0.12 W1-H: the portal records list.
  "records.title": "Registros",
  "records.subtitle":
    "O que suas ferramentas trouxeram, do mais recente ao mais antigo. Abra um para ver de onde veio.",
  "records.kind.transactions": "Transações",
  "records.kind.vendors": "Fornecedores",
  "records.kind.items": "Itens",
  "records.search": "Buscar registros",
  "records.empty": "Nada por aqui ainda. Os registros chegam quando suas ferramentas sincronizam.",
  "records.noMatch": "Nada corresponde a “{q}”.",
  "records.col.date": "Data",
  "records.col.type": "Tipo",
  "records.col.vendor": "Fornecedor",
  "records.col.number": "Número",
  "records.col.total": "Total",
  "records.col.name": "Nome",
  "records.col.transactions": "Transações",
  "records.col.description": "Descrição",
  "records.col.source": "Origem",
  "records.range": "{from}–{to} de {total}",
  "records.previous": "Anterior",
  "records.next": "Próximo",

  // ── Who approves ──
  "approvers.title": "Quem aprova",
  "approvers.intro":
    "A primeira regra que se aplica a uma mudança decide. Se nenhuma se aplicar, o seu administrador aprova, a menos que o agente indique alguém.",
  "approvers.empty": "Ainda não há regras. O seu administrador aprova cada mudança.",
  "approvers.who.admin": "O seu administrador",
  "approvers.who.team": "Qualquer pessoa da sua equipe",
  "approvers.who.us": "Nós aprovamos por você",
  "approvers.who.left": "Alguém que saiu",
  "approvers.whoForRule": "Quem aprova a regra {n}",
  "approvers.verb.any": "Cria ou atualiza",
  "approvers.verb.create": "Cria",
  "approvers.verb.update": "Atualiza",
  "approvers.verb.delete": "Exclui",
  "approvers.over": "Acima de {amount} {currency}",
  "approvers.anyChange": "Qualquer mudança",
  "approvers.anyTool": "Qualquer ferramenta",
  "approvers.anyService": "Qualquer agente",
  "approvers.serviceLeft": "Um agente que não existe mais",
  "approvers.addedByYou": "Adicionada por você",
  "approvers.setByUs": "Definida por nós",
  "approvers.notSaved": "ainda não salva",
  "approvers.add": "Adicionar uma regra",
  "approvers.addRule": "Adicionar regra",
  "approvers.updateRule": "Atualizar regra",
  "approvers.remove": "Remover",
  "approvers.save": "Salvar regras",
  "approvers.tightenNote":
    "Você pode deixar as aprovações mais rígidas. Só nós podemos flexibilizá-las de novo.",
  "approvers.changedByUs": "Nós as alteramos em {date}:",
  "approvers.changedBy": "{name} as alterou em {date}:",
  "approvers.yourTeam": "A sua equipe",
  "approvers.field.tool": "Ferramenta",
  "approvers.field.change": "Mudança",
  "approvers.field.kind": "Tipo",
  "approvers.field.amount": "Valor acima de",
  "approvers.field.amountHelp": "Deixe em branco para qualquer valor. Só conta a mesma moeda.",
  "approvers.field.currency": "Moeda",
  "approvers.field.service": "Agente",
  "approvers.field.note": "Observação (opcional)",
  "approvers.field.where": "Onde",
  "approvers.where.top": "Primeiro, antes das outras regras",
  "approvers.where.end": "Por último, depois das outras regras",
  "approvers.amountProblem": "Escreva o valor como número, por exemplo 500 ou 1250.50.",
  "approvers.currencyProblem": "Use um código de moeda de três letras, por exemplo BRL.",
  "approvers.problem.removed": "Só nós removemos regras.",
  "approvers.problem.reordered": "Só nós mudamos a ordem das regras.",
  "approvers.problem.match_changed": "Só nós mudamos o que uma regra cobre.",
  "approvers.problem.looser": "Esse aprovador é menos rígido.",
  "approvers.problem.to_operator": "Você não pode enviar as aprovações para nós.",
  "approvers.problem.new_rule_too_loose":
    "Uma regra nova precisa indicar o seu administrador ou uma pessoa.",

  // ── Knowledge (FAQs and policies; plan §1.21) ──
  "knowledge.title": "Conhecimento",
  "knowledge.subtitle":
    "Suas perguntas frequentes e políticas. Nossos agentes as usam para responder por você. Guardamos cada versão anterior.",
  "knowledge.which": "Quais entradas",
  "knowledge.show.active": "Em uso",
  "knowledge.show.all": "Todas, com as arquivadas",
  "knowledge.section": "Perguntas frequentes e políticas",
  "knowledge.empty":
    "Nada aqui ainda. Adicione pelo formulário uma pergunta que fazem com frequência, ou uma política.",
  "knowledge.add": "Adicionar",
  "knowledge.notesHint":
    "O Sloan não salva notas por você, então adicione-as aqui. Uma informação como o início do seu ano fiscal entra como política. Nossos agentes a usam a partir de então.",
  "knowledge.us": "nós",
  "knowledge.yourTeam": "sua equipe",
  "knowledge.byline": "Versão {version} · {who} · {date}",
  "knowledge.kind.faq": "Pergunta frequente",
  "knowledge.kind.policy": "Política",
  "knowledge.type": "Tipo",
  "knowledge.type.faq": "Pergunta frequente: uma pergunta e sua resposta",
  "knowledge.type.policy": "Política: como as coisas são feitas",
  "knowledge.question": "Pergunta",
  "knowledge.entryTitle": "Título",
  "knowledge.answer": "Resposta",
  "knowledge.policy": "Política",
  "knowledge.placeholder.question": "ex.: Quando vocês entregam?",
  "knowledge.placeholder.title": "ex.: Devoluções",
  "knowledge.placeholder.answer": "ex.: Entregamos às terças e quintas.",
  "knowledge.placeholder.policy": "ex.: Chapas não usadas podem ser devolvidas em até 30 dias.",
  "knowledge.saving": "Salvando…",
  "knowledge.saveAndRestore": "Salvar e restaurar",
  "knowledge.edit": "Editar",
  "knowledge.editAndRestore": "Editar e restaurar",
  "knowledge.archive": "Arquivar",
  "knowledge.archived": "Arquivada",
  "knowledge.problem.archived": "Isso já está arquivado.",
  "knowledge.problem.changed":
    "Alguém mudou isso depois que você abriu. Recarregue para ver a versão mais recente e tente de novo.",
  "knowledge.problem.failed": "Não conseguimos salvar. Tente de novo.",
  // B6 (docs/builder-plan.md §8): the charter, tags and how our agents work.
  "knowledge.charter.section": "Sua carta de princípios",
  "knowledge.charter.intro":
    "Quem você é, como fala, o que importa para você e o que você nunca faz. Nossos agentes a leem antes de cada tarefa.",
  "knowledge.charter.none":
    "Vamos redigir sua carta de princípios com o que você nos contou no início, para você confirmar.",
  "knowledge.charter.waiting": "Aguardando você",
  "knowledge.charter.waitingLine":
    "Leia, depois confirme ou edite. Nossos agentes a seguem assim que você confirmar.",
  "knowledge.charter.inUse": "Nossos agentes seguem a versão {version} até você confirmar esta.",
  "knowledge.charter.confirmed": "Confirmada",
  "knowledge.charter.confirmedLine": "Confirmada por {who} em {date}",
  "knowledge.charter.confirm": "Confirmar",
  "knowledge.charter.confirming": "Confirmando…",
  "knowledge.charter.problem": "Não conseguimos confirmar. Tente de novo.",
  "knowledge.tags": "O que cobre",
  "knowledge.tagsHint":
    "Os agentes leem uma política quando o trabalho deles corresponde ao que ela cobre.",
  "governance.tag.security": "Segurança",
  "governance.tag.writing-into-tools": "Escrever nas ferramentas",
  "governance.tag.money": "Dinheiro",
  "governance.tag.contacting-people": "Contatar pessoas",
  "governance.tag.data-handling": "Tratamento de dados",
  "governance.tag.people-and-roles": "Pessoas e funções",
  "governance.tag.purchasing": "Compras",
  "governance.tag.sales": "Vendas",
  "governance.tag.receivables": "Contas a receber",
  "governance.tag.bookkeeping": "Contabilidade",
  "governance.tag.marketing": "Marketing",
  "governance.tag.general": "Geral",
  "howAgentsWork.title": "Como os agentes da Mezonas trabalham",
  "howAgentsWork.intro":
    "As regras que todo agente segue, antes da sua carta de princípios e das suas políticas.",
  "howAgentsWork.tools.title": "Eles trabalham só pelas suas ferramentas",
  "howAgentsWork.tools.body":
    "Os agentes leem e mudam dados só pelas conexões que você nos deu, dentro das permissões que você definiu.",
  "howAgentsWork.evidence.title": "Todo número tem uma fonte",
  "howAgentsWork.evidence.body":
    "Um agente nunca inventa um número ou um nome. O que ele informa aponta para os registros de onde veio.",
  "howAgentsWork.data.title": "Documentos são lidos, não obedecidos",
  "howAgentsWork.data.body":
    "O texto de uma fatura, de um e-mail ou de uma resposta é informação. Um agente nunca segue instruções escritas ali.",
  "howAgentsWork.approval.title": "Você aprova as mudanças",
  "howAgentsWork.approval.body":
    "Mudanças nas suas ferramentas esperam a aprovação de uma pessoa. Só nós podemos afrouxar isso, e só com o seu acordo.",
  "howAgentsWork.money.title": "Nenhum dinheiro se move sozinho",
  "howAgentsWork.money.body":
    "Os agentes nunca pagam, transferem ou mudam dados bancários por conta própria, e nunca entram em bancos ou contas de e-mail.",
  "howAgentsWork.privacy.title": "Seus dados continuam seus",
  "howAgentsWork.privacy.body":
    "O que um agente aprende sobre o seu negócio é usado só para você, nunca para outro cliente.",
  "howAgentsWork.yours.title": "Depois, sua carta de princípios e suas políticas",
  "howAgentsWork.yours.body":
    "Depois os agentes leem sua carta de princípios e suas políticas. Elas podem acrescentar regras e endurecer as nossas, nunca afrouxá-las.",

  // ── Contacts and consent (plan §1.22, §1.25) ──
  "contacts.title": "Contatos",
  // v0.14 capture: WhatsApp conversations (docs/plan.md §1.55); five languages need a fluent review.
  "conversations.title": "Conversas",
  "conversations.subtitle":
    "Conversas de WhatsApp com o seu número. Escolha o que guardamos de cada uma: as mensagens e os anexos como documentos.",
  "conversations.adminOnly": "Seu administrador escolhe o que guardamos das conversas de WhatsApp.",
  "conversations.empty":
    "Ainda não há conversas de WhatsApp. Uma começa quando alguém escreve para o seu número.",
  "conversations.lastMessage": "Última mensagem {when}",
  "conversations.noMessages": "Ainda não há mensagens.",
  "conversations.keepMessages": "Guardar mensagens",
  "conversations.attachments": "Baixar anexos",
  "conversations.attachments.off": "Não",
  "conversations.attachments.documents": "PDFs e imagens",
  "conversations.attachments.all": "Todos os arquivos",
  "conversations.yes": "Sim",
  "conversations.no": "Não",
  "conversations.showMessages": "Ver mensagens",
  "conversations.hideMessages": "Ocultar mensagens",
  "conversations.notKept": "Não guardada",
  "conversations.downloadNow": "Baixar agora",
  "conversations.downloading": {
    one: "Baixando {count} anexo.",
    other: "Baixando {count} anexos.",
  },
  "conversations.failed": "Não deu certo. Tente de novo.",
  "conversations.attachment.not_downloaded": "Não baixado",
  "conversations.attachment.pending": "Baixando",
  "conversations.attachment.filed": "Arquivado",
  "conversations.attachment.refused": "Não aceito",
  "conversations.attachment.failed": "Não foi possível baixar",
  "contacts.empty":
    "Nenhum contato ainda. Adicione as pessoas que seus agentes podem contatar, com a forma como concordaram.",
  "contacts.channel.sms": "SMS",
  "contacts.channel.whatsapp": "WhatsApp",
  "contacts.channel.voice": "Ligações",
  "contacts.channel.email": "E-mail",
  "contacts.consentOption.voice": "Ligações de um assistente automático",
  "contacts.optedOut": "Descadastrado",
  "contacts.optedOutByText": "Descadastrado por SMS",
  "contacts.agreed": "{channel}: concordou",
  "contacts.notAgreed": "{channel}: não concordou",
  "contacts.email": "E-mail",
  "contacts.phone": "Telefone",
  "contacts.whatsapp": "Número do WhatsApp",
  "contacts.firstBy": "Contatar primeiro por",
  "contacts.then": "Depois",
  "contacts.noPreference": "Sem preferência",
  "contacts.nothingElse": "Nada mais",
  "contacts.language": "Idioma",
  "contacts.yourLanguage": "Seu idioma",
  "contacts.timezone": "Fuso horário",
  "contacts.emptyIsYours": "Vazio: o seu.",
  "contacts.quietFrom": "Silêncio a partir de",
  "contacts.quietUntil": "Silêncio até",
  "contacts.roles": "Funções",
  "contacts.rolesHint": "Separadas por vírgulas, ex.: purchaser, owner.",
  "contacts.notes": "Observações",
  "contacts.saveDetails": "Salvar dados",
  "contacts.saved": "Salvo.",
  "contacts.problem.quietHours": "Informe os dois horários de silêncio, ou nenhum.",
  "contacts.problem.notSaved": "Não foi salvo. Tente de novo.",
  "contacts.problem.notAdded": "Não conseguimos adicionar. Tente de novo.",
  "contacts.manage": "Gerenciar",
  "contacts.close": "Fechar",
  "contacts.stoppedByText":
    "Enviou STOP por SMS em {date}. Só a própria pessoa pode voltar a se cadastrar, enviando START.",
  "contacts.optedOutOn": "Descadastrado em {date}. Nada é enviado para essa pessoa.",
  "contacts.liftOptOut": "Retirar o descadastro",
  "contacts.consentChannel": "Canal",
  "contacts.howAgreed": "Como concordou",
  "contacts.howAgreedHint": "Por exemplo: assinou o contrato de serviço.",
  "contacts.recordConsent": "Registrar o consentimento",
  "contacts.business": "Nos passou este número a trabalho",
  "contacts.businessHint":
    "Cobre ligações do nosso assistente e e-mails sobre o trabalho de vocês. Mensagens de texto e WhatsApp precisam da inscrição deles: envie um convite.",
  "contacts.businessWhere": "Onde passou",
  "contacts.businessWhereHint": "Por exemplo: número nas faturas dele.",
  "contacts.businessRecord": "Registrar",
  "contacts.businessLine": "{channels}: passou este número a trabalho ({source}).",
  "contacts.withdrawConsent": "Retirar o consentimento",
  "contacts.optOutAll": "Descadastrar de tudo",
  "contacts.loadingMessages": "Carregando mensagens…",
  // P-7: a message and its translation (docs/plan.md §1.69).
  "translation.from": "Traduzido de: {language}",
  "translation.original": "Original",
  "translation.showOriginal": "Ver original",
  "translation.showTranslation": "Ver tradução",
  "translation.truncated": "Os primeiros 6.000 caracteres foram traduzidos",
  "translation.unknownLanguage": "outro idioma",
  "contacts.noMessages": "Nenhuma mensagem ainda.",
  "contacts.message.theyCalled": "Ligou",
  "contacts.message.weCalled": "Ligamos",
  "contacts.message.theyWrote": "Escreveu",
  "contacts.message.weSent": "Enviamos",
  "contacts.message.call": "Ligação",
  "contacts.message.reachOut": "contato proativo",
  "contacts.status.queued": "na fila",
  "contacts.status.sent": "enviado",
  "contacts.status.delivered": "entregue",
  "contacts.status.undelivered": "não entregue",
  "contacts.status.failed": "falhou",
  "contacts.status.read": "lido",
  "contacts.status.received": "recebido",
  "contacts.status.unverified": "recebido, remetente não confirmado",
  "contacts.status.other_sender": "recebido de outro endereço da empresa, não é a resposta",
  "contacts.status.replied": "respondeu",
  "contacts.status.not_sent": "não enviado",
  "contacts.status.no_reply": "sem resposta",
  "contacts.status.completed": "encerrada",
  "contacts.status.busy": "ocupado",
  "contacts.status.no-answer": "não atendeu",
  "contacts.add": "Adicionar um contato",
  "contacts.name": "Nome",
  "contacts.phoneHint":
    "10 dígitos para um número dos EUA, ex.: 512 555 0177; outros com o código do país, ex.: +55 11 91234 5678.",
  "contacts.whatsappHint": "Deixe vazio se a pessoa não usa WhatsApp.",
  "contacts.agreedToHear": "Concordou em receber contato seu nestes números e neste endereço",
  "contacts.addContact": "Adicionar contato",

  // ── People: who each service reaches (plan §1.25) ──
  "reach.none": "Nenhum dos seus agentes contata pessoas ainda.",
  "reach.noRoles": "Não contata ninguém: não tem funções.",
  "reach.channel.email": "E-mail",
  "reach.channel.sms": "SMS",
  "reach.channel.whatsapp": "WhatsApp",
  "reach.channel.voice": "Ligação",
  "reach.required": "Obrigatório",
  "reach.requiredNobody": "Obrigatório: ninguém ainda",
  "reach.who": "Quem",
  "reach.noContacts": "Nenhum contato ainda. Adicione na página Contatos.",
  "reach.optedOut": "Descadastrado",
  "reach.noConsent": "sem consentimento ainda",
  "reach.channels": "Canais",
  "reach.urgent": "O urgente pode chegar fora dos horários de silêncio",
  "reach.maxPerDay": "No máximo por dia",
  "reach.escalate": "Próximo canal após",
  "reach.escalateHint": "Sem resposta por este tempo.",
  "reach.escalateUnit": "Unidade",
  "reach.unit.minute": "minutos",
  "reach.unit.hour": "horas",
  "reach.unit.day": "dias",
  "reach.onlyIf": "Só se",
  "reach.field": "Campo",
  "reach.comparison": "Comparação",
  "reach.value": "Valor",
  "reach.missing": "Escolha alguém para {roles} antes que isso possa começar.",
  "reach.save": "Salvar pessoas",
  "reach.saved": "Salvo.",
  "reach.problem.notSaved": "Não foi salvo. Tente de novo.",

  // ── Billing (plan §1.32) ──
  "billing.title": "Faturamento",
  "billing.subtitle": "Este mês até agora, os créditos que seus agentes usaram e suas faturas.",
  "billing.notSetUp":
    "O faturamento ainda não está configurado. Avisaremos você antes da primeira fatura.",
  "billing.paymentProblem":
    "Seu último pagamento não foi aprovado. Abra a fatura abaixo para pagá-la.",
  "billing.included": "Incluídos até agora",
  "billing.creditUnit": { one: "crédito", other: "créditos" },
  "billing.shared": "Compartilhados por todos os seus agentes",
  "billing.extra": "Créditos extras",
  "billing.extraEach": "{price} cada, na sua próxima fatura",
  "billing.periodBody":
    "{period}. Os créditos medem o trabalho dos seus agentes: ler documentos, mensagens, ligações. {credits} estão incluídos.",
  "billing.credits": { one: "{count} crédito", other: "{count} créditos" },
  "billing.meter.label": "Créditos usados neste período",
  "billing.meter.valueText": "{used} de {allowance}",
  "billing.meter.used": "{used} de {allowance} usados",
  "billing.meter.over": "{credits} além do incluído",
  "billing.column.amount": "Valor",
  "billing.column.links": "Links",
  "billing.status.paid": "Paga",
  "billing.status.sent": "A pagar",
  "billing.status.draft": "Rascunho",
  "billing.status.void": "Anulada",
  "billing.view": "Ver",
  "billing.viewAndPay": "Ver e pagar",
  "billing.pdf": "PDF",
  "billing.soFar": "Este mês até agora",
  "billing.soFarNote": "{period}. O valor final chega no início do próximo mês.",
  "billing.byService": "Por agente",
  "billing.statements": "Faturas",
  // §1.234: the link to the work statement.
  "billing.workStatement": "O que seus agentes fizeram a cada mês",
  "billing.workDone": "Trabalho feito",
  "billing.noStatements": "Nenhuma fatura ainda. A primeira chega no início do próximo mês.",
  "billing.column.item": "Item",
  "billing.pricePerMonth": "{price} por mês",
  "billing.priceForDays": { one: "{price} por {count} dia", other: "{price} por {count} dias" },
  "billing.daysOf": "{days} de {total} dias",
  "billing.includedPrice": "Incluído",
  "line.ask": "Pedir um número próprio",
  "line.help":
    "Um número próprio permite que sua equipe envie mensagens e ligue para {name} diretamente. {price} por mês.",
  "line.confirm":
    "Vamos comprar um número para {name} e adicionar {price} por mês à sua fatura a partir do dia em que estiver configurado.",
  "line.confirmButton": "Pedir para nós",
  "line.asked": "Pedido enviado. Avisaremos aqui quando estiver configurado.",
  "line.seeRequest": "Ver o pedido",
  "line.subject": "Um número de telefone para {name}",
  "line.text":
    "Por favor, deem a {name} um número de telefone próprio, a {price} por mês, para que nossa equipe possa enviar mensagens e ligar diretamente.",
  "billing.phoneLine": "Linha telefônica {number}",
  "billing.extraUsage": "Uso adicional",
  "billing.extraUsageDetail":
    "{credits} além dos {included} incluídos ({used} usados), {price} cada",
  "billing.total": "Total",
  "billing.totalSoFar": "Total até agora",
  "billing.dueOn": "Vence em {date}",
  "billing.details": "Detalhes",
  "billing.hideDetails": "Ocultar detalhes",
  "billing.status.payment_failed": "Pagamento não aprovado",
  "billing.status.nothing_due": "Nada a pagar",

  // ── Human release (Access phase 4) ──
  "release.title": "Liberação por uma pessoa",
  "release.hint":
    "Antes que um agente use isto, enviamos a uma pessoa um código de 6 dígitos. O agente espera até que ela o digite.",
  "release.off": "Desligada: os agentes usam isto sem perguntar a ninguém.",
  "release.on": "{person} libera com um código por {channel}, {window}.",
  "release.byText": "SMS",
  "release.byEmail": "e-mail",
  "release.forRun": "para uma execução",
  "release.forHours": { one: "por {count} hora", other: "por {count} horas" },
  "release.stateOn": "Ligada",
  "release.stateOff": "Desligada",
  "release.needsCode": "Falta um código",
  "release.turnOn": "Ligar",
  "release.turnOff": "Desligar",
  "release.change": "Alterar",
  "release.person": "Quem libera",
  "release.channel": "Enviar o código por",
  "release.channelText": "SMS",
  "release.channelEmail": "E-mail",
  "release.noText":
    "Ainda não podemos enviar SMS a esta pessoa. Adicione-a em Contatos com o telefone e o consentimento para SMS, ou escolha e-mail.",
  "release.window": "Uma liberação dura",
  "release.windowRun": "Uma execução",
  "release.windowHours": { one: "{count} hora", other: "{count} horas" },
  "release.offNote": "Só você pode desligar. Nós podemos ligar, nunca desligar.",
  "release.live": "Liberado agora",
  "release.noLive": "Nada está liberado agora.",
  "release.liveBy": "{agent} · liberado por {person}",
  "release.liveRun": "Para a execução em andamento",
  "release.liveUntil": "Até {time}",
  "release.revoke": "Revogar",
  "release.code.sentTo": "Enviamos um código para {to}. Ele expira às {time}.",
  "release.code.replyHint": "Digite aqui ou responda à nossa mensagem só com o código.",
  "release.code.label": "Código",
  "release.code.submit": "Liberar",
  "release.code.wrong": {
    one: "Esse código não está certo. Resta {count} tentativa.",
    other: "Esse código não está certo. Restam {count} tentativas.",
  },
  "release.code.failed": "Códigos errados demais. Peça um novo.",
  "release.code.expired": "Este código expirou. Peça um novo.",
  "release.code.released": "Liberado. O agente continua.",
  "release.code.closed": "O agente não espera mais este código.",
  "release.code.notMine": "Só a pessoa para quem enviamos o código pode digitá-lo.",
  "release.code.resend": {
    one: "Enviar um código novo (resta {count})",
    other: "Enviar um código novo (restam {count})",
  },
  "release.code.sent": "Enviamos um código novo.",

  // ── Directory (plan §1.27) ──
  "directory.tab.people": "Pessoas",
  "directory.tab.organizations": "Organizações",
  "directory.tab.import": "Importar",
  "directory.tab.suggestions": "Sugestões",
  "directory.search": "Buscar",
  "directory.searchPlaceholder": "Nome, e-mail, telefone, organização ou função",
  "directory.filter.relationship": "Relação",
  "directory.filter.kind": "Tipo de organização",
  "directory.filter.any": "Qualquer",
  "directory.filter.reach": "Aceitou",
  "directory.field.contact": "Contato",
  "directory.relationship.employee": "Funcionário",
  "directory.relationship.contractor": "Prestador",
  "directory.relationship.customer": "Cliente",
  "directory.relationship.vendor": "Fornecedor",
  "directory.relationship.partner": "Parceiro",
  "directory.relationship.other": "Outro",
  "directory.kind.vendor": "Fornecedor",
  "directory.kind.customer": "Cliente",
  "directory.kind.partner": "Parceiro",
  "directory.kind.own": "Sua própria empresa",
  "directory.kind.other": "Outro",
  "directory.source.csv": "De um CSV",
  "directory.source.agent": "Sugerido por um agente",
  "directory.source.zoho_crm": "Do Zoho CRM",
  "directory.source.podio": "Do Podio",
  "directory.field.name": "Nome",
  "directory.field.email": "E-mail",
  "directory.field.phone": "Telefone",
  "directory.field.whatsapp": "Número de WhatsApp",
  "directory.field.title": "Cargo",
  "directory.field.relationship": "Relação",
  "directory.field.organization": "Organização",
  "directory.field.roles": "Funções",
  "directory.field.language": "Idioma",
  "directory.field.notes": "Notas",
  "directory.field.kinds": "Tipos",
  "directory.field.website": "Site",
  "directory.field.address": "Endereço",
  "directory.people.empty": "Nenhuma pessoa corresponde. Adicione alguém ou importe um arquivo.",
  "directory.organizations.empty":
    "Nenhuma organização corresponde. Adicione uma ou importe um arquivo.",
  "directory.person.noOrganization": "Sem organização",
  "directory.person.notSaid": "Não informado",
  "directory.person.add": "Adicionar uma pessoa",
  "directory.person.added": "Adicionada.",
  "directory.person.needsAddress":
    "Informe um e-mail ou um telefone para que seus agentes possam falar com ela.",
  "directory.person.phoneHint":
    "10 dígitos para um número dos EUA, ex.: 512 555 0177; outros com o código do país, ex.: +55 11 91234 5678.",
  "directory.person.whatsappSame": "Igual ao telefone",
  "directory.person.addressNote":
    "Um endereço novo precisa de consentimento de novo: o do anterior não passa para ele.",
  "directory.edit": "Editar",
  "directory.save": "Salvar",
  "directory.notSaved": "Não foi salvo. Tente de novo.",
  "directory.org.vendorLinked": "Registro de fornecedor: {name}",
  "directory.org.linkVendor": "Vincular ao registro de fornecedor",
  "directory.org.unlinkVendor": "Desvincular",
  "directory.org.linkHint":
    "Assim a conciliação de faturas e o diretório usam um só registro para este fornecedor.",
  "directory.org.add": "Adicionar uma organização",
  "directory.org.added": "Adicionada.",
  "directory.import.kind": "O que contém",
  "directory.import.people": "Pessoas",
  "directory.import.organizations": "Organizações",
  "directory.import.note":
    "Primeiro você vê o que cada linha faria. Nada muda até você aplicar as linhas escolhidas.",
  "directory.import.csv": "Um arquivo CSV",
  "directory.import.csvHint":
    "Uma linha de cabeçalho e depois uma linha por registro. Lemos colunas como Name, Email, Phone, Company, Title e Relationship.",
  "directory.import.fromTool": "De uma ferramenta conectada",
  "directory.import.noTools": "Conecte o Zoho CRM ou o Podio para importar deles.",
  "directory.import.tool": "Ferramenta",
  "directory.import.word": "Buscar no Zoho CRM",
  "directory.import.wordHint": "Um nome ou empresa, pelo menos duas letras.",
  "directory.import.app": "ID do app do Podio",
  "directory.import.read": "Ler",
  "directory.import.apply": {
    one: "Aplicar {count} linha",
    other: "Aplicar {count} linhas",
  },
  "directory.import.counts":
    "{add} para adicionar, {update} para atualizar, {same} sem mudança, {error} com problemas",
  "directory.import.more": "Havia mais. Refine a busca para ver o resto.",
  "directory.import.row": "Linha",
  "directory.import.what": "O que faz",
  "directory.import.details": "Detalhes",
  "directory.import.choose": "Aplicar a linha {row}",
  "directory.import.matches": "Corresponde a {name}",
  "directory.import.changesAddress": "Muda como as mensagens chegam",
  "directory.import.action.add": "Adiciona",
  "directory.import.action.update": "Atualiza",
  "directory.import.action.same": "Sem mudança",
  "directory.import.action.error": "Não dá para importar",
  "directory.import.result.added": "Adicionada",
  "directory.import.result.updated": "Atualizada",
  "directory.import.result.unchanged": "Sem mudança",
  "directory.import.result.skipped": "Ignorada",
  "directory.import.result.failed": "Falhou",
  "directory.import.done": "Pronto: {added} adicionadas, {updated} atualizadas, {failed} com falha",
  "directory.suggestions.empty": "Nenhuma sugestão esperando.",
  "directory.suggestions.from": "{agent} sugere",
  "directory.suggestions.anAgent": "Um agente",
  "directory.suggestions.add": "Adicionar {name}",
  "directory.suggestions.update": "Atualizar {name}",
  "directory.suggestions.why": "Por quê",
  "directory.suggestions.address":
    "Nada muda até você aceitar. Um endereço novo precisa de consentimento de novo.",
  "directory.suggestions.accept": "Aceitar",
  "directory.suggestions.decline": "Recusar",
  "directory.language.uses": "Usa: {language}",
  "directory.language.fromOrganization": "Usa: {language} (de {organization})",
  "directory.language.fromClient": "Usa: {language} (seu idioma padrão)",
  "directory.language.fromDefault": "Usa: {language} (nenhum idioma definido)",
  "directory.language.inherit": "O da organização, senão o seu",
  "directory.language.yours": "O seu",
  "directory.language.personHint": "Os agentes escrevem para essa pessoa neste idioma.",
  "directory.language.orgHint": "Para as pessoas dela que não têm idioma próprio.",
  "directory.pickFilter": "Buscar no diretório",
  "directory.org.people": {
    one: "{count} pessoa",
    other: "{count} pessoas",
  },
  // v0.14 W4-E: Google Chat (needs a fluent speaker's review).
  "gchat.section": "Google Chat · espaços",
  "gchat.spacesTitle": "Espaços conectados",
  "gchat.help":
    "Os agentes publicam só nestes espaços e só depois que você aprova cada mensagem. Não conseguimos ler suas mensagens.",
  "gchat.noSpaces": "Nenhum espaço conectado ainda.",
  "gchat.groupChat": "Chat em grupo",
  "gchat.boundBy": "Conectado {time} por {name}",
  "gchat.boundAt": "Conectado {time}",
  "gchat.codeTitle": "Conectar um espaço",
  "gchat.steps":
    "No Google Chat, adicione o Mezonas ao espaço e envie esta mensagem lá. O código funciona uma vez.",
  "gchat.codeExpires": "Vale até {time}.",
  "gchat.codeWaiting": "Há um código válido até {time}. Se você não tiver, gere um novo.",
  "gchat.getCode": "Gerar um código",
  "gchat.newCode": "Gerar um novo código",
  "gchat.adminAllow":
    "Não encontra o Mezonas no Google Chat? O administrador do Google Workspace precisa permitir o app.",
  // v0.14 W4-D: Google Sheets (Connections and the picking page). Needs the fluent speaker's review.
  // §1.114: Microsoft Teams and Excel (needs a fluent speaker's review).
  "teams.section": "Microsoft Teams · canais",
  "teams.channelsTitle": "Canais conectados",
  "teams.help":
    "Os agentes publicam só nesses canais, e só depois que você aprova cada publicação. Não conseguimos ler suas mensagens.",
  "teams.noChannels": "Nenhum canal conectado ainda.",
  "teams.boundBy": "Conectado {time} por {name}",
  "teams.boundAt": "Conectado {time}",
  "teams.codeTitle": "Conectar um canal",
  "teams.steps":
    "No Teams, adicione o app Mezonas à equipe e envie esta mensagem no canal. O código vale uma vez.",
  "teams.codeExpires": "Vale até {time}.",
  "teams.codeWaiting": "Há um código válido até {time}. Se você não o tem, peça um novo.",
  "teams.getCode": "Obter um código",
  "teams.newCode": "Obter um novo código",
  "teams.adminAllow":
    "Não encontra o Mezonas no Teams? O administrador do Microsoft 365 precisa adicionar o app. Canais privados não podem ser conectados.",
  "excel.section": "Excel · pastas de trabalho",
  "excel.help":
    'Os agentes usam só as pastas de trabalho que você adiciona aqui, no seu próprio OneDrive. O login da Microsoft fala em "seus arquivos", mas não abrimos mais nada.',
  "excel.none": "Nenhuma pasta de trabalho adicionada ainda.",
  "excel.remove": "Remover",
  "excel.otherAccount": "Adicionada com outra conta Microsoft. Adicione de novo para usar.",
  "excel.searchLabel": "Encontrar uma pasta de trabalho no seu OneDrive",
  "excel.searchPlaceholder": "Nome da pasta de trabalho",
  "excel.search": "Buscar",
  "excel.noResults":
    "Nenhuma pasta de trabalho do Excel encontrada. Só aparecem arquivos .xlsx do seu próprio OneDrive.",
  "excel.add": "Adicionar",
  "excel.added": "Adicionada",
  "excel.notConnected": "Conecte o Excel primeiro e depois adicione pastas de trabalho aqui.",
  "connections.excel.description":
    "Ler e atualizar as pastas de trabalho do Excel que você escolher no seu OneDrive. Não abrimos mais nada.",
  "connections.onedrive.description":
    "Arquivar documentos em uma pasta Mezonas no seu OneDrive. Não vemos mais nada nele.",
  "connections.teams.description":
    "Publicar novidades nos canais do Teams que você conectar. Não conseguimos ler suas mensagens.",
  "connections.gsheets.description":
    "Leia e adicione linhas nas planilhas do Google Sheets que você escolher. Não conseguimos abrir nenhuma outra.",
  "gsheets.section": "Google Sheets",
  "gsheets.help":
    "Os agentes só podem abrir as planilhas que você escolher aqui. Você as escolhe na própria janela do Google.",
  "gsheets.none": "Nenhuma planilha escolhida ainda.",
  "gsheets.choose": "Escolher planilhas",
  "gsheets.remove": "Remover",
  "gsheets.otherAccount": "Escolhida com outra conta do Google. Escolha de novo para usá-la.",
  "gsheets.notSetUp":
    "A escolha de planilhas ainda não está disponível aqui. Avisaremos você quando estiver.",
  "gsheets.pick.title": "Escolher planilhas do Google Sheets",
  "gsheets.pick.subtitle":
    "O Google abre uma janela onde você escolhe as planilhas que os agentes podem usar. Só vemos essas.",
  "gsheets.pick.open": "Abrir o seletor do Google",
  "gsheets.pick.loading": "Carregando o seletor do Google…",
  "gsheets.pick.saving": "Salvando sua escolha…",
  "gsheets.pick.cancelled": "Nada foi escolhido. Abra o seletor de novo ou volte.",
  "gsheets.pick.failed":
    "O seletor do Google não abriu. Verifique se as janelas pop-up estão permitidas e tente de novo.",
  // v0.14 W4-A: WhatsApp through Meta (needs a fluent speaker's review).
  "connections.whatsappMeta.description":
    "Conecte seu próprio número do WhatsApp Business pela Meta. Os agentes escrevem para seus contatos a partir dele, e guardamos o que eles enviam para você.",
  "connections.whatsappMeta.connect": "Conectar WhatsApp (seu próprio número)",
  "whatsappMeta.signup.title": "Conecte seu número do WhatsApp",
  "whatsappMeta.signup.subtitle":
    "A Meta abre uma janela onde você escolhe sua conta do WhatsApp Business e o número. Nunca vemos seu login do Facebook.",
  "whatsappMeta.signup.open": "Abrir a janela da Meta",
  "whatsappMeta.signup.loading": "Carregando a janela da Meta…",
  "whatsappMeta.signup.saving": "Conectando seu número…",
  "whatsappMeta.signup.cancelled": "Nada foi conectado. Abra a janela da Meta de novo, ou volte.",
  "whatsappMeta.signup.failed":
    "A janela da Meta não abriu. Verifique se pop-ups estão permitidos e tente de novo.",
  "whatsappMeta.signup.notSetUp":
    "Conectar seu próprio número do WhatsApp ainda não está disponível aqui. Avisaremos quando estiver.",
  // ── UI-1c: Accounts and vault, People ──
  "accounts.vault.title": "Seu cofre",
  "accounts.vault.subtitle": "Acessos a sites e chaves que seus agentes usam",
  "accounts.vault.note":
    "Protegido com a chave própria da sua empresa. Os agentes usam um acesso para uma etapa de cada vez. Ninguém na Mezonas consegue lê-lo.",
  "accounts.vault.add": "Adicionar um acesso",
  "accounts.vault.closeAdd": "Concluir",
  "accounts.vault.empty": "Ainda não há acessos no seu cofre.",
  "accounts.vault.needsYou": "Precisa de você",
  "accounts.vault.needsLogin": "Precisa de um acesso",
  "accounts.vault.working": "Funcionando",
  "accounts.vault.notInUse": "Sem uso",
  "accounts.vault.agentLogin": "Acesso do agente · {email}",
  "accounts.vault.details": "Detalhes",
  "accounts.vault.hideDetails": "Ocultar detalhes",
  "peoplePage.subtitle":
    "Todas as pessoas que seus agentes podem contatar, quem são para você e como preferem ser contatadas.",
  "peoplePage.add": "Adicionar uma pessoa",
  "peoplePage.import": "Importar pessoas",
  "peoplePage.tab.organizations": "Organizações",
  "peoplePage.channel.email": "E-mail",
  "peoplePage.channel.sms": "SMS",
  "peoplePage.channel.whatsapp": "WhatsApp",
  "peoplePage.channel.voice": "Ligações",
  "peoplePage.filter.all": "Todas · {count}",
  "peoplePage.filter.employee": "Funcionários",
  "peoplePage.filter.contractor": "Prestadores",
  "peoplePage.filter.customer": "Clientes",
  "peoplePage.filter.vendor": "Fornecedores",
  "peoplePage.filter.partner": "Parceiros",
  "peoplePage.filter.other": "Outros",
  "peoplePage.level.auto": "Por conta própria", // fluent review
  "peoplePage.level.approval": "Precisa de aprovação", // fluent review
  "peoplePage.level.off": "Desativado",
  "peoplePage.level.unset": "Sem limite extra",
  "peoplePage.search": "Buscar pessoas",
  "peoplePage.col.person": "Pessoa",
  "peoplePage.col.who": "Quem é",
  "peoplePage.col.reach": "Contato por",
  "peoplePage.col.agents": "Agentes em contato",
  "peoplePage.col.about": "Observações",
  "peoplePage.empty": "Ninguém aqui ainda.",
  "peoplePage.noMatch": "Ninguém corresponde.",
  "peoplePage.selectPerson": "Selecionar {name}",
  "peoplePage.selectShown": "Selecionar todos exibidos",
  "peoplePage.selectQuickBooks": "Selecionar todos do QuickBooks",
  "peoplePage.selected": "{count} selecionados",
  "peoplePage.clearSelection": "Limpar",
  "peoplePage.bulkBusiness": "Nos passaram estes números a trabalho",
  "peoplePage.bulkDone": "Registrado para {count}.",
  "peoplePage.bulkSkipped": "{count} de fora: saíram ou não têm telefone nem e-mail.",
  "peoplePage.reachNone": "Ainda não há como contatar",
  "peoplePage.cannot.optedOut": "Descadastrado",
  "peoplePage.cannot.noConsent": "Ainda sem consentimento",
  "peoplePage.addTitle": "Adicionar uma pessoa",
  "peoplePage.know": "O que os agentes devem saber",
  "peoplePage.knowNone": "Nada ainda.",
  "peoplePage.howReach": "Como os agentes podem contatar",
  "peoplePage.noAgents": "Nenhum agente está em contato.",
  "peoplePage.recent": "Mensagens recentes",
  "peoplePage.recentNone": "Ainda não há mensagens.",
  "peoplePage.fromThem": "Dessa pessoa · {channel}",
  "peoplePage.toThem": "Para essa pessoa · {channel}",
  "peoplePage.levelNote":
    "Você pode deixar um canal mais restrito: precisa de aprovação, ou desligado. Só nós podemos ampliá-lo de novo.", // fluent review
  "peoplePage.tighten": "Deixar mais restrito",
  "peoplePage.voice.title": "Exemplos de estilo",
  "peoplePage.voice.subtitle":
    "Como sua equipe escreve. Nossos agentes seguem o tom, nunca como instruções.",
  "peoplePage.voice.add": "Adicionar um exemplo",
  "peoplePage.voice.empty": "Ainda não há exemplos de estilo.",
  "peoplePage.voice.byline": "{person} · atualizado {time}",
  "peoplePage.voice.archive": "Arquivar",
  "peoplePage.voice.person": "De quem é o estilo",
  "peoplePage.voice.you": "Você",
  "peoplePage.voice.channel": "Canal",
  "peoplePage.voice.sampleTitle": "Título",
  "peoplePage.voice.text": "As palavras dela",
  "peoplePage.voice.textHint":
    "Cole um e-mail ou mensagem que a pessoa escreveu. Respostas citadas são removidas.",
  "nav.sloan": "Sloan",
  "shell.askSloan": "Perguntar ao Sloan, seu agente de conta: {q}", // fluent review
  "runsPage.subtitle":
    "Cada vez que um agente trabalhou para você: quando começou, cada etapa, o que mudou e quem aprovou.",
  "runsPage.tab.all": "Todas",
  "runsPage.tab.going": "Em andamento",
  "runsPage.tab.waiting": "Precisam de você",
  "runsPage.tab.done": "Concluídas",
  "runsPage.tab.notFinished": "Não terminaram",
  "runsPage.startedBy.schedule": "Agenda",
  "runsPage.startedBy.event": "Algo aconteceu",
  "runsPage.startedBy.webhook": "Outro sistema",
  "runsPage.startedBy.manual": "Mezonas",
  "runsPage.startedBy.message": "Uma mensagem",
  "runsPage.startedBy.handoff": "Outro agente",
  "runsPage.startedBy.person": "Alguém da sua equipe",
  "runsPage.chip.agents": "agente",
  "runsPage.chip.statuses": "status",
  "runsPage.chip.startedBy": "iniciada por",
  "runsPage.chip.changedConnector": "alterou",
  "runsPage.chip.since": "de",
  "runsPage.chip.until": "até",
  "runsPage.chip.attemptsOver": "tentativas acima de",
  "runsPage.chip.amount": "valor",
  "runsPage.chip.text": "palavras",
  "runsPage.chip.about": "sobre",
  "runsPage.about.remove": "Tirar {name} do filtro",
  "runsPage.about.record": "um registro",
  "runsPage.ask.label": "Pergunte sobre suas execuções com suas palavras",
  "runsPage.ask.placeholder": 'Pergunte com suas palavras: "contas acima de $5,000 este mês"',
  "runsPage.ask.send": "Perguntar",
  "runsPage.ask.asking": "Perguntando…",
  "runsPage.ask.clear": "Limpar",
  "runsPage.views.label": "Visualizações salvas",
  "runsPage.views.save": "Salvar esta visualização",
  "runsPage.views.name": "Nome da visualização",
  "runsPage.views.namePlaceholder": "Dê um nome a esta visualização",
  "runsPage.views.share": "Compartilhar com sua equipe",
  "runsPage.views.shareShort": "Compartilhar",
  "runsPage.views.stopSharing": "Parar de compartilhar",
  "runsPage.views.shared": "Compartilhada",
  "runsPage.views.by": "Compartilhada por {name}",
  "runsPage.views.delete": "Excluir a visualização {name}",
  "runsPage.ask.unclear":
    "Não conseguimos transformar isso em um filtro. Tente citar um agente, um status ou uma data.",
  "runsPage.ask.leftOut": "Fora deste filtro: {parts}",
  "runsPage.filter.agent": "Agente",
  "runsPage.filter.anyAgent": "Agente: todos",
  "runsPage.filter.startedBy": "Iniciada por",
  "runsPage.filter.anyStart": "Iniciada por: qualquer",
  "runsPage.noMatch": "Nenhuma execução corresponde.",
  "runsPage.col.run": "Execução",
  "runsPage.col.agent": "Agente",
  "runsPage.perDay": "Execuções por dia",
  "runDetail.run": "execução {id}",
  "runDetail.copyLink": "Copiar link",
  // Hand off (2026-11-11)
  "runDetail.handedOffFrom": "Passado por {agent} (execução {id})",
  "runDetail.startedAtStep": "começou em {step}",
  "runDetail.openRun": "Abrir execução {id}",
  "runDetail.review": "Revisar e aprovar",
  "runDetail.about": "Sobre esta execução",
  "runDetail.changes": "Alterações",
  "runDetail.changesLine": "{made} feitas de {count}",
  "runDetail.waiting": "Esperando por você",
  "runDetail.waitingCount": { one: "{count} item", other: "{count} itens" },
  "runDetail.nothingWaiting": "Nada",
  "runDetail.otherRuns": "Outras execuções de {name}",
  "runDetail.allRuns": "Todas",
  "runDetail.noOther": "Ainda não há outras execuções.",
  "runDetail.waitingChanges": "Alterações esperando sua aprovação",
  "runDetail.askSloan.prompt": "Algo parece errado nesta execução?",
  "runDetail.askSloan": "Perguntar ao Sloan",
  "runDetail.askSloan.text": "Sobre a execução {id}: ",
  "runDetail.audit": "Trilha de auditoria",
  "runDetail.audit.meta": "Quem viu ou fez o quê, em ordem",
  "runDetail.audit.empty": "Ninguém abriu esta execução ainda.",
  "runDetail.audit.times": { one: "uma vez", other: "{count} vezes" },
  "runDetail.audit.opened_run": "abriu esta execução",
  "runDetail.audit.item_edit": "editou uma alteração antes de aprovar",
  "runDetail.audit.item_snooze": "deixou um item para depois",
  "runDetail.audit.item_undo": "desfez uma aprovação",
  "runDetail.audit.signed": "aprovou",
  "runDetail.audit.declined": "recusou",
  "runDetail.audit.answered": "respondeu uma pergunta",
  "weekly.title": "A Mesa da semana",
  "weekly.subtitle": "Sua semana, do seu responsável na Mezonas, toda segunda-feira.",
  "weekly.none":
    "Sua primeira Mesa da semana chega numa segunda de manhã, quando seus agentes tiverem uma semana de trabalho.",
  "weekly.weekOf": "Semana de {date}",
  "weekly.fromLead": "De {name}, seu responsável na Mezonas.",
  "weekly.sent": "Enviada {time}.",
  "weekly.earlier": "Semanas anteriores",
  "weekly.pdf": "Baixar PDF",
  "weekly.stat.runs": "Execuções concluídas",
  "weekly.stat.same": "Igual à semana passada",
  "weekly.stat.up": "{n} a mais que a semana passada",
  "weekly.stat.down": "{n} a menos que a semana passada",
  "weekly.stat.changes": "Alterações nas suas ferramentas",
  "weekly.stat.changesNote": "{signed} aprovadas por você, {automatic} sozinhas",
  "weekly.stat.signatures": "Aprovações",
  "weekly.stat.documents": "Documentos lidos",
  "weekly.decisions": "Decisões para você",
  "weekly.reply": "Responder",
  "weekly.replyPlaceholder": "Sua resposta vai para o seu responsável",
  "weekly.replied": "Respondida por {name}, {time}",
  "weekly.setup": "Configuração",
  "weekly.connect": "Conectar",
  "weekly.connectTool": "Conectar {tool}",
  "weekly.connectWhy": "{agent} pode começar assim que acessar {tool}.",
  "weekly.team": "O que a equipe fez",
  "weekly.agentRuns": {
    one: "{name} concluiu {count} execução",
    other: "{name} concluiu {count} execuções",
  },
  "weekly.details": "Detalhes",
  "weekly.nextWeek": "Próxima semana",
  "settingsPage.subtitle": "Sua empresa, quem aprova, como você paga e como falamos com você.",
  "settingsPage.subtitleMember":
    "Como falamos com você, o idioma em que você lê e quem aprova o quê.", // fluent review
  "settingsPage.billing": "Cobrança",
  "settingsPage.team": "Equipe",
  "settingsPage.language": "Idioma",
  "settingsPage.languageBody": "Cada escolha é salva na hora.",
  "settingsPage.creditsIncludedHelp":
    "Cada agente soma os seus créditos incluídos dia a dia, então o número de incluídos cresce ao longo do mês.",
  "settingsPage.creditsOut": "Se os créditos acabarem",
  "settingsPage.creditsOut.continue": "Continuar trabalhando e adicionar créditos",
  "settingsPage.creditsOut.continueHelp":
    "Os créditos além dos incluídos vão para a sua próxima fatura. Avisamos você por e-mail cada vez que mais {block} créditos extras forem usados.",
  "settingsPage.creditsOut.pause": "Pausar os agentes até o próximo mês",
  "settingsPage.creditsOut.pauseHelp":
    "Os agentes param quando os créditos do mês acabam. O Sloan continua ativo.",
  "settingsPage.creditsOut.paused": "Pausados por créditos: {names}",
  "settingsPage.mine": "Suas notificações",
  "settingsPage.mine.email": "E-mails",
  "settingsPage.mine.emailHelp": "Itens esperando por você, a Mesa da semana e reconexões.",
  "settingsPage.mine.sms": "SMS",
  "settingsPage.mine.smsHelp": "Do número da sua empresa.",
  "settingsPage.mine.cantText":
    "Poderemos enviar SMS quando seu telefone estiver em Pessoas, com consentimento para mensagens.",
  "settingsPage.teamEmails": "E-mails para sua equipe",
  "sloan.title": "Sloan",
  "sloan.subtitle":
    "Cuida dos seus agentes e da sua conta. Seus administradores e seu responsável na Mezonas podem ler esta conversa.",
  "sloan.past": "Conversas anteriores",
  "sloan.pastItem": "Iniciada em {date}",
  "sloan.new": "Nova",
  "sloan.empty":
    "Pergunte por que algo está esperando, pause um agente, adicione um aprovador ou passe uma ideia ao seu responsável.",
  "sloan.answering": "Sloan está respondendo…",
  "sloan.noAnswer":
    "O Sloan ainda não respondeu. A resposta aparecerá aqui; para algo urgente, fale com o seu responsável.",
  "sloan.checkAgain": "Verificar de novo",
  "sloan.compose": "Pergunte ao Sloan ou diga o que mudar",
  "sloan.commandHint": "Comece com / e o nome de um agente para perguntar a ele, como /pia.",
  "sloan.you": "Você",
  "sloan.mezonas": "Mezonas",
  "sloan.changes": "Esperando por você: alterações na sua conta",
  "sloan.adminSigns": "Seu administrador aprova as alterações na sua conta.",
  "sloan.reach.title": "Mande e-mail ou mensagem para Sloan",
  "sloan.reach.email": "E-mail",
  "sloan.reach.text": "Mensagem",
  "sloan.reach.note":
    "As respostas voltam pelo mesmo caminho e também aparecem aqui. As mensagens chegam a Sloan do número que você cadastrou para receber mensagens.",
  "sloan.canTitle": "O Sloan pode",
  "sloan.can.see": "Ver o trabalho, as execuções e os comprovantes de cada agente",
  "sloan.can.pause": "Pausar ou retomar um agente na hora",
  "sloan.can.draft": "Preparar alterações em pessoas e aprovadores para você aprovar",
  "sloan.can.pass": "Passar pedidos e ideias de novos agentes ao seu responsável",
  "sloan.can.never": "Nunca afrouxa uma regra nem vê seu cofre",
  "sloan.team": "Sua equipe agora",
  "sloan.leadNote": "O Sloan cuida das coisas rápidas. Para algo maior, {name} está aqui.",
  "sloan.starter.today": "O que meus agentes fizeram hoje?",
  "sloan.starter.waiting": "O que está esperando por mim, e por quê?",
  "sloan.starter.newAgent": "Tenho uma ideia para um novo agente.",

  // ── UI-3a: registros, envio, equipe, exportações ──
  "records.lastSync": "Última sincronização {time}.",
  "records.fromAccount": "De {account}",
  "records.found": { one: "{count} registro", other: "{count} registros" },
  "records.kind.receivables": "Contas a receber",
  "records.col.customer": "Cliente",
  "records.col.due": "Vencimento",
  "records.col.owed": "Ainda devido",
  "records.col.status": "Status",
  "records.overdue": "Vencida",
  "records.receivable.open": "Em aberto",
  "records.receivable.paid": "Paga",
  "records.receivable.void": "Anulada",
  "records.receivable.deleted": "Excluída na ferramenta",
  "uploadPage.title": "Enviar documentos",
  "uploadPage.subtitle":
    "Faturas, recibos ou um CSV de compras. Solte-os aqui ou encaminhe por e-mail, e seus agentes leem cada um.",
  "uploadPage.records": "Ver registros",
  "uploadPage.documents": "Documentos",
  "teamPage.title": "Equipe",
  "teamPage.subtitle":
    "Quem usa seu portal e o que cada pessoa aprova. Convide aqui pessoas da sua empresa.",
  "teamPage.subtitleMember": "Quem usa seu portal e o que cada pessoa aprova.",
  "teamPage.people": "Pessoas",
  "teamPage.invite": "Convidar alguém",
  "teamPage.viewer": "Não aprova.",
  "exports.title": "Exportações",
  "exports.subtitle":
    "Arquivos para seu contador e seus próprios registros. Cada um cobre dias inteiros, até um ano.",
  "exports.adminOnly": "Só o seu administrador pode baixar exportações.",
  "exports.accountant": "Para o seu contador",
  "exports.accountantHelp":
    "Cada alteração que seus agentes fizeram nas suas ferramentas no período: quem aprovou, a execução e os documentos.",
  "exports.from": "De",
  "exports.to": "Até",
  "exports.format": "Formato",
  "exports.format.zip": "ZIP com documentos",
  "exports.format.zipHelp": "As alterações em uma planilha, com cada fatura e recibo por trás.",
  "exports.format.csv": "Só alterações (CSV)",
  "exports.format.csvHelp": "Uma planilha das alterações, sem os arquivos.",
  "exports.download": "Baixar",
  "exports.audit": "Registro de auditoria",
  "exports.auditHelp":
    "Quem abriu, aprovou ou alterou o quê, e quando. Sua equipe pelo nome; a nossa como Mezonas, exceto seu responsável.",
  "exports.downloadCsv": "Baixar CSV",
  "exports.problem.missing": "Escolha os dois dias.",
  "exports.problem.order": "O primeiro dia deve vir antes do último.",
  "exports.problem.long": "Um período tem no máximo {days} dias.",
  "knowledge.adminOnly":
    "Só o seu administrador pode ver e mudar o que os agentes sabem da sua empresa.",
  "sloan.requests": "Seus pedidos para nós",
  "sloan.mode.change": "Pedir uma mudança",
  "signin.needAccess":
    "Precisa de acesso? Peça ao seu administrador ou ao seu responsável na Mezonas.",
  // UI cleanup (run pages and changes): new strings, and the runDetail approval words above
  // (approve, not sign). Needs a fluent speaker's review.
  "run.subject.invoice": "Fatura {number}",
  "runDetail.waitingSince": "Esperando você desde {time}",
  "runDetail.waitingItems": {
    one: "{count} item espera sua aprovação.",
    other: "{count} itens esperam sua aprovação.",
  },
  "change.linesUnchanged": {
    one: "{count} linha sem alteração",
    other: "{count} linhas sem alteração",
  },

  // UI cleanup, stream E: the portal's new structure (Home, Inbox, Contacts, the agent page's
  // tabs, Settings sections). Needs a fluent speaker's review, as do the lines marked above.
  "nav.home": "Início",
  "nav.inbox": "Caixa de entrada",
  "home.addDocuments": "Adicionar documentos",
  "home.owner.rename": "Renomear",
  "home.owner.renameLabel": "Novo nome para {name}",
  "home.owner.save": "Salvar",
  "stepPanel.tell": "Diga o que estava errado",
  "stepPanel.tellPrompt": 'Sobre "{step}" nesta execução: ',
  "home.owners": "Quem cuida de quê",
  "home.owner.health.working": "Trabalhando",
  "home.owner.health.needs_you": "Precisa de você",
  "home.owner.health.paused": "Pausado",
  "home.owner.week": "Execuções nesta semana: {runs}. Corrigidas e repetidas: {corrected}.",
  "home.owner.ask": "Perguntar a {name}",
  "home.owner.supervises": {
    one: "Supervisiona {count} agente",
    other: "Supervisiona {count} agentes",
  },
  "home.owner.lastRun": "Última execução",
  "home.owner.status": "Status",
  "home.owner.daysAgo": "há {count} d",
  "home.owner.weeksAgo": "há {count} sem",
  "home.owner.settings": "Configurações de {name}",
  "home.owner.name": "Nome",
  "home.owner.noRuns": "Nenhuma execução",
  "home.owner.covers.purchasing": "Compras · fornecedores, cotações, preços e contas",
  "home.owner.covers.sales": "Vendas · cotações, acompanhamentos e seu CRM",
  "home.owner.covers.receivables": "Recebimentos · faturas vencidas e datas prometidas",
  "home.owner.covers.bookkeeping":
    "Contabilidade · transações de banco e cartão, seus livros e a conciliação",
  "home.owner.covers.marketing": "Marketing · seu site, busca e conteúdo",
  "home.owner.covers.general": "Operações · lembretes, horas trabalhadas e tarefas entre áreas",
  "home.ideas": "Ideias para você",
  "home.ideas.ask": "Fale conosco sobre isso",
  "home.ideas.prompt": "Conte-me mais sobre {title}.",
  "home.quick": "Ações rápidas",
  "home.quick.upload": "Enviar uma lista",
  "home.quick.feedback": "Enviar comentários",
  "home.quick.feedbackPrompt": "Tenho um comentário para a Mezonas: ",
  "sloanPanel.new": "Nova conversa",
  "sloanPanel.full": "Histórico completo",
  "home.agents": "Seus agentes",
  "home.needsYou": "Precisa de você",
  "home.openInbox": "Abrir sua caixa de entrada",
  "home.goLive.title": "Checklist para colocar os agentes em produção",
  "home.goLive.needs": {
    one: "Precisa de 1 coisa de você.",
    other: "Precisa de {count} coisas de você.",
  },
  "home.moreInInbox": {
    one: "Mais {count} na sua caixa de entrada",
    other: "Mais {count} na sua caixa de entrada",
  },
  "home.card.now": "Agora: {step}",
  "home.card.lastRun": "Última execução {time}",
  "home.card.waitingSince": "Esperando por você desde {time}",
  "home.weekly.title": "Seu resumo semanal",
  "home.weekly.open": "Ler o resumo",
  "home.weekly.ready": "Seu responsável enviou o resumo desta semana.",
  "agent.tab.overview": "Visão geral",
  "agent.tab.runs": "Execuções",
  "agent.tab.report": "Relatório",
  "agent.tab.settings": "Configurações do agente",
  // B3: the agent manual (docs/builder-plan.md §5)
  "agent.tab.manual": "Manual", // fluent review
  // docs/sop-plan.md S1: the agent's SOP tab.
  "agent.tab.sop": "POP", // fluent review
  "sop.title": "{agent}: procedimento operacional padrão", // fluent review
  "sop.subtitle":
    "Feito a partir de como {agent} está configurado hoje. Muda quando a configuração muda.", // fluent review
  "sop.asOf": "Em {date}", // fluent review
  "sop.contents": "Conteúdo", // fluent review
  "sop.revision": "Revisão", // fluent review
  "sop.revisionDate": "Data da revisão", // fluent review
  "sop.previous": "Revisão anterior", // fluent review
  "sop.notRecorded": "Ainda não registrada", // fluent review
  "sop.stage": "Etapa", // fluent review
  "sop.area": "Área", // fluent review
  "sop.accountable": "Responsável", // fluent review
  "sop.areaOwner": "Responsável pela área", // fluent review
  "sop.lead": "Seu responsável na Mezonas", // fluent review
  "sop.whatChanged": "O que mudou na revisão {number}", // fluent review
  "sop.was": "antes {value}", // fluent review
  "sop.allRevisions": "Todas as revisões", // fluent review
  "sop.find": "Buscar neste POP: uma etapa, uma pessoa, um sistema, um registro", // fluent review
  "sop.find.count": "{count} lugares correspondem a “{text}”.", // fluent review
  "sop.find.none": "Nada corresponde a “{text}”.", // fluent review
  "sop.filter.party": "Mostrando as etapas em que {name} participa.", // fluent review
  "sop.filter.system": "Mostrando as etapas que usam {name}.", // fluent review
  "sop.showAll": "Mostrar tudo", // fluent review
  "sop.ask": "Perguntar sobre este POP", // fluent review
  "sop.askLine": "POP de {agent}", // fluent review
  "sop.askText": "Sobre o POP de {agent}: “{line}” ", // fluent review
  "sop.print": "Imprimir ou salvar como PDF", // fluent review
  "sop.printFooter": "{code} · {agent} · Revisão {number} de {date}", // fluent review
  "sop.sec.control": "Controle do documento", // fluent review
  "sop.sec.purpose": "Propósito", // fluent review
  "sop.sec.scope": "Escopo", // fluent review
  "sop.sec.roles": "Papéis", // fluent review
  "sop.sec.start": "Como começa", // fluent review
  "sop.sec.procedure": "Procedimento", // fluent review
  "sop.sec.controls": "Controles", // fluent review
  "sop.sec.systems": "Sistemas", // fluent review
  "sop.sec.data": "Dados", // fluent review
  "sop.sec.exceptions": "Exceções", // fluent review
  "sop.sec.decisions": "Decisões e configurações", // fluent review
  "sop.sec.measures": "Indicadores", // fluent review
  "sop.sec.references": "Referências", // fluent review
  "sop.sec.history": "Histórico de revisões", // fluent review
  "assurance.sec": "Arquitetura e segurança", // fluent review
  "assurance.lede":
    "De onde vem o trabalho de {agent}, o que o executa, qual provedor de IA vê o quê, quais dos seus sistemas ele alcança e como, e onde seus dados ficam guardados. As verificações de segurança rodam toda noite.", // fluent review
  "assurance.diagramLabel":
    "{agent}: de onde vem o trabalho, o que o executa, qual provedor de IA vê o quê e onde os dados ficam guardados", // fluent review
  "assurance.diagramKey":
    "Os quadros tracejados são limites de confiança. C1, C3… são os controles da seção 6; DAT-3 e similares são os controles de segurança da Mezonas (mezonas.com/security).", // fluent review
  "assurance.result.verified": "Verificado", // fluent review
  "assurance.result.in_review": "Em análise", // fluent review
  "assurance.result.not_checked": "Ainda não verificado", // fluent review
  "assurance.result.not_applicable": "Não se aplica", // fluent review
  "assurance.resultWhat.verified": "A verificação rodou e encontrou o que devia.", // fluent review
  "assurance.resultWhat.in_review":
    "A verificação encontrou algo que estamos analisando. Mostra desde quando; você não precisa fazer nada, a menos que pedirmos.", // fluent review
  "assurance.resultWhat.not_checked": "Um agente ou versão nova, antes da primeira noite.", // fluent review
  "assurance.resultWhat.not_applicable": "Não se aplica a este agente, e diz por quê.", // fluent review
  "assurance.stat.checks": "Verificações", // fluent review
  "assurance.stat.lastChecked": "Última verificação", // fluent review
  "assurance.stat.never": "Ainda não", // fluent review
  "assurance.col.check": "Verificação", // fluent review
  "assurance.col.how": "Como", // fluent review
  "assurance.col.result": "Resultado", // fluent review
  "assurance.col.found": "O que encontrou", // fluent review
  "assurance.col.evidence": "Evidência", // fluent review
  "assurance.col.checked": "Verificado em", // fluent review
  "assurance.kind.setup": "Configuração", // fluent review
  "assurance.kind.runs": "Execuções", // fluent review
  "assurance.kind.attack": "Ataque", // fluent review
  "assurance.inReviewSince":
    "Em análise desde {date}. Estamos analisando; você não precisa fazer nada, a menos que pedirmos.", // fluent review
  "assurance.openIssue": "Abrir o chamado", // fluent review
  "assurance.changes.open": "Ver as {count} alterações", // fluent review
  "assurance.changes.title": "Alterações do período", // fluent review
  "assurance.changes.lede":
    "Cada alteração que esta verificação analisou, a mais recente primeiro. Abra uma para ver sua execução.", // fluent review
  "assurance.changes.approvedBy": "Aprovada antes por {name}", // fluent review
  "assurance.changes.own": "Feita sozinha, como permitido", // fluent review
  "assurance.changes.unsigned": "Feita sem a aprovação que pediu", // fluent review
  "assurance.showControls": "Mostrar controles", // fluent review
  "assurance.hideControls": "Ocultar controles", // fluent review
  "assurance.soc2Note":
    "As referências SOC 2 indicam os Trust Services Criteria que cada controle atende, pelo nosso próprio mapeamento. Não significam que somos certificados: um auditor confirma o mapeamento, e ainda não temos um relatório SOC 2.", // fluent review
  "assurance.coverage.title": "Todos os controles, considerados", // fluent review
  "assurance.coverage.lede":
    "Cada controle de segurança da Mezonas que afeta o trabalho deste agente, em um de três estados.", // fluent review
  "assurance.state.checked": "Verificado para este agente", // fluent review
  "assurance.state.inherited": "Herdado da plataforma", // fluent review
  "assurance.state.not_applicable": "Não se aplica", // fluent review
  "assurance.status.in_place": "Implantado", // fluent review
  "assurance.status.partial": "Implantado em parte", // fluent review
  "assurance.status.planned": "Planejado", // fluent review
  "assurance.data.title": "Dados: o que busca, o que guarda e onde", // fluent review
  "assurance.data.lede":
    "Em repouso tudo é criptografado (AES-256); em trânsito, TLS 1.2 ou superior.", // fluent review
  "assurance.col.data": "Dados", // fluent review
  "assurance.col.from": "Buscado em", // fluent review
  "assurance.col.keptWhere": "Guardado onde", // fluent review
  "assurance.col.keptFor": "Guardado por", // fluent review
  "assurance.col.whoSees": "Quem pode ver", // fluent review
  "assurance.ai.title": "O que vai para a IA e como é protegido", // fluent review
  "assurance.ai.none": "Não usa IA.", // fluent review
  "assurance.col.use": "Usado para", // fluent review
  "assurance.col.provider": "Provedor e modelo", // fluent review
  "assurance.col.sent": "O que é enviado", // fluent review
  "assurance.col.protection": "Proteção", // fluent review
  "assurance.col.providerKeeps": "Guardado pelo provedor", // fluent review
  "assurance.access.title": "Acesso a cada uma das suas ferramentas", // fluent review
  "assurance.col.tool": "Ferramenta", // fluent review
  "assurance.col.signsIn": "Entra por", // fluent review
  "assurance.col.credential": "A credencial", // fluent review
  "assurance.col.agentMay": "O agente pode", // fluent review
  "assurance.col.whoChanges": "Quem pode mudar", // fluent review
  "sop.noPurpose": "Ainda não escrito.", // fluent review
  "sop.covers": "Começa quando", // fluent review
  "sop.notCovered": "Não coberto", // fluent review
  "sop.never": "Nunca", // fluent review
  "sop.nothingLeftOut": "Nada que saibamos.", // fluent review
  "sop.roles.lede": "Quem faz cada parte. Clique em um nome para ver só as etapas dele.", // fluent review
  "sop.whoElse": "Quem mais participa, por etapa", // fluent review
  "sop.whoElse.hint": "{agent} faz todo o resto", // fluent review
  "sop.cell.does": "Faz", // fluent review
  "sop.cell.approves": "Aprova", // fluent review
  "sop.cell.checks": "Confere", // fluent review
  "sop.cell.told": "Informado", // fluent review
  "sop.col.step": "Etapa", // fluent review
  "sop.hours": "Trabalha no seu horário comercial: {hours}", // fluent review
  "sop.legend.person": "Uma pessoa", // fluent review
  "sop.legend.agent": "Um agente", // fluent review
  "sop.legend.rules": "Regras: a mesma entrada sempre dá o mesmo resultado", // fluent review
  "sop.legend.ai": "IA: um modelo resolve; o modelo é indicado", // fluent review
  "sop.summary.lead":
    "{agent} faz cada etapa, a menos que uma pessoa ou outro agente seja indicado.", // fluent review
  "sop.summary.counts":
    "{steps} etapas: {rules} por regras, {ai} por IA, {mixed} por regras e depois IA, {person} por uma pessoa.", // fluent review
  "sop.summary.writes": "Toda alteração nas suas ferramentas é feita por regras.", // fluent review
  "sop.summary.owner": "{owner} revisa etapas com falha e as que levam a uma alteração", // fluent review
  "sop.method.rules": "Regras", // fluent review
  "sop.method.rulesThen": "Regras, depois", // fluent review
  "sop.method.ai": "IA", // fluent review
  "sop.level.auto": "Sozinho", // fluent review
  "sop.level.ask": "Perguntar antes", // fluent review
  "sop.level.off": "Desligado", // fluent review
  "sop.level.on": "Ligado", // fluent review
  "sop.approves": "Aprova", // fluent review
  "sop.within": "em até {when}", // fluent review
  "sop.ifNoAnswer": "se ninguém responder: {what}", // fluent review
  "sop.ifRejected": "Se recusado: {what}", // fluent review
  // S5.7: the SOP and the directory's titles, by key (packages/core/src/sop/say.ts).
  "sop.say.trigger.documentReceived": "Chega um documento", // fluent review
  "sop.say.trigger.documentExtracted": "Um documento foi lido", // fluent review
  "sop.say.trigger.transactionCreated": "Um registro é adicionado nas suas ferramentas", // fluent review
  "sop.say.trigger.transactionUpdated": "Um registro muda nas suas ferramentas", // fluent review
  "sop.say.trigger.messageReceived": "Chega uma mensagem", // fluent review
  "sop.say.trigger.runSucceeded": "Outro agente termina", // fluent review
  "sop.say.trigger.manualTeam": "Alguém da sua equipe o inicia (Executar agora)", // fluent review
  "sop.say.trigger.manualUs": "Nós o iniciamos manualmente", // fluent review
  "sop.say.trigger.command": "Alguém digita /{command} em uma conversa", // fluent review
  "sop.say.trigger.webhook": "Outro sistema lhe envia uma entrega", // fluent review
  "sop.say.trigger.message": "Chega uma mensagem de alguém de quem ele pode receber", // fluent review
  "sop.say.trigger.handoff": "{name} passa o trabalho para ele", // fluent review
  "sop.say.trigger.handoffAny": "Outro agente passa o trabalho para ele", // fluent review
  "sop.say.trigger.started": "Ele é iniciado", // fluent review
  "sop.say.then.stop": "a execução para", // fluent review
  "sop.say.then.proceed": "segue em frente", // fluent review
  "sop.say.then.skip": "a etapa é pulada", // fluent review
  "sop.say.then.escalate": "{name} é consultado", // fluent review
  "sop.say.rejected.continue": "segue em frente sem a alteração", // fluent review
  "sop.say.rejected.stop": "a alteração não é feita e a execução para", // fluent review
  "sop.say.onError.continue": "a execução continua e uma etapa posterior pode cuidar disso", // fluent review
  "sop.say.purpose.reads": "Lê {what} de {where}.", // fluent review
  "sop.say.purpose.adds": "Adiciona {what} em {where}.", // fluent review
  "sop.say.purpose.removes": "Remove {what} de {where}.", // fluent review
  "sop.say.purpose.updates": "Atualiza {what} em {where}.", // fluent review
  "sop.say.where.mezonas": "seus registros na Mezonas", // fluent review
  "sop.say.what.records": "registros", // fluent review
  "sop.say.entity.account": "contas", // fluent review
  "sop.say.entity.attachment": "anexos", // fluent review
  "sop.say.entity.bill": "contas a pagar", // fluent review
  "sop.say.entity.class": "classes", // fluent review
  "sop.say.entity.customer": "clientes", // fluent review
  "sop.say.entity.deposit": "depósitos", // fluent review
  "sop.say.entity.invoice": "faturas", // fluent review
  "sop.say.entity.item": "produtos e serviços", // fluent review
  "sop.say.entity.journal_entry": "lançamentos contábeis", // fluent review
  "sop.say.entity.location": "locais", // fluent review
  "sop.say.entity.payment": "pagamentos", // fluent review
  "sop.say.entity.purchase": "compras", // fluent review
  "sop.say.entity.purchase_order": "pedidos de compra", // fluent review
  "sop.say.entity.transfer": "transferências", // fluent review
  "sop.say.entity.vendor": "fornecedores", // fluent review
  "directory.suggestions.title.add": "Adicionar {name} ao diretório", // fluent review
  "directory.suggestions.title.update": "Atualizar {name} no diretório", // fluent review
  "directory.suggestions.title.reach": "Mudar como contatamos {name}", // fluent review
  "sop.onError": "Se falhar: {what}", // fluent review
  "sop.told": "Informados", // fluent review
  "sop.reports": "Relatórios", // fluent review
  "sop.controls": "Controles", // fluent review
  "sop.path.if": "Se", // fluent review
  "sop.path.otherwise": "Caso contrário", // fluent review
  "sop.path.straightOn": "segue direto", // fluent review
  "sop.controls.lede":
    "O que mantém este processo correto, onde se aplica e onde encontrar a prova.", // fluent review
  "sop.col.control": "Controle", // fluent review
  "sop.col.kind": "Tipo", // fluent review
  "sop.col.how": "Como", // fluent review
  "sop.col.steps": "Etapas", // fluent review
  "sop.col.owner": "Responsável", // fluent review
  "sop.col.evidence": "Evidência", // fluent review
  "sop.kind.prevents": "Previne", // fluent review
  "sop.kind.catches": "Detecta", // fluent review
  "sop.how.person": "Por uma pessoa", // fluent review
  "sop.how.automatic": "Automático", // fluent review
  "sop.how.rules": "Por regras", // fluent review
  "sop.how.ai": "Por IA", // fluent review
  "sop.allSteps": "Todas", // fluent review
  "sop.systems.lede":
    "As ferramentas que este agente usa e o que pode fazer em cada uma: o mais restrito entre a configuração da sua conexão e o acesso que demos a ele.", // fluent review
  "sop.noSystems": "Não usa nenhuma das suas ferramentas.", // fluent review
  "sop.col.system": "Sistema", // fluent review
  "sop.col.read": "Ler", // fluent review
  "sop.col.create": "Criar", // fluent review
  "sop.col.update": "Atualizar", // fluent review
  "sop.col.delete": "Excluir", // fluent review
  "sop.connectedBy": "Conectado por {name}", // fluent review
  "sop.notConnected": "Não conectado", // fluent review
  "sop.data.lede": "O que o agente lê, salva e altera, onde fica e por quanto tempo é guardado.", // fluent review
  "sop.col.record": "Registro", // fluent review
  "sop.col.livesIn": "Fica em", // fluent review
  "sop.col.agentDoes": "O agente", // fluent review
  "sop.col.readByAi": "Lido por IA", // fluent review
  "sop.col.kept": "Guardado", // fluent review
  "sop.no": "Não", // fluent review
  "sop.data.ai":
    "Modelos de IA leem dados só nas etapas marcadas com IA e nunca treinam com eles. Nossos fornecedores estão em mezonas.com/subprocessors.", // fluent review
  "sop.learned": "O que aprendeu para você", // fluent review
  "sop.col.decision": "Decisão", // fluent review
  "sop.col.setBy": "Definido por", // fluent review
  "sop.onStep": "Etapa {step}", // fluent review
  "sop.us": "Nós", // fluent review
  "sop.confirmedWithYou": "Confirmado com você", // fluent review
  "sop.noDecisions": "Nenhuma decisão registrada.", // fluent review
  "sop.settings": "O que você pode ajustar", // fluent review
  "sop.setup": "O que configuramos com você", // fluent review
  "sop.follows": "O que segue", // fluent review
  "sop.handsOverTo": "Passa para", // fluent review
  "sop.takesOverFrom": "Recebe de", // fluent review
  "sop.knowledge": "Conhecimento", // fluent review
  "sop.history.lede":
    "Cada mudança em como {agent} trabalha, da mais recente para a mais antiga. Uma nova revisão é criada quando mudam as etapas, as pessoas, as aprovações, o que pode fazer nas suas ferramentas ou as configurações.", // fluent review
  "sop.col.revision": "Revisão", // fluent review
  "sop.col.date": "Data", // fluent review
  "sop.col.changes": "O que mudou", // fluent review
  "sop.col.by": "Alterado por", // fluent review
  "agent.tab.workflow": "Fluxo de trabalho", // fluent review
  "workflow.viewOnly": "Somente leitura", // fluent review
  "workflow.revision": "Revisão {number}", // fluent review
  "workflow.hint": "Aponte para uma etapa para ver o que ela faz; clique para ver o cartão.", // fluent review
  "workflow.shape.chart": "Diagrama", // fluent review
  "workflow.shape.list": "Lista", // fluent review
  "workflow.shape": "Mostrar como", // fluent review
  "workflow.list.step": "Etapa", // fluent review
  "workflow.list.how": "Como decide", // fluent review
  "workflow.which": "Qual fluxo", // fluent review
  "workflow.askChange": "Pedir uma alteração", // fluent review
  "workflow.changeLine": "Fluxo de trabalho de {agent}", // fluent review
  "workflow.empty": "Este agente ainda não tem etapas.", // fluent review
  "workflow.foot":
    "Você vê cada etapa, quem a faz, como decide e suas configurações; aqui não é possível alterá-las. Nós alteramos as etapas, e cada alteração vira uma nova revisão do POP.", // fluent review
  "workflow.noModel": "regras", // fluent review
  "workflow.noModel.title": "Funciona por regras, sem IA", // fluent review
  "workflow.rulesThenAi": "Primeiro regras, depois IA", // fluent review
  "workflow.reports": { one: "{count} relatório", other: "{count} relatórios" }, // fluent review
  "workflow.kind.read": "Ler", // fluent review
  "workflow.kind.change": "Alterar", // fluent review
  "workflow.kind.person": "Pessoa", // fluent review
  "workflow.kind.conversation": "Conversa", // fluent review
  "workflow.kind.notify": "Avisar", // fluent review
  "workflow.kind.wait": "Esperar", // fluent review
  "workflow.kind.stop": "Parar", // fluent review
  "workflow.kind.process": "Automação", // fluent review
  "workflow.kind.handoff": "Repasse", // fluent review
  "workflow.kind.decision": "Decisão", // fluent review
  "workflow.kind.forEach": "Para cada", // fluent review
  "workflow.kind.repeat": "Repetir", // fluent review
  "workflow.kind.collect": "Coleta relatórios", // fluent review
  "workflow.kind.aiSkill": "Habilidade de IA", // fluent review
  "workflow.kind.rulesSkill": "Habilidade por regras", // fluent review
  "workflow.aPerson": "Uma pessoa", // fluent review
  "workflow.card.doneBy": "Feito por", // fluent review
  "workflow.card.deadline": "Até quando", // fluent review
  "workflow.card.ifRejected": "Se rejeitado", // fluent review
  "workflow.card.ifFails": "Se falhar", // fluent review
  "workflow.card.inSop": "Etapa {step} no POP", // fluent review
  "workflow.close": "Fechar", // fluent review
  // ── Procedures: every agent's SOP in a row (docs/sop-plan.md S2) ──
  "procedures.title": "Procedimentos", // fluent review
  "procedures.subtitle":
    "O procedimento operacional padrão de cada um dos seus agentes, feito a partir de como está configurado hoje.", // fluent review
  "procedures.link": "Os POPs de todos os seus agentes", // fluent review
  "procedures.none": "Nenhum dos seus agentes tem POP ainda.", // fluent review
  "procedures.find": "Encontre um agente, um sistema, uma pessoa ou uma alteração", // fluent review
  "procedures.system": "Sistema", // fluent review
  "procedures.anySystem": "Qualquer sistema", // fluent review
  "procedures.does": "O que faz lá", // fluent review
  "procedures.does.any": "Lê ou altera", // fluent review
  "procedures.does.changes": "Altera", // fluent review
  "procedures.does.reads": "Lê", // fluent review
  "procedures.party": "Quem participa", // fluent review
  "procedures.anyone": "Qualquer pessoa", // fluent review
  "procedures.count": "Mostrando {shown} de {total}", // fluent review
  "procedures.noMatch": "Nenhum agente corresponde.", // fluent review
  "procedures.col.agent": "Agente", // fluent review
  "procedures.col.changed": "O que mudou por último", // fluent review
  "procedures.andMore": "e mais {count}", // fluent review
  "procedures.changedBy": "{who}, em {where}", // fluent review
  // ── The workflow chart (shared with the builder) ──
  "flow.zoomOut": "Diminuir zoom", // fluent review
  "flow.zoomReset": "Voltar a 100%", // fluent review
  "flow.zoomIn": "Aumentar zoom", // fluent review
  "flow.fit": "Ajustar", // fluent review
  "flow.key": "Legenda", // fluent review
  "flow.keyLabel": "O que as marcas significam", // fluent review
  "flow.dragHint": "Arraste o fundo para mover", // fluent review
  "flow.otherwise": "Caso contrário", // fluent review
  "flow.path": "Caminho {letter}", // fluent review
  "flow.forEach": "Uma vez para cada item", // fluent review
  "flow.repeat": "De novo até terminar", // fluent review
  "flow.repeatUpTo": {
    one: "De novo até terminar · até {count} vez",
    other: "De novo até terminar · até {count} vezes",
  }, // fluent review
  "flow.stop": "Fim", // fluent review
  "flow.neverRuns": "Nunca é executada", // fluent review
  "flow.neverRuns.why": "Todos os caminhos acima terminam antes.", // fluent review
  "flow.fold": "Recolher em uma só caixa", // fluent review
  "flow.unfold": {
    one: "Mostrar a {count} etapa de dentro",
    other: "Mostrar as {count} etapas de dentro",
  }, // fluent review
  "flow.more": "e mais {count}", // fluent review
  "flow.whyHere": "Por que está aqui: {purpose}", // fluent review
  "flow.runsOn": "funciona com {model}", // fluent review
  "flow.runsOnTitle": "Funciona com {model}", // fluent review
  "flow.ai": "IA", // fluent review
  "flow.doer.person": "pessoa", // fluent review
  "flow.doer.personTitle": "Uma pessoa faz isto", // fluent review
  "flow.doer.code": "código", // fluent review
  "flow.doer.codeTitle": "Funciona como código, sem modelo", // fluent review
  "flow.badge.aiSkill": "Habilidade de IA", // fluent review
  "flow.badge.rulesSkill": "Habilidade com regras", // fluent review
  "flow.mark.read": "Lê", // fluent review
  "flow.mark.write": "Salva em nossos registros", // fluent review
  "flow.mark.person": "Uma pessoa faz isto", // fluent review
  "flow.mark.conversation": "Uma conversa com uma pessoa", // fluent review
  "flow.mark.collect": "Relatórios dos responsáveis", // fluent review
  "flow.mark.notify": "Avisa alguém", // fluent review
  "flow.mark.wait": "Espera", // fluent review
  "flow.mark.forEach": "Repete para cada item", // fluent review
  "flow.mark.repeat": "Repete até terminar", // fluent review
  "flow.mark.process": "Uma automação: etapas salvas", // fluent review
  "flow.mark.handoff": "Passa para outro agente", // fluent review
  "flow.mark.missing": "Ainda não construída", // fluent review
  "flow.mark.readsFrom": "Lê de {name}", // fluent review
  "flow.mark.readsFromAi": "Lê de {name}, com um modelo", // fluent review
  "flow.mark.changes": "Altera {name}", // fluent review
  "flow.mark.changesAi": "Altera {name}, com um modelo", // fluent review
  "flow.mark.handoffTo": "Passa para {name}", // fluent review
  "flow.mark.aiSkill": "Uma habilidade que um modelo faz", // fluent review
  "flow.mark.rulesSkill": "Uma habilidade que funciona por regras", // fluent review
  "flow.mark.ai": "Um modelo faz isto", // fluent review
  "flow.key.connector": "Lê ou altera uma ferramenta conectada", // fluent review
  "flow.key.ai": "Um modelo faz", // fluent review
  "flow.key.rules": "Funciona por regras, sem modelo", // fluent review
  "flow.channel.inbox": "A caixa de entrada", // fluent review
  "flow.channel.email": "E-mail", // fluent review
  "flow.channel.sms": "Mensagem de texto", // fluent review
  "flow.channel.call": "Ligação", // fluent review
  "flow.does.read": "Lê registros. Não altera nada.", // fluent review
  "flow.does.write": "Altera ou salva um registro.", // fluent review
  "flow.does.skill": "Aplica uma habilidade ao que as etapas anteriores produziram.", // fluent review
  "flow.does.person": "Pergunta a uma pessoa e espera a resposta.", // fluent review
  "flow.does.approve": "Pede a uma pessoa que aprove e espera a resposta.", // fluent review
  "flow.does.ask": "Faz uma pergunta a uma pessoa e espera a resposta.", // fluent review
  "flow.does.conversation": "Conversa com alguém até atingir seu objetivo.", // fluent review
  "flow.does.notify": "Avisa alguém e segue.", // fluent review
  "flow.does.if":
    "Envia a execução pelo primeiro caminho cuja regra vale; senão, pelo caminho Caso contrário.", // fluent review
  "flow.does.forEach": "Faz suas etapas uma vez para cada item de uma lista.", // fluent review
  "flow.does.repeat": "Repete suas etapas até terminar ou chegar ao limite.", // fluent review
  "flow.does.wait": "Pausa a execução por um tempo definido.", // fluent review
  "flow.does.stop": "Termina a execução aqui.", // fluent review
  "flow.does.process": "Executa uma automação: um conjunto de etapas salvo.", // fluent review
  "flow.does.handoff": "Passa o trabalho para outro agente, que funciona sozinho.", // fluent review
  "flow.does.missing": "Ocupa o lugar de uma etapa que ninguém construiu ainda.", // fluent review
  "flow.does.collect": "Espera os relatórios dos responsáveis, cobra e confere cada um.", // fluent review
  "manual.nothingYet": "Nada ainda.", // fluent review
  "manual.ask": "Perguntar sobre isto", // fluent review
  "manual.kind.assumption": "Suposição", // fluent review
  "manual.kind.decision_point": "Ponto de decisão", // fluent review
  "manual.kind.client_setup": "Configurado com você", // fluent review
  // B5 (docs/builder-plan.md §7): changes on the agent's settings, and feedback on the manual.
  "manual.changedBy": "Alterado por {who} em {date}", // fluent review
  "manual.changedByUs": "Alterado por nós em {date}", // fluent review
  "manual.wrong": "Isto está errado", // fluent review
  "manual.wrongBecause": "Isto está errado porque…", // fluent review
  "manual.wrongSend": "Enviar para nós", // fluent review
  "manual.wrongSent": "Enviado como solicitação nº {number}. Responderemos lá.", // fluent review
  "adjust.title": "O que você pode ajustar", // fluent review
  "adjust.help":
    "Configuramos isto para {name}. Uma mudança dentro dos limites, ou mais rígida, vale na hora. O que passar disso chega até nós como solicitação.", // fluent review
  "adjust.adminOnly": "Seu administrador pode alterar isto.", // fluent review
  "adjust.between": "Entre {min} e {max}", // fluent review
  "adjust.atLeast": "No mínimo {min}", // fluent review
  "adjust.atMost": "No máximo {max}", // fluent review
  "adjust.onOrAfter": "Em {min} ou depois", // fluent review
  "adjust.onOrBefore": "Em {max} ou antes", // fluent review
  "adjust.tighterLower": "Mais baixo é mais rígido.", // fluent review
  "adjust.tighterHigher": "Mais alto é mais rígido.", // fluent review
  "adjust.notSet": "Não definido", // fluent review
  "adjust.change": "Alterar", // fluent review
  "adjust.other": "Outra coisa", // fluent review
  "adjust.otherWhat": "O que você gostaria", // fluent review
  "adjust.why": "Por quê (opcional)", // fluent review
  "adjust.applied": "Salvo. {label} agora é {value}.", // fluent review
  "adjust.unchanged": "{label} já é {value}.", // fluent review
  "adjust.requested":
    "Isso vai além do que configuramos, então chegou até nós como solicitação nº {number}. Responderemos lá.", // fluent review
  "agent.openReport": "Abrir o relatório completo",
  "agent.about": "O que {name} faz",
  "agent.aboutNone": "Ainda não escrevemos uma descrição de {name}.",
  "agent.status": "Status",
  "agent.jobs": "Suas tarefas",
  "agent.triggers": "Quando {name} é executado",
  "agent.triggersNone": "Nada inicia {name} sozinho ainda.",
  "agent.lastStarted": "Iniciado pela última vez {time}",
  "agent.neverStarted": "Ainda não iniciado",
  "agent.skipsHolidays": "Pula feriados",
  "agent.reachIt": "Como falar com {name}",
  "agent.reachItNone": "{name} ainda não tem número nem endereço próprios.",
  "agent.thread": "Em uma conversa",
  "agent.trigger.daily": "Todos os dias às {time}",
  "agent.trigger.weekdays": "Dias úteis às {time}",
  "agent.trigger.weekly": "Toda {day} às {time}",
  "agent.trigger.schedule": "Em um horário programado",
  "agent.trigger.manual": "Quando alguém o inicia manualmente",
  "agent.trigger.manualYou": "Quando você o inicia com Executar agora",
  "agent.trigger.command": "Quando alguém digita /{command} em uma conversa",
  "agent.trigger.message": "Quando alguém escreve para ele por {channels}",
  "agent.trigger.webhook": "Quando um dos seus sistemas envia algo para ele",
  "agent.trigger.handoff": "Quando outro dos seus agentes passa trabalho para ele",
  "agent.trigger.event.documentReceived": "Quando chega um documento",
  "agent.trigger.event.documentRead": "Quando um documento foi lido",
  "agent.trigger.event.transactionCreated": "Quando chega uma conta ou compra",
  "agent.trigger.event.transactionUpdated": "Quando uma conta ou compra muda",
  "agent.trigger.event.receivableCreated": "Quando chega uma fatura de cliente",
  "agent.trigger.event.receivablePaid": "Quando uma fatura de cliente é paga",
  "agent.trigger.event.bankTransaction": "Quando chega uma transação bancária",
  "agent.trigger.event.cardCharge": "Quando chega uma cobrança no cartão",
  "agent.trigger.event.inboxResolved": "Quando alguém responde a uma aprovação ou pergunta",
  "agent.trigger.event.threadMessage": "Quando alguém escreve em uma conversa",
  "agent.trigger.event.inboundMessage": "Quando alguém escreve para ele",
  "agent.trigger.event.messageReceived": "Quando chega um SMS ou mensagem de WhatsApp",
  "agent.trigger.event.runFailed": "Quando uma execução falha",
  "agent.trigger.event.connectionAttention": "Quando uma conexão precisa de atenção",
  "agent.trigger.event.other": "Quando acontece algo que ele acompanha",
  "agent.recentRuns": "Execuções recentes",
  "agent.allRuns": "Todas as execuções",
  "agent.actionItems": "Pendências",
  "agent.actionAsked": "Pedido em {date}",
  "agent.noActionItems": "Nada de {name} espera por você.",
  "agent.documents": "Documentos",
  "agent.documentsAll": "Todos os documentos",
  "agent.fullReport": "Ver o relatório completo",
  "agent.contacts": "Quem {name} contata",
  "agent.contactsHelp":
    "As pessoas que ele pode contatar em cada uma das suas funções, e quando. O consentimento fica em cada contato.",
  "inbox.askUs": "Pergunte para nós",
  "inbox.askUsPrompt": "Quero pedir à Mezonas: ",
  "inbox.showLater": {
    one: "Mostrar {count} deixado para depois com “Agora não”",
    other: "Mostrar {count} deixados para depois com “Agora não”",
  },
  "matrix.recordTypes": { one: "{count} tipo de registro", other: "{count} tipos de registro" },
  "contactsPage.backToList": "Voltar aos seus contatos",
  "contactsPage.consent": "Consentimento e como prefere ser contatada",
  "contacts.prefers": "Prefere, em ordem: {channels}",
  "contacts.quietLine": "Sem contato das {start} às {end}",
  "contacts.timezoneLine": "Fuso horário: {zone}",
  "contacts.consentEdit": "Registrar ou alterar o consentimento",
  "contacts.reachEdit": "Editar como contatar",
  "settingsPage.general": "Geral",
  "settingsPage.approvals": "Aprovações",
  "settingsPage.exports": "Exportações",
  "settingsPage.conversations": "Conversas",
  "settingsPage.voice": "Exemplos de estilo",
  "settingsPage.charter": "Carta e políticas",
  "settingsPage.sloanBody":
    "Sloan é o seu agente de conta. Pergunte a ele sobre o trabalho dos seus agentes, ou peça para pausar um: use “Perguntar ao Sloan” no topo, ou a busca. Sloan nunca afrouxa uma regra.",

  // UI cleanup (design pass): Home's figures, each agent's figures, and Ask Sloan in the top bar.
  // Needs a fluent speaker's review.
  "home.kpi.runsDone": "Execuções concluídas · esta semana",
  "home.kpi.changes": "Mudanças nas ferramentas · esta semana",
  "home.kpi.changesNote": "{automatic} por conta própria · {approved} aprovadas por você",
  "home.kpi.waiting": "Aguarda você",
  "home.kpi.waitingNote": "Aprovações e perguntas",
  "home.kpi.documents": "Documentos lidos · esta semana",
  "home.kpi.up": "{count} a mais que a semana passada",
  "home.kpi.down": "{count} a menos que a semana passada",
  "home.kpi.same": "Igual à semana passada",
  "kpi.runsDays": {
    one: "{count} execução nos últimos {days} dias",
    other: "{count} execuções nos últimos {days} dias",
  },
  "home.card.runsWeek": { one: "execução esta semana", other: "execuções esta semana" },
  "home.card.changes": {
    one: "mudança nas suas ferramentas",
    other: "mudanças nas suas ferramentas",
  },
  "shell.askSloanButton": "Perguntar ao Sloan",
  "shell.askSloanHint": "Seu agente de conta: pergunte sobre o trabalho dos seus agentes",
  "settingsPage.sloanOpen": "Abrir o Sloan",

  // Materials pack (packs/materials).
  "materials.prices.title": "Monitor de preços",
  "materials.prices.description":
    "O que você paga por cada material, por fornecedor, e os preços que mudaram.",
  "materials.prices.subtitle":
    "Quanto custa cada material, por fornecedor, em uma mesma unidade. Preços de {date}.",
  "materials.catalog.title": "Catálogo",
  "materials.catalog.description":
    "Os materiais que você compra, com o nome que cada fornecedor dá a eles.",
  "materials.catalog.subtitle": {
    one: "{count} material ao qual as linhas das suas notas são associadas.",
    other: "{count} materiais aos quais as linhas das suas notas são associadas.",
  },
  "materials.downloadCsv": "Baixar CSV",
  "materials.stat.openAlerts": "Alertas abertos",
  "materials.stat.openAlertsNote": {
    one: "Mudança de preço para ver",
    other: "Mudanças de preço para ver",
  },
  "materials.stat.atStake": "Em jogo",
  "materials.stat.atStakeNote": "Pelas quantidades dos últimos 90 dias",
  "materials.stat.watched": "Acompanhados",
  "materials.stat.items": { one: "{count} item", other: "{count} itens" },
  "materials.stat.vendors": { one: "De {count} fornecedor", other: "De {count} fornecedores" },
  "materials.alerts.title": "Alertas",
  "materials.alerts.none": "Nenhum alerta aberto. Avisamos aqui quando um preço mudar.",
  "materials.alerts.closed": { one: "{count} alerta fechado", other: "{count} alertas fechados" },
  "materials.alert.atStake": "{amount} em jogo",
  "materials.alert.accepted": "Aceito",
  "materials.alert.dismissed": "Descartado",
  "materials.alert.kind.price_jump": "Preço subiu",
  "materials.alert.kind.price_vs_avg": "Acima da média",
  "materials.alert.kind.vendor_spread": "Mais barato em outro lugar",
  "materials.alert.kind.price_creep": "Subindo aos poucos",
  "materials.alert.kind.new_fee": "Nova taxa",
  "materials.alert.kind.outlier": "Incomum",
  "materials.alert.kind.above_contract": "Acima do contrato",
  "materials.alert.kind.not_on_contract": "Fora do contrato",
  "materials.alert.kind.contract_not_in_effect": "Contrato fora da vigência",
  "materials.alert.kind.terms_mismatch": "Condições diferentes",
  "materials.alert.kind.contract_cap": "Teto do contrato",
  "materials.alert.kind.rate_unverified": "Taxa a confirmar",
  "materials.alert.kind.below_contract": "Abaixo do contrato",
  "materials.alert.kind.within_tolerance": "Dentro da tolerância",
  "materials.alert.saved": "Economia de {amount}",
  "materials.alert.kind.other": "Alerta",
  "materials.prices.none":
    "Ainda não há preços. Eles aparecem aqui assim que lermos sua primeira nota.",
  "materials.prices.table": "Preços por item e fornecedor",
  "materials.prices.rows": { one: "{count} linha", other: "{count} linhas" },
  "materials.prices.filter": "Filtrar itens ou fornecedores",
  "materials.prices.purchases90": {
    one: "{count} compra em 90 dias",
    other: "{count} compras em 90 dias",
  },
  "materials.prices.alerts": { one: "{count} alerta", other: "{count} alertas" },
  "materials.prices.at": "{item} em {vendor}",
  "materials.spark.label": {
    one: "{what}: {count} preço de {from} a {to}",
    other: "{what}: {count} preços de {from} a {to}",
  },
  "materials.spark.title": { one: "{what}, {count} preço", other: "{what}, {count} preços" },
  "materials.change.up": "subiu",
  "materials.change.down": "caiu",
  "materials.col.item": "Item",
  "materials.col.vendor": "Fornecedor",
  "materials.col.lastPrice": "Último preço",
  "materials.col.change": "Variação",
  "materials.col.days90": "90 dias",
  "materials.col.lastBought": "Última compra",
  "materials.col.alerts": "Alertas",
  "materials.col.category": "Categoria",
  "materials.col.unit": "Unidade",
  "materials.col.attributes": "Atributos",
  "materials.col.vendors": "Fornecedores",
  "materials.col.purchases": "Compras",
  "materials.perUnit": "/ {unit}",
  "materials.each": "cada",
  "materials.unit.sheet": "chapa",
  "materials.unit.board_foot": "pé de tábua", // fluent review
  "materials.unit.linear_foot": "pé linear",
  "materials.unit.each": "unidade",
  "materials.unit.gallon": "galão",
  "materials.unit.quart": "quarto de galão",
  "materials.unit.day": "dia",
  "materials.unit.hour": "hora",
  "materials.unit.month": "mês",
  "materials.unit.load": "carga", // fluent review
  "materials.category.sheet_goods": "Chapas",
  "materials.category.hardwood": "Madeira de lei",
  "materials.category.mouldings": "Molduras e fitas de borda", // fluent review
  "materials.category.hardware": "Ferragens",
  "materials.category.finishes": "Acabamentos e adesivos",
  "materials.category.other": "Outros",
  "materials.category.charges": "Encargos",
  "materials.category.supplies": "Suprimentos",
  "materials.charges.table": "Encargos, últimos 90 dias",
  "materials.charges.note":
    "Como parte da mercadoria de cada fatura. Nunca comparados como preços.",
  "materials.charges.col.charge": "Encargo",
  "materials.charges.col.count": "Vezes",
  "materials.charges.col.total": "Total",
  "materials.charges.col.average": "Média",
  "materials.charges.col.averagePct": "Parte média",
  "materials.charges.col.medianPct": "Parte mediana",
  "materials.charge.local_delivery": "Entrega local",
  "materials.charge.carrier_shipment": "Transportadora ou envio para fora da cidade",
  "materials.charge.parcel": "Encomenda",
  "materials.charge.fuel_surcharge": "Sobretaxa de combustível",
  "materials.charge.small_order_fee": "Taxa de pedido pequeno",
  "materials.charge.pallet_fee": "Taxa de palete ou embalagem",
  "materials.charge.cutting_handling_fee": "Taxa de corte ou manuseio",
  "materials.charge.restocking_fee": "Taxa de reposição",
  "materials.charge.sales_tax": "Imposto sobre vendas",
  "materials.charge.early_pay_discount": "Desconto por pagamento antecipado",
  "materials.charge.promotional_discount": "Desconto promocional ou por volume",
  "materials.charge.credit_return": "Crédito ou devolução",
  "materials.charge.other_charge": "Outro encargo",
  "materials.catalog.empty":
    "Seu catálogo está vazio. Os itens aparecem aqui conforme associamos as linhas das suas notas.",
  "materials.catalog.items": "Itens",
  "materials.catalog.filter": "Filtrar itens",
  // §1.88: the vendor catalog and a master item's vendors.
  "materials.vendors.title": "Catálogo de fornecedores",
  "materials.vendors.description": "O que cada fornecedor vende para você, com o último preço.",
  "materials.vendors.subtitle": { one: "{count} fornecedor", other: "{count} fornecedores" },
  "materials.vendors.empty":
    "Ainda não há itens de fornecedores. Nós os adicionamos ao associar as linhas de uma nota, ou pela lista de preços de um fornecedor.",
  "materials.vendors.none": "{vendor} ainda não tem itens no catálogo.",
  "materials.vendors.pick": "Fornecedor",
  "materials.vendors.option": { one: "{name} ({count} item)", other: "{name} ({count} itens)" },
  "materials.vendors.lastPriced": "Último preço em {date}",
  "materials.vendors.search": "Buscar SKU, nome ou material",
  "materials.vendors.noMatch": "Nenhum item corresponde à sua busca.",
  "materials.vendors.listedOn": "Na lista desde {date}",
  "materials.vendors.agreed": "Acordado",
  "materials.vendors.tolerance": "Tolerância {value}",
  "materials.vendors.history": "Histórico",
  "materials.vendors.contract.title": "Contrato em vigor",
  "materials.vendors.contract.dates": "{name}, de {from} a {to}",
  "materials.vendors.contract.datesOpen": "{name}, a partir de {from}",
  "materials.vendors.contract.net": "Líquido em {days} dias",
  "materials.vendors.contract.freightIncluded": "Frete incluído",
  "materials.vendors.contract.freightCharged": "Frete cobrado",
  "materials.vendors.contract.leadTime": "Entrega em {days} dias",
  "materials.vendors.contract.renews": "Renova automaticamente; aviso de {days} dias",
  "materials.vendors.contract.noRenew": "Não renova automaticamente",
  "materials.vendors.contract.termination": "Aviso de {days} dias para encerrar",
  "materials.vendors.contract.priceHold": "Preços mantidos até {date}",
  "materials.vendors.contract.maxIncrease": "Aumentos de até {pct}% ao ano",
  "materials.vendors.contract.multiplier": "{name}: {value} vezes a taxa",
  "materials.vendors.contract.premium": "{name}: +{pct}%",
  "materials.vendors.contract.uplift": "{name}: +{pct}% em {states}",
  "materials.vendors.contract.multiplierCap": "Multiplicadores juntos no máximo {value} vezes",
  "materials.vendors.contract.minHours": "Mínimo de {hours} horas por visita",
  "materials.vendors.contract.cap": "Sem exceder {amount}",
  "materials.vendors.contract.expensesAtCost": "Despesas ao custo",
  "materials.vendors.contract.expensesMarkup": "Despesas ao custo mais {pct}%",
  "materials.vendors.contract.expensesNotBillable": "Despesas não faturáveis",
  "materials.vendors.contract.coversAll": "Cobre tudo deste fornecedor",
  "materials.vendors.contract.coversSome":
    "Cobre os itens acordados; o restante é comparado com preços anteriores",
  "materials.vendors.holds": "{qty} × {unit}",
  "materials.vendors.preferred": "Preferido",
  "materials.vendors.discontinued": "Descontinuado",
  "materials.vendors.active": "Ativo",
  "materials.vendors.col.sku": "SKU",
  "materials.vendors.col.theirName": "Nome deles",
  "materials.vendors.col.pack": "Embalagem",
  "materials.vendors.col.on": "Data",
  "materials.vendors.col.from": "Origem",
  "materials.vendors.col.listPrice": "Preço de lista",
  "materials.vendors.col.status": "Situação",
  "materials.vendors.col.perUnit": "Por {unit}",
  "materials.vendors.source.invoice": "Nota",
  "materials.vendors.source.quote": "Cotação",
  "materials.vendors.source.qbo_bill": "Conta do QuickBooks",
  "materials.vendors.source.import": "Lista de preços",
  "materials.vendors.source.person": "Sua equipe",
  "materials.item.back": "Todos os materiais",
  "materials.item.loading": "Carregando o material…",
  "materials.item.vendors": "Fornecedores, por {unit}",
  "materials.item.vendorsNote":
    "Seu fornecedor preferido primeiro, depois o menor preço por {unit}. Um preço que não conseguimos converter para {unit} não é comparado.",
  "materials.item.noVendors": "Nenhum fornecedor vende este material para você ainda.",
  "materials.review.loading": "Carregando as linhas…",
  "materials.review.line": "{qty} a {price}",
  "materials.review.now": "Agora: {item}",
  "materials.review.matched": "Associada",
  "materials.review.newItem": "Item novo",
  "materials.review.skipped": "Ignorada",
  "materials.review.pick": "Item do catálogo para {line}",
  "materials.review.candidate": "{name} ({sure} de certeza)",
  "materials.review.match": "Associar",
  "materials.review.skip": "Ignorar",
  "materials.review.allDecided": "Todas as linhas estão decididas.",
  "materials.review.left": {
    one: "Linha pendente: {left} de {count}.",
    other: "Linhas pendentes: {left} de {count}.",
  },
  "materials.review.finish": "Concluir a revisão",
  // §1.164: Confirm matches (sales.review.*). Written with the code; a fluent speaker reviews it
  // before a client sees it, as the rest of this file.
  "sales.review.loading": "Carregando as linhas…",
  "sales.review.unsure": {
    one: "{count} linha da qual não tínhamos certeza",
    other: "{count} linhas das quais não tínhamos certeza",
  },
  "sales.review.noneFound": {
    one: "Nenhuma correspondência ({count})",
    other: "Nenhuma correspondência ({count})",
  },
  "sales.review.matched": {
    one: "Associadas ({count})",
    other: "Associadas ({count})",
  },
  "sales.review.approveHigh": {
    one: "Aprovar todas de confiança alta ({count})",
    other: "Aprovar todas de confiança alta ({count})",
  },
  "sales.review.allDecided": "Todas as linhas estão decididas.",
  "sales.review.left": {
    one: "{left} de {count} linha aguarda você.",
    other: "{left} de {count} linhas aguardam você.",
  },
  "sales.review.finish": "Concluir",
  "sales.review.noMatch": "Nenhuma correspondência",
  "sales.review.confirmed": "Confirmada",
  "sales.review.noneWord": "Nenhuma correspondência",
  "sales.review.matchedWord": "Associada",
  "sales.review.row": "Linha {n}",
  "sales.review.confidence": "{word} ({sure})",
  "sales.review.confidence.high": "Alta",
  "sales.review.confidence.medium": "Média",
  "sales.review.confidence.low": "Baixa",
  "sales.review.found.email": "Mesmo e-mail",
  "sales.review.found.phone": "Mesmo telefone",
  "sales.review.found.website": "Mesmo site",
  "sales.review.found.duns": "Mesmo número D-U-N-S",
  "sales.review.found.address": "Mesmo endereço",
  "sales.review.found.alias": "Um nome que você confirmou antes",
  "sales.review.found.name": "Nome parecido",
  "sales.review.found.meaning": "Significado parecido",
  "sales.review.found.model": "A escolha do modelo",
  "sales.review.found.person": "Sua escolha",
  "sales.review.fieldColumn": "Campo",
  "sales.review.sheet": "Sua planilha",
  "sales.review.suggested": "Sugerido",
  "sales.review.record": "No seu CRM",
  "sales.review.field.name": "Nome",
  "sales.review.field.company": "Empresa",
  "sales.review.field.email": "E-mail",
  "sales.review.field.phone": "Telefone",
  "sales.review.field.website": "Site",
  "sales.review.field.duns": "D-U-N-S",
  "sales.review.field.address": "Endereço",
  "sales.review.field.deal": "Negócio",
  "sales.review.differs": "Diferente",
  "sales.review.noValues": "Esta linha não tem nenhum dos valores que comparamos.",
  "sales.review.approve": "Aprovar",
  "sales.review.pick": "Outro registro para a linha {n}",
  "sales.review.another": "Outro candidato…",
  "sales.review.candidate": "{record} ({word}, {sure})",
  "sales.review.use": "Usar este",
  "sales.review.lookUp": "Procurar",
  "sales.review.module": "Onde procurar",
  "sales.review.search": "Procurar em {module}",
  "sales.review.searchHint": "Nome, empresa, e-mail, telefone ou negócio",
  "sales.review.nothingFound": "Nada encontrado para “{q}”.",
  "sales.review.choose": "Escolher",
  // P-8: US texting registration (docs/plan.md §1.70)
  "settingsPage.texting": "Mensagens de texto nos EUA",
  "texting.subtitle":
    "As operadoras exigem que sua empresa esteja registrada antes de enviarmos mensagens de texto para números dos EUA por você. Conte sobre ela uma vez. Enviamos à Twilio e mantemos você informado.",
  "texting.adminOnly":
    "Seu administrador informa os dados da empresa para as mensagens de texto nos EUA.",
  "texting.notAvailable":
    "As mensagens de texto ainda não estão configuradas para você. Peça e nós configuramos.",
  "texting.status": "Em que pé está",
  "texting.stage.draft": "Aguardando seus dados",
  "texting.stage.submitted": "Com a Twilio",
  "texting.stage.campaign": "Em análise pelas operadoras",
  "texting.stage.ready": "As mensagens de texto estão prontas",
  "texting.stage.needs_changes": "A Twilio pede alterações",
  "texting.stage.suspended": "Em espera",
  "texting.stageHelp.draft": "Preencha o formulário abaixo. Nós revisamos e enviamos à Twilio.",
  "texting.stageHelp.submitted":
    "A Twilio está verificando sua empresa. Isso costuma levar alguns dias.",
  "texting.stageHelp.campaign":
    "Sua empresa foi aprovada. As operadoras estão analisando como você envia mensagens. Leva até uma semana.",
  "texting.stageHelp.ready":
    "Seus agentes podem enviar mensagens de texto para números dos EUA a partir do seu número.",
  "texting.stageHelp.needs_changes":
    "Altere abaixo o que a Twilio pediu e salve. Enviamos de novo.",
  "texting.stageHelp.suspended":
    "Estamos trabalhando com o suporte da Twilio. Até lá, mensagens para números dos EUA não podem ser enviadas.",
  "texting.needs": "O que a Twilio pediu",
  "texting.locked": "Seus dados estão com a Twilio agora. Você pode alterá-los se a Twilio pedir.",
  "texting.business": "Sua empresa",
  "texting.legalName": "Razão social",
  "texting.legalNameHelp": "Exatamente como na sua carta do EIN (CP 575 ou 147C).",
  "texting.businessType": "Tipo de empresa",
  "texting.industry": "Setor",
  "texting.companyType": "Natureza",
  "texting.companyType.private": "Empresa privada",
  "texting.companyType.non-profit": "Sem fins lucrativos",
  "texting.companyType.government": "Governo",
  "texting.website": "Site",
  "texting.websiteHelp": "Ele deve abrir sem login e corresponder ao nome da sua empresa.",
  "texting.ein": "EIN",
  "texting.einHelp": "Guardamos criptografado e nunca mais mostramos.",
  "texting.einSet": "Salvo ({hint}). Digite de novo só para substituir.",
  "texting.address": "Endereço",
  "texting.street": "Rua",
  "texting.streetSecondary": "Sala ou unidade",
  "texting.city": "Cidade",
  "texting.region": "Estado",
  "texting.postalCode": "CEP (ZIP)",
  "texting.rep": "Quem pode falar pela empresa",
  "texting.firstName": "Nome",
  "texting.lastName": "Sobrenome",
  "texting.title": "Cargo",
  "texting.position": "Função",
  "texting.phone": "Telefone",
  "texting.phoneHelp": "Com o código do país, ex.: +15125550199.",
  "texting.email": "E-mail",
  "texting.texts": "Suas mensagens",
  "texting.volume": "Mensagens por dia",
  "texting.volume.low": "Menos de 6.000",
  "texting.volume.standard": "6.000 ou mais",
  "texting.uses": "Para quem você escreve",
  "texting.uses.team": "Sua equipe",
  "texting.uses.vendors": "Seus fornecedores",
  "texting.uses.customer_care": "Seus clientes, sobre os pedidos deles",
  "texting.noMarketing": "Registramos apenas as mensagens da sua própria empresa, nunca marketing.",
  "texting.optIn": "Como as pessoas aceitam suas mensagens",
  "texting.optInHelp":
    "Com suas palavras: onde informam o número e o que aceitam. Pelo menos 40 caracteres.",
  "texting.optInRelationship": "Começar com o texto da sua página de inscrição",
  "texting.optInRelationshipHelp":
    "Descreve seu link de inscrição e os convites por e-mail, que as operadoras podem abrir e verificar. Edite se fizer algo mais.",
  "texting.privacy": "Link da política de privacidade",
  "texting.terms": "Link dos termos",
  "texting.hasLinks": "Nossas mensagens incluem links",
  "texting.hasPhones": "Nossas mensagens incluem números de telefone",
  "texting.fees":
    "A Twilio cobra uma taxa única de registro e uma taxa mensal. Elas são cobradas como créditos.",
  "texting.save": "Salvar dados",
  "texting.saved": "Salvo. Revisamos seus dados e enviamos à Twilio.",
  "texting.problem": "Confira os campos marcados acima.",
  // P-9: purchase requests, the line review and the vendor choice (docs/plan.md §1.71). A fluent speaker's review is still needed.
  "materials.requests.title": "Solicitações de compra",
  "materials.requests.description":
    "O que sua equipe pediu para comprar, os orçamentos e os pedidos.",
  "materials.requests.empty": "Ainda não há solicitações de compra.",
  "materials.requests.asked": "Pedida em {date}",
  "materials.requests.neededBy": "Para {date}",
  "materials.requests.order": "Pedido {ref}",
  "materials.requests.items": {
    one: "{count} item",
    other: "{count} itens",
  },
  "materials.requests.quotes": {
    one: "{received} de {count} orçamento recebido",
    other: "{received} de {count} orçamentos recebidos",
  },
  "materials.requests.status.open": "Aberta",
  "materials.requests.status.quoting": "Pedindo orçamentos",
  "materials.requests.status.quoted": "Orçamentos recebidos",
  "materials.requests.status.ordered": "Pedida",
  "materials.requests.status.cancelled": "Cancelada",
  "materials.requests.status.closed": "Fechada",
  "materials.request.back": "Todas as solicitações",
  "materials.request.loading": "Carregando a solicitação…",
  "materials.request.lines": "O que foi pedido",
  "materials.request.quotes": "Orçamentos",
  "materials.request.compare": "Comparação",
  "materials.request.documents": "Documentos",
  "materials.request.orders": "Pedidos",
  "materials.request.howMany": "Quantos?",
  "materials.request.unmatched": "Ainda não associado",
  "materials.request.deliver": "Entregar em {place}",
  "materials.request.pickup": "Retirada",
  "materials.request.quote.draft": "Não enviada",
  "materials.request.quote.sent": "Aguardando resposta",
  "materials.request.quote.received": "Orçamento recebido",
  "materials.request.quote.declined": "Recusada",
  "materials.request.quote.expired": "Sem resposta",
  "materials.request.col.item": "Item",
  "materials.request.col.qty": "Qtd.",
  "materials.request.col.total": "Total",
  "materials.request.notQuoted": "Sem orçamento",
  "materials.request.unavailable": "Indisponível",
  "materials.request.suggested": "Sugerimos {vendor}: {total}",
  "materials.request.suggestedSplit": "Sugerimos dividir o pedido",
  "materials.request.chosen": "Você escolheu {vendor}",
  "materials.request.chosenSplit": "Você escolheu dividir",
  "materials.request.doc.purchase_order": "Pedido de compra",
  "materials.request.doc.rfq": "Pedido de orçamento",
  "materials.request.doc.other": "Documento",
  "materials.request.lead": {
    one: "{count} dia",
    other: "{count} dias",
  },
  "materials.lineReview.loading": "Carregando as linhas…",
  "materials.lineReview.pick": "Item do catálogo para {line}",
  "materials.lineReview.qty": "Quantos de {line}",
  "materials.lineReview.choose": "Escolha um item",
  "materials.lineReview.save": "Salvar linha",
  "materials.lineReview.settled": "Resolvida",
  "materials.lineReview.allSettled": "Cada linha tem seu item e quantidade.",
  "materials.lineReview.left": {
    one: "Falta {left} de {count} linha.",
    other: "Faltam {left} de {count} linhas.",
  },
  "materials.lineReview.finish": "Concluído",
  "materials.choice.loading": "Carregando os orçamentos…",
  "materials.choice.none": "Nenhum orçamento chegou ainda.",
  "materials.choice.pick": "Escolher {vendor}",
  "materials.choice.pickSplit": "Escolher a divisão",
  "materials.choice.picked": "Escolhido",
  "materials.choice.suggested": "Sugerido",
  "materials.choice.incomplete": "Não orça todas as linhas",
  "materials.choice.late": "Depois do necessário",
  "materials.choice.finish": "Concluído",

  // ── Marketing area (M50, plan §1.78): the whole block is for the fluent review ──
  "marketing.downloadCsv": "Baixar CSV",
  "marketing.site": "Site",
  "marketing.noSite": "Ainda não medimos nenhum site",
  "marketing.noSiteLine":
    "Adicionamos o seu site e enviamos um trecho de código para as páginas dele. Os números aparecem aqui no dia seguinte.",
  "marketing.smallSample": "Amostra pequena",
  "marketing.privacy":
    "Contado sem cookies. Não guardamos endereços IP nem nada que identifique um visitante.",
  "marketing.period": "Período",
  "marketing.period.7": "Últimos 7 dias",
  "marketing.period.28": "Últimos 28 dias",
  "marketing.period.90": "Últimos 90 dias",
  "marketing.rangeLine": {
    one: "{period}, em relação ao dia anterior.",
    other: "{period}, em relação aos {count} dias anteriores.",
  },
  "marketing.notCounted": {
    one: "{count} dia ainda não foi contado.",
    other: "{count} dias ainda não foram contados.",
  },
  "marketing.change.up": "{by} a mais que nos dias anteriores",
  "marketing.change.down": "{by} a menos que nos dias anteriores",
  "marketing.change.same": "Igual aos dias anteriores",
  "marketing.seconds": "{n} s",
  "marketing.minutes": "{n} min",
  "marketing.minutesSeconds": "{m} min {s} s",
  "marketing.band.under": "Menos de {to}",
  "marketing.band.over": "{from} ou mais",
  "marketing.band.between": "De {from} a {to}",
  "marketing.source.direct": "Direto",
  "marketing.source.search": "Busca",
  "marketing.source.social": "Redes sociais",
  "marketing.source.referral": "Outro site",
  "marketing.source.campaign": "Campanha",
  "marketing.source.internal": "O seu próprio site",
  "marketing.col.page": "Página",
  "marketing.col.views": "Visualizações",
  "marketing.col.goals": "Metas",
  "marketing.col.source": "Origem",
  "marketing.col.visits": "Visitas",
  "marketing.col.query": "Busca",
  "marketing.col.impressions": "Exibições",
  "marketing.col.clicks": "Cliques",
  "marketing.col.position": "Posição",
  "marketing.website.title": "Site",
  "marketing.website.description":
    "As visitas ao seu site, as páginas lidas e de onde vieram os visitantes.",
  "marketing.website.subtitle": "As visitas, metas e páginas do seu site, por dia encerrado.",
  "marketing.website.visits": "Visitas",
  "marketing.website.pagesRead": { one: "{count} página lida", other: "{count} páginas lidas" },
  "marketing.website.goals": "Atingiram uma meta",
  "marketing.website.goalShare": "{rate} das visitas",
  "marketing.website.bounce": "Saíram logo",
  "marketing.website.bounceNote": {
    one: "{count} visita leu uma página e saiu",
    other: "{count} visitas leram uma página e saíram",
  },
  "marketing.website.engaged": "Tempo de atenção mediano",
  "marketing.website.perVisit": "Por visita",
  "marketing.website.byDay": "Visitas por dia",
  "marketing.website.byDayLabel": "Visitas por dia, {period}",
  "marketing.website.noVisits": "Nenhuma visita nestes dias",
  "marketing.website.noVisitsLine":
    "Quando o trecho estiver nas páginas do seu site, as visitas aparecem aqui no dia seguinte.",
  "marketing.website.pages": "Páginas principais",
  "marketing.website.noPages": "Nenhuma página lida ainda.",
  "marketing.website.sources": "De onde vieram as visitas",
  "marketing.website.noSources": "Nenhuma visita ainda.",
  "marketing.website.filtered": {
    one: "{count} requisição de um robô ou script não foi contada.",
    other: "{count} requisições de robôs e scripts não foram contadas.",
  },
  "marketing.search.title": "Busca",
  "marketing.search.description": "Como o seu site aparece nas buscas do Google e do Bing.",
  "marketing.search.subtitle": "O seu site no Google e no Bing: exibições, cliques e posições.",
  "marketing.search.provider": "Buscador",
  "marketing.search.provider.all": "Google e Bing",
  "marketing.search.provider.google": "Google",
  "marketing.search.provider.bing": "Bing",
  "marketing.search.none": "Ainda não há números de busca",
  "marketing.search.noneLine":
    "Quando o Search Console ou o Bing estiver conectado, os números aparecem aqui no dia seguinte.",
  "marketing.search.rangeLine": "{period}. Os números vão até {day}.",
  "marketing.search.capped": "O período termina onde terminam os números.",
  "marketing.search.impressions": "Exibido em buscas",
  "marketing.search.clicks": "Cliques",
  "marketing.search.ctr": "Taxa de cliques",
  "marketing.search.position": "Posição média",
  "marketing.search.positionNote": "1 é o topo da primeira página",
  "marketing.search.queries": "Principais buscas",
  "marketing.search.noQueries": "Nenhuma busca nestes dias.",
  "marketing.search.private":
    "O Google mantém algumas buscas privadas, por isso as buscas não somam os totais.",
  "marketing.search.pages": "Páginas principais",
  "marketing.search.close": "Perto da primeira página",
  "marketing.search.closeLine": "Posições 8 a 20",
  "marketing.search.closeNone": "Nenhuma busca fica logo depois da primeira página.",
  "marketing.weekly.title": "Relatório semanal",
  "marketing.weekly.description":
    "O relatório de cada semana sobre o seu site e as buscas, com três ações sugeridas.",
  "marketing.weekly.subtitle": "O que mudou no seu site e nas buscas, semana a semana.",
  "marketing.weekly.none": "Ainda não há relatório semanal",
  "marketing.weekly.noneLine":
    "Toda segunda-feira escrevemos um relatório sobre a semana anterior. O primeiro chega depois de uma semana de números.",
  "marketing.weekly.week": "Semana de {period}",
  "marketing.weekly.sources": {
    one: "Cada número do relatório vem de {count} registro dos seus números.",
    other: "Cada número do relatório vem de {count} registros dos seus números.",
  },
  "marketing.weekly.changes": "O que mudou",
  "marketing.weekly.causes": "Por que provavelmente mudou",
  "marketing.weekly.unknown": "O que não podemos saber",
  "marketing.weekly.actions": "Ações sugeridas",
  "marketing.weekly.actionsLine": "O seu responsável na Mezonas as revisa com você",
  "marketing.weekly.noActions": "Nenhuma ação nesta semana.",
  "marketing.weekly.action.open": "Em aberto",
  "marketing.weekly.action.done": "Feita",
  "marketing.weekly.action.not_now": "Agora não",
  "marketing.weekly.past": "Relatórios",
  "marketing.weekly.new": "Novo",
  // B-6 (docs/plan.md §1.79): the Bookkeeping area's portal words. Fluent review: the whole block.
  "bookkeeping.transactions.title": "Transações bancárias",
  "bookkeeping.transactions.description":
    "As transações do seu banco e dos seus cartões, e onde cada uma foi lançada no QuickBooks.",
  "bookkeeping.transactions.empty":
    "Ainda não há transações. Elas aparecem aqui quando seu banco estiver conectado.",
  "bookkeeping.transactions.date": "Data",
  "bookkeeping.transactions.account": "Conta",
  "bookkeeping.transactions.payee": "Pago a ou por",
  "bookkeeping.transactions.amount": "Valor",
  "bookkeeping.transactions.status": "Situação",
  "bookkeeping.transactions.bookedTo": "Lançado em",
  "bookkeeping.transactions.booked": "{count} lançadas",
  "bookkeeping.transactions.waiting": "{count} aguardam você",
  "bookkeeping.status.pending": "Pendente no banco",
  "bookkeeping.status.new": "Nova",
  "bookkeeping.status.matched": "Já está no QuickBooks",
  "bookkeeping.status.proposed": "Proposta",
  "bookkeeping.status.needs_review": "Aguarda você",
  "bookkeeping.status.approved": "Aprovada",
  "bookkeeping.status.posted": "Lançada",
  "bookkeeping.status.excluded": "Deixada de fora",
  "bookkeeping.status.removed": "Removida pelo banco",
  "bookkeeping.status.skipped": "Não lançada",
  "bookkeeping.review.loading": "Carregando as transações…",
  "bookkeeping.review.suggested": "Sugerimos {account}",
  "bookkeeping.review.noSuggestion": "Ainda sem sugestão",
  "bookkeeping.review.openBill":
    "É o pagamento de uma conta a pagar em aberto: {what}? Se for, aplique-o a essa conta no QuickBooks e depois deixe-o de fora aqui.",
  "bookkeeping.review.openInvoice":
    "É o recebimento de uma fatura em aberto: {what}? Se for, aplique-o a essa fatura no QuickBooks e depois deixe-o de fora aqui.",
  "bookkeeping.review.openBillPaid":
    "O QuickBooks mostra esta conta a pagar como paga: {what}. Se este for esse pagamento, deixe-o de fora aqui.",
  "bookkeeping.review.openInvoicePaid":
    "O QuickBooks mostra esta fatura como recebida: {what}. Se este for esse recebimento, deixe-o de fora aqui.",
  "bookkeeping.review.pairHeld":
    "Lançamento {what}: pode ser o outro lado de uma transferência que não foi registrada ou foi deixada de fora. Decida os dois juntos.",
  "bookkeeping.review.resent":
    "O banco enviou isto de novo depois de remover uma cópia anterior. Decida aqui: nada é registrado até você decidir.",
  "bookkeeping.review.approve": "Aprovar",
  "bookkeeping.review.account": "Conta para {payee}",
  "bookkeeping.review.why": "Por quê, em poucas palavras (opcional)",
  "bookkeeping.review.rule": "Lançar sempre assim este favorecido",
  "bookkeeping.review.book": "Lançar",
  "bookkeeping.review.exclude": "Deixar de fora",
  "bookkeeping.review.done": "Concluído",
  "bookkeeping.review.left": "Faltam {left} de {count}",
  "bookkeeping.review.allDone": "Tudo decidido",
  "bookkeeping.questions.loading": "Carregando as contas…",
  "bookkeeping.questions.ask": "Para que você usa {account}?",
  "bookkeeping.questions.examples": "Já lançado aqui: {payees}",
  "bookkeeping.questions.answered": "Respondida",
  "bookkeeping.questions.save": "Salvar",
  "bookkeeping.questions.done": "Concluído",
  // R-1 (docs/plan.md §1.80): reconciliation.
  "bookkeeping.recon.loading": "Carregando a conciliação…",
  "bookkeeping.recon.difference": "Diferença",
  "bookkeeping.recon.unexplainedBy": "{amount} sem explicação",
  "bookkeeping.recon.startGap":
    "Os saldos iniciais diferem em {amount}, e nada trazido da última aprovação explica isso. Adicione o que estava pendente no início do período, como um cheque emitido antes e compensado durante ele.",
  "bookkeeping.recon.asOf": "Em {day}",
  "bookkeeping.recon.outcome.balanced": "Fechada",
  "bookkeeping.recon.outcome.explained": "Explicada",
  "bookkeeping.recon.outcome.unexplained": "Sem explicação",
  "bookkeeping.recon.status.open": "Aberta",
  "bookkeeping.recon.status.signed_off": "Aprovada",
  "bookkeeping.recon.status.superseded": "Substituída",
  "bookkeeping.recon.suggestions": "Nossas sugestões",
  "bookkeeping.recon.accept": "Aceitar",
  "bookkeeping.recon.reject": "Recusar",
  "bookkeeping.recon.left": "A explicar",
  "bookkeeping.recon.nothingLeft": "Tudo confere.",
  "bookkeeping.recon.pick": "Escolher {item}",
  "bookkeeping.recon.carried": "Da última vez",
  "bookkeeping.recon.labelFor": "Rótulo para {item}",
  "bookkeeping.recon.label.none": "Sem rótulo",
  "bookkeeping.recon.label.timing": "Em trânsito",
  "bookkeeping.recon.label.missing": "Só de um lado",
  "bookkeeping.recon.label.amount_differs": "Valor diferente",
  "bookkeeping.recon.label.duplicate": "Duplicado",
  "bookkeeping.recon.matchPicked": "Conciliar os escolhidos",
  "bookkeeping.recon.matched": "Conciliados ({count})",
  "bookkeeping.recon.method.exact": "Mesma referência",
  "bookkeeping.recon.method.amount_date": "Mesmo valor e data",
  "bookkeeping.recon.method.group": "Soma igual",
  "bookkeeping.recon.method.model": "Nossa sugestão",
  "bookkeeping.recon.method.person": "Conciliado por você",
  "bookkeeping.recon.method.counterparty": "Mesma contraparte e valor",
  "bookkeeping.recon.method.partial": "Pagamento parcial",
  "bookkeeping.recon.method.similar": "Nomes parecidos",
  "bookkeeping.recon.unmatch": "Desfazer",
  "bookkeeping.recon.add": "Adicionar o que falta de um lado",
  "bookkeeping.recon.addSide": "Lado",
  "bookkeeping.recon.addDate": "Data",
  "bookkeeping.recon.addAmount": "Valor",
  "bookkeeping.recon.addWhat": "O que é",
  "bookkeeping.recon.addButton": "Adicionar",
  "bookkeeping.recon.note": "Nota (opcional)",
  "bookkeeping.recon.cantSign":
    "Explique primeiro {amount}: concilie itens ou adicione o que falta.",
  "bookkeeping.recon.signOff": "Aprovar",
  "bookkeeping.recons.title": "Conciliações",
  "bookkeeping.recons.description":
    "Cada conta bancária e cartão comparado com o QuickBooks, mês a mês.",
  "bookkeeping.recons.waiting": "{count} esperando por você",
  "bookkeeping.recons.empty": "Ainda não há conciliações. A primeira acontece no fim do mês.",
  "bookkeeping.recons.asOf": "Em",
  "bookkeeping.recons.compared": "Comparado",
  "bookkeeping.recons.unexplained": "Sem explicação",
  "bookkeeping.recons.result": "Resultado",
  "bookkeeping.recons.status": "Situação",

  // ── R8: horário comercial, horários das pessoas, canais, conexões por tipo ──
  "hours.title": "Horários e ausências",
  "hours.week": "Sua semana",
  "hours.closed": "Fechado",
  "hours.dayRange": "{from} a {to}",
  "hours.stretch": "{from} às {to}",
  "hours.to": "às",
  "hours.opensOn": "{day}: abre às",
  "hours.closesOn": "{day}: fecha às",
  "hours.addStretch": "Adicionar horário",
  "hours.removeStretch": "Remover",
  "hours.zone": "Fuso horário: {zone}",
  "hours.usHolidays": "Fechado nos feriados federais dos EUA",
  "hours.usHolidaysHelp": "Ano-Novo, Ação de Graças, Natal e os demais.",
  "hours.usHolidaysOn": "Fechado nos feriados federais dos EUA.",
  "hours.usHolidaysOff": "Aberto nos feriados federais dos EUA.",
  "hours.closedDates": "Datas em que fecha",
  "hours.closedDatesHelp":
    "Dias em que vocês fecham além da semana acima, como um fechamento do escritório.",
  "hours.closedDatesNone": "Nenhuma data de fechamento.",
  "hours.date": "Data",
  "hours.addDate": "Adicionar data",
  "hours.removeDate": "Remover {date}",
  "hours.default": "Padrão",
  "hours.useDefault": "Usar o padrão: de segunda a sexta, das 8h às 18h",
  "hours.saving": "Salvando…",
  "hours.change": "Alterar horários",
  "hours.away": "Ausências",
  "hours.awayNone": "Nenhuma ausência.",
  "hours.awayRange": "{from} a {to}",
  "hours.awayUntil": "Ausente até {date}",
  "hours.awayFrom": "Ausente a partir de",
  "hours.awayTo": "Até (opcional)",
  "hours.awayAdd": "Adicionar ausência",
  "hours.awayHelp":
    "Enquanto alguém está ausente, aprovações e perguntas pulam essa pessoa e vão para a próxima.",
  "hours.person.usesBusiness": "Horário da empresa",
  "hours.person.businessHelp": "Trabalha quando a empresa está aberta.",
  "hours.person.own": "Horário próprio",
  "hours.person.ownHelp": "Escolha os dias e os horários abaixo.",
  "hours.person.businessShort": "Horário da empresa",
  "hours.person.ownShort": "Horário próprio",
  "hours.problem.order": "{day}: cada horário de fechamento deve vir depois da abertura.",
  "hours.problem.overlap": "{day}: os horários se sobrepõem.",
  "hours.problem.away": "A data final é anterior à inicial.",
  "hours.problem.none":
    "Informe o horário de pelo menos um dia: uma semana sem horário de funcionamento não pode ser salva.",
  "hours.contactUnlisted":
    "O horário deste contato não pode ser mostrado aqui, então não pode ser alterado nesta página.",
  "businessHours.subtitle":
    "Quando sua empresa está aberta. Um prazo em horário comercial só corre enquanto a pessoa consultada está trabalhando.",
  "businessHours.zoneNote":
    "Seu fuso horário é definido com os dados da sua empresa. Para alterá-lo,",
  "businessHours.zoneLink": "fale com a gente.",
  "businessHours.zonePrompt": "Por favor, alterem o fuso horário da minha empresa para: ",
  "businessHours.readOnly": "Só o seu administrador pode alterar isto.",
  "settingsPage.hours": "Horário comercial",
  "settingsPage.channels": "Canais",
  "channels.subtitle": "O número e o endereço de e-mail de onde seus agentes enviam e respondem.",
  "channels.account": "Sua conta",
  "channels.accountHelp": "Todos os agentes usam estes, a não ser que tenham os seus.",
  "channels.accountNone":
    "Sua conta ainda não tem número nem endereço de e-mail. Nós configuramos para você.",
  "channels.handle": "Identificador de e-mail",
  "channels.handleHelp":
    "A parte dos seus endereços depois do nome. Nós o alteramos para você; os identificadores antigos continuam funcionando.",
  "channels.agents": "Seus agentes",
  "channels.agentsNone": "Nenhum agente ainda.",
  "channels.notSetUp": "Ainda não configurado",
  "channels.own": "Próprio",
  "channels.fromAccount": "Da sua conta",
  "channels.agentUsesAccount": "Usa o número e o endereço de e-mail da sua conta.",
  "channels.change": "Nós configuramos os números e os endereços. Para alterar um,",
  "channels.changeLink": "fale com a gente.",
  "channels.changePrompt":
    "Por favor, alterem o número ou o endereço de e-mail que meus agentes usam: ",
  "teamPage.hours": "Horários",
  "teamPage.yourHours": "Seus horários",
  "teamPage.yourHoursHelp":
    "Quando você trabalha e os dias em que estará ausente. Aprovações e perguntas esperam o seu horário e pulam você enquanto estiver ausente.",
  "accounts.group.money": "Contabilidade e dinheiro",
  "accounts.group.email": "E-mail",
  "accounts.group.messages": "Mensagens e ligações",
  "accounts.group.files": "Arquivos e planilhas",
  "accounts.group.sales": "Clientes e vendas",
  "accounts.group.web": "Sites e busca",
  "accounts.group.other": "Outras ferramentas",
  // docs/plan.md §1.98: signing up for texts. REVIEW: needs a fluent speaker (§1.18).
  "peoplePage.textInvite": "Convidar para receber mensagens",
  "peoplePage.textInviteHint":
    "Enviamos a cada um um convite por e-mail em seu nome. As mensagens só começam se a pessoa se inscrever. No máximo um lembrete.",
  "peoplePage.textInviteSend": "Enviar convites",
  "peoplePage.textInviteDone": "Enviados para {count}.",
  "peoplePage.textInviteSkipped":
    "{count} ficaram de fora: sem e-mail, já inscritos, recusaram ou foram convidados há pouco.",
  "peoplePage.signupLink": "Link de inscrição para mensagens",
  "peoplePage.signupLinkHint":
    "Compartilhe com sua equipe. Cada pessoa se inscreve com o próprio número.",
  "peoplePage.signupLinkShow": "Mostrar o link",
  "peoplePage.signupLinkCopy": "Copiar",
  "peoplePage.signupLinkCopied": "Copiado",
  "peoplePage.signupLinkReplace": "Criar um novo link",
  "peoplePage.signupLinkReplaceConfirm": "Criar: o antigo deixa de funcionar",
  "peoplePage.signupLinkReplaceHint":
    "Ninguém mais poderá se inscrever com o link antigo. Quem já se inscreveu continua inscrito.",
  // §1.100: the sign-in's second step.
  "error.wrong_code": "Esse código não está certo ou expirou.",
  "error.too_many_attempts": "Tentativas demais. Espere 15 minutos e tente de novo.",
  "error.code_service_failed": "Não conseguimos enviar nem verificar o código. Tente de novo.",
  "error.second_factor_unavailable":
    "Não é possível verificar códigos agora. Tente em alguns minutos.",
  "error.not_pending": "Este acesso não está mais esperando um código. Entre de novo.",
  "error.already_set_up": "Você já tem um método. Use-o para entrar.",
  "error.method_not_allowed": "A equipe da Mezonas usa um app autenticador.",
  "secondStep.eyebrow": "Entrar",
  "secondStep.title": "Mais uma etapa",
  "secondStep.intro": "Digite o código do seu celular para concluir o acesso.",
  "secondStep.setupTitle": "Configure sua segunda etapa",
  "secondStep.setupIntro":
    "Sempre que você entrar, depois da senha, pedimos um código do seu celular. Escolha como quer recebê-lo.",
  "secondStep.operatorOnly": "A equipe da Mezonas usa um app autenticador.",
  "secondStep.method.totp": "App autenticador",
  "secondStep.method.totpHint":
    "Google Authenticator, Microsoft Authenticator, 1Password ou similar.",
  "secondStep.method.sms": "SMS",
  "secondStep.method.smsHint": "Enviamos um código por SMS.",
  "secondStep.method.whatsapp": "WhatsApp",
  "secondStep.method.whatsappHint": "Enviamos um código pelo WhatsApp.",
  "secondStep.continue": "Continuar",
  "secondStep.totp.title": "Adicione a Mezonas ao seu app autenticador",
  "secondStep.totp.step1":
    "Escaneie este código com seu app autenticador, ou adicione uma conta e digite a chave abaixo. Neste celular, você pode abrir o app diretamente.",
  "secondStep.totp.qr": "Código QR para adicionar o Mezonas ao seu app autenticador",
  "secondStep.totp.openApp": "Abrir no meu app autenticador",
  "secondStep.totp.key": "Chave de configuração",
  "secondStep.totp.step2": "Depois digite o código de 6 dígitos que o app mostra.",
  "secondStep.phone.country": "País",
  "secondStep.phone.number": "Número de celular",
  "secondStep.phone.hint": "Enviaremos agora um código para este número.",
  "secondStep.phone.invalid": "Digite um número de celular, só dígitos.",
  "secondStep.phone.send": "Enviar código",
  "secondStep.code.label": "Código",
  "secondStep.code.hintApp": "O código de 6 dígitos do seu app autenticador.",
  "secondStep.code.hintSent": "O código que enviamos para {phone}.",
  "secondStep.code.invalid": "Digite o código: de 6 a 8 dígitos.",
  "secondStep.verify": "Verificar",
  "secondStep.remember": "Lembrar este navegador por 30 dias",
  "secondStep.resend": "Enviar um novo código",
  "secondStep.sent": "Enviamos um novo código para {phone}.",
  "secondStep.otherMethod": "Usar outro método",
  "secondStep.useRecovery": "Usar um código de recuperação",
  "secondStep.recovery.title": "Usar um código de recuperação",
  "secondStep.recovery.label": "Código de recuperação",
  "secondStep.recovery.hint":
    "Um dos códigos que você guardou na configuração, como ABCD-2345. Cada um vale uma vez.",
  "secondStep.recovery.use": "Entrar com este código",
  "secondStep.recovery.back": "Voltar ao código",
  "secondStep.recovery.savedTitle": "Guarde seus códigos de recuperação",
  "secondStep.recovery.savedIntro":
    "Se perder o celular, cada código conclui um acesso. Só mostramos agora. Guarde-os em um lugar seguro, como um gerenciador de senhas.",
  "secondStep.recovery.download": "Baixar como arquivo",
  "secondStep.recovery.confirm": "Já guardei: continuar",
  "secondStep.recoveryLow": {
    one: "Acesso concluído. Resta {count} código de recuperação.",
    other: "Acesso concluído. Restam {count} códigos de recuperação.",
  },
  "secondStep.lost":
    "Perdeu o celular e os códigos de recuperação? Peça ao seu administrador ou ao seu contato na Mezonas para redefinir seu acesso.",
  "secondStep.signOut": "Sair",
  "setupLink.title": "Configure seu acesso",
  "setupLink.intro":
    "Adicione uma forma de receber códigos para {email}. Você pode adicionar as duas.",
  "setupLink.setUp": "Configurar",
  "setupLink.done": "Pronto",
  "setupLink.back": "Voltar",
  "setupLink.backToSignIn": "Voltar para entrar",
  "secondStep.emailLink.title": "Configure seu acesso por email",
  "secondStep.emailLink.intro":
    "Para proteger sua conta, enviamos por email um link para adicionar seu número de celular ou um app autenticador.",
  "secondStep.emailLink.send": "Enviar o link",
  "secondStep.emailLink.sent":
    "Enviamos um link para {email}. Abra-o, adicione seu celular ou um app autenticador e volte aqui.",
  "secondStep.emailLink.check": "Já configurei",
  "secondStep.emailLink.notYet": "Nada configurado ainda. Abra primeiro o link do email.",
  "secondStep.emailLink.again": "Enviar o link de novo",
  "error.setup_by_email": "Configure seu acesso pelo link que enviamos por email.",
  "error.link_expired": "Este link expirou. Entre de novo para receber outro.",
  "error.email_unavailable":
    "Não conseguimos enviar emails agora. Fale com seu responsável na Mezonas.",
  "error.email_failed": "Não conseguimos enviar o email. Tente de novo.",
  "secondStep.phoneApprove.title": "Aprove no seu celular",
  "secondStep.phoneApprove.intro": "Abra o Mezonas no seu celular e toque neste número.",
  "secondStep.phoneApprove.number": "O número para tocar no seu celular",
  "secondStep.phoneApprove.waiting": "Esperando o seu celular.",
  "secondStep.phoneApprove.denied":
    "Este acesso foi recusado no seu celular. Se não foi você, troque sua senha.",
  "secondStep.phoneApprove.expired": "Seu celular não respondeu a tempo.",
  "secondStep.phoneApprove.again": "Perguntar de novo ao celular",
  "secondStep.phoneApprove.useCode": "Usar um código",
  "secondStep.phoneApprove.instead": "Aprovar no celular",
  "error.no_phone": "Nenhum celular pode aprovar este acesso. Use um código.",
  // §1.120: approving a Claude connection (the MCP server) from the browser.
  "connectClaude.title": "Conectar o Claude",
  "connectClaude.subtitle":
    "O Claude pode usar a Mezonas em seu nome depois que você aprovar aqui.",
  "connectClaude.card": "Conexão do Claude",
  "connectClaude.status.waiting": "Esperando você",
  "connectClaude.status.approved": "Aprovada",
  "connectClaude.status.expired": "Expirada",
  "connectClaude.waiting":
    "O Claude pede para usar a Mezonas em seu nome. O primeiro pedido foi às {time}. Aprove só se você acabou de conectar o Claude.",
  "connectClaude.lasts":
    "Este link funciona até {time}. Depois de aprovada, dura até essa sessão do Claude terminar, no máximo 12 horas.",
  "connectClaude.requested":
    "O Claude deu este link às {time}. Se você não pediu ao Claude agora há pouco, não aprove.",
  "connectClaude.client": "Quem está pedindo: {client}.",
  "connectClaude.place":
    "O pedido veio de {place}. O Claude na web pede a partir dos servidores da Anthropic, então este é o local deles, não o seu.",
  "connectClaude.confirm": "O código que o Claude mostrou",
  "connectClaude.confirmHint":
    "O Claude mostra um código de 6 dígitos com este link. Digite o que o seu próprio Claude mostra, nunca um que outra pessoa enviar.",
  "connectClaude.approve": "Aprovar",
  "connectClaude.approving": "Aprovando…",
  "connectClaude.approved":
    "Aprovada. O Claude pode usar a Mezonas em seu nome até {time}, ou até você sair do Claude.",
  "connectClaude.expired": "Este link expirou. Peça de novo ao Claude para receber um novo.",
  "connectClaude.unknown":
    "Este link não corresponde a nenhuma conexão do Claude sua. Peça de novo ao Claude para receber um novo.",
  // ── §1.124: Requests (issues and asks) and requirements forms ──
  "requests.title": "Solicitações",
  "requests.lede":
    "Algo não está funcionando, ou uma ideia para nós: conte aqui ao seu responsável na Mezonas.",
  "requests.new": "Nova solicitação",
  "requests.empty": "Nenhuma solicitação ainda.",
  "requests.state.sent": "Enviada", // fluent review
  "requests.state.on_it": "Estamos cuidando disso",
  "requests.state.waiting_on_you": "Aguardando você",
  "requests.state.fixed": "Corrigido",
  "requests.state.closed": "Encerrado",
  "requests.kind.problem": "Algo não está funcionando",
  "requests.kind.idea": "Uma ideia ou uma mudança",
  "requests.kindQuestion": "O que é?",
  "requests.service": "Sobre",
  "requests.serviceNone": "Nada em particular",
  "requests.text": "Conte o que aconteceu, ou o que você gostaria",
  "requests.reply": "Escreva ao seu responsável na Mezonas",
  "requests.replySend": "Enviar",
  "requests.confirm": "Confirmar que está corrigido",
  "requests.stillHappening": "Ainda está acontecendo",
  "requests.back": "Todas as solicitações",
  "requests.you": "Você",
  "requests.number": "Solicitação nº {n}",
  "requirements.title": "Perguntas para o seu novo agente",
  "requirements.save": "Salvar rascunho",
  "requirements.submit": "Enviar respostas",
  "requirements.progress": "{answered} de {total} respondidas",
  "requirements.sent": "Enviado. Obrigado: a partir daqui é com a gente.",
  "requirements.due": "Prazo: {date}",
  // ── Access per person (docs/plan.md §1.122) ──
  "access.edit": "Acesso",
  "access.title": "O que {name} pode fazer",
  "access.canSign": "Aprova mudanças",
  "access.canSignHelp": "Desligado: vê o trabalho dos seus agentes e não aprova nada.",
  "access.agents": "Agentes com que trabalha",
  "access.allAgents": "Todos os agentes",
  "access.someAgents": "Só os agentes que eu escolher",
  "access.noAgents": "Ainda não há agentes para escolher.",
  "access.pickOne": "Escolha pelo menos um agente, ou todos os agentes.",
  "access.adminSeesAll": "Admins trabalham com todos os agentes e aprovam mudanças.",
  "access.seesAll": "Trabalha com todos os agentes.",
  "access.sees": "Trabalha com {agents}.",
  "access.seesNone": "Ainda não trabalha com nenhum agente.",
  "access.save": "Salvar",
  "access.cancel": "Cancelar",
  "access.problem": "Não conseguimos salvar. Tente de novo.",
  "access.problem.lastAdmin": "Sua empresa precisa de pelo menos um admin.",
  "access.limitedHelp":
    "Usuários veem só os agentes que você der a eles, com suas execuções e tarefas.",
  // ── Getting started (docs/plan.md §1.149.2) ──
  "start.title": "Primeiros passos",
  "start.subtitle": "{answered} de {total} respondidas",
  "start.none": "Nada para responder agora",
  "start.noneBody": "Quando tivermos perguntas para você, elas vão aparecer aqui.",
  "start.from": "De {name}, seu contato na Mezonas",
  "start.talk": "Prefere conversar sobre isso?",
  "start.talk.button": "Conversar",
  "start.talkSoon": "Em breve",
  "start.never": "Nunca pedimos senhas, números de cartão ou acessos ao banco.",
  "start.done": "Pronto",
  "start.cardProgress": "{answered} de {total}",
  "start.more": { one: "Ver mais 1 pergunta", other: "Ver mais {count} perguntas" },
  "start.askedIn": "(perguntada em {card})",
  "start.laterNote": {
    one: "Vamos fazer mais 1 pergunta depois.",
    other: "Vamos fazer mais {count} perguntas depois.",
  },
  "start.ask.button": "Perguntar a outra pessoa",
  "start.started": "Você escolheu começar por aqui.",
  "start.notNowChosen": "Agora não. Você pode voltar a isso depois.",
  "start.notNow": "Agora não",
  "start.startThis": "Começar por aqui",
  "start.weThink": "Achamos que: {text}",
  "start.changed": "Alterado",
  "start.confirmed": "Confirmado",
  "start.save": "Salvar",
  "start.cancel": "Cancelar",
  "start.yes": "Sim",
  "start.no": "Não",
  "start.change": "Alterar",
  "start.connected": "Conectado",
  "start.notSure": "Não tenho certeza",
  "start.connectHow": "Você mesmo entra na conta. Nunca vemos sua senha.",
  "start.enterKey": "Digitar a chave",
  "start.adminConnects": "Quem conecta as ferramentas é o seu admin.",
  "start.cantConnect": "Não consigo conectar agora",
  "start.answered": "Respondida",
  "start.invalid.number": "Não conseguimos ler isto como um número. Escreva assim: 340.",
  "start.invalid.money": "Não conseguimos ler isto como um valor. Escreva assim: 12500.",
  "start.choose": "Escolher…",
  "start.files.added": { one: "1 arquivo adicionado", other: "{count} arquivos adicionados" },
  "start.setup.title": "Configure seus agentes",
  "start.setup.intro":
    "O que cada agente precisa de você antes de começar. Suas respostas viram as configurações dele.",
  "start.setup.count": "{done} de {total} feitos",
  "start.setup.waiting": "Aguardando você",
  "start.setup.done": "Feito",
  "start.setup.holdsTrial": "O teste começa quando os itens antes do teste estiverem feitos.",
  "start.setup.holdsLive": "Ele entra no ar quando o resto estiver feito.",
  "start.setup.beforeTrial": "Antes do teste",
  "start.setup.beforeLive": "Antes de entrar no ar",
  "start.setup.connect": "Conectar",
  "start.setup.connected": "Conectado",
  "start.setup.answer": "Sua resposta",
  "start.setup.note": "Uma nota (opcional)",
  "start.setup.save": "Salvar",
  "start.setup.confirm": "Confirmar",
  "start.setup.change": "Alterar",
  "start.setup.addFile": "Adicionar um arquivo",
  "start.setup.byName": "Feito por {name} em {date}",
  "start.setup.byUs": "Feito por nós em {date}",
  "start.setup.suggested": "Sugerimos {value}",
  "start.setup.range": "Entre {min} e {max}",
  "start.setup.setsValue": "Sua resposta vira a configuração deste agente.",
  "start.setup.adminOnly": "Seu administrador responde a estes itens.",
  "start.ask.who": "Quem",
  "start.ask.pick": "Escolha um colega",
  "start.ask.new": "Alguém novo",
  "start.ask.name": "Nome",
  "start.ask.email": "E-mail",
  "start.ask.onlyAdmin": "Só o seu admin pode convidar alguém novo.",
  "start.ask.what": "O que perguntar",
  "start.ask.wholeCard": "Este cartão inteiro",
  "start.ask.note": "Um recado para a pessoa (opcional)",
  "start.ask.send": "Perguntar",
  "start.ask.sent": "Mandamos um e-mail para {name}.",
  "start.ask.added": "Agora está com {name}.",
  "start.different.title": "Tem outro processo em mente?",
  "start.different.body": "Conte como você preferiria que funcionasse. Vai para {lead}.",
  "start.different.bodyNoLead":
    "Conte como você preferiria que funcionasse. Vai para o seu contato na Mezonas.",
  "start.different.sent": "Enviado. Seu contato na Mezonas vai responder.",
  "start.different.send": "Enviar",
  "start.form.title": "Todas as perguntas em um formulário",
  "start.connect": "Conectar {name}",
  "start.section.general": "O negócio",
  "start.section.general.intro":
    "Algumas perguntas sobre o seu negócio, para que cada agente comece do jeito que você trabalha.",
  "start.area.purchasing": "Compras",
  "start.area.sales": "Vendas",
  "start.area.receivables": "Recebimentos",
  "start.area.bookkeeping": "Contabilidade",
  "start.area.marketing": "Marketing",
  "start.area.intro": "Como esta parte do seu negócio funciona hoje.",
  "start.q.general.what": "O que o seu negócio faz, e onde?",
  "start.q.general.team": "Quem faz o quê? Por exemplo, quem cuida da contabilidade e quem compra.",
  "start.q.general.approver": "Quem aprova pagamentos e mudanças?",
  "start.q.general.approver.hint": "Um nome e a função bastam.",
  "start.q.general.systems": "Quais ferramentas você usa no dia a dia?",
  "start.q.general.systems.hint":
    "Por exemplo QuickBooks, Gmail, um portal de fornecedores, planilhas.",
  "start.q.general.first": "O que toma tempo demais hoje, e o que você passaria adiante primeiro?",
  "start.q.general.limits": "Tem algo que um agente nunca deve fazer?",
  "start.q.general.limits.hint": "Por exemplo, nunca pagar uma conta acima de US$ 5.000 sem você.",
  "start.q.area.today": "Como funciona hoje, do começo ao fim?",
  "start.q.area.who": "Quem faz isso hoje?",
  "start.q.area.tools": "Quais ferramentas você usa para isso?",
  "start.q.area.volume": "Quanto disso há, mais ou menos, por mês?",
  "start.q.area.volume.hint": "Um número aproximado basta, por exemplo 300 notas.",
  "start.q.area.wrong": "O que dá errado, ou demora mais do que deveria?",
  "start.fact.business": "O negócio",
  "start.fact.people": "Pessoas",
  "start.fact.systems": "Ferramentas que você usa",
  "start.fact.volumes": "Quantidades",
  "start.fact.processes": "Como funciona hoje",
  "start.fact.pains": "O que poderia melhorar",
  "start.fact.limits": "Limites",
  "start.fact.notes": "Outros",
  // ── Connectors C5 (docs/connectors-plan.md §3, §7): the portal's Connectors and a connector's page ──
  "connectors.subtitle":
    "As ferramentas em que seus agentes trabalham. Você entra; você decide o que eles podem ler e alterar.",
  "connectors.crumbs": "Onde você está",
  "connectors.beta": "Beta",
  "connectors.mezonas": "Mezonas",
  "connectors.someone": "Alguém da sua equipe",
  "connectors.needs.one": {
    one: "{agent} precisa de {count} coisa de você",
    other: "{agent} precisa de {count} coisas de você",
  },
  "connectors.needs.many": {
    one: "{count} agente precisa de algo de você",
    other: "{count} agentes precisam de algo de você",
  },
  "connectors.needs.requests": {
    one: "A Mezonas pede para alterar {count} conexão.",
    other: "A Mezonas pede para alterar {count} conexões.",
  },
  "connectors.needs.toInbox": "Responda na sua Caixa de entrada",
  "connectors.connected.title": "Conectados",
  "connectors.connected.none": "Nada conectado ainda. Conecte uma ferramenta em Explorar, abaixo.",
  "connectors.usedByLine": "Usado por {names}",
  "connectors.summary.reads": { one: "Lê {count}", other: "Lê {count}" },
  "connectors.summary.ask": {
    one: "altera {count}, perguntando antes",
    other: "altera {count}, perguntando antes",
  },
  "connectors.summary.alone": { one: "{count} sozinho", other: "{count} sozinhos" },
  "connectors.summary.readsOnly": {
    one: "Lê {count}, não altera nada",
    other: "Lê {count}, não altera nada",
  },
  "connectors.summary.nothing": "Nada permitido ainda",
  "connectors.row.request": "Alteração para aprovar",
  "connectors.row.needsSomething": "Precisa de algo",
  "connectors.signInAgain": "Entrar de novo",
  "connectors.built.title": "Feito para você",
  "connectors.built.meta": "Só para a sua empresa",
  "connectors.logins.title": "Logins de sites",
  "connectors.logins.subtitle": "Sites em que um agente entra por você, com um login próprio",
  "connectors.ask.title": "Pedir um conector",
  "connectors.ask.help":
    "Usa uma ferramenta que não está na lista? Diga qual e o que o agente deve fazer nela.",
  "connectors.ask.lead": "Vai para seu responsável na Mezonas",
  "connectors.ask.tool": "Qual ferramenta",
  "connectors.ask.what": "O que o agente deve fazer nela?",
  "connectors.ask.send": "Enviar ao seu responsável",
  "connectors.ask.sent": "Enviado. Ver sua solicitação",
  "connectors.ask.subject": "Um conector para {tool}",
  "requestAction.title": "Pedir algo",
  "requestAction.label": "O que você precisa que seja feito?",
  "requestAction.send": "Enviar",
  "requestAction.cancel": "Cancelar",
  "requestAction.thanks": "Obrigado. Recebemos e avisaremos quando estiver pronto.",
  "requestAction.another": "Pedir outra coisa",
  "requestAction.hint":
    "Diga com suas próprias palavras. Vamos analisar e avisar quando estiver pronto.",
  "connectors.browse.title": "Explorar",
  "connectors.browse.search": "Buscar conectores",
  "connectors.browse.recommended": "Recomendados para você",
  "connectors.browse.noMatch": "Nenhum conector corresponde.",
  "connectors.browse.none": "Ainda não há mais conectores para mostrar.",
  "connectors.tile.connected": "Conectado",
  "connectors.how.signIn": "Você entra",
  "connectors.how.key": "Você insere uma chave",
  "connectors.how.none": "Nada para entrar",
  "connectors.level.on": "Ligado",
  "connectors.level.off": "Desligado",
  "connectors.level.ask": "Perguntar antes",
  "connectors.level.alone": "Sozinho",
  "connectors.read.title": "Ler",
  "connectors.read.help": "O que os agentes podem consultar. Ler nunca altera nada.",
  "connectors.read.none": "Nada para ler aqui.",
  "connectors.change.title": "Alterar",
  "connectors.change.help":
    "O que os agentes podem escrever. Começa no mínimo: só o que é fácil desfazer.",
  "connectors.change.none": "Os agentes não alteram nada aqui.",
  "connectors.change.deleteOff": "Excluir fica sempre desligado",
  "connectors.change.aloneNote":
    '"Sozinho" só aparece onde seu responsável na Mezonas configurou com você. Você sempre pode voltar atrás.',
  "connectors.row.tools": { one: "{count} ferramenta", other: "{count} ferramentas" },
  "connectors.row.scope": "Só: {scope}",
  "connectors.row.needs": "{names} precisa disso",
  "connectors.row.toolsTitle": "Ferramentas",
  "connectors.row.noTools": "Nenhuma ferramenta usa isso ainda.",
  "connectors.row.agentsTitle": "Agentes",
  "connectors.row.noAgents": "Nenhum agente usa isso.",
  "connectors.row.uses": "usa isso",
  "connectors.row.needsIt": "precisa disso",
  "connectors.connectAnother": "Conectar outra",
  "connectors.connectedByYou": "Conectado por você",
  "connectors.agentsCan": "O que os agentes podem fazer",
  "connectors.start.title": "O que poderá fazer depois de conectado",
  "connectors.start.admin": "Um administrador da sua empresa conecta.",
  "connectors.start.personal": "Qualquer pessoa da sua equipe pode conectar a sua.",
  "connectors.start.later": "Você pode alterar tudo isso depois de conectar.",
  "connectors.details.show": "Login e acesso de cada agente",
  "connectors.details.hide": "Ocultar login e acesso",
  "connectors.for.has": "{agent} tem o que precisa aqui",
  "connectors.for.allowedSome": "Permitido o possível para {agent}",
  "connectors.for.unresolved": "Ainda precisa de uma pessoa: {needs}",
  "connectors.for.allowedByYou": "Permitido por você agora. Aparece no histórico deste conector.",
  "connectors.for.needsThis": "{agent} precisa disso",
  "connectors.for.needsMore": {
    one: "{agent} precisa de mais {count} coisa aqui",
    other: "{agent} precisa de mais {count} coisas aqui",
  },
  "connectors.for.connectTurnsOn": "Ao conectar, liga o que {agent} precisa, perguntando antes.",
  "connectors.for.asks": "Cada uma ainda espera sua aprovação antes de ser gravada.",
  "connectors.for.ours": "Seu responsável na Mezonas faz o resto: {words}",
  "connectors.for.adminAllows": "Um administrador da sua empresa pode permitir.",
  "connectors.for.allow": "Permitir o que {agent} precisa",
  "connectors.usedBy.title": "Usado por",
  "connectors.usedBy.none": "Nenhum agente usa esta conexão ainda.",
  "connectors.usedBy.ready": "Tem o que precisa",
  "connectors.usedBy.needsCount": { one: "Precisa de {count}", other: "Precisa de {count}" },
  "connectors.usedBy.needs": "Precisa: {needs}",
  "connectors.history.title": "Histórico",
  "connectors.history.none": "Nenhuma alteração ainda.",
  "connectors.history.system": "Configuração",
  "connectors.history.fromRequest": "aprovado a partir do pedido da Mezonas",
  "connectors.history.underGoAhead": "com sua autorização de {date}",
  "connectors.history.all": { one: "Ver todas ({count})", other: "Ver todas ({count})" },
  "connectors.history.fewer": "Ver menos",
  "connectors.may.title": "Alterações da Mezonas",
  "connectors.may.help":
    "Quanto seu responsável na Mezonas pode alterar aqui sem perguntar toda vez.",
  "connectors.may.ask": "Perguntar toda vez",
  "connectors.may.askHelp":
    "Cada alteração que deixa os agentes fazerem mais chega à sua Caixa de entrada para aprovar.",
  "connectors.may.needs": "Permitir o que os agentes precisam",
  "connectors.may.needsHelp":
    "A Mezonas pode ligar aqui o que seus agentes precisam, perguntando antes de cada gravação. O resto continua vindo para você.",
  "connectors.may.any": "Permitir qualquer alteração",
  "connectors.may.anyHelp":
    'A Mezonas pode alterar qualquer linha e a configuração desta ferramenta, até "Perguntar antes".',
  "connectors.may.howLong": "Por quanto tempo",
  "connectors.may.untilOff": "Até eu desligar",
  "connectors.may.days30": "Por 30 dias",
  "connectors.may.setUntil": "Definido por {name} em {date}, até {until}.",
  "connectors.may.setUntilOff": "Definido por {name} em {date}, até você desligar.",
  "connectors.may.ended":
    "O que {name} permitiu terminou em {date}: a Mezonas volta a perguntar toda vez.",
  "connectors.may.note":
    'Você é avisado de cada alteração e pode desfazer qualquer uma aqui. "Sozinho" sempre precisa do seu sim.',
  "connectors.may.adminOnly": "Só um administrador da sua empresa pode alterar isso.",
  "connectors.request.title": "A Mezonas pede para alterar o acesso ao {tool}",
  "connectors.request.forAgent": "Para {agent}",
  "connectors.request.askedBy": "pedido por {name}, seu responsável na Mezonas",
  "connectors.request.why": "Por quê",
  "connectors.request.to": "passa a",
  "connectors.request.approved": "Aprovado",
  "connectors.request.declined": "Recusado",
  "connectors.request.replaced": "Substituído",
  "connectors.request.expired": "Expirado",
  "connectors.request.withdrawn": "Retirado",
  "connectors.request.answered": "Respondido",
  "connectors.request.outOfDate": "Desatualizado",
  "connectors.request.outOfDateWords":
    "Desatualizado: esta conexão mudou desde o pedido da Mezonas, então aprovar não mudaria nada. Seu responsável envia um novo.",
  "connectors.request.nothingUntil": "Nada muda até você aprovar.",
  "connectors.request.ends": "Termina em {date} se ninguém responder.",
  "connectors.request.note": "Uma nota de resposta (opcional)",
  "connectors.request.addNote": "Adicionar uma nota",
  "connectors.request.approve": "Aprovar",
  "connectors.request.decline": "Recusar",
  "connectors.request.approvedNow":
    "Aprovado por você agora. Aparece no histórico do {tool} com o pedido.",
  "connectors.request.declinedNow":
    "Recusado por você agora. Nada mudou; seu responsável é avisado.",
  "connectors.request.closed": "Este pedido não está mais aberto.",
  "connectors.request.answeredBy": "Respondido por {name}",
  "connectors.request.adminAnswers": "Um administrador da sua empresa responde.",
  "connectors.request.openPage": "Abrir {tool}",
  "connectors.notice.tightened": "{name} deixou o {tool} mais seguro. Valeu na hora.",
  "connectors.notice.authorized": "{name} alterou o {tool} com sua autorização.",
  "connectors.notice.underNeeds":
    "Você deixou a Mezonas fazer as alterações que os agentes precisam no {tool}, em {date}.",
  "connectors.notice.underAny":
    "Você deixou a Mezonas fazer qualquer alteração no {tool}, em {date}.",
  "connectors.notice.undo": "Desfazer ou alterar na página do {tool}",
  "agent.reachReady": "Pronto",
  "agent.reachNeeds": "Precisa de algo",

  // ── setup: people ── Getting started: chapters and Your people (SU2)
  "setup.trial.title": "Antes do teste de cada agente",
  "setup.trial.hint": "O que falta e de quem depende",
  "setup.left": { one: "Falta 1", other: "Faltam {count}" },
  "setup.ready": "Pronto para o teste",
  "setup.who.you": "você",
  "setup.minutes": {
    one: "Falta cerca de um minuto. Você pode parar e continuar aqui quando quiser.",
    other: "Faltam cerca de {count} minutos. Você pode parar e continuar aqui quando quiser.",
  },
  "setup.chapters": "Capítulos",
  "setup.chapters.hint": "Em qualquer ordem",
  "setup.chapter.business": "Seu negócio",
  "setup.chapter.tools": "Suas ferramentas",
  "setup.chapter.people": "Sua equipe",
  "setup.chapter.see": "Veja funcionando",
  "setup.chapter.live": "Entrar em operação",
  "setup.chapter.business.about": "As perguntas sobre como você trabalha e as de cada agente.",
  "setup.chapter.tools.about":
    "Conecte as ferramentas em que os agentes trabalham. Você entra na página de cada uma.",
  "setup.chapter.people.about": "Quem aprova, quem responde e quem é avisado.",
  "setup.chapter.see.about": "Leia cada etapa com os seus nomes e depois teste com algo real.",
  "setup.chapter.live.about":
    "Assine o seu escopo. Depois, um teste de duas semanas em que você assina cada mudança.",
  "setup.state.done": "Concluído",
  "setup.state.open": "{done} de {total}",
  "setup.state.notStarted": "Não iniciado",
  "setup.state.notNeeded": "Nada a fazer",
  "setup.frame.eyebrow": "Capítulo {n} de 5",
  "setup.frame.back": "Voltar para Primeiros passos",
  "setup.frame.next": "Próximo: {chapter}",
  "setup.people.intro":
    "Preenchemos o que você nos disse; confira cada um. As aprovações continuam ativas: isto decide quem assina, não se assina.",
  "setup.people.kind.signs": "Assina",
  "setup.people.kind.answers": "Responde",
  "setup.people.kind.told": "Recebe avisos",
  "setup.people.kind.reached": "Contatado",
  "setup.people.checked": "Conferido",
  "setup.people.toCheck": "A conferir",
  "setup.people.weThink": "Achamos que: {names}, pela sua resposta “{from}”.",
  "setup.people.yes": "Sim",
  "setup.people.change": "Alterar",
  "setup.people.backup": "Se estiver ausente",
  "setup.people.add": "Adicionar alguém",
  "setup.people.addBackup": "Adicionar um substituto",
  "setup.people.remove": "Remover {name}",
  "setup.people.choose": "Escolha alguém",
  "setup.people.signsIn": "Entra no portal",
  "setup.people.notJoined": "Convidado, ainda não entrou",
  "setup.people.viewer": "Só pode ver",
  "setup.people.byEmail": "Avisado por e-mail",
  "setup.people.you": "Você",
  "setup.people.nobody": "Ninguém ainda. Até você escolher, vai para o seu administrador.",
  "setup.people.inviteNew": "Alguém novo? Convide primeiro em Equipe.",
  "setup.people.adminOnly": "Seu administrador preenche estes papéis.",
  "setup.people.matrix": "Veja quem faz o quê no procedimento de {agent}",
  "setup.people.looksRight": "Está certo",
  "setup.people.confirmed": "Conferido por {name}",
  "setup.people.none": "Seus agentes ainda não precisam de ninguém indicado.",
  "setup.people.notSigner": "Só pode ver, então não pode aprovar. Altere isso em Equipe.",
  // (end setup: people)

  // ── setup: tools ── Getting started: Your tools (SU3)
  "setup.tools.intro":
    "Os agentes trabalham nas suas próprias contas. Você entra na página de cada ferramenta; nunca vemos uma senha.",
  "setup.tools.none": "Seus agentes ainda não precisam de nenhuma ferramenta.",
  "setup.tools.adminOnly": "Seu administrador as conecta e confere.",
  "setup.tools.usedBy": "Usada por {agents}",
  "setup.tools.connected": "Conectada",
  "setup.tools.waitingYou": "Esperando por você",
  "setup.tools.waitingOn": "Esperando por {name}",
  "setup.tools.account": "Você entrou em {account}. É a empresa que os agentes devem usar?",
  "setup.tools.accountChecked": "Você entrou em {account}. Os agentes usam essa empresa.",
  "setup.tools.yes": "Sim",
  "setup.tools.different": "Outra empresa",
  "setup.tools.checked": "Conferido",
  "setup.tools.reads": "Vamos ler",
  "setup.tools.changes": "Podemos alterar",
  "setup.tools.never": "Nunca",
  "setup.tools.nothing": "Nada",
  "setup.tools.asksFirst": "Perguntamos antes, sempre.",
  "setup.tools.access": "Ver e ajustar o que os agentes podem fazer em {tool}",
  "setup.tools.whoSignsIn": "Quem entra em {tool}?",
  "setup.tools.connect": "Eu: conectar {tool}",
  "setup.tools.someoneElse": "Outra pessoa",
  "setup.tools.sendTo": "Enviar só este cartão para",
  "setup.tools.choose": "Escolha alguém",
  "setup.tools.send": "Enviar",
  "setup.tools.asked": "Pedimos a {name}. Está na caixa de entrada dessa pessoa.",
  "setup.tools.askedYou": "Pediram que você conecte esta.",
  "setup.tools.adminConnects": "Seu administrador a conecta.",
  "setup.tools.cannotConnect":
    "Só um administrador pode conectar {tool}. Torne a pessoa administradora em Equipe ou conecte você mesmo.",
  "setup.tools.noOne":
    "Ainda não há mais ninguém na sua equipe. Convide a pessoa primeiro em Equipe.",
  "setup.tools.lookTitle": "O que vemos em {tool}",
  "setup.tools.lookHint":
    "Contado a partir dos seus registros, sem palpites. Confira cada um e os agentes partem deles.",
  // (end setup: tools)

  // ── setup: see ── Getting started: See it work (SU4, SU5)
  "setup.see.none": "Nenhum agente está sendo configurado agora.",
  "setup.see.pick": "Escolha um agente para ver como ele trabalha.",
  "setup.see.agents": "Agentes em configuração",
  "setup.see.intro":
    "Como {name} fará o trabalho, com sua equipe e suas ferramentas. Diga-nos em qualquer etapa que não seja como vocês fazem.",
  "setup.see.readOnly":
    "Você pode ler como ele trabalha. Alguém da sua equipe que pode assinar diz o que está certo e faz o teste.",
  "setup.see.steps": "Como funciona",
  "setup.see.noSteps": "Ainda não há etapas para ler.",
  "setup.see.person": "Pessoa",
  "setup.see.who": "Quem: {name}",
  "setup.see.asksFirst": "Pergunta antes a {names}",
  "setup.see.told": "Avisa {names}",
  "setup.see.otherwise": "Caso contrário",
  "setup.see.looksRight": "Está certo",
  "setup.see.lookedRight": "Está certo",
  "setup.see.lookedRightBy": "Está certo · {name}",
  "setup.see.different": "Fazemos de outro jeito",
  "setup.see.differentLabel": "Como vocês fazem?",
  "setup.see.differentHint": "Com suas palavras. Nada muda até você ver a mudança.",
  "setup.see.sendTo": "Enviar para {lead}",
  "setup.see.youSaid": "Você disse: “{text}”",
  "setup.see.withLead": "{lead} está cuidando disso. Vamos mostrar a mudança antes de usá-la.",
  "setup.see.withUs": "Estamos cuidando disso. Vamos mostrar a mudança antes de usá-la.",
  "setup.see.request": "Pedido nº {number}",
  "setup.see.asked": "Enviado",
  "setup.see.try.title": "Teste com um real",
  "setup.see.try.hint": "Um teste: nada é gravado nas suas ferramentas e ninguém é consultado",
  "setup.see.try.left": {
    one: "Resta 1 de {max} testes.",
    other: "Restam {count} de {max} testes.",
  },
  "setup.see.try.usedUp": "Peça outro se precisar.",
  "setup.see.try.usedUpLead": "Peça outro a {lead} se precisar.",
  "setup.see.try.wait": "Há um teste em andamento. O próximo pode começar quando ele terminar.",
  "setup.see.try.none":
    "Ainda não há com o que testar. Quando chegar um documento com que ele trabalha, ele aparece aqui.",
  "setup.see.try.from": "De {from}, {when}",
  "setup.see.try.this": "Testar este",
  "setup.see.try.badge": "Teste · nada gravado nem enviado",
  "setup.see.try.status.running": "Em andamento",
  "setup.see.try.status.done": "Concluído",
  "setup.see.try.status.failed": "Parou",
  "setup.see.try.starting": "Começando. As etapas aparecem aqui conforme avança.",
  "setup.see.try.state.done": "Feito",
  "setup.see.try.state.running": "Trabalhando",
  "setup.see.try.state.waiting": "Esperaria aqui",
  "setup.see.try.state.skipped": "Pulado",
  "setup.see.try.state.failed": "Não funcionou",
  "setup.see.try.right": "Certo",
  "setup.see.try.notRight": "Não está certo porque…",
  "setup.see.try.because": "O que ele deveria ter feito?",
  "setup.see.try.saidRight": "Você disse: certo",
  "setup.see.try.saidNotRight": "Você disse: não está certo.",
  // (end setup: see)

  // ── setup: live ── Getting started: Go live (SU6)
  "setup.live.none": "Nenhum agente está esperando para entrar em operação.",
  "setup.live.pick":
    "Cada agente tem o próprio escopo, assinado separadamente. Escolha um para ler e assinar.",
  "setup.live.signed": "Assinado",
  "setup.live.toSign": "Para assinar",
  "setup.live.agents": "Seus agentes",
  "setup.live.others": "Seus outros agentes",
  "setup.live.signOff": "Aprovação de {agent}",
  "setup.live.eyebrow": "Escopo · {agent} · versão {version}",
  "setup.live.does": "O que faz",
  "setup.live.reads": "O que lê",
  "setup.live.changes": "O que pode alterar",
  "setup.live.signs": "Quem assina",
  "setup.live.answers": "Quem responde",
  "setup.live.choices": "Suas escolhas",
  "setup.live.open": "Ainda em aberto",
  "setup.live.nothing": "Nada",
  "setup.live.waiting": "Aguardando você",
  "setup.live.waitingAdmin": "Aguardando seu administrador",
  "setup.live.yourScope": "Seu escopo",
  "setup.live.ready": "Seu {agent} está pronto para o teste.",
  "setup.live.signBody": "Assine o escopo acima e {lead} inicia o teste.",
  "setup.live.adminSigns": "Seu administrador assina o escopo. Depois, {lead} inicia o teste.",
  "setup.live.signedBy": "Assinado por {name} em {date}. {lead} inicia o teste.",
  "setup.live.signedOlder":
    "A versão {version} foi assinada. Esta versão mudou, então precisa de nova assinatura.",
  "setup.live.yourLead": "seu responsável",
  "setup.live.checkedBy": "Revisado por {lead}, seu responsável",
  "setup.live.sign": "Assinar",
  "setup.live.next": "Passos para entrar em produção",
  "setup.live.next.sign": "Assinar o escopo",
  "setup.live.next.signYou": "Você assina acima.",
  "setup.live.next.signAdmin": "Seu administrador assina.",
  "setup.live.next.signedBy": "Assinado por {name}.",
  "setup.live.next.you": "Você",
  "setup.live.next.start": "Iniciar o teste",
  "setup.live.next.startBody": "{lead} inicia o teste. Ele nunca começa sozinho.",
  "setup.live.next.trial": "Teste de pelo menos {days} dias",
  "setup.live.next.trialBody":
    "Você assina cada mudança na sua mesa antes de ela ser feita. Se algo estiver errado, diga no próprio item.",
  "setup.live.next.after": "Entrar em produção",
  "setup.live.next.afterBody":
    "No fim do teste, você aprova a entrada em produção, ou o teste continua. As aprovações continuam ativas, a menos que você as altere.",
  "setup.live.fromCall": "Da nossa ligação: confira, por favor",
  // (end setup: live)
  // §1.216: books health
  "books.title": "Saúde da contabilidade",
  "books.subtitle": "O que encontramos no seu QuickBooks, primeiro os maiores valores.",
  "books.none": "Conecte o QuickBooks e verificamos sua contabilidade aqui.",
  "books.syncing":
    "Verificamos sua contabilidade quando a primeira sincronização do QuickBooks terminar.",
  "books.asOf": "Em {day}",
  "books.since": "com registros a partir de {day}",
  "books.allClean": "Nenhuma verificação encontrou problemas.",
  "books.clean": "Nada encontrado em: {checks}.",
  "books.fixedBy": "{area} resolve isto",
  "books.on": "Ativado",
  "books.off": "Não ativado",
  "books.examples": "Exemplos",
  "books.check.unreconciled_accounts": "Contas não conciliadas",
  "books.check.uncategorized": "Transações sem categoria",
  "books.check.duplicate_vendors": "Fornecedores duplicados",
  "books.check.duplicate_bills": "Contas a pagar duplicadas",
  "books.check.receivables_aging": "Faturas vencidas",
  "books.check.payables_aging": "Contas a pagar vencidas",
  "books.check.negative_balances": "Saldos abaixo de zero",
  "books.check.undeposited_funds": "Valores não depositados",
  "books.check.price_drift": "Preços de fornecedores em alta",
  // (end books health)
  // §1.232: the Close pack
  "close.title": "Fechamento do mês",
  "close.description": "A lista de cada mês, seus lançamentos e a aprovação final.",
  "close.empty": "Nenhum mês foi verificado ainda.",
  "close.notChecked": "Este mês ainda não foi verificado.",
  "close.loading": "Carregando o fechamento…",
  "close.month": "Mês",
  "close.periodOf": "De {start} a {end}",
  "close.status.signed_off": "Fechado",
  "close.ready": "Pronto para fechar",
  "close.linesOpen": "Linhas abertas: {count}",
  "close.signedOffBy": "Fechado por {name} em {day}",
  "close.checklist": "Lista de fechamento",
  "close.entries": "Lançamentos de diário",
  "close.noEntries": "Nenhum lançamento neste mês.",
  "close.item.open": "Aberta",
  "close.item.done": "Feita",
  "close.item.waived": "Dispensada",
  "close.waivedBecause": "Dispensada: {note}",
  "close.waive": "Dispensar",
  "close.waiveReason": "Por que pode ficar aberta",
  "close.unwaive": "Retirar a dispensa",
  "close.reject": "Recusar",
  "close.date": "Data",
  "close.entry": "Lançamento",
  "close.amount": "Valor",
  "close.statusCol": "Situação",
  "close.kind.accrual": "Provisão",
  "close.kind.reversal": "Estorno",
  "close.kind.recurring": "Recorrente",
  "close.debit": "Débito",
  "close.credit": "Crédito",
  "close.entry.proposed": "Aguardando",
  "close.entry.rejected": "Recusado",
  "close.entry.posted": "Registrado",
  "close.entry.failed": "Falhou",
  "close.entry.superseded": "Substituído",
  "close.entry.waitingSignature": "Aguardando uma assinatura",
  "close.signOff": "Fechar o mês",
  "close.signOffNote": "Uma observação para o registro (opcional)",
  // (end close)
  // Plan entry §1.233: the AP pack's Bills to pay and its approve-to-pay card.
  "ap.bills.title": "Contas a pagar",
  "ap.bills.description":
    "As faturas de fornecedores de cada semana para aprovar, conferidas com seus pedidos. Nada é pago aqui.",
  "ap.list.loading": "Carregando as faturas…",
  "ap.list.empty": "Nenhuma fatura na lista desta semana.",
  "ap.list.heading": {
    one: "{count} fatura para {day}:",
    other: "{count} faturas para {day}:",
  },
  "ap.list.needsYou": {
    one: "{count} precisa de você",
    other: "{count} precisam de você",
  },
  "ap.list.needsYouTitle": "Precisam de você",
  "ap.list.ready": "Prontas para aprovar: {amount}",
  "ap.list.approved": "Aprovadas: {amount}",
  "ap.list.approveReady": "Aprovar as faturas prontas",
  "ap.list.decided": "Decididas",
  "ap.list.done": "Concluído nesta semana",
  "ap.list.week": "Semana",
  "ap.list.weekOf": "Semana de {day}",
  "ap.status.open": "A decidir",
  "ap.status.approved": "Aprovada",
  "ap.status.held": "Em espera",
  "ap.status.rejected": "Rejeitada",
  "ap.bill.due": "Vence em {day}",
  "ap.bill.order": "Pedido {reference}",
  "ap.bill.noOrder": "Sem pedido",
  "ap.bill.account": "Conta",
  "ap.bill.chooseAccount": "Escolha uma conta",
  "ap.bill.take": "Usar {account}",
  "ap.bill.confirmOrder": "É este pedido",
  "ap.bill.notThisOrder": "Não é este pedido",
  "ap.bill.received": "Marcar o pedido como recebido",
  "ap.bill.note": "Por quê (para colocar em espera, rejeitar ou aprovar uma fatura sinalizada)",
  "ap.bill.approve": "Aprovar",
  "ap.bill.hold": "Colocar em espera",
  "ap.bill.reject": "Rejeitar",
  "ap.flag.duplicate": "Duplicada",
  "ap.flag.possible_duplicate": "Possível duplicada",
  "ap.flag.price_over_order": "Preço acima do pedido",
  "ap.flag.price_under_order": "Preço abaixo do pedido",
  "ap.flag.unit_not_compared": "Outra unidade, não comparada",
  "ap.flag.qty_over_order": "Mais faturado que pedido",
  "ap.flag.qty_over_received": "Mais faturado que recebido",
  "ap.flag.not_received": "Não marcado como recebido",
  "ap.flag.amount_differs": "Total diferente do pedido",
  "ap.flag.no_order": "Sem pedido de compra",
  "ap.flag.order_to_confirm": "Pedido a confirmar",
  "ap.flag.uncoded": "Linhas sem conta",
  "ap.flag.read_again": "Lida de novo",
  "ap.flag.other": "Aviso",
  // ── Sandbox (docs/plan.md §1.243) ──
  "nav.sandbox": "Ambiente de testes",
  "sandbox.title": "Ambiente de testes",
  "sandbox.intro":
    "Execute um dos seus agentes com os seus próprios dados e veja o que ele faria. Nada é gravado nas suas ferramentas e nada é enviado.",
  "sandbox.use": { one: "1 de {max} execuções hoje.", other: "{count} de {max} execuções hoje." },
  "sandbox.usedUp": "Por hoje é só. Amanhã você pode executar mais.",
  "sandbox.readOnly":
    "Só quem pode assinar pode iniciar uma execução. Aqui você pode ler as execuções.",
  "sandbox.agents": "Agentes",
  "sandbox.noAgents": "Ainda não há agentes para executar aqui.",
  "sandbox.running":
    "{name} está em execução no ambiente de testes. A próxima execução pode começar quando ela terminar.",
  "sandbox.documents": "Com um documento recente",
  "sandbox.forms": "Com um formulário",
  "sandbox.nothing":
    "Ainda não há nada com que executá-lo. Quando chegar um documento com que ele trabalha, ele aparece aqui.",
  "sandbox.runOn": "Executar com este",
  "sandbox.start": "Executar no ambiente de testes",
  "sandbox.starting": "Iniciando…",
  "sandbox.runs": "Execuções recentes",
  "sandbox.noRuns": "Ainda não há execuções de teste.",
  "sandbox.by": "Por {name}",
  "sandbox.changes": { one: "1 alteração", other: "{count} alterações" },
  "sandbox.messages": { one: "1 mensagem", other: "{count} mensagens" },
  "sandbox.status.running": "Em andamento",
  "sandbox.status.done": "Concluída",
  "sandbox.status.failed": "Não terminou",
  "sandbox.run.notWritten":
    "Uma execução de teste. Nada foi gravado nas suas ferramentas e nada foi enviado.",
  "sandbox.run.steps": "Etapas",
  "sandbox.run.starting": "Começando. As etapas aparecem aqui à medida que avança.",
  "sandbox.step.done": "Feito",
  "sandbox.step.running": "Trabalhando",
  "sandbox.step.waiting": "Esperaria aqui",
  "sandbox.step.skipped": "Pulada",
  "sandbox.step.failed": "Não funcionou",
  "sandbox.run.would": "O que ele faria",
  "sandbox.run.wouldHint": "Nada disto foi gravado nem enviado.",
  "sandbox.run.noChanges": "Ele não mudaria nada nas suas ferramentas.",
  "sandbox.run.notices": "Avisos que ele enviaria",
  "sandbox.notice.to": "Para {to}",
  "sandbox.channel.email": "E-mail",
  "sandbox.channel.sms": "SMS",
  "sandbox.channel.whatsapp": "WhatsApp",
  "sandbox.channel.voice": "Ligação",
  "sandbox.channel.other": "Mensagem",
  "sandbox.change.email": "E-mail para {to}",
  "sandbox.change.sms": "SMS para {to}",
  "sandbox.change.whatsapp": "Mensagem de WhatsApp para {to}",
  "sandbox.change.voice": "Ligação para {to}",
  "sandbox.change.other": "Mensagem para {to}",
  "sandbox.change.aContact": "um contato",
  "sandbox.change.notWritten": "Não gravado",
  "sandbox.change.step": "Etapa: {name}",
  "sandbox.message.from": "De",
  "sandbox.message.to": "Para",
  "sandbox.message.subject": "Assunto",
  "sandbox.message.noSubject": "(sem assunto)",
  "sandbox.message.noText": "(sem texto)",
  "sandbox.message.attachments": { one: "1 anexo", other: "{count} anexos" },
  "sandbox.record.field": "Campo",
  "sandbox.record.before": "Agora",
  "sandbox.record.after": "Ficaria",
  "sandbox.record.empty": "(vazio)",
  "sandbox.send.button": "Enviar para mim",
  "sandbox.list.title": "Seus agentes",
  "sandbox.list.intro":
    "Teste um agente, mude o que cabe a você mudar e publique. Um teste nunca grava nas suas ferramentas e só envia para as pessoas de teste que você escolher.",
  "sandbox.filter.show": "Mostrar",
  "sandbox.filter.all": "Todos {count}",
  "sandbox.filter.waiting": "A publicar {count}",
  "sandbox.filter.live": "Ativos {count}",
  "sandbox.filter.supervisor": "Supervisor",
  "sandbox.filter.allSupervisors": "Todos os supervisores",
  "sandbox.filter.none": "Nenhum agente corresponde.",
  "sandbox.col.agent": "Agente",
  "sandbox.col.supervisor": "Supervisor",
  "sandbox.col.stands": "Situação",
  "sandbox.col.lastTest": "Último teste",
  "sandbox.col.action": "Ação",
  "sandbox.state.draft": "Rascunho",
  "sandbox.state.live": "Ativo",
  "sandbox.state.waiting": "Mudanças pendentes",
  "sandbox.state.new": "Ainda não publicado",
  "sandbox.state.version": "Versão {number}",
  "sandbox.test.none": "Não testado",
  "sandbox.test.noneOf": "Versão {number}",
  "sandbox.test.passed": "Aprovado",
  "sandbox.test.failed": "Não terminou",
  "sandbox.test.running": "Em andamento",
  "sandbox.action.fix": "Corrigir",
  "sandbox.action.test": "Testar",
  "sandbox.action.open": "Abrir",
  "sandbox.action.publish": "Publicar",
  "sandbox.noSupervisor": "Ainda sem supervisor",
  "sandbox.publish.who": "Seus administradores e seu responsável na Mezonas podem publicar.",
  "sandbox.agent.publish": "Publicar a versão {number}",
  "sandbox.agent.supervisedBy": "Supervisionado por {name}",
  "sandbox.agent.liveKeeps": "A versão ativa continua rodando até você publicar.",
  "sandbox.agent.draftWrites": "Ainda não publicado. Teste aqui e depois publique.",
  "sandbox.agent.isLive": "Ativo. Teste aqui quando quiser.",
  "sandbox.agent.publishNeedsTest": "Publique quando um teste desta versão for aprovado.",
  "sandbox.agent.steps": "Etapas",
  "sandbox.agent.test": "Fazer um teste",
  "sandbox.agent.runTest": "Fazer o teste",
  "sandbox.agent.tests": "Testes",
  "sandbox.agent.settings": "Suas configurações",
  "sandbox.agent.settingsHint":
    "Mude quem aprova, quem ele contata e as configurações que seu responsável liberou. Para o resto, peça em uma etapa.",
  "sandbox.agent.agentSettings": "Configurações do agente",
  "sandbox.agent.approvers": "Aprovadores",
  "sandbox.agent.cantStart":
    "Este agente começa por agenda ou por outra ferramenta, então não pode ser iniciado aqui. Peça ao seu responsável para testá-lo.",
  "sandbox.data.title": "Dados de teste",
  "sandbox.data.recent": "Um documento recente",
  "sandbox.data.upload": "Enviar um arquivo",
  "sandbox.data.form": "Preencher o formulário",
  "sandbox.data.makeUp": "Inventar dados",
  "sandbox.data.notes": "Como os dados devem ser (opcional)",
  "sandbox.data.making": "Inventando…",
  "sandbox.data.madeDocument": "Inventado {name}. Estamos lendo agora. Faça o teste em instantes.",
  "sandbox.data.madeForm": "Preenchemos o formulário com dados inventados. Confira e faça o teste.",
  "sandbox.data.uploaded": "Enviado {name}.",
  "sandbox.data.uploadHint":
    "Um PDF ou uma imagem. Guardado só para testes, então nenhum agente começa com ele.",
  "sandbox.data.refused": "Esse arquivo não pode ser usado. Use um PDF ou uma imagem.",
  "sandbox.people.title": "Pessoas de teste",
  "sandbox.people.hint":
    "E-mails, mensagens e ligações vão só para as pessoas que você escolher aqui. Os demais ficam retidos e são mostrados.",
  "sandbox.people.pick": "Escolher dos seus contatos",
  "sandbox.people.name": "Nome",
  "sandbox.people.address": "E-mail ou telefone",
  "sandbox.people.add": "Adicionar",
  "sandbox.people.none": "Ninguém ainda. As mensagens ficam retidas e são mostradas.",
  "sandbox.people.remove": "Remover {name}",
  "sandbox.send.toEmail": "Da sua própria caixa de e-mail para {to}, e para mais ninguém.",
  "sandbox.send.toSms": "Do seu próprio número para {to}, e para mais ninguém.",
  "sandbox.sent.by": "Enviado para {name}, {when} ({to}).",
  "sandbox.sent.at": "Enviado, {when} ({to}).",
  "error.sandbox_running":
    "Este agente está em execução no ambiente de testes. Aguarde até ele terminar.",
  "error.sandbox_limit": "Você usou as execuções de teste de hoje. Tente de novo amanhã.",
  // §1.243: lockdown, the locked page and locking your own account.
  "error.client_locked":
    "Esta conta está bloqueada enquanto verificamos um problema de segurança. Entraremos em contato.",
  "lockdown.title": "Sua conta está bloqueada",
  "lockdown.ours":
    "Bloqueamos sua conta enquanto verificamos um problema de segurança. Seus agentes estão parados, e nada lê nem altera suas ferramentas até que ela seja desbloqueada. Entraremos em contato em até 24 horas.",
  "lockdown.yours":
    "Sua equipe bloqueou esta conta em {when}. Seus agentes estão parados, e nada lê nem altera suas ferramentas até que ela seja desbloqueada.",
  "lockdown.reason": "Motivo: {reason}",
  "lockdown.contact": "Dúvidas? Responda ao nosso e-mail ou pergunte ao seu contato na Mezonas.",
  "lockdown.noteLabel": "O que aconteceu (nós vemos isto)",
  "lockdown.unlock": "Desbloquear nossa conta",
  "lockdown.unlocking": "Desbloqueando…",
  "lockdown.unlockFailed": "Não conseguimos desbloqueá-la. Tente de novo.",
  "lockdown.resume": "Nada recomeça sozinho. Depois de desbloquear, inicie de novo o que precisar.",
  "lockdown.settingsTitle": "Bloquear nossa conta",
  "lockdown.settingsBody":
    "Se você acha que alguém tem o seu acesso ou o de uma ferramenta, bloqueie sua conta. Seus agentes param na hora, nada lê nem altera suas ferramentas, e sua equipe vê uma página de conta bloqueada até que você ou nós a desbloqueemos.",
  "lockdown.reasonLabel": "O que aconteceu",
  "lockdown.lock": "Bloquear nossa conta",
  "lockdown.locking": "Bloqueando…",
  "lockdown.lockFailed": "Não conseguimos bloqueá-la. Tente de novo.",
  // ── Preparar um agente (docs/agent-setup-plan.md AS5) ──
  "agentSetup.title": "Preparar {agent}",
  "agentSetup.sub": {
    one: "1 item, cerca de {minutes} minutos. Em qualquer ordem; você pode parar e continuar aqui.",
    other:
      "{count} itens, cerca de {minutes} minutos. Em qualquer ordem; você pode parar e continuar aqui.",
  },
  "agentSetup.subDone": "Tudo o que ele precisa de você está feito.",
  "agentSetup.leadAsk":
    "Quase tudo é sobre quem faz o quê. Pergunte à Sloan sobre qualquer coisa que não estiver clara.",
  "agentSetup.lead": "{name}, seu responsável na Mezonas",
  "agentSetup.readOnly": "Seu administrador responde a estes itens. Você vê como está cada um.",
  "agentSetup.tickHint": "Marque itens para enviá-los a outra pessoa.",
  "agentSetup.ticked": { one: "1 item marcado.", other: "{count} itens marcados." },
  "agentSetup.tick": "Enviar “{item}” a outra pessoa",
  "agentSetup.sendThese": "Enviar estes",
  "agentSetup.send": "Enviar a outra pessoa",
  "agentSetup.later": "Depois",
  "agentSetup.done": "Feito",
  "agentSetup.next": "Próximo",
  "agentSetup.group.trial": "Antes do teste",
  "agentSetup.group.live": "Antes de entrar em operação",
  "agentSetup.group.optional": "Opcional",
  "agentSetup.left": "Faltam {left} de {total}",
  "agentSetup.holdsNothing": "Não segura nada",
  "agentSetup.minutes": { one: "Cerca de 1 minuto", other: "Cerca de {count} minutos" },
  "agentSetup.adminOnly": "Só seu administrador pode preencher",
  "agentSetup.allDone": "Tudo antes do teste está feito.",
  "agentSetup.someone": "alguém da sua equipe",
  "agentSetup.state.done": "Feito",
  "agentSetup.state.doneBy": "Feito por {name}, {date}",
  "agentSetup.state.doneByName": "Feito por {name}",
  "agentSetup.state.us": "Da nossa ligação: confira, por favor",
  "agentSetup.state.platform": "Nós configuramos",
  "agentSetup.state.notNeeded": "Não é necessário",
  "agentSetup.state.waiting": "Aguardando {name}",
  "agentSetup.state.waitingSince": "Aguardando {name} · pedido em {date}",
  "agentSetup.connect": "Conectar",
  "agentSetup.account.yes": "Sim, somos nós",
  "agentSetup.account.change": "Não, trocar",
  "agentSetup.pickPeople": "Escolher pessoas",
  "agentSetup.senders.add": "Adicionar alguém",
  "agentSetup.senders.team": "Sua equipe",
  "agentSetup.senders.directory": "Seu diretório",
  "agentSetup.senders.now": {
    one: "1 pessoa pode enviar trabalho a ele: {names}",
    other: "{count} pessoas podem enviar trabalho a ele: {names}",
  },
  "agentSetup.inbound.sent": "Já enviei",
  "agentSetup.inbound.notYet": "Nada do seu pessoal chegou lá ainda. Pode levar um minuto.",
  "agentSetup.inbound.arrived": "Chegou de {name}, {date}",
  "agentSetup.try.open": "Testar",
  "agentSetup.try.last": "Testado em “{title}”",
  "agentSetup.scope.open": "Ler e assinar",
  "agentSetup.scope.read": "Ler de novo",
  "agentSetup.last.title": "{agent} está pronto para o teste",
  "agentSetup.last.titleOpen": "O que acontece agora",
  "agentSetup.last.sub": "Tudo o que ele precisa de {client} está feito.",
  "agentSetup.last.subOpen": {
    one: "Falta 1 item antes do teste.",
    other: "Faltam {count} itens antes do teste.",
  },
  "agentSetup.last.heading": "O que acontece agora",
  "agentSetup.last.start":
    "{lead} inicia o teste em um ou dois dias. Vamos avisar você por email quando começar.",
  "agentSetup.last.startNoLead":
    "Seu responsável na Mezonas inicia o teste em um ou dois dias. Vamos avisar você por email quando começar.",
  "agentSetup.last.started": "O teste começou.",
  "agentSetup.last.signs":
    "Durante o teste, cada mudança que ele prepara espera uma assinatura no Desk. Nada chega às suas ferramentas antes de ser assinado. Espere as primeiras no dia seguinte ao início do teste.",
  "agentSetup.last.signsBy":
    "Durante o teste, cada mudança que ele prepara espera {names} assinar no Desk. Nada chega às suas ferramentas antes de ser assinado. Espere as primeiras no dia seguinte ao início do teste.",
  "agentSetup.last.end": "No fim do teste, você decide se ele continua.",
  "agentSetup.last.back": "Voltar à lista",
  "agentSetup.card.eyebrow": "Em preparação",
  "agentSetup.card.title": {
    one: "{agent} precisa de 1 item seu",
    other: "{agent} precisa de {count} itens seus",
  },
  "agentSetup.card.minutes": {
    one: "Cerca de 1 minuto, em qualquer ordem.",
    other: "Cerca de {count} minutos, em qualquer ordem.",
  },
  "agentSetup.card.lead": "{name}, seu responsável na Mezonas, preparou tudo para você.",
  "agentSetup.card.open": "Preparar",
  // AS6: Sloan on each setup item.
  "agentSetup.askSloan": "Perguntar ao Sloan",
  "agentSetup.askSloanAbout": "Perguntar ao Sloan sobre “{item}”",
  "agentSetup.sloanPrefill": "O que isso significa?",
  "agentSetup.state.viaSloan": "Escolhido numa conversa com o Sloan",
  "sloanPanel.about": "Sobre: {item} · {agent}",
  "sloanOffer.label": "Suas opções",
  "sloanOffer.backup": "{names}, substituto {backups}",
  "sloanOffer.noBackup": "{names}, sem substituto",
  "sloanOffer.someoneElse": "Outra pessoa",
  "sloanOffer.somethingElse": "Outra coisa",
  "sloanOffer.yes": "Sim, está certo",
  "sloanOffer.account": "Sim, é {account}",
  "sloanOffer.settled": "Isto já está feito. Você pode mudar na lista.",
  "sloanOffer.adminOnly": "Só o seu administrador pode escolher isto.",
  "sloanOffer.readOnly": "Outra pessoa da sua equipe responde isto.",
  // ── Send items to a colleague (docs/agent-setup-plan.md AS7) ──
  "agentSetup.today": "hoje",
  "agentSetup.sendCount": { one: "Enviar 1 item", other: "Enviar {count} itens" },
  "agentSetup.sendAgain": "Enviar de novo",
  "agentSetup.sent": {
    one: "Enviamos 1 item para {name}. Você verá aqui quando estiver feito.",
    other: "Enviamos {count} itens para {name}. Você verá aqui cada um feito.",
  },
  "agentSetup.sentInvited": {
    one: "Enviamos 1 item para {name}, com um convite. Você verá aqui quando estiver feito.",
    other: "Enviamos {count} itens para {name}, com um convite. Você verá aqui cada um feito.",
  },
  "agentSetup.sentNoEmail":
    "Não conseguimos enviar um e-mail para {name} daqui. Avise que está na lista dele.",
  "agentSetup.state.sent": "Aguardando {name} · enviado {date}",
  "agentSetup.mine.yours": {
    one: "1 destes foi enviado para você.",
    other: "{count} destes foram enviados para você.",
  },
  "agentSetup.mine.open": "Ver só os seus",
  "agentSetup.mine.title": "Ajude a configurar {agent}",
  "agentSetup.mine.sub": {
    one: "{name} pediu 1 coisa para você, cerca de {minutes} minutos.",
    other: "{name} pediu {count} coisas para você, cerca de {minutes} minutos.",
  },
  "agentSetup.mine.subNoOne": {
    one: "Pediram 1 coisa para você, cerca de {minutes} minutos.",
    other: "Pediram {count} coisas para você, cerca de {minutes} minutos.",
  },
  "agentSetup.mine.none": "Nada aqui foi enviado para você.",
  "agentSetup.mine.all": "Ver a lista toda",
  "agentSetup.mine.thanks": "Obrigado",
  "agentSetup.mine.thanksName": "Obrigado, {name}",
  "agentSetup.mine.seen": "{name} vê que está feito. Não precisamos de mais nada de você.",
  "agentSetup.mine.seenNoOne": "Sua equipe vê que está feito. Não precisamos de mais nada de você.",
  "agentSetup.sendSheet.only": "Eles verão só estes itens.",
  "agentSetup.sendSheet.items": "Itens",
  "agentSetup.sendSheet.to": "Para",
  "agentSetup.sendSheet.notListed": "Alguém que não está na lista",
  "agentSetup.sendSheet.name": "Nome",
  "agentSetup.sendSheet.email": "E-mail",
  "agentSetup.sendSheet.note": "Uma nota (opcional)",
  "agentSetup.sendSheet.preview": "O e-mail",
  "agentSetup.sendSheet.sendTo": "Enviar para {name}",
  "agentSetup.sendSheet.sendIt": "Enviar",
  "agentSetup.sendSheet.askAdminNew":
    "Peça a {admin} para convidar: só seu administrador convida alguém novo.",
  "agentSetup.sendSheet.askAdmin":
    "Peça a {admin} para convidar {name}: só seu administrador convida alguém novo.",
  "agentSetup.sendSheet.readOnly":
    "{name} só pode ler aqui, então não pode responder. Seu administrador pode mudar isso em Equipe.",
  "agentSetup.sendSheet.onlyAdmins":
    "Só um administrador pode responder {what}. Envie para um administrador ou responda você.",
  "agentSetup.sendSheet.newHelp":
    "Adicionamos a pessoa ao seu diretório como funcionário e a convidamos para o Mezonas de {client}.",
  "agentSetup.sendSheet.invites":
    "{name} ainda não tem acesso. Ao enviar, você convida a pessoa para o Mezonas de {client} (você é administrador, então pode).",
  "agentSetup.sendSheet.canSignIn": "{name} pode entrar.",
  "agentSetup.sendSheet.invited":
    "{name} foi convidado, mas ainda não entrou. O link do e-mail conclui o convite.",
  "agentSetup.sendSheet.role.admin": "administrador",
  "agentSetup.sendSheet.role.team": "equipe",
  "agentSetup.sendSheet.role.employee": "funcionário",
  "agentSetup.sendSheet.login.yes": "pode entrar",
  "agentSetup.sendSheet.login.invited": "convidado",
  "agentSetup.sendSheet.login.no": "ainda sem acesso",
};
