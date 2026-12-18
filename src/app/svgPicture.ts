/**
 * A drawing on the page (an SVG marked `data-pack-picture`) as a PNG for the pack (GRA-PACK-010). The drawing's look
 * comes from the page's style sheet, so each element's computed paint and text style is written onto a copy first;
 * the copy then stands alone when drawn onto a canvas. Browser only.
 */

/** The style properties copied onto each element so the drawing looks the same away from the page. */
export const SVG_STYLE_PROPERTIES = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "opacity", "display", "visibility", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline", "paint-order"] as const;

/** The selector for drawings the pack takes as pictures. */
export const PACK_PICTURE = "svg[data-pack-picture]";

/** `style` text for an element from its computed style. */
export function inlineStyle(get: (property: string) => string): string {
  return SVG_STYLE_PROPERTIES.map((p) => [p, get(p)] as const)
    .filter(([, v]) => v !== "" && v !== "normal" && v !== "auto")
    .map(([p, v]) => `${p}:${v}`)
    .join(";");
}

/** The drawing as a PNG data URL at `scale` times its size on screen, on white. */
export async function svgPicture(svg: SVGSVGElement, scale = 2): Promise<{ dataUrl: string; width: number; height: number }> {
  const box = svg.getBoundingClientRect();
  const width = Math.round(box.width) || Number(svg.getAttribute("width")) || 600;
  const height = Math.round(box.height) || Number(svg.getAttribute("height")) || 400;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll("*")];
  from.forEach((el, i) => {
    const css = getComputedStyle(el);
    (to[i] as Element).setAttribute("style", inlineStyle((p) => css.getPropertyValue(p)));
  });
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("The drawing could not be made into a picture"));
      im.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL("image/png"), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
