// The Sales area's keys in one spelling (docs/plan.md §1.164 "The match"), for a synced record and
// for a row alike, so the same person or company reads the same from both: email lowercased, phone
// in E.164, the website's domain (or the email's, when it isn't a free mail service's), company and
// person names as lowercase words with the noise dropped. Pure: no I/O. A value that doesn't read
// as its kind is no key (null), never a guess.

import { FREE_MAIL_DOMAINS, normalizeSignupPhone } from "@countersign/core";

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]{1,63})+$/;
const HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Text as words: no accents, lowercase, `&` as "and", punctuation as spaces, one space between. */
export function words(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** An email address, lowercased; null when it isn't one. */
// DECISION: no provider-specific folding (Gmail's dots and `+tags`): two spellings a mail service
// may deliver to the same box are still two keys, so an exact email never joins two people.
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw
    .trim()
    .replace(/^mailto:/i, "")
    .toLowerCase();
  return v.length <= 254 && EMAIL_RE.test(v) ? v : null;
}

/** A phone number in E.164; null when it isn't one. An extension is dropped. */
// DECISION: core's sign-up reading (international form, or a 10-digit US or Canadian number as +1),
// applied to records and rows alike, so both sides of a match read a number the same way. A number
// without its country that isn't North American is no key.
export function normalizeCrmPhone(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  // DECISION: the length is checked before any pattern runs, and the extension is cut without a
  // leading `\s*` (which, anchored at the end, takes quadratic time on a long run of spaces in
  // text that comes from a client's CRM); what it leaves is trimmed after.
  const trimmed = String(raw).trim();
  if (trimmed.length > 60) return null;
  const v = trimmed.replace(/(?:ext\.?|extension|x|#)\s*\d{1,6}$/i, "").trimEnd();
  if (!/\d/.test(v) || v.length > 40) return null;
  return normalizeSignupPhone(v);
}

// The free mail services moved to core: reach-out replies read them too (docs/plan.md §1.194).
export { FREE_MAIL_DOMAINS };

/** A website's host without `www.`; null when it isn't one. */
export function websiteDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let v = raw.trim().toLowerCase();
  if (!v || v.length > 500) return null;
  v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  v = v.split(/[/?#]/)[0] ?? "";
  v = v
    .replace(/^[^@]*@/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  v = v.replace(/^www\d?\./, "");
  return HOST_RE.test(v) ? v : null;
}

/** The company's domain: its website's, else its email's unless that is a free mail service's. */
export function companyDomain(input: { website?: unknown; email?: unknown }): string | null {
  const site = websiteDomain(input.website);
  if (site) return site;
  const email = normalizeEmail(input.email);
  const host = email?.split("@")[1]?.replace(/^www\./, "") ?? null;
  return host && !FREE_MAIL_DOMAINS.has(host) ? host : null;
}

/** Legal forms at the end of a company's name: "Acme Corp." and "ACME Corporation" are one name. */
const COMPANY_SUFFIXES = new Set([
  "inc",
  "incorporated",
  "llc",
  "llp",
  "lp",
  "ltd",
  "limited",
  "corp",
  "corporation",
  "co",
  "company",
  "plc",
  "pllc",
  "pc",
  "pa",
  "gmbh",
  "ag",
  "sa",
  "srl",
  "bv",
  "nv",
  "pty",
  "group",
]);

/**
 * Short forms of the words in business names, as lenders, filing services and data vendors print
 * them ("Williams Bros Const Co", "C I Const Svc Inc"), read as the whole word on both sides.
 */
// DECISION: only words that mean one thing in a company's name (owner, 2026-12-04: UCC filings);
// a short form that could be a name of its own ("Ace", "Pro") stays as written.
const COMPANY_WORDS: Readonly<Record<string, string>> = {
  const: "construction",
  constr: "construction",
  cnstr: "construction",
  svc: "services",
  svcs: "services",
  serv: "services",
  service: "services",
  matl: "materials",
  matls: "materials",
  mtrl: "materials",
  material: "materials",
  bros: "brothers",
  bro: "brothers",
  mfg: "manufacturing",
  equip: "equipment",
  eqpt: "equipment",
  eqp: "equipment",
  intl: "international",
  natl: "national",
  dev: "development",
  devel: "development",
  mgmt: "management",
  mgt: "management",
  assoc: "associates",
  assocs: "associates",
  ent: "enterprises",
  ents: "enterprises",
  enterprise: "enterprises",
  contr: "contractors",
  contrs: "contractors",
  contractor: "contractors",
  engr: "engineering",
  engrg: "engineering",
  excav: "excavating",
  exc: "excavating",
  ind: "industries",
  inds: "industries",
  indus: "industries",
  industry: "industries",
  prod: "products",
  prods: "products",
  product: "products",
  trkg: "trucking",
  trk: "trucking",
  util: "utilities",
  utils: "utilities",
  utility: "utilities",
  hldgs: "holdings",
  hldg: "holdings",
  holding: "holdings",
  sys: "systems",
  system: "systems",
  tech: "technologies",
  technology: "technologies",
  amer: "america",
  ctr: "center",
  ctrs: "centers",
  mtn: "mountain",
  mt: "mount",
};

/**
 * A company's name as lowercase words, its legal form and a leading "the" dropped, short forms
 * read whole and initials joined ("C I Const Svc Inc" is "ci construction services").
 */
// DECISION: "group" counts as a legal form here: "Acme Group" and "Acme" are written for one
// company far more often than for two, and the rest of the row (a person, a deal, an email)
// still has to agree before anything matches.
export function normalizeCompany(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const tokens = words(raw).split(" ").filter(Boolean);
  if (tokens[0] === "the" && tokens.length > 1) tokens.shift();
  // "L.L.C." reads as "l l c": joined back before the suffixes go.
  const joined: string[] = [];
  for (const t of tokens) {
    const last = joined[joined.length - 1];
    if (t.length === 1 && last !== undefined && /^[a-z]+$/.test(last) && last.length < 4) {
      const candidate = `${last}${t}`;
      if ([...COMPANY_SUFFIXES].some((s) => s.startsWith(candidate))) {
        joined[joined.length - 1] = candidate;
        continue;
      }
    }
    joined.push(t);
  }
  while (joined.length > 1 && COMPANY_SUFFIXES.has(joined[joined.length - 1] ?? "")) joined.pop();
  // Initials in a row are one word: "C I", "A B C". Then short forms read whole.
  const read: string[] = [];
  let initials = false;
  for (const t of joined) {
    const letter = /^[a-z]$/.test(t);
    if (letter && initials && read.length > 0) {
      read[read.length - 1] += t;
      continue;
    }
    read.push(COMPANY_WORDS[t] ?? t);
    initials = letter;
  }
  const out = read.join(" ");
  return out || null;
}

const HONORIFICS = new Set(["mr", "mrs", "ms", "miss", "mx", "dr", "prof", "sir", "madam"]);
const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "md", "esq", "cpa", "dds"]);

/**
 * A person's name as lowercase words, first name first: "Doe, Jane" and "Ms. Jane Doe" are
 * "jane doe". Honorifics and suffixes are dropped.
 */
export function normalizePerson(
  raw: unknown,
  parts?: { first?: unknown; last?: unknown },
): string | null {
  let text = "";
  const first = typeof parts?.first === "string" ? parts.first.trim() : "";
  const last = typeof parts?.last === "string" ? parts.last.trim() : "";
  if (first || last) text = `${first} ${last}`;
  else if (typeof raw === "string") {
    const comma = raw.split(",");
    // "Doe, Jane": the part after the comma is the first name, unless it is only a suffix.
    if (comma.length === 2 && !NAME_SUFFIXES.has(words(comma[1] ?? ""))) {
      text = `${comma[1]} ${comma[0]}`;
    } else text = raw;
  }
  const tokens = words(text)
    .split(" ")
    .filter((t) => t && !HONORIFICS.has(t) && !NAME_SUFFIXES.has(t));
  const out = tokens.join(" ");
  return out || null;
}

/** A deal's name as lowercase words. */
export function normalizeDeal(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const out = words(raw);
  return out || null;
}

/**
 * A D-U-N-S number as its nine digits; null when it isn't one. A spreadsheet that stored it as a
 * number lost its leading zeros ("7399199" is "007399199"), so a shorter run of digits is padded.
 */
// DECISION: 5 to 9 digits, dashes and spaces ignored. A number under 5 digits is more likely a
// stray value than a D-U-N-S, and all zeros is a placeholder, never a key.
export function normalizeDuns(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const v = String(raw).trim();
  if (v.length > 20 || !/^[0-9][0-9 -]*$/.test(v)) return null;
  const digits = v.replace(/[ -]/g, "");
  if (digits.length < 5 || digits.length > 9 || /^0+$/.test(digits)) return null;
  return digits.padStart(9, "0");
}

/** USPS street suffixes and directions, as the post office abbreviates them. */
const STREET_WORDS: Readonly<Record<string, string>> = {
  street: "st",
  avenue: "ave",
  av: "ave",
  road: "rd",
  drive: "dr",
  boulevard: "blvd",
  lane: "ln",
  court: "ct",
  circle: "cir",
  place: "pl",
  parkway: "pkwy",
  highway: "hwy",
  hiway: "hwy",
  freeway: "fwy",
  expressway: "expy",
  terrace: "ter",
  trail: "trl",
  way: "way",
  square: "sq",
  loop: "loop",
  center: "ctr",
  centre: "ctr",
  plaza: "plz",
  point: "pt",
  crossing: "xing",
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  northeast: "ne",
  northwest: "nw",
  southeast: "se",
  southwest: "sw",
  interstate: "i",
};

/** Words that start a unit ("Suite 200", "#200", "Bldg B"): kept as "unit <id>". */
const UNIT_WORDS = new Set([
  "suite",
  "ste",
  "unit",
  "apt",
  "apartment",
  "bldg",
  "building",
  "rm",
  "room",
  "fl",
  "floor",
]);

/**
 * A street address as one key: "<number> <street words, abbreviated> [unit <id>] <zip5>", so
 * "2475 Lakeside Drive, Suite 200" in 88007-1234 and "2475 LAKESIDE DR STE 200" in 88007 read the
 * same. A PO box reads "po box <n> <zip5>". Null without a house number (or box) and a five-digit
 * ZIP: a street name alone joins strangers.
 */
// DECISION: the city and state are left out: the ZIP already says where, and cities are spelled
// many ways ("Ft Worth"). A rural route or a street with no number is no key; the name and the
// text search still find it.
export function normalizeAddress(street: unknown, zip: unknown): string | null {
  if (typeof street !== "string" || street.length > 300) return null;
  const zip5 = /^\s*(\d{5})(?:[ -]?\d{4})?\s*$/.exec(
    typeof zip === "number" ? String(zip).padStart(5, "0") : typeof zip === "string" ? zip : "",
  )?.[1];
  if (!zip5) return null;
  const raw = street.replace(/#\s*/g, " unit ");
  // "P O Box 12", "PO Box 12", "Post Office Box 12"; "Farm to Market Rd 1960" is "FM 1960".
  const joined = words(raw)
    .replace(/^(?:p o|post office) box\b/, "po box")
    .replace(/\bfarm to market(?: road| rd)?\b/g, "fm");
  const box = /^po box ([a-z0-9]+)/.exec(joined);
  if (box) return `po box ${box[1]} ${zip5}`;
  const tokens = joined.split(" ").filter(Boolean);
  const number = tokens[0];
  if (!number || !/^\d+[a-z]?$/.test(number)) return null;
  const out: string[] = [number];
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i] as string;
    if (UNIT_WORDS.has(t)) {
      const id = tokens[i + 1];
      if (id) out.push("unit", id);
      break;
    }
    out.push(STREET_WORDS[t] ?? t);
  }
  return `${out.join(" ")} ${zip5}`.slice(0, 300);
}
