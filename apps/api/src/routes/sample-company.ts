// The Sandbox's sample company (packages/core `sampleCompanyRoutes`): the back office fills the
// Sandbox client with an invented business to test workflows on. Operators only, in the Sandbox
// only (403 `not_sandbox` anywhere else); `mount()` writes the audit row.
// Owner, 2026-11-27: where the Sandbox's messages to its made-up people go instead (core
// `sandboxRedirect`), read and set here (422 `not_sandbox` anywhere else).
// Owner, 2026-11-29: the sample company put into the Sandbox's QuickBooks, an Intuit sandbox
// company (../sandbox/sample-quickbooks.ts): a preview, then Apply, each record one external action
// the operator signs; no transaction is held across the writes (`mountLong`, which writes the
// audit row).
import {
  isMadeUpEmail,
  isMadeUpPhone,
  normalizeSignupPhone,
  readSandboxDelivery,
  sampleCompanyRoutes as routes,
  SANDBOX_DELIVERY_SETTING,
} from "@countersign/core";
import { contact, type Tx, tenant } from "@countersign/db";
import { and, eq, or } from "drizzle-orm";
import type { Hono } from "hono";
import {
  type AppContext,
  type AppEnv,
  ensureClient,
  HttpError,
  mount,
  mountLong,
  notFound,
} from "../http";
import { personaInbox, personaReply } from "../sandbox/personas";
import { SAMPLE_COMPANY, seedSampleCompany } from "../sandbox/sample-company";
import { sampleQuickBooks } from "../sandbox/sample-quickbooks";
import { isSandbox, sandboxClient } from "./ops-clients";
import { qboSyncFor, startQboSync } from "./qbo";

export function sampleCompanyRoutesFor(app: Hono<AppEnv>): void {
  // Owner, 2026-11-30: the Sandbox's personas, their inbox and their replies (../sandbox/personas.ts).
  mount(app, routes.opsPersonas, async (ctx) => {
    const t = await deliveryClient(ctx, ctx.params.id);
    const people = await ctx.tx
      .select()
      .from(contact)
      .where(eq(contact.tenantId, t.id))
      .orderBy(contact.name);
    return {
      personas: people
        .filter(
          (p) =>
            (p.email && isMadeUpEmail(p.email)) ||
            (p.phone && isMadeUpPhone(p.phone)) ||
            (p.whatsapp && isMadeUpPhone(p.whatsapp)),
        )
        .map((p) => ({
          id: p.id,
          name: p.name,
          email: p.email,
          phone: p.phone,
          whatsapp: p.whatsapp,
          whoTheyAre: p.notes,
        })),
      delivery: readSandboxDelivery(t.settings),
    };
  });

  mount(app, routes.opsPersonaInbox, async (ctx) => {
    const t = await deliveryClient(ctx, ctx.params.id);
    const messages = await personaInbox(ctx.tx, t.id, {
      ...(ctx.query.contact ? { contactId: ctx.query.contact } : {}),
      limit: ctx.query.limit,
    });
    return { messages };
  });

  mountLong(app, routes.opsPersonaReply, async (ctx) => {
    const { params, body, services } = ctx;
    ensureClient(ctx, params.id);
    const files = body.files.map((f) => {
      let bytes: Uint8Array;
      try {
        bytes = Uint8Array.from(atob(f.contentBase64), (ch) => ch.charCodeAt(0));
      } catch {
        throw new HttpError(422, "invalid_file", `${f.filename} isn't base64`);
      }
      return { filename: f.filename, mimeType: f.mimeType, bytes };
    });
    return personaReply(
      {
        app,
        env: services.env,
        deps: services.deps,
        db: services.db,
        defer: ctx.defer,
        ...executionCtxOf(ctx.c),
      },
      params.id,
      {
        contactId: body.contact,
        channel: body.channel,
        text: body.text,
        ...(body.subject ? { subject: body.subject } : {}),
        ...(body.answers ? { answers: body.answers } : {}),
        ...(body.to ? { to: body.to } : {}),
        files,
      },
    );
  });

  mount(app, routes.opsSandboxSampleCompany, async (ctx) => {
    const t = await sandboxClient(
      ctx,
      ctx.params.id,
      "the sample company is set up in the Mezonas Lab client only",
    );
    const seeded = await seedSampleCompany(ctx.tx, ctx.services, {
      tenantId: t.id,
      userId: ctx.session.user.id,
      you: ctx.body.you,
    });
    return {
      company: { name: SAMPLE_COMPANY.name, domain: SAMPLE_COMPANY.domain },
      ...seeded,
    };
  });

  mountLong(app, routes.opsSandboxSampleQuickBooks, async (ctx) => {
    const { params, body, services, session } = ctx;
    ensureClient(ctx, params.id);
    const result = await sampleQuickBooks(services, ctx.inTx, {
      tenantId: params.id,
      userId: session.user.id,
      apply: body.apply,
      confirm: body.confirm,
      requestId: body.requestId,
    });
    // What was made reaches Mezonas' records on a sync of the connection, as the ledger's changes do.
    if (result.counts.created > 0) {
      ctx.defer(() =>
        startQboSync(services.db, qboSyncFor(services.deps, services.env), {
          tenantId: params.id,
          connectionId: result.connection.id,
          reason: "operator",
        }),
      );
    }
    return result;
  });

  mount(app, routes.opsSandboxDelivery, async (ctx) => {
    const t = await deliveryClient(ctx, ctx.params.id);
    return readSandboxDelivery(t.settings);
  });

  mount(app, routes.opsSetSandboxDelivery, async (ctx) => {
    const t = await deliveryClient(ctx, ctx.params.id);
    const email = ctx.body.email?.trim().toLowerCase() || null;
    let phone: string | null = null;
    if (ctx.body.phone) {
      phone = normalizeSignupPhone(ctx.body.phone);
      if (!phone) {
        throw new HttpError(
          422,
          "invalid_phone",
          "Give the phone in international form (+15551234567) or as a 10-digit US number",
        );
      }
    }
    if ((email && isMadeUpEmail(email)) || (phone && isMadeUpPhone(phone))) {
      throw new HttpError(422, "made_up", "That is a made-up address too: give a real one");
    }
    // DECISION: the address and number must be one of the Sandbox's own contacts (the operator,
    // added as an employee), since every send checks its recipient's consent in the directory.
    for (const [what, value] of [
      ["email", email],
      ["phone", phone],
    ] as const) {
      if (value && !(await isContact(ctx.tx, t.id, what, value))) {
        throw new HttpError(
          422,
          "not_a_contact",
          `No one in Mezonas Lab has this ${what === "email" ? "address" : "number"}: add yourself as an employee of the sample company first`,
        );
      }
    }
    await ctx.tx
      .update(tenant)
      .set({ settings: { ...t.settings, [SANDBOX_DELIVERY_SETTING]: { email, phone } } })
      .where(eq(tenant.id, t.id));
    return { email, phone };
  });
}

/** The Worker's execution context, when there is one (none in a plain `app.request`). */
function executionCtxOf(c: AppContext): { executionCtx?: AppContext["executionCtx"] } {
  try {
    return { executionCtx: c.executionCtx };
  } catch {
    return {};
  }
}

/** The Sandbox client for its delivery setting: 404 unless served, 422 for any other client. */
async function deliveryClient(ctx: { tx: Tx; tenantIds: readonly string[] }, id: string) {
  ensureClient(ctx, id);
  const [t] = await ctx.tx.select().from(tenant).where(eq(tenant.id, id));
  if (!t) throw notFound("client");
  if (!isSandbox(t.settings)) {
    throw new HttpError(
      422,
      "not_sandbox",
      "messages to made-up people are redirected in the Mezonas Lab client only",
    );
  }
  return t;
}

async function isContact(
  tx: Tx,
  tenantId: string,
  what: "email" | "phone",
  value: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: contact.id })
    .from(contact)
    .where(
      and(
        eq(contact.tenantId, tenantId),
        what === "email"
          ? eq(contact.email, value)
          : or(eq(contact.phone, value), eq(contact.whatsapp, value)),
      ),
    )
    .limit(1);
  return row !== undefined;
}
