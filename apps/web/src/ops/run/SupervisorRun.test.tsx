// Owner, 2026-11-28: the run's "Supervisor run" tab lists every step of the run in order with the
// supervisor's verdict on it (passed, approved after review, stepped in, asked a person, stopped,
// flagged, not watched); a step it stepped in on opens with what it did and why; any reviewed step
// takes feedback, which goes into the owner's notes.
import {
  type OversightDecisionView,
  type OwnerCheckView,
  ownerCheckWords,
} from "@countersign/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { ResponseOf } from "../../api/client";
import type { apiRoutes } from "../../api/routes";
import { ApiProvider } from "../../api/useApi";
import { fakeApi } from "../../test/fixtures";
import { answerWords, SupervisorRun, stepVerdict, supervisedSteps } from "./SupervisorRun";

type Item = ResponseOf<typeof apiRoutes.opsRun>["inbox"][number];

const RUN = "00000000-0000-4000-8000-0000000f1001";
const TENANT = "00000000-0000-4000-8000-00000000a001";
const OWNER = "00000000-0000-4000-8000-00000000c001";
const DECISION = "00000000-0000-4000-8000-00000000d001";
const ASK = "00000000-0000-4000-8000-00000000e001";

const steps = [
  { id: "s1", nodeId: "read", status: "succeeded", startedAt: "2026-11-28T10:00:00.000Z" },
  { id: "s2", nodeId: "code", status: "succeeded", startedAt: "2026-11-28T10:01:00.000Z" },
  { id: "s3", nodeId: "book", status: "succeeded", startedAt: "2026-11-28T10:02:00.000Z" },
  { id: "s4", nodeId: "end", status: "succeeded", startedAt: "2026-11-28T10:03:00.000Z" },
];

const check = (
  nodeId: string,
  attempt: number,
  over: Partial<OwnerCheckView> & Pick<OwnerCheckView, "result">,
): OwnerCheckView => {
  const base = {
    id: `${nodeId}-${attempt}`,
    nodeId,
    attempt,
    attemptOutcome: "succeeded" as const,
    signals: [],
    reason: null,
    cause: null,
    verdict: null,
    reviewDue: null,
    decisionId: null,
    createdAt: "2026-11-28T10:00:00.000Z",
    ...over,
  };
  return { ...base, words: ownerCheckWords(base) };
};

const checks = [
  check("read", 1, { result: "clean" }),
  check("code", 1, { result: "clean" }),
  check("book", 1, { result: "flagged", attemptOutcome: "failed" }),
  check("book", 2, {
    result: "reviewed",
    cause: "failed",
    verdict: "retry_with",
    decisionId: DECISION,
  }),
];

const decision: OversightDecisionView = {
  id: DECISION,
  runId: RUN,
  stepRunId: "s3",
  nodeId: "book",
  seq: 1,
  cause: "failed",
  action: "retry_with",
  inputBefore: { reference: "Hicks Hardware 2025-06-10" },
  inputAfter: { reference: "HH-48213" },
  note: "QuickBooks refused the reference because it has spaces.",
  proposal: { summary: "Use the receipt number as the reference", change: null },
  inboxItemId: null,
  sources: ["receipt HH-48213"],
  model: "claude-sonnet-5-5",
  costUsd: "0.0100",
  tokensIn: 4500,
  tokensOut: 900,
  agentVersionId: "v1",
  createdAt: "2026-11-28T10:02:30.000Z",
};

const item = (over: Partial<Item> & Pick<Item, "id" | "title">): Item => ({
  tenantId: TENANT,
  kind: "request",
  agentId: "a1",
  runId: RUN,
  subjectType: null,
  subjectId: null,
  assigneeRole: "operator",
  assigneeUserId: null,
  payload: {},
  status: "resolved",
  resolution: null,
  resolvedBy: null,
  dueAt: null,
  createdAt: "2026-11-28T10:01:30.000Z",
  resolvedAt: null,
  resolvableByOperator: true,
  ...over,
});

const help = item({
  id: ASK,
  title: "Dana paid with her own card. Which account?",
  payload: { nodeId: "code:help", tried: ["Looked for a personal-card account"] },
  resolution: { approved: true, answer: "Bill the employee." },
});

const planned = [
  { id: "read", name: "Read the message", depth: 0 },
  { id: "code", name: "Code each receipt", depth: 0 },
  { id: "ask", name: "Ask the bookkeeper", depth: 1 },
  { id: "book", name: "Book the receipt", depth: 0 },
  { id: "end", name: "Receipts booked", depth: 0 },
];

const names: Record<string, string> = {
  read: "Read the message",
  code: "Code each receipt",
  book: "Book the receipt",
  end: "Receipts booked",
};

describe("the Supervisor run tab", () => {
  it("gives each step one verdict, from its checks, decisions and questions", () => {
    expect(stepVerdict([{ result: "clean" }], [], 0)).toBe("passed");
    expect(stepVerdict([{ result: "reviewed" }], [{ action: "continue" }], 0)).toBe("approved");
    expect(stepVerdict([], [{ action: "retry_with" }], 0)).toBe("stepped_in");
    expect(stepVerdict([], [{ action: "retry" }, { action: "ask" }], 0)).toBe("asked");
    expect(stepVerdict([{ result: "clean" }], [], 1)).toBe("asked");
    expect(stepVerdict([], [{ action: "stop" }], 0)).toBe("stopped");
    expect(stepVerdict([{ result: "flagged" }], [], 0)).toBe("flagged");
    expect(stepVerdict([{ result: "not_watched" }], [], 0)).toBe("not_watched");
    const { steps: list } = supervisedSteps(planned, steps, checks, [decision], [help]);
    expect(list.map((s) => [s.nodeId, s.verdict])).toEqual([
      ["read", "passed"],
      ["code", "asked"],
      ["ask", "not_run"],
      ["book", "stepped_in"],
      ["end", "not_watched"],
    ]);
    expect(answerWords({ approved: true, answer: { choice: "missing", note: "Use AP." } })).toBe(
      "missing: Use AP.",
    );
  });

  it("lists the steps, opens the ones it stepped in on, and takes feedback on any", async () => {
    const posted: unknown[] = [];
    const api = fakeApi({
      [`POST /api/ops/runs/${RUN}/owner-feedback`]: async ({ init }) => {
        posted.push(JSON.parse(String(init.body)));
        return {
          owner: { id: OWNER, name: "Pia", area: "bookkeeping" },
          version: 4,
          line: "- 2026-11-28, run R-1, Read the message (right call): Fine.",
        };
      },
    });
    render(
      <MemoryRouter>
        <ApiProvider client={api.client}>
          <SupervisorRun
            runId={RUN}
            tenantId={TENANT}
            owner={{ id: OWNER, name: "Pia", area: "bookkeeping" }}
            planned={planned}
            steps={steps}
            checks={checks}
            oversight={[decision]}
            inbox={[help]}
            stepName={(n) => names[n] ?? null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("ops-run-supervisor-summary")).toHaveTextContent(
      "Pia watched 3 of the 4 steps that ran, reviewed 2 and stepped in on 2. The greyed steps needed nothing.",
    );
    // Every step of the workflow is listed; what needed nothing is greyed and closed.
    expect(screen.getByTestId("ops-run-supervisor-step-ask-verdict")).toHaveTextContent(
      "Didn't run",
    );
    expect(screen.getByTestId("ops-run-supervisor-step-read")).toHaveAttribute("data-folded");
    expect(screen.getByTestId("ops-run-supervisor-step-book")).not.toHaveAttribute("data-folded");
    expect(screen.getByTestId("ops-run-supervisor-step-read-verdict")).toHaveTextContent("Passed");
    expect(screen.getByTestId("ops-run-supervisor-step-book-verdict")).toHaveTextContent(
      "Stepped in",
    );
    expect(
      screen.getByText("QuickBooks refused the reference because it has spaces."),
    ).toBeVisible();
    expect(screen.getByTestId(`ops-run-supervisor-help-${ASK}`)).toHaveTextContent(
      "AnswerBill the employee.",
    );
    // A step that passed keeps its feedback behind a link; one not watched takes none.
    expect(screen.queryByTestId("ops-run-supervisor-step-end-feedback-open")).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByTestId("ops-run-supervisor-step-read-fold"));
    await user.click(screen.getByTestId("ops-run-supervisor-step-read-feedback-open"));
    await user.click(screen.getByTestId("ops-run-supervisor-step-read-feedback-right"));
    await user.type(screen.getByTestId("ops-run-supervisor-step-read-feedback-text"), "Fine.");
    await user.click(screen.getByTestId("ops-run-supervisor-step-read-feedback-save"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-run-supervisor-step-read-feedback-added")).toHaveTextContent(
        "Added to Pia's notes (version 4)",
      ),
    );
    expect(posted).toEqual([{ verdict: "right", text: "Fine.", step: "Read the message" }]);
    // On a step it stepped in on, the feedback names its decision.
    await user.click(screen.getByTestId("ops-run-supervisor-step-book-feedback-wrong"));
    await user.type(screen.getByTestId("ops-run-supervisor-step-book-feedback-text"), "Ask first.");
    await user.click(screen.getByTestId("ops-run-supervisor-step-book-feedback-save"));
    await waitFor(() => expect(posted).toHaveLength(2));
    expect(posted[1]).toEqual({
      verdict: "wrong",
      text: "Ask first.",
      decisionId: DECISION,
      step: "Book the receipt",
    });
  });

  it("says so when no owner supervised the run, and takes no feedback", () => {
    render(
      <MemoryRouter>
        <ApiProvider client={fakeApi({}).client}>
          <SupervisorRun
            runId={RUN}
            tenantId={TENANT}
            owner={null}
            planned={planned}
            steps={steps}
            checks={checks}
            oversight={[decision]}
            inbox={[]}
            stepName={() => null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/No area owner supervised this run/)).toBeInTheDocument();
    expect(screen.queryByTestId("ops-run-supervisor-step-book-feedback")).toBeNull();
  });

  it("expands and collapses every step at once", async () => {
    render(
      <MemoryRouter>
        <ApiProvider client={fakeApi({}).client}>
          <SupervisorRun
            runId={RUN}
            tenantId={TENANT}
            owner={null}
            planned={planned}
            steps={steps}
            checks={checks}
            oversight={[decision]}
            inbox={[help]}
            stepName={() => null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId("ops-run-supervisor-open-all"));
    expect(screen.getByTestId("ops-run-supervisor-step-ask")).not.toHaveAttribute("data-folded");
    expect(screen.getByText("This step didn't run: the run took another path.")).toBeVisible();
    await user.click(screen.getByTestId("ops-run-supervisor-close-all"));
    expect(screen.getByTestId("ops-run-supervisor-step-book")).toHaveAttribute("data-folded");
  });

  // v0.26 (§10.26, build stage 3): a draft fix to the flow, with its charter check, its test run on
  // the run's inputs, the run that finished on it, and the operator's "make it permanent" item.
  it("shows a draft fix with its checks, its test run and the run that finished on it", () => {
    const FIX = "00000000-0000-4000-8000-00000000d002";
    const TEST = "00000000-0000-4000-8000-0000000f1002";
    const CONT = "00000000-0000-4000-8000-0000000f1003";
    const fix: OversightDecisionView = {
      ...decision,
      id: FIX,
      seq: 2,
      action: "fix_flow",
      inputBefore: null,
      inputAfter: null,
      note: "The plan has no path for a card account that doesn't exist yet.",
      proposal: { summary: "Draft fix to the flow", change: "Add a step that makes the account." },
    };
    const charter = { ok: true, problems: [] };
    const confer = { verdict: "agree" as const, note: "Still books receipts." };
    const record = {
      fingerprint: "flow_fix|a1|wf|book|x",
      fix: "Add a step that makes the account.",
      drafted: true,
      charter,
      confer,
      versionId: "v2",
      version: 2,
      testRunId: TEST,
      from: "book",
      tested: { status: "succeeded" as const },
      continuationRunId: CONT,
      itemId: "i9",
    };
    const fixStep = {
      id: "s9",
      nodeId: "book:owner:2:fix",
      status: "succeeded",
      startedAt: "2026-11-28T10:02:40.000Z",
      output: record,
    };
    const permanent = item({
      id: "00000000-0000-4000-8000-00000000e009",
      kind: "review",
      title: 'Make Pia\'s fix to "Book the receipt" permanent?',
      subjectType: "flow_fix",
      status: "open",
      payload: {
        fingerprint: record.fingerprint,
        fix: record.fix,
        agentId: "a1",
        workflowSlug: "wf",
        nodeId: "book",
        seq: 2,
        stepName: "Book the receipt",
        by: "Pia",
        fromVersionId: "v1",
        versionId: "v2",
        version: 2,
        charter,
        confer,
        changes: ['Added the step "Make the account"'],
        testRunId: TEST,
        tested: { status: "succeeded" },
        runId: RUN,
        continuationRunId: CONT,
      },
    });
    // The draft's own row shows inside the step's decisions, never as a run of the step.
    const { steps: list } = supervisedSteps(
      planned,
      [...steps, fixStep],
      checks,
      [decision, fix],
      [permanent],
    );
    expect(list.filter((s) => s.nodeId.startsWith("book")).map((s) => s.nodeId)).toEqual(["book"]);
    expect(stepVerdict([], [{ action: "fix_flow" }], 0)).toBe("stepped_in");

    render(
      <MemoryRouter>
        <ApiProvider client={fakeApi({}).client}>
          <SupervisorRun
            runId={RUN}
            tenantId={TENANT}
            owner={{ id: OWNER, name: "Pia", area: "bookkeeping" }}
            planned={planned}
            steps={[...steps, fixStep]}
            checks={checks}
            oversight={[decision, fix]}
            inbox={[permanent]}
            stepName={(n) => names[n] ?? null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    const block = screen.getByTestId(`ops-run-supervisor-fix-${FIX}`);
    expect(block).toHaveTextContent("Add a step that makes the account.");
    expect(screen.getByTestId(`ops-run-supervisor-fix-${FIX}-charter`)).toHaveTextContent(
      "Passed: inside what the agent is for",
    );
    expect(block).toHaveTextContent("agreed it is the same job: Still books receipts.");
    expect(screen.getByTestId(`ops-run-supervisor-fix-${FIX}-test`)).toHaveTextContent(
      "Draft v2: its test run passed",
    );
    expect(screen.getByRole("link", { name: "its test run" })).toHaveAttribute(
      "href",
      `/ops/runs/${TEST}`,
    );
    expect(screen.getByRole("link", { name: "the run that finished it" })).toHaveAttribute(
      "href",
      `/ops/runs/${CONT}`,
    );
    expect(block).toHaveTextContent('Added the step "Make the account"');
    expect(screen.getByTestId(`ops-run-supervisor-fix-${FIX}-item`)).toHaveTextContent(
      "Waiting for you: make it permanent?",
    );
  });

  it("shows why a draft fix wasn't used", () => {
    const FIX = "00000000-0000-4000-8000-00000000d003";
    const fix: OversightDecisionView = {
      ...decision,
      id: FIX,
      seq: 2,
      action: "fix_flow",
      inputBefore: null,
      inputAfter: null,
      proposal: { summary: "Draft fix to the flow", change: "Add a trigger." },
    };
    const fixStep = {
      id: "s9",
      nodeId: "book:owner:2:fix",
      status: "failed",
      startedAt: "2026-11-28T10:02:40.000Z",
      output: {
        fingerprint: "f",
        fix: "Add a trigger.",
        drafted: true,
        refused: 'it goes outside the agent\'s charter: The draft adds a trigger, "more".',
        charter: {
          ok: false,
          problems: [{ code: "triggers_changed", words: 'The draft adds a trigger, "more".' }],
        },
      },
    };
    render(
      <MemoryRouter>
        <ApiProvider client={fakeApi({}).client}>
          <SupervisorRun
            runId={RUN}
            tenantId={TENANT}
            owner={null}
            planned={planned}
            steps={[...steps, fixStep]}
            checks={checks}
            oversight={[fix]}
            inbox={[]}
            stepName={(n) => names[n] ?? null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    expect(screen.getByTestId(`ops-run-supervisor-fix-${FIX}-charter`)).toHaveTextContent(
      'The draft adds a trigger, "more".',
    );
    expect(screen.getByTestId(`ops-run-supervisor-fix-${FIX}-refused`)).toHaveTextContent(
      "Not used: it goes outside the agent's charter",
    );
  });

  // Build stage 4 (§10.26): the owner's call of another of the client's processes.
  it("shows a call with what it was given, a link to the run it started and what came of it", () => {
    const CALL = "00000000-0000-4000-8000-00000000d004";
    const CALLED = "00000000-0000-4000-8000-0000000f1002";
    const called: OversightDecisionView = {
      ...decision,
      id: CALL,
      seq: 1,
      action: "call",
      inputBefore: null,
      inputAfter: null,
      proposal: null,
      note: "Ledger makes accounts.\n\nCalled: Create an account on Ledger (ledger/create-account)",
    };
    const callStep = {
      id: "s8",
      nodeId: "book:owner:1:call",
      status: "succeeded",
      startedAt: "2026-11-28T10:02:35.000Z",
      output: {
        process: "ledger/create-account",
        agentId: "a2",
        agentName: "Ledger",
        workflowName: "Create an account",
        input: { name: "Employee reimbursements" },
        test: false,
        calledRunId: CALLED,
        outcome: { status: "succeeded", output: { accountId: "92" } },
      },
    };
    const cleanBook = checks.filter((c) => c.nodeId !== "book");
    render(
      <MemoryRouter>
        <ApiProvider client={fakeApi({}).client}>
          <SupervisorRun
            runId={RUN}
            tenantId={TENANT}
            owner={null}
            planned={planned}
            steps={[...steps, callStep]}
            checks={cleanBook}
            oversight={[called]}
            inbox={[]}
            stepName={(n) => names[n] ?? null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    // A call is stepping in; its own row is no step of the run.
    expect(screen.getByTestId("ops-run-supervisor-step-book-verdict")).toHaveTextContent(
      "Stepped in",
    );
    expect(screen.queryByTestId("ops-run-supervisor-step-book:owner:1:call")).toBeNull();
    const block = screen.getByTestId(`ops-run-supervisor-call-${CALL}`);
    expect(block).toHaveTextContent("Create an account on Ledger");
    expect(block).toHaveTextContent("Employee reimbursements");
    expect(block).toHaveTextContent('"accountId": "92"');
    expect(screen.getByTestId(`ops-run-supervisor-call-${CALL}-outcome`)).toHaveTextContent("Done");
    expect(screen.getByTestId(`ops-run-supervisor-call-${CALL}-run`)).toHaveAttribute(
      "href",
      `/ops/runs/${CALLED}`,
    );
    expect(stepVerdict([], [{ action: "call" }], 0)).toBe("stepped_in");
  });
});
