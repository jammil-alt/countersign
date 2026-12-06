// What the Microsoft connectors' seed drivers share (docs/test-data-plan.md S6): the stored
// credentials of a simulated Microsoft connection, and a simulator's answer from the connector's
// own fake Graph (../onedrive/fake.ts, ../excel/fake.ts, ../outlook_calendar/fake.ts).

import type { JsonObject } from "@countersign/core";
import type { HttpResponseLike } from "../http";
import type { SimulatedAnswer, SimulatedRequest } from "../seed";
import { simulatedMicrosoftAddress } from "./fake";
import { MicrosoftCredentials } from "./identity";

const FOREVER = "2099-01-01T00:00:00.000Z";

/** The connection id a simulated token names (`mzsim.<connector>.<tenant>.<connection>.<mac>`). */
export const connectionOfToken = (token: string): string => token.split(".")[3] ?? "unknown";

/**
 * A simulated Microsoft connection's credentials, in the shape a sign-in leaves: the token is the
 * access token and the refresh token (the fake answers a refresh with it), good until 2099.
 */
export function simulatedMicrosoftCredentials(token: string, scope: string): JsonObject {
  return MicrosoftCredentials.parse({
    accessToken: token,
    refreshToken: token,
    expiresAt: FOREVER,
    tokenType: "Bearer",
    scope,
    address: simulatedMicrosoftAddress(connectionOfToken(token)),
  }) as unknown as JsonObject;
}

export { simulatedMicrosoftAddress };

/**
 * One Graph call answered by a connector's fake, restored from the connection's state: the answer,
 * and the new state only when the call changed it.
 */
export async function answerFromFake(
  fake: {
    fetch: (
      url: string,
      init?: { method?: string; headers?: Record<string, string>; body?: string },
    ) => Promise<HttpResponseLike>;
  },
  snapshot: () => unknown,
  req: SimulatedRequest,
): Promise<SimulatedAnswer> {
  const before = JSON.stringify(snapshot());
  const res = await fake.fetch(req.url, {
    method: req.method,
    headers: req.headers,
    ...(req.body !== undefined ? { body: req.body } : {}),
  });
  const text = await res.text();
  const after = snapshot();
  const headers: Record<string, string> = {};
  const type = res.headers.get("content-type");
  if (type) headers["content-type"] = type;
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as unknown) : undefined,
    headers,
    ...(JSON.stringify(after) !== before ? { state: after as JsonObject } : {}),
  };
}
