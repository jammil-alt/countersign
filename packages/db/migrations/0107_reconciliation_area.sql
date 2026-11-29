ALTER TABLE "reconciliation_match" DROP CONSTRAINT "reconciliation_match_method_check";--> statement-breakpoint
ALTER TABLE "reconciliation" ADD COLUMN "area" text DEFAULT 'bookkeeping' NOT NULL;--> statement-breakpoint
CREATE INDEX "reconciliation_area_idx" ON "reconciliation" USING btree ("tenant_id","area","as_of");--> statement-breakpoint
ALTER TABLE "reconciliation" ADD CONSTRAINT "reconciliation_area_check" CHECK ("reconciliation"."area" ~ '^[a-z][a-z0-9_]{0,39}$');--> statement-breakpoint
ALTER TABLE "reconciliation_match" ADD CONSTRAINT "reconciliation_match_method_check" CHECK ("reconciliation_match"."method" in ('exact', 'amount_date', 'group', 'model', 'person', 'counterparty', 'partial', 'similar'));--> statement-breakpoint
-- Hand-written (owner, 2026-11-28): the three tables are the platform's shared business records now,
-- each row owned by its area; they no longer carry the Bookkeeping pack's comment. Grants and RLS
-- are unchanged.
COMMENT ON TABLE "reconciliation" IS NULL;--> statement-breakpoint
COMMENT ON TABLE "reconciliation_item" IS NULL;--> statement-breakpoint
COMMENT ON TABLE "reconciliation_match" IS NULL;
