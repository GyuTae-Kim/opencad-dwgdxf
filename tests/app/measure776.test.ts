// @vitest-environment jsdom
/**
 * 776차: ① 도면층을 끈 블록 참조는 안쪽에 보이는 것이 있으면 배치의 뷰포트 너머로도 모형에서처럼 골라지고 스냅된다. ② 손가락으로 면적의 점을 찍는
 * 동안에도(커서가 없어도) 지금까지 두른 모양이 보인다. 앱은 화면 · 엔진만 가짜(tests/polish/fakes)이고 장면과 고르기는 진짜다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { layoutXfs, throughViewport, viewportPick, viewportSnaps } from '../../src/app/vpsnap';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

type Pt = { x: number; y: number };
const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, gl: { getParameter: () => 4096 } } as never;
let serial = 0xa000;
const V = (x: number, y: number) => ({ x, y, z: 0 });
const base = (type: string, layer: string) => ({ ...entityDefaults(), type, layer, handle: (serial++).toString(16).toUpperCase() });
const put = (d: CadDocument, space: string, ...ents: object[]) => {
  for (const e of ents as Entity[]) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};
function setup(prep: (d: CadDocument) => void): RealApp {
  const h = makeApp(prep);
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  h.view.pixelSize = () => 0.02;
  registerCommands(h.app);
  Object.assign(h.app, { osnapOn: false, polarOn: false, otrackOn: false, dynOn: false });
  h.app.edits.syncLayers(h.st);
  for (const sp of [MODEL_SPACE, PAPER_SPACE]) {
    const s = buildSpace(h.doc, sp, { text });
    h.st.addScene(renderer, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 } as never, sp);
  }
  return h;
}
afterEach(() => document.body.replaceChildren());

describe('뷰포트 너머의 블록 참조', () => {
  /** 참조의 도면층 × 안쪽 원의 도면층: 보여야 하는지는 도움말의 도면층 규칙대로 손으로 적는다 */
  const STATE = { ON: [false, false], OFF: [true, false], ICE: [false, true], VP: [false, false] } as const;
  const HOLD = ['ON', 'OFF', 'ICE', 'VP'] as const;
  const INNER = ['0', 'ON', 'OFF', 'ICE', 'VP'] as const;
  /** 끈 참조는 안쪽의 도면층 0만 숨기고, 동결한 참조는 모두 숨긴다. VP는 이 뷰포트에서만 동결했다 */
  const seen = (hold: string, inner: string): boolean => hold !== 'ICE' && hold !== 'VP' && (inner === '0' ? hold === 'ON' : inner === 'ON');

  it.each(['블록', '겹친 블록'])('%s: 참조와 안쪽의 도면층 상태마다 고르기 · 강조 · 스냅이 보이는 것과 같다', (kind) => {
    const spots: { hold: string; inner: string; at: number }[] = HOLD.flatMap((hold) => INNER.map((inner) => ({ hold, inner, at: 0 })));
    spots.forEach((s, i) => (s.at = i * 40));
    const h = setup((d) => {
      Object.entries(STATE).forEach(([name, [off, frozen]], i) => d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `AB${i}`, off, frozen }));
      for (const inner of INNER) {
        d.blocks.set(tableKey(`B${inner}`), { name: `B${inner}`, handle: `BB${inner}`, recordHandle: `BR${inner}`, basePoint: V(0, 0), flags: 0, entities: [{ ...base('CIRCLE', inner), center: V(0, 0), radius: 10 } as unknown as Entity] });
        // 안쪽 참조의 도면층은 보이는 것
        d.blocks.set(tableKey(`N${inner}`), { name: `N${inner}`, handle: `NB${inner}`, recordHandle: `NR${inner}`, basePoint: V(0, 0), flags: 0, entities: [insert(`B${inner}`, 0, inner === '0' ? '0' : 'ON')] });
      }
      put(d, MODEL_SPACE, ...spots.map(({ hold, inner, at }) => insert(`${kind === '블록' ? 'B' : 'N'}${inner}`, at, hold)));
      const view = (id: number, frozenLayers: string[]) => ({ ...newViewport([0, 0, 400, 100], { handle: `F${id}`, id, scale: 0.5, bounds: { minX: 0, minY: 0, maxX: 760, maxY: 0 } }), frozenLayers }) as ViewportEntity;
      put(d, PAPER_SPACE, view(1, []), view(2, ['VP']));
    });
    const vxs = layoutXfs(h.doc, h.st.layoutFor(PAPER_SPACE));
    const model = h.app.pickerFor(h.st, MODEL_SPACE)!;
    const bad: string[] = [];
    let some = 0;
    for (const { hold, inner, at } of spots) {
      // 원의 오른쪽 끝을 종이에서 겨눈다
      const p = { x: 200 + (at + 10 - 380) * 0.5, y: 50 };
      const got = viewportPick(vxs, model, h.st.layers, p, 0.5);
      const lit = !!got && throughViewport(vxs[0]!, model, h.st.layers).geometry(got.handle)!.segs.length > 0;
      const snap = viewportSnaps(h.doc, vxs, model, h.st.layers, p, 0.5, new Set(['qua'] as const), null, new Map()).length > 0;
      const want = seen(hold, inner);
      if (want) some++;
      if (!!got !== want || lit !== want || snap !== want) bad.push(`참조 ${hold} 안쪽 ${inner}: 고르기 ${!!got} 강조 ${lit} 스냅 ${snap} ≠ ${want}`);
    }
    expect(bad).toEqual([]);
    expect(some).toBe(3);
  });
  const insert = (block: string, x: number, layer: string) => ({ ...base('INSERT', layer), block, insert: V(x, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] }) as unknown as Entity;
});

describe('손가락으로 찍는 점', () => {
  const tap = async (h: RealApp, p: Pt) => {
    h.view.events.click!(p, p, { pointerType: 'touch', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent);
    await settle();
  };
  type Rub = { pts: number[]; closed?: boolean; fill?: boolean }[];

  it('면적은 찍을 때마다 두른 모양이 채워 보이고, 명령 취소(U)로 뺀 점은 모양에서도 빠진다', async () => {
    const h = setup(() => {});
    void h.app.run('AREA');
    await settle();
    const seen: [number[], boolean][] = [];
    const look = () => {
      const [r] = h.view.overlay.rubber as Rub;
      // 닫힌 모양은 첫 점으로 돌아온다
      expect(r?.pts.slice(-2)).toEqual([0, 0]);
      seen.push([r!.pts.slice(0, -2), !!r!.closed && !!r!.fill]);
    };
    for (const p of [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }]) {
      await tap(h, p);
      look();
    }
    h.app.submitInput('U');
    await settle();
    look();
    expect(seen).toEqual([[[0, 0], true], [[0, 0, 40, 0], true], [[0, 0, 40, 0, 40, 30], true], [[0, 0, 40, 0], true]]);
    h.app.cancel();
    await settle();
    expect(h.view.overlay.rubber).toEqual([]);
  });

  it('거리의 다중 점도 찍은 길이 보이고, 호로 찍은 구간은 굽어 보인다', async () => {
    const h = setup(() => {});
    void h.app.run('DIST');
    await settle();
    await tap(h, { x: 0, y: 0 });
    h.app.submitInput('M');
    await settle();
    await tap(h, { x: 40, y: 0 });
    h.app.submitInput('A');
    await settle();
    await tap(h, { x: 40, y: 30 });
    const [r] = h.view.overlay.rubber as Rub;
    // 앞 선에 접하는 반원(지름 30)의 가장 먼 점은 x = 55
    expect([r!.closed ?? false, Math.round(Math.max(...r!.pts.filter((_, k) => k % 2 === 0))), r!.pts.slice(-2).map(Math.round)]).toEqual([false, 55, [40, 30]]);
    h.app.cancel();
    await settle();
  });
});
