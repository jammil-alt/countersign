import { describe, expect, it } from "vitest";
import { luhnValid, redactCardNumbers, redactCardNumbersDeep } from "./card-numbers";
import {
  CRM_EMBEDDING_FEATURE,
  complianceOf,
  EMBEDDING_FEATURE,
  hipaaReadiness,
  inboundHeld,
  MCP_CONNECTOR_FEATURE,
  ONBOARDING_EMAIL_FEATURE,
  PROCESSORS,
  type Processor,
  parseCoveredProcessors,
  processingRefusal,
  processorForEmbedding,
  processorForModel,
  processorsForOffer,
  processorsForTool,
  processorUses,
  WORK_STATEMENT_EMAIL_FEATURE,
} from "./processors";

describe("card numbers", () => {
  it("checks Luhn", () => {
    expect(luhnValid("4242424242424242")).toBe(true);
    expect(luhnValid("4242424242424241")).toBe(false);
  });

  it("redacts card numbers written any common way, keeping the last four", () => {
    expect(redactCardNumbers("Paid with 4242 4242 4242 4242 on 3/4")).toBe(
      "Paid with [card ending 4242] on 3/4",
    );
    expect(redactCardNumbers("card 5555-5555-5555-4444.")).toBe("card [card ending 4444].");
    expect(redactCardNumbers("amex 378282246310005")).toBe("amex [card ending 0005]");
  });

  it("never takes an id for a card, and still finds a card beside one", () => {
    // Its dashed groups hold "766-7791-9840-102": 14 digits that pass Luhn (CI, 2026-11-18).
    const id = "01a1f0e5-c766-7791-9840-102d4b7dc21a";
    expect(luhnValid("76677919840102")).toBe(true);
    expect(redactCardNumbers(id)).toBe(id);
    expect(redactCardNumbers(`client ${id} paid with 4242 4242 4242 4242`)).toBe(
      `client ${id} paid with [card ending 4242]`,
    );
    expect(redactCardNumbersDeep({ client: { id } })).toEqual({ client: { id } });
  });

  it("never takes a connected tool's record id for a card (§1.164)", () => {
    // A 19-digit Zoho record id that passes Luhn: an update naming it was refused as a card.
    const zoho = "4876876000000123455";
    expect(luhnValid(zoho)).toBe(true);
    const change = {
      module: "Leads",
      id: zoho,
      recordIds: [zoho],
      lead_id: zoho,
      fields: { Region: "West", Notes: `paid with ${zoho}` },
    };
    expect(redactCardNumbersDeep(change)).toEqual({
      ...change,
      fields: { Region: "West", Notes: "paid with [card ending 3455]" },
    });
    // A card written as a card under an id field is still caught; so is any other field.
    expect(redactCardNumbersDeep({ id: "4242 4242 4242 4242" })).toEqual({
      id: "[card ending 4242]",
    });
    expect(redactCardNumbersDeep({ identity: zoho })).toEqual({ identity: "[card ending 3455]" });
  });

  it("leaves numbers that aren't cards alone", () => {
    for (const text of [
      "Invoice 4242424242424241", // fails Luhn
      "PO 123456789012", // 12 digits
      "Total 0000000000000000",
      "Phone +1 555 010 9999",
      "Date 2026-11-05, qty 12, $1,234.5600",
      "id 019a2f3c-0d2e-7c11-9a1b-4242424242424242", // inside a uuid
    ]) {
      expect(redactCardNumbers(text)).toBe(text);
    }
  });

  it("redacts every string inside a JSON value", () => {
    expect(
      redactCardNumbersDeep({ a: ["x 4111 1111 1111 1111"], b: 4, c: null, d: { e: "ok" } }),
    ).toEqual({ a: ["x [card ending 1111]"], b: 4, c: null, d: { e: "ok" } });
  });
});

describe("processors", () => {
  const all = parseCoveredProcessors("cloudflare, neon workos,anthropic,unknown");

  it("parses the BAA list, ignoring unknown words", () => {
    expect([...all].sort()).toEqual(["anthropic", "cloudflare", "neon", "workos"]);
    expect(parseCoveredProcessors(undefined).size).toBe(0);
  });

  it("names each feature's processors", () => {
    expect(processorForModel("claude-sonnet-5-5")).toBe("anthropic");
    expect(processorForModel("openai:gpt-5.5")).toBe("openai");
    expect(processorForModel("xai:grok-4.7")).toBe("xai");
    expect(processorForModel("google:gemini-3.1-pro")).toBe("google");
    expect(processorForModel("google:gemini-3.5-flash-lite")).toBe("google");
    // Only the prefix names a provider: an id that merely mentions one is Anthropic's.
    expect(processorForModel("claude-grok-google")).toBe("anthropic");
    expect(processorsForTool("sms.send", "twilio")).toEqual(["twilio"]);
    expect(processorsForTool("whatsapp.send", "twilio").sort()).toEqual([
      "meta_whatsapp",
      "twilio",
    ]);
    expect(processorsForTool("call.place", "twilio").sort()).toEqual(["elevenlabs", "twilio"]);
    expect(processorsForTool("resend.send", "resend")).toEqual(["resend"]);
    // The client's own tools are not processors of ours.
    for (const c of [
      "qbo",
      "gmail",
      "zoho_crm",
      "podio",
      "webhook",
      "browser",
      "upload",
      // v0.12 W3-B
      "ramp",
      "hubspot",
      "gdrive",
      "outlook",
      // v0.14 W4-E
      "gchat",
      // v0.14 W4-D
      "gsheets",
      // v0.14 W4-C: the client's own workspace, not a processor of ours.
      "slack",
      // M45: the client's own search accounts, read only.
      "gsc",
      "bing_webmaster",
      // M50: the same Search Console account, by Google sign-in.
      "gsc_oauth",
      // §1.113: the client's own Odoo.
      "odoo",
      // §1.114: the client's own Microsoft and Google accounts; our Teams bot posts into its Teams.
      "onedrive",
      "excel",
      "teams",
      "outlook_calendar",
      "gcal",
    ]) {
      expect(processorsForOffer(c), c).toEqual([]);
    }
    expect(processorsForOffer("twilio").sort()).toEqual(["elevenlabs", "meta_whatsapp", "twilio"]);
    // v0.14 W4-A: WhatsApp on the client's own number through Meta: Meta's WhatsApp, as Twilio's.
    expect(processorsForOffer("whatsapp_meta")).toEqual(["meta_whatsapp"]);
    expect(processorsForTool("whatsapp.send", "whatsapp_meta")).toEqual(["meta_whatsapp"]);
    expect(processorsForTool("message.get", "whatsapp_meta")).toEqual(["meta_whatsapp"]);
    // v0.12 bankfeed: Plaid is Mezonas' processor, not the client's tool.
    expect(processorsForOffer("bankfeed")).toEqual(["plaid"]);
    expect(processorsForTool("bankfeed.transaction.query", "bankfeed")).toEqual(["plaid"]);
    // §1.77: web research is its own processor; Hacker News is one; LinkedIn is the client's own.
    expect(processorsForTool("web.search", null)).toEqual(["anthropic_web"]);
    expect(processorsForTool("web.fetch", null)).toEqual(["anthropic_web"]);
    expect(processorsForTool("hackernews.search", "hackernews")).toEqual(["hackernews"]);
    expect(processorsForOffer("hackernews")).toEqual(["hackernews"]);
    expect(processorsForOffer("linkedin")).toEqual([]);
    // §1.87: BILL goes out under our developer key, so it is a processor of ours.
    expect(processorsForOffer("billcom")).toEqual(["billcom"]);
    expect(processorsForTool("billcom.bill.create", "billcom")).toEqual(["billcom"]);
    expect(processingRefusal({ hipaa: true }, all, ["billcom"], "billcom.bill.create")).toBe(
      "billcom.bill.create sends data to BILL, which has no signed BAA; this client is in HIPAA mode",
    );
    expect(processingRefusal({ hipaa: true }, all, ["anthropic_web"], "web.search")).toBe(
      "web.search sends data to Anthropic web search and fetch, which has no signed BAA; this client is in HIPAA mode",
    );
  });

  it("lists exactly these processors", () => {
    expect([...PROCESSORS]).toEqual([
      "cloudflare",
      "neon",
      "workos",
      "anthropic",
      "openai",
      "xai",
      "google",
      "twilio",
      "meta_whatsapp",
      "elevenlabs",
      "resend",
      "plaid",
      "anthropic_web",
      "hackernews",
      "billcom",
      "expo_push",
      "claude_ai",
    ]);
    expect(hipaaReadiness(parseCoveredProcessors("cloudflare neon workos"), ["bankfeed"])).toEqual([
      "The bankfeed connector is offered and sends data to Plaid, with no signed BAA. Withdraw it first.",
    ]);
  });

  it("holds the MCP connector to claude.ai's BAA, not the API's (§1.190)", () => {
    const { processors, what } = MCP_CONNECTOR_FEATURE;
    expect(processors).toEqual(["claude_ai"]);
    const api = parseCoveredProcessors("cloudflare neon workos anthropic");
    expect(processingRefusal({ hipaa: true }, api, processors, what)).toBe(
      "The Mezonas connector for Claude sends data to Anthropic (claude.ai), which has no signed BAA; this client is in HIPAA mode",
    );
    expect(processingRefusal({ hipaa: false }, api, processors, what)).toBeNull();
    const both = parseCoveredProcessors("cloudflare neon workos anthropic claude_ai");
    expect(processingRefusal({ hipaa: true }, both, processors, what)).toBeNull();
  });

  it("declares the vendor catalog's embeddings as OpenAI's, refused in HIPAA mode until covered", () => {
    expect(processorForEmbedding(EMBEDDING_FEATURE.model)).toBe("openai");
    expect(
      processingRefusal(
        { hipaa: true },
        all,
        [processorForEmbedding(EMBEDDING_FEATURE.model)],
        "x",
      ),
    ).toBe("x sends data to OpenAI, which has no signed BAA; this client is in HIPAA mode");
    expect(
      processingRefusal(
        { hipaa: true },
        parseCoveredProcessors("cloudflare neon workos openai"),
        [processorForEmbedding(EMBEDDING_FEATURE.model)],
        "x",
      ),
    ).toBeNull();
  });

  it("declares the Sales area's embeddings as OpenAI's, refused in HIPAA mode until covered", () => {
    expect(processorForEmbedding(CRM_EMBEDDING_FEATURE.model)).toBe("openai");
    expect(
      processingRefusal(
        { hipaa: true },
        all,
        [processorForEmbedding(CRM_EMBEDDING_FEATURE.model)],
        CRM_EMBEDDING_FEATURE.what,
      ),
    ).toMatch(/OpenAI, which has no signed BAA/);
  });

  it("declares onboarding's emails as Resend's, refused in HIPAA mode until covered", () => {
    expect(ONBOARDING_EMAIL_FEATURE.processors).toEqual(["resend"]);
    const refused = processingRefusal(
      { hipaa: true },
      all,
      ONBOARDING_EMAIL_FEATURE.processors,
      ONBOARDING_EMAIL_FEATURE.what,
    );
    expect(refused).toBe(
      "Onboarding email sends data to Resend, which has no signed BAA; this client is in HIPAA mode",
    );
    expect(
      processingRefusal(
        { hipaa: true },
        parseCoveredProcessors("cloudflare neon workos resend"),
        ONBOARDING_EMAIL_FEATURE.processors,
        ONBOARDING_EMAIL_FEATURE.what,
      ),
    ).toBeNull();
  });

  it("declares the work statement's email as Resend's, refused in HIPAA mode until covered", () => {
    expect(WORK_STATEMENT_EMAIL_FEATURE.processors).toEqual(["resend"]);
    expect(
      processingRefusal(
        { hipaa: true },
        all,
        WORK_STATEMENT_EMAIL_FEATURE.processors,
        WORK_STATEMENT_EMAIL_FEATURE.what,
      ),
    ).toMatch(/Resend, which has no signed BAA/);
    expect(
      processingRefusal(
        { hipaa: false },
        all,
        WORK_STATEMENT_EMAIL_FEATURE.processors,
        WORK_STATEMENT_EMAIL_FEATURE.what,
      ),
    ).toBeNull();
  });

  it("refuses only in HIPAA mode, and only what isn't covered", () => {
    expect(processingRefusal({ hipaa: false }, new Set(), ["openai"], "x")).toBeNull();
    expect(processingRefusal({ hipaa: true }, all, ["anthropic"], "x")).toBeNull();
    expect(processingRefusal({ hipaa: true }, all, ["openai"], "The model")).toBe(
      "The model sends data to OpenAI, which has no signed BAA; this client is in HIPAA mode",
    );
  });

  it("refuses xai: and google: models in HIPAA mode until their BAA is recorded", () => {
    const refusal = (model: string, covered: ReadonlySet<Processor>) =>
      processingRefusal({ hipaa: true }, covered, [processorForModel(model)], "The model");
    expect(refusal("xai:grok-4.7", all)).toBe(
      "The model sends data to xAI, which has no signed BAA; this client is in HIPAA mode",
    );
    expect(refusal("google:gemini-3.1-pro", all)).toBe(
      "The model sends data to Google (Gemini API), which has no signed BAA; this client is in HIPAA mode",
    );
    expect(refusal("google:gemini-3.5-flash-lite", all)).not.toBeNull();
    // Recorded BAAs let them through, each only for its own vendor.
    const withXai = parseCoveredProcessors("cloudflare neon workos anthropic xai");
    expect(refusal("xai:grok-4.7", withXai)).toBeNull();
    expect(refusal("google:gemini-3.1-pro", withXai)).not.toBeNull();
    const withGoogle = parseCoveredProcessors("cloudflare,neon,workos,anthropic,google");
    expect(refusal("google:gemini-3.1-pro", withGoogle)).toBeNull();
    expect(refusal("xai:grok-4.7", withGoogle)).not.toBeNull();
    // Outside HIPAA mode nothing is refused.
    expect(
      processingRefusal({ hipaa: false }, new Set(), [processorForModel("xai:grok-4.7")], "x"),
    ).toBeNull();
  });

  it("reads the profile from client settings, off by default", () => {
    expect(complianceOf({})).toEqual({ hipaa: false });
    expect(complianceOf({ compliance: { hipaa: true } })).toEqual({ hipaa: true });
    expect(complianceOf({ compliance: "yes" })).toEqual({ hipaa: false });
  });

  it("is ready for HIPAA only with the infrastructure covered and no uncovered connector offered", () => {
    expect(hipaaReadiness(new Set(), [])).toHaveLength(1);
    expect(hipaaReadiness(all, ["upload", "qbo"])).toEqual([]);
    expect(hipaaReadiness(all, ["upload", "twilio"])).toEqual([
      "The twilio connector is offered and sends data to Twilio, WhatsApp (Meta), ElevenLabs, with no signed BAA. Withdraw it first.",
    ]);
  });
});

describe("what HIPAA mode holds back (M50)", () => {
  it("holds a pack's public inbound (website measurement) for a client in HIPAA mode only", () => {
    expect(inboundHeld({ hipaa: true })).toBe(true);
    expect(inboundHeld({ hipaa: false })).toBe(false);
    expect(inboundHeld(complianceOf({ compliance: { hipaa: true } }))).toBe(true);
    expect(inboundHeld(complianceOf(null))).toBe(false);
  });
});

describe("what uses each vendor (QA2 SC1)", () => {
  it("names at least one use for every vendor, in words", () => {
    for (const p of PROCESSORS) {
      const uses = processorUses(p);
      expect(uses.length, p).toBeGreaterThan(0);
      // A connector with no name would show its bare id; every one has a name.
      for (const u of uses) expect(u, p).not.toMatch(/^[a-z_]+$/);
    }
  });

  it("lists the features, connectors and models that send data to a vendor", () => {
    expect(processorUses("neon")).toEqual(["Every client: the platform runs on it"]);
    expect(processorUses("plaid")).toEqual(["Bank feed"]);
    expect(processorUses("openai")).toEqual(
      expect.arrayContaining([
        "Agents' model calls on OpenAI models",
        EMBEDDING_FEATURE.what,
        "Voice typing",
      ]),
    );
    expect(processorUses("resend")).toEqual(
      expect.arrayContaining([ONBOARDING_EMAIL_FEATURE.what, WORK_STATEMENT_EMAIL_FEATURE.what]),
    );
    expect(processorUses("claude_ai")).toEqual([MCP_CONNECTOR_FEATURE.what]);
    expect(processorUses("elevenlabs")).toContain("Texting and calls (Twilio connector)");
  });
});
