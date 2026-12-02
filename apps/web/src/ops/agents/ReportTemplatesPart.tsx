// Report templates (docs/report-templates-plan.md RT1) in an agent's Settings: the reports this
// agent fills, each a file the operator designed (an .xlsx workbook or an .html page) and the
// places in it a run fills. Adding or replacing one uploads the file; the server reads its places
// and saves a new draft version. Back office only.
import type { AgentBundle, ReportTemplate } from "@countersign/core";
import { useRef, useState } from "react";
import type { ResponseOf } from "../../api/client";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { Field, TextInput } from "../../ui/forms";
import { Button, Card, EmptyState, Tag } from "../../ui/primitives";
import { errorText, Notice, useAction } from "./ui";

/** 5 MB, the most a template may be (core's `REPORT_TEMPLATE_MAX_BYTES`). */
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ".xlsx,.html,.htm";

type Uploaded = ResponseOf<typeof apiRoutes.opsUploadReportTemplate>;

function base64Of(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

const KIND_LABEL: Record<ReportTemplate["kind"], string> = { xlsx: "Excel", html: "HTML" };

/** "3 values and 1 table: Period, Total, Due date; Sales (Customer, Invoice, Amount)". */
function placesText(t: ReportTemplate): string {
  const values = t.slots.filter((s) => s.kind === "value");
  const tables = t.slots.filter((s) => s.kind === "table");
  const count = [
    values.length ? `${values.length} ${values.length === 1 ? "value" : "values"}` : "",
    tables.length ? `${tables.length} ${tables.length === 1 ? "table" : "tables"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  const names = [
    values.map((s) => s.name).join(", "),
    tables.map((s) => `${s.name} (${(s.columns ?? []).join(", ")})`).join("; "),
  ]
    .filter(Boolean)
    .join("; ");
  return `${count}: ${names}`;
}

export function ReportTemplatesPart({
  agent,
  latest,
  bundle,
  onChanged,
}: {
  agent: AgentSummary;
  /** Whether the agent has a version to add to. */
  latest: boolean;
  /** The newest version's bundle (the draft, else the live one). */
  bundle: AgentBundle | null;
  onChanged(): void;
}) {
  const upload = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  /** The template a picked file replaces; null adds a new one. */
  const [replacing, setReplacing] = useState<ReportTemplate | null>(null);
  const [tooLarge, setTooLarge] = useState(false);
  const [saved, setSaved] = useState<Uploaded | null>(null);
  const templates = bundle?.definition.reportTemplates ?? [];

  function pick(t: ReportTemplate | null) {
    setReplacing(t);
    input.current?.click();
  }

  async function send(f: File) {
    setSaved(null);
    setTooLarge(f.size > MAX_BYTES);
    if (f.size > MAX_BYTES) return;
    const res = await upload.call(apiRoutes.opsUploadReportTemplate, {
      params: { id: agent.id },
      body: {
        ...(replacing ? { id: replacing.id } : {}),
        name: replacing?.name ?? name.trim(),
        file: { filename: f.name, base64: base64Of(await f.arrayBuffer()) },
      },
    });
    if (res.ok) {
      setSaved(res.data);
      setName("");
      onChanged();
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="agent-settings-reports-part">
      <div>
        <h2 className="type-subheading text-ink">Report templates</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Reports this agent fills, designed once as an Excel workbook or an HTML page. In Excel,
          name each cell a run fills and format its rows as a table; in HTML, mark places with{" "}
          <code>{"{{total}}"}</code> and lists with <code>{"{{#rows}}…{{/rows}}"}</code>. Each
          upload makes a new draft version.{" "}
          {agent.kind === "template"
            ? "Clients' agents get the file when you merge the new version into each."
            : "A file uploaded here is this client's own and never goes to the template."}
        </p>
      </div>
      {saved ? (
        <Notice tone={saved.errors.length ? "warning" : "positive"} testId="agent-reports-saved">
          Saved v{saved.version.version} as a draft with {saved.template.name}: it fills{" "}
          {placesText(saved.template)}.
          {saved.errors.length ? (
            <>
              {" "}
              Before it can be published:
              <ul className="mt-2 list-disc pl-5">
                {saved.errors.map((e) => (
                  <li key={`${e.stepId}:${e.field}:${e.code}`}>{e.message}</li>
                ))}
              </ul>
            </>
          ) : (
            " Publish it from the bar above."
          )}
        </Notice>
      ) : null}
      {upload.error ? (
        <Notice tone="warning" testId="agent-reports-error">
          {errorText(upload.error)}
        </Notice>
      ) : null}
      {tooLarge ? (
        <Notice tone="warning">The file is over 5 MB; a template is at most 5 MB.</Notice>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        data-testid="agent-reports-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void send(f);
          e.target.value = "";
        }}
      />
      {!latest ? <EmptyState>This agent has no versions yet.</EmptyState> : null}
      {latest && templates.length === 0 ? <EmptyState>No report templates yet.</EmptyState> : null}
      {templates.map((t) => (
        <Card key={t.id} testId={`agent-report-${t.id}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-ink">{t.name}</span>
                <Tag>{KIND_LABEL[t.kind]}</Tag>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                {t.asset.filename} ·{" "}
                {t.asset.scope === "platform" ? "the template's file" : "this client's file"}
              </p>
              <p className="mt-1 text-sm text-ink">Fills {placesText(t)}</p>
            </div>
            <Button
              size="sm"
              disabled={!latest}
              working={upload.busy && replacing?.id === t.id}
              data-testid={`agent-report-${t.id}-replace`}
              onClick={() => pick(t)}
            >
              Replace file
            </Button>
          </div>
        </Card>
      ))}
      {latest ? (
        <Card testId="agent-reports-add">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Name" className="min-w-60 flex-1">
              <TextInput
                value={name}
                maxLength={120}
                placeholder="Monthly sales"
                data-testid="agent-reports-name"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Button
              variant="primary"
              disabled={!name.trim()}
              working={upload.busy && replacing === null}
              data-testid="agent-reports-add-file"
              onClick={() => pick(null)}
            >
              Choose a file
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
