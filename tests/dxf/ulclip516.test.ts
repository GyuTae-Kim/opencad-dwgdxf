/**
 * 516차: 언더레이(PDF·DWF·DGN) 자르기 경계를 그리기(render/build.ts `underlay`)가 쓰지 못하면 — 자르기를 켰는데(280 비트 1)
 * 경계 점이 하나이거나, 점 셋인데 끝 점이 첫 점과 같아 닫는 점을 빼면 둘 — 자르기를 말없이 버려 PDF 페이지 전체가 보이는데
 * 알림이 없었다(515차가 바로잡은 다음 후보). 읽기 쪽(io/xclipcheck.ts `warnShortClips` — 515차 뷰포트 훑기 안)에서 세어 경고 하나로 알린다.
 * - 그림은 지금처럼 페이지 전체(경계를 지어내지 않는다). 점 둘(맞모서리 사각형)·열린 점 셋·닫힌 점 넷은 자르므로 세지 않고,
 *   자르기를 끈 언더레이·경계가 없는 언더레이는 자를 것이 없으므로 세지 않는다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, UnderlayDefObject, UnderlayEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';
import { add, newDoc } from '../hatch/helpers';

const CODE = 'underlay.clip_boundary';
const MSG = '점이 모자란 언더레이 자르기 경계 {0}개는 자르지 않고 언더레이 전체를 그립니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

type Pts = UnderlayEntity['clipBoundary'];
type Case = [flags: number, clip: Pts, type?: UnderlayEntity['type']];

/** 그리기가 자르기를 버리는 경계(자르기 켬) */
const BAD: Record<string, Case> = {
  '점 하나': [3, [{ x: 1, y: 1 }]],
  '닫힌 점 셋(닫는 점을 빼면 둘)': [3, [{ x: 1, y: 1 }, { x: 5, y: 4 }, { x: 1, y: 1 }]],
  '반전 자르기 점 하나(DWF)': [1 | 2 | 16, [{ x: 1, y: 1 }], 'DWFUNDERLAY'],
};
/** 그리기가 자르는 경계 */
const CUT: Record<string, Case> = {
  '맞모서리 점 둘': [3, [{ x: 2, y: 1 }, { x: 6, y: 4 }]],
  '열린 점 셋': [3, [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 3, y: 4 }]],
  '닫힌 점 넷': [3, [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 3, y: 4 }, { x: 0, y: 0 }]],
};
/** 자를 것이 없는 언더레이(세지 않음) */
const IDLE: Record<string, Case> = {
  '자르기 끔 점 하나': [2, [{ x: 1, y: 1 }]],
  '경계 없음': [3, []],
};

let n = 0;
function ul([flags, clipBoundary, type = 'PDFUNDERLAY']: Case): UnderlayEntity {
  n++;
  return {
    ...entityDefaults(),
    handle: `E8${n.toString(16).toUpperCase().padStart(2, '0')}`,
    layer: '0',
    type,
    insert: { x: n * 20, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    flags,
    contrast: 100,
    fade: 0,
    clipBoundary,
  };
}

/** 모형 공간에 언더레이를 넣어 DXF로 쓰고 다시 읽는다 */
function model(cases: Case[]): CadDocument {
  const doc = createNewDocument('metric');
  for (const e of cases.map(ul)) {
    // 정의가 없는 언더레이는 DXF 쓰기가 빼므로(entity.underlay_dropped) 언더레이마다 정의 하나
    const def = { type: e.type === 'PDFUNDERLAY' ? 'PDFDEFINITION' : 'DWFDEFINITION', handle: `D${e.handle}`, fileName: 'sheet.pdf', name: '1' } as UnderlayDefObject;
    doc.objects.set(def.handle, def);
    doc.blocks.get(MS)!.entities.push({ ...e, definition: def.handle });
  }
  const data = writeDxf(doc).data;
  const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  return readDxf(new TextEncoder().encode(text));
}

const warn = (doc: CadDocument) => doc.warnings.filter((w) => w.code === CODE).map((w) => [w.count, w.message]);
const uls = (doc: CadDocument) => doc.blocks.get(MS)!.entities.filter((e): e is UnderlayEntity => e.type.endsWith('UNDERLAY'));

/** PDF 페이지(10 × 5인치)가 연결된 언더레이 하나를 그린 이미지 */
const pages = new Map([['pdf:sheet.pdf#2', [10, 5] as const]]);
function drawn([flags, clip]: Case): unknown {
  const doc = newDoc();
  const def: UnderlayDefObject = { type: 'PDFDEFINITION', handle: 'D1', fileName: 'C:\\work\\Sheet.PDF', name: '2' };
  doc.objects.set('D1', def);
  add(doc, { ...ul([flags, clip]), handle: 'E1', definition: 'D1', insert: { x: 100, y: 50, z: 0 } });
  return buildSpace(doc, MS, { text: new TextEngine(null), pdfPages: pages }).list.images;
}

describe('언더레이 자르기 경계를 그리기가 쓰지 못하면 읽기 경고로 센다(516차)', () => {
  it('DXF: 점 하나·닫힌 점 셋·반전 점 하나 경계 셋을 세어 경고 하나 — 자르는 경계 셋과 자를 것이 없는 둘은 세지 않음', () => {
    const doc = model([...Object.values(BAD), ...Object.values(CUT), ...Object.values(IDLE)]);
    expect(uls(doc).map((e) => [e.flags, e.clipBoundary.length])).toEqual([[3, 1], [3, 3], [19, 1], [3, 2], [3, 3], [3, 4], [2, 1], [3, 0]]);
    expect(warn(doc)).toEqual([[3, MSG.replace('{0}', '3')]]);
    expect(warn(model([...Object.values(CUT), ...Object.values(IDLE)]))).toEqual([]);
  });

  it('그림은 지금처럼 — 센 경계는 자르기를 버리고(페이지 전체), 자르는 경계는 자른다', () => {
    const whole = drawn([2, []]);
    expect(whole).toBeDefined();
    for (const [name, c] of Object.entries(BAD)) expect(drawn(c), name).toEqual(whole);
    for (const [name, c] of Object.entries(CUT)) expect(drawn(c), name).not.toEqual(whole);
  });

  it('경고 글은 도우미 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const src = readFileSync(new URL('../../src/io/xclipcheck.ts', import.meta.url), 'utf8');
    expect(src.includes(`code: '${CODE}'`), CODE).toBe(true);
    expect(src.includes(MSG.replace('{0}', '${ul}')), MSG).toBe(true);
    for (const l of LANGS) {
      const d = load(l);
      const key = `참고: ${MSG} ({1})`;
      expect(d[MSG], `${l}: ${MSG}`).toBeDefined();
      expect(d[MSG], l).not.toMatch(HANGUL);
      expect(d[MSG], l).toContain('{0}');
      expect(d[key], `${l}: ${key}`).toBe(d['참고: {0}']!.replace('{0}', d[MSG]!) + ' ({1})');
      const out = show(l)(`참고: ${MSG.replace('{0}', '7')} (3)`);
      expect(out, l).not.toMatch(HANGUL);
      expect(out, l).toBe(d[key]!.replace('{0}', '7').replace('{1}', '3'));
    }
  });
});
