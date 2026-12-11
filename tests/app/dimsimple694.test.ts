// @vitest-environment jsdom
/**
 * 694차 ⑫(685차 결정 거리 ⑫ = 678차 다음 후보 ⓑ): 블록 없는 치수의 간단 그리기(`render/build.ts` `simpleDimension` — 치수 생성기가
 * 빈 결과이거나 예외일 때만)는 화살을 부모 객체 없이 `arrowAt`으로 불러 DIMBLK 블록 화살 대신 기본 화살을 그리고(DIMSAH·DIMBLK1·2도
 * 안 봄), 숫자는 `toFixed(DIMDEC)`라 DIMLUNIT·DIMPOST 등을 보지 않았다. 생성기 그림(정상 그리기)은 같은 치수 변수로 블록 화살·단위 꼴.
 * 결정(12-11 — 원칙: 간단 그리기도 정상 그리기와 같은 치수 변수 한 곳 — 676~678차): AutoCAD 근거 문장은 없음(앱의 물러선 그림 길).
 * 셈: 진짜 App 문서(dimdraw678 틀 — 생성기 모의로 간단 그리기를 부름; AutoCAD 명령은 생성기가 못 그리는 치수를 만들지 않아 진짜 길은
 * 생성기 실패뿐)에서 회전 치수를 간단 그리기로 그린 글 ↔ 같은 치수를 생성기로 그린 글, 화살 블록 재지정의 선·삼각형 수 ↔ 블록 화살 기대.
 * 고치기 전: 5자리 가운데 4 틀림 — DIMLUNIT 4 「10.1235」 ↔ 생성기 「10{\H1x;\S1/8;}"」, DIMPOST 「10.1235」 ↔ 「10.1235 mm」, DIMBLK ARW·
 *   DIMSAH + DIMBLK1 ARW가 기본 화살(선 3·삼각형 2). 고친 것: 숫자는 `storedDimensionText`, 화살 이름은 새 도우미 `dimArrowNames`(생성기
 *   `dimVars`도 씀), 화살은 부모 객체째(지시선 꼴).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CadDocument, type DimensionEntity, type Entity, MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { createLinearDimension } from '../../src/edit/dim';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 켜면 치수 생성기가 빈 결과를 돌려준다(간단 그리기 길을 부르려고 — dimsimple535·dimdraw678 틀) */
const g = vi.hoisted(() => ({ empty: false }));
vi.mock('../../src/edit/dim/generate', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../src/edit/dim/generate')>();
  return {
    ...mod,
    generateDimensionGeometry: (...a: Parameters<typeof mod.generateDimensionGeometry>) => {
      const r = mod.generateDimensionGeometry(...a);
      return g.empty ? { ...r, entities: [], arrowBlocks: [] } : r;
    },
  };
});

const cleanups: (() => void)[] = [];
afterEach(async () => {
  g.empty = false;
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** 화살 블록 ARW(선 하나) — 재지정 342·343이 이름으로 가리킴 */
function app(): RealApp {
  const h = makeApp((doc) => {
    const line = { type: 'LINE', ...entityDefaults(), handle: 'FFE3', start: { x: 0, y: 0, z: 0 }, end: { x: -1, y: 0.5, z: 0 } } as Entity;
    doc.blocks.set('ARW', { name: 'ARW', handle: 'FFE1', recordHandle: 'FFE2', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [line] });
  });
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  return h;
}

let seq = 0x40000;
/** 블록 없는 회전 치수(길이 10.123456) */
function dim(doc: CadDocument, overrides?: Record<number, string | number>): DimensionEntity {
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10.123456, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style: 'STANDARD' });
  d.block = '';
  d.handle = (seq++).toString(16).toUpperCase();
  if (overrides) d.overrides = overrides;
  return d;
}

type Drawn = { texts: string[]; segs: number; tris: number };
/** 모형 공간에 e 하나만 두고 그림(simple이면 생성기 빈 결과 → 간단 그리기) — 글 엔진을 감싸 그린 글을 받음 */
function draw(doc: CadDocument, e: Entity, simple: boolean): Drawn {
  const ms = doc.blocks.get(MS)!;
  const keep = ms.entities.splice(0);
  ms.entities.push(e);
  doc.entityIndex.set(e.handle, e);
  const te = new TextEngine(null);
  const texts: string[] = [];
  const orig = te.layoutMText.bind(te);
  te.layoutMText = ((o: Parameters<TextEngine['layoutMText']>[0]) => {
    texts.push(o.text);
    return orig(o);
  }) as TextEngine['layoutMText'];
  g.empty = simple;
  try {
    const L = buildSpace(doc, MS, { text: te }).list;
    return { texts, segs: L.chunks.reduce((a, c) => a + c.segCount, 0), tris: L.chunks.reduce((a, c) => a + c.triCount, 0) };
  } finally {
    g.empty = false;
    ms.entities.splice(0, ms.entities.length, ...keep);
    doc.entityIndex.delete(e.handle);
  }
}
const shape = (d: Drawn): string => `선 ${d.segs}·삼각형 ${d.tris}`;

describe('694차 ⑫: 간단 그리기도 정상 그리기와 같은 치수 변수 한 곳 — 숫자 꼴·블록 화살', () => {
  it('숫자: DIMLUNIT 4(건축)·DIMPOST 「<> mm」 재지정의 간단 그리기 글 = 생성기 그림 글, 대조 재지정 없음', () => {
    const h = app();
    const bad: string[] = [];
    const rows: string[] = [];
    for (const [name, ov] of [
      ['DIMLUNIT 4·DIMFRAC 0', { 277: 4, 276: 0 }],
      ['DIMPOST <> mm', { 3: '<> mm' }],
      ['대조 — 재지정 없음', undefined],
    ] as const) {
      const d = dim(h.doc, ov as Record<number, string | number> | undefined);
      const simple = draw(h.doc, d, true).texts;
      // 생성기 MTEXT 앞 맞춤 코드(\A1; — 글 줄 맞춤, 숫자 꼴 아님)는 빼고 견줌
      const normal = draw(h.doc, d, false).texts.map((t) => t.replace(/^\\A\d;/, ''));
      rows.push(`${name}: 간단 그리기 글 ${JSON.stringify(simple)} · 생성기 글 ${JSON.stringify(normal)}`);
      if (simple.length !== 1 || normal.length !== 1 || simple[0] !== normal[0]) bad.push(`${name}: 간단 그리기 글 ${JSON.stringify(simple)} ≠ 생성기 글 ${JSON.stringify(normal)}`);
    }
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });

  it('화살: DIMBLK 블록 ARW(선 하나)면 두 끝 모두 블록, DIMSAH + DIMBLK1 ARW면 첫 끝만 블록 — 대조 기본 화살·이미 그리는 _OBLIQUE', () => {
    const h = app();
    const plain = draw(h.doc, dim(h.doc), true);
    const blk = draw(h.doc, dim(h.doc, { 342: 'ARW' }), true);
    const sah = draw(h.doc, dim(h.doc, { 173: 1, 343: 'ARW', 344: '' }), true);
    const tick = draw(h.doc, dim(h.doc, { 342: '_OBLIQUE' }), true);
    const rows = [`기본 화살 ${shape(plain)} · DIMBLK ARW ${shape(blk)} · DIMSAH+DIMBLK1 ARW ${shape(sah)} · _OBLIQUE ${shape(tick)}`];
    // 시험 전제: 기본 화살은 채운 삼각형 하나씩(두 끝 2), 이미 그리는 이름 화살(_OBLIQUE)은 기본과 다름
    expect(plain.tris, rows.join('\n')).toBe(2);
    expect(shape(tick), rows.join('\n')).not.toBe(shape(plain));
    const bad: string[] = [];
    // ARW 블록(선 하나)이 기본 화살(삼각형 하나)을 갈음: 끝마다 선 +1·삼각형 −1
    const want = (n: number) => `선 ${plain.segs + n}·삼각형 ${plain.tris - n}`;
    if (shape(blk) !== want(2)) bad.push(`DIMBLK ARW: ${shape(blk)} ≠ ${want(2)}`);
    if (shape(sah) !== want(1)) bad.push(`DIMSAH + DIMBLK1 ARW: ${shape(sah)} ≠ ${want(1)}`);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
