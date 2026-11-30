// QA2 WR7 (the owner's D4: Reject stays without an undo; an optional reason is the later item).
// Reject opens a box for why, which may stay empty, then Reject again sends it: the reason is kept
// with the rejection (the resolve body's `note`, stored on the item's resolution) and shown in the
// item's outcome on the Desk and in the inbox.
//
// DECISION: the box opens on Reject rather than sitting beside it on every card: the card stays as
// it was until someone means to say no, and the second press is the one moment to look again
// before a rejection that has no undo.
import { useId, useState } from "react";
import { useI18n } from "../i18n/i18n";
import { TextArea } from "../ui/forms";
import { Button, cx } from "../ui/primitives";

/** The longest reason the resolve route takes (core's ResolveBody `note`). */
const REASON_MAX = 2000;

export function RejectReason({
  busy,
  label,
  onReject,
  onCancel,
  testId,
}: {
  busy: boolean;
  /** The confirming button's words: "Reject", or a batch's "Reject 3". */
  label: string;
  /** The reason as typed, trimmed; undefined when the box was left empty. */
  onReject: (note: string | undefined) => void;
  onCancel: () => void;
  testId: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const [why, setWhy] = useState("");
  return (
    <div className="flex w-full flex-col gap-2" data-testid={testId}>
      <label className="ds-field" htmlFor={id}>
        <span className="text-sm font-medium text-ink">{t("inbox.rejectWhy")}</span>
        <TextArea
          id={id}
          data-testid={`${testId}-input`}
          value={why}
          maxLength={REASON_MAX}
          rows={2}
          // The box opens because the person pressed Reject: the words go straight in.
          autoFocus
          onChange={(e) => setWhy(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" data-testid={`${testId}-cancel`} disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          data-testid={`${testId}-confirm`}
          disabled={busy}
          onClick={() => onReject(why.trim() || undefined)}
        >
          {label}
        </Button>
      </div>
    </div>
  );
}

/** The reason given with a decision, under its outcome: "Why: the price is wrong". */
export function DecisionReason({
  note,
  testId,
  className,
}: {
  note: string | null | undefined;
  testId: string;
  className?: string;
}) {
  const { t } = useI18n();
  if (!note) return null;
  return (
    <p
      className={cx("text-sm break-words whitespace-pre-line text-ink-muted", className)}
      data-testid={testId}
    >
      {t("inbox.outcome.reason", { reason: note })}
    </p>
  );
}
