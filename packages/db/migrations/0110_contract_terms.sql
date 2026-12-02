ALTER TABLE "vendor_contract" ADD COLUMN "lead_time_days" integer;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "delivery_terms" text;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "auto_renew" boolean;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "renewal_notice_days" integer;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "termination_notice_days" integer;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "price_hold_until" date;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "max_increase_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "rate_rules" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "multiplier_cap" numeric(4, 2);--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "service_terms" jsonb;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "min_billable_hours" numeric(6, 2);--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "not_to_exceed_amount" numeric(14, 4);--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "expenses" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "expenses_markup_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "covers_all_items" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD COLUMN "other_terms" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD CONSTRAINT "vendor_contract_expenses_check" CHECK ("vendor_contract"."expenses" in ('at_cost', 'markup', 'not_billable', 'unknown'));--> statement-breakpoint
ALTER TABLE "vendor_contract" ADD CONSTRAINT "vendor_contract_more_terms_check" CHECK (("vendor_contract"."lead_time_days" is null or "vendor_contract"."lead_time_days" between 0 and 365) and ("vendor_contract"."renewal_notice_days" is null or "vendor_contract"."renewal_notice_days" between 0 and 730) and ("vendor_contract"."termination_notice_days" is null or "vendor_contract"."termination_notice_days" between 0 and 730) and ("vendor_contract"."max_increase_pct" is null or ("vendor_contract"."max_increase_pct" >= 0 and "vendor_contract"."max_increase_pct" < 100)) and ("vendor_contract"."multiplier_cap" is null or "vendor_contract"."multiplier_cap" >= 1) and jsonb_typeof("vendor_contract"."rate_rules") = 'array' and ("vendor_contract"."service_terms" is null or jsonb_typeof("vendor_contract"."service_terms") = 'object') and ("vendor_contract"."min_billable_hours" is null or "vendor_contract"."min_billable_hours" > 0) and ("vendor_contract"."not_to_exceed_amount" is null or "vendor_contract"."not_to_exceed_amount" > 0) and (("vendor_contract"."expenses" = 'markup') = ("vendor_contract"."expenses_markup_pct" is not null)) and ("vendor_contract"."expenses_markup_pct" is null or ("vendor_contract"."expenses_markup_pct" >= 0 and "vendor_contract"."expenses_markup_pct" < 100)) and jsonb_typeof("vendor_contract"."other_terms") = 'array');