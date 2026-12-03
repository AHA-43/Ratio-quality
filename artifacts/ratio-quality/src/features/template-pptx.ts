// Fills the official reference deck ("تقرير فحص جودة القهوة والمعدات.pptx") with an inspection.
// Slides used from the template: cover, summary, section divider, finding (cloned per finding), action plan.
import JSZip from 'jszip';
import type { ActionItem, Inspection, Question } from '../data';
import { calculateScore } from '../scoring.ts';
import { clipText, fitPt } from './deck-kit.ts';
import { applyFindingLayout, emu, findingLayout, fillPhotoFrame, frameOf, noPhotoXml, patchShape, removeShape, setFrame, setSize, type Photo } from './template-xml.ts';

const AR = (v: string | number) => String(v).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SECTION_EN: Record<string, string> = { 'المعدات والجاهزية': 'Equipment Inspection', 'جودة القهوة': 'Coffee Quality', 'تجربة المشروبات والتذوق': 'Beverage Tasting', 'أداء الباريستا': 'Barista Performance' };
const T = { cover: 'slide12.xml', summary: 'slide13.xml', divider: 'slide14.xml', finding: 'slide15.xml', plan: 'slide53.xml' };

/** Replace the n-th <a:t> text (document order) — the template's own text positions. */
function setTexts(xml: string, values: Record<number, string>) {
  let k = -1;
  return xml.replace(/<a:t>([^<]*)<\/a:t>/g, (m) => { k++; return k in values ? `<a:t>${esc(values[k])}</a:t>` : m; });
}
const textsOf = (xml: string) => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]);
const idx = (xml: string, text: string, from = 0) => textsOf(xml).indexOf(text, from);

const b64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
const extOf = (dataUrl: string) => /^data:image\/png/.test(dataUrl) ? 'png' : 'jpeg';
const STATUS_FILL: Record<string, string> = { 'مفتوح': 'B66F4A', 'مُسند': '7584F7', 'قيد المعالجة': '7584F7', 'بانتظار التحقق': '3A46C4', 'مغلق': '234E31' };
const REL_IMG = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';

export async function exportTemplatePptx(i: Inspection, actions: ActionItem[], templateBytes?: ArrayBuffer): Promise<{ blob: Blob; name: string }> {
  const bytes = templateBytes ?? await (await fetch('/templates/ratio-report-template.pptx')).arrayBuffer();
  const zip = await JSZip.loadAsync(bytes);
  const read = (p: string) => zip.file(p)!.async('string');
  const tpl = { cover: await read(`ppt/slides/${T.cover}`), summary: await read(`ppt/slides/${T.summary}`), divider: await read(`ppt/slides/${T.divider}`), finding: await read(`ppt/slides/${T.finding}`), plan: await read(`ppt/slides/${T.plan}`) };
  const rels = { cover: await read(`ppt/slides/_rels/${T.cover}.rels`), summary: await read(`ppt/slides/_rels/${T.summary}.rels`), divider: await read(`ppt/slides/_rels/${T.divider}.rels`), finding: await read(`ppt/slides/_rels/${T.finding}.rels`), plan: await read(`ppt/slides/_rels/${T.plan}.rels`) };
  const s = calculateScore(i.questionSnapshot, i.answers);
  const failed = (q: Question) => { const a = i.answers[q.id]; return Boolean(a && (a.value === 'fail' || a.initialValue === 'fail')); };
  const fails = i.questionSnapshot.filter(failed);
  const out: { xml: string; rels: string }[] = [];
  const media: { path: string; data: string }[] = [];

  // cover
  const [city, district] = i.branchName.split(' - ');
  let coverXml = setTexts(tpl.cover, { 2: i.branchName, 3: `${district ? city : ''}${i.branchCode ? `  ·  ${i.branchCode}` : ''}${i.number ? `  ·  ${i.number}` : ''}`, 5: AR(i.date.slice(0, 10).split('-').reverse().join('/')), 7: i.inspector }), coverRels = rels.cover;
  const facade = i.facade?.data?.startsWith('data:image/') ? i.facade.data : '';
  if (facade) { // the branch photo from outside, cropped to the template's photo frame
    const rId = 'rIdFac', path = `ppt/media/facade.${extOf(facade)}`; media.push({ path, data: b64(facade) });
    coverRels = coverRels.replace('</Relationships>', `<Relationship Id="${rId}" Type="${REL_IMG}" Target="../media/${path.split('/').pop()}"/></Relationships>`);
    coverXml = removeShape(fillPhotoFrame(coverXml, 'Branch Photo', [{ rId, data: facade }]), 'Shape 0');
  } else coverXml = removeShape(removeShape(coverXml, 'Branch Photo'), 'Shape 0'); // no empty grey box when there is no photo
  out.push({ xml: coverXml, rels: coverRels });

  // summary
  const st = textsOf(tpl.summary);
  const vals: Record<number, string> = {
    [st.indexOf('(اختياري)')]: s.classification ? `التصنيف: ${s.classification}${s.criticalFailures ? ' — بسبب إخفاق حرج' : ''}` : '',
    [st.indexOf('٨٢٪')]: s.score == null ? '—' : `${AR(s.score)}٪`,
    [st.indexOf('١٢')]: AR(fails.length),
    [st.indexOf('١')]: AR(fails.filter(q => q.severity === 'Critical').length),
    [st.indexOf('٤')]: AR(fails.filter(q => q.severity === 'Major').length), [st.indexOf('ملاحظات متوسطة')]: 'ملاحظات رئيسية',
    [st.indexOf('٧')]: AR(fails.filter(q => q.severity === 'Minor').length), [st.indexOf('ملاحظات بسيطة')]: 'ملاحظات ثانوية',
    [st.indexOf('٩')]: AR(fails.filter(q => i.answers[q.id]?.correctedDuringVisit).length),
    [st.indexOf('٣')]: AR(actions.filter(a => a.status !== 'مغلق').length),
  };
  // The template's middle chip is the highlighted one: it carries the actual classification.
  const cls = s.classification ?? '—';
  const others = ['ممتاز', 'جيد', 'يحتاج تحسين', 'غير مقبول'].filter(c => c !== cls);
  vals[st.indexOf('ممتاز')] = others[0]; vals[st.indexOf('جيد')] = cls; vals[st.indexOf('يحتاج تحسين')] = others[others.length - 1];
  out.push({ xml: setTexts(tpl.summary, vals), rels: rels.summary });

  // sections with findings: divider + one slide per finding (template numbering = official item number)
  const sections = [...new Set(i.questionSnapshot.map(q => q.section))];
  sections.forEach((section, si) => {
    const items = fails.filter(q => q.section === section);
    if (!items.length) return;
    out.push({ xml: setTexts(tpl.divider, { 0: `القسم ${AR(si + 1)}`, 1: section, 2: `${SECTION_EN[section] ?? ''}  ·  ${AR(items.length)} ملاحظات` }), rels: rels.divider });
    for (const q of items) {
      const a = i.answers[q.id];
      const ft = textsOf(tpl.finding);
      const v: Record<number, string> = { 0: AR(q.id), 1: q.title,
        [ft.indexOf('[اكتب ما تم رصده في جملتين أو ثلاث كحد أقصى، مع أثره على العميل أو جودة المنتج]')]: `${a?.observation || '—'}${a?.actual !== undefined ? ` (القراءة: ${a.actual} ${q.measurement?.unit ?? ''})` : ''}${a?.recurring ? ' — ملاحظة متكررة' : ''}`,
        [ft.indexOf('[اكتب الإجراء المطلوب بوضوح وقابلاً للتنفيذ]')]: a?.recommendation || '—',
        [ft.indexOf('ريشيو | إدارة الجودة | جودة القهوة')]: `ريشيو | إدارة الجودة | ${section}`,
      };
      const mark = a?.value === 'fail' ? '✕ غير مطابق' : a?.value === 'pass' ? '✓ مطابق' : 'لا ينطبق';
      v[ft.indexOf(mark)] = `● ${mark}${a?.value === 'pass' ? ' (صُحح أثناء الزيارة)' : ''}`;
      // text: the template's own sizes when it fits, otherwise computed sizes and card heights (PowerPoint does not shrink on open)
      const obsKey = ft.indexOf('[اكتب ما تم رصده في جملتين أو ثلاث كحد أقصى، مع أثره على العميل أو جودة المنتج]');
      const L = findingLayout(v[obsKey], a?.recommendation || '—');
      if (L.custom) { v[obsKey] = L.obs; v[ft.indexOf('[اكتب الإجراء المطلوب بوضوح وقابلاً للتنفيذ]')] = L.rec; }
      let xml = applyFindingLayout(setTexts(tpl.finding, v), L), r = rels.finding;
      xml = patchShape(xml, 'Title', sp => setSize(sp, fitPt(q.title, 7.4, 0.65, 18, 12)));
      // photos: up to four, cropped to the template frame and laid out in it
      const pics = (a?.attachments ?? []).filter(x => x.type.startsWith('image/') && x.data?.startsWith('data:image/')).slice(0, 4);
      if (pics.length) {
        const photos: Photo[] = pics.map((pic, k) => {
          const rId = `rIdEv${k + 1}`, path = `ppt/media/evidence-${media.length + 1}.${extOf(pic.data)}`; media.push({ path, data: b64(pic.data) });
          r = r.replace('</Relationships>', `<Relationship Id="${rId}" Type="${REL_IMG}" Target="../media/${path.split('/').pop()}"/></Relationships>`);
          return { rId, data: pic.data };
        });
        xml = removeShape(fillPhotoFrame(xml, 'Photo 1', photos), 'Shape 3'); // the dashed placeholder outline goes away
      } else {
        let frame: ReturnType<typeof frameOf> = null; patchShape(xml, 'Photo 1', sp => { frame = frameOf(sp); return sp; });
        xml = removeShape(xml, 'Photo 1'); if (frame) xml = xml.replace('</p:spTree>', `${noPhotoXml(frame)}</p:spTree>`);
      }
      out.push({ xml, rels: r });
    }
  });

  // action plan: the template's table holds 6 rows; more actions continue on further slides. Cell texts are cut to what a
  // two-line, 9 pt cell holds (the findings' own slides carry the full text), so rows never grow past the slide.
  const ROWS = 6, closed = actions.filter(a => a.status === 'مغلق').length, pages = Math.max(1, Math.ceil(actions.length / ROWS));
  const qTitle = (a: ActionItem) => i.questionSnapshot.find(q => q.id === a.questionId)?.title ?? a.title.replace(/ — .*$/, '');
  for (let pg = 0; pg < pages; pg++) {
    let plan = tpl.plan;
    const pt = textsOf(plan); const first = pt.indexOf('مفتوحة');
    const rows = actions.slice(pg * ROWS, pg * ROWS + ROWS);
    const pv: Record<number, string> = {};
    if (pages > 1) Object.assign(pv, { 0: pg ? `${pt[0]} (تابع)` : pt[0], 1: `${pt[1] ?? ''} · ${AR(pg + 1)} من ${AR(pages)}` });
    rows.forEach((a, k) => { const b = first + k * 6; Object.assign(pv, { [b]: a.status, [b + 1]: a.dueDate ? AR(a.dueDate.split('-').reverse().join('/')) : '—', [b + 2]: clipText(a.responsible || '—', 1.0, 0.33, 9), [b + 3]: clipText(a.recommendation || '—', 2.0, 0.33, 9), [b + 4]: clipText(`#${AR(a.questionId)} ${qTitle(a)}`, 2.45, 0.33, 9), [b + 5]: AR(pg * ROWS + k + 1) }); });
    Object.assign(pv, { [first + 36]: AR(actions.length - closed), [first + 38]: AR(closed), [first + 40]: `${AR(actions.length ? Math.round(closed / actions.length * 100) : 0)}٪` });
    plan = setTexts(plan, pv);
    // drop unused table rows (header row is first <a:tr>); keep the rest compact so the table ends above the totals
    const trs = [...plan.matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)];
    for (let k = trs.length - 1; k > rows.length; k--) plan = plan.replace(trs[k][0], '');
    for (let k = 1; k <= Math.min(rows.length, trs.length - 1); k++) {
      const fill = STATUS_FILL[rows[k - 1].status] ?? 'B66F4A'; // the status cell's colour follows the status, not the template row
      plan = plan.replace(trs[k][0], trs[k][0].replace(/<a:tr h="\d+">/, `<a:tr h="${emu(0.45)}">`).replace(/\bsz="(1050|1000)"/g, 'sz="900"')
        .replace(/(<a:tc>[\s\S]*?)<a:solidFill><a:srgbClr val="[0-9A-Fa-f]{6}"\/><\/a:solidFill><\/a:tcPr><\/a:tc>/, (_m, head) => `${head}<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`));
    }
    if (!rows.length && trs[1]) plan = plan.replace(trs[1][0], trs[1][0].replace(/<a:t>[^<]*<\/a:t>/g, '<a:t></a:t>').replace('<a:t></a:t>', '<a:t>لا توجد إجراءات</a:t>'));
    out.push({ xml: plan, rels: rels.plan });
  }

  // rebuild the slide list
  const presRelsPath = 'ppt/_rels/presentation.xml.rels';
  let pres = await read('ppt/presentation.xml'), presRels = await read(presRelsPath), types = await read('[Content_Types].xml');
  const oldSlides = Object.keys(zip.files).filter(p => /^ppt\/slides\/slide\d+\.xml$/.test(p));
  for (const p of oldSlides) { zip.remove(p); zip.remove(p.replace('slides/', 'slides/_rels/') + '.rels'); }
  presRels = presRels.replace(/<Relationship [^>]*relationships\/slide"[^>]*\/>/g, '');
  types = types.replace(/<Override PartName="\/ppt\/slides\/slide\d+\.xml"[^>]*\/>/g, '');
  if (!/Extension="jpeg"/.test(types)) types = types.replace('<Default Extension="png"', '<Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png"');
  let ids = '';
  out.forEach((sl, k) => {
    const n = k + 1;
    zip.file(`ppt/slides/slide${n}.xml`, sl.xml);
    zip.file(`ppt/slides/_rels/slide${n}.xml.rels`, sl.rels);
    presRels = presRels.replace('</Relationships>', `<Relationship Id="rIdS${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n}.xml"/></Relationships>`);
    types = types.replace('</Types>', `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`);
    ids += `<p:sldId id="${300 + n}" r:id="rIdS${n}"/>`;
  });
  pres = pres.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, `<p:sldIdLst>${ids}</p:sldIdLst>`);
  zip.file('ppt/presentation.xml', pres); zip.file(presRelsPath, presRels); zip.file('[Content_Types].xml', types);
  for (const m of media) zip.file(m.path, m.data, { base64: true });
  // app.xml slide count (cosmetic)
  const app = zip.file('docProps/app.xml'); if (app) zip.file('docProps/app.xml', (await app.async('string')).replace(/<Slides>\d+<\/Slides>/, `<Slides>${out.length}</Slides>`));

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', compression: 'DEFLATE' });
  const base = `${i.number ?? 'RQ'}_${(i.branchCode ?? 'BRANCH').replace(/[^A-Za-z0-9.]+/g, '-')}_${i.date.slice(0, 10)}`;
  return { blob, name: `${base}_Ratio-template.pptx` };
}
