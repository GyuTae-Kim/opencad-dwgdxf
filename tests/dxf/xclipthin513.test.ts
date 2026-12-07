/**
 * 513차: 블록 자르기(XCLIP) 경계의 점이 둘보다 적으면(하나·없음 — 깨진 파일) 그리기(render/build.ts `xclipPolygon`의
 * `pts.length < 3`)가 자르기를 버려, 잘려야 할 블록이 통째로 보이는데 알림이 없었다(512차가 남긴 고리 거르개 — 두 점은
 * 사각형으로 펴므로 바른 경계다). 그리기 쪽에는 경고 길이 없어, 읽기 쪽(DXF·DWG 리더)에서 자르기를 켠 그런 경계를
 * 세어 읽기 경고 하나(xclip.short_boundary — 파일 정보 「참고」·명령행 「참고: …」)로 알린다.
 * - 그림은 지금처럼 블록 전체(경계를 지어내지 않는다). 자르기를 끈 경계(그룹 71 = 0)는 그리기에 쓰이지 않으므로 세지 않는다.
 * - 경고 글은 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다(512차 badint512 꼴).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, InsertEntity, SpatialFilterObject } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { applyOps } from '../../src/edit/session';
import { setXclipOps, xclipParts } from '../../src/edit/xclip';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';
import { add, defineBlock, insert, line, newDoc } from '../hatch/helpers';

const CODE = 'xclip.short_boundary';
const MSG = '점이 둘보다 적은 블록 자르기(XCLIP) 경계 {0}개는 자르지 않고 블록 전체를 그립니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

type P = { x: number; y: number };
let n = 0xc00;
const H = () => (n++).toString(16).toUpperCase();
const SQUARE: P[] = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }];

/** 블록 하나(선 둘)와 그 참조들 — bounds가 있으면 참조마다 사각형으로 자른 뒤 경계 점을 바꾼다(null은 사각형 그대로, on=false는 자르기 끔) */
function clipped(bounds: (P[] | null)[] | null, on = true): CadDocument {
  const doc = newDoc();
  defineBlock(doc, 'B', [line(0, 0, 100, 0), line(0, 0, 0, 100)]);
  if (!bounds) {
    add(doc, insert('B', 0, 0, 1, 1, 0));
    return doc;
  }
  bounds.forEach((b, i) => {
    const [ins] = add(doc, insert('B', i * 300, 0, 1, 1, 0)) as InsertEntity[];
    applyOps(doc, setXclipOps(doc, ins!, MODEL_SPACE, SQUARE, H));
    const f = xclipParts(doc, doc.entityIndex.get(ins!.handle) as InsertEntity).filter!;
    if (b) f.boundary = b;
    f.displayBoundary = on;
  });
  return doc;
}

const warn = (doc: CadDocument) => doc.warnings.filter((w) => w.code === CODE);
const viaDxf = (doc: CadDocument) => readDxf(writeDxf(doc).data);
const viaDwg = (doc: CadDocument) => readDwg(writeDwg(doc).data);
const segs = (doc: CadDocument) => buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) }).list.chunks.reduce((a, c) => a + c.segCount, 0);
const pointCounts = (doc: CadDocument) =>
  [...doc.objects.values()].filter((o) => o.type === 'SPATIAL_FILTER').map((o) => (o as SpatialFilterObject).boundary.length).sort((a, b) => a - b);
const ONE: P[] = [{ x: 10, y: 10 }];

describe('점이 둘보다 적은 블록 자르기(XCLIP) 경계는 읽기 경고로 센다(513차)', () => {
  it('DXF: 점 하나·없는 경계를 세어 경고 하나 — 사각형·두 점(사각형으로 폄) 경계는 세지 않음', () => {
    const doc = viaDxf(clipped([ONE, [], null, [{ x: 0, y: 0 }, { x: 50, y: 50 }]]));
    expect(pointCounts(doc)).toEqual([0, 1, 2, 4]);
    const w = warn(doc);
    expect(w).toHaveLength(1);
    expect(w[0]!.count).toBe(2);
    expect(w[0]!.message).toBe(MSG.replace('{0}', '2'));
  });

  it('DWG: 같은 경계를 DWG로 쓰고 읽어도 같은 경고', () => {
    const doc = viaDwg(clipped([ONE, [], null]));
    expect(pointCounts(doc)).toEqual([0, 1, 4]);
    expect(warn(doc).map((w) => [w.count, w.message])).toEqual([[2, MSG.replace('{0}', '2')]]);
  });

  it('그림은 지금처럼 블록 전체(자르기를 버림) — 사각형 경계는 자르고, 자르기를 끈 경계는 세지 않음', () => {
    const whole = segs(viaDxf(clipped(null)));
    expect(segs(viaDxf(clipped([ONE])))).toBe(whole);
    expect(segs(viaDxf(clipped([null])))).not.toBe(whole);
    const off = viaDxf(clipped([ONE], false));
    expect(warn(off)).toEqual([]);
    expect(warn(viaDxf(clipped([null])))).toEqual([]);
    expect(segs(off)).toBe(whole);
  });

  it('경고 글은 도우미 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const src = readFileSync(new URL('../../src/io/xclipcheck.ts', import.meta.url), 'utf8');
    expect(src.includes(`code: '${CODE}'`), CODE).toBe(true);
    expect(src.includes(MSG.replace('{0}', '${count}')), MSG).toBe(true);
    for (const l of LANGS) {
      const d = load(l);
      const key = `참고: ${MSG} ({1})`;
      expect(d[MSG], `${l}: ${MSG}`).toBeDefined();
      expect(d[MSG], l).not.toMatch(HANGUL);
      expect(d[MSG], l).toContain('{0}');
      expect(d[MSG], l).toContain('XCLIP');
      expect(d[key], `${l}: ${key}`).toBe(d['참고: {0}']!.replace('{0}', d[MSG]!) + ' ({1})');
      const out = show(l)(`참고: ${MSG.replace('{0}', '7')} (3)`);
      expect(out, l).not.toMatch(HANGUL);
      expect(out, l).toBe(d[key]!.replace('{0}', '7').replace('{1}', '3'));
    }
  });
});
