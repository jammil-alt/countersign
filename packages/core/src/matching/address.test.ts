import { describe, expect, it } from "vitest";
import { addressKey, addressParts, sameAddress } from "./address";

describe("an address as a key", () => {
  it("standardizes directions and suffixes, drops the unit, keeps five ZIP digits", () => {
    expect(addressKey("8846 North Harbor Avenue, Colorado Springs, CO 80920-1234")).toEqual({
      number: "8846",
      street: "n harbor ave",
      city: "colorado springs",
      state: "CO",
      zip: "80920",
    });
    expect(
      addressKey({
        street: "4400 Alpha Road, Suite 300",
        city: "Dallas",
        state: "tx",
        zip: "75244",
      }),
    ).toMatchObject({ number: "4400", street: "alpha rd", state: "TX" });
    expect(addressKey("2644 W Church Hwy #12").street).toBe("w church hwy");
    expect(addressKey("9392 West Liberty Parkway").street).toBe("w liberty pkwy");
  });

  it("agrees on the same site written two ways, and not on a different one", () => {
    const k = (v: string) => addressKey(v);
    expect(
      sameAddress(
        k("8846 North Harbor Avenue, Colorado Springs, CO 80920"),
        k("8846 N. Harbor Ave., 80920"),
      ),
    ).toBe(true);
    expect(
      sameAddress(k("4686 Lamar Road, Oakland, CA 94640"), k("4686 Lamar Rd, Oakland, CA")),
    ).toBe(true);
    // Another house number, another ZIP, or no place at all: not the same site.
    expect(
      sameAddress(k("4686 Lamar Road, Oakland, CA 94640"), k("4479 Lamar Dr, Oakland, CA 94699")),
    ).toBe(false);
    expect(
      sameAddress(
        k("3660 Liberty Blvd, Lubbock, TX 79432"),
        k("3660 Liberty Blvd, Lubbock, TX 79433"),
      ),
    ).toBe(false);
    expect(sameAddress(k("3660 Liberty Blvd"), k("3660 Liberty Blvd"))).toBe(false);
  });

  it("splits a one-line address into its parts", () => {
    expect(addressParts("1222 Elm Ave, El Paso, TX 79909")).toEqual({
      street: "1222 Elm Ave",
      city: "El Paso",
      state: "TX",
      zip: "79909",
    });
    expect(addressParts("1222 Elm Ave")).toEqual({ street: "1222 Elm Ave" });
  });
});
