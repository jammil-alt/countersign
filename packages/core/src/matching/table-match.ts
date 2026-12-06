// Match to a table (docs/plan.md §1.256): each item (a work order, an expense) found in a table
// the client keeps (an asset list read from a Google Sheet or a file), by keys built the same way
// on both sides: the serial number, else the site's address and the model, then an asset tag when
// a site has two of the model. One row or none: two rows a key can't tell apart, or none, go to a
// person with the closest rows. Pure; no model; the same every time.

import { type AddressParts, addressKey, sameAddress } from "./address";

/** Where each key is on an item (dotted paths) and in the table (column headers). */
export interface TableMatchKeys {
  /** The item's serial, and the table's serial column. */
  serial?: { item: string; table: string } | null;
  /**
   * The item's address (an object with street, city, state, zip, or one line), and the table's
   * address columns: one column holding the whole address, or street, city, state and ZIP.
   */
  address?: { item: string; table: string[] } | null;
  /** The item's model and the table's model column. */
  model?: { item: string; table: string } | null;
  /** The item's asset tag and the table's, to tell two of a model at one site apart. */
  tag?: { item: string; table: string } | null;
  /** Model names that are the same model ("SS84" and "SelfServ 84"), in groups. */
  aliases?: readonly (readonly string[])[];
}

export type TableRow = Record<string, unknown>;

export interface TableMatched<I> {
  item: I;
  row: TableRow;
  /** The row's place in the table, 1 for its first row of data. */
  rowNo: number;
  by: "serial" | "serial_transposed" | "address_model" | "address_model_tag";
}

export interface TableUnmatched<I> {
  item: I;
  reason: string;
  /** Rows at the same site (or with the same model), at most five, for the person deciding. */
  candidates: { rowNo: number; row: TableRow }[];
}

export interface TableMatchResult<I> {
  matched: TableMatched<I>[];
  unmatched: TableUnmatched<I>[];
}

/** A grid with its header row (a sheet's cells) as rows of named fields; rows of fields as is. */
export function tableRows(table: readonly unknown[]): TableRow[] {
  const [first] = table;
  if (!Array.isArray(first))
    return table.filter((r): r is TableRow => !!r && typeof r === "object");
  const headers = first.map((h) => String(h ?? "").trim());
  return table.slice(1).flatMap((r) => {
    if (!Array.isArray(r)) return [];
    const row: TableRow = {};
    headers.forEach((h, i) => {
      if (h) row[h] = r[i] ?? null;
    });
    return Object.values(row).some((v) => v !== null && String(v).trim() !== "") ? [row] : [];
  });
}

/** A value at a dotted path ("site.street"). */
export function itemValue(item: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((v, k) => {
    const o = jsonText(v);
    return o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined;
  }, item);
}

/**
 * A field Read table gave as JSON text (a .json file's nested object or list) as its value;
 * anything else as it is.
 */
export function jsonText(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return v;
  try {
    return JSON.parse(t);
  } catch {
    return v;
  }
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const compact = (v: unknown) =>
  text(v)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
/** A table's column by its header, case and spacing aside. */
const column = (row: TableRow, header: string) => {
  const want = compact(header);
  const key = Object.keys(row).find((k) => compact(k) === want);
  return key === undefined ? undefined : row[key];
};

/** A model's key: letters and digits, lower case, and the first name of its alias group. */
function modelKey(v: unknown, aliases: readonly (readonly string[])[]): string {
  const m = compact(v);
  if (!m) return "";
  const group = aliases.find((g) => g.some((a) => compact(a) === m));
  return group ? compact(group[0]) : m;
}

function itemAddress(raw: unknown): string | AddressParts | null {
  const v = jsonText(raw);
  if (typeof v === "string") return v.trim() ? v : null;
  // A site with a city but no street (an invoice that prints only the city) is no address.
  if (v && typeof v === "object" && typeof (v as AddressParts).street === "string") {
    return (v as AddressParts).street.trim() ? (v as AddressParts) : null;
  }
  return null;
}

// DECISION: a table's address is one column (a whole address) or four (street, city, state, ZIP,
// in that order; a missing one is left out).
function rowAddress(row: TableRow, columns: readonly string[]): string | AddressParts | null {
  if (columns.length === 1) return itemAddress(text(column(row, columns[0] as string)));
  const [street, city, state, zip] = columns.map((c) => text(column(row, c)));
  return street ? { street, city: city || null, state: state || null, zip: zip || null } : null;
}

/** Matches each item to one row of the table, by the keys. */
export function matchTable<I>(
  items: readonly I[],
  table: readonly unknown[],
  keys: TableMatchKeys,
): TableMatchResult<I> {
  const rows = tableRows(table).map((row, i) => ({ row, rowNo: i + 1 }));
  const aliases = keys.aliases ?? [];
  const prepared = rows.map((r) => ({
    ...r,
    serial: keys.serial ? compact(column(r.row, keys.serial.table)) : "",
    address: keys.address
      ? (() => {
          const a = rowAddress(r.row, keys.address.table);
          return a ? addressKey(a) : null;
        })()
      : null,
    model: keys.model ? modelKey(column(r.row, keys.model.table), aliases) : "",
    tag: keys.tag ? compact(column(r.row, keys.tag.table)) : "",
  }));
  const out: TableMatchResult<I> = { matched: [], unmatched: [] };
  const few = (list: typeof prepared) => list.slice(0, 5).map(({ row, rowNo }) => ({ row, rowNo }));
  for (const item of items) {
    // 1. The serial number, when both sides have one.
    const serial = keys.serial ? compact(itemValue(item, keys.serial.item)) : "";
    if (serial) {
      const hits = prepared.filter((r) => r.serial === serial);
      if (hits.length === 1 && hits[0]) {
        out.matched.push({ item, row: hits[0].row, rowNo: hits[0].rowNo, by: "serial" });
        continue;
      }
      if (hits.length > 1) {
        out.unmatched.push({
          item,
          reason: `${hits.length} rows have serial ${serial}`,
          candidates: few(hits),
        });
        continue;
      }
    }
    // 1b. A serial with two neighbouring characters swapped (DN21B030742 for DN21B300742), when
    // exactly one row's is.
    // DECISION (owner's answer key, 2026-12-02): a transposition is a typing slip the key matches;
    // anything looser (a wrong or missing character) is left to the address, then to a person.
    if (serial) {
      const near = prepared.filter((r) => r.serial && transposed(serial, r.serial));
      if (near.length === 1 && near[0]) {
        out.matched.push({ item, row: near[0].row, rowNo: near[0].rowNo, by: "serial_transposed" });
        continue;
      }
    }
    // 2. The site's address, then the model there.
    const a = keys.address ? itemAddress(itemValue(item, keys.address.item)) : null;
    if (!a) {
      out.unmatched.push({
        item,
        reason: serial
          ? `no row has serial ${serial}, and the item has no address`
          : "the item has neither a serial nor an address",
        candidates: [],
      });
      continue;
    }
    const at = addressKey(a);
    const site = prepared.filter((r) => r.address && sameAddress(at, r.address));
    if (site.length === 0) {
      const street = prepared.filter(
        (r) => r.address?.number === at.number && r.address?.street === at.street,
      );
      out.unmatched.push({
        item,
        reason: `no row is at ${typeof a === "string" ? a : a.street}${serial ? ` (and none has serial ${serial})` : ""}`,
        candidates: few(street),
      });
      continue;
    }
    const model = keys.model ? modelKey(itemValue(item, keys.model.item), aliases) : "";
    const same = model ? site.filter((r) => r.model === model) : site;
    if (same.length === 1 && same[0]) {
      out.matched.push({ item, row: same[0].row, rowNo: same[0].rowNo, by: "address_model" });
      continue;
    }
    if (same.length === 0) {
      out.unmatched.push({
        item,
        reason: `the site has ${site.length} row${site.length === 1 ? "" : "s"}, none of model ${text(itemValue(item, keys.model?.item ?? ""))}`,
        candidates: few(site),
      });
      continue;
    }
    // 3. Two of the model at one site: the asset tag tells them apart.
    const tag = keys.tag ? compact(itemValue(item, keys.tag.item)) : "";
    const tagged = tag ? same.filter((r) => r.tag === tag) : [];
    if (tagged.length === 1 && tagged[0]) {
      out.matched.push({
        item,
        row: tagged[0].row,
        rowNo: tagged[0].rowNo,
        by: "address_model_tag",
      });
      continue;
    }
    out.unmatched.push({
      item,
      reason: `${same.length} rows at the site are model ${text(itemValue(item, keys.model?.item ?? ""))}${tag ? `, none with asset tag ${tag}` : ", and the item names no asset tag"}`,
      candidates: few(same),
    });
  }
  return out;
}

/** Whether b is a with exactly one pair of neighbouring characters swapped. */
export function transposed(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false;
  const diff: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
  const [i, j] = diff;
  return diff.length === 2 && i !== undefined && j === i + 1 && a[i] === b[j] && a[j] === b[i];
}

/** "SS84=SelfServ 84; DN250V=DN Series 250V" as alias groups. */
export function aliasGroups(v: string | null | undefined): string[][] {
  return (v ?? "")
    .split(/[;\n]/)
    .map((g) =>
      g
        .split("=")
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .filter((g) => g.length > 1);
}
