/**
 * The generic airport drawing on How it works (UI-FLOW-006): a top-down airport whose parts light up for the selected
 * row, or are coloured by their kind of pool. Each part is a group named by its `PartId`; a click picks the row the
 * caller maps it to.
 */
import type { ReactNode } from "react";
import { AIRPORT_PARTS, type PartId } from "../modelSheet.js";

const PLANE = "M0-14C2-14 2-10 2-6L14 2V5L2 1V9L6 13V15L0 13-6 15V13L-2 9V1L-14 5V2L-2-6C-2-10-2-14 0-14Z";

/** Each part's shapes, its outline for lighting up, and its label. */
const DRAWN: Record<PartId, ReactNode> = {
  runway: <>
    <rect className="s f" x="30" y="34" width="540" height="40" rx="3" fill="var(--map-tarmac)" />
    <path d="M60 54 H540" stroke="#fff" strokeWidth="2" strokeDasharray="14 12" />
    <path d="M38 40v28M44 40v28M50 40v28M550 40v28M556 40v28M562 40v28" stroke="#fff" strokeWidth="2" />
    <rect className="ring" x="26" y="30" width="548" height="48" rx="6" />
    <text className="lab" x="300" y="27" textAnchor="middle">Runway</text>
  </>,
  taxiway: <>
    <path className="s f" d="M60 98 H540 V110 H60Z M90 74 h12 v24 h-12Z M290 74 h12 v24 h-12Z M500 74 h12 v24 h-12Z" fill="var(--map-tarmac)" />
    <path className="ring" d="M56 94 H544 V114 H56Z" />
    <text className="lab" x="64" y="126">Taxiway</text>
  </>,
  apron: <>
    <rect className="s f" x="150" y="120" width="300" height="78" rx="3" fill="var(--map-apron)" />
    <rect className="ring" x="146" y="116" width="308" height="86" rx="5" />
    <text className="lab" x="456" y="134">Apron</text>
  </>,
  aircraft: <>
    <g className="s plane">
      <path transform="translate(190 160) scale(1.5)" d={PLANE} />
      <path transform="translate(250 160) scale(1.5)" d={PLANE} />
      <path transform="translate(350 160) scale(1.5)" d={PLANE} />
      <path transform="translate(410 162) scale(1.1)" d={PLANE} />
      <path transform="translate(150 54) rotate(90) scale(1.4)" d={PLANE} />
    </g>
    <text className="lab" x="300" y="194" textAnchor="middle">Aircraft</text>
  </>,
  helipad: <>
    <circle className="s f" cx="520" cy="160" r="22" fill="var(--map-apron)" />
    <text x="520" y="166" textAnchor="middle" fontWeight="700" fontSize="16" fill="#fff">H</text>
    <circle className="ring" cx="520" cy="160" r="27" />
    <text className="lab" x="520" y="198" textAnchor="middle">Helipad</text>
  </>,
  tower: <>
    <rect className="s f" x="84" y="134" width="40" height="40" rx="20" fill="var(--map-roof)" />
    <circle cx="104" cy="154" r="9" fill="var(--map-glass)" />
    <circle className="ring" cx="104" cy="154" r="25" />
    <text className="lab" x="104" y="190" textAnchor="middle">Tower</text>
  </>,
  domestic: <>
    <rect className="s f" x="150" y="206" width="110" height="64" fill="var(--map-roof)" />
    <rect className="ring" x="146" y="202" width="118" height="72" rx="3" />
    <text className="lab" x="205" y="236" textAnchor="middle">Domestic</text>
    <text className="lab" x="205" y="250" textAnchor="middle">gates</text>
  </>,
  shops: <>
    <rect className="s f" x="260" y="206" width="80" height="64" fill="var(--map-roof-2)" />
    <rect className="ring" x="256" y="202" width="88" height="72" rx="3" />
    <text className="lab" x="300" y="236" textAnchor="middle">Shops and</text>
    <text className="lab" x="300" y="250" textAnchor="middle">food</text>
  </>,
  international: <>
    <rect className="s f" x="340" y="206" width="110" height="64" fill="var(--map-roof)" />
    <rect className="ring" x="336" y="202" width="118" height="72" rx="3" />
    <text className="lab" x="395" y="236" textAnchor="middle">International</text>
    <text className="lab" x="395" y="250" textAnchor="middle">gates</text>
  </>,
  leases: <>
    <rect className="s f" x="200" y="270" width="200" height="16" fill="var(--map-roof-2)" />
    <rect className="ring" x="196" y="266" width="208" height="24" rx="3" />
    <text className="lab small" x="300" y="282" textAnchor="middle">Check-in desks leased to airlines</text>
  </>,
  newTerminal: <>
    <rect className="s f planned" x="462" y="206" width="104" height="80" fill="none" />
    <rect className="ring" x="458" y="202" width="112" height="88" rx="3" />
    <text className="lab" x="514" y="240" textAnchor="middle">Terminal</text>
    <text className="lab" x="514" y="254" textAnchor="middle">stage 2 (planned)</text>
  </>,
  office: <>
    <rect className="s f" x="40" y="212" width="86" height="56" fill="var(--map-roof)" />
    <rect className="ring" x="36" y="208" width="94" height="64" rx="3" />
    <text className="lab" x="83" y="238" textAnchor="middle">Airport</text>
    <text className="lab" x="83" y="252" textAnchor="middle">office</text>
  </>,
  carpark: <>
    <rect className="s f" x="330" y="326" width="230" height="74" rx="3" fill="var(--map-apron)" />
    <path d="M345 340v46M365 340v46M385 340v46M405 340v46M425 340v46M445 340v46M465 340v46M485 340v46M505 340v46M525 340v46M545 340v46" stroke="#fff" strokeWidth="1.2" />
    <rect className="ring" x="326" y="322" width="238" height="82" rx="5" />
    <text className="lab" x="445" y="318" textAnchor="middle">Car park</text>
  </>,
  passengers: <>
    <g className="s pax">
      {[[160, 338], [172, 344], [186, 336], [198, 346], [212, 338], [224, 348], [238, 340], [250, 350], [264, 342]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" />)}
    </g>
    <rect className="ring" x="148" y="326" width="128" height="36" rx="8" />
    <text className="lab" x="212" y="378" textAnchor="middle">Passengers</text>
  </>,
};

export function AirportMap(props: { lit: readonly PartId[]; pools: boolean; onPick: (part: PartId) => void; packPicture?: boolean }) {
  const cls = ["airport-map", props.pools ? "pools" : props.lit.length ? "lit" : ""].filter(Boolean).join(" ");
  return (
    <svg className={cls} viewBox="0 0 600 420" role="group" aria-label="Airport" {...(props.packPicture ? { "data-pack-picture": "airport", width: 600, height: 420 } : {})}>
      <rect width="600" height="420" className="map-grass" />
      <path d="M0 300 Q300 270 600 310 L600 420 L0 420Z" className="map-grass-2" />
      <path d="M20 306 H580" className="map-road" />
      {AIRPORT_PARTS.map((p) => (
        <g key={p.id} className={["part", `kind-${p.kind}`, props.lit.includes(p.id) && !props.pools ? "on" : ""].filter(Boolean).join(" ")}
          data-part={p.id} role="button" tabIndex={0} aria-label={p.label}
          onClick={() => props.onPick(p.id)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onPick(p.id); } }}>
          {DRAWN[p.id]}
        </g>
      ))}
    </svg>
  );
}
