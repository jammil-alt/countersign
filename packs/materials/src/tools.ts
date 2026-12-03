// The pack's tools for catalog and matching (ARCHITECTURE §12.2, §9.4). Agent reasoning reaches
// the catalog only through these (invariant 2). Each is `none` (reads) or `internal` (the pack's
// own records); none writes to a client's tool. apps/api adapts them to the tool registry's shape
// (the pack never imports packages/agents) and hands each call its database and model transport.
// The pricing tools (record, check, history, compare vendors, digest) are at the end.

import type { ContentStore } from "@countersign/connectors";
import { lazy, lazyObject, type ToolAbout, type ToolSpec } from "@countersign/core";
import { type Db, type Tx, withTenant } from "@countersign/db";
import {
  createLlmClient,
  type LlmCallRecord,
  type LlmClient,
  type LlmExchange,
  type LlmTransport,
} from "@countersign/llm";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { CHARGE_KIND_IDS, type ChargeKind, chargeSpec } from "./catalog/charges";
import { compareKeys, notComparable, parseNormalized } from "./catalog/keys";
import { modelParse } from "./catalog/model";
import { normalize } from "./catalog/normalize";
import { MATCH_CONFIDENCE_AUTO } from "./catalog/settings";
import {
  type CatalogItemRow,
  createItem,
  itemView,
  notRetired,
  searchCatalog,
} from "./catalog/store";
import { chargeItem, chargesSummary } from "./pricing/charges";
import { checkPrices } from "./pricing/check";
import { compareVendors, priceHistory, weeklyDigest } from "./pricing/history";
import { daysBefore, priceSettingsFrom } from "./pricing/rules";
import { withBilledUnit } from "./pricing/uom";
import { CATEGORIES, catalogItem } from "./schema";

/** What a pack tool gets for one call: one client, one agent version, one step's settings. */
export interface PackToolContext {
  tenantId: string;
  agentVersionId: string;
  /** The run the call belongs to (alerts record it); null outside a run. */
  runId: string | null;
  // §1.164: the workflow step (node id) the call belongs to, for a decision that records its step
  // (the Sales area's matches); null outside a run's step.
  stepId?: string | null;
  mode: "live" | "test";
  /** The settings of the skill the step runs (e.g. `match_confidence_auto`). */
  settings: Readonly<Record<string, unknown>>;
  db: Db;
  /** The model, with each call's cost added to the step; null where no transport is configured. */
  llm: LlmClient | null;
  // P-5: the client's document storage, for a document a tool makes (a purchase order PDF); null
  // where the caller passed none.
  content: ContentStore | null;
}

/** Thrown inside a test run's transaction to roll it back; carries what the work answered. */
class TestRunRollBack extends Error {
  constructor(readonly result: unknown) {
    super("a test run keeps nothing");
  }
}

/**
 * A Save to records write in one client transaction. A test run does the same work and rolls it
 * back, answering what it would have saved (invariant 8; PLATFORM_QA TOOL-5), as
 * `vendor_items.register` and `contract.save` do.
 */
export async function savedUnlessTest<T>(
  ctx: Pick<PackToolContext, "db" | "tenantId" | "mode">,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  if (ctx.mode !== "test") return withTenant(ctx.db, ctx.tenantId, work);
  try {
    await withTenant(ctx.db, ctx.tenantId, async (tx) => {
      throw new TestRunRollBack(await work(tx));
    });
  } catch (error) {
    if (error instanceof TestRunRollBack) return error.result as T;
    throw error;
  }
  throw new Error("a test run's write neither answered nor failed");
}

export interface PackTool {
  spec: ToolSpec;
  input: z.ZodType;
  output: z.ZodType;
  run(input: unknown, ctx: PackToolContext): Promise<unknown>;
}

export interface ToolContextSource {
  tenantId: string;
  agentVersionId: string;
  runId?: string | null | undefined;
  // §1.164
  stepId?: string | null | undefined;
  mode: "live" | "test";
  settings?: Readonly<Record<string, unknown>> | undefined;
  db: Db;
  transport?: LlmTransport | null | undefined;
  recordUsage?:
    | ((usage: { costUsd: string; tokensIn: number; tokensOut: number }) => Promise<void>)
    | undefined;
  /**
   * §1.115: records a model call the tool made as the step's `model_call` (action `tool_call`),
   * so its tokens count by model and action with every other call's.
   */
  recordModelCall?: ((record: LlmCallRecord, exchange: LlmExchange) => Promise<void>) | undefined;
  // P-5
  content?: ContentStore | null | undefined;
}

/** Builds a call's context; the model client adds each call's cost to the step (§13). */
export function packToolContext(source: ToolContextSource): PackToolContext {
  const llm = source.transport
    ? createLlmClient({
        transport: source.transport,
        onCall: async (r, exchange) => {
          await source.recordUsage?.({
            costUsd: r.costUsd ?? "0",
            tokensIn: r.usage.inputTokens + r.usage.cacheWriteTokens + r.usage.cacheReadTokens,
            tokensOut: r.usage.outputTokens,
          });
          await source.recordModelCall?.(r, exchange);
        },
        // §1.88: an embedding's cost goes on the step like a model call's (input tokens only).
        // DECISION (§1.115): it keeps no `model_call` row: there is no message request and answer
        // to store, only vectors. Its tokens and cost stay on the step, and the token report
        // leaves them out (a few cents a month at the embedding model's price).
        onEmbed: async (r) => {
          await source.recordUsage?.({
            costUsd: r.costUsd ?? "0",
            tokensIn: r.usage.inputTokens,
            tokensOut: 0,
          });
        },
      })
    : null;
  return {
    tenantId: source.tenantId,
    agentVersionId: source.agentVersionId,
    runId: source.runId ?? null,
    stepId: source.stepId ?? null,
    mode: source.mode,
    settings: source.settings ?? {},
    db: source.db,
    llm,
    content: source.content ?? null,
  };
}

export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
  delete json.$schema;
  return json;
}

export function defineTool<I extends z.ZodType, O extends z.ZodType>(def: {
  id: string;
  description: string;
  sideEffect: "none" | "internal";
  // P-5: an internal tool that changes the pack's records in place (a request's status) says so.
  verb?: "update";
  summary?: string;
  // Skill model (2026-11-10): the tool calls a model inside it, and why. Only a tool that says so
  // is handed the model (apps/api's pack adapter gives every other `llm: null`).
  usesModel?: string;
  // v0.18 (ARCHITECTURE §12.0): the record type it reads or saves, and its area when that isn't
  // Purchasing (a shared record: `shared`). Metadata only, for the builder's "reads and saves".
  entity?: string;
  area?: string;
  // docs/plan.md §1.188: the records its output names (a request, a quote, a PO), kept as the
  // run's subjects so runs can be found by them.
  about?: ToolAbout;
  input: I;
  output: O;
  run(input: z.output<I>, ctx: PackToolContext): Promise<z.input<O>>;
}): PackTool {
  return {
    // Worker startup (2026-11-11): the JSON Schemas are made on first read (core `lazy`).
    spec: lazyObject({
      id: def.id,
      description: def.description,
      input: lazy(() => jsonSchemaOf(def.input)),
      output: lazy(() => jsonSchemaOf(def.output)),
      sideEffect: def.sideEffect,
      verb: def.sideEffect === "none" ? "read" : (def.verb ?? "create"),
      source: "materials",
      ...(def.summary ? { summary: def.summary } : {}),
      ...(def.usesModel ? { usesModel: def.usesModel } : {}),
      // DECISION (v0.18): the Materials pack is the Purchasing area, so its tools are in it unless
      // they say otherwise.
      area: def.area ?? "purchasing",
      ...(def.entity ? { entity: def.entity } : {}),
      ...(def.about ? { about: def.about } : {}),
    }),
    input: def.input,
    output: def.output,
    run: (input, ctx) => def.run(def.input.parse(input) as z.output<I>, ctx),
  };
}

/** `match_confidence_auto` from the step's skill settings, else the default. */
export function thresholdFrom(settings: Readonly<Record<string, unknown>>): number {
  const v = Number(settings.match_confidence_auto);
  return Number.isFinite(v) && v > 0 && v <= 1 ? v : MATCH_CONFIDENCE_AUTO;
}

const Category = z.enum(CATEGORIES);
const Attributes = z.record(z.string(), z.string());

const ItemOut = z.object({
  id: z.string(),
  category: Category,
  name: z.string(),
  attributes: Attributes,
  standardUom: z.string(),
});

export const catalogSearch = defineTool({
  id: "materials.catalog.search",
  description:
    "Searches the client's catalog of materials by name, optionally in one category (sheet_goods, hardwood, mouldings, hardware, finishes, other). Answers live items with their attributes and unit.",
  sideEffect: "none",
  entity: "catalog_item",
  input: z.object({
    query: z.string().max(200).optional(),
    category: Category.optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  output: z.object({ items: z.array(ItemOut), sources: z.array(z.string()) }),
  async run(input, ctx) {
    const rows = await withTenant(ctx.db, ctx.tenantId, (tx) =>
      searchCatalog(tx, ctx.tenantId, {
        query: input.query ? normalize(input.query) : undefined,
        category: input.category,
        limit: input.limit,
      }),
    );
    return { items: rows.map(itemView), sources: rows.map((r) => r.id) };
  },
});

export const catalogCreateItem = defineTool({
  id: "materials.catalog.create_item",
  usesModel: "reads a name its rules can't parse with a model (its category and attributes)",
  description:
    "Adds an item to the client's catalog from a description such as '3/4 BB/BB BALTIC BIRCH 5X5'. Answers the existing item instead when one has the same key attributes (created false, and `note` says so: nothing new was added, so never tell anyone it was). Refuses a description that doesn't state the category's required attributes. A charge (freight, delivery, shipping, surcharges, fees, pallets, tax, discounts, credits, returns) answers the client's charge item for its kind from a fixed list instead, never a new name: give `chargeKind` to choose the kind when the words don't say it. `unit`, the unit the line was billed in: an item of no other category (rentals, services) billed by the day, hour, month or load keeps that unit, so its prices compare per day or hour.",
  sideEffect: "internal",
  entity: "catalog_item",
  summary: "{{note}}",
  input: z.object({
    description: z.string().min(1).max(500),
    unit: z.string().max(40).nullish(),
    chargeKind: z
      .enum(CHARGE_KIND_IDS)
      .nullish()
      .describe("This is a charge of this kind (the fixed list), whatever its words say."),
  }),
  output: z.object({
    item: ItemOut,
    created: z.boolean(),
    /** What happened, in words: added, or the existing item with the same key details. */
    note: z.string(),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    // DECISION (quote agent tests, 2026-12-03): an item answered for its key, not made, says so in
    // words, so a person who asked for a new item is told which item it already is, never "added".
    const answer = (made: { item: CatalogItemRow; created: boolean }) => ({
      item: itemView(made.item),
      created: made.created,
      note: made.created
        ? `Added ${made.item.canonicalName} to the catalog`
        : `Not added: ${made.item.canonicalName} already has the same key details, so this is that item. To keep it separate, the description must state what tells it apart.`,
      sources: [made.item.id],
    });
    // Owner, 2026-12-02: a charge is the charge item for its kind, made on first use from the
    // fixed list; nothing else makes a `charges` item.
    const kind = input.chargeKind ?? notComparable(input.description);
    if (kind) {
      const made = await savedUnlessTest(ctx, (tx) =>
        chargeItem(tx, ctx.tenantId, kind, { agentVersionId: ctx.agentVersionId }),
      );
      return answer(made);
    }
    const normalized = normalize(input.description);
    let parsed = parseNormalized(normalized);
    if (!parsed.complete && ctx.llm) {
      parsed = await modelParse(
        ctx.llm,
        { raw: input.description, normalized },
        "materials.catalog.create_item",
      );
    }
    if (!parsed.complete) {
      throw new Error(
        `the description doesn't state ${parsed.missing.join(", ")}; a ${parsed.category} item needs them`,
      );
    }
    const made = await savedUnlessTest(ctx, (tx) =>
      createItem(tx, ctx.tenantId, withBilledUnit(parsed, input.unit), {
        agentVersionId: ctx.agentVersionId,
      }),
    );
    return answer(made);
  },
});

// DECISION: likely duplicates are pairs of live items in one category that no key attribute
// tells apart (some stated on one side only), compared in code over at most 500 items a category.
const DUPLICATE_SCAN_LIMIT = 500;

export const catalogDuplicates = defineTool({
  id: "materials.catalog.duplicates",
  description:
    "Lists pairs of catalog items that may be the same thing: same category, and no key attribute differs (one item states something the other doesn't).",
  sideEffect: "none",
  entity: "catalog_item",
  input: z.object({
    category: Category.optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  output: z.object({
    pairs: z.array(z.object({ a: ItemOut, b: ItemOut, unstated: z.array(z.string()) })),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const categories = input.category
      ? [input.category]
      : CATEGORIES.filter((c) => c !== "other" && c !== "charges");
    const pairs: {
      a: ReturnType<typeof itemView>;
      b: ReturnType<typeof itemView>;
      unstated: string[];
    }[] = [];
    const limit = input.limit ?? 20;
    await withTenant(ctx.db, ctx.tenantId, async (tx) => {
      for (const category of categories) {
        const rows = await tx
          .select()
          .from(catalogItem)
          .where(
            and(
              eq(catalogItem.tenantId, ctx.tenantId),
              eq(catalogItem.category, category),
              isNull(catalogItem.mergedIntoId),
              notRetired(),
            ),
          )
          .orderBy(asc(catalogItem.createdAt))
          .limit(DUPLICATE_SCAN_LIMIT);
        for (let i = 0; i < rows.length && pairs.length < limit; i++) {
          for (let j = i + 1; j < rows.length && pairs.length < limit; j++) {
            const a = rows[i];
            const b = rows[j];
            if (!a || !b || a.standardUom !== b.standardUom) continue;
            const c = compareKeys(
              { category, attributes: a.attributes as Record<string, string> },
              { category, attributes: b.attributes as Record<string, string> },
            );
            if (c.differ.length === 0 && c.equal.length > 0) {
              pairs.push({ a: itemView(a), b: itemView(b), unstated: c.oneSided });
            }
          }
        }
      }
    });
    return { pairs, sources: pairs.flatMap((p) => [p.a.id, p.b.id]) };
  },
});

// ── Prices and alerts (ARCHITECTURE §12.4) ───────────────────────────────────────────────────────

export const pricingContext = (ctx: PackToolContext) => ({
  tenantId: ctx.tenantId,
  agentVersionId: ctx.agentVersionId,
  runId: ctx.runId,
  testRun: ctx.mode === "test",
});

const today = () => new Date().toISOString().slice(0, 10);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}/);

export const AlertOut = z.object({
  id: z.string().nullable(),
  kind: z.string(),
  severity: z.string(),
  title: z.string(),
  body: z.string(),
  catalogItemId: z.string().nullable(),
  vendorId: z.string(),
  dollarImpact: z.string().nullable(),
  evidence: z.array(z.string()),
  deduped: z.boolean(),
});

/** Vendor names the step's settings leave out of the check (a client-specific list). */
export function ignoredVendors(settings: Readonly<Record<string, unknown>>): string[] {
  const v = settings.ignore_vendors;
  const list = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(",") : [];
  return list.map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export const pricesCheck = defineTool({
  id: "materials.prices.check",
  description:
    "Checks a document's recorded prices against the client's history with the six alert rules (jump, against the 90-day average, vendor spread, creep, new fee, outlier) and raises an alert, with its evidence and dollar impact, for each that fires. One open alert per kind, item and vendor.",
  sideEffect: "internal",
  entity: "alert",
  area: "shared",
  summary: "Checked {{checked}} prices; raised {{raised}} alerts",
  input: z.object({ documentId: z.uuid() }),
  output: z.object({
    documentId: z.string(),
    checked: z.number(),
    raised: z.number(),
    deduped: z.number(),
    alerts: z.array(AlertOut),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const ignore = ignoredVendors(ctx.settings);
    const result = await checkPrices(ctx.db, pricingContext(ctx), {
      documentId: input.documentId,
      settings: priceSettingsFrom(ctx.settings),
      ignoreVendors: ignore,
    });
    return result;
  },
});

export const pricesHistory = defineTool({
  id: "materials.prices.history",
  description:
    "An item's recorded prices, oldest first, in its standard unit, from every vendor or one, over the last `days` (default 180).",
  sideEffect: "none",
  entity: "price",
  input: z.object({
    catalogItemId: z.uuid(),
    vendorId: z.uuid().optional(),
    days: z.number().int().min(1).max(730).optional(),
  }),
  output: z.object({
    observations: z.array(
      z.object({
        id: z.string(),
        vendorId: z.string(),
        vendorName: z.string(),
        observedOn: z.string(),
        unitPriceStd: z.string(),
        qtyStd: z.string(),
        standardUom: z.string(),
        docLineId: z.string().nullable(),
        currency: z.string(),
        /** The line stated no unit: the price was taken to be per the standard unit. */
        uomAssumed: z.boolean(),
      }),
    ),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const observations = await withTenant(ctx.db, ctx.tenantId, (tx) =>
      priceHistory(tx, ctx.tenantId, { ...input, today: today() }),
    );
    return { observations, sources: observations.map((o) => o.id) };
  },
});

export const pricesCompareVendors = defineTool({
  id: "materials.prices.compare_vendors",
  description:
    "What each vendor charged for an item over the last `days` (default 90): last and average price, purchases and quantity, in each price's currency, cheapest first. Prices whose unit was assumed (a line with no unit, a bill line from the accounting system) are left out.",
  sideEffect: "none",
  entity: "price",
  summary: "Compared {{vendors.length}} vendors",
  input: z.object({
    catalogItemId: z.uuid(),
    days: z.number().int().min(1).max(730).optional(),
  }),
  output: z.object({
    vendors: z.array(
      z.object({
        vendorId: z.string(),
        vendorName: z.string(),
        lastPrice: z.string(),
        lastOn: z.string(),
        averagePrice: z.string(),
        purchases: z.number(),
        qtyStd: z.string(),
        standardUom: z.string(),
        currency: z.string(),
      }),
    ),
    cheapest: z.string().nullable(),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) =>
    withTenant(ctx.db, ctx.tenantId, (tx) =>
      compareVendors(tx, ctx.tenantId, { ...input, today: today() }),
    ),
});

export const pricesDigest = defineTool({
  id: "materials.prices.digest",
  description:
    "The week in prices: what changed against the price before, the alerts raised and their dollar impact, as a short message for the client.",
  sideEffect: "none",
  entity: "price",
  summary: "{{prices}} prices this week; {{alerts.length}} alerts",
  input: z.object({
    asOf: Day.optional(),
    days: z.number().int().min(1).max(31).optional(),
  }),
  output: z.object({
    periodStart: z.string(),
    periodEnd: z.string(),
    prices: z.number(),
    changes: z.array(
      z.object({
        catalogItemId: z.string(),
        item: z.string(),
        vendorId: z.string(),
        vendor: z.string(),
        from: z.string(),
        to: z.string(),
        changePct: z.string(),
        currency: z.string(),
      }),
    ),
    alerts: z.array(
      z.object({
        id: z.string(),
        kind: z.string(),
        title: z.string(),
        dollarImpact: z.string().nullable(),
        currency: z.string(),
        status: z.string(),
      }),
    ),
    /** At stake in `currency`; `atStake` has each currency's, never added together. */
    dollarImpact: z.string(),
    currency: z.string(),
    atStake: z.array(z.object({ currency: z.string(), amount: z.string() })),
    message: z.string(),
    sources: z.array(z.string()),
  }),
  run: (input, ctx) =>
    withTenant(ctx.db, ctx.tenantId, (tx) =>
      weeklyDigest(tx, ctx.tenantId, {
        days: input.days,
        today: input.asOf ? input.asOf.slice(0, 10) : today(),
      }),
    ),
});

const ChargeStatsOut = {
  kind: z.string(),
  currency: z.string(),
  /** The kind's standard name, from the fixed list. */
  name: z.string(),
  count: z.number().int(),
  total: z.string(),
  averageAmount: z.string(),
  /** Over the charges with a goods subtotal; null when none had one. */
  averagePct: z.string().nullable(),
  medianPct: z.string().nullable(),
  withPct: z.number().int(),
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "yyyy-mm-dd");

export const chargesSummaryTool = defineTool({
  id: "materials.charges.summary",
  description:
    "The client's charges (freight, delivery, surcharges, fees, tax, discounts, credits and returns) by vendor and kind, and by kind across all vendors, for bills dated `from` to `to` (default the last 90 days): how many, the total, the average amount, and the average and median percentage of each bill's goods subtotal. Discounts and credits are negative. Charges are never compared like goods prices.",
  sideEffect: "none",
  entity: "price",
  summary: "Summarized {{allVendors.length}} kinds of charges",
  input: z.object({ from: isoDate.optional(), to: isoDate.optional() }),
  output: z.object({
    from: z.string(),
    to: z.string(),
    byVendor: z.array(
      z.object({ vendorId: z.string(), vendor: z.string().nullable(), ...ChargeStatsOut }),
    ),
    allVendors: z.array(z.object(ChargeStatsOut)),
    sources: z.array(z.string()),
  }),
  async run(input, ctx) {
    const to = input.to ?? today();
    const from = input.from ?? daysBefore(to, 90);
    if (from > to) throw new Error("`from` is after `to`");
    const r = await withTenant(ctx.db, ctx.tenantId, (tx) =>
      chargesSummary(tx, ctx.tenantId, { from, to }),
    );
    const named = <T extends { kind: ChargeKind }>(x: T) => ({
      ...x,
      name: chargeSpec(x.kind).name,
    });
    return { ...r, byVendor: r.byVendor.map(named), allVendors: r.allVendors.map(named) };
  },
});

export const MATERIALS_TOOLS: readonly PackTool[] = [
  catalogSearch,
  catalogCreateItem,
  catalogDuplicates,
  pricesCheck,
  pricesHistory,
  pricesCompareVendors,
  pricesDigest,
  chargesSummaryTool,
];
