// The agent's "Get it live" list (docs/agent-setup-plan.md §3, §4.2, AS1): the facts gathered here,
// in the caller's transaction and scoped to the agent's own client (invariant 1), and turned into
// items by core's `buildAgentSetupList`. What it reads is what exists already: the publish check
// (`validateForPublish`, as the agent page's `latestErrors`), the activation check by kind
// (`activationIssues`), the setup checklist and its progress, the connections and what the agent
// still needs on them (`gapsOf`), the test runs of the version, the template's newer version
// (`updateInfo`), the triggers' people filters and channels, the seats and the scope's signature.
// Read only: it changes nothing. AS5: the client's side reads the same facts (`agentSetupFacts` with
// `client`), without ours, in the portal's transaction.

import {
  type AgentRow,
  type AgentVersionRow,
  activationIssues,
  automationContext,
  existingBundle,
  getAgent,
  getVersion,
  grantsOfClient,
  latestVersion,
  parseVersionBundle,
  requiredConnectors,
  skillContext,
  stepSkillRef,
  updateInfo,
  validateForPublish,
} from "@countersign/agents";
import { readTwilioConfig, TWILIO_CONNECTOR_ID } from "@countersign/connectors";
import {
  type AgentBundle,
  type AgentSetupFacts,
  type AgentSetupList,
  allTriggers,
  buildAgentSetupList,
  type CheckProblem,
  connectionLabel,
  DEFAULT_OWNER_AREA,
  documentEventsOf,
  type GrantLimits,
  INBOUND_MESSAGE_EVENT,
  type InboundFact,
  OwnerArea,
  type PeopleFilter,
  placeLabel,
  processArea,
  readAgentGuide,
  readStageState,
  readTenantGuide,
  SETUP_TRIES_MAX,
  type SendersFact,
  type SentFact,
  seatKindOf,
  seatLabelOf,
  setupChoiceMarks,
  setupView,
  stepPlaces,
  type ToolFact,
  withoutIds,
} from "@countersign/core";
import {
  agentVersion,
  appUser,
  connection,
  contact,
  event,
  membership,
  run,
  type Tx,
  tenant,
} from "@countersign/db";
import { and, desc, eq, gte, inArray, lt, ne, or, type SQL, sql } from "drizzle-orm";
import { bundleNeeds, connectorName, gapsOf, gapWords } from "../connector-access/service";
import type { HandlerCtx } from "../http";
import { PERSONAL_CONNECTORS } from "../routes/portal";
import { agentAddresses } from "../triggers/list";
import { checklistOf, setupFacts } from "./checklist";

type Ctx = Pick<HandlerCtx<never>, "tx" | "services">;

const AREA_NAMES: Readonly<Record<OwnerArea, string>> = {
  purchasing: "Purchasing",
  sales: "Sales",
  receivables: "Receivables",
  bookkeeping: "Bookkeeping",
  marketing: "Marketing",
  general: "General",
};

const RELATIONSHIP_WORDS: Readonly<Record<string, string>> = {
  employee: "employees",
  contractor: "contractors",
  customer: "customers",
  vendor: "vendors",
  partner: "partners",
  other: "other contacts",
};

/** The gaps a connector can still have once it is connected and linked. */
const ACCESS_GAPS: ReadonlySet<string> = new Set([
  "off_on_connection",
  "scope_excludes",
  "off_in_grant",
]);

/** The version the list reads: the latest (the draft that goes live next), else the live one. */
// DECISION: the latest version, draft or live, as Turn on publishes it: the list is about getting
// that version live, so a live agent with a newer draft shows the draft's items.
export async function listedVersion(tx: Tx, row: AgentRow): Promise<AgentVersionRow | null> {
  const latest = await latestVersion(tx, row.id);
  if (latest) return latest;
  return row.liveVersionId ? getVersion(tx, row.liveVersionId) : null;
}

/** Names of the client's people by user id and contact id. */
async function peopleNames(
  tx: Tx,
  tenantId: string,
  userIds: readonly string[],
  contactIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (userIds.length > 0) {
    const users = await tx
      .select({ id: appUser.id, name: appUser.name, email: appUser.email })
      .from(membership)
      .innerJoin(appUser, eq(appUser.id, membership.userId))
      .where(and(eq(membership.tenantId, tenantId), inArray(membership.userId, [...userIds])));
    for (const u of users) out.set(u.id, u.name ?? u.email);
  }
  if (contactIds.length > 0) {
    const contacts = await tx
      .select({ id: contact.id, name: contact.name })
      .from(contact)
      .where(and(eq(contact.tenantId, tenantId), inArray(contact.id, [...contactIds])));
    for (const c of contacts) out.set(c.id, c.name);
  }
  return out;
}

/** "employees", "people tagged cardholder", "2 named people", "client admins". */
function senderWords(from: PeopleFilter): string[] {
  const out: string[] = [];
  for (const r of from.relationships ?? []) out.push(RELATIONSHIP_WORDS[r] ?? r);
  for (const t of from.tags ?? []) out.push(`people tagged ${t}`);
  const ids = from.contactIds?.length ?? 0;
  if (ids > 0) out.push(ids === 1 ? "1 named person" : `${ids} named people`);
  for (const r of from.clientRoles ?? []) {
    out.push(r === "client_admin" ? "their admins" : "their team");
  }
  return out;
}

/** How many of the client's people the filter matches, and the first few contacts' names. */
async function sendersMatching(
  tx: Tx,
  tenantId: string,
  from: PeopleFilter,
): Promise<{ n: number; people: string[] }> {
  const terms: SQL[] = [];
  if (from.contactIds?.length) terms.push(inArray(contact.id, from.contactIds));
  if (from.relationships?.length) terms.push(inArray(contact.relationship, from.relationships));
  const tags = (from.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (tags.length > 0) {
    terms.push(
      sql`exists (select 1 from jsonb_array_elements_text(${contact.roles}) as r(tag) where lower(trim(r.tag)) in (${sql.join(
        tags.map((t) => sql`${t}`),
        sql`, `,
      )}))`,
    );
  }
  let n = 0;
  const people: string[] = [];
  if (terms.length > 0) {
    const where = and(eq(contact.tenantId, tenantId), or(...terms));
    const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(contact).where(where);
    n += row?.n ?? 0;
    if (n > 0) {
      const named = await tx
        .select({ name: contact.name })
        .from(contact)
        .where(where)
        .orderBy(contact.name)
        .limit(SENDER_NAMES);
      people.push(...named.map((c) => c.name));
    }
  }
  if (from.clientRoles?.length) {
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(membership)
      .where(and(eq(membership.tenantId, tenantId), inArray(membership.role, from.clientRoles)));
    n += row?.n ?? 0;
  }
  return { n, people };
}

/** How many names "Who sends it work?" shows. */
const SENDER_NAMES = 8;

/**
 * AS5: what the client marks someone with so the filter takes them: its first tag (which keeps
 * the person's relationship), else its first relationship; null when it names neither.
 */
// DECISION: a tag first: adding one changes nothing else about the person, where setting a
// relationship replaces theirs.
export function senderMarks(from: PeopleFilter): { tag: string } | { relationship: string } | null {
  const tag = from.tags?.map((t) => t.trim()).find(Boolean);
  if (tag) return { tag };
  const relationship = from.relationships?.[0];
  return relationship ? { relationship } : null;
}

/** The tools the version needs, and where each stands at the client. */
async function toolFacts(
  ctx: Ctx,
  row: AgentRow,
  bundle: AgentBundle,
  tenantSettings: unknown,
): Promise<ToolFact[]> {
  const { tx, services } = ctx;
  const { platform } = services;
  const tenantId = row.tenantId as string;
  const { skills } = await skillContext(tx, { tenantId, bundle, catalog: platform.catalog });
  const used = await automationContext(tx, { tenantId, bundle, catalog: platform.catalog });
  const needed = requiredConnectors(bundle, skills, platform.tools, used.automations, row.bindings);
  if (needed.length === 0) return [];
  const connections = await tx
    .select()
    .from(connection)
    .where(eq(connection.tenantId, tenantId))
    .orderBy(connection.createdAt);
  const usable = (c: (typeof connections)[number]) =>
    c.status === "connected" ||
    (c.status === "pending" &&
      platform.tools.connectors.get(c.connector)?.manifest.auth === "none");
  const grants: Record<string, GrantLimits | null> = {};
  for (const g of await grantsOfClient(tx, tenantId)) {
    if (g.agentId === row.id) grants[g.connectionId] = g.limits;
  }
  const needs = await bundleNeeds(tx, tenantId, bundle, platform);
  const gaps = gapsOf(needs, { connections, platform, bindings: row.bindings, grants });
  const checklist = checklistOf(bundle);
  const guide = readTenantGuide(tenantSettings);
  const askers = await peopleNames(
    tx,
    tenantId,
    Object.values(guide.tools ?? {}).flatMap((t) => (t.askedOf ? [t.askedOf.userId] : [])),
    [],
  );
  const name = row.serviceName ?? row.name;
  return needed.map((c) => {
    const linkedRow = connections.find((x) => x.id === row.bindings[c] && x.connector === c);
    const account = linkedRow
      ? connectionLabel(linkedRow.config, linkedRow.externalAccountId)
      : null;
    const stored = guide.tools?.[c];
    const item = checklist.find((i) => i.kind === "connect" && i.connector === c);
    return {
      connector: c,
      name: connectorName(platform, c),
      linked: linkedRow ? { account, usable: usable(linkedRow), status: linkedRow.status } : null,
      connected: connections.filter((x) => x.connector === c && usable(x)).length,
      any: connections.filter((x) => x.connector === c).length,
      gaps: gaps
        .filter((g) => g.connector === c && g.blocking && ACCESS_GAPS.has(g.kind))
        .map((g) => ({ fixBy: g.fixBy, words: gapWords(platform, g, name) })),
      checklist: item ? { id: item.id, label: item.label } : null,
      account:
        account && linkedRow && usable(linkedRow)
          ? {
              name: account,
              // A yes counts for the account it was said about (SU3).
              confirmed:
                stored?.account && stored.account.name === account
                  ? { byName: stored.account.byName, at: stored.account.at }
                  : null,
            }
          : null,
      askedOf: stored?.askedOf
        ? { name: askers.get(stored.askedOf.userId) ?? "their team", at: stored.askedOf.at }
        : null,
      personal: PERSONAL_CONNECTORS.has(c),
    } satisfies ToolFact;
  });
}

/** The publish check of the listed version, each problem by its step's name, never an id. */
async function checkProblems(
  ctx: Ctx,
  row: AgentRow,
  v: AgentVersionRow,
  bundle: AgentBundle,
  extra: readonly string[],
): Promise<{ problems: CheckProblem[]; steps: number }> {
  const { tx, services } = ctx;
  const errors = await validateForPublish(tx, row, v.bundle, services.platform.ctx, {
    // As the agent page's draft check and a test run read it: a draft against what existed
    // before it, a published version as it stands.
    previous: v.status === "draft" ? await existingBundle(tx, v) : parseVersionBundle(v.bundle),
  });
  const places = stepPlaces(bundle);
  const many = new Set([...places.values()].map((p) => p.workflow)).size > 1;
  const names = new Map<string, string>();
  for (const [id, p] of places) {
    const label = p.name || "a step with no name";
    names.set(id, label);
    names.set(stepSkillRef(row.id, id), label);
  }
  const problems: CheckProblem[] = errors.map((e) => {
    const place = e.stepId ? places.get(e.stepId) : undefined;
    return {
      where: place ? placeLabel(place, many) : null,
      words: withoutIds(e.message, names),
      workflow: e.workflow ?? place?.workflow ?? null,
      code: e.code,
    };
  });
  for (const words of extra) {
    problems.push({
      where: null,
      words: withoutIds(words, names),
      workflow: null,
      code: "missing",
    });
  }
  const steps = [...places.values()].filter((p) => p.what === "step").length;
  return { problems, steps };
}

/** The test runs of this exact version at the client: ours, or the client's own try. */
// DECISION (docs/agent-setup-plan.md §11, default 1; AS4): a client's own passing try counts. A
// try (`setup/try.ts`) is a test run of the agent's latest version at its own client, so it is
// read as ours is. Both are read as activation reads them (`activationIssues`): a succeeded test
// run of this agent and this version's own id. Publishing keeps a version's id, so a draft tested
// here is tested once it is live, and the item, Turn on and Activate agree on the same runs.
async function testFacts(
  tx: Tx,
  row: AgentRow,
  v: AgentVersionRow,
): Promise<AgentSetupFacts["test"]> {
  const tenantId = row.tenantId as string;
  const runs = await tx
    .select({ id: run.id, status: run.status, createdAt: run.createdAt })
    .from(run)
    .where(
      and(
        eq(run.tenantId, tenantId),
        eq(run.agentId, row.id),
        eq(run.mode, "test"),
        eq(run.agentVersionId, v.id),
      ),
    )
    .orderBy(desc(run.createdAt), desc(run.id))
    .limit(50);
  const passed = runs.find((r) => r.status === "succeeded");
  const last = runs[0];
  const going = last && ["queued", "running", "waiting"].includes(last.status) ? last : undefined;
  let earlier = false;
  if (!passed) {
    // "Changed since its test": an earlier version of it passed; this one came after.
    const [old] = await tx
      .select({ id: run.id })
      .from(run)
      .innerJoin(agentVersion, eq(agentVersion.id, run.agentVersionId))
      .where(
        and(
          eq(run.tenantId, tenantId),
          eq(run.agentId, row.id),
          eq(run.mode, "test"),
          eq(run.status, "succeeded"),
          ne(run.agentVersionId, v.id),
          lt(agentVersion.version, v.version),
        ),
      )
      .limit(1);
    earlier = old !== undefined;
  }
  return {
    version: v.version,
    passed: passed ? { runId: passed.id, at: passed.createdAt.toISOString() } : null,
    going: going ? { runId: going.id } : null,
    failed: last?.status === "failed" ? { runId: last.id } : null,
    earlier,
  };
}

/** Where work comes in, per channel its message triggers listen on. */
async function inboundFacts(
  ctx: Ctx,
  row: AgentRow,
  channels: ReadonlySet<string>,
): Promise<InboundFact[]> {
  const { tx, services } = ctx;
  const tenantId = row.tenantId as string;
  const out: InboundFact[] = [];
  if (channels.has("email")) {
    const domain = services.env.EMAIL_FORWARDING_DOMAIN?.trim();
    const address = domain
      ? ((await agentAddresses(tx, tenantId, domain)).get(row.id) ?? null)
      : null;
    // DECISION: an agent's address is made from its command name, which it has once it is active;
    // before the trial it reads "made when the trial starts", which holds nothing.
    out.push({ channel: "email", address, ready: address ? "yes" : domain ? "at_start" : "no" });
  }
  const phones = ["sms", "whatsapp"].filter((c) => channels.has(c)) as ("sms" | "whatsapp")[];
  if (phones.length > 0) {
    const rows = await tx
      .select({
        connector: connection.connector,
        status: connection.status,
        config: connection.config,
      })
      .from(connection)
      .where(eq(connection.tenantId, tenantId));
    // DECISION: a number of the client's Twilio account that is this agent's, else one that is the
    // account's (texts to it reach the account's agents), is where its texts come in.
    const numbers = rows
      .filter((r) => r.connector === TWILIO_CONNECTOR_ID && r.status === "connected")
      .flatMap((r) => readTwilioConfig(r.config)?.numbers ?? []);
    const number =
      numbers.find((n) => n.agentId === row.id) ?? numbers.find((n) => !n.agentId) ?? null;
    for (const channel of phones) {
      const meta =
        channel === "whatsapp" &&
        rows.some((r) => r.connector.startsWith("whatsapp") && r.status === "connected");
      out.push({
        channel,
        address: number?.phoneNumber ?? null,
        ready: number || meta ? "yes" : "no",
      });
    }
  }
  for (const i of out) {
    if (i.ready === "yes") i.received = await firstReceived(tx, row, i.channel);
  }
  return out;
}

/**
 * AS5: the first message to the agent on a channel from one of the client's people since the item
 * was asked: an `inbound.message` the agent took from a known contact (a message from anyone else
 * is never stored, ./triggers/inbound-email.ts).
 */
// DECISION: the item counts as asked from when the agent was put in the client (its row's
// creation): the list asks for the test message from then on, and nothing else records a time.
async function firstReceived(
  tx: Tx,
  row: AgentRow,
  channel: InboundFact["channel"],
): Promise<NonNullable<InboundFact["received"]> | null> {
  const tenantId = row.tenantId as string;
  const [hit] = await tx
    .select({ at: event.createdAt, contactId: sql<string | null>`${event.payload}->>'contactId'` })
    .from(event)
    .where(
      and(
        eq(event.tenantId, tenantId),
        eq(event.type, INBOUND_MESSAGE_EVENT),
        gte(event.createdAt, row.createdAt),
        sql`${event.payload}->>'agentId' = ${row.id}`,
        sql`${event.payload}->>'channel' = ${channel}`,
        sql`${event.payload}->>'contactId' is not null`,
      ),
    )
    .orderBy(event.createdAt)
    .limit(1);
  if (!hit) return null;
  const names = hit.contactId ? await peopleNames(tx, tenantId, [], [hit.contactId]) : new Map();
  return {
    at: hit.at.toISOString(),
    fromName: (hit.contactId && names.get(hit.contactId)) || null,
  };
}

/** The whole list for one client agent. */
export async function agentSetupList(ctx: Ctx, row: AgentRow): Promise<AgentSetupList> {
  const { facts, head } = await agentSetupFacts(ctx, row);
  return buildAgentSetupList(facts, head);
}

/**
 * The facts the list is made from. `client`: only what the client's side reads (AS5), in the
 * portal's transaction: ours (the template, the publish and activation checks, the test runs and
 * the area) is left at a value that shows nothing, and never read there.
 */
export async function agentSetupFacts(
  ctx: Ctx,
  row: AgentRow,
  opts: { client?: boolean } = {},
): Promise<{
  facts: AgentSetupFacts;
  head: Pick<AgentSetupList, "agentId" | "stage" | "version">;
}> {
  const ours = !opts.client;
  const { tx, services } = ctx;
  const { platform } = services;
  const tenantId = row.tenantId as string;
  const [client] = await tx
    .select({ name: tenant.name, settings: tenant.settings })
    .from(tenant)
    .where(eq(tenant.id, tenantId));
  const clientName = client?.name ?? "the client";
  const agentName = row.serviceName ?? row.name;
  const v = await listedVersion(tx, row);
  const head = {
    agentId: row.id,
    stage: (row.stage ?? null) as AgentSetupList["stage"],
    version: v ? { id: v.id, number: v.version, status: v.status } : null,
  };
  const bundle = v ? (v.bundle as AgentBundle) : null;

  // The template, its version this copy came from, and the newer one, if any.
  // (A template isn't the client's: the portal's transaction can't read it, and doesn't try.)
  let template: AgentRow | null = null;
  if (row.templateId && ours) template = await getAgent(tx, row.templateId).catch(() => null);
  const baseId = ours ? (v?.basedOnTemplateVersionId ?? null) : null;
  const base = baseId ? await getVersion(tx, baseId).catch(() => null) : null;
  let current: AgentSetupFacts["current"] = null;
  if (template) {
    // AS3 changes how "behind" is read (from the draft's base); it is read here, in one place.
    const info = await updateInfo(tx, { agentId: row.id });
    current = {
      template: template.name,
      linked: info.linked,
      behind: info.behind,
      templateVersion: info.templateLive?.version ?? null,
      releaseNote: info.releaseNote,
    };
  }

  // The activation check of the listed version, by kind: packs, and what the publish check
  // doesn't say (a skill or automation the client can't reach).
  const issues =
    v && ours
      ? await activationIssues(tx, {
          agentId: row.id,
          ctx: platform.ctx,
          versionId: v.id,
          requireTestRun: false,
        })
      : [];
  const packsOff = issues.flatMap((i) =>
    i.code === "pack_off" && i.pack
      ? [platform.packs.find((p) => p.manifest.id === i.pack)?.manifest.name ?? i.pack]
      : [],
  );
  const extra = issues
    .filter((i) => i.code === "skill_missing" || i.code === "automation_missing")
    .map((i) => i.message);

  // The area: set by us, else the template's, else its skills' packs; never General unseen.
  const packs =
    bundle && ours
      ? [
          ...new Set(
            Object.values(
              (await skillContext(tx, { tenantId, bundle, catalog: platform.catalog })).skills,
            ).flatMap((s) => s.requiresPacks),
          ),
        ]
      : [];
  const area = processArea({
    set: row.area,
    declared: bundle?.definition.area,
    requiresPacks: packs,
  });
  const how: AgentSetupFacts["area"]["how"] = OwnerArea.safeParse(row.area).success
    ? "set"
    : OwnerArea.safeParse(bundle?.definition.area).success
      ? "declared"
      : area !== DEFAULT_OWNER_AREA
        ? "packs"
        : "default";

  // Seats, with who sits in each.
  const roles = bundle?.people ?? [];
  const ids = roles.flatMap((r) => {
    const b = row.people[r.role];
    return [...(b?.userIds ?? []), ...(b?.backupUserIds ?? []), ...(b?.contactIds ?? [])];
  });
  const names = await peopleNames(tx, tenantId, ids, ids);
  const seats = roles.map((r) => {
    const b = row.people[r.role];
    const who = [...(b?.userIds ?? []), ...(b?.contactIds ?? [])].map(
      (id) => names.get(id) ?? "someone",
    );
    const backups = (b?.backupUserIds ?? []).map((id) => names.get(id) ?? "someone");
    return {
      role: r.role,
      label: seatLabelOf(r),
      required: r.required,
      kind: seatKindOf(r),
      description: r.description?.trim() || null,
      who: [...who, ...backups.map((n) => `backup ${n}`)],
    };
  });

  // Who sends work in, and where it comes in: the message triggers.
  const senders: SendersFact[] = [];
  const channels = new Set<string>();
  for (const w of bundle?.workflows ?? []) {
    if (!w.enabled) continue;
    for (const t of allTriggers(w.workflow)) {
      if (t.on.type !== "message") continue;
      for (const c of t.on.channels) channels.add(c);
      // A command or a question to Sloan comes from the client's own team: nobody to name.
      if (!t.on.channels.some((c) => c === "email" || c === "sms" || c === "whatsapp")) continue;
      const matching = await sendersMatching(tx, tenantId, t.on.from);
      senders.push({
        id: `${w.slug}.${t.id}`,
        workflow: w.slug,
        workflowName: w.name,
        who: senderWords(t.on.from),
        matches: matching.n,
        marks: senderMarks(t.on.from),
        people: matching.people,
      });
    }
  }

  const checklist = bundle ? checklistOf(bundle) : [];
  const setup =
    checklist.length > 0
      ? setupView(
          checklist,
          readStageState(row.stageState).setup,
          await setupFacts(tx, row, platform.ctx, v?.bundle),
        )
      : null;
  const guide = readAgentGuide(row.stageState);
  const signed = guide.scope;
  // AS7: the client's items sent to a colleague, kept with their progress.
  const sent: Record<string, SentFact> = {};
  for (const [id, p] of Object.entries(readStageState(row.stageState).setup ?? {})) {
    if (p.sent) {
      sent[id] = { userId: p.sent.to, name: p.sent.toName, at: p.sent.at, byName: p.sent.byName };
    }
  }
  // AS5: Try it on a real one, for an agent that starts from a document (See it work tries it on
  // one), or one tried already.
  const tried = [...(guide.tries ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  const triable = bundle !== null && documentEventsOf(bundle).length > 0;
  const tries: AgentSetupFacts["tries"] =
    triable || tried.length > 0
      ? {
          count: tried.length,
          max: SETUP_TRIES_MAX,
          last: tried[0]
            ? { title: tried[0].title, at: tried[0].at, byName: tried[0].byName }
            : null,
        }
      : undefined;
  // The scope is signed for the version the portal's SOP reads: the live one, else the latest.
  const scopeVersion = row.liveVersionId
    ? row.liveVersionId === v?.id
      ? v.version
      : (await getVersion(tx, row.liveVersionId)).version
    : (v?.version ?? 0);

  const facts: AgentSetupFacts = {
    clientName,
    agentName,
    firstWorkflow: bundle?.workflows[0]?.slug ?? null,
    copy: {
      template: template?.name ?? null,
      templateVersion: base?.version ?? null,
      at: row.createdAt.toISOString(),
      byName: null,
    },
    area: { area, how, name: AREA_NAMES[area] },
    tools: bundle ? await toolFacts(ctx, row, bundle, client?.settings) : [],
    packsOff,
    current,
    checks: !ours
      ? { problems: [], steps: 0 }
      : v && bundle
        ? await checkProblems(ctx, row, v, bundle, extra)
        : {
            problems: [
              { where: null, words: "It has no version yet.", workflow: null, code: "none" },
            ],
            steps: 0,
          },
    test:
      v && ours
        ? await testFacts(tx, row, v)
        : { version: null, passed: null, going: null, failed: null, earlier: false },
    seats,
    senders,
    inbound: await inboundFacts(ctx, row, channels),
    setup,
    scope: {
      version: scopeVersion,
      signed: signed ? { byName: signed.byName, at: signed.at, version: signed.version } : null,
    },
    ...(tries ? { tries } : {}),
    // AS6: the items last answered from a chat with Sloan.
    chosen: Object.fromEntries(
      Object.entries(setupChoiceMarks(row.stageState)).map(([id, m]) => [
        id,
        { byName: m.byName, at: m.at },
      ]),
    ),
    ...(Object.keys(sent).length > 0 ? { sent } : {}),
  };
  return { facts, head };
}
