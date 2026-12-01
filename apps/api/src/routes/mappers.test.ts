// Audit 3.4 through the MCP server: an inbox item is answered with the fingerprint of the item as
// it was seen. The MCP server shows it with secret-named fields redacted (a vendor's tax id), so
// the back office's check takes the fingerprint of that form too, and still refuses a changed item.

import { itemFingerprint, OpsInboxItem } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { InboxRow } from "../inbox";
import { scrubSecrets } from "../mcp/output";
import { createPlatform } from "../platform";
import { opsInboxItem, opsShownFingerprint } from "./mappers";

const platform = createPlatform();
const operator = { userId: "00000000-0000-4000-8000-0000000000aa", role: "operator" } as const;

const row = (payload: Record<string, unknown>): InboxRow =>
  ({
    id: "01a231dc-6e18-70d4-93d0-2767e4167c07",
    tenantId: "00000000-0000-4000-8000-0000000000a1",
    kind: "review",
    agentId: null,
    runId: null,
    subjectType: null,
    subjectId: null,
    assigneeRole: "operator",
    assigneeUserId: null,
    title: "Check the new vendor",
    payload,
    status: "open",
    resolution: null,
    resolvedBy: null,
    dueAt: null,
    createdAt: new Date("2026-12-01T12:00:00Z"),
    resolvedAt: null,
    deliverAfter: null,
    snoozedUntil: null,
    batchKey: null,
  }) as unknown as InboxRow;

/** What an MCP caller computes from what it was shown. */
const asMcpSees = (r: InboxRow) => {
  const item = OpsInboxItem.parse(opsInboxItem(r, operator, platform));
  return itemFingerprint({
    id: item.id,
    title: item.title,
    display: scrubSecrets(item.display),
    payload: scrubSecrets(item.payload),
  });
};

describe("opsShownFingerprint", () => {
  const item = row({ check: { vendor: "Northline Plywood", taxId: "12-3456789" } });

  it("takes the fingerprint of the item as the MCP server shows it, tax id redacted", async () => {
    const seen = await asMcpSees(item);
    expect(await opsShownFingerprint(item, operator, platform, seen)).toBe(seen);
    // The back office's own form is unchanged.
    const shown = await opsShownFingerprint(item, operator, platform);
    expect(shown).not.toBe(seen);
    expect(await opsShownFingerprint(item, operator, platform, shown)).toBe(shown);
  });

  it("still refuses an item that changed where the MCP server shows it", async () => {
    const seen = await asMcpSees(item);
    const changed = row({ check: { vendor: "Keystone Lumber", taxId: "12-3456789" } });
    expect(await opsShownFingerprint(changed, operator, platform, seen)).not.toBe(seen);
  });
});
