// The registries the API and the runs share (docs/plan.md §2): tools from the platform's own list
// and each registered connector's manifest, built-in skills, and event types. This is the one
// place that names connectors and (through packs.ts) packs; nothing in packages/* does.

import {
  // v0.12 W2-D
  ACCOUNT_SKILLS,
  // P-4
  CONVERSE_SKILLS,
  DIRECTORY_SKILLS,
  DOCS_SKILLS,
  FORMS_SKILL_DEFS,
  GROUP_LIST_SKILLS,
  INBOUND_SKILLS,
  KNOWLEDGE_SKILLS,
  LEDGER_SKILLS,
  PLATFORM_TOOLS,
  REACH_SKILLS,
  RECONCILE_SKILLS,
  // Reshape data (2026-11-11)
  RESHAPE_SKILLS,
  type RegistryContext,
  recordToolsFor,
  SkillCatalog,
  SUPERVISOR_SKILLS,
  // Read table and Write table (2026-11-20)
  TABLE_SKILLS,
  ToolRegistry,
  // P-7
  TRANSLATE_SKILLS,
} from "@countersign/agents";
import {
  // §1.87
  billcomEnvironment,
  type Connector,
  ConnectorRegistry,
  // v0.12 bankfeed
  createBankfeedConnector,
  createBillcomConnector,
  // M45 (docs/plan.md §1.75)
  createBingWebmasterConnector,
  createBrowserConnector,
  createDesktopConnector,
  createExcelConnector,
  createGcalConnector,
  // v0.14 W4-E
  createGchatConnector,
  createGdriveConnector,
  createGmailConnector,
  // M45 (docs/plan.md §1.75)
  createGscConnector,
  createGscOauthConnector,
  // v0.14 W4-D
  createGsheetsConnector,
  // §1.77
  createHackerNewsConnector,
  // v0.12 W3-B
  createHubspotConnector,
  createLinkedInConnector,
  createOdooConnector,
  createOnedriveConnector,
  createOutlookCalendarConnector,
  createOutlookConnector,
  createPodioConnector,
  createQboConnector,
  // v0.12 W3-B
  createRampConnector,
  createResendConnector,
  // v0.14 W4-C
  createSlackConnector,
  createTeamsConnector,
  createTestkitConnector,
  createTwilioConnector,
  createUploadConnector,
  createWebhookConnector,
  // M46 (docs/plan.md §1.76)
  createWebsiteConnector,
  // v0.14 W4-A
  createWhatsappMetaConnector,
  createZohoCrmConnector,
  plaidEnvironment,
  QBO_CONNECTOR_ID,
  QBO_SKILLS,
  R2ObjectStore,
  TESTKIT_SAMPLE_RECORDS,
  TestkitBackend,
} from "@countersign/connectors";
import { readToolWords, SkillDefinition } from "@countersign/core";
import { EventTypeRegistry } from "@countersign/senses";
// Skill model (2026-11-10): publish checks a message action against the agent's channels.
import { offActionIds } from "./actions-off";
import { actionChannels } from "./channels/resolve";
import type { Bindings } from "./env";
import { DEPLOYMENT_PACKS, packToolSource, type RegisteredPack } from "./packs";
import { type RecordCatalog, recordCatalog } from "./records/registry";

export interface Platform {
  connectors: ConnectorRegistry;
  tools: ToolRegistry;
  catalog: SkillCatalog;
  events: EventTypeRegistry;
  // P-1: the packs it registered, with their reports, review cards and actions.
  /** §1.88: the packs' skills replaced for new steps (id → its replacement), for the palette. */
  superseded: Readonly<Record<string, string>>;
  packs: readonly RegisteredPack[];
  /** Step model §10f: every record type the platform and the packs declare, with its store. */
  records: RecordCatalog;
  /** What publishing and validation need: tools, skills, event types. */
  ctx: RegistryContext;
}

export interface PlatformOptions {
  connectors?: readonly Connector[];
  skills?: readonly SkillDefinition[];
  // P-1: default every pack the deployment registers (packs.ts).
  packs?: readonly RegisteredPack[];
}

/**
 * A built-in tool-mode skill for every connector read tool (e.g. "Search records" for
 * `zoho_crm.record.search`), so a workflow can read a client's tool in a skill step without a
 * model, and the builder's library lists the reads of every registered connector.
 */
// DECISION: read tools become skills here, generated from their specs (same id, input and output),
// rather than each connector shipping skill definitions; writes stay action steps behind approval.
/** `zoho_crm.record.search` → "Search record", like the builder names actions. */
function readSkillName(toolId: string): string {
  // S5.6: "Find purchase orders", not "Query purchaseorder".
  const read = readToolWords(toolId);
  if (read) return read;
  const [entity = "", verb = ""] = toolId.split(".").slice(-2);
  const words = `${verb} ${entity}`.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function connectorReadSkills(connectors: ConnectorRegistry): SkillDefinition[] {
  return connectors.list().flatMap((c) =>
    c.manifest.tools
      // v0.14 W4-A: a shared read (`messages.search` from Twilio and Meta) is one skill, the first
      // connector's; the tool it calls still goes to whichever the agent is bound to.
      .filter((t) => t.sideEffect === "none" && connectors.providersOf(t.id)[0] === c)
      .map((t) =>
        SkillDefinition.parse({
          schemaVersion: 1,
          id: t.id,
          name: readSkillName(t.id),
          description: t.description,
          category: c.manifest.name,
          mode: "tool",
          handler: t.id,
          tools: [],
          input: t.input,
          output: t.output,
          ...(t.summary ? { summary: t.summary } : {}),
          // v0.14 W4-A: a shared read needs whichever of its connectors the agent is bound to
          // (counted from its handler tool), not the first one's.
          requiresConnectors: connectors.providersOf(t.id).length > 1 ? [] : [c.manifest.id],
        }),
      ),
  );
}

export function createPlatform(options: PlatformOptions = {}): Platform {
  const connectors = new ConnectorRegistry(options.connectors ?? []);
  // P-1: each registered pack's tools join the registry (docs/plan.md §1.63).
  const packs = options.packs ?? DEPLOYMENT_PACKS;
  // Step model §10f: each declared record type's standard actions (Find, Get by id, Create, Update)
  // are platform tools; the gate checks the agent version's grant on each.
  const records = recordCatalog(packs);
  const tools = new ToolRegistry({
    platform: [...PLATFORM_TOOLS, ...recordToolsFor(records.types)],
    connectors,
    packs: packs.map(packToolSource),
  });
  // The platform's built-in skills (docs.*, knowledge.search, directory.lookup, comms.reach-out,
  // supervisor.*) come first, then the caller's, QuickBooks' own, then a tool-mode skill
  // per connector read tool. Connectors' and packs' event types (e.g. webhook.received,
  // materials.line.matched) join the catalogue.
  const catalog = new SkillCatalog(
    [
      ...DOCS_SKILLS,
      ...KNOWLEDGE_SKILLS,
      ...DIRECTORY_SKILLS,
      // B-2 (docs/plan.md §1.79): the chart of accounts, for any agent.
      ...LEDGER_SKILLS,
      ...REACH_SKILLS,
      // P-4: conversations (comms.converse)
      ...CONVERSE_SKILLS,
      // §1.121: forms, "Request info" (forms.request, forms.draft)
      ...FORMS_SKILL_DEFS,
      // P-9: the message that started the run, as a step's output (comms.read-message)
      ...INBOUND_SKILLS,
      // P-7: message translation (comms.translate)
      ...TRANSLATE_SKILLS,
      // Reshape data (2026-11-11): data.reshape, the built-in deterministic mapping step.
      ...RESHAPE_SKILLS,
      // Filter, group and total a list (2026-11-17): data.group-list, deterministic.
      ...GROUP_LIST_SKILLS,
      // Read table and Write table (2026-11-20, docs/plan.md §1.164): data.read-table and
      // data.write-table, deterministic: table files in and out, read and written in code.
      ...TABLE_SKILLS,
      // Reconcile (2026-11-28): docs.read-statement, any statement's lines as Reconcile reads them.
      ...RECONCILE_SKILLS,
      ...SUPERVISOR_SKILLS,
      // v0.12 W2-D: Sloan's conversation (account.chat)
      ...ACCOUNT_SKILLS,
      ...(options.skills ?? []),
      // DECISION: QuickBooks' one agent-mode skill (the Bill clerk's line mapping) ships with the
      // connector, beside the tools it reads with, and is offered wherever qbo is registered.
      ...(connectors.has(QBO_CONNECTOR_ID) ? QBO_SKILLS : []),
      // P-1: each pack's skills (a client uses them only with the pack on: requiresPacks).
      ...packs.flatMap((p) => p.manifest.skills),
      ...connectorReadSkills(connectors),
    ],
    tools,
  );
  const events = new EventTypeRegistry();
  for (const c of connectors.list()) {
    if (c.manifest.events?.length) {
      events.registerConnector(c.manifest.id, c.manifest.events, c.manifest.sharedNamespaces);
    }
  }
  for (const p of packs) events.registerPack(p.manifest.id, p.manifest.events);
  return {
    connectors,
    tools,
    catalog,
    events,
    packs,
    superseded: Object.assign({}, ...packs.map((p) => p.manifest.superseded ?? {})),
    records,
    ctx: {
      tools,
      catalog,
      events: events.byType(),
      actionChannels,
      actionsOff: (tx) => offActionIds(tx, { connectors }),
      recordTypes: records.types,
      // The step model §7: what a Match step's settings and output are checked against at publish.
      profiles: packs.flatMap((p) => p.manifest.matchProfiles),
    },
  };
}

/** QBO_ENV, read leniently: anything but `production` is the sandbox. */
export function qboEnvironment(env: Pick<Bindings, "QBO_ENV">): "sandbox" | "production" {
  return env.QBO_ENV?.trim().toLowerCase() === "production" ? "production" : "sandbox";
}

export function isProductionEnv(env: Pick<Bindings, "ENVIRONMENT">): boolean {
  return env.ENVIRONMENT?.trim().toLowerCase() === "production";
}

let cached: { key: string; platform: Platform } | undefined;

/**
 * The deployment's platform, built once per isolate.
 */
// DECISION: the testkit connector (an in-memory system with one read and one write tool) is
// registered everywhere except production, so the Sandbox client and local work can exercise
// connections, approvals and external actions before any real connector exists. Its records live
// in the isolate's memory and are lost when the isolate goes. Each connection starts with the same
// three sample records (TESTKIT_SAMPLE_RECORDS), so a Sandbox workflow on staging has something
// to find and change.
type OAuthEnvKey =
  | "OAUTH_STATE_SECRET"
  | "QBO_CLIENT_ID"
  | "QBO_CLIENT_SECRET"
  | "QBO_WEBHOOK_VERIFIER"
  | "QBO_ENV"
  | "ZOHO_CLIENT_ID"
  | "ZOHO_CLIENT_SECRET"
  | "PODIO_CLIENT_ID"
  | "PODIO_CLIENT_SECRET"
  | "GOOGLE_CLIENT_ID"
  | "GOOGLE_CLIENT_SECRET"
  // v0.12 W3-B
  | "RAMP_CLIENT_ID"
  | "RAMP_CLIENT_SECRET"
  | "HUBSPOT_CLIENT_ID"
  | "HUBSPOT_CLIENT_SECRET"
  // v0.12 W3-B: Outlook's Entra app.
  | "OUTLOOK_CLIENT_ID"
  | "OUTLOOK_CLIENT_SECRET"
  // §1.114: the other Microsoft connectors' Entra apps, one each.
  | "ONEDRIVE_CLIENT_ID"
  | "ONEDRIVE_CLIENT_SECRET"
  | "EXCEL_CLIENT_ID"
  | "EXCEL_CLIENT_SECRET"
  | "OUTLOOK_CALENDAR_CLIENT_ID"
  | "OUTLOOK_CALENDAR_CLIENT_SECRET"
  | "TEAMS_BOT_APP_ID"
  | "TEAMS_BOT_APP_SECRET"
  | "TEAMS_BOT_TENANT_ID"
  // v0.14 W4-E: the Google Chat app.
  | "GOOGLE_CHAT_SERVICE_ACCOUNT"
  | "GOOGLE_CHAT_PROJECT_NUMBER"
  // v0.14 W4-C: our Slack app.
  | "SLACK_CLIENT_ID"
  | "SLACK_CLIENT_SECRET"
  // v0.14 W4-A: Mezonas' Meta app (WhatsApp through Meta).
  | "META_APP_ID"
  | "META_APP_SECRET"
  | "META_CONFIG_ID"
  | "META_WEBHOOK_VERIFY_TOKEN"
  // v0.12 bankfeed: Plaid.
  | "PLAID_CLIENT_ID"
  | "PLAID_SECRET"
  | "PLAID_ENV"
  // M46: the site content bucket and IndexNow's key.
  | "SITE_CONTENT"
  | "INDEXNOW_KEY"
  // §1.77: our LinkedIn app.
  | "LINKEDIN_CLIENT_ID"
  | "LINKEDIN_CLIENT_SECRET"
  // §1.87: our BILL developer key and which BILL.
  | "BILL_DEV_KEY"
  | "BILL_ENV";

export function platformFor(
  env: Pick<Bindings, "ENVIRONMENT" | OAuthEnvKey | "BROWSER">,
): Platform {
  const production = isProductionEnv(env);
  const key = [
    production ? "production" : "other",
    env.BROWSER ? "browser" : "-",
    env.OAUTH_STATE_SECRET ? "state" : "-",
    env.ZOHO_CLIENT_ID ?? "-",
    env.PODIO_CLIENT_ID ?? "-",
    env.QBO_CLIENT_ID ?? "-",
    qboEnvironment(env),
    env.QBO_WEBHOOK_VERIFIER ? "qbo-hook" : "-",
    env.GOOGLE_CLIENT_ID ?? "-",
    // v0.12 W3-B
    env.RAMP_CLIENT_ID ?? "-",
    env.HUBSPOT_CLIENT_ID ?? "-",
    env.OUTLOOK_CLIENT_ID ?? "-",
    // §1.114
    env.ONEDRIVE_CLIENT_ID ?? "-",
    env.EXCEL_CLIENT_ID ?? "-",
    env.OUTLOOK_CALENDAR_CLIENT_ID ?? "-",
    // Whether the bot's secret is set, never the secret.
    env.TEAMS_BOT_APP_ID ?? "-",
    env.TEAMS_BOT_TENANT_ID ?? "-",
    env.TEAMS_BOT_APP_SECRET ? "teams" : "-",
    // v0.14 W4-E: whether the key is set, never the key.
    env.GOOGLE_CHAT_SERVICE_ACCOUNT ? "gchat" : "-",
    env.GOOGLE_CHAT_PROJECT_NUMBER ?? "-",
    // v0.14 W4-C
    env.SLACK_CLIENT_ID ?? "-",
    // v0.14 W4-A: the app's id, and whether the secrets are set (never the secrets).
    env.META_APP_ID ?? "-",
    env.META_CONFIG_ID ?? "-",
    env.META_APP_SECRET && env.META_WEBHOOK_VERIFY_TOKEN ? "meta" : "-",
    // v0.12 bankfeed
    env.PLAID_CLIENT_ID ?? "-",
    env.PLAID_SECRET ? "plaid-secret" : "-",
    plaidEnvironment(env.PLAID_ENV),
    // M46: whether the bucket and the key are set (never the key).
    env.SITE_CONTENT ? "site-content" : "-",
    env.INDEXNOW_KEY ? "indexnow" : "-",
    // §1.77: LinkedIn's app id, and whether its secret is set (never the secret).
    env.LINKEDIN_CLIENT_ID ?? "-",
    env.LINKEDIN_CLIENT_SECRET ? "linkedin" : "-",
    // §1.87: whether BILL's developer key is set (never the key), and which BILL.
    env.BILL_DEV_KEY ? "billcom" : "-",
    billcomEnvironment(env.BILL_ENV),
  ].join(":");
  if (cached?.key !== key) {
    cached = {
      key,
      platform: createPlatform({ connectors: deploymentConnectors(env, production) }),
    };
  }
  return cached.platform;
}

/**
 * The connectors every deployment registers. Each appears in the operator's offering, the portal's
 * Connections page and the builder's palette through the registry; nothing else names them.
 */
// DECISION: Zoho CRM, Podio and Gmail are registered even where their OAuth clients aren't set, so
// they can be offered and built with; each signs in only once its client id and secret and
// OAUTH_STATE_SECRET are all set (the portal shows "not available yet" until then).
export function deploymentConnectors(
  env: Pick<Bindings, OAuthEnvKey | "BROWSER">,
  production: boolean,
): Connector[] {
  const zohoReady = Boolean(env.ZOHO_CLIENT_ID && env.ZOHO_CLIENT_SECRET && env.OAUTH_STATE_SECRET);
  const podioReady = Boolean(
    env.PODIO_CLIENT_ID && env.PODIO_CLIENT_SECRET && env.OAUTH_STATE_SECRET,
  );
  const qboReady = Boolean(env.QBO_CLIENT_ID && env.QBO_CLIENT_SECRET && env.OAUTH_STATE_SECRET);
  const googleReady = Boolean(
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.OAUTH_STATE_SECRET,
  );
  // v0.12 W3-B
  const microsoftReady = Boolean(
    env.OUTLOOK_CLIENT_ID && env.OUTLOOK_CLIENT_SECRET && env.OAUTH_STATE_SECRET,
  );
  // v0.14 W4-C
  const slackReady = Boolean(
    env.SLACK_CLIENT_ID && env.SLACK_CLIENT_SECRET && env.OAUTH_STATE_SECRET,
  );
  // v0.12 bankfeed
  const plaidReady = Boolean(env.PLAID_CLIENT_ID && env.PLAID_SECRET && env.OAUTH_STATE_SECRET);
  return [
    // Upload (with email forwarding) is built in everywhere (ARCHITECTURE §6.1).
    createUploadConnector(),
    // QuickBooks Online (plan M9): offered and built with everywhere; signs in once QBO_CLIENT_ID,
    // QBO_CLIENT_SECRET and OAUTH_STATE_SECRET are set. QBO_ENV picks sandbox or production.
    createQboConnector({
      ...(qboReady ? { clientId: env.QBO_CLIENT_ID, clientSecret: env.QBO_CLIENT_SECRET } : {}),
      environment: qboEnvironment(env),
      webhookVerifier: env.QBO_WEBHOOK_VERIFIER,
    }),
    createWebhookConnector(),
    // M46: guides on a client's own site (docs/plan.md §1.76): registered everywhere; it writes
    // only where SITE_CONTENT is bound, and pings IndexNow only with INDEXNOW_KEY.
    createWebsiteConnector({
      store: env.SITE_CONTENT ? new R2ObjectStore(env.SITE_CONTENT) : null,
      indexNowKey: env.INDEXNOW_KEY ?? null,
    }),
    createZohoCrmConnector(
      zohoReady ? { clientId: env.ZOHO_CLIENT_ID, clientSecret: env.ZOHO_CLIENT_SECRET } : {},
    ),
    createPodioConnector(
      podioReady ? { clientId: env.PODIO_CLIENT_ID, clientSecret: env.PODIO_CLIENT_SECRET } : {},
    ),
    // Texts and WhatsApp: registered everywhere; a client gets a connection only when the
    // operator makes its subaccount, which needs TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.
    createTwilioConnector(),
    // Gmail, send only (ARCHITECTURE §6.4): registered everywhere like Zoho; a person signs in once
    // GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and OAUTH_STATE_SECRET are set.
    createGmailConnector(
      googleReady ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : {},
    ),
    // v0.12 W3-B: Google Drive (drive.file, on Gmail's Google client) and Outlook (send only), like
    // Gmail: registered everywhere, signing in once their client and OAUTH_STATE_SECRET are set.
    createGdriveConnector(
      googleReady ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : {},
    ),
    // v0.14 W4-D: Google Sheets (drive.file, picked sheets only), on the same Google client.
    createGsheetsConnector(
      googleReady ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : {},
    ),
    createOutlookConnector(
      microsoftReady
        ? { clientId: env.OUTLOOK_CLIENT_ID, clientSecret: env.OUTLOOK_CLIENT_SECRET }
        : {},
    ),
    // §1.114: OneDrive (the app folder only, Google Drive's tools), on its own Entra app: registered
    // everywhere, signing in once ONEDRIVE_CLIENT_ID, ONEDRIVE_CLIENT_SECRET and OAUTH_STATE_SECRET
    // are set.
    createOnedriveConnector(oauthClient(env.ONEDRIVE_CLIENT_ID, env.ONEDRIVE_CLIENT_SECRET, env)),
    // §1.114: Excel (the workbooks the client picks), on its own Entra app: registered everywhere,
    // signing in once EXCEL_CLIENT_ID, EXCEL_CLIENT_SECRET and OAUTH_STATE_SECRET are set.
    createExcelConnector(oauthClient(env.EXCEL_CLIENT_ID, env.EXCEL_CLIENT_SECRET, env)),
    // §1.114: the calendars, sharing the `calendar` tools: Outlook Calendar on its own Entra app,
    // Google Calendar on Gmail's Google client; each signs in once its client and
    // OAUTH_STATE_SECRET are set.
    createOutlookCalendarConnector(
      oauthClient(env.OUTLOOK_CALENDAR_CLIENT_ID, env.OUTLOOK_CALENDAR_CLIENT_SECRET, env),
    ),
    createGcalConnector(
      googleReady ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : {},
    ),
    // §1.114: Microsoft Teams, our bot: registered everywhere; a client connects it once
    // TEAMS_BOT_APP_ID, TEAMS_BOT_APP_SECRET and TEAMS_BOT_TENANT_ID are set.
    createTeamsConnector({
      appId: env.TEAMS_BOT_APP_ID,
      appSecret: env.TEAMS_BOT_APP_SECRET,
      tenantId: env.TEAMS_BOT_TENANT_ID,
    }),
    // v0.14 W4-E: Google Chat, the app of Mezonas' own: registered everywhere; a client connects it
    // once GOOGLE_CHAT_SERVICE_ACCOUNT and GOOGLE_CHAT_PROJECT_NUMBER are set.
    createGchatConnector({
      serviceAccount: env.GOOGLE_CHAT_SERVICE_ACCOUNT,
      projectNumber: env.GOOGLE_CHAT_PROJECT_NUMBER,
    }),
    // v0.14 W4-C: Slack (posts to the channels a client picks), like Outlook: registered
    // everywhere, signing in once SLACK_CLIENT_ID, SLACK_CLIENT_SECRET and OAUTH_STATE_SECRET
    // are set.
    createSlackConnector(
      slackReady ? { clientId: env.SLACK_CLIENT_ID, clientSecret: env.SLACK_CLIENT_SECRET } : {},
    ),
    // v0.14 W4-A: WhatsApp on the client's own number through Meta (docs/plan.md §1.57):
    // registered everywhere; a client connects it with Meta's Embedded Signup once META_APP_ID,
    // META_APP_SECRET, META_CONFIG_ID, META_WEBHOOK_VERIFY_TOKEN and OAUTH_STATE_SECRET are set.
    createWhatsappMetaConnector(
      env.OAUTH_STATE_SECRET
        ? {
            appId: env.META_APP_ID,
            appSecret: env.META_APP_SECRET,
            configId: env.META_CONFIG_ID,
            verifyToken: env.META_WEBHOOK_VERIFY_TOKEN,
          }
        : {},
    ),
    // Email sending (Resend): registered everywhere; a client gets a connection only when the
    // operator sets it up, which needs RESEND_API_KEY.
    createResendConnector(),
    // v0.12 W3-B: Ramp and HubSpot, registered everywhere like Zoho; each signs in once its client
    // id and secret and OAUTH_STATE_SECRET are set (ARCHITECTURE §6.11, docs/plan.md §1.52).
    createRampConnector(oauthClient(env.RAMP_CLIENT_ID, env.RAMP_CLIENT_SECRET, env)),
    createHubspotConnector(oauthClient(env.HUBSPOT_CLIENT_ID, env.HUBSPOT_CLIENT_SECRET, env)),
    // v0.12 bankfeed: bank and card feeds through Plaid (ARCHITECTURE §6.11, docs/plan.md §1.52),
    // registered everywhere like Zoho; a client connects in Plaid Link once PLAID_CLIENT_ID,
    // PLAID_SECRET and OAUTH_STATE_SECRET are set. PLAID_ENV picks sandbox or production.
    createBankfeedConnector({
      ...(plaidReady ? { clientId: env.PLAID_CLIENT_ID, secret: env.PLAID_SECRET } : {}),
      environment: plaidEnvironment(env.PLAID_ENV),
    }),
    // Website logins (docs/plan.md §1.26): registered everywhere, so sites can be offered and
    // built with; agents sign in only where Browser Run is bound (BROWSER).
    createBrowserConnector({ available: Boolean(env.BROWSER) }),
    // M45: search figures, read only (docs/plan.md §1.75): registered everywhere; each reads only
    // once the client admin has entered its key (nothing to configure for the deployment).
    createGscConnector(),
    // M50 (docs/plan.md §1.78): Search Console by Google sign-in (webmasters.readonly), on Gmail's
    // Google client: registered everywhere, signing in once GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
    // and OAUTH_STATE_SECRET are set.
    createGscOauthConnector(
      googleReady ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : {},
    ),
    createBingWebmasterConnector(),
    // §1.77: Hacker News, read only and keyless (the forum watch), registered everywhere.
    createHackerNewsConnector(),
    // §1.77 (M49): LinkedIn company page posts, always signed; like Outlook, registered everywhere
    // and signing in once LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET and OAUTH_STATE_SECRET are set.
    createLinkedInConnector(oauthClient(env.LINKEDIN_CLIENT_ID, env.LINKEDIN_CLIENT_SECRET, env)),
    // §1.87: BILL (Bill.com), registered everywhere so it can be offered and built with; the client
    // admin enters a BILL user's login in the vault, and every tool refuses until BILL_DEV_KEY is
    // set. BILL_ENV picks the sandbox or production host (the key must be that environment's).
    createBillcomConnector({
      devKey: env.BILL_DEV_KEY,
      environment: billcomEnvironment(env.BILL_ENV),
    }),
    // Odoo (docs/plan.md §1.113): CRM, sales, purchasing, invoicing and inventory in the client's
    // own Odoo, registered everywhere; the client admin enters the address, database, login and
    // API key of an Odoo user made for us. Nothing to configure for the deployment.
    createOdooConnector(),
    // §1.151, §1.204: folders on a client's computer through the Mezonas desktop app; registered
    // everywhere. A client admin pairs a computer from the app, never from the portal's Connect.
    createDesktopConnector(),
    ...(production
      ? []
      : [createTestkitConnector(new TestkitBackend({ samples: TESTKIT_SAMPLE_RECORDS }))]),
  ];
}

// v0.12 W3-B: an OAuth client for a connector, only when its id, secret and OAUTH_STATE_SECRET are
// all set; otherwise none, and the portal shows "not available yet".
function oauthClient(
  clientId: string | undefined,
  clientSecret: string | undefined,
  env: Pick<Bindings, "OAUTH_STATE_SECRET">,
): { clientId?: string; clientSecret?: string } {
  return clientId && clientSecret && env.OAUTH_STATE_SECRET ? { clientId, clientSecret } : {};
}
