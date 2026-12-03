// XML helpers for filling the official PowerPoint template: photo frames (cropped, never stretched; up to four
// per finding) and text boxes whose size/card height follow how much text there is.
import { clipText, textHeight } from './deck-kit.ts';
import { coverSrcRect, imageSize } from './image-size.ts';

export const EMU = 914400;
export const emu = (inch: number) => Math.round(inch * EMU);

/** Run `fn` on the <p:sp> whose name is `name` (exact). */
export function patchShape(xml: string, name: string, fn: (sp: string) => string) {
  const i = xml.indexOf(`name="${name}"`); if (i < 0) return xml;
  const s = xml.lastIndexOf('<p:sp>', i), e = xml.indexOf('</p:sp>', i) + 7;
  return xml.slice(0, s) + fn(xml.slice(s, e)) + xml.slice(e);
}
export const removeShape = (xml: string, name: string) => patchShape(xml, name, () => '');
export const frameOf = (sp: string) => { const m = sp.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/); return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null; };
export const setFrame = (sp: string, o: { y?: number; h?: number }) => sp.replace(/<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/, (_m, x, y, cx, cy) => `<a:off x="${x}" y="${o.y !== undefined ? emu(o.y) : y}"/><a:ext cx="${cx}" cy="${o.h !== undefined ? emu(o.h) : cy}"/>`);
export const setSize = (sp: string, pt: number) => sp.replace(/\bsz="\d+"/g, `sz="${Math.round(pt * 100)}"`);

export type Photo = { rId: string; data: string };
/** Frames of photo k of m inside a w×h area (EMU), with a gap between them. */
export function photoCell(k: number, m: number, w: number, h: number, gap = emu(0.08)) {
  const hw = Math.round((w - gap) / 2), hh = Math.round((h - gap) / 2);
  if (m === 1) return { x: 0, y: 0, w, h };
  if (m === 2) return { x: 0, y: k * (hh + gap), w, h: hh };
  if (m === 3) return k === 0 ? { x: 0, y: 0, w, h: hh } : { x: (k - 1) * (hw + gap), y: hh + gap, w: hw, h: hh };
  return { x: (k % 2) * (hw + gap), y: Math.floor(k / 2) * (hh + gap), w: hw, h: hh };
}
/** <p:pic> elements for `photos` laid out in `frame`, each cropped to its cell. */
export function picsXml(photos: Photo[], frame: { x: number; y: number; w: number; h: number }, firstId = 90) {
  return photos.map((ph, k) => {
    const c = photoCell(k, photos.length, frame.w, frame.h), n = imageSize(ph.data);
    const r = n ? coverSrcRect(n.w, n.h, c.w, c.h) : { l: 0, t: 0, r: 0, b: 0 };
    return `<p:pic><p:nvPicPr><p:cNvPr id="${firstId + k}" name="Photo ${k + 1}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${ph.rId}"/><a:srcRect l="${r.l}" t="${r.t}" r="${r.r}" b="${r.b}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${frame.x + c.x}" y="${frame.y + c.y}"/><a:ext cx="${c.w}" cy="${c.h}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 3500"/></a:avLst></a:prstGeom></p:spPr></p:pic>`;
  }).join('');
}
/** Replace the <p:sp> named `name` (the template's photo placeholder) by the photos, in the same frame. */
export function fillPhotoFrame(xml: string, name: string, photos: Photo[]) {
  let frame: ReturnType<typeof frameOf> = null;
  patchShape(xml, name, sp => { frame = frameOf(sp); return sp; });
  if (!frame || !photos.length) return xml;
  return patchShape(xml, name, () => picsXml(photos, frame!));
}
export const noPhotoXml = (frame: { x: number; y: number; w: number; h: number }) => `<p:sp><p:nvSpPr><p:cNvPr id="95" name="No photo"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${frame.x}" y="${frame.y}"/><a:ext cx="${frame.w}" cy="${frame.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr rtl="1" algn="ctr"/><a:r><a:rPr lang="ar-SA" sz="1200"><a:solidFill><a:srgbClr val="8A8AB0"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>لا توجد صورة مرفقة</a:t></a:r></a:p></p:txBody></p:sp>`;

/** Finding slide text layout: the template's own geometry when both texts fit at its size, otherwise computed sizes
 *  and card heights (observation and recommendation share the 3.8 in the template gives them). */
export function findingLayout(obs: string, rec: string, base = 13) {
  const W = 4.15, BOX = 1.1; // text width and the template's text-box height (inches)
  if (textHeight(obs, W, base) <= BOX && textHeight(rec, W, base) <= BOX) return { custom: false as const, pt: base };
  const avail = 3.8 - 0.2 - 1.4; // two cards' label + padding take 0.7 each
  let pt = base; while (pt > 9 && textHeight(obs, W, pt) + textHeight(rec, W, pt) > avail) pt -= 0.5;
  let ho = Math.max(0.5, textHeight(obs, W, pt)), hr = Math.max(0.4, textHeight(rec, W, pt));
  if (ho + hr > avail) { const k = avail / (ho + hr); ho *= k; hr *= k; } else { const extra = avail - ho - hr; ho += extra * 0.55; hr += extra * 0.45; }
  return { custom: true as const, pt, ho, hr, obs: textHeight(obs, W, pt) > ho ? clipText(obs, W, ho, pt) : obs, rec: textHeight(rec, W, pt) > hr ? clipText(rec, W, hr, pt) : rec };
}
/** Apply a computed layout to the finding slide's shapes. */
export function applyFindingLayout(xml: string, L: ReturnType<typeof findingLayout>) {
  if (!L.custom) return xml;
  const c1 = L.ho + 0.7, y2 = 1.3 + c1 + 0.2, c2 = L.hr + 0.7;
  let x = xml;
  x = patchShape(x, 'Shape 5', sp => setFrame(sp, { y: 1.3, h: c1 }));
  x = patchShape(x, 'Shape 6', sp => setFrame(sp, { y: 1.45 })); x = patchShape(x, 'Observation Label', sp => setFrame(sp, { y: 1.45 }));
  x = patchShape(x, 'Observation Text', sp => setSize(setFrame(sp, { y: 1.85, h: L.ho }), L.pt));
  x = patchShape(x, 'Shape 9', sp => setFrame(sp, { y: y2, h: c2 }));
  x = patchShape(x, 'Shape 10', sp => setFrame(sp, { y: y2 + 0.15 })); x = patchShape(x, 'Recommendation Label', sp => setFrame(sp, { y: y2 + 0.15 }));
  x = patchShape(x, 'Recommendation Text', sp => setSize(setFrame(sp, { y: y2 + 0.55, h: L.hr }), L.pt));
  return x;
}
