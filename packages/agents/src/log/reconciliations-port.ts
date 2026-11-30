// The client's kept reconciliations behind `reconcile.keep` (ReconciliationsPort; owner,
// 2026-11-28): the platform's one way to save a reconciliation (packages/db's
// `keepReconciliation`, which Bookkeeping's monthly run uses too) and to read what a pair carries
// in from its last sign-off. One client-scoped transaction each (invariant 1: RLS on the client,
// and every query filters by it too).

import { carriedInto, type Db, keepReconciliation, withTenant } from "@countersign/db";
import type { ReconciliationsPort } from "../tools/reconcile";

export function dbReconciliationsPort(db: Db): ReconciliationsPort {
  return {
    carried(tenantId, area, pairKey, asOf) {
      return withTenant(db, tenantId, (tx) => carriedInto(tx, tenantId, area, pairKey, asOf));
    },
    keep(tenantId, record) {
      return withTenant(db, tenantId, (tx) => keepReconciliation(tx, { tenantId, ...record }));
    },
  };
}
