// @vitest-environment jsdom
/**
 * 590차: 여러 줄 문자(MTEXT) 쌓기 글(`\S위/아래;` 분수선·`\S위#아래;` 사선·`\S위^아래;` 공차 꼴)을 분해하면 한 줄 「위/아래」 글
 * (제 높이·`/` 글자·선 없음)로 나와 그림과 다르던 꼴.
 * - 그리기(text/layout.ts `layoutMText` 쌓기 항목): 위·아래 글리프를 0.7배 높이로 짓고(`glyphItem(c, style, 0.7)`), `/`·`^`는 위 글을
 *   항목 폭 가운데 기준선 + 0.55h·아래 글을 기준선 − 0.4h에 놓고 `/`만 분수선(기준선 + 0.42h, 항목 폭)을 긋는다. `#`은 위 글
 *   (기준선 + 0.45h)·사선·아래 글(기준선 − 0.05h)을 옆으로 잇는다.
 * - 755차: 쌓은 글의 크기는 앞에 적힌 높이 그대로다(편집기는 `\H0.7x;`를 함께 적는다). 0.7배와 자리는 그 앞 판의 값.
 * - 분해(explode.ts `mtextToTexts`, 589차)는 줄 조각(`runs`)의 글로 TEXT를 짓는다 — 쌓기는 「위/아래」 한 글(제 높이)이고 선이 없어,
 *   같은 조각에 이은 뒤 글자도 밀린다.
 * - 세는 길: 589차 시험(mtextruns589) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), EXPLODE를 등록하고 MTEXT를 미리 고른 뒤 분해.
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

describe('590차: MTEXT 쌓기 글 분해 — 위·아래 TEXT와 선(LINE)이 그림과 같음', () => {
  it('대조 — 쌓기 없는 줄(589차 그대로): 줄 TEXT 하나, 글리프 같음, 선 0', async () => {
    const h = setup(mt('S0', 'AB CD'));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    expect(segs(h)).toHaveLength(0);
    const es = await explode(h, 'S0');
    expect(texts(es).map((t) => t.text)).toEqual(['AB CD']);
    expect(lines(es)).toHaveLength(0);
    same(glyphs(h), want);
  });

  it('분수선({\\H0.7x;\\S1/2;}): 위·아래 글이 0.7배 높이로 그림 자리에, 분수선은 LINE 하나', async () => {
    const h = setup(mt('S1', '{\\H0.7x;\\S1/2;}'));
    const want = glyphs(h);
    const wantSegs = segs(h);
    expect(want.map((x) => x.ch)).toEqual(['1', '2']);
    expect(wantSegs).toHaveLength(1);
    const es = await explode(h, 'S1');
    same(glyphs(h), want);
    sameSegs(segs(h), wantSegs);
    expect(texts(es).map((t) => t.text)).toEqual(['1', '2']);
    texts(es).forEach((t) => expect(t.height).toBeCloseTo(2.5 * 0.7, 9));
    expect(lines(es)).toHaveLength(1);
  });

  it('사선(\\S1#2;): 위·사선·아래가 옆으로 — 그림과 같음, 사선은 LINE 하나', async () => {
    const h = setup(mt('S2', '\\S1#2;'));
    const want = glyphs(h);
    const wantSegs = segs(h);
    expect(want).toHaveLength(2);
    expect(wantSegs).toHaveLength(1);
    const es = await explode(h, 'S2');
    same(glyphs(h), want);
    sameSegs(segs(h), wantSegs);
    expect(lines(es)).toHaveLength(1);
  });

  it('공차 꼴(\\S+0.1^-0.1;): 선 없이 위·아래 쌓음 — 그림과 같음, LINE 0', async () => {
    const h = setup(mt('S3', '\\S+0.1^-0.1;'));
    const want = glyphs(h);
    expect(want).toHaveLength(8);
    expect(segs(h)).toHaveLength(0);
    const es = await explode(h, 'S3');
    same(glyphs(h), want);
    expect(segs(h)).toHaveLength(0);
    expect(texts(es).map((t) => t.text)).toEqual(['+0.1', '-0.1']);
    expect(lines(es)).toHaveLength(0);
  });

  it('쌓기 뒤 글자가 이어지는 줄(A\\S1/2;BC): 뒤 글자 자리도 그림과 같음', async () => {
    const h = setup(mt('S4', 'A\\S1/2;BC'));
    const want = glyphs(h);
    const wantSegs = segs(h);
    expect(want).toHaveLength(5);
    expect(wantSegs).toHaveLength(1);
    const es = await explode(h, 'S4');
    same(glyphs(h), want);
    sameSegs(segs(h), wantSegs);
    expect(texts(es).map((t) => t.text)).toEqual(['A', '1', '2', 'BC']);
  });

  it('색 쌓기({\\C1;\\S1/2;}, MTEXT 색 5): 글리프 색이 그림과 같고 분수선 LINE도 빨강', async () => {
    const h = setup(mt('S5', 'A{\\C1;\\S1/2;}', { color: { aci: 5 } }));
    const want = glyphs(h);
    expect(want).toHaveLength(3);
    const es = await explode(h, 'S5');
    same(glyphs(h), want);
    expect(lines(es).map((l) => l.color.aci)).toEqual([1]);
  });
});
