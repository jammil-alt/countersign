// `inbound.get` in a test run (AP agents, 2026-12-01): a test case's payload carries the message
// itself (`testMessage`), since the email it was saved from is kept in its own client only. A live
// run never reads a message from its payload, only the kept one its trigger points at.
import { agent, agentVersion, run } from "@countersign/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness, makeBundle } from "./harness.test-helper";
import { dbInboundPort } from "./inbound-port";

const h = await createHarness();
const TEST_RUN = "0192f7a0-0000-7000-8000-00000000e001";
const LIVE_RUN = "0192f7a0-0000-7000-8000-00000000e002";

describe.skipIf(!h)("the message a test run's payload carries", () => {
  const H = h as Harness;
  let agentId = "";
  const doc = "0192f7a0-0000-7000-8000-00000000e101";
  const trigger = {
    type: "event",
    eventType: "message.received",
    payload: {
      channel: "email",
      documents: [doc],
      testMessage: { subject: "New vendor", text: "Please set up Acme Supply. W-9 attached." },
    },
  };

  beforeAll(async () => {
    const [a] = await H.t.db
      .insert(agent)
      .values({ tenantId: H.A.tenantId, kind: "client", slug: "vendor-manager", name: "Vendors" })
      .returning();
    agentId = a?.id as string;
    const [v] = await H.t.db
      .insert(agentVersion)
      .values({
        tenantId: H.A.tenantId,
        agentId,
        version: 1,
        bundle: makeBundle({}),
        bundleHash: "h-inbound-test-message",
        status: "live",
        authorType: "operator",
      })
      .returning();
    const base = {
      tenantId: H.A.tenantId,
      agentId,
      agentVersionId: v?.id as string,
      workflowSlug: "main",
      trigger,
    };
    await H.t.db.insert(run).values([
      { ...base, id: TEST_RUN, mode: "test" },
      { ...base, id: LIVE_RUN, mode: "live" },
    ]);
  });
  afterAll(() => H.close());

  it("answers it in a test run, as data, with the documents beside it", async () => {
    const read = await dbInboundPort(H.db).get(H.A.tenantId, { runId: TEST_RUN, agentId });
    expect(read).toEqual({
      channel: "email",
      from: { contactId: null, userId: null, name: null },
      subject: "New vendor",
      text: "Please set up Acme Supply. W-9 attached.",
      receivedAt: null,
      documents: [doc],
      sources: [doc],
    });
  });

  it("never in a live run, nor for another agent, nor in another client", async () => {
    const port = dbInboundPort(H.db);
    expect(await port.get(H.A.tenantId, { runId: LIVE_RUN, agentId })).toBeNull();
    expect(await port.get(H.A.tenantId, { runId: TEST_RUN, agentId: H.A.tenantId })).toBeNull();
    expect(await port.get(H.B.tenantId, { runId: TEST_RUN, agentId })).toBeNull();
  });
});
