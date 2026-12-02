// P-4: a conversation step's messages on a run page (ARCHITECTURE §10.12). The agent's words stay
// ink; the person's carry the copper of people (brand book), with who said it and when. The back
// office passes each turn's model and cost as `meta`; the portal never has them (invariant 11).
import { type AttachedFile, MessageFiles } from "./attach";
import { cx } from "./cx";

export interface TranscriptLine {
  key: string;
  direction: "out" | "in";
  who: string;
  text: string;
  when?: string | null | undefined;
  meta?: string | null | undefined;
  /**
   * P-6: a person's action rather than a message: someone took the conversation over or ended it
   * (§1.68). People carry copper (brand book), whoever sent it.
   */
  person?: boolean | undefined;
  /** P-6: `meta` is a person's doing (they changed the message before it went): copper. */
  metaPerson?: boolean | undefined;
  /** The files it came with (owner, 2026-12-02), each opening through `fileHref`. */
  files?: readonly AttachedFile[] | undefined;
}

export function Transcript({
  lines,
  testId,
  fileHref,
}: {
  lines: readonly TranscriptLine[];
  testId: string;
  /** Where a file opens: its document's page. */
  fileHref?: ((id: string) => string) | undefined;
}) {
  if (lines.length === 0) return null;
  return (
    <ol className="flex flex-col gap-2" data-testid={testId}>
      {lines.map((l) => (
        <li
          key={l.key}
          className={cx(
            "rounded-md border px-3 py-2 text-sm",
            l.direction === "in" || l.person ? "border-copper bg-copper-tint" : "border-line",
          )}
        >
          <span className="flex flex-wrap items-baseline gap-2 text-xs text-ink-muted">
            <span className={l.direction === "in" || l.person ? "text-copper-ink" : "text-ink"}>
              {l.who}
            </span>
            {l.when ? <span>{l.when}</span> : null}
            {l.meta ? (
              <span className={cx("figures", l.metaPerson && "text-copper-ink")}>{l.meta}</span>
            ) : null}
          </span>
          <span className="block whitespace-pre-wrap text-ink">{l.text}</span>
          {l.files?.length ? (
            <MessageFiles files={l.files} href={fileHref} testId={`${testId}-${l.key}-files`} />
          ) : null}
        </li>
      ))}
    </ol>
  );
}
