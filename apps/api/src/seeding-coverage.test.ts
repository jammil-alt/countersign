// Every connector this deployment registers has a seed driver or says why not (docs/test-data-plan.md
// §8, owner 2026-12-04: seeding is part of adding an integration).

import { describe, expect, it } from "vitest";
import { deploymentConnectors } from "./platform";
import { SEED_DRIVERS, SEED_EXEMPT, SIMULATED_CONNECTORS } from "./seeding/drivers";

describe("test data covers every integration", () => {
  const ids = deploymentConnectors({} as never, false).map((c) => c.manifest.id);
  const driven = new Set(SEED_DRIVERS.map((d) => d.connector));

  it("gives each registered connector a seed driver or a reason it has none", () => {
    const missing = ids.filter((id) => !driven.has(id) && !SEED_EXEMPT[id]);
    expect(missing, "add <id>/seed.ts, or a line in SEED_EXEMPT saying why").toEqual([]);
  });

  it("never both, and names no connector that isn't registered", () => {
    expect(Object.keys(SEED_EXEMPT).filter((id) => driven.has(id))).toEqual([]);
    expect(Object.keys(SEED_EXEMPT).filter((id) => !ids.includes(id))).toEqual([]);
    expect([...driven].filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("wires every driver's simulator to the simulated fetch", () => {
    const unwired = SEED_DRIVERS.filter(
      (d) => d.simulator && !SIMULATED_CONNECTORS.has(d.connector),
    );
    expect(unwired.map((d) => d.connector)).toEqual([]);
  });
});
