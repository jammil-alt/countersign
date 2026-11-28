ALTER TABLE "reconciliation_match" DROP CONSTRAINT "reconciliation_match_method_check";--> statement-breakpoint
ALTER TABLE "reconciliation" ADD COLUMN "area" text DEFAULT 'bookkeeping' NOT NULL;--> statement-breakpoint
CREATE INDEX "reconciliation_area_idx" ON "reconciliation" USING btree ("tenant_id","area","as_of");--> statement-breakpoint
ALTER TABLE "reconciliation" ADD CONSTRAINT "reconciliation_area_check" CHECK ("reconciliation"."area" ~ '^[a-z][a-z0-9_]{0,39}$');--> statement-breakpoint
ALTER TABLE "reconciliation_match" ADD CONSTRAINT "reconciliation_match_method_check" CHECK ("reconciliation_match"."method" in ('exact', 'amount_date', 'group', 'model', 'person', 'counterparty', 'partial', 'similar'));