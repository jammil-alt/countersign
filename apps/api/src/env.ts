// The Worker's environment: the bindings and vars wrangler.jsonc declares (the generated `Env`),
// plus the secrets, which never appear in wrangler.jsonc and so are not in the generated type.

import type { BrowserService } from "@countersign/connectors";
import type { CodesMailbox, CodesService } from "@countersign/core";
import type { EnvLinkService } from "./env-link/types";

export interface Secrets {
  /**
   * The production link's shared key (docs/environment-link-plan.md), the same on staging and
   * production. Unset on either side, the link is off: production's `EnvLink` refuses every call
   * and staging's link routes answer 503 `link_off`.
   */
  ENV_LINK_KEY?: string;
  WORKOS_API_KEY?: string;
  WORKOS_COOKIE_PASSWORD?: string;
  ANTHROPIC_API_KEY?: string;
  /** Loaded by deploy.yml; OpenAI models (`openai:` ids) in packages/llm. */
  OPENAI_API_KEY?: string;
  /** Loaded by deploy.yml; xAI models (`xai:` ids, Grok) in packages/llm. Unset: those models are off. */
  XAI_API_KEY?: string;
  /** Loaded by deploy.yml; Google's Gemini models (`google:` ids) in packages/llm. Unset: off. */
  GEMINI_API_KEY?: string;
  /** 32 bytes, base64: connection credentials at rest (ARCHITECTURE §17). */
  ENCRYPTION_KEY?: string;
  ENCRYPTION_KEY_PREVIOUS?: string;
  /** At least 32 bytes: signs the OAuth `state` of a client's sign-in to a tool. */
  OAUTH_STATE_SECRET?: string;
  /** Zoho API console: a Server-based application with multi-DC on (ARCHITECTURE §6.7). */
  ZOHO_CLIENT_ID?: string;
  ZOHO_CLIENT_SECRET?: string;
  /** The Intuit app "Mezonas" (QuickBooks Online, ARCHITECTURE §6.2): OAuth client and secret. */
  QBO_CLIENT_ID?: string;
  QBO_CLIENT_SECRET?: string;
  /** The Intuit app's webhook verifier token: signs `intuit-signature` (HMAC-SHA256). */
  QBO_WEBHOOK_VERIFIER?: string;
  /** Mezonas' own Twilio account: it makes each client's subaccount (docs/plan.md §1.22). */
  TWILIO_ACCOUNT_SID?: string;
  /**
   * §1.100: an API key (`SK…`) of the Twilio subaccount that holds the Verify service, and its
   * secret. Unset: Verify is reached with the main account's keys above.
   */
  TWILIO_VERIFY_API_KEY_SID?: string;
  TWILIO_VERIFY_API_KEY_SECRET?: string;
  TWILIO_AUTH_TOKEN?: string;
  /** Mezonas' own ElevenLabs account: the voice agents on calls (docs/plan.md §1.23). */
  ELEVENLABS_API_KEY?: string;
  /** Signs ElevenLabs' post-call webhook; also keys each call's tool token. */
  ELEVENLABS_WEBHOOK_SECRET?: string;
  /**
   * §1.116: phone notifications through Expo's push service: `on`, else off (the default). And
   * the Expo access token, needed once the Expo project turns on enhanced push security. Neither
   * is copied by deploy.yml yet: set them by hand (docs/operations.md, "The phone app").
   */
  MOBILE_PUSH?: string;
  /**
   * §1.116: the phone app's sign-in routes (`/api/mobile/sign-in`, `/handoff`, `/session`): `on`,
   * else they answer 404 (the default) until an app is in the stores. Set by hand, as MOBILE_PUSH.
   */
  MOBILE_SIGNIN?: string;
  EXPO_ACCESS_TOKEN?: string;
  /** Mezonas' own Resend account: makes each client's sending domain and key (docs/plan.md §1.25). */
  RESEND_API_KEY?: string;
  /** Our own sending domain, used until a client's domain is verified (e.g. mail.mezonas.com). */
  RESEND_FALLBACK_DOMAIN?: string;
  /** Resend's id for that domain, so fallback keys can send only from it. */
  RESEND_FALLBACK_DOMAIN_ID?: string;
  /**
   * §1.220: the signing secret (`whsec_…`) of Resend's webhook endpoint, /api/hooks/resend: an
   * onboarding email delivered or bounced. Without it the endpoint answers 503.
   */
  RESEND_WEBHOOK_SECRET?: string;
  /** Google Cloud's OAuth client "Mezonas web": Gmail, send only (ARCHITECTURE §6.4). */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  // v0.12 W3-B: Google Drive signs in with GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET above.
  // v0.14 W4-D: Google Sheets signs in with them too. Its portal page opens Google's Picker, which
  // needs these two public values (Google restricts the key to our origins); unset, no picking.
  /** A browser API key of the Google project, restricted to our origins and the Picker API. */
  GOOGLE_PICKER_API_KEY?: string;
  /** The Google project's number (the Picker's app id), so picked sheets are granted to our client. */
  GOOGLE_PROJECT_NUMBER?: string;
  /** The Entra app registration "Mezonas": Outlook, send only (ARCHITECTURE §6.11). */
  OUTLOOK_CLIENT_ID?: string;
  OUTLOOK_CLIENT_SECRET?: string;
  // §1.114: each Microsoft connector has its own Entra app (Microsoft keeps consent per app, so a
  // shared one would put every connector's scopes in each grant).
  /** The Entra app for OneDrive: `Files.ReadWrite.AppFolder` only. Name it "Mezonas" (the folder's name). */
  ONEDRIVE_CLIENT_ID?: string;
  ONEDRIVE_CLIENT_SECRET?: string;
  /** The Entra app for Excel: `Files.ReadWrite`, our code keeping to the workbooks the client picks. */
  EXCEL_CLIENT_ID?: string;
  EXCEL_CLIENT_SECRET?: string;
  /** The Entra app for Outlook Calendar: `Calendars.ReadWrite`, our tools keeping to one calendar. */
  OUTLOOK_CALENDAR_CLIENT_ID?: string;
  OUTLOOK_CALENDAR_CLIENT_SECRET?: string;
  // §1.114: Google Calendar signs in with GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET above.
  /** The Teams bot (an Azure Bot, single tenant): its Entra app's id, secret and Mezonas' tenant. */
  TEAMS_BOT_APP_ID?: string;
  TEAMS_BOT_APP_SECRET?: string;
  TEAMS_BOT_TENANT_ID?: string;
  // v0.14 W4-E: the Google Chat app (docs/plan.md §1.60).
  /** The Chat app's service account key JSON, as one secret (`chat.bot`); never logged. */
  GOOGLE_CHAT_SERVICE_ACCOUNT?: string;
  /** The Google Cloud project number: the audience of Chat's tokens to the app. */
  GOOGLE_CHAT_PROJECT_NUMBER?: string;
  // v0.14 W4-C
  /** Our Slack app "Mezonas": posts to the channels a client picks (ARCHITECTURE §6.11). */
  SLACK_CLIENT_ID?: string;
  SLACK_CLIENT_SECRET?: string;
  // v0.14 W4-A: WhatsApp through Meta (docs/plan.md §1.57): Mezonas' Meta app, a Tech Provider.
  /** The Meta app's id (public; the portal's Embedded Signup page opens Meta's SDK with it). */
  META_APP_ID?: string;
  /** The Meta app's secret: exchanges Embedded Signup's code and signs webhooks. Never logged. */
  META_APP_SECRET?: string;
  /** Our own string, typed into Meta's webhook settings: the GET handshake must echo it back. */
  META_WEBHOOK_VERIFY_TOKEN?: string;
  /** The Embedded Signup configuration's id (Facebook Login for Business). */
  META_CONFIG_ID?: string;
  /** Podio API key (ARCHITECTURE §6.8). */
  PODIO_CLIENT_ID?: string;
  PODIO_CLIENT_SECRET?: string;
  // v0.12 W3-B: Ramp and HubSpot (ARCHITECTURE §6.11, docs/plan.md §1.52).
  /** Ramp developer app "Mezonas": OAuth client id and secret. */
  RAMP_CLIENT_ID?: string;
  RAMP_CLIENT_SECRET?: string;
  /** HubSpot public app "Mezonas": OAuth client id and secret. */
  HUBSPOT_CLIENT_ID?: string;
  HUBSPOT_CLIENT_SECRET?: string;
  // v0.12 bankfeed: bank and card feeds through Plaid (ARCHITECTURE §6.11, docs/plan.md §1.52).
  /** Mezonas' Plaid client id (the same in every Plaid environment). */
  PLAID_CLIENT_ID?: string;
  /** The secret of the Plaid environment PLAID_ENV names (sandbox and production differ). */
  PLAID_SECRET?: string;
  // §1.87: BILL (Bill.com). The client's own login is in the vault, never here.
  /** Mezonas' BILL developer key for the environment BILL_ENV names; unset: BILL refuses. */
  BILL_DEV_KEY?: string;
  /** Mezonas' own Stripe account (billing, docs/plan.md §1.24); unset: billing is off. */
  STRIPE_SECRET_KEY?: string;
  /** The Stripe webhook endpoint's signing secret (`whsec_…`) for /api/billing/stripe/webhook. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** R2's S3 API, for presigned links to documents (ARCHITECTURE §17). Optional: see storage.ts. */
  STORAGE_ENDPOINT?: string;
  STORAGE_BUCKET?: string;
  STORAGE_ACCESS_KEY?: string;
  STORAGE_SECRET_KEY?: string;
  // M46 (docs/plan.md §1.76): IndexNow's key for the sites guides are published on. Unset: no
  // search engine is pinged (docs/marketing-plan.md §11.5). The site must serve `/<key>.txt`.
  INDEXNOW_KEY?: string;
}

/** Vars are read as plain strings: deployments set values the generated literals don't know. */
export interface Vars {
  ENVIRONMENT?: string;
  /**
   * §1.100: Twilio Verify's service (`VA…`) for sign-in codes, a var per environment in
   * wrangler.jsonc; empty: the second step is off.
   */
  TWILIO_VERIFY_SERVICE_SID?: string;
  /**
   * §1.100: `on` once a WhatsApp sender is attached to that Verify service; until then WhatsApp
   * is not offered at setup.
   */
  TWILIO_VERIFY_WHATSAPP?: string;
  AUTH_PROVIDER?: string;
  WORKOS_CLIENT_ID?: string;
  /**
   * This environment's AuthKit domain (`https://<name>.authkit.app`): the authorization server of
   * the back office's MCP server at `<APP_ORIGIN>/mcp` (docs/plan.md §1.34). Empty: /mcp is off.
   */
  WORKOS_AUTHKIT_DOMAIN?: string;
  /** What an MCP access token's `aud` must contain; unset, `<APP_ORIGIN>/mcp`. */
  MCP_AUDIENCE?: string;
  APP_ORIGIN?: string;
  LLM_MODE?: string;
  /**
   * The Builder's two rounds for a draft or a revision (owner, 2026-11-24): a shortlist from the
   * catalog in short, then the draft with the shortlist in full. On unless "off".
   */
  BUILDER_SHORTLIST?: string;
  /** e.g. `in.mezonas.com`: Cloudflare Email Routing sends it to `email()`. Unset: forwarding is off. */
  EMAIL_FORWARDING_DOMAIN?: string;
  /**
   * Owner, 2026-12-06: a domain this environment used before (staging's `in.staging.mezonas.com`).
   * Mail still routed here for it is read on that domain, so addresses already given out keep
   * working; everything new is built on EMAIL_FORWARDING_DOMAIN.
   */
  EMAIL_FORWARDING_DOMAIN_OLD?: string;
  /**
   * §1.124.4: the back office's own addresses on EMAIL_FORWARDING_DOMAIN, comma separated local
   * parts (default `support,hello`): `support@` for clients (issues), `hello@` for leads (deals).
   */
  // DECISION: two inbound addresses, support@ and hello@, configurable (owner, 2026-11-17).
  BACKOFFICE_INBOUND?: string;
  /**
   * e.g. `agents.mezonas.com`: the code service's mail domain (apps/mfa's AGENT_EMAIL_DOMAIN). Mail
   * to it reaching `email()` is handed to the code service (`CODES.receiveEmail`). Unset: none is.
   */
  AGENT_EMAIL_DOMAIN?: string;
  /** Owner, 2026-12-06: the code service's earlier mail domain, still handed on (as above). */
  AGENT_EMAIL_DOMAIN_OLD?: string;
  /** `sandbox` (default) or `production`: which QuickBooks the qbo connector talks to. */
  QBO_ENV?: string;
  /** v0.12 bankfeed: `sandbox` (default) or `production`: which Plaid the bank feed talks to. */
  PLAID_ENV?: string;
  /** §1.87: `sandbox` (default) or `production`: which BILL the billcom connector talks to. */
  BILL_ENV?: string;
  // P-8: US texting registration by API (docs/plan.md §1.70), set in wrangler.jsonc (production).
  /** The BU SID of Mezonas' approved ISV primary customer profile in Trust Hub. */
  TWILIO_PRIMARY_PROFILE_SID?: string;
  /** Mezonas' own address Trust Hub writes to about each client's profile and trust product. */
  TWILIO_A2P_EMAIL?: string;
  /**
   * Where Google sends the person back after Gmail's consent screen; it must match a redirect URI
   * registered on the OAuth client exactly. Unset: `<APP_ORIGIN>/api/connections/gmail/callback`.
   */
  GOOGLE_REDIRECT_URI?: string;
  /**
   * The vendors with a signed BAA (docs/plan.md §1.35), e.g. `cloudflare,neon,workos,anthropic`:
   * what a client in HIPAA mode may send data to. Unset: none, so no client can be in HIPAA mode.
   */
  BAA_PROCESSORS?: string;
  /**
   * Lockdown (docs/plan.md §1.243): the security officer's sign-in emails, comma-separated. Only
   * they unlock a client or everything. Set by hand with `wrangler secret put` (a dashboard
   * variable is erased by the next deploy). Unset: nobody can unlock in the app; anyone can lock.
   */
  SECURITY_OFFICER_EMAILS?: string;
  // §1.77 (docs/marketing-plan.md §11.5): `on` lets `web.search` and `web.fetch` call the model
  // vendor's search and fetch; anything else (or unset) keeps them off.
  MARKETING_RESEARCH?: string;
  /**
   * docs/environments-plan.md §2: `on` holds the line in production: the API refuses changes to an
   * agent's flow (steps, handoffs, workflows, triggers) and the Builder, builds, Loops and shared
   * skills are off; settings still change. Anything else (or unset): no change anywhere. Set by
   * hand or by the config PR that switches production on, never in wrangler.jsonc by default.
   */
  AGENT_FLOW_LOCK?: string;
  /**
   * docs/test-data-plan.md: `on` turns on test data (seed sets and simulated connections) in
   * sandbox clients. Set in wrangler.jsonc for development and staging only; refused in production
   * whatever it says.
   */
  TEST_DATA?: string;
  // §1.77: our LinkedIn app (Community Management API); unset: LinkedIn is "not available yet".
  LINKEDIN_CLIENT_ID?: string;
  LINKEDIN_CLIENT_SECRET?: string;
  /** Error tracking (src/observability/sentry.ts); set by deploy.yml with `--var`. Not a secret. */
  SENTRY_DSN?: string;
  /** The deployed commit, Sentry's release; set by deploy.yml with `--var`. */
  DEPLOYED_SHA?: string;
}

/**
 * Bindings not (yet) in wrangler.jsonc everywhere. `CODES` is the code service (apps/mfa,
 * Worker `mezonas-codes`), reached only by this service binding; unset, it is off. `BROWSER` is
 * the browser service (apps/browser, Worker `mezonas-browser`, entrypoint `Browsers`), which runs
 * Browser Run for website logins and browser tool calls (docs/plan.md §1.26), reached only by this
 * service binding; unset, they are not available.
 */
export interface OptionalBindings {
  CODES?: CodesService & Partial<CodesMailbox>;
  /** QboSyncWorkflow: one instance per QuickBooks sync (cron, webhook, "sync now"). */
  QBO_SYNC?: Workflow;
  /** ExportWorkflow: one instance per client data export (docs/plan.md §1.36). */
  EXPORT_WORKFLOW?: Workflow;
  // v0.12 W2-C
  /** TestSuiteWorkflow: one instance per test suite run (docs/plan.md §1.46). */
  TEST_SUITE_WORKFLOW?: Workflow;
  /** A build's draft written in the background (./build/draft-job.ts). */
  BUILD_DRAFT_WORKFLOW?: Workflow;
  // v0.14 capture
  /** CaptureWorkflow: one instance per WhatsApp message whose attachments are fetched (§1.55). */
  CAPTURE_WORKFLOW?: Workflow;
  /**
   * Cloudflare Images (owner, 2026-11-30): converts a texted HEIC photo to a JPEG a model can
   * read (`./images.ts`). Absent until it is bound in wrangler.jsonc; such a photo is refused.
   */
  IMAGES?: ImagesBinding;
  BROWSER?: BrowserService;
  /**
   * Staging only: production's API Worker (`mezonas`, entrypoint `EnvLink`), the production link
   * (docs/environment-link-plan.md, ./env-link). Unset (local, production, or staging before
   * it is bound), the link is off.
   */
  PRODUCTION?: EnvLinkService;
  /** Cloudflare's rate limiting: MCP calls per operator (src/mcp/limits.ts); unset, per isolate. */
  MCP_RATE_LIMIT?: RateLimiterBinding;
  /**
   * Cloudflare's rate limiting: requests per target on the public inbound route, for the
   * Marketing pack beacons per measured site (src/routes/pack-inbound.ts, docs/plan.md §1.198);
   * unset, per isolate.
   */
  INBOUND_TARGET_RATE_LIMIT?: RateLimiterBinding;
  // M46 (docs/plan.md §1.76): the bucket published guides go to, which the site Worker reads
  // (docs/marketing-plan.md §11.4). Not in wrangler.jsonc until the owner sets it; unset, the
  // `website` connector refuses every write ("publishing isn't set up"), so nothing public changes.
  SITE_CONTENT?: R2Bucket;
}

/** Cloudflare's Rate Limiting binding, as much of it as is used. */
export interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type Bindings = Omit<Env, keyof Vars | keyof OptionalBindings> &
  Vars &
  Secrets &
  OptionalBindings;
