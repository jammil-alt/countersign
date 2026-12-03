// Which Mezonas environment this Worker is (wrangler.jsonc's ENVIRONMENT): production, staging,
// or development (a local Worker and the tests). The agent copy tool reads it to know which side
// of a send-up it is on.

import { HttpError } from "./http";

export type Environment = "production" | "staging" | "development";

const KNOWN: ReadonlySet<string> = new Set<Environment>(["production", "staging", "development"]);

/** This Worker's environment; an empty or unknown ENVIRONMENT is a misconfiguration (500). */
export function environmentOf(env: { ENVIRONMENT?: string | undefined }): Environment {
  const name = env.ENVIRONMENT?.trim().toLowerCase() ?? "";
  if (!KNOWN.has(name)) {
    throw new HttpError(500, "unknown_environment", "this Worker's ENVIRONMENT isn't one we know");
  }
  return name as Environment;
}
