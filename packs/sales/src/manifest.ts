// The Sales pack's manifest (docs/plan.md §1.164; ARCHITECTURE §12.0, the Sales area's first
// version): the record keys built from the client's synced CRM, the match and the look-up, the
// Confirm matches card (`./review`) and the confirmed matches the updates read.
// DECISION: core's `AREA_OF_PACK` names this pack as the Sales area's, so onboarding seeds a Sales
// start and asks the area's own questions (`./intake`).

import { lazyObjects, lazyParse, PackManifest, type SkillDefinition } from "@countersign/core";
import { PACK_ID } from "./ids";
import { SALES_INTAKE_SECTION } from "./intake";
import { CRM_RECORDS_PROFILE } from "./match/profile";
import type { PackTool } from "./pack";
import { SALES_TOOLS } from "./tools";

export { PACK_ID };

export const SALES_SKILLS: readonly SkillDefinition[] = lazyObjects([]);

export const salesManifest: PackManifest = lazyParse(PackManifest, () => ({
  id: PACK_ID,
  name: "Sales",
  // §1.164: 0.2.0 adds Confirm matches, the confirmed matches and "Spreadsheet to Zoho".
  version: "0.2.0",
  description:
    "The Sales area: the client's CRM records (leads, contacts, accounts, deals) kept ready to match, and rows from a file or a step matched to them by email, phone, website, name and meaning, a person deciding what isn't sure.",
  area: "sales",
  config: [],
  // §1.230: the search by meaning sends CRM records' names to the embedding model's provider
  // (core's CRM_EMBEDDING_FEATURE); packs.test.ts in apps/api holds the two equal.
  processors: ["openai"],
  reports: [],
  requiresConnectors: [],
  // §1.162: the connection the Sales area works through, for the client page's Areas tab.
  connections: [
    {
      connectors: ["zoho_crm"],
      use: "Leads, contacts, accounts and deals, synced to match rows against, and the records updated after approval.",
    },
  ],
  // DECISION: no events yet. A match answers its step (and the Confirm matches card resumes the
  // run); nothing else waits on a match today.
  events: [],
  tools: SALES_TOOLS.map((t) => t.spec),
  skills: SALES_SKILLS,
  // No agent template until Spreadsheet to Zoho is built again in the step model
  // (docs/step-model-plan.md §12 R0: templates are built again one by one, later).
  templates: [],
  // Step model §7, §10e (stream D): the CRM records profile, and the tools it replaces.
  matchProfiles: [CRM_RECORDS_PROFILE],
  // §1.149.2: the area's questions for a client's intake (Getting started's card).
  intakeSection: SALES_INTAKE_SECTION,
  screens: [],
}));

export const SALES_HANDLERS: Readonly<Record<string, PackTool>> = Object.fromEntries(
  SALES_TOOLS.map((t) => [t.spec.id, t]),
);
