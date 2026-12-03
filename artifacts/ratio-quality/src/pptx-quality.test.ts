import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { QUESTIONS } from './checklist.ts';
import { buildVisitDeck } from './features/visit-deck.ts';
import { exportTemplatePptx } from './features/template-pptx.ts';
import { clipText, fitPt, textHeight } from './features/deck-kit.ts';
import { findingLayout } from './features/template-xml.ts';
import type { ActionItem, Answer, Inspection } from './data';

const photo = `data:image/jpeg;base64,${readFileSync(new URL('../tests/fixture-small.jpg', import.meta.url)).toString('base64')}`; // 640×427, landscape
const LONG = 'ملاحظة طويلة جداً تصف الوضع الحالي بالتفصيل مع الأثر على العميل وعلى جودة المنتج وما يلزم عمله. '.repeat(5); // ~480 characters
const answers = (fails: number[], photos = 1): Record<number, Answer> => Object.fromEntries(QUESTIONS.map(q => [q.id, fails.includes(q.id)
  ? { value: 'fail', initialValue: 'fail', observation: q.id === fails[0] ? LONG : 'عصا التبخير غير نظيفة', recommendation: 'تنظيف العصا بعد كل استخدام', recurring: false, severity: q.severity, attachments: Array.from({ length: photos }, (_, k) => ({ id: `p${q.id}-${k}`, name: 'p', type: 'image/jpeg', data: photo, caption: '' })) }
  : { value: 'pass', observation: '', recommendation: '', recurring: false, severity: q.severity, attachments: [] }]));
const visit = (fails: number[], extra: Partial<Inspection> = {}, photos = 1): Inspection => ({ id: 'v', status: 'finalized', workflow: 'approved', number: 'RQ-2026-00001', branchId: 'HAS.01', branchCode: 'HAS.01', branchName: 'الاحساء - السلمانية', inspector: 'مفتش', date: '2026-11-24 10:30', type: 'زيارة جودة شاملة', shift: 'صباحية', employees: 3, answers: answers(fails, photos), questionSnapshot: QUESTIONS, createdAt: '', updatedAt: '', ...extra }) as Inspection;
const action = (q: number, k: number, status: ActionItem['status'] = 'مفتوح'): ActionItem => ({ id: `a${k}`, title: 'x', description: LONG, branchName: '', questionId: q, inspectionId: 'v', responsible: 'مدير الفرع', dueDate: '2026-11-27', status, severity: 'Major', recommendation: LONG }) as ActionItem;
const tplBytes = () => readFileSync(new URL('../public/templates/ratio-report-template.pptx', import.meta.url)).buffer as ArrayBuffer;
const slides = async (blob: Blob) => { const z = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer())); const names = Object.keys(z.files).filter(p => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => +a.match(/\d+/)![0] - +b.match(/\d+/)![0]); return { z, xml: await Promise.all(names.map(n => z.file(n)!.async('string'))) }; };
const crops = (xml: string) => [...xml.matchAll(/<a:srcRect([^>]*)\/>/g)].map(m => ['l', 'r', 't', 'b'].map(k => +(m[1].match(new RegExp(`\\b${k}="(-?\\d+)"`))?.[1] ?? 0)));

test('text fitting: longer text gets a smaller size, and what is left over is clipped', () => {
  assert.ok(fitPt('قصير', 4, 1, 13) === 13);
  const a = fitPt(LONG, 4.15, 1.1, 13), b = fitPt('جملة قصيرة تكفي', 4.15, 1.1, 13);
  assert.ok(a < b && a >= 8, `${a} vs ${b}`);
  assert.ok(textHeight(clipText(LONG, 2.4, 0.33, 9), 2.4, 9) <= 0.33 + 0.02);
  assert.ok(clipText(LONG, 2.4, 0.33, 9).endsWith('…'));
  assert.equal(findingLayout('قصير', 'قصير').custom, false);   // the template's own sizes are kept when everything fits
  const L = findingLayout(LONG, 'توصية'); assert.ok(L.custom && L.pt < 13 && L.ho > L.hr);
});

test('detailed deck: photos are cropped to their frame (never stretched), up to four per finding, full text in the notes', async () => {
  const deck = await buildVisitDeck(visit([5, 11], { facade: { id: 'f', name: 'f', type: 'image/jpeg', data: photo, caption: '' } } as never, 4), []);
  const buf = await deck.write({ outputType: 'nodebuffer' }) as Uint8Array;
  const { z, xml } = await slides(new Blob([buf]));
  assert.ok(crops(xml[0]).some(c => c[0] > 0), 'cover facade is cropped on the sides');           // 640×427 into a portrait frame
  const finding = xml.find(x => x.includes('ما لاحظناه'))!;
  assert.equal((finding.match(/<p:pic>/g) ?? []).length, 4, 'four photos in a grid');
  assert.ok(crops(finding).every(c => c.some(v => v > 0)), 'each photo is cropped to its cell');
  const notes = Object.keys(z.files).filter(p => /notesSlide\d+\.xml$/.test(p)); assert.ok(notes.length >= 2, 'speaker notes carry the full texts');
});

test('template deck: facade on the cover, cropped photos, 4-photo collage, no empty placeholder box', async () => {
  const { blob } = await exportTemplatePptx(visit([5, 11], { facade: { id: 'f', name: 'f', type: 'image/jpeg', data: photo, caption: '' } } as never, 4), [], tplBytes());
  const { xml, z } = await slides(blob);
  assert.ok(xml[0].includes('<p:pic>') && crops(xml[0]).some(c => c[0] > 0), 'cover has the facade, cropped');
  assert.ok(!xml[0].includes('name="Shape 0"') && !xml[0].includes('name="Branch Photo"'), 'the grey placeholder box is gone');
  const f = xml.find(x => x.includes('name="Photo 1"') && x.includes('name="Photo 4"'))!; assert.ok(f, 'a finding with four photos');
  assert.ok(!f.includes('name="Shape 3"'), 'the dashed outline is removed when photos are placed');
  assert.ok(Object.keys(z.files).filter(p => /ppt\/media\/evidence-\d+\./.test(p)).length >= 5);
  const ct = await z.file('[Content_Types].xml')!.async('string'); assert.match(ct, /Extension="jpeg"/);
});

test('template deck: no photo on the cover means no empty box; findings without photos say so', async () => {
  const { blob } = await exportTemplatePptx(visit([5], {}, 0), [], tplBytes());
  const { xml } = await slides(blob);
  assert.ok(!xml[0].includes('<p:pic><p:nvPicPr><p:cNvPr id="90"') && !xml[0].includes('name="Branch Photo"'));
  assert.ok(xml.some(x => x.includes('لا توجد صورة مرفقة')));
});

test('template deck: long observation gets a taller card and a smaller font than the template default', async () => {
  const { blob } = await exportTemplatePptx(visit([5]), [], tplBytes());
  const { xml } = await slides(blob); const f = xml.find(x => x.includes('name="Observation Text"'))!;
  const sz = +f.match(/name="Observation Text"[\s\S]*?\bsz="(\d+)"/)![1]; assert.ok(sz < 1300 && sz >= 900, `size ${sz}`);
  assert.ok(f.includes('…') || f.includes('ملاحظة طويلة'));
});

test('template deck: actions beyond six continue on further slides; rows stay short; status colours follow the status', async () => {
  const acts = Array.from({ length: 14 }, (_, k) => action(5, k, k === 0 ? 'مغلق' : 'مفتوح'));
  const { blob } = await exportTemplatePptx(visit([5]), acts, tplBytes());
  const { xml } = await slides(blob); const plans = xml.filter(x => x.includes('خطة الإجراءات النهائية'));
  assert.equal(plans.length, 3);
  assert.ok(plans[1].includes('(تابع)'));
  assert.equal((plans[0].match(/<a:tr /g) ?? []).length, 7); assert.equal((plans[2].match(/<a:tr /g) ?? []).length, 3); // header + 6 / header + 2
  assert.ok(plans[0].includes('val="234E31"'), 'a closed action is green');
  for (const t of [...plans[0].matchAll(/<a:t>([^<]{40,})<\/a:t>/g)].map(m => m[1])) assert.ok(t.length <= 90, `cell text is cut: ${t.length}`);
});
