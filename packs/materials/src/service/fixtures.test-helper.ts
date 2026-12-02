// The owner's test pair for the work-order check (fixtures/service): the Redline contract as the
// check reads it, and its October invoice read as work orders.

import { readFileSync } from "node:fs";
import { resolveRateRules } from "../contracts/store";
import type { ServiceTerms } from "../schema";
import type { ServiceContract } from "./audit";
import { ServiceInvoiceReading } from "./reading";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../fixtures/service/${name}`, import.meta.url), "utf8"),
  );

export function redlineContract(): ServiceContract {
  return contractFrom("RTS-KAS-0425.contract.json", "c-redline");
}

export function cobaltContract(): ServiceContract {
  return contractFrom("CFT-KAS-2026-01.contract.json", "c-cobalt");
}

function contractFrom(file: string, id: string): ServiceContract {
  const c = fixture(file);
  const rows = (c.items as { name: string; listPrice: string }[]).map((it, i) => ({
    sku: null,
    name: it.name,
    vendorItemId: `vi-${i}`,
  }));
  const prices = (c.items as { name: string; listPrice: string }[]).map((it, i) => ({
    vendorItemId: `vi-${i}`,
    name: it.name,
    sku: null,
    price: it.listPrice,
  }));
  return {
    id,
    name: c.contract.name,
    currency: "USD",
    netDays: c.contract.netDays,
    terms: c.contract.serviceTerms as ServiceTerms,
    rateRules: resolveRateRules(c.contract.rateRules, rows).rules,
    multiplierCap: c.contract.multiplierCap,
    prices,
  };
}

export const RTS_240871 = () => ServiceInvoiceReading.parse(fixture("RTS-240871.reading.json"));
