import { describe, expect, it } from "vitest";
import { firstNameOf } from "./inbound";

describe("the sender's first name", () => {
  it("is the first word of their name, or 'there' when we only have an address", () => {
    expect(firstNameOf("Jammil Doe")).toBe("Jammil");
    expect(firstNameOf("  Ana  ")).toBe("Ana");
    expect(firstNameOf("ap@vendor.example")).toBe("there");
    expect(firstNameOf(null)).toBe("there");
  });
});
