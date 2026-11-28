// Owner, 2026-11-28: the run's "Agent run" tab shows only the run's interaction with its area
// owner, in order (its decisions with why, the input it changed, who it asked and the answer; a
// step that asked how to handle a case; proposals), and takes feedback on a decision that goes
// into the owner's notes.
import type { OversightDecisionView } from "@countersign/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { ResponseOf } from "../../api/client";
import type { apiRoutes } from "../../api/routes";
import { ApiProvider } from "../../api/useApi";
import { fakeApi } from "../../test/fixtures";
import { AgentRun, agentRunEntries, answerWords } from "./AgentRun";

type Item = ResponseOf<typeof apiRoutes.opsRun>["inbox"][number];

const RUN = "00000000-0000-4000-8000-0000000f1001";
const TENANT = "00000000-0000-4000-8000-00000000a001";
const OWNER = "00000000-0000-4000-8000-00000000c001";
const DECISION = "00000000-0000-4000-8000-00000000d001";
const ASK = "00000000-0000-4000-8000-00000000e001";

const decision: OversightDecisionView = {
  id: DECISION,
  runId: RUN,
  stepRunId: "sr1",
  nodeId: "code",
  seq: 1,
  cause: "failed",
  action: "retry_with",
  inputBefore: { documentId: "doc_8f3a" },
  inputAfter: { documentId: "8f3a" },
  note: "The id had a prefix.",
  proposal: { summary: "Strip the prefix", change: null },
  inboxItemId: null,
  sources: ["rec-1"],
  model: "claude-sonnet-5-5",
  costUsd: "0.0100",
  tokensIn: 4500,
  tokensOut: 900,
  agentVersionId: "v1",
  createdAt: "2026-11-28T10:00:00.000Z",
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
  createdAt: "2026-11-28T10:05:00.000Z",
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
const proposal = item({
  id: "00000000-0000-4000-8000-00000000e002",
  title: "Build into the workflow? Clerk was told how to handle a case",
  kind: "review",
  subjectType: "exception_instruction",
  status: "open",
  payload: { case: "Paid with own card?", instruction: "Bill the employee." },
  createdAt: "2026-11-28T10:06:00.000Z",
});
const unrelated = item({ id: "00000000-0000-4000-8000-00000000e003", title: "Sign the bill" });

describe("the Agent run tab", () => {
  it("lists the owner's interaction in order, and nothing else", () => {
    const entries = agentRunEntries([decision], [proposal, unrelated, help]);
    expect(entries.map((e) => e.kind)).toEqual(["decision", "help", "proposal"]);
    expect(answerWords({ approved: true, answer: { choice: "missing", note: "Use AP." } })).toBe(
      "missing: Use AP.",
    );
    expect(answerWords({ approved: false })).toBe("Rejected");
  });

  it("shows why it decided and adds feedback to the owner's notes", async () => {
    const api = fakeApi({
      [`POST /api/ops/runs/${RUN}/owner-feedback`]: async ({ init }) => {
        expect(JSON.parse(String(init.body))).toEqual({
          verdict: "wrong",
          text: "Ask instead of reshaping an id.",
          decisionId: DECISION,
          step: "Read the invoice",
        });
        return {
          owner: { id: OWNER, name: "Pia", area: "purchasing" },
          version: 4,
          line: "- 2026-11-28, run R-2bd972, Read the invoice (wrong call): Ask instead of reshaping an id.",
        };
      },
    });
    render(
      <MemoryRouter>
        <ApiProvider client={api.client}>
          <AgentRun
            runId={RUN}
            tenantId={TENANT}
            owner={{ id: OWNER, name: "Pia", area: "purchasing" }}
            oversight={[decision]}
            inbox={[help, proposal]}
            stepName={(n) => (n === "code" ? "Read the invoice" : null)}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText("The id had a prefix.")).toBeInTheDocument();
    expect(screen.getByText("Corrected input")).toBeInTheDocument();
    expect(screen.getByText("Strip the prefix")).toBeInTheDocument();
    expect(screen.getByTestId(`ops-run-agent-help-${ASK}`)).toHaveTextContent(
      "AnswerBill the employee.",
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId(`ops-run-agent-feedback-${DECISION}-wrong`));
    await user.type(
      screen.getByTestId(`ops-run-agent-feedback-${DECISION}-text`),
      "Ask instead of reshaping an id.",
    );
    await user.click(screen.getByTestId(`ops-run-agent-feedback-${DECISION}-save`));
    await waitFor(() =>
      expect(screen.getByTestId(`ops-run-agent-feedback-${DECISION}-added`)).toHaveTextContent(
        "Added to Pia's notes (version 4)",
      ),
    );
  });

  it("says so when no owner watched the run, and takes no feedback", () => {
    render(
      <MemoryRouter>
        <ApiProvider client={fakeApi({}).client}>
          <AgentRun
            runId={RUN}
            tenantId={TENANT}
            owner={null}
            oversight={[decision]}
            inbox={[]}
            stepName={() => null}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/No area owner watched this run/)).toBeInTheDocument();
    expect(screen.queryByTestId(`ops-run-agent-feedback-${DECISION}`)).toBeNull();
  });
});
