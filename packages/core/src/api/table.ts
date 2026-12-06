// The Table and the Weekly Table (ARCHITECTURE §11.4, §14 v0.12; docs/plan.md §1.37). The Table is
// the portal's home: each service and what it is doing now, this week's figures, the latest
// step summaries, the top of the Desk and the lead's latest message. The Weekly Table is drafted
// Friday, edited by the lead in the back office and sent Monday; the portal reads sent ones and
// downloads them as a PDF. No response carries a bundle, a prompt or a cost.

import { z } from "zod";
import { isUuid } from "../ids";
import { OWNER_AREAS } from "../owners/areas";
import { WeeklyEditBody, WeeklyTableView, WeekStartParam } from "../weekly/schemas";
import { defineRoute } from "./contract";
import { ActivityRuns, AgentRunsNow, DayRuns, ServiceNow } from "./usage";

const Id = z.string().refine((v) => isUuid(v), "not an id");
const OPS = ["operator"] as const;
const CLIENT = ["client_admin", "client_user"] as const;

// 6.6: defined beside the service page's answer, which carries it too.
export { ServiceNow };

export const TableService = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  /** bench, trial, signoff or live (null before go-live stages). */
  stage: z.string().nullable(),
  // S6.2: Sloan, the account agent, is live from the day a client is made; Home doesn't count it
  // as the client's agent going live. Optional so older answers still parse.
  /** Whether this is Sloan, the client's account agent. */
  accountAgent: z.boolean().optional(),
  now: ServiceNow.nullable(),
  /** Live runs started this week that finished well (`runs.succeeded`). */
  runsDone: z.number().int(),
  // QA round 1: this week's live runs by how they stand, counted as Reports counts them.
  runs: ActivityRuns.optional(),
  // QA round 1: what it has going now, for its state (Working, Waiting on you).
  runsNow: AgentRunsNow.optional(),
  // UI cleanup (design pass): each agent's own figures for its card, optional so older answers
  // still parse. Counted as Reports counts them (one definition).
  /** Live runs started each day, the last KPI_DAYS days in the client's time zone, oldest first. */
  perDay: z.array(DayRuns).optional(),
  /** Changes it made to your tools this week. */
  changes: z.number().int().optional(),
  /** Documents it read this week. */
  documentsRead: z.number().int().optional(),
  // DECISION: KPIs come from W2-G (docs/plan.md §1.50); until it merges every list is empty.
  // v0.12 W2-G: this week's KPIs of the service, each with the records it counted.
  kpis: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      value: z.string(),
      sources: z.array(z.string()).optional(),
    }),
  ),
});

/** v0.19 (ARCHITECTURE §10.15 "Home"): one of the client's area owners, as Home shows it. */
export const HomeOwner = z.object({
  id: z.string(),
  name: z.string(),
  area: z.enum(OWNER_AREAS),
  processes: z.number().int(),
  /**
   * The agents it watches, by the name the client knows (owner, 2026-12-02: Home's owner cards
   * list them, as the back office's do). Optional so older answers still parse.
   */
  agents: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  /** In a word: waiting on someone at the client, every process paused, or working. */
  health: z.enum(["working", "needs_you", "paused"]),
  /** Its processes' live runs this week, and how many of its decisions tried again. */
  runs: z.number().int(),
  corrected: z.number().int(),
  /** The last thing it did, in the platform's words ("Pia corrected the input and tried again"). */
  last: z.string().nullable(),
});
export type HomeOwner = z.infer<typeof HomeOwner>;

/** An area the client doesn't use yet, in a line (Home's Ideas). */
export const HomeIdea = z.object({
  area: z.enum(OWNER_AREAS),
  title: z.string(),
  line: z.string(),
});
export type HomeIdea = z.infer<typeof HomeIdea>;

export const TableView = z.object({
  client: z.object({ id: z.string(), name: z.string(), timezone: z.string() }),
  week: z.object({ weekStart: z.string(), from: z.string(), to: z.string() }),
  services: z.array(TableService),
  figures: z.object({
    /** Live runs started this week that finished well (`runs.succeeded`). */
    runsDone: z.number().int(),
    // QA round 1: this week's live runs by how they stand (finished, waiting on you, …).
    runs: ActivityRuns.optional(),
    changes: z.object({ automatic: z.number().int(), signed: z.number().int() }),
    // UI cleanup (design pass): Home's KPI strip.
    /** Documents read this week (extracted, or worked on by a live run), as Reports counts them. */
    documentsRead: z.number().int().optional(),
    /** Live runs started each day, the last KPI_DAYS days in the client's time zone, oldest first. */
    perDay: z.array(DayRuns).optional(),
    /** Last week's figures, for the change from last week. */
    lastWeek: z
      .object({
        runsDone: z.number().int(),
        changes: z.number().int(),
        documentsRead: z.number().int(),
      })
      .optional(),
  }),
  /** The latest client-visible step summaries across services. */
  recent: z.array(
    z.object({
      runId: z.string(),
      service: z.object({ id: z.string(), name: z.string() }),
      label: z.string(),
      summary: z.string().nullable(),
      sources: z.array(z.string()),
      at: z.string().nullable(),
    }),
  ),
  desk: z.object({
    open: z.number().int(),
    top: z.array(
      z.object({
        id: z.string(),
        kind: z.string(),
        title: z.string(),
        runId: z.string().nullable(),
        dueAt: z.string().nullable(),
        createdAt: z.string(),
      }),
    ),
  }),
  /** The lead and their latest message to the client (null when no lead is set). */
  lead: z
    .object({
      id: z.string(),
      name: z.string().nullable(),
      message: z.object({ id: z.string(), text: z.string(), at: z.string() }).nullable(),
    })
    .nullable(),
  // v0.19: the client's area owners and the areas it doesn't use yet (§10.15 "Home").
  owners: z.array(HomeOwner).default([]),
  ideas: z.array(HomeIdea).default([]),
  /**
   * Agent setup AS5: an agent of this client is being set up (on the bench, not started), so Home
   * asks the setup route for the client admin's "<agent> needs N things from you". Not started
   * means not among `services`, which are only agents started (active or paused).
   */
  settingUp: z.boolean().default(false),
});
export type TableView = z.infer<typeof TableView>;

export const PortalWeekly = z.object({
  /** The week asked for, or the latest sent; null when none was sent yet. */
  table: WeeklyTableView.nullable(),
  /** Weeks with a sent table, newest first. */
  weeks: z.array(z.string()),
});
export type PortalWeekly = z.infer<typeof PortalWeekly>;

export const OpsWeekly = z.object({
  /** The client's tables, newest first: the draft being written and those sent. */
  tables: z.array(WeeklyTableView),
});
export type OpsWeekly = z.infer<typeof OpsWeekly>;

export const tableRoutes = {
  portalTable: defineRoute({
    method: "GET",
    path: "/api/table",
    auth: "session",
    roles: CLIENT,
    summary: "The Table: your services now, this week's figures, the Desk's top and your lead",
    response: TableView,
  }),
  portalWeekly: defineRoute({
    method: "GET",
    path: "/api/weekly",
    auth: "session",
    roles: CLIENT,
    summary: "A sent weekly summary (the latest, or `week`) and the weeks there are",
    query: z.object({ week: WeekStartParam.optional() }),
    response: PortalWeekly,
  }),
  portalWeeklyPdf: defineRoute({
    method: "GET",
    path: "/api/weekly/:weekStart/pdf",
    auth: "session",
    roles: CLIENT,
    summary: "A sent weekly summary as a PDF, rendered on request; not JSON",
    params: z.object({ weekStart: WeekStartParam }),
    response: z.unknown(),
  }),
  portalWeeklyReply: defineRoute({
    method: "POST",
    path: "/api/weekly/:weekStart/decisions/:decisionId/reply",
    auth: "session",
    roles: CLIENT,
    summary:
      "Answer a decision of a sent weekly summary: your message in the lead thread, linked from the decision (409 replied once answered)",
    params: z.object({ weekStart: WeekStartParam, decisionId: Id }),
    body: z.strictObject({ text: z.string().trim().min(1).max(4000) }),
    response: z.object({ messageId: z.string() }),
  }),
  opsWeekly: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/weekly",
    auth: "session",
    roles: OPS,
    summary: "A client's weekly summaries: this week's draft and the sent ones",
    params: z.object({ id: Id }),
    response: OpsWeekly,
  }),
  opsWeeklyEdit: defineRoute({
    method: "PUT",
    path: "/api/ops/clients/:id/weekly/:weekStart",
    auth: "session",
    roles: OPS,
    summary: "The lead's note, decisions and next week, until the table is sent (409 sent)",
    params: z.object({ id: Id, weekStart: WeekStartParam }),
    body: WeeklyEditBody,
    response: z.object({ table: WeeklyTableView }),
  }),
} as const;
