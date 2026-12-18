/**
 * Airline agreements on the Prices page (GRA-AGREE-001): for one version, by pricing period, each airline and charge
 * on an agreement with its published and agreed price, the revenue at each and the gap between them, then the
 * period's totals and the share of passengers on agreements. Pure: exact sums only.
 */
import DecimalBase from "decimal.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
type Exact = InstanceType<typeof Exact>;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const n = (v: unknown) => new Exact(text(v) === "" ? "0" : text(v));

export interface AgreementLine {
  airline: string;
  charge: string;
  /** Average over the period's years, weighted by volume: published and agreed price. */
  publishedPrice: string;
  agreedPrice: string;
  publishedRevenue: string;
  agreedRevenue: string;
  gap: string;
}

export interface AgreementPeriod {
  period: string;
  years: string[];
  lines: AgreementLine[];
  publishedRevenue: string;
  agreedRevenue: string;
  gap: string;
  /** Passenger-basis volume on agreements over all passenger-basis volume charged, summed over charges; null with none. */
  passengerShare: string | null;
}

/**
 * GRA-AGREE-001: one version's agreements by pricing period (periods in time order, lines by airline then charge).
 * Prices are volume-weighted over the period's years (revenue x 1000 / volume), so the line's revenues are exact.
 * `airlineCharges` gives every airline's passengers, for the share on agreements. Empty without agreements.
 */
export function agreementPeriods(agreements: Table | undefined, airlineCharges: Table | undefined, version: string): AgreementPeriod[] {
  const rows = (agreements?.rows ?? []).filter((r) => text(r.Version) === version);
  const periods = new Map<string, Table["rows"]>();
  for (const r of rows) periods.set(text(r.Period), [...(periods.get(text(r.Period)) ?? []), r]);
  return [...periods]
    .map(([period, list]) => {
      const years = [...new Set(list.map((r) => text(r.FY)))].sort(naturalSort);
      const keys = [...new Set(list.map((r) => `${text(r.Airline)}\u0000${text(r.Charge)}`))].sort(naturalSort);
      const lines = keys.map((k) => {
        const [airline, charge] = k.split("\u0000") as [string, string];
        const own = list.filter((r) => text(r.Airline) === airline && text(r.Charge) === charge);
        const sum = (col: string) => own.reduce((t, r) => t.plus(n(r[col])), new Exact(0));
        const volume = sum("Volume"), pub = sum("Published revenue"), agreed = sum("Agreed revenue");
        const per = (rev: Exact) => (volume.isZero() ? "0" : rev.times(1000).dividedBy(volume).toString());
        return { airline, charge, publishedPrice: per(pub), agreedPrice: per(agreed), publishedRevenue: pub.toString(), agreedRevenue: agreed.toString(), gap: sum("Gap").toString() };
      });
      const total = (f: (l: AgreementLine) => string) => lines.reduce((t, l) => t.plus(f(l)), new Exact(0)).toString();
      // Charged passengers on agreements over all charged passengers: passenger-basis volumes, summed over charges.
      const yearSet = new Set(years);
      const agreedPax = list.filter((r) => text(r.Basis) === "Passengers").reduce((t, r) => t.plus(n(r.Volume)), new Exact(0));
      const allPax = (airlineCharges?.rows ?? []).filter((r) => text(r.Version) === version && text(r.Basis) === "Passengers" && yearSet.has(text(r.FY))).reduce((t, r) => t.plus(n(r.Volume)), new Exact(0));
      return {
        period,
        years,
        lines,
        publishedRevenue: total((l) => l.publishedRevenue),
        agreedRevenue: total((l) => l.agreedRevenue),
        gap: total((l) => l.gap),
        passengerShare: !agreedPax.isZero() && !allPax.isZero() ? agreedPax.dividedBy(allPax).toString() : null,
      };
    })
    .sort((a, b) => naturalSort(a.years[0] ?? "", b.years[0] ?? ""));
}

