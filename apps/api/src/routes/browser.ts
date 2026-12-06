// Browser connections (ARCHITECTURE §6.10, docs/plan.md §1.26 phase 3). The back office keeps the
// catalogue of sites agents may sign in to: add a site (version 1), add a version (connections keep
// the one they pinned), set the tier with an optional note. The portal's
// client admin sets up a browser login on an offered site (it pins the site's current version and
// gets an agent identity at the code service) and may make it stricter, never looser. The login
// itself goes through the write-only credentials route (routes/access.ts).

import {
  BROWSER_CONNECTOR_ID,
  BROWSER_PAGE_READ_TOOL,
  type FoundLogin,
  findLoginForm,
  globalFetch,
  runReadTool,
} from "@countersign/connectors";
import {
  type AddOwnBrowserSite,
  BrowserConnectionConfig,
  type BrowserOwnSite,
  type BrowserSecondFactor,
  type BrowserSiteProfile,
  BrowserSiteSlug,
  blockedHost,
  canonicalJson,
  ownSiteProfile,
  ownSiteSlug,
  profileBlockedHost,
  routes,
  siteDomain,
  stricterLoosening,
  urlHost,
  uuidv7,
} from "@countersign/core";
import {
  browserSite,
  browserSiteVersion,
  connection,
  connectionChange,
  type Tx,
} from "@countersign/db";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { siteLogo } from "../browser/logo";
import { browserDeps, browserFailure, loginContext, loginSite } from "../browser/scripts";
import { catalogue, catalogueForClient, siteView } from "../browser/sites";
import { type CodesClient, CodesServiceError, codesFor } from "../codes/client";
import { type AppEnv, HttpError, mount, mountLong, notFound, type Services, txOnly } from "../http";
import { offeredTo } from "./connections";
import { newConnectionMatrix } from "./ops-connectors";

async function viewOf(tx: Tx, slug: string) {
  const [entry] = await catalogue(tx, [slug]);
  if (!entry) throw notFound("site");
  return siteView(tx, entry);
}

async function siteRow(tx: Tx, slug: string) {
  const [row] = await tx.select().from(browserSite).where(eq(browserSite.slug, slug));
  if (!row) throw notFound("site");
  return row;
}

/**
 * What a client admin reads when the code service can't set up a login's identity: our own words
 * for each of its codes. Its own message (Twilio's text, with our subaccount's path) goes to our
 * log only (PLATFORM_QA FLOW-6).
 */
const CODES_WORDS: Record<CodesServiceError["code"], string> = {
  not_configured: "sign-in codes are not available yet",
  unavailable: "we couldn't get this login a number for its codes just now; try again later",
  invalid: "we couldn't use that authenticator setup link; paste the link the site shows",
  not_found: "we couldn't set up sign-in codes for this login; try again",
  conflict: "we couldn't set up sign-in codes for this login; try again",
  daily_cap: "we couldn't set up sign-in codes for this login today; try again tomorrow",
  bad_response: "we couldn't set up sign-in codes for this login just now; try again later",
};

function codesError(error: unknown): never {
  if (error instanceof CodesServiceError) {
    console.warn("browser login setup: the code service refused", {
      code: error.code,
      detail: error.message,
    });
    throw new HttpError(
      error.code === "not_configured" || error.code === "unavailable" ? 503 : 422,
      `codes_${error.code}`,
      CODES_WORDS[error.code],
    );
  }
  throw error;
}

/**
 * Makes a client's browser login on a site (the catalogue's, or one the client added itself): the
 * agent identity for its codes and the pending connection, in the client's transaction. Two
 * set-ups of the same site at once wait for each other, and a second is refused.
 */
async function createLogin(
  tx: Tx,
  services: Services,
  userId: string,
  tenantId: string,
  input: {
    slug: string;
    name: string;
    versionId: string;
    version: number;
    factor: BrowserSecondFactor;
    authenticator?: string | undefined;
    personPhone?: string | undefined;
    ownSite?: BrowserOwnSite;
  },
): Promise<{ connectionId: string }> {
  const connector = services.platform.connectors.get(BROWSER_CONNECTOR_ID);
  if (!connector) throw notFound("connector");
  // Two set-ups of the same site at once (two tabs, two admins) wait for each other here, so the
  // second sees the first's login and makes no second identity (PLATFORM_QA STATE-6). Held to
  // the end of the request's transaction.
  // DECISION: a transaction-scoped advisory lock on (client, site), not a unique index: no
  // migration, and the check below stays the one rule.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`browser-setup:${tenantId}:${input.slug}`}, 0))`,
  );
  const existing = await tx
    .select({ id: connection.id })
    .from(connection)
    .where(
      and(
        eq(connection.tenantId, tenantId),
        eq(connection.connector, BROWSER_CONNECTOR_ID),
        sql`${connection.config}->>'site' = ${input.slug}`,
      ),
    );
  if (existing.length > 0) {
    throw new HttpError(409, "conflict", "a login for this site is already set up");
  }
  const factor = input.factor;
  if (factor.kind === "totp" && !input.authenticator) {
    throw new HttpError(
      422,
      "invalid_setup",
      "this site uses an authenticator app: paste the setup link it shows",
    );
  }
  if (factor.kind === "person" && !input.personPhone) {
    throw new HttpError(
      422,
      "invalid_setup",
      "this site texts its code to your phone: enter the mobile number it texts",
    );
  }
  // The agent identity for its codes: an address on our agent domain, a number for texts, or
  // the site's authenticator key (sent to the code service, never kept here).
  let identity: { id: string; email: string; phone: string | null } | null = null;
  const codes = factor.kind === "none" ? null : codesFor(services.env);
  if (factor.kind !== "none") {
    if (!codes) {
      throw new HttpError(503, "codes_not_configured", "sign-in codes are not available yet");
    }
    let madeId: string | null = null;
    try {
      let made = await codes.createIdentity({
        tenantId,
        label: `${input.name} agent account`.slice(0, 120),
      });
      madeId = made.id;
      // A person's code comes back by text to the agent's number too.
      if (factor.kind === "sms" || factor.kind === "person") {
        made = await codes.addPhone({ tenantId, identityId: made.id });
      }
      if (factor.kind === "totp") {
        await codes.setAuthenticator({
          tenantId,
          identityId: made.id,
          siteKey: input.slug,
          otpauthUri: input.authenticator as string,
        });
      }
      identity = { id: made.id, email: made.email, phone: made.phone };
    } catch (error) {
      // A set-up that failed part way leaves no identity (or bought number) behind.
      if (madeId) await forgetIdentity(codes, tenantId, madeId);
      codesError(error);
    }
  }
  const id = uuidv7();
  try {
    const config = BrowserConnectionConfig.parse({
      site: input.slug,
      siteVersionId: input.versionId,
      identity,
      personPhone: factor.kind === "person" ? input.personPhone : null,
      ownSite: input.ownSite ?? null,
    });
    await tx.insert(connection).values({
      id,
      tenantId,
      connector: BROWSER_CONNECTOR_ID,
      status: "pending",
      // v0.12 W2-A: the operator's default access for new clients, else the connector's.
      permissions: await newConnectionMatrix(tx, connector.manifest),
      config,
    });
    await tx.insert(connectionChange).values({
      tenantId,
      connectionId: id,
      actorId: userId,
      change: {
        kind: "browser_setup",
        by: "client",
        site: input.slug,
        siteVersion: input.version,
        ...(input.ownSite ? { own: true } : {}),
        identity: identity !== null,
      },
    });
  } catch (error) {
    if (identity && codes) await forgetIdentity(codes, tenantId, identity.id);
    throw error;
  }
  return { connectionId: id };
}

/** A login for this site already in the client (one per site). */
async function loginExists(tx: Tx, tenantId: string, slug: string): Promise<boolean> {
  const rows = await tx
    .select({ id: connection.id })
    .from(connection)
    .where(
      and(
        eq(connection.tenantId, tenantId),
        eq(connection.connector, BROWSER_CONNECTOR_ID),
        sql`${connection.config}->>'site' = ${slug}`,
      ),
    );
  return rows.length > 0;
}

/**
 * A website the client adds itself (owner, 2026-12-01): from any address on the site, our code
 * finds the sign-in form in a fresh browser (nothing typed, the browser held to the site's domain)
 * and makes the login with that profile, kept on the login alone. A site on the blocked list is
 * refused before a browser opens.
 */
async function addOwnSite(
  services: Services,
  inTx: <T>(work: (tx: Tx) => Promise<T>) => Promise<T>,
  tenantId: string,
  userId: string,
  body: AddOwnBrowserSite,
): Promise<{ connectionId: string }> {
  const address = /^https?:\/\//i.test(body.address) ? body.address : `https://${body.address}`;
  const host = urlHost(address);
  if (!host || !host.includes(".")) {
    throw new HttpError(422, "invalid_address", "that isn't a web address");
  }
  if (blockedHost(host)) {
    throw new HttpError(409, "not_allowed", "agents never sign in to this site");
  }
  const slug = ownSiteSlug(host);
  if (!BrowserSiteSlug.safeParse(slug).success) {
    throw new HttpError(422, "invalid_address", "that isn't a web address");
  }
  if (await inTx((tx) => loginExists(tx, tenantId, slug))) {
    throw new HttpError(409, "conflict", "a login for this site is already set up");
  }
  const open = browserDeps(services).open;
  if (!open) {
    throw new HttpError(503, "not_configured", "website logins aren't available here yet");
  }
  const domain = siteDomain(host);
  const tab = await open({ hosts: [domain, `*.${domain}`] });
  if (!tab) throw new HttpError(503, "not_configured", "website logins aren't available here yet");
  let found: FoundLogin;
  try {
    found = await findLoginForm(tab, address, (ms) => new Promise((r) => setTimeout(r, ms)));
  } finally {
    await tab.close();
  }
  if (!found.ok) {
    // DECISION (owner, 2026-12-02): a site that turns our browser away is an answer, not a fault.
    if (found.turnedAway) {
      throw new HttpError(422, "site_refuses_agents", `${body.name} doesn't allow agent logins`);
    }
    throw new HttpError(422, "no_login_form", found.reason);
  }
  const profile = ownSiteProfile({ ...found, person: body.personPhone !== undefined });
  if (profileBlockedHost(profile)) {
    throw new HttpError(409, "not_allowed", "agents never sign in to this site");
  }
  // Its logo for its card, from the site itself; none when the site gives none in time.
  const logo = await siteLogo(found.loginUrl, services.deps.fetch?.(services.env) ?? globalFetch());
  return inTx((tx) =>
    createLogin(tx, services, userId, tenantId, {
      slug,
      name: body.name,
      versionId: uuidv7(),
      version: 1,
      factor: profile.login.secondFactor,
      personPhone: body.personPhone,
      ownSite: { name: body.name, profile, logo },
    }),
  );
}

/**
 * Checks a website login: one sign-in (asking for a code if the site sends one) and a read of the
 * site's first allowed page, then sign-out, through the connector as a run would; the failure in
 * the connector's plain words. Counted on the recorder's own daily sign-ins.
 */
async function checkLogin(
  services: Services,
  inTx: <T>(work: (tx: Tx) => Promise<T>) => Promise<T>,
  tenantId: string,
  connectionId: string,
): Promise<{ ok: true }> {
  const { conn, site } = await inTx(async (tx) => {
    const [row] = await tx
      .select()
      .from(connection)
      .where(and(eq(connection.id, connectionId), eq(connection.tenantId, tenantId)));
    if (!row || row.connector !== BROWSER_CONNECTOR_ID) throw notFound("website login");
    if (row.status !== "connected") {
      throw new HttpError(409, "no_login", "enter the site's username and password first");
    }
    return { conn: row, site: (await loginSite(tx, row)).site };
  });
  const connector = services.platform.connectors.get(BROWSER_CONNECTOR_ID);
  if (!connector) throw notFound("connector");
  const first = site.profile.allow[0] as string;
  const url = first.includes("*") ? first.slice(0, first.indexOf("*")) : first;
  try {
    await runReadTool(
      connector,
      BROWSER_PAGE_READ_TOOL,
      { site: site.slug, url },
      loginContext(services, conn),
    );
  } catch (error) {
    browserFailure(error);
  }
  return { ok: true };
}

/** Removes an identity a failed set-up made. Best effort: a leftover is logged for us to remove. */
async function forgetIdentity(codes: CodesClient, tenantId: string, identityId: string) {
  try {
    await codes.deleteIdentity({ tenantId, identityId });
  } catch (error) {
    console.warn("browser login setup: could not remove the code identity of a failed set-up", {
      tenantId,
      identityId,
      code: error instanceof CodesServiceError ? error.code : null,
    });
  }
}

export function browserRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsBrowserSites, async ({ tx }) => {
    const entries = await catalogue(tx);
    const sites = [];
    for (const e of entries) {
      // A version that no longer parses is shown by its raw fields elsewhere; skip it here.
      if (e.current.parsed) sites.push(await siteView(tx, e));
    }
    return { sites };
  });

  mount(app, routes.opsCreateBrowserSite, async ({ tx, body, session }) => {
    const [taken] = await tx.select().from(browserSite).where(eq(browserSite.slug, body.slug));
    if (taken) throw new HttpError(409, "conflict", `a site called ${body.slug} already exists`);
    const id = uuidv7();
    await tx.insert(browserSite).values({
      id,
      slug: body.slug,
      name: body.name,
      tier: body.tier,
      notes: body.notes,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await tx.insert(browserSiteVersion).values({
      siteId: id,
      version: 1,
      profile: body.profile as BrowserSiteProfile,
      changeNote: "First version",
      authorId: session.user.id,
    });
    return { site: await viewOf(tx, body.slug) };
  });

  mount(app, routes.opsNewBrowserSiteVersion, async ({ tx, params, body, session }) => {
    const site = await siteRow(tx, params.slug);
    const [last] = await tx
      .select()
      .from(browserSiteVersion)
      .where(eq(browserSiteVersion.siteId, site.id))
      .orderBy(desc(browserSiteVersion.version))
      .limit(1);
    if (last && canonicalJson(last.profile) === canonicalJson(body.profile)) {
      throw new HttpError(409, "no_op", "nothing changed from the current version");
    }
    // Versions are only ever added (immutable, invariant 3); connections keep theirs.
    await tx.insert(browserSiteVersion).values({
      siteId: site.id,
      version: (last?.version ?? 0) + 1,
      profile: body.profile as BrowserSiteProfile,
      changeNote: body.changeNote ?? null,
      authorId: session.user.id,
    });
    await tx
      .update(browserSite)
      .set({ updatedBy: session.user.id })
      .where(eq(browserSite.id, site.id));
    return { site: await viewOf(tx, params.slug) };
  });

  mount(app, routes.opsSetBrowserSiteTier, async ({ tx, params, body, session }) => {
    const site = await siteRow(tx, params.slug);
    await tx
      .update(browserSite)
      .set({
        tier: body.tier,
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        updatedBy: session.user.id,
      })
      .where(eq(browserSite.id, site.id));
    // Each client connection on the site keeps a line in its own log (clients this operator serves).
    const affected = await tx
      .select({ id: connection.id, tenantId: connection.tenantId })
      .from(connection)
      .where(
        and(
          eq(connection.connector, BROWSER_CONNECTOR_ID),
          sql`${connection.config}->>'site' = ${site.slug}`,
        ),
      );
    for (const c of affected) {
      await tx.insert(connectionChange).values({
        tenantId: c.tenantId,
        connectionId: c.id,
        actorId: session.user.id,
        change: { kind: "browser_tier", by: "operator", before: site.tier, after: body.tier },
      });
    }
    return { site: await viewOf(tx, params.slug) };
  });

  mount(app, routes.portalSetUpBrowser, async ({ tx, tenantIds, body, session, services }) => {
    const tenantId = tenantIds[0] as string;
    await offeredTo(tx, tenantId, BROWSER_CONNECTOR_ID, services);
    const connector = services.platform.connectors.get(BROWSER_CONNECTOR_ID);
    if (!connector) throw notFound("connector");
    const [entry] = await catalogueForClient(tx, [body.site]);
    if (!entry?.current.parsed) throw notFound("site");
    if (entry.site.tier === "blocked") {
      throw new HttpError(409, "not_allowed", "agents never sign in to this site");
    }
    return createLogin(tx, services, session.user.id, tenantId, {
      slug: entry.site.slug,
      name: entry.site.name,
      versionId: entry.current.id,
      version: entry.current.version,
      factor: entry.current.parsed.login.secondFactor,
      authenticator: body.authenticator,
      personPhone: body.personPhone,
    });
  });

  // A browser between short transactions, never inside the request's (../browser/scripts.ts).
  mountLong(app, routes.portalAddBrowserSite, async (ctx) =>
    addOwnSite(
      ctx.services,
      txOnly(ctx.inTx),
      ctx.tenantIds[0] as string,
      ctx.session.user.id,
      ctx.body,
    ),
  );

  mountLong(app, routes.portalCheckBrowserLogin, async (ctx) =>
    checkLogin(ctx.services, txOnly(ctx.inTx), ctx.tenantIds[0] as string, ctx.params.connectionId),
  );

  mount(app, routes.portalSetBrowserStricter, async ({ tx, tenantIds, params, body, session }) => {
    const tenantId = tenantIds[0] as string;
    const [row] = await tx
      .select()
      .from(connection)
      .where(
        and(
          eq(connection.id, params.connectionId),
          eq(connection.tenantId, tenantId),
          eq(connection.connector, BROWSER_CONNECTOR_ID),
        ),
      );
    if (!row) throw notFound("browser login");
    const config = BrowserConnectionConfig.safeParse(row.config);
    if (!config.success) throw new HttpError(409, "invalid_state", "this login is not set up");
    const loosened = stricterLoosening(config.data.stricter, body);
    if (loosened.length > 0) {
      throw new HttpError(
        403,
        "loosening",
        "only we can loosen a website login; you can make it stricter",
      );
    }
    await tx
      .update(connection)
      .set({ config: { ...(row.config as Record<string, unknown>), stricter: body } })
      .where(and(eq(connection.id, row.id), eq(connection.tenantId, tenantId)));
    await tx.insert(connectionChange).values({
      tenantId,
      connectionId: row.id,
      actorId: session.user.id,
      change: { kind: "browser_stricter", by: "client", before: config.data.stricter, after: body },
    });
    return { connectionId: row.id };
  });
}
