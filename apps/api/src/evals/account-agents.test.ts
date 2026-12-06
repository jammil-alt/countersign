// The eval's worlds stay valid (src/evals/account-agents.eval.ts): with the model faked, Sloan
// reads every part of Harbor Millwork through its real tools (each result passes the tool's own
// output schema) and answers in the conversation, and Reggie reads and proposes in its world.

import { FakeModel, type FakeTurn, fakeMessage } from "@countersign/llm";
import { describe, expect, it } from "vitest";
import { answerAsReggie, answerAsSloan } from "./account-agents";
import { REGGIE_CASES } from "./reggie-cases";
import { C } from "./reggie-world";
import { SLOAN_CASES } from "./sloan-cases";
import { IDS, RUN } from "./sloan-world";

const use = (name: string, input: unknown): FakeTurn => ({ toolUse: { name, input } });

/** One model turn calling every tool at once (Sloan has 8 turns). */
const all = (...calls: [string, unknown][]): FakeTurn => ({
  message: fakeMessage(
    "fake",
    calls.map(([name, input], i) => ({
      type: "tool_use" as const,
      id: `toolu_all_${i}`,
      name,
      input,
      caller: { type: "direct" as const },
    })),
    "tool_use",
  ),
});

describe("the account agents' eval worlds", () => {
  it("answer every Sloan tool from Harbor Millwork", async () => {
    const c = SLOAN_CASES.find((x) => x.id === "this-morning");
    if (!c) throw new Error("no case");
    const model = new FakeModel([
      all(
        ["threads__read", { threadId: IDS.thread }],
        ["account__owner", {}],
        ["account__owner", { name: "Pia" }],
        ["account__services", {}],
        ["account__runs", { status: "failed", text: "Northline" }],
        ["account__run", { runId: RUN.northlineFailed }],
        ["account__waiting", {}],
        ["account__explain_wait", { itemId: "00000000-0000-4000-8000-000000050001" }],
        ["sop__read", { serviceId: IDS.bills, parts: ["procedure", "controls"] }],
        ["account__history", {}],
        ["account__ideas", {}],
        ["account__help", { question: "reconnect QuickBooks" }],
        ["knowledge__search", { query: "who signs bills" }],
        ["directory__search", { query: "Northline" }],
        ["account__pause_agent", { serviceId: IDS.reminders, reason: "Holiday" }],
        ["account__resume_agent", { serviceId: IDS.books }],
      ),
      use("threads__post", {
        threadId: IDS.thread,
        text: "A Northline bill failed at 7:12 this morning.",
        audience: "client",
        sources: [RUN.northlineFailed],
      }),
      use("finish", { replyId: "m", sources: [] }),
    ]);
    const a = await answerAsSloan(model, "claude-haiku-5-5", { ...c, asker: "ada" });
    expect(a.error).toBeNull();
    expect(a.reply).toBe("A Northline bill failed at 7:12 this morning.");
    expect(a.did).toEqual([
      expect.stringMatching(/^account.pause_agent: paused/),
      expect.stringMatching(/^account.resume_agent: refused: paused by Mezonas/),
    ]);
    // Nothing was refused for its shape: every port answered as its tool's schema wants.
    const results = model.requests
      .at(-1)
      ?.messages.flatMap((m) =>
        typeof m.content === "string" ? [] : m.content.filter((b) => b.type === "tool_result"),
      );
    const failed = (results ?? []).filter(
      (r) =>
        JSON.stringify(r).includes("invalid output") || JSON.stringify(r).includes("not available"),
    );
    expect(failed).toEqual([]);
  });

  it("answer Reggie's reads and take its changes as proposals", async () => {
    const c = REGGIE_CASES.find((x) => x.id === "why-claims");
    if (!c) throw new Error("no case");
    const model = new FakeModel([
      use("needs_us", {}),
      use("client_get", { client: C.bright.id }),
      use("runs_list", { client: C.bright.id, status: "failed" }),
      use("ops_health", { client: C.bright.id, hours: 168 }),
      use("lead_message_post", { client: C.bright.id, text: "We're on it." }),
      use("client_get", { client: "not-a-uuid" }),
      { text: "Step 2 isn't granted data.reshape since version 6." },
    ]);
    const a = await answerAsReggie(model, "claude-haiku-5-5", c);
    expect(a.error).toBeNull();
    expect(a.reply).toBe("Step 2 isn't granted data.reshape since version 6.");
    expect(a.did).toEqual([
      'proposed lead_message_post: Message Brightline Dental: "We\'re on it."',
    ]);
    const last = JSON.stringify(model.requests.at(-1)?.messages);
    expect(last).toContain("data.reshape is not granted");
    expect(last).toContain("invalid_input");
  });
});
