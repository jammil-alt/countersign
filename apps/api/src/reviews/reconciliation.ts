// The reconciliation card (owner, 2026-11-28): one card for every area's kept reconciliations, on a
// person step after Reconcile and save (payload `review: "reconcile.reconciliation"`, the
// reconciliation's id, and the area it must belong to when the step names one). A person sees the
// two numbers, what matched, what is left with its label and any proposals; they accept or reject a
// proposal, match or unmatch items, relabel, add what one side is missing, and sign off once
// nothing is unexplained. The rules are packages/db's, the same ones Bookkeeping's card keeps.
// A test run's card changes nothing. Everything is this client's only (invariant 1).

import {
  RECONCILIATION_CARD,
  ReconciliationCardPayload,
  ReconciliationDecision,
} from "@countersign/core";
import {
  decideReconciliation,
  ReconciliationRefusal,
  reconciliationView,
  withTenant,
} from "@countersign/db";
import { z } from "zod";
import { notFound } from "../http";
import type { PackReviewHandler } from "../packs";

/** A refusal on the card, as the review routes answer it (422). */
class ReviewError extends Error {
  override name = "ReviewError";
}

async function asCard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new ReviewError(error.issues.map((i) => i.message).join("; "));
    }
    if (error instanceof ReconciliationRefusal) throw new ReviewError(error.message);
    throw error;
  }
}

/** The platform's own cards, beside the packs' (routes/packs.ts finds a card's handler here first). */
export const PLATFORM_REVIEWS: Readonly<Record<string, PackReviewHandler>> = {
  [RECONCILIATION_CARD]: {
    async load(tx, tenantId, payload) {
      const p = ReconciliationCardPayload.parse(payload);
      try {
        return {
          reconciliation: await reconciliationView(tx, tenantId, p.reconciliationId, p.area),
        };
      } catch (error) {
        // Not this client's, or not the area the card names: there is no such card.
        if (error instanceof ReconciliationRefusal) throw notFound("reconciliation");
        throw error;
      }
    },
    async decide(db, input) {
      if (input.testRun) return;
      await asCard(async () => {
        const p = ReconciliationCardPayload.parse(input.payload);
        const d = ReconciliationDecision.parse(input.decision);
        await withTenant(db, input.tenantId, (tx) =>
          decideReconciliation(
            tx,
            { tenantId: input.tenantId, userId: input.userId },
            p.reconciliationId,
            d,
            p.area,
          ),
        );
      });
    },
  },
};
