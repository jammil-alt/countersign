// An equipment dealer's customer book at a real dealer's volume (owner, 2026-12-05: test the UCC
// participation agent on three months at about 600 filings a month, with an answer key). One
// seeded random makes both sides: the customers as the dealer's Zoho holds them (the seed scenario
// `zoho_crm.equipment_dealer_book`, applied in parts of at most 500 records) and the UCC filings
// they made, each with the account it should match, by which key, and its outcome. Made-up Texas
// and New Mexico contractors; no real company, phone or D-U-N-S number is meant.

import { between, pick, seededRandom } from "../seed";

export const BOOK_CUSTOMERS = 900;
export const BOOK_PART_SIZE = 150;
export const BOOK_PARTS = BOOK_CUSTOMERS / BOOK_PART_SIZE;
/** The test months: filings are dated in these, deals close in the 90 days before. */
export const BOOK_MONTHS = ["2026-09", "2026-10", "2026-11"] as const;
export const BOOK_FILINGS_PER_MONTH = 600;

export type BookKey = "duns" | "phone" | "address" | "exec";

export interface BookCustomer {
  index: number;
  /** As the dealer's Zoho names it. */
  name: string;
  /** As a UCC filing prints the buyer (the lender's short forms). */
  filed: string;
  street: string;
  city: string;
  county: string;
  state: string;
  zip: string;
  /** 713-555-0100 */
  phone: string;
  duns: string;
  exec: { first: string; last: string; title: string };
  /** account: in Zoho as an account; lead: a lead only; none: not in Zoho. */
  zoho: "account" | "lead" | "none";
  /** The keys the Zoho record holds. */
  has: readonly BookKey[];
}

export interface BookDeal {
  customer: number;
  stage: "Closed Won" | "Closed Lost" | "Qualification";
  closing: string;
  make: string;
  model: string;
  what: string;
  lostTo?: string;
  amount: number;
}

export interface BookMachine {
  make: string;
  model: string;
  line: string;
  serial: string;
}

export interface BookFiling {
  uccid: number;
  month: string;
  date: string;
  customer: number;
  machines: BookMachine[];
}

/** Other rows of the file: not sales, kept out by the agent. */
export interface BookOtherRow {
  uccid: number;
  date: string;
  status: "TERMINATION" | "REFINANCE" | "LEASE" | "RENTAL" | "WHOLESALE";
  customer: number;
  machine: BookMachine;
}

export interface DealerBook {
  customers: BookCustomer[];
  deals: BookDeal[];
  filings: BookFiling[];
  others: BookOtherRow[];
}

/** The dealer's own makes (a won deal sells one) and the makes it loses to. */
export const BOOK_DEALER_MAKES = [
  { make: "VOLVO", model: "EC220E", what: "excavator", line: "Excavators" },
  { make: "VOLVO", model: "L90H", what: "wheel loader", line: "Wheel Loaders" },
  { make: "VOLVO", model: "A30G", what: "articulated hauler", line: "Articulated Haulers" },
  { make: "HAMM", model: "HD+120i", what: "asphalt roller", line: "Compaction" },
  { make: "VOLVO", model: "G946", what: "motor grader", line: "Motor Graders" },
] as const;
const OTHER_MACHINES = [
  { make: "CATERPILLAR", model: "320", line: "Excavators" },
  { make: "CATERPILLAR", model: "950M", line: "Wheel Loaders" },
  { make: "CATERPILLAR", model: "D6", line: "Dozers" },
  { make: "DEERE", model: "310L", line: "Backhoes" },
  { make: "DEERE", model: "333G", line: "Skid Steers" },
  { make: "KOMATSU", model: "PC210LC", line: "Excavators" },
  { make: "KUBOTA", model: "SVL75", line: "Skid Steers" },
  { make: "CASE", model: "580SN", line: "Backhoes" },
  { make: "BOMAG", model: "BW211", line: "Compaction" },
  { make: "DEERE", model: "772G", line: "Motor Graders" },
] as const;
const OTHER_MAKES = ["CATERPILLAR", "DEERE", "KOMATSU", "KUBOTA", "CASE"] as const;

/** Cities by territory: zip range, county, area code, and how many of the filings fall there. */
const PLACES: readonly {
  city: string;
  county: string;
  state: string;
  zips: [number, number];
  area: string;
  weight: number;
}[] = [
  { city: "Houston", county: "HARRIS", state: "TX", zips: [77002, 77099], area: "713", weight: 14 },
  { city: "Pasadena", county: "HARRIS", state: "TX", zips: [77501, 77507], area: "281", weight: 3 },
  {
    city: "Conroe",
    county: "MONTGOMERY",
    state: "TX",
    zips: [77301, 77306],
    area: "936",
    weight: 3,
  },
  { city: "Katy", county: "FORT BEND", state: "TX", zips: [77449, 77494], area: "281", weight: 2 },
  { city: "Dallas", county: "DALLAS", state: "TX", zips: [75201, 75254], area: "214", weight: 10 },
  { city: "Plano", county: "COLLIN", state: "TX", zips: [75023, 75094], area: "972", weight: 4 },
  {
    city: "Fort Worth",
    county: "TARRANT",
    state: "TX",
    zips: [76102, 76140],
    area: "817",
    weight: 7,
  },
  {
    city: "Arlington",
    county: "TARRANT",
    state: "TX",
    zips: [76001, 76018],
    area: "817",
    weight: 3,
  },
  { city: "Austin", county: "TRAVIS", state: "TX", zips: [78701, 78759], area: "512", weight: 6 },
  {
    city: "Round Rock",
    county: "WILLIAMSON",
    state: "TX",
    zips: [78664, 78681],
    area: "512",
    weight: 2,
  },
  {
    city: "San Antonio",
    county: "BEXAR",
    state: "TX",
    zips: [78201, 78260],
    area: "210",
    weight: 8,
  },
  {
    city: "New Braunfels",
    county: "COMAL",
    state: "TX",
    zips: [78130, 78132],
    area: "830",
    weight: 1,
  },
  { city: "El Paso", county: "EL PASO", state: "TX", zips: [79901, 79938], area: "915", weight: 4 },
  {
    city: "Albuquerque",
    county: "BERNALILLO",
    state: "NM",
    zips: [87102, 87123],
    area: "505",
    weight: 4,
  },
  { city: "Tyler", county: "SMITH", state: "TX", zips: [75701, 75709], area: "903", weight: 3 },
  { city: "Longview", county: "GREGG", state: "TX", zips: [75601, 75605], area: "903", weight: 2 },
  { city: "Lufkin", county: "ANGELINA", state: "TX", zips: [75901, 75904], area: "936", weight: 1 },
  { city: "Waco", county: "MCLENNAN", state: "TX", zips: [76701, 76712], area: "254", weight: 3 },
  { city: "Bryan", county: "BRAZOS", state: "TX", zips: [77801, 77808], area: "979", weight: 2 },
  {
    city: "Victoria",
    county: "VICTORIA",
    state: "TX",
    zips: [77901, 77905],
    area: "361",
    weight: 1,
  },
  {
    city: "Corpus Christi",
    county: "NUECES",
    state: "TX",
    zips: [78401, 78418],
    area: "361",
    weight: 3,
  },
  { city: "Laredo", county: "WEBB", state: "TX", zips: [78040, 78046], area: "956", weight: 0 },
  { city: "McAllen", county: "HIDALGO", state: "TX", zips: [78501, 78504], area: "956", weight: 2 },
  { city: "Amarillo", county: "POTTER", state: "TX", zips: [79101, 79124], area: "806", weight: 2 },
  { city: "Lubbock", county: "LUBBOCK", state: "TX", zips: [79401, 79424], area: "806", weight: 2 },
  { city: "Midland", county: "MIDLAND", state: "TX", zips: [79701, 79707], area: "432", weight: 2 },
  { city: "Odessa", county: "ECTOR", state: "TX", zips: [79761, 79766], area: "432", weight: 2 },
  {
    city: "Las Cruces",
    county: "DONA ANA",
    state: "NM",
    zips: [88001, 88012],
    area: "575",
    weight: 1,
  },
  {
    city: "Santa Fe",
    county: "SANTA FE",
    state: "NM",
    zips: [87501, 87508],
    area: "505",
    weight: 1,
  },
  {
    city: "Farmington",
    county: "SAN JUAN",
    state: "NM",
    zips: [87401, 87402],
    area: "505",
    weight: 1,
  },
  // Outside every territory: a filing the owner places by hand.
  {
    city: "Shreveport",
    county: "CADDO",
    state: "LA",
    zips: [71101, 71119],
    area: "318",
    weight: 0.4,
  },
];

const PLACE_WORDS = [
  "Gulf Coast",
  "Lone Star",
  "Brazos",
  "Pecos",
  "Red River",
  "Big Bend",
  "Hill Country",
  "Alamo",
  "Rio Grande",
  "Sandia",
  "Permian",
  "Trinity",
  "Cross Timbers",
  "Llano",
  "Caprock",
  "Mesa",
  "Bluebonnet",
  "Prairie",
  "Blackland",
  "Piney Woods",
  "Coastal Bend",
  "Sabine",
  "Guadalupe",
  "Colorado River",
  "Concho",
  "Frio",
  "Nueces",
  "Canyon",
  "Sierra",
  "Cimarron",
  "Chisholm",
  "Longhorn",
  "Pinnacle",
  "Summit",
  "Keystone",
  "Ironwood",
  "Bedrock",
  "Granite",
  "Cedar Creek",
  "Post Oak",
  "Live Oak",
  "Mustang",
  "Sandstone",
  "Redstone",
  "Westfork",
  "Eastfork",
];
const SURNAMES = [
  "Hendrix",
  "Garza",
  "Kowalski",
  "Thibodeaux",
  "Whisenand",
  "Eberle",
  "Salinas",
  "Odom",
  "Pitcock",
  "Brennan",
  "Mathis",
  "Crane",
  "Marshall",
  "Aguirre",
  "Morales",
  "Chavez",
  "Lindsey",
  "Pruitt",
  "Vauter",
  "Hollis",
  "Tanner",
  "Driscoll",
  "Benavides",
  "McAllister",
  "Stroud",
  "Villarreal",
  "Kincaid",
  "Whitaker",
  "Dunlap",
  "Ybarra",
  "Harlan",
  "Castro",
  "Fenton",
  "Rios",
];
/** A trade as the CRM writes it, and as a lender shortens it. */
const TRADES: readonly [string, string][] = [
  ["Construction", "Const"],
  ["Excavating", "Excav"],
  ["Contractors", "Contrs"],
  ["Services", "Svc"],
  ["Materials", "Matl"],
  ["Paving", "Paving"],
  ["Utility Contractors", "Util Contrs"],
  ["Earthworks", "Earthworks"],
  ["Demolition", "Demo"],
  ["Land Clearing", "Land Clearing"],
  ["Pipeline", "Pipeline"],
  ["Aggregates", "Aggregates"],
  ["Trucking", "Trkg"],
  ["Machinery", "McHny"],
  ["Oilfield Services", "Oilfld Svc"],
  ["Site Development", "Site Dev"],
  ["Concrete", "Concrete"],
  ["Dirt Works", "Dirt Wks"],
  ["Grading", "Grading"],
  ["Equipment Rental", "Equip Rental"],
];
const SUFFIXES: readonly [string, string][] = [
  ["LLC", "LLC"],
  [", Inc.", "Inc"],
  [" Co.", "Co"],
  [", Ltd.", "Ltd"],
  [" Brothers", "Bros"],
  ["", ""],
  ["", "LLC"],
];
const FIRST_NAMES = [
  "James",
  "Maria",
  "Robert",
  "Linda",
  "Carlos",
  "Patricia",
  "Michael",
  "Rosa",
  "David",
  "Laura",
  "Jose",
  "Karen",
  "Daniel",
  "Sandra",
  "Luis",
  "Angela",
  "Brian",
  "Teresa",
  "Kevin",
  "Diana",
  "Ray",
  "Earl",
  "Dale",
  "Lupe",
  "Megan",
  "Travis",
  "Cody",
  "Andre",
  "Victor",
  "Ana",
];
const STREETS: readonly [string, string][] = [
  ["Industrial Boulevard", "Industrial Blvd"],
  ["County Road", "Co Rd"],
  ["Farm to Market Road", "FM"],
  ["Highway", "Hwy"],
  ["Commerce Street", "Commerce St"],
  ["Main Street", "Main St"],
  ["Interstate 20", "Interstate 20"],
  ["Loop 820", "Loop 820"],
  ["Airport Road", "Airport Rd"],
  ["Ranch Road", "Ranch Rd"],
  ["Business Park Drive", "Business Park Dr"],
  ["Service Road", "Service Rd"],
];
const TITLES = ["President", "Owner", "Vice President", "Managing Member", "Partner"];

const weightedPick = <T extends { weight: number }>(random: () => number, items: readonly T[]) => {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = random() * total;
  for (const i of items) {
    r -= i.weight;
    if (r < 0) return i;
  }
  return items[items.length - 1] as T;
};
const chance = (random: () => number, p: number) => random() < p;
const pad = (n: number, w: number) => String(n).padStart(w, "0");
/** ISO day plus days. */
export const bookDay = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** The whole book, the same for the same seed. */
export function dealerBook(seed = 1): DealerBook {
  const random = seededRandom(seed);
  const customers: BookCustomer[] = [];
  const names = new Set<string>();
  const phones = new Set<string>();
  while (customers.length < BOOK_CUSTOMERS) {
    const place = weightedPick(random, PLACES);
    const [trade, tradeShort] = pick(random, TRADES);
    const [suffix, suffixShort] = pick(random, SUFFIXES);
    const head = chance(random, 0.55) ? pick(random, PLACE_WORDS) : pick(random, SURNAMES);
    const name = `${head} ${trade}${suffix.startsWith(",") || suffix === "" ? suffix : ` ${suffix}`}`;
    if (names.has(name)) continue;
    names.add(name);
    const shortHead = head
      .replace("Brothers", "Bros")
      .replace("River", "Riv")
      .replace("Country", "Ctry")
      .replace("Valley", "Vly");
    const filed = [shortHead, tradeShort, suffixShort].filter(Boolean).join(" ");
    let phone = "";
    do {
      phone = `${place.area}-${between(random, 200, 989)}-${pad(between(random, 0, 9999), 4)}`;
    } while (phones.has(phone));
    phones.add(phone);
    const [street] = pick(random, STREETS);
    const zoho = chance(random, 0.62) ? "account" : chance(random, 0.2) ? "lead" : "none";
    const has: BookKey[] = [];
    if (chance(random, 0.45)) has.push("duns");
    if (chance(random, 0.65)) has.push("phone");
    if (chance(random, 0.55)) has.push("address");
    if (chance(random, 0.5)) has.push("exec");
    customers.push({
      index: customers.length,
      name,
      filed,
      street: `${between(random, 100, 19999)} ${street.startsWith("County") || street.startsWith("Farm") || street === "Highway" || street.startsWith("Ranch") ? `${street} ${between(random, 10, 3999)}` : street}`,
      city: place.city,
      county: place.county,
      state: place.state,
      zip: String(between(random, place.zips[0], place.zips[1])),
      phone,
      duns: pad(between(random, 1_000_000, 999_999_999), 9),
      exec: {
        first: pick(random, FIRST_NAMES),
        last: pick(random, SURNAMES),
        title: pick(random, TITLES),
      },
      zoho,
      has: zoho === "none" ? [] : has,
    });
  }

  // Filings: about 600 a month, the same customer now and then in more than one month.
  const filings: BookFiling[] = [];
  const others: BookOtherRow[] = [];
  const deals: BookDeal[] = [];
  const machine = (made: { make: string; model: string; line: string }): BookMachine => ({
    make: made.make,
    model: made.model,
    line: made.line,
    serial: `${made.make.slice(0, 3)}${pad(between(random, 0, 99999999), 8)}`,
  });
  BOOK_MONTHS.forEach((month, m) => {
    const days = new Date(
      Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
    ).getUTCDate();
    for (let i = 0; i < BOOK_FILINGS_PER_MONTH; i++) {
      const customer = pick(random, customers);
      const date = `${month}-${pad(between(random, 1, days), 2)}`;
      const uccid = 39_100_000 + m * 100_000 + i;
      // The outcome this filing is meant to have; the key works it out again from the deals.
      const meant =
        customer.zoho === "account"
          ? chance(random, 0.1)
            ? "won"
            : chance(random, 0.15)
              ? "lost"
              : "none"
          : "none";
      const count = chance(random, 0.8) ? 1 : chance(random, 0.75) ? 2 : 3;
      const bought = meant === "won" ? pick(random, BOOK_DEALER_MAKES) : null;
      const machines = Array.from({ length: count }, () =>
        machine(
          bought ??
            (chance(random, 0.1) ? pick(random, BOOK_DEALER_MAKES) : pick(random, OTHER_MACHINES)),
        ),
      );
      filings.push({ uccid, month, date, customer: customer.index, machines });
      if (meant !== "none") {
        const unit = bought ?? pick(random, BOOK_DEALER_MAKES);
        deals.push({
          customer: customer.index,
          stage: meant === "won" ? "Closed Won" : "Closed Lost",
          closing: bookDay(date, -between(random, 3, 80)),
          make: unit.make,
          model: unit.model,
          what: unit.what,
          ...(meant === "lost" ? { lostTo: pick(random, OTHER_MAKES) } : {}),
          amount: between(random, 85_000, 420_000),
        });
      } else if (customer.zoho === "account" && chance(random, 0.25)) {
        // A deal outside the window (closed too early) or still open: neither counts.
        const unit = pick(random, BOOK_DEALER_MAKES);
        const open = chance(random, 0.4);
        deals.push({
          customer: customer.index,
          stage: open ? "Qualification" : pick(random, ["Closed Won", "Closed Lost"] as const),
          closing: open
            ? bookDay(date, between(random, 10, 60))
            : bookDay(date, -between(random, 100, 200)),
          make: unit.make,
          model: unit.model,
          what: unit.what,
          amount: between(random, 85_000, 420_000),
        });
      }
    }
    // The rest of the month's file: terminations, refinances, leases, rentals, wholesale.
    for (let i = 0; i < 330; i++) {
      const customer = pick(random, customers);
      others.push({
        uccid: 39_100_000 + m * 100_000 + 50_000 + i,
        date: `${month}-${pad(between(random, 1, days), 2)}`,
        status: pick(random, [
          "TERMINATION",
          "TERMINATION",
          "REFINANCE",
          "LEASE",
          "RENTAL",
          "WHOLESALE",
        ] as const),
        customer: customer.index,
        machine: machine(pick(random, OTHER_MACHINES)),
      });
    }
  });
  return { customers, deals, filings, others };
}

/** Which of the book's customers a part holds (parts 1 to BOOK_PARTS). */
export function bookPart(part: number): [number, number] {
  return [(part - 1) * BOOK_PART_SIZE, part * BOOK_PART_SIZE];
}

/**
 * A filing's outcome by the agent's rule: the latest deal of the account closed (won or lost) in
 * the 90 days up to and including the filing date; none, Not involved; no account, Not in Zoho.
 */
export function bookOutcome(book: DealerBook, filing: BookFiling): string {
  const c = book.customers[filing.customer] as BookCustomer;
  if (c.zoho !== "account") return "Not in Zoho";
  const from = bookDay(filing.date, -90);
  const inWindow = book.deals
    .filter(
      (d) =>
        d.customer === c.index &&
        d.stage !== "Qualification" &&
        d.closing >= from &&
        d.closing <= filing.date,
    )
    .sort((a, b) => (a.closing < b.closing ? 1 : -1));
  const last = inWindow[0];
  if (!last) return "Not involved";
  return last.stage === "Closed Won" ? "Won" : "Lost";
}

/** The key a filing should be matched by, in the agent's order; null: by name only. */
export function bookMatchedBy(c: BookCustomer): string {
  if (c.zoho !== "account") return c.zoho === "lead" ? "Lead only" : "Not in Zoho";
  if (c.has.includes("duns")) return "D-U-N-S";
  if (c.has.includes("phone")) return "Phone";
  if (c.has.includes("address")) return "Address";
  if (c.has.includes("exec")) return "Company and executive name";
  return "Company name";
}
