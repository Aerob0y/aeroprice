/**
 * The Download image form (catalogue C26), shared by every chart: PNG or SVG; a shape, either one of the ratios from the
 * input files (GRA-STYLE-001), a PowerPoint chart box, or a custom ratio; the width (the height follows the ratio) and
 * sharpness; then Save image. Images never show the toolbar or a slider, and are drawn from a hidden copy of the chart,
 * so the chart on the page does not change.
 */
import { useContext, useState } from "react";
import { sizeForRatio } from "../../graphing/chartStyle.js";
import { ChartExportContext } from "../chartStyle.js";
import type { ChartImageSource } from "./Chart.js";
import { DEFAULT_WIDTH, IMAGE_SIZES, MAX_SIZE, MIN_SIZE, pngDataUrlWithDensity, renderImage, SLIDE_PPI, type ImageFormat } from "./imageExport.js";

/** Today's date as YYYY-MM-DD in the user's time zone (for file names and the source line). */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function saveFile(name: string, url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

/** The shape chosen: a ratio from the input files (by index), a PowerPoint box (by index), or a custom ratio. */
type Shape = { kind: "ratio"; at: number } | { kind: "slide"; at: number } | { kind: "custom" };
const shapeKey = (s: Shape) => (s.kind === "custom" ? "custom" : `${s.kind}:${s.at}`);
function shapeOf(key: string): Shape {
  if (key === "custom") return { kind: "custom" };
  const [kind, at] = key.split(":");
  return { kind: kind === "slide" ? "slide" : "ratio", at: Number(at) };
}

export function DownloadImage(props: {
  source: { current: ChartImageSource | null };
  /** The file name without extension. */
  fileName: string;
  /** "aeroprice, <file name>, engine <version>"; the date is added when the image is saved. Defaults to the page's. */
  sourceNote?: string | undefined;
  onClose: () => void;
}) {
  const { style, sourceNote } = useContext(ChartExportContext);
  const [format, setFormat] = useState<ImageFormat>("png");
  const [shape, setShape] = useState<Shape>({ kind: "ratio", at: 0 });
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [custom, setCustom] = useState({ width: 16, height: 9 });
  const [ratio, setRatio] = useState(2);
  /** Title and subtitle in the image; null follows the shape (off for a PowerPoint box, whose slide has its heading). */
  const [titles, setTitles] = useState<boolean | null>(null);
  const [status, setStatus] = useState("");
  const slideBox = shape.kind === "slide" ? IMAGE_SIZES[shape.at] : undefined;
  const ratioOf = shape.kind === "ratio" ? style.ratios[shape.at] ?? style.ratios[0]! : custom;
  const size = slideBox ?? sizeForRatio(ratioOf, width);
  const showTitles = titles ?? !slideBox;
  const ratioValid = custom.width > 0 && custom.height > 0;
  const valid = ratioValid && size.width >= MIN_SIZE && size.width <= MAX_SIZE && size.height >= MIN_SIZE && size.height <= MAX_SIZE;

  function save() {
    const chart = props.source.current;
    if (!chart || !valid) return;
    setStatus("Preparing image…");
    // Let the status line show before the (synchronous) drawing.
    setTimeout(() => {
      try {
        const options = { width: size.width, height: size.height, clean: true, titles: showTitles, ...(slideBox ? { scale: 1 } : {}), source: `Source: ${props.sourceNote ?? sourceNote}, ${today()}`, zoom: chart.zoom() };
        const out = renderImage(chart.option(), options, format, ratio);
        if (format === "svg") {
          const url = URL.createObjectURL(new Blob([out], { type: "image/svg+xml" }));
          saveFile(`${props.fileName}.svg`, url);
          URL.revokeObjectURL(url);
        } else saveFile(`${props.fileName}.png`, slideBox ? pngDataUrlWithDensity(out, SLIDE_PPI * ratio) : out);
        setStatus("Image saved.");
      } catch (e) {
        setStatus(`Could not save the image: ${e instanceof Error ? e.message : String(e)}`);
      }
    }, 0);
  }

  const hint = !ratioValid ? "A custom ratio needs a width and height above zero." : valid ? status : `The image must be ${MIN_SIZE} to ${MAX_SIZE} px each way; it would be ${size.width} × ${size.height} px.`;
  return (
    <div className="download-image panel">
      <div className="controls">
        <label>
          Format
          <select value={format} onChange={(e) => setFormat(e.target.value as ImageFormat)}>
            <option value="png">PNG</option>
            <option value="svg">SVG</option>
          </select>
        </label>
        <label>
          Shape
          <select value={shapeKey(shape)} onChange={(e) => { setShape(shapeOf(e.target.value)); setTitles(null); }}>
            <optgroup label="Ratios">
              {style.ratios.map((r, i) => <option key={`${r.label}:${i}`} value={`ratio:${i}`}>{r.label}</option>)}
              <option value="custom">Custom ratio</option>
            </optgroup>
            <optgroup label="PowerPoint chart boxes">
              {IMAGE_SIZES.map((s, i) => <option key={s.label} value={`slide:${i}`}>{s.label}</option>)}
            </optgroup>
          </select>
        </label>
        {shape.kind === "custom" && (
          <label className="ratio-input">
            <span>Ratio</span>
            <input type="number" min={0} step="any" aria-label="Ratio width" value={custom.width} onChange={(e) => setCustom({ ...custom, width: Number(e.target.value) })} />
            <span aria-hidden="true">:</span>
            <input type="number" min={0} step="any" aria-label="Ratio height" value={custom.height} onChange={(e) => setCustom({ ...custom, height: Number(e.target.value) })} />
          </label>
        )}
        {!slideBox && (
          <label>
            Width (px)
            <input type="number" min={MIN_SIZE} max={MAX_SIZE} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
          </label>
        )}
        <span className="hint image-size">{ratioValid ? `${size.width} × ${size.height} px` : ""}</span>
        {format === "png" && (
          <label>
            Sharpness
            <select value={ratio} onChange={(e) => setRatio(Number(e.target.value))}>
              <option value={1}>1×</option>
              <option value={2}>2×</option>
              <option value={3}>3×</option>
            </select>
          </label>
        )}
        <label className="check" title="A PowerPoint box leaves the title to the slide's own heading">
          <input type="checkbox" checked={showTitles} onChange={(e) => setTitles(e.target.checked)} />
          Title in image
        </label>
      </div>
      {style.problems.length > 0 && <p className="hint">Chart style file: {style.problems.join(" ")}</p>}
      <div className="actions">
        <button className="primary" disabled={!valid} onClick={save}>Save image</button>
        <button onClick={props.onClose}>Close</button>
        <span className="hint">{hint}</span>
      </div>
    </div>
  );
}
