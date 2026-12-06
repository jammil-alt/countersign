// The client page's Data › Test data (`/ops/clients/:clientId/test-data`, docs/test-data-plan.md,
// docs/operations.md "Test data on staging"): put made-up records in a sandbox client's tools,
// many at once, for its agents to read through the real connectors; see every set and clean it up.
// Staging only: the routes answer 404 test_data_off in production and 403 not_sandbox for a client
// that isn't a sandbox, and the page shows only in a sandbox client.
//
// A scenario's parameters arrive as JSON Schema (the seed catalog), so the form is drawn from it:
// numbers, text and switches as fields, and an array of plain rows (a scenario such as "Your own
// bills") as a table you type in or paste a sheet into.

import type { SeedSetView } from "@countersign/core";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { apiRoutes } from "../../api/routes";
import { useApi, useApiClient } from "../../api/useApi";
import { Loaded, Section } from "../../ui/page";
import { Button, Card, EmptyState, ErrorNotice } from "../../ui/primitives";
import { SkeletonRows } from "../../ui/skeleton";
import { StatusChip } from "../../ui/status";
import { Field, Notice, Select, TextArea, TextInput } from "../agents/ui";
import { ClientFrame } from "./ClientFrame";

type Catalog = NonNullable<ReturnType<typeof useApi<typeof apiRoutes.opsSeedCatalog>>["data"]>;
type ConnectorView = Catalog["connectors"][number];
type Schema = {
  type?: string;
  title?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
};

/** "Explicit records" in the scenario list: records in the vendor's own format, as JSON. */
const RECORDS = "__records";

const LANE_WORDS = { simulated: "simulated", vendor: "vendor sandbox" } as const;

const STATUS_CHIP = {
  applied: "done",
  applying: "running",
  cleaned: "idle",
  partial: "failed",
} as const satisfies Record<SeedSetView["status"], string>;
const STATUS_WORDS: Record<SeedSetView["status"], string> = {
  applied: "In place",
  applying: "Adding",
  cleaned: "Cleaned up",
  partial: "Partly in",
};

/** The table columns of an array-of-rows parameter, or null for any other parameter. */
export function rowColumns(
  schema: Schema,
): { key: string; label: string; required: boolean }[] | null {
  const item = schema.type === "array" ? schema.items : undefined;
  if (item?.type !== "object" || !item.properties) return null;
  const required = new Set(item.required ?? []);
  return Object.entries(item.properties).map(([key, s]) => ({
    key,
    label: s.title ?? key,
    required: required.has(key),
  }));
}

/** `12/4/2026` as `2026-12-04`; anything else as it is. */
function isoDay(cell: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cell);
  return m ? `${m[3]}-${m[1]?.padStart(2, "0")}-${m[2]?.padStart(2, "0")}` : cell;
}

/** `$1,999.99` as `1999.99`; anything else as it is. */
function plainAmount(cell: string): string {
  return /^\$?\d{1,3}(,\d{3})*(\.\d+)?$|^\$\d+(\.\d+)?$/.test(cell)
    ? cell.replace(/[$,]/g, "")
    : cell;
}

/**
 * Rows pasted from a sheet (tabs between cells; commas when there are no tabs), in the columns'
 * order. A first row that names the columns is skipped; blank lines are dropped.
 */
export function parsePasted(
  text: string,
  columns: readonly { key: string; label: string }[],
): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const tabs = lines.some((l) => l.includes("\t"));
  const rows = lines.map((l) => l.split(tabs ? "\t" : ",").map((c) => c.trim()));
  const first = rows[0]?.[0]?.toLowerCase();
  const header = columns.some((c) => c.label.toLowerCase() === first || c.key === first);
  return (header ? rows.slice(1) : rows).map((cells) =>
    Object.fromEntries(columns.map((c, i) => [c.key, plainAmount(isoDay(cells[i] ?? ""))])),
  );
}

/** A row as the scenario takes it: empty cells left out. */
const filled = (row: Record<string, string>) =>
  Object.fromEntries(Object.entries(row).filter(([, v]) => v.trim() !== ""));

export function OpsClientTestDataScreen() {
  const { clientId = "" } = useParams();
  const catalog = useApi(apiRoutes.opsSeedCatalog, { params: { id: clientId } });
  const sets = useApi(apiRoutes.opsSeedSets, { params: { id: clientId } });
  return (
    <ClientFrame
      clientId={clientId}
      intro="Put made-up records in the client's tools for its agents to read. Each record carries a reference starting MZ-SEED and stays until you clean it up. Staging only."
    >
      <Loaded state={catalog} skeleton={<SkeletonRows rows={4} columns={1} />}>
        {(c) => (
          <div className="flex flex-col gap-8" data-testid="ops-test-data">
            <AddForm
              clientId={clientId}
              catalog={c}
              onAdded={() => {
                catalog.reload();
                sets.reload();
              }}
            />
            <Loaded state={sets} skeleton={<SkeletonRows rows={3} columns={1} />}>
              {(s) => (
                <SetsTable clientId={clientId} catalog={c} sets={s.sets} onChanged={sets.reload} />
              )}
            </Loaded>
          </div>
        )}
      </Loaded>
    </ClientFrame>
  );
}

function connectorName(catalog: Catalog, id: string): string {
  return catalog.connectors.find((c) => c.connector === id)?.name ?? id;
}

function AddForm({
  clientId,
  catalog,
  onAdded,
}: {
  clientId: string;
  catalog: Catalog;
  onAdded: () => void;
}) {
  const api = useApiClient();
  const usable = catalog.connections.filter((c) => c.lane !== null);
  const [connectionId, setConnectionId] = useState(usable[0]?.id ?? "");
  const connection = usable.find((c) => c.id === connectionId) ?? usable[0];
  const connector = catalog.connectors.find((c) => c.connector === connection?.connector);
  const [simulate, setSimulate] = useState(
    catalog.connectors.find((c) => c.simulated)?.connector ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function connectSimulated() {
    setBusy(true);
    setError(null);
    try {
      const out = await api.call(apiRoutes.opsSeedSimulated, {
        params: { id: clientId },
        body: { connector: simulate },
      });
      setConnectionId(out.connection.id);
      onAdded();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Add test data" testId="ops-test-data-add">
      <Card>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto] md:items-end">
            <Field label="Connection">
              <Select
                data-testid="ops-test-data-connection"
                value={connection?.id ?? ""}
                onChange={(e) => setConnectionId(e.target.value)}
                disabled={usable.length === 0}
              >
                {usable.length === 0 ? (
                  <option value="">No connection takes test data yet</option>
                ) : null}
                {usable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {connectorName(catalog, c.connector)} · {c.lane ? LANE_WORDS[c.lane] : ""} ·{" "}
                    {c.id.slice(0, 8)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end gap-2">
              <Field label="Or connect a simulated tool">
                <Select
                  data-testid="ops-test-data-simulate"
                  value={simulate}
                  onChange={(e) => setSimulate(e.target.value)}
                >
                  {catalog.connectors
                    .filter((c) => c.simulated)
                    .map((c) => (
                      <option key={c.connector} value={c.connector}>
                        {c.name}
                      </option>
                    ))}
                </Select>
              </Field>
              <Button
                data-testid="ops-test-data-simulate-button"
                disabled={!simulate}
                working={busy}
                onClick={connectSimulated}
              >
                Connect
              </Button>
            </div>
          </div>
          {error ? <ErrorNotice error={error} /> : null}
          {connection && connector ? (
            <ScenarioForm
              key={connection.id}
              clientId={clientId}
              connectionId={connection.id}
              connector={connector}
              onAdded={onAdded}
            />
          ) : (
            <p className="text-sm text-ink-muted">
              Connect a simulated tool, or connect the vendor's sandbox in Setup › Connectors.
            </p>
          )}
        </div>
      </Card>
    </Section>
  );
}

function ScenarioForm({
  clientId,
  connectionId,
  connector,
  onAdded,
}: {
  clientId: string;
  connectionId: string;
  connector: ConnectorView;
  onAdded: () => void;
}) {
  const api = useApiClient();
  const [name, setName] = useState(connector.scenarios[0]?.name ?? RECORDS);
  const scenario = connector.scenarios.find((s) => s.name === name);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [json, setJson] = useState("");
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [added, setAdded] = useState<SeedSetView | null>(null);
  const schema = (scenario?.params ?? {}) as Schema;
  const fields = Object.entries(schema.properties ?? {});

  let records: unknown = null;
  let jsonError: string | undefined;
  if (name === RECORDS && json.trim()) {
    try {
      records = JSON.parse(json);
      if (!Array.isArray(records))
        jsonError = 'A list of records: [{ "kind": "…", "data": { … } }]';
    } catch {
      jsonError = "Not JSON yet.";
    }
  }

  async function add() {
    setBusy(true);
    setError(null);
    setAdded(null);
    try {
      const body =
        name === RECORDS
          ? { connection: connectionId, records: records as never, keep }
          : { connection: connectionId, scenario: name, params: paramsOf(fields, values), keep };
      const set = await api.call(apiRoutes.opsSeedApply, { params: { id: clientId }, body });
      setAdded(set);
      onAdded();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const ready = name === RECORDS ? Array.isArray(records) && records.length > 0 : true;
  return (
    <div className="flex flex-col gap-4" data-testid="ops-test-data-form">
      <Field
        label="What to add"
        hint={scenario?.description ?? "Records in the vendor's own format."}
      >
        <Select
          data-testid="ops-test-data-scenario"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setValues({});
            setAdded(null);
          }}
        >
          {connector.scenarios.map((s) => (
            <option key={s.name} value={s.name}>
              {s.title}
            </option>
          ))}
          <option value={RECORDS}>Records in the vendor's format (JSON)</option>
        </Select>
      </Field>
      {name === RECORDS ? (
        <Field
          label="Records"
          hint={`Kinds: ${connector.kinds.join(", ")}. Point at an earlier record of this set with "@record:N".`}
          error={jsonError}
        >
          <TextArea
            data-testid="ops-test-data-json"
            className="font-mono text-sm"
            rows={8}
            invalid={jsonError !== undefined}
            placeholder='[{ "kind": "vendor", "data": { "DisplayName": "Lone Star Lumber" } }]'
            value={json}
            onChange={(e) => setJson(e.target.value)}
          />
        </Field>
      ) : (
        <ParamsFields fields={fields} values={values} onChange={setValues} />
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          data-testid="ops-test-data-keep"
          checked={keep}
          onChange={(e) => setKeep(e.target.checked)}
        />
        Keep it when everything is cleaned up (for flows across several agents)
      </label>
      {error ? <ErrorNotice error={error} /> : null}
      {added ? (
        <Notice tone="positive" testId="ops-test-data-added">
          Added {added.items.length} {added.items.length === 1 ? "record" : "records"}, set MZ-SEED-
          {added.ref}. Search for it in the tool to see them.
        </Notice>
      ) : null}
      <div>
        <Button
          variant="primary"
          data-testid="ops-test-data-add-button"
          disabled={!ready}
          working={busy}
          onClick={add}
        >
          {busy ? "Adding…" : "Add test data"}
        </Button>
      </div>
    </div>
  );
}

/** The values as the scenario takes them: numbers as numbers, rows without their empty cells. */
function paramsOf(
  fields: readonly (readonly [string, Schema])[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, s] of fields) {
    const v = values[key];
    if (v === undefined || v === "") continue;
    if (rowColumns(s)) out[key] = (v as Record<string, string>[]).map(filled);
    else if (s.type === "integer" || s.type === "number") out[key] = Number(v);
    else out[key] = v;
  }
  return out;
}

function ParamsFields({
  fields,
  values,
  onChange,
}: {
  fields: readonly (readonly [string, Schema])[];
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const set = (key: string, v: unknown) => onChange({ ...values, [key]: v });
  const plain = fields.filter(([, s]) => !rowColumns(s));
  const tables = fields.filter(([, s]) => rowColumns(s));
  return (
    <div className="flex flex-col gap-4">
      {plain.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {plain.map(([key, s]) =>
            s.type === "boolean" ? (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  data-testid={`ops-test-data-param-${key}`}
                  checked={Boolean(values[key] ?? s.default)}
                  onChange={(e) => set(key, e.target.checked)}
                />
                {s.title ?? key}
              </label>
            ) : (
              <Field key={key} label={s.title ?? key}>
                <TextInput
                  data-testid={`ops-test-data-param-${key}`}
                  type={s.type === "integer" || s.type === "number" ? "number" : "text"}
                  min={s.minimum}
                  max={s.maximum}
                  value={String(values[key] ?? s.default ?? "")}
                  onChange={(e) => set(key, e.target.value)}
                />
              </Field>
            ),
          )}
        </div>
      ) : null}
      {tables.map(([key, s]) => (
        <RowsEditor
          key={key}
          columns={rowColumns(s) ?? []}
          max={s.maxItems ?? 200}
          rows={(values[key] as Record<string, string>[] | undefined) ?? []}
          onChange={(rows) => set(key, rows)}
        />
      ))}
    </div>
  );
}

/** Rows to type in one by one, or many pasted from a sheet at once. */
function RowsEditor({
  columns,
  max,
  rows,
  onChange,
}: {
  columns: { key: string; label: string; required: boolean }[];
  max: number;
  rows: Record<string, string>[];
  onChange: (rows: Record<string, string>[]) => void;
}) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const blank = () => Object.fromEntries(columns.map((c) => [c.key, ""]));
  const shown = rows.length > 0 ? rows : [blank()];
  const setCell = (i: number, key: string, v: string) =>
    onChange(shown.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  const preview = pasted.trim() ? parsePasted(pasted, columns) : [];
  return (
    <div className="flex flex-col gap-3" data-testid="ops-test-data-rows">
      <div className="ds-card dt dt-ana overflow-x-auto">
        <table>
          <thead>
            <tr className="dt-cols">
              <th className="w-10">#</th>
              {columns.map((c) => (
                <th key={c.key}>
                  {c.label}
                  {c.required ? "" : <span className="text-ink-muted"> (optional)</span>}
                </th>
              ))}
              <th>
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id of their own; their place is it.
              <tr key={i} data-testid={`ops-test-data-row-${i}`}>
                <td className="text-ink-muted">{i + 1}</td>
                {columns.map((c) => (
                  <td key={c.key}>
                    <TextInput
                      aria-label={`${c.label}, row ${i + 1}`}
                      data-testid={`ops-test-data-cell-${i}-${c.key}`}
                      value={r[c.key] ?? ""}
                      onChange={(e) => setCell(i, c.key, e.target.value)}
                    />
                  </td>
                ))}
                <td>
                  <Button
                    variant="ghost"
                    aria-label={`Remove row ${i + 1}`}
                    onClick={() => onChange(shown.filter((_, j) => j !== i))}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          data-testid="ops-test-data-add-row"
          disabled={shown.length >= max}
          onClick={() => onChange([...shown, blank()])}
        >
          Add a row
        </Button>
        <Button
          variant="ghost"
          data-testid="ops-test-data-paste-open"
          onClick={() => setPasting(!pasting)}
        >
          Paste many rows
        </Button>
        <span className="text-sm text-ink-muted" data-testid="ops-test-data-row-count">
          {shown.filter((r) => Object.values(r).some((v) => v.trim())).length} of at most {max} rows
        </span>
      </div>
      {pasting ? (
        <Field
          label="Paste from a sheet"
          hint={`One row a line, cells in this order: ${columns.map((c) => c.label).join(", ")}. Copy them from Excel or Google Sheets, or separate them with commas.`}
        >
          <TextArea
            data-testid="ops-test-data-paste"
            className="font-mono text-sm"
            rows={6}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          <div className="mt-2 flex items-center gap-3">
            <Button
              data-testid="ops-test-data-paste-use"
              disabled={preview.length === 0}
              onClick={() => {
                const kept = rows.filter((r) => Object.values(r).some((v) => v.trim()));
                onChange([...kept, ...preview].slice(0, max));
                setPasted("");
                setPasting(false);
              }}
            >
              Add {preview.length} {preview.length === 1 ? "row" : "rows"}
            </Button>
          </div>
        </Field>
      ) : null}
    </div>
  );
}

function SetsTable({
  clientId,
  catalog,
  sets,
  onChanged,
}: {
  clientId: string;
  catalog: Catalog;
  sets: SeedSetView[];
  onChanged: () => void;
}) {
  const api = useApiClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const open = sets.filter((s) => s.status !== "cleaned");

  async function cleanup(body: { set: string } | { all: true }, key: string) {
    setBusy(key);
    setError(null);
    try {
      await api.call(apiRoutes.opsSeedCleanup, { params: { id: clientId }, body });
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  const title = (s: SeedSetView) => {
    const c = catalog.connectors.find((x) => x.connector === s.connector);
    return s.scenario === "records"
      ? "Records in the vendor's format"
      : (c?.scenarios.find((x) => x.name === s.scenario)?.title ?? s.scenario);
  };

  return (
    <Section
      title="Test data in this client"
      meta={`${open.length} in place`}
      action={
        open.some((s) => !s.keep) ? (
          <Button
            variant="ghost"
            data-testid="ops-test-data-cleanup-all"
            working={busy === "all"}
            onClick={() => cleanup({ all: true }, "all")}
          >
            Clean up all
          </Button>
        ) : null
      }
      testId="ops-test-data-sets"
    >
      {error ? <ErrorNotice error={error} /> : null}
      {sets.length === 0 ? (
        <EmptyState compact line="No test data in this client yet." />
      ) : (
        <div className="ds-card dt dt-ana overflow-x-auto">
          <table data-testid="ops-test-data-sets-table">
            <thead>
              <tr className="dt-cols">
                <th>Reference</th>
                <th>Tool</th>
                <th>What</th>
                <th className="text-right">Records</th>
                <th>Status</th>
                <th>Added</th>
                <th>
                  <span className="sr-only">Clean up</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sets.map((s) => (
                <tr key={s.id} data-testid={`ops-test-data-set-${s.ref}`}>
                  <td className="font-mono text-sm">
                    MZ-SEED-{s.ref}
                    {s.keep ? <span className="ml-2 text-ink-muted">kept</span> : null}
                  </td>
                  <td>
                    {connectorName(catalog, s.connector)}
                    <span className="text-ink-muted"> · {LANE_WORDS[s.lane]}</span>
                  </td>
                  <td>
                    <details>
                      <summary className="cursor-pointer">{title(s)}</summary>
                      <ul className="mt-1 text-sm text-ink-muted">
                        {s.items.map((i) => (
                          <li key={i.n}>
                            {i.reference} · {i.kind} {i.id}
                            {i.outcome ? ` · ${i.outcome}` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                    {s.notes.length > 0 ? (
                      <p className="text-sm text-ink-muted">{s.notes.join(" ")}</p>
                    ) : null}
                  </td>
                  <td className="text-right">{s.items.length}</td>
                  <td>
                    <StatusChip state={STATUS_CHIP[s.status]}>{STATUS_WORDS[s.status]}</StatusChip>
                  </td>
                  <td className="whitespace-nowrap text-ink-muted">
                    {new Date(s.createdAt).toLocaleString()}
                  </td>
                  <td>
                    {s.status === "cleaned" ? null : (
                      <Button
                        variant="ghost"
                        data-testid={`ops-test-data-cleanup-${s.ref}`}
                        working={busy === s.id}
                        onClick={() => cleanup({ set: s.id }, s.id)}
                      >
                        Clean up
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
