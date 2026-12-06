// Plain names for the platform's internal ids wherever people would otherwise see them (UI
// cleanup, decision 3: raw names never show): event types, the tools a step changes, skills, roles
// and schedules. One source for the builder, the workflow views and the run pages. Back office
// words (English); the portal never shows these ids at all.
// DECISION: the labels live in the web app, not in the tool and event specs, so no connector
// manifest or event registration changes for them; an id with no label here reads as words built
// from it ("Update record"), never as the raw id.
import { readToolWords } from "@countersign/core";

/** The trigger kinds the palette and the trigger picker group events under. */
export type TriggerKind =
  | "document"
  | "schedule"
  | "record"
  | "person"
  | "message"
  | "webhook"
  | "other";

export const TRIGGER_KINDS: { kind: TriggerKind; label: string }[] = [
  { kind: "document", label: "A document arrives" },
  { kind: "schedule", label: "On a schedule" },
  { kind: "record", label: "A record changes" },
  { kind: "person", label: "A person asks" },
  { kind: "message", label: "A message arrives" },
  { kind: "webhook", label: "A webhook" },
  { kind: "other", label: "Something else happens" },
];

/** Each event type as a clause after "When …", and the kind it is grouped under. */
const EVENTS: Record<string, { label: string; kind: TriggerKind }> = {
  "document.received": { label: "a document arrives", kind: "document" },
  "document.extracted": { label: "a document has been read", kind: "document" },
  "document.extraction_failed": { label: "a document can't be read", kind: "document" },
  "transaction.created": { label: "a bill or purchase arrives", kind: "record" },
  "transaction.updated": { label: "a bill or purchase changes", kind: "record" },
  "receivable.created": { label: "a customer invoice arrives", kind: "record" },
  "receivable.updated": { label: "a customer invoice changes", kind: "record" },
  "receivable.paid": { label: "a customer invoice is paid", kind: "record" },
  "zoho_crm.record.changed": { label: "a Zoho CRM record changes", kind: "record" },
  "ramp.transaction.created": { label: "a Ramp card transaction arrives", kind: "record" },
  "card.charge.created": { label: "a card charge arrives", kind: "record" },
  "bank.transaction.created": { label: "a bank transaction arrives", kind: "record" },
  "external_action.done": { label: "a change to a tool is made", kind: "record" },
  "external_action.failed": { label: "a change to a tool fails", kind: "record" },
  "inbox.resolved": { label: "someone answers an approval or question", kind: "person" },
  "account.request_passed": { label: "Sloan passes on a client's request", kind: "person" },
  "thread.message_posted": { label: "someone posts in a thread", kind: "person" },
  "inbound.message": { label: "someone messages the agent", kind: "message" },
  "message.received": { label: "a text or WhatsApp message arrives", kind: "message" },
  "message.status": { label: "a sent message is delivered or fails", kind: "message" },
  "call.received": { label: "a call comes in", kind: "message" },
  "call.completed": { label: "a call ends", kind: "message" },
  "webhook.received": { label: "a webhook arrives", kind: "webhook" },
  "schedule.tick": { label: "a scheduled time comes round", kind: "schedule" },
  "run.succeeded": { label: "another agent's run finishes", kind: "other" },
  "run.failed": { label: "a run fails", kind: "other" },
  "alert.raised": { label: "an agent raises an alert", kind: "other" },
  "connection.needs_attention": { label: "a connection needs attention", kind: "other" },
  "health.checked": { label: "the daily health check finishes", kind: "other" },
};

/** "document.extracted" → "a document has been read". */
export function eventLabel(type: string): string {
  const known = EVENTS[type]?.label;
  if (known) return known;
  // An event we have no words for yet: its last parts as words, "record changed".
  return type.split(".").slice(-2).join(" ").replace(/[_-]+/g, " ");
}

/** "When a document has been read". */
export function whenEvent(type: string): string {
  return `When ${eventLabel(type)}`;
}

export function eventKind(type: string): TriggerKind {
  return EVENTS[type]?.kind ?? "other";
}

/** The tools that change a client's tool, by id: what the step does, without the connector. */
const TOOLS: Record<string, string> = {
  "qbo.bill.update_lines": "Itemize a bill",
  "qbo.purchase.update_lines": "Itemize a purchase",
  "qbo.bill.update_memo": "Set a bill's memo",
  "qbo.purchase.update_memo": "Set a purchase's memo",
  "qbo.item.update_purchase_cost": "Update an item's purchase cost",
  "qbo.attachable.upload": "Attach a document",
  "qbo.invoice.add_note": "Add a note to a customer invoice",
  "qbo.bill.create": "Create a bill",
  "qbo.vendorcredit.create": "Create a vendor credit",
  // P-2: QuickBooks ingredients (docs/plan.md §1.64).
  "qbo.vendor.create": "Add a vendor",
  "qbo.purchaseorder.create": "Create a purchase order",
  // Owner, 2026-11-29: the sales writes.
  "qbo.customer.create": "Add a customer",
  "qbo.item.create": "Add a product or service",
  "qbo.invoice.create": "Create an invoice",
  "qbo.payment.create": "Record a customer payment",
  "webhook.event.send": "Send to the client's webhook",
  "zoho_crm.record.create": "Create a record",
  "zoho_crm.record.update": "Update a record",
  "zoho_crm.note.create": "Add a note",
  "zoho_crm.task.create": "Create a task",
  "podio.item.create": "Create an item",
  "podio.item.update": "Update an item",
  "podio.comment.create": "Add a comment",
  "podio.task.create": "Create a task",
  "sms.send": "Send a text",
  "whatsapp.send": "Send a WhatsApp message",
  "call.place": "Place a call",
  "call.answer": "Answer calls",
  "gmail.send": "Send an email",
  "outlook.send": "Send an email",
  "resend.send": "Send an email",
  // Rows written before the rename (2026-11-25).
  "email.send": "Send an email",
  "drive.file.upload": "File a document in Drive",
  "sheets.rows.append": "Add rows to a sheet",
  "sheets.range.update": "Change cells in a sheet",
  "gchat.message.post": "Post a message",
  "slack.message.post": "Post a message",
  // §1.114
  "teams.message.post": "Post a message",
  "excel.rows.append": "Add rows to a workbook",
  "excel.range.update": "Change cells in a workbook",
  "excel.range.read": "Read cells in a workbook",
  "calendar.events.list": "Look at the calendar",
  "calendar.freebusy": "Check when people are free",
  "calendar.event.create": "Add a calendar event",
  "calendar.event.update": "Change a calendar event",
  "drive.file.list": "List filed documents",
  // §1.77
  "linkedin.post": "Post on LinkedIn",
  "hackernews.search": "Search Hacker News",
  "hackernews.thread": "Read a Hacker News thread",
  "web.search": "Search the web",
  "web.fetch": "Read a web page",
  "ramp.receipt.upload": "Upload a receipt",
  // §1.87
  "billcom.vendor.search": "Find vendors",
  "billcom.vendor.get": "Read a vendor",
  "billcom.vendor.create": "Add a vendor",
  "billcom.vendor.update": "Update a vendor",
  "billcom.bill.list": "Find bills",
  "billcom.bill.get": "Read a bill",
  "billcom.bill.create": "Create a bill",
  "billcom.bill.update": "Update a bill",
  "billcom.bill.archive": "Archive a bill",
  "billcom.bill.attach_document": "Attach a document to a bill",
  "billcom.payment.list": "Find payments",
  "billcom.payment.get": "Read a payment",
  "billcom.payment.create": "Pay a bill",
  "odoo.record.search": "Find records",
  "odoo.record.get": "Read a record",
  "odoo.record.create": "Create a record",
  "odoo.record.update": "Update a record",
  "odoo.order.confirm": "Confirm an order",
  "odoo.invoice.post": "Post an invoice or bill",
  "odoo.receipt.validate": "Validate a receipt",
  "odoo.note.create": "Log a note",
  "odoo.activity.create": "Schedule an activity",
  "apollo.people.search": "Find people in Apollo",
  "apollo.person.enrich": "Read a person from Apollo",
  "apollo.company.enrich": "Read a company from Apollo",
  "apollo.company.job_postings": "Read a company's job postings",
  "hubspot.record.create": "Create a record",
  "hubspot.record.update": "Update a record",
  "hubspot.note.create": "Add a note",
  "hubspot.task.create": "Create a task",
  "testkit.record.update": "Update a record",
  "testkit.record.query": "Find records",
  // §1.88: the vendor catalog's reads and Save to records steps. Register item is the matching
  // pipeline's step 5, as the owner names it.
  "materials.vendor_items.list": "Read a vendor's catalog",
  "materials.vendor_items.for_item": "Read a master item's vendors",
  "materials.vendor_items.register": "Register item",
  "materials.vendor_item.upsert": "Save a vendor item",
  "materials.vendor_items.import": "Import a vendor's price list",
  "materials.vendor_item.set_preferred": "Mark the preferred vendor",
  "materials.vendor_item.discontinue": "Discontinue a vendor item",
};

/** "qbo.bill.update_lines" → "Itemize a bill"; an unknown id → "Update lines bill". */
export function toolLabel(id: string): string {
  const known = TOOLS[id];
  if (known) return known;
  // S5.6: a read in words ("qbo.purchaseorder.query" → "Find purchase orders").
  const read = readToolWords(id);
  if (read) return read;
  const parts = id.split(".");
  const verb = parts.at(-1) ?? id;
  const thing = parts.slice(1, -1).join(" ");
  return words(`${verb}${thing ? ` ${thing}` : ""}`);
}

/** Who a person step or an approval goes to, as people say it. */
export const ROLE_LABEL: Record<string, string> = {
  client_admin: "client admin",
  client_user: "client user",
  operator: "operator",
  lead: "the client's lead",
};

/** A role id in words; a person's id (no name to hand) as "a person". */
export function roleLabel(value: string): string {
  return ROLE_LABEL[value] ?? "a person";
}

/** A cron schedule in words ("Weekdays at 7:00 AM"): core's, shared with the API. */
export { cronText } from "@countersign/core";

/** "update_lines bill" → "Update lines bill". */
function words(text: string): string {
  const out = text
    .replace(/[_.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Connector names people know, for ids without a manifest name at hand. */
const CONNECTOR_NAMES: Record<string, string> = {
  qbo: "QuickBooks",
  gmail: "Gmail",
  outlook: "Outlook",
  gsheets: "Google Sheets",
  drive: "Google Drive",
  gchat: "Google Chat",
  gsc: "Search Console",
  bing_webmaster: "Bing Webmaster Tools",
  slack: "Slack",
  // §1.114
  onedrive: "OneDrive",
  excel: "Excel",
  teams: "Microsoft Teams",
  outlook_calendar: "Outlook Calendar",
  gcal: "Google Calendar",
  // §1.77
  linkedin: "LinkedIn",
  hackernews: "Hacker News",
  zoho_crm: "Zoho CRM",
  podio: "Podio",
  hubspot: "HubSpot",
  apollo: "Apollo",
  ramp: "Ramp",
  billcom: "BILL",
  odoo: "Odoo",
  docs: "Documents",
  upload: "Upload",
  testkit: "Testkit",
};

const MODEL_PROVIDERS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  xai: "xAI",
  google: "Google",
};

/**
 * A model call's maker and model in words (S5.6): "Anthropic · Claude Haiku 4.5" for
 * `claude-haiku-4-5-20251001`, the date it was released left out; another id as given.
 */
export function modelCallLabel(provider: string, model: string): string {
  const who = MODEL_PROVIDERS[provider] ?? provider;
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(model);
  const name = claude
    ? `Claude ${claude[1]?.charAt(0).toUpperCase()}${claude[1]?.slice(1)} ${claude[2]}${claude[3] ? `.${claude[3]}` : ""}`
    : model.replace(/-\d{8}$/, "");
  return `${who} · ${name}`;
}

/** "qbo" → "QuickBooks"; an unknown connector id in words. */
export function connectorLabel(id: string): string {
  return CONNECTOR_NAMES[id] ?? words(id);
}

/** A run filter's connector chip names (S5.6: "changed in qbo"), by id. */
export function connectorChipNames(id: string | undefined): Map<string, string> {
  return new Map(id ? [[id, connectorLabel(id)]] : []);
}

/**
 * A tool or skill with its connector, where the step around it doesn't name one (run pages):
 * "qbo.bill.update_lines" → "QuickBooks · Itemize a bill", "docs.match-bill" → "Documents · Match bill".
 */
export function qualifiedToolLabel(id: string, connectorName?: string | null): string {
  const [head = id, ...rest] = id.split(".");
  const connector = connectorName ?? connectorLabel(head);
  return rest.length > 0 ? `${connector} · ${toolLabel(id)}` : connector;
}
