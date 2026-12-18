/**
 * Download image (catalogue C26): the chart drawn again on a hidden copy at the chosen size, on white, with its
 * title, a subtitle built from the chart's state, the zoom range shown and a source line. The chart on the page does
 * not change. `imageOption` is pure so the layout rules can be tested without a browser.
 */
import * as echarts from "echarts";
import { FONTS, INK } from "../theme.js";

export type ImageFormat = "png" | "svg";

/** Pixels per inch PowerPoint assumes for an image with no density set, and the one a slide preset is drawn at. */
export const SLIDE_PPI = 96;

/**
 * A size preset. A slide preset (`inches` set) matches a chart box on a 16:9 PowerPoint slide (13.33 × 7.5 in): it
 * is drawn at 96 px per inch with fonts at their on-screen size, leaves the title to the slide by default, and its PNG
 * records its density so it pastes at the box's size whatever the sharpness (GRA-021).
 */
export interface ImageSize {
  label: string;
  width: number;
  height: number;
  inches?: { width: number; height: number };
}

const slide = (label: string, w: number, h: number): ImageSize => ({
  label: `PowerPoint ${label} (${w} × ${h} in)`,
  width: Math.round(w * SLIDE_PPI),
  height: Math.round(h * SLIDE_PPI),
  inches: { width: w, height: h },
});

/**
 * The PowerPoint chart boxes of a consulting pack (full width, two-thirds, half, third), offered after the ratios from
 * the input files (GRA-STYLE-001); any other size is a ratio at a chosen width.
 */
export const IMAGE_SIZES: ImageSize[] = [
  slide("full width", 12.5, 5.2),
  slide("two-thirds", 8.3, 5.2),
  slide("half", 6.1, 3.45),
  slide("third", 4, 2.75),
];
/** The width an image starts at when a ratio is chosen. */
export const DEFAULT_WIDTH = 1600;
export const MIN_SIZE = 100;
export const MAX_SIZE = 8000;

export interface ImageOptions {
  width: number;
  height: number;
  /** Hide the zoom slider and toolbar. */
  clean: boolean;
  /** "Source: aeroprice, <file>, engine <version>, <date>". */
  source: string;
  /** The categories shown when the chart is zoomed, first and last; null when the whole range is shown. */
  zoom: { start: number; end: number; from: string; to: string } | null;
  /** Draw the title and subtitle in the image (default true). Off for a slide, whose own heading names the chart. */
  titles?: boolean;
  /** Font scale; default `fontScale(width, height)`. Slide presets use 1, so text is its on-screen size at 96 px per inch. */
  scale?: number;
}

/** Font scale for an image size: readable at 800 × 600, not small at 1600 × 900. */
export function fontScale(width: number, height: number): number {
  return Math.min(3, Math.max(0.9, Math.min(width / 1000, height / 600)));
}

/** Split text at " · " into lines no wider than `chars` characters (a part longer than that gets a line of its own). */
export function wrapParts(text: string, chars: number): string[] {
  const lines: string[] = [];
  for (const part of text.split(" · ").filter(Boolean)) {
    const last = lines.length ? lines[lines.length - 1]! : null;
    if (last !== null && last.length + 3 + part.length <= chars) lines[lines.length - 1] = `${last} · ${part}`;
    else lines.push(part);
  }
  return lines;
}

type Option = Record<string, any>;

/**
 * The option for the image: the chart's own option with fonts and margins scaled to the size, the subtitle wrapped
 * and extended with the zoom range, a white background, a source line at the bottom, and (Clean) no toolbar or slider.
 */
export function imageOption(base: Option, o: ImageOptions): Option {
  const k = o.scale ?? fontScale(o.width, o.height);
  const titles = o.titles !== false;
  const px = (n: number) => Math.round(n * k);
  const margin = px(24);
  const sub = [base.title?.subtext ?? "", o.zoom ? `${o.zoom.from} to ${o.zoom.to}` : ""].filter(Boolean).join(" · ");
  const subSize = px(12);
  // Inter (and Arial) average about 0.55 of the font size per character.
  const lines = wrapParts(sub, Math.max(20, Math.floor((o.width - 2 * margin) / (subSize * 0.55))));
  const titleSize = px(16);
  const top = titles ? margin + titleSize + px(8) + lines.length * Math.round(subSize * 1.35) + px(28) : margin + px(12);
  const sourceSize = px(10);
  const sourceSpace = sourceSize + px(12);
  const legendShown = base.legend?.show !== false;
  const sliderSpace = o.clean ? 0 : px(28);
  const legendSpace = legendShown ? px(28) : 0;
  // A chart with a hidden second x axis (the pricing period shading, GRA-BAND-001) zooms both axes together.
  const zoomAxes = (base.dataZoom?.[0] as { xAxisIndex?: unknown } | undefined)?.xAxisIndex;
  const zoomInside = { type: "inside", ...(zoomAxes !== undefined ? { xAxisIndex: zoomAxes } : {}), ...(o.zoom ? { start: o.zoom.start, end: o.zoom.end } : {}) };
  const slider = { ...(base.dataZoom?.[1] ?? {}), ...(zoomAxes !== undefined ? { xAxisIndex: zoomAxes } : {}), type: "slider", height: px(16), bottom: margin + sourceSpace + legendSpace, ...(o.zoom ? { start: o.zoom.start, end: o.zoom.end } : {}) };
  const one = (a: Option) => ({ ...a, axisLabel: { ...(a.axisLabel ?? {}), fontSize: px(12) } });
  const axis = (a: Option | Option[] | undefined) => (Array.isArray(a) ? a.map(one) : a ? one(a) : a);
  return {
    ...base,
    backgroundColor: INK.white,
    textStyle: { ...(base.textStyle ?? {}), fontSize: px(12) },
    title: {
      ...(base.title ?? {}),
      show: titles,
      left: margin,
      top: margin,
      textStyle: { ...(base.title?.textStyle ?? {}), fontSize: titleSize },
      subtext: lines.join("\n"),
      subtextStyle: { ...(base.title?.subtextStyle ?? {}), fontSize: subSize, lineHeight: Math.round(subSize * 1.35) },
      itemGap: px(8),
    },
    legend: legendShown ? { ...base.legend, left: margin, bottom: margin + sourceSpace, itemWidth: px(12), itemHeight: px(12), textStyle: { ...(base.legend?.textStyle ?? {}), fontSize: px(12) } } : base.legend,
    toolbox: { show: false },
    grid: { ...(base.grid ?? {}), left: margin, right: margin, top, bottom: margin + sourceSpace + legendSpace + sliderSpace + px(8), containLabel: true },
    dataZoom: o.clean ? [zoomInside] : [zoomInside, slider],
    xAxis: axis(base.xAxis),
    yAxis: axis(base.yAxis),
    series: (base.series ?? []).map((s: Option) => (s.label ? { ...s, label: { ...s.label, fontSize: px(10) } } : s)),
    graphic: [{ type: "text", left: margin + px(5), bottom: Math.round(margin / 2), style: { text: o.source, fontSize: sourceSize, fill: INK.muted, fontFamily: FONTS.body } }],
  };
}

/**
 * Draw the image on a hidden copy of the chart and return it: a PNG data URL, or SVG text. Pixel ratio is for PNG
 * only. Pass `ssr` to render without a page (tests).
 */
export function renderImage(base: Option, o: ImageOptions, format: ImageFormat, pixelRatio = 2, ssr = false): string {
  const host = ssr ? null : document.createElement("div");
  if (host) {
    host.style.cssText = `position:fixed;left:-${o.width + 100}px;top:0;width:${o.width}px;height:${o.height}px;`;
    document.body.appendChild(host);
  }
  const chart = echarts.init(host, undefined, { renderer: format === "svg" ? "svg" : "canvas", width: o.width, height: o.height, ...(ssr ? { ssr: true } : {}) });
  try {
    chart.setOption(imageOption(base, o));
    if (format === "svg") return chart.renderToSVGString();
    return chart.getDataURL({ type: "png", pixelRatio, backgroundColor: INK.white });
  } finally {
    chart.dispose();
    host?.remove();
  }
}

/** The CRC-32 of PNG chunks (ISO 3309), over the chunk type and data. */
function crc32(bytes: Uint8Array): number {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/**
 * A PNG with its pixel density set to `ppi` (a pHYs chunk after IHDR, replacing any there was), so PowerPoint and
 * Word insert it at width / ppi inches. Bytes in, bytes out; anything that is not a PNG is an error.
 */
export function pngWithDensity(png: Uint8Array, ppi: number): Uint8Array {
  const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 33 || SIG.some((b, i) => png[i] !== b)) throw new Error("Not a PNG image");
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks: Uint8Array[] = [png.subarray(0, 8)];
  const perMetre = Math.round(ppi / 0.0254);
  const phys = new Uint8Array(21);
  const pv = new DataView(phys.buffer);
  pv.setUint32(0, 9);
  phys.set([112, 72, 89, 115], 4); // "pHYs"
  pv.setUint32(8, perMetre);
  pv.setUint32(12, perMetre);
  phys[16] = 1; // unit: metre
  pv.setUint32(17, crc32(phys.subarray(4, 17)));
  for (let at = 8; at < png.length; ) {
    const len = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const end = at + 12 + len;
    if (type !== "pHYs") chunks.push(png.subarray(at, end));
    if (type === "IHDR") chunks.push(phys);
    at = end;
  }
  const out = new Uint8Array(chunks.reduce((t, c) => t + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** `pngWithDensity` on a PNG data URL. */
export function pngDataUrlWithDensity(url: string, ppi: number): string {
  const b64 = url.slice(url.indexOf(",") + 1);
  const out = pngWithDensity(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), ppi);
  let s = "";
  for (const b of out) s += String.fromCharCode(b);
  return `data:image/png;base64,${btoa(s)}`;
}
