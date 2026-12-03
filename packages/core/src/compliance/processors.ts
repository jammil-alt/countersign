// HIPAA mode (docs/plan.md §1.35): which of Mezonas' own vendors ("processors") a feature sends a
// client's data to, and whether a client in HIPAA mode may use it. A processor may receive a HIPAA
// client's data only when it is listed in `BAA_PROCESSORS` (a Worker variable the owner sets once
// that vendor's BAA is signed). The client's own tools (QuickBooks, Gmail, Zoho CRM, Podio, its
// webhook endpoints, the sites of its browser logins, its Google Chat: v0.14 W4-E) are the
// client's vendors, not ours: they are not processors here. Plaid, which carries the bank feed on
// Mezonas' own account, is.
// M46: the website connector (`website`) sends nothing to a new vendor: it writes guides to our own
// bucket at Cloudflare (infrastructure), and tells IndexNow only the public address of a page the
// client published (docs/plan.md §1.76).
// v0.14 W4-D: Google Drive and Google Sheets (`gdrive`, `gsheets`) are not: the client's own Google
// account, which only the client signs in to; we send its data nowhere else.
// M45: Google Search Console and Bing Webmaster Tools (`gsc`, `bing_webmaster`) are not either: the
// client's own accounts with Google and Microsoft, holding figures about the client's own site that
// those vendors already have; we only read them, with a key the client enters, and send them
// nothing (docs/plan.md §1.75). Mezonas has no contract with either for this. M50: `gsc_oauth`,
// the same Search Console account by Google sign-in, is not a processor either (§1.78).
// §1.113: Odoo (`odoo`) is not: the client's own Odoo, at the address it gives, signed in with a key
// it makes for us; Mezonas has no account or agreement with Odoo for it.
// §1.114: none of the Microsoft connectors or Google Calendar are (`onedrive`, `excel`,
// `outlook_calendar`, `gcal`: the client's own accounts, which only the client signs in to; `teams`:
// our bot posts into the client's own Teams, as Google Chat's app does into its Chat).
// §1.87: BILL (`billcom`) is, though the organization is the client's own: every call goes out
// under Mezonas' developer key and agreement with BILL, as Plaid's do (the owner's brief).

import { z } from "zod";
import { modelProvider } from "../api/models";

export const PROCESSORS = [
  // Infrastructure: every request and every stored record goes through these.
  "cloudflare",
  "neon",
  "workos",
  // Models.
  "anthropic",
  "openai",
  // Models: xAI (Grok) for `xai:` ids, Google (the Gemini API) for `google:` ids.
  "xai",
  "google",
  // Messaging and calls on Mezonas' accounts.
  "twilio",
  "meta_whatsapp",
  "elevenlabs",
  "resend",
  // v0.12 bankfeed: bank and card feeds (docs/plan.md §1.52).
  "plaid",
  // §1.77: web research (`web.search`, `web.fetch`) through the model vendor's server-side tools,
  // and Hacker News search (`hackernews.*`, Algolia's search and the official item API).
  "anthropic_web",
  "hackernews",
  // §1.87: BILL (Bill.com), accounts payable, on Mezonas' developer key.
  "billcom",
  // §1.116: phone notifications through Expo's push service (on to Apple's and Google's): a device
  // token, "Mezonas" or the business's name, and a count. HIPAA mode sends none until covered.
  "expo_push",
  // §1.190: Claude's apps (claude.ai, Claude Desktop, Claude Code), where an operator's MCP
  // connector sends what its back-office tools return. Anthropic's BAA for its API may not cover
  // them, so they are a processor of their own.
  "claude_ai",
] as const;
export type Processor = (typeof PROCESSORS)[number];

/** Needed by every client: HIPAA mode can't be turned on until all of them are covered. */
export const INFRASTRUCTURE_PROCESSORS: readonly Processor[] = ["cloudflare", "neon", "workos"];

export const PROCESSOR_NAMES: Record<Processor, string> = {
  cloudflare: "Cloudflare",
  neon: "Neon",
  workos: "WorkOS",
  anthropic: "Anthropic",
  openai: "OpenAI",
  xai: "xAI",
  google: "Google (Gemini API)",
  twilio: "Twilio",
  meta_whatsapp: "WhatsApp (Meta)",
  elevenlabs: "ElevenLabs",
  resend: "Resend",
  plaid: "Plaid",
  // §1.77
  anthropic_web: "Anthropic web search and fetch",
  hackernews: "Hacker News (Algolia and Firebase)",
  // §1.87
  billcom: "BILL",
  // §1.116
  expo_push: "Expo (push notifications)",
  // §1.190
  claude_ai: "Anthropic (claude.ai)",
};

/** `BAA_PROCESSORS`: comma- or space-separated processor ids; unknown words are ignored. */
export function parseCoveredProcessors(raw: string | null | undefined): ReadonlySet<Processor> {
  const known = new Set<string>(PROCESSORS);
  return new Set(
    (raw ?? "")
      .split(/[\s,]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w): w is Processor => known.has(w)),
  );
}

/**
 * A model id's provider: `openai:` ids go to OpenAI, `xai:` ids to xAI, `google:` ids to Google,
 * everything else to Anthropic. Each provider is its own processor, so a client in HIPAA mode is
 * refused a model until that provider's BAA is recorded in `BAA_PROCESSORS`.
 */
// DECISION: `google` is the Gemini API on Mezonas' own key, a vendor of ours. It is not the
// client's own Google account (Gmail, Drive, Sheets, Search Console), which needs no listing.
export function processorForModel(modelId: string): Processor {
  return modelProvider(modelId);
}

/**
 * §1.88: what makes the vendor catalog's embeddings (master items, vendor items, new lines),
 * and so where their text goes. A client in HIPAA mode is refused them until that provider's BAA
 * is recorded, as its model calls are (apps/api's `guardModels` holds `embed` to it).
 */
// DECISION: embeddings are a feature of their own here (not hidden in "a model call"): an item's
// text goes to OpenAI even when every agent of the client runs on Anthropic's models.
export const EMBEDDING_FEATURE = {
  id: "materials.embeddings",
  what: "The vendor catalog's search by meaning (embeddings of item names)",
  model: "openai:text-embedding-3-large",
} as const;

/**
 * §1.164: the Sales area's search by meaning: a synced CRM record's match text (the names a client
 * matches on: a person's, a company's, a deal's) and a matched row's are sent to the embedding
 * model's provider. A client in HIPAA mode is refused it until that provider's BAA is recorded, as
 * its model calls are (apps/api's `guardModels` holds `embed` to it); matching then goes on with
 * keys, text and the model, without meaning.
 */
export const CRM_EMBEDDING_FEATURE = {
  id: "sales.embeddings",
  what: "The Sales area's search by meaning (embeddings of CRM records' names)",
  model: "openai:text-embedding-3-large",
} as const;

/**
 * §1.98: texting invitations, which send a client's contact's name and email address to Resend
 * (Mezonas' own mail). The sign-up's confirmation text goes through the client's Twilio, which a
 * client in HIPAA mode has only once `twilio` is covered.
 */
export const TEXT_INVITE_FEATURE = {
  id: "texting.invitations",
  what: "Texting invitations by email",
  processors: ["resend"] as readonly Processor[],
} as const;

/**
 * Sloan by email (docs/plan.md §1.150): Sloan's answer to a person who emailed it goes back by
 * Mezonas' own mail, so its words reach Resend. A client in HIPAA mode gets the answer only in the
 * portal until `resend` is covered. Texts go through the client's Twilio, as every text does.
 */
export const SLOAN_EMAIL_FEATURE = {
  id: "sloan.email",
  what: "Sloan's answers by email",
  processors: ["resend"] as readonly Processor[],
} as const;

/**
 * §1.124.4: Reggie's read of a client's issue sends the client's words and the gathered records to
 * the model (Anthropic, Mezonas' key). A client in HIPAA mode gets no read until it is covered;
 * the issue comes to the operator to read instead.
 */
export const REGGIE_READ_FEATURE = {
  id: "backoffice.reggie_read",
  what: "Reggie's read of a request",
  processors: ["anthropic"] as readonly Processor[],
} as const;

/**
 * §1.124.4: the back office's email to a client's person about a request (Resend, Mezonas' own
 * mail). A client in HIPAA mode is answered in the portal only until `resend` is covered.
 */
export const BACKOFFICE_EMAIL_FEATURE = {
  id: "backoffice.email",
  what: "Replies to requests by email",
  processors: ["resend"] as readonly Processor[],
} as const;

/**
 * §1.149: onboarding's emails (the invite, a colleague asked, a few more questions) send the
 * client's name, the person's name and address, the lead's note and the cards' titles to Resend
 * (Mezonas' own mail). A client in HIPAA mode is refused them until `resend` is covered: Invite
 * and Ask someone else say so before anything is made, and a queued one is skipped `hipaa`.
 */
export const ONBOARDING_EMAIL_FEATURE = {
  id: "onboarding.emails",
  what: "Onboarding email",
  processors: ["resend"] as readonly Processor[],
} as const;

/**
 * §1.234 (Y5): the work statement emailed with the invoice sends the client's name, its agents'
 * service names and the month's counts and dollars identified to Resend (Mezonas' own mail), with
 * the PDF attached. The PDF is made by us (pdf-lib, in the Worker) and nothing goes to Stripe
 * beyond what billing already sends. A client in HIPAA mode sees its statement in the portal only
 * until `resend` is covered.
 */
export const WORK_STATEMENT_EMAIL_FEATURE = {
  id: "billing.work_statement_email",
  what: "The work statement by email",
  processors: ["resend"] as readonly Processor[],
} as const;

/**
 * Voice typing in conversations (the owner, 2026-11-15): what a person dictates is sent to OpenAI
 * to be written out, then put in their message box to read before it goes. A client in HIPAA mode
 * is refused it until `openai` is covered, as its OpenAI model calls are.
 */
// DECISION: OpenAI's speech-to-text on Mezonas' own key (the owner's choice), not the browser's
// built-in dictation, which sends the audio to Google or Apple: vendors not on our list.
export const VOICE_FEATURE = {
  id: "voice.transcription",
  what: "Voice typing",
  processors: ["openai"] as readonly Processor[],
  model: "gpt-4o-mini-transcribe",
} as const;

/**
 * Draft (docs/plan.md §1.168): a long text field in the back office drafted from the operator's
 * notes. The notes, the field's text and the records it is about (a build's brief, a deal, a
 * client file) go to the model's vendor, Anthropic on Mezonas' key, as the Builder's do. A client
 * in HIPAA mode is refused it until `anthropic` is covered; a field about no client (a template's
 * build, a prospect's deal) isn't checked.
 */
// DECISION: the Builder's vendor (the owner's "the same model provider"), on its fast model
// (apps/api's `DEFAULT_MODELS.assist`); a test holds the model's provider to this list.
export const DRAFT_ASSIST_FEATURE = {
  id: "backoffice.draft",
  what: "Draft",
  processors: ["anthropic"] as readonly Processor[],
} as const;

/**
 * E6 (docs/environments-plan.md §5): "Make a test case from this run" sends one finished run's
 * data (the trigger's data, each step's output, what each read tool answered) to the model's
 * vendor, Anthropic on Mezonas' key, as a tool result, to be rewritten with made-up values. A
 * client in HIPAA mode is refused it until `anthropic` is covered.
 */
export const LOOKALIKE_CASE_FEATURE = {
  id: "backoffice.lookalike_case",
  what: "Make a test case from a run",
  processors: ["anthropic"] as readonly Processor[],
} as const;

/**
 * Item summaries (owner, 2026-11-30; apps/api runs/item-summaries.ts): each change and question a
 * run makes goes to the model (Anthropic, Mezonas' key) for a sentence or two at the top of its
 * card. A client in HIPAA mode without a BAA for Anthropic gets none: its transport refuses the
 * call before anything is sent, and its items show their details as before.
 */
export const ITEM_SUMMARY_FEATURE = {
  id: "runs.item_summaries",
  what: "Summaries of a run's changes and questions",
  processors: ["anthropic"] as readonly Processor[],
} as const;

/**
 * What if (docs/plan.md §1.253): a client agent's outline, made by code from its SOP (its steps,
 * paths, approvals and the names of the people who sign), and the operator's scenario go to the
 * model's vendor, Anthropic on Mezonas' key. A client in HIPAA mode is refused it until
 * `anthropic` is covered.
 */
export const WHAT_IF_FEATURE = {
  id: "backoffice.what_if",
  what: "What if",
  processors: ["anthropic"] as readonly Processor[],
} as const;

/**
 * §1.190 (docs/hipaa-plan.md T1): the back office's MCP connector. An operator's Claude reads
 * what its tools return, so a client's data reaches Anthropic through claude.ai. A client in HIPAA
 * mode is held out of it until `claude_ai` is covered: a call about that client is refused, a
 * call across clients is refused while any client served is held, and the list of clients leaves
 * it out. Reggie's reads go to Anthropic's API instead and are held as its model calls are.
 */
// DECISION: every MCP client is taken as Claude's apps: the server can't tell which app signed
// in, and the connector is made for Claude. A client's own people connecting their own Claude to
// the portal's tools are not held: that is the client's vendor, as its own tools are.
export const MCP_CONNECTOR_FEATURE = {
  id: "backoffice.mcp",
  what: "The Mezonas connector for Claude",
  processors: ["claude_ai"] as readonly Processor[],
} as const;

/** The processor an embedding model's provider is: `openai:` ids go to OpenAI. */
export function processorForEmbedding(modelId: string): Processor {
  return modelProvider(modelId);
}

// DECISION: connectors are named here by id rather than each manifest declaring its processors:
// the list is the platform's data-flow inventory (SOC 2 C1, HIPAA §164.308(b)) in one place, and a
// new connector that sends data to a vendor of ours must be added here (a test lists them).
const CONNECTOR_PROCESSORS: Record<string, readonly Processor[]> = {
  twilio: ["twilio"],
  resend: ["resend"],
  elevenlabs: ["elevenlabs"],
  // DECISION: v0.12 bankfeed: Plaid is ours, not the client's tool. Mezonas holds the Plaid
  // account and contract, and the client's bank data passes through it to us, so it is a
  // processor (a subprocessor on the site), unlike the bank itself or QuickBooks. A client in
  // HIPAA mode can't be offered the bank feed until `plaid` is in BAA_PROCESSORS.
  bankfeed: ["plaid"],
  // v0.14 W4-A: WhatsApp on the client's own number through Meta's Cloud API (docs/plan.md §1.57):
  // the messages pass through Meta to us, as they do for Twilio's WhatsApp, so it is the same
  // processor (`meta_whatsapp`) a client in HIPAA mode needs covered.
  whatsapp_meta: ["meta_whatsapp"],
  // DECISION (§1.77): Hacker News is a public service with no account, but an agent's search words
  // go to Algolia (and item ids to Firebase), so a client in HIPAA mode is refused it like any
  // vendor of ours without a BAA. LinkedIn is not here: it is the client's own company page, which
  // only the client signs in to, like Slack.
  hackernews: ["hackernews"],
  // DECISION (§1.87): BILL is a processor, unlike QuickBooks or Ramp, because the calls go out
  // under Mezonas' developer key (BILL_DEV_KEY) and its developer agreement with BILL, the way
  // Plaid's account is ours. A client in HIPAA mode is refused it until `billcom` is in
  // BAA_PROCESSORS.
  billcom: ["billcom"],
};

/** The processors a connector sends a client's data to, whichever of its tools is used. */
export function processorsForConnector(connectorId: string): readonly Processor[] {
  return CONNECTOR_PROCESSORS[connectorId] ?? [];
}

/** A tool's processors: its connector's, plus WhatsApp for `whatsapp.*` and ElevenLabs for `call.*`. */
export function processorsForTool(toolId: string, connectorId: string | null): Processor[] {
  const out = new Set<Processor>(connectorId ? processorsForConnector(connectorId) : []);
  if (toolId.startsWith("whatsapp.")) out.add("meta_whatsapp");
  if (toolId.startsWith("call.")) out.add("elevenlabs");
  // DECISION (§1.77): web research is its own processor, not `anthropic`: the vendor's search and
  // fetch tools send the agent's words on to search and web providers, so a BAA that covers the
  // model alone does not cover them.
  if (toolId.startsWith("web.")) out.add("anthropic_web");
  return [...out];
}

/** Offering a connector: its own processors, and WhatsApp and calls for Twilio's. */
export function processorsForOffer(connectorId: string): Processor[] {
  const out = new Set<Processor>(processorsForConnector(connectorId));
  if (connectorId === "twilio") {
    out.add("meta_whatsapp");
    out.add("elevenlabs");
  }
  return [...out];
}

// ── What uses each vendor (QA2 SC1: the Vendors tab's rows open to this) ──────────────────────────

/** The connectors above, in words, for the Vendors tab (a test holds every one to a name). */
export const PROCESSOR_CONNECTOR_NAMES: Record<string, string> = {
  twilio: "Texting and calls (Twilio connector)",
  resend: "Email from our sending service (Resend connector)",
  elevenlabs: "Live calls (ElevenLabs connector)",
  bankfeed: "Bank feed",
  whatsapp_meta: "WhatsApp on the client's own number",
  hackernews: "Hacker News search",
  billcom: "BILL",
};

const PROCESSOR_FEATURES: readonly { what: string; processors: readonly Processor[] }[] = [
  { ...EMBEDDING_FEATURE, processors: [processorForModel(EMBEDDING_FEATURE.model)] },
  { ...CRM_EMBEDDING_FEATURE, processors: [processorForModel(CRM_EMBEDDING_FEATURE.model)] },
  TEXT_INVITE_FEATURE,
  SLOAN_EMAIL_FEATURE,
  REGGIE_READ_FEATURE,
  BACKOFFICE_EMAIL_FEATURE,
  ONBOARDING_EMAIL_FEATURE,
  WORK_STATEMENT_EMAIL_FEATURE,
  VOICE_FEATURE,
  DRAFT_ASSIST_FEATURE,
  LOOKALIKE_CASE_FEATURE,
  ITEM_SUMMARY_FEATURE,
  MCP_CONNECTOR_FEATURE,
];

const MODEL_PROCESSORS: readonly Processor[] = ["anthropic", "openai", "xai", "google"];

/**
 * What sends a client's data to a vendor of ours, in words: the features, connectors and tools
 * this file lists for it. The Vendors tab shows it when a vendor's row is opened.
 */
// DECISION (QA2 SC1): derived from this file's own lists rather than a second hand-kept table, so
// a new feature or connector shows up on the Vendors tab once it is listed here.
export function processorUses(p: Processor): string[] {
  const out: string[] = [];
  if (INFRASTRUCTURE_PROCESSORS.includes(p)) out.push("Every client: the platform runs on it");
  if (MODEL_PROCESSORS.includes(p)) out.push(`Agents' model calls on ${PROCESSOR_NAMES[p]} models`);
  if (p === "anthropic_web") out.push("Agents' web search and fetch tools");
  if (p === "meta_whatsapp") out.push("Agents' WhatsApp tools");
  if (p === "elevenlabs") out.push("Agents' call tools");
  if (p === "expo_push") out.push("Phone notifications from the Mezonas app");
  for (const f of PROCESSOR_FEATURES) if (f.processors.includes(p)) out.push(f.what);
  for (const id of Object.keys(CONNECTOR_PROCESSORS)) {
    if (processorsForOffer(id).includes(p)) out.push(PROCESSOR_CONNECTOR_NAMES[id] ?? id);
  }
  return [...new Set(out)];
}

// ── The client's profile ────────────────────────────────────────────────────────────────────────

export const ComplianceProfile = z.object({
  hipaa: z.boolean().default(false),
});
export type ComplianceProfile = z.infer<typeof ComplianceProfile>;

/** `tenant.settings.compliance`; anything unreadable is the default (off). */
export function complianceOf(
  settings: Record<string, unknown> | null | undefined,
): ComplianceProfile {
  const parsed = ComplianceProfile.safeParse(settings?.compliance ?? {});
  return parsed.success ? parsed.data : { hipaa: false };
}

/** The processors of `needed` that a client may not use, given its profile and the signed BAAs. */
export function uncoveredProcessors(
  profile: ComplianceProfile,
  covered: ReadonlySet<Processor>,
  needed: readonly Processor[],
): Processor[] {
  if (!profile.hipaa) return [];
  return [...new Set(needed)].filter((p) => !covered.has(p));
}

/** Why a client in HIPAA mode can't use something, or null when it can. */
/**
 * A call refused because it would send a HIPAA client's data to a processor without a signed BAA
 * (the message is `processingRefusal`'s). Thrown before anything is sent; apps/api answers it as
 * 409 `hipaa`, and code that wraps a model's errors passes it on as it is.
 */
export class ComplianceRefusal extends Error {
  override name = "ComplianceRefusal";
}

export function processingRefusal(
  profile: ComplianceProfile,
  covered: ReadonlySet<Processor>,
  needed: readonly Processor[],
  what: string,
): string | null {
  const missing = uncoveredProcessors(profile, covered, needed);
  if (missing.length === 0) return null;
  const names = missing.map((p) => PROCESSOR_NAMES[p]).join(", ");
  const verb = missing.length === 1 ? "has" : "have";
  return `${what} sends data to ${names}, which ${verb} no signed BAA; this client is in HIPAA mode`;
}

// ── What HIPAA mode holds back, whoever the vendor ──────────────────────────────────────────────

/**
 * M50 (docs/plan.md §1.78): what a pack takes in from the public with no session (the inbound
 * route, `POST /api/in/:pack/:tenantId/:target`: a measured website's beacons). Its vendors are
 * only our infrastructure, so no processor is missing; but a visit to a health client's site can
 * itself be health information (a page about a condition, a booking page), and we have not
 * decided how to measure such a site. So for a client in HIPAA mode the route stores nothing and
 * the pack is never called, until the owner decides; the answer is still 204.
 */
// DECISION: held for every pack's inbound, not only measurement: the route can't tell what a
// pack's inbound keeps, and nothing else uses it yet. Turning HIPAA mode off resumes it; what was
// stored before HIPAA mode was turned on stays (its retention limits still apply).
export function inboundHeld(profile: ComplianceProfile): boolean {
  return profile.hipaa;
}

/**
 * Whether a client may be put in HIPAA mode: the infrastructure must be covered, and no connector
 * it is offered may need an uncovered processor. Returns the problems, empty when it may.
 */
export function hipaaReadiness(
  covered: ReadonlySet<Processor>,
  offeredConnectorIds: readonly string[],
): string[] {
  const on: ComplianceProfile = { hipaa: true };
  const names = (ps: Processor[]) => ps.map((p) => PROCESSOR_NAMES[p]).join(", ");
  const problems: string[] = [];
  const infra = uncoveredProcessors(on, covered, INFRASTRUCTURE_PROCESSORS);
  if (infra.length > 0) {
    problems.push(`Every client needs a signed BAA with ${names(infra)}; there isn't one yet.`);
  }
  for (const id of offeredConnectorIds) {
    const missing = uncoveredProcessors(on, covered, processorsForOffer(id));
    if (missing.length > 0) {
      problems.push(
        `The ${id} connector is offered and sends data to ${names(missing)}, with no signed BAA. Withdraw it first.`,
      );
    }
  }
  return problems;
}
