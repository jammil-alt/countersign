// The Materials pack's manifest (ARCHITECTURE §12.1–12.2): its tools, skills and events for the
// catalog, matching, prices and alerts, and the client reports it adds to the portal.
// DECISION: no agent templates (owner, 2026-11-07; docs/plan.md §1.63): agents on the Purchasing
// area, Pia included, are built by the operator in the Agent lab from these tools and skills.
// §1.104 (owner, 2026-11-15): one template, "Vendor contracts and invoice review", which the owner
// asked for; since the step model's purge it ships none until it is built again.

import { lazyObjects, lazyParse, PackManifest, type SkillDefinition } from "@countersign/core";
import { MATERIALS_REPORTS } from "./api";
import { CONTRACT_SKILLS } from "./contracts/skills";
import { CONTRACT_TOOLS } from "./contracts/tools";
import { MATERIALS_EVENTS } from "./events";
import { PACK_ID } from "./ids";
import { PURCHASING_INTAKE_SECTION } from "./intake";
import { PURCHASING_SKILLS } from "./purchasing/skills";
import { PURCHASING_TOOLS } from "./purchasing/tools";
import { MATERIALS_RECORD_TYPES } from "./records";
import { BILLING_TOOLS } from "./service/billing";
import { HISTORY_TOOLS } from "./service/history";
import { SERVICE_SKILLS } from "./service/skills";
import { SERVICE_TOOLS } from "./service/tools";
import { REPLACEMENT_SKILLS, SPLIT_SKILLS, SPLIT_TOOLS } from "./split";
import { MATERIALS_TOOLS, type PackTool } from "./tools";
import { MATERIALS_MATCHERS } from "./vendor/matchers";
import { VENDOR_TOOLS } from "./vendor/tools";

export { PACK_ID };

// P-5: the Purchasing area's tools, after the catalog's and the prices'.
// Skill model (2026-11-10): the split's reads and its Save to records write.
// §1.88: the vendor catalog's reads, its Save to records writes and the embedding write.
const ALL_TOOLS: readonly PackTool[] = [
  ...MATERIALS_TOOLS,
  ...PURCHASING_TOOLS,
  ...SPLIT_TOOLS,
  ...VENDOR_TOOLS,
  // §1.104: vendor contracts and the review notes for AP.
  ...CONTRACT_TOOLS,
  // §1.255: the work-order check.
  ...SERVICE_TOOLS,
  ...BILLING_TOOLS,
  ...HISTORY_TOOLS,
];

export const MATERIALS_SKILLS: readonly SkillDefinition[] = lazyObjects([
  // P-5: the Purchasing area's skills (docs/plan.md §1.67).
  ...PURCHASING_SKILLS,
  // Skill model (2026-11-10): Compare to historicals.
  ...SPLIT_SKILLS,
  // Choose items to merge: an AI skill that writes nothing.
  ...REPLACEMENT_SKILLS,
  // §1.104: Read a vendor contract (AI) and Review notes for AP.
  ...CONTRACT_SKILLS,
  ...SERVICE_SKILLS,
]);

// Worker startup (2026-11-11): parsed on first read (core `lazyParse`); apps/api's
// packs.test.ts parses every registered pack's manifest.
export const materialsManifest: PackManifest = lazyParse(PackManifest, () => ({
  id: PACK_ID,
  name: "Materials",
  // P-5: 0.2.0 adds purchase requests, quotes, purchase orders and prices from QuickBooks bills.
  // §1.88: 0.3.0 adds the vendor catalog and the vendor-first matching skills.
  // §1.104: 0.4.0 adds vendor contracts and the contract check.
  version: "0.4.0",
  description:
    "Material cost management and purchasing: the client's catalog of materials, matching invoice lines across vendors, prices and alerts, purchase requests, quotes and purchase orders.",
  area: "purchasing",
  config: [],
  // §1.230: the vendor catalog's search by meaning sends item names to the embedding model's
  // provider (core's EMBEDDING_FEATURE); packs.test.ts in apps/api holds the two equal.
  processors: ["openai"],
  reports: Object.keys(MATERIALS_REPORTS),
  requiresConnectors: [],
  // §1.162: the connections the Purchasing area works through, for the client page's Areas tab.
  connections: [
    {
      connectors: ["upload"],
      use: "Invoices and quotes the client uploads or forwards by email.",
    },
    {
      connectors: ["qbo"],
      use: "Vendors, bills and their prices, and purchase orders.",
    },
    {
      connectors: ["gmail", "outlook"],
      use: "Requests for quotes, orders and notes to accounts payable, sent by email.",
    },
  ],
  events: MATERIALS_EVENTS,
  tools: ALL_TOOLS.map((t) => t.spec),
  skills: MATERIALS_SKILLS,
  // No agent template until Vendor contracts and invoice review is built again in the step model
  // (docs/step-model-plan.md §12 R0: templates are built again one by one, later).
  templates: [],
  // Step model §7, §10d (stream D): the area's match profiles.
  matchProfiles: MATERIALS_MATCHERS.map((m) => m.profile),
  // Step model §10f (stream N): the area's record types; their stores are MATERIALS_RECORD_STORES.
  recordTypes: [...MATERIALS_RECORD_TYPES],
  // §1.149.2: the area's questions for a client's intake (Getting started's card).
  intakeSection: PURCHASING_INTAKE_SECTION,
  screens: [
    {
      route: "/reports/materials/prices",
      title: "Price watch",
      roles: ["client_admin", "client_user"],
    },
    {
      route: "/reports/materials/catalog",
      title: "Catalog",
      roles: ["client_admin", "client_user"],
    },
    // §1.88: the vendor catalog, read only in the portal (the client's own data).
    {
      route: "/reports/materials/vendor-catalog",
      title: "Vendor catalog",
      roles: ["client_admin", "client_user"],
    },
    // P-9: purchase requests, their quotes and orders (docs/plan.md §1.71).
    {
      route: "/reports/materials/requests",
      title: "Purchase requests",
      roles: ["client_admin", "client_user"],
    },
  ],
}));

/** The pack's tool handlers by id, for apps/api to adapt into the tool registry. */
export const MATERIALS_HANDLERS: Readonly<Record<string, PackTool>> = Object.fromEntries(
  ALL_TOOLS.map((t) => [t.spec.id, t]),
);
