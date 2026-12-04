import { describe, expect, it } from "vitest";
import { type PickedTester, testPeopleBody, testPeopleReady } from "./TestPeoplePicker";

// Owner, 2026-12-04: an external person goes to the run only with their own tick.
describe("Try it's test people", () => {
  const dana: PickedTester = {
    key: "p:c-1",
    pick: { personId: "c-1" },
    name: "Dana Whitfield",
    address: "dana@ridgeline.co",
    external: true,
    confirmed: false,
  };
  const me: PickedTester = {
    key: "o:me@realmail.co:",
    pick: { email: "me@realmail.co" },
    name: "me@realmail.co",
    address: "me@realmail.co",
    external: false,
    confirmed: false,
  };

  it("isn't ready until every external person is ticked", () => {
    expect(testPeopleReady([me])).toBe(true);
    expect(testPeopleReady([me, dana])).toBe(false);
    expect(testPeopleReady([me, { ...dana, confirmed: true }])).toBe(true);
  });

  it("sends the tick with the person it was given for only", () => {
    expect(testPeopleBody([me, { ...dana, confirmed: true }])).toEqual([
      { email: "me@realmail.co" },
      { personId: "c-1", confirmExternal: true },
    ]);
    expect(testPeopleBody([dana])).toEqual([{ personId: "c-1" }]);
  });
});
