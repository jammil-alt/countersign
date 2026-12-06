import { describe, expect, it } from "vitest";
import {
  isMadeUpAddress,
  isMadeUpEmail,
  isMadeUpPhone,
  onlyTestRecipients,
  readSandboxDelivery,
  readTestPeople,
  redirectedSubject,
  redirectedText,
  sandboxRedirect,
  TestPersonPick,
  testPersonAddress,
  testPersonSubject,
  testPersonText,
  testReachOf,
  testRunTarget,
} from "./made-up";

describe("the test person (owner, 2026-11-27)", () => {
  const people = { by: "u-1", email: "me@realmail.co", phone: "+15125551234" };

  it("is read from a run's trigger, or not at all", () => {
    expect(readTestPeople({ type: "manual", testPeople: people })).toEqual(people);
    expect(readTestPeople({ type: "manual" })).toBeNull();
    expect(readTestPeople({ testPeople: { by: "", email: null, phone: null } })).toBeNull();
    expect(readTestPeople({ testPeople: { ...people, phone: "not a phone" } })).toBeNull();
  });

  it("is reached at the operator's own address, unless the Sandbox's setting says where", () => {
    expect(testPersonAddress({}, people, "email")).toBe("me@realmail.co");
    expect(testPersonAddress({}, people, "sms")).toBe("+15125551234");
    expect(testPersonAddress({}, { email: null, phone: null }, "whatsapp")).toBeNull();
    const settings = { sandboxDelivery: { email: "Desk@RealMail.co", phone: null } };
    expect(testPersonAddress(settings, people, "email")).toBe("desk@realmail.co");
    expect(testPersonAddress(settings, people, "sms")).toBe("+15125551234");
  });

  it("marks what it gets as the test's, for whom", () => {
    expect(testPersonSubject("Friday's delivery", "Dana Whitfield")).toBe(
      "[Test · For Dana Whitfield] Friday's delivery",
    );
    expect(testPersonText("Can you confirm?", "Dana Whitfield")).toBe(
      "Test · For Dana Whitfield: Can you confirm?",
    );
  });
});

describe("made-up addresses", () => {
  it("knows reserved email domains", () => {
    for (const a of [
      "dana@ridgeline.example.com",
      "gail@example.com",
      "x@EXAMPLE.ORG",
      "x@sub.example.net",
      "x@shop.example",
      "x@vendor.test",
      "x@nowhere.invalid",
      "x@host.localhost",
      "x@example.com.",
    ]) {
      expect(isMadeUpEmail(a), a).toBe(true);
    }
    for (const a of [
      "dana@ridgeline.com",
      "x@example.co",
      "x@notexample.com",
      "x@example.com.au",
      "x@testing.io",
      "not an address",
      "x@",
    ]) {
      expect(isMadeUpEmail(a), a).toBe(false);
    }
  });

  it("knows the fictional 555-0100 to 0199 numbers", () => {
    for (const n of [
      "+15125550100",
      "+15125550199",
      "+1 (512) 555-0142",
      "512-555-0101",
      "whatsapp:+12125550150",
    ]) {
      expect(isMadeUpPhone(n), n).toBe(true);
    }
    for (const n of [
      "+15125550200",
      "+15125550099",
      "+15125551234",
      "+445125550100",
      "+11125550100",
      "+15125550100x",
      "",
    ]) {
      expect(isMadeUpPhone(n), n).toBe(false);
    }
  });

  it("checks the address the channel uses", () => {
    expect(isMadeUpAddress("email", "a@b.example.com")).toBe(true);
    expect(isMadeUpAddress("sms", "+15125550100")).toBe(true);
    expect(isMadeUpAddress("whatsapp", "+15125550100")).toBe(true);
    expect(isMadeUpAddress("voice", "+15125559876")).toBe(false);
    expect(isMadeUpAddress("email", "+15125550100")).toBe(false);
  });
});

describe("the Sandbox's delivery", () => {
  const settings = { sandboxDelivery: { email: "Me@Real.co", phone: "+15125551234" } };
  const dana = { name: "Dana Whitfield", sandbox: true };

  it("reads the setting, leaving anything not valid unset", () => {
    expect(readSandboxDelivery(settings)).toEqual({ email: "me@real.co", phone: "+15125551234" });
    expect(readSandboxDelivery({})).toEqual({ email: null, phone: null });
    expect(readSandboxDelivery(null)).toEqual({ email: null, phone: null });
    expect(
      readSandboxDelivery({ sandboxDelivery: { email: "nope", phone: "5125551234" } }),
    ).toEqual({ email: null, phone: null });
  });

  it("redirects a made-up person in the Sandbox only", () => {
    expect(
      sandboxRedirect({ ...dana, settings, channel: "email", address: "dana@r.example.com" }),
    ).toEqual({ kind: "redirect", to: "me@real.co" });
    expect(sandboxRedirect({ ...dana, settings, channel: "sms", address: "+15125550102" })).toEqual(
      { kind: "redirect", to: "+15125551234" },
    );
    // Owner, 2026-11-29: sealed. A real address that came with the data is redirected too; only
    // the Sandbox's own people (and its delivery address) are reached as addressed.
    expect(
      sandboxRedirect({ ...dana, settings, channel: "email", address: "Cool_Cars@intuit.com" }),
    ).toEqual({ kind: "redirect", to: "me@real.co" });
    expect(
      sandboxRedirect({
        ...dana,
        settings,
        channel: "email",
        address: "Jammil+Dana@Real.co",
        own: ["jammil+dana@real.co"],
      }),
    ).toEqual({ kind: "as_is" });
    expect(sandboxRedirect({ ...dana, settings, channel: "email", address: "me@real.co" })).toEqual(
      { kind: "as_is" },
    );
    expect(
      sandboxRedirect({ ...dana, settings, channel: "sms", address: "+1 (512) 555-1234" }),
    ).toEqual({ kind: "as_is" });
    expect(
      sandboxRedirect({
        ...dana,
        sandbox: false,
        settings,
        channel: "email",
        address: "dana@r.example.com",
      }),
    ).toEqual({ kind: "as_is" });
  });

  // Owner, 2026-11-30: kept (recorded, handed to no provider) where it was refused.
  it("keeps the message when nothing is set", () => {
    expect(
      sandboxRedirect({ ...dana, settings: {}, channel: "email", address: "dana@r.example.com" }),
    ).toEqual({ kind: "keep" });
    expect(
      sandboxRedirect({
        ...dana,
        settings: { sandboxDelivery: { email: "me@real.co" } },
        channel: "sms",
        address: "+15125550102",
      }),
    ).toEqual({ kind: "keep" });
    expect(
      sandboxRedirect({ ...dana, settings: {}, channel: "email", address: "a@intuit.com" }),
    ).toEqual({ kind: "keep" });
    // A plus address of one of its own people reaches the same mailbox: sent as addressed.
    expect(
      sandboxRedirect({
        ...dana,
        settings: {},
        channel: "email",
        address: "Jammil+Dallas@Real.co",
        own: ["jammil@real.co"],
      }),
    ).toEqual({ kind: "as_is" });
    expect(
      sandboxRedirect({
        ...dana,
        settings: {},
        channel: "email",
        address: "other+dallas@real.co",
        own: ["jammil@real.co"],
      }),
    ).toEqual({ kind: "keep" });
  });
  it("names the person it was for", () => {
    expect(redirectedSubject("Friday's delivery", "Dana Whitfield")).toBe(
      "[For Dana Whitfield] Friday's delivery",
    );
    expect(redirectedText("Can you confirm?", "Dana Whitfield")).toBe(
      "For Dana Whitfield: Can you confirm?",
    );
  });
});

// Owner, 2026-12-04: AS8 extended: every client's test run, both environments, calls included.
describe("a test run's test people (owner, 2026-12-04)", () => {
  const DANA = "dana@ridgeline.co";
  const SAM = "+15125557788";
  const listed = {
    by: "u-1",
    email: null,
    phone: null,
    standIn: false,
    people: [
      { personId: "c-1", name: "Dana", email: DANA, phone: null, external: true },
      {
        personId: null,
        name: "Me",
        email: "me@realmail.co",
        phone: "+15125551234",
        external: false,
      },
    ],
  };

  it("keeps the named people and the one-off testers on the run's trigger", () => {
    expect(readTestPeople({ testPeople: listed })).toEqual(listed);
    // A row from before 2026-12-04: the operator stands in.
    expect(readTestPeople({ testPeople: { by: "u-1", email: null, phone: null } })).toEqual({
      by: "u-1",
      email: null,
      phone: null,
    });
  });

  it("sends to a test person, in any client", () => {
    const reach = testReachOf({}, false, listed);
    expect(onlyTestRecipients(reach, [{ channel: "email", to: "Dana@Ridgeline.co" }])).toBe(true);
    expect(onlyTestRecipients(reach, [{ channel: "sms", to: "+1 (512) 555-1234" }])).toBe(true);
    expect(onlyTestRecipients(reach, [{ channel: "email", to: "pat@ridgeline.co" }])).toBe(false);
  });

  it("holds a mixed recipient list whole, and a send that names nobody", () => {
    const reach = testReachOf({}, false, listed);
    expect(
      onlyTestRecipients(reach, [
        { channel: "email", to: DANA },
        { channel: "email", to: "pat@ridgeline.co" },
      ]),
    ).toBe(false);
    expect(onlyTestRecipients(reach, [])).toBe(false);
  });

  it("holds a call to anyone but a test person, and places one to a test person", () => {
    const reach = testReachOf({}, false, listed);
    expect(onlyTestRecipients(reach, [{ channel: "voice", to: SAM }])).toBe(false);
    expect(onlyTestRecipients(reach, [{ channel: "voice", to: "+15125551234" }])).toBe(true);
  });

  it("counts a one-off tester only for the run that names them", () => {
    const other = { by: "u-1", email: null, phone: null, standIn: false, people: [] };
    const mine = testReachOf({}, false, listed);
    const theirs = testReachOf({}, false, other);
    expect(onlyTestRecipients(mine, [{ channel: "email", to: "me@realmail.co" }])).toBe(true);
    expect(onlyTestRecipients(theirs, [{ channel: "email", to: "me@realmail.co" }])).toBe(false);
  });

  it("counts the stand-in and the personas in the Sandbox only", () => {
    const askMe = { by: "u-1", email: "me@realmail.co", phone: null };
    const persona = { channel: "email" as const, to: "pat@example.com" };
    expect(onlyTestRecipients(testReachOf({}, true, askMe), [persona])).toBe(true);
    expect(
      onlyTestRecipients(testReachOf({}, true, askMe), [
        { channel: "email", to: "me@realmail.co" },
      ]),
    ).toBe(true);
    expect(onlyTestRecipients(testReachOf({}, false, askMe), [persona])).toBe(false);
    expect(
      onlyTestRecipients(testReachOf({}, false, askMe), [
        { channel: "email", to: "me@realmail.co" },
      ]),
    ).toBe(false);
  });

  it("sends a Contact step's message to a test person as addressed, else to the stand-in, else holds it", () => {
    const dana = { id: "c-1", name: "Dana", address: DANA };
    const pat = { id: "c-2", name: "Pat", address: "pat@ridgeline.co" };
    const base = { settings: {}, channel: "email" as const };
    expect(testRunTarget({ ...base, sandbox: false, people: listed, who: dana })).toEqual({
      kind: "as_is",
      to: DANA,
    });
    expect(testRunTarget({ ...base, sandbox: false, people: listed, who: pat })).toEqual({
      kind: "held",
      reason: "held: Pat isn't one of this test's people",
    });
    const askMe = { by: "u-1", email: "me@realmail.co", phone: null };
    expect(testRunTarget({ ...base, sandbox: true, people: askMe, who: pat })).toEqual({
      kind: "stand_in",
      to: "me@realmail.co",
    });
    // The Sandbox's personas keep working without the stand-in.
    const persona = { id: "c-3", name: "Lee", address: "lee@example.com" };
    expect(testRunTarget({ ...base, sandbox: true, people: listed, who: persona })).toEqual({
      kind: "as_is",
      to: "lee@example.com",
    });
    expect(testRunTarget({ ...base, sandbox: false, people: listed, who: persona }).kind).toBe(
      "held",
    );
  });

  it("refuses a one-off tester with no address", () => {
    expect(TestPersonPick.safeParse({ name: "Me" }).success).toBe(false);
    expect(TestPersonPick.safeParse({ email: "me@realmail.co" }).success).toBe(true);
    expect(
      TestPersonPick.safeParse({
        personId: "0190a0b0-0000-7000-8000-000000000001",
        confirmExternal: true,
      }).success,
    ).toBe(true);
  });
});
