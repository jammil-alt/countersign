// Send to someone else (docs/agent-setup-plan.md §7, AS7; mock-up screen 4's sheet): the items,
// who they go to (the team first, then the employees in the directory, each saying whether they
// can sign in, or someone not listed), a note, and the email as it will go, written by code from
// the items' own words (core `setupSendWords`, the same words the email is rendered from). An
// employee with no login is invited by sending, the client admin only; anyone else is told to ask
// the admin. An item only an admin answers goes only to an admin.
import {
  type ClientAgentSetup,
  type ClientSetupItem,
  type SetupSendBody,
  type SetupSendPerson,
  type SetupSendResult,
  setupRoutes,
  setupSendWords,
} from "@countersign/core";
import { useState } from "react";
import { useApi, useApiClient } from "../../../api/useApi";
import { useI18n } from "../../../i18n/i18n";
import { Field, Select, TextArea, TextInput } from "../../../ui/forms";
import { Button, ErrorNotice } from "../../../ui/primitives";
import { SheetSection, SideSheet } from "../../../ui/sheet";

const NEW = "new";

export function SendSheet({
  setup,
  items,
  onClose,
  onSent,
}: {
  setup: ClientAgentSetup;
  items: readonly ClientSetupItem[];
  onClose(): void;
  onSent(fresh: ClientAgentSetup, sent: SetupSendResult): void;
}) {
  const { t } = useI18n();
  const api = useApiClient();
  const people = useApi(setupRoutes.portalAgentSetupSendPeople, {
    params: { id: setup.agentId },
  });
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const view = people.data ?? null;
  const listed = (view?.people ?? []).filter((p) => !p.me);
  const person = listed.find((p) => p.id === pick) ?? null;
  const adminsOnly = items.filter((i) => i.sendTo === "admins");
  const isNew = pick === NEW;
  const canInvite = view?.canInvite ?? false;
  const admin = view?.admin ?? null;

  /** Why this person can't be sent these items, in words; null when they can. */
  const refusal = (p: SetupSendPerson | null): string | null => {
    if (isNew) {
      if (!canInvite) return admin ? t("agentSetup.sendSheet.askAdminNew", { admin }) : null;
      return adminsOnly.length > 0 ? onlyAdmins() : null;
    }
    if (!p) return null;
    if (p.kind === "contact") {
      if (!canInvite)
        return t("agentSetup.sendSheet.askAdmin", { admin: admin ?? "", name: p.name });
      return adminsOnly.length > 0 ? onlyAdmins() : null;
    }
    if (!p.canSign) return t("agentSetup.sendSheet.readOnly", { name: p.name });
    if (p.role !== "admin" && adminsOnly.length > 0) return onlyAdmins();
    return null;
  };
  const onlyAdmins = () =>
    t("agentSetup.sendSheet.onlyAdmins", {
      what: adminsOnly.map((i) => `“${i.what}”`).join(", "),
    });

  const refused = refusal(person);
  const toName = isNew ? name.trim() : (person?.name ?? "");
  const ready =
    !refused &&
    (isNew
      ? name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
      : !!person);

  const help = (() => {
    if (refused) return refused;
    if (isNew) return t("agentSetup.sendSheet.newHelp", { client: setup.clientName });
    if (!person) return null;
    if (person.kind === "contact") {
      return t("agentSetup.sendSheet.invites", { name: person.name, client: setup.clientName });
    }
    return person.login === "yes"
      ? t("agentSetup.sendSheet.canSignIn", { name: person.name })
      : t("agentSetup.sendSheet.invited", { name: person.name });
  })();

  const words = setupSendWords({
    askedBy: setup.viewer.name ?? "",
    // The email is in English, as the items' words are; "there" until someone is picked.
    to: toName || "there",
    agent: setup.name,
    about: setup.about,
    lines: items.map((i) => i.mail),
    minutes: items.reduce((n, i) => n + i.minutes, 0),
    note: note.trim() || null,
    lead: setup.lead?.name ?? null,
  });

  async function send() {
    const to: SetupSendBody["to"] = isNew
      ? { name: name.trim(), email: email.trim() }
      : person?.kind === "contact"
        ? { contactId: person.id }
        : { userId: person?.id ?? "" };
    setBusy(true);
    setError(null);
    try {
      const out = await api.call(setupRoutes.portalAgentSetupSend, {
        params: { id: setup.agentId },
        body: {
          itemIds: items.map((i) => i.id),
          to,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      onSent(out.setup, out.sent);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const label = (p: SetupSendPerson) =>
    [
      p.name,
      t(`agentSetup.sendSheet.role.${p.role}`),
      t(`agentSetup.sendSheet.login.${p.login}`),
    ].join(" · ");

  return (
    <SideSheet
      title={t("agentSetup.send")}
      eyebrow={<p className="text-sm text-ink-muted">{t("agentSetup.sendSheet.only")}</p>}
      onClose={onClose}
      testId="agent-setup-send-sheet"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            working={busy}
            disabled={!ready}
            onClick={() => void send()}
            data-testid="agent-setup-send-go"
          >
            {toName
              ? t("agentSetup.sendSheet.sendTo", { name: toName.split(/\s+/)[0] ?? toName })
              : t("agentSetup.sendSheet.sendIt")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <SheetSection label={t("agentSetup.sendSheet.items")}>
          <ul className="list-disc pl-5 text-sm text-ink" data-testid="agent-setup-send-items">
            {items.map((i) => (
              <li key={i.id}>{i.what}</li>
            ))}
          </ul>
        </SheetSection>

        <Field label={t("agentSetup.sendSheet.to")} hint={help ?? undefined}>
          <Select
            value={pick}
            data-testid="agent-setup-send-to"
            onChange={(e) => setPick(e.target.value)}
          >
            <option value="">{t("setup.people.choose")}</option>
            {listed.map((p) => (
              <option key={p.id} value={p.id}>
                {label(p)}
              </option>
            ))}
            <option value={NEW}>{t("agentSetup.sendSheet.notListed")}</option>
          </Select>
        </Field>
        {refused ? (
          <p className="text-sm text-risk" data-testid="agent-setup-send-refused">
            {refused}
          </p>
        ) : null}

        {isNew && canInvite ? (
          <div className="flex flex-col gap-3">
            <Field label={t("agentSetup.sendSheet.name")}>
              <TextInput
                value={name}
                maxLength={200}
                data-testid="agent-setup-send-name"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label={t("agentSetup.sendSheet.email")}>
              <TextInput
                type="email"
                value={email}
                maxLength={254}
                data-testid="agent-setup-send-email"
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          </div>
        ) : null}

        <Field label={t("agentSetup.sendSheet.note")}>
          <TextArea
            rows={2}
            value={note}
            maxLength={2000}
            data-testid="agent-setup-send-note"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>

        <SheetSection label={t("agentSetup.sendSheet.preview")}>
          <div
            className="flex flex-col gap-2 rounded-md border border-line bg-surface-subtle p-4 text-sm text-ink"
            data-testid="agent-setup-send-preview"
          >
            <p className="font-medium">{words.subject}</p>
            <p>{words.greeting}</p>
            <p>{words.intro}</p>
            <ul className="list-disc pl-5">
              {words.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            {words.note ? (
              <p className="border-l-2 border-copper pl-3 text-copper-ink">
                {words.note.from}: “{words.note.text}”
              </p>
            ) : null}
            <span className="self-start rounded-md bg-slate px-3 py-1.5 text-on-slate">
              {words.button}
            </span>
            <p className="text-ink-muted">{words.footer}</p>
          </div>
        </SheetSection>
        {error ? <ErrorNotice error={error} /> : null}
      </div>
    </SideSheet>
  );
}
