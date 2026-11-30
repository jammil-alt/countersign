// The Inbox (`/inbox`, was Your Desk; docs/ui-plan.md C3, Review 1): Waiting and Done, the list by
// day and the open item. A QuickBooks change reads like the record (the bill's number and vendor,
// its lines with totals, money in the reader's language), never a tool id or a raw object, and is
// approved with the tool's name; the approval can be undone inside its window. One step's batch is
// approved in part; "Not now" snoozes, and the set-aside items show under Waiting when asked for;
// a question waits with the rest and takes an answer; a change's editable fields are edited before
// approving; a viewer sees and never approves. Who approves what is in Settings. The shell's Inbox
// count follows every action. `/desk` lands here.

import { itemFingerprint, PortalInboxItem } from "@countersign/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../App";
import { BILL_ITEM } from "../../test/changes";
import { CLIENT_SESSION, fakeApi, Reply } from "../../test/fixtures";

const SERVICE = { id: "00000000-0000-4000-8000-0000000a0c01", name: "Pia" };
const ITEM = { ...BILL_ITEM, resolvedBy: null, service: SERVICE, batchKey: null };
const ME = CLIENT_SESSION.user.id;

/** Audit 3.4: the fingerprint of an item as the screen received it (the route's schema). */
const seen = (item: unknown) => itemFingerprint(PortalInboxItem.parse(item));

function overview(inbox: number) {
  return {
    client: { id: "00000000-0000-4000-8000-00000000a002", name: "Demo client" },
    services: [],
    needsYou: { inbox },
    recentRuns: [],
  };
}

function team(canSign = true) {
  return {
    members: [
      {
        userId: ME,
        name: "Demo admin",
        email: "admin@demo-client.example.com",
        role: "client_admin",
        canSign,
        signs: canSign
          ? ["Every change no rule sends to someone else."]
          : ["Sees everything, approves nothing."],
      },
    ],
    settings: { undoSeconds: 60 },
  };
}

type Lists = { open?: unknown[]; snoozed?: unknown[]; resolved?: unknown[] };

/** `GET /api/inbox` by its query: waiting, snoozed or resolved. */
function inbox(lists: () => Lists) {
  return ({ url }: { url: URL }) => {
    const l = lists();
    const status = url.searchParams.get("status") ?? "open";
    if (status === "resolved") return { items: l.resolved ?? [] };
    if (url.searchParams.get("view") === "snoozed") return { items: l.snoozed ?? [] };
    return { items: l.open ?? [] };
  };
}

function renderAt(path: string, api: ReturnType<typeof fakeApi>) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

const base = {
  "GET /api/session": () => CLIENT_SESSION,
  "GET /api/feedback/status": () => ({ enabled: false }),
  "GET /api/team": () => team(),
};

describe("The Inbox: a QuickBooks change", () => {
  it("shows the bill as the client knows it, approves with the tool's name, and undoes in the window", async () => {
    let open = true;
    const resolved: unknown[] = [];
    let undone = 0;
    const deliverAfter = new Date(Date.now() + 60_000).toISOString();
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(open ? 1 : 0),
      "GET /api/inbox": inbox(() => ({ open: open ? [ITEM] : [] })),
      [`POST /api/inbox/${ITEM.id}/resolve`]: ({ init }) => {
        resolved.push(JSON.parse(String(init.body)));
        open = false;
        return {
          item: {
            ...ITEM,
            status: "resolved",
            resolvedAt: new Date().toISOString(),
            resolvedBy: { id: ME, name: "Demo admin" },
            deliverAfter,
          },
        };
      },
      [`POST /api/inbox/${ITEM.id}/undo`]: () => {
        undone += 1;
        open = true;
        return {
          item: {
            id: ITEM.id,
            status: "open",
            deliverAfter: null,
            snoozedUntil: null,
            batchKey: null,
            resolvedAt: null,
          },
        };
      },
    });
    // The old address lands on the Inbox.
    renderAt("/desk", api);

    const entry = await screen.findByTestId(`desk-entry-${ITEM.id}`);
    expect(entry).toHaveTextContent("Pia");
    // Asking us for something is a question to Sloan, ready to send.
    expect(screen.getByTestId("inbox-ask-us")).toHaveAttribute(
      "href",
      `/sloan?ask=${encodeURIComponent("I'd like to ask Mezonas for: ")}`,
    );
    expect(screen.queryByTestId("desk-team")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Inbox");
    expect(entry).toHaveTextContent("Needs your approval");
    expect(entry).toHaveTextContent("QuickBooks bill 20418 · Northline Panel Supply");

    const card = await screen.findByTestId("desk-detail");
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(
      "QuickBooks bill 20418 · Northline Panel Supply",
    );
    expect(within(card).getByTestId("desk-band")).toHaveTextContent("Waiting on you");
    expect(within(card).getByTestId("desk-description")).toHaveTextContent(
      "Replace the bill's lines with the items on the vendor's invoice. The total stays the same.",
    );
    expect(within(card).getByTestId("change-unchanged-total")).toHaveTextContent("$9,742.35");
    const after = within(card).getByTestId("change-lines-after");
    expect(within(after).getByTestId("change-lines-after-item-0")).toHaveTextContent(
      "Baltic birch 3/4 4x8",
    );
    expect(within(after).getByTestId("change-lines-after-total")).toHaveTextContent("$9,742.35");
    // Nothing for the machine: no tool id, no ids or guards, no raw objects, no "Qbo".
    const text = card.textContent ?? "";
    for (const hidden of [
      "qbo.bill.update_lines",
      "Qbo",
      "Replace line ids",
      "Expected total",
      "Sync token",
      "{",
    ]) {
      expect(text).not.toContain(hidden);
    }

    const count = screen.getByTestId("portal-nav-inbox");
    await waitFor(() => expect(count).toHaveTextContent("1"));

    const sign = within(card).getByTestId("desk-sign");
    expect(sign).toHaveTextContent("Approve and update QuickBooks Online");
    await userEvent.click(sign);
    expect(resolved).toEqual([{ decision: "approve", fingerprint: await seen(ITEM) }]);
    // Approved: the card stays, in copper, with Undo while the window lasts; the count follows.
    expect(await within(card).findByTestId("desk-outcome")).toHaveTextContent("Approved by you");
    expect(within(card).getByTestId("desk-undo-left")).toHaveTextContent(/seconds to undo/);
    await waitFor(() => expect(count).toHaveTextContent("0"));

    await userEvent.click(within(card).getByTestId("desk-undo"));
    expect(undone).toBe(1);
    expect(await within(card).findByTestId("desk-sign")).toBeInTheDocument();
    await waitFor(() => expect(count).toHaveTextContent("1"));
  });

  it("reads in the client's language", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/session": () => ({
        ...CLIENT_SESSION,
        language: { effective: "es", user: "es", client: null },
      }),
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [ITEM] })),
    });
    renderAt("/desk", api);
    const card = await screen.findByTestId("desk-detail");
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Factura de QuickBooks 20418 · Northline Panel Supply",
    );
    expect(within(card).getByTestId("change-unchanged-total")).toHaveTextContent("9742,35");
    expect(within(card).getByTestId("desk-sign")).toHaveTextContent(
      "Aprobar y actualizar QuickBooks Online",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bandeja");
  });
});

describe("The Inbox: batches, not now, questions, edits", () => {
  it("approves part of one step's batch", async () => {
    const key = `${ITEM.runId}:send`;
    const one = { ...ITEM, id: "00000000-0000-4000-8000-0000000b0001", batchKey: key };
    const two = { ...ITEM, id: "00000000-0000-4000-8000-0000000b0002", batchKey: key };
    const bodies: unknown[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(2),
      "GET /api/inbox": inbox(() => ({ open: [one, two] })),
      "POST /api/inbox/batch/resolve": ({ init }) => {
        bodies.push(JSON.parse(String(init.body)));
        return {
          items: [
            {
              id: one.id,
              status: "resolved",
              deliverAfter: new Date(Date.now() + 60_000).toISOString(),
              snoozedUntil: null,
              batchKey: key,
              resolvedAt: new Date().toISOString(),
            },
          ],
        };
      },
    });
    renderAt("/desk", api);
    // One entry for the two changes.
    const entry = await screen.findByTestId(`desk-entry-${one.id}`);
    expect(entry).toHaveTextContent("2 changes");
    expect(screen.queryByTestId(`desk-entry-${two.id}`)).toBeNull();

    const card = await screen.findByTestId("desk-detail");
    const sign = within(card).getByTestId("desk-sign");
    expect(sign).toHaveTextContent("Approve all 2");
    await userEvent.click(within(card).getByTestId(`desk-batch-tick-${two.id}`));
    expect(sign).toHaveTextContent("Approve 1 of 2");
    await userEvent.click(sign);
    expect(bodies).toEqual([
      { batchKey: key, approve: [one.id], reject: [], fingerprints: { [one.id]: await seen(one) } },
    ]);
    expect(await within(card).findByTestId("desk-outcome")).toHaveTextContent("1 of 2 done by you");
  });

  it("puts an item off until tomorrow with Not now", async () => {
    const snoozes: { until: string }[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: snoozes.length ? [] : [ITEM] })),
      [`POST /api/inbox/${ITEM.id}/snooze`]: ({ init }) => {
        const body = JSON.parse(String(init.body)) as { until: string };
        snoozes.push(body);
        return {
          item: {
            id: ITEM.id,
            status: "open",
            deliverAfter: null,
            snoozedUntil: body.until,
            batchKey: null,
            resolvedAt: null,
          },
        };
      },
    });
    renderAt("/desk", api);
    const card = await screen.findByTestId("desk-detail");
    await userEvent.click(within(card).getByTestId("desk-not-now"));
    await userEvent.click(within(card).getByTestId("desk-snooze-tomorrow"));
    expect(snoozes).toHaveLength(1);
    const until = new Date(snoozes[0]?.until ?? "");
    expect(until.getHours()).toBe(8);
    expect(until.getTime()).toBeGreaterThan(Date.now());
    expect(await within(card).findByTestId("desk-band")).toHaveTextContent("Set aside for later");
  });

  it("answers a question, which waits with the rest", async () => {
    const question = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000c0001",
      kind: "request",
      title: 'Is "CP/CP BB 3/4" Baltic birch 3/4"?',
      payload: { question: 'Is "CP/CP BB 3/4" Baltic birch 3/4"?' },
      display: null,
    };
    const answers: unknown[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(2),
      "GET /api/inbox": inbox(() => ({ open: [ITEM, question] })),
      [`POST /api/inbox/${question.id}/resolve`]: ({ init }) => {
        answers.push(JSON.parse(String(init.body)));
        return { item: { ...question, status: "resolved", resolvedAt: new Date().toISOString() } };
      },
    });
    renderAt("/desk", api);
    // Two views only: the question is in Waiting, with the change.
    expect(screen.queryByTestId("desk-view-questions")).toBeNull();
    await userEvent.click(await screen.findByTestId(`desk-entry-${question.id}`));
    expect(screen.getByTestId(`desk-entry-${ITEM.id}`)).toBeInTheDocument();
    expect(screen.getByTestId("desk-view-waiting")).toHaveTextContent("Waiting · 2");
    await waitFor(() =>
      expect(screen.getByTestId("desk-band")).toHaveTextContent("Waiting on your answer"),
    );
    const card = screen.getByTestId("desk-detail");
    await userEvent.type(within(card).getByTestId("desk-answer-input"), "Yes, the same sheet");
    await userEvent.click(within(card).getByTestId("desk-answer-send"));
    expect(answers).toEqual([
      { decision: "approve", answer: "Yes, the same sheet", fingerprint: await seen(question) },
    ]);
    expect(await within(card).findByTestId("desk-outcome")).toHaveTextContent("Answered by you");
  });

  // v0.25 (ARCHITECTURE §10.26): a run's questions from its area owner read as one conversation.
  it("shows a run's conversation with its owner as one entry, the history above the question", async () => {
    const RUN = "00000000-0000-4000-8000-0000000e0000";
    const first = "00000000-0000-4000-8000-0000000e0001";
    const change = "00000000-0000-4000-8000-0000000e0002";
    const next = "00000000-0000-4000-8000-0000000e0003";
    const at = (m: number) => new Date(Date.now() - (60 - m) * 60_000).toISOString();
    const thread = {
      runId: RUN,
      owner: "Pia",
      latestItemId: next,
      itemIds: [first, change, next],
      lines: [
        {
          kind: "looked_up",
          at: at(0),
          itemId: first,
          entity: "Accounts",
          source: "QuickBooks Online",
          count: 3,
        },
        {
          kind: "asked",
          at: at(0),
          itemId: first,
          from: "owner",
          question: "Which account do we book her card to?",
          step: "Code the receipts",
        },
        {
          kind: "answered",
          at: at(5),
          itemId: first,
          approved: true,
          answer: "A company liability account",
          by: "Demo admin",
        },
        {
          kind: "change",
          at: at(10),
          itemId: change,
          what: "Create an account in QuickBooks",
          status: "made",
          by: "Demo admin",
        },
        {
          kind: "asked",
          at: at(20),
          itemId: next,
          from: "owner",
          question: "What should the new account be called?",
          step: "Code the receipts",
        },
      ],
    };
    const ask = (id: string, question: string, createdAt: string, open: boolean) => ({
      ...ITEM,
      id,
      kind: "approval",
      runId: RUN,
      title: `Before we try "Code the receipts" again: ${question}`,
      payload: {
        mode: "approve",
        question,
        step: "Code the receipts",
        oversight: { nodeId: "code", seq: 1 },
      },
      display: null,
      status: open ? "open" : "resolved",
      createdAt,
      resolvedAt: open ? null : at(5),
      ownerThread: thread,
    });
    const waiting = ask(next, "What should the new account be called?", at(20), true);
    const answered = ask(first, "Which account do we book her card to?", at(0), false);
    const answers: unknown[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [waiting], resolved: [answered] })),
      [`POST /api/inbox/${next}/resolve`]: ({ init }) => {
        answers.push(JSON.parse(String(init.body)));
        return { item: { ...waiting, status: "resolved", resolvedAt: new Date().toISOString() } };
      },
    });
    // A link to the first question opens the conversation at its newest item.
    renderAt(`/inbox?item=${first}`, api);
    const entry = await screen.findByTestId(`desk-entry-${next}`);
    expect(entry).toHaveTextContent("Follow-up");
    const card = await screen.findByTestId("desk-detail");
    const history = within(card).getByTestId("desk-owner-thread");
    expect(history).toHaveTextContent("Your conversation with Pia about this run");
    expect(
      within(history)
        .getAllByTestId("desk-owner-thread-line")
        .map((l) => l.textContent),
    ).toEqual([
      expect.stringContaining("Pia looked up your accounts in QuickBooks Online: 3 found"),
      expect.stringContaining("Pia asked you: Which account do we book her card to?"),
      expect.stringContaining("Demo admin answered: A company liability account"),
      expect.stringContaining(
        "Pia made a change after Demo admin approved it: Create an account in QuickBooks",
      ),
    ]);
    // The newest question takes an answer in words.
    await userEvent.type(within(card).getByTestId("desk-answer-input"), "Card payable, Ana");
    await userEvent.click(within(card).getByTestId("desk-answer-send"));
    expect(answers).toEqual([
      { decision: "approve", answer: "Card payable, Ana", fingerprint: await seen(waiting) },
    ]);
    // Done: the answered question says the conversation went on in a newer item.
    await userEvent.click(screen.getByTestId("desk-view-done"));
    await userEvent.click(await screen.findByTestId(`desk-entry-${first}`));
    const done = await screen.findByTestId("desk-detail");
    expect(await within(done).findByTestId("desk-owner-thread-continued")).toHaveTextContent(
      "This conversation went on in a newer item.",
    );
  });

  it("edits a change's editable fields before approving", async () => {
    const mail = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000d0001",
      title: "Send a reminder",
      payload: {
        tool: "gmail.message.send",
        input: { to: "jen@lakeside.example.com", subject: "Invoice 1043", body: "Hi Jen" },
        before: null,
      },
      display: {
        connectorName: "Gmail",
        tool: {
          name: { en: "Email" },
          fields: [
            { label: { en: "To" }, kind: "text", after: "input.to" },
            { label: { en: "Subject" }, kind: "text", after: "input.subject", editable: true },
          ],
        },
      },
    };
    const edits: unknown[] = [];
    const signed: unknown[] = [];
    let shown: typeof mail = mail;
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [shown] })),
      [`PUT /api/inbox/${mail.id}/edit`]: ({ init }) => {
        const body = JSON.parse(String(init.body)) as { input: Record<string, unknown> };
        edits.push(body);
        // As the API stores it: who edited is kept with the edit.
        const edited = { input: body.input, by: ME, at: new Date().toISOString() };
        shown = { ...mail, payload: { ...mail.payload, edited } as typeof mail.payload };
        return {
          item: {
            id: mail.id,
            status: "open",
            deliverAfter: null,
            snoozedUntil: null,
            batchKey: null,
            resolvedAt: null,
          },
          edited: { input: body.input, at: new Date().toISOString() },
        };
      },
    });
    renderAt("/desk", api);
    const card = await screen.findByTestId("desk-detail");
    await userEvent.click(within(card).getByTestId("desk-edit"));
    // Only the subject is offered; the recipient stays the agent's.
    expect(within(card).queryByTestId("desk-edit-to")).toBeNull();
    const subject = within(card).getByTestId("desk-edit-subject");
    await userEvent.clear(subject);
    await userEvent.type(subject, "Invoice 1043, now 62 days");
    await userEvent.click(within(card).getByTestId("desk-edit-save"));
    expect(edits).toEqual([
      {
        input: {
          to: "jen@lakeside.example.com",
          subject: "Invoice 1043, now 62 days",
          body: "Hi Jen",
        },
      },
    ]);
    expect(await within(card).findByTestId("desk-edited")).toBeInTheDocument();
    // Audit 3.4: signed as the API holds the edit, not as the screen pieced it together.
    api.on(`POST /api/inbox/${mail.id}/resolve`, ({ init }) => {
      signed.push(JSON.parse(String(init.body)));
      return { item: { ...shown, status: "resolved", resolvedAt: new Date().toISOString() } };
    });
    await userEvent.click(within(card).getByTestId("desk-sign"));
    await waitFor(() => expect(signed).toHaveLength(1));
    expect(signed).toEqual([{ decision: "approve", fingerprint: await seen(shown) }]);
  });

  it("says a card changed since it was opened, shows it as it is now, and signs that", async () => {
    const changed = {
      ...ITEM,
      payload: { ...ITEM.payload, edited: { input: { lines: [] }, by: "someone", at: "x" } },
    };
    let now: typeof ITEM = ITEM;
    const bodies: { fingerprint?: string }[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [now] })),
      [`POST /api/inbox/${ITEM.id}/resolve`]: async ({ init }) => {
        const body = JSON.parse(String(init.body)) as { fingerprint?: string };
        bodies.push(body);
        if (body.fingerprint !== (await seen(now))) {
          return new Reply(409, {
            error: {
              code: "changed",
              message: "This card changed since you opened it; look again",
            },
          });
        }
        return { item: { ...now, status: "resolved", resolvedAt: new Date().toISOString() } };
      },
    });
    renderAt("/inbox", api);
    const card = await screen.findByTestId("desk-detail");
    // Someone else changes it while it is open here.
    now = changed as typeof ITEM;
    await userEvent.click(within(card).getByTestId("desk-sign"));
    expect(
      await within(card).findByText("This card changed since you opened it; look again"),
    ).toBeInTheDocument();
    expect(bodies).toEqual([{ decision: "approve", fingerprint: await seen(ITEM) }]);
    // Looked at again, as it is now: signed.
    await userEvent.click(within(card).getByTestId("desk-sign"));
    expect(await within(card).findByTestId("desk-outcome")).toHaveTextContent("Approved by you");
    expect(bodies.at(-1)).toEqual({ decision: "approve", fingerprint: await seen(changed) });
  });

  it("asks why (optional) on Reject, sends the reason and shows it with the outcome (QA2 WR7)", async () => {
    const bodies: { decision?: string; note?: string }[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [ITEM] })),
      [`POST /api/inbox/${ITEM.id}/resolve`]: ({ init }) => {
        const body = JSON.parse(String(init.body)) as { decision?: string; note?: string };
        bodies.push(body);
        return {
          item: {
            ...ITEM,
            status: "resolved",
            resolvedAt: new Date().toISOString(),
            resolutionNote: body.note ?? null,
          },
        };
      },
    });
    renderAt("/desk", api);
    const card = await screen.findByTestId("desk-detail");
    await userEvent.click(within(card).getByTestId("desk-reject"));
    expect(bodies).toHaveLength(0);
    await userEvent.type(
      within(card).getByTestId("desk-reject-reason-input"),
      "Wrong vendor on this bill",
    );
    await userEvent.click(within(card).getByTestId("desk-reject-reason-confirm"));
    expect(await within(card).findByTestId("desk-outcome")).toHaveTextContent("Rejected by you");
    expect(bodies).toEqual([
      { decision: "reject", note: "Wrong vendor on this bill", fingerprint: await seen(ITEM) },
    ]);
    expect(within(card).getByTestId("desk-reason")).toHaveTextContent(
      "Why: Wrong vendor on this bill",
    );
  });

  it("shows a viewer the item without its buttons", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/team": () => team(false),
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [ITEM] })),
    });
    renderAt("/desk", api);
    const card = await screen.findByTestId("desk-detail");
    expect(await within(card).findByText(/you don't approve for your team/)).toBeInTheDocument();
    expect(within(card).queryByTestId("desk-sign")).toBeNull();
  });

  it("shows what was set aside with Not now under Waiting, when asked", async () => {
    const later = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000c0002",
      snoozedUntil: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [ITEM], snoozed: [later] })),
    });
    renderAt("/inbox", api);
    await screen.findByTestId(`desk-entry-${ITEM.id}`);
    expect(screen.queryByTestId(`desk-entry-${later.id}`)).toBeNull();
    const toggle = await screen.findByTestId("desk-show-later");
    expect(toggle.closest("label")).toHaveTextContent("Show 1 set aside with Not now");
    await userEvent.click(toggle);
    expect(await screen.findByTestId("desk-later")).toContainElement(
      screen.getByTestId(`desk-entry-${later.id}`),
    );
  });

  it("opens the old Not now view as Waiting with the set-aside items shown", async () => {
    const later = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000c0003",
      snoozedUntil: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(0),
      "GET /api/inbox": inbox(() => ({ snoozed: [later] })),
    });
    renderAt("/inbox?view=later", api);
    expect(await screen.findByTestId(`desk-entry-${later.id}`)).toBeInTheDocument();
    expect(screen.getByTestId("desk-view-waiting")).toHaveAttribute("aria-pressed", "true");
  });

  it("says so when nothing waits", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(0),
      "GET /api/inbox": inbox(() => ({})),
    });
    renderAt("/desk", api);
    expect(await screen.findByTestId("desk-entries")).toHaveTextContent(
      "Nothing waits on you right now.",
    );
  });
});

describe("portal header: the Inbox count", () => {
  it("counts an approval that opened after the portal loaded, on the next page", async () => {
    let count = 0;
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(count),
      "GET /api/inbox": inbox(() => ({ open: count > 0 ? [ITEM] : [] })),
    });
    renderAt("/", api);
    const desk = await screen.findByTestId("portal-nav-inbox");
    await waitFor(() => expect(desk).toHaveTextContent("0"));

    // The Bill clerk proposes the change while the client has the portal open.
    count = 1;
    await userEvent.click(screen.getByTestId("portal-nav-inbox"));
    await screen.findByTestId(`desk-entry-${ITEM.id}`);
    await waitFor(() => expect(desk).toHaveTextContent("1"));
  });
});

// P-6 (docs/plan.md §1.68): when we step in, the client reads it as ours, on their behalf, with the
// reason, in their language; and an item we passed to them says so.
describe("The Inbox: Mezonas stepped in", () => {
  it("reads a decision we made as on your behalf, with the reason", async () => {
    const done = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000b0101",
      status: "resolved",
      resolvedAt: "2026-11-05T11:00:00.000Z",
      resolvedBy: { id: "00000000-0000-4000-8000-0000000c0001", name: null },
      steppedIn: {
        action: "approve",
        reason: "Your admin is away",
        at: "2026-11-05T11:00:00.000Z",
      },
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(0),
      "GET /api/inbox": inbox(() => ({ resolved: [done] })),
    });
    renderAt("/inbox?view=done", api);
    const card = await screen.findByTestId("desk-detail");
    expect(await within(card).findByTestId("desk-outcome")).toHaveTextContent(
      "We stepped in: Your admin is away",
    );
  });

  // R5 (ARCHITECTURE §10.14 "Undo"): a no that came after we went ahead offers the undo, which
  // only the press runs, through the portal's route.
  it("offers Undo on a late no and calls the undo route when pressed", async () => {
    const late = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000b0103",
      status: "resolved",
      resolvedAt: "2026-11-10T15:00:00.000Z",
      resolvedBy: { id: ME, name: "Demo admin" },
      payload: {
        ...ITEM.payload,
        lateAnswer: {
          at: "2026-11-10T15:00:00.000Z",
          by: ME,
          approved: false,
          actionId: "a1",
          actionStatus: "done",
        },
        undo: {
          actionId: "a1",
          tool: "qbo.bill.update_lines",
          text: "Can be taken back with qbo.bill.update_lines, if nobody changed it since.",
          for: [ME],
          lead: true,
          status: "offered",
        },
      },
    };
    let pressed = 0;
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(0),
      "GET /api/inbox": inbox(() => ({ resolved: [late] })),
      [`POST /api/inbox/${late.id}/undo-change`]: () => {
        pressed += 1;
        return { itemId: late.id, undo: { status: "done", undoActionId: "a2" } };
      },
    });
    renderAt("/inbox?view=done", api);
    const card = await screen.findByTestId("desk-detail");
    const box = await within(card).findByTestId("desk-late");
    expect(box).toHaveTextContent("We can put the change back, if nobody has changed it since.");
    expect(box.textContent).not.toContain("qbo.bill.update_lines");
    expect(pressed).toBe(0);
    await userEvent.click(within(box).getByTestId("desk-late-undo"));
    await waitFor(() => expect(pressed).toBe(1));
    expect(await within(card).findByText("Undone. We put the change back.")).toBeInTheDocument();
  });

  it("says a signed change was not done, and why, when the agent's access was narrowed since", async () => {
    const refused = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000b0104",
      status: "resolved",
      resolvedAt: "2026-11-10T15:00:00.000Z",
      resolvedBy: { id: ME, name: "Demo admin" },
      payload: {
        ...ITEM.payload,
        notDone: { reason: "update is off for this change now", at: "2026-11-10T15:01:00.000Z" },
      },
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(0),
      "GET /api/inbox": inbox(() => ({ resolved: [refused] })),
    });
    renderAt("/inbox?view=done", api);
    const card = await screen.findByTestId("desk-detail");
    expect(await within(card).findByTestId("desk-not-done")).toHaveTextContent(
      "Not done: update is off for this change now",
    );
  });

  // B3 (docs/builder-plan.md §5): the step rests on a decision in the agent's manual that nobody
  // has discussed yet.
  it("says a change rests on a decision nobody has discussed yet", async () => {
    const resting = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000b0105",
      payload: {
        ...ITEM.payload,
        undiscussed: [{ id: "freight", what: "Freight stays out of the catalog" }],
      },
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [resting] })),
    });
    renderAt("/inbox", api);
    const open = await screen.findByTestId("desk-detail");
    expect(await within(open).findByTestId("desk-undiscussed")).toHaveTextContent(
      "Based on a decision nobody has discussed yet: freight stays out of the catalog",
    );
  });

  it("says when we passed an item to you, and why", async () => {
    const passed = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000b0102",
      steppedIn: { action: "reassign", reason: "Sam runs it", at: "2026-11-05T11:00:00.000Z" },
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [passed] })),
    });
    renderAt("/inbox", api);
    const open = await screen.findByTestId("desk-detail");
    expect(await within(open).findByTestId("desk-passed")).toHaveTextContent(
      "We passed this to you: Sam runs it",
    );
  });

  it("says why a retry's change waits, and opens the earlier change", async () => {
    const earlierRun = "00000000-0000-4000-8000-0000000f0199";
    const retried = {
      ...ITEM,
      id: "00000000-0000-4000-8000-0000000b0103",
      payload: {
        ...ITEM.payload,
        whyApproval: {
          reasons: ["retry_reworded"],
          related: { actionId: "00000000-0000-4000-8000-0000000ac009", runId: earlierRun },
        },
      },
    };
    const api = fakeApi({
      ...base,
      "GET /api/overview": () => overview(1),
      "GET /api/inbox": inbox(() => ({ open: [retried] })),
    });
    renderAt("/inbox", api);
    const sheet = await screen.findByTestId("desk-worksheet");
    expect(sheet).toHaveTextContent(
      "We already made a similar change in this step; check it isn't the same before signing.",
    );
    expect(within(sheet).getByTestId("desk-earlier-change")).toHaveAttribute(
      "href",
      `/runs/${earlierRun}`,
    );
  });
});
