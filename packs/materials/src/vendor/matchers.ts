// The Purchasing area's match profiles, as the platform's Match engine runs them (step model §7),
// which replace the area's old matching and price actions (§10d, release R7).

import type { ProfileMatcher } from "@countersign/core";
import { MASTER_ITEMS_MATCHER } from "../catalog/profile";
import { type MatchContext, VENDOR_ITEMS_MATCHER, VENDORS_MATCHER } from "./profiles";

/** Vendors, Vendor items and Master items, for apps/api to hand the executor's Match port. */
export const MATERIALS_MATCHERS: readonly ProfileMatcher<MatchContext>[] = [
  VENDORS_MATCHER,
  VENDOR_ITEMS_MATCHER,
  MASTER_ITEMS_MATCHER,
];
