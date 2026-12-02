// The Inbox keeps itself current (owner, 2026-12-02): before the notification pass counts what
// waits, the client's open items nobody can act on any more close as `expired`: an approval whose
// run ended, "could not finish its work" once the agent has finished a run since, and a go-live
// sign-off for an agent no longer waiting for one. What still waits, and the operator's items, stay.

import { FINDING_SUBJECT, GO_LIVE_SUBJECT } from "@countersign/core";
import { agent, agentVersion, inboxItem, run, withTenant } from "@countersign/db";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type ApiHarness, createApiHarness, testBundle } from "./api.test-helper";
import { tidyInbox } from "./notify/tidy";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const h = await createApiHarness();
afterAll(() => h?.close());

describe.skipIf(!h)("the Inbox closes what nobody can act on any more", () => {
  const H = h as ApiHarness;
  const owner = H.t.db;
  const A = () => H.A.tenantId;
  const ids = {} as Record<string, string>;
  const day = (d: number) => new Date(Date.UTC(2026, 11, d, 10));

  async function addAgent(slug: string, stage: "trial" | "signoff" | "live") {
    const [a] = await owner
      .insert(agent)
      .values({ tenantId: A(), kind: "client", slug, name: slug, stage, runStatus: "active" })
      .returning();
    const [v] = await owner
      .insert(agentVersion)
      .values({
        tenantId: A(),
        agentId: a?.id as string,
        version: 1,
        bundle: testBundle(slug),
        bundleHash: `hash-${slug}`,
        status: "live",
        authorType: "operator",
      })
      .returning();
    return { agentId: a?.id as string, versionId: v?.id as string };
  }

  async function addRun(
    x: { agentId: string; versionId: string },
    status: "waiting" | "succeeded" | "failed" | "cancelled",
    finishedAt: Date | null = null,
  ) {
    const [r] = await owner
      .insert(run)
      .values({
        tenantId: A(),
        agentId: x.agentId,
        agentVersionId: x.versionId,
        workflowSlug: "main",
        mode: "live",
        status,
        trigger: { type: "manual" },
        startedAt: day(1),
        finishedAt,
      })
      .returning();
    return r?.id as string;
  }

  async function addItem(values: Partial<typeof inboxItem.$inferInsert>) {
    const [i] = await owner
      .insert(inboxItem)
      .values({
        tenantId: A(),
        kind: "approval",
        title: "An item",
        payload: {},
        assigneeRole: "client_admin",
        ...values,
      })
      .returning();
    return i?.id as string;
  }

  beforeAll(async () => {
    const clerk = await addAgent("tidy-clerk", "live");
    const waitingRun = await addRun(clerk, "waiting");
    const endedRun = await addRun(clerk, "cancelled", day(2));
    ids.waitingApproval = await addItem({ runId: waitingRun, title: "Still waits" });
    ids.endedApproval = await addItem({ runId: endedRun, title: "Its run ended" });
    ids.endedChange = await addItem({ runId: endedRun, kind: "external_action" });
    // A request on an ended run stays: a take-over still means something after the run.
    ids.endedRequest = await addItem({ runId: endedRun, kind: "request" });
    // The operator's own items are theirs to decide.
    ids.operatorItem = await addItem({ runId: endedRun, assigneeRole: "operator" });

    // "Could not finish its work": closed once the agent finished a run since; not before.
    const finding = (agentId: string, createdAt: Date) =>
      addItem({
        kind: "review",
        subjectType: FINDING_SUBJECT,
        subjectId: agentId,
        payload: { finding: { kind: "run_failed", occurrences: 1 } },
        createdAt,
      });
    ids.fixedFinding = await finding(clerk.agentId, day(3));
    await addRun(clerk, "succeeded", day(4));
    const broken = await addAgent("tidy-broken", "live");
    await addRun(broken, "succeeded", day(2));
    ids.stillBroken = await finding(broken.agentId, day(3));

    // Go-live sign-offs: closed once the agent isn't waiting for one.
    const waitingSignoff = await addAgent("tidy-signoff", "signoff");
    ids.signoffWaits = await addItem({
      subjectType: GO_LIVE_SUBJECT,
      subjectId: waitingSignoff.agentId,
    });
    ids.signoffDone = await addItem({ subjectType: GO_LIVE_SUBJECT, subjectId: clerk.agentId });
  });

  it("closes each kind by its rule, and nothing else", async () => {
    const closed = await withTenant(H.db, A(), (tx) => tidyInbox(tx, A()));
    expect(Object.fromEntries(closed)).toEqual({
      [ids.endedApproval as string]: "run_ended",
      [ids.endedChange as string]: "run_ended",
      [ids.fixedFinding as string]: "agent_ran_since",
      [ids.signoffDone as string]: "no_signoff_waiting",
    });
    const rows = await owner
      .select({ id: inboxItem.id, status: inboxItem.status })
      .from(inboxItem)
      .where(inArray(inboxItem.id, Object.values(ids)));
    const status = Object.fromEntries(rows.map((r) => [r.id, r.status]));
    for (const k of ["endedApproval", "endedChange", "fixedFinding", "signoffDone"]) {
      expect(status[ids[k] as string], k).toBe("expired");
    }
    for (const k of [
      "waitingApproval",
      "endedRequest",
      "operatorItem",
      "stillBroken",
      "signoffWaits",
    ]) {
      expect(status[ids[k] as string], k).toBe("open");
    }
    // A second pass finds nothing more.
    expect((await withTenant(H.db, A(), (tx) => tidyInbox(tx, A()))).size).toBe(0);
    // Another client's items are never touched.
    const [b] = await owner
      .select()
      .from(inboxItem)
      .where(eq(inboxItem.tenantId, H.B.tenantId))
      .limit(1);
    expect(b?.status ?? "open").not.toBe("expired");
  });
});
