// @vitest-environment node
// Owner, 2026-11-30: cards kept turning up with their content against the border, because padding
// was something each screen had to remember (`pad`, or `p-4`/`p-5` on the card, or nothing). A
// Card pads its body by default; a table or a list of rows that pads itself says `flush`, a small
// card in a grid says `compact`. This test keeps it one way: no card is padded with utility classes.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("..", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return p.endsWith(".tsx") && !p.includes(".test.") ? [p] : [];
  });
}

/** Each `<Card …>` opening tag in a source, as text. */
function cardTags(source: string): string[] {
  const out: string[] = [];
  const re = /<Card\b/g;
  let m: RegExpExecArray | null = re.exec(source);
  while (m) {
    let depth = 0;
    let i = m.index + 5;
    for (; i < source.length; i++) {
      const c = source[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push(source.slice(m.index, i + 1));
    m = re.exec(source);
  }
  return out;
}

const PADDING = /\b(?:[a-z-]+:)*-?(?:p|px|py|pt|pb|pl|pr)-\d/;

describe("cards pad their own body", () => {
  it("no card is padded with utility classes on the card itself", () => {
    const bad: string[] = [];
    for (const file of files(SRC)) {
      for (const tag of cardTags(readFileSync(file, "utf8"))) {
        const className = /className=(?:"([^"]*)"|\{([^}]*)\})/.exec(tag);
        const value = className?.[1] ?? className?.[2] ?? "";
        if (PADDING.test(value)) bad.push(`${file.slice(SRC.length)}: ${value}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
