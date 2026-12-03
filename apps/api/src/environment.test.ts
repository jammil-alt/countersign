import { describe, expect, it } from "vitest";
import { environmentOf } from "./environment";
import { HttpError } from "./http";

describe("environmentOf", () => {
  it("names the three environments, and refuses any other", () => {
    expect(environmentOf({ ENVIRONMENT: "production" })).toBe("production");
    expect(environmentOf({ ENVIRONMENT: " Staging " })).toBe("staging");
    expect(environmentOf({ ENVIRONMENT: "development" })).toBe("development");
    for (const ENVIRONMENT of [undefined, "", "prod", "preview"]) {
      expect(() => environmentOf({ ENVIRONMENT })).toThrow(HttpError);
    }
  });
});
