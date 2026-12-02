// A website's logo for its card on Connectors (owner, 2026-12-02: "pulls the logo from the site and
// brands the card"). Best effort and never in the way: when a client adds its own website, our code
// reads the site's home page for the icon it declares (the larger touch icon first, then its icon),
// else `/favicon.ico`, and keeps one small raster image as a `data:` URL on the login. Nothing is
// typed or sent; a site that answers slowly or with anything else gives no logo, and the card shows
// the site's initials.

import { type FetchLike, type HttpResponseLike, timeoutSignal } from "@countersign/connectors";
import { SITE_LOGO_MAX, SiteLogo } from "@countersign/core";

/** The whole look, page and image together. */
const LOOK_MS = 5_000;
/** The most of the home page read for its icon links. */
const PAGE_MAX = 256 * 1024;
/** The most an image may weigh before it is turned into a data URL. */
const IMAGE_MAX = Math.floor((SITE_LOGO_MAX - 64) * 0.75);

const IMAGE_TYPES: Record<string, string> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/gif": "image/gif",
  "image/webp": "image/webp",
  "image/x-icon": "image/x-icon",
  "image/vnd.microsoft.icon": "image/vnd.microsoft.icon",
};

/** The icon links a page declares, the larger touch icon first; never an SVG. */
export function iconLinks(html: string, base: string): string[] {
  const found: { href: string; rank: number }[] = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    const href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (!href || /\.svg(\?|#|$)/i.test(href) || /image\/svg/i.test(tag)) continue;
    const rank = rel.includes("apple-touch-icon")
      ? 0
      : /(^|\s)(shortcut\s+)?icon(\s|$)/.test(rel)
        ? 1
        : -1;
    if (rank < 0) continue;
    try {
      const url = new URL(href.replace(/&amp;/g, "&"), base);
      if (url.protocol === "https:") found.push({ href: url.toString(), rank });
    } catch {
      // Not an address: skipped.
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.href);
}

/** Bytes as base64, in chunks (a large spread overflows the call stack). */
function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** A response's body, up to `max` bytes; null when it is longer. */
async function readUpTo(res: HttpResponseLike, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > max || !res.arrayBuffer) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.length > max ? null : buf;
}

/** The site's logo as a `data:` URL, or null. Never throws. */
export async function siteLogo(address: string, fetcher: FetchLike): Promise<string | null> {
  const signal = timeoutSignal(LOOK_MS);
  try {
    const start = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
    const home = `https://${start.hostname}/`;
    const candidates: string[] = [];
    try {
      const page = await fetcher(home, { signal, headers: { accept: "text/html" } });
      if (page.ok && (page.headers.get("content-type") ?? "").includes("html")) {
        const body = await readUpTo(page, PAGE_MAX);
        if (body) candidates.push(...iconLinks(new TextDecoder().decode(body), home));
      }
    } catch {
      // No page: the usual favicon may still answer.
    }
    candidates.push(`https://${start.hostname}/favicon.ico`);
    for (const url of [...new Set(candidates)].slice(0, 3)) {
      try {
        const res = await fetcher(url, { signal, headers: { accept: "image/*" } });
        const type =
          IMAGE_TYPES[(res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? ""];
        if (!res.ok || !type) continue;
        const bytes = await readUpTo(res, IMAGE_MAX);
        if (!bytes || bytes.length === 0) continue;
        const logo = SiteLogo.safeParse(`data:${type};base64,${base64(bytes)}`);
        if (logo.success) return logo.data;
      } catch {
        // This one failed: the next.
      }
    }
  } catch {
    // Not an address, or out of time.
  }
  return null;
}
