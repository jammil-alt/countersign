// v0.25 (ARCHITECTURE §10.26, "Where the conversation happens"): a run's conversation with its area
// owner, read for the inbox items that belong to it (core `ownerThreadPart`): the owner's
// questions with their answers and the lookups made before them, the changes it proposed with what
// came of them, and a step's own question for help. Read when a list is built, from the items the
// viewer may see, so the portal's thread holds only the client's own items (never one assigned to
// us), names nobody of ours, and carries platform facts only (invariant 11).
//
// DECISION: read when a list is built, not copied into each new question's payload: no
// migration, each viewer gets only the items they may see, the owner reads by its current name (a
// client may rename it), and a change's outcome is the one its external action has now. Each
// question keeps its own item and resolution, which the executor waits on.
//
// Build stage 4: a process the owner called is a line of the conversation too ("Pia started Create
// an account on Ledger: done"), read from the call's own step run (core `OwnerCallRecord`). It is
// no inbox item, so it is never one of the thread's items: only its line is shown.

import {
  entityWords,
  isPlainObject,
  OWNER_CALL_NODE_TYPE,
  OwnerCallRecord,
  type OwnerCallStatus,
  type OwnerChangeStatus,
  type OwnerThread,
  type OwnerThreadItem,
  ownerThreadLines,
  ownerThreadPart,
  pickLocalized,
  readOwnerLookups,
} from "@countersign/core";
import {
  appUser,
  areaOwner,
  areaOwnerVersion,
  externalAction,
  inboxItem,
  run,
  stepRun,
  type Tx,
} from "@countersign/db";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { plainTitle } from "../change-display";
import type { InboxRow } from "../inbox";
import type { Platform } from "../platform";
import { steppedInOf } from "../step-in/service";

type Registries = Pick<Platform, "tools" | "connectors">;

export interface OwnerThreadOptions {
  platform: Registries;
  /**
   * `portal`: only the items `visible` lets the person see, and nobody of ours named (we stepped
   * in: the screens say Mezonas). `ops`: every item of the run, by name.
   */
  surface: "portal" | "ops";
  /** The surface's own filter on `inbox_item` (the portal's inbox filter). */
  visible?: SQL | undefined;
}

/** Each listed item of a run's conversation with that conversation, by the item's id. */
export async function ownerThreads(
  tx: Tx,
  rows: readonly InboxRow[],
  opts: OwnerThreadOptions,
): Promise<Map<string, OwnerThread>> {
  const listed = rows.filter((r) => ownerThreadPart(r) !== null && r.runId !== null);
  const out = new Map<string, OwnerThread>();
  if (listed.length === 0) return out;
  const tenantIds = [...new Set(listed.map((r) => r.tenantId))];
  const runIds = [...new Set(listed.map((r) => r.runId as string))];

  // Every item of those runs the viewer may see, oldest first; then the conversation's.
  const all = await tx
    .select()
    .from(inboxItem)
    .where(
      and(
        inArray(inboxItem.tenantId, tenantIds),
        inArray(inboxItem.runId, runIds),
        ...(opts.visible ? [opts.visible] : []),
      ),
    )
    .orderBy(asc(inboxItem.createdAt), asc(inboxItem.id));
  const parts = all.flatMap((r) => {
    const part = ownerThreadPart(r);
    return part ? [{ row: r, part }] : [];
  });

  const actionIds = parts.flatMap(({ row }) =>
    isPlainObject(row.payload) && typeof row.payload.actionId === "string"
      ? [row.payload.actionId]
      : [],
  );
  const [actions, names, owners, calls] = await Promise.all([
    actionIds.length === 0
      ? Promise.resolve([])
      : tx
          .select({ id: externalAction.id, status: externalAction.status })
          .from(externalAction)
          .where(
            and(inArray(externalAction.tenantId, tenantIds), inArray(externalAction.id, actionIds)),
          ),
    resolverNames(
      tx,
      parts.map(({ row }) => row.resolvedBy),
    ),
    // The owner that watched the run, by its name now: a client may rename it.
    tx
      .select({ runId: run.id, name: areaOwner.name })
      .from(run)
      .innerJoin(
        areaOwnerVersion,
        and(
          eq(areaOwnerVersion.id, run.ownerVersionId),
          eq(areaOwnerVersion.tenantId, run.tenantId),
        ),
      )
      .innerJoin(
        areaOwner,
        and(eq(areaOwner.id, areaOwnerVersion.ownerId), eq(areaOwner.tenantId, run.tenantId)),
      )
      .where(and(inArray(run.tenantId, tenantIds), inArray(run.id, runIds))),
    // Build stage 4: the processes the owner called in those runs.
    tx
      .select({
        id: stepRun.id,
        runId: stepRun.runId,
        status: stepRun.status,
        output: stepRun.output,
        startedAt: stepRun.startedAt,
        finishedAt: stepRun.finishedAt,
      })
      .from(stepRun)
      .where(
        and(
          inArray(stepRun.tenantId, tenantIds),
          inArray(stepRun.runId, runIds),
          eq(stepRun.nodeType, OWNER_CALL_NODE_TYPE),
        ),
      ),
  ]);
  const actionStatus = new Map(actions.map((a) => [a.id, a.status]));
  const ownerOf = new Map(owners.map((o) => [o.runId, o.name]));

  const byRun = new Map<string, OwnerThreadItem[]>();
  for (const { row, part } of parts) {
    const runId = row.runId as string;
    // DECISION: the portal names nobody of ours: an item we stepped in on reads with no name.
    const by =
      row.resolvedBy && !(opts.surface === "portal" && steppedInOf(row))
        ? (names.get(row.resolvedBy) ?? null)
        : null;
    const item: OwnerThreadItem = {
      id: row.id,
      part,
      title: plainTitle(row),
      status: row.status,
      createdAt: row.createdAt,
      resolvedAt: row.resolvedAt,
      resolution: row.resolution,
      payload: row.payload,
      resolvedByName: by,
      ...(part === "owner_ask" ? { lookups: lookupWords(opts.platform, row.payload) } : {}),
      ...(part === "owner_change"
        ? {
            change: {
              what: changeWhat(opts.platform, row),
              status: changeStatus(row, actionStatus),
            },
          }
        : {}),
    };
    const list = byRun.get(runId);
    if (list) list.push(item);
    else byRun.set(runId, [item]);
  }

  // A call reads as a line of a conversation the run has; it makes none of its own.
  for (const c of calls) {
    const list = byRun.get(c.runId);
    const record = OwnerCallRecord.safeParse(c.output);
    if (!list || !record.success || !c.startedAt) continue;
    list.push({
      id: c.id,
      part: "owner_call",
      status: "resolved",
      title: record.data.workflowName,
      createdAt: c.startedAt,
      resolvedAt: c.finishedAt,
      resolution: null,
      payload: null,
      resolvedByName: null,
      call: {
        process: record.data.workflowName,
        agent: record.data.agentName,
        status: callStatus(c.status, record.data),
      },
    });
  }

  const threads = new Map<string, OwnerThread>();
  for (const [runId, all] of byRun) {
    // The items the viewer may read and go on to: never a call's line.
    const items = all.filter((i) => i.part !== "owner_call");
    threads.set(runId, {
      runId,
      owner: ownerOf.get(runId) ?? null,
      latestItemId: (items.at(-1) as OwnerThreadItem).id,
      itemIds: items.map((i) => i.id),
      lines: ownerThreadLines(all),
    });
  }
  for (const r of listed) {
    const thread = threads.get(r.runId as string);
    // An item the viewer can't see isn't listed to them; the check keeps it so.
    if (thread?.itemIds.includes(r.id)) out.set(r.id, thread);
  }
  return out;
}

/** How a called run stands, as its call's row keeps it: waiting until the run that called it read its end. */
function callStatus(rowStatus: string, record: OwnerCallRecord): OwnerCallStatus | "waiting" {
  if (record.outcome) return record.outcome.status;
  return rowStatus === "waiting" ? "waiting" : record.test ? "test" : "waiting";
}

/** An item as a list sends it, with its run's conversation when it is part of one. */
export function withOwnerThread<T extends { id: string }>(
  item: T,
  threads: ReadonlyMap<string, OwnerThread>,
): T & { ownerThread?: OwnerThread } {
  const thread = threads.get(item.id);
  return thread ? { ...item, ownerThread: thread } : item;
}

async function resolverNames(tx: Tx, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((v): v is string => v !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await tx
    .select({ id: appUser.id, name: appUser.name })
    .from(appUser)
    .where(inArray(appUser.id, wanted));
  return new Map(rows.flatMap((r) => (r.name ? [[r.id, r.name] as const] : [])));
}

/** A question's lookups in words: the record type as its connector names it, and the tool. */
function lookupWords(
  platform: Registries,
  payload: unknown,
): NonNullable<OwnerThreadItem["lookups"]> {
  return readOwnerLookups(payload).map((l) => {
    const spec = platform.tools.get(l.tool)?.spec;
    // A connector's tool names its connector, or is named under it (`testkit.query`), as a
    // change's card reads it (`changeDisplay`).
    const manifest = platform.connectors.get(
      spec?.connector ?? l.tool.split(".")[0] ?? l.tool,
    )?.manifest;
    return {
      entity: spec?.entity ? entityWords(spec.entity, manifest?.permissionEntities) : null,
      source: manifest?.name ?? null,
      count: l.count,
    };
  });
}

/** The change as its card is titled: the tool's own line for people, else the item's title. */
function changeWhat(platform: Registries, row: InboxRow): string {
  const tool = isPlainObject(row.payload) ? row.payload.tool : undefined;
  const line =
    typeof tool === "string" ? platform.tools.get(tool)?.spec.display?.description : undefined;
  return line ? pickLocalized(line) : plainTitle(row);
}

/**
 * What came of a change: waiting while its card is open; declined on a no; on a yes, made once
 * its external action is done, not made if it failed or was refused, else approved (in its undo
 * window, or a test run's, which writes nothing).
 */
function changeStatus(row: InboxRow, actions: Map<string, string>): OwnerChangeStatus {
  if (row.status === "open") return "waiting";
  if (row.status === "expired") return "not_made";
  const approved = isPlainObject(row.resolution) && row.resolution.approved === true;
  if (!approved) return "declined";
  const actionId = isPlainObject(row.payload) ? row.payload.actionId : undefined;
  const status = typeof actionId === "string" ? actions.get(actionId) : undefined;
  if (status === "done") return "made";
  if (status === "failed" || status === "rejected") return "not_made";
  return "approved";
}
