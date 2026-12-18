/**
 * Writes the two demonstration airports into data/ridgeway and data/portcalder. Both are fictional: every name and
 * figure is invented from a seeded random stream, so the files come out the same on every run.
 *   Ridgeway Alpine: a tourist airport in the mountains shaped like a mid-sized NZ regional airport in a terminal
 *     programme (domestic and short-haul international jets, a few turboprops, scenic fixed wing and many helicopters;
 *     airfield and terminal charges per passenger by category; a set period with fixed prices, then five-year periods).
 *   Port Calder International: a large hub (wide bodies to light aircraft, freighters; airfield and terminal
 *     charged separately).
 * Each has about 400 existing assets, over 100 projects in its minimal capital plan, two capital plans (Minimal
 * capex, Major redevelopment) and three passenger forecasts (slow, high and negative growth).
 * Run: node scripts/make-demos.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../data/", import.meta.url);
// Port Calder's horizon; Ridgeway sets its own (cfg.first, cfg.last).
const DEFAULT_FIRST = 2026;
const DEFAULT_LAST = 2037;

function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (xs) => xs[Math.floor(next() * xs.length)],
    range: (lo, hi) => lo + next() * (hi - lo),
  };
}

const start = (fy) => `${fy - 1}-07-01`;
const end = (fy) => `${fy}-06-30`;
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const cell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function write(dir, file, header, rows) {
  writeFileSync(new URL(file, dir), [header, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n");
}

const V = {
  actuals: "Actuals",
  minimal: "Minimal capex",
  minHigh: "Minimal high growth",
  minNeg: "Minimal negative growth",
  major: "Major redevelopment",
  majHigh: "Major high growth",
  majNeg: "Major negative growth",
  last: "Last plan",
  mixed: "Major on last plan traffic",
  // Ridgeway only: parameter versions that tilt prices (CALC-TILT-001, CALC-TILT-004), used by two pricings.
  tiltOverall: "Tilted overall to real price",
  tiltAsset: "Tilted per asset to real price",
};
const GROWTH = {
  slow: [0.025, 0.022, 0.02, 0.02, 0.018, 0.018, 0.016, 0.016, 0.015, 0.015, 0.015],
  high: [0.075, 0.07, 0.065, 0.06, 0.055, 0.05, 0.045, 0.04, 0.04, 0.035, 0.035],
  negative: [-0.07, -0.055, -0.04, -0.03, -0.02, -0.01, 0, 0.005, 0.005, 0.008, 0.008],
  // the last plan's forecast, made before the latest one: a little faster than slow growth
  plan: [0.035, 0.032, 0.03, 0.028, 0.026, 0.025, 0.024, 0.023, 0.022, 0.022, 0.022],
};

function build(cfg) {
  const FIRST = cfg.first ?? DEFAULT_FIRST;
  const LAST = cfg.last ?? DEFAULT_LAST;
  const FORECAST = Array.from({ length: LAST - FIRST }, (_, i) => FIRST + 1 + i);
  const growth = cfg.growth ?? GROWTH;
  const rate = (scenario, i) => growth[scenario][Math.min(i, growth[scenario].length - 1)];
  const R = rng(cfg.seed);
  const dir = new URL(`${cfg.id}/`, ROOT);
  mkdirSync(dir, { recursive: true });

  // versions
  // Role marks the version a model opens on and the one it is compared with by default (UI-BASE-001).
  write(dir, "versions.csv", ["Version", "Parent", "Description", "Role"], [
    [V.actuals, "", `Audited results to FY${FIRST}`, ""],
    [V.minimal, V.actuals, "Base case: minimal capital plan (renewals and small projects) with slow passenger growth", "Base case"],
    [V.minHigh, V.minimal, "Minimal capital plan with high passenger growth", ""],
    [V.minNeg, V.minimal, "Minimal capital plan with passengers falling for six years, then flat", ""],
    [V.major, V.minimal, `Major redevelopment (${cfg.majorSummary}) with slow passenger growth`, ""],
    [V.majHigh, V.major, "Major redevelopment with high passenger growth", ""],
    [V.majNeg, V.major, "Major redevelopment with passengers falling for six years, then flat", ""],
    [V.last, V.minimal, "Previous plan: the forecast behind the last price setting, with faster passenger growth and development projects costed 15% lower", "Previous plan"],
    ...(cfg.pricings ? [
      [V.tiltOverall, V.minimal, "Parameters that hold the real price steady across every pricing period, with the difference kept in a tilt balance", ""],
      [V.tiltAsset, V.minimal, "Parameters that recover each asset by a charge rising with CPI and passengers, so its price per passenger is steady in real terms", ""],
    ] : []),
  ]);

  // traffic
  const tHeader = ["Version", "Date", "Airline", "Market", "Aircraft", "Weight band", "Time band", "Passengers", "Movements", "MCTOW"];
  const tRows = [];
  const series = (seg, scenario) => {
    // passengers (or movements for segments with no passengers) by FY
    const out = new Map();
    let level = seg.base;
    for (let fy = FIRST; fy <= LAST; fy++) {
      if (fy > FIRST) level = level * (1 + rate(scenario, fy - FIRST - 1) * (seg.bias ?? 1));
      out.set(fy, fy < (seg.from ?? FIRST) ? 0 : fy === seg.from ? seg.base : level);
      if (fy === seg.from) level = seg.base;
    }
    return out;
  };
  const emit = (version, seg, fy, value) => {
    if (fy < (seg.from ?? FIRST)) return;
    const pax = seg.seats ? Math.round(value) : 0;
    const movesTotal = seg.seats ? Math.max(1, Math.round(pax / (seg.seats * seg.lf))) : Math.round(value);
    const split = seg.split ?? [[null, 1]];
    let paxLeft = pax;
    let movesLeft = movesTotal;
    split.forEach(([band, share], i) => {
      const last = i === split.length - 1;
      const p = last ? paxLeft : Math.round(pax * share);
      const m = last ? movesLeft : Math.round(movesTotal * share);
      paxLeft -= p;
      movesLeft -= m;
      tRows.push([version, start(fy), seg.airline, seg.market, seg.aircraft, seg.band, band, p, m, m * seg.mtow]);
    });
  };
  for (const seg of cfg.traffic) emit(V.actuals, seg, FIRST, series(seg, "slow").get(FIRST));
  for (const seg of cfg.traffic) for (const fy of FORECAST) emit(V.minimal, seg, fy, series(seg, "slow").get(fy));
  for (const [scenario, versions] of [["high", [V.minHigh, V.majHigh]], ["negative", [V.minNeg, V.majNeg]]]) {
    for (const version of versions) for (const seg of cfg.traffic) for (const fy of FORECAST) emit(version, seg, fy, series(seg, scenario).get(fy));
  }
  for (const seg of cfg.traffic) for (const fy of FORECAST) emit(V.last, seg, fy, series(seg, "plan").get(fy));
  write(dir, "traffic.csv", tHeader, tRows);

  // opex
  const oRows = [];
  for (const [div, dept, cc, pool, amt] of cfg.opex) {
    oRows.push([V.actuals, start(FIRST), div, dept, cc, pool, r1(amt)]);
    oRows.push([V.minimal, start(FIRST + 1), div, dept, cc, pool, r1(amt * 1.031)]);
  }
  for (const [div, dept, cc, pool, amt, fy] of cfg.majorOpex) oRows.push([V.major, start(fy), div, dept, cc, pool, r1(amt)]);
  write(dir, "opex.csv", ["Version", "Date", "Division", "Department", "Cost centre", "Pool", "Amount"], oRows);
  write(dir, "opex_forecast.csv", ["Pool", "From", "Method", "Note"], cfg.opexForecast.map(([pool, method, note]) => [pool, `FY${FIRST + 2}`, method, note]));

  // other revenue
  const orRows = [];
  for (const [group, line, pool, amt] of cfg.otherRevenue) {
    orRows.push([V.actuals, start(FIRST), group, line, pool, r1(amt)]);
    FORECAST.forEach((fy, i) => orRows.push([V.minimal, start(fy), group, line, pool, r1(amt * 1.028 ** (i + 1))]));
  }
  for (const [group, line, pool, amt, from] of cfg.majorOtherRevenue) {
    FORECAST.filter((fy) => fy >= from).forEach((fy, i) => orRows.push([V.major, start(fy), group, line, pool, r1(amt * 1.028 ** i)]));
  }
  write(dir, "other_revenue.csv", ["Version", "Date", "Group", "Line", "Pool", "Amount"], orRows);

  // asset classes
  write(dir, "asset_classes.csv", ["Class group", "Asset class", "Life years", "Method", "Revalued"], cfg.classes.map(([g, c, life]) => [g, c, life ?? "", life ? "Straight line" : "None", life ? "N" : "Y"]));
  const life = new Map(cfg.classes.map(([g, c, l]) => [c, { group: g, life: l }]));

  // existing assets
  const aRows = [];
  let n = 0;
  for (const spec of cfg.assets) {
    const { group, life: L } = life.get(spec.cls);
    for (let i = 0; i < spec.count; i++) {
      n++;
      const id = `${cfg.prefix}${String(n).padStart(4, "0")}`;
      const name = `${R.pick(spec.names)} ${R.pick(spec.where)}`;
      const cost = Math.round(R.range(spec.cost[0], spec.cost[1]) / 5) * 5;
      if (!L) {
        const year = R.int(1975, 2015);
        aRows.push([id, name, group, spec.cls, spec.pool, end(year), cost, Math.round(cost * R.range(1.6, 3.2)), "", ""]);
        continue;
      }
      const year = R.int(Math.max(1975, FIRST - Math.ceil(L * 1.05)), FIRST - 1);
      const remaining = Math.max(0, L - (FIRST - year));
      const book = Math.round((cost * remaining) / L);
      aRows.push([id, name, group, spec.cls, spec.pool, end(year), cost, book, remaining, ""]);
    }
  }
  // disposals: the first few short-lived assets that still have value leave inside the horizon
  const short = aRows.filter((r) => r[8] !== "" && r[8] >= 2 && r[8] <= 5);
  for (let i = 0; i < Math.min(cfg.disposals, short.length); i++) short[i * 3 % short.length][9] = end(FIRST + 1 + (i % 4));
  write(dir, "assets.csv", ["Asset ID", "Description", "Class group", "Asset class", "Pool", "Commissioning date", "Cost", "Opening book value", "Remaining life years", "Disposal date"], aRows);

  // capital plan
  const cHeader = ["Version", "Date", "Plan", "Group", "Stream", "Project", "Class group", "Asset class", "Pool", "Amount", "Commissioning date"];
  const cRows = [];
  const counters = new Map();
  const code = (planNo, groupNo) => {
    const k = `${planNo}.${groupNo}`;
    counters.set(k, (counters.get(k) ?? 0) + 1);
    return `${k}.${String(counters.get(k)).padStart(2, "0")}`;
  };
  const project = (version, p) => {
    // p: { plan, planNo, group, groupNo, stream, name, first, years, parts: [[cls, pool, total]] , commission? }
    const label = `${code(p.planNo, p.groupNo)} ${p.name}`;
    const commission = end(p.commission ?? p.first + p.years - 1);
    for (const [cls, pool, total] of p.parts) {
      const weights = Array.from({ length: p.years }, (_, i) => (p.years === 1 ? 1 : i === 0 ? 0.3 : 1));
      const sum = weights.reduce((a, b) => a + b, 0);
      let left = total;
      weights.forEach((w, i) => {
        const amt = i === weights.length - 1 ? left : Math.round((total * w) / sum);
        left -= amt;
        cRows.push([version, start(p.first + i), p.plan, p.group, p.stream, label, life.get(cls).group, cls, pool, amt, commission]);
      });
    }
    return label;
  };
  const minimal = [];
  // renewals: cycle through the templates until the plan has enough projects
  let k = 0;
  while (minimal.length < cfg.renewalCount) {
    const t = cfg.renewals[k % cfg.renewals.length];
    const round = Math.floor(k / cfg.renewals.length);
    k++;
    const first = R.int(FIRST + 1, LAST - (t.years ?? 1) + 1);
    const total = Math.round(R.range(t.cost[0], t.cost[1]) / 10) * 10;
    const label = project(V.minimal, {
      plan: cfg.plans.renewals, planNo: 1, group: t.group, groupNo: cfg.groupNo[t.group], stream: t.stream,
      name: `${t.name}${round ? ` ${["", "B", "C", "D", "E", "F"][round]}` : ""}`.trim(), first, years: t.years ?? 1, parts: [[t.cls, t.pool, total]],
    });
    minimal.push({ label, t, first, total });
  }
  for (const p of cfg.minimalDev) project(V.minimal, { plan: cfg.plans.dev, planNo: 2, groupNo: cfg.groupNo[p.group], ...p });
  for (const p of cfg.minimalCommercial) project(V.minimal, { plan: cfg.plans.commercial, planNo: 3, groupNo: cfg.groupNo[p.group], ...p });
  // a fitout credit on the first development project (negative amount on the same line)
  const credit = cRows.find((r) => r[2] === cfg.plans.dev);
  cRows.push([credit[0], credit[1], credit[2], credit[3], credit[4], credit[5], credit[6], credit[7], credit[8], -Math.round(Number(credit[9]) * 0.05), credit[10]]);
  // the last plan: the same development projects, costed 15% lower (rows copied, so they keep their codes)
  for (const r of cRows.filter((x) => x[0] === V.minimal && x[2] === cfg.plans.dev)) cRows.push([V.last, ...r.slice(1, 9), Math.round(Number(r[9]) * 0.85), r[10]]);
  // major redevelopment: big projects, and the renewals they replace set to zero
  for (const p of cfg.majorDev) project(V.major, { plan: cfg.plans.major, planNo: 4, groupNo: cfg.groupNo[p.group], ...p });
  const replaced = minimal.filter((m) => cfg.replacedStreams.includes(m.t.stream) && m.first >= cfg.replacedFrom);
  for (const m of replaced) {
    for (const r of cRows.filter((x) => x[0] === V.minimal && x[5] === m.label)) cRows.push([V.major, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], 0, r[10]]);
  }
  write(dir, "capex.csv", cHeader, cRows);

  // allocators, parameters, charges, published charges
  write(dir, "allocators.csv", ["Version", "Date", "From", "To", "Share"], cfg.allocators.map(([from, to, share]) => [V.actuals, "", from, to, String(share)]));
  const pRows = [
    [V.minimal, "", "WACC", cfg.wacc, "rate"],
    [V.minimal, "", "Tax rate", "0.28", "rate"],
    [V.minimal, "", "Leverage", "0.40", "share"],
    [V.minimal, "", "Cost of debt", "0.057", "rate"],
    ...[0.029, 0.026, 0.024, 0.022, 0.021, 0.02].map((cpi, i) => [V.minimal, start(FIRST + i), "CPI", cpi.toFixed(3), "rate"]),
    ...(cfg.pricings ? [[V.tiltOverall, "", "Overall tilt: Real price", "1", "flag"], [V.tiltAsset, "", "Asset tilt: Real price", "1", "flag"]] : []),
  ];
  write(dir, "parameters.csv", ["Version", "Date", "Parameter", "Value", "Unit"], pRows);
  write(dir, "charges.csv", ["Charge", "Recovers", "Basis", "Market", "Aircraft", "Weight band", "Time band", "Share", "Periods", "First charge year", "Profile", "Hold on zero", "Weight", "Group"],
    // Group (CALC-GRP-001): terminal charges apart from the airfield ones, for the stacked price per category.
    cfg.charges.map((c) => [c.charge, c.recovers, c.basis, c.market ?? "", c.aircraft ?? "", c.band ?? "", c.time ?? "", c.share ?? "", "", "", "", "", "", c.group ?? (/terminal/i.test(c.charge) ? "Terminal" : "Airfield")]));
  write(dir, "published_charges.csv", ["Published charge", "Charge"], cfg.published);
  // Chart style (GRA-STYLE-001): the same ratios and house colours as Southlake, as a starting point to edit.
  writeFileSync(new URL("chart_style.csv", dir), readFileSync(new URL("southlake/chart_style.csv", ROOT), "utf8"));
  // Reference WACC scenarios (UI-WACC-004): the same as Southlake's (an illustrative last pricing, and AKL, CHC and WLG's
  // published WACC inputs, public figures; sources in data/southlake/README.md).
  writeFileSync(new URL("wacc_scenarios.csv", dir), readFileSync(new URL("southlake/wacc_scenarios.csv", ROOT), "utf8"));

  // Pricings (CALC-PRICING-001): which opex, capex, traffic and parameters version each pricing uses. Only Ridgeway has
  // the file, so Port Calder shows a model priced by its versions as they are.
  const marking = JSON.parse(readFileSync(new URL("southlake/marking.json", ROOT), "utf8"));
  if (cfg.pricings) {
    // Show (CALC-PRICING-009): the major redevelopment is a primary option, shown on the Overview with the base case and
    // the last set pricing; the other options are secondary scenarios.
    const P = ["Pricing", "Status", "Show", "Set on", "Compare with", "Description", "Other inputs", "Opex", "Capex", "Traffic", "Parameters"];
    write(dir, "pricings.csv", P, [
      [V.minimal, "Base case", "", "", V.last, "Current base: minimal capital plan, slow passenger growth", V.minimal, V.minimal, V.minimal, V.minimal, V.minimal],
      [V.minHigh, "Option", "", "", V.minimal, "Minimal capital plan, high passenger growth", V.minimal, V.minimal, V.minimal, V.minHigh, V.minimal],
      [V.minNeg, "Option", "", "", V.minimal, "Minimal capital plan, passengers falling then flat", V.minimal, V.minimal, V.minimal, V.minNeg, V.minimal],
      [V.major, "Option", "Primary", "", V.minimal, "Major redevelopment, slow passenger growth", V.major, V.major, V.major, V.minimal, V.minimal],
      [V.majHigh, "Option", "", "", V.major, "Major redevelopment, high passenger growth", V.major, V.major, V.major, V.minHigh, V.minimal],
      [V.majNeg, "Option", "", "", V.major, "Major redevelopment, passengers falling then flat", V.major, V.major, V.major, V.minNeg, V.minimal],
      [V.mixed, "Option", "", "", V.major, "Major redevelopment priced on the last plan's passenger forecast", V.major, V.major, V.major, V.last, V.minimal],
      ["Major tilted overall", "Option", "", "", V.major, "Major redevelopment with the real price held steady across every pricing period (a tilt balance)", V.major, V.major, V.major, V.minimal, V.tiltOverall],
      ["Major tilted per asset", "Option", "", "", V.major, "Major redevelopment with each asset's charge rising with CPI and passengers", V.major, V.major, V.major, V.minimal, V.tiltAsset],
      [V.last, "Set", "", "2025-05-01", "", "Prices set for PSE4 (FY2026-FY2028), on the last plan's capex and traffic", V.minimal, V.minimal, V.last, V.last, V.minimal],
    ]);
    marking.pricings = {
      dataset: "pricings",
      file: "pricings.csv",
      columns: P.map((name) => ({ name, role: name === "Pricing" ? "dimension" : name === "Description" ? "ignore" : "attribute", type: "string" })),
    };
  }

  // Revaluations (CALC-REVAL-001): only Ridgeway has the file. It revalues as the class flags already do (land by CPI,
  // nothing else), written out so it can be edited: the first row switches everything off, the second puts the Land class on CPI.
  if (cfg.pricings) {
    const R = ["Dimension", "Value", "Index", "Method", "From", "To", "Note"];
    write(dir, "revaluations.csv", R, [
      ["All", "", "", "None", "", "", "Nothing is revalued unless a later row says so"],
      ["Asset class", "Land", "CPI", "Opening", "", "", "Land (not land improvements) is revalued by CPI on its opening value every year"],
    ]);
    marking.revaluations = {
      dataset: "revaluations",
      file: "revaluations.csv",
      columns: R.map((name) => ({ name, role: name === "Note" ? "ignore" : name === "Dimension" || name === "Value" ? "dimension" : "attribute", type: "string" })),
    };
  }

  // Capex project assumptions (CALC-PROJ-001): only Ridgeway has the file. It gives the terminal programme's four
  // packages a status and description, the terminal extension the opex it adds, the gate lounges a CPI revaluation and
  // the apron and taxiway link its own 50-year life, so only the Major versions move.
  if (cfg.pricings) {
    const J = ["Project", "Description", "Status", "Life years", "Revaluation index", "Revaluation method", "Opex a year", "Opex pool", "Opex from", "Opex escalator", "Note"];
    write(dir, "projects.csv", J, [
      ["4.2.01 Check-in hall upgrade", "Larger check-in hall and bag drop, the programme's first package", "Committed", "", "", "", "", "", "", "", "Board approved"],
      ["4.2.02 Terminal extension", "Extension of the terminal for international processing, opening FY2032", "Committed", "", "", "", "650", "Floorplate", "", "CPI", "Cleaning, power and maintenance of the new floor area"],
      ["4.2.03 Gate lounge expansion", "International and domestic gate lounges and their aprons", "Proposed", "", "CPI", "Opening", "", "", "", "", "Revalued by CPI as an illustration"],
      ["4.2.04 Terminal refurbishment", "Refurbishment of the existing terminal once the extension is open", "Proposed", "", "", "", "", "", "", "", ""],
      ["4.1.01 Apron and taxiway link", "New stands for the gate lounges and a taxiway link to them", "Proposed", "50", "", "", "", "", "", "", "Concrete pavement, longer life than the class"],
    ]);
    marking.projects = {
      dataset: "projects",
      file: "projects.csv",
      columns: J.map((name) => ({ name, role: name === "Note" ? "ignore" : name === "Project" ? "dimension" : "attribute", type: "string" })),
    };
  }

  // Wash-ups (CALC-WASHUPS-001), the one wash-up route (CALC-WASHUPS-007). Ridgeway runs four side by side, each
  // version against the pricing it is compared with: passengers on the period total with a 5% band, airfield volumes
  // shared 50/50 and capped, capex delivery refunded only, and capex amount by group envelope with a de minimis.
  // Port Calder runs one capex timing wash-up: projects of $1m or more moved a year or more, renewals left out.
  // The charges' Group column (CALC-GRP-001), not in Southlake's marking.
  marking.charges.columns.push({ name: "Group", role: "attribute", type: "string" });
  const W = ["Wash-up", "Applies to", "Input", "Charges", "Capex groups", "Leave out", "Compare by", "Test", "Trigger", "Minimum move", "Smallest", "Washed up", "Share", "Direction", "De minimis", "Cap", "Paid", "Rate", "Note"];
  marking.washups = {
    dataset: "washups",
    file: "washups.csv",
    columns: W.map((name) => ({ name, role: name === "Note" ? "ignore" : name === "Wash-up" ? "dimension" : "attribute", type: "string" })),
  };
  if (!cfg.pricings) {
    write(dir, "washups.csv", W, [
      ["Capex", "", "Capex timing", "", "", cfg.plans.renewals, "", "", "", "1", "1000", "", "", "Both", "", "", "Start of next period", "", "Projects of $1m or more commissioned a year or more early or late, renewals left out"],
    ]);
  } else {
    write(dir, "washups.csv", W, [
      ["Passengers beyond 5%", "", "Passengers", "", "", "", "", "Period total", "5%", "", "", "Beyond trigger", "", "Both", "", "", "Over next period", "", "Each passenger charge's period total; only the part beyond a 5% band, both ways, spread over the next period"],
      ["Airfield volumes shared", "", "Volumes", "Airfield international; Airfield domestic jet; Airfield turboprop", "", "", "", "Each year", "Full", "", "", "Whole difference", "50%", "Both", "", "1000", "Each year", "", "Half of every year's difference in airfield charge passengers, settled the year after, at most $1m a period"],
      ["Capex delivery refund", "", "Capex timing and amount", "", "", "Renewals & Sustaining", "Project", "", "10%", "1", "1000", "", "", "Refunds only", "", "", "Start of next period", "", "Projects late, cheaper or dropped are refunded; overspends are not recovered"],
      ["Capex envelope by group", "Minimal capex", "Capex amount", "", "", "Renewals & Sustaining", "Group", "", "10%", "", "1000", "", "", "Both", "500", "", "Start of next period", "4%", "Each capex group's total against its priced total, so swaps inside a group net out; nothing under $0.5m a period; carried at 4%"],
    ]);
  }

  // Airline agreements (CALC-AGREE-001): only Ridgeway has the file. Alpine Air has 10% off the domestic jet
  // passenger charges for PSE4, and a fixed international airfield charge for two years.
  if (cfg.pricings) {
    marking.airline_agreements = {
      dataset: "airline_agreements",
      file: "airline_agreements.csv",
      columns: [
        { name: "Airline", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "From", role: "attribute", type: "string" },
        { name: "To", role: "attribute", type: "string" },
        { name: "Agreed price", role: "attribute", type: "decimal" },
        { name: "Discount", role: "attribute", type: "string" },
        { name: "Note", role: "ignore", type: "string" },
      ],
    };
    write(dir, "airline_agreements.csv", ["Airline", "Charge", "From", "To", "Agreed price", "Discount", "Note"], [
      ["Alpine Air", "Airfield domestic jet passenger", "FY2026", "FY2028", "", "10%", "Growth agreement for PSE4"],
      ["Alpine Air", "Terminal domestic jet passenger", "FY2026", "FY2028", "", "10%", "Growth agreement for PSE4"],
      ["Tasman Star", "Airfield international passenger", "FY2026", "FY2027", "6.50", "", "New route incentive, fixed price"],
    ]);
  }

  // Disposals (CALC-DISP-001): only Ridgeway has the file. Every pricing sells two fifths of the airfield land east
  // block as surplus in FY2031; the terminal programme also demolishes four old terminal buildings, for nothing,
  // when the terminal extension opens. Every row names its Version (rows are inherited down the version tree).
  if (cfg.pricings) {
    const D = ["Version", "Dimension", "Value", "Date", "Share", "Proceeds", "Buyer", "Note"];
    write(dir, "disposals.csv", D, [
      [V.minimal, "Asset", "RA0002", "FY2031", "0.4", "3500", "Other", "Two fifths of the airfield land east block sold as surplus land"],
      [V.major, "Asset", "RA0143", "2031-06-30", "", "0", "Other", "Gate lounge south demolished to make way for the terminal extension"],
      [V.major, "Asset", "RA0146", "2031-06-30", "", "0", "Other", "Terminal wing west demolished with it"],
      [V.major, "Asset", "RA0150", "2031-06-30", "", "0", "Other", "Baggage hall level 2 demolished with it"],
      [V.major, "Asset", "RA0155", "2031-06-30", "", "0", "Other", "Arrivals hall west demolished with it"],
    ]);
    marking.disposals = {
      dataset: "disposals",
      file: "disposals.csv",
      columns: D.map((name) => ({ name, role: name === "Note" ? "ignore" : ["Version", "Dimension", "Value", "Date"].includes(name) ? "dimension" : "attribute", type: "string" })),
    };
  }

  // Prices actually charged (CALC-PAST-001): Ridgeway's current period was set before the model's first forecast year,
  // so its prices are fixed in every pricing, with no Version column. Invented prices, rising 2% a year.
  if (cfg.pastPrices) {
    const rows = [];
    for (const [charge, price] of cfg.pastPrices.prices) {
      for (let fy = cfg.pastPrices.from; fy <= cfg.pastPrices.to; fy++) rows.push([start(fy), charge, (price * 1.02 ** (fy - cfg.pastPrices.from)).toFixed(2)]);
    }
    write(dir, "past_prices.csv", ["Date", "Charge", "Price"], rows);
    marking.past_prices = {
      dataset: "past_prices",
      file: "past_prices.csv",
      columns: [
        { name: "Date", role: "date", type: "date" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Price", role: "fact", type: "decimal", unit: "$ per unit of basis" },
      ],
    };
  }

  // marking (same columns as Southlake, plus pricings where made) and settings
  writeFileSync(new URL("marking.json", dir), JSON.stringify(marking, null, 2) + "\n");
  const settings = {
    firstFY: FIRST, lastFY: LAST, yearEndMonth: 6,
    trafficVersion: V.minimal, opexVersion: V.minimal, capexVersion: V.minimal, allocatorVersion: V.minimal, parameterVersion: V.minimal,
    pricingPeriods: cfg.periods ?? "PSE4: FY2028-FY2032; PSE5: FY2033-FY2037",
    cashFlowTiming: cfg.timing ?? "mid-year", revenueDaysBeforeYearEnd: cfg.revenueDays ?? 148, expenditureDaysBeforeYearEnd: 182,
    priceEscalation: "CPI", firstYearDepreciation: "next-year",
  };
  writeFileSync(new URL("settings.json", dir), JSON.stringify(settings, null, 2) + "\n");
  return { assets: aRows.length, projects: new Set(cRows.filter((r) => r[0] === V.minimal).map((r) => r[5])).size, traffic: tRows.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Shared asset-class list. Port Calder adds airbridges and lifts.
const classes = (big) => [
  ["Land", "Land", null],
  ["Land", "Land Improvements", 80],
  ["Airfield", "Runway", 40],
  ["Airfield", "Taxiways & Aprons", 35],
  ["Airfield", "Overlay", 15],
  ["Airfield", "Reseals", 12],
  ["Airfield", "Lighting", 20],
  ["Airfield", "Navigation Aids", 15],
  ["Buildings", "Buildings", 50],
  ["Buildings", "Furniture & Fittings", 10],
  ["Buildings", "Office Equipment", 5],
  ["Terminal Systems", "Baggage Handling", 20],
  ["Terminal Systems", "Security Screening", 10],
  ...(big ? [["Terminal Systems", "Airbridges", 25], ["Terminal Systems", "Lifts & Escalators", 25]] : []),
  ["Landside", "Car Parking & Roading", 25],
  ["Landside", "Utilities", 40],
  ["Vehicles & Plant", "Plant & Equipment", 12],
  ["Vehicles & Plant", "Motor Vehicles", 8],
  ["Vehicles & Plant", "Crash Fire Services", 15],
  ["Other", "Noise Mitigation", 15],
  ["Other", "Intangible", 5],
];

// ---------------------------------------------------------------------------------------------------------------
// Ridgeway Alpine: a tourist airport in a mountain basin.
const ridgeway = {
  id: "ridgeway", prefix: "RA", seed: 20261211, disposals: 8, wacc: "0.0750", pricings: true,
  // A three-year period already set (prices fixed, CALC-PAST-001), then five-year periods; actuals to FY2025.
  first: 2025, last: 2040,
  periods: "PSE4: FY2026-FY2028; PSE5: FY2029-FY2033; PSE6: FY2034-FY2038",
  timing: "days", revenueDays: 182,
  growth: {
    // by year from FY2026: strong tourist growth easing to FY2033, then steady
    slow: [0.05, 0.048, 0.046, 0.044, 0.042, 0.04, 0.038, 0.035, 0.025, 0.025, 0.024, 0.023, 0.022, 0.022, 0.02],
    high: [0.075, 0.072, 0.068, 0.065, 0.06, 0.055, 0.05, 0.045, 0.035, 0.035, 0.033, 0.03, 0.03, 0.03, 0.03],
    negative: [-0.07, -0.055, -0.04, -0.03, -0.02, -0.01, 0, 0.005, 0.005, 0.008, 0.008, 0.01, 0.01, 0.01, 0.01],
    // the forecast behind the last price setting: slower, then flat from FY2031
    plan: [0.035, 0.03, 0.028, 0.025, 0.02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  pastPrices: {
    from: 2026, to: 2028,
    prices: [
      ["Airfield international passenger", 8.85], ["Terminal international passenger", 9.7],
      ["Airfield domestic jet passenger", 6.6], ["Terminal domestic jet passenger", 7.45],
      ["Airfield turboprop passenger", 4.95], ["Terminal turboprop passenger", 7.1],
      ["GA fixed wing landing", 54], ["Helicopter landing", 34.5],
    ],
  },
  majorSummary: "terminal programme: check-in hall, terminal extension, gate lounges, refurbishment",
  plans: { renewals: "Renewals & Sustaining", dev: "Aero Development Plan", commercial: "Non-Aeronautical", major: "Terminal Programme" },
  groupNo: { Airfield: 1, Terminal: 2, Landside: 3, Corporate: 4, Commercial: 5 },
  traffic: [
    // airline, market, aircraft, weight band, base passengers (FY2025), seats, load factor, tonnes, time split, growth bias
    { airline: "Alpine Air", market: "Domestic", aircraft: "Narrowbody jet", band: "30t and over", base: 820000, seats: 180, lf: 0.86, mtow: 78, split: [["Peak", 0.45], ["Off-peak", 0.55]] },
    { airline: "Summit Airways", market: "Domestic", aircraft: "Narrowbody jet", band: "30t and over", base: 600000, seats: 186, lf: 0.84, mtow: 79, split: [["Peak", 0.45], ["Off-peak", 0.55]] },
    { airline: "Summit Airways", market: "Domestic", aircraft: "Turboprop", band: "5t to 30t", base: 95000, seats: 68, lf: 0.78, mtow: 23, bias: 0 },
    { airline: "Alpine Air", market: "International", aircraft: "Narrowbody jet", band: "30t and over", base: 360000, seats: 180, lf: 0.83, mtow: 79, split: [["Peak", 0.5], ["Off-peak", 0.5]], bias: 1.3 },
    { airline: "Tasman Star", market: "International", aircraft: "Narrowbody jet", band: "30t and over", base: 400000, seats: 174, lf: 0.85, mtow: 79, split: [["Peak", 0.5], ["Off-peak", 0.5]], bias: 1.3 },
    { airline: "Coral Sky", market: "International", aircraft: "Narrowbody jet", band: "30t and over", base: 130000, seats: 186, lf: 0.8, mtow: 79, split: [["Peak", 0.55], ["Off-peak", 0.45]], bias: 1.3, from: 2029 },
    { airline: "Scenic operators", market: "General aviation", aircraft: "Fixed wing", band: "Under 5t", base: 15200, mtow: 2, bias: 0.4 },
    { airline: "Heli operators", market: "General aviation", aircraft: "Helicopter", band: "Under 5t", base: 25800, mtow: 3, bias: 0.3 },
  ],
  opex: [
    ["Operations", "Airfield", "Airfield maintenance", "Airfield", 3650],
    ["Operations", "Airfield", "Rescue fire service", "Airfield", 4100],
    ["Operations", "Airfield", "Airside safety", "Airfield", 980],
    ["Operations", "Airfield", "Wildlife management", "Airfield", 240],
    ["Operations", "Airfield", "Snow and ice clearing", "Airfield", 760],
    ["Operations", "Airfield", "Navigation aids", "Airfield", 410],
    ["Operations", "Terminal", "Cleaning", "Terminal Services", 2450],
    ["Operations", "Terminal", "Terminal operations", "Terminal Services", 1850],
    ["Operations", "Terminal", "Baggage system maintenance", "Terminal Services", 920],
    ["Operations", "Terminal", "Security screening support", "Terminal Services", 640],
    ["Operations", "Terminal", "Utilities", "Floorplate", 1720],
    ["Operations", "Terminal", "Utilities recharge", "Floorplate", -380],
    ["Operations", "Terminal", "Building maintenance", "Floorplate", 1340],
    ["Operations", "Terminal", "Insurance (buildings)", "Floorplate", 560],
    ["Operations", "Terminal", "Rates", "Floorplate", 690],
    ["Operations", "Landside", "Roading maintenance", "Commercial", 380],
    ["Commercial", "Car parking", "Car park operations", "Commercial", 1450],
    ["Commercial", "Property", "Property management", "Commercial", 920],
    ["Commercial", "Retail", "Retail management", "Commercial", 610],
    ["Commercial", "Ground transport", "Ground transport", "Commercial", 330],
    ["Corporate", "Finance", "Finance", "Corporate", 1580],
    ["Corporate", "People", "Human resources", "Corporate", 1120],
    ["Corporate", "Technology", "IT services", "Corporate", 1960],
    ["Corporate", "Executive", "Executive office", "Corporate", 1250],
    ["Corporate", "Planning", "Master planning", "Corporate", 640],
    ["Corporate", "Planning", "Community and noise", "Corporate", 410],
    ["Corporate", "Insurance", "", "Corporate", 870],
    ["Corporate", "Legal", "Regulatory and legal", "Corporate", 720],
  ],
  majorOpex: [
    ["Operations", "Terminal", "Extended terminal operating costs", "Floorplate", 1500, 2032],
    ["Operations", "Terminal", "Extended terminal cleaning", "Terminal Services", 700, 2032],
  ],
  opexForecast: [
    ["Airfield", "pax_cpi", "Grows with passengers and inflation"],
    ["Terminal Services", "pax_cpi", "Grows with passengers and inflation"],
    ["Floorplate", "cpi", "Building costs follow inflation only"],
    ["Corporate", "cpi", "Overheads follow inflation only"],
    ["Commercial", "flat", "Non-aeronautical; held flat"],
  ],
  otherRevenue: [
    ["Terminal", "Airline leases", "Specified Terminal", 620],
    ["Terminal", "Check-in counter hire", "Specified Terminal", 210],
    ["Terminal", "Agency rental", "Specified Terminal", 340],
    ["General aviation", "GA parking and hangar fees", "General aviation", 480],
    ["General aviation", "Helicopter pad leases", "General aviation", 390],
  ],
  majorOtherRevenue: [["Terminal", "Extended terminal airline lounges", "Specified Terminal", 450, 2032]],
  classes: classes(false),
  assets: [
    { cls: "Land", pool: "Airfield", count: 6, cost: [800, 6000], names: ["Airfield land"], where: ["north block", "south block", "runway strip", "approach zone", "east block", "west block"] },
    { cls: "Land", pool: "Commercial", count: 4, cost: [600, 4000], names: ["Commercial land"], where: ["business park", "forecourt", "hotel site", "remote car park"] },
    { cls: "Land Improvements", pool: "Airfield", count: 10, cost: [200, 1800], names: ["Earthworks", "Drainage", "Fencing", "Landscaping"], where: ["runway strip", "apron", "perimeter", "taxiway A"] },
    { cls: "Runway", pool: "Airfield", count: 6, cost: [2500, 9000], names: ["Runway pavement", "Runway shoulder", "Runway end safety area"], where: ["05/23", "14/32", "threshold 05", "threshold 23"] },
    { cls: "Taxiways & Aprons", pool: "Airfield", count: 34, cost: [300, 4200], names: ["Apron stand", "Taxiway", "Apron slab", "Holding bay"], where: ["1", "2", "3", "4", "5", "6", "7", "8", "A", "B", "C", "GA"] },
    { cls: "Overlay", pool: "Airfield", count: 14, cost: [800, 4800], names: ["Runway overlay", "Taxiway overlay", "Apron overlay"], where: ["2014", "2016", "2018", "2020", "2022"] },
    { cls: "Reseals", pool: "Airfield", count: 20, cost: [150, 1200], names: ["Reseal", "Grooving", "Markings"], where: ["runway", "taxiway A", "taxiway B", "GA apron", "heliport"] },
    { cls: "Lighting", pool: "Airfield", count: 28, cost: [60, 900], names: ["Runway edge lights", "Approach lights", "Taxiway lights", "Apron floodlights", "PAPI"], where: ["05", "23", "east", "west", "GA"] },
    { cls: "Navigation Aids", pool: "Airfield", count: 12, cost: [80, 1100], names: ["Weather station", "Wind indicator", "Navigation aid", "Surveillance radar link"], where: ["north", "south", "tower", "ridge site"] },
    { cls: "Buildings", pool: "Floorplate", count: 24, cost: [400, 8000], names: ["Terminal wing", "Departure lounge", "Baggage hall", "Arrivals hall", "Plant room", "Gate lounge"], where: ["north", "south", "east", "west", "level 1", "level 2"] },
    { cls: "Buildings", pool: "Airfield", count: 8, cost: [400, 3500], names: ["Fire station", "Maintenance shed", "Snow equipment shed", "Airside workshop"], where: ["east", "west", "north", "south"] },
    { cls: "Buildings", pool: "Corporate", count: 4, cost: [600, 3000], names: ["Administration building", "Staff facilities"], where: ["main", "annex"] },
    { cls: "Buildings", pool: "Commercial", count: 8, cost: [300, 2500], names: ["Rental car building", "Retail unit", "Hangar", "Freight shed"], where: ["1", "2", "3", "4"] },
    { cls: "Furniture & Fittings", pool: "Floorplate", count: 40, cost: [30, 600], names: ["Seating", "Signage", "Check-in desks", "Toilets fitout", "Lounge fitout", "Gate fitout"], where: ["gate 1", "gate 2", "gate 3", "gate 4", "gate 5", "domestic", "international"] },
    { cls: "Office Equipment", pool: "Corporate", count: 16, cost: [15, 180], names: ["Office equipment", "Meeting room AV", "Workstations"], where: ["admin", "operations", "finance", "planning"] },
    { cls: "Baggage Handling", pool: "Terminal Services", count: 14, cost: [150, 2800], names: ["Baggage conveyor", "Baggage carousel", "Make-up belt", "Baggage controls"], where: ["domestic", "international", "outsize", "line 1", "line 2"] },
    { cls: "Security Screening", pool: "Terminal Services", count: 14, cost: [80, 1400], names: ["Screening lane", "Hold baggage screening unit", "Body scanner", "Access control"], where: ["domestic", "international", "staff", "1", "2"] },
    { cls: "Car Parking & Roading", pool: "Commercial", count: 30, cost: [100, 2600], names: ["Car park", "Access road", "Forecourt", "Footpath", "Bus lane"], where: ["P1", "P2", "P3", "long stay", "staff", "rental", "north", "south"] },
    { cls: "Utilities", pool: "Floorplate", count: 26, cost: [100, 1900], names: ["Water main", "Wastewater", "Stormwater", "Power reticulation", "Fuel line", "Fibre network"], where: ["terminal", "airside", "landside", "east", "west"] },
    { cls: "Plant & Equipment", pool: "Terminal Services", count: 24, cost: [40, 900], names: ["Air conditioning unit", "Boiler", "Generator", "Lift", "Fire system"], where: ["terminal north", "terminal south", "baggage hall", "plant room"] },
    { cls: "Plant & Equipment", pool: "Airfield", count: 12, cost: [60, 1200], names: ["Snow plough", "De-icing rig", "Runway sweeper", "Grass mower"], where: ["1", "2", "3", "4"] },
    { cls: "Motor Vehicles", pool: "Airfield", count: 16, cost: [40, 220], names: ["Airside utility vehicle", "Operations car", "Follow-me vehicle"], where: ["1", "2", "3", "4", "5"] },
    { cls: "Motor Vehicles", pool: "Corporate", count: 6, cost: [35, 90], names: ["Pool car"], where: ["1", "2", "3"] },
    { cls: "Crash Fire Services", pool: "Airfield", count: 10, cost: [300, 1600], names: ["Fire appliance", "Rescue tender", "Breathing apparatus set"], where: ["1", "2", "3", "4"] },
    { cls: "Noise Mitigation", pool: "Airfield", count: 12, cost: [50, 600], names: ["Noise insulation package", "Noise monitor"], where: ["zone A", "zone B", "zone C", "zone D"] },
    { cls: "Intangible", pool: "Corporate", count: 12, cost: [50, 900], names: ["Finance system", "Operations database", "Website", "Asset management system", "Common-use software"], where: ["v1", "v2", "upgrade"] },
  ],
  renewalCount: 104,
  renewals: [
    { group: "Airfield", stream: "Pavements", name: "Runway reseal", cls: "Reseals", pool: "Airfield", cost: [400, 1600] },
    { group: "Airfield", stream: "Pavements", name: "Taxiway rehabilitation", cls: "Taxiways & Aprons", pool: "Airfield", cost: [300, 1500], years: 2 },
    { group: "Airfield", stream: "Pavements", name: "Apron slab replacement", cls: "Taxiways & Aprons", pool: "Airfield", cost: [250, 1200] },
    { group: "Airfield", stream: "Lighting", name: "Airfield lighting renewal", cls: "Lighting", pool: "Airfield", cost: [100, 700] },
    { group: "Airfield", stream: "Navigation", name: "Navigation aid renewal", cls: "Navigation Aids", pool: "Airfield", cost: [100, 600] },
    { group: "Airfield", stream: "Vehicles", name: "Fire appliance replacement", cls: "Crash Fire Services", pool: "Airfield", cost: [700, 1500] },
    { group: "Airfield", stream: "Vehicles", name: "Snow plant replacement", cls: "Plant & Equipment", pool: "Airfield", cost: [200, 900] },
    { group: "Airfield", stream: "Vehicles", name: "Airside vehicle replacement", cls: "Motor Vehicles", pool: "Airfield", cost: [60, 200] },
    { group: "Airfield", stream: "Noise Mitigation", name: "Noise insulation programme", cls: "Noise Mitigation", pool: "Airfield", cost: [150, 500] },
    { group: "Terminal", stream: "Building", name: "Terminal roof renewal", cls: "Buildings", pool: "Floorplate", cost: [300, 1400] },
    { group: "Terminal", stream: "Fitout", name: "Gate lounge refresh", cls: "Furniture & Fittings", pool: "Floorplate", cost: [100, 500] },
    { group: "Terminal", stream: "Fitout", name: "Toilet refurbishment", cls: "Furniture & Fittings", pool: "Floorplate", cost: [120, 400] },
    { group: "Terminal", stream: "Systems", name: "Baggage system renewal", cls: "Baggage Handling", pool: "Terminal Services", cost: [200, 1400] },
    { group: "Terminal", stream: "Systems", name: "Screening equipment renewal", cls: "Security Screening", pool: "Terminal Services", cost: [150, 900] },
    { group: "Terminal", stream: "Building services", name: "HVAC renewal", cls: "Plant & Equipment", pool: "Terminal Services", cost: [100, 700] },
    { group: "Terminal", stream: "Technology", name: "Flight information displays", cls: "Office Equipment", pool: "Terminal Services", cost: [60, 300] },
    { group: "Landside", stream: "Roading", name: "Car park resurfacing", cls: "Car Parking & Roading", pool: "Commercial", cost: [150, 900] },
    { group: "Landside", stream: "Utilities", name: "Water and wastewater renewal", cls: "Utilities", pool: "Floorplate", cost: [100, 800] },
    { group: "Corporate", stream: "Technology", name: "Corporate systems upgrade", cls: "Intangible", pool: "Corporate", cost: [100, 600] },
    { group: "Corporate", stream: "Vehicles", name: "Pool car replacement", cls: "Motor Vehicles", pool: "Corporate", cost: [40, 120] },
  ],
  minimalDev: [
    { group: "Airfield", stream: "Pavements", name: "Runway and taxiway strengthening", first: 2026, years: 2, parts: [["Taxiways & Aprons", "Airfield", 30000], ["Runway", "Airfield", 8000]] },
    { group: "Terminal", stream: "Systems", name: "Baggage hall and screening upgrade", first: 2026, years: 3, parts: [["Baggage Handling", "Terminal Services", 13000], ["Security Screening", "Terminal Services", 4000], ["Buildings", "Floorplate", 3000]] },
    { group: "Airfield", stream: "Pavements", name: "Remote stand", first: 2028, years: 2, parts: [["Taxiways & Aprons", "Airfield", 4200]] },
  ],
  minimalCommercial: [
    { group: "Commercial", stream: "Property", name: "Rental car service centre", first: 2028, years: 2, parts: [["Buildings", "Commercial", 3800]] },
  ],
  // The terminal programme: four packages, most of it commissioned after PSE5 starts.
  majorDev: [
    { group: "Terminal", stream: "Terminal programme", name: "Check-in hall upgrade", first: 2028, years: 2, parts: [["Buildings", "Floorplate", 28000], ["Baggage Handling", "Terminal Services", 6000], ["Intangible", "Terminal Services", 2000]] },
    { group: "Terminal", stream: "Terminal programme", name: "Terminal extension", first: 2030, years: 3, parts: [["Buildings", "Floorplate", 120000], ["Furniture & Fittings", "Floorplate", 15000], ["Baggage Handling", "Terminal Services", 18000], ["Security Screening", "Terminal Services", 9000], ["Plant & Equipment", "Terminal Services", 10000]] },
    { group: "Terminal", stream: "Terminal programme", name: "Gate lounge expansion", first: 2031, years: 3, parts: [["Buildings", "Floorplate", 80000], ["Furniture & Fittings", "Floorplate", 12000]] },
    { group: "Terminal", stream: "Terminal programme", name: "Terminal refurbishment", first: 2033, years: 2, parts: [["Buildings", "Floorplate", 55000], ["Furniture & Fittings", "Floorplate", 10000], ["Plant & Equipment", "Terminal Services", 5000]] },
    // and the airfield and landside works that go with it
    { group: "Airfield", stream: "Apron", name: "Apron and taxiway link", first: 2031, years: 2, parts: [["Taxiways & Aprons", "Airfield", 14000], ["Lighting", "Airfield", 1500]] },
    { group: "Landside", stream: "Roading", name: "Forecourt and ground transport", first: 2030, years: 2, parts: [["Car Parking & Roading", "Commercial", 9000]] },
  ],
  replacedStreams: ["Fitout", "Building"],
  replacedFrom: 2032,
  allocators: [
    ["Corporate", "Airfield", 0.32],
    ["Corporate", "Floorplate", 0.28],
    ["Corporate", "Terminal Services", 0.08],
    ["Corporate", "Commercial", 0.32],
    ["Airfield", "Airfield till", 0.94],
    ["Airfield", "Commercial", 0.06],
    ["Airfield till", "Scheduled airfield", 0.9],
    ["Airfield till", "General aviation", 0.1],
    ["Scheduled airfield", "Airfield international", 0.41],
    ["Scheduled airfield", "Airfield domestic jet", 0.57],
    ["Scheduled airfield", "Airfield turboprop", 0.02],
    ["General aviation", "Fixed wing", 0.45],
    ["General aviation", "Helicopters", 0.55],
    ["Floorplate", "Specified Terminal", 0.8],
    ["Floorplate", "Commercial", 0.2],
    ["Terminal Services", "Specified Terminal", 1],
    ["Specified Terminal", "Terminal international", 0.47],
    ["Specified Terminal", "Terminal domestic jet", 0.5],
    ["Specified Terminal", "Terminal turboprop", 0.03],
  ],
  // airfield and terminal charges per passenger for each category (international, domestic jet, turboprop), and per landing for GA
  charges: [
    { charge: "Airfield international passenger", recovers: "Airfield international", basis: "Passengers", market: "International" },
    { charge: "Airfield domestic jet passenger", recovers: "Airfield domestic jet", basis: "Passengers", market: "Domestic", aircraft: "Narrowbody jet" },
    { charge: "Airfield turboprop passenger", recovers: "Airfield turboprop", basis: "Passengers", market: "Domestic", aircraft: "Turboprop" },
    { charge: "Terminal international passenger", recovers: "Terminal international", basis: "Passengers", market: "International" },
    { charge: "Terminal domestic jet passenger", recovers: "Terminal domestic jet", basis: "Passengers", market: "Domestic", aircraft: "Narrowbody jet" },
    { charge: "Terminal turboprop passenger", recovers: "Terminal turboprop", basis: "Passengers", market: "Domestic", aircraft: "Turboprop" },
    { charge: "GA fixed wing landing", recovers: "Fixed wing", basis: "Movements", market: "General aviation", aircraft: "Fixed wing" },
    { charge: "Helicopter landing", recovers: "Helicopters", basis: "Movements", market: "General aviation", aircraft: "Helicopter" },
  ],
  published: [
    ["International passenger charge", "Airfield international passenger"],
    ["International passenger charge", "Terminal international passenger"],
    ["Domestic jet passenger charge", "Airfield domestic jet passenger"],
    ["Domestic jet passenger charge", "Terminal domestic jet passenger"],
    ["Turboprop passenger charge", "Airfield turboprop passenger"],
    ["Turboprop passenger charge", "Terminal turboprop passenger"],
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Port Calder International: a large hub with separate airfield and terminal charges.
const seg = (airline, market, aircraft, band, base, seats, lf, mtow, opts = {}) => ({ airline, market, aircraft, band, base, seats, lf, mtow, ...opts });
const PEAK = { split: [["Peak", 0.4], ["Off-peak", 0.6]] };
const portcalder = {
  id: "portcalder", prefix: "PC", seed: 20261212, disposals: 12, wacc: "0.0718",
  majorSummary: "integrated terminal in three stages, Pier C, second runway enabling works",
  plans: { renewals: "Asset Renewals", dev: "Aeronautical Development", commercial: "Property Development", major: "Integrated Terminal Programme" },
  groupNo: { Airfield: 1, Terminal: 2, Landside: 3, Corporate: 4, Commercial: 5 },
  traffic: [
    seg("Kestrel Airlines", "International", "A380", "300t and over", 820000, 480, 0.84, 575, { ...PEAK, bias: 1.1 }),
    seg("Kestrel Airlines", "International", "B777-300ER", "300t and over", 1450000, 350, 0.85, 351, { ...PEAK, bias: 1.1 }),
    seg("Kestrel Airlines", "International", "B787-9", "100t to 300t", 1620000, 290, 0.86, 254, { ...PEAK, bias: 1.2 }),
    seg("Kestrel Airlines", "International", "A321neo", "25t to 100t", 980000, 196, 0.84, 97, { ...PEAK, bias: 1.1 }),
    seg("Harbour Air", "International", "A350-900", "100t to 300t", 1180000, 310, 0.85, 283, { ...PEAK, bias: 1.2 }),
    seg("Harbour Air", "International", "A330-300", "100t to 300t", 640000, 290, 0.83, 242, { ...PEAK, bias: 1.0 }),
    seg("Meridian Pacific", "International", "B787-9", "100t to 300t", 720000, 290, 0.84, 254, { ...PEAK, bias: 1.3 }),
    seg("Meridian Pacific", "International", "B737-8", "25t to 100t", 540000, 175, 0.86, 82, { ...PEAK, bias: 1.2 }),
    seg("Lantern Airways", "International", "B777-300ER", "300t and over", 610000, 350, 0.82, 351, { ...PEAK, bias: 1.3 }),
    seg("Lantern Airways", "International", "A350-1000", "300t and over", 380000, 350, 0.84, 319, { ...PEAK, bias: 1.4, from: 2030 }),
    seg("Bluefin Air", "International", "A320neo", "25t to 100t", 450000, 180, 0.87, 79, { ...PEAK, bias: 1.1 }),
    seg("Kestrel Airlines", "Domestic", "A321neo", "25t to 100t", 2650000, 214, 0.86, 97, PEAK),
    seg("Kestrel Airlines", "Domestic", "A320neo", "25t to 100t", 2900000, 180, 0.86, 79, PEAK),
    seg("Bluefin Air", "Domestic", "A320neo", "25t to 100t", 1750000, 186, 0.85, 79, PEAK),
    seg("Bluefin Air", "Domestic", "B737-800", "25t to 100t", 980000, 175, 0.84, 79, PEAK),
    seg("Southern Link", "Domestic", "E190", "25t to 100t", 420000, 100, 0.8, 52, PEAK),
    seg("Kestrel Regional", "Regional", "ATR 72-600", "5t to 25t", 1250000, 68, 0.79, 23, { bias: 0.8 }),
    seg("Kestrel Regional", "Regional", "Dash 8-300", "5t to 25t", 520000, 50, 0.76, 19, { bias: 0.7 }),
    seg("Skyline Commuter", "Regional", "Saab 340", "5t to 25t", 180000, 34, 0.72, 13, { bias: 0.6 }),
    seg("Skyline Commuter", "Regional", "Beech 1900", "5t to 25t", 60000, 19, 0.7, 8, { bias: 0.5, from: 2028 }),
    seg("Cargo Pacific", "Freight", "B777F", "300t and over", 1450, 0, 0, 348, { seats: 0 }),
    seg("Cargo Pacific", "Freight", "B767-300F", "100t to 300t", 2100, 0, 0, 187, { seats: 0 }),
    seg("Kestrel Freight", "Freight", "ATR 72F", "5t to 25t", 3800, 0, 0, 23, { seats: 0 }),
    seg("Charter operators", "General aviation", "Business jet", "5t to 25t", 4200, 0, 0, 20, { seats: 0, bias: 0.8 }),
    seg("Aero clubs", "General aviation", "Fixed wing", "Under 5t", 11500, 0, 0, 2, { seats: 0, bias: 0.4 }),
    seg("Emergency services", "General aviation", "Helicopter", "Under 5t", 5200, 0, 0, 4, { seats: 0, bias: 0.4 }),
  ],
  opex: [
    ["Operations", "Airfield", "Airfield maintenance", "Airfield", 18500],
    ["Operations", "Airfield", "Rescue fire service", "Airfield", 16800],
    ["Operations", "Airfield", "Airside safety and compliance", "Airfield", 5400],
    ["Operations", "Airfield", "Apron management", "Airfield", 7200],
    ["Operations", "Airfield", "Wildlife management", "Airfield", 950],
    ["Operations", "Airfield", "Airfield lighting maintenance", "Airfield", 3100],
    ["Operations", "Airfield", "Airfield electricity", "Airfield", 2600],
    ["Operations", "International terminal", "International cleaning", "International terminal", 11800],
    ["Operations", "International terminal", "International terminal operations", "International terminal", 9400],
    ["Operations", "International terminal", "Airbridge operations", "International terminal", 4300],
    ["Operations", "International terminal", "International utilities", "International terminal", 7600],
    ["Operations", "Domestic terminal", "Domestic cleaning", "Domestic terminal", 6200],
    ["Operations", "Domestic terminal", "Domestic terminal operations", "Domestic terminal", 5100],
    ["Operations", "Domestic terminal", "Domestic utilities", "Domestic terminal", 3900],
    ["Operations", "Regional terminal", "Regional terminal operations", "Regional terminal", 1900],
    ["Operations", "Regional terminal", "Regional utilities", "Regional terminal", 800],
    ["Operations", "Common terminal", "Baggage system operations", "Common terminal", 13600],
    ["Operations", "Common terminal", "Hold baggage screening", "Common terminal", 6900],
    ["Operations", "Common terminal", "Terminal security", "Common terminal", 8200],
    ["Operations", "Common terminal", "Building maintenance", "Common terminal", 9800],
    ["Operations", "Common terminal", "Lifts and escalators", "Common terminal", 2700],
    ["Operations", "Common terminal", "Utilities recharge", "Common terminal", -2400],
    ["Operations", "Common terminal", "Customer service", "Common terminal", 3600],
    ["Operations", "Common terminal", "Insurance (terminals)", "Common terminal", 4100],
    ["Operations", "Common terminal", "Rates", "Common terminal", 5300],
    ["Commercial", "Car parking", "Car park operations", "Commercial", 9600],
    ["Commercial", "Property", "Property management", "Commercial", 7400],
    ["Commercial", "Retail", "Retail and duty free", "Commercial", 5800],
    ["Commercial", "Ground transport", "Ground transport", "Commercial", 2900],
    ["Commercial", "Freight", "Freight precinct", "Commercial", 1800],
    ["Corporate", "Finance", "Finance", "Corporate", 8900],
    ["Corporate", "Finance", "Treasury", "Corporate", 1400],
    ["Corporate", "People", "Human resources", "Corporate", 6200],
    ["Corporate", "People", "Health and safety", "Corporate", 2300],
    ["Corporate", "Technology", "IT services", "Corporate", 14800],
    ["Corporate", "Technology", "Cyber security", "Corporate", 3900],
    ["Corporate", "Executive", "Executive office", "Corporate", 5200],
    ["Corporate", "Planning", "Master planning", "Corporate", 3100],
    ["Corporate", "Planning", "Sustainability", "Corporate", 1900],
    ["Corporate", "Planning", "Community and noise", "Corporate", 1600],
    ["Corporate", "Insurance", "", "Corporate", 4700],
    ["Corporate", "Legal", "Regulatory and legal", "Corporate", 4400],
    ["Corporate", "Aeronautical", "Airline relations", "Corporate", 2100],
  ],
  majorOpex: [
    ["Operations", "International terminal", "Pier C operations", "International terminal", 6200, 2031],
    ["Operations", "Common terminal", "Integrated terminal operating costs", "Common terminal", 14500, 2033],
    ["Operations", "Common terminal", "Programme transition costs", "Common terminal", 3200, 2029],
  ],
  opexForecast: [
    ["Airfield", "pax_cpi", "Grows with passengers and inflation"],
    ["International terminal", "pax_cpi", "Grows with passengers and inflation"],
    ["Domestic terminal", "pax_cpi", "Grows with passengers and inflation"],
    ["Regional terminal", "pax_cpi", "Grows with passengers and inflation"],
    ["Common terminal", "pax_cpi", "Grows with passengers and inflation"],
    ["Corporate", "cpi", "Overheads follow inflation only"],
    ["Commercial", "flat", "Non-aeronautical; held flat"],
  ],
  otherRevenue: [
    ["Terminal", "Airline lounges", "International terminal", 4200],
    ["Terminal", "Airline offices", "Domestic terminal", 1800],
    ["Terminal", "Check-in counter hire", "Common terminal", 2600],
    ["Terminal", "Border agency rental", "International terminal", 3100],
    ["Airfield", "Aircraft parking", "Airfield", 5400],
    ["Airfield", "Ground handling licences", "Airfield", 2200],
    ["General aviation", "GA hangar fees", "General aviation", 620],
  ],
  majorOtherRevenue: [
    ["Terminal", "Pier C lounges", "International terminal", 2800, 2031],
    ["Airfield", "Pier C aircraft parking", "Airfield", 1600, 2031],
  ],
  classes: classes(true),
  assets: [
    { cls: "Land", pool: "Airfield", count: 8, cost: [8000, 60000], names: ["Airfield land"], where: ["north", "south", "east", "west", "runway 2 corridor", "approach", "cargo zone", "fuel farm"] },
    { cls: "Land", pool: "Commercial", count: 6, cost: [5000, 40000], names: ["Commercial land"], where: ["business park", "hotel precinct", "freight precinct", "retail park", "car park block", "logistics"] },
    { cls: "Land Improvements", pool: "Airfield", count: 12, cost: [800, 9000], names: ["Earthworks", "Drainage", "Seawall", "Perimeter fencing"], where: ["north", "south", "runway strip", "cargo apron"] },
    { cls: "Runway", pool: "Airfield", count: 6, cost: [30000, 120000], names: ["Runway pavement", "Runway shoulders", "Runway end safety area"], where: ["16R/34L", "16L/34R", "north end", "south end"] },
    { cls: "Taxiways & Aprons", pool: "Airfield", count: 48, cost: [2000, 26000], names: ["Taxiway", "Apron", "Stand", "Holding bay", "Rapid exit taxiway"], where: ["A", "B", "C", "D", "E", "F", "G", "H", "pier A", "pier B", "cargo", "remote", "domestic", "regional"] },
    { cls: "Overlay", pool: "Airfield", count: 14, cost: [6000, 30000], names: ["Runway overlay", "Taxiway overlay", "Apron overlay"], where: ["2013", "2015", "2017", "2019", "2021", "2023"] },
    { cls: "Reseals", pool: "Airfield", count: 14, cost: [800, 6000], names: ["Reseal", "Grooving", "Markings"], where: ["runway", "taxiway A", "taxiway B", "cargo apron", "regional apron"] },
    { cls: "Lighting", pool: "Airfield", count: 26, cost: [400, 6500], names: ["Runway edge lights", "Centreline lights", "Approach lighting", "Stand guidance", "Apron floodlights"], where: ["16R", "34L", "16L", "34R", "pier A", "pier B", "cargo"] },
    { cls: "Navigation Aids", pool: "Airfield", count: 12, cost: [600, 7000], names: ["Instrument landing system", "Surface movement radar", "Weather system", "Navigation aid"], where: ["16R", "34L", "16L", "tower"] },
    { cls: "Buildings", pool: "International terminal", count: 16, cost: [8000, 90000], names: ["International pier", "Departure hall", "Arrivals hall", "Border processing hall", "Gate lounge"], where: ["A", "B", "north", "south", "level 1", "level 2"] },
    { cls: "Buildings", pool: "Domestic terminal", count: 12, cost: [5000, 60000], names: ["Domestic pier", "Departure lounge", "Baggage reclaim hall", "Food court"], where: ["north", "south", "level 1", "level 2"] },
    { cls: "Buildings", pool: "Regional terminal", count: 6, cost: [2000, 14000], names: ["Regional lounge", "Regional check-in hall", "Regional gates"], where: ["east", "west"] },
    { cls: "Buildings", pool: "Common terminal", count: 8, cost: [5000, 40000], names: ["Central plant building", "Baggage make-up hall", "Connector building"], where: ["1", "2", "3"] },
    { cls: "Buildings", pool: "Airfield", count: 6, cost: [3000, 20000], names: ["Fire station", "Airfield maintenance depot", "Ground equipment building"], where: ["north", "south"] },
    { cls: "Buildings", pool: "Corporate", count: 4, cost: [4000, 18000], names: ["Head office", "Operations centre"], where: ["main", "annex"] },
    { cls: "Buildings", pool: "Commercial", count: 10, cost: [3000, 30000], names: ["Freight terminal", "Hangar", "Rental car centre", "Office building", "Hotel podium"], where: ["1", "2", "3", "4"] },
    { cls: "Furniture & Fittings", pool: "International terminal", count: 20, cost: [200, 4000], names: ["Seating", "Signage", "Lounge fitout", "Gate fitout", "Toilet fitout"], where: ["gate 1", "gate 4", "gate 8", "gate 12", "gate 16", "pier A", "pier B"] },
    { cls: "Furniture & Fittings", pool: "Domestic terminal", count: 14, cost: [150, 2500], names: ["Seating", "Signage", "Gate fitout", "Toilet fitout"], where: ["gate 20", "gate 24", "gate 28", "north", "south"] },
    { cls: "Furniture & Fittings", pool: "Regional terminal", count: 6, cost: [80, 800], names: ["Seating", "Signage", "Check-in desks"], where: ["east", "west"] },
    { cls: "Office Equipment", pool: "Corporate", count: 12, cost: [50, 900], names: ["Workstations", "Meeting room AV", "Operations centre displays"], where: ["head office", "operations", "finance"] },
    { cls: "Baggage Handling", pool: "Common terminal", count: 18, cost: [1500, 22000], names: ["Baggage conveyor", "Baggage sorter", "Make-up carousel", "Reclaim belt", "Early bag store"], where: ["international", "domestic", "transfer", "line 1", "line 2", "line 3"] },
    { cls: "Security Screening", pool: "Common terminal", count: 14, cost: [600, 9000], names: ["Screening lane", "Hold baggage screening unit", "Body scanner", "Access control system"], where: ["international", "domestic", "staff", "transfer"] },
    { cls: "Airbridges", pool: "International terminal", count: 18, cost: [1800, 4200], names: ["Airbridge"], where: ["gate 1", "gate 2", "gate 3", "gate 4", "gate 5", "gate 6", "gate 7", "gate 8", "gate 9", "gate 10", "gate 11", "gate 12"] },
    { cls: "Airbridges", pool: "Domestic terminal", count: 10, cost: [1500, 3200], names: ["Airbridge"], where: ["gate 20", "gate 21", "gate 22", "gate 23", "gate 24", "gate 25"] },
    { cls: "Lifts & Escalators", pool: "Common terminal", count: 14, cost: [300, 2500], names: ["Lift", "Escalator", "Travelator"], where: ["international", "domestic", "connector", "car park"] },
    { cls: "Car Parking & Roading", pool: "Commercial", count: 22, cost: [800, 25000], names: ["Car park", "Access road", "Forecourt", "Bus interchange", "Taxi rank"], where: ["P1", "P2", "P3", "P4", "long stay", "staff", "north", "south"] },
    { cls: "Utilities", pool: "Common terminal", count: 14, cost: [800, 12000], names: ["Water main", "Wastewater", "Stormwater", "High-voltage network", "Fibre network"], where: ["terminal", "airside", "landside"] },
    { cls: "Utilities", pool: "Airfield", count: 8, cost: [600, 8000], names: ["Fuel hydrant", "Airfield power", "Stormwater"], where: ["pier A", "pier B", "cargo", "remote"] },
    { cls: "Plant & Equipment", pool: "Common terminal", count: 16, cost: [300, 6000], names: ["Chiller", "Boiler", "Generator", "Air handling unit", "Fire system"], where: ["central plant", "international", "domestic", "regional"] },
    { cls: "Plant & Equipment", pool: "Airfield", count: 10, cost: [200, 3000], names: ["Runway sweeper", "Ground power unit", "Pre-conditioned air unit", "Rubber removal unit"], where: ["1", "2", "3"] },
    { cls: "Motor Vehicles", pool: "Airfield", count: 12, cost: [60, 400], names: ["Airside utility vehicle", "Follow-me vehicle", "Operations car"], where: ["1", "2", "3", "4"] },
    { cls: "Motor Vehicles", pool: "Corporate", count: 4, cost: [40, 100], names: ["Pool car"], where: ["1", "2"] },
    { cls: "Crash Fire Services", pool: "Airfield", count: 8, cost: [900, 2200], names: ["Fire appliance", "Rescue tender", "Command vehicle"], where: ["1", "2", "3"] },
    { cls: "Noise Mitigation", pool: "Airfield", count: 10, cost: [300, 4000], names: ["Noise insulation package", "Noise monitor", "Ground run enclosure"], where: ["zone A", "zone B", "zone C"] },
    { cls: "Intangible", pool: "Corporate", count: 12, cost: [300, 9000], names: ["Finance system", "Airport operating database", "Website", "Asset management system", "Common-use software"], where: ["v1", "v2", "upgrade"] },
  ],
  renewalCount: 108,
  renewals: [
    { group: "Airfield", stream: "Pavements", name: "Runway reseal", cls: "Reseals", pool: "Airfield", cost: [2000, 9000] },
    { group: "Airfield", stream: "Pavements", name: "Taxiway rehabilitation", cls: "Taxiways & Aprons", pool: "Airfield", cost: [2000, 12000], years: 2 },
    { group: "Airfield", stream: "Pavements", name: "Apron panel replacement", cls: "Taxiways & Aprons", pool: "Airfield", cost: [1000, 8000] },
    { group: "Airfield", stream: "Lighting", name: "Airfield lighting renewal", cls: "Lighting", pool: "Airfield", cost: [800, 5000] },
    { group: "Airfield", stream: "Navigation", name: "Navigation aid renewal", cls: "Navigation Aids", pool: "Airfield", cost: [600, 4000] },
    { group: "Airfield", stream: "Vehicles", name: "Fire appliance replacement", cls: "Crash Fire Services", pool: "Airfield", cost: [1200, 2200] },
    { group: "Airfield", stream: "Vehicles", name: "Airside plant replacement", cls: "Plant & Equipment", pool: "Airfield", cost: [300, 2500] },
    { group: "Terminal", stream: "International", name: "International gate refurbishment", cls: "Furniture & Fittings", pool: "International terminal", cost: [500, 3500] },
    { group: "Terminal", stream: "International", name: "Airbridge refurbishment", cls: "Airbridges", pool: "International terminal", cost: [600, 2500] },
    { group: "Terminal", stream: "Domestic", name: "Domestic gate refurbishment", cls: "Furniture & Fittings", pool: "Domestic terminal", cost: [400, 2500] },
    { group: "Terminal", stream: "Domestic", name: "Domestic roof renewal", cls: "Buildings", pool: "Domestic terminal", cost: [1500, 7000] },
    { group: "Terminal", stream: "Regional", name: "Regional lounge refresh", cls: "Furniture & Fittings", pool: "Regional terminal", cost: [150, 900] },
    { group: "Terminal", stream: "Common systems", name: "Baggage system renewal", cls: "Baggage Handling", pool: "Common terminal", cost: [1500, 9000], years: 2 },
    { group: "Terminal", stream: "Common systems", name: "Screening equipment renewal", cls: "Security Screening", pool: "Common terminal", cost: [800, 5000] },
    { group: "Terminal", stream: "Common systems", name: "Lift and escalator renewal", cls: "Lifts & Escalators", pool: "Common terminal", cost: [300, 2000] },
    { group: "Terminal", stream: "Building services", name: "HVAC renewal", cls: "Plant & Equipment", pool: "Common terminal", cost: [500, 4000] },
    { group: "Landside", stream: "Roading", name: "Car park resurfacing", cls: "Car Parking & Roading", pool: "Commercial", cost: [600, 4500] },
    { group: "Landside", stream: "Utilities", name: "Utility network renewal", cls: "Utilities", pool: "Common terminal", cost: [500, 5000] },
    { group: "Corporate", stream: "Technology", name: "Corporate systems upgrade", cls: "Intangible", pool: "Corporate", cost: [500, 4000] },
    { group: "Corporate", stream: "Technology", name: "Workplace technology refresh", cls: "Office Equipment", pool: "Corporate", cost: [200, 900] },
  ],
  minimalDev: [
    { group: "Airfield", stream: "Apron", name: "Remote stands", first: 2028, years: 2, parts: [["Taxiways & Aprons", "Airfield", 38000]] },
    { group: "Airfield", stream: "Taxiway", name: "Rapid exit taxiway", first: 2030, years: 1, parts: [["Taxiways & Aprons", "Airfield", 16000]] },
    { group: "Terminal", stream: "International", name: "Border processing upgrade", first: 2028, years: 2, parts: [["Buildings", "International terminal", 24000], ["Security Screening", "Common terminal", 6000]] },
    { group: "Terminal", stream: "Domestic", name: "Domestic security consolidation", first: 2029, years: 1, parts: [["Security Screening", "Common terminal", 9000]] },
  ],
  minimalCommercial: [
    { group: "Commercial", stream: "Property", name: "Freight terminal extension", first: 2029, years: 2, parts: [["Buildings", "Commercial", 28000]] },
  ],
  majorDev: [
    { group: "Terminal", stream: "Integrated terminal", name: "Integrated terminal stage 1 (domestic move)", first: 2029, years: 4, parts: [["Buildings", "Domestic terminal", 420000], ["Furniture & Fittings", "Domestic terminal", 38000], ["Airbridges", "Domestic terminal", 24000], ["Lifts & Escalators", "Common terminal", 18000]] },
    { group: "Terminal", stream: "Integrated terminal", name: "Integrated terminal stage 2 (regional move)", first: 2032, years: 3, parts: [["Buildings", "Regional terminal", 120000], ["Furniture & Fittings", "Regional terminal", 9000]] },
    { group: "Terminal", stream: "Integrated terminal", name: "Integrated terminal stage 3 (central processor)", first: 2033, years: 4, parts: [["Buildings", "Common terminal", 310000], ["Plant & Equipment", "Common terminal", 45000]] },
    { group: "Terminal", stream: "Integrated terminal", name: "Integrated baggage system", first: 2030, years: 4, parts: [["Baggage Handling", "Common terminal", 165000]] },
    { group: "Terminal", stream: "Integrated terminal", name: "Central screening", first: 2031, years: 2, parts: [["Security Screening", "Common terminal", 42000]] },
    { group: "Terminal", stream: "Integrated terminal", name: "Old domestic terminal demolition", first: 2033, years: 1, parts: [["Land Improvements", "Domestic terminal", 14000]] },
    { group: "Terminal", stream: "Pier C", name: "Pier C building", first: 2028, years: 3, parts: [["Buildings", "International terminal", 260000], ["Furniture & Fittings", "International terminal", 22000]] },
    { group: "Terminal", stream: "Pier C", name: "Pier C airbridges", first: 2030, years: 1, parts: [["Airbridges", "International terminal", 28000]] },
    { group: "Terminal", stream: "Technology", name: "Common-use passenger processing", first: 2030, years: 2, parts: [["Intangible", "Common terminal", 26000]] },
    { group: "Airfield", stream: "Pier C", name: "Pier C apron", first: 2028, years: 2, parts: [["Taxiways & Aprons", "Airfield", 145000], ["Lighting", "Airfield", 9000]] },
    { group: "Airfield", stream: "Second runway", name: "Second runway enabling earthworks", first: 2031, years: 3, parts: [["Land Improvements", "Airfield", 180000]] },
    { group: "Airfield", stream: "Second runway", name: "Second runway pavement", first: 2034, years: 3, parts: [["Runway", "Airfield", 420000], ["Lighting", "Airfield", 26000], ["Navigation Aids", "Airfield", 18000]] },
    { group: "Airfield", stream: "Taxiway", name: "Northern taxiway system", first: 2030, years: 3, parts: [["Taxiways & Aprons", "Airfield", 120000]] },
    { group: "Airfield", stream: "Apron", name: "Domestic apron reconfiguration", first: 2031, years: 2, parts: [["Taxiways & Aprons", "Airfield", 64000]] },
    { group: "Airfield", stream: "Apron", name: "Cargo apron expansion", first: 2032, years: 2, parts: [["Taxiways & Aprons", "Airfield", 52000]] },
    { group: "Airfield", stream: "Fire service", name: "Second fire station", first: 2033, years: 2, parts: [["Buildings", "Airfield", 26000], ["Crash Fire Services", "Airfield", 6000]] },
    { group: "Airfield", stream: "Utilities", name: "Fuel hydrant extension", first: 2029, years: 2, parts: [["Utilities", "Airfield", 34000]] },
    { group: "Landside", stream: "Roading", name: "Terminal forecourt and roading", first: 2029, years: 3, parts: [["Car Parking & Roading", "Common terminal", 88000]] },
    { group: "Landside", stream: "Utilities", name: "Utilities upgrade for integrated terminal", first: 2028, years: 3, parts: [["Utilities", "Common terminal", 72000]] },
    { group: "Landside", stream: "Transport", name: "Transport hub", first: 2031, years: 3, parts: [["Car Parking & Roading", "Commercial", 140000]] },
    { group: "Corporate", stream: "Technology", name: "Airport operations centre", first: 2030, years: 2, parts: [["Buildings", "Corporate", 32000], ["Office Equipment", "Corporate", 6000]] },
    { group: "Commercial", stream: "Property", name: "Multi-storey car park 2", first: 2030, years: 2, parts: [["Car Parking & Roading", "Commercial", 96000]] },
    { group: "Commercial", stream: "Property", name: "Hotel and office precinct enabling works", first: 2032, years: 2, parts: [["Land Improvements", "Commercial", 38000]] },
    { group: "Commercial", stream: "Property", name: "Freight precinct relocation", first: 2034, years: 2, parts: [["Buildings", "Commercial", 64000]] },
  ],
  replacedStreams: ["Domestic", "Regional"],
  replacedFrom: 2031,
  allocators: [
    ["Corporate", "Airfield", 0.26],
    ["Corporate", "Common terminal", 0.3],
    ["Corporate", "Commercial", 0.44],
    ["Common terminal", "International terminal", 0.56],
    ["Common terminal", "Domestic terminal", 0.34],
    ["Common terminal", "Regional terminal", 0.1],
    ["Airfield", "Airfield till", 0.95],
    ["Airfield", "Commercial", 0.05],
    ["Airfield till", "Aircraft movement area", 0.985],
    ["Airfield till", "General aviation", 0.015],
    ["General aviation", "GA fixed wing", 0.6],
    ["General aviation", "Helicopters", 0.4],
    ["International terminal", "International passengers", 0.8],
    ["International terminal", "Commercial", 0.2],
    ["Domestic terminal", "Domestic passengers", 0.78],
    ["Domestic terminal", "Commercial", 0.22],
    ["Regional terminal", "Regional passengers", 0.86],
    ["Regional terminal", "Commercial", 0.14],
  ],
  charges: [
    // airfield charges: landing by weight band on MCTOW and a peak surcharge share the aircraft movement area
    { charge: "Airfield landing 5t to 25t", recovers: "Aircraft movement area", basis: "MCTOW", band: "5t to 25t", share: "0.10" },
    { charge: "Airfield landing 25t to 100t", recovers: "Aircraft movement area", basis: "MCTOW", band: "25t to 100t", share: "0.38" },
    { charge: "Airfield landing 100t to 300t", recovers: "Aircraft movement area", basis: "MCTOW", band: "100t to 300t", share: "0.30" },
    { charge: "Airfield landing 300t and over", recovers: "Aircraft movement area", basis: "MCTOW", band: "300t and over", share: "0.14" },
    { charge: "Airfield peak movement surcharge", recovers: "Aircraft movement area", basis: "Movements", time: "Peak", share: "0.08" },
    { charge: "GA fixed wing landing", recovers: "GA fixed wing", basis: "Movements", market: "General aviation", aircraft: "Fixed wing" },
    { charge: "Helicopter landing", recovers: "Helicopters", basis: "Movements", market: "General aviation", aircraft: "Helicopter" },
    // terminal charges: per passenger in each terminal
    { charge: "International terminal passenger", recovers: "International passengers", basis: "Passengers", market: "International" },
    { charge: "Domestic terminal passenger", recovers: "Domestic passengers", basis: "Passengers", market: "Domestic" },
    { charge: "Regional terminal passenger", recovers: "Regional passengers", basis: "Passengers", market: "Regional" },
  ],
  published: [
    ["International passenger charge", "International terminal passenger"],
    ["Domestic passenger charge", "Domestic terminal passenger"],
    ["Regional passenger charge", "Regional terminal passenger"],
  ],
};

for (const cfg of [ridgeway, portcalder]) console.log(cfg.id, build(cfg));
