// The owner's call of another process (ARCHITECTURE §10.26, build stage 4): the shapes the
// engine, the API and the screens share.

import { describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/locale";
import { OWNER_THREAD_WORDS, ownerThreadText } from "../i18n/owner-thread";
import { TIMELINE_WORDS } from "../i18n/timeline";
import {
  OWNER_CALL_STATUSES,
  OWNER_CALL_TRIGGER,
  ownerCallAnswer,
  ownerCallEventType,
  ownerCallName,
  ownerCallProcessId,
  readOwnerCall,
  triggerOutputFields,
} from "./call";
import { type OwnerThreadItem, ownerThreadLines } from "./thread";

describe("the owner's call", () => {
  it("names a process by its agent and workflow", () => {
    expect(ownerCallProcessId("ledger", "create-account")).toBe("ledger/create-account");
    expect(ownerCallName({ agentName: "Ledger", workflowName: "Create an account" })).toBe(
      "Create an account on Ledger",
    );
  });

  it("reads the calling run from the called run's trigger, and nothing from any other", () => {
    expect(
      readOwnerCall({
        type: "handoff",
        [OWNER_CALL_TRIGGER]: { runId: "r1", nodeId: "n:owner:1:call" },
      }),
    ).toEqual({ runId: "r1", nodeId: "n:owner:1:call" });
    expect(readOwnerCall({ type: "handoff" })).toBeNull();
    expect(readOwnerCall(null)).toBeNull();
  });

  it("waits on an event named by the called run", () => {
    expect(ownerCallEventType("0192f-ab-cd")).toBe("ownercall-0192fabcd");
  });

  it("lists the fields of its input a called workflow reads, once each", () => {
    const wf = {
      steps: [
        { input: { name: "{{trigger.output.name}}", kind: "{{ trigger.output.type }}" } },
        { input: { again: "{{trigger.output.name}}", other: "{{trigger.from.agentSlug}}" } },
      ],
    };
    expect(triggerOutputFields(wf)).toEqual(["name", "type"]);
  });

  it("tells the owner what came of a call, as data", () => {
    expect(
      ownerCallAnswer("Create an account on Ledger", {
        status: "succeeded",
        output: { accountId: "92" },
        sources: ["rec-1"],
      }),
    ).toBe(
      'Create an account on Ledger ran and finished. What it gave: {"accountId":"92"}. Its sources: rec-1.',
    );
    expect(ownerCallAnswer("X", { status: "not_started", reason: "calls go at most 3 deep" })).toBe(
      "The call didn't start: calls go at most 3 deep.",
    );
    expect(ownerCallAnswer("X", { status: "failed", reason: "no such account type" })).toBe(
      "X ran and failed: no such account type.",
    );
    expect(ownerCallAnswer("X", { status: "test" })).toMatch(/nothing was started/);
  });

  it("is a line of the run's conversation, with no item of its own", () => {
    const items: OwnerThreadItem[] = [
      {
        id: "ask-1",
        part: "owner_ask",
        status: "resolved",
        title: "Before we try again",
        createdAt: "2026-11-28T10:00:00Z",
        resolvedAt: "2026-11-28T10:05:00Z",
        resolution: { approved: true, answer: "Use a liability account" },
        payload: { question: "Which account?" },
        resolvedByName: "Ana",
      },
      {
        id: "step-run-9",
        part: "owner_call",
        status: "resolved",
        title: "Create an account on Ledger",
        createdAt: "2026-11-28T10:06:00Z",
        resolvedAt: null,
        resolution: null,
        payload: null,
        resolvedByName: null,
        call: { process: "Create an account", agent: "Ledger", status: "succeeded" },
      },
    ];
    const lines = ownerThreadLines(items);
    expect(lines.map((l) => l.kind)).toEqual(["asked", "answered", "called"]);
    expect(lines[2]).toMatchObject({
      itemId: "step-run-9",
      process: "Create an account",
      agent: "Ledger",
      status: "succeeded",
    });
  });

  it("has its words in every language, for every status", () => {
    for (const locale of LOCALES) {
      for (const status of [...OWNER_CALL_STATUSES, "waiting"] as const) {
        expect(TIMELINE_WORDS[locale].ownerCall("P", status)).toContain("P");
        const said = ownerThreadText(
          {
            kind: "called",
            at: "2026-11-28T00:00:00Z",
            itemId: "s1",
            process: "P",
            agent: "Ledger",
            status,
          },
          "Pia",
          locale,
        );
        expect(said).toContain("Pia");
        expect(said).toContain("P");
      }
      expect(TIMELINE_WORDS[locale].processOn("Create an account", "Ledger")).toMatch(
        /^Create an account \S+ Ledger$/,
      );
      expect(OWNER_THREAD_WORDS[locale].called).toBeTypeOf("function");
    }
    expect(
      ownerThreadText(
        {
          kind: "called",
          at: "2026-11-28T00:00:00Z",
          itemId: "s1",
          process: "Create an account",
          agent: "Ledger",
          status: "succeeded",
        },
        "Pia",
      ),
    ).toBe("Pia started Create an account on Ledger: done");
  });
});
