// Report templates (docs/report-templates-plan.md RT1) in Settings: the templates with the places
// each fills, adding one (its name and file go to the server, which saves a new draft) and
// replacing one's file, and the server's reason when a file can't be used.
import type { AgentBundle, ReportTemplate } from "@countersign/core";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ApiProvider } from "../../api/useApi";
import { AGENT_DETAIL, AGENT_SUMMARY, FORK_BUNDLE, fakeApi, Reply } from "../../test/fixtures";
import { ReportTemplatesPart } from "./ReportTemplatesPart";

const PATH = `/api/ops/agents/${AGENT_SUMMARY.id}/report-templates`;

const MONTHLY: ReportTemplate = {
  id: "monthly",
  name: "Monthly sales",
  kind: "xlsx",
  asset: { scope: "platform", sha256: "a".repeat(64), filename: "monthly.xlsx", size: 2048 },
  slots: [
    { name: "Period", kind: "value", where: "Summary!B2" },
    { name: "Sales", kind: "table", columns: ["Customer", "Amount"], where: "Data, A1:B2" },
  ],
};

function setup(reply: () => unknown) {
  const sent: Record<string, unknown>[] = [];
  const api = fakeApi({
    [`POST ${PATH}`]: ({ init }) => {
      sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return reply();
    },
  });
  const onChanged = vi.fn();
  const bundle: AgentBundle = {
    ...FORK_BUNDLE,
    definition: { ...FORK_BUNDLE.definition, reportTemplates: [MONTHLY] },
  };
  render(
    <MemoryRouter>
      <ApiProvider client={api.client}>
        <ReportTemplatesPart agent={AGENT_SUMMARY} latest bundle={bundle} onChanged={onChanged} />
      </ApiProvider>
    </MemoryRouter>,
  );
  return { sent, onChanged, user: userEvent.setup() };
}

const PAGE = new File(["<h1>{{title}}</h1>"], "weekly.html", { type: "text/html" });
const saved = (template: ReportTemplate) => ({
  version: { ...AGENT_DETAIL.versions[0], version: 4 },
  template,
  errors: [],
});

describe("ReportTemplatesPart", () => {
  it("lists each template with the places it fills", () => {
    setup(() => ({}));
    expect(screen.getByTestId("agent-report-monthly")).toHaveTextContent(
      "Fills 1 value and 1 table: Period; Sales (Customer, Amount)",
    );
    expect(screen.getByTestId("agent-report-monthly")).toHaveTextContent("the template's file");
  });

  it("adds a template by name and file, and says what it fills", async () => {
    const weekly: ReportTemplate = {
      ...MONTHLY,
      id: "weekly",
      name: "Weekly",
      kind: "html",
      slots: [{ name: "title", kind: "value" }],
    };
    const { sent, onChanged, user } = setup(() => saved(weekly));
    await user.type(screen.getByTestId("agent-reports-name"), "Weekly");
    await user.upload(screen.getByTestId("agent-reports-file"), PAGE);
    expect(await screen.findByTestId("agent-reports-saved")).toHaveTextContent(
      "Saved v4 as a draft with Weekly: it fills 1 value: title.",
    );
    expect(sent).toEqual([
      { name: "Weekly", file: { filename: "weekly.html", base64: btoa("<h1>{{title}}</h1>") } },
    ]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("replaces a template's file under its own id and name", async () => {
    const { sent, user } = setup(() => saved(MONTHLY));
    await user.click(screen.getByTestId("agent-report-monthly-replace"));
    await user.upload(screen.getByTestId("agent-reports-file"), PAGE);
    await screen.findByTestId("agent-reports-saved");
    expect(sent[0]).toMatchObject({ id: "monthly", name: "Monthly sales" });
  });

  it("says why a file can't be used", async () => {
    const { user } = setup(
      () =>
        new Reply(422, {
          error: { code: "no_places", message: "the page has nothing to fill" },
        }),
    );
    await user.type(screen.getByTestId("agent-reports-name"), "Empty");
    await user.upload(screen.getByTestId("agent-reports-file"), PAGE);
    expect(await screen.findByTestId("agent-reports-error")).toHaveTextContent(
      "the page has nothing to fill",
    );
  });
});
