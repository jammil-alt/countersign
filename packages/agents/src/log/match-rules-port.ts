// The client's saved match rules behind `reconcile.compare` (MatchRulesPort; docs/plan.md §1.215):
// one client-scoped transaction (invariant 1: RLS on the client, and the query filters by it too)
// reading the live rules of one matching configuration, as the engine's first tier reads them.

import { type Db, liveMatchRules, withTenant } from "@countersign/db";
import type { MatchRulesPort } from "../tools/reconcile";

export function dbMatchRulesPort(db: Db): MatchRulesPort {
  return {
    live(tenantId, config) {
      return withTenant(db, tenantId, (tx) => liveMatchRules(tx, tenantId, config));
    },
  };
}
