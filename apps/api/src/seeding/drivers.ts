// Test data on staging (docs/test-data-plan.md §6): the seed drivers this deployment offers, one
// per connector folder's `seed.ts`. A connector without one is in SEED_EXEMPT with its reason
// (S8's test holds every registered connector to one or the other).

import { bankfeedSeedDriver, type SeedDriver } from "@countersign/connectors";

export const SEED_DRIVERS: readonly SeedDriver[] = [bankfeedSeedDriver];
