import { describe, expect, it } from "vitest";
import { fileAsText } from "./route-tools";

describe("fileAsText", () => {
  const bytes = (s: string) => new TextEncoder().encode(s);

  it("answers a JSON file as JSON and an HTML file as text, never as bytes", () => {
    expect(
      fileAsText({
        filename: "run.json",
        contentType: "application/json; charset=utf-8",
        bytes: bytes('{"run":{"id":"r1"},"steps":[]}'),
      }),
    ).toEqual({
      filename: "run.json",
      contentType: "application/json; charset=utf-8",
      content: { run: { id: "r1" }, steps: [] },
    });
    expect(
      fileAsText({
        filename: "run.html",
        contentType: "text/html; charset=utf-8",
        bytes: bytes("<h1>Run</h1>"),
      }),
    ).toEqual({
      filename: "run.html",
      contentType: "text/html; charset=utf-8",
      text: "<h1>Run</h1>",
    });
  });

  it("leaves any other answer as it is", () => {
    const out = { items: [{ id: "a" }] };
    expect(fileAsText(out)).toBe(out);
    expect(fileAsText(null)).toBeNull();
  });
});
