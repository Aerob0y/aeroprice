/**
 * Charge groups (spec CALC-GRP-001). Node "charge_groups": each charge's optional Group from the `charges` dataset
 * (for example Base, Development, Not yet commissioned), so the price a passenger pays can be shown as a stack of
 * groups and a grouped summary of charges. It does not change any price. Registered only when `charges` has a Group
 * column. A blank Group is "Ungrouped".
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";

export const CHARGE_GROUPS = "charge_groups";
export const UNGROUPED = "Ungrouped";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export const chargeGroupsNode: CalcNode = {
  id: CHARGE_GROUPS,
  version: 1,
  reads: { datasets: ["charges"], settings: [], nodes: [] },
  run({ datasets }) {
    const rows: Table["rows"] = [];
    const seen = new Set<string>();
    for (const r of datasets.charges!.rows) {
      const charge = text(r.Charge);
      if (charge === "" || seen.has(charge)) continue;
      seen.add(charge);
      rows.push({ Charge: charge, Group: text(r.Group) || UNGROUPED });
    }
    rows.sort((a, b) => (String(a.Charge) < String(b.Charge) ? -1 : String(a.Charge) > String(b.Charge) ? 1 : 0));
    return {
      name: CHARGE_GROUPS,
      columns: [
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Group", role: "attribute", type: "string" },
      ],
      rows,
    };
  },
};
