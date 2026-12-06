// The definition editor (ARCHITECTURE §9.1, §15 "editor"): identity, instructions, skills with
// their settings (forms from each skill's settings schema), permissions and default approver,
// budgets. Saving makes a new draft version from the version it was opened on; the workflows are
// kept as they are (the builder edits them). The same editor serves templates and client agents.
import {
  type AgentBundle,
  type AgentData,
  type ConclusionReview,
  type EmailIntakeMode,
  HYPER_CARE_RUNS,
  type OversightReview,
  OWNER_REVIEW_CHOICES,
  SKILL_KIND_LABEL,
  type SkillOption,
} from "@countersign/core";
import { useMemo, useState } from "react";
import type { ResponseOf } from "../../api/client";
import { type AgentSummary, apiRoutes, type VersionSummary } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { Badge, Button, Card, SectionLabel, Tag } from "../../ui/primitives";
import { ParameterValueInput, parameterText } from "../skills/parameters";
import { canAdjust, ParameterAdjust, ScheduleAdjustCard } from "./AdjustableFields";
import type { AdjustDraft } from "./adjustable-form";
import { DataSetsCard } from "./DataSetsCard";
import {
  APPROVER_ROLES,
  applyForm,
  checkBundle,
  type DefinitionForm,
  formFromBundle,
  MODEL_OPTIONS,
  modelOptionLabel,
  optionFor,
  type SettingValue,
  validateForm,
} from "./definition-form";
import { Field, isCode, Notice, Select, TextArea, TextInput, useAction } from "./ui";

/** The bundle with the agent's data sets (left out when it grants nothing, so it hashes as before). */
export function withData(next: AgentBundle, data: AgentData | undefined): AgentBundle {
  const { data: _old, ...definition } = next.definition as typeof next.definition & {
    data?: AgentData;
  };
  const empty = !data || (data.grants.length === 0 && data.sets.length === 0);
  return {
    ...next,
    definition: (empty ? definition : { ...definition, data }) as typeof next.definition,
  };
}

/** POST /api/ops/agents/:id/versions: the draft, and what would stop it from publishing. */
export type SaveResult = ResponseOf<typeof apiRoutes.opsSaveVersion>;

export function DefinitionEditor({
  agent,
  from,
  bundle,
  skills,
  onSaved,
  onNoChange,
}: {
  agent: AgentSummary;
  /** The version the editor was opened on: the new draft's parent. */
  from: VersionSummary;
  bundle: AgentBundle;
  /** The skills this agent may use (GET /api/ops/agents/:id/skills). */
  skills: readonly SkillOption[];
  onSaved(result: SaveResult): void;
  onNoChange(): void;
}) {
  const [form, setForm] = useState<DefinitionForm>(() => formFromBundle(bundle));
  // Step model §10f: the agent's data sets, saved with its version beside the form's fields.
  const opened = (bundle.definition as { data?: AgentData }).data;
  const [data, setData] = useState<AgentData | undefined>(opened);
  const [changeNote, setChangeNote] = useState("");
  const [releaseNote, setReleaseNote] = useState("");
  const [touched, setTouched] = useState(false);
  const save = useAction();
  const errors = useMemo(() => validateForm(form, skills), [form, skills]);
  const hasErrors = Object.keys(errors).length > 0;
  const shown = touched ? errors : {};

  const set = <K extends keyof DefinitionForm>(key: K, value: DefinitionForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function onSave() {
    setTouched(true);
    if (hasErrors) return;
    const next = withData(applyForm(bundle, form, skills), data);
    if (checkBundle(next)) return;
    const res = await save.call(apiRoutes.opsSaveVersion, {
      params: { id: agent.id },
      body: {
        bundle: next,
        parentVersionId: from.id,
        ...(changeNote.trim() ? { changeNote: changeNote.trim() } : {}),
        ...(agent.kind === "template" && releaseNote.trim()
          ? { releaseNote: releaseNote.trim() }
          : {}),
      },
    });
    if (res.ok) onSaved(res.data);
    else if (isCode(res.error, "no_op")) {
      // The API's hash check: nothing changed since `from`, so no version was made.
      save.clear();
      onNoChange();
    }
  }

  const bundleProblem =
    touched && !hasErrors ? checkBundle(withData(applyForm(bundle, form, skills), data)) : null;

  return (
    <div className="flex flex-col gap-5" data-testid="agent-editor">
      <Card>
        <SectionLabel>Identity</SectionLabel>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Name" error={shown.name} testId="agent-editor-name">
            <TextInput
              data-testid="agent-editor-name-input"
              value={form.name}
              invalid={Boolean(shown.name)}
              onChange={(e) => set("name", e.target.value)}
            />
          </Field>
          <Field label="Area" hint="What part of the business it works in, e.g. Purchasing.">
            <TextInput
              data-testid="agent-editor-role-input"
              value={form.role}
              onChange={(e) => set("role", e.target.value)}
            />
          </Field>
          <Field label="Mission" className="md:col-span-2">
            <TextArea
              data-testid="agent-editor-mission-input"
              rows={2}
              value={form.mission}
              onChange={(e) => set("mission", e.target.value)}
            />
          </Field>
          <Field label="Model" error={shown.modelId} testId="agent-editor-model">
            <Select
              data-testid="agent-editor-model-select"
              value={form.modelId}
              onChange={(e) => set("modelId", e.target.value)}
            >
              {[...new Set([...MODEL_OPTIONS, form.modelId])].filter(Boolean).map((m) => (
                <option key={m} value={m}>
                  {modelOptionLabel(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Max tokens per answer"
            error={shown.maxTokens}
            testId="agent-editor-max-tokens"
          >
            <TextInput
              data-testid="agent-editor-max-tokens-input"
              inputMode="numeric"
              value={form.maxTokens}
              invalid={Boolean(shown.maxTokens)}
              onChange={(e) => set("maxTokens", e.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card>
        <SectionLabel>Instructions</SectionLabel>
        <Field label="How this agent works" hint="Plain language. Added to every prompt it runs.">
          <TextArea
            data-testid="agent-editor-instructions-input"
            rows={8}
            value={form.instructions}
            onChange={(e) => set("instructions", e.target.value)}
          />
        </Field>
      </Card>

      <SkillsCard
        form={form}
        skills={skills}
        errors={shown}
        kind={agent.kind}
        onChange={(next) => set("skills", next)}
        onAdjustable={(next) => set("adjustable", next)}
      />

      <ScheduleAdjustCard
        bundle={bundle}
        drafts={form.adjustable ?? []}
        errors={shown}
        onChange={(next) => set("adjustable", next)}
      />

      <DataSetsCard
        value={data}
        opened={opened}
        area={(bundle.definition as { area?: string }).area ?? form.role.trim().toLowerCase()}
        onChange={setData}
      />

      <Card>
        <SectionLabel>Permissions</SectionLabel>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Mode</legend>
          <ModeOption
            value="suggest_only"
            current={form.mode}
            onSelect={(m) => set("mode", m)}
            title="Suggest only"
            text="Every change to a client's tools waits for a person."
          />
          <ModeOption
            value="act"
            current={form.mode}
            onSelect={(m) => set("mode", m)}
            title="Act"
            text="A step whose approval the operator switched off may change a tool without asking, where the client's connection allows it."
          />
        </fieldset>
        <p className="mt-3 text-sm text-ink-muted" data-testid="agent-editor-approval-rule">
          Approval stays on for every step that changes a client's tool until it is switched off in
          the workflow, and only where the connection allows automatic changes. Delete is never
          automatic.
        </p>
        <ApproverField
          value={form.approver}
          error={shown.approver}
          onChange={(v) => set("approver", v)}
        />
      </Card>

      <Card>
        <SectionLabel>Budgets</SectionLabel>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="Max steps per run" error={shown.maxSteps} testId="agent-editor-max-steps">
            <TextInput
              data-testid="agent-editor-max-steps-input"
              inputMode="numeric"
              value={form.maxSteps}
              invalid={Boolean(shown.maxSteps)}
              onChange={(e) => set("maxSteps", e.target.value)}
            />
          </Field>
          <Field
            label="Max cost per run (USD)"
            error={shown.maxCostUsd}
            testId="agent-editor-max-cost"
          >
            <TextInput
              data-testid="agent-editor-max-cost-input"
              inputMode="decimal"
              value={form.maxCostUsd}
              invalid={Boolean(shown.maxCostUsd)}
              onChange={(e) => set("maxCostUsd", e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-base text-ink">
            <input
              className="size-4 accent-slate"
              type="checkbox"
              data-testid="agent-editor-memory-toggle"
              checked={form.memory}
              onChange={(e) => set("memory", e.target.checked)}
            />
            Remembers notes between runs
          </label>
        </div>
      </Card>

      <OwnerReviewCard value={form.ownerReview} onChange={(v) => set("ownerReview", v)} />
      <ConclusionCard value={form.conclusion} onChange={(v) => set("conclusion", v)} />
      <EmailIntakeCard
        mode={form.intakeMode}
        domain={form.intakeDomain}
        senders={form.intakeSenders}
        error={shown.intake}
        onMode={(v) => set("intakeMode", v)}
        onDomain={(v) => set("intakeDomain", v)}
        onSenders={(v) => set("intakeSenders", v)}
      />

      <Card>
        <SectionLabel>Save as a draft</SectionLabel>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Change note" hint={`What changed since v${from.version}.`}>
            <TextInput
              data-testid="agent-editor-change-note-input"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
            />
          </Field>
          {agent.kind === "template" ? (
            <Field
              label="Release note"
              hint="What clients' update reviews show when it's published."
            >
              <TextInput
                data-testid="agent-editor-release-note-input"
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
              />
            </Field>
          ) : null}
        </div>
        {touched && hasErrors ? (
          <div className="mt-4">
            <Notice tone="warning" testId="agent-editor-invalid">
              Fix the highlighted fields before saving.
            </Notice>
          </div>
        ) : null}
        {bundleProblem ? (
          <div className="mt-4">
            <Notice tone="warning">
              This definition does not match the schema: {bundleProblem}
            </Notice>
          </div>
        ) : null}
        {save.error ? (
          <div className="mt-4">
            <Notice tone="warning" testId="agent-editor-save-error">
              {(save.error as Error).message}
            </Notice>
          </div>
        ) : null}
        <div className="mt-4 flex items-center justify-end gap-3">
          <span className="text-sm text-ink-muted">
            A new draft version, edited from v{from.version}. Publish it from Versions.
          </span>
          <Button
            variant="primary"
            data-testid="agent-editor-save"
            disabled={save.busy || (touched && hasErrors)}
            onClick={onSave}
          >
            {save.busy ? "Saving…" : "Save draft"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function ModeOption({
  value,
  current,
  onSelect,
  title,
  text,
}: {
  value: DefinitionForm["mode"];
  current: DefinitionForm["mode"];
  onSelect(mode: DefinitionForm["mode"]): void;
  title: string;
  text: string;
}) {
  const selected = value === current;
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 ${
        selected ? "border-slate bg-slate-tint" : "border-line bg-surface hover:bg-surface-subtle"
      }`}
    >
      <input
        type="radio"
        name="agent-mode"
        className="mt-1 size-4 accent-slate"
        data-testid={`agent-editor-mode-${value}`}
        checked={selected}
        onChange={() => onSelect(value)}
      />
      <span>
        <span className="block font-medium text-ink">{title}</span>
        <span className="block text-sm text-ink-muted">{text}</span>
      </span>
    </label>
  );
}

/**
 * Wave 6 (docs/plan.md §1.86 "Run audit (wave 6)"): what the agent's owner reviews, each choice
 * in plain words with what it costs (core's `OWNER_REVIEW_CHOICES`). "Review every step" is a full
 * AI review of every read, skill and write step; the others check every step by rules, free.
 */
// DECISION (wave 6): the setting is in Settings, Definition (it is `definition.oversight`, so a
// change makes a new draft version, as every definition change does), as four radio choices with
// core's words and cost. Only `review` is edited here; the owner's model and limits are kept.
function OwnerReviewCard({
  value,
  onChange,
}: {
  value: OversightReview;
  onChange(value: OversightReview): void;
}) {
  return (
    <Card testId="agent-editor-owner">
      <SectionLabel>The owner</SectionLabel>
      <p className="mb-3 text-sm text-ink-muted">
        The agent's owner watches its steps and decides what happens when one fails or looks off.
        What it did on each step shows in the run.
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">What the owner reviews</legend>
        {OWNER_REVIEW_CHOICES.map((c) => {
          const selected = value === c.value;
          return (
            <label
              key={c.value}
              className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 ${
                selected
                  ? "border-slate bg-slate-tint"
                  : "border-line bg-surface hover:bg-surface-subtle"
              }`}
            >
              <input
                type="radio"
                name="owner-review"
                className="mt-1 size-4 accent-slate"
                data-testid={`agent-editor-owner-${c.value}`}
                checked={selected}
                onChange={() => onChange(c.value)}
              />
              <span>
                <span className="block font-medium text-ink">{c.label}</span>
                <span className="block text-sm text-ink-muted">{c.description}</span>
                <span
                  className="block text-sm text-ink-muted"
                  data-testid={`agent-editor-owner-cost-${c.value}`}
                >
                  {c.cost ? `Cost: ${c.cost}` : "Cost: none."}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
    </Card>
  );
}

const CONCLUSION_CHOICES: { value: ConclusionReview; label: string; description: string }[] = [
  {
    value: "auto",
    label: `Its first ${HYPER_CARE_RUNS} live runs`,
    description:
      "Hyper care: the supervisor reads each run's result until the agent has finished this many live runs, then stops.",
  },
  {
    value: "always",
    label: "Every run",
    description: "The supervisor reads every run's result. About $0.05 to $0.40 a run.",
  },
  {
    value: "off",
    label: "Never",
    description:
      "Only the outcome check, in code: where a run failed, and whether its changes landed.",
  },
];

/**
 * Supervisor audit (owner, 2026-12-06): the content review of each run's result. Every run gets
 * the outcome check whatever this says.
 */
function ConclusionCard({
  value,
  onChange,
}: {
  value: ConclusionReview;
  onChange(value: ConclusionReview): void;
}) {
  return (
    <Card testId="agent-editor-conclusion">
      <SectionLabel>Each run's result</SectionLabel>
      <p className="mb-3 text-sm text-ink-muted">
        When a run ends, we check where it failed or that its changes landed. The supervisor can
        also read the result itself and flag one that doesn't make sense.
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">When the supervisor reads a run's result</legend>
        {CONCLUSION_CHOICES.map((c) => {
          const selected = value === c.value;
          return (
            <label
              key={c.value}
              className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 ${
                selected
                  ? "border-slate bg-slate-tint"
                  : "border-line bg-surface hover:bg-surface-subtle"
              }`}
            >
              <input
                type="radio"
                name="conclusion-review"
                className="mt-1 size-4 accent-slate"
                data-testid={`agent-editor-conclusion-${c.value}`}
                checked={selected}
                onChange={() => onChange(c.value)}
              />
              <span>
                <span className="block font-medium text-ink">{c.label}</span>
                <span className="block text-sm text-ink-muted">{c.description}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
    </Card>
  );
}

const INTAKE_CHOICES: { value: EmailIntakeMode; label: string; description: string }[] = [
  {
    value: "people",
    label: "The people its triggers name",
    description:
      "Each email trigger says who may start it, from the client's people. The sender must be proven.",
  },
  {
    value: "domain",
    label: "Only from one domain",
    description:
      "Only mail proven to come from this domain, such as the client's own AP mailbox forwarding to us.",
  },
  {
    value: "list",
    label: "Only from a list",
    description: "Only mail proven to come from the addresses and domains you list.",
  },
  {
    value: "open",
    label: "Anyone",
    description:
      "Mail from anyone starts it. A run from someone the client doesn't know says so, and what they send is read as data, never as instructions.",
  },
];

/**
 * Email intake (owner, 2026-11-28): who may start the agent by emailing its own address. Proven
 * means the sender's domain passed SPF or DMARC; anyone can type any From address.
 */
// DECISION: in Settings, Definition, beside the owner, as `definition.emailIntake`, so a change
// is a new draft version and is reviewed and published as every definition change is.
function EmailIntakeCard({
  mode,
  domain,
  senders,
  error,
  onMode,
  onDomain,
  onSenders,
}: {
  mode: EmailIntakeMode;
  domain: string;
  senders: string;
  error?: string | undefined;
  onMode(value: EmailIntakeMode): void;
  onDomain(value: string): void;
  onSenders(value: string): void;
}) {
  return (
    <Card testId="agent-editor-intake">
      <SectionLabel>Who can email it</SectionLabel>
      <p className="mb-3 text-sm text-ink-muted">
        Mail to the agent's own address starts its email triggers. Choose whose mail it takes.
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Who can email the agent</legend>
        {INTAKE_CHOICES.map((c) => {
          const selected = mode === c.value;
          return (
            <label
              key={c.value}
              className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 ${
                selected
                  ? "border-slate bg-slate-tint"
                  : "border-line bg-surface hover:bg-surface-subtle"
              }`}
            >
              <input
                type="radio"
                name="email-intake"
                className="mt-1 size-4 accent-slate"
                data-testid={`agent-editor-intake-${c.value}`}
                checked={selected}
                onChange={() => onMode(c.value)}
              />
              <span>
                <span className="block font-medium text-ink">{c.label}</span>
                <span className="block text-sm text-ink-muted">{c.description}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {mode === "domain" && (
        <div className="mt-3">
          <Field label="Domain" error={error}>
            <TextInput
              data-testid="agent-editor-intake-domain-input"
              value={domain}
              placeholder="client.com"
              invalid={Boolean(error)}
              onChange={(e) => onDomain(e.target.value)}
            />
          </Field>
        </div>
      )}
      {mode === "list" && (
        <div className="mt-3">
          <Field label="Addresses and domains, one per line" error={error}>
            <TextArea
              data-testid="agent-editor-intake-senders"
              rows={4}
              value={senders}
              placeholder={"ap@client.com\nsupplier.com"}
              onChange={(e) => onSenders(e.target.value)}
            />
          </Field>
        </div>
      )}
    </Card>
  );
}

const APPROVER_LABEL: Record<string, string> = {
  client_admin: "The client's admin",
  operator: "Us (the operator)",
};

function ApproverField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange(v: string): void;
}) {
  const isRole = value === "" || (APPROVER_ROLES as readonly string[]).includes(value);
  const [person, setPerson] = useState(!isRole);
  const choice = person ? "person" : value;
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label="Default approver" hint="For steps that don't name their own approver.">
        <Select
          data-testid="agent-editor-approver-select"
          value={choice}
          onChange={(e) => {
            const v = e.target.value;
            setPerson(v === "person");
            onChange(v === "person" ? "" : v);
          }}
        >
          <option value="">The client's setting</option>
          {APPROVER_ROLES.map((r) => (
            <option key={r} value={r}>
              {APPROVER_LABEL[r]}
            </option>
          ))}
          <option value="person">A specific person…</option>
        </Select>
      </Field>
      {person ? (
        <Field label="Person (user id)" error={error} testId="agent-editor-approver">
          <TextInput
            data-testid="agent-editor-approver-input"
            value={value}
            invalid={Boolean(error)}
            onChange={(e) => onChange(e.target.value)}
          />
        </Field>
      ) : null}
    </div>
  );
}

function SkillsCard({
  form,
  skills,
  errors,
  kind,
  onChange,
  onAdjustable,
}: {
  form: DefinitionForm;
  skills: readonly SkillOption[];
  errors: Record<string, string>;
  kind: AgentSummary["kind"];
  onChange(next: DefinitionForm["skills"]): void;
  /** B5: the settings the client may adjust changed. */
  onAdjustable(next: AdjustDraft[]): void;
}) {
  const [adding, setAdding] = useState("");
  const listed = new Set(form.skills.map((s) => optionFor(s.skill, skills)?.id ?? s.skill));
  const addable = skills.filter((s) => !listed.has(s.id));

  const update = (i: number, key: string, value: SettingValue | undefined) =>
    onChange(
      form.skills.map((s, j) => {
        if (j !== i) return s;
        const settings = { ...s.settings };
        if (value === undefined || value === "") delete settings[key];
        else settings[key] = value;
        return { ...s, settings };
      }),
    );

  return (
    <Card>
      <SectionLabel>Skills it uses</SectionLabel>
      {form.skills.length === 0 ? (
        <p className="mb-4 text-sm text-ink-muted">
          No skills yet. Its workflows can still use actions, people and logic steps.
        </p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {form.skills.map((entry, i) => {
          const option = optionFor(entry.skill, skills);
          return (
            <li
              key={entry.skill}
              data-testid={`agent-editor-skill-${entry.skill}`}
              className="rounded-md border border-line p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {/* By its name; the reference only when there is no skill to name it. */}
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {option?.name ?? entry.skill}
                    {/* Skill model (2026-11-10): Deterministic or AI. */}
                    {option?.kind ? (
                      <Tag testId={`agent-editor-skill-${entry.skill}-kind`}>
                        {SKILL_KIND_LABEL[option.kind]}
                      </Tag>
                    ) : null}
                  </p>
                  {option ? (
                    <p className="text-sm text-ink-muted">{option.description}</p>
                  ) : (
                    <p
                      className="text-sm text-risk"
                      data-testid={`agent-editor-skill-${entry.skill}-missing`}
                    >
                      This skill isn't available to this agent; publishing will refuse it.
                    </p>
                  )}
                  {errors[`skills.${i}`] ? (
                    <p className="text-sm text-risk">{errors[`skills.${i}`]}</p>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  data-testid={`agent-editor-skill-${entry.skill}-remove`}
                  onClick={() => onChange(form.skills.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </div>
              {option && option.settings.length > 0 ? (
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {option.settings.map((s) => (
                    <SettingField
                      key={s.key}
                      setting={s}
                      value={entry.settings[s.key]}
                      error={errors[`skills.${i}.${s.key}`]}
                      testId={`agent-editor-setting-${entry.skill}-${s.key}`}
                      template={kind === "template"}
                      onChange={(v) => update(i, s.key, v)}
                    />
                  ))}
                </div>
              ) : null}
              {option ? (
                <AgentSkillSection
                  entry={entry}
                  option={option}
                  errors={errors}
                  index={i}
                  onChange={(next) => onChange(form.skills.map((s, j) => (j === i ? next : s)))}
                  adjustable={form.adjustable ?? []}
                  onAdjustable={onAdjustable}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex items-end gap-2">
        <Field label="Add a skill" className="flex-1">
          <Select
            data-testid="agent-editor-skill-add-select"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
          >
            <option value="">
              {addable.length ? "Choose a skill…" : "No other skills available"}
            </option>
            {addable.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.category}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          data-testid="agent-editor-skill-add"
          disabled={!adding}
          onClick={() => {
            onChange([...form.skills, { skill: adding, settings: {}, parameters: {}, model: "" }]);
            setAdding("");
          }}
        >
          Add
        </Button>
      </div>
    </Card>
  );
}

/**
 * Skill model (2026-11-10): the agent's own use of one skill. Its parameters (each empty value
 * takes the skill's default), and for an AI skill the model every use of it in this agent runs on
 * (empty: the skill's recommended model). A step may still set its own, for the rare double use.
 * Every model offered is priced; HIPAA is held at run time to the processors the client covers.
 */
function AgentSkillSection({
  entry,
  option,
  errors,
  index,
  onChange,
  adjustable,
  onAdjustable,
}: {
  entry: DefinitionForm["skills"][number];
  option: SkillOption;
  errors: Record<string, string>;
  index: number;
  onChange(next: DefinitionForm["skills"][number]): void;
  /** B5: the marks of what the client may adjust. */
  adjustable: readonly AdjustDraft[];
  onAdjustable(next: AdjustDraft[]): void;
}) {
  const ai = option.kind === "ai";
  const params = option.parameters ?? [];
  const models = useApi(apiRoutes.opsModels, ai ? { life: "catalog" } : null);
  if (!ai && params.length === 0) return null;
  const options = models.data?.models ?? [];
  const recommended = option.recommendedModel?.id ?? null;
  const testId = `agent-editor-skill-${entry.skill}`;
  return (
    <div
      className="mt-3 flex flex-col gap-3 border-t border-line pt-3"
      data-testid={`${testId}-section`}
    >
      {params.map((p) => {
        const field = `skills.${index}.parameters.${p.name}`;
        return (
          <div key={p.name} className="flex flex-col gap-2">
            <Field
              label={p.label}
              error={errors[field]}
              hint={
                p.default === undefined
                  ? "The skill has no default: set it."
                  : `Empty: the skill's default, ${parameterText(p.type, p.default)}.`
              }
            >
              <ParameterValueInput
                param={p}
                value={entry.parameters?.[p.name]}
                testId={`${testId}-parameter-${p.name}`}
                placeholder={p.default === undefined ? "" : parameterText(p.type, p.default)}
                invalid={Boolean(errors[field])}
                onChange={(v) => {
                  const parameters = { ...(entry.parameters ?? {}) };
                  if (v === undefined) delete parameters[p.name];
                  else parameters[p.name] = v;
                  onChange({ ...entry, parameters });
                }}
              />
            </Field>
            {canAdjust(p.type) ? (
              <ParameterAdjust
                target={{
                  kind: "parameter",
                  skill: option.id,
                  parameter: p.name,
                  type: p.type as "number" | "money" | "text" | "date",
                }}
                label={p.label}
                drafts={adjustable}
                errors={errors}
                onChange={onAdjustable}
              />
            ) : null}
          </div>
        );
      })}
      {ai ? (
        <Field
          label="Model"
          hint={
            models.error
              ? "Couldn't load the models; the agent keeps its setting."
              : "Every use of this skill in this agent runs on it. Price per million tokens, in and out."
          }
        >
          <Select
            data-testid={`${testId}-model`}
            value={entry.model ?? ""}
            onChange={(e) => onChange({ ...entry, model: e.target.value })}
          >
            <option value="">
              {recommended
                ? `The skill's recommendation (${modelOptionLabel(recommended)})`
                : "The agent's model"}
            </option>
            {entry.model && !options.some((m) => m.id === entry.model) ? (
              <option value={entry.model}>{modelOptionLabel(entry.model)}</option>
            ) : null}
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · ${m.inputPerMtok} / ${m.outputPerMtok}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
    </div>
  );
}

function SettingField({
  setting,
  value,
  error,
  testId,
  template,
  onChange,
}: {
  setting: SkillOption["settings"][number];
  value: SettingValue | undefined;
  error: string | undefined;
  testId: string;
  template: boolean;
  onChange(v: SettingValue | undefined): void;
}) {
  const def = setting.default === undefined ? "none" : String(setting.default);
  const label = (
    <span className="flex items-center gap-2">
      {setting.label}
      {setting.clientSpecific ? (
        <Badge tone="neutral">{template ? "Set per client" : "This client's"}</Badge>
      ) : null}
    </span>
  );
  const hint = `Default: ${def}`;
  if (setting.type === "boolean" || setting.type === "enum") {
    const options = setting.type === "boolean" ? ["true", "false"] : (setting.options ?? []);
    return (
      <Field label={label} hint={hint} error={error} testId={testId}>
        <Select
          data-testid={`${testId}-select`}
          value={value === undefined ? "" : String(value)}
          invalid={Boolean(error)}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === "" ? undefined : setting.type === "boolean" ? v === "true" : v);
          }}
        >
          <option value="">Default ({def})</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {setting.type === "boolean" ? (o === "true" ? "Yes" : "No") : o}
            </option>
          ))}
        </Select>
      </Field>
    );
  }
  return (
    <Field label={label} hint={hint} error={error} testId={testId}>
      <TextInput
        data-testid={`${testId}-input`}
        inputMode={setting.type === "number" ? "decimal" : undefined}
        placeholder={def}
        value={value === undefined ? "" : String(value)}
        invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
