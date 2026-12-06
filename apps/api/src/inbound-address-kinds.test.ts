// Every kind of address on the forwarding domain parses only as itself (owner, 2026-12-06): the
// short agent, step and Sloan addresses, the long ones still taken, the forwarding address, a
// reply address and a voice sample. `apps/api/src/email.ts` tries them in turn, so a form that two
// parsers took would be answered by the wrong one.

import {
  forwardingAddress,
  newForwardingSecret,
  newReplyTag,
  parseForwardingAddress,
  parseReplyAddress,
  replyBaseAddress,
} from "@countersign/connectors";
import {
  agentAddress,
  agentStepAddress,
  longSloanAddress,
  parseAgentAddress,
  parseShortAddress,
  shortAgentAddress,
  shortStepAddress,
  sloanAddress,
} from "@countersign/core";
import { isVoiceSampleAddress } from "@countersign/documents";
import { describe, expect, it } from "vitest";

const DOMAIN = "in.mezonas.com";
const TENANT = "0b9d2f3e-1c4a-4b7e-9f00-123456789abc";
const REACH_OUT = "0b9d2f3e-1c4a-4b7e-9f00-123456789abd";

describe("each kind of inbound address parses only as itself", () => {
  const short = shortAgentAddress({ name: "mae", code: "a1b2c3", domain: DOMAIN });
  const long = agentAddress({
    commandName: "remy",
    clientName: "Acme Co",
    tenantId: TENANT,
    domain: DOMAIN,
  });
  const forwarding = forwardingAddress({
    tenantId: TENANT,
    clientName: "Acme Co",
    secret: newForwardingSecret(),
    domain: DOMAIN,
  });
  const reply = `${replyBaseAddress({ tenantId: TENANT, domain: DOMAIN }).replace("@", `+${newReplyTag(REACH_OUT)}@`)}`;

  /** Which parsers take the address: short agent/handle, long, forwarding, reply, voice. */
  const kinds = (to: string) => ({
    short: parseShortAddress(to, DOMAIN) !== null,
    long: parseAgentAddress(to, DOMAIN) !== null,
    forwarding: parseForwardingAddress(to, DOMAIN) !== null,
    reply: parseReplyAddress(to, DOMAIN) !== null,
    voice: isVoiceSampleAddress(to, DOMAIN),
  });
  const only = (kind: string) => ({
    short: false,
    long: false,
    forwarding: false,
    reply: false,
    voice: false,
    [kind]: true,
  });

  it.each([
    ["a short agent address", short, "short"],
    ["a short step address", shortStepAddress(short, { number: "1b" }), "short"],
    [
      "a short step in the 2nd workflow",
      shortStepAddress(short, { number: "6.2", workflow: 2 }),
      "short",
    ],
    ["a short Sloan address", sloanAddress({ handle: "acme", domain: DOMAIN }), "short"],
    ["a handle address", `mae.acme-co@${DOMAIN}`, "short"],
    ["a long agent address", long, "long"],
    ["a long step address", agentStepAddress(long, "c1"), "long"],
    [
      "a long Sloan address",
      longSloanAddress({ clientName: "Acme Co", tenantId: TENANT, domain: DOMAIN }),
      "long",
    ],
    ["a forwarding address", forwarding, "forwarding"],
    ["a reply address", reply, "reply"],
  ])("%s", (_what, to, kind) => {
    expect(kinds(to)).toEqual(only(kind));
  });

  it("a voice sample is the forwarding address with +voice, and nothing else", () => {
    const voice = forwarding.replace("@", "+voice@");
    expect(kinds(voice)).toEqual({ ...only("forwarding"), voice: true });
  });

  it("a local part is under 64 characters in every short form", () => {
    for (const to of [
      short,
      shortStepAddress(short, { number: "12 AA12.3", workflow: 12 }),
      sloanAddress({ handle: "a".repeat(24), domain: DOMAIN }),
    ]) {
      expect(to.slice(0, to.indexOf("@")).length).toBeLessThan(64);
    }
  });
});
