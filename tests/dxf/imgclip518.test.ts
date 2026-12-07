/**
 * 518차: 래스터 이미지(IMAGE)의 자르기를 켰는데(280 = 1) 경계 점이 하나뿐이면(깨진 파일) 그리기(render/build.ts `image`)가
 * 자르기를 말없이 버려 이미지 전체가 보이는데 알림이 없었다(516차 남은 일). 읽기 쪽(io/xclipcheck.ts `warnShortClips` —
 * 515·516차 블록 객체 훑기 안, 새 훑기 0)에서 세어 경고 하나로 알린다.
 * - 그림은 지금처럼 이미지 전체(경계를 지어내지 않는다). 점 둘(맞모서리 사각형)·열린 점 셋·닫힌 점 넷은 자르므로 세지 않고,
 *   자르기를 끈 이미지·경계가 없는 이미지는 자를 것이 없으므로 세지 않는다.
 * - DXF 쓰기는 점 둘 미만 경계를 이미지 전체 사각형으로 써서 왕복으로는 점 하나 경계를 만들 수 없다 — 손으로 쓴 DXF 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, ImageDefObject, ImageEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';
import { add, newDoc } from '../hatch/helpers';

const CODE = 'image.clip_boundary';
const MSG = '점이 하나뿐인 래스터 이미지 자르기 경계 {0}개는 자르지 않고 이미지 전체를 그립니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

type Pts = ImageEntity['clipBoundary'];
/** 자르기(280)·경계 점(14)·경계 꼴(71: 1 사각형, 2 다각형) */
type Case = [clipping: boolean, clip: Pts, kind?: 1 | 2];

/** 그리기가 자르기를 버리는 경계(자르기 켬, 점 하나) */
const BAD: Record<string, Case> = {
  '다각형 점 하나': [true, [{ x: 3, y: 2 }]],
  '사각형 점 하나': [true, [{ x: 3, y: 2 }], 1],
};
/** 그리기가 자르는 경계 */
const CUT: Record<string, Case> = {
  '맞모서리 점 둘': [true, [{ x: 1, y: 1 }, { x: 6, y: 4 }], 1],
  '열린 점 셋': [true, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 4, y: 4 }]],
  '닫힌 점 넷': [true, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 0 }]],
};
/** 자를 것이 없는 이미지(세지 않음) */
const IDLE: Record<string, Case> = {
  '자르기 끔 점 하나': [false, [{ x: 3, y: 2 }]],
  '경계 없음': [true, []],
};

/** IMAGE 하나의 DXF 태그(이미지 10 × 5 픽셀, 모형 공간에서 20씩 옆으로) */
function tags([clipping, clip, kind = 2]: Case, i: number): string[] {
  const t = ['0', 'IMAGE', '5', `A${i + 1}`, '8', '0', '100', 'AcDbEntity', '100', 'AcDbRasterImage', '90', '0'];
  t.push('10', `${i * 20}`, '20', '0', '30', '0', '11', '1', '21', '0', '31', '0', '12', '0', '22', '1', '32', '0', '13', '10', '23', '5');
  t.push('70', '7', '280', clipping ? '1' : '0', '71', `${kind}`, '91', `${clip.length}`);
  for (const p of clip) t.push('14', `${p.x}`, '24', `${p.y}`);
  return t;
}

/** 모형 공간에 이미지를 넣은 DXF 글을 읽는다 */
function model(cases: Case[]): CadDocument {
  const all = ['0', 'SECTION', '2', 'ENTITIES', ...cases.flatMap(tags), '0', 'ENDSEC', '0', 'EOF'];
  return readDxf(new TextEncoder().encode(`${all.join('\n')}\n`));
}

const warn = (doc: CadDocument) => doc.warnings.filter((w) => w.code === CODE).map((w) => [w.count, w.message]);
const imgs = (doc: CadDocument) => doc.blocks.get(MS)!.entities.filter((e): e is ImageEntity => e.type === 'IMAGE');

/** 파일이 연결된 이미지 하나를 그린 결과 */
function drawn([clipping, clipBoundary, kind = 2]: Case): unknown {
  const doc = newDoc();
  const def = { type: 'IMAGEDEF', handle: 'D1', fileName: 'C:\\work\\Site.PNG', imageSize: { x: 10, y: 5 }, pixelSize: { x: 1, y: 1 }, loaded: true } as ImageDefObject;
  doc.objects.set('D1', def);
  const e = {
    ...entityDefaults(),
    handle: 'E1',
    layer: '0',
    type: 'IMAGE',
    insert: { x: 100, y: 50, z: 0 },
    uVector: { x: 1, y: 0, z: 0 },
    vVector: { x: 0, y: 1, z: 0 },
    imageSize: { x: 10, y: 5 },
    imageDef: 'D1',
    displayFlags: 7,
    clipping,
    brightness: 50,
    contrast: 50,
    fade: 0,
    clipBoundaryType: kind,
    clipBoundary,
  } as ImageEntity;
  add(doc, e);
  return buildSpace(doc, MS, { text: new TextEngine(null), images: new Set(['site.png']) }).list.images;
}

describe('래스터 이미지 자르기 경계의 점이 하나뿐이면 읽기 경고로 센다(518차)', () => {
  it('DXF: 다각형·사각형 꼴 점 하나 경계 둘을 세어 경고 하나 — 자르는 경계 셋과 자를 것이 없는 둘은 세지 않음', () => {
    const doc = model([...Object.values(BAD), ...Object.values(CUT), ...Object.values(IDLE)]);
    expect(imgs(doc).map((e) => [e.clipping, e.clipBoundary.length])).toEqual([[true, 1], [true, 1], [true, 2], [true, 3], [true, 4], [false, 1], [true, 0]]);
    expect(warn(doc)).toEqual([[2, MSG.replace('{0}', '2')]]);
    expect(warn(model([...Object.values(CUT), ...Object.values(IDLE)]))).toEqual([]);
  });

  it('그림은 지금처럼 — 센 경계는 자르기를 버리고(이미지 전체), 자르는 경계는 자른다', () => {
    const whole = drawn([false, []]);
    expect(whole).toHaveLength(1);
    for (const [name, c] of Object.entries(BAD)) expect(drawn(c), name).toEqual(whole);
    for (const [name, c] of Object.entries(IDLE)) expect(drawn(c), name).toEqual(whole);
    for (const [name, c] of Object.entries(CUT)) expect(drawn(c), name).not.toEqual(whole);
  });

  it('경고 글은 도우미 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const src = readFileSync(new URL('../../src/io/xclipcheck.ts', import.meta.url), 'utf8');
    expect(src.includes(`code: '${CODE}'`), CODE).toBe(true);
    expect(src.includes(MSG.replace('{0}', '${im}')), MSG).toBe(true);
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
