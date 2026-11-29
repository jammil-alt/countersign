// v0.25 (ARCHITECTURE §10.26, "Where the conversation happens"): what came before an item in its
// run's conversation with the area owner, above the item's own question or change: the lookups,
// the earlier questions and answers, the changes and what came of them, in core's platform words
// under the owner's name (never its note, prompts, model or cost: invariant 11). Shown on the
// Desk and on the back office's card alike; the API decides what each surface may read.
import {
  type OwnerThread,
  type OwnerThreadLine,
  ownerThreadContinued,
  ownerThreadHeading,
  ownerThreadHistory,
  ownerThreadLineKeys,
  ownerThreadText,
} from "@countersign/core";
import { useI18n } from "../i18n/i18n";
import { Icon } from "../ui/icons";
import { cx } from "../ui/primitives";

/** The history above an item, or nothing when the item opens its conversation. */
export function OwnerThreadHistory({
  thread,
  itemId,
  testId = "owner-thread",
}: {
  thread: OwnerThread | undefined;
  itemId: string;
  testId?: string;
}) {
  const { locale, fmt } = useI18n();
  if (!thread) return null;
  const history = ownerThreadHistory(thread, itemId);
  const later = thread.latestItemId !== itemId;
  if (history.length === 0 && !later) return null;
  const keys = ownerThreadLineKeys(history);
  return (
    <section
      className="flex flex-col gap-2 rounded-md border border-line bg-surface-subtle p-4"
      data-testid={testId}
      aria-label={ownerThreadHeading(thread.owner, locale)}
    >
      <p className="eyebrow text-ink-muted">{ownerThreadHeading(thread.owner, locale)}</p>
      {history.length > 0 ? (
        <ol className="flex flex-col gap-1.5">
          {history.map((line, i) => (
            <li
              key={keys[i]}
              className={cx("flex items-start gap-2 text-sm", toneOf(line))}
              data-testid={`${testId}-line`}
              data-kind={line.kind}
            >
              <Icon name={iconOf(line)} size={14} className="ds-icon mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 break-words whitespace-pre-line">
                {ownerThreadText(line, thread.owner, locale)}
              </span>
              <span className="shrink-0 text-xs text-ink-muted">{fmt.time(line.at)}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {later ? (
        <p className="text-sm text-ink-muted" data-testid={`${testId}-continued`}>
          {ownerThreadContinued(locale)}
        </p>
      ) : null}
    </section>
  );
}

// Brand book: agents' work stays ink; people (an answer, a sign-off) are copper.
function toneOf(line: OwnerThreadLine): string {
  if (line.kind === "answered") return "text-copper-ink";
  if (line.kind === "looked_up" || line.kind === "unanswered") return "text-ink-muted";
  return "text-ink";
}

function iconOf(line: OwnerThreadLine) {
  switch (line.kind) {
    case "looked_up":
      return "search" as const;
    case "asked":
      return "message" as const;
    case "answered":
      return "check" as const;
    case "unanswered":
      return "calendar" as const;
    case "change":
      return "sign" as const;
    // Build stage 4: another of the client's processes the owner started.
    case "called":
      return "arrow" as const;
  }
}
