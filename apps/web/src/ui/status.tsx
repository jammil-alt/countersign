// One status chip for every state a screen shows, with a fixed colour per state (brand book):
// running = slate, waiting on you = signal, blocked and failed = risk, done and checked = positive,
// setting up, idle and paused = neutral, a person's touch = copper. The words are always the
// caller's (a chip is never colour alone), so the same chip reads in every language.
import type { CSSProperties, ReactNode } from "react";
import { cx } from "./cx";
import { pillClass, type Tone } from "./primitives";

export const CHIP_STATES = [
  "running",
  "waiting",
  "blocked",
  "failed",
  "done",
  "checked",
  "setup",
  "idle",
  "paused",
  "person",
] as const;
export type ChipState = (typeof CHIP_STATES)[number];

/** The fixed mapping, state → the tone it draws in. */
export const CHIP_TONE: Record<ChipState, Tone> = {
  running: "accent",
  waiting: "warning",
  blocked: "risk",
  failed: "risk",
  done: "positive",
  checked: "positive",
  setup: "neutral",
  idle: "neutral",
  paused: "neutral",
  person: "person",
};

/** `<StatusChip state="waiting">Waiting on you</StatusChip>`: a dot and the words. */
export function StatusChip({
  state,
  children,
  className,
  testId,
}: {
  state: ChipState;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      data-state={state}
      className={cx(pillClass(CHIP_TONE[state]), "ui-chip", className)}
    >
      {children}
    </span>
  );
}

/** A run's status (queued, running, waiting, succeeded, failed, cancelled) as a chip state. */
export function runChipState(status: string): ChipState {
  switch (status) {
    case "running":
      return "running";
    case "waiting":
      return "waiting";
    case "succeeded":
      return "done";
    case "failed":
      return "failed";
    default:
      return "idle";
  }
}

/** A service's or agent's status (active, paused, draft, testing, retired) as a chip state. */
export function serviceChipState(status: string): ChipState {
  switch (status) {
    case "active":
      return "running";
    case "draft":
    case "testing":
      return "setup";
    case "paused":
      return "paused";
    default:
      return "idle";
  }
}

// ── The running cue ──
// Owner, 2026-12-01 (staging feedback on the owner cards): an agent with a run going shows a brain
// from the side, its rough shape only, one cell in the middle and a few on the outline. Each loop,
// quietly: the middle cell pulses, a signal runs out to the cells on the outline and they light,
// then a slate line runs round the brain from the top, its tail fading. Still with reduced motion.

/** The brain's outline from the side, front to the left, starting at the top: one smooth line. */
const CUE_BRAIN =
  "M10.6 4.9C11.87 4.73 13.32 4.83 14.5 5.1C15.68 5.37 16.8 5.85 17.7 6.5C18.6 7.15 19.37 8.13 19.9 9C20.43 9.87 20.8 10.88 20.9 11.7C21 12.52 20.7 13.2 20.5 13.9C20.3 14.6 20.15 15.33 19.7 15.9C19.25 16.47 18.45 17.08 17.8 17.3C17.15 17.52 16.35 17.37 15.8 17.2C15.25 17.03 15.02 16.25 14.5 16.3C13.98 16.35 13.45 17.18 12.7 17.5C11.95 17.82 10.87 18.17 10 18.2C9.13 18.23 8.17 17.98 7.5 17.7C6.83 17.42 6.38 16.95 6 16.5C5.62 16.05 5.62 15.68 5.2 15C4.78 14.32 3.65 13.43 3.5 12.4C3.35 11.37 3.73 9.85 4.3 8.8C4.87 7.75 5.85 6.75 6.9 6.1C7.95 5.45 9.33 5.07 10.6 4.9Z";
const CUE_MIDDLE = [12.2, 11.4] as const;
/** The cells the signal reaches, on the outline (owner, 2026-12-01: "on the outline, not inside"). */
const CUE_CELLS: readonly (readonly [number, number])[] = [
  [6.9, 6.1],
  [14.5, 5.1],
  [20.9, 11.7],
  [15.8, 17.2],
  [7.5, 17.7],
];
const CUE_DASHES = 10;

const cueDelay = (seconds: number) =>
  ({ "--cue-delay": `${seconds.toFixed(3)}s` }) as CSSProperties;

/** An agent at work now: a signal from the middle of a brain out to its edge, then round it. */
export function RunningCue({ label = "Running", testId }: { label?: string; testId?: string }) {
  const [mx, my] = CUE_MIDDLE;
  return (
    <svg className="ui-cue" viewBox="0 0 24 24" role="img" aria-label={label} data-testid={testId}>
      <path className="ui-cue__outline" d={CUE_BRAIN} />
      {CUE_CELLS.map(([x, y]) => (
        <path
          key={`signal-${x}-${y}`}
          className="ui-cue__signal"
          pathLength={100}
          d={`M${mx} ${my}L${x} ${y}`}
        />
      ))}
      <circle className="ui-cue__cell ui-cue__cell--middle" cx={mx} cy={my} r={1.2} />
      {CUE_CELLS.map(([x, y]) => (
        <circle key={`cell-${x}-${y}`} className="ui-cue__cell" cx={x} cy={y} r={0.9} />
      ))}
      {/* Ten short dashes, each a step behind the last and fainter: the line round the edge. */}
      {Array.from({ length: CUE_DASHES }, (_, i) => (
        <path
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set, never reordered.
          key={i}
          className="ui-cue__round"
          pathLength={100}
          d={CUE_BRAIN}
          strokeOpacity={(1 - i / CUE_DASHES) ** 1.6}
          style={cueDelay(i * 0.05)}
        />
      ))}
    </svg>
  );
}
