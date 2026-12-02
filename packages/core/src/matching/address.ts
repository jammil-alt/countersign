// A US street address as a key (docs/plan.md §1.256): both sides of a match written the same way,
// so "8846 North Harbor Avenue, Colorado Springs, CO 80920" and "8846 N Harbor Ave, 80920" agree.
// The standard abbreviations of USPS Publication 28 (street suffixes, directions, unit words),
// lower case, punctuation gone, the unit dropped, the ZIP to five digits. Pure and the same every
// time: no service, no model. A typo or a wrong ZIP doesn't agree; that is a person's to settle.

/** Street suffixes, Publication 28 appendix C1: each common form → its standard abbreviation. */
const SUFFIX: Record<string, string> = {
  alley: "aly",
  allee: "aly",
  ally: "aly",
  annex: "anx",
  arcade: "arc",
  avenue: "ave",
  av: "ave",
  aven: "ave",
  avenu: "ave",
  avn: "ave",
  avnue: "ave",
  bayou: "byu",
  beach: "bch",
  bend: "bnd",
  bluff: "blf",
  bottom: "btm",
  boulevard: "blvd",
  boul: "blvd",
  boulv: "blvd",
  branch: "br",
  bridge: "brg",
  brook: "brk",
  bypass: "byp",
  camp: "cp",
  canyon: "cyn",
  cape: "cpe",
  causeway: "cswy",
  center: "ctr",
  centre: "ctr",
  cent: "ctr",
  cntr: "ctr",
  circle: "cir",
  circ: "cir",
  crcl: "cir",
  cliff: "clf",
  club: "clb",
  common: "cmn",
  corner: "cor",
  corners: "cors",
  course: "crse",
  court: "ct",
  courts: "cts",
  cove: "cv",
  creek: "crk",
  crescent: "cres",
  crossing: "xing",
  crossroad: "xrd",
  curve: "curv",
  dale: "dl",
  dam: "dm",
  divide: "dv",
  drive: "dr",
  driv: "dr",
  drv: "dr",
  drives: "drs",
  estate: "est",
  estates: "ests",
  expressway: "expy",
  expr: "expy",
  express: "expy",
  extension: "ext",
  extn: "ext",
  falls: "fls",
  ferry: "fry",
  field: "fld",
  fields: "flds",
  flat: "flt",
  ford: "frd",
  forest: "frst",
  forge: "frg",
  fork: "frk",
  fort: "ft",
  freeway: "fwy",
  freewy: "fwy",
  frway: "fwy",
  garden: "gdn",
  gardens: "gdns",
  gateway: "gtwy",
  glen: "gln",
  green: "grn",
  grove: "grv",
  harbor: "hbr",
  harbour: "hbr",
  haven: "hvn",
  heights: "hts",
  ht: "hts",
  highway: "hwy",
  highwy: "hwy",
  hiway: "hwy",
  hway: "hwy",
  hill: "hl",
  hills: "hls",
  hollow: "holw",
  island: "is",
  junction: "jct",
  key: "ky",
  knoll: "knl",
  lake: "lk",
  lakes: "lks",
  landing: "lndg",
  lane: "ln",
  light: "lgt",
  loaf: "lf",
  lock: "lck",
  lodge: "ldg",
  loop: "loop",
  manor: "mnr",
  meadow: "mdw",
  meadows: "mdws",
  mill: "ml",
  mills: "mls",
  mission: "msn",
  motorway: "mtwy",
  mount: "mt",
  mountain: "mtn",
  orchard: "orch",
  oval: "oval",
  overpass: "opas",
  park: "park",
  parkway: "pkwy",
  parkwy: "pkwy",
  pkway: "pkwy",
  pky: "pkwy",
  pass: "pass",
  pike: "pike",
  pine: "pne",
  pines: "pnes",
  place: "pl",
  plain: "pln",
  plaza: "plz",
  plza: "plz",
  point: "pt",
  port: "prt",
  prairie: "pr",
  ranch: "rnch",
  rapids: "rpds",
  ridge: "rdg",
  river: "riv",
  road: "rd",
  roads: "rds",
  route: "rte",
  row: "row",
  run: "run",
  shoal: "shl",
  shore: "shr",
  shores: "shrs",
  skyway: "skwy",
  spring: "spg",
  springs: "spgs",
  square: "sq",
  sqr: "sq",
  station: "sta",
  statn: "sta",
  stravenue: "stra",
  stream: "strm",
  street: "st",
  strt: "st",
  str: "st",
  streets: "sts",
  summit: "smt",
  terrace: "ter",
  terr: "ter",
  throughway: "trwy",
  trace: "trce",
  track: "trak",
  trafficway: "trfy",
  trail: "trl",
  trails: "trl",
  trailer: "trlr",
  tunnel: "tunl",
  turnpike: "tpke",
  underpass: "upas",
  union: "un",
  valley: "vly",
  viaduct: "via",
  view: "vw",
  village: "vlg",
  ville: "vl",
  vista: "vis",
  walk: "walk",
  way: "way",
  well: "wl",
  wells: "wls",
};

/** Directions, Publication 28 appendix B. */
const DIRECTION: Record<string, string> = {
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  northeast: "ne",
  northwest: "nw",
  southeast: "se",
  southwest: "sw",
};

/** Unit words, Publication 28 appendix C2: the unit and what follows it are dropped. */
const UNIT = new Set([
  "apt",
  "apartment",
  "ste",
  "suite",
  "unit",
  "bldg",
  "building",
  "fl",
  "floor",
  "rm",
  "room",
  "dept",
  "department",
  "spc",
  "space",
  "trlr",
  "lot",
  "pier",
  "slip",
  "hngr",
  "hangar",
  "frnt",
  "rear",
  "lowr",
  "uppr",
  "ofc",
  "office",
  "ph",
  "penthouse",
  "bsmt",
  "basement",
]);

export interface AddressParts {
  street: string;
  city?: string | null | undefined;
  state?: string | null | undefined;
  zip?: string | null | undefined;
}

export interface AddressKey {
  /** The house number, as written ("4400", "12-B"); null when the street has none. */
  number: string | null;
  /** The rest of the street, standardized: "n harbor ave". */
  street: string;
  city: string | null;
  state: string | null;
  /** Five digits; null when none is given. */
  zip: string | null;
}

/** "Fresno, CA 93721" style tails: a two-letter state and an optional ZIP. */
const STATE_ZIP = /^([A-Za-z]{2})\s*(\d{5})?(?:-\d{4})?$/;

/**
 * An address given as one line ("1222 Elm Ave, El Paso, TX 79909") or in parts, split into its
 * street, city, state and ZIP. A one-line address with no commas is taken as the street alone.
 */
export function addressParts(input: string | AddressParts): AddressParts {
  if (typeof input !== "string") return input;
  const parts = input
    .slice(0, 500)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return { street: parts[0] ?? "" };
  const last = parts[parts.length - 1] as string;
  const tail = last.match(STATE_ZIP);
  if (tail) {
    return {
      street: parts[0] as string,
      city: parts.length > 2 ? parts.slice(1, -1).join(" ") : null,
      state: tail[1]?.toUpperCase() ?? null,
      zip: tail[2] ?? null,
    };
  }
  const zipOnly = last.match(/^(\d{5})(?:-\d{4})?$/);
  return {
    street: parts[0] as string,
    city: zipOnly
      ? parts.length > 2
        ? parts.slice(1, -1).join(" ")
        : null
      : parts.slice(1).join(" "),
    zip: zipOnly?.[1] ?? null,
  };
}

const words = (v: string) =>
  v
    .toLowerCase()
    .replace(/#/g, " # ")
    .replace(/[^a-z0-9#\s-]/g, " ")
    .replace(/(?<=[a-z])-|-(?=[a-z])/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** A street standardized: directions and suffixes abbreviated, the unit dropped. */
export function standardStreet(street: string): { number: string | null; street: string } {
  const w = words(street);
  const unitAt = w.findIndex((x, i) => i > 0 && (UNIT.has(x) || x === "#"));
  const kept = unitAt === -1 ? w : w.slice(0, unitAt);
  const number = kept[0] && /^\d/.test(kept[0]) ? kept[0] : null;
  const body = number ? kept.slice(1) : kept;
  // The suffix is the last word, or the last before a trailing direction ("Main St N"); a word
  // elsewhere that looks like one is the street's name ("Harbor" in "N Harbor Ave").
  const trailing = body.length > 1 && DIRECTION[body[body.length - 1] as string] ? 1 : 0;
  const suffixAt = body.length - 1 - trailing;
  const rest = body.map((x, i) => {
    if (DIRECTION[x]) return DIRECTION[x];
    if (i === suffixAt && i > 0 && SUFFIX[x]) return SUFFIX[x];
    return x;
  });
  return { number, street: rest.join(" ") };
}

/** The key of an address: its standardized parts. */
export function addressKey(input: string | AddressParts): AddressKey {
  const p = addressParts(input);
  const s = standardStreet(p.street);
  const city = p.city ? words(p.city).join(" ") || null : null;
  const zip = p.zip?.match(/\d{5}/)?.[0] ?? null;
  return {
    number: s.number,
    street: s.street,
    city,
    state: p.state ? p.state.trim().toUpperCase() || null : null,
    zip,
  };
}

/**
 * Whether two addresses are the same site: the same house number and street, and the same ZIP
 * when both give one, else the same city and state when both give them. A side with neither a ZIP
 * nor a city never agrees (a street name alone names many places).
 */
// DECISION: ZIP first (it names the place exactly); city and state only when a ZIP is missing on
// either side. Both must give a house number: "Elm Ave" alone is no site.
export function sameAddress(a: AddressKey, b: AddressKey): boolean {
  if (!a.number || !b.number || a.number !== b.number || a.street !== b.street) return false;
  if (a.zip && b.zip) return a.zip === b.zip;
  if (a.city && b.city && a.state && b.state) return a.city === b.city && a.state === b.state;
  return false;
}
