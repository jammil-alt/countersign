// docs/plan.md §1.253: What if, a chat in a side sheet. The answer comes from `opsAgentWhatIf`;
// follow-ups carry the conversation; a question we couldn't walk through is left out of it.
import type { VersionSummary, WhatIfResult } from "@countersign/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiProvider } from "../../api/useApi";
import { fakeApi } from "../../test/fixtures";
import { answerText, WhatIfSheet, whatIfTurns } from "./WhatIfSheet";

const ID = "00000000-0000-4000-8000-0000000000a1";
const v = (version: number, status: string) =>
  ({ id: `v${version}`, version, status }) as unknown as VersionSummary;

const ANSWER: Extract<WhatIfResult, { ok: true }> = {
  ok: true,
  version: { id: "v7", number: 7 },
  stage: "now",
  answer: {
    narration: "It would stop at step 2 for Dana.",
    steps: [
      {
        number: "1",
        stepId: "read",
        name: "Read",
        what: "Reads the email",
        status: "own",
        why: null,
      },
      {
        number: "2",
        stepId: "bill",
        name: "Bill",
        what: "Bill for $12,400",
        status: "waits",
        why: "Dana Ortiz signs",
      },
      {
        number: "3",
        stepId: "mail",
        name: "Mail",
        what: "Vendor email",
        status: "skipped",
        why: "No mismatch",
      },
    ],
    assumed: ["The vendor is in QuickBooks."],
    gap: "Nothing checks for a duplicate.",
  },
};

function show(handler: (body: unknown) => unknown) {
  const bodies: unknown[] = [];
  const api = fakeApi({
    [`POST /api/ops/agents/${ID}/what-if`]: ({ init }) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return handler(body);
    },
  });
  render(
    <MemoryRouter>
      <ApiProvider client={api.client}>
        <WhatIfSheet
          agentId={ID}
          agentLive={false}
          live={v(6, "live")}
          draft={v(7, "draft")}
          stepLinks={(id) => `/base/workflows/main#step-${id}`}
          onClose={() => {}}
        />
      </ApiProvider>
    </MemoryRouter>,
  );
  return bodies;
}

describe("What if (§1.253)", () => {
  it("walks a scenario and shows the story, the path, the gap and what it assumed", async () => {
    const user = userEvent.setup();
    const bodies = show(() => ANSWER);
    expect(screen.getByTestId("what-if-empty")).toBeInTheDocument();
    await user.type(screen.getByTestId("what-if-input"), "A $12,400 invoice{Enter}");
    expect(await screen.findByTestId("what-if-answer")).toHaveTextContent(
      "It would stop at step 2 for Dana.",
    );
    expect(screen.getByText("Simulated on v7 · not a run")).toBeInTheDocument();
    expect(screen.getByTestId("what-if-step-2")).toHaveTextContent("Waits");
    expect(screen.getByRole("link", { name: "Bill for $12,400" })).toHaveAttribute(
      "href",
      "/base/workflows/main#step-bill",
    );
    expect(screen.getByTestId("what-if-gap")).toHaveTextContent("Nothing checks for a duplicate.");
    expect(screen.getByText(/Assumed: The vendor is in QuickBooks\./)).toBeInTheDocument();
    expect(bodies[0]).toEqual({
      version: 7,
      stage: "now",
      turns: [{ role: "you", text: "A $12,400 invoice" }],
    });
  });

  it("sends the conversation with a follow-up, on the version and reading picked", async () => {
    const user = userEvent.setup();
    const bodies = show(() => ANSWER);
    await user.click(screen.getByText("The same invoice comes in twice."));
    await screen.findByTestId("what-if-answer");
    await user.selectOptions(screen.getByTestId("what-if-version"), "6");
    await user.selectOptions(screen.getByTestId("what-if-stage"), "live");
    await user.type(screen.getByTestId("what-if-input"), "And if Dana says no?");
    await user.click(screen.getByTestId("what-if-ask"));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({
      version: 6,
      stage: "live",
      turns: [
        { role: "you", text: "The same invoice comes in twice." },
        { role: "answer", text: answerText(ANSWER.answer) },
        { role: "you", text: "And if Dana says no?" },
      ],
    });
  });

  it("says when it couldn't walk it through, and leaves that question out after", async () => {
    const user = userEvent.setup();
    let n = 0;
    const bodies = show(() =>
      n++ === 0 ? { ok: false, message: "We couldn't walk that through." } : ANSWER,
    );
    await user.type(screen.getByTestId("what-if-input"), "Gibberish{Enter}");
    expect(await screen.findByTestId("what-if-missed")).toHaveTextContent(
      "We couldn't walk that through.",
    );
    await user.type(screen.getByTestId("what-if-input"), "A real one{Enter}");
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect((bodies[1] as { turns: unknown[] }).turns).toEqual([
      { role: "you", text: "A real one" },
    ]);
    // Start over clears the conversation.
    await screen.findByTestId("what-if-answer");
    await user.click(screen.getByTestId("what-if-start-over"));
    expect(screen.getByTestId("what-if-empty")).toBeInTheDocument();
  });

  it("keeps the newest pairs that fit", () => {
    const msgs = Array.from({ length: 30 }, (_, i) =>
      i % 2 === 0
        ? { id: i, kind: "you" as const, text: `q${i}` }
        : { id: i, kind: "answer" as const, answer: ANSWER.answer, version: 7 },
    );
    const turns = whatIfTurns(msgs, "last");
    expect(turns).toHaveLength(19);
    expect(turns[0]).toEqual({ role: "you", text: "q12" });
    expect(turns.at(-1)).toEqual({ role: "you", text: "last" });
  });
});
