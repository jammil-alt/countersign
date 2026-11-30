import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { changeModel, changeTarget } from "./change";
import { InboxCard, type InboxCardItem, isAccountChangeItem, recordSaveFacts } from "./InboxCard";

const CHANGE: InboxCardItem = {
  id: "00000000-0000-4000-8000-0000000f0001",
  kind: "external_action",
  title: "Change a record's name or amount. (testkit.record.update)",
  payload: {
    tool: "testkit.record.update",
    verb: "update",
    connector: "testkit",
    connectionId: "c1",
    input: { id: "r1", amount: "12.00", syncToken: "0" },
    before: { id: "r1", name: "Oak board", amount: "10.00", syncToken: "0" },
    stepId: "update",
    onReject: "stop",
    actionId: "a1",
  },
  status: "open",
  runId: "00000000-0000-4000-8000-0000000f0002",
  dueAt: null,
  createdAt: "2026-11-03T10:00:00.000Z",
  resolvedAt: null,
};

function renderCard(props: Partial<Parameters<typeof InboxCard>[0]> = {}) {
  return render(
    <MemoryRouter>
      <InboxCard item={CHANGE} onResolve={null} {...props} />
    </MemoryRouter>,
  );
}

describe("change model without a display", () => {
  it("pairs the record now with the record after the input, hiding id and version tokens", () => {
    const model = changeModel(null, CHANGE.payload.before, CHANGE.payload.input);
    expect(model.fields.map((f) => [f.key, f.now, f.after, f.changed])).toEqual([
      ["name", { type: "text", text: "Oak board" }, { type: "text", text: "Oak board" }, false],
      ["amount", { type: "text", text: "10.00" }, { type: "text", text: "12.00" }, true],
    ]);
    expect(changeTarget(CHANGE.payload.before, CHANGE.payload.input)).toBe("r1 · Oak board");
  });

  it("has no 'now' for a record the change creates", () => {
    const model = changeModel(null, null, { name: "Walnut", amount: "5.00" });
    expect(model.create).toBe(true);
    expect(model.fields.map((f) => [f.key, f.now.type, f.changed])).toEqual([
      ["name", "none", true],
      ["amount", "none", true],
    ]);
  });
});

describe("InboxCard: external action", () => {
  it("shows the tool, the target record, and now / after this change with the change marked", () => {
    renderCard();
    const card = screen.getByTestId(`inbox-item-${CHANGE.id}`);
    expect(within(card).getByRole("heading", { level: 3 })).toHaveTextContent(
      "Testkit · r1 · Oak board",
    );
    // Tool ids are not for clients; the back office shows them.
    expect(within(card).queryByText("testkit.record.update")).toBeNull();
    expect(within(card).getByTestId("inbox-item-description")).toHaveTextContent(
      "Change a record's name or amount.",
    );
    expect(within(card).getByTestId("inbox-item-status")).toHaveTextContent("Needs approval");

    // Only what changes is set out, now and after in one row; the rest is one line.
    expect(screen.getByTestId("change-row-amount")).toHaveTextContent("Amount10.0012.00");
    expect(screen.getByTestId("change-row-amount-after")).toHaveAttribute("data-changed", "true");
    expect(screen.queryByTestId("change-row-name")).toBeNull();
    expect(screen.getByTestId("change-unchanged-name")).toHaveTextContent("Oak board");
    // Identity and concurrency fields are not part of the change.
    expect(within(card).queryByText("Sync token")).toBeNull();
    expect(screen.queryByTestId("change-row-id")).toBeNull();
    expect(screen.queryByTestId("change-unchanged-id")).toBeNull();
  });

  // Staging, 2026-11-28: a test's approval card showed only "Not written: true".
  it("shows a test run's approval as the change it would make, under its own title", () => {
    const item: InboxCardItem = {
      ...CHANGE,
      kind: "approval",
      title: "Book it: approve it for the test (nothing is written)",
      payload: {
        nodeId: "book",
        mode: "approve",
        tool: "testkit.record.update",
        actionId: "a1",
        input: { id: "r1", amount: "12.00", syncToken: "0" },
        before: { id: "r1", name: "Oak board", amount: "10.00", syncToken: "0" },
        testRun: true,
        notWritten: true,
      },
    };
    renderCard({ item });
    const card = screen.getByTestId(`inbox-item-${item.id}`);
    expect(within(card).getByRole("heading", { level: 3 })).toHaveTextContent(
      "approve it for the test (nothing is written)",
    );
    expect(screen.getByTestId("change-row-amount")).toHaveTextContent("Amount10.0012.00");
    expect(within(card).queryByText("Not written")).toBeNull();
  });

  // §1.97: a first text names the client and ends with the opt-out line, added at send time.
  it("shows a first text as it will go, from the before state, and not as a field", () => {
    const sentAs = "Rivera Supply: Your order ships Friday. Reply STOP to opt out.";
    renderCard({
      item: {
        ...CHANGE,
        title: "Send a text. (sms.send)",
        payload: {
          ...CHANGE.payload,
          tool: "sms.send",
          verb: "create",
          connector: "twilio",
          input: { to: "+15125550123", text: "Your order ships Friday." },
          before: { to: "+15125550123", name: "Pat Rivera", sentAs },
        },
      },
    });
    const block = screen.getByTestId("inbox-item-sent-as");
    expect(block).toHaveTextContent("As it will go");
    expect(block).toHaveTextContent(sentAs);
    expect(block).toHaveTextContent("names you and ends with how to opt out");
    expect(screen.queryByTestId("change-row-sentAs")).toBeNull();
    expect(screen.queryByTestId("change-unchanged-sentAs")).toBeNull();
  });

  it("shows no 'as it will go' block when the text goes as written", () => {
    renderCard();
    expect(screen.queryByTestId("inbox-item-sent-as")).toBeNull();
  });

  it("names the tool by its id in the back office", () => {
    renderCard({ showToolId: true });
    expect(screen.getByText("testkit.record.update")).toBeInTheDocument();
  });

  it("says a create has nothing there yet", () => {
    renderCard({
      item: { ...CHANGE, payload: { ...CHANGE.payload, before: null, input: { name: "Walnut" } } },
    });
    expect(screen.getByTestId("change-creates")).toHaveTextContent("Not there yet");
    expect(screen.getByTestId("change-row-name-after")).toHaveTextContent("Walnut");
  });

  it("approves or rejects through the resolve callback, and shows its error", async () => {
    const onResolve = vi.fn().mockResolvedValueOnce(undefined);
    renderCard({ onResolve });
    const approve = screen.getByTestId("inbox-item-approve");
    expect(approve).toHaveTextContent("Approve and update Testkit");
    await userEvent.click(approve);
    expect(onResolve).toHaveBeenCalledWith({ decision: "approve" });

    onResolve.mockRejectedValueOnce(new Error("this change was already rejected"));
    // QA2 WR7: Reject asks why first; left empty, the rejection goes without a reason.
    await userEvent.click(screen.getByTestId("inbox-item-reject"));
    expect(onResolve).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByTestId("inbox-item-reject-reason-confirm"));
    expect(onResolve).toHaveBeenLastCalledWith({ decision: "reject" });
    expect(await screen.findByRole("alert")).toHaveTextContent("already rejected");
  });

  it("sends the reason typed with a rejection, and Cancel brings the buttons back (QA2 WR7)", async () => {
    const onResolve = vi.fn().mockResolvedValue(undefined);
    renderCard({ onResolve });
    await userEvent.click(screen.getByTestId("inbox-item-reject"));
    expect(screen.getByText("Why (optional)")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("inbox-item-reject-reason-cancel"));
    expect(screen.getByTestId("inbox-item-approve")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("inbox-item-reject"));
    await userEvent.type(
      screen.getByTestId("inbox-item-reject-reason-input"),
      "  The price is last year's.  ",
    );
    await userEvent.click(screen.getByTestId("inbox-item-reject-reason-confirm"));
    expect(onResolve).toHaveBeenLastCalledWith({
      decision: "reject",
      note: "The price is last year's.",
    });
  });

  it("shows the reason under a resolved item's outcome (QA2 WR7)", () => {
    renderCard({
      item: {
        ...CHANGE,
        status: "resolved",
        resolvedAt: "2026-11-03T11:00:00.000Z",
        resolutionNote: "The price is last year's.",
      },
      outcome: "Rejected by Ana",
      onResolve: null,
    });
    expect(screen.getByTestId("inbox-item-reason")).toHaveTextContent(
      "Why: The price is last year's.",
    );
  });

  it("offers no buttons on someone else's item, and says who it waits on", () => {
    renderCard({ waitingOn: "Waiting on the client admin." });
    expect(screen.queryByTestId("inbox-item-approve")).toBeNull();
    expect(screen.getByText("Waiting on the client admin.")).toBeInTheDocument();
  });
});

describe("InboxCard: a person's question", () => {
  it("sends an answer, or declines", async () => {
    const onResolve = vi.fn().mockResolvedValue(undefined);
    renderCard({
      item: {
        ...CHANGE,
        kind: "request",
        title: "Is CP/CP Baltic birch a new item?",
        payload: { line: "CP/CP Baltic birch 3/4", nodeId: "ask", mode: "ask" },
      },
      onResolve,
    });
    expect(screen.getByText("Line")).toBeInTheDocument();
    expect(screen.queryByText("Node id")).toBeNull();
    const send = screen.getByTestId("inbox-item-answer-send");
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByTestId("inbox-item-answer-input"), "Yes, new");
    await userEvent.click(send);
    expect(onResolve).toHaveBeenCalledWith({ decision: "approve", answer: "Yes, new" });
    await userEvent.click(screen.getByTestId("inbox-item-decline"));
    expect(onResolve).toHaveBeenLastCalledWith({ decision: "reject" });
  });

  // Owner, 2026-11-28: a person step asks for the fields it lists; with quick answers the button
  // pressed is the first, the rest are boxes.
  it("asks for its fields beside its quick answers, and sends them by name", async () => {
    const onResolve = vi.fn().mockResolvedValue(undefined);
    renderCard({
      item: {
        ...CHANGE,
        kind: "request",
        title: "None of the receipts could be coded. Book them by hand, or say what is missing.",
        payload: {
          nodeId: "ask",
          mode: "ask",
          choices: [
            { value: "booked_by_hand", label: "I booked it by hand" },
            { value: "missing", label: "Something is missing" },
          ],
          fields: [
            { name: "choice", type: "text", required: true },
            {
              name: "note",
              type: "text",
              about: "What is missing, or what was booked",
              required: false,
            },
          ],
        },
      },
      onResolve,
    });
    expect(screen.queryByTestId("inbox-item-field-choice")).toBeNull();
    expect(screen.getByText("What is missing, or what was booked")).toBeInTheDocument();
    expect(screen.queryByText("Fields")).toBeNull();
    await userEvent.type(screen.getByTestId("inbox-item-field-note"), "No job named");
    await userEvent.click(screen.getByTestId("inbox-item-choice-missing"));
    expect(onResolve).toHaveBeenCalledWith({
      decision: "approve",
      answer: { choice: "missing", note: "No job named" },
    });
  });

  it("holds Send until each field it needs is in", async () => {
    const onResolve = vi.fn().mockResolvedValue(undefined);
    renderCard({
      item: {
        ...CHANGE,
        kind: "request",
        title: "Which job was this for?",
        payload: {
          nodeId: "ask",
          mode: "ask",
          fields: [
            { name: "job", type: "text", required: true },
            { name: "billable", type: "yes_no", required: false },
          ],
        },
      },
      onResolve,
    });
    expect(screen.queryByTestId("inbox-item-answer-input")).toBeNull();
    const send = screen.getByTestId("inbox-item-answer-send");
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByTestId("inbox-item-field-job"), "Maple Court");
    await userEvent.selectOptions(screen.getByTestId("inbox-item-field-billable"), "yes");
    await userEvent.click(send);
    expect(onResolve).toHaveBeenCalledWith({
      decision: "approve",
      answer: { job: "Maple Court", billable: true },
    });
  });
});

// v0.12 W2-D
describe("InboxCard: a change Sloan drafted", () => {
  it("shows how it is now and how it would be, in the server's words", () => {
    renderCard({
      item: {
        ...CHANGE,
        kind: "approval",
        title: "Add Lisa as an approver",
        payload: {
          accountChange: {
            now: ["Lisa is not on your team."],
            after: ["Lisa joins your team and approves changes.", "Changes in Testkit → Lisa"],
          },
          sources: [],
        },
      },
    });
    expect(screen.getByText("Now")).toBeInTheDocument();
    expect(screen.getByText("Lisa is not on your team.")).toBeInTheDocument();
    expect(screen.getByText("After this change")).toBeInTheDocument();
    expect(isAccountChangeItem({ payload: { accountChange: {} } })).toBe(true);
    expect(isAccountChangeItem({ payload: {} })).toBe(false);
  });
});

// Signed record saves (step model §10f): a save to our records waiting for a signature.
describe("InboxCard: a save to our records", () => {
  it("shows why it waits and each field before and after", () => {
    const save = {
      recordType: "vendor",
      action: "update",
      why: "This agent is in its trial stage: every save waits for you.",
      changes: [{ field: "region", label: "Region", before: null, after: "West" }],
    };
    expect(recordSaveFacts({ recordSave: save }, { t: (k: string) => k } as never)).toEqual([
      ["change.recordSave.why", "This agent is in its trial stage: every save waits for you."],
      ["Region", "— → West"],
    ]);
    expect(
      recordSaveFacts({ recordSave: { ...save, action: "create" } }, {
        t: (k: string) => k,
      } as never),
    ).toEqual([
      ["change.recordSave.why", "This agent is in its trial stage: every save waits for you."],
      ["Region", "West"],
    ]);
    expect(recordSaveFacts({}, { t: (k: string) => k } as never)).toBeNull();
  });
});

// v0.25 (ARCHITECTURE §10.26): the area owner's question in the back office: the run's
// conversation so far above it, and an answer in words.
describe("InboxCard: the area owner's question", () => {
  const RUN = "00000000-0000-4000-8000-0000000f0010";
  const FIRST = "00000000-0000-4000-8000-0000000f0011";
  const NEXT = "00000000-0000-4000-8000-0000000f0012";
  const QUESTION: InboxCardItem = {
    id: NEXT,
    kind: "approval",
    title: 'Before we try "Code the receipts" again: What name?',
    payload: {
      mode: "approve",
      question: "What should the new account be called?",
      step: "Code the receipts",
      oversight: { nodeId: "code", seq: 2 },
      ownerLookups: [{ tool: "qbo.account.query", count: 3 }],
    },
    status: "open",
    runId: RUN,
    dueAt: null,
    createdAt: "2026-11-28T10:20:00.000Z",
    resolvedAt: null,
    ownerThread: {
      runId: RUN,
      owner: "Pia",
      latestItemId: NEXT,
      itemIds: [FIRST, NEXT],
      lines: [
        {
          kind: "asked",
          at: "2026-11-28T10:00:00.000Z",
          itemId: FIRST,
          from: "owner",
          question: "Which account?",
          step: "Code the receipts",
        },
        {
          kind: "unanswered",
          at: "2026-11-28T10:10:00.000Z",
          itemId: FIRST,
        },
        {
          kind: "asked",
          at: "2026-11-28T10:20:00.000Z",
          itemId: NEXT,
          from: "owner",
          question: "What should the new account be called?",
          step: "Code the receipts",
        },
      ],
    },
  };

  it("shows the history above it and takes an answer in words", async () => {
    const onResolve = vi.fn(async () => {});
    renderCard({ item: QUESTION, onResolve, surface: "ops" });
    const card = screen.getByTestId(`inbox-item-${NEXT}`);
    const lines = within(card).getAllByTestId("inbox-item-owner-thread-line");
    expect(lines.map((l) => l.dataset.kind)).toEqual(["asked", "unanswered"]);
    expect(lines[0]).toHaveTextContent("Pia asked you: Which account?");
    // Its review and lookups are the conversation's, never facts of the card.
    expect(card).not.toHaveTextContent("Owner lookups");
    expect(card).not.toHaveTextContent("Oversight");
    await userEvent.type(within(card).getByTestId("inbox-item-answer-input"), "Card payable");
    await userEvent.click(within(card).getByTestId("inbox-item-answer-send"));
    expect(onResolve).toHaveBeenCalledWith({ decision: "approve", answer: "Card payable" });
  });

  it("shows nothing above the first question of a conversation", () => {
    renderCard({
      item: {
        ...QUESTION,
        id: FIRST,
        ownerThread: {
          ...(QUESTION.ownerThread as NonNullable<InboxCardItem["ownerThread"]>),
          latestItemId: FIRST,
          itemIds: [FIRST],
        },
      },
    });
    expect(screen.queryByTestId("inbox-item-owner-thread")).toBeNull();
  });
});

// Owner, 2026-11-30: tell people what they need to see in simple terms, then let them drill in.
describe("InboxCard: summary first", () => {
  const QUESTION: InboxCardItem = {
    ...CHANGE,
    id: "00000000-0000-4000-8000-0000000f0009",
    kind: "request",
    title: "None of the receipts could be coded.",
    payload: { from: "Dana Whitfield", whyNotCoded: "w".repeat(900) },
    summary: "The Hicks Hardware receipt couldn't be booked.\n- Company Visa or Dana's own card?",
  };

  it("leads with the summary, its open points as a list, and folds the details under it", async () => {
    render(
      <MemoryRouter>
        <InboxCard item={QUESTION} onResolve={null} />
      </MemoryRouter>,
    );
    const summary = screen.getByTestId("inbox-item-summary");
    expect(summary).toHaveTextContent("The Hicks Hardware receipt couldn't be booked.");
    expect(within(summary).getByRole("listitem")).toHaveTextContent(
      "Company Visa or Dana's own card?",
    );
    const details = screen.getByTestId("inbox-item-details");
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByTestId("inbox-item-details-toggle")).toHaveTextContent(
      "More details· From, Why not coded",
    );
    await userEvent.click(screen.getByTestId("inbox-item-details-toggle"));
    expect(details).toHaveAttribute("open");
    expect(screen.getByTestId("inbox-item-details-toggle")).toHaveTextContent("Fewer details");
    // A long value is cut, with Show all to read the rest in place.
    expect(within(details).getByText("Dana Whitfield")).toBeInTheDocument();
    await userEvent.click(within(details).getByRole("button", { name: "Show all" }));
    expect(within(details).getByRole("button", { name: "Show less" })).toBeInTheDocument();
  });

  it("shows the details as before while there is no summary", () => {
    render(
      <MemoryRouter>
        <InboxCard item={{ ...QUESTION, summary: null }} onResolve={null} />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("inbox-item-summary")).toBeNull();
    expect(screen.queryByTestId("inbox-item-details")).toBeNull();
    expect(screen.getByText("Dana Whitfield")).toBeInTheDocument();
  });
});
