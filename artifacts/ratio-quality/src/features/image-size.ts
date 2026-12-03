// Pixel size of a JPEG / PNG / GIF / WebP data URL, read from the header (no decoding). Lets the PowerPoint
// exports crop a photo to its frame instead of stretching it.
export type Size = { w: number; h: number };

export function imageSize(dataUrl: string): Size | null {
  const c = dataUrl.indexOf(','); if (c < 0) return null;
  let b: Uint8Array;
  try { const bin = atob(dataUrl.slice(c + 1, c + 1 + 400000)); b = Uint8Array.from(bin, ch => ch.charCodeAt(0)); } catch { return null; }
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: first start-of-frame marker
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: u16(i + 5), w: u16(i + 7) };
      i += (m >= 0xd0 && m <= 0xd9) || m === 0x01 ? 2 : 2 + u16(i + 2);
    }
    return null;
  }
  if (b[0] === 0x89 && b[1] === 0x50) return { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 }; // PNG
  if (b[0] === 0x47 && b[1] === 0x49) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) }; // GIF
  if (b[0] === 0x52 && b[8] === 0x57 && b[9] === 0x45) { // WebP
    const k = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (k === 'VP8X') return { w: 1 + (b[24] | b[25] << 8 | b[26] << 16), h: 1 + (b[27] | b[28] << 8 | b[29] << 16) };
    if (k === 'VP8 ') return { w: (b[26] | b[27] << 8) & 0x3fff, h: (b[28] | b[29] << 8) & 0x3fff };
    if (k === 'VP8L') { const v = b[21] | b[22] << 8 | b[23] << 16 | b[24] << 24; return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) }; }
  }
  return null;
}

/** srcRect (in 1/1000 of a percent) that crops an image of natW×natH to the ratio of a boxW×boxH frame, centred. */
export function coverSrcRect(natW: number, natH: number, boxW: number, boxH: number) {
  const img = natW / natH, box = boxW / boxH;
  if (img > box) { const s = Math.round(100000 * 0.5 * (1 - box / img)); return { l: s, r: s, t: 0, b: 0 }; }
  const s = Math.round(100000 * 0.5 * (1 - img / box)); return { l: 0, r: 0, t: s, b: s };
}
