// @vitest-environment jsdom
/**
 * 591차: 여러 줄 문자(MTEXT) 밑줄(`\L…\l`)·윗줄(`\O…\o`)·취소선(`\K…\k`)을 분해하면 선이 사라지던 꼴.
 * - 그리기(text/layout.ts `layoutMText` 줄 고리 끝의 `deco`): 장식이 켜진 항목마다 [x, x + 항목 폭]에 선을 긋는다 — 밑줄은
 *   기준선 − 0.2h, 윗줄은 기준선 + 줄 높이 × 1.2, 취소선은 기준선 + 줄 높이 × 0.5, 색은 그 항목 색(조각 색).
 * - 분해(explode.ts `mtextToTexts`, 588~590차)는 줄 조각(`runs`)의 글로 TEXT를, 줄의 `lines`(590차 — 쌓기 선만)로 LINE을 짓는다 —
 *   장식 선은 `lines`에 없어 분해 뒤 사라졌다. 줄 끝 빈칸·빈칸만인 줄은 그림도 선을 긋지 않는다(가드 — 분해도 0).
 * - 세는 길: 590차 시험(mtextstack590) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), EXPLODE를 등록하고 MTEXT를 미리 고른 뒤 분해.
 *   그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 글리프 인스턴스(글자·변환·색)와 선분(묶음 원점을 더한 끝점) 전체.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, LineEntity, MTextEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { GLYPH_STRIDE, SEG_STRIDE } from '../../src/render/displaylist';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 모형 공간 MTEXT(부착 1·폭 0·Standard 스타일 — 덮어쓸 칸만 opt) */
function mt(handle: string, text: string, opt: Partial<MTextEntity> = {}): MTextEntity {
  return {
    ...entityDefaults(),
    type: 'MTEXT',
    handle,
    insert: { x: 3, y: 4, z: 0 },
    height: 2.5,
    width: 0,
    attachment: 1,
    drawingDirection: 1,
    text,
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
  const h = makeApp((doc) => {
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 MTEXT만 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const before = new Set(ms(h).map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.clear();
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  expect(h.doc.entityIndex.has(handle)).toBe(false);
  return ms(h).filter((e) => !before.has(e.handle));
}

type Glyph = { ch: string; m: number[]; col: string };

/** 지금 문서의 장면 글리프 전체(글자, 변환 a b c d e f — e·f는 hi + lo, 색 종류:값) — 자리 차례(위 줄부터, 왼쪽부터) */
function glyphs(h: RealApp): Glyph[] {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const g = scene.list.glyphs;
  const f = new Float32Array(g.instances);
  const out: Glyph[] = [];
  for (const r of g.runs)
    for (let i = r.start; i < r.start + r.count; i++) {
      const o = i * GLYPH_STRIDE;
      const spec = scene.styles.specs[f[o + 9]!]!;
      out.push({
        ch: g.glyphs[r.glyph]!.ch ?? `#${r.glyph}`,
        m: [f[o]!, f[o + 1]!, f[o + 2]!, f[o + 3]!, f[o + 4]! + f[o + 5]!, f[o + 6]! + f[o + 7]!],
        col: `${spec.colorKind}:${spec.color}`,
      });
    }
  return out.sort((a, b) => b.m[5]! - a.m[5]! || a.m[4]! - b.m[4]!);
}

/** 지금 문서의 장면 선분 전체(묶음 원점을 더한 끝점 — 끝점 차례는 작은 x·y 먼저로 맞춤) — 자리 차례 */
function segs(h: RealApp): number[][] {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const out: number[][] = [];
  for (const c of scene.list.chunks) {
    const f = new Float32Array(c.segs, 0, c.segCount * SEG_STRIDE);
    for (let i = 0; i < c.segCount; i++) {
      const o = i * SEG_STRIDE;
      const a = [f[o]! + c.ox, f[o + 1]! + c.oy];
      const b = [f[o + 2]! + c.ox, f[o + 3]! + c.oy];
      out.push(a[0]! < b[0]! || (a[0] === b[0] && a[1]! <= b[1]!) ? [...a, ...b] : [...b, ...a]);
    }
  }
  return out.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
}

/** 분해 뒤 글리프가 분해 전 그림과 같은지 — 글자·변환(1e-4 안)·색 */
function same(got: Glyph[], want: Glyph[]): void {
  expect(got.map((x) => x.ch)).toEqual(want.map((x) => x.ch));
  got.forEach((x, i) => x.m.forEach((v, k) => expect(v, `${i}:${x.ch} m${k}`).toBeCloseTo(want[i]!.m[k]!, 4)));
  expect(got.map((x) => `${x.ch} ${x.col}`)).toEqual(want.map((x) => `${x.ch} ${x.col}`));
}

/** 분해 뒤 선분이 분해 전 그림과 같은지 — 수·끝점(1e-4 안) */
function sameSegs(got: number[][], want: number[][]): void {
  expect(got).toHaveLength(want.length);
  got.forEach((s, i) => s.forEach((v, k) => expect(v, `선 ${i} 칸 ${k}`).toBeCloseTo(want[i]![k]!, 4)));
}

const texts = (es: Entity[]) => es.filter((x) => x.type === 'TEXT') as TextEntity[];
const lines = (es: Entity[]) => es.filter((x) => x.type === 'LINE') as LineEntity[];

/** 분해 전 그림(글리프·선분)을 뜨고 분해한 뒤 둘 다 같은지 — 선분 수는 want로 먼저 고정 */
async function check(h: RealApp, handle: string, wantSegCount: number): Promise<Entity[]> {
  const want = glyphs(h);
  const wantSegs = segs(h);
  expect(wantSegs).toHaveLength(wantSegCount);
  const es = await explode(h, handle);
  same(glyphs(h), want);
  sameSegs(segs(h), wantSegs);
  expect(lines(es)).toHaveLength(wantSegCount);
  return es;
}

describe('591차: MTEXT 밑줄·윗줄·취소선 분해 — 그림의 선이 LINE으로 남음', () => {
  it('대조 — 장식 없는 줄(590차 그대로): 줄 TEXT 하나, 선 0', async () => {
    const h = setup(mt('D0', 'AB CD'));
    const es = await check(h, 'D0', 0);
    expect(texts(es).map((t) => t.text)).toEqual(['AB CD']);
  });

  it('밑줄(\\LAB\\l): 글자마다 그린 밑줄 선이 같은 끝점의 LINE으로', async () => {
    const h = setup(mt('D1', '\\LAB\\l'));
    const es = await check(h, 'D1', 2);
    expect(texts(es).map((t) => t.text)).toEqual(['AB']);
  });

  it('윗줄(\\OAB\\o): 그림과 같은 LINE', async () => {
    const h = setup(mt('D2', '\\OAB\\o'));
    const es = await check(h, 'D2', 2);
    expect(texts(es).map((t) => t.text)).toEqual(['AB']);
  });

  it('취소선(\\KAB\\k): 그림과 같은 LINE', async () => {
    const h = setup(mt('D3', '\\KAB\\k'));
    const es = await check(h, 'D3', 2);
    expect(texts(es).map((t) => t.text)).toEqual(['AB']);
  });

  it('한 줄 일부만 밑줄(A\\LBC\\lD): 밑줄 조각 자리의 LINE만, 글은 줄 TEXT 하나 그대로', async () => {
    const h = setup(mt('D4', 'A\\LBC\\lD'));
    const es = await check(h, 'D4', 2);
    expect(texts(es).map((t) => t.text)).toEqual(['ABCD']);
  });

  it('여러 줄에 걸친 밑줄(\\LAB\\PCD\\l): 줄마다 그 줄 기준선 밑에 LINE', async () => {
    const h = setup(mt('D5', '\\LAB\\PCD\\l'));
    const es = await check(h, 'D5', 4);
    expect(texts(es).map((t) => t.text)).toEqual(['AB', 'CD']);
  });

  it('색 밑줄(A{\\C1;\\LBC\\l}, MTEXT 색 5): LINE도 조각 색(빨강)', async () => {
    const h = setup(mt('D6', 'A{\\C1;\\LBC\\l}', { color: { aci: 5 } }));
    const es = await check(h, 'D6', 2);
    expect(lines(es).map((l) => l.color.aci)).toEqual([1, 1]);
  });

  it('빈칸 밑줄 — 줄 끝 빈칸(N:\\L   \\l)은 그림도 선 0(배치 엔진이 줄 끝 빈칸을 긋지 않음 — 분해도 0), 가운데 빈칸(N:\\L   \\lX)은 LINE으로', async () => {
    const a = setup(mt('D7', 'N:\\L   \\l'));
    await check(a, 'D7', 0);
    const b = setup(mt('D8', 'N:\\L   \\lX'));
    const es = await check(b, 'D8', 3);
    expect(texts(es).map((t) => t.text)).toEqual(['N:   X']);
  });

  it('가드 — 줄 바꿈 없는 빈칸만인 줄(A\\P\\L\\~\\~\\~\\l): 그림도 밑줄 0이라 분해도 LINE 0(빈 줄 건너뜀 그대로)', async () => {
    const h = setup(mt('D9', 'A\\P\\L\\~\\~\\~\\l'));
    const es = await check(h, 'D9', 0);
    expect(texts(es).map((t) => t.text)).toEqual(['A']);
  });
});
