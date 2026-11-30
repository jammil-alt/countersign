// Which of a client's connections an agent is bound to, connector by connector, and the links code
// makes by itself (agent setup AS2, docs/agent-setup-plan.md §8 "Linking"): at copy, and when the
// client connects a tool. A link made by code is a binding row like any other: what the agent may
// do there is still the connection's matrix, the grant and the step (invariants 8 and 13).
import {
  automationContext,
  latestVersion,
  requiredConnectors,
  skillContext,
  updateOperational,
} from "@countersign/agents";
import type { AgentBundle } from "@countersign/core";
import { agent, connection, type Tx } from "@countersign/db";
import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { reportHandled } from "../observability/report";
import type { Platform } from "../platform";

/** What a connector says about how it signs in (its manifest's `auth`). */
export interface ConnectorAuthLookup {
  get(id: string): { manifest: { auth?: string } } | undefined;
}

/**
 * Whether a connection can be used, as activation counts it: connected, or pending for a connector
 * that needs no sign-in (`auth: "none"`). A disconnected one never is.
 */
export function usableConnection(status: string, auth: string | undefined): boolean {
  return status === "connected" || (status === "pending" && auth === "none");
}

/**
 * The client's connection to bind for each needed connector (agent setup AS2, plan §8 "Linking"):
 * a connector not bound yet is bound only when exactly one of the client's connections of it is
 * usable. Two or more usable bind nothing (the operator picks on the agent's list); none binds
 * nothing (the client connects one); a disconnected one is never bound. With `rebind` (a test
 * copy), a connector bound to a connection that is no longer usable moves to a usable one.
 */
// DECISION (staging, 2026-11-27): the Sandbox kept its first, never-connected QuickBooks
// connection beside the one connected later, and the oldest-first pick bound new test copies to
// the dead one ("the connection is disconnected"). Only a test copy is rebound here: a client
// agent's binding is the operator's, and changes only when they change it (or when the client
// connects the only usable one while the agent is still being set up, `bindOnConnect`).
// DECISION (AS2, 2026-11-30): a test copy keeps its rebind rule as it was (the oldest usable one,
// even with two), so a template's test run in the Sandbox still reaches its tools; a new binding
// of any agent, a test copy's included, needs exactly one usable connection.
export async function connectionsToBind(
  tx: Tx,
  input: {
    tenantId: string;
    needed: readonly string[];
    bindings: Readonly<Record<string, string>>;
    rebind: boolean;
    /** The registered connectors, for which ones need no sign-in. */
    connectors: ConnectorAuthLookup;
  },
): Promise<Record<string, string>> {
  if (input.needed.length === 0) return {};
  const rows = await tx
    .select({ id: connection.id, connector: connection.connector, status: connection.status })
    .from(connection)
    .where(
      and(
        eq(connection.tenantId, input.tenantId),
        inArray(connection.connector, [...input.needed]),
      ),
    )
    .orderBy(connection.createdAt);
  const add: Record<string, string> = {};
  for (const c of input.needed) {
    const auth = input.connectors.get(c)?.manifest.auth;
    const usable = rows.filter((r) => r.connector === c && usableConnection(r.status, auth));
    const bound = input.bindings[c];
    if (bound === undefined) {
      if (usable.length === 1 && usable[0]) add[c] = usable[0].id;
      continue;
    }
    if (!input.rebind || usable.some((r) => r.id === bound)) continue;
    const pick = usable[0];
    if (pick) add[c] = pick.id;
  }
  return add;
}

/** The connectors a bundle needs bound at this client: its skills', its actions' and its automations'. */
export async function neededConnectors(
  tx: Tx,
  platform: Pick<Platform, "catalog" | "tools">,
  tenantId: string,
  bundle: AgentBundle,
): Promise<string[]> {
  const { skills } = await skillContext(tx, { tenantId, bundle, catalog: platform.catalog });
  // v0.12 W2-B: and the connectors of the automations it uses.
  const used = await automationContext(tx, { tenantId, bundle, catalog: platform.catalog });
  return requiredConnectors(bundle, skills, platform.tools, used.automations);
}

/**
 * Agent setup AS2: a client connection that has just become usable is linked to that client's
 * agents still being set up (on the bench, not retired, not test copies) whose newest version needs
 * its connector, which aren't bound to it, and for which it is the client's only usable connection
 * of that connector. Each link is an operational change (agent_change) by the person who connected.
 * Returns the agents linked.
 */
// DECISION (AS2, 2026-11-30): an agent on the bench bound to another connection of the connector
// moves to this one, since that other one can't be usable (this is the only one); an agent past
// the bench keeps its binding, as the operator set it. A connector told apart by a site (website
// logins, `<connector>:<site>` keys) is left to the operator, as `connectionsToBind` leaves it.
// DECISION: it runs in the sign-in's own transaction, inside a savepoint: a link that fails is
// reported and rolled back alone, and the connection is still saved.
export async function bindOnConnect(
  tx: Tx,
  platform: Pick<Platform, "catalog" | "tools" | "connectors">,
  input: { tenantId: string; connector: string; connectionId: string; actorId: string | null },
): Promise<string[]> {
  const { tenantId, connector, connectionId } = input;
  try {
    return await tx.transaction(async (sp) => {
      const auth = platform.connectors.get(connector)?.manifest.auth;
      const rows = await sp
        .select({ id: connection.id, status: connection.status })
        .from(connection)
        .where(and(eq(connection.tenantId, tenantId), eq(connection.connector, connector)));
      const usable = rows.filter((r) => usableConnection(r.status, auth));
      if (usable.length !== 1 || usable[0]?.id !== connectionId) return [];
      const agents = await sp
        .select()
        .from(agent)
        .where(
          and(
            eq(agent.tenantId, tenantId),
            eq(agent.kind, "client"),
            eq(agent.testCopy, false),
            eq(agent.status, "active"),
            eq(agent.stage, "bench"),
            or(isNull(agent.runStatus), ne(agent.runStatus, "retired")),
          ),
        );
      const linked: string[] = [];
      for (const a of agents) {
        if (a.bindings[connector] === connectionId) continue;
        const latest = await latestVersion(sp, a.id);
        if (!latest) continue;
        const needed = await neededConnectors(sp, platform, tenantId, latest.bundle);
        if (!needed.includes(connector)) continue;
        await updateOperational(sp, {
          agentId: a.id,
          actorId: input.actorId,
          patch: { bindings: { ...a.bindings, [connector]: connectionId } },
        });
        linked.push(a.id);
      }
      return linked;
    });
  } catch (error) {
    reportHandled(`linking ${connector} to the client's agents failed`, error, { connector });
    return [];
  }
}
