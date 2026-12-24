/**
 * Contract: CalcNode.
 * A calculation node is a pure function. It declares everything it reads; the
 * engine passes exactly those values in and nothing else.
 */
import type { SettingValue } from "./state.js";
import type { Table } from "./table.js";

export interface NodeReads {
  datasets: readonly string[];
  settings: readonly string[];
  nodes: readonly string[];
  /** Settings passed in only when the model has them; a node must work without them (ENG-021). */
  optionalSettings?: readonly string[];
}

export interface NodeInputs {
  datasets: Readonly<Record<string, Table>>;
  settings: Readonly<Record<string, SettingValue>>;
  nodes: Readonly<Record<string, Table>>;
}

export interface CalcNode {
  /** Unique id, e.g. "volumes". */
  id: string;
  /** Bump when the node's logic changes, so cached results are not reused. */
  version: number;
  reads: NodeReads;
  /**
   * Built only when asked for (ENG-026): a run leaves it out, and `Engine.demand` builds it from the run's results.
   * For large tables that are only viewed; no other node may read it.
   */
  onDemand?: boolean;
  /**
   * Run after every node that is not late, as far as what reads it allows (ENG-030). For slow tables only detail pages
   * show, so prices are on screen first. It changes when a result comes, never what it is.
   */
  late?: boolean;
  run(inputs: NodeInputs): Table;
}

/**
 * A node may report warnings (not errors) by giving its result a string column with this name: the
 * engine copies each row's value into the run report's warnings for that node (ENG-018).
 */
export const WARNING_COLUMN = "Warning";
