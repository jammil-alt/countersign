// Builds and step settings through the MCP server (docs/plan.md §1.34): a build drafted, talked
// through and changed with the Builder from Claude (its slow routes run through invokeRoute), and
// an agent's steps read, changed or restructured as a draft, and published with the two-step
// confirm, a first publish and a loosening change included (owner, 2026-11-30); the back office's
// other routes through ops_routes and ops_call.

import { generateEncryptionKey, TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import { readCopyFile, uuidv7 } from "@countersign/core";
import {
  agentVersion,
  appUser,
  auditEvent,
  build,
  document,
  inboxItem,
  run,
  skill,
  skillVersion,
  stepRun,
  tenant,
} from "@countersign/db";
import { FakeModel, type LlmRequest } from "@countersign/llm";
import { and, eq, like } from "drizzle-orm";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type ApiHarness,
  admin,
  createApiHarness,
  OPERATOR,
  testBundle,
  v5Workflow,
} from "./api.test-helper";
import { type DraftJobAnswer, draftJobRequest, MemoryDraftJobs } from "./build/draft-job";
import type { Bindings } from "./env";
import { callEnvLink } from "./env-link/link";
import type { EnvLinkService } from "./env-link/types";
import { memoryRateLimiter } from "./mcp/limits";
import type { McpDeps } from "./mcp/routes";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const ISSUER = "https://auth.mezonas.test";
const ORIGIN = "https://staging.mezonas.test";
const RESOURCE = `${ORIGIN}/mcp`;
const PASSWORD = "mcp-test-cookie-password-0123456789abcdef";
const WORKOS_OPERATOR = "user_operator";

const signing = await generateKeyPair("RS256");
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(signing.publicKey)), kid: "k1", alg: "RS256" }],
});
const clock = new Date("2026-11-24T12:00:00Z");
const model = new FakeModel();

// Mutable: a test switches on drafts in the background (`draftJobs`) and off again.
const mcpDeps: McpDeps = {
  authorizationServer: () => ({
    async discover() {
      return {
        metadata: {
          issuer: ISSUER,
          jwks_uri: `${ISSUER}/oauth2/jwks`,
          authorization_endpoint: `${ISSUER}/oauth2/authorize`,
          registration_endpoint: `${ISSUER}/oauth2/register`,
        },
        keys,
      };
    },
  }),
  audit: () => ({ async record() {} }),
  rateLimiter: () => memoryRateLimiter(10_000),
  now: () => clock,
};

const h = await createApiHarness({
  llm: model,
  env: {
    ENVIRONMENT: "staging",
    WORKOS_CLIENT_ID: "client_test",
    WORKOS_API_KEY: "sk_test",
    WORKOS_COOKIE_PASSWORD: PASSWORD,
    APP_ORIGIN: ORIGIN,
    WORKOS_AUTHKIT_DOMAIN: ISSUER,
  },
  mcp: mcpDeps,
});
afterAll(() => h?.close());

// ── The Builder's scripted answers (as build-draft-now.test.ts) ────────────────────────────────

const DESCRIPTION =
  "When someone asks, fix the amount on the record in the testkit. The client approves each change.";

const _update = {
  id: "update",
  name: "Update the record",
  checks: { approval: { required: "required" } },
  kind: "do",
  doneBy: "rules",
  uses: { type: "action", action: TESTKIT_UPDATE_TOOL },
  input: { id: "r1", amount: "12.00" },
};

const draftAnswer = () => ({
  toolUse: {
    name: "submit_draft",
    input: {
      summary: "It fixes the record's amount and asks the client first.",
      gaps: [],
      startFromTemplate: null,
      decisions: [
        {
          id: "approve-each",
          what: "The client approves each change to a record.",
          why: "The description says so.",
          kind: "assumption",
          risk: "high",
          category: "writes",
          stepId: "update",
        },
      ],
      bundle: {
        schemaVersion: 1,
        definition: {
          schemaVersion: 2,
          identity: { name: "Record fixer", role: "Records", mission: "Keep records right" },
          kind: "functional",
          model: { id: "claude-sonnet-5-5" },
          instructions: "Fix records when asked.",
          skills: [],
          permissions: { mode: "suggest_only" },
        },
        workflows: [
          {
            slug: "main",
            name: "Fix a record",
            workflow: {
              schemaVersion: 5,
              triggers: [{ id: "t", on: { type: "manual", input: {} } }],
              outputs: [{ id: "out-done", name: "Done", kind: "nothing" }],
              steps: [
                {
                  id: "update",
                  name: "Update the record",
                  checks: { approval: { required: "required" } },
                  kind: "do",
                  doneBy: "rules",
                  uses: { type: "action", action: TESTKIT_UPDATE_TOOL },
                  input: { id: "r1", amount: "12.00" },
                },
                { id: "end", kind: "end", name: "Done", outputs: ["out-done"] },
              ],
            },
          },
        ],
      },
    },
  },
});

const editProposal = (amount: string) => ({
  toolUse: {
    name: "submit_build_turn",
    input: {
      chips: [],
      items: [],
      text: `I'd set the amount to ${amount} on the update step.`,
      proposal: {
        summary: `Set the amount on “Update the record” to ${amount}`,
        action: {
          do: "edit_draft",
          request: `On “Update the record”, set the amount to ${amount}.`,
        },
      },
    },
  },
});

type Draft = { workflows: { workflow: { steps: Record<string, unknown>[] } }[] };
function setsAmount(amount: string) {
  return (req: LlmRequest) => {
    const content = req.messages[0]?.content as string;
    const start = content.indexOf("<current_bundle>") + "<current_bundle>".length;
    const d = JSON.parse(content.slice(start, content.indexOf("</current_bundle>"))) as Draft;
    const step = d.workflows[0]?.workflow.steps[0] as { input: { amount: string } } | undefined;
    if (step) step.input.amount = amount;
    return {
      toolUse: { name: "submit_turn", input: { text: `Set it to ${amount}.`, bundle: d } },
    };
  };
}

describe.skipIf(!h)("MCP builds and step settings", () => {
  const H = h as ApiHarness;
  let bearer = "";
  let nextId = 1;
  const asDev: ApiHarness["call"] = async (...args) => {
    const env = H.env as { ENVIRONMENT?: string };
    env.ENVIRONMENT = "development";
    try {
      return await H.call(...args);
    } finally {
      env.ENVIRONMENT = "staging";
    }
  };

  async function tool(name: string, args: Record<string, unknown> = {}) {
    const res = await H.app.request(
      "/mcp",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: nextId++,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      },
      H.env,
    );
    expect(res.status).toBe(200);
    const result = j(await res.json()).result as {
      content: { type: string; text?: string }[];
      isError?: boolean;
    };
    const text = result.content.map((c) => c.text ?? "").join("\n");
    return {
      text,
      isError: result.isError === true,
      data: () => {
        const m = /<untrusted-data source="[^"]+">\n([\s\S]*)\n<\/untrusted-data>/.exec(text);
        if (!m?.[1]) throw new Error(`no data block in: ${text}`);
        return j(JSON.parse(m[1]));
      },
    };
  }
  const ok = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await tool(name, args);
    expect(r.isError, r.text).toBe(false);
    return r;
  };
  const token = (text: string) => /confirm_token "([^"]+)"/.exec(text)?.[1] as string;

  let clientAgent = "";

  beforeAll(async () => {
    await H.t.db
      .update(appUser)
      .set({ workosUserId: WORKOS_OPERATOR })
      .where(eq(appUser.id, H.operator));
    const now = Math.floor(clock.getTime() / 1000);
    bearer = await new SignJWT({ sid: "session_x" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(ISSUER)
      .setAudience(RESOURCE)
      .setSubject(WORKOS_OPERATOR)
      .setIssuedAt(now - 5)
      .setExpirationTime(now + 3600)
      .sign(signing.privateKey);

    // A client agent in client A: a template forked there, bound and published.
    await asDev(admin("a"), "POST", "/api/connections/testkit/authorize");
    const tpl = await asDev(OPERATOR, "POST", "/api/ops/templates", {
      slug: "records-clerk",
      bundle: testBundle(),
    });
    const tid = j(tpl.json).agent.id;
    await asDev(
      OPERATOR,
      "POST",
      `/api/ops/agents/${tid}/versions/${j(tpl.json).version.id}/publish`,
    );
    const fork = await asDev(OPERATOR, "POST", `/api/ops/templates/${tid}/fork`, {
      clientId: H.A.tenantId,
    });
    clientAgent = j(fork.json).agent.id;
    await asDev(OPERATOR, "PATCH", `/api/ops/agents/${clientAgent}/operation`, {
      bindings: { testkit: H.A.connectionId },
    });
    const pub = await asDev(
      OPERATOR,
      "POST",
      `/api/ops/agents/${clientAgent}/versions/${j(fork.json).version.id}/publish`,
    );
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
  });

  it("lists the build and agent tools, and none that reaches the client test, QA or go live", async () => {
    const res = await H.app.request(
      "/mcp",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/list" }),
      },
      H.env,
    );
    const tools = j(await res.json()).result.tools as {
      name: string;
      description?: string;
      inputSchema: unknown;
    }[];
    const names = tools.map((t) => t.name);
    for (const n of [
      "builds_list",
      "build_get",
      "build_start",
      "build_say",
      "build_proposal",
      "build_draft_now",
      "build_tests",
      "build_try",
      "sandbox_upload",
      "sandbox_upload_link",
      "build_stop",
      "agents_list",
      "agent_steps",
      "agent_step_update",
      "agent_edit",
      "agent_publish",
      "agent_export",
      "ops_routes",
      "ops_call",
    ]) {
      expect(names).toContain(n);
    }
    expect(names.filter((n) => /client_test|qa|go_live|activate|release|rollback/.test(n))).toEqual(
      [],
    );
    // Owner, 2026-12-04: build_try takes the run's test people, each with its own tick.
    const tryIt = tools.find((t) => t.name === "build_try");
    expect(JSON.stringify(tryIt?.inputSchema)).toContain("testPeople");
    expect(JSON.stringify(tryIt?.inputSchema)).toContain("confirmExternal");
    // Owner (2026-11-27): a build moves only to its draft here; from there it is published.
    const move = tools.find((t) => t.name === "build_move");
    expect(JSON.stringify(move?.inputSchema)).not.toContain("client_test");
    expect(move?.description).not.toMatch(/POC/i);
    expect(JSON.stringify(move?.inputSchema)).toContain('"enum":["draft"]');
    for (const to of ["poc", "client_test", "qa", "fitgap"]) {
      expect(await tool("build_move", { id: clientAgent, to })).toMatchObject({ isError: true });
    }
  });

  // Owner, 2026-11-28: a test invoice made outside Mezonas goes into the Sandbox from here, quietly
  // (as Try it's upload), then build_try runs it; no other client takes a file this way.
  it("uploads a test file to the Sandbox, quietly, and to no other client", async () => {
    await H.t.db
      .update(tenant)
      .set({
        settings: { connectors_offered: ["testkit"], approvals: { undoSeconds: 0 }, sandbox: true },
      })
      .where(eq(tenant.id, H.B.tenantId));
    const pdf = btoa("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
    const files = [{ filename: "northfork-nf-45102.pdf", contentBase64: pdf }];
    const up = await ok("sandbox_upload", { client: H.B.tenantId, files });
    const results = up.data().results as {
      kind: string;
      created: boolean;
      document: { id: string } | null;
    }[];
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: "document", created: true });
    const id = results[0]?.document?.id as string;
    const [row] = await H.t.db.select().from(document).where(eq(document.id, id));
    expect(row).toMatchObject({ tenantId: H.B.tenantId, mimeType: "application/pdf" });
    expect(row?.meta).toMatchObject({ via: "try" });
    // The same bytes again: the first document back.
    const again = (await ok("sandbox_upload", { client: H.B.tenantId, files })).data().results as {
      created: boolean;
      document: { id: string };
    }[];
    expect(again[0]).toMatchObject({ created: false, document: { id } });
    // A real client is refused, as the back office's upload is.
    const real = await tool("sandbox_upload", { client: H.A.tenantId, files });
    expect(real.isError).toBe(true);
    expect(real.text).toContain("not_sandbox");
    // Base64 only.
    const bad = await tool("sandbox_upload", {
      client: H.B.tenantId,
      files: [{ filename: "x.pdf", contentBase64: "not base64!" }],
    });
    expect(bad.isError).toBe(true);
    // Sentry MEZONAS-API-15: base64's characters at a length atob refuses are a 400, not a 500.
    const short = await tool("sandbox_upload", {
      client: H.B.tenantId,
      files: [{ filename: "x.pdf", contentBase64: `${pdf}A` }],
    });
    expect(short.isError).toBe(true);
    expect(short.text).toContain("base64 cut short");

    // Owner, 2026-12-02: a file too large for base64 in a call goes to a link, as it is.
    const link = (await ok("sandbox_upload_link", { client: H.B.tenantId })).data() as {
      url: string;
    };
    const path = new URL(link.url).pathname;
    const post = (to: string) => {
      const form = new FormData();
      form.append(
        "files",
        new File(["%PDF-1.4\n2 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"], "rts-240871.pdf", {
          type: "application/pdf",
        }),
      );
      return H.app.request(to, { method: "POST", body: form }, H.env);
    };
    const res = await post(path);
    expect(res.status).toBe(200);
    const posted = ((await res.json()) as { results: { document: { id: string } | null }[] })
      .results;
    const linked = posted[0]?.document?.id as string;
    const [stored] = await H.t.db.select().from(document).where(eq(document.id, linked));
    expect(stored).toMatchObject({ tenantId: H.B.tenantId, mimeType: "application/pdf" });
    expect(stored?.meta).toMatchObject({ via: "try" });
    // A changed link opens nothing, and a real client gets no link.
    expect((await post(`${path.slice(0, -2)}xx`)).status).toBe(404);
    const realLink = await tool("sandbox_upload_link", { client: H.A.tenantId });
    expect(realLink.isError).toBe(true);
    expect(realLink.text).toContain("not_sandbox");
  });

  it("builds an agent with the Builder: start, draft, a proposal agreed, its steps read", async () => {
    let r = await ok("build_start", { kind: "agent", title: "Record fixer" });
    const id = r.data().build.id as string;
    expect(r.data().build.phase).toBe("intake");
    expect((await ok("builds_list")).data().builds.map((b: { id: string }) => b.id)).toContain(id);

    // A slow route (the Builder drafting) through the MCP server, audited as the MCP's.
    model.push(draftAnswer());
    r = await ok("build_draft_now", { id, description: DESCRIPTION });
    let b = r.data();
    expect(b.build.phase).toBe("draft");
    expect(b.draft.problems).toEqual([]);
    expect(b.decisions).toMatchObject([{ id: "approve-each", risk: "high" }]);
    const audited = await H.t.db
      .select({ action: auditEvent.action })
      .from(auditEvent)
      .where(like(auditEvent.action, "mcp POST /api/ops/builds/:id/draft-now"));
    expect(audited.length).toBeGreaterThan(0);

    // The Builder proposes, the operator agrees, the draft changes.
    model.push(editProposal("20.00"));
    r = await ok("build_say", { id, text: "What would you fix?" });
    const proposed = r.data().messages.find((m: { proposal?: unknown }) => m.proposal);
    expect(proposed.proposal.state).toBe("proposed");
    model.push(setsAmount("20.00"));
    r = await ok("build_proposal", { id, message: proposed.id, decide: "agree" });
    b = r.data();
    expect(b.messages.find((m: { id: string }) => m.id === proposed.id).proposal.state).toBe(
      "agreed",
    );

    // The draft is an agent: its steps and their settings, checks included (a v5 Do, the step
    // model the Builder drafts in).
    r = await ok("agent_steps", { agent: b.draft.agentId });
    const steps = r.data();
    expect(steps.version.live).toBe(false);
    expect(steps.workflows[0].steps[0].settings).toMatchObject({
      name: "Update the record",
      kind: "do",
      input: { amount: "20.00" },
      checks: { approval: { required: "required" } },
    });

    // A decision looked at; an item added.
    r = await ok("build_decision", { id, decision: "approve-each", status: "confirmed" });
    expect(r.data().decisions[0].status).toBe("confirmed");
    r = await ok("build_item", { id, title: "Ask who signs over 5,000" });
    expect(r.data().openItems.map((i: { title: string }) => i.title)).toContain(
      "Ask who signs over 5,000",
    );

    // Never published: its first publish is offered here too, with the confirm.
    r = await ok("agent_publish", { agent: b.draft.agentId });
    expect(r.text).toContain("first publish");
    expect(r.data().from).toBeNull();

    // Owner, 2026-12-04: a try with test people is a test run of the draft: it needs the workflow
    // and the trigger's payload.
    expect(
      await tool("build_try", { id, testPeople: [{ email: "me@realmail.co" }] }),
    ).toMatchObject({ isError: true });

    // Stopping takes two calls.
    r = await ok("build_stop", { id, reason: "Testing the MCP" });
    expect(r.text).toContain("Preview, nothing changed yet");
    expect((await ok("build_get", { id })).data().build.status).toBe("open");
    r = await ok("build_stop", { id, reason: "Testing the MCP", confirm_token: token(r.text) });
    expect(r.data().build.status).toBe("stopped");
  });

  // Staging, 2026-11-28: drafting took the Builder longer than the MCP client waits; the call was
  // dropped mid-draft and the build was left in its draft with no agent, refusing every retry.
  it("drafts in the background where it can, and the draft lands after the call has answered", async () => {
    const jobs = new MemoryDraftJobs();
    mcpDeps.draftJobs = () => jobs;
    try {
      let r = await ok("build_start", { kind: "agent", title: "Record fixer, in the background" });
      const id = r.data().build.id as string;
      r = await ok("build_draft_now", { id, description: DESCRIPTION });
      expect(r.text).toContain("Drafting in the background");
      expect(r.data().build.phase).toBe("intake");
      expect(jobs.started).toHaveLength(1);
      expect(jobs.started[0]).toMatchObject({ buildId: id, description: DESCRIPTION });

      // A request from outside never reaches the job's route, whatever it sends.
      const outside = await H.app.request(
        "/internal/build-draft",
        { method: "POST", body: JSON.stringify(jobs.started[0]) },
        H.env,
      );
      expect(outside.status).toBe(404);
      // A job for someone who isn't an operator here drafts nothing.
      const stranger = await H.app.request(
        draftJobRequest({ buildId: id, userId: "00000000-0000-4000-8000-0000000000ff" }),
        undefined,
        H.env,
      );
      expect(((await stranger.json()) as DraftJobAnswer & { code?: string }).code).toBe(
        "unknown_user",
      );
      expect((await ok("build_get", { id })).data().build.phase).toBe("intake");

      // The job's own request drafts it, as the operator who asked.
      model.push(draftAnswer());
      const ran = await H.app.request(
        draftJobRequest(jobs.started[0] as NonNullable<(typeof jobs.started)[0]>),
        undefined,
        H.env,
      );
      expect((await ran.json()) as DraftJobAnswer).toEqual({ ok: true });
      const b = (await ok("build_get", { id })).data();
      expect(b.build.phase).toBe("draft");
      expect(b.draft.agentId).toBeTruthy();

      // Once it has its draft, a second is refused before anything is started.
      const again = await tool("build_draft_now", { id });
      expect(again.isError).toBe(true);
      expect(again.text).toContain("already has its draft");
      expect(jobs.started).toHaveLength(1);
    } finally {
      delete mcpDeps.draftJobs;
    }
  });

  // Staging, 2026-11-28: a draft took the Builder 6 minutes; a retry meanwhile was told "already
  // has its draft", and the conversation's Builder claimed to be drafting.
  it("says a draft is still being written, drafts again one abandoned, and says when an edit had nothing to edit", async () => {
    let r = await ok("build_start", { kind: "agent", title: "Record fixer, stuck" });
    const id = r.data().build.id as string;
    // A draft being written: in its draft, with no agent yet.
    await H.t.db.update(build).set({ phase: "draft" }).where(eq(build.id, id));
    const writing = await tool("build_draft_now", { id, description: DESCRIPTION });
    expect(writing.isError).toBe(true);
    expect(writing.text).toContain("still being written");

    // The Builder offers an edit to a draft that isn't there: its words aren't left to stand.
    model.push(editProposal("20.00"));
    r = await ok("build_say", { id, text: "Please draft the agent now." });
    const last = r.data().messages.at(-1) as { role: string; text: string; proposal?: unknown };
    expect(last.role).toBe("builder");
    expect(last.text).toContain("That change wasn't made: there is no draft yet to change.");
    expect(last.proposal).toBeUndefined();

    // Abandoned: nothing written to the build for longer than a draft takes.
    await H.t.db
      .update(build)
      .set({ updatedAt: new Date(Date.now() - 21 * 60_000) })
      .where(eq(build.id, id));
    model.push(draftAnswer());
    r = await ok("build_draft_now", { id, description: DESCRIPTION });
    const b = r.data();
    expect(b.build.phase).toBe("draft");
    expect(b.draft.agentId).toBeTruthy();
  });

  it("reads a client agent's steps, changes one as a draft, and publishes it with a confirm", async () => {
    let r = await ok("agents_list", { client: H.A.tenantId });
    expect(r.data().map((a: { id: string }) => a.id)).toContain(clientAgent);

    r = await ok("agent_steps", { agent: clientAgent, step: "update" });
    expect(r.data().steps[0].settings).toMatchObject({
      kind: "do",
      uses: { type: "action" },
      input: { id: "r1", amount: "12.00" },
      checks: { approval: { required: "required" } },
    });

    // A step's kind stays; turning approval off is saved and named.
    r = await tool("agent_step_update", {
      agent: clientAgent,
      step: "update",
      set: { kind: "person" },
    });
    expect(r.text).toContain("use_agent_edit");
    r = await ok("agent_step_update", {
      agent: clientAgent,
      step: "update",
      set: { "checks.approval.required": "not_required" },
    });
    expect(r.data().loosens).toEqual(['turns approval off on "Update the record"']);

    // A setting changed: a draft; live keeps running.
    r = await ok("agent_step_update", {
      agent: clientAgent,
      step: "update",
      set: {
        "input.amount": "14.50",
        "checks.approval.required": "required",
        "checks.approval.approvers": [{ who: "client_admin" }],
      },
    });
    const saved = r.data();
    expect(saved.errors).toEqual([]);
    expect(saved.step.settings).toMatchObject({
      input: { amount: "14.50" },
      checks: { approval: { required: "required", approvers: [{ who: "client_admin" }] } },
    });
    const live = await asDev(OPERATOR, "GET", `/api/ops/agents/${clientAgent}`);
    expect(j(live.json).agent.liveVersionId).not.toBe(saved.version.id);

    // Publish: preview, then confirm with the token.
    r = await ok("agent_publish", { agent: clientAgent });
    expect(r.text).toContain("Preview, nothing changed yet");
    expect(r.data().to.id).toBe(saved.version.id);
    const t = token(r.text);
    r = await ok("agent_publish", { agent: clientAgent, confirm_token: t });
    expect(r.data().version.id).toBe(saved.version.id);
    const after = await asDev(OPERATOR, "GET", `/api/ops/agents/${clientAgent}`);
    expect(j(after.json).agent.liveVersionId).toBe(saved.version.id);
    expect((await tool("agent_publish", { agent: clientAgent, confirm_token: t })).isError).toBe(
      true,
    );
    expect(
      (
        await H.t.db
          .select({ id: auditEvent.id })
          .from(auditEvent)
          .where(
            and(
              eq(auditEvent.action, "mcp POST /api/ops/agents/:id/versions/:vid/publish"),
              eq(auditEvent.outcome, "ok"),
            ),
          )
      ).length,
    ).toBe(1);
  });

  // Staging, 2026-11-27: a step's AI text changed here was saved without being stored behind the
  // step, so the version still pinned the old text (or none). It is stored and pinned now, as the
  // workflow builder's save does.
  it("stores AI written in a step it changes, and pins that version in the draft", async () => {
    const workflow = v5Workflow([
      {
        id: "s_check",
        kind: "do",
        name: "Check the receipt",
        doneBy: "ai",
        input: {},
        ai: { text: "Say whether the receipt is complete." },
        output: [{ name: "complete", type: "yes_no", required: true }],
      },
    ]);
    const bundle = testBundle("MCP receipt checker");
    bundle.workflows = [
      {
        ...(bundle.workflows[0] as (typeof bundle.workflows)[number]),
        slug: "check",
        name: "Check",
        workflow,
      },
    ];
    const made = await asDev(OPERATOR, "POST", "/api/ops/templates", {
      slug: "mcp-receipt-checker",
      bundle,
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const id = j(made.json).agent.id as string;
    const pinsOf = async (versionId: string) => {
      const [row] = await H.t.db
        .select({ bundle: agentVersion.bundle })
        .from(agentVersion)
        .where(eq(agentVersion.id, versionId));
      if (!row) throw new Error(`no version ${versionId}`);
      return (row.bundle as { definition: { skills: { skill: string }[] } }).definition.skills
        .map((s) => s.skill)
        .filter((s) => s.startsWith("custom:step-"));
    };
    const textOf = async (pin: string) => {
      const [ref, version] = pin.replace("custom:", "").split("@") as [string, string];
      const [row] = await H.t.db
        .select({ definition: skillVersion.definition })
        .from(skillVersion)
        .innerJoin(skill, eq(skill.id, skillVersion.skillId))
        .where(and(eq(skill.slug, ref), eq(skillVersion.version, Number(version))));
      return JSON.stringify(row?.definition ?? null);
    };

    let r = await ok("agent_step_update", {
      agent: id,
      step: "s_check",
      set: { "ai.text": "Say whether the receipt has a date and a total." },
    });
    const first = await pinsOf(r.data().version.id);
    expect(first).toHaveLength(1);
    expect(await textOf(first[0] as string)).toContain("has a date and a total");

    r = await ok("agent_step_update", {
      agent: id,
      step: "s_check",
      set: { "ai.text": "Say whether the receipt has a merchant." },
    });
    const second = await pinsOf(r.data().version.id);
    expect(second).toHaveLength(1);
    expect(second[0]).not.toBe(first[0]);
    expect(await textOf(second[0] as string)).toContain("has a merchant");
  });

  it("refuses a token for an older draft, and a draft whose approval off the client's connection doesn't allow", async () => {
    await ok("agent_step_update", {
      agent: clientAgent,
      step: "update",
      set: { "input.amount": "15.00" },
    });
    let r = await ok("agent_publish", { agent: clientAgent });
    const stale = token(r.text);
    await ok("agent_step_update", {
      agent: clientAgent,
      step: "update",
      set: { "input.amount": "16.00" },
    });
    r = await tool("agent_publish", { agent: clientAgent, confirm_token: stale });
    expect(r.text).toContain("confirm_mismatch");

    // Saved and named, but the validator still holds it (invariant 8): the connection requires
    // approval for updates, and the agent only suggests.
    r = await ok("agent_edit", {
      agent: clientAgent,
      ops: [{ op: "set", step: "update", set: { "checks.approval.required": "not_required" } }],
    });
    const draft = r.data().version;
    expect(r.data().errors.map((e: { code: string }) => e.code)).toEqual([
      "approval_required_by_connection",
      "approval_needs_act",
    ]);
    r = await tool("agent_publish", { agent: clientAgent });
    expect(r.text).toContain("invalid_bundle");
    // AP tests, 2026-12-02: the problems come with it, each with where it is.
    expect(r.text).toMatch(/\n- [^\n]*update › checks\.approval\.required: /);
    // And a test run of the draft says the same, not only that it doesn't validate.
    const run = await tool("ops_call", {
      route: "opsTestRun",
      params: { id: clientAgent, vid: draft.id },
      body: { workflow: "main" },
    });
    expect(run.text).toContain("invalid_bundle");
    expect(run.text).toMatch(/\n- [^\n]*checks\.approval\.required: /);
  });

  it("restructures an agent with agent_edit: adds, moves and removes steps, and lets it act", async () => {
    const bundle = testBundle("MCP shaper");
    bundle.workflows = [
      {
        ...(bundle.workflows[0] as (typeof bundle.workflows)[number]),
        slug: "shape",
        name: "Shape",
        workflow: v5Workflow([
          {
            id: "s_a",
            kind: "do",
            name: "First",
            doneBy: "ai",
            input: {},
            ai: { text: "Say yes." },
            output: [{ name: "ok", type: "yes_no", required: true }],
          },
        ]),
      },
    ];
    const made = await asDev(OPERATOR, "POST", "/api/ops/templates", {
      slug: "mcp-shaper",
      bundle,
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const id = j(made.json).agent.id as string;
    const second = {
      id: "s_b",
      kind: "do",
      name: "Second",
      doneBy: "ai",
      input: {},
      ai: { text: "Say no." },
      output: [{ name: "ok", type: "yes_no", required: true }],
    };

    let r = await ok("agent_edit", {
      agent: id,
      ops: [
        { op: "add", step: second },
        { op: "move", step: "s_b", at: { before: "s_a" } },
        { op: "set", step: "s_a", set: { name: "Then" } },
        { op: "set_agent", set: { "definition.permissions.mode": "act" } },
      ],
    });
    expect(r.text).toContain("added Second (s_b)");
    expect(r.data().loosens).toContain("moves the agent to act");
    r = await ok("agent_steps", { agent: id });
    expect(
      r
        .data()
        .workflows[0].steps.map((s: { settings: { id: string; name: string } }) => [
          s.settings.id,
          s.settings.name,
        ]),
    ).toEqual([
      ["s_b", "Second"],
      ["s_a", "Then"],
      ["end", "Done"],
    ]);

    // A step id is never used twice; a missing anchor is said; remove takes it away.
    r = await tool("agent_edit", { agent: id, ops: [{ op: "add", step: second }] });
    expect(r.text).toContain("duplicate_id");
    r = await tool("agent_edit", {
      agent: id,
      ops: [{ op: "move", step: "s_b", at: { after: "nope" } }],
    });
    expect(r.text).toContain("not_found");
    // Sentry MEZONAS-API-1A: a fork added without its paths' steps is refused, and the op after it
    // never meets it (it threw a TypeError walking the workflow).
    r = await tool("agent_edit", {
      agent: id,
      ops: [
        {
          op: "add",
          step: {
            id: "s_f",
            kind: "fork",
            name: "Which way",
            paths: [{ id: "p1", name: "One", when: {} }],
            otherwise: { steps: [] },
          },
        },
        { op: "add", step: { ...second, id: "s_c" } },
      ],
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("path p1 has no steps list");
    r = await ok("agent_edit", { agent: id, ops: [{ op: "remove", step: "s_b" }] });
    r = await ok("agent_steps", { agent: id });
    expect(r.data().workflows[0].steps).toHaveLength(2);

    // Its first publish, here, says it lets the agent act before it is confirmed.
    r = await ok("agent_publish", { agent: id });
    expect(r.text).toContain("first publish");
    expect(r.text).toContain("It loosens: it moves the agent to act");
    r = await ok("agent_publish", { agent: id, confirm_token: token(r.text) });
    const live = await asDev(OPERATOR, "GET", `/api/ops/agents/${id}`);
    expect(j(live.json).agent.liveVersionId).toBe(r.data().version.id);
  });

  // Staging, 2026-12-02 (Sandbox AP intake): a trigger changed by a dotted path into the triggers
  // list turned the list into an object, and the workflow no longer read in the step model.
  it("changes a workflow's trigger with set_workflow, by a dotted path into the list", async () => {
    const bundle = testBundle("MCP intake");
    bundle.workflows = [
      {
        ...(bundle.workflows[0] as (typeof bundle.workflows)[number]),
        slug: "intake",
        name: "Intake",
        workflow: v5Workflow(
          [
            {
              id: "s_a",
              kind: "do",
              name: "First",
              doneBy: "ai",
              input: {},
              ai: { text: "Say yes." },
              output: [{ name: "ok", type: "yes_no", required: true }],
            },
          ],
          {
            triggers: [
              {
                id: "trg-mail",
                on: { type: "message", channels: ["email"], from: { relationships: ["employee"] } },
              },
            ],
          },
        ),
      },
    ];
    const made = await asDev(OPERATOR, "POST", "/api/ops/templates", {
      slug: "mcp-intake",
      bundle,
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const id = j(made.json).agent.id as string;
    const triggers = async () =>
      (await ok("agent_steps", { agent: id })).data().workflows[0].triggers;

    const wanted = ["employee", "vendor", "other"];
    await ok("agent_edit", {
      agent: id,
      ops: [{ op: "set_workflow", set: { "workflow.triggers.0.on.from.relationships": wanted } }],
    });
    expect(JSON.stringify(await triggers())).toContain(JSON.stringify(wanted));

    // A trigger the step model can't read is refused, saying where and why: a message trigger
    // needs its `from`, and a relationship is one of the directory's.
    let bad = await tool("agent_edit", {
      agent: id,
      ops: [{ op: "set_workflow", set: { "workflow.triggers.0.on.from": null } }],
    });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("at triggers.0.on.from");
    bad = await tool("agent_edit", {
      agent: id,
      ops: [{ op: "set_workflow", set: { "workflow.triggers.0.on.from.relationships": ["boss"] } }],
    });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("at triggers.0.on.from.relationships.0");
    expect(JSON.stringify(await triggers())).toContain(JSON.stringify(wanted));
  });

  // Hand off and wait (owner, 2026-12-01; docs/ap-agents-plan.md §5.1).
  it("sets a hand-off to wait for the reply with agent_edit", async () => {
    const bundle = testBundle("MCP waiter");
    bundle.workflows = [
      {
        ...(bundle.workflows[0] as (typeof bundle.workflows)[number]),
        slug: "wait",
        name: "Wait",
        workflow: v5Workflow([]),
      },
    ];
    const made = await asDev(OPERATOR, "POST", "/api/ops/templates", {
      slug: "mcp-waiter",
      bundle,
    });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    const id = j(made.json).agent.id as string;
    const hand = {
      id: "s_hand",
      kind: "handoff",
      name: "Set up the vendor",
      to: { agent: "vendor-manager", step: "s_match" },
      input: { vendorName: "{{trigger.vendor}}" },
    };
    await ok("agent_edit", {
      agent: id,
      ops: [
        { op: "add", step: hand, at: { before: "end" } },
        { op: "set", step: "s_hand", set: { wait: { after: "14 days", ifNoAnswer: "proceed" } } },
      ],
    });
    let r = await ok("agent_steps", { agent: id });
    const step = r
      .data()
      .workflows[0].steps.find((s: { settings: { id: string } }) => s.settings.id === "s_hand");
    expect(step.settings.wait).toEqual({ after: "14 days", ifNoAnswer: "proceed" });
    // A wait that isn't a duration is refused.
    r = await tool("agent_edit", {
      agent: id,
      ops: [{ op: "set", step: "s_hand", set: { "wait.after": "soon" } }],
    });
    expect(r.text).toContain("invalid_workflow");
  });

  it("finds and calls the back office's routes: reads at once, draft writes at once, others with a confirm", async () => {
    let r = await ok("ops_routes", { find: "pause" });
    const pause = r.data().find((x: { name: string }) => x.name === "opsPause");
    expect(pause).toMatchObject({ method: "POST", confirm: true });
    // Not an agent's: billing and operators are read only, their writes not here.
    r = await ok("ops_routes", {});
    const names = r.data().map((x: { name: string }) => x.name);
    expect(names).toContain("opsCreateTemplate");
    expect(names).not.toContain("opsCreateClient");
    r = await ok("ops_routes", { route: "opsCreateClientAgent" });
    expect(r.data().body.properties.slug).toBeTruthy();

    // A read.
    r = await ok("ops_call", { route: "opsAgent", params: { id: clientAgent } });
    expect(r.data().agent.id).toBe(clientAgent);

    // A draft write: at once.
    r = await ok("ops_call", {
      route: "opsCreateClientAgent",
      params: { id: H.A.tenantId },
      body: { slug: "mcp-from-scratch", name: "From scratch", bundle: testBundle("From scratch") },
    });
    expect(r.data().agent.name).toBe("From scratch");

    // Any other write: a preview and a token, then done once.
    const area = { route: "opsAgentArea", params: { id: clientAgent }, body: { area: null } };
    r = await ok("ops_call", area);
    expect(r.text).toContain("Preview, nothing changed yet");
    const t = token(r.text);
    r = await ok("ops_call", { ...area, confirm_token: t });
    expect(r.data().agentId).toBe(clientAgent);
    expect((await tool("ops_call", { ...area, confirm_token: t })).isError).toBe(true);

    // Owner, 2026-11-30: a persona's reply needs no confirm in the Sandbox; an inbox item is
    // answered as the person from here only there.
    r = await ok("ops_routes", { route: "opsPersonaReply" });
    expect(r.data()).toMatchObject({ confirm: true, noConfirmInSandbox: true });
    const resolve = await tool("ops_call", {
      route: "opsResolveInbox",
      params: { id: crypto.randomUUID() },
      body: { decision: "approve" },
    });
    expect(resolve.text).toContain("sandbox_only");

    for (const route of ["opsCreateClient", "drop_tables"]) {
      const out = await tool("ops_call", { route, body: {} });
      expect(out.isError).toBe(true);
      expect(out.text).toContain("not_found");
    }
  });

  // Staging, 2026-12-01: an item with a long payload (shortened in the answer) and a tax id
  // (redacted) is answered with the fingerprint given beside it, never recomputed.
  it("gives each inbox item its fingerprint, which answers it however long its payload", async () => {
    await H.t.db
      .update(tenant)
      .set({ settings: { sandbox: true } })
      .where(eq(tenant.id, H.B.tenantId));
    const [item] = await H.t.db
      .insert(inboxItem)
      .values({
        tenantId: H.B.tenantId,
        kind: "review",
        title: "Check the new vendor",
        assigneeRole: "operator",
        payload: { check: { taxId: "12-3456789", notes: "n".repeat(3000) } },
      })
      .returning();
    if (!item) throw new Error("no item");
    let r = await ok("inbox_list", { client: H.B.tenantId });
    const listed = r.data().items.find((i: { id: string }) => i.id === item.id);
    expect(listed.payload).toMatchObject({ truncated: true });
    expect(listed.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    r = await ok("ops_call", {
      route: "opsInbox",
      query: { client: H.B.tenantId, assigned: "all" },
    });
    const viaCall = r.data().items.find((i: { id: string }) => i.id === item.id);
    expect(viaCall.fingerprint).toBe(listed.fingerprint);
    expect(JSON.stringify(r.data())).not.toContain("12-3456789");

    r = await ok("ops_call", {
      route: "opsResolveInbox",
      params: { id: item.id },
      body: { decision: "approve", fingerprint: listed.fingerprint },
    });
    expect(r.text).toContain("done");
    const [after] = await H.t.db.select().from(inboxItem).where(eq(inboxItem.id, item.id));
    expect(after?.status).not.toBe("open");
  });

  // Owner, 2026-12-01: a run is cancelled from here on staging, with the two-step confirm; the
  // production server doesn't offer it.
  it("cancels a run through ops_call outside production only, with the confirm", async () => {
    let r = await ok("ops_routes", { route: "opsCancelRun" });
    expect(r.data()).toMatchObject({ method: "POST", write: true, confirm: true });
    const cancel = { route: "opsCancelRun", params: { id: crypto.randomUUID() } };
    r = await ok("ops_call", cancel);
    expect(r.text).toContain("Preview, nothing changed yet");
    // Confirmed, it reaches the back office's route: no such run here.
    const done = await tool("ops_call", { ...cancel, confirm_token: token(r.text) });
    expect(done.isError).toBe(true);
    expect(done.text).toContain("not_found");
    expect(done.text).not.toContain("no such route here");

    const env = H.env as { ENVIRONMENT?: string };
    env.ENVIRONMENT = "production";
    try {
      const out = await tool("ops_call", cancel);
      expect(out.isError).toBe(true);
      expect(out.text).toContain("no such route here");
      r = await ok("ops_routes", { find: "cancel" });
      expect(r.data().map((x: { name: string }) => x.name)).not.toContain("opsCancelRun");
    } finally {
      env.ENVIRONMENT = "staging";
    }
  });

  // Owner, 2026-11-30: a step's address (what is live there) and a run's step, found and changed.
  it("finds a step by its address and a run's step by its reference, and changes the step by address", async () => {
    const tail = (id: string) => id.replace(/-/g, "").slice(-6);
    const address = `A-${tail(clientAgent)}/1`;
    let r = await ok("lookup", { ref: address });
    expect(r.text).toContain("Step 1 of");
    expect(r.data()).toMatchObject({
      address,
      version: { live: true },
      workflow: { slug: "fix-record" },
      step: { id: "update", number: "1", settings: { kind: "do" } },
    });
    // Another client's code with this agent's: no such agent there.
    expect(
      (await tool("lookup", { ref: `C-${tail(H.B.tenantId)}/A-${tail(clientAgent)}/1` })).text,
    ).toContain("not_found");
    expect((await tool("lookup", { ref: "orders/1" })).text).toContain("invalid_address");

    // A failed run: its step 1, as it ran.
    const live = (await asDev(OPERATOR, "GET", `/api/ops/agents/${clientAgent}`)).json;
    const [ran] = await H.t.db
      .insert(run)
      .values({
        tenantId: H.A.tenantId,
        agentId: clientAgent,
        agentVersionId: j(live).agent.liveVersionId,
        workflowSlug: "fix-record",
        mode: "live",
        trigger: { type: "manual", payload: {} },
        status: "failed",
        error: { reason: "the record was locked" },
      })
      .returning();
    await H.t.db.insert(stepRun).values({
      tenantId: H.A.tenantId,
      runId: ran?.id as string,
      nodeId: "update",
      nodeType: "do",
      status: "failed",
    });
    const ref = `R-${tail(ran?.id as string)}/1`;
    r = await ok("lookup", { ref });
    expect(r.data()).toMatchObject({
      reference: ref,
      run: { status: "failed" },
      step: { id: "update", number: "1", address },
      attempts: [expect.objectContaining({ nodeId: "update", status: "failed" })],
    });

    // Changed by its address: a draft of that client's agent.
    r = await ok("agent_step_update", { address, set: { "input.amount": "17.25" } });
    expect(r.data().step.settings.input).toMatchObject({ amount: "17.25" });
  });

  it("exports an agent to storage: the answer is a link and a summary, and the stored file reads", async () => {
    const r = await ok("agent_export", { agent: clientAgent });
    const out = r.data();
    // The file itself never comes back through the tool.
    expect(out.agents).toHaveLength(1);
    expect(out.bundle).toBeUndefined();
    expect(JSON.stringify(out)).not.toContain('"workflows"');
    expect(out.downloadUrl).toContain("/api/files/");
    const res = await H.app.request(new URL(out.downloadUrl).pathname, {}, H.env);
    expect(res.status).toBe(200);
    const text = await res.text();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    expect([...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")).toBe(
      out.hash,
    );
    const read = await readCopyFile(JSON.parse(text));
    expect(read.refusals).toEqual([]);
    expect(read.file?.agents[0]?.agentId).toBe(clientAgent);
  });

  // The send-up file through the tools without a link: inline gives it, file takes it.
  describe("send-up file without a link", () => {
    let file: Record<string, unknown>;

    it("agent_export with inline answers the whole file beside the link", async () => {
      const r = await ok("agent_export", { agent: clientAgent, inline: true });
      const block = /source="mezonas:agent_export_file">\n([\s\S]*?)\n<\/untrusted-data>/.exec(
        r.text,
      );
      expect(block?.[1]).toBeTruthy();
      file = JSON.parse(block?.[1] as string);
      const read = await readCopyFile(file);
      expect(read.refusals).toEqual([]);
      expect(read.file?.agents[0]?.agentId).toBe(clientAgent);
      // The link stays, and the summary has no file in it.
      expect(r.text).toContain("/api/files/");
      expect(r.text).not.toContain('"file":');
      // Without inline, the answer has no file.
      const plain = await ok("agent_export", { agent: clientAgent });
      expect(plain.text).not.toContain("agent_export_file");
    });

    it("agent_import with file lands drafts", async () => {
      // As if it came from another environment: an agent that isn't here yet.
      const sent = JSON.parse(JSON.stringify(file));
      sent.agents[0].agentId = uuidv7();
      sent.agents[0].slug = "sent-up-clerk";
      const r = await ok("agent_import", { file: sent, client: H.A.tenantId });
      expect(r.text).toContain("Imported as drafts");
      expect(r.data().agents).toMatchObject([{ slug: "sent-up-clerk", landed: "new" }]);
    });

    it("refuses url and file together, or neither, for agent_import and agent_pull", async () => {
      const url = "https://staging.mezonas.test/api/files/x";
      for (const [name, words] of [
        ["agent_import", "exactly one of url and file"],
        ["agent_pull", "exactly one of url, file and agent"],
      ] as const) {
        const both = await tool(name, { url, file });
        expect(both.isError, name).toBe(true);
        expect(both.text).toContain(words);
        const neither = await tool(name, {});
        expect(neither.isError, name).toBe(true);
        expect(neither.text).toContain(words);
      }
      const all = await tool("agent_pull", { agent: clientAgent, url });
      expect(all.isError).toBe(true);
      expect(all.text).toContain("exactly one of url, file and agent");
    });
  });

  // docs/environment-link-plan.md: agent_send, and agent_pull by a production agent's id, over the
  // production link. Production is this app called as production (what EnvLink runs).
  describe("over the production link", () => {
    const KEY = "link-key-".repeat(5);
    const env = () => H.env as Partial<Bindings>;
    const production = () => {
      const { PRODUCTION: _none, ...rest } = H.env;
      return {
        ...rest,
        ENVIRONMENT: "production",
        ENV_LINK_KEY: KEY,
        ENCRYPTION_KEY: generateEncryptionKey(),
      } as Bindings;
    };
    const fake: EnvLinkService = {
      clients: (a) => callEnvLink(H.app, production(), undefined, "clients", a),
      import: (a) => callEnvLink(H.app, production(), undefined, "import", a),
      export: (a) => callEnvLink(H.app, production(), undefined, "export", a),
    };

    it("answers link_off where it isn't set up", async () => {
      for (const [name, args] of [
        ["agent_send", { agent: clientAgent, client: H.B.tenantId }],
        ["agent_pull", { agent: clientAgent }],
      ] as const) {
        const r = await tool(name, args);
        expect(r.isError, name).toBe(true);
        expect(r.text).toContain("link_off");
      }
    });

    it("sends an agent to a production client as drafts, and pulls one by its id", async () => {
      env().PRODUCTION = fake;
      env().ENV_LINK_KEY = KEY;
      try {
        const sent = await ok("agent_send", { agent: clientAgent, client: H.B.tenantId });
        expect(sent.text).toContain("Imported as drafts in production");
        expect(sent.data().clientId).toBe(H.B.tenantId);
        expect(sent.data().agents[0]).toMatchObject({ landed: "new" });
        expect(sent.data().publish.versions).toHaveLength(1);

        const pulled = await ok("agent_pull", { agent: clientAgent });
        expect(pulled.data().client.name).toBe("Client A, from production");
        expect(pulled.data().agents.length).toBeGreaterThan(0);
      } finally {
        delete env().PRODUCTION;
        delete env().ENV_LINK_KEY;
      }
    });
  });

  // docs/environments-plan.md §2: with the flow lock on, the MCP's calls reach the same refusals.
  it("refuses agent_edit's flow changes under the flow lock and lets step settings through", async () => {
    const bundle = testBundle("MCP locked");
    const made = await asDev(OPERATOR, "POST", "/api/ops/templates", {
      slug: "mcp-locked",
      bundle,
    });
    const id = j(made.json).agent.id as string;
    const first = bundle.workflows[0]?.workflow.steps[0]?.id as string;
    const env = (h as NonNullable<typeof h>).env;
    env.AGENT_FLOW_LOCK = "on";
    try {
      const added = await tool("agent_edit", {
        agent: id,
        ops: [{ op: "add", step: { id: "s_x", kind: "wait", name: "Wait", for: "1 hour" } }],
      });
      expect(added.isError).toBe(true);
      expect(added.text).toContain("flow_locked");
      const settings = await ok("agent_step_update", {
        agent: id,
        step: first,
        set: { name: "Renamed" },
      });
      expect(settings.text).toContain("Saved v");
      const mode = await ok("agent_edit", {
        agent: id,
        ops: [{ op: "set_agent", set: { "definition.permissions.mode": "act" } }],
      });
      expect(mode.text).toContain("Saved v");
    } finally {
      delete env.AGENT_FLOW_LOCK;
    }
  });
});
