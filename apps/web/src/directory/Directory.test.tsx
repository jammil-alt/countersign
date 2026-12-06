// The directory (plan §1.27) on the portal's People page (C5): the people table with search, filters
// and one person's details; the client admin adds an organization and links it to its vendor record
// (Organizations), imports a CSV with a preview and accepts a suggestion (Import and suggestions);
// read-only for client users; the same panel on the back office's client page. In Spanish too.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../App";
import { CLIENT_SESSION, fakeApi, OPERATOR_SESSION, Reply } from "../test/fixtures";

const DEMO = "00000000-0000-4000-8000-00000000a002";
const PAT = "00000000-0000-4000-8000-0000000c0001";
const BIRCH = "00000000-0000-4000-8000-0000000e0001";
const SUGGESTION = "00000000-0000-4000-8000-0000000f0001";

function renderAt(path: string, api: ReturnType<typeof fakeApi>) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

const pat = {
  id: PAT,
  name: "Pat Lee",
  phone: null,
  whatsapp: null,
  email: "pat@birch.example.com",
  language: null,
  organization: { id: BIRCH, name: "Birch & Co", language: "es" },
  languageUsed: { language: "es", from: "organization", organization: "Birch & Co" },
  title: "Sales rep",
  relationship: "vendor",
  source: "manual",
  consent: {},
  optedOut: null,
  canMessage: { sms: false, whatsapp: false },
  createdAt: "2026-11-05T10:00:00.000Z",
  updatedAt: "2026-11-05T10:00:00.000Z",
};

const birch = (over: Record<string, unknown> = {}) => ({
  id: BIRCH,
  name: "Birch & Co",
  kinds: ["vendor"],
  website: "https://birch.example.com",
  email: null,
  phone: null,
  address: null,
  language: "es",
  languageUsed: { language: "es", from: "person" },
  notes: null,
  externalRefs: {},
  vendor: null,
  source: "manual",
  people: 1,
  createdAt: "2026-11-05T10:00:00.000Z",
  updatedAt: "2026-11-05T10:00:00.000Z",
  ...over,
});

const portalBase = (session = CLIENT_SESSION) => ({
  "GET /api/session": () => session,
  "GET /api/feedback/status": () => ({ enabled: false }),
  "GET /api/overview": () => ({
    client: { id: DEMO, name: "Demo client" },
    services: [],
    needsYou: { inbox: 0 },
    recentRuns: [],
  }),
});

const suggestion = {
  id: SUGGESTION,
  change: {
    action: "update_person",
    contactId: PAT,
    changes: { email: "pat.lee@birch.example.com" },
  },
  reason: "Her last two invoices came from this address.",
  sources: [],
  target: { id: PAT, name: "Pat Lee" },
  diff: [{ field: "email", before: "pat@birch.example.com", after: "pat.lee@birch.example.com" }],
  changesAddress: true,
  agent: { id: "a1", name: "Records clerk" },
  status: "open",
  createdAt: "2026-11-05T10:00:00.000Z",
};

describe("portal directory", () => {
  it("searches people, then adds an organization and links it to its vendor record", async () => {
    const orgs = [birch()];
    const queries: string[] = [];
    const sent: unknown[] = [];
    const api = fakeApi({
      ...portalBase(),
      "GET /api/directory": ({ url }) => {
        queries.push(url.search);
        return { people: [pat], organizations: orgs, pendingSuggestions: 1 };
      },
      "POST /api/directory/organizations": ({ init }) => {
        sent.push(JSON.parse(String(init.body)));
        const o = birch({
          id: "00000000-0000-4000-8000-0000000e0002",
          name: "Oak Mill",
          people: 0,
        });
        orgs.push(o);
        return { organization: o };
      },
      [`POST /api/directory/organizations/${BIRCH}/vendor`]: () => {
        orgs[0] = birch({ vendor: { id: "v1", name: "Birch & Co" } });
        return { organization: orgs[0] };
      },
    });
    // `/directory` was the directory's page: Contacts is its home now.
    renderAt("/directory", api);
    const row = await screen.findByTestId(`people-row-${PAT}`);
    expect(row).toHaveTextContent("Birch & Co");
    expect(within(row).getByText("Vendor")).toBeInTheDocument();
    expect(row).toHaveTextContent("Sales rep");
    await userEvent.click(within(row).getByTestId(`people-open-${PAT}`));
    const detail = await screen.findByTestId(`people-detail-${PAT}`);
    expect(detail).toHaveTextContent("Sales rep · Birch & Co");
    // Pat has no language of their own: Birch's is used, and the details say so.
    expect(detail).toHaveTextContent("Uses: Spanish (from Birch & Co)");

    await userEvent.type(screen.getByTestId("people-search"), "birch");
    await waitFor(() => expect(queries.at(-1)).toContain("q=birch"));
    await userEvent.click(await screen.findByTestId("people-filter-vendor"));
    expect(screen.getByTestId("people-filter-vendor")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId(`people-row-${PAT}`)).toBeInTheDocument();

    // Organizations are a filter of the list.
    await userEvent.click(screen.getByTestId("people-filter-organizations"));
    await userEvent.click(await screen.findByTestId("directory-add-org"));
    await userEvent.type(screen.getByTestId("directory-org-new-name"), "Oak Mill");
    await userEvent.click(screen.getByTestId("directory-org-new-kind-vendor"));
    await userEvent.selectOptions(screen.getByTestId("directory-org-new-language"), "fr");
    await userEvent.click(screen.getByTestId("directory-org-new-save"));
    await waitFor(() =>
      expect(sent).toEqual([{ name: "Oak Mill", kinds: ["vendor"], language: "fr" }]),
    );

    await userEvent.click(await screen.findByTestId(`directory-org-${BIRCH}-row`));
    await userEvent.click(await screen.findByTestId(`directory-org-${BIRCH}-link`));
    expect(await screen.findByTestId(`directory-org-${BIRCH}-vendor`)).toHaveTextContent(
      "Vendor record: Birch & Co",
    );
  });

  it("asks once when typing stops, and dims the last rows until the answer comes", async () => {
    const queries: string[] = [];
    const answers: (() => void)[] = [];
    const api = fakeApi({
      ...portalBase(),
      "GET /api/directory": ({ url }) => {
        queries.push(url.search);
        const body = { people: [pat], organizations: [], pendingSuggestions: 0 };
        if (!url.searchParams.get("q")) return body;
        return new Promise((resolve) => {
          answers.push(() => resolve(body));
        });
      },
    });
    renderAt("/contacts", api);
    await screen.findByTestId(`people-row-${PAT}`);
    await userEvent.type(screen.getByTestId("people-search"), "birch");
    await waitFor(() => expect(queries.filter((q) => q.includes("q="))).toEqual(["?q=birch"]));
    // The last answer's rows stay, dimmed and busy, while the search's answer loads.
    expect(screen.getByTestId(`people-row-${PAT}`)).toBeInTheDocument();
    expect(screen.getByTestId("people-list")).toHaveAttribute("aria-busy", "true");
    for (const answer of answers) answer();
    await waitFor(() =>
      expect(screen.getByTestId("people-list")).toHaveAttribute("aria-busy", "false"),
    );
    expect(queries.filter((q) => q.includes("q="))).toEqual(["?q=birch"]);
  });

  it("keeps the last rows dimmed, with the error beside them, when a search fails", async () => {
    const api = fakeApi({
      ...portalBase(),
      "GET /api/directory": ({ url }) =>
        url.searchParams.get("q")
          ? new Reply(500, { error: "internal" })
          : { people: [pat], organizations: [], pendingSuggestions: 0 },
    });
    renderAt("/contacts", api);
    await screen.findByTestId(`people-row-${PAT}`);
    await userEvent.type(screen.getByTestId("people-search"), "oak");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByTestId(`people-row-${PAT}`)).toBeInTheDocument();
    expect(screen.getByTestId("people-list")).toHaveAttribute("aria-busy", "true");
  });

  it("previews a CSV and applies the chosen rows, with a result per row", async () => {
    const applied: unknown[] = [];
    const api = fakeApi({
      ...portalBase(),
      "GET /api/directory": () => ({ people: [], organizations: [], pendingSuggestions: 0 }),
      "GET /api/directory/import/sources": () => ({ sources: [] }),
      "POST /api/directory/import/csv": () => ({
        kind: "people",
        source: "csv",
        more: false,
        counts: { add: 1, update: 0, same: 0, error: 1 },
        rows: [
          {
            row: 1,
            action: "add",
            data: { name: "Dana Cruz", email: "dana@oak.example.com" },
            match: null,
            changes: [{ field: "email", before: null, after: "dana@oak.example.com" }],
            changesAddress: false,
            problems: [],
          },
          {
            row: 2,
            action: "error",
            data: null,
            match: null,
            changes: [],
            changesAddress: false,
            problems: ["name: Too small"],
          },
        ],
      }),
      "POST /api/directory/import/apply": ({ init }) => {
        applied.push(JSON.parse(String(init.body)));
        return {
          results: [
            { row: 1, status: "added", id: PAT, name: "Dana Cruz", problem: null },
            { row: 2, status: "skipped", id: null, name: null, problem: null },
          ],
          counts: { added: 1, updated: 0, unchanged: 0, skipped: 1, failed: 0 },
        };
      },
    });
    renderAt("/people/import", api);
    await userEvent.click(await screen.findByTestId("directory-tab-import"));
    expect(await screen.findByText("Connect Zoho CRM or Podio to import from them.")).toBeVisible();
    const file = new File(["Name,Email\nDana Cruz,dana@oak.example.com\n,\n"], "people.csv", {
      type: "text/csv",
    });
    await userEvent.upload(screen.getByTestId("directory-import-file"), file);
    const preview = await screen.findByTestId("directory-import-preview");
    expect(
      within(preview).getByText("1 to add, 0 to update, 0 unchanged, 1 with problems"),
    ).toBeVisible();
    expect(
      within(screen.getByTestId("directory-import-row-2")).getByText("name: Too small"),
    ).toBeVisible();
    await userEvent.click(screen.getByTestId("directory-import-apply"));
    await waitFor(() =>
      expect(applied).toEqual([
        {
          source: "csv",
          kind: "people",
          csv: "Name,Email\nDana Cruz,dana@oak.example.com\n,\n",
          rows: [1],
        },
      ]),
    );
    expect(await screen.findByTestId("directory-import-result")).toHaveTextContent(
      "Done: 1 added, 0 updated, 0 failed",
    );
  });

  it("shows a suggestion that changes an email, and accepts it", async () => {
    const decided: unknown[] = [];
    let items = [suggestion];
    const api = fakeApi({
      ...portalBase(),
      "GET /api/directory": () => ({
        people: [pat],
        organizations: [],
        pendingSuggestions: items.length,
      }),
      "GET /api/directory/suggestions": () => ({ items }),
      [`POST /api/directory/suggestions/${SUGGESTION}`]: ({ init }) => {
        decided.push(JSON.parse(String(init.body)));
        items = [];
        return { suggestion: { ...suggestion, status: "accepted" } };
      },
    });
    renderAt("/people/import", api);
    await userEvent.click(await screen.findByTestId("directory-tab-suggestions"));
    const card = await screen.findByTestId(`directory-suggestion-${SUGGESTION}`);
    expect(within(card).getByText("Records clerk suggests")).toBeVisible();
    expect(within(card).getByText("Update Pat Lee")).toBeVisible();
    expect(
      within(card).getByText("pat@birch.example.com → pat.lee@birch.example.com"),
    ).toBeVisible();
    expect(screen.getByTestId(`directory-suggestion-${SUGGESTION}-address`)).toHaveTextContent(
      "Changes how messages reach them",
    );
    await userEvent.click(screen.getByTestId(`directory-suggestion-${SUGGESTION}-accept`));
    await waitFor(() => expect(decided).toEqual([{ decision: "approve" }]));
    expect(await screen.findByText("No suggestions waiting.")).toBeVisible();
  });

  it("client users read it, with no editing, import or suggestions", async () => {
    const userSession = {
      ...CLIENT_SESSION,
      tenants: [{ id: DEMO, name: "Demo client", role: "client_user" as const }],
    };
    const api = fakeApi({
      ...portalBase(userSession),
      "GET /api/directory": () => ({
        people: [pat],
        organizations: [birch()],
        pendingSuggestions: 0,
      }),
    });
    renderAt("/people", api);
    const row = await screen.findByTestId(`people-row-${PAT}`);
    await userEvent.click(within(row).getByTestId(`people-open-${PAT}`));
    await screen.findByTestId(`people-detail-${PAT}`);
    expect(screen.queryByTestId("people-detail-edit")).toBeNull();
    expect(screen.queryByTestId("people-reach-tighten")).toBeNull();
    expect(screen.queryByTestId("people-add")).toBeNull();
    expect(screen.queryByTestId("people-import")).toBeNull();
    // The people and the organizations (a filter), nothing an admin keeps.
    expect(screen.getByTestId("people-filter-organizations")).toHaveTextContent(
      "Organizations · 1",
    );
    await userEvent.click(screen.getByTestId("people-filter-organizations"));
    expect(await screen.findByTestId(`directory-org-${BIRCH}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`directory-org-${BIRCH}-edit`)).toBeNull();
    // R3: its runs, asked for only once opened.
    expect(api.calls).not.toContain(`GET /api/records/${BIRCH}/runs`);
    api.on(`GET /api/records/${BIRCH}/runs`, () => ({ runs: [] }));
    await userEvent.click(screen.getByTestId(`directory-org-${BIRCH}-row`));
    await userEvent.click(screen.getByTestId(`directory-org-${BIRCH}-runs-toggle`));
    expect(await screen.findByTestId(`directory-org-${BIRCH}-runs-empty`)).toHaveTextContent(
      "No run has been about this yet.",
    );
    // Who agents reach is the client admin's: not even asked for.
    expect(api.calls).not.toContain("GET /api/people");
  });

  it("speaks the client's language", async () => {
    const api = fakeApi({
      ...portalBase({ ...CLIENT_SESSION, language: { effective: "es", user: "es", client: null } }),
      "GET /api/directory": () => ({ people: [pat], organizations: [], pendingSuggestions: 0 }),
    });
    renderAt("/people", api);
    expect(await screen.findByRole("heading", { name: "Contactos", level: 1 })).toBeVisible();
    const row = await screen.findByTestId(`people-row-${PAT}`);
    expect(screen.getByTestId("people-filter-organizations")).toHaveTextContent("Organizaciones");
    expect(within(row).getByText("Proveedor")).toBeVisible();
    await userEvent.click(within(row).getByTestId(`people-open-${PAT}`));
    expect(await screen.findByTestId(`people-detail-${PAT}`)).toHaveTextContent(
      "Usa: español (de Birch & Co)",
    );
  });
});

describe("back office directory", () => {
  it("shows the client's directory on the client page, editable by the operator", async () => {
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${DEMO}`]: () => ({
        client: { id: DEMO, name: "Demo client", timezone: "America/Chicago" },
        agents: [],
      }),
      [`GET /api/ops/clients/${DEMO}/directory`]: () => ({
        people: [pat],
        organizations: [birch()],
        pendingSuggestions: 0,
      }),
    });
    renderAt(`/ops/clients/${DEMO}/directory`, api);
    expect(await screen.findByTestId(`directory-person-${PAT}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Directory" })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId(`directory-person-${PAT}-row`));
    expect(screen.getByTestId(`directory-person-${PAT}-edit`)).toBeInTheDocument();
    expect(screen.getByTestId("directory-tab-import")).toBeInTheDocument();
  });

  // Staging, 2026-12-06: the client's contacts left Messaging; their consent, how they like to be
  // reached and their messages are under Manage on each person here.
  it("shows what a person agreed to on their row, and records consent once it's open", async () => {
    let row: Record<string, unknown> = { ...pat, roles: ["ap-invoices"], canEmail: false };
    const sent: unknown[] = [];
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${DEMO}`]: () => ({
        client: { id: DEMO, name: "Demo client", timezone: "America/Chicago" },
        agents: [],
      }),
      [`GET /api/ops/clients/${DEMO}/directory`]: () => ({
        people: [row],
        organizations: [birch()],
        pendingSuggestions: 0,
      }),
      [`GET /api/ops/clients/${DEMO}/contacts/${PAT}/messages`]: () => ({
        items: [
          {
            id: "m1",
            direction: "in",
            channel: "email",
            text: "<b>Invoice attached</b>",
            sid: null,
            status: null,
            at: "2026-11-04T11:00:00.000Z",
          },
        ],
      }),
      [`POST /api/ops/clients/${DEMO}/contacts/${PAT}/consent`]: ({ init }) => {
        sent.push(JSON.parse(String(init.body)));
        row = { ...row, canEmail: true };
        return { contact: row };
      },
    });
    renderAt(`/ops/clients/${DEMO}/directory`, api);
    const reach = await screen.findByTestId(`directory-person-${PAT}-reach`);
    expect(within(reach).getByTestId(`contact-${PAT}-tag-email`)).toHaveTextContent("Email");
    // Only what they agreed to passes the filter.
    await userEvent.selectOptions(screen.getByTestId("directory-filter-reach"), "email");
    expect(screen.queryByTestId(`directory-person-${PAT}`)).toBeNull();
    await userEvent.selectOptions(screen.getByTestId("directory-filter-reach"), "");

    await userEvent.click(await screen.findByTestId(`directory-person-${PAT}-row`));
    expect(screen.getByTestId(`contact-${PAT}-role-ap-invoices`)).toBeInTheDocument();
    expect(screen.getByTestId(`contact-${PAT}-email`)).toHaveTextContent("Email: not agreed");
    // Their words show as text, never as markup.
    expect(await screen.findByText("<b>Invoice attached</b>")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId(`contact-${PAT}-open`));
    await userEvent.selectOptions(screen.getByTestId(`contact-${PAT}-channel`), "email");
    await userEvent.type(screen.getByTestId(`contact-${PAT}-source`), "asked by email");
    await userEvent.click(screen.getByTestId(`contact-${PAT}-grant`));
    await waitFor(() =>
      expect(sent).toEqual([{ action: "grant", channel: "email", source: "asked by email" }]),
    );
    expect(await screen.findByTestId(`contact-${PAT}-email`)).toHaveTextContent("Email: agreed");
  });

  // Owner, 2026-11-30: a made-up person's inbox in the Sandbox: what its agents sent them.
  it("shows a persona's inbox on their card", async () => {
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${DEMO}`]: () => ({
        client: { id: DEMO, name: "Sandbox", timezone: "America/Chicago" },
        agents: [],
      }),
      [`GET /api/ops/clients/${DEMO}/directory`]: () => ({
        people: [pat],
        organizations: [birch()],
        pendingSuggestions: 0,
      }),
      [`GET /api/ops/clients/${DEMO}/personas/inbox`]: () => ({
        messages: [
          {
            id: "00000000-0000-4000-8000-0000000d0003",
            at: "2026-11-30T11:00:00.000Z",
            channel: "email",
            contact: { id: PAT, name: "Pat Lee" },
            from: "pat@birch.example.com",
            to: null,
            replyTo: null,
            subject: null,
            text: "Friday works. Our quote is attached.",
            attachments: [
              {
                documentId: "00000000-0000-4000-8000-0000000d0004",
                filename: "quote.pdf",
                mimeType: "application/pdf",
                sizeBytes: 9,
              },
            ],
            via: "reply",
            runId: "00000000-0000-4000-8000-0000000d0002",
            agentId: null,
          },
          {
            id: "00000000-0000-4000-8000-0000000d0001",
            at: "2026-11-30T10:00:00.000Z",
            channel: "email",
            contact: { id: PAT, name: "Pat Lee" },
            from: "orders@ridgeline.example",
            to: "pat@birch.example.com",
            replyTo: "r-demo+tag@in.mezonas.test",
            subject: "Friday's delivery",
            text: "Can you confirm Friday's delivery?",
            attachments: [
              {
                documentId: null,
                filename: "order.pdf",
                mimeType: "application/pdf",
                sizeBytes: 9,
              },
            ],
            via: "kept",
            runId: "00000000-0000-4000-8000-0000000d0002",
            agentId: null,
          },
        ],
      }),
    });
    renderAt(`/ops/clients/${DEMO}/directory`, api);
    await userEvent.click(await screen.findByTestId(`directory-person-${PAT}-row`));
    const toggle = await screen.findByTestId(`directory-person-${PAT}-inbox-toggle`);
    await userEvent.click(toggle);
    const list = await screen.findByTestId(`directory-person-${PAT}-inbox`);
    expect(list).toHaveTextContent("Friday's delivery");
    expect(list).toHaveTextContent("Kept, not sent");
    // A file with no document is named only; their reply's file opens on its document's page.
    const sent = screen.getByTestId(
      `directory-person-${PAT}-inbox-00000000-0000-4000-8000-0000000d0001-files`,
    );
    expect(sent).toHaveTextContent("order.pdf");
    expect(within(sent).queryByRole("link")).toBeNull();
    const answer = screen.getByTestId(
      `directory-person-${PAT}-inbox-00000000-0000-4000-8000-0000000d0003`,
    );
    expect(answer).toHaveTextContent("Their reply");
    expect(answer).toHaveTextContent("Friday works. Our quote is attached.");
    expect(within(answer).getByRole("link", { name: "quote.pdf" })).toHaveAttribute(
      "href",
      `/ops/clients/${DEMO}/documents/00000000-0000-4000-8000-0000000d0004`,
    );
    expect(within(list).getAllByRole("link", { name: "Its run" })[0]).toHaveAttribute(
      "href",
      "/ops/runs/00000000-0000-4000-8000-0000000d0002",
    );
  });

  it("searches the client's directory once typing stops", async () => {
    const queries: string[] = [];
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${DEMO}`]: () => ({
        client: { id: DEMO, name: "Demo client", timezone: "America/Chicago" },
        agents: [],
      }),
      [`GET /api/ops/clients/${DEMO}/directory`]: ({ url }) => {
        queries.push(url.search);
        return { people: [pat], organizations: [birch()], pendingSuggestions: 0 };
      },
    });
    renderAt(`/ops/clients/${DEMO}/directory`, api);
    expect(await screen.findByTestId(`directory-person-${PAT}`)).toBeInTheDocument();
    await userEvent.type(screen.getByTestId("directory-search"), "pat");
    await waitFor(() => expect(queries.filter((q) => q.includes("q="))).toEqual(["?q=pat"]));
    expect(screen.getByTestId(`directory-person-${PAT}`)).toBeInTheDocument();
  });

  it("invites one of the client's own people to sign in, with a status on each person", async () => {
    const SAM = "00000000-0000-4000-8000-0000000c0002";
    const ROW = "00000000-0000-4000-8000-0000000c0003";
    const NOEMAIL = "00000000-0000-4000-8000-0000000c0004";
    const sam = {
      ...pat,
      id: SAM,
      name: "Sam Ortiz",
      email: "sam@demo.example.com",
      organization: null,
      relationship: "employee",
      access: null,
    };
    const row = {
      ...sam,
      id: ROW,
      name: "Row Member",
      email: "row@demo.example.com",
      access: "member",
    };
    const noEmail = { ...sam, id: NOEMAIL, name: "No Email", email: null, access: null };
    const posts: unknown[] = [];
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${DEMO}`]: () => ({
        client: { id: DEMO, name: "Demo client", timezone: "America/Chicago" },
        agents: [],
      }),
      [`GET /api/ops/clients/${DEMO}/directory`]: () => ({
        people: [
          { ...pat, access: null },
          posts.length > 0 ? { ...sam, access: "invited" } : sam,
          row,
          noEmail,
        ],
        organizations: [birch()],
        pendingSuggestions: 0,
      }),
      [`POST /api/ops/clients/${DEMO}/contacts/${SAM}/invite`]: ({ init }) => {
        posts.push(JSON.parse(String(init.body)));
        return {
          member: {
            userId: "u-sam",
            email: "sam@demo.example.com",
            name: "Sam Ortiz",
            role: "client_admin",
            signedIn: false,
            canSign: true,
          },
          email: { status: "sent", reason: null },
        };
      },
    });
    renderAt(`/ops/clients/${DEMO}/directory`, api);
    await screen.findByTestId(`directory-person-${SAM}`);
    for (const id of [SAM, PAT, ROW, NOEMAIL]) {
      await userEvent.click(screen.getByTestId(`directory-person-${id}-row`));
    }
    // A vendor and a member get no button; an employee with no email gets a quiet hint.
    expect(screen.queryByTestId(`directory-person-${PAT}-invite`)).toBeNull();
    expect(screen.queryByTestId(`directory-person-${ROW}-invite`)).toBeNull();
    expect(screen.getByTestId(`directory-person-${ROW}-access`)).toHaveTextContent("Can sign in");
    expect(screen.queryByTestId(`directory-person-${NOEMAIL}-invite`)).toBeNull();
    expect(screen.getByTestId(`directory-person-${NOEMAIL}-invite-no-email`)).toHaveTextContent(
      "Add an email to invite",
    );

    await userEvent.click(screen.getByTestId(`directory-person-${SAM}-invite`));
    const dialog = await screen.findByRole("dialog", { name: "Invite to sign in" });
    expect(
      within(dialog).getByTestId(`directory-person-${SAM}-invite-dialog-email`),
    ).toHaveTextContent("sam@demo.example.com");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    await userEvent.selectOptions(
      within(dialog).getByTestId(`directory-person-${SAM}-invite-dialog-role`),
      "client_admin",
    );
    // A client admin always approves.
    expect(
      within(dialog).getByTestId(`directory-person-${SAM}-invite-dialog-can-sign`),
    ).toBeDisabled();
    await userEvent.click(within(dialog).getByTestId(`directory-person-${SAM}-invite-dialog-send`));
    expect(
      await within(dialog).findByTestId(`directory-person-${SAM}-invite-dialog-done`),
    ).toHaveTextContent("We emailed sam@demo.example.com an invitation.");
    expect(posts).toEqual([{ role: "client_admin", canSign: true }]);
    await userEvent.click(
      within(dialog).getByTestId(`directory-person-${SAM}-invite-dialog-close`),
    );
    expect(await screen.findByTestId(`directory-person-${SAM}-access`)).toHaveTextContent(
      "Invited, hasn't signed in yet",
    );
    expect(screen.queryByTestId(`directory-person-${SAM}-invite`)).toBeNull();
  });

  // Owner, 2026-11-30 ("2 numbers? I tried to change it but it went in 2 times").
  it("edits a person's WhatsApp number: same as the phone by default, another one, or none", async () => {
    const LEE = "00000000-0000-4000-8000-0000000c0005";
    const KIM = "00000000-0000-4000-8000-0000000c0006";
    const lee = {
      ...pat,
      id: LEE,
      name: "Lee Park",
      phone: "+15125550177",
      whatsapp: "+15125550177",
    };
    // Left with an old number after the phone changed: shown as its own, editable, removable.
    const kim = {
      ...pat,
      id: KIM,
      name: "Kim Diaz",
      phone: "+15125550188",
      whatsapp: "+15125550100",
    };
    const patches: Record<string, unknown[]> = { [LEE]: [], [KIM]: [] };
    const patch =
      (id: string, person: typeof lee) =>
      ({ init }: { init: RequestInit }) => {
        const body = JSON.parse(String(init.body));
        patches[id]?.push(body);
        return { contact: { ...person, ...body } };
      };
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${DEMO}`]: () => ({
        client: { id: DEMO, name: "Demo client", timezone: "America/Chicago" },
        agents: [],
      }),
      [`GET /api/ops/clients/${DEMO}/directory`]: () => ({
        people: [lee, kim],
        organizations: [birch()],
        pendingSuggestions: 0,
      }),
      [`PATCH /api/ops/clients/${DEMO}/contacts/${LEE}`]: patch(LEE, lee),
      [`PATCH /api/ops/clients/${DEMO}/contacts/${KIM}`]: patch(KIM, kim),
    });
    renderAt(`/ops/clients/${DEMO}/directory`, api);
    // The same number shows once; a different one says it is WhatsApp's.
    const leeCard = await screen.findByTestId(`directory-person-${LEE}`);
    expect(leeCard).toHaveTextContent("(512) 555-0177");
    expect(leeCard).not.toHaveTextContent("WhatsApp number");
    expect(screen.getByTestId(`directory-person-${KIM}`)).toHaveTextContent(
      "WhatsApp number (512) 555-0100",
    );

    // A new phone takes WhatsApp with it.
    await userEvent.click(screen.getByTestId(`directory-person-${LEE}-row`));
    await userEvent.click(screen.getByTestId(`directory-person-${KIM}-row`));
    await userEvent.click(screen.getByTestId(`directory-person-${LEE}-edit`));
    const leeForm = `directory-person-${LEE}-form`;
    expect(screen.getByTestId(`${leeForm}-whatsapp-same`)).toBeChecked();
    expect(screen.queryByTestId(`${leeForm}-whatsapp-number`)).toBeNull();
    const phone = screen.getByTestId(`${leeForm}-phone`);
    await userEvent.clear(phone);
    await userEvent.type(phone, "512 555 0199");
    await userEvent.click(screen.getByTestId(`${leeForm}-save`));
    await waitFor(() => expect(patches[LEE]).toHaveLength(1));
    expect(patches[LEE]?.[0]).toMatchObject({ phone: "+15125550199", whatsapp: "+15125550199" });

    // The old WhatsApp number is in its own field, and clearing it removes it.
    await userEvent.click(screen.getByTestId(`directory-person-${KIM}-edit`));
    const kimForm = `directory-person-${KIM}-form`;
    expect(screen.getByTestId(`${kimForm}-whatsapp-same`)).not.toBeChecked();
    const whatsapp = screen.getByTestId(`${kimForm}-whatsapp-number`);
    expect(whatsapp).toHaveValue("(512) 555-0100");
    await userEvent.clear(whatsapp);
    await userEvent.click(screen.getByTestId(`${kimForm}-save`));
    await waitFor(() => expect(patches[KIM]).toHaveLength(1));
    expect(patches[KIM]?.[0]).toMatchObject({ phone: "+15125550188", whatsapp: null });

    // Or ticked back to the phone.
    await userEvent.click(screen.getByTestId(`directory-person-${KIM}-edit`));
    await userEvent.click(screen.getByTestId(`${kimForm}-whatsapp-same`));
    expect(screen.queryByTestId(`${kimForm}-whatsapp-number`)).toBeNull();
    await userEvent.click(screen.getByTestId(`${kimForm}-save`));
    await waitFor(() => expect(patches[KIM]).toHaveLength(2));
    expect(patches[KIM]?.[1]).toMatchObject({ phone: "+15125550188", whatsapp: "+15125550188" });
  });
});
