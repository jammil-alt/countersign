// v0.13 W2-I: run oversight's decision schema, settings and words (docs/plan.md §1.54).

import { describe, expect, it } from "vitest";
import { z } from "zod";
import { routeFamily } from "../api/contract";
import { routes } from "../api/routes";
import { LOCALES } from "../i18n/locale";
import { OVERSIGHT_WORDS, oversightLine } from "../i18n/oversight";
import { isPlainObject } from "../json";
import { Step } from "../process/schema";
import { AgentDefinition } from "../schemas/agent";
import {
  askItemTitle,
  changedFields,
  fieldLabel,
  inventedIds,
  NEW_AGENT_OVERSIGHT,
  OversightSettings,
  oversightDefaults,
  oversightFingerprint,
  oversightFinishSchema,
  parseOversightDecision,
  reviewsFailures,
  stepPathOf,
} from "./decision";

const note = "The vendor name had a trailing space.";

describe("the decision schema", () => {
  it("takes each decision after a failure, with its note, sources and proposal", () => {
    for (const raw of [
      { action: "retry", after: "30 seconds", note, sources: [] },
      { action: "retry_with", input: { name: "Acme" }, note, sources: ["r1"] },
      { action: "ask", question: "Is the vendor Acme?", note, sources: [] },
      {
        action: "stop",
        note,
        sources: [],
        proposal: { summary: "Trim the vendor name", change: "Add a trim before the lookup" },
      },
    ]) {
      expect(parseOversightDecision(raw, "failed"), JSON.stringify(raw)).toMatchObject({
        ok: true,
      });
    }
  });

  it("refuses what §10.11's table doesn't allow: continue after a failure, retry at a checkpoint", () => {
    expect(parseOversightDecision({ action: "continue", note, sources: [] }, "failed")).toEqual({
      ok: false,
      reason: "continue is not allowed after a failed step",
    });
    expect(
      parseOversightDecision({ action: "retry", note, sources: [] }, "checkpoint"),
    ).toMatchObject({ ok: false });
    expect(
      parseOversightDecision({ action: "continue", note, sources: [] }, "checkpoint"),
    ).toMatchObject({ ok: true });
  });

  it("has no field for changing a step, an approval, a permission, a mode or a stage", () => {
    for (const extra of [
      { approval: { required: "not_required" } },
      { mode: "act" },
      { steps: [] },
      { skip: true },
      { stage: "live" },
      { permissions: { update: "auto" } },
    ]) {
      expect(
        parseOversightDecision({ action: "retry", note, sources: [], ...extra }, "failed").ok,
        JSON.stringify(extra),
      ).toBe(false);
    }
  });

  it("bounds the note, the wait and the question", () => {
    expect(parseOversightDecision({ action: "stop", note: "", sources: [] }, "failed").ok).toBe(
      false,
    );
    expect(
      parseOversightDecision({ action: "stop", note: "x".repeat(2001), sources: [] }, "failed").ok,
    ).toBe(false);
    expect(
      parseOversightDecision({ action: "retry", after: "2 hours", note, sources: [] }, "failed"),
    ).toEqual({ ok: false, reason: "a retry waits at most an hour" });
    expect(
      parseOversightDecision({ action: "retry", after: "1 hour", note, sources: [] }, "failed").ok,
    ).toBe(true);
    expect(parseOversightDecision({ action: "ask", note, sources: [] }, "failed").ok).toBe(false);
    expect(
      parseOversightDecision({ action: "retry_with", input: "Acme", note, sources: [] }, "failed")
        .ok,
    ).toBe(false);
  });

  it("offers the model one flat finish schema with only the cause's actions", () => {
    const schema = oversightFinishSchema("failed") as {
      type: string;
      properties: { action: { enum: string[] } };
      required: string[];
    };
    expect(schema.type).toBe("object");
    expect(schema.properties.action.enum).toEqual(["retry", "retry_with", "ask", "stop"]);
    expect(schema.required).toEqual(["action", "note", "sources"]);
  });
});

describe("oversight settings", () => {
  it("is absent on agents made before v0.13, and new agents review failures", () => {
    const def = {
      schemaVersion: 2,
      identity: { name: "A", role: "r", mission: "m" },
      kind: "functional",
      model: { id: "claude-sonnet-5-5" },
      instructions: "",
      skills: [],
    };
    expect(AgentDefinition.parse(def).oversight).toBeUndefined();
    expect(AgentDefinition.parse({ ...def, oversight: NEW_AGENT_OVERSIGHT }).oversight).toEqual({
      review: "failures",
      maxPerRun: 3,
      maxCostUsd: "0.25",
      // Round 4 D (§1.211): new agents verify their writes.
      verify: "writes",
    });
    expect(OversightSettings.safeParse({ review: "sometimes" }).success).toBe(false);
    expect(OversightSettings.safeParse({ review: "off", verify: "always" }).success).toBe(false);
    expect(OversightSettings.safeParse({ review: "all", approval: "off" }).success).toBe(false);
  });

  it("lets a skill or write step say off or always, and follows the agent otherwise", () => {
    const skill = Step.parse({
      id: "s",
      kind: "skill",
      name: "S",
      skill: "docs.extract",
      review: "always",
    });
    expect(skill.review).toBe("always");
    expect(
      Step.safeParse({ id: "a", kind: "write", name: "A", tool: "x.y", review: "never" }).success,
    ).toBe(false);
    const failures = OversightSettings.parse({ review: "failures" });
    const off = OversightSettings.parse({ review: "off" });
    expect(reviewsFailures(undefined, {})).toBe(false);
    expect(reviewsFailures(off, {})).toBe(false);
    expect(reviewsFailures(failures, {})).toBe(true);
    expect(reviewsFailures(failures, { review: "off" })).toBe(false);
    expect(reviewsFailures(undefined, { review: "always" })).toBe(true);
    expect(reviewsFailures(off, { review: "auto" })).toBe(false);
  });
});

describe("helpers", () => {
  it("finds the changed fields and names them for people", () => {
    expect(changedFields({ name: "Acme ", n: 1 }, { name: "Acme", n: 1 })).toEqual(["name"]);
    expect(changedFields({ a: 1 }, { a: 1, b: 2 })).toEqual(["b"]);
  });

  it("finds ids a corrected input names that the review was never shown", () => {
    const seen = JSON.stringify({
      input: { documentId: "doc_8f3a", vendorId: "v-1 " },
      earlier: "v-2",
    });
    // Reshaped: not in the data.
    expect(inventedIds({ documentId: "doc_8f3a" }, { documentId: "8f3a" }, {}, "")).toEqual([
      "8f3a",
    ]);
    expect(inventedIds({ documentId: "doc_8f3a" }, { documentId: "8f3a-0000" }, {}, seen)).toEqual([
      "8f3a-0000",
    ]);
    // Trimmed, or one the data holds: allowed.
    expect(inventedIds({ vendorId: "v-1 " }, { vendorId: "v-1" }, {}, seen)).toEqual([]);
    expect(inventedIds({ vendorId: "v-1 " }, { vendorId: "v-2" }, {}, seen)).toEqual([]);
    // A list of ids, and a field the schema marks as a document.
    expect(inventedIds({ documentIds: [] }, { documentIds: ["v-2", "x-9"] }, {}, seen)).toEqual([
      "x-9",
    ]);
    const schema = { properties: { file: { type: "string", "x-document": true } } };
    expect(inventedIds({ file: "a" }, { file: "b" }, schema, seen)).toEqual(["b"]);
    // Not an id: left to the other checks.
    expect(inventedIds({ name: "Acme " }, { name: "ACME Inc" }, {}, seen)).toEqual([]);
    expect(fieldLabel({ properties: { name: { title: "vendor name" } } }, "name")).toBe(
      "vendor name",
    );
    expect(fieldLabel({}, "vendorName")).toBe("vendor name");
    expect(fieldLabel(null, "due_date")).toBe("due date");
    // A field name is never looked up through the prototype.
    expect(fieldLabel({ properties: {} }, "__proto__")).toBe("proto");
    expect(fieldLabel({ properties: {} }, "constructor")).toBe("constructor");
  });

  it("fingerprints a proposal by agent, workflow and step, whatever its wording", () => {
    const a = oversightFingerprint({ agentId: "ag", workflowSlug: "wf", nodeId: "each:3:lookup" });
    const b = oversightFingerprint({ agentId: "ag", workflowSlug: "wf", nodeId: "each:7:lookup" });
    expect(a).toBe(b);
    expect(oversightFingerprint({ agentId: "ag", workflowSlug: "wf", nodeId: "other" })).not.toBe(
      a,
    );
    // An owner's suggestion keeps its fixed summary in its fingerprint.
    expect(
      oversightFingerprint({
        agentId: "ag",
        workflowSlug: "owner",
        nodeId: "s",
        summary: "Owner  Suggestion",
      }),
    ).toBe("oversight|ag|owner|s|owner suggestion");
    expect(stepPathOf("each:12:inner")).toBe("each:inner");
    expect(stepPathOf("use/inner")).toBe("use/inner");
  });
});

describe("the client's words", () => {
  it("has every line in all six languages", () => {
    for (const l of LOCALES) {
      const w = OVERSIGHT_WORDS[l];
      expect(w, l).toBeDefined();
      for (const line of [
        w.triedAgain,
        w.correctedField("x"),
        w.correctedInput,
        w.asked("Dana"),
        w.askedTeam,
        w.stopped,
        w.checked,
        w.askTitle("Find"),
        w.askCheckTitle("Read"),
      ]) {
        expect(line.trim().length, l).toBeGreaterThan(0);
      }
    }
  });

  it("says what happened in the platform's words", () => {
    expect(oversightLine("en", { action: "retry_with", field: "vendor name" })).toBe(
      "Corrected the vendor name and tried again",
    );
    expect(oversightLine("en", { action: "retry_with" })).toBe(
      "Corrected the input and tried again",
    );
    expect(oversightLine("en", { action: "retry" })).toBe("Tried again");
    expect(oversightLine("en", { action: "ask", askedName: "Dana" })).toBe("Asked Dana");
    expect(oversightLine("en", { action: "stop" })).toBe("Stopped");
    expect(oversightLine("es", { action: "retry" })).toBe("Se intentó de nuevo");
  });
});

describe("the portal never carries a decision", () => {
  /** Property names anywhere in a schema. */
  function fields(schema: z.ZodType): string[] {
    const found = new Set<string>();
    const visit = (node: unknown) => {
      if (Array.isArray(node)) {
        for (const n of node) visit(n);
        return;
      }
      if (!isPlainObject(node)) return;
      if (isPlainObject(node.properties))
        for (const k of Object.keys(node.properties)) found.add(k);
      for (const v of Object.values(node)) visit(v);
    };
    visit(z.toJSONSchema(schema, { io: "output", unrepresentable: "any" }));
    return [...found];
  }

  it("no portal route returns oversight_decision fields or model names", () => {
    const forbidden = new Set([
      "inputBefore",
      "inputAfter",
      "diagnosis",
      "proposal",
      "model",
      "models",
      "oversightDecision",
      "oversightNote",
    ]);
    const problems: string[] = [];
    for (const [name, r] of Object.entries(routes)) {
      if (routeFamily(r) !== "portal") continue;
      const bad = fields(r.response).filter((f) => forbidden.has(f));
      if (bad.length > 0) problems.push(`${name}: ${bad.join(", ")}`);
    }
    expect(problems).toEqual([]);
    // The timeline's oversight lines are plain strings.
    expect(routes.portalRun.response.shape.steps.element.shape.oversight).toBeDefined();
  });
});

// v0.25 (§10.26): `change` only where a review is given the writes it may propose.
describe("the owner's change", () => {
  const raw = {
    action: "change",
    tool: "qbo.account.create",
    input: { name: "Mastercard" },
    note: "The step books to an account that doesn't exist.",
    sources: [],
  };

  it("is refused unless offered, and parsed when it is", () => {
    expect(parseOversightDecision(raw, "failed")).toMatchObject({ ok: false });
    expect(
      parseOversightDecision(raw, "failed", [...oversightDefaults("failed"), "change"]),
    ).toMatchObject({ ok: true, decision: { action: "change", tool: "qbo.account.create" } });
  });

  it("puts `tool` in the finish tool only where change is offered", () => {
    const plain = oversightFinishSchema("failed") as { properties: Record<string, unknown> };
    expect(plain.properties.tool).toBeUndefined();
    expect((plain.properties.action as { enum: string[] }).enum).not.toContain("change");
    const offered = oversightFinishSchema("failed", [...oversightDefaults("failed"), "change"]) as {
      properties: Record<string, unknown>;
    };
    expect(offered.properties.tool).toBeDefined();
  });
});

// v0.26 (§10.26, build stage 3): `fix_flow` only where the executor offers a draft fix.
describe("the owner's draft fix to the flow", () => {
  const raw = {
    action: "fix_flow",
    fix: "Add a step that makes the missing account before the step that books to it.",
    note: "The plan has no path for a card account that doesn't exist yet.",
    sources: ["run-1"],
  };

  it("is refused unless offered, and parsed when it is, at a failure or a checkpoint", () => {
    expect(parseOversightDecision(raw, "failed")).toMatchObject({ ok: false });
    for (const cause of ["failed", "checkpoint"] as const) {
      expect(
        parseOversightDecision(raw, cause, [...oversightDefaults(cause), "fix_flow"]),
      ).toMatchObject({ ok: true, decision: { action: "fix_flow", fix: raw.fix } });
    }
    // Words are needed: an empty fix is no fix.
    expect(
      parseOversightDecision({ ...raw, fix: " " }, "failed", [
        ...oversightDefaults("failed"),
        "fix_flow",
      ]),
    ).toMatchObject({ ok: false });
  });

  it("puts `fix` in the finish tool only where fix_flow is offered", () => {
    const plain = oversightFinishSchema("failed") as { properties: Record<string, unknown> };
    expect(plain.properties.fix).toBeUndefined();
    expect((plain.properties.action as { enum: string[] }).enum).not.toContain("fix_flow");
    const offered = oversightFinishSchema("checkpoint", [
      ...oversightDefaults("checkpoint"),
      "fix_flow",
    ]) as { properties: Record<string, unknown> };
    expect(offered.properties.fix).toBeDefined();
    expect((offered.properties.action as { enum: string[] }).enum).toContain("fix_flow");
  });

  it("has the platform's words in every language", () => {
    for (const locale of LOCALES) {
      expect(oversightLine(locale, { action: "fix_flow" })).toBe(
        OVERSIGHT_WORDS[locale].draftedFix,
      );
      expect(OVERSIGHT_WORDS[locale].draftedFix).toMatch(/Mezonas/);
    }
  });
});

// v0.25 (§10.26, build stage 4): `call` only where the executor offers processes to call.
describe("the owner's call of another process", () => {
  const raw = {
    action: "call",
    process: "ledger/create-account",
    input: { name: "Employee reimbursements", type: "liability" },
    note: "The receipt books to a liability account nobody made; Ledger's process makes accounts.",
    sources: ["run-1"],
  };

  it("is refused unless offered, and parsed when it is, at a failure or a checkpoint", () => {
    expect(parseOversightDecision(raw, "failed")).toMatchObject({ ok: false });
    expect(oversightDefaults("failed")).not.toContain("call");
    for (const cause of ["failed", "checkpoint"] as const) {
      expect(
        parseOversightDecision(raw, cause, [...oversightDefaults(cause), "call"]),
      ).toMatchObject({ ok: true, decision: { action: "call", process: raw.process } });
    }
    const offered = [...oversightDefaults("failed"), "call"] as const;
    // A process is named, and its input is an object.
    expect(parseOversightDecision({ ...raw, process: " " }, "failed", offered)).toMatchObject({
      ok: false,
    });
    expect(parseOversightDecision({ ...raw, input: "x" }, "failed", offered)).toMatchObject({
      ok: false,
    });
  });

  it("puts `process` in the finish tool only where call is offered, other reviews unchanged", () => {
    const plain = oversightFinishSchema("failed") as { properties: Record<string, unknown> };
    expect(plain.properties.process).toBeUndefined();
    expect((plain.properties.input as { description: string }).description).toBe(
      "retry_with only: the whole corrected input for the step.",
    );
    const offered = oversightFinishSchema("failed", [...oversightDefaults("failed"), "call"]) as {
      properties: Record<string, unknown>;
    };
    expect(offered.properties.process).toBeDefined();
    expect((offered.properties.action as { enum: string[] }).enum).toContain("call");
    expect((offered.properties.input as { description: string }).description).toBe(
      "retry_with: the whole corrected input for the step; call: what the process is given.",
    );
    // With a change offered, its words are as they were before calls.
    const change = oversightFinishSchema("failed", [...oversightDefaults("failed"), "change"]) as {
      properties: Record<string, unknown>;
    };
    expect((change.properties.input as { description: string }).description).toBe(
      "retry_with: the whole corrected input for the step; change: the whole input for the tool.",
    );
  });

  it("has the platform's words in every language", () => {
    for (const locale of LOCALES) {
      expect(oversightLine(locale, { action: "call" })).toBe(OVERSIGHT_WORDS[locale].calledProcess);
    }
  });
});

describe("an owner's question over the limit (staging, R-bc155c)", () => {
  it("is cut at a word instead of throwing the decision away", () => {
    const question = `${"Should Dana's receipts be booked to a reimbursement account ".repeat(40)}or not?`;
    expect(question.length).toBeGreaterThan(2000);
    const parsed = parseOversightDecision(
      { action: "ask", question, note: "Unclear how to book it." },
      "checkpoint",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.decision.action !== "ask") return;
    expect(parsed.decision.question.length).toBeLessThanOrEqual(2000);
    expect(parsed.decision.question.endsWith("…")).toBe(true);
    expect(question.startsWith(parsed.decision.question.slice(0, -1))).toBe(true);
  });

  // Staging, 2026-11-30: a question that set out its options (a), (b), (c) lost the last at 500.
  it("keeps a long question whole, with its options", () => {
    const question = `Dana paid for this $276.08 receipt on her personal card. ${"How should I book it? ".repeat(20)}Or (c) book it differently?`;
    expect(question.length).toBeGreaterThan(500);
    const parsed = parseOversightDecision({ action: "ask", question, note: "n" }, "checkpoint");
    expect(parsed.ok && parsed.decision.action === "ask" && parsed.decision.question).toBe(
      question,
    );
  });

  it("titles the card with the question's first sentence, cut at a word", () => {
    expect(
      askItemTitle(
        'Before we go on from "Code each receipt"',
        "Dana paid for this $276.08 receipt on her card. How should I book it?",
      ),
    ).toBe(
      'Before we go on from "Code each receipt": Dana paid for this $276.08 receipt on her card.',
    );
    const long = askItemTitle('Before we try "Code" again', `${"word ".repeat(80)}end.`);
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith(" word…") || long.endsWith("word…")).toBe(true);
  });

  it("leaves a question within the limit as it is", () => {
    const parsed = parseOversightDecision(
      { action: "ask", question: "  Which card?  ", note: "n" },
      "checkpoint",
    );
    expect(parsed.ok && parsed.decision.action === "ask" && parsed.decision.question).toBe(
      "Which card?",
    );
  });
});
