/**
 * 514차: 블록 자르기(XCLIP) 경계의 값(경계 점·원점·법선·두 변환 행렬)이 유한하지 않으면(NaN·무한 — DWG·이진 DXF 실수
 * 날값이 깨진 파일) 그리기(render/build.ts `xclipPolygon`의 `poly.every(Number.isFinite)`)가 자르기를 버려, 잘려야 할 블록이
 * 통째로 보이는데 알림이 없었다(513차가 남긴 일). 513차 읽기 경고(xclip.short_boundary)와 같은 코드의 다른 글로 센다.
 * - 그림은 지금처럼 블록 전체(값을 지어내지 않는다). 자르기를 끈 경계와 점이 둘보다 적어 이미 센 경계는 이 글로 세지 않는다.
 * - 글 DXF는 실수를 `num()`이 유한하지 않으면 0으로 읽어 이 꼴이 생기지 않으므로 DWG 왕복(날값 그대로)으로 잰다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, InsertEntity, SpatialFilterObject } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { applyOps } from '../../src/edit/session';
import { setXclipOps, xclipParts } from '../../src/edit/xclip';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';
import { add, defineBlock, insert, line, newDoc } from '../hatch/helpers';

const CODE = 'xclip.short_boundary';
const MSG = '값이 유한하지 않은 블록 자르기(XCLIP) 경계 {0}개는 자르지 않고 블록 전체를 그립니다.';
const SHORT = '점이 둘보다 적은 블록 자르기(XCLIP) 경계 {0}개는 자르지 않고 블록 전체를 그립니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

type P = { x: number; y: number };
type Bend = (f: SpatialFilterObject) => void;
let n = 0xd00;
const H = () => (n++).toString(16).toUpperCase();
const SQUARE: P[] = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }];

/** 그리기가 쓰는 값마다 하나씩 유한하지 않게 바꾼다 */
const BENDS: Record<string, Bend> = {
  '경계 점 NaN': (f) => {
    f.boundary = SQUARE.map((p, i) => (i === 1 ? { x: Number.NaN, y: p.y } : { ...p }));
  },
  '원점 무한': (f) => {
    f.origin = { x: Number.POSITIVE_INFINITY, y: 0, z: 0 };
  },
  '법선 NaN': (f) => {
    f.normal = { x: 0, y: 0, z: Number.NaN };
  },
  '클립 변환 음의 무한': (f) => {
    f.clipTransform = [1, 0, 0, Number.NEGATIVE_INFINITY, 0, 1, 0, 0, 0, 0, 1, 0];
  },
  '블록 역변환 NaN': (f) => {
    f.inverseBlockTransform = [Number.NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  },
};

/** 블록 하나(선 둘)와 그 참조들 — bends가 있으면 참조마다 사각형으로 자른 뒤 값을 바꾼다(null은 사각형 그대로, on=false는 자르기 끔) */
function clipped(bends: (Bend | null)[] | null, on = true): CadDocument {
  const doc = newDoc();
  defineBlock(doc, 'B', [line(0, 0, 100, 0), line(0, 0, 0, 100)]);
  if (!bends) {
    add(doc, insert('B', 0, 0, 1, 1, 0));
    return doc;
  }
  bends.forEach((b, i) => {
    const [ins] = add(doc, insert('B', i * 300, 0, 1, 1, 0)) as InsertEntity[];
    applyOps(doc, setXclipOps(doc, ins!, MODEL_SPACE, SQUARE, H));
    const f = xclipParts(doc, doc.entityIndex.get(ins!.handle) as InsertEntity).filter!;
    if (b) b(f);
    f.displayBoundary = on;
  });
  return doc;
}

const warn = (doc: CadDocument) => doc.warnings.filter((w) => w.code === CODE).map((w) => [w.count, w.message]);
const viaDwg = (doc: CadDocument) => readDwg(writeDwg(doc).data);
const segs = (doc: CadDocument) => buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) }).list.chunks.reduce((a, c) => a + c.segCount, 0);

describe('값이 유한하지 않은 블록 자르기(XCLIP) 경계는 읽기 경고로 센다(514차)', () => {
  it('DWG: 경계 점·원점·법선·두 행렬 가운데 하나가 NaN·무한인 경계 다섯을 세어 경고 하나 — 사각형 경계는 세지 않음', () => {
    const doc = viaDwg(clipped([...Object.values(BENDS), null]));
    expect(doc.warnings.map((w) => w.code)).toContain(CODE);
    expect(warn(doc)).toEqual([[5, MSG.replace('{0}', '5')]]);
  });

  it('그림은 지금처럼 블록 전체(자르기를 버림) — 값마다 같고, 사각형 경계는 자름', () => {
    const whole = segs(viaDwg(clipped(null)));
    expect(segs(viaDwg(clipped([null])))).not.toBe(whole);
    for (const [name, b] of Object.entries(BENDS)) expect(segs(viaDwg(clipped([b]))), name).toBe(whole);
  });

  it('자르기를 끈 경계는 세지 않고, 점이 둘보다 적은 경계는 513차 글로만 센다', () => {
    expect(warn(viaDwg(clipped([BENDS['원점 무한']!], false)))).toEqual([]);
    const short = viaDwg(
      clipped([
        (f) => {
          f.boundary = [{ x: Number.NaN, y: 0 }];
        },
      ]),
    );
    expect(warn(short)).toEqual([[1, SHORT.replace('{0}', '1')]]);
  });

  it('경고 글은 도우미 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const src = readFileSync(new URL('../../src/io/xclipcheck.ts', import.meta.url), 'utf8');
    expect(src.includes(`code: '${CODE}'`), CODE).toBe(true);
    expect(src.includes(MSG.replace('{0}', '${bad}')), MSG).toBe(true);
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
