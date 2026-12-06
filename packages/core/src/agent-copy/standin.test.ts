import { describe, expect, it } from "vitest";
import { BrowserScriptDefinition } from "../browser/script";
import { standInBundle, standInScript, withBaseSwaps } from "./standin";
import { parsed, SANDBOX } from "./test-agents";

const REAL = "0192f7a0-0000-7000-8000-000000000001";

function prod() {
  const b = parsed(SANDBOX.ap as never);
  b.definition.permissions.approver = REAL;
  b.definition.emailIntake = { mode: "list", senders: ["ap@real.com"] };
  b.workflows[0]?.workflow.triggers.push({
    id: "trg-sched",
    on: { type: "schedule", cron: "0 9 * * 1" },
  } as never);
  return b;
}

describe("stand-in swaps", () => {
  it("switches schedules off in place, makes up the intake and clears a user-id approver", () => {
    const { bundle, swaps } = standInBundle(prod());
    expect(swaps).toMatchObject({ emailIntake: true, approver: true });
    expect(swaps.schedulesOff).toBeGreaterThan(0);
    expect(bundle.definition.permissions.approver).toBeUndefined();
    expect(bundle.definition.emailIntake).toEqual({
      mode: "list",
      senders: ["people@example.com"],
    });
    const t = bundle.workflows[0]?.workflow.triggers.find((x) => x.id === "trg-sched");
    expect(t?.on).toMatchObject({ type: "schedule", cron: "0 9 * * 1", off: true });
    // A role approver stays.
    const role = prod();
    role.definition.permissions.approver = "client_admin";
    expect(standInBundle(role).bundle.definition.permissions.approver).toBe("client_admin");
  });

  it("takes the base's value back for a swapped field, not for one the operator changed", () => {
    const base = prod();
    const swapped = standInBundle(base).bundle;
    const back = withBaseSwaps(swapped, base);
    expect(back).toEqual(base);
    const edited = standInBundle(base).bundle;
    edited.definition.emailIntake = { mode: "domain", domain: "mine.com" };
    expect(withBaseSwaps(edited, base).definition.emailIntake).toEqual(
      edited.definition.emailIntake,
    );
  });

  it("replaces a script's typed text and examples", () => {
    const def = BrowserScriptDefinition.parse({
      schemaVersion: 1,
      site: "portal",
      name: "Look up",
      inputs: [{ name: "po", label: "PO", type: "text", example: "PO-REAL-1" }],
      steps: [
        { id: "s1", op: "fill", selector: "#a", value: { text: "Jane Doe" } },
        { id: "s2", op: "fill", selector: "#b", value: { input: "po" } },
      ],
      sideEffect: "none",
    });
    const out = standInScript(def);
    expect(JSON.stringify(out)).not.toContain("Jane");
    expect(JSON.stringify(out)).not.toContain("PO-REAL");
  });
});
