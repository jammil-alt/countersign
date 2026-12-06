// Back office: templates and client agents (ARCHITECTURE §9.3, §14): create, fork, copy, save
// drafts, publish, roll back, operate, activate, start runs and test runs, and validate workflows
// the way the builder does. Every handler runs inside withOperator(the clients served).

import {
  type AgentRow,
  activate,
  bundleActionAreas,
  copyClientAgent,
  createClientAgent,
  createTemplate,
  createVersion,
  discardDraft,
  existingBundle,
  fork,
  getAgent,
  getVersion,
  handoffAgents,
  latestVersion,
  listClientAgents,
  listTemplates,
  listVersionHeads,
  type OperationalPatch,
  parseVersionBundle,
  pause,
  publish,
  publishStepSkills,
  requiredPacks,
  restoreAgent,
  rollback,
  skillContext,
  snapshotSharedSkills,
  templateTestCopy,
  updateInfo,
  updateOperational,
  validateForPublish,
} from "@countersign/agents";
import {
  type AgentBundle,
  connectionAccountName,
  DEFAULT_OWNER_AREA,
  type MayReach,
  mayReachOf,
  OwnerArea,
  ownForEmail,
  processArea,
  routes,
  steps,
  TestPeople,
  TestPerson,
  type TestPersonPick,
  testPersonAddress,
} from "@countersign/core";
import { appUser, connection, contact, membership, tenant, tenantPack } from "@countersign/db";
import {
  EventPayloadError,
  type EventTypeRegistry,
  UnknownEventTypeError,
} from "@countersign/senses";
import {
  handTrigger,
  type RoutableAgent,
  type RunRequest,
  requestRun,
} from "@countersign/workflows";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { liveOnPublish } from "../build/live";
import { assertSameFlow, flowLockedAway, flowLockOn } from "../flow-lock";
import { type AppEnv, ensureClient, type HandlerCtx, HttpError, mount, notFound } from "../http";
import { markOperatorPause } from "../lifecycle/pause";
import { afterActivate } from "../lifecycle/stages";
import { ensureAreaOwner } from "../owners/store";
import { connectionsToBind, neededConnectors, usableConnection } from "../runs/bind-connections";
import { createRunRow } from "../runs/dispatch";
import type { RunParams } from "../runs/instances";
import { startAfterCommit } from "../runs/reconcile";
import { ensureSandboxRoom, markSandbox } from "../sandbox/sandbox";
import { agentSummary, versionDetail, versionSummary } from "./mappers";
import { switchOnPacks } from "./packs";

/** The agent, if it is visible to this request (templates, or a client agent of a served client). */
async function agentInScope(ctx: Pick<HandlerCtx<never>, "tx" | "tenantIds">, id: string) {
  const row = await getAgent(ctx.tx, id);
  if (row.tenantId !== null && !ctx.tenantIds.includes(row.tenantId)) throw notFound("agent");
  return row;
}

function routable(row: AgentRow, liveBundle: AgentBundle | null): RoutableAgent {
  return {
    id: row.id,
    tenantId: row.tenantId,
    kind: row.kind,
    status: row.status,
    runStatus: row.runStatus,
    liveVersionId: row.liveVersionId,
    liveBundle,
  };
}

/** The Sandbox client (settings.sandbox) this operator serves: where templates are test-run. */
async function sandboxClient(ctx: Pick<HandlerCtx<never>, "tx" | "tenantIds">): Promise<string> {
  const ids = [...ctx.tenantIds];
  const [row] = ids.length
    ? await ctx.tx
        .select({ id: tenant.id })
        .from(tenant)
        .where(and(inArray(tenant.id, ids), sql`(${tenant.settings}->>'sandbox')::boolean`))
        .orderBy(tenant.createdAt)
        .limit(1)
    : [];
  if (!row) {
    throw new HttpError(
      409,
      "no_sandbox",
      "a template is test-run in a Mezonas Lab client you serve",
    );
  }
  return row.id;
}

/**
 * Owner, 2026-11-27: the test person of a test run started with "Ask me": the operator starting it,
 * by their login email and the phone of the Sandbox's contact with that email, if any (the
 * Sandbox's `sandboxDelivery` overrides both where it is set, as each message goes). The Sandbox
 * only: a test run anywhere else never sends (422).
 */
// DECISION: refused only when a Contact step's channel has no address for the test person (a text
// with no phone known); a workflow that only emails needs no phone. A message that still finds none
// as it goes (the setting changed) fails, saying so.
async function testPeopleFor(
  ctx: Pick<HandlerCtx<never>, "tx" | "session">,
  tenantId: string,
  workflow: unknown,
): Promise<TestPeople> {
  const [t] = await ctx.tx
    .select({ settings: tenant.settings })
    .from(tenant)
    .where(eq(tenant.id, tenantId));
  if ((t?.settings as { sandbox?: unknown } | undefined)?.sandbox !== true) {
    throw new HttpError(
      422,
      "not_sandbox",
      "People in a test are asked only in Mezonas Lab: a test run in a client never sends anything",
    );
  }
  const parsed = TestPeople.shape.email.safeParse(ctx.session.user.email?.trim().toLowerCase());
  const email = parsed.success ? parsed.data : null;
  const [me] = email
    ? await ctx.tx
        .select({ phone: contact.phone })
        .from(contact)
        .where(and(eq(contact.tenantId, tenantId), eq(contact.email, email)))
        .limit(1)
    : [];
  const phone = TestPeople.shape.phone.safeParse(me?.phone ?? null);
  const people = { by: ctx.session.user.id, email, phone: phone.success ? phone.data : null };
  for (const channel of contactChannels(workflow)) {
    if (testPersonAddress(t?.settings, people, channel)) continue;
    throw new HttpError(
      422,
      "no_test_person",
      channel === "email"
        ? "We have no email address for you: set where test messages go on Mezonas Lab's Records page"
        : "We have no phone number to text you at: add yours to your contact in Mezonas Lab, or set where test messages go on its Records page",
    );
  }
  return people;
}

/**
 * Owner, 2026-12-04: a test run's test people as picked in Try it or through MCP, in any client:
 * people from the client's list (by id) and one-off testers (kept on this run only, never saved
 * to the client's people). Someone outside the client's own team and ours needs their own
 * `confirmExternal: true`; without it the run is refused with their names, and nothing runs.
 */
// DECISION: the client's own team and ours are the client's employees (the contact's own
// `relationship`) and anyone with a login at this client (its users and the operators serving
// it), as for email consent (core `ownForEmail`); anyone else, a contractor or a person with no
// relationship said included, is external. A one-off tester is judged by the client's contact with
// the same address, else by a login with that email; an address nobody here has is external.
export async function pickTestPeople(
  ctx: Pick<HandlerCtx<never>, "tx" | "session">,
  tenantId: string,
  picks: readonly TestPersonPick[],
): Promise<TestPerson[]> {
  const logins = await ctx.tx
    .select({ email: appUser.email })
    .from(membership)
    .innerJoin(appUser, eq(appUser.id, membership.userId))
    .where(eq(membership.tenantId, tenantId));
  const members = new Set(logins.map((l) => l.email.trim().toLowerCase()));
  const externalOf = (c: { relationship: string | null; email: string | null } | undefined) =>
    !ownForEmail({
      relationship: c?.relationship ?? null,
      member: !!c?.email && members.has(c.email.toLowerCase()),
    });
  // Owner, 2026-12-04: the operator adding them is the consent to this run's test messages,
  // recorded on the run with each person (core `testPersonOf` reads it at send time).
  const consent = { by: ctx.session.user.id, at: new Date().toISOString() };
  const out: TestPerson[] = [];
  const unconfirmed: { name: string; personId: string | null }[] = [];
  for (const pick of picks) {
    let person: TestPerson;
    if ("personId" in pick) {
      const [c] = await ctx.tx
        .select()
        .from(contact)
        .where(and(eq(contact.id, pick.personId), eq(contact.tenantId, tenantId)));
      if (!c) throw notFound("person in this client");
      const email = TestPerson.shape.email.safeParse(c.email?.toLowerCase() ?? null);
      const phone = TestPerson.shape.phone.safeParse(c.phone ?? null);
      person = {
        personId: c.id,
        name: c.name.slice(0, 200),
        email: email.success ? email.data : null,
        phone: phone.success ? phone.data : null,
        external: externalOf(c),
        consent,
      };
      if (!person.email && !person.phone) {
        throw new HttpError(
          422,
          "invalid_request",
          `${c.name} has no email address or phone number to send test messages to`,
        );
      }
    } else {
      const email = pick.email?.toLowerCase() ?? null;
      const phone = pick.phone ?? null;
      // Each address is judged alone: a tester is ours only if every address they carry is.
      const byEmail = email
        ? (
            await ctx.tx
              .select({ relationship: contact.relationship, email: contact.email })
              .from(contact)
              .where(and(eq(contact.tenantId, tenantId), eq(contact.email, email)))
              .limit(1)
          )[0]
        : undefined;
      const byPhone = phone
        ? (
            await ctx.tx
              .select({ relationship: contact.relationship, email: contact.email })
              .from(contact)
              .where(and(eq(contact.tenantId, tenantId), eq(contact.phone, phone)))
              .limit(1)
          )[0]
        : undefined;
      const emailExternal = email !== null && (byEmail ? externalOf(byEmail) : !members.has(email));
      const phoneExternal = phone !== null && (byPhone ? externalOf(byPhone) : true);
      person = {
        personId: null,
        name: (pick.name ?? email ?? phone ?? "Tester").slice(0, 200),
        email,
        phone,
        external: emailExternal || phoneExternal,
        consent,
      };
    }
    if (person.external && pick.confirmExternal !== true) {
      unconfirmed.push({ name: person.name, personId: person.personId });
    }
    const same = out.some(
      (p) =>
        (person.personId !== null && p.personId === person.personId) ||
        (person.personId === null &&
          p.personId === null &&
          p.email === person.email &&
          p.phone === person.phone),
    );
    if (!same) out.push(person);
  }
  if (unconfirmed.length > 0) {
    const names = unconfirmed.map((u) => u.name).join(", ");
    throw new HttpError(
      422,
      "external_test_person",
      `${names} ${unconfirmed.length === 1 ? "isn't" : "aren't"} on the client's team or ours: tick "Yes, send test messages to this person" (confirmExternal) to add ${unconfirmed.length === 1 ? "them" : "each"}`,
      { people: unconfirmed },
    );
  }
  return out;
}

/** The channels a v5 workflow's Contact steps talk on (a call isn't sent yet). */
function contactChannels(workflow: unknown): Set<"email" | "sms" | "whatsapp"> {
  const out = new Set<"email" | "sms" | "whatsapp">();
  const wf = steps.Workflow.safeParse(workflow);
  if (!wf.success) return out;
  steps.eachStep(wf.data.steps, ({ step }) => {
    if (step.kind === "do" && step.doneBy === "contact" && step.contact) {
      if (step.contact.channel !== "call") out.add(step.contact.channel);
    }
  });
  return out;
}

/**
 * Binds a test copy's unbound required connectors to its client's connection for each, when the
 * client has exactly one usable connection of it (`connectionsToBind`; agent setup AS2). Logged as
 * any binding is.
 */
// DECISION: a template's test copy is bound to its client's connections on each test run where
// it is not bound yet, so a test run on the Sandbox or a chosen client reaches that client's tools
// without a trip to the copy's Settings. Bindings the operator set are kept (docs/plan.md §1.16).
// DECISION (docs/plan.md §1.165): a client agent drafted by its build is bound the same way, as
// the operator who builds it for that client would bind it: where the client has one usable
// connection of a connector there is nothing to choose (two or more: the operator picks, AS2).
// What the agent may do there is still the connection's
// own settings, the grant and the gate (invariants 8 and 13); a binding gives no access by itself.
export async function bindTestCopy(
  ctx: Pick<HandlerCtx<never>, "tx" | "services" | "session">,
  copy: AgentRow,
  bundle: AgentBundle,
): Promise<AgentRow> {
  const add = await bindingsToAdd(ctx, copy, bundle, { rebind: copy.testCopy === true });
  if (Object.keys(add).length === 0) return copy;
  return updateOperational(ctx.tx, {
    agentId: copy.id,
    actorId: ctx.session.user.id,
    patch: { bindings: { ...copy.bindings, ...add } },
  });
}

/**
 * What `bindTestCopy` would bind, without binding it: the client's connection for each required
 * connector the agent isn't bound to yet (Turn on's preview reads it).
 */
export async function bindingsToAdd(
  ctx: Pick<HandlerCtx<never>, "tx" | "services">,
  copy: Pick<AgentRow, "tenantId" | "bindings">,
  bundle: AgentBundle,
  options: { rebind?: boolean } = {},
): Promise<Record<string, string>> {
  const tenantId = copy.tenantId as string;
  const needed = await neededConnectors(ctx.tx, ctx.services.platform, tenantId, bundle);
  return connectionsToBind(ctx.tx, {
    tenantId,
    needed,
    bindings: copy.bindings,
    rebind: options.rebind === true,
    connectors: ctx.services.platform.connectors,
  });
}

/**
 * Activate, as the back office's Activate does: the activation check, then the trial's start
 * (bench → trial, or → live for an agent that writes nothing), or a paused agent resumed with its
 * pause lifted (ARCHITECTURE §10.9, §11.5). Turn on passes `requireTestRun: false` only once it
 * has found the passing test run of the same bundle at the client itself.
 */
export async function activateAgent(
  ctx: Pick<HandlerCtx<never>, "tx" | "services" | "session" | "role">,
  row: AgentRow,
  options: { requireTestRun?: boolean } = {},
): Promise<AgentRow> {
  // Owner, 2026-11-24: an agent built for the client (no fork) gets its packs as it is turned on.
  // A refusal below rolls them back with the rest.
  if (row.kind === "client" && row.tenantId && row.liveVersionId) {
    const live = await getVersion(ctx.tx, row.liveVersionId);
    const needed = await requiredPacks(ctx.tx, {
      tenantId: row.tenantId,
      bundle: live.bundle,
      catalog: ctx.services.platform.ctx.catalog,
    });
    await switchOnPacks(ctx.tx, ctx.services, row.tenantId, needed, ctx.session.user.id);
  }
  const activated = await activate(ctx.tx, {
    agentId: row.id,
    actorId: ctx.session.user.id,
    ctx: ctx.services.platform.ctx,
    ...(options.requireTestRun === false ? { requireTestRun: false } : {}),
  });
  // v0.12 W1-A: Activate starts the trial (bench → trial, or → live with "no writes"); on a
  // paused agent it resumes it and lifts the pause, whoever made it (ARCHITECTURE §10.9, §11.5).
  return activated.kind === "client"
    ? afterActivate(ctx.tx, {
        before: row,
        actorId: ctx.session.user.id,
        actor: {
          actorKind: "user",
          actorUserId: ctx.session.user.id,
          actorEmail: ctx.session.user.email,
          actorRole: ctx.role,
        },
        ctx: ctx.services.platform.ctx,
      })
    : activated;
}

/** requestRun's refusals are plain errors: they are the caller's to fix. */
/** `connector:zoho_crm` → `zoho_crm`; the platform's and packs' events have none. */
function connectorOfEvent(registered: string | undefined): string | null {
  return registered?.startsWith("connector:") ? registered.slice("connector:".length) : null;
}

function request(make: () => RunRequest): RunRequest {
  try {
    return make();
  } catch (error) {
    throw new HttpError(409, "cannot_run", error instanceof Error ? error.message : String(error));
  }
}

/**
 * A test run's payload gives what its workflow reads of its trigger: refused (422) before any run
 * is made when the workflow runs as an event and a field it reads (`{{trigger.documentId}}`) is
 * missing or isn't what the event gives there (overnight S3.6: 30 Sandbox runs failed on
 * "Invalid UUID at documentId" after they started).
 */
// DECISION: only the fields the workflow's steps read are checked (a trigger's own filter isn't
// applied to a run started by hand), each against the event's own schema
// (the one its emits are checked with); fields it doesn't read, and extra ones, are left alone, so
// a file tried in the builder (a `document.received` payload) still runs a workflow started by a
// read document. A manual trigger's form and a schedule carry what the operator writes; an
// unknown workflow is left to requestRun's own refusal.
function checkTestPayload(
  events: Pick<EventTypeRegistry, "parsePayload">,
  bundle: AgentBundle,
  workflow: string,
  payload: unknown,
): void {
  const wf = bundle.workflows.find((w) => w.slug === workflow);
  if (!wf) return;
  const on = handTrigger(wf.workflow).on;
  if (on.type !== "event") return;
  const read = new Set(
    [
      ...JSON.stringify(wf.workflow.steps).matchAll(/\{\{\s*trigger\.([A-Za-z_][A-Za-z0-9_]*)/g),
    ].map((m) => m[1] as string),
  );
  if (read.size === 0) return;
  const given = payload !== null && typeof payload === "object" ? payload : {};
  const picked = Object.fromEntries(
    Object.entries(given as Record<string, unknown>).filter(([k]) => read.has(k)),
  );
  try {
    events.parsePayload(on.event, picked);
  } catch (error) {
    if (error instanceof EventPayloadError) {
      const issues = error.issues.filter((i) => read.has(String(i.path[0])));
      if (issues.length === 0) return;
      throw new HttpError(
        422,
        "invalid_payload",
        `the test payload isn't what ${on.event} gives: ${issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; ")}`,
        { issues: issues.map((i) => ({ path: i.path.map(String), message: i.message })) },
      );
    }
    // An event no registry knows is the workflow's problem, found when it is validated.
    if (error instanceof UnknownEventTypeError) return;
    throw error;
  }
}

/** Drops keys whose value is undefined (exactOptionalPropertyTypes: absent, not undefined). */
type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> };
const defined = <T extends object>(o: T): Defined<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Defined<T>;

export function opsAgentRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsTemplates, async ({ tx, query }) => ({
    templates: (await listTemplates(tx, { discarded: query.include === "discarded" })).map(
      agentSummary,
    ),
  }));

  mount(app, routes.opsCreateTemplate, async ({ tx, body, session }) => {
    const created = await createTemplate(tx, {
      slug: body.slug,
      bundle: body.bundle,
      ...defined({ name: body.name, changeNote: body.changeNote, releaseNote: body.releaseNote }),
      authorType: "operator",
      authorId: session.user.id,
    });
    return { agent: agentSummary(created.agent), version: versionSummary(created.version) };
  });

  mount(app, routes.opsFork, async (ctx) => {
    const { tx, params, body, session } = ctx;
    ensureClient(ctx, body.clientId);
    const template = await agentInScope(ctx, params.id);
    if (template.kind !== "template") throw new HttpError(422, "not_a_template", "not a template");
    const versionId = body.versionId ?? template.liveVersionId;
    if (!versionId) throw new HttpError(409, "no_live_version", "publish the template first");
    const created = await fork(tx, {
      tenantId: body.clientId,
      slug: body.slug ?? template.slug,
      templateVersionId: versionId,
      // PLATFORM_QA TOOL-2: the version must be this template's own, and published.
      templateId: template.id,
      actorId: session.user.id,
      ...defined({
        serviceName: body.serviceName,
        serviceDescription: body.serviceDescription,
      }),
    });
    // Owner, 2026-11-24: the packs its skills need are switched on for the client with it.
    const needed = await requiredPacks(tx, {
      tenantId: body.clientId,
      bundle: created.version.bundle,
      catalog: ctx.services.platform.ctx.catalog,
    });
    const packs = await switchOnPacks(tx, ctx.services, body.clientId, needed, session.user.id);
    // Agent setup AS2 (plan §8 "Linking", "Area"): each tool the copy needs is linked where the
    // client has exactly one usable connection of it, and the area asked at copy is kept on the
    // row; both in one operational change (agent_change), as the operator's own edit would be.
    const bindings = await bindingsToAdd(ctx, created.agent, created.version.bundle);
    const patch: OperationalPatch = {
      ...(Object.keys(bindings).length > 0
        ? { bindings: { ...created.agent.bindings, ...bindings } }
        : {}),
      ...(body.area ? { area: body.area } : {}),
    };
    const row =
      Object.keys(patch).length > 0
        ? await updateOperational(tx, {
            agentId: created.agent.id,
            actorId: session.user.id,
            patch,
          })
        : created.agent;
    if (body.area) await ensureAreaOwner(tx, body.clientId, body.area);
    return {
      agent: agentSummary(row),
      version: versionSummary(created.version),
      packs,
    };
  });

  // Agent setup AS2 (plan §4.1): the Copy into a client sheet's "What we'll do for you". It reads
  // what the fork would do and changes nothing.
  mount(app, routes.opsForkPreview, async (ctx) => {
    const { tx, params, query, services } = ctx;
    ensureClient(ctx, query.clientId);
    const template = await agentInScope(ctx, params.id);
    if (template.kind !== "template") throw new HttpError(422, "not_a_template", "not a template");
    const versionId = query.versionId ?? template.liveVersionId;
    if (!versionId) throw new HttpError(409, "no_live_version", "publish the template first");
    const version = await getVersion(tx, versionId);
    if (version.agentId !== template.id) throw notFound("version");
    const bundle = version.bundle;
    const tenantId = query.clientId;
    const needed = await neededConnectors(tx, services.platform, tenantId, bundle);
    const rows = needed.length
      ? await tx
          .select()
          .from(connection)
          .where(and(eq(connection.tenantId, tenantId), inArray(connection.connector, needed)))
          .orderBy(connection.createdAt)
      : [];
    const connectors = needed.map((c) => {
      const manifest = services.platform.connectors.get(c)?.manifest;
      const usable = rows.filter(
        (r) => r.connector === c && usableConnection(r.status, manifest?.auth),
      );
      const one = usable.length === 1 ? usable[0] : undefined;
      return {
        connector: c,
        name: manifest?.name ?? c,
        will: one ? ("link" as const) : usable.length > 1 ? ("pick" as const) : ("client" as const),
        connection: one ? { id: one.id, name: connectionAccountName(one.config) ?? null } : null,
        usable: usable.length,
      };
    });
    const packIds = await requiredPacks(tx, {
      tenantId,
      bundle,
      catalog: services.platform.ctx.catalog,
    });
    const on = new Set(
      packIds.length
        ? (
            await tx
              .select({ pack: tenantPack.pack })
              .from(tenantPack)
              .where(and(eq(tenantPack.tenantId, tenantId), inArray(tenantPack.pack, packIds)))
          ).map((r) => r.pack)
        : [],
    );
    // DECISION: a pack the deployment has is shown as switched on; one whose settings refuse it
    // is only found when the copy is made, and the fork's answer says so (`needsSetup`).
    const packs = packIds.map((id) => {
      const pack = services.platform.packs.find((p) => p.manifest.id === id);
      if (on.has(id)) return { pack: id, name: pack?.manifest.name ?? id, will: "on" as const };
      if (!pack) {
        return {
          pack: id,
          name: id,
          will: "needs_setup" as const,
          reason: "this deployment doesn't have the pack",
        };
      }
      return { pack: id, name: pack.manifest.name, will: "switch_on" as const };
    });
    // The template's area as the copy would read it with nothing set on its row. General, unless
    // the template declares it, reads as none found: the sheet asks for one.
    const declared = OwnerArea.safeParse(bundle.definition.area);
    const area = processArea({
      declared: bundle.definition.area,
      requiresPacks: packIds,
      actionAreas: bundleActionAreas(bundle, services.platform.tools),
    });
    return {
      version: version.version,
      area: area === DEFAULT_OWNER_AREA && !declared.success ? null : area,
      connectors,
      packs,
    };
  });

  mount(app, routes.opsClientAgents, async (ctx) => {
    ensureClient(ctx, ctx.params.id);
    const agents = await listClientAgents(ctx.tx, ctx.params.id, {
      discarded: ctx.query.include === "discarded",
    });
    return { agents: agents.map(agentSummary) };
  });

  // Hand off (owner, 2026-11-11): what the builder's hand-off step picks from and checks against.
  mount(app, routes.opsClientHandoffAgents, async (ctx) => {
    ensureClient(ctx, ctx.params.id);
    return { agents: await handoffAgents(ctx.tx, ctx.params.id, ctx.services.platform.ctx) };
  });

  mount(app, routes.opsCreateClientAgent, async (ctx) => {
    const { tx, params, body, session, services } = ctx;
    ensureClient(ctx, params.id);
    // A copy of an agent has its flow; an agent from a bundle of our own is new flow (staging's).
    if (!body.copyFrom && flowLockOn(services.env)) throw flowLockedAway();
    const fields = {
      tenantId: params.id,
      slug: body.slug,
      ...defined({
        name: body.name,
        serviceName: body.serviceName,
        serviceDescription: body.serviceDescription,
      }),
    };
    const created = body.copyFrom
      ? await (async () => {
          await agentInScope(ctx, body.copyFrom as string);
          return copyClientAgent(tx, {
            ...fields,
            sourceAgentId: body.copyFrom as string,
            actorId: session.user.id,
            ctx: { catalog: services.platform.catalog },
          });
        })()
      : await createClientAgent(tx, {
          ...fields,
          bundle: body.bundle,
          authorType: "operator",
          authorId: session.user.id,
          ...defined({ changeNote: body.changeNote }),
        });
    return { agent: agentSummary(created.agent), version: versionSummary(created.version) };
  });

  mount(app, routes.opsAgent, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    // DECISION: the list of versions comes without bundles, and only the live and latest bundles
    // are read: every agent page (and the /ops/agents/:id redirect) read every version's whole
    // bundle, which made agent pages take seconds as versions piled up.
    const versions = await listVersionHeads(ctx.tx, row.id);
    const latestId = versions[0]?.id ?? null;
    const [live, latest] = await Promise.all([
      row.liveVersionId ? getVersion(ctx.tx, row.liveVersionId) : Promise.resolve(null),
      latestId && latestId !== row.liveVersionId
        ? getVersion(ctx.tx, latestId)
        : Promise.resolve(null),
    ]);
    let update = null;
    if (row.kind === "client" && row.templateId) {
      const info = await updateInfo(ctx.tx, { agentId: row.id });
      update = {
        available: info.available,
        behind: info.behind,
        baseVersionId: info.base?.id ?? null,
        templateLiveVersionId: info.templateLive?.id ?? null,
        templateLiveVersion: info.templateLive?.version ?? null,
        recopy: info.recopy,
        releaseNote: info.releaseNote,
      };
    }
    // QA (2026-11-22): the names the agent's page shows come with it, so its Overview never
    // waits on the builder's catalog or the skills list to say "QuickBooks Online".
    // DECISION: every registered connector's manifest name (a few dozen short strings, no
    // bundle walk) and the live and latest versions' skills; this route now builds the platform
    // (lazy, tens of ms in a fresh isolate), as the client page's route already does.
    const { platform } = ctx.services;
    const skillNames: Record<string, string> = {};
    for (const v of [live, latest]) {
      if (!v) continue;
      const { skills } = await skillContext(ctx.tx, {
        tenantId: row.tenantId,
        bundle: v.bundle,
        catalog: platform.catalog,
      });
      for (const [ref, def] of Object.entries(skills)) skillNames[ref] = def.name;
    }
    const names = {
      connectors: Object.fromEntries(
        platform.connectors.list().map((c) => [c.manifest.id, c.manifest.name] as const),
      ),
      skills: skillNames,
    };
    return {
      names,
      agent: agentSummary(row),
      versions: versions.map(versionSummary),
      live: live ? versionDetail(live) : null,
      latest: latest
        ? versionDetail(latest)
        : live && live.id === latestId
          ? versionDetail(live)
          : null,
      update,
      // DECISION (S6.5): the stored draft is checked as its save and its publish check it, so a
      // trigger that can't start (a schedule of "99 99 99 99 99", a zone "Not/AZone") says so on
      // the agent's page, not only in the save's notice. Only a draft: the live version passed.
      ...(latest
        ? {
            latestErrors: await validateForPublish(ctx.tx, row, latest.bundle, platform.ctx, {
              previous: await existingBundle(ctx.tx, latest),
            }),
          }
        : {}),
    };
  });

  mount(app, routes.opsAgentVersion, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const v = await getVersion(ctx.tx, ctx.params.vid);
    if (v.agentId !== row.id) throw notFound("version");
    return { version: versionDetail(v) };
  });

  mount(app, routes.opsSaveVersion, async (ctx) => {
    const { tx, body, session, services } = ctx;
    const row = await agentInScope(ctx, ctx.params.id);
    // docs/environments-plan.md §2: in production a save changes settings only. Compared with the
    // version it was edited from (else the latest); the throw rolls the save back.
    const lockOn = flowLockOn(services.env);
    const before = !lockOn
      ? null
      : body.parentVersionId
        ? await getVersion(tx, body.parentVersionId)
        : await latestVersion(tx, row.id);
    const v = await createVersion(tx, {
      agentId: row.id,
      bundle: body.bundle,
      authorType: "operator",
      authorId: session.user.id,
      ...defined({
        parentVersionId: body.parentVersionId,
        changeNote: body.changeNote,
        releaseNote: body.releaseNote,
      }),
    });
    if (before) assertSameFlow(services.env, before.bundle, v.bundle);
    // Drafts may be saved with errors (§10.2); the editor shows what would stop a publish.
    // Skill model (2026-11-10): what publish will say about new steps, said now.
    const errors = await validateForPublish(tx, row, v.bundle, services.platform.ctx, {
      previous: await existingBundle(tx, v),
    });
    return { version: versionSummary(v), errors };
  });

  mount(app, routes.opsPublish, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    // The rules and the AI written in this version's steps were saved as drafts and pinned in its
    // skills; the version going live makes exactly those versions live (stream F).
    const pinning = await getVersion(ctx.tx, ctx.params.vid);
    // Sending up (environments plan §6): an import's drafts go live together, through the group
    // publish, which checks the handoffs between them and their Loops' test sets.
    if (
      pinning.agentId === row.id &&
      pinning.status === "draft" &&
      pinning.authorType === "import"
    ) {
      throw new HttpError(
        409,
        "import_draft",
        `v${pinning.version} came with an import: publish it with the rest of that import (POST /api/ops/agents/import/publish)`,
      );
    }
    if (pinning.agentId === row.id) {
      await publishStepSkills(ctx.tx, {
        agentId: row.id,
        tenantId: row.tenantId,
        skills: pinning.bundle.definition.skills,
      });
    }
    const v = await publish(ctx.tx, {
      agentId: row.id,
      versionId: ctx.params.vid,
      actorId: ctx.session.user.id,
      ctx: ctx.services.platform.ctx,
    });
    // Owner (2026-11-27): the agent's open build goes live with its draft, wherever it is published.
    await liveOnPublish(ctx.tx, {
      agentId: row.id,
      versionId: v.id,
      version: v.version,
      userId: ctx.session.user.id,
    });
    return { version: versionSummary(v) };
  });

  mount(app, routes.opsRollback, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    // DECISION: a rollback to a version that was published (live or retired) is allowed in
    // production, the way back from a bad send-up; a draft target is held to the line, checked
    // before rollback() publishes it.
    if (flowLockOn(ctx.services.env) && row.liveVersionId) {
      const target = await getVersion(ctx.tx, ctx.body.versionId);
      if (target.status !== "live" && target.status !== "retired") {
        const live = await getVersion(ctx.tx, row.liveVersionId);
        assertSameFlow(ctx.services.env, live.bundle, target.bundle);
      }
    }
    const v = await rollback(ctx.tx, {
      agentId: row.id,
      toVersionId: ctx.body.versionId,
      actorId: ctx.session.user.id,
      ctx: ctx.services.platform.ctx,
    });
    return { version: versionSummary(v) };
  });

  mount(app, routes.opsOperation, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const patch = defined({ ...ctx.body }) as OperationalPatch;
    const updated = await updateOperational(ctx.tx, {
      agentId: row.id,
      actorId: ctx.session.user.id,
      patch,
    });
    return { agent: agentSummary(updated) };
  });

  mount(app, routes.opsActivate, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    return { agent: agentSummary(await activateAgent(ctx, row)) };
  });

  mount(app, routes.opsDiscardAgent, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const actorId = ctx.session.user.id;
    return { agent: agentSummary(await discardDraft(ctx.tx, { agentId: row.id, actorId })) };
  });

  mount(app, routes.opsRestoreAgent, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const actorId = ctx.session.user.id;
    return { agent: agentSummary(await restoreAgent(ctx.tx, { agentId: row.id, actorId })) };
  });

  mount(app, routes.opsPause, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const paused = await pause(ctx.tx, { agentId: row.id, actorId: ctx.session.user.id });
    // v0.12 W1-A: the operator's pause is recorded as the operator's: the client can't resume it.
    const updated = await markOperatorPause(ctx.tx, paused, ctx.session.user.id);
    return { agent: agentSummary(updated) };
  });

  mount(app, routes.opsRunAgent, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const live = row.liveVersionId ? await getVersion(ctx.tx, row.liveVersionId) : null;
    const req = request(() =>
      requestRun({
        agent: routable(row, live?.bundle ?? null),
        workflowSlug: ctx.body.workflow,
        payload: ctx.body.input ?? {},
      }),
    );
    await createRunRow(ctx.tx, req);
    ctx.afterCommit(() => startAfterCommit(ctx.services, req));
    return { runId: req.runId };
  });

  mount(app, routes.opsTestRun, async (ctx) => {
    const row = await agentInScope(ctx, ctx.params.id);
    const v = await getVersion(ctx.tx, ctx.params.vid);
    if (v.agentId !== row.id) throw notFound("version");
    // Only a valid version can be test-run (ARCHITECTURE §10.2).
    // DECISION: a test run is checked exactly as a publish is, against the agent asked for: a
    // template as a template, a client agent with its bound connections, as the builder checks it
    // before it offers Test run (docs/plan.md §1.5).
    // DECISION: a version that went live (or was retired) was published, so none of its steps is
    // new work: a test run of it is checked as it stands (invariant 3), not as a first draft.
    const errors = await validateForPublish(ctx.tx, row, v.bundle, ctx.services.platform.ctx, {
      previous:
        v.status === "draft" ? await existingBundle(ctx.tx, v) : parseVersionBundle(v.bundle),
    });
    if (errors.length > 0) {
      throw new HttpError(422, "invalid_bundle", `v${v.version} does not validate`, errors);
    }
    checkTestPayload(ctx.services.platform.events, v.bundle, ctx.body.workflow, ctx.body.payload);
    const { clientId } = ctx.body;
    if (clientId !== undefined && row.kind === "client" && clientId !== row.tenantId) {
      throw new HttpError(
        422,
        "invalid_request",
        "a client agent test-runs on its own client's data only",
      );
    }
    if (clientId !== undefined) ensureClient(ctx, clientId);
    // DECISION: a template never runs for a client. Test-running a template version runs it as the
    // template's test copy in the Sandbox client, or in a client the operator serves and chose
    // (ARCHITECTURE §10.4): forked on the first test run there, given a new version holding this
    // one's bundle on later ones (docs/plan.md §1.5 "Template test runs", §1.16). The copy is that
    // client's agent, so its run, steps and outputs stay in that client (invariant 1); it is a
    // test run, so it never writes to the client's tools (invariant 8).
    const target =
      row.kind === "client"
        ? { agent: row, version: v }
        : await templateTestCopy(ctx.tx, {
            tenantId: clientId ?? (await sandboxClient(ctx)),
            templateVersionId: v.id,
            actorId: ctx.session.user.id,
          });
    if (target.agent.testCopy) {
      target.agent = await bindTestCopy(ctx, target.agent, target.version.bundle);
    }
    // A run sees only its client's rows, so the shared skills the version uses are copied into the
    // client first, as a publish copies them (a draft or a test copy was never published).
    await snapshotSharedSkills(ctx.tx, {
      tenantId: target.agent.tenantId as string,
      bundle: target.version.bundle,
      catalog: ctx.services.platform.catalog,
    });
    const req = request(() =>
      requestRun({
        agent: routable(target.agent, null),
        workflowSlug: ctx.body.workflow,
        payload: ctx.body.payload ?? {},
        mode: "test",
        versionId: target.version.id,
        bundle: target.version.bundle,
      }),
    );
    // Owner, 2026-11-22 (docs/plan.md §1.185): a test of some of the steps.
    // For the step model on 2026-11-26 ("from step x to y"): the executor runs a range of
    // top-level steps as before; core's `stepRangeProblems` says why one can't, in words, and the
    // outputs of earlier steps the picked ones read must be given (at most 256 KB of them).
    const { range } = ctx.body;
    if (range) {
      const wf = target.version.bundle.workflows.find((w) => w.slug === ctx.body.workflow);
      if (!wf) throw notFound("workflow");
      const problems = steps.stepRangeProblems(wf.workflow, range);
      if (JSON.stringify(range.given ?? {}).length > 256_000) {
        problems.push("what was given is over 256 KB");
      }
      if (problems.length > 0) {
        throw new HttpError(422, "invalid_range", problems.join("; "), { problems });
      }
    }
    let params: RunParams = range
      ? {
          ...req,
          range: {
            ...(range.from ? { from: range.from } : {}),
            ...(range.to ? { to: range.to } : {}),
            ...(range.given ? { given: range.given } : {}),
          },
        }
      : req;
    // docs/plan.md §1.243: a test run marked sandbox is listed in the client's sandbox on both
    // sides. Only a client's own agent (never a template's test copy), within the day's limits.
    if (ctx.body.sandbox) {
      if (target.agent.kind !== "client" || target.agent.testCopy) {
        throw new HttpError(
          422,
          "invalid_request",
          "a sandbox run is of a client's own agent; turn the template on at the client first",
        );
      }
      await ensureSandboxRoom(ctx.tx, target.agent.tenantId as string, target.agent.id);
      const wf = target.version.bundle.workflows.find((w) => w.slug === ctx.body.workflow);
      params = markSandbox(params, {
        by: ctx.session.user.id,
        side: "ops",
        title: (wf?.name ?? ctx.body.workflow).slice(0, 300),
      });
    }
    // Owner, 2026-11-27: "Ask me": the operator stands in for everyone in the test (the Sandbox
    // only); its messages go to them and it waits for their answers and approvals.
    const runTenant = target.agent.tenantId as string;
    if (ctx.body.people === "ask_me") {
      const wf = target.version.bundle.workflows.find((w) => w.slug === ctx.body.workflow);
      params = { ...params, testPeople: await testPeopleFor(ctx, runTenant, wf?.workflow) };
    }
    // Owner, 2026-12-04: the run's test people, in any client and both environments (AS8
    // extended): its emails, texts and calls go to them only; anyone else is held. Kept on the
    // run's trigger with the stand-in, one-off testers included (for this run only).
    if (ctx.body.testPeople?.length) {
      const people = await pickTestPeople(ctx, runTenant, ctx.body.testPeople);
      params = {
        ...params,
        testPeople: params.testPeople
          ? { ...params.testPeople, people }
          : { by: ctx.session.user.id, email: null, phone: null, standIn: false, people },
      };
    }
    await createRunRow(ctx.tx, params);
    const started = params;
    ctx.afterCommit(() => startAfterCommit(ctx.services, started));
    let mayReach: MayReach | undefined;
    if (params.testPeople) {
      const [t] = await ctx.tx
        .select({ settings: tenant.settings })
        .from(tenant)
        .where(eq(tenant.id, runTenant));
      const sandbox = (t?.settings as { sandbox?: unknown } | undefined)?.sandbox === true;
      mayReach = mayReachOf(t?.settings, sandbox, params.testPeople);
    }
    return {
      runId: req.runId,
      agentId: target.agent.id,
      versionId: target.version.id,
      ...(mayReach ? { mayReach } : {}),
    };
  });

  mount(app, routes.opsEventCatalog, async ({ services }) => ({
    events: services.platform.events.list().map((e) => ({
      type: e.type,
      description: e.description,
      subjectType: e.subjectType ?? null,
      payload: e.payload,
      sample: e.sample,
      // UI cleanup: which connector emits it, so the builder hides events of tools not connected.
      connector: connectorOfEvent(services.platform.events.sourceOf(e.type)),
    })),
  }));
}
