// Parser tables (docs/plan.md §4 M8): the spellings vendors use, each read to one value.

import { describe, expect, it } from "vitest";
import { compareKeys, keySignature, parseLine, parseWithVendorSku, scorePair } from "./keys";
import { descriptionHash, normalize } from "./normalize";
import { findSheetSize, findThickness, nominalThickness } from "./units";

const thicknessOf = (raw: string) => findThickness(normalize(raw).split(" "))?.thickness;
const sizeOf = (raw: string) => findSheetSize(normalize(raw).split(" "))?.size;

describe("normalize", () => {
  it.each([
    ['3/4" BB PLY 4 X 8', '3/4" BALTIC BIRCH PLYWOOD 4X8'],
    ["3/4 bb/bb baltic birch, 5x5", "3/4 BB/BB BALTIC BIRCH 5X5"],
    ["18 mm Balt. Birch (B/BB) 1525 x 1525 mm", "18MM BALTIC BIRCH B/BB 1525X1525MM"],
    ["Titebond II  Premium Wood Glue - 1 Gal.", "TITEBOND II PREMIUM WOOD GLUE 1GALLON"],
    ["4/4 RO FAS RGH", "4/4 RED OAK FAS ROUGH"],
    ["3/4 WHT MEL PB 49X97", "3/4 WHITE MELAMINE PARTICLEBOARD 49X97"],
    ["Board Feet", "BF"],
  ])("%s → %s", (raw, expected) => {
    expect(normalize(raw)).toBe(expected);
  });

  it("is idempotent and applies a vendor's own abbreviations", () => {
    const once = normalize('3/4" BB PLY 4 X 8');
    expect(normalize(once)).toBe(once);
    expect(normalize("3/4 NBB 5X5", { abbreviations: { nbb: "baltic birch" } })).toBe(
      "3/4 BALTIC BIRCH 5X5",
    );
  });

  it("hashes the normalized text with sha256", async () => {
    expect(await descriptionHash("ABC")).toBe(
      "b5d4045c3f466fa91fe2cc6abe79232a1a57cdf104f7a26e716e0a1e2789df78",
    );
  });
});

describe("sheet thickness", () => {
  it.each([
    ['3/4"', "3/4in", "19"],
    ["3/4", "3/4in", "19"],
    ["3/4IN", "3/4in", "19"],
    [".75", "3/4in", "19"],
    ['0.75"', "3/4in", "19"],
    ["18MM", "3/4in", "18"],
    ["18 mm", "3/4in", "18"],
    ["19mm", "3/4in", "19"],
    ["23/32", "3/4in", "18.3"],
    ["1/2", "1/2in", "12.7"],
    ["15/32", "1/2in", "11.9"],
    ["12MM", "1/2in", "12"],
    ["5/8", "5/8in", "15.9"],
    ["15mm", "5/8in", "15"],
    ["1/4", "1/4in", "6.4"],
    ["6MM", "1/4in", "6"],
    ["5.2MM", "1/4in", "5.2"],
    ["9mm", "3/8in", "9"],
    ['1"', "1in", "25.4"],
    ["1-1/2", "1-1/2in", "38.1"],
  ])("%s → %s (actual %s mm)", (raw, nominal, mm) => {
    expect(thicknessOf(raw)).toEqual({ nominal, actualMm: mm });
  });

  it.each(["4/4", "8/4", "BB/BB", "4", "4 SHEETS", "45MM"])(
    "%s is not a sheet thickness",
    (raw) => {
      expect(thicknessOf(raw)).toBeUndefined();
    },
  );

  it("reads nothing far from a nominal", () => {
    expect(nominalThickness(0.31)).toBeNull();
  });
});

describe("sheet size", () => {
  it.each([
    ["4X8", "48x96in"],
    ["4 x 8", "48x96in"],
    ["48X96", "48x96in"],
    ["48 x 96", "48x96in"],
    ["4'X8'", "48x96in"],
    ["4' x 8'", "48x96in"],
    ['48"X96"', "48x96in"],
    ["96X48", "48x96in"],
    ["1220X2440MM", "48x96in"],
    ["1220 x 2440", "48x96in"],
    ["5X5", "60x60in"],
    ["60X60", "60x60in"],
    ["1525X1525MM", "60x60in"],
    ["49X97", "49x97in"],
    ["4X10", "48x120in"],
    ["3/4X4X8", "48x96in"],
  ])("%s → %s", (raw, size) => {
    expect(sizeOf(raw)).toBe(size);
  });
});

describe("sheet goods", () => {
  it.each([
    [
      '3/4" BALTIC BIRCH B/BB 5X5',
      {
        material: "plywood",
        face: "baltic_birch",
        grade: "b/bb",
        thickness: "3/4in",
        size: "60x60in",
        core: "all_ply",
        finish: "unfinished",
      },
    ],
    [
      "18MM BB/BB BALTIC BIRCH PLYWOOD 1525X1525",
      { grade: "bb/bb", thickness: "3/4in", size: "60x60in" },
    ],
    [
      "3/4 MAPLE PLY VC A1 4X8",
      { material: "plywood", face: "maple", core: "veneer", grade: "a1", size: "48x96in" },
    ],
    ["3/4 PREFINISHED MAPLE PLY 4X8 A-1 UV2S", { finish: "prefinished", grade: "a1" }],
    [
      "3/4 WHT MEL PB 49X97",
      {
        material: "melamine",
        face: "white",
        core: "particleboard",
        size: "49x97in",
        finish: "none",
      },
    ],
    ["3/4 MDF 4X8", { material: "mdf", face: "none", finish: "unfinished", thickness: "3/4in" }],
    ["3/4 RIFT WO PLY 4X8 A1 MDF CORE", { face: "white_oak", cut: "rift", core: "mdf" }],
    ["1/4 HARDBOARD 4X8", { material: "hardboard", thickness: "1/4in" }],
    ["3/4 MDF FR 4X8", { spec: "fire_rated" }],
  ])("%s", (raw, expected) => {
    const parsed = parseLine(raw);
    expect(parsed.category).toBe("sheet_goods");
    expect(parsed.attributes).toMatchObject(expected);
    expect(parsed.standardUom).toBe("sheet");
  });
});

describe("hardwood", () => {
  it.each([
    [
      "4/4 RED OAK FAS RGH",
      { species: "red_oak", thickness: "4/4", grade: "fas", surfacing: "rough" },
    ],
    [
      "8/4 HARD MAPLE SEL&BTR S2S",
      { species: "hard_maple", thickness: "8/4", grade: "sel_btr", surfacing: "s2s" },
    ],
    [
      "5/4 WALNUT #1 COMMON SL1E",
      { species: "walnut", thickness: "5/4", grade: "1c", surfacing: "s2s1e" },
    ],
    ["4/4 POPLAR 1COM S4S BF", { species: "poplar", grade: "1c", surfacing: "s4s" }],
    ["4/4 QS WHITE OAK FAS", { species: "white_oak", cut: "quartered" }],
  ])("%s", (raw, expected) => {
    const parsed = parseLine(raw);
    expect(parsed.category).toBe("hardwood");
    expect(parsed.attributes).toMatchObject(expected);
    expect(parsed.standardUom).toBe("board_foot");
  });
});

describe("hardware", () => {
  // AP tests, 2026-12-02: a hinge mounting plate became a hinge and a locking device a slide.
  it.each([
    ["Hinge mounting plate, 0mm (Blum 173H7100)", "plate"],
    ["Blum Clip Top hinge mounting plate 0mm (Blum 173H7100)", "plate"],
    ["Slide locking device (Hettich 9079000)", "lock"],
    ["Accuride locking device for slide (Accuride 3832LD)", "lock"],
    // The create_item inputs from staging (run 59e124e8), word for word.
    ["Hinge mounting plate, clip, 0mm (Blum 173L6100)", "plate"],
    ["Drawer slide locking device, right (Blum TANDEM locking device)", "lock"],
    ["Locking device, right, for Tandem slide (Blum T51.1901R)", "lock"],
    ["Screw anchor, 3/8 x 4 (Simpson Titen HD)", "anchor"],
    ["BLUM 71B3550 CLIP TOP HINGE 110 DEG", "hinge"],
    ["BLUM TANDEM 563H5330B 21IN SLIDE", "slide"],
  ])("reads %s as a %s", (raw, kind) => {
    expect(parseLine(raw).attributes.kind).toBe(kind);
  });

  // AP tests, 2026-12-02 (Master item manager run 3db2e93d): "for 18in base cabinet" made a
  // waste container the master item "Base" (a moulding, by the linear foot).
  it.each([
    "Pull-out waste container, double 35 qt, bottom mount, for 18in base cabinet, white (Rev-A-Shelf 4WCTM-18DM2)",
    "Rev-A-Shelf 4WCTM-18DM2 double 35 qt pull-out waste container, white, bottom mount, for 18in base cabinet",
  ])("reads a base cabinet as what it fits: %s", (raw) => {
    const parsed = parseLine(raw);
    expect(parsed.category).toBe("hardware");
    expect(parsed.attributes).toMatchObject({
      brand: "rev_a_shelf",
      kind: "waste_container",
      model: "4wctm18dm2",
    });
    expect(parsed.standardUom).toBe("each");
  });

  it("still reads base moulding as a moulding", () => {
    expect(parseLine("3-1/4 PRIMED MDF BASE 16FT").category).toBe("mouldings");
  });

  // Staging, 2026-12-02 (Master item manager run f6831524): the invoice line and the manager's
  // "Kind, size (Brand Model)" form of it must parse to the same keys, or Register vetoes the match.
  it.each([
    [
      "Simpson SDS25600 structural screw 1/4 x 6",
      "Structural screw, 1/4 x 6in (Simpson SDS25600)",
      { brand: "simpson", model: "sds25600", size: "1/4x6" },
    ],
    [
      "Simpson screw SDS25212 1/4x2-1/2in",
      "Structural screw, 1/4 x 2-1/2 (Simpson SDS25212)",
      { brand: "simpson", model: "sds25212", size: "1/4x2-1/2" },
    ],
    [
      "Titen HD 1/4 x 5-1/2 masonry screw",
      "Masonry screw, 1/4 x 5-1/2in (Simpson Titen HD)",
      { brand: "simpson", model: "titen_hd", size: "1/4x5-1/2" },
    ],
    [
      "Titen HD 3/8 x 4 heavy duty screw anchor",
      "Screw anchor, 3/8 x 4 (Simpson Titen HD)",
      { brand: "simpson", model: "titen_hd", size: "3/8x4" },
    ],
    [
      "Simpson Strong-Bolt 2 wedge anchor 3/8 x 5",
      "Wedge anchor, 3/8 x 5 (Simpson Strong-Bolt 2)",
      { brand: "simpson", model: "strong_bolt_2", size: "3/8x5" },
    ],
    [
      "Simpson Strong-Bolt 2 wedge anchor 1/2 x 4-1/4",
      "Wedge anchor, 1/2 x 4-1/4 (Simpson Strong-Bolt 2)",
      { brand: "simpson", model: "strong_bolt_2", size: "1/2x4-1/4" },
    ],
  ])("%s and %s are one item", (invoice, manager, expected) => {
    const a = parseLine(invoice);
    const b = parseLine(manager);
    expect(a.category).toBe("hardware");
    expect(a.attributes).toMatchObject(expected);
    expect(b.attributes).toMatchObject(expected);
    expect(keySignature(b.category, b.attributes)).toBe(keySignature(a.category, a.attributes));
  });

  // AP tests, 2026-12-02 (Bastrop BBS-7702 line 4): item bcc9, keyed before #914 as model
  // `strongbolt2`, was vetoed against the same product read now as `strong_bolt_2`.
  it("compares a model the same across parser versions", () => {
    const keyed = {
      category: "hardware" as const,
      attributes: { brand: "simpson", model: "strongbolt2", size: "3/8x5" },
    };
    const read = parseLine("Simpson Strong-Bolt 2 wedge anchor 3/8 x 5");
    expect(read.attributes.model).toBe("strong_bolt_2");
    expect(compareKeys(read, keyed).differ).toEqual([]);
    expect(
      compareKeys(read, { ...keyed, attributes: { ...keyed.attributes, model: "Strong-Bolt 2" } })
        .differ,
    ).toEqual([]);
    expect(
      compareKeys(read, { ...keyed, attributes: { ...keyed.attributes, model: "stb23850" } })
        .differ,
    ).toEqual(["model"]);
  });

  // AP tests, 2026-12-02 (run 84da942e): the very items these lines were, keyed as `3/8_x_5` and
  // `1/4x6in`, were ruled out by size and the lines went in as new.
  it("compares a size the same however it was written", () => {
    const item = (size: string, model: string) => ({
      category: "hardware" as const,
      attributes: { brand: "simpson", model, size },
    });
    const anchor = parseLine("Simpson Strong-Bolt 2 wedge anchor 3/8 x 5");
    const screw = parseLine("Simpson SDS25600 structural screw 1/4 x 6");
    expect(compareKeys(anchor, item("3/8_x_5", "strongbolt2")).differ).toEqual([]);
    expect(compareKeys(screw, item("1/4x6in", "sds25600")).differ).toEqual([]);
    expect(compareKeys(screw, item('1/4" x 6"', "sds25600")).differ).toEqual([]);
    // A different size is still a different item, and 5-1/2 is not 51/2.
    expect(compareKeys(screw, item("1/4x8in", "sds25600")).differ).toEqual(["size"]);
    expect(compareKeys(item("1/4x5-1/2", "x"), item("1/4x51/2", "x")).differ).toEqual(["size"]);
  });

  it("keeps a part number over the product line's name", () => {
    expect(
      parseLine("Screw anchor, 1/4 x 5-1/2 (Simpson Titen HD THD25512H)").attributes,
    ).toMatchObject({ brand: "simpson", model: "thd25512h", size: "1/4x5-1/2" });
  });

  // Staging, 2026-12-02: the Master item manager writes "what it is, size (Brand Model)"; the size
  // was taken for the model and the brand and model were lost ("Screw 14X6").
  it("reads a size written width by length as the size when the line names a model", () => {
    expect(parseLine("Structural screw, 1/4 x 6 (Simpson SDS25600)").attributes).toEqual({
      brand: "simpson",
      kind: "screw",
      model: "sds25600",
      size: "1/4x6",
      class: "exact",
    });
    expect(
      parseLine("Screw anchor, 1/4 x 5-1/2 (Simpson Titen HD THD25512H)").attributes,
    ).toMatchObject({ brand: "simpson", model: "thd25512h", size: "1/4x5-1/2" });
    const bolt = parseLine("Wedge anchor, 3/8 x 5 (Simpson Strong-Bolt 2 STB23850)");
    expect(bolt.category).toBe("hardware");
    expect(bolt.attributes).toMatchObject({ kind: "anchor", model: "stb23850", size: "3/8x5" });
    // With no other model, the size stays the model, as items already keyed on it read.
    expect(parseLine("1/4 X 6 SDS SCREW").attributes).toEqual({
      kind: "screw",
      model: "14x6",
      class: "exact",
    });
  });

  it.each([
    ["BLUM 71B3550 CLIP TOP HINGE 110 DEG", { brand: "blum", model: "71b3550", kind: "hinge" }],
    ["Blum Clip Top 110 deg Hinge 71B3550 BX/50", { model: "71b3550", pack_size: "50" }],
    ["BLUM TANDEM 563H5330B 21IN SLIDE", { model: "563h5330b", size: "21in", kind: "slide" }],
    ["ACCURIDE 3832 22IN FULL EXT SLIDE", { brand: "accuride", model: "3832", size: "22in" }],
    ['KV 8800 22" SLIDE', { brand: "knape_vogt", model: "8800", size: "22in" }],
    ["AMEROCK BP53010SN PULL 3IN SATIN NICKEL", { brand: "amerock", finish: "satin_nickel" }],
    [
      "TOP KNOBS M1234 PULL 128MM ORB",
      { brand: "top_knobs", size: "128mm", finish: "oil_rubbed_bronze" },
    ],
  ])("%s", (raw, expected) => {
    const parsed = parseLine(raw);
    expect(parsed.category).toBe("hardware");
    expect(parsed.attributes).toMatchObject(expected);
  });
});

describe("mouldings and edgebanding (basic)", () => {
  it.each([
    [
      "15/16 X .5MM WHITE PVC EDGEBANDING 600FT",
      {
        kind: "edgebanding",
        material: "pvc",
        face: "white",
        width: "24mm",
        thickness: "0.5mm",
        length_ft: "600",
      },
    ],
    [
      "EB 7/8 MAPLE WOOD VENEER 250'",
      { kind: "edgebanding", material: "veneer", face: "maple", width: "22mm" },
    ],
    ["22MM X 1MM BLACK PVC EDGE BANDING", { width: "22mm", thickness: "1mm" }],
    ["WM366 PRIMED MDF CASING 16FT", { kind: "moulding", profile: "wm366", material: "mdf" }],
    [
      "POPLAR CROWN 3/4 X 3-1/2",
      { kind: "moulding", profile: "crown", material: "poplar", width: "89mm", thickness: "19mm" },
    ],
  ])("%s", (raw, expected) => {
    const parsed = parseLine(raw);
    expect(parsed.category).toBe("mouldings");
    expect(parsed.attributes).toMatchObject(expected);
    expect(parsed.standardUom).toBe("linear_foot");
  });
});

describe("finishes and adhesives (basic)", () => {
  it.each([
    [
      "TITEBOND II PREMIUM WOOD GLUE 1 GAL",
      { kind: "glue", type: "type_2", brand: "titebond", container: "1 gallon" },
    ],
    ["Titebond 2 Premium Wood Glue - Gallon", { kind: "glue", type: "type_2", brand: "titebond" }],
    [
      "ML CAMPBELL MAGNAMAX 35 SHEEN 5 GAL",
      { brand: "ml_campbell", product: "magnamax", sheen: "35_sheen", container: "5 gallon" },
    ],
    [
      "SHERWIN WILLIAMS KEM AQUA SATIN LACQUER QT",
      { brand: "sherwin_williams", sheen: "satin", kind: "lacquer" },
    ],
  ])("%s", (raw, expected) => {
    const parsed = parseLine(raw);
    expect(parsed.category).toBe("finishes");
    expect(parsed.attributes).toMatchObject(expected);
  });
});

describe("key attributes", () => {
  it("Baltic birch three ways is one signature", () => {
    const sigs = [
      "3/4 BB/BB BALTIC BIRCH 5X5",
      "BALTIC BIRCH PLYWOOD 18MM BB/BB 60X60",
      'BIRCH BALTIC 3/4" 1525X1525MM BB/BB',
    ].map((raw) => {
      const p = parseLine(raw);
      return keySignature(p.category, p.attributes);
    });
    expect(new Set(sigs).size).toBe(1);
    expect(sigs[0]).toContain("thickness=3/4in");
  });

  it.each([
    ["3/4 BB/BB BALTIC BIRCH 5X5", "1/2 BB/BB BALTIC BIRCH 5X5", "thickness"],
    ["3/4 BB/BB BALTIC BIRCH 5X5", "3/4 B/BB BALTIC BIRCH 5X5", "grade"],
    ["3/4 MAPLE PLY A1 VC 4X8", "3/4 MAPLE PLY A1 VC 5X5", "size"],
    ["3/4 MAPLE PLY A1 VC 4X8", "3/4 PREFINISHED MAPLE PLY A1 VC 4X8", "finish"],
    ["BLUM 71B3550 HINGE", "BLUM 71B3590 HINGE", "model"],
  ])("%s vs %s differ on %s (veto)", (a, b, hinge) => {
    const score = scorePair(parseLine(a), parseLine(b));
    expect(score.confidence).toBe(0);
    expect(score.hinge).toBe(hinge);
  });

  it("an attribute only one side states keeps the match below the threshold", () => {
    const a = parseLine("3/4 BALTIC BIRCH BB/BB 5X5");
    const b = parseLine("3/4 BALTIC BIRCH 5X5");
    const c = compareKeys(a, b);
    expect(c.oneSided).toContain("grade");
    expect(scorePair(a, b).confidence).toBeLessThan(0.9);
  });

  it("a description that names no category is never matched by rules", () => {
    const p = parseLine("FREIGHT CHARGE");
    expect(p.category).toBe("other");
    expect(p.complete).toBe(false);
    expect(scorePair(p, p).confidence).toBeLessThan(0.9);
  });
});

// Owner, 2026-12-02: kinds that can be swapped between makers are keyed by what makes two the
// same; kinds where one maker's product differs from another's stay keyed by maker and model.
describe("commodity and brand-matters kinds", () => {
  const sig = (raw: string) => {
    const p = parseLine(raw);
    return keySignature(p.category, p.attributes);
  };

  it.each([
    [
      "#8 X 1-1/4 PAN HEAD SQUARE DRIVE SCREW ZINC BX/100",
      { class: "commodity", kind: "screw", gauge: "8", length: "1-1/4in", head: "pan" },
    ],
    ["#10 FLAT HEAD PHILLIPS SCREW 2IN", { gauge: "10", length: "2in", drive: "phillips" }],
    ["5MM SHELF PIN NICKEL", { class: "commodity", kind: "shelf_pin", diameter: "5mm" }],
    ["SPOON SHELF SUPPORT 1/4 BRASS", { kind: "shelf_pin", diameter: "1/4in", style: "spoon" }],
    ["3/8 X 2 FLUTED DOWEL PINS", { kind: "dowel", diameter: "3/8in", length: "2in" }],
    ["15MM CAM LOCK ZINC", { kind: "cam_lock", diameter: "15mm", finish: "zinc" }],
    ["BAR PULL 128MM MATTE BLACK", { class: "commodity", kind: "pull", size: "128mm" }],
  ])("%s is a commodity", (raw, expected) => {
    const p = parseLine(raw);
    expect(p.category).toBe("hardware");
    expect(p.attributes).toMatchObject(expected);
    expect(p.complete).toBe(true);
  });

  it.each([
    ["BLUM 71B3550 CLIP TOP HINGE", "hinge"],
    ["SIMPSON SDS25600 STRUCTURAL SCREW 1/4 X 6", "screw"],
    ["GRK RSS 5/16 X 4 STRUCTURAL SCREW", "screw"],
    ["REV-A-SHELF 4WCTM-18DM2 WASTE CONTAINER", "waste_container"],
    ["AMEROCK BP53010SN PULL 3IN SATIN NICKEL", "pull"],
  ])("%s keeps its maker's model as its key", (raw, kind) => {
    const p = parseLine(raw);
    expect(p.attributes).toMatchObject({ class: "exact", kind });
    expect(keySignature(p.category, p.attributes)).toContain("model=");
  });

  it("keys a commodity without its brand, which it keeps", () => {
    const kreg = parseLine("KREG #8 X 1-1/4 PAN HEAD SQUARE DRIVE SCREW ZINC");
    expect(kreg.attributes.brand).toBe("kreg");
    expect(sig("KREG #8 X 1-1/4 PAN HEAD SQUARE DRIVE SCREW ZINC")).toBe(
      sig('Screw, pan head, sq drive, #8 x 1-1/4", zinc, 100/box'),
    );
    expect(sig("#8 X 1-1/4 PAN HEAD SQUARE DRIVE SCREW ZINC")).not.toContain("brand");
  });

  it("never matches a commodity with a brand-matters item", () => {
    const score = scorePair(
      parseLine("#8 X 1-1/4 PAN HEAD SQUARE DRIVE SCREW ZINC"),
      parseLine("SIMPSON SDS25600 STRUCTURAL SCREW 1/4 X 6"),
    );
    expect(score.confidence).toBe(0);
  });

  it.each([
    ["LACQUER PRE-CATALYZED 35 SHEEN 5 GALLON", { kind: "lacquer", type: "pre_catalyzed" }],
    ["CONVERSION VARNISH 20 SHEEN", { kind: "varnish", type: "conversion" }],
    ["VINYL SANDING SEALER 5 GAL", { kind: "sealer", type: "vinyl" }],
    ["LACQUER THINNER 5 GAL", { kind: "thinner", type: "lacquer" }],
    ["MINWAX WIPING STAIN EARLY AMERICAN 1 QUART", { kind: "stain", colour: "early_american" }],
    ["TITEBOND III ULTIMATE WOOD GLUE GALLON", { kind: "glue", type: "type_1" }],
  ])("%s is keyed as a commodity finish", (raw, expected) => {
    const p = parseLine(raw);
    expect(p.category).toBe("finishes");
    expect(p.attributes).toMatchObject(expected);
    expect(p.complete).toBe(true);
    expect(keySignature(p.category, p.attributes)).not.toContain("brand");
  });

  // QuickBooks names drop the fraction's slash: `8X114` is #8 x 1-1/4in (#965).
  it.each([
    ["Screw 8X114", "1-1/4in"],
    ["Screw 8X112", "1-1/2in"],
    ["Screw 8X134", "1-3/4in"],
    ["Screw 8X58", "5/8in"],
    ["Screw 8X34", "3/4in"],
    ["Screw 8X12", "1/2in"],
    ["Screw 8X516", "5/16in"],
    ["Screw 8X2", "2in"],
    ["Screw 8X3", "3in"],
    ["Screw 8X150", undefined],
    ["Screw 8X85", "85in"],
    ["Screw #8X1-1/4", "1-1/4in"],
    ["Screw 8X1-1/4", "1-1/4in"],
  ])("%s has length %s", (raw, length) => {
    const p = parseLine(raw);
    expect(p.attributes).toMatchObject({ kind: "screw", gauge: "8" });
    expect(p.attributes.length).toBe(length);
  });

  it("a metric screw size is left as it was", () => {
    expect(parseLine("Screw 7X50MM").attributes).toMatchObject({ kind: "screw", model: "7x50mm" });
    expect(parseLine("Screw 7X50MM").attributes.length).toBeUndefined();
  });

  it("a stain's colour is key; its container is a pack", () => {
    expect(sig("MINWAX WIPING STAIN ESPRESSO 1 QUART")).toBe(sig("WIPING STAIN ESPRESSO 1 GALLON"));
    expect(sig("WIPING STAIN ESPRESSO 1 GALLON")).not.toBe(
      sig("WIPING STAIN EARLY AMERICAN 1 GALLON"),
    );
    expect(parseLine("WIPING STAIN 1 GALLON").missing).toContain("colour");
  });

  // A brand we don't list, first and followed by the product, is not the colour (#965).
  it.each([
    ["Keystone WIPING_STAIN finish", undefined],
    ["Keystone wiping stain Espresso", "espresso"],
    ["Minwax stain Early American", "early_american"],
  ])("%s has colour %s", (raw, colour) => {
    const p = parseLine(raw);
    expect(p.attributes.kind).toBe("stain");
    expect(p.attributes.colour).toBe(colour);
    if (!colour) expect(p.missing).toContain("colour");
  });

  it("a finish with no type compares by its maker and product until one is stated", () => {
    expect(
      scorePair(parseLine("3M 90 SPRAY ADHESIVE"), parseLine("3M 77 SPRAY ADHESIVE")).confidence,
    ).toBe(0);
  });
});

// Staging, 2026-12-04 (invoice BCS-3107): the vendor's own code on an unbranded pull is no model.
describe("parseWithVendorSku", () => {
  const read = (raw: string, sku: string | null) => parseWithVendorSku(normalize(raw), sku);
  it("reads an unbranded pull without the vendor's code", () => {
    expect(read("Pull BCSPL96 96mm brushed nickel", "BCS-PL96").attributes).toMatchObject({
      class: "commodity",
      kind: "pull",
      size: "96mm",
      finish: "brushed_nickel",
    });
    expect(read("Pull BCSPL96 96mm brushed nickel", null).attributes.class).toBe("exact");
  });
  it("keeps a maker's model, and a code that isn't the vendor's", () => {
    expect(read("Blum Tandem slide 563H5330B 21in", "563H5330B").attributes).toMatchObject({
      brand: "blum",
      model: "563h5330b",
    });
    expect(read("Pull AMBP53005 96mm brushed nickel", "BCSPL96").attributes.model).toBe(
      "ambp53005",
    );
  });
});
