import { z } from "zod";
import { E164 } from "../messaging/rules";
import type { ReachChannel } from "./rules";

// Messages to made-up people in the Sandbox (owner, 2026-11-27). The Sandbox client
// (`tenant.settings.sandbox`) is filled with invented people: addresses on reserved domains
// (example.com) and numbers in the fictional 555-01xx range. When a Sandbox agent runs live and
// reaches one of them, the message goes to where the operator set (`tenant.settings.sandboxDelivery`)
// instead, marked with the person's name, so the operator can play them and reply. Unset, it is
// refused in words, never sent to the made-up address. Pure: the API and the web app share it.

/** Domains reserved for examples (RFC 2606, RFC 6761): mail there reaches nobody. */
const RESERVED_DOMAINS = ["example.com", "example.org", "example.net"] as const;
/** Top-level domains reserved for testing and documentation (RFC 2606, RFC 6761). */
const RESERVED_TLDS = ["example", "test", "invalid", "localhost"] as const;

/** An email address on a reserved domain: `example.com`, `*.example.com`, `.test` and the like. */
// DECISION: subdomains of example.org and example.net count too: RFC 2606 reserves them all.
export function isMadeUpEmail(address: string): boolean {
  const at = address.trim().lastIndexOf("@");
  if (at < 0) return false;
  const domain = address
    .trim()
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.$/, "");
  if (!domain) return false;
  if (RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return true;
  const tld = domain.slice(domain.lastIndexOf(".") + 1);
  return (RESERVED_TLDS as readonly string[]).includes(tld);
}

/** A number in the fictional US range: +1 NXX-555-0100 to 0199 (a `whatsapp:` prefix allowed). */
export function isMadeUpPhone(number: string): boolean {
  const v = number.trim().replace(/^whatsapp:/i, "");
  if (!/^\+?[\d\s().-]+$/.test(v)) return false;
  let digits = v.replace(/\D/g, "");
  if (digits.length === 10) digits = `1${digits}`;
  return /^1[2-9]\d{2}55501\d{2}$/.test(digits);
}

/** Whether a contact's address on a channel is made up (email, or a number for the others). */
export function isMadeUpAddress(channel: ReachChannel, address: string): boolean {
  return channel === "email" ? isMadeUpEmail(address) : isMadeUpPhone(address);
}

/** The Sandbox's setting: where its messages to made-up people go. */
export const SANDBOX_DELIVERY_SETTING = "sandboxDelivery";

export const SandboxDelivery = z.object({
  email: z.email().max(254).nullable(),
  phone: E164.nullable(),
});
export type SandboxDelivery = z.infer<typeof SandboxDelivery>;

/** The setting as stored on `tenant.settings`; a field missing or not valid reads as unset. */
export function readSandboxDelivery(settings: unknown): SandboxDelivery {
  const raw =
    settings && typeof settings === "object"
      ? (settings as Record<string, unknown>)[SANDBOX_DELIVERY_SETTING]
      : undefined;
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const email = SandboxDelivery.shape.email.safeParse(v.email ?? null);
  const phone = SandboxDelivery.shape.phone.safeParse(v.phone ?? null);
  return {
    email: email.success ? (email.data?.toLowerCase() ?? null) : null,
    phone: phone.success ? phone.data : null,
  };
}

/** What happens to a message to `address` on `channel`. */
export type SandboxRedirect =
  | { kind: "as_is" }
  | { kind: "redirect"; to: string }
  | { kind: "keep" };

/** An email address without its plus tag: `jammil+dallas@x.com` is `jammil@x.com`. */
function withoutPlusTag(email: string): string {
  return email.replace(/^([^@+]+)\+[^@]*@/, "$1@");
}

/** An address as compared with the Sandbox's own: an email lowercased, a number's digits. */
export function sandboxAddressKey(channel: ReachChannel, address: string): string {
  const a = address.trim().replace(/^whatsapp:/i, "");
  return channel === "email" ? a.toLowerCase() : a.replace(/\D/g, "");
}

/**
 * Where a message goes: as addressed outside the Sandbox; in the Sandbox, as addressed only to
 * its own people (`own`: its client people, its operators, its delivery address and number), and
 * to anyone else (made up, or a real address that came with the data, such as a QuickBooks test
 * company's customers) at the Sandbox's delivery address or number instead; kept when none is set.
 */
// DECISION: texts, WhatsApp messages and calls all go to the delivery phone.
// Owner, 2026-11-29: the Sandbox is sealed. It is run as a sample client on data that may hold real
// addresses (Intuit's sample company in QuickBooks), so nothing it sends reaches anyone outside it.
// Owner, 2026-11-30: with no delivery address or number, a message is kept (`keep`): recorded as
// sent to the person it was for, so their inbox shows it and a test can answer as them, and
// handed to no provider, so it reaches nobody. Before, it was refused.
export function sandboxRedirect(input: {
  sandbox: boolean;
  settings: unknown;
  channel: ReachChannel;
  address: string;
  name: string;
  /** The Sandbox's own addresses on this channel (any form; compared by `sandboxAddressKey`). */
  own?: readonly string[];
}): SandboxRedirect {
  if (!input.sandbox) return { kind: "as_is" };
  const target = readSandboxDelivery(input.settings);
  const to = input.channel === "email" ? target.email : target.phone;
  const key = sandboxAddressKey(input.channel, input.address);
  const own = [...(input.own ?? []), ...(to ? [to] : [])].map((a) =>
    sandboxAddressKey(input.channel, a),
  );
  if (key !== "" && own.includes(key)) return { kind: "as_is" };
  // Owner's demo, 2026-12-05: a plus address of one of the Sandbox's own (jammil+dallas@ for
  // jammil@) reaches the same mailbox, so it is the Sandbox's own too: one person playing several.
  // DECISION: the Sandbox's own check only; test people (AS8) still compare whole addresses.
  if (input.channel === "email" && own.includes(withoutPlusTag(key))) return { kind: "as_is" };
  return to ? { kind: "redirect", to } : { kind: "keep" };
}

/** An email's subject as redirected: `[For Dana Whitfield] …`. */
export function redirectedSubject(subject: string, name: string): string {
  return `[For ${name}] ${subject}`;
}

/** A text's words as redirected: `For Dana Whitfield: …`. */
export function redirectedText(text: string, name: string): string {
  return `For ${name}: ${text}`;
}

// ── The test person (owner, 2026-11-27) ──────────────────────────────────────────────────────────
// A Sandbox test run started with "Ask me" (`people: "ask_me"`) runs as a full simulation: every
// message it sends goes to one test person, whoever the step names, and they answer, approve and
// decide for everyone. The test person is the operator who started the run (their login email,
// their phone from the Sandbox contact with that email); the Sandbox's `sandboxDelivery` setting,
// when set, overrides where the messages go. Kept on the run's trigger (`trigger.testPeople`).

// Owner, 2026-12-04 (docs/environment-link-plan.md, item 7): any client's test run, on staging
// and production, may also name its test people: people from the client's list, or one-off
// testers for that run only (kept here, never saved to the client's people). An email, text or
// call of the run goes out only when code finds, as it is sent, that every recipient is one of
// them; any other recipient is held and shown. In the Sandbox, its personas (made-up addresses,
// which its sealed delivery keeps or sends to its delivery address) count as test people too.

/** Most test people one run may name. */
export const TEST_PEOPLE_MAX = 20;

/** One of a test run's test people: a person from the client's list, or a one-off tester. */
export const TestPerson = z.object({
  /** The client's contact; null: a one-off tester, kept on this run's record only. */
  personId: z.string().nullable(),
  name: z.string().max(200),
  email: z.email().max(254).nullable(),
  phone: E164.nullable(),
  /** Not the client's own team or ours: added only with the operator's explicit tick. */
  external: z.boolean(),
  /**
   * The consent for this run's test messages: the operator who added them, and when. A send's
   * contact and consent check lets them through for this run only (`testPersonOf`).
   */
  consent: z.object({ by: z.string().min(1), at: z.string().min(1) }).optional(),
});
export type TestPerson = z.infer<typeof TestPerson>;

/**
 * The contact id a send to a one-off tester (no contact of the client) is recorded under: a uuid
 * no contact has, so nothing is threaded to a person and every lookup by it finds nobody.
 */
export const TEST_PERSON_CONTACT_ID = "00000000-0000-4000-8000-000000000000";

/**
 * Owner, 2026-12-04: the test person a test run's send on `channel` to `address` is for, when the
 * operator added them to that run (with their consent recorded); null otherwise. Only the run's
 * named people: never the stand-in or the Sandbox's personas, who are contacts already.
 */
export function testPersonOf(
  people: TestPeople | null,
  channel: ReachChannel,
  address: string,
): TestPerson | null {
  const key = sandboxAddressKey(channel, address);
  if (!people || key === "") return null;
  return (
    (people.people ?? []).find((p) => {
      const own = channel === "email" ? p.email : p.phone;
      return !!p.consent && !!own && sandboxAddressKey(channel, own) === key;
    }) ?? null
  );
}

/** Who a test run may reach: the operator standing in for everyone ("Ask me"), and its people. */
export const TestPeople = z.object({
  /** The operator's user id: their Your call gets the run's approvals and decisions. */
  by: z.string().min(1),
  /** The stand-in's address and number ("Ask me", the Sandbox only); null when not asked. */
  email: z.email().max(254).nullable(),
  phone: E164.nullable(),
  /** False: the operator doesn't stand in for everyone. Absent (rows before 2026-12-04): they do. */
  standIn: z.boolean().optional(),
  /** The run's named test people (owner, 2026-12-04). */
  people: z.array(TestPerson).max(TEST_PEOPLE_MAX).optional(),
});
export type TestPeople = z.infer<typeof TestPeople>;

/**
 * A test person as Try it and the MCP tools pick them: a person from the client's list by id, or a
 * one-off tester for this run (a name, and an email or a phone). `confirmExternal` is the
 * operator's tick for someone outside the client's team and ours ("Yes, send test messages to
 * this person"); the API refuses an external pick without it.
 */
// DECISION: the tick is per person, so one tick never covers someone else picked with them.
export const TestPersonPick = z.union([
  z.strictObject({ personId: z.uuid(), confirmExternal: z.boolean().optional() }),
  z
    .strictObject({
      name: z.string().trim().min(1).max(200).optional(),
      email: z.email().max(254).optional(),
      phone: E164.optional(),
      confirmExternal: z.boolean().optional(),
    })
    .refine((p) => p.email !== undefined || p.phone !== undefined, {
      message: "give a one-off tester an email or a phone number",
    }),
]);
export type TestPersonPick = z.infer<typeof TestPersonPick>;

/** Who a test run may reach, as its page and the MCP run read show it before it starts. */
export const MayReach = z.object({
  /** The operator standing in for everyone ("Ask me", the Sandbox only); null when not. */
  standIn: z.object({ email: z.string().nullable(), phone: z.string().nullable() }).nullable(),
  people: z.array(TestPerson),
  /** The Sandbox's personas count too. */
  personas: z.boolean(),
});
export type MayReach = z.infer<typeof MayReach>;

/** Who a test run with `people` may reach, in a client with `settings`. */
export function mayReachOf(settings: unknown, sandbox: boolean, people: TestPeople): MayReach {
  return {
    standIn:
      sandbox && hasStandIn(people)
        ? {
            email: testPersonAddress(settings, people, "email"),
            phone: testPersonAddress(settings, people, "sms"),
          }
        : null,
    people: people.people ?? [],
    personas: sandbox,
  };
}

/** Whether the operator who started the run stands in for everyone ("Ask me"). */
export function hasStandIn(people: TestPeople): boolean {
  return people.standIn !== false;
}

/** Where a test run may send, as `sandboxAddressKey`s; read as each message is sent. */
export interface TestReach {
  email: string[];
  phone: string[];
  /** The Sandbox: its personas (made-up addresses) count as test people. */
  personas: boolean;
}

/**
 * Every address and number a test run may send to: its named people's, and in the Sandbox its
 * stand-in's (`testPersonAddress`) and its personas.
 */
// DECISION: the stand-in ("Ask me") counts only in the Sandbox, as before; named people count in
// every client, on staging and production (owner, 2026-12-04).
// DECISION: personas count only in a Sandbox run that has test people at all: a test run without
// them still composes its messages and sends none (owner, 2026-11-27).
export function testReachOf(settings: unknown, sandbox: boolean, people: TestPeople): TestReach {
  const email = new Set<string>();
  const phone = new Set<string>();
  for (const p of people.people ?? []) {
    if (p.email) email.add(sandboxAddressKey("email", p.email));
    if (p.phone) phone.add(sandboxAddressKey("sms", p.phone));
  }
  if (sandbox && hasStandIn(people)) {
    const e = testPersonAddress(settings, people, "email");
    const n = testPersonAddress(settings, people, "sms");
    if (e) email.add(sandboxAddressKey("email", e));
    if (n) phone.add(sandboxAddressKey("sms", n));
  }
  email.delete("");
  phone.delete("");
  return { email: [...email], phone: [...phone], personas: sandbox };
}

/** Whether `address` on `channel` is a test person's (texts, WhatsApp and calls: the phone). */
export function isTestRecipient(reach: TestReach, channel: ReachChannel, address: string): boolean {
  const key = sandboxAddressKey(channel, address);
  if (key === "") return false;
  if ((channel === "email" ? reach.email : reach.phone).includes(key)) return true;
  return reach.personas && isMadeUpAddress(channel, address);
}

/**
 * AS8, extended (owner, 2026-12-04): whether a test run's send may go out: it names at least one
 * recipient and every one of them is a test person. A mixed list is held whole.
 */
export function onlyTestRecipients(
  reach: TestReach,
  recipients: readonly { channel: ReachChannel; to: string }[],
): boolean {
  return recipients.length > 0 && recipients.every((r) => isTestRecipient(reach, r.channel, r.to));
}

/** Where a test run's message to a person on a channel goes. */
export type TestRunTarget =
  | { kind: "as_is"; to: string }
  | { kind: "stand_in"; to: string }
  | { kind: "held"; reason: string };

/**
 * A Contact step's message in a test run with people in it: to the person it names when they are
 * one of the test people (or, in the Sandbox, a persona); else to the stand-in ("Ask me", the
 * Sandbox only), whoever the step names; else held, with why.
 */
export function testRunTarget(input: {
  sandbox: boolean;
  settings: unknown;
  people: TestPeople;
  channel: ReachChannel;
  who: { id: string; name: string; address: string | null };
}): TestRunTarget {
  const { people, channel, who } = input;
  const reach = testReachOf(input.settings, input.sandbox, people);
  const named = (people.people ?? []).some((p) => p.personId === who.id);
  const own = who.address;
  const listed =
    !!own &&
    (people.people ?? []).some((p) => {
      const theirs = channel === "email" ? p.email : p.phone;
      return !!theirs && sandboxAddressKey(channel, theirs) === sandboxAddressKey(channel, own);
    });
  if ((named || listed) && own) return { kind: "as_is", to: own };
  if (input.sandbox && hasStandIn(people)) {
    const to = testPersonAddress(input.settings, people, channel);
    return to
      ? { kind: "stand_in", to }
      : {
          kind: "held",
          reason: `we have no ${channel === "email" ? "email address" : "phone number"} for you as the test person: set where test messages go on the Sandbox's Records page`,
        };
  }
  if (own && reach.personas && isMadeUpAddress(channel, own)) return { kind: "as_is", to: own };
  return {
    kind: "held",
    reason: named
      ? `${who.name} has no ${channel === "email" ? "email address" : "phone number"} for this message`
      : `held: ${who.name} isn't one of this test's people`,
  };
}

/** The run trigger's key for the test person. */
export const TEST_PEOPLE_TRIGGER = "testPeople";

/** The test person a run's trigger carries; null when the run was started without "Ask me". */
export function readTestPeople(trigger: unknown): TestPeople | null {
  const raw =
    trigger && typeof trigger === "object"
      ? (trigger as Record<string, unknown>)[TEST_PEOPLE_TRIGGER]
      : undefined;
  const p = TestPeople.safeParse(raw);
  return p.success ? p.data : null;
}

/**
 * Where a test run's message on `channel` goes: the Sandbox's delivery setting when set, else the
 * operator's own address or number. Null when there is none for the channel.
 */
// DECISION: texts, WhatsApp messages and calls all go to the one phone, as for made-up people.
export function testPersonAddress(
  settings: unknown,
  people: Pick<TestPeople, "email" | "phone">,
  channel: ReachChannel,
): string | null {
  const override = readSandboxDelivery(settings);
  if (channel === "email") return override.email ?? people.email?.toLowerCase() ?? null;
  return override.phone ?? people.phone ?? null;
}

/** An email's subject in a test run: `[Test · For Dana Whitfield] …`. */
export function testPersonSubject(subject: string, name: string): string {
  return `[Test · For ${name}] ${subject}`;
}

/** A text's words in a test run: `Test · For Dana Whitfield: …`. */
export function testPersonText(text: string, name: string): string {
  return `Test · For ${name}: ${text}`;
}
