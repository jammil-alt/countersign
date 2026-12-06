import { describe, expect, it } from "vitest";
import { ClientHandleInput } from "./sloan-reach";

describe("ClientHandleInput", () => {
  it("lower-cases and trims", () => {
    expect(ClientHandleInput.parse({ handle: " Acme-2 " })).toEqual({ handle: "acme-2" });
  });
  it("refuses what the database refuses", () => {
    for (const bad of ["", "-a", "a-", "a_b", "abc123", "abcdef12", "r", "sloan", "a".repeat(25)]) {
      expect(ClientHandleInput.safeParse({ handle: bad }).success, bad).toBe(false);
    }
    expect(ClientHandleInput.safeParse({ handle: "abcdefg" }).success).toBe(true);
    expect(ClientHandleInput.safeParse({ handle: "acme", extra: 1 }).success).toBe(false);
  });
});
