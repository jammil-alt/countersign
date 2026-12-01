// Report templates (docs/report-templates-plan.md RT1) through the API: an operator uploads a
// designed report to a template or a client agent; its places are read in code, its bytes kept at
// their sha256 (the platform's for a template, the client's for a client agent), and a new draft
// carries it. A fork reads the template's file; a client's own file can't sit on a template.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { contentKey, platformContentKey, sha256Hex } from "@countersign/connectors";
import { DEFAULT_FIXTURE_DIR } from "@countersign/llm/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ApiHarness,
  createApiHarness,
  OPERATOR,
  OTHER_OPERATOR,
  testBundle,
} from "./api.test-helper";

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
const j = (v: unknown) => v as any;

const h = await createApiHarness();
afterAll(() => h?.close());

const PAGE = `<!doctype html><h1>{{title}}</h1><p>Total {{total}}</p>
<table>{{#lines}}<tr><td>{{customer}}</td><td>{{amount}}</td></tr>{{/lines}}</table>`;
const b64 = (text: string | Uint8Array) =>
  Buffer.from(typeof text === "string" ? new TextEncoder().encode(text) : text).toString("base64");

describe.skipIf(!h)("report templates through the API", () => {
  const H = h as ApiHarness;
  let templateId = "";
  const upload = (who: string, agentId: string, body: Record<string, unknown>) =>
    H.call(who, "POST", `/api/ops/agents/${agentId}/report-templates`, body);

  beforeAll(async () => {
    const template = await H.call(OPERATOR, "POST", "/api/ops/templates", {
      slug: "monthly-reporter",
      bundle: testBundle("Monthly reporter"),
      releaseNote: "First",
    });
    expect(template.status, JSON.stringify(template.json)).toBe(200);
    templateId = j(template.json).agent.id;
  });

  it("keeps a template's page as the platform's and saves a draft that carries it", async () => {
    const res = await upload(OPERATOR, templateId, {
      name: "Monthly sales",
      file: { filename: "monthly.html", base64: b64(PAGE) },
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const { template, version, errors } = j(res.json);
    const sha = await sha256Hex(new TextEncoder().encode(PAGE));
    expect(template).toEqual({
      id: "monthly-sales",
      name: "Monthly sales",
      kind: "html",
      asset: { scope: "platform", sha256: sha, filename: "monthly.html", size: PAGE.length },
      slots: [
        { name: "title", kind: "value" },
        { name: "total", kind: "value" },
        { name: "lines", kind: "table", columns: ["customer", "amount"] },
      ],
    });
    expect(errors).toEqual([]);
    expect(await H.objects.head(platformContentKey(sha))).not.toBeNull();
    const saved = await H.call(
      OPERATOR,
      "GET",
      `/api/ops/agents/${templateId}/versions/${version.id}`,
    );
    expect(j(saved.json).version.bundle.definition.reportTemplates).toEqual([template]);

    const publish = await H.call(
      OPERATOR,
      "POST",
      `/api/ops/agents/${templateId}/versions/${version.id}/publish`,
    );
    expect(publish.status, JSON.stringify(publish.json)).toBe(200);
  });

  it("forks with the template's file, and a client's replacement is the client's own", async () => {
    const fork = await H.call(OPERATOR, "POST", `/api/ops/templates/${templateId}/fork`, {
      clientId: H.A.tenantId,
      serviceName: "Monthly sales",
    });
    expect(fork.status, JSON.stringify(fork.json)).toBe(200);
    const agentId = j(fork.json).agent.id as string;
    const forked = await H.call(OPERATOR, "GET", `/api/ops/agents/${agentId}`);
    const live = j(forked.json).live ?? j(forked.json).latest;
    expect(live.bundle.definition.reportTemplates[0].asset.scope).toBe("platform");

    const page = PAGE.replace("<h1>", "<h1 class=acme>");
    const res = await upload(OPERATOR, agentId, {
      id: "monthly-sales",
      name: "Monthly sales",
      file: { filename: "acme.html", base64: b64(page) },
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const { template } = j(res.json);
    expect(template.asset.scope).toBe("client");
    expect(await H.objects.head(contentKey(H.A.tenantId, template.asset.sha256))).not.toBeNull();

    // An operator who doesn't serve the client can't reach its agent.
    const other = await upload(OTHER_OPERATOR, agentId, {
      name: "Another",
      file: { filename: "x.html", base64: b64(PAGE) },
    });
    expect(other.status).toBe(404);
  });

  it("says a client's file can't sit on a template", async () => {
    const latest = await H.call(OPERATOR, "GET", `/api/ops/agents/${templateId}`);
    const bundle = structuredClone(j(latest.json).live.bundle);
    bundle.definition.reportTemplates[0].asset.scope = "client";
    const saved = await H.call(OPERATOR, "POST", `/api/ops/agents/${templateId}/versions`, {
      bundle,
    });
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);
    expect(j(saved.json).errors.map((e: { code: string }) => e.code)).toContain(
      "report_template_scope",
    );
  });

  it("refuses what it can't fill", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ filename: "page.html", base64: b64("{{total | money}}") }, "unreadable_template"],
      [{ filename: "page.html", base64: b64("<p>Nothing to fill</p>") }, "no_places"],
      [
        {
          filename: "plain.xlsx",
          base64: b64(readFileSync(resolve(DEFAULT_FIXTURE_DIR, "../tables/vendor-invoices.xlsx"))),
        },
        "no_places",
      ],
      [{ filename: "report.pdf", base64: b64("%PDF-1.7") }, "unreadable_file"],
    ];
    for (const [file, code] of cases) {
      const res = await upload(OPERATOR, templateId, { name: "Bad", file });
      expect(res.status, JSON.stringify(res.json)).toBe(422);
      expect(j(res.json).error?.code ?? j(res.json).code).toBe(code);
    }
    const missing = await upload(OPERATOR, templateId, {
      id: "nope",
      name: "Nope",
      file: { filename: "page.html", base64: b64(PAGE) },
    });
    expect(missing.status).toBe(404);
  });
});
