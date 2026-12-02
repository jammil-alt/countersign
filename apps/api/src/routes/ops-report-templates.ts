// Back office: report templates (docs/report-templates-plan.md RT1, owner 2026-12-01). The operator
// uploads a report they designed (an .xlsx workbook or an .html page) to an agent; the places it
// has to fill are read from the file in code, the bytes are kept once at their sha256 (the
// platform's for a template agent, the client's own for a client agent), and a new draft version
// carries the template. Nothing is sent to a model; operator only, audited by `mount`.

import {
  createVersion,
  existingBundle,
  latestVersion,
  validateForPublish,
} from "@countersign/agents";
import { ContentStore, readXlsxSlots, XlsxError } from "@countersign/connectors";
import {
  type AgentBundle,
  REPORT_TEMPLATE_TYPES,
  type ReportSlot,
  type ReportTemplate,
  readHtmlSlots,
  reportTemplateKindOf,
  routes,
} from "@countersign/core";
import type { Hono } from "hono";
import { type AppEnv, HttpError, mount } from "../http";
import { versionSummary } from "./mappers";
import { agentInScope } from "./ops-lineage";

function bytesOf(base64: string): Uint8Array {
  try {
    return Uint8Array.from(atob(base64.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  } catch {
    throw new HttpError(400, "invalid_request", "the file isn't base64");
  }
}

/** A template's id from its name: "Monthly sales (PDF)" → `monthly-sales-pdf`. */
function idFrom(name: string, taken: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50)
      .replace(/-+$/, "") || "report";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** The places a template has to fill, or a 422 saying why it can't be used. */
function slotsOf(kind: ReportTemplate["kind"], bytes: Uint8Array): ReportSlot[] {
  let slots: ReportSlot[];
  if (kind === "xlsx") {
    try {
      slots = readXlsxSlots(bytes);
    } catch (error) {
      if (error instanceof XlsxError) throw new HttpError(422, "unreadable_file", error.message);
      throw error;
    }
    if (slots.length === 0) {
      throw new HttpError(
        422,
        "no_places",
        "the workbook has nothing to fill: name the cells a run fills (Formulas → Define Name) or format the rows as a table (Insert → Table)",
      );
    }
  } else {
    let html: string;
    try {
      html = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
    } catch {
      throw new HttpError(422, "unreadable_file", "the page isn't UTF-8 text");
    }
    const read = readHtmlSlots(html);
    if (read.problems.length > 0) {
      throw new HttpError(422, "unreadable_template", read.problems.join("; "));
    }
    slots = read.slots;
    if (slots.length === 0) {
      throw new HttpError(
        422,
        "no_places",
        "the page has nothing to fill: mark each place with {{name}}, and a list with {{#rows}}…{{/rows}}",
      );
    }
  }
  if (slots.length > 500) {
    throw new HttpError(422, "too_many_places", "a template fills at most 500 places");
  }
  return slots;
}

export function opsReportTemplateRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsUploadReportTemplate, async (ctx) => {
    const { tx, body, session, services } = ctx;
    const row = await agentInScope(ctx, ctx.params.id);
    const kind = reportTemplateKindOf(body.file.filename);
    if (!kind)
      throw new HttpError(422, "unreadable_file", "a report template is an .xlsx or .html file");
    const latest = await latestVersion(tx, row.id);
    if (!latest) throw new HttpError(409, "no_version", "save a first version of the agent first");
    const current = latest.bundle.definition.reportTemplates ?? [];
    if (body.id !== undefined && !current.some((t) => t.id === body.id)) {
      throw new HttpError(404, "not_found", `no report template ${body.id}`);
    }

    const bytes = bytesOf(body.file.base64);
    const slots = slotsOf(kind, bytes);
    // DECISION: a template agent's file is the platform's (every client forked from it reads it);
    // a client agent's is that client's own, under its prefix, removed with the client.
    const stored = await new ContentStore(services.deps.objects(services.env)).put({
      tenantId: row.tenantId,
      bytes,
      contentType: REPORT_TEMPLATE_TYPES[kind],
      metadata: { filename: body.file.filename },
    });
    const template: ReportTemplate = {
      id:
        body.id ??
        idFrom(
          body.name,
          current.map((t) => t.id),
        ),
      name: body.name,
      kind,
      asset: {
        scope: row.tenantId === null ? "platform" : "client",
        sha256: stored.sha256,
        filename: body.file.filename,
        size: stored.size,
      },
      slots,
    };
    const reportTemplates = body.id
      ? current.map((t) => (t.id === body.id ? template : t))
      : [...current, template];
    if (reportTemplates.length > 20) {
      throw new HttpError(422, "too_many_templates", "an agent has at most 20 report templates");
    }
    const bundle: AgentBundle = {
      ...latest.bundle,
      definition: { ...latest.bundle.definition, reportTemplates },
    };
    const v = await createVersion(tx, {
      agentId: row.id,
      bundle,
      parentVersionId: latest.id,
      authorType: "operator",
      authorId: session.user.id,
      changeNote: `${body.id ? "Replaced" : "Added"} the report template ${body.name}`,
    });
    const errors = await validateForPublish(tx, row, v.bundle, services.platform.ctx, {
      previous: await existingBundle(tx, v),
    });
    return { version: versionSummary(v), template, errors };
  });
}
