// R2 (docs/plan.md §1.86, §9): the skill schema gained `method`, `reads`, `browse` and `rules`.
// A built-in skill pinned by a stored version, or a `skill_version` row, is read again under the
// new schema, so re-parsing a registered built-in must neither fail nor add a field (a default)
// that would move its hash (invariant 3). No database: the catalog is code.

import { hashJson, SkillDefinition } from "@countersign/core";
import { describe, expect, it } from "vitest";
import { createPlatform, deploymentConnectors } from "./platform";

// The catalog a deployment builds (every connector registered, outside production), as
// platformFor does.
const platform = createPlatform({ connectors: deploymentConnectors({}, false) });
const builtins = platform.catalog.list();

// What the catalog holds since the step model's release (docs/step-model-plan.md §10a, §12 R1 and
// R6): pinned, so a skill added or removed changes it on purpose. No skill stands for one tool (an action is used directly), only the skills that do a job,
// and the three engines behind a person's or a contact's step (Reach out, Converse, Request info):
// 165 before, less R1's 114 and R6's 20 built-ins (its two `custom:` Library skills were never
// built in).
// Reconcile (2026-11-28): docs.read-statement, an AI task skill, adds one.
// Service invoices (2026-12-01): materials.read-service-invoice and materials.check-service-invoice add two.
// Billing work orders (2026-12-02): data.match-table and materials.bill-work-orders add two.
const BUILTINS = 36;

describe("built-in skills under the R2 skill schema", () => {
  it("registers the platform's and the packs' skills, once each", () => {
    expect(builtins.length).toBe(BUILTINS);
    expect(new Set(builtins.map((s) => s.id)).size).toBe(builtins.length);
  });

  it("parses every one unchanged: same fields, same hash", async () => {
    for (const def of builtins) {
      const stored = JSON.parse(JSON.stringify(def)) as unknown;
      const parsed = SkillDefinition.safeParse(stored);
      expect(parsed.success, def.id).toBe(true);
      if (!parsed.success) continue;
      expect(Object.keys(parsed.data).sort(), def.id).toEqual(Object.keys(def).sort());
      expect(await hashJson(parsed.data), def.id).toBe(await hashJson(stored));
      // No built-in names a method yet: it is derived from `mode` (skillMethod).
      expect(parsed.data.method, def.id).toBeUndefined();
    }
  });
});
