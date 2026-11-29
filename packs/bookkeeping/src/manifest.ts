// The Bookkeeping pack's manifest (docs/plan.md §1.79): its tools and skills for bank transactions,
// the chart of accounts and bookings, its report screens.

import { lazyObjects, lazyParse, PackManifest, type SkillDefinition } from "@countersign/core";
import { BOOKKEEPING_REPORTS } from "./api";
import { PACK_ID } from "./ids";
import { BOOKKEEPING_INTAKE_SECTION } from "./intake";
import type { PackTool } from "./pack";
import { POSTING_TOOLS } from "./posting";
import { LEFTOVERS_LOOP_TESTS } from "./reconcile/loop-tests";
import { RECONCILE_SKILLS } from "./reconcile/skills";
import { RECONCILE_TOOLS } from "./reconcile/tools";
import { BOOKKEEPING_RECORD_TYPES } from "./records";
import { BOOKKEEPING_SPLIT_SKILLS } from "./splits";
import { BOOKKEEPING_TOOLS } from "./tools";

export { PACK_ID };

const ALL_TOOLS: readonly PackTool[] = [...BOOKKEEPING_TOOLS, ...POSTING_TOOLS, ...RECONCILE_TOOLS];

export const BOOKKEEPING_SKILLS: readonly SkillDefinition[] = lazyObjects([
  // R-1: reconciliation.
  ...RECONCILE_SKILLS,
  // Skill model (2026-11-10): AI skills that write nothing (./splits.ts).
  ...BOOKKEEPING_SPLIT_SKILLS,
]);

// Worker startup (2026-11-11): parsed on first read (core `lazyParse`); apps/api's
// packs.test.ts parses every registered pack's manifest.
export const bookkeepingManifest: PackManifest = lazyParse(PackManifest, () => ({
  id: PACK_ID,
  name: "Bookkeeping",
  version: "0.1.0",
  description:
    "Bookkeeping from the client's bank and card feeds: each transaction matched with the accounting tool, booked by the client's rules or proposed from its chart of accounts, a person deciding what isn't sure, and written to the accounting system after approval.",
  area: "bookkeeping",
  // §1.230: nothing to set when switching it on; the thresholds are its skills' settings.
  config: [],
  // §1.230: none of its own; Plaid comes with the bank feed connector (compliance/processors.ts).
  processors: [],
  reports: Object.keys(BOOKKEEPING_REPORTS),
  // Step model §10f (stream N): the area's record types; their stores are BOOKKEEPING_RECORD_STORES.
  recordTypes: [...BOOKKEEPING_RECORD_TYPES],
  requiresConnectors: [],
  // §1.162: the connections the Bookkeeping area works through, for the client page's Areas tab.
  connections: [
    { connectors: ["bankfeed"], use: "Bank and card transactions from the bank feed." },
    {
      connectors: ["qbo"],
      use: "The chart of accounts, and bookings written after approval.",
    },
  ],
  events: [],
  tools: ALL_TOOLS.map((t) => t.spec),
  skills: BOOKKEEPING_SKILLS,
  // Step model §8: the Loop it ships carries its test set (CI replays it).
  loopTests: LEFTOVERS_LOOP_TESTS,
  // No agent template until the Bookkeeper is built again in the step model (docs/step-model-plan.md
  // §12 R0: templates are built again one by one, later).
  templates: [],
  // §1.149.2: the area's questions for a client's intake (Getting started's card).
  intakeSection: BOOKKEEPING_INTAKE_SECTION,
  screens: [
    {
      route: "/reports/bookkeeping/transactions",
      title: "Bank transactions",
      roles: ["client_admin", "client_user"],
    },
    {
      route: "/reports/bookkeeping/reconciliations",
      title: "Reconciliations",
      roles: ["client_admin", "client_user"],
    },
  ],
}));

/** The pack's tool handlers by id, for apps/api to adapt into the tool registry. */
export const BOOKKEEPING_HANDLERS: Readonly<Record<string, PackTool>> = Object.fromEntries(
  ALL_TOOLS.map((t) => [t.spec.id, t]),
);
