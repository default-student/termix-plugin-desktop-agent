/**
 * Box filter downscale of RGBA pixels. Each target pixel averages the source
 * pixels it covers, which keeps small text readable better than sampling.
 */
export function downscaleRgba(
  src: Uint8Array,
  width: number,
  height: number,
  targetWidth: number,
  targetHeight: number,
): Uint8Array {
  if (src.length < width * height * 4)
    throw new Error("Pixel buffer is too small");
  const out = new Uint8Array(targetWidth * targetHeight * 4);
  const sx = width / targetWidth;
  const sy = height / targetHeight;
  for (let ty = 0; ty < targetHeight; ty++) {
    const y0 = Math.floor(ty * sy);
    const y1 = Math.max(y0 + 1, Math.min(height, Math.floor((ty + 1) * sy)));
    for (let tx = 0; tx < targetWidth; tx++) {
      const x0 = Math.floor(tx * sx);
      const x1 = Math.max(x0 + 1, Math.min(width, Math.floor((tx + 1) * sx)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let y = y0; y < y1; y++) {
        let i = (y * width + x0) * 4;
        for (let x = x0; x < x1; x++, i += 4) {
          r += src[i];
          g += src[i + 1];
          b += src[i + 2];
          a += src[i + 3];
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const o = (ty * targetWidth + tx) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = Math.round(a / n);
    }
  }
  return out;
}

/** The size a screenshot gets for a largest width. Never upscales. */
export function targetSize(
  width: number,
  height: number,
  maxWidth: number,
): { width: number; height: number; scale: number } {
  const limit = Math.min(3840, Math.max(320, Math.trunc(maxWidth)));
  const scale = Math.min(1, limit / width);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}
