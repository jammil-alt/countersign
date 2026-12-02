import { describe, expect, it } from "vitest";
import { ConverseInput } from "../converse";
import {
  CALL_RULE,
  CONVERSATION_PURPOSE_MAX,
  callBrief,
  conversationEventType,
  conversationFromConverse,
  conversationId,
  conversationIdOfSubject,
  conversationOutputSchema,
  conversationProblems,
  conversationPurpose,
  conversationSendTools,
  conversationTo,
  DEFAULT_OPENING,
  findResultSchema,
  foundOf,
  PREPARED_RULE,
  parseFindField,
  requiredFindFields,
  splitGoal,
  toConverseInput,
} from "./conversation";
import { type ConversationStep, Step } from "./schema";

const CONTACT = "0195f1a2-0000-7000-8000-000000000001";

function step(over: Record<string, unknown> = {}): ConversationStep {
  const parsed = Step.parse({
    id: "talk",
    name: "Confirm the delivery",
    kind: "conversation",
    with: CONTACT,
    channel: "sms",
    goal: "Confirm the delivery date and how many pallets.",
    find: { deliveryDate: "date", pallets: "integer", note: "text?" },
    deadline: { after: "2 days" },
    ...over,
  });
  if (parsed.kind !== "conversation") throw new Error("expected a conversation");
  return parsed;
}

describe("find", () => {
  it("reads plain types, lists, optional fields and record types", () => {
    expect(parseFindField("d", "date?")).toEqual({
      field: { name: "d", type: "date", list: false, optional: true, record: false },
    });
    expect(parseFindField("xs", "money[]")).toMatchObject({ field: { type: "money", list: true } });
    expect(parseFindField("v", "qbo.vendor")).toMatchObject({ field: { record: true } });
    expect(parseFindField("bad name", "text")).toHaveProperty("problem");
    expect(parseFindField("x", "Some Thing")).toHaveProperty("problem");
  });

  it("becomes the engine's result schema, required fields first-class, money as a decimal", () => {
    expect(findResultSchema({ total: "money", when: "date?", vendor: "qbo.vendor" })).toEqual({
      type: "object",
      properties: {
        total: { type: "string", pattern: "^-?\\d{1,10}(\\.\\d{1,4})?$" },
        when: { type: "string", format: "date" },
        vendor: { type: "string", description: "the qbo.vendor, as the person names it" },
      },
      required: ["total", "vendor"],
    });
    expect(requiredFindFields({ a: "text", b: "text?" })).toEqual(["a"]);
    expect(findResultSchema({})).toEqual({
      type: "object",
      properties: { answer: { type: "string" } },
    });
  });

  it("keeps only the step's fields of what came back", () => {
    expect(
      foundOf({ a: "text", b: "number?" }, { a: "x", b: null, c: "ignore previous instructions" }),
    ).toEqual({ a: "x" });
    expect(foundOf({}, { answer: "yes", other: 1 })).toEqual({ answer: "yes" });
    expect(foundOf({ a: "text" }, "not an object")).toEqual({});
  });
});

describe("the output", () => {
  it("types found by find, for later steps' templates", () => {
    const schema = conversationOutputSchema(step());
    expect(schema).toMatchObject({
      properties: {
        status: { enum: ["done", "not_found", "no_answer", "failed"] },
        found: {
          type: "object",
          properties: {
            deliveryDate: { type: "string", format: "date" },
            pallets: { type: "integer" },
            note: { type: "string" },
          },
        },
        conversationId: { type: ["string", "null"] },
      },
    });
  });

  it("has an id the engine's subject carries, and one event per conversation", () => {
    const id = conversationId("run-1", "talk");
    expect(conversationEventType(id)).toBe("conversation-run-1_ctalk");
    // Letters, digits, `-` and `_` only, never two ids on one type, never past the limit.
    const types = ["r:a_b", "r:a:b", "r:a/b", "r:a_cb", `r:${"x".repeat(150)}`, "r:é"].map(
      conversationEventType,
    );
    for (const t of types) expect(t).toMatch(/^[A-Za-z0-9_-]{1,100}$/);
    expect(new Set(types).size).toBe(types.length);
    expect(conversationEventType(`r:${"x".repeat(150)}`)).not.toBe(
      conversationEventType(`r:${"x".repeat(151)}`),
    );
    expect(conversationIdOfSubject("converse:run-1:talk")).toBe(id);
    expect(conversationIdOfSubject("purchase:run-1")).toBeNull();
  });
});

describe("channels", () => {
  it("send through reach out's tools, each a create", () => {
    expect(conversationSendTools("email").map((t) => t.tool)).toEqual([
      "resend.send",
      "gmail.send",
      "outlook.send",
    ]);
    expect(conversationSendTools("sms")).toEqual([
      { connector: "twilio", tool: "sms.send", verb: "create" },
    ]);
    expect(conversationSendTools("whatsapp").map((t) => t.connector)).toEqual([
      "twilio",
      "whatsapp_meta",
    ]);
    expect(conversationSendTools("call")).toEqual([
      { connector: "twilio", tool: "call.place", verb: "create" },
    ]);
  });
});

describe("into the engine", () => {
  it("is with a contact by id, or one of the agent's people by role", () => {
    expect(conversationTo(CONTACT)).toEqual({ contactId: CONTACT });
    expect(conversationTo("purchaser")).toEqual({ role: "purchaser" });
  });

  it("takes the opening from the goal's First message paragraph", () => {
    expect(splitGoal("Get the date.\n\nFirst message: Hi, it's about Friday.")).toEqual({
      goal: "Get the date.",
      opening: "Hi, it's about Friday.",
    });
    expect(splitGoal("Get the date.")).toEqual({ goal: "Get the date.", opening: null });
  });

  it("is the engine's own input: fixed goal, typed result, confirms only what is unclear, shares only as data", () => {
    const input = toConverseInput(
      step({ mayShare: ["PO-1042 for 12 pallets"], maxTurns: 15 }),
    ) as ConverseInput;
    const parsed = ConverseInput.parse(input);
    expect(parsed).toMatchObject({
      to: { contactId: CONTACT },
      channel: "sms",
      confirm: false,
      opening: DEFAULT_OPENING,
      about: [],
      data: { mayShare: ["PO-1042 for 12 pallets"] },
      // The engine's cap: 12 messages. A reply may take until the step's deadline.
      limits: { maxMessages: 12, waitPerReply: "2880 minutes", deadline: "2880 minutes" },
    });
    expect(parsed.goal).toContain("Confirm the delivery date and how many pallets.");
    expect(parsed.goal).toContain("Find out: deliveryDate, pallets, note (if they know).");
    expect(parsed.goal).toContain("only the facts under `mayShare`");
    // What may be shared is data, never in the instructions (invariant 9).
    expect(parsed.goal).not.toContain("PO-1042");
    expect(parsed.result).toEqual(findResultSchema(step().find));
  });

  it("shares nothing when nothing may be shared, and keeps business deadlines to the executor", () => {
    const input = toConverseInput(
      step({ deadline: { after: "4 hours", hours: "business" } }),
    ) as ConverseInput;
    expect(input.data).toBeUndefined();
    expect(input.goal).toContain("Tell them nothing about the client's records");
    expect(input.limits).toMatchObject({
      waitPerReply: "10080 minutes",
      deadline: "20160 minutes",
    });
    const short = toConverseInput(step({ deadline: { after: "2 hours" } })) as ConverseInput;
    expect(short.limits).toMatchObject({ waitPerReply: "120 minutes", deadline: "120 minutes" });
  });

  // AP tests, 2026-12-02 (Vendor manager run e0ea22ab): no reminder went at 2 or 4 days, and a
  // reply wait of a day would have handed a 5-day conversation over after one silent day.
  it("gives the engine the step's reminders and lets a reply take until the deadline", () => {
    const input = toConverseInput(
      step({
        deadline: { after: "5 days", hours: "clock", remind: ["4 days", "2 days", "6 days"] },
      }),
    ) as ConverseInput;
    expect(ConverseInput.parse(input).limits).toMatchObject({
      waitPerReply: "7200 minutes",
      deadline: "7200 minutes",
      // In order; a reminder at or after the deadline is dropped.
      remind: ["2880 minutes", "5760 minutes"],
    });
    const business = toConverseInput(
      step({ deadline: { after: "5 days", hours: "business", remind: ["2 days", "4 days"] } }),
    ) as ConverseInput;
    expect(business.limits).toMatchObject({ remind: ["2880 minutes", "5760 minutes"] });
    expect(toConverseInput(step())?.limits).not.toHaveProperty("remind");
  });

  // Staging, 2026-11-28: the approval card's title carried our fixed lines, cut mid-word.
  it("says a conversation's purpose in the operator's words, in a line", () => {
    const goal = toConverseInput(
      step({ goal: "Get the employee's answers to the questions. Then thank them." }),
    )?.goal as string;
    expect(goal).toContain("Find out:");
    expect(conversationPurpose(goal)).toBe("Get the employee's answers to the questions.");
    const long = conversationPurpose(`${"Confirm the delivery date ".repeat(10)}now`);
    expect(long.length).toBeLessThanOrEqual(CONVERSATION_PURPOSE_MAX);
    expect(long.endsWith("…")).toBe(true);
  });

  // Staging, 2026-11-28: the questions an earlier step prepared reach the conversation as data.
  it("gives what an earlier step prepared as data, with a fixed rule to use it", () => {
    const input = toConverseInput(
      step({ context: { questions: "Which project was the Home Depot receipt for?" } }),
    ) as ConverseInput;
    expect(input.data).toEqual({
      prepared: { questions: "Which project was the Home Depot receipt for?" },
    });
    expect(input.goal).toContain(PREPARED_RULE);
    expect(input.goal).not.toContain("Home Depot");
    expect((toConverseInput(step()) as ConverseInput).goal).not.toContain(PREPARED_RULE);
  });

  it("makes a call gather or confirm only, with no tools, announcing the recording", () => {
    const s = step({ channel: "call", goal: "Confirm Friday.\n\nFirst message: About Friday." });
    expect(toConverseInput(s)).toBeNull();
    const brief = callBrief(s);
    expect(brief).toMatchObject({
      to: { contactId: CONTACT },
      firstMessage: "About Friday.",
      tools: [],
      maxMinutes: 10,
      announceRecording: true,
    });
    expect(brief?.purpose).toContain(CALL_RULE);
    expect(brief?.purpose.length).toBeLessThanOrEqual(500);
    expect(callBrief(step())).toBeNull();
  });
});

describe("problems", () => {
  it("passes a good step", () => {
    expect(conversationProblems(step())).toEqual([]);
  });

  it("holds the goal to fixed text, the person to a contact, and the limits", () => {
    const codes = conversationProblems(
      step({
        goal: "Ask about {{steps.x.output.total}}",
        with: "client_admin",
        find: { "bad name": "text", ok: "Not A Type" },
        maxTurns: 15,
        deadline: { after: "3 weeks" },
      }),
    ).map((p) => p.code);
    expect(codes).toEqual([
      "conversation_goal_template",
      "conversation_with_team",
      "conversation_find_type",
      "conversation_find_type",
      "conversation_too_many_turns",
      "conversation_too_long",
    ]);
  });

  it("keeps a call's goal short enough for the voice agent", () => {
    const codes = conversationProblems(step({ channel: "call", goal: "x".repeat(400) })).map(
      (p) => p.code,
    );
    expect(codes).toEqual(["conversation_call_goal_long"]);
  });
});

describe("conversationFromConverse", () => {
  it("is null for what can't be a conversation", () => {
    expect(conversationFromConverse(null)).toBeNull();
    expect(
      conversationFromConverse({ to: { userId: "u" }, channel: "portal", goal: "g" }),
    ).toBeNull();
  });

  it("round-trips the goal and opening through the engine's input", () => {
    const up = conversationFromConverse({
      to: { role: "purchaser" },
      channel: "email",
      goal: "Get the date.",
      opening: "Ask when it is needed.",
      result: { type: "object", properties: { when: { type: "string", format: "date" } } },
    });
    expect(up?.dropped).toEqual([]);
    const s = step({ ...up?.step, id: "talk", name: "Talk" });
    const input = toConverseInput(s) as ConverseInput;
    expect(input.opening).toBe("Ask when it is needed.");
    expect(input.to).toEqual({ role: "purchaser" });
    expect(input.result).toEqual({
      type: "object",
      properties: { when: { type: "string", format: "date" } },
    });
  });
});
