// The lifecycle's share of the cron (docs/plan.md §1.36): every minute, pauses whose `until` has
// passed are resumed; once an hour (the usage sweep's minute), trials that met both minimums move to
// signoff and the client admin is asked. Each client in its own scope (invariant 1); one client's
// failure never holds up the next.

import { type Db, tenant, withTenant } from "@countersign/db";
import { expireRequests } from "../connector-access/service";
import { reportHandled } from "../observability/report";
import type { Platform } from "../platform";
import { USAGE_SWEEP_MINUTE } from "../runs/dispatch";
import { recordSopRevisionQuietly } from "../sop/revisions";
import { resumeEndedPauses } from "./pause";
import { advanceTrials } from "./stages";

export async function lifecycleTick(
  db: Db,
  platform: Platform,
  scheduledTime: Date,
): Promise<void> {
  const hourly = scheduledTime.getUTCMinutes() === USAGE_SWEEP_MINUTE;
  const clients = await db.select({ id: tenant.id }).from(tenant);
  for (const { id } of clients) {
    try {
      await withTenant(db, id, async (tx) => {
        await resumeEndedPauses(tx, id, scheduledTime);
        if (hourly) {
          const moved = await advanceTrials(tx, id, scheduledTime);
          // A stage moved here is a revision of the agent's SOP, recorded with the move, so the
          // hourly SOP check doesn't find it and report it as missed (Sentry MEZONAS-API-F).
          if (moved.length > 0) {
            await recordSopRevisionQuietly(tx, platform, {
              tenantId: id,
              agentIds: moved,
              by: { userId: null, side: "system" },
              source: "stage",
            });
          }
        }
        // Connectors C4: change requests past their 14 days end, and their inbox items with them.
        if (hourly) await expireRequests(tx, id, scheduledTime);
      });
    } catch (error) {
      reportHandled(`lifecycle cron for client ${id} failed`, error, {
        job: "lifecycle",
        client: id,
      });
    }
  }
}
