// The Sandbox's sample company (packages/core `sampleCompanyRoutes`): on the Sandbox's Records
// page, one button fills the Sandbox with an invented business, Ridgeline Builders, so a
// workflow's lookups and Match steps find records. The operator may add themselves as one of its
// employees, so their own email and texts arrive as an employee's. Pressing it again adds only
// what is missing. Shown in the Sandbox client only (the API refuses it anywhere else).
import type {
  SampleCompanyCounts,
  SampleCompanyResult,
  SampleQboKind,
  SampleQboResult,
  SampleQboRow,
} from "@countersign/core";
import { useState } from "react";
import { apiRoutes } from "../../api/routes";
import { useApi, useApiClient } from "../../api/useApi";
import { Field, TextInput } from "../../ui/forms";
import { PhoneInput, phoneForApi, phoneForField } from "../../ui/PhoneInput";
import { Badge, Button, Card, ErrorNotice, type Tone } from "../../ui/primitives";
import { plural } from "../../usage/format";

const COUNT_WORDS: [keyof SampleCompanyCounts, string, string][] = [
  ["vendors", "vendor", "vendors"],
  ["organizations", "organization", "organizations"],
  ["contacts", "person", "people"],
  ["ledgerAccounts", "account", "accounts"],
  ["ledgerNotes", "account note", "account notes"],
  ["masterItems", "master item", "master items"],
  ["vendorItems", "vendor item", "vendor items"],
  ["transactions", "bill or purchase", "bills and purchases"],
];

/** "8 vendors · 12 organizations · …", leaving out kinds with none. */
export function sampleCounts(counts: SampleCompanyCounts): string {
  return COUNT_WORDS.filter(([k]) => counts[k] > 0)
    .map(([k, one, many]) => plural(counts[k], one, many))
    .join(" · ");
}

export function SampleCompanySetup({
  clientId,
  onDone,
}: {
  clientId: string;
  /** After it ran: read the page's records again. */
  onDone?: () => void;
}) {
  const api = useApiClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [result, setResult] = useState<SampleCompanyResult | null>(null);
  // Your email or phone needs your name with it.
  const needsName = !name.trim() && (email.trim() !== "" || phone.trim() !== "");

  async function run() {
    setBusy(true);
    setProblem(null);
    try {
      const you = name.trim()
        ? {
            name: name.trim(),
            ...(email.trim() ? { email: email.trim() } : {}),
            ...(phone.trim() ? { phone: phoneForApi(phone) } : {}),
          }
        : undefined;
      const res = await api.call(apiRoutes.opsSandboxSampleCompany, {
        params: { id: clientId },
        body: you ? { you } : {},
      });
      setResult(res);
      onDone?.();
    } catch (e) {
      setProblem(e);
    } finally {
      setBusy(false);
    }
  }

  const added = result ? Object.values(result.added).reduce((a, b) => a + b, 0) : 0;
  return (
    <Card title="Sample company" testId="ops-sample-company" className="mb-6 max-w-3xl">
      <p className="text-sm text-ink-muted">
        Fills Mezonas Lab with Ridgeline Builders, an invented contractor: 8 vendors with their reps
        and email domains, 4 employees, 3 customers and their projects, a chart of accounts, 15
        master items with the vendors' SKUs and prices, and 10 bills and purchases. Every name,
        address and number is made up, and it is added to Mezonas Lab only. Running it again adds
        only what is missing.
      </p>
      <p className="mt-2 text-sm text-ink-muted">
        Add yourself as one of its employees to send it real email or texts as staff.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field
          label="Your name"
          error={needsName ? "Add your name to be added as an employee" : undefined}
          testId="ops-sample-company-name"
        >
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            invalid={needsName}
            data-testid="ops-sample-company-name"
          />
        </Field>
        <Field label="Your email">
          <TextInput
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            data-testid="ops-sample-company-email"
          />
        </Field>
        <Field label="Your phone" hint="10 digits for a US number; another with its country code">
          <PhoneInput value={phone} onChange={setPhone} data-testid="ops-sample-company-phone" />
        </Field>
      </div>
      <div className="mt-4">
        <Button
          variant="primary"
          working={busy}
          disabled={needsName}
          onClick={() => void run()}
          data-testid="ops-sample-company-run"
        >
          Set up the sample company
        </Button>
      </div>
      {problem ? (
        <div className="mt-3">
          <ErrorNotice error={problem} />
        </div>
      ) : null}
      <SampleQuickBooks clientId={clientId} />
      {result ? (
        <div className="mt-4" data-testid="ops-sample-company-result">
          <p role="status" className="text-ink figures" data-testid="ops-sample-company-counts">
            {added === 0
              ? `Already set up: ${sampleCounts(result.counts)}.`
              : `${result.company.name} is in Mezonas Lab: ${sampleCounts(result.counts)}.`}
          </p>
          <h3 className="mt-4 text-sm font-medium text-ink">Employees</h3>
          <ul
            className="mt-1 flex flex-col gap-1 text-sm"
            data-testid="ops-sample-company-employees"
          >
            {result.employees.map((p) => (
              <li key={p.contactId} className="text-ink">
                {p.name}
                {p.you ? " (you)" : p.title ? `, ${p.title}` : ""}
                <span className="text-ink-muted figures">
                  {[p.email, p.phone].filter(Boolean).length > 0
                    ? ` · ${[p.email, p.phone ? phoneForField(p.phone) : null].filter(Boolean).join(" · ")}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
          {result.examples.length > 0 ? (
            <>
              <h3 className="mt-4 text-sm font-medium text-ink">To try a step with</h3>
              <ul
                className="mt-1 flex flex-col gap-1 text-sm"
                data-testid="ops-sample-company-examples"
              >
                {result.examples.map((x) => (
                  <li key={x.what} className="text-ink-muted">
                    {x.what}: <span className="text-ink">{x.value}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

const KIND_WORDS: Record<SampleQboKind, string> = {
  account: "Account",
  vendor: "Vendor",
  customer: "Customer",
  job: "Job",
  item: "Product or service",
  bill: "Bill",
  purchase: "Card purchase",
  invoice: "Invoice",
  payment: "Payment",
};

/** What one record is, or what happened to it: a word, with its tone. */
function rowState(r: SampleQboRow): { word: string; tone: Tone } {
  switch (r.outcome) {
    case "created":
      return { word: "Added", tone: "positive" };
    case "failed":
      return { word: "Failed", tone: "risk" };
    case "skipped":
      return { word: "Left out", tone: "neutral" };
    case "there":
      return { word: "Already there", tone: "neutral" };
    default:
      return r.status === "create"
        ? { word: "To add", tone: "accent" }
        : r.status === "there"
          ? { word: "Already there", tone: "neutral" }
          : { word: "Left out", tone: "neutral" };
  }
}

/**
 * Owner, 2026-11-29: the sample company put into the Sandbox's QuickBooks (an Intuit sandbox
 * company), so QuickBooks and Mezonas' records tell the same story. First a preview of what it
 * would add and what is already there; Apply is the operator's sign-off on that preview, and each
 * record goes in as a change they signed. Running it again adds nothing.
 */
export function SampleQuickBooks({ clientId }: { clientId: string }) {
  const api = useApiClient();
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [shown, setShown] = useState<{ result: SampleQboResult; requestId: string } | null>(null);

  async function preview() {
    setBusy("preview");
    setProblem(null);
    try {
      const result = await api.call(apiRoutes.opsSandboxSampleQuickBooks, {
        params: { id: clientId },
        body: { apply: false },
      });
      // One request id per preview shown, so a second click on Apply makes nothing twice.
      setShown({ result, requestId: crypto.randomUUID() });
    } catch (e) {
      setProblem(e);
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!shown) return;
    setBusy("apply");
    setProblem(null);
    try {
      const result = await api.call(apiRoutes.opsSandboxSampleQuickBooks, {
        params: { id: clientId },
        body: { apply: true, confirm: shown.result.token, requestId: shown.requestId },
      });
      setShown({ result, requestId: shown.requestId });
    } catch (e) {
      setProblem(e);
    } finally {
      setBusy(null);
    }
  }

  const r = shown?.result;
  return (
    <div className="mt-6 border-t border-line pt-4" data-testid="ops-sample-qbo">
      <h3 className="text-sm font-medium text-ink">In QuickBooks too</h3>
      <p className="mt-1 text-sm text-ink-muted">
        Puts Ridgeline Builders into Mezonas Lab's QuickBooks, an Intuit sandbox company only: its
        accounts, vendors, customers and their jobs, products and services, bills, card purchases,
        six invoices, three of them more than 30 days overdue, and two payments: half of one overdue
        invoice, and a check for another that isn't applied yet. You see what it adds first, and
        each record goes in as a change you sign. Records already there are left as they are.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          working={busy === "preview"}
          disabled={busy !== null}
          onClick={() => void preview()}
          data-testid="ops-sample-qbo-preview"
        >
          Put it in QuickBooks
        </Button>
        {r && !r.applied && r.counts.create > 0 ? (
          <Button
            variant="primary"
            working={busy === "apply"}
            disabled={busy !== null}
            onClick={() => void apply()}
            data-testid="ops-sample-qbo-apply"
          >
            Apply
          </Button>
        ) : null}
      </div>
      {problem ? (
        <div className="mt-3">
          <ErrorNotice error={problem} />
        </div>
      ) : null}
      {r ? (
        <div className="mt-4" data-testid="ops-sample-qbo-result">
          <p role="status" className="text-ink figures" data-testid="ops-sample-qbo-summary">
            {r.applied
              ? `Added ${r.counts.created} to ${r.connection.accountName ?? "QuickBooks"}${
                  r.counts.failed > 0 ? `; ${r.counts.failed} failed` : ""
                }.`
              : r.counts.create === 0
                ? `${r.connection.accountName ?? "QuickBooks"} already has the sample company: nothing to add.`
                : `${r.counts.create} to add to ${r.connection.accountName ?? "QuickBooks"}, ${r.counts.there} already there, ${r.counts.skip} left out.`}
          </p>
          {r.notes.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-muted">
              {r.notes.map((n) => (
                <li key={n}>{n}.</li>
              ))}
            </ul>
          ) : null}
          <div className="dt mt-3 overflow-x-auto">
            <table data-testid="ops-sample-qbo-rows">
              <thead>
                <tr className="dt-cols">
                  <th>What</th>
                  <th>Name</th>
                  <th>In QuickBooks</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {r.rows.map((row) => {
                  const state = rowState(row);
                  return (
                    <tr key={row.key} data-testid={`ops-sample-qbo-row-${row.key}`}>
                      <td className="text-ink-muted">{KIND_WORDS[row.kind]}</td>
                      <td className="text-ink figures">{row.name}</td>
                      <td>
                        <Badge tone={state.tone}>{state.word}</Badge>
                      </td>
                      <td className="text-sm text-ink-muted">{row.error ?? row.note ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Owner, 2026-11-27: where the Sandbox's messages to its made-up people go instead (core
 * `sandboxRedirect`), so the operator can answer as them. Unset, those messages are kept, not
 * sent (owner, 2026-11-30: the persona inbox).
 */
export function SandboxDeliverySetting({ clientId }: { clientId: string }) {
  const api = useApiClient();
  const { data, error, reload } = useApi(apiRoutes.opsSandboxDelivery, {
    params: { id: clientId },
  });
  // What the operator typed; undefined shows what is saved.
  const [email, setEmail] = useState<string | undefined>(undefined);
  const [phone, setPhone] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const shownEmail = email ?? data?.email ?? "";
  const shownPhone = phone ?? phoneForField(data?.phone);

  async function save() {
    setBusy(true);
    setSaved(false);
    setProblem(null);
    try {
      await api.call(apiRoutes.opsSetSandboxDelivery, {
        params: { id: clientId },
        body: { email: shownEmail.trim() || null, phone: phoneForApi(shownPhone) || null },
      });
      setEmail(undefined);
      setPhone(undefined);
      setSaved(true);
      reload();
    } catch (e) {
      setProblem(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Messages to made-up people"
      testId="ops-sandbox-delivery"
      className="mb-6 max-w-3xl"
    >
      <p className="text-sm text-ink-muted">
        When a Mezonas Lab agent runs live and emails or texts one of the sample company's made-up
        people (an example.com address or a 555-01xx number), we send it to you instead, marked with
        their name, so you can answer as them. Use your own email and phone as the sample company
        has them. With nothing set, they aren't sent: we keep them in each person's inbox, where you
        or Claude can answer as them.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorNotice error={error} onRetry={reload} />
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Email to">
          <TextInput
            type="email"
            value={shownEmail}
            onChange={(e) => {
              setEmail(e.target.value);
              setSaved(false);
            }}
            autoComplete="email"
            data-testid="ops-sandbox-delivery-email"
          />
        </Field>
        <Field
          label="Texts and calls to"
          hint="10 digits for a US number; another with its country code"
        >
          <PhoneInput
            value={shownPhone}
            onChange={(v) => {
              setPhone(v);
              setSaved(false);
            }}
            data-testid="ops-sandbox-delivery-phone"
          />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          working={busy}
          disabled={!data}
          onClick={() => void save()}
          data-testid="ops-sandbox-delivery-save"
        >
          Save
        </Button>
        {saved ? (
          <span role="status" className="text-sm text-positive">
            Saved.
          </span>
        ) : null}
      </div>
      {problem ? (
        <div className="mt-3">
          <ErrorNotice error={problem} />
        </div>
      ) : null}
    </Card>
  );
}
