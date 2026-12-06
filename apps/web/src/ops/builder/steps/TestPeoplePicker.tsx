// Test people in Try it (owner, 2026-12-04; AS8 extended to every client, both environments): a
// test run's emails, texts and calls go only to the people set here, and anyone else is held and
// shown. Three ways to add one: a new contact (saved to the client's people), a person from the
// client's list, or a one-off tester (kept on this run only). Someone outside the client's team and
// ours shows a notice naming them and is added only with its own tick; the API refuses an
// external pick without it (`confirmExternal`), so the tick here is never the only check.
import type { TestPersonPick } from "@countersign/core";
import { useId, useState } from "react";
import { apiRoutes } from "../../../api/routes";
import { useApi, useApiClient } from "../../../api/useApi";
import { ErrorNotice } from "../../../ui/ErrorState";
import { Select, TextInput } from "../../../ui/forms";
import { Button } from "../../../ui/primitives";

/** One test person as picked, with what the panel shows of them. */
export interface PickedTester {
  key: string;
  pick: TestPersonPick;
  name: string;
  address: string;
  /** Not known to be the client's team or ours: the notice and the tick show. */
  external: boolean;
  confirmed: boolean;
}

/** What the run is sent: each pick, with its tick. */
export function testPeopleBody(picked: readonly PickedTester[]): TestPersonPick[] {
  return picked.map((p) =>
    p.external && p.confirmed ? { ...p.pick, confirmExternal: true } : p.pick,
  );
}

/** Whether every external person picked has their tick. */
export function testPeopleReady(picked: readonly PickedTester[]): boolean {
  return picked.every((p) => !p.external || p.confirmed);
}

type Mode = "list" | "new" | "once";

export function TestPeoplePicker(props: {
  clientId: string | null;
  picked: PickedTester[];
  onChange: (next: PickedTester[]) => void;
  disabled?: boolean;
}) {
  const api = useApiClient();
  const people = useApi(
    apiRoutes.opsContacts,
    props.clientId ? { params: { id: props.clientId } } : null,
  );
  const [mode, setMode] = useState<Mode>("list");
  const [chosen, setChosen] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const field = useId();
  const items = people.data?.items ?? [];
  const add = (p: PickedTester) => {
    if (props.picked.some((x) => x.key === p.key)) return;
    props.onChange([...props.picked, p]);
  };
  const fromList = (id: string) => {
    const c = items.find((x) => x.id === id);
    if (!c) return;
    add({
      key: `p:${c.id}`,
      pick: { personId: c.id },
      name: c.name,
      address: [c.email, c.phone].filter(Boolean).join(", "),
      // DECISION: the panel's notice follows the person's relationship (an employee is the
      // client's team); the API also counts anyone with a login here as the team or ours.
      external: c.relationship !== "employee",
      confirmed: false,
    });
  };
  const clearForm = () => {
    setName("");
    setEmail("");
    setPhone("");
  };
  async function addTyped() {
    const e = email.trim().toLowerCase();
    const n = phone.trim();
    if (!e && !n) return;
    setError(null);
    if (mode === "once") {
      add({
        key: `o:${e}:${n}`,
        pick: {
          ...(name.trim() ? { name: name.trim() } : {}),
          ...(e ? { email: e } : {}),
          ...(n ? { phone: n } : {}),
        },
        name: name.trim() || e || n,
        address: [e, n].filter(Boolean).join(", "),
        // A one-off tester is judged by the API (a login or a contact of the client's team);
        // here the tick is asked for every one.
        external: true,
        confirmed: false,
      });
      clearForm();
      return;
    }
    if (!props.clientId || !name.trim()) return;
    setSaving(true);
    try {
      const channels = [
        ...(e ? (["email"] as const) : []),
        ...(n ? (["sms", "voice"] as const) : []),
      ];
      const out = await api.call(apiRoutes.opsCreateContact, {
        params: { id: props.clientId },
        body: {
          name: name.trim(),
          ...(e ? { email: e } : {}),
          ...(n ? { phone: n } : {}),
          consent: { channels, source: "Added as a test person in Try it" },
        },
      });
      people.reload();
      const c = out.contact;
      add({
        key: `p:${c.id}`,
        pick: { personId: c.id },
        name: c.name,
        address: [c.email, c.phone].filter(Boolean).join(", "),
        external: c.relationship !== "employee",
        confirmed: false,
      });
      clearForm();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }
  const set = (key: string, patch: Partial<PickedTester>) =>
    props.onChange(props.picked.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  return (
    <section
      className="flex flex-col gap-2"
      data-testid="steps-try-testers"
      aria-labelledby={field}
    >
      <span id={field} className="text-sm text-ink">
        Test people
      </span>
      <p className="text-xs text-ink-muted">
        Its emails, texts and calls go only to the people here. Anyone else is held and shown.
      </p>
      <fieldset className="ds-seg self-start" aria-label="Add a test person">
        {(
          [
            ["list", "From their people"],
            ["new", "New contact"],
            ["once", "One-off tester"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            disabled={props.disabled}
            data-testid={`steps-try-testers-${m}`}
            onClick={() => setMode(m)}
          >
            {label}
          </button>
        ))}
      </fieldset>
      {mode === "list" ? (
        <div className="flex items-center gap-2">
          <Select
            aria-label="The client's people"
            data-testid="steps-try-testers-pick"
            value={chosen}
            disabled={props.disabled || !props.clientId}
            onChange={(e) => setChosen(e.target.value)}
          >
            <option value="">Pick a person</option>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.email || c.phone ? ` (${[c.email, c.phone].filter(Boolean).join(", ")})` : ""}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            disabled={props.disabled || !chosen}
            data-testid="steps-try-testers-add"
            onClick={() => {
              fromList(chosen);
              setChosen("");
            }}
          >
            Add
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <TextInput
            aria-label="Name"
            placeholder="Name"
            value={name}
            disabled={props.disabled}
            data-testid="steps-try-testers-name"
            onChange={(e) => setName(e.target.value)}
          />
          <TextInput
            aria-label="Email"
            type="email"
            placeholder="Email"
            value={email}
            disabled={props.disabled}
            data-testid="steps-try-testers-email"
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextInput
            aria-label="Phone"
            type="tel"
            placeholder="Phone, like +15125551234"
            value={phone}
            disabled={props.disabled}
            data-testid="steps-try-testers-phone"
            onChange={(e) => setPhone(e.target.value)}
          />
          <p className="text-xs text-ink-muted">
            {mode === "new"
              ? "Saved to the client's people, who agreed to test messages."
              : "For this run only: kept on the run's record, not saved to the client's people."}
          </p>
          <Button
            type="button"
            className="self-start"
            disabled={
              props.disabled ||
              saving ||
              (!email.trim() && !phone.trim()) ||
              (mode === "new" && !name.trim())
            }
            data-testid="steps-try-testers-save"
            onClick={() => void addTyped()}
          >
            {mode === "new" ? "Add contact" : "Add tester"}
          </Button>
        </div>
      )}
      {error ? <ErrorNotice error={error} /> : null}
      {props.picked.length > 0 ? (
        <ul className="flex flex-col border border-line" data-testid="steps-try-testers-list">
          {props.picked.map((p) => (
            <li
              key={p.key}
              className="flex flex-col gap-1 border-b border-line px-3 py-2 text-sm last:border-b-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink">
                  {p.name}
                  <span className="text-ink-muted">{p.address ? ` · ${p.address}` : ""}</span>
                  {"personId" in p.pick ? null : <span className="text-ink-muted"> · one-off</span>}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={props.disabled}
                  onClick={() => props.onChange(props.picked.filter((x) => x.key !== p.key))}
                >
                  Remove
                </Button>
              </div>
              {p.external ? (
                <label className="flex items-start gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-[var(--slate)]"
                    checked={p.confirmed}
                    disabled={props.disabled}
                    data-testid="steps-try-testers-confirm"
                    onChange={(e) => set(p.key, { confirmed: e.target.checked })}
                  />
                  <span>
                    {"personId" in p.pick
                      ? `${p.name} isn't on the client's team or ours.`
                      : `${p.name} may not be on the client's team or ours.`}{" "}
                    Yes, send test messages to this person.
                  </span>
                </label>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
