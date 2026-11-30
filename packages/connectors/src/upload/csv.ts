// A small RFC 4180 CSV reader for purchase exports: quoted fields, doubled quotes, CRLF or LF, a
// UTF-8 BOM. Bank and card exports are a few thousand rows at most, so the whole file is read.
// Read table also reads exports that separate cells with a semicolon, a tab or a bar
// (`csvDelimiter`), and files saved as Windows-1252 rather than UTF-8 (`csvText`).

import { strFromU8 } from "fflate";

export class CsvError extends Error {
  override name = "CsvError";
}

/**
 * Rows of cells; blank lines are dropped, unless `keepBlankLines` (Read table, docs/plan.md
 * §1.164), so a row's place is the file's line number (a quoted line break aside).
 */
export function parseCsv(
  text: string,
  options: { keepBlankLines?: boolean; delimiter?: CsvDelimiter } = {},
): string[][] {
  const sep = options.delimiter ?? ",";
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(cell);
    cell = "";
    if (options.keepBlankLines || row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const ch = src[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      endRow();
    } else {
      cell += ch;
    }
    i += 1;
  }
  if (quoted) throw new CsvError("a quoted field is never closed");
  if (cell !== "" || row.length > 0) endRow();
  return rows;
}

export const CSV_DELIMITERS = [",", ";", "\t", "|"] as const;
export type CsvDelimiter = (typeof CSV_DELIMITERS)[number];

/**
 * The character a CSV separates its cells with: of a comma, a semicolon, a tab and a bar, the one
 * that splits the first lines (up to 10, outside quotes) into the same number of cells, two or
 * more; the most cells wins, a comma on a tie or when none does.
 */
// DECISION: a European export writes `1.234,56;…`; a comma that also splits it does so unevenly,
// so the even split decides, not the count.
export function csvDelimiter(text: string): CsvDelimiter {
  const lines: string[] = [];
  let line = "";
  let quoted = false;
  for (const ch of text.replace(/^\uFEFF/, "")) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && (ch === "\n" || ch === "\r")) {
      if (line.trim() !== "") lines.push(line);
      line = "";
      if (lines.length >= 10) break;
      continue;
    }
    line += ch;
  }
  if (line.trim() !== "" && lines.length < 10) lines.push(line);
  let best: CsvDelimiter = ",";
  let bestCells = 1;
  for (const d of CSV_DELIMITERS) {
    const counts = lines.map((l) => {
      let n = 1;
      let q = false;
      for (const ch of l) {
        if (ch === '"') q = !q;
        else if (!q && ch === d) n += 1;
      }
      return n;
    });
    const first = counts[0] ?? 1;
    if (first >= 2 && counts.every((n) => n === first) && first > bestCells) {
      best = d;
      bestCells = first;
    }
  }
  return best;
}

// Windows-1252's characters at 0x80–0x9F (the rest of the byte range is Latin-1's own).
const CP1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";

/**
 * A CSV file's bytes as text: UTF-8 (a BOM dropped), or, when they aren't UTF-8, Windows-1252,
 * which older accounting systems and Excel on Windows save in.
 */
export function csvText(bytes: Uint8Array): string {
  if (isUtf8(bytes)) return strFromU8(bytes).replace(/^\uFEFF/, "");
  let out = "";
  for (const b of bytes) {
    out += b >= 0x80 && b <= 0x9f ? (CP1252[b - 0x80] as string) : String.fromCharCode(b);
  }
  return out;
}

/** Whether bytes are well-formed UTF-8 (no overlong forms checked: a CSV's text, not a guard). */
function isUtf8(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i] as number;
    const extra =
      b < 0x80
        ? 0
        : b >= 0xc2 && b < 0xe0
          ? 1
          : b >= 0xe0 && b < 0xf0
            ? 2
            : b >= 0xf0 && b < 0xf5
              ? 3
              : -1;
    if (extra < 0) return false;
    for (let k = 1; k <= extra; k++) {
      const c = bytes[i + k];
      if (c === undefined || (c & 0xc0) !== 0x80) return false;
    }
    i += extra + 1;
  }
  return true;
}

/** A cell as CSV: quoted when it holds a comma, a quote or a line break. */
function csvField(cell: string): string {
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

/**
 * Rows of cells as RFC 4180 CSV, CRLF line ends. `text` marks the cells written from text: one
 * that starts as a formula would (`=`, `+`, `-`, `@`) gets a leading `'`, so a spreadsheet opening
 * the file never runs it.
 */
// DECISION (§1.164): the guard is on text cells only; numbers and amounts are written as they are.
export function writeCsv(rows: readonly (readonly { value: string; text: boolean }[])[]): string {
  return rows
    .map((row) =>
      row
        .map((c) => csvField(c.text && /^[=+\-@\t\r]/.test(c.value) ? `'${c.value}` : c.value))
        .join(","),
    )
    .map((line) => `${line}\r\n`)
    .join("");
}
