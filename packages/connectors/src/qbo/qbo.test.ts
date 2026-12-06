import {
  DEFAULT_PERMISSIONS,
  dec,
  type JsonObject,
  pickLocalized,
  ToolDisplay,
} from "@countersign/core";
import { describe, expect, it } from "vitest";
import cloudEvents from "../../../../fixtures/qbo/webhook-cloudevents.json";
import notification from "../../../../fixtures/qbo/webhook-notification.json";
import type { DocumentServices, WriteContext } from "../connector";
import { CredentialCipher, generateEncryptionKey, memoryTenantKeys } from "../credentials";
import { encryptedCredentials, memoryCredentials } from "../credentials-accessor";
import { formDecode } from "../http";
import {
  captureBefore,
  executeWrite,
  moneyAsDecimals,
  parseWriteInput,
  runReadTool,
  standInOutput,
  ToolCallError,
} from "../invoke";
import { memoryLogger } from "../logger";
import { beginAuthorization, completeAuthorization } from "../oauth/flow";
import {
  AccessFailingError,
  attentionReasonOf,
  ReconnectRequiredError,
  TokenRefreshError,
} from "../oauth/tokens";
import { ConnectorRegistry } from "../registry";
import { fromUtf8, utf8 } from "../runtime";
import { FAKE_QBO_CLIENT, FAKE_QBO_REALM, fakeQbo, jsonResponse, QBO_FIXTURES } from "../testing";
import {
  BANKING_FIND_TOOL,
  BANKING_TOOLS,
  createQboConnector,
  intuitTidOf,
  JOURNAL_TOOLS,
  LEDGER_WRITE_TOOLS,
  parseQboWebhook,
  parseQboWebhookChanges,
  QBO_REGISTER_TOOL,
  QBO_TOOLS,
  QboStaleObjectError,
  QboTotalWouldChangeError,
  qboJson,
  qboSyncPage,
  qboWebhookSignature,
  RealmThrottle,
  verifyQboWebhook,
  wire,
} from "./index";

/** The runtime's timers (the Workers types leave `setTimeout` out of this package). */
const timers = globalThis as unknown as { setTimeout: (f: () => void, ms: number) => unknown };
const NOW = new Date("2026-11-05T18:00:00.000Z");
const tenant = "0190f0c8-0000-7000-8000-000000000001";
const user = "0190f0c8-0000-7000-8000-0000000000a1";
const connectionId = "0190f0c8-0000-7000-8000-0000000000c1";
const DOC = "0190f0c8-0000-7000-8000-0000000000d1";
const REDIRECT = "https://staging.mezonas.com/api/connections/qbo/callback";
const INVOICE = utf8("%PDF-1.4\n% Northwest Plywood INV-20931\n%%EOF\n");

const fastSleep = async () => {};
type Row = Record<string, unknown> & { Id: string };

function setup(over: { now?: () => Date } = {}) {
  const qbo = fakeQbo({ now: over.now ?? (() => NOW) });
  const connector = createQboConnector({
    ...FAKE_QBO_CLIENT,
    environment: "sandbox",
    webhookVerifier: "verifier-token",
    fetch: qbo.fetch,
    sleep: fastSleep,
    now: () => NOW,
  });
  return { qbo, connector };
}

const documents: DocumentServices = {
  async read(id) {
    return id === DOC
      ? {
          id,
          bytes: INVOICE,
          filename: "nwp-INV-20931.pdf",
          mimeType: "application/pdf",
          sha256: "a".repeat(64),
        }
      : null;
  },
};

/** Signs in through the fake (so its tokens are live) and gives a call context over the result. */
async function signedIn(s: ReturnType<typeof setup>) {
  const grant = await s.connector.handleCallback?.(
    { code: "fixture-code", realmId: FAKE_QBO_REALM, state: "x" },
    { tenantId: tenant, userId: user, redirectUri: REDIRECT },
  );
  if (!grant) throw new Error("no grant");
  const store = memoryCredentials(grant.credentials as JsonObject);
  const ctx = (key = "run-1:step-1:0"): WriteContext => ({
    tenantId: tenant,
    connection: {
      id: connectionId,
      tenantId: tenant,
      connector: "qbo",
      status: "connected",
      externalAccountId: FAKE_QBO_REALM,
      config: {},
      permissions: DEFAULT_PERMISSIONS,
    },
    credentials: store,
    logger: memoryLogger(),
    now: () => NOW,
    idempotencyKey: key,
    services: { documents },
  });
  return { grant, store, ctx };
}

describe("qbo connector: manifest and sign-in", () => {
  it("fills every summary from fields its tool's output has", () => {
    const { connector } = setup();
    for (const t of connector.manifest.tools) {
      if (!t.summary) continue;
      const props = Object.keys((t.output as { properties?: object }).properties ?? {});
      const refs = [...pickLocalized(t.summary).matchAll(/\{\{\s*([A-Za-z0-9_-]+)/g)].map(
        (m) => m[1],
      );
      for (const r of refs) expect(props, `${t.id} summary uses {{${r}}}`).toContain(r);
    }
  });

  it("gives a test run a stand-in for each create, in the tool's own output shape, calling nothing", () => {
    const { qbo, connector } = setup();
    // Every create whose output names a new record (an attachment's isn't read on).
    const creates = connector.manifest.tools.filter(
      (t) => t.verb === "create" && t.id !== QBO_TOOLS.attachableUpload,
    );
    expect(creates.length).toBe(15);
    for (const t of creates) {
      const handler = connector.tools[t.id];
      expect(handler?.kind === "write" && handler.testOutput, t.id).toBeTruthy();
    }
    const bill = standInOutput(connector, QBO_TOOLS.billCreate, {
      vendorId: "57",
      docNumber: "INV-20931",
      txnDate: "2026-11-05",
      expectedTotal: "640.40",
      lines: [{ amount: "640.40", accountId: "80" }],
    });
    expect(bill).toEqual({
      id: "0",
      syncToken: "0",
      docNumber: "INV-20931",
      total: "640.40",
      lineCount: 1,
      alreadyDone: false,
    });
    expect(
      standInOutput(connector, QBO_TOOLS.vendorCreate, { displayName: "Northwest Plywood" }),
    ).toMatchObject({ id: "0", displayName: "Northwest Plywood" });
    // A tool without one says nothing; a bad input is refused, as for a write.
    expect(
      standInOutput(connector, QBO_TOOLS.attachableUpload, {
        documentId: DOC,
        entity: "Bill",
        entityId: (bill as { id: string }).id,
      }),
    ).toBeUndefined();
    expect(() => standInOutput(connector, QBO_TOOLS.billCreate, { vendorId: "x" })).toThrow(
      ToolCallError,
    );
    expect(qbo.requests).toHaveLength(0);
  });

  it("declares fifteen reads and twenty-four approval-gated writes, no delete", () => {
    const { connector } = setup();
    new ConnectorRegistry([connector]);
    expect(connector.manifest.auth).toBe("oauth2");
    expect(connector.manifest.tools.map((t) => [t.id, t.sideEffect, t.verb])).toEqual([
      [QBO_TOOLS.purchaseQuery, "none", "read"],
      [QBO_TOOLS.billQuery, "none", "read"],
      [QBO_TOOLS.vendorQuery, "none", "read"],
      [QBO_TOOLS.itemQuery, "none", "read"],
      [QBO_TOOLS.attachableList, "none", "read"],
      [QBO_TOOLS.billUpdateLines, "external", "update"],
      [QBO_TOOLS.purchaseUpdateLines, "external", "update"],
      [QBO_TOOLS.billUpdateMemo, "external", "update"],
      [QBO_TOOLS.purchaseUpdateMemo, "external", "update"],
      [QBO_TOOLS.itemUpdatePurchaseCost, "external", "update"],
      [QBO_TOOLS.attachableUpload, "external", "create"],
      // v0.12: accounts receivable and create bill.
      [QBO_TOOLS.invoiceQuery, "none", "read"],
      [QBO_TOOLS.customerQuery, "none", "read"],
      [QBO_TOOLS.paymentQuery, "none", "read"],
      [QBO_TOOLS.agingReport, "none", "read"],
      [QBO_TOOLS.invoiceAddNote, "external", "update"],
      [QBO_TOOLS.billCreate, "external", "create"],
      [QBO_TOOLS.vendorCreditCreate, "external", "create"],
      // P-2: QuickBooks ingredients.
      [QBO_TOOLS.accountQuery, "none", "read"],
      [QBO_TOOLS.classQuery, "none", "read"],
      [QBO_TOOLS.vendorCreate, "external", "create"],
      [QBO_TOOLS.purchaseOrderCreate, "external", "create"],
      [QBO_TOOLS.purchaseOrderQuery, "none", "read"],
      // B-4: bank transactions booked.
      [BANKING_TOOLS.purchaseCreate, "external", "create"],
      [BANKING_TOOLS.purchaseVerify, "none", "read"],
      [BANKING_TOOLS.depositCreate, "external", "create"],
      [BANKING_TOOLS.transferCreate, "external", "create"],
      // §1.187: a booking already written, found by its mark.
      [BANKING_FIND_TOOL, "none", "read"],
      // The ledger's set-up, each always signed.
      [LEDGER_WRITE_TOOLS.accountCreate, "external", "create"],
      [LEDGER_WRITE_TOOLS.accountUpdate, "external", "update"],
      [LEDGER_WRITE_TOOLS.classCreate, "external", "create"],
      [LEDGER_WRITE_TOOLS.classUpdate, "external", "update"],
      [LEDGER_WRITE_TOOLS.locationCreate, "external", "create"],
      [LEDGER_WRITE_TOOLS.locationUpdate, "external", "update"],
      // R-1: an account's register, for reconciliation.
      [QBO_REGISTER_TOOL, "none", "read"],
      // §1.232: the Close pack's journal entries.
      [JOURNAL_TOOLS.create, "external", "create"],
      // Owner, 2026-11-29: customers, products and services, invoices, payments.
      [QBO_TOOLS.customerCreate, "external", "create"],
      [QBO_TOOLS.itemCreate, "external", "create"],
      [QBO_TOOLS.invoiceCreate, "external", "create"],
      [QBO_TOOLS.paymentCreate, "external", "create"],
    ]);
    for (const id of Object.values(LEDGER_WRITE_TOOLS)) {
      expect(connector.manifest.tools.find((t) => t.id === id)?.approval, id).toBe("always");
    }
    // The record types the v0.12 tools name (ToolSpec.entity), for per-entity permissions.
    const entity = (id: string) => connector.manifest.tools.find((t) => t.id === id)?.entity;
    expect(entity(QBO_TOOLS.invoiceAddNote)).toBe("invoice");
    expect(entity(QBO_TOOLS.billCreate)).toBe("bill");
    expect(entity(QBO_TOOLS.agingReport)).toBe("invoice");
    // Create bill declares its amount for approver rules.
    expect(connector.manifest.tools.find((t) => t.id === QBO_TOOLS.billCreate)?.amount).toEqual({
      path: "expectedTotal",
      currencyPath: "currency",
      currency: "USD",
    });
    expect(connector.manifest.tools.every((t) => t.verb !== "delete")).toBe(true);
    // Every write says how it reads on an approval card, in all six languages, and shows no
    // guard (the SyncToken, the expected total, the line ids it replaces) to the person signing.
    const writes = connector.manifest.tools.filter((t) => t.sideEffect === "external");
    for (const t of writes) {
      const display = ToolDisplay.parse(t.display);
      const texts = [
        display.name,
        ...(display.description ? [display.description] : []),
        ...display.fields.map((f) => f.label),
      ];
      for (const text of texts) {
        expect(Object.keys(text as object).sort(), t.id).toEqual(
          ["de", "en", "es", "fr", "it", "pt-BR"].sort(),
        );
      }
      const shown = display.fields.flatMap((f) => [f.now, f.after]).filter(Boolean);
      // A new bill's (or journal entry's) expected total is its total, not a guard on a record that exists.
      const guards =
        t.id === QBO_TOOLS.billCreate ||
        t.id === QBO_TOOLS.vendorCreditCreate ||
        t.id === QBO_TOOLS.purchaseOrderCreate ||
        t.id === JOURNAL_TOOLS.create ||
        t.id === QBO_TOOLS.invoiceCreate ||
        (Object.values(BANKING_TOOLS) as string[]).includes(t.id)
          ? /syncToken|\.id\b|Ids?\b/
          : /syncToken|expectedTotal|\.id\b|Ids?\b/;
      expect(shown.join(" "), t.id).not.toMatch(guards);
    }
    expect(createQboConnector().isConfigured?.()).toBe(false);
    expect(connector.isConfigured?.()).toBe(true);
  });

  it("signs in: accounting scope only, state passed, code exchanged, tokens encrypted", async () => {
    const { qbo, connector } = setup();
    const begun = await beginAuthorization({
      connector,
      tenantId: tenant,
      userId: user,
      redirectUri: REDIRECT,
      stateSecret: "s".repeat(32),
      now: NOW,
    });
    const [base, query = ""] = begun.redirectUrl.split("?");
    const q = formDecode(query);
    expect(base).toBe("https://appcenter.intuit.com/connect/oauth2");
    expect(q).toEqual({
      client_id: FAKE_QBO_CLIENT.clientId,
      response_type: "code",
      scope: "com.intuit.quickbooks.accounting",
      redirect_uri: REDIRECT,
      state: begun.state,
    });

    const cipher = (await CredentialCipher.create({ current: generateEncryptionKey() })).forClients(
      memoryTenantKeys(),
    );
    const done = await completeAuthorization({
      connector,
      params: { code: "fixture-code", state: begun.state, realmId: FAKE_QBO_REALM },
      session: { tenantId: tenant, userId: user },
      connectionId,
      redirectUri: REDIRECT,
      stateSecret: "s".repeat(32),
      cipher,
      now: NOW,
    });
    expect(done.grant).toEqual({
      externalAccountId: FAKE_QBO_REALM,
      config: { accountName: "Harbor Millwork (sandbox)", environment: "sandbox", country: "US" },
    });
    const sealed = JSON.stringify(done.credentials);
    expect(sealed).not.toContain(QBO_FIXTURES.tokenCode.refresh_token);
    expect(sealed).not.toContain(QBO_FIXTURES.tokenCode.access_token);
    expect(
      await cipher.decrypt(done.credentials, { tenantId: tenant, connectionId }),
    ).toMatchObject({
      accessToken: QBO_FIXTURES.tokenCode.access_token,
      refreshToken: QBO_FIXTURES.tokenCode.refresh_token,
      realmId: FAKE_QBO_REALM,
      environment: "sandbox",
    });
    const exchange = qbo.requests.find((r) => r.url.includes("/oauth2/v1/tokens/bearer"));
    expect(exchange?.headers.authorization).toMatch(/^Basic /);
    expect(exchange?.body).toContain("grant_type=authorization_code");
    expect(exchange?.body).toContain(`redirect_uri=${encodeURIComponent(REDIRECT)}`);
    // The secret goes in the Basic header only, never the body.
    expect(exchange?.body).not.toContain(FAKE_QBO_CLIENT.clientSecret);
  });

  it("refuses a callback without a company or with a used code", async () => {
    const { connector } = setup();
    const req = { tenantId: tenant, userId: user, redirectUri: REDIRECT };
    await expect(connector.handleCallback?.({ code: "fixture-code" }, req)).rejects.toThrow(
      /realmId/,
    );
    await expect(
      connector.handleCallback?.({ code: "fixture-code", realmId: "abc" }, req),
    ).rejects.toThrow(/realmId/);
    await expect(
      connector.handleCallback?.({ code: "used", realmId: FAKE_QBO_REALM }, req),
    ).rejects.toThrow(/invalid_grant/);
  });

  it("refreshes on a 401, stores the new refresh token, and asks to reconnect when Intuit refuses", async () => {
    const s = setup();
    const { store, ctx } = await signedIn(s);
    s.qbo.expireAccessTokens();
    const out = await runReadTool(s.connector, QBO_TOOLS.vendorQuery, { name: "plywood" }, ctx());
    expect((out.output as { vendors: { name: string }[] }).vendors.map((v) => v.name)).toEqual([
      "Northwest Plywood Supply",
    ]);
    expect(store.current()).toMatchObject({
      accessToken: QBO_FIXTURES.tokenRefresh.access_token,
      refreshToken: QBO_FIXTURES.tokenRefresh.refresh_token,
    });
    expect(store.writes).toBe(1);
    // A second expiry: the rotated refresh token works, the first one would not.
    s.qbo.expireAccessTokens();
    await runReadTool(s.connector, QBO_TOOLS.itemQuery, {}, ctx());
    expect(store.writes).toBe(2);
    expect(s.qbo.refreshToken).toBe((store.current() as { refreshToken: string }).refreshToken);
    // Revoked at Intuit: the next refresh is refused and the client must sign in again.
    s.qbo.revoked.push(s.qbo.refreshToken as string);
    s.qbo.expireAccessTokens();
    await expect(runReadTool(s.connector, QBO_TOOLS.itemQuery, {}, ctx())).rejects.toBeInstanceOf(
      ReconnectRequiredError,
    );
  });

  it("keeps the connection when two isolates refresh at once, storing the newest token", async () => {
    const s = setup();
    const { grant, ctx } = await signedIn(s);
    const cipher = (await CredentialCipher.create({ current: generateEncryptionKey() })).forClients(
      memoryTenantKeys(),
    );
    const binding = { tenantId: tenant, connectionId };
    let stored: unknown = await cipher.encrypt(grant.credentials as JsonObject, binding);
    const isolate = () => {
      // Each isolate has its own connector (its own refresh cache) and its own cached credentials.
      const connector = createQboConnector({
        ...FAKE_QBO_CLIENT,
        environment: "sandbox",
        fetch: s.qbo.fetch,
        sleep: () => new Promise<void>((resolve) => timers.setTimeout(resolve, 0)),
        now: () => NOW,
      });
      const credentials = encryptedCredentials({
        cipher,
        binding,
        load: async () => stored,
        save: async (env) => {
          stored = env;
        },
        saveIf: async (env, expected) => {
          if (JSON.stringify(stored) !== JSON.stringify(expected)) return false;
          stored = env;
          return true;
        },
      });
      return { connector, credentials };
    };
    const a = isolate();
    const b = isolate();
    await Promise.all([a.credentials.get(), b.credentials.get()]);
    s.qbo.expireAccessTokens();
    const outs = await Promise.all(
      [a, b].map((i) =>
        runReadTool(i.connector, QBO_TOOLS.itemQuery, {}, { ...ctx(), credentials: i.credentials }),
      ),
    );
    expect(outs).toHaveLength(2);
    // Intuit refused the second refresh with the spent token; the newest one is stored.
    expect(s.qbo.requests.filter((r) => r.body?.includes("grant_type=refresh_token"))).toHaveLength(
      2,
    );
    expect(await cipher.decrypt(stored, binding)).toMatchObject({
      refreshToken: s.qbo.refreshToken,
    });
  });

  it("leaves the connection alone when Intuit refuses our app's keys, not the client's grant", async () => {
    const s = setup();
    const { store, ctx } = await signedIn(s);
    const before = store.current();
    // A rotated or wrong client secret: Intuit answers 401 invalid_client.
    const wrongKeys = createQboConnector({
      clientId: FAKE_QBO_CLIENT.clientId,
      clientSecret: "not-the-secret",
      environment: "sandbox",
      fetch: s.qbo.fetch,
      sleep: fastSleep,
      now: () => NOW,
    });
    s.qbo.expireAccessTokens();
    const error = await runReadTool(wrongKeys, QBO_TOOLS.itemQuery, {}, ctx()).catch((e) => e);
    expect(error).toBeInstanceOf(TokenRefreshError);
    expect(error).not.toBeInstanceOf(ReconnectRequiredError);
    // The tokens are as they were; when the failures started is kept beside them.
    expect(store.current()).toEqual({
      ...before,
      accessFailingSince: NOW.toISOString(),
      accessFailingLast: NOW.toISOString(),
      accessFailingCode: "invalid_client",
    });
    // With the right keys again, the same grant still works, and the record of failing is gone.
    await runReadTool(s.connector, QBO_TOOLS.itemQuery, {}, ctx());
    expect(store.current()).not.toHaveProperty("accessFailingSince");
  });

  it("raises the connection for a person once renewing access has failed for a day", async () => {
    let clock = NOW;
    const s = setup({ now: () => clock });
    const { ctx } = await signedIn(s);
    const wrongKeys = createQboConnector({
      clientId: FAKE_QBO_CLIENT.clientId,
      clientSecret: "not-the-secret",
      environment: "sandbox",
      fetch: s.qbo.fetch,
      sleep: fastSleep,
      now: () => clock,
    });
    s.qbo.expireAccessTokens();
    const at = (when: Date) => ({ ...ctx(), now: () => when });
    // Failing every few hours for 20 hours: still retryable, the connection is left as it is.
    for (const h of [0, 5, 10, 15, 20]) {
      clock = new Date(NOW.getTime() + h * 3600_000);
      await expect(
        runReadTool(wrongKeys, QBO_TOOLS.itemQuery, {}, at(clock)),
      ).rejects.toBeInstanceOf(TokenRefreshError);
    }
    // A day without a break: a person is asked to look, with its own reason.
    clock = new Date(NOW.getTime() + 24 * 3600_000);
    const raised = await runReadTool(wrongKeys, QBO_TOOLS.itemQuery, {}, at(clock)).catch((e) => e);
    expect(raised).toBeInstanceOf(AccessFailingError);
    expect(raised).toBeInstanceOf(ReconnectRequiredError);
    expect(attentionReasonOf(raised)).toBe("refresh_failing");
    expect(raised.message).not.toMatch(/invalid_client/);
  });

  it("raises a QuickBooks 401 that lasts a day past successful refreshes", async () => {
    let clock = NOW;
    const s = setup({ now: () => clock });
    const { ctx } = await signedIn(s);
    const refusing = createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "sandbox",
      fetch: async (url, init) =>
        url.includes("/v3/company/")
          ? jsonResponse(401, {
              fault: { error: [{ code: "3200", message: "AuthenticationFailed" }] },
            })
          : s.qbo.fetch(url, init),
      sleep: fastSleep,
      now: () => clock,
    });
    const at = () => ({ ...ctx(), now: () => clock });
    for (const h of [0, 6, 12, 18]) {
      clock = new Date(NOW.getTime() + h * 3600_000);
      await expect(runReadTool(refusing, QBO_TOOLS.itemQuery, {}, at())).rejects.toMatchObject({
        status: 401,
        retryable: true,
      });
    }
    clock = new Date(NOW.getTime() + 24 * 3600_000);
    const raised = await runReadTool(refusing, QBO_TOOLS.itemQuery, {}, at()).catch((e) => e);
    expect(attentionReasonOf(raised)).toBe("refresh_failing");
  });

  it("treats a provider incident at the token endpoint as retryable", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    s.qbo.expireAccessTokens();
    for (const [status, body] of [
      [503, { error: "temporarily_unavailable" }],
      [500, { error: "server_error" }],
    ] as const) {
      const down = createQboConnector({
        ...FAKE_QBO_CLIENT,
        environment: "sandbox",
        fetch: async (url, init) =>
          url.includes("tokens/bearer") ? jsonResponse(status, body) : s.qbo.fetch(url, init),
        sleep: fastSleep,
        now: () => NOW,
      });
      const error = await runReadTool(down, QBO_TOOLS.itemQuery, {}, ctx()).catch((e) => e);
      expect(error).toBeInstanceOf(TokenRefreshError);
    }
  });

  it("keeps the connection when QuickBooks refuses a token it has just refreshed", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const refusing = createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "sandbox",
      fetch: async (url, init) =>
        url.includes("/v3/company/")
          ? jsonResponse(401, {
              fault: { error: [{ code: "3200", message: "AuthenticationFailed" }] },
            })
          : s.qbo.fetch(url, init),
      sleep: fastSleep,
      now: () => NOW,
    });
    const error = await runReadTool(refusing, QBO_TOOLS.itemQuery, {}, ctx()).catch((e) => e);
    expect(error).not.toBeInstanceOf(ReconnectRequiredError);
    expect(error).toMatchObject({ status: 401, retryable: true });
  });

  it("refreshes before expiry without waiting for a 401", async () => {
    const s = setup();
    const { store, ctx } = await signedIn(s);
    await store.set({ ...(store.current() as JsonObject), expiresAt: "2026-11-05T18:01:00.000Z" });
    await runReadTool(s.connector, QBO_TOOLS.vendorQuery, {}, ctx());
    expect(s.qbo.requests.filter((r) => r.url.includes("tokens/bearer"))).toHaveLength(2);
    // The sign-in read the company with the first token; the query used the refreshed one.
    expect(s.qbo.apiCalls().at(-1)?.headers.authorization).toBe(
      `Bearer ${QBO_FIXTURES.tokenRefresh.access_token}`,
    );
  });

  it("refuses a connection made in the other environment, or for another company", async () => {
    const s = setup();
    const { store, ctx } = await signedIn(s);
    const prod = createQboConnector({
      ...FAKE_QBO_CLIENT,
      environment: "production",
      fetch: s.qbo.fetch,
    });
    await expect(runReadTool(prod, QBO_TOOLS.vendorQuery, {}, ctx())).rejects.toThrow(/sandbox/);
    const other = ctx();
    other.connection = { ...other.connection, externalAccountId: "123" };
    await expect(runReadTool(s.connector, QBO_TOOLS.vendorQuery, {}, other)).rejects.toThrow(
      /not this connection/,
    );
    expect(store.current()).not.toBeNull();
  });

  it("revokes the refresh token with the app's Basic auth", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    await s.connector.revoke?.(ctx());
    const call = s.qbo.requests.find((r) => r.url.includes("/oauth2/tokens/revoke"));
    expect(call?.headers.authorization).toMatch(/^Basic /);
    expect(JSON.parse(call?.body ?? "{}")).toEqual({
      token: QBO_FIXTURES.tokenCode.refresh_token,
    });
    expect(s.qbo.refreshToken).toBeNull();
  });
});

describe("qbo connector: read tools", () => {
  it("finds bills from the last N days, from today's date, when no from date is given", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    await runReadTool(s.connector, QBO_TOOLS.billQuery, { lastDays: 30 }, ctx());
    await runReadTool(s.connector, QBO_TOOLS.purchaseQuery, { lastDays: 30 }, ctx());
    await runReadTool(
      s.connector,
      QBO_TOOLS.billQuery,
      { lastDays: 30, from: "2026-01-01" },
      ctx(),
    );
    const queries = s.qbo
      .apiCalls("GET", "query")
      .map((r) => decodeURIComponent(r.url.replace(/\+/g, " ")));
    // NOW is 2026-11-05: 30 days before is 2026-10-06.
    expect(queries.filter((u) => u.includes("from Bill"))[0]).toContain("TxnDate >= '2026-10-06'");
    expect(queries.find((u) => u.includes("from Purchase"))).toContain("TxnDate >= '2026-10-06'");
    // A from date, when given, wins.
    expect(queries.filter((u) => u.includes("from Bill"))[1]).toContain("TxnDate >= '2026-01-01'");
  });

  it("queries bills with lines and money as decimal strings, and pages with `more`", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const out = (await runReadTool(s.connector, QBO_TOOLS.billQuery, { vendorId: "57" }, ctx()))
      .output as { bills: { id: string; total: string; lines: unknown[] }[]; more: boolean };
    expect(out.more).toBe(false);
    expect(out.bills).toHaveLength(1);
    expect(out.bills[0]).toMatchObject({
      entity: "Bill",
      id: "146",
      syncToken: "2",
      total: "961.2500",
      vendor: { id: "57", name: "Cascade Hardwoods" },
      lines: [
        {
          id: "1",
          detailType: "item",
          item: { id: "22", name: "White oak 4/4 FAS" },
          qty: "95.0000",
          unitPrice: "8.7500",
          amount: "831.2500",
        },
        { id: "2", detailType: "account", account: { id: "81", name: "Freight In" } },
      ],
    });
    const page = (await runReadTool(s.connector, QBO_TOOLS.purchaseQuery, { limit: 2 }, ctx()))
      .output as { purchases: unknown[]; more: boolean };
    expect(page.purchases).toHaveLength(2);
    expect(page.more).toBe(true);
    const query = decodeURIComponent(s.qbo.apiCalls("GET", "query").at(-1)?.url ?? "");
    expect(query).toContain("maxresults 3");
    expect(query).toContain("minorversion=75");
  });

  // Staging, 2026-11-27: QuickBooks refuses `EntityRef` in a Purchase query ("property
  // 'EntityRef' is not queryable"), so a payee's purchases are filtered after the query.
  it("finds one payee's purchases without asking QuickBooks to filter by payee", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const out = (await runReadTool(s.connector, QBO_TOOLS.purchaseQuery, { vendorId: "58" }, ctx()))
      .output as { purchases: { id: string; vendor: { id: string } }[]; more: boolean };
    expect(out.purchases.map((p) => p.id).sort()).toEqual(["201", "203"]);
    expect(out.purchases.every((p) => p.vendor.id === "58")).toBe(true);
    expect(out.more).toBe(false);
    const queries = s.qbo
      .apiCalls("GET", "query")
      .map((r) => decodeURIComponent(r.url.replace(/\+/g, " ")))
      .filter((u) => u.includes("from Purchase"));
    expect(queries.some((u) => u.includes("EntityRef"))).toBe(false);
    // Paged over the payee's own purchases.
    const first = (
      await runReadTool(s.connector, QBO_TOOLS.purchaseQuery, { vendorId: "58", limit: 1 }, ctx())
    ).output as { purchases: { id: string }[]; more: boolean };
    expect(first.purchases).toHaveLength(1);
    expect(first.more).toBe(true);
    const second = (
      await runReadTool(
        s.connector,
        QBO_TOOLS.purchaseQuery,
        { vendorId: "58", limit: 1, start: 2 },
        ctx(),
      )
    ).output as { purchases: { id: string }[]; more: boolean };
    expect(second.purchases).toHaveLength(1);
    expect(second.purchases[0]?.id).not.toBe(first.purchases[0]?.id);
    expect(second.more).toBe(false);
  });

  it("finds items and attachments, and escapes quotes in what an agent types", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const items = (await runReadTool(s.connector, QBO_TOOLS.itemQuery, { name: "birch" }, ctx()))
      .output as { items: { name: string; purchaseCost: string }[] };
    expect(items.items).toEqual([
      expect.objectContaining({ name: "Baltic birch 3/4in 5x5", purchaseCost: "64.0000" }),
    ]);
    await runReadTool(s.connector, QBO_TOOLS.vendorQuery, { name: "O'Brien' or 1=1" }, ctx());
    expect(decodeURIComponent(s.qbo.apiCalls("GET", "query").at(-1)?.url ?? "")).toContain(
      "DisplayName like '%O\\'Brien\\' or 1=1%'",
    );
    const att = (
      await runReadTool(
        s.connector,
        QBO_TOOLS.attachableList,
        { entity: "Bill", entityId: "146" },
        ctx(),
      )
    ).output as { attachments: { fileName: string }[] };
    expect(att.attachments.map((a) => a.fileName)).toEqual(["cascade-77812.pdf"]);
    await expect(
      runReadTool(s.connector, QBO_TOOLS.billQuery, { vendorId: "56' or '1'='1" }, ctx()),
    ).rejects.toBeInstanceOf(ToolCallError);
  });

  it("waits and retries when QuickBooks throttles", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    s.qbo.throttleNext(2);
    const out = (await runReadTool(s.connector, QBO_TOOLS.vendorQuery, {}, ctx())).output as {
      vendors: unknown[];
    };
    expect(out.vendors).toHaveLength(3);
    s.qbo.throttleNext(10);
    await expect(runReadTool(s.connector, QBO_TOOLS.vendorQuery, {}, ctx())).rejects.toMatchObject({
      status: 429,
      retryable: true,
    });
  });

  it("never puts a token in a tool's output", async () => {
    const s = setup();
    const { ctx, store } = await signedIn(s);
    const outputs = await Promise.all(
      [
        QBO_TOOLS.billQuery,
        QBO_TOOLS.purchaseQuery,
        QBO_TOOLS.vendorQuery,
        QBO_TOOLS.itemQuery,
      ].map((t) => runReadTool(s.connector, t, {}, ctx())),
    );
    const text = JSON.stringify(outputs);
    const c = store.current() as { accessToken: string; refreshToken: string };
    expect(text).not.toContain(c.accessToken);
    expect(text).not.toContain(c.refreshToken);
  });
});

describe("qbo connector: throttle", () => {
  it("holds a realm to its per-minute limit and its concurrency", async () => {
    let t = 0;
    const waits: number[] = [];
    const th = new RealmThrottle({
      concurrency: 2,
      perMinute: 3,
      now: () => t,
      sleep: async (ms) => {
        waits.push(ms);
        t += ms;
      },
    });
    let active = 0;
    let peak = 0;
    const job = () =>
      th.run(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await Promise.resolve();
        active -= 1;
      });
    await Promise.all([job(), job(), job(), job()]);
    expect(peak).toBeLessThanOrEqual(2);
    expect(waits).toEqual([60_000]);
  });
});

describe("qbo connector: itemizing lines", () => {
  const itemize = {
    id: "145",
    syncToken: "0",
    expectedTotal: "1352.75",
    replaceLineIds: ["1"],
    lines: [
      {
        itemId: "21",
        description: "Baltic birch 18mm 5x5 B/BB",
        qty: "18",
        unitPrice: "64.00",
        amount: "1152.00",
      },
      { itemId: "23", qty: "50", unitPrice: "3.2", amount: "160.00" },
      { accountId: "81", description: "Fuel surcharge", amount: "40.75" },
    ],
  };

  it("captures the before state, writes once with a request id, and keeps the total", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const proposed = await captureBefore(s.connector, QBO_TOOLS.billUpdateLines, itemize, ctx());
    expect(proposed.before).toMatchObject({
      id: "145",
      syncToken: "0",
      total: "1352.7500",
      lines: [{ id: "1", detailType: "account", amount: "1352.7500" }],
      // The names of the items and accounts the new lines use, for the approval card: those the
      // record names, the rest read from QuickBooks (the fake company has no accounts to read).
      names: {
        items: { "21": "Baltic birch 3/4in 5x5" },
        accounts: { "80": "Job Materials" },
      },
    });
    const written = await executeWrite(s.connector, QBO_TOOLS.billUpdateLines, itemize, ctx());
    expect(written.output).toEqual({
      entity: "Bill",
      id: "145",
      syncToken: "1",
      total: "1352.7500",
      lineCount: 3,
      alreadyDone: false,
    });
    expect(written.summary).toBe("Itemized the bill into 3 lines; total unchanged at 1352.75");
    expect(written.before).toMatchObject({ syncToken: "0", lines: [{ id: "1" }] });
    const posts = s.qbo.apiCalls("POST", "bill");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url).toMatch(/requestid=[0-9a-f]{36}/);
    const body = JSON.parse(posts[0]?.body ?? "{}");
    expect(body).toMatchObject({ Id: "145", SyncToken: "0", sparse: true });
    // Amounts go out as JSON numbers written from their decimal text.
    expect(posts[0]?.body).toContain('"Amount":1152');
    expect(posts[0]?.body).toContain('"UnitPrice":3.2');
    // New lines keep the job and billable status of the line they replace.
    expect(body.Line[0].ItemBasedExpenseLineDetail).toMatchObject({
      ItemRef: { value: "21" },
      CustomerRef: { value: "7", name: "Henderson kitchen" },
      BillableStatus: "Billable",
    });
    const after = s.qbo.get("Bill", "145");
    expect(after?.TotalAmt).toBe(1352.75);
    expect(after?.Line).toHaveLength(3);

    // The same action again (a retried step): recognised, nothing written.
    const again = await executeWrite(s.connector, QBO_TOOLS.billUpdateLines, itemize, ctx());
    expect(again.output).toMatchObject({ alreadyDone: true, syncToken: "1" });
    expect(s.qbo.apiCalls("POST", "bill")).toHaveLength(1);
  });

  it("refuses when the total would change, before writing anything", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const short = { ...itemize, lines: itemize.lines.slice(0, 2) };
    // Refused when proposed (no one is asked to approve it) and again when run.
    await expect(
      captureBefore(s.connector, QBO_TOOLS.billUpdateLines, short, ctx()),
    ).rejects.toBeInstanceOf(QboTotalWouldChangeError);
    await expect(
      executeWrite(s.connector, QBO_TOOLS.billUpdateLines, short, ctx()),
    ).rejects.toBeInstanceOf(QboTotalWouldChangeError);
    await expect(
      executeWrite(
        s.connector,
        QBO_TOOLS.billUpdateLines,
        { ...itemize, expectedTotal: "1400.00" },
        ctx(),
      ),
    ).rejects.toThrow(/total is 1352.7500, not the 1400.00 expected/);
    const taxed = s.qbo.get("Bill", "145");
    s.qbo.put("Bill", { ...(taxed as Row), SyncToken: "0", TxnTaxDetail: { TotalTax: 12.5 } });
    await expect(
      executeWrite(s.connector, QBO_TOOLS.billUpdateLines, itemize, ctx()),
    ).rejects.toThrow(/has tax/);
    expect(s.qbo.apiCalls("POST")).toHaveLength(0);
  });

  it("says which line was refused and why", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const bad = {
      ...itemize,
      lines: [...itemize.lines, { accountId: "81", description: "Return", amount: "-40.75" }],
    };
    await expect(executeWrite(s.connector, QBO_TOOLS.billUpdateLines, bad, ctx())).rejects.toThrow(
      `${QBO_TOOLS.billUpdateLines}: invalid input: lines.3: a line's amount can't be negative`,
    );
    expect(s.qbo.apiCalls("POST")).toHaveLength(0);
  });

  it("refuses lines whose amount isn't qty × unit price, and unknown lines", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const bad = {
      ...itemize,
      lines: [{ itemId: "21", qty: "18", unitPrice: "64.00", amount: "1352.75" }],
    };
    await expect(
      executeWrite(s.connector, QBO_TOOLS.billUpdateLines, bad, ctx()),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await expect(
      executeWrite(
        s.connector,
        QBO_TOOLS.billUpdateLines,
        { ...itemize, replaceLineIds: ["9"] },
        ctx(),
      ),
    ).rejects.toThrow(/no line 9/);
  });

  it("fails cleanly on a stale SyncToken and leaves QuickBooks as it was", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const bill = s.qbo.get("Bill", "145");
    // Someone edits the bill in QuickBooks after the agent read it.
    s.qbo.put("Bill", { ...(bill as Row), SyncToken: "1", PrivateNote: "edited by Ana" });
    await expect(
      executeWrite(s.connector, QBO_TOOLS.billUpdateLines, itemize, ctx()),
    ).rejects.toBeInstanceOf(QboStaleObjectError);
    expect(s.qbo.apiCalls("POST")).toHaveLength(0);
    expect(s.qbo.get("Bill", "145")?.Line).toHaveLength(1);
  });

  it("maps QuickBooks' own stale-object refusal (5010) the same way", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const bill = s.qbo.get("Bill", "145") as Row;
    // Raced: changed between our read and our write (the fake bumps the token under us).
    const original = s.qbo.fetch;
    let readOnce = false;
    const racing = createQboConnector({
      ...FAKE_QBO_CLIENT,
      fetch: async (url, init) => {
        const res = await original(url, init);
        if (!readOnce && url.includes("/bill/145")) {
          readOnce = true;
          s.qbo.put("Bill", { ...(bill as Row), SyncToken: "5" });
        }
        return res;
      },
      sleep: fastSleep,
    });
    const handler = racing.tools[QBO_TOOLS.billUpdateLines];
    if (handler?.kind !== "write") throw new Error("not a write");
    const refused = handler.run(itemize, ctx(), null);
    // Intuit's request id travels with the error (what Intuit support asks for).
    await expect(refused).rejects.toMatchObject({
      code: "5010",
      intuitTid: expect.stringMatching(/^1-fake-\d+$/),
    });
    await expect(refused).rejects.toThrow(/\(intuit_tid 1-fake-\d+\)$/);
  });

  it("keeps only a well-formed intuit_tid", () => {
    const res = (tid: string | null) => ({ headers: { get: () => tid } });
    expect(intuitTidOf(res("1-6923f4a5-7f2b6e1c3a9d"))).toBe("1-6923f4a5-7f2b6e1c3a9d");
    expect(intuitTidOf(res(null))).toBeNull();
    expect(intuitTidOf(res("x".repeat(101)))).toBeNull();
    expect(intuitTidOf(res("1-abc\nInjected: header"))).toBeNull();
  });

  it("itemizes a purchase, carrying its payment fields", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    await executeWrite(
      s.connector,
      QBO_TOOLS.purchaseUpdateLines,
      {
        id: "201",
        syncToken: "0",
        expectedTotal: "214.60",
        replaceLineIds: ["1"],
        lines: [
          { itemId: "23", qty: "67", unitPrice: "3.20", amount: "214.40" },
          { accountId: "81", amount: "0.20" },
        ],
      },
      ctx(),
    );
    const body = JSON.parse(s.qbo.apiCalls("POST", "purchase")[0]?.body ?? "{}");
    expect(body).toMatchObject({ PaymentType: "CreditCard", AccountRef: { value: "35" } });
    expect(s.qbo.get("Purchase", "201")?.TotalAmt).toBe(214.6);
  });
});

describe("qbo connector: memo, purchase cost, attachments", () => {
  it("updates a memo once, with its before state", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const input = { id: "146", syncToken: "2", memo: "Itemized from invoice 77812" };
    const out = await executeWrite(s.connector, QBO_TOOLS.billUpdateMemo, input, ctx());
    expect(out.before).toMatchObject({ memo: null, syncToken: "2", total: "961.2500" });
    expect(out.output).toMatchObject({ memo: input.memo, syncToken: "3", alreadyDone: false });
    const again = await executeWrite(s.connector, QBO_TOOLS.billUpdateMemo, input, ctx());
    expect(again.output).toMatchObject({ alreadyDone: true });
    expect(s.qbo.apiCalls("POST", "bill")).toHaveLength(1);
    expect(JSON.parse(s.qbo.apiCalls("POST", "bill")[0]?.body ?? "{}")).toEqual({
      Id: "146",
      SyncToken: "2",
      sparse: true,
      PrivateNote: input.memo,
    });
  });

  it("updates an item's purchase cost as a decimal", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const out = await executeWrite(
      s.connector,
      QBO_TOOLS.itemUpdatePurchaseCost,
      { id: "21", syncToken: "3", purchaseCost: "66.40" },
      ctx(),
    );
    expect(out.before).toEqual({
      id: "21",
      syncToken: "3",
      name: "Baltic birch 3/4in 5x5",
      purchaseCost: "64.0000",
    });
    expect(out.output).toMatchObject({ purchaseCost: "66.4000", syncToken: "4" });
    expect(s.qbo.apiCalls("POST", "item")[0]?.body).toContain('"PurchaseCost":66.4');
    await expect(
      executeWrite(
        s.connector,
        QBO_TOOLS.itemUpdatePurchaseCost,
        { id: "21", syncToken: "3", purchaseCost: "70.00" },
        ctx(),
      ),
    ).rejects.toBeInstanceOf(QboStaleObjectError);
  });

  it("attaches a stored document once, and only one of this client's", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const input = { documentId: DOC, entity: "Bill", entityId: "145" };
    const out = await executeWrite(s.connector, QBO_TOOLS.attachableUpload, input, ctx());
    // The bill's number and vendor and the file being attached name the change on its card.
    expect(out.before).toEqual({
      entity: "Bill",
      entityId: "145",
      docNumber: "INV-20931",
      vendor: { id: "56", name: "Northwest Plywood Supply" },
      attachments: [],
      adding: {
        fileName: "nwp-INV-20931.pdf",
        size: INVOICE.length,
        contentType: "application/pdf",
      },
    });
    expect(out.output).toMatchObject({
      fileName: "nwp-INV-20931.pdf",
      entity: "Bill",
      entityId: "145",
      alreadyDone: false,
    });
    const id = (out.output as { attachableId: string }).attachableId;
    expect(s.qbo.fileOf(id)).toEqual(INVOICE);
    const upload = s.qbo.apiCalls("POST", "upload")[0];
    expect(upload?.headers["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
    expect(upload?.url).toMatch(/requestid=/);
    const again = await executeWrite(s.connector, QBO_TOOLS.attachableUpload, input, ctx("other"));
    expect(again.output).toMatchObject({ attachableId: id, alreadyDone: true });
    expect(s.qbo.apiCalls("POST", "upload")).toHaveLength(1);
    await expect(
      executeWrite(
        s.connector,
        QBO_TOOLS.attachableUpload,
        { ...input, documentId: "0190f0c8-0000-7000-8000-0000000000d2" },
        ctx(),
      ),
    ).rejects.toThrow(/not this client's/);
  });

  it("writes amounts as JSON numbers from their text", () => {
    expect(qboJson({ Amount: wire("1152.0000"), Qty: wire("0.3333"), Name: "x" })).toBe(
      '{"Amount":1152,"Qty":0.3333,"Name":"x"}',
    );
    expect(dec("0.1").plus(dec("0.2")).toString()).toBe("0.3");
  });
});

describe("qbo sync", () => {
  it("reads every entity page by page, then CDC: new, changed and deleted records, attachments too", async () => {
    let now = NOW;
    const s = setup({ now: () => now });
    const { ctx } = await signedIn(s);
    const client = await s.connector.client(ctx());
    let cursor: Parameters<typeof qboSyncPage>[1] = null;
    const seen: string[] = [];
    let pages = 0;
    for (;;) {
      const page = await qboSyncPage(client, cursor, { now, pageSize: 2 });
      pages += 1;
      // History, not news: attachments too, read after CDC on their own (audit 2.3).
      if (page.records.length > 0) expect(page.initial).toBe(true);
      seen.push(...page.records.map((r) => `${r.entityType}:${r.externalId}:${r.externalVersion}`));
      cursor = page.next;
      if (page.done) break;
    }
    expect(pages).toBeGreaterThan(6);
    expect(cursor?.phase).toBe("cdc");
    expect(seen.at(-1)).toBe("Attachable:5000000000000401:0");
    expect(seen).toEqual(
      expect.arrayContaining([
        "Vendor:56:0",
        "Item:21:3",
        "Purchase:201:0",
        "Bill:146:2",
        "VendorCredit:301:0",
        "Attachable:5000000000000401:0",
        // v0.12: customers whole, invoices and payments for 365 days.
        "Customer:8:2",
        "Invoice:130:1",
        "Invoice:134:3",
        "Payment:501:0",
      ]),
    );
    expect(seen).not.toContain("Invoice:120:1");
    expect(new Set(seen).size).toBe(seen.length);
    const queries = s.qbo
      .apiCalls("GET", "query")
      .map((r) => decodeURIComponent(r.url.replace(/\+/g, " ")));
    const initialQuery = queries.find((u) => u.includes("from Bill")) ?? "";
    expect(initialQuery).toContain("TxnDate >= '2026-08-07'");
    expect(queries.find((u) => u.includes("from Invoice"))).toContain("TxnDate >= '2025-11-05'");
    expect(queries.find((u) => u.includes("from Payment"))).toContain("TxnDate >= '2025-11-05'");
    expect(queries.find((u) => u.includes("from Customer"))).not.toContain("where");

    // Later: a bill comes in with its invoice attached, a purchase is deleted, a bill changes.
    now = new Date("2026-11-05T18:15:00.000Z");
    s.qbo.put("Bill", {
      Id: "147",
      SyncToken: "0",
      TxnDate: "2026-11-04",
      VendorRef: { value: "56", name: "Northwest Plywood Supply" },
      Line: [
        {
          Id: "1",
          Amount: 704,
          DetailType: "AccountBasedExpenseLineDetail",
          AccountBasedExpenseLineDetail: { AccountRef: { value: "80" } },
        },
      ],
      TotalAmt: 704,
    });
    s.qbo.remove("Purchase", "202");
    const page = await qboSyncPage(client, cursor, { now });
    expect(page.done).toBe(true);
    expect(page.initial).toBe(false);
    expect(
      page.records.map((r) => [
        r.entityType,
        r.externalId,
        r.externalVersion,
        r.isDeleted ?? false,
      ]),
    ).toEqual([
      ["Purchase", "202", "deleted", true],
      ["Bill", "147", "0", false],
    ]);
    const cdcCall = s.qbo.apiCalls("GET", "cdc").at(-1)?.url ?? "";
    expect(decodeURIComponent(cdcCall)).toContain(
      "entities=Account,Class,Department,Vendor,Item,Customer,Purchase,Bill,VendorCredit,Invoice,Payment,Attachable",
    );
    expect(page.next).toEqual({
      v: 1,
      phase: "cdc",
      ar: true,
      ledger: true,
      changedSince: "2026-11-05T18:14:00.000Z",
      // The attachments' place: after the last one read.
      attachments: {
        since: "2026-10-31T15:02:40Z",
        skip: 0,
        historyUntil: "2026-11-05T17:59:00.000Z",
      },
    });
  });

  it("starts over when CDC would look back more than 30 days", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const client = await s.connector.client(ctx());
    const page = await qboSyncPage(
      client,
      { v: 1, phase: "cdc", changedSince: "2026-09-01T00:00:00.000Z" },
      { now: NOW },
    );
    expect(page.initial).toBe(true);
    expect(s.qbo.apiCalls("GET", "cdc")).toHaveLength(0);
  });

  it("downloads an attachment through its short-lived link", async () => {
    const s = setup();
    const { ctx } = await signedIn(s);
    const refs = await s.connector.fetchAttachments?.(ctx(), "Bill", "146");
    expect(refs).toEqual([
      {
        externalId: "5000000000000401",
        filename: "cascade-77812.pdf",
        mime: "application/pdf",
        size: 1180,
      },
    ]);
    const file = await s.connector.downloadAttachment?.(ctx(), refs?.[0] as never);
    expect(fromUtf8(file?.bytes ?? new Uint8Array())).toContain("Cascade Hardwoods invoice 77812");
    // The presigned link gets no bearer token.
    const fileCall = s.qbo.requests.find((r) =>
      r.url.startsWith("https://qbo-files.fake.example/"),
    );
    expect(fileCall?.headers.authorization).toBeUndefined();
  });
});

describe("qbo webhooks", () => {
  const body = utf8(JSON.stringify(notification));

  it("accepts Intuit's signature and refuses a wrong or missing one", async () => {
    const sig = await qboWebhookSignature("verifier-token", body);
    expect(sig).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(await verifyQboWebhook("verifier-token", sig, body)).toBe(true);
    expect(
      await verifyQboWebhook("verifier-token", sig, utf8(`${JSON.stringify(notification)} `)),
    ).toBe(false);
    expect(await verifyQboWebhook("other-token", sig, body)).toBe(false);
    expect(await verifyQboWebhook("verifier-token", null, body)).toBe(false);
    expect(await verifyQboWebhook(undefined, sig, body)).toBe(false);
    const { connector } = setup();
    expect(await connector.verifyWebhook?.({ "intuit-signature": sig }, body)).toBe(true);
    expect(await connector.verifyWebhook?.({ "intuit-signature": `${sig}x` }, body)).toBe(false);
  });

  it("reads which companies changed, in both payload shapes", () => {
    expect(parseQboWebhook(notification)).toEqual([
      { realmId: "9130357766900456", entities: ["Bill", "Purchase"] },
    ]);
    expect(parseQboWebhook(cloudEvents)).toEqual([
      { realmId: "9130357766900456", entities: ["Bill"] },
    ]);
    expect(parseQboWebhook({ hello: "world" })).toBeNull();
    expect(
      parseQboWebhook({ eventNotifications: [{ realmId: "../etc", dataChangeEvent: {} }] }),
    ).toEqual([]);
  });

  it("names multi-word entities as Intuit does in the CloudEvents shape", () => {
    const realm = "9130357766900456";
    const events = ["vendorcredit", "billpayment", "journalentry", "purchaseorder", "BILL"].map(
      (name, i) => ({
        specversion: "1.0",
        id: `e-${i}`,
        source: "intuit.com",
        type: `qbo.${name}.updated.v1`,
        time: "2026-11-05T17:41:12.000Z",
        intuitentityid: String(100 + i),
        intuitaccountid: realm,
      }),
    );
    expect(parseQboWebhook(events)).toEqual([
      {
        realmId: realm,
        entities: ["Bill", "BillPayment", "JournalEntry", "PurchaseOrder", "VendorCredit"],
      },
    ]);
    expect(parseQboWebhookChanges(events)?.map((c) => c.entity)).toEqual([
      "VendorCredit",
      "BillPayment",
      "JournalEntry",
      "PurchaseOrder",
      "Bill",
    ]);
  });

  it("reads each record change, in both payload shapes, leaving out what isn't Intuit's shape", () => {
    expect(parseQboWebhookChanges(notification)).toEqual([
      {
        realmId: "9130357766900456",
        entity: "Bill",
        id: "147",
        operation: "Create",
        lastUpdated: new Date("2026-11-05T17:41:12.000Z"),
      },
      {
        realmId: "9130357766900456",
        entity: "Purchase",
        id: "202",
        operation: "Delete",
        lastUpdated: new Date("2026-11-05T17:50:03.000Z"),
      },
    ]);
    expect(parseQboWebhookChanges(cloudEvents)).toEqual([
      {
        realmId: "9130357766900456",
        entity: "Bill",
        id: "147",
        operation: "Create",
        lastUpdated: new Date("2026-11-05T17:41:12.000Z"),
      },
    ]);
    expect(parseQboWebhookChanges({ hello: "world" })).toBeNull();
    expect(
      parseQboWebhookChanges({
        eventNotifications: [
          {
            realmId: 9130357766900456,
            dataChangeEvent: {
              entities: [
                // No id or operation, a name that isn't one, a date that isn't: kept only as far
                // as it is Intuit's shape.
                { name: "Bill" },
                { name: "Bill; drop table", id: "1", operation: "Update" },
                { name: "Vendor", id: 56, operation: "Update", lastUpdated: "yesterday" },
              ],
            },
          },
        ],
      }),
    ).toEqual([
      {
        realmId: "9130357766900456",
        entity: "Vendor",
        id: "56",
        operation: "Update",
        lastUpdated: null,
      },
    ]);
  });
});

// Staging, 2026-11-28: a receipt agent's coded lines reached qbo.purchase.create as money objects.
describe("money from a step, into a QuickBooks write", () => {
  const purchase = (amount: unknown, total: unknown) => ({
    accountId: "42",
    paymentType: "CreditCard",
    txnDate: "2026-11-26",
    currency: "USD",
    reference: "HH-20481",
    expectedTotal: total,
    lines: [{ accountId: "63", amount, description: "Landscape fabric" }],
  });

  it("takes each money value as its amount when the tool wants a decimal", () => {
    const s = setup();
    const parsed = parseWriteInput(
      s.connector,
      "qbo.purchase.create",
      purchase({ amount: "79.25", currency: "USD" }, { amount: "79.25", currency: "USD" }),
    ) as { expectedTotal: unknown; lines: { amount: unknown }[] };
    expect(parsed.expectedTotal).toBe("79.25");
    expect(parsed.lines[0]?.amount).toBe("79.25");
  });

  it("never drops a currency: another than the input's, or two, is still refused", () => {
    const s = setup();
    expect(() =>
      parseWriteInput(
        s.connector,
        "qbo.purchase.create",
        purchase({ amount: "79.25", currency: "CAD" }, { amount: "79.25", currency: "CAD" }),
      ),
    ).toThrow(ToolCallError);
    expect(
      moneyAsDecimals({ a: { amount: "1", currency: "USD" }, b: { amount: "2", currency: "EUR" } }),
    ).toBeUndefined();
    expect(moneyAsDecimals({ a: "1" })).toBeUndefined();
  });
});
