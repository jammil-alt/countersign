// Step 3 of item matching (ARCHITECTURE §12.3): attributes from a normalized description, by
// category parser (rules and unit tables). Each category declares its **key attributes**: two
// lines are the same item only if every key attribute they both state is equal, and the hard
// rules veto any match where one differs. Sheet goods, hardwood and hardware are parsed fully;
// mouldings/edgebanding and finishes/adhesives are basic, and fall back to the model when their
// required attributes are missing (./model.ts).

import type { Category, StandardUom } from "../schema";
import { CHARGE_KIND_IDS, chargeSpec } from "./charges";
import { findSheetSize, findThickness, formatMm, nominalThickness, toMm } from "./units";

/** Attribute values are lowercase strings; an attribute nobody stated is absent. */
export type Attributes = Record<string, string>;

export interface CategorySpec {
  category: Category;
  /** Every key attribute the category may have, in signature order. */
  keys: readonly string[];
  /**
   * The key attributes of an item with these attributes, when they depend on what it is (a
   * commodity screw is keyed by gauge and length, a hinge by its maker's model). `keys` otherwise.
   */
  keysFor?(attributes: Attributes): readonly string[];
  /** Attributes that follow from the others (a hardware item's `class`), filled in place. */
  derive?(attributes: Attributes): void;
  /** Key attributes both sides must state before a match can be automatic. */
  required(attributes: Attributes): readonly string[];
  standardUom(attributes: Attributes): StandardUom;
  /** The catalog's name for an item with these attributes. */
  name(attributes: Attributes): string;
  parse(text: string, tokens: readonly string[]): Attributes;
}

type Vocabulary = readonly (readonly [RegExp, string])[];

/** The value of the first entry whose pattern occurs in the text. */
function first(text: string, vocabulary: Vocabulary): string | undefined {
  for (const [pattern, value] of vocabulary) if (pattern.test(text)) return value;
  return undefined;
}

const w = (words: string) => new RegExp(`(?:^|\\s)(?:${words})(?=\\s|$)`);

const SPECIES: Vocabulary = [
  [w("BALTIC BIRCH|BIRCH BALTIC|BALTIC"), "baltic_birch"],
  [w("RED OAK"), "red_oak"],
  [w("WHITE OAK"), "white_oak"],
  [w("HARD MAPLE"), "hard_maple"],
  [w("SOFT MAPLE"), "soft_maple"],
  [w("WHITE MAPLE|MAPLE"), "maple"],
  [w("BLACK WALNUT|WALNUT"), "walnut"],
  [w("CHERRY"), "cherry"],
  [w("POPLAR"), "poplar"],
  [w("HICKORY"), "hickory"],
  [w("ALDER"), "alder"],
  [w("ASH"), "ash"],
  [w("SAPELE"), "sapele"],
  [w("MAHOGANY"), "mahogany"],
  [w("WHITE BIRCH|BIRCH"), "birch"],
  [w("BEECH"), "beech"],
  [w("CEDAR"), "cedar"],
  [w("CYPRESS"), "cypress"],
  [w("BASSWOOD"), "basswood"],
  [w("TEAK"), "teak"],
  [w("LAUAN|MERANTI"), "lauan"],
  [w("PINE"), "pine"],
  [w("FIR"), "fir"],
  [w("OAK"), "oak"],
];

const COLOURS: Vocabulary = [
  [w("WHITE|WHT"), "white"],
  [w("BLACK"), "black"],
  [w("ALMOND"), "almond"],
  [w("GREY|GRAY"), "grey"],
  [w("NATURAL"), "natural"],
];

// ── Sheet goods ──────────────────────────────────────────────────────────────────────────────────

const SHEET_GRADE = /(?:^|\s)((?:BB|CP|WG|[A-D])\/(?:BB|CP|WG|[A-D1-4]))(?=\s|$)/;
const SHEET_GRADE_SHORT = /(?:^|\s)([A-D])-?([1-4])(?=\s|$)/;

const SHEET_MATERIAL: Vocabulary = [
  [w("MELAMINE|THERMOFUSED"), "melamine"],
  [w("HARDBOARD"), "hardboard"],
  [w("OSB"), "osb"],
];

const SHEET_CORE: Vocabulary = [
  [w("VENEER-CORE"), "veneer"],
  [w("MDF-CORE"), "mdf"],
  [w("PARTICLEBOARD-CORE"), "particleboard"],
  [w("COMBI-CORE"), "combi"],
  [w("ULTRALIGHT|ULTRA-LIGHT"), "ultralight"],
];

const SHEET_SPEC: Vocabulary = [
  [w("FR"), "fire_rated"],
  [w("MR"), "moisture_resistant"],
  [w("NAUF|NAF"), "nauf"],
  [w("MARINE"), "marine"],
  [w("EXTERIOR|EXT"), "exterior"],
];

const CUT: Vocabulary = [
  [w("RIFT"), "rift"],
  [w("QUARTERED"), "quartered"],
  [w("ROTARY"), "rotary"],
];

export const sheetGoods: CategorySpec = {
  category: "sheet_goods",
  keys: ["material", "face", "core", "thickness", "size", "grade", "finish", "cut", "spec"],
  required: (a) =>
    a.material === "plywood"
      ? ["material", "face", "thickness", "size"]
      : ["material", "thickness", "size"],
  standardUom: () => "sheet",
  name(a) {
    const face = a.face && a.face !== "none" ? `${label(a.face)} ` : "";
    const parts = [
      `${face}${label(a.material ?? "sheet")}`,
      a.thickness,
      a.size,
      a.grade && a.grade !== "none" ? a.grade.toUpperCase() : undefined,
      a.core && !["none", "all_ply"].includes(a.core) ? `${label(a.core)} core` : undefined,
      a.cut && !["plain", "none"].includes(a.cut) && a.face !== "baltic_birch"
        ? label(a.cut)
        : undefined,
      a.finish === "prefinished" || a.finish === "primed" ? label(a.finish) : undefined,
      a.spec && a.spec !== "standard" ? label(a.spec) : undefined,
    ];
    return sentence(parts);
  },
  parse(text, tokens) {
    const a: Attributes = {};
    const species = first(text, SPECIES);
    const explicit = first(text, SHEET_MATERIAL);
    const plywood = w("PLYWOOD").test(text);
    const mdf = w("MDF").test(text);
    const pb = w("PARTICLEBOARD").test(text);
    if (explicit === "melamine") a.material = "melamine";
    else if (plywood || (species && !mdf && !pb && !explicit)) a.material = "plywood";
    else if (explicit) a.material = explicit;
    else if (mdf) a.material = "mdf";
    else if (pb) a.material = "particleboard";

    if (a.material === "plywood") {
      if (species) a.face = species;
      a.core = first(text, SHEET_CORE) ?? (species === "baltic_birch" ? "all_ply" : "");
      if (!a.core) delete a.core;
      const grade = SHEET_GRADE.exec(text) ?? null;
      const short = grade ? null : SHEET_GRADE_SHORT.exec(text);
      if (grade?.[1]) a.grade = grade[1].toLowerCase();
      else if (short) a.grade = `${short[1]}${short[2]}`.toLowerCase();
      else if (w("SHOP").test(text)) a.grade = "shop";
      a.cut = species === "baltic_birch" ? "rotary" : (first(text, CUT) ?? "plain");
    } else if (a.material === "melamine") {
      a.face = first(text, COLOURS) ?? (species ? species : "");
      if (!a.face) delete a.face;
      if (w("MDF|MDF-CORE").test(text)) a.core = "mdf";
      else if (w("PARTICLEBOARD|PARTICLEBOARD-CORE").test(text)) a.core = "particleboard";
      a.grade = "none";
      a.cut = "none";
    } else if (a.material) {
      a.face = "none";
      a.core = "none";
      a.grade = "none";
      a.cut = "none";
    }
    if (a.material === "melamine") a.finish = "none";
    else if (w("PREFINISHED|UV|UV1S|UV2S|UV-1S|UV-2S").test(text)) a.finish = "prefinished";
    else if (w("PRIMED").test(text)) a.finish = "primed";
    else if (a.material) a.finish = "unfinished";
    if (a.material) a.spec = first(text, SHEET_SPEC) ?? "standard";

    const size = findSheetSize(tokens);
    if (size) a.size = size.size;
    const thickness =
      size?.thicknessInches != null
        ? nominalThickness(size.thicknessInches)
        : (findThickness(tokens)?.thickness.nominal ?? null);
    const measured = size?.thicknessInches != null ? null : findThickness(tokens)?.thickness;
    if (thickness) a.thickness = thickness;
    if (measured) a.thickness_mm = measured.actualMm;
    else if (size?.thicknessInches != null) {
      a.thickness_mm = String(Math.round(size.thicknessInches * 254) / 10);
    }
    return a;
  },
};

// ── Hardwood lumber ──────────────────────────────────────────────────────────────────────────────

const HARDWOOD_GRADE: Vocabulary = [
  [w("SEL&BTR"), "sel_btr"],
  [w("FAS"), "fas"],
  [w("F1F|FAS1F|FAS/1F"), "f1f"],
  [w("SELECT"), "select"],
  [w("#1C"), "1c"],
  [w("#2C"), "2c"],
  [w("#3C"), "3c"],
  [w("CLEAR"), "clear"],
  [w("PAINT-GRADE|PAINT"), "paint"],
];

const SURFACING: Vocabulary = [
  [w("S4S"), "s4s"],
  [w("S3S"), "s3s"],
  [w("S2S1E|SL1E|SLR1E|S2S/SL1E|S2S-SL1E|SLR"), "s2s1e"],
  [w("S2S"), "s2s"],
  [w("ROUGH"), "rough"],
];

export const hardwood: CategorySpec = {
  category: "hardwood",
  keys: ["species", "thickness", "grade", "surfacing", "cut"],
  required: () => ["species", "thickness"],
  standardUom: () => "board_foot",
  name(a) {
    return sentence([
      a.species ? label(a.species) : "Hardwood",
      a.thickness,
      a.grade ? a.grade.toUpperCase().replace("_", " & ") : undefined,
      a.surfacing ? (a.surfacing === "rough" ? "rough" : a.surfacing.toUpperCase()) : undefined,
      a.cut && a.cut !== "plain" ? label(a.cut) : undefined,
    ]);
  },
  parse(text) {
    const a: Attributes = {};
    const species = first(text, SPECIES);
    if (species) a.species = species;
    const quarters = /(?:^|\s)(\d{1,2})\/4(?:"|IN)?(?=\s|$)/.exec(text);
    if (quarters?.[1] && Number(quarters[1]) >= 4 && Number(quarters[1]) <= 16) {
      a.thickness = `${Number(quarters[1])}/4`;
    }
    const grade = first(text, HARDWOOD_GRADE);
    if (grade) a.grade = grade;
    // DECISION: lumber nobody calls surfaced is rough, as yards sell it.
    a.surfacing = first(text, SURFACING) ?? "rough";
    a.cut = first(text, CUT) ?? "plain";
    return a;
  },
};

// ── Hardware ─────────────────────────────────────────────────────────────────────────────────────

const BRANDS: Vocabulary = [
  [w("BLUM"), "blum"],
  [w("SALICE"), "salice"],
  [w("HETTICH"), "hettich"],
  [w("GRASS"), "grass"],
  [w("ACCURIDE"), "accuride"],
  [w("KNAPE-VOGT"), "knape_vogt"],
  [w("KING-SLIDE"), "king_slide"],
  [w("HAFELE|HÄFELE"), "hafele"],
  [w("RICHELIEU"), "richelieu"],
  [w("AMEROCK"), "amerock"],
  [w("TOP-KNOBS"), "top_knobs"],
  [w("SUGATSUNE"), "sugatsune"],
  [w("KREG"), "kreg"],
  [w("SPAX"), "spax"],
  [w("GRK"), "grk"],
  [w("FASTCAP"), "fastcap"],
  [w("SOSS"), "soss"],
  [w("SIMPSON|SIMPSON STRONG-TIE"), "simpson"],
  [w("REV-A-SHELF|REVASHELF"), "rev_a_shelf"],
];

const HARDWARE_KIND: Vocabulary = [
  [
    w("SHELF PIN|SHELF PINS|SHELF SUPPORT PIN|SHELF SUPPORT|SHELF SUPPORTS|SHELF PEG|SHELF PEGS"),
    "shelf_pin",
  ],
  [w("DOWEL|DOWELS|DOWEL PIN|DOWEL PINS"), "dowel"],
  [w("CAM LOCK|CAM LOCKS|CAMLOCK|CAM-LOCK|CAM FITTING"), "cam_lock"],
  [w("HINGE"), "hinge"],
  [w("SLIDE|SLIDE-SET|RUNNER"), "slide"],
  [w("PULL"), "pull"],
  [w("KNOB"), "knob"],
  [w("SCREW|SCREWS"), "screw"],
  [w("ANCHOR"), "anchor"],
  [w("WASTE CONTAINER|WASTE BIN|TRASH CAN|WASTEBASKET"), "waste_container"],
  [w("BRACKET"), "bracket"],
  [w("PLATE|MOUNTING-PLATE"), "plate"],
  [w("LOCK|LOCKING DEVICE|LOCKING"), "lock"],
  [w("CATCH"), "catch"],
  [w("LEG"), "leg"],
  [w("DAMPER|BUMPER"), "damper"],
];

/**
 * What a piece of hardware is: the last kind word before what it is for. AP tests, 2026-12-02: a
 * hinge mounting plate was read as a hinge and a slide locking device as a slide, the first kind
 * word in the list winning; the item is the head noun ("hinge mounting PLATE"), and "for slide"
 * says what it fits.
 */
// DECISION: the kind is the vocabulary word ending last in the words before " FOR ".
function hardwareKind(text: string): string | undefined {
  const own = text.split(/\sFOR\s/)[0] ?? text;
  let best: { value: string; end: number } | undefined;
  for (const [pattern, value] of HARDWARE_KIND) {
    for (const m of own.matchAll(new RegExp(pattern.source, "g"))) {
      const end = m.index + m[0].length;
      if (!best || end > best.end) best = { value, end };
    }
  }
  return best?.value;
}

const HARDWARE_FINISH: Vocabulary = [
  [w("SATIN NICKEL"), "satin_nickel"],
  [w("BRUSHED NICKEL"), "brushed_nickel"],
  [w("POLISHED NICKEL"), "polished_nickel"],
  [w("NICKEL|NP|NICKEL-PLATED"), "nickel"],
  [w("MATTE BLACK|FLAT BLACK"), "matte_black"],
  [w("BLACK"), "black"],
  [w("POLISHED CHROME"), "polished_chrome"],
  [w("CHROME"), "chrome"],
  [w("OIL RUBBED BRONZE"), "oil_rubbed_bronze"],
  [w("CHAMPAGNE BRONZE"), "champagne_bronze"],
  [w("BRONZE"), "bronze"],
  [w("BRASS"), "brass"],
  [w("STAINLESS"), "stainless"],
  [w("YELLOW ZINC|YZ"), "yellow_zinc"],
  [w("ZINC|ZP"), "zinc"],
  [w("WHITE"), "white"],
  [w("GOLD"), "gold"],
];

/** A size written width by length (`1/4X6`, `#8X1-1/4`, `3/8X5IN`, `1/4"X6"`). */
const DIMENSION = /^#?\d+(?:-\d+)?(?:\/\d+)?(?:"|IN)?X\d+(?:-\d+)?(?:\/\d+)?(?:"|IN)?$/;

/** A width-by-length size without its inch marks: `1/4X6IN` and `1/4X6` are the same size. */
const bareDimension = (token: string) => token.replace(/"|IN/g, "");

// DECISION (staging, 2026-12-02): a product line named in words (`TITEN HD`, `STRONG-BOLT 2`) is
// the model when the line has no part number, and names its brand; its words are never read as
// a model or a size, so "W x L" next to it stays the size.
const HARDWARE_LINES: readonly (readonly [RegExp, string, string])[] = [
  [w("TITEN HD|TITEN-HD|TITENHD"), "titen_hd", "simpson"],
  [
    w("STRONG-BOLT 2|STRONG-BOLT2|STRONG BOLT 2|STRONGBOLT 2|STRONGBOLT2"),
    "strong_bolt_2",
    "simpson",
  ],
];

/** Tokens that are quantities or units, never a model number. */
const NOT_A_MODEL = [
  /^\d+(?:PK|PC|PCS|CT|IN|MM|FT|LB|"|')$/,
  /^\d+(?:QT|QUARTS?|GAL|GALLONS?|OZ|L|LITERS?)$/,
  /^(?:BX|BOX|PK|CS|CTN)\/\d+$/,
  /^\d+\/(?:BX|BOX|PK|CS|CTN|PR)$/,
  /^(?:\d+-)?\d+\/\d+(?:"|IN)?$/,
  /^#\d+$/,
  /^\d{1,2}$/,
];

// ── Commodity hardware (owner, 2026-12-02) ──────────────────────────────────────────────────────
// Two of an interchangeable kind from different makers are one item: keyed by what makes them the
// same, the way sheet goods are, with the brand kept but not in the key. Kinds where one maker's
// product differs from another's (hinges, slides, plates, Rev-A-Shelf organizers, engineered
// fasteners) stay keyed by maker and model (`EXACT_HARDWARE_KEYS`).

const COMMODITY_HARDWARE: Readonly<
  Record<string, { keys: readonly string[]; required: readonly string[] }>
> = {
  screw: {
    keys: ["class", "kind", "gauge", "length", "head", "drive", "thread", "finish"],
    required: ["kind", "gauge", "length"],
  },
  shelf_pin: {
    keys: ["class", "kind", "diameter", "style", "finish"],
    required: ["kind", "diameter"],
  },
  dowel: {
    keys: ["class", "kind", "diameter", "length", "style"],
    required: ["kind", "diameter", "length"],
  },
  cam_lock: { keys: ["class", "kind", "diameter", "finish"], required: ["kind", "diameter"] },
  pull: { keys: ["class", "kind", "size", "finish"], required: ["kind", "size", "finish"] },
  knob: { keys: ["class", "kind", "size", "finish"], required: ["kind", "size", "finish"] },
};

const EXACT_HARDWARE_KEYS = ["brand", "model", "finish", "size"] as const;

/** Makers whose products are their own (engineered or rated fasteners, specialty organizers). */
const BRAND_MATTERS = new Set(["simpson", "grk", "spax", "rev_a_shelf"]);

/**
 * Whether a hardware item is keyed as a commodity or by its maker's model. A commodity kind is
 * exact when its maker's product is its own (an engineered fastener, a Rev-A-Shelf part, a named
 * product line such as Titen HD, a structural screw), and a pull or knob is exact when it has a
 * model number.
 */
// DECISION (owner, 2026-12-02): the kinds and makers above; anything else is exact, as before.
function hardwareClass(a: Attributes, structural = false): "commodity" | "exact" {
  if (!a.kind || !COMMODITY_HARDWARE[a.kind]) return "exact";
  if (structural || (a.brand && BRAND_MATTERS.has(a.brand))) return "exact";
  if ((a.kind === "pull" || a.kind === "knob") && a.model) return "exact";
  return "commodity";
}

/** Words that make a screw or anchor an engineered fastener (Simpson's SDS and SDWS lines, lags). */
const ENGINEERED = w("STRUCTURAL|SDS|SDWS|SDWC|SDWH|LAG");

const HEAD: Vocabulary = [
  [w("PAN|PAN HEAD|PANHEAD"), "pan"],
  [w("FLAT|FLAT HEAD|FLATHEAD|FH"), "flat"],
  [w("OVAL"), "oval"],
  [w("MODIFIED TRUSS|TRUSS"), "truss"],
  [w("WAFER"), "wafer"],
  [w("WASHER HEAD|WASHER"), "washer"],
  [w("BUGLE"), "bugle"],
  [w("ROUND"), "round"],
  [w("HEX"), "hex"],
];

const DRIVE: Vocabulary = [
  [w("SQUARE|SQ|ROBERTSON"), "square"],
  [w("PHILLIPS|PHIL"), "phillips"],
  [w("TORX|STAR"), "star"],
  [w("COMBO|COMBINATION"), "combo"],
  [w("SLOTTED"), "slotted"],
];

const THREAD: Vocabulary = [
  [w("COARSE"), "coarse"],
  [w("FINE"), "fine"],
  [w("HI-LO|HILO"), "hi_lo"],
];

const PIN_STYLE: Vocabulary = [
  [w("SPOON"), "spoon"],
  [w("LOCKING"), "locking"],
  [w("SLEEVE|SLEEVED"), "sleeve"],
  [w("FLUTED"), "fluted"],
  [w("SPIRAL"), "spiral"],
  [w("SMOOTH|PLAIN"), "plain"],
];

/** An inch length or diameter as the catalog writes it: `1-1/4in`, `3/8in`, `2in`. */
function inches(value: string): string | undefined {
  const v = value.replace(/"|IN$/g, "");
  return /^(?:\d+-)?\d+\/\d+$|^\d+(?:\.\d+)?$/.test(v) ? `${v.toLowerCase()}in` : undefined;
}

// DECISION (staging, 2026-12-03): a screw's length written without the fraction's slash
// (QuickBooks names such as `8X114`, `8X58`) is read as the fraction it spells: three digits are
// whole and fraction (114 is 1-1/4in), or else a fraction over 16 (516 is 5/16in); two digits
// are a fraction (58 is 5/8in). Only a real fraction counts (numerator under a denominator of 2,
// 4, 8 or 16); otherwise three digits stay unread and two stay whole inches. One digit is whole.
function screwLength(value: string): string | undefined {
  const fraction = (n: string, d: string) =>
    ["2", "4", "8", "16"].includes(d) && Number(n) > 0 && Number(n) < Number(d)
      ? `${n}/${d}`
      : undefined;
  if (/^\d{3}$/.test(value)) {
    const mixed = fraction(value[1] ?? "", value[2] ?? "");
    if (mixed && value[0] !== "0") return `${value[0]}-${mixed}in`;
    const sixteenths = fraction(value[0] ?? "", value.slice(1));
    return sixteenths ? `${sixteenths}in` : undefined;
  }
  if (/^\d{2}$/.test(value)) {
    const f = fraction(value[0] ?? "", value[1] ?? "");
    return f ? `${f}in` : inches(value);
  }
  return inches(value);
}

/** A diameter: `5MM` is 5mm, `1/4` is 1/4in. */
function diameter(tokens: readonly string[]): string | undefined {
  for (const t of tokens) {
    const mm = /^(\d+(?:\.\d+)?)MM$/.exec(t);
    if (mm?.[1]) return `${Number(mm[1])}mm`;
    if (/^(?:\d+-)?\d+\/\d+(?:"|IN)?$/.test(t)) return inches(t);
  }
  return undefined;
}

/** A commodity item's own key attributes, read from its words. */
function commodityHardware(a: Attributes, text: string, tokens: readonly string[]): void {
  const dimension = tokens.find((t) => DIMENSION.test(t));
  const [w1, w2] = dimension ? bareDimension(dimension).split("X") : [];
  if (a.kind === "screw") {
    // `#8X1-1/4` is gauge 8, length 1-1/4in; a lone `#8` is the gauge, the first inch size the length.
    const gauge = w1?.startsWith("#") ? w1 : tokens.find((t) => /^#\d{1,2}$/.test(t));
    if (gauge) a.gauge = String(Number(gauge.slice(1)));
    else if (w1 && /^\d{1,2}$/.test(w1) && Number(w1) <= 14) a.gauge = String(Number(w1));
    const length =
      (a.gauge && w2 ? screwLength(w2) : undefined) ??
      tokens
        .map((t) =>
          /^(?:\d+-)?\d+\/\d+(?:"|IN)?$|^\d+(?:\.\d+)?(?:"|IN)$/.test(t) ? inches(t) : undefined,
        )
        .find(Boolean);
    if (length) a.length = length;
    const head = first(text, HEAD);
    if (head) a.head = head;
    const drive = first(text, DRIVE);
    if (drive) a.drive = drive;
    const thread = first(text, THREAD);
    if (thread) a.thread = thread;
  } else if (a.kind === "dowel") {
    const mm = tokens.map((t) => /^(\d+)MMX(\d+)MM$/.exec(t)).find(Boolean);
    if (mm?.[1] && mm[2]) {
      a.diameter = `${Number(mm[1])}mm`;
      a.length = `${Number(mm[2])}mm`;
    } else if (w1 && w2) {
      const d = inches(w1);
      const l = inches(w2);
      if (d) a.diameter = d;
      if (l) a.length = l;
    }
  } else if (a.kind === "shelf_pin" || a.kind === "cam_lock") {
    const d = diameter(tokens);
    if (d) a.diameter = d;
  }
  if (a.kind !== "pull" && a.kind !== "knob") {
    const style = first(text, PIN_STYLE);
    if (style && a.kind !== "screw" && a.kind !== "cam_lock") a.style = style;
    // What was read as a model or size from `#8X1-1/4` is the gauge and length.
    const read = dimension ? bareDimension(dimension) : undefined;
    if (read && a.model === read.replace(/[^A-Z0-9]/g, "").toLowerCase()) delete a.model;
    if (read && a.size === read.toLowerCase()) delete a.size;
  }
}

export const hardware: CategorySpec = {
  category: "hardware",
  keys: [
    "class",
    "kind",
    "brand",
    "model",
    "gauge",
    "diameter",
    "length",
    "head",
    "drive",
    "thread",
    "style",
    "finish",
    "size",
  ],
  keysFor(a) {
    const commodity = a.class === "commodity" && a.kind ? COMMODITY_HARDWARE[a.kind] : undefined;
    if (!commodity) return EXACT_HARDWARE_KEYS;
    // Until its own key is stated, a commodity can't be told interchangeable: its maker and part
    // number stand in (so two Kreg pocket screws by part number still compare).
    return commodity.required.some((k) => !a[k])
      ? [...commodity.keys, "brand", "model"]
      : commodity.keys;
  },
  required: (a) =>
    a.class === "commodity" && a.kind
      ? (COMMODITY_HARDWARE[a.kind]?.required ?? ["model"])
      : ["model"],
  derive(a) {
    if (a.gauge) a.gauge = a.gauge.replace(/^#/, "");
    if (!a.class) a.class = hardwareClass(a);
  },
  standardUom: () => "each",
  name(a) {
    if (a.class === "commodity") {
      return sentence([
        a.kind ? label(a.kind) : undefined,
        a.gauge
          ? `#${a.gauge}${a.length ? ` x ${a.length}` : ""}`
          : [a.diameter, a.length].filter(Boolean).join(" x ") || undefined,
        a.head ? `${label(a.head)} head` : undefined,
        a.drive ? `${label(a.drive)} drive` : undefined,
        a.thread ? label(a.thread) : undefined,
        a.style ? label(a.style) : undefined,
        a.size,
        a.finish ? label(a.finish) : undefined,
      ]);
    }
    return sentence([
      a.brand ? label(a.brand) : undefined,
      a.kind ? label(a.kind) : undefined,
      a.model ? a.model.toUpperCase() : undefined,
      a.size,
      a.finish ? label(a.finish) : undefined,
    ]);
  },
  parse(text, tokens) {
    const a: Attributes = {};
    const line = HARDWARE_LINES.find(([pattern]) => pattern.test(text));
    const brand = first(text, BRANDS) ?? line?.[2];
    if (brand) a.brand = brand;
    const kind = hardwareKind(text);
    if (kind) a.kind = kind;
    const words = line ? text.replace(line[0], " ").split(/\s+/).filter(Boolean) : tokens;
    // DECISION: the model is the first token mixing letters and digits (`71B3550`), else the first
    // run of four or more digits (`3832`), else the first other numeric token; an angle
    // (`110 DEG`) or a quantity never is.
    const candidates = words.filter(
      (token, i) =>
        /\d/.test(token) &&
        token.length >= 3 &&
        !NOT_A_MODEL.some((p) => p.test(token)) &&
        !/^(?:DEG|DEGREE|DEGREES|°)$/.test(words[i + 1] ?? "") &&
        !/DEG$|°$/.test(token),
    );
    // DECISION (staging, 2026-12-02): a size written width by length (`1/4X6`) is the model only
    // when nothing else is ("Structural screw, 1/4 x 6 (Simpson SDS25600)" is model SDS25600,
    // size 1/4x6); a line with no other model keeps it as before, so items keyed on it still match.
    const model =
      candidates.find(
        (t) => /[A-Z]/.test(t) && /^[A-Z0-9][A-Z0-9.\-/]*$/.test(t) && !DIMENSION.test(t),
      ) ??
      candidates.find((t) => /^\d{4,}(?:-\d+)?$/.test(t)) ??
      (line ? undefined : candidates[0]);
    if (model) {
      const bare = DIMENSION.test(model) ? bareDimension(model) : model;
      a.model = bare.replace(/[^A-Z0-9]/g, "").toLowerCase();
    } else if (line) a.model = line[1];
    const dimension = words.find((t) => DIMENSION.test(t));
    if (dimension && dimension !== model) a.size = bareDimension(dimension).toLowerCase();
    const finish = first(text, HARDWARE_FINISH);
    if (finish) a.finish = finish;
    const size = /(?:^|\s)(\d+(?:\.\d+)?)(?:"|IN)(?=\s|$)/.exec(text);
    const mm = /(?:^|\s)(\d{2,4})MM(?=\s|$)/.exec(text);
    if (a.size) {
      // The width-by-length size read above stands.
    } else if (size?.[1]) a.size = `${Number(size[1])}in`;
    else if (mm?.[1]) a.size = `${Number(mm[1])}mm`;
    const pack =
      /(?:^|\s)(?:BX|BOX|PK|CS|CTN)\/(\d+)(?=\s|$)/.exec(text) ??
      /(?:^|\s)(\d+)\/(?:BX|BOX|PK|CS|CTN)(?=\s|$)/.exec(text) ??
      /(?:^|\s)(\d+)(?:PK|PC|PCS|CT)(?=\s|$)/.exec(text) ??
      /(?:^|\s)BOX OF (\d+)(?=\s|$)/.exec(text);
    // Pack size converts the unit (M8b's pricing); it is not a key attribute.
    if (pack?.[1]) a.pack_size = String(Number(pack[1]));
    else if (w("PR|PAIR").test(text)) a.pack_size = "2";
    a.class = hardwareClass(a, Boolean(line) || ENGINEERED.test(text));
    if (a.class === "commodity") commodityHardware(a, text, tokens);
    return a;
  },
};

// ── Mouldings and edgebanding (basic) ────────────────────────────────────────────────────────────

const PROFILES: Vocabulary = [
  [w("CROWN"), "crown"],
  // "for 18in base cabinet": a base cabinet (or base mount) is what an item fits, not a moulding.
  [/(?:^|\s)(?:BASE|BASEBOARD)(?=\s|$)(?!\s(?:CABINETS?|CABS?|MOUNT|UNITS?|PLATE))/, "base"],
  [w("CASING"), "casing"],
  [w("SHOE"), "shoe"],
  [w("COVE"), "cove"],
  [w("QUARTER-ROUND"), "quarter_round"],
  [w("CHAIR-RAIL"), "chair_rail"],
  [w("LIGHT-RAIL"), "light_rail"],
  [w("SCRIBE"), "scribe"],
  [w("BATTEN"), "batten"],
];

const BAND_MATERIAL: Vocabulary = [
  [w("PVC"), "pvc"],
  [w("ABS"), "abs"],
  [w("MELAMINE"), "melamine"],
  [w("POLYESTER"), "polyester"],
  [w("VENEER|WOOD"), "veneer"],
];

export const mouldings: CategorySpec = {
  category: "mouldings",
  keys: ["kind", "material", "face", "width", "thickness", "profile"],
  required: (a) => (a.kind === "edgebanding" ? ["kind", "width"] : ["kind", "profile"]),
  standardUom: () => "linear_foot",
  name(a) {
    return sentence([
      a.face ? label(a.face) : undefined,
      a.material ? a.material.toUpperCase() : undefined,
      a.kind === "edgebanding" ? "edgebanding" : a.profile ? label(a.profile) : "moulding",
      a.width,
      a.thickness,
    ]);
  },
  parse(text, tokens) {
    const a: Attributes = {};
    a.kind = w("EDGEBANDING").test(text) ? "edgebanding" : "moulding";
    const species = first(text, SPECIES);
    const colour = first(text, COLOURS);
    if (a.kind === "edgebanding") {
      const material = first(text, BAND_MATERIAL);
      a.material = material ?? (species ? "veneer" : "");
      if (!a.material) delete a.material;
      const face = species ?? colour;
      if (face) a.face = face;
      const dims: number[] = [];
      for (const token of tokens.flatMap((t) => t.split("X"))) {
        const mm = toMm(token);
        if (mm !== null && mm > 0) dims.push(mm);
      }
      const width = dims.find((d) => d >= 10 && d <= 100);
      const thickness = dims.find((d) => d < 4);
      if (width !== undefined) a.width = `${Math.round(width)}mm`;
      if (thickness !== undefined) a.thickness = formatMm(thickness);
    } else {
      const code = /(?:^|\s)(WM\d+|#\d{2,4}|[A-Z]{1,3}-\d{2,4})(?=\s|$)/.exec(text);
      const profile = first(text, PROFILES);
      if (code?.[1]) a.profile = code[1].replace(/[^A-Z0-9]/g, "").toLowerCase();
      else if (profile) a.profile = profile;
      if (w("MDF").test(text)) a.material = "mdf";
      else if (w("PVC|POLYSTYRENE").test(text)) a.material = "pvc";
      else if (species) a.material = species;
      const dims =
        /(?:^|\s)((?:\d+-)?\d+\/\d+|(?:\d+(?:\.\d+)?|\.\d+))(?:"|IN)?X((?:\d+-)?\d+\/\d+|(?:\d+(?:\.\d+)?|\.\d+))(?:"|IN)?(?=\s|$)/.exec(
          text,
        );
      if (dims?.[1] && dims[2]) {
        const t = toMm(dims[1]);
        const wd = toMm(dims[2]);
        if (t !== null && wd !== null) {
          a.thickness = `${Math.round(Math.min(t, wd))}mm`;
          a.width = `${Math.round(Math.max(t, wd))}mm`;
        }
      }
    }
    const roll = /(?:^|\s)(\d+)(?:FT|'|LF)(?=\s|$)/.exec(text);
    if (roll?.[1]) a.length_ft = String(Number(roll[1]));
    return a;
  },
};

// ── Finishes and adhesives (basic) ───────────────────────────────────────────────────────────────

const FINISH_BRANDS: Vocabulary = [
  [w("TITEBOND"), "titebond"],
  [w("GORILLA"), "gorilla"],
  [w("3M"), "3m"],
  [w("WILSONART"), "wilsonart"],
  [w("LOCTITE"), "loctite"],
  [w("WELDWOOD|DAP"), "dap"],
  [w("SHERWIN-WILLIAMS"), "sherwin_williams"],
  [w("ML-CAMPBELL"), "ml_campbell"],
  [w("CHEMCRAFT"), "chemcraft"],
  [w("GEMINI"), "gemini"],
  [w("MOHAWK"), "mohawk"],
  [w("GENERAL-FINISHES"), "general_finishes"],
  [w("MINWAX"), "minwax"],
  [w("RENNER"), "renner"],
  [w("SAYERLACK"), "sayerlack"],
  [w("BENJAMIN-MOORE"), "benjamin_moore"],
  [w("ZINSSER"), "zinsser"],
  [w("VALSPAR"), "valspar"],
];

const ADHESIVE_WORDS = w(
  "GLUE|ADHESIVE|CONTACT-CEMENT|CONTACT|PVA|EPOXY|CA|HOT-MELT|HOTMELT|CAULK|CONSTRUCTION",
);
const FINISH_WORDS = w(
  "LACQUER|VARNISH|STAIN|POLYURETHANE|PAINT|PRIMER|SEALER|TOPCOAT|CONVERSION|PRECAT|PRE-CAT|POSTCAT|POST-CAT|OIL|WAX|DYE|TONER|GLAZE|REDUCER|THINNER|CATALYST|SHELLAC",
);

const SHEEN: Vocabulary = [
  [w("SEMI-GLOSS"), "semi_gloss"],
  [w("GLOSS"), "gloss"],
  [w("SATIN"), "satin"],
  [w("EGGSHELL"), "eggshell"],
  [w("MATTE|MATT"), "matte"],
  [w("FLAT"), "flat"],
  [w("DULL"), "dull"],
];

const CONTAINER = /(?:^|\s)((?:\d+(?:\.\d+)?|\.\d+))?(GALLON|QUART|PINT|OZ|LITER|L)(?=\s|$)/;
const ROMAN: Record<string, string> = { II: "2", III: "3", IV: "4" };
/** Words that say what kind of thing it is, not which product line. */
const FINISH_STOP = new Set([
  "WOOD",
  "GLUE",
  "ADHESIVE",
  "CAN",
  "PAIL",
  "DRUM",
  "TUBE",
  "BOTTLE",
  "EA",
  "EACH",
  "CASE",
  "THE",
  "FOR",
  "WITH",
  "AND",
  "OF",
  "SHEEN",
  "FINISH",
  "COAT",
]);

// Finishes and adhesives are commodities (owner, 2026-12-02): a pre-catalyzed lacquer at 35 sheen
// is one item whoever makes it, and a stain is its colour (Espresso is not Early American). The
// brand and product line are kept for information, not keyed; the container is a pack (priced
// per gallon).

const FINISH_KIND: Vocabulary = [
  [w("THINNER|THINNERS|MINERAL SPIRITS|ACETONE"), "thinner"],
  [w("REDUCER"), "reducer"],
  [w("RETARDER"), "retarder"],
  [w("CATALYST|HARDENER"), "catalyst"],
  [w("CONTACT-CEMENT|CONTACT CEMENT"), "contact_cement"],
  [w("CONSTRUCTION ADHESIVE|CONSTRUCTION"), "construction_adhesive"],
  [w("SPRAY ADHESIVE"), "spray_adhesive"],
  [w("EPOXY"), "epoxy"],
  [w("CA|CYANOACRYLATE|SUPER GLUE"), "ca_glue"],
  [w("HOT-MELT|HOTMELT"), "hot_melt"],
  [w("CAULK"), "caulk"],
  [w("GLUE|PVA|ADHESIVE"), "glue"],
  [w("SANDING SEALER|SEALER"), "sealer"],
  [w("STAIN"), "stain"],
  [w("DYE"), "dye"],
  [w("TONER"), "toner"],
  [w("GLAZE"), "glaze"],
  [w("PRIMER"), "primer"],
  [w("PAINT|ENAMEL"), "paint"],
  [w("CONVERSION VARNISH|VARNISH"), "varnish"],
  [w("LACQUER|PRECAT|PRE-CAT|POSTCAT|POST-CAT"), "lacquer"],
  [w("POLYURETHANE|POLY"), "polyurethane"],
  [w("SHELLAC"), "shellac"],
  [w("TOPCOAT"), "topcoat"],
  [w("OIL"), "oil"],
  [w("WAX"), "wax"],
];

const FINISH_TYPE: Vocabulary = [
  [w("VINYL"), "vinyl"],
  [w("PRE-CATALYZED|PRECATALYZED|PRE CATALYZED|PRE-CAT|PRECAT"), "pre_catalyzed"],
  [w("POST-CATALYZED|POSTCATALYZED|POST CATALYZED|POST-CAT|POSTCAT"), "post_catalyzed"],
  [w("CONVERSION"), "conversion"],
  [w("NITROCELLULOSE|NITRO"), "nitrocellulose"],
  [w("CAB-ACRYLIC|CAB ACRYLIC"), "cab_acrylic"],
  [w("WATER-BASED|WATERBASED|WATER BASED|WATERBORNE|WATER-BORNE"), "water_based"],
  [w("OIL-BASED|OILBASED|OIL BASED"), "oil_based"],
  [w("WIPING"), "wiping"],
  [w("GEL"), "gel"],
  [w("TYPE I|TYPE 1"), "type_1"],
  [w("TYPE II|TYPE 2"), "type_2"],
  // DECISION: Titebond's lines say their PVA type by name: III is Type I, II is Type II.
  [w("TITEBOND III|TITEBOND 3"), "type_1"],
  [w("TITEBOND II|TITEBOND 2"), "type_2"],
  [w("PVA"), "pva"],
];

/** What a thinner, reducer or retarder is for: its type. */
const THINS: Vocabulary = [
  [w("LACQUER"), "lacquer"],
  [w("MINERAL SPIRITS|PAINT"), "mineral_spirits"],
  [w("ACETONE"), "acetone"],
  [w("ENAMEL"), "enamel"],
  [w("WATER-BASED|WATERBASED|WATER BASED|WATER"), "water_based"],
];

/** Kinds that are their colour: the words left over name it, and it is required. */
const COLOURED = new Set(["stain", "dye", "toner", "glaze", "paint"]);
/** Kinds with no type to read: the kind alone (and its colour) is the item. */
const TYPELESS = new Set(["shellac", "wax", "caulk", "hot_melt", "epoxy", "ca_glue"]);

const finishRequired = (a: Attributes): readonly string[] =>
  a.kind && COLOURED.has(a.kind)
    ? ["kind", "colour"]
    : a.kind && TYPELESS.has(a.kind)
      ? ["kind"]
      : ["kind", "type"];

export const finishes: CategorySpec = {
  category: "finishes",
  keys: ["kind", "type", "colour", "sheen", "brand", "product"],
  // DECISION: until its kind and type (or colour) are stated, a finish can't be told
  // interchangeable: its maker and product line stand in (`3M 77` is not `3M 90`).
  keysFor: (a) =>
    finishRequired(a).some((k) => !a[k])
      ? ["kind", "type", "colour", "sheen", "brand", "product"]
      : ["kind", "type", "colour", "sheen"],
  required: finishRequired,
  standardUom: (a) => (a.container_unit === "each" ? "each" : "gallon"),
  name(a) {
    return sentence([
      a.type ? label(a.type) : undefined,
      a.kind ? label(a.kind) : undefined,
      a.colour ? label(a.colour) : undefined,
      a.sheen ? label(a.sheen) : undefined,
    ]);
  },
  parse(text, tokens) {
    const a: Attributes = {};
    const kind = first(text, FINISH_KIND);
    if (kind) a.kind = kind;
    const brand = first(text, FINISH_BRANDS);
    if (brand) a.brand = brand;
    const type = ["thinner", "reducer", "retarder"].includes(kind ?? "")
      ? first(text, THINS)
      : first(text, FINISH_TYPE);
    if (type) a.type = type;
    const numeric = /(?:^|\s)(\d{1,3})(?:SH|SHEEN)(?=\s|$)/.exec(text);
    const sheen = numeric?.[1] ? `${Number(numeric[1])}_sheen` : first(text, SHEEN);
    if (sheen) a.sheen = sheen;
    const container = CONTAINER.exec(text);
    if (container?.[2]) {
      a.container = `${container[1] ?? "1"} ${container[2].toLowerCase()}`;
    } else if (w("TUBE|CARTRIDGE|BOTTLE|CAN").test(text)) {
      a.container_unit = "each";
    }
    const brandPattern = brand ? FINISH_BRANDS.find(([, v]) => v === brand)?.[0] : undefined;
    const product: string[] = [];
    for (const token of tokens) {
      if (brandPattern?.test(` ${token} `.trim())) continue;
      if (ADHESIVE_WORDS.test(token) || FINISH_WORDS.test(token)) continue;
      if (first(token, SHEEN) || /^\d{1,3}(?:SH|SHEEN)$/.test(token)) continue;
      // Bare numbers stay: they name product lines (`3M 77`, `TITEBOND 2`).
      if (CONTAINER.test(token) || FINISH_STOP.has(token)) continue;
      product.push(ROMAN[token] ?? token);
    }
    // The product line, for information: not part of the key.
    if (product.length > 0) a.product = product.join(" ").toLowerCase();
    // DECISION: a coloured kind's colour is the words its kind, type, brand, sheen and container
    // leave (`WIPING STAIN EARLY AMERICAN 1GALLON` is early_american); any other kind states a
    // colour only in the plain colour words (white, black).
    if (kind && COLOURED.has(kind)) {
      let rest = ` ${text} `;
      for (const vocab of [FINISH_KIND, FINISH_TYPE, THINS, SHEEN, FINISH_BRANDS]) {
        for (const [pattern] of vocab) rest = rest.replace(new RegExp(pattern.source, "g"), " ");
      }
      const words = rest
        .split(/\s+/)
        .filter(
          (t) =>
            t &&
            !FINISH_STOP.has(t) &&
            !CONTAINER.test(t) &&
            !/^\d{1,3}(?:SH|SHEEN)$/.test(t) &&
            !/\d/.test(t) &&
            !/^(?:OF|PER|GAL|QT|PT|EA|ML|CAMPBELL|M\.?L\.?)$/.test(t),
        );
      // DECISION (staging, 2026-12-03): a first word followed straight by the product's kind or
      // type (`KEYSTONE WIPING STAIN`) is a brand we don't list, not the colour. A stain with no
      // other colour word is left without one, and so reported missing its colour.
      const [lead, next] = tokens;
      if (
        lead &&
        next &&
        words[0] === lead &&
        (first(next, FINISH_KIND) || first(next, FINISH_TYPE))
      )
        words.shift();
      if (words.length > 0)
        a.colour = words
          .join("_")
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, "");
      if (!a.colour) delete a.colour;
    } else {
      const colour = first(text, COLOURS);
      if (colour && colour !== "natural") a.colour = colour;
    }
    return a;
  },
};

// ── Everything else ──────────────────────────────────────────────────────────────────────────────

export const other: CategorySpec = {
  category: "other",
  keys: ["description"],
  required: () => ["description"],
  standardUom: () => "each",
  name: (a) => sentence([a.description]),
  // DECISION: `other` lines are never matched by rules (their one key attribute is never parsed);
  // the model or a person decides them.
  parse: () => ({}),
};

// ── Charges and supplies (owner, 2026-12-02; migration 0113) ───────────────────────────────────

/** A charge item: one per kind on the fixed list (./charges.ts), made only by recording a charge. */
export const charges: CategorySpec = {
  category: "charges",
  keys: ["kind"],
  required: () => ["kind"],
  standardUom: () => "each",
  name: (a) => {
    const kind = CHARGE_KIND_IDS.find((k) => k === a.kind);
    return kind ? chargeSpec(kind).name : sentence([a.kind ? label(a.kind) : "charge"]);
  },
  // DECISION: never read from a line by the parsers: the charge rules (./charges.ts) find charges
  // before goods matching, so no goods line is ever a charge item's candidate by its attributes.
  parse: () => ({}),
};

// DECISION (For later): supplies (abrasives, tape, gloves) are only a category for now, read like
// `other` (the model or a person decides them); their commodity keys come later.
export const supplies: CategorySpec = { ...other, category: "supplies" };

export const CATEGORY_SPECS: Readonly<Record<Category, CategorySpec>> = {
  sheet_goods: sheetGoods,
  hardwood,
  mouldings,
  hardware,
  finishes,
  other,
  charges,
  supplies,
};

/** The key attributes of an item in `category` with these attributes. */
export function keysOf(category: Category, attributes: Attributes): readonly string[] {
  const spec = CATEGORY_SPECS[category];
  return spec.keysFor?.(attributes) ?? spec.keys;
}

/** Which parser reads a description: the most specific signal wins. */
export function detectCategory(text: string): Category {
  if (w("EDGEBANDING").test(text) || first(text, PROFILES) || /(?:^|\s)WM\d+(?=\s|$)/.test(text)) {
    return "mouldings";
  }
  if (first(text, BRANDS) || first(text, HARDWARE_KIND)) return "hardware";
  if (first(text, FINISH_BRANDS) || ADHESIVE_WORDS.test(text) || FINISH_WORDS.test(text)) {
    return "finishes";
  }
  const sheet = w("PLYWOOD|MDF|PARTICLEBOARD|MELAMINE|HARDBOARD|OSB|SHEET|BALTIC").test(text);
  const quarters = /(?:^|\s)(?:[4-9]|1[0-6])\/4(?:"|IN)?(?=\s|$)/.test(text);
  const lumber = w("BF|LUMBER|FAS|F1F|S2S|S3S|S4S|ROUGH|SEL&BTR|#1C|#2C|S2S1E|SL1E").test(text);
  if (!sheet && (quarters || lumber) && first(text, SPECIES)) return "hardwood";
  if (sheet) return "sheet_goods";
  if (first(text, SPECIES) && findSheetSize(text.split(" "))) return "sheet_goods";
  return "other";
}

function label(value: string): string {
  return value.replace(/_/g, " ");
}

function sentence(parts: readonly (string | undefined)[]): string {
  const text = parts.filter((p): p is string => Boolean(p)).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
