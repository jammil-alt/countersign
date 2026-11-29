// The Close pack's manifest (docs/plan.md §1.232), in core's one pack shape (§1.230): its tools and
// skills for a month's close, its report screen, and its configuration.
// It extends the Bookkeeping area (`extends: "bookkeeping"`): the same business area, its own pack.

import { lazyObjects, lazyParse, PackManifest, type SkillDefinition } from "@countersign/core";
import type { PackTool } from "../pack";
import { CLOSE_REPORTS } from "./api";
import { CLOSE_CONFIG_FIELDS } from "./config";
import { CLOSE_PACK_ID } from "./ids";
import { CLOSE_TOOLS } from "./tools";

export const CLOSE_SKILLS: readonly SkillDefinition[] = lazyObjects([]);

export const closeManifest: PackManifest = lazyParse(PackManifest, () => ({
  id: CLOSE_PACK_ID,
  name: "Close",
  version: "0.1.0",
  description:
    "A month's close of the client's books in the accounting system: a checklist (accounts reconciled, nothing uncategorized or entered twice, bank transactions booked), accruals and recurring journals proposed and recorded after approval, and the month signed off by a person, with a close report in the portal.",
  area: "bookkeeping",
  // §1.232: the same business area as the Bookkeeping pack, whose reconciliations it reads.
  extends: "bookkeeping",
  // §1.230: what the operator sets when switching it on (read in ./store.ts `closeConfig`).
  config: CLOSE_CONFIG_FIELDS,
  // §1.230: none of its own; it reads what the QuickBooks connector synced.
  processors: [],
  reports: Object.keys(CLOSE_REPORTS),
  requiresConnectors: ["qbo"],
  connections: [
    {
      connectors: ["qbo"],
      use: "The books to close, and journal entries recorded after approval.",
    },
  ],
  events: [],
  tools: CLOSE_TOOLS.map((t) => t.spec),
  skills: CLOSE_SKILLS,
  // No agent template until the Month-end close is built again in the step model (docs/step-model-plan.md
  // §12 R0).
  templates: [],
  screens: [
    {
      route: "/reports/close/close",
      title: "Month-end close",
      roles: ["client_admin", "client_user"],
    },
  ],
}));

/** The pack's tool handlers by id, for apps/api to adapt into the tool registry. */
export const CLOSE_HANDLERS: Readonly<Record<string, PackTool>> = Object.fromEntries(
  CLOSE_TOOLS.map((t) => [t.spec.id, t]),
);
