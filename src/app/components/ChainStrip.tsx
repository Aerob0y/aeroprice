/**
 * The chain strip (UI-CHAIN-001): a thin line under the tab row with the chosen version's asset base, revenue required
 * and price per passenger for its first pricing period, each opening the story step behind it.
 */
import type { Table } from "../../contracts/table.js";
import { chainFigures, chainHeading, chainStrip } from "../answers.js";

export function ChainStrip(props: { results: Readonly<Record<string, Table>>; version: string; go: (tab: string) => void }) {
  const f = chainFigures(props.results, props.version);
  if (!f) return null;
  return (
    <div className="chain-strip" aria-label="Pricing chain">
      <span className="chain-head">{chainHeading(f)}</span>
      {chainStrip(f).map((x, i) => (
        <span key={x.label} className="chain-item">
          {i > 0 && <span className="chain-arrow" aria-hidden="true">→</span>}
          <button className="link" title={`Open ${x.label.toLowerCase()}`} onClick={() => props.go(x.tab)}>
            <span className="chain-label">{x.label}</span> <strong>{x.value}</strong>
          </button>
        </span>
      ))}
    </div>
  );
}
