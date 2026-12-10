// @vitest-environment jsdom
/**
 * 672차: 테두리만 켠 여러 줄 문자(MTEXT `backgroundFlags` 16 — 채움 1·2 없음)가 그림에 테두리를 긋는지.
 * - 671차 셈: `render/build.ts` MTEXT 그리기의 테두리 긋기(`lay.frame`)가 배경 상자 갈래(`if (lay.background)`) 안에만 있고,
 *   배치(`text/layout.ts`)는 채움을 넘길 때만 상자를 셈 → 테두리만 켠 글은 테두리가 없었음.
 * - 근거: AutoCAD는 테두리를 배경 마스크와 따로 켜는 MTEXT 특성으로 둠(「To add a frame to the text object, set Text Frame to Yes.」).
 *   여백(Border Offset Factor — DXF 45, 객체 특성)은 「A factor of 1.0 exactly fits the multiline text object」 꼴로 글 높이에 비례.
 *   테두리만일 때의 여백 문장은 없음 → AutoCAD 원칙 — 문장 없음: 마스크를 켜고 끄는 것으로 테두리 자리가 옮겨지지 않게 같은 상자 셈.
 * - 세는 길: 671차 시험(mtextexplodeloss671) 틀 — 진짜 App 문서(가짜 보기·명령행·엔진·글꼴, jsdom)를 실제로 지은 장면(buildSpace)의
 *   선분·삼각형 수와 선분 상자. 화면·휴대폰 보기·PDF 내보내기는 모두 이 장면을 씀.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MTextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { SEG_STRIDE } from '../../src/render/displaylist';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const RED = { aci: 1 } as MTextEntity['backgroundColor'];

/** 모형 공간 MTEXT(부착 1·폭 0·Standard 스타일 — 덮어쓸 칸만 opt) */
function mt(opt: Partial<MTextEntity> = {}): MTextEntity {
  return {
    ...entityDefaults(),
    type: 'MTEXT',
    handle: 'M1',
    insert: { x: 3, y: 4, z: 0 },
    height: 2.5,
    width: 0,
    attachment: 1,
    drawingDirection: 1,
    text: 'Frame',
    style: 'Standard',
    rotation: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    backgroundFlags: 0,
    backgroundScale: 1.5,
    ...opt,
  } as MTextEntity;
}

/** 진짜 App — 주어진 MTEXT 하나 */
function setup(e: MTextEntity): RealApp {
  return makeApp((doc) => {
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  });
}

type Box = [number, number, number, number];
type Drawn = { seg: number; tri: number; glyph: number; box: Box | null };

/** 지금 문서의 장면 — 선분 수·삼각형 수(불투명+투명)·글리프 수·선분 상자 [minX, minY, maxX, maxY] */
function drawn(h: RealApp): Drawn {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  let seg = 0;
  let tri = 0;
  let box: Box | null = null;
  for (const c of scene.list.chunks) {
    seg += c.segCount + c.tsegCount;
    tri += c.triCount + c.ttriCount;
    for (const [buf, n] of [
      [c.segs, c.segCount],
      [c.tsegs, c.tsegCount],
    ] as const) {
      const f = new Float32Array(buf);
      for (let i = 0; i < n; i++) {
        const o = i * SEG_STRIDE;
        for (const [x, y] of [
          [f[o]! + c.ox, f[o + 1]! + c.oy],
          [f[o + 2]! + c.ox, f[o + 3]! + c.oy],
        ]) {
          box = box ? [Math.min(box[0], x!), Math.min(box[1], y!), Math.max(box[2], x!), Math.max(box[3], y!)] : [x!, y!, x!, y!];
        }
      }
    }
  }
  const glyph = scene.list.glyphs.runs.reduce((n, r) => n + r.count, 0);
  return { seg, tri, glyph, box };
}

describe('672차: 테두리만 켠 MTEXT(backgroundFlags 16)도 그림에 테두리를 그음 — 채움과 따로 켜는 특성(AutoCAD Text Frame)', () => {
  it('테두리만(16): 닫힌 테두리 선분 4·채움 삼각형 0', () => {
    const d = drawn(setup(mt({ backgroundFlags: 16 })));
    expect(d.seg).toBe(4);
    expect(d.tri).toBe(0);
  });

  it('테두리만(16)의 상자 = 채움+테두리(17)의 상자 — 같은 상자 셈(마스크를 켜고 꺼도 테두리 자리 그대로), 글 삽입점을 둘러쌈', () => {
    const only = drawn(setup(mt({ backgroundFlags: 16 }))).box;
    const both = drawn(setup(mt({ backgroundFlags: 17, backgroundColor: RED }))).box;
    expect(both).not.toBeNull();
    expect(only).not.toBeNull();
    for (let i = 0; i < 4; i++) expect(only![i], `상자 ${i}`).toBeCloseTo(both![i]!, 4);
    expect(only![0]).toBeLessThan(3);
    expect(only![3]).toBeGreaterThan(4);
  });

  it('테두리만(16)의 여백은 객체의 배경 상자 배율(Border Offset Factor)을 따름 — 1 < 1.5 < 2', () => {
    const width = (scale: number) => {
      const b = drawn(setup(mt({ backgroundFlags: 16, backgroundScale: scale }))).box;
      expect(b, `배율 ${scale}`).not.toBeNull();
      return b![2] - b![0];
    };
    const [w1, w15, w2] = [width(1), width(1.5), width(2)];
    expect(w15).toBeGreaterThan(w1 + 1e-3);
    expect(w2).toBeGreaterThan(w15 + 1e-3);
  });

  it('가드 — 채움+테두리(17, 색 1): 테두리 선분 4·채움 삼각형 2(지금 그대로)', () => {
    const d = drawn(setup(mt({ backgroundFlags: 17, backgroundColor: RED })));
    expect(d.seg).toBe(4);
    expect(d.tri).toBe(2);
  });

  it('가드 — 그리기 창 색 채움+테두리(18): 테두리 선분 4·채움 삼각형 2(지금 그대로)', () => {
    const d = drawn(setup(mt({ backgroundFlags: 18 })));
    expect(d.seg).toBe(4);
    expect(d.tri).toBe(2);
  });

  it('가드 — 채움만(1, 색 1): 선분 0·채움 삼각형 2(지금 그대로)', () => {
    const d = drawn(setup(mt({ backgroundFlags: 1, backgroundColor: RED })));
    expect(d.seg).toBe(0);
    expect(d.tri).toBe(2);
  });

  it('가드 — 그리기 창 색 채움만(2): 선분 0·채움 삼각형 2(지금 그대로)', () => {
    const d = drawn(setup(mt({ backgroundFlags: 2 })));
    expect(d.seg).toBe(0);
    expect(d.tri).toBe(2);
  });

  it('가드 — 배경·테두리 없음(0): 선분 0·삼각형 0', () => {
    const d = drawn(setup(mt()));
    expect(d.seg).toBe(0);
    expect(d.tri).toBe(0);
  });

  it('가드 — 테두리만(16)도 글리프는 없음(0)과 같은 수', () => {
    const plain = drawn(setup(mt())).glyph;
    expect(plain).toBeGreaterThan(0);
    expect(drawn(setup(mt({ backgroundFlags: 16 }))).glyph).toBe(plain);
  });
});
