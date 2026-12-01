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
// Owner, 2026-12-01 (staging feedback on the owner cards): an agent with a run going shows a small
// web of cells with a spark of electricity bouncing from one to the next, each cell lighting as it
// arrives. Slate moves; the web stays in the faint line colour. Still with reduced motion.

// Owner, 2026-12-01: "make the circle less regular, just a bit".
const CUE_CELLS: readonly (readonly [number, number])[] = [
  [5.6, 7.8],
  [10, 4.9],
  [18.1, 4.9],
  [19.3, 13.6],
  [16.2, 18.4],
  [8.4, 19.8],
  [3.7, 14.5],
  [12.9, 11],
];
const CUE_LINKS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 0],
  [1, 7],
  [7, 3],
  [6, 7],
];
/** The spark's way round, back to where it starts, through the cell inside. */
const CUE_ROUTE = [6, 0, 1, 7, 3, 4, 5, 6] as const;
const CUE_SECONDS = 2.8;

const cueRoute = (() => {
  const at = (i: number) => CUE_CELLS[i] ?? [0, 0];
  const lengths = CUE_ROUTE.slice(1).map((b, k) => {
    const [x1, y1] = at(CUE_ROUTE[k] ?? 0);
    const [x2, y2] = at(b);
    return Math.hypot(x2 - x1, y2 - y1);
  });
  const total = lengths.reduce((a, b) => a + b, 0);
  // When the spark reaches each cell, as a share of the loop (the first cell at its start).
  const arrives = new Map<number, number>();
  let run = 0;
  CUE_ROUTE.forEach((cell, k) => {
    if (!arrives.has(cell)) arrives.set(cell, run / total);
    run += lengths[k] ?? 0;
  });
  const d = CUE_ROUTE.map((c, k) => `${k === 0 ? "M" : "L"}${at(c)[0]} ${at(c)[1]}`).join("");
  return { d, arrives };
})();

const cueTime = (share: number) =>
  ({
    "--cue-seconds": `${CUE_SECONDS}s`,
    "--cue-delay": `${(share * CUE_SECONDS).toFixed(3)}s`,
  }) as CSSProperties;

/** An agent at work now: a spark bouncing round a web of cells. */
export function RunningCue({ label = "Running", testId }: { label?: string; testId?: string }) {
  return (
    <svg className="ui-cue" viewBox="0 0 24 24" role="img" aria-label={label} data-testid={testId}>
      {CUE_LINKS.map(([a, b]) => {
        const [x1, y1] = CUE_CELLS[a] ?? [0, 0];
        const [x2, y2] = CUE_CELLS[b] ?? [0, 0];
        return <line key={`${a}-${b}`} className="ui-cue__link" x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
      {/* The spark: eight short dashes, each a step behind and fainter than the last (a dash a
          step behind runs the same loop a little later). */}
      {Array.from({ length: 8 }, (_, i) => (
        <path
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set, never reordered.
          key={i}
          className="ui-cue__spark"
          pathLength={100}
          d={cueRoute.d}
          style={{ ...cueTime(i * 0.014), opacity: (1 - i / 8) ** 1.5 }}
        />
      ))}
      {CUE_CELLS.map(([x, y], i) => {
        const time = cueTime(cueRoute.arrives.get(i) ?? 0);
        const r = i === 7 ? 1.8 : 1.6;
        return (
          <g key={`${x}-${y}`}>
            <circle className="ui-cue__halo" cx={x} cy={y} r={r} style={time} />
            <circle className="ui-cue__cell" cx={x} cy={y} r={r} style={time} />
          </g>
        );
      })}
    </svg>
  );
}
