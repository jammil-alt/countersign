// An agent's architecture, drawn from its setup (docs/agent-assurance-plan.md §3): the trust zones as
// columns (your business, Mezonas, AI providers), each box stacked in its zone, and the flows between
// them, each numbered. Laid out by code: the same view always draws the same picture.
// Design-system tokens only (styles.css, `.arch`); people in copper, AI flows dashed.
// Owner, 2026-12-04 (staging feedback, option C): no words on the arrows. Each flow is a numbered
// badge in the gutter, its words in a key under the drawing, its control ids behind "Show
// controls"; a flow inside one zone runs down the zone's edge, never through its boxes.

import type { Architecture } from "@countersign/core";
import { useMemo, useState } from "react";
import { useI18n } from "../i18n/i18n";

const W = 1000;
const TOP = 46;
const GAP = 12;
const LINE = 15;
/** The room each lane of a flow inside one zone takes beside its boxes. */
const LANE = 12;
const OUTSIDE = { x: 692, w: 300 };
// The gutters between zones hold only the flows' numbered badges.
const COLS: Record<string, { x: number; w: number }> = {
  business: { x: 8, w: 280 },
  mezonas: { x: 330, w: 320 },
  ai: OUTSIDE,
  outside: OUTSIDE,
};

/** Words wrapped to `max` characters a line. */
export function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && `${line} ${word}`.length > max) {
      out.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) out.push(line);
  return out;
}

type Placed = {
  key: string;
  zone: string;
  title: string;
  lines: string[];
  person: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
};

export function layoutArchitecture(arch: Architecture) {
  const placed: Placed[] = [];
  const bottom: Record<string, number> = {};
  for (const z of arch.zones) bottom[z.key] = TOP;
  // Each flow inside one zone gets a lane of its own down the zone's right edge.
  const zoneOf = new Map(arch.boxes.map((b) => [b.key, b.zone]));
  const lanes: Record<string, number> = {};
  for (const f of arch.flows) {
    const z = zoneOf.get(f.from);
    if (z && z === zoneOf.get(f.to)) lanes[z] = (lanes[z] ?? 0) + 1;
  }
  for (const b of arch.boxes) {
    const col = COLS[b.zone] ?? OUTSIDE;
    const w = col.w - 24 - (lanes[b.zone] ?? 0) * LANE;
    const lines = b.lines.flatMap((l) => wrap(l, Math.floor((w - 24) / 6.2)));
    const h = 30 + lines.length * LINE + 6;
    const y = bottom[b.zone] ?? TOP;
    placed.push({ ...b, lines, x: col.x + 12, y, w, h });
    bottom[b.zone] = y + h + GAP;
  }
  const height = Math.max(...Object.values(bottom), TOP + 60) + 4;
  return { placed, height };
}

/** A flow's path between two placed boxes, and where its numbered badge sits. */
function route(a: Placed, b: Placed, lane: number): { d: string; bx: number; by: number } {
  if (a.zone === b.zone) {
    // Down (or up) a lane of its own beside the zone's boxes, never through them.
    const x = a.x + a.w + 6 + lane * LANE;
    const down = a.y < b.y;
    const y1 = Math.round((down ? a.y + a.h - 10 : a.y + 10) - lane * 6);
    const y2 = Math.round((down ? b.y + 10 : b.y + b.h - 10) + lane * 6);
    return {
      d: `M${a.x + a.w} ${y1} H${x} V${y2} H${b.x + b.w}`,
      bx: x,
      by: Math.round((y1 + y2) / 2),
    };
  }
  const right = a.x < b.x;
  const x1 = right ? a.x + a.w : a.x;
  const x2 = right ? b.x : b.x + b.w;
  const y1 = Math.round(a.y + Math.min(a.h / 2, 22));
  const y2 = Math.round(b.y + Math.min(b.h / 2, 22));
  const xm = Math.round((x1 + x2) / 2);
  return {
    d: y1 === y2 ? `M${x1} ${y1} H${x2}` : `M${x1} ${y1} H${xm} V${y2} H${x2}`,
    bx: xm,
    by: y1,
  };
}

export function ArchitectureDiagram({ arch, label }: { arch: Architecture; label: string }) {
  const { t } = useI18n();
  const [controls, setControls] = useState(false);
  const { placed, height } = useMemo(() => layoutArchitecture(arch), [arch]);
  const at = new Map(placed.map((p) => [p.key, p]));
  const used: Record<string, number> = {};
  const flows = arch.flows
    .map((f) => {
      const a = at.get(f.from);
      const b = at.get(f.to);
      if (!a || !b) return null;
      const lane = a.zone === b.zone ? (used[a.zone] ?? 0) : 0;
      if (a.zone === b.zone) used[a.zone] = lane + 1;
      return { ...f, ...route(a, b, lane) };
    })
    .filter((f): f is NonNullable<typeof f> => f !== null)
    .map((f, i) => ({ ...f, n: i + 1 }));
  // Two badges on one spot (flows both ways between the same boxes) sit one under the other.
  const taken = new Set<string>();
  for (const f of flows) {
    while (taken.has(`${f.bx}:${f.by}`)) f.by += 26;
    taken.add(`${f.bx}:${f.by}`);
  }
  return (
    <>
      <svg
        className="arch"
        viewBox={`0 0 ${W} ${height}`}
        role="img"
        aria-label={label}
        data-testid="arch-diagram"
      >
        <defs>
          <marker
            id="arch-arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0 0 L10 5 L0 10 z" className="arch-arrowhead" />
          </marker>
        </defs>
        {arch.zones.map((z) => {
          const col = COLS[z.key] ?? OUTSIDE;
          return (
            <g key={z.key}>
              <rect
                className="arch-zone"
                x={col.x}
                y={8}
                width={col.w}
                height={height - 12}
                rx={10}
              />
              <text className="arch-zone-title" x={col.x + 14} y={32}>
                {z.title}
              </text>
            </g>
          );
        })}
        {placed.map((b) => (
          <g key={b.key} data-box={b.key}>
            <rect
              className={b.person ? "arch-box arch-box--person" : "arch-box"}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={8}
            />
            <text className={b.person ? "arch-t1 arch-tp" : "arch-t1"} x={b.x + 12} y={b.y + 21}>
              {b.title}
            </text>
            {b.lines.map((l, i) => (
              <text
                // biome-ignore lint/suspicious/noArrayIndexKey: wrapped lines of one box, in order.
                key={i}
                className={b.person ? "arch-t2 arch-tp" : "arch-t2"}
                x={b.x + 12}
                y={b.y + 38 + i * LINE}
              >
                {l}
              </text>
            ))}
          </g>
        ))}
        {flows.map((f) => (
          <path
            key={`p${f.n}`}
            className={f.ai ? "arch-flow arch-flow--ai" : "arch-flow"}
            d={f.d}
            markerEnd="url(#arch-arrow)"
          />
        ))}
        {flows.map((f) => (
          <g key={`b${f.n}`} data-flow={f.n}>
            <circle className="arch-badge" cx={f.bx} cy={f.by} r={11} />
            <text className="arch-badge-n" x={f.bx} y={f.by + 4} textAnchor="middle">
              {f.n}
            </text>
          </g>
        ))}
      </svg>
      {flows.length > 0 ? (
        <div className="arch-key" data-testid="arch-key">
          <ol>
            {flows.map((f) => (
              <li key={f.n} data-flow={f.n}>
                <span className="arch-key-n">{f.n}</span>
                <span>
                  {f.label}
                  {controls && f.refs.length > 0 ? (
                    <span className="arch-key-ctl"> {f.refs.join(" ")}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          {flows.some((f) => f.refs.length > 0) ? (
            <button
              type="button"
              className="ui-link text-xs"
              aria-pressed={controls}
              data-testid="arch-controls"
              onClick={() => setControls((v) => !v)}
            >
              {controls ? t("assurance.hideControls") : t("assurance.showControls")}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
