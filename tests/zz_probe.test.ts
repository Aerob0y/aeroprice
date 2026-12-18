import { it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import { Engine } from "../src/engine/engine.js";
import { airportState } from "./airports.js";
it("p", () => {
  const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
  const e = new Engine(modelNodes(model.datasets)); e.run(model);
  for (const n of ["input:capex", "input:opex", "input:allocators", "input:traffic", "allocated:capex", "allocation"]) { const t = e.result(n); if (!t) { console.log(n, "none"); continue; } console.log(n, JSON.stringify(t.columns.map(c => c.name + ":" + c.role + (c.unit ? ":" + c.unit : ""))), JSON.stringify(t.hierarchies ?? []), JSON.stringify(t.rows[0])); }
  console.log(e.order.join(" "));
});
