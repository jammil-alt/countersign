// A website's logo for its card (owner, 2026-12-02): the icon the site declares, else its favicon,
// as one small raster image; anything else gives none, and nothing throws.
import type { FetchLike, HttpResponseLike } from "@countersign/connectors";
import { describe, expect, it } from "vitest";
import { iconLinks, siteLogo } from "./logo";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function reply(status: number, type: string, body: Uint8Array | string): HttpResponseLike {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return {
    status,
    ok: status < 400,
    headers: { get: (n) => (n.toLowerCase() === "content-type" ? type : null) },
    text: async () => new TextDecoder().decode(bytes),
    arrayBuffer: async () => bytes.slice().buffer,
  };
}

function site(pages: Record<string, HttpResponseLike>): { fetch: FetchLike; asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    fetch: async (url) => {
      asked.push(url);
      return pages[url] ?? reply(404, "text/plain", "");
    },
  };
}

describe("a website's logo", () => {
  it("reads the icon links a page declares, the touch icon first, never an SVG", () => {
    const html = `<head>
      <link rel="icon" href="/favicon-32.png">
      <link rel="mask-icon" href="/mask.svg">
      <link rel="icon" type="image/svg+xml" href="/icon">
      <link rel="apple-touch-icon" href="https://cdn.airline.test/touch.png">
      <link rel="stylesheet" href="/site.css">
      <link rel="shortcut icon" href="http://plain.airline.test/old.ico">
    </head>`;
    expect(iconLinks(html, "https://www.airline.test/")).toEqual([
      "https://cdn.airline.test/touch.png",
      "https://www.airline.test/favicon-32.png",
    ]);
  });

  it("keeps the declared icon as a data URL", async () => {
    const s = site({
      "https://www.airline.test/": reply(
        200,
        "text/html; charset=utf-8",
        '<link rel="apple-touch-icon" href="/touch.png">',
      ),
      "https://www.airline.test/touch.png": reply(200, "image/png", PNG),
    });
    const logo = await siteLogo("https://www.airline.test/login?next=/", s.fetch);
    expect(logo).toBe(`data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`);
  });

  it("falls back on the favicon, and gives none for anything that isn't a small raster image", async () => {
    const favicon = site({
      "https://www.shop.test/": reply(200, "text/html", "<p>no links</p>"),
      "https://www.shop.test/favicon.ico": reply(200, "image/x-icon", PNG),
    });
    expect(await siteLogo("www.shop.test", favicon.fetch)).toMatch(/^data:image\/x-icon;base64,/);

    const svg = site({
      "https://www.svg.test/": reply(200, "text/html", '<link rel="icon" href="/i.png">'),
      "https://www.svg.test/i.png": reply(200, "image/svg+xml", "<svg onload='x()'/>"),
      "https://www.svg.test/favicon.ico": reply(200, "text/html", "<html>"),
    });
    expect(await siteLogo("https://www.svg.test/", svg.fetch)).toBeNull();

    const big = site({
      "https://www.big.test/": reply(200, "text/html", ""),
      "https://www.big.test/favicon.ico": reply(200, "image/png", new Uint8Array(200_000)),
    });
    expect(await siteLogo("https://www.big.test/", big.fetch)).toBeNull();

    const down: FetchLike = async () => {
      throw new Error("no route");
    };
    expect(await siteLogo("https://www.down.test/", down)).toBeNull();
    expect(await siteLogo("not an address at all", down)).toBeNull();
  });
});
