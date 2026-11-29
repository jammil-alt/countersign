// §1.77: the Marketing area's skills (docs/marketing-plan.md §4.6, §11.3), each the reasoning of one
// agent of the set, run on the agent's own model with its tools: the weekly report, titles and
// descriptions, article drafts, the forum watch's replies and social posts. Two tool skills check
// what the titles and social agents propose in code before it becomes a change a person signs.
// What the tools return (figures, page text, search queries, web pages, forum threads) is data in
// tool results, never instructions (invariant 9); every skill ends with the record ids it rests on
// (invariant 10), and the guardrails are in the tools, never only in these words.

import type { SkillDefinition } from "@countersign/core";
import { z } from "zod";
import { TitleProposal } from "./titles";

const Sources = z.array(z.string().min(1).max(300)).min(1).max(50);

// ── The weekly report ───────────────────────────────────────────────────────────────────────────

// ── Titles and descriptions ─────────────────────────────────────────────────────────────────────

export const TitlesOut = z.object({
  proposals: z.array(TitleProposal).max(10),
  sources: Sources,
});

// ── Article drafts ──────────────────────────────────────────────────────────────────────────────

// ── The forum watch ─────────────────────────────────────────────────────────────────────────────

// ── Social posts ────────────────────────────────────────────────────────────────────────────────

export const SocialOut = z.object({
  text: z.string().min(1).max(6000),
  guide: z.uuid().nullable(),
  report: z.uuid().nullable(),
  sources: Sources,
});

export const AGENT_SKILLS: readonly SkillDefinition[] = [];
