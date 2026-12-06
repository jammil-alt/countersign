ALTER TABLE "form_request" ADD COLUMN "short_code" text;--> statement-breakpoint
CREATE UNIQUE INDEX "form_request_short_code_key" ON "form_request" USING btree ("short_code");--> statement-breakpoint
-- Owner, 2026-12-06: a form's short link names only its code, and the Worker must learn which
-- client to scope to before it can read the request. This answers only that: the client and the
-- request a code stands for, nothing else about it. SECURITY DEFINER, as 0080's
-- `desktop_device_tenant`, so it reads past row-level security as the migrating owner;
-- `row_security = off` makes it fail rather than answer from a filtered view if that is ever not
-- so. The request is then read inside that one client (withTenant).
CREATE FUNCTION form_request_by_code(p_code text)
RETURNS TABLE (tenant_id uuid, id uuid, due_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT f.tenant_id, f.id, f.due_at FROM public.form_request f WHERE f.short_code = p_code
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION form_request_by_code(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION form_request_by_code(text) TO cs_runtime;
