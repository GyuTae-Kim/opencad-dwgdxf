// @vitest-environment jsdom
/**
 * 753차: 돌린 UCS에서 그리기 명령이 그 축을 따르는지(표는 docs/CHANGELOG.md 753차 절).
 * 같은 글을 표준 좌표계 도면과 원점 (10, 10)에서 30도 돌린 UCS 도면에 친다. 친 좌표는 지금 UCS의 값이므로 UCS에서 잰 결과는 손으로 센 값 하나로 같아야 한다.
 * 전에는 친 점만 UCS를 따르고 직사각형의 변·폴리곤의 아래 변·수평 구성선·문자·표·블록의 기본 각도와 친 각도는 WCS의 X축에서 쟀다.
 * 근거(AutoCAD 도움말, 우리말 요약): UCS — 수평·수직과 문자의 정렬·각도, ANGDIR — 각도는 지금 UCS의 0도에서, XLINE — 수평은 X축, POLYGON — 아래 변은
 * 스냅 회전 각도, SNAPANG — 지금 UCS에 대한 각도
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerArrayCommands } from '../../src/app/arraycmd';
import { registerBlockCommands } from '../../src/app/blocks';
import { registerDashArrayCommand } from '../../src/app/dashcmds-array';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModify2Commands } from '../../src/app/modify2';
import { registerPropCommands } from '../../src/app/propcmds';
import { registerTableEditCommands } from '../../src/app/tablecmds';
import { activeEditor } from '../../src/app/textedit/editor';
import { type Ucs, WORLD, dirToUcs, toUcs, ucsBox } from '../../src/app/ucs';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import { lwVertices } from '../../src/core/lwpoly';
import type { CadDocument, Entity, InsertEntity, LwPolylineEntity, MTextEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { circle, text } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

const D = 180 / Math.PI;
const A30 = Math.PI / 6;
const TURNED: Ucs = { ox: 10, oy: 10, angle: A30 };
const n = (v: number) => +v.toFixed(6) + 0;
/** 0 이상 360 미만의 도 */
const turn = (a: number) => n((((n(a * D) % 360) + 360) % 360));

function setup(u: Ucs) {
  const h = makeApp((doc) => {
    if (u === WORLD) return;
    doc.header.set('$UCSORG', { x: u.ox, y: u.oy, z: 0 });
    doc.header.set('$UCSXDIR', { x: Math.cos(u.angle), y: Math.sin(u.angle), z: 0 });
    doc.header.set('$UCSYDIR', { x: -Math.sin(u.angle), y: Math.cos(u.angle), z: 0 });
  });
  for (const f of [registerDrawCommands, registerBlockCommands, registerDashInsertCommands, registerUtil2BlockCommands, registerModify2Commands, registerDashArrayCommand, registerArrayCommands, registerTableEditCommands, registerPropCommands]) f(h.app);
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  const s = h.st.session;
  h.doc.blocks.set('B1', { name: 'B1', handle: s.newHandle(), recordHandle: s.newHandle(), basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [{ ...entityDefaults(), type: 'LINE', handle: s.newHandle(), start: { x: 0, y: 0, z: 0 }, end: { x: 5, y: 0, z: 0 } } as Entity] });
  return h;
}
type H = ReturnType<typeof setup>;
const add = (h: H, e: Entity) => {
  e.handle = h.st.session.newHandle();
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
};
async function run(h: H, name: string, inputs: string[], arg?: string): Promise<void> {
  void h.app.run(name, arg);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}
async function type(t: string): Promise<void> {
  const box = document.querySelector('.te-box') as HTMLElement;
  const span = box.querySelector('.te-r');
  if (span) span.firstChild!.nodeValue = t;
  else box.firstElementChild!.replaceChildren(document.createTextNode(t));
  box.dispatchEvent(new InputEvent('input', { bubbles: true }));
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
  await settle();
}
const all = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities;
const lastOf = (h: H) => all(h.doc).at(-1)!;

/** UCS에서 잰 값 */
function seen(e: Entity, u: Ucs): unknown {
  const p = (q: { x: number; y: number }) => {
    const r = toUcs(u, q);
    return [n(r.x), n(r.y)];
  };
  switch (e.type) {
    case 'LWPOLYLINE':
      return lwVertices(e as LwPolylineEntity).map(p);
    case 'XLINE': {
      const d = dirToUcs(u, e.direction);
      return [...p(e.base), turn(Math.atan2(d.y, d.x))];
    }
    case 'ARC':
      return [...p(e.center), n(e.radius), turn(e.startAngle - u.angle), turn(e.endAngle - u.angle)];
    case 'TEXT':
      return [...p((e as TextEntity).insert), turn((e as TextEntity).rotation - u.angle)];
    case 'MTEXT':
      return [...p((e as MTextEntity).insert), turn((e as MTextEntity).rotation - u.angle), n((e as MTextEntity).width)];
    case 'INSERT': {
      const i = e as InsertEntity;
      return [...p(i.insert), turn(i.rotation - u.angle), n(i.scale.x), n(i.scale.y), n(i.columnSpacing), n(i.rowSpacing)];
    }
    case 'ACAD_TABLE':
      return [...p(e.insert), turn(Math.atan2(e.direction!.y, e.direction!.x) - u.angle)];
    default:
      throw new Error(e.type);
  }
}
const FRAMES: [string, Ucs][] = [['표준 좌표계', WORLD], ['돌린 UCS', TURNED]];
const H3 = Math.sqrt(3) / 2;

describe.each(FRAMES)('%s: UCS에서 잰 값은 손으로 센 값', (_, u) => {
  it.each([
    ['RECTANG', ['0,0', '40,30'], [[0, 0], [40, 0], [40, 30], [0, 30]]],
    ['RECTANG', ['0,0', 'D', '40', '30', '5,5'], [[0, 0], [40, 0], [40, 30], [0, 30]]],
    ['RECTANG', ['0,0', 'A', '1200', 'L', '40'], [[0, 0], [40, 0], [40, 30], [0, 30]]],
    // 회전 90: 길이 40이 Y축을, 폭 30이 −X축을 따른다
    ['RECTANG', ['0,0', 'R', '90', 'D', '40', '30', '-5,5'], [[0, 0], [0, 40], [-30, 40], [-30, 0]]],
    // 회전을 두 점으로: (0, 0) → (0, 7)은 90도
    ['RECTANG', ['0,0', 'R', 'P', '0,0', '0,7', '-30,40'], [[0, 0], [0, 40], [-30, 40], [-30, 0]]],
    // 반지름 10의 외접 사각형: 아래 변이 가로로 y = −10
    ['POLYGON', ['4', '0,0', 'C', '10'], [[10, -10], [10, 10], [-10, 10], [-10, -10]]],
    ['XLINE', ['H', '3,4', ''], [3, 4, 0]],
    ['XLINE', ['V', '3,4', ''], [3, 4, 90]],
    ['XLINE', ['A', '25', '3,4', ''], [3, 4, 25]],
    ['XLINE', ['A', '', '3,4', ''], [3, 4, 0]],
    // 시작 (10, 0) · 끝 (0, 10) · 시작의 접선 방향 90도 = 원점 둘레의 사분원
    ['ARC', ['10,0', 'E', '0,10', 'D', '90'], [0, 0, 10, 0, 90]],
    // 사이각을 점으로: 시작점에서 (10, 5)는 90도
    ['ARC', ['10,0', 'E', '0,10', 'A', '10,5'], [0, 0, 10, 0, 90]],
    ['TEXT', ['1,2', '3', '', '가', ''], [1, 2, 0]],
    ['TEXT', ['1,2', '3', '20', '가', ''], [1, 2, 20]],
    ['TEXT', ['1,2', '3', "N45d0'0\"E", '가', ''], [1, 2, 45]],
    ['TEXT', ['1,2', '3', '1,9', '가', ''], [1, 2, 90]],
    ['-INSERT', ['B1', '3,4', '2', '3', ''], [3, 4, 0, 2, 3, 0, 0]],
    ['-INSERT', ['B1', '3,4', '5,8', '15'], [3, 4, 15, 2, 4, 0, 0]],
    ['-INSERT', ['B1', 'R', '15', '3,4', '1', '1'], [3, 4, 15, 1, 1, 0, 0]],
    // 단위 셀 (0, 0)–(20, 30): 열 20 · 행 30
    ['MINSERT', ['B1', '3,4', '5,8', '15', '2', '3', '0,0', '20,30'], [3, 4, 15, 2, 4, 20, 30]],
    ['MINSERT', ['B1', 'R', '15', '3,4', '1', '1', '1', '1'], [3, 4, 15, 1, 1, 0, 0]],
  ] as [string, string[], unknown][])('%s %j', async (name, inputs, want) => {
    const h = setup(u);
    const before = all(h.doc).length;
    await run(h, name, inputs);
    expect(all(h.doc).length, h.out().join('\n')).toBe(before + 1);
    expect(seen(lastOf(h), u)).toEqual(want);
  });

  it('커서가 화면에 있어도(직접 거리 입력) 친 반지름·다른 축 거리는 값 그대로다', async () => {
    const h = setup(u);
    (h.app as unknown as { cursorWorld: { x: number; y: number } }).cursorWorld = { x: 37, y: 91 };
    await run(h, 'POLYGON', ['4', '0,0', 'C', '10']);
    expect(seen(lastOf(h), u)).toEqual([[10, -10], [10, 10], [-10, 10], [-10, -10]]);
    // 장축 끝 (−40, 0)–(40, 0), 다른 축 10 → 비율 1/4
    await run(h, 'ELLIPSE', ['-40,0', '40,0', '10']);
    const e = lastOf(h) as { type: string; ratio: number };
    expect([e.type, n(e.ratio)]).toEqual(['ELLIPSE', 0.25]);
  });
  it('POLYGON 내접 육각형: 아래 두 꼭짓점의 높이가 같다', async () => {
    const h = setup(u);
    await run(h, 'POLYGON', ['6', '0,0', 'I', '10']);
    const v = seen(lastOf(h), u) as number[][];
    expect(v.filter((p) => p[1] === n(-10 * H3)).map((p) => p[0]).sort()).toEqual([-5, 5]);
  });
  it('POLYGON: 스냅 회전 각도 20도면 아래 변도 20도', async () => {
    const h = setup(u);
    h.doc.vports.find((v) => v.name.toUpperCase() === '*ACTIVE')!.snapAngle = 20 / D;
    await run(h, 'POLYGON', ['4', '0,0', 'C', '10']);
    const v = seen(lastOf(h), u) as number[][];
    const dirs = v.map((p, i) => turn(Math.atan2(v[(i + 1) % 4]![1]! - p[1]!, v[(i + 1) % 4]![0]! - p[0]!))).map((d) => Math.round(d));
    expect(dirs.sort((a, b) => a - b)).toEqual([20, 110, 200, 290]);
  });
  it('MTEXT: 두 구석의 상자와 문자가 UCS의 가로를 따르고, 회전 옵션도 거기서 잰다', async () => {
    const h = setup(u);
    await run(h, 'MTEXT', ['0,0', '40,-10']);
    await type('가');
    expect(seen(lastOf(h), u)).toEqual([0, 0, 0, 40]);
    // 회전 90: 상자의 폭은 Y 쪽 40
    await run(h, 'MTEXT', ['0,0', 'R', '90', '10,40']);
    await type('나');
    expect(seen(lastOf(h), u)).toEqual([0, 0, 90, 40]);
  });
  it('INSERT(이름을 준 꼴)도 UCS의 가로', async () => {
    const h = setup(u);
    await run(h, 'INSERT', ['3,4'], 'B1');
    expect(seen(lastOf(h), u)).toEqual([3, 4, 0, 1, 1, 0, 0]);
  });
  it('-ARRAY 직사각형: 행·열이 UCS의 축, 단위 셀도 UCS로', async () => {
    for (const cell of [['30', '20'], ['0,0', '20,30']]) {
      const h = setup(u);
      const id = add(h, circle(10, 10, 1));
      h.st.selection.add(id);
      await run(h, '-ARRAY', ['R', '2', '2', ...cell]);
      const o = toUcs(u, { x: 10, y: 10 });
      const got = all(h.doc).map((e) => toUcs(u, (e as { center: { x: number; y: number } }).center)).map((c) => [n(c.x - o.x), n(c.y - o.y)]);
      expect(got.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!), h.out().join('\n')).toEqual([[0, 0], [0, 30], [20, 0], [20, 30]]);
    }
  });
  it('ARRAYRECT: 열은 UCS의 X축, 행은 Y축으로 — 간격 20·30, 단위 셀 (0, 0)–(20, 30)도', async () => {
    for (const gap of [['20', '30'], ['U', '0,0', '20,30']]) {
      const h = setup(u);
      h.st.selection.add(add(h, circle(10, 10, 1)));
      await run(h, 'ARRAYRECT', ['AS', 'N', 'COU', '2', '2', 'S', ...gap, '']);
      const o = toUcs(u, { x: 10, y: 10 });
      const got = all(h.doc).map((e) => toUcs(u, (e as { center: { x: number; y: number } }).center)).map((c) => [n(c.x - o.x), n(c.y - o.y)]);
      expect(got.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!), h.out().join('\n')).toEqual([[0, 0], [0, 30], [20, 0], [20, 30]]);
    }
  });
  it('REVCLOUD 직사각형의 상자가 UCS의 축에 나란하다', async () => {
    const h = setup(u);
    await run(h, 'REVCLOUD', ['R', '0,0', '40,30']);
    const v = seen(lastOf(h), u) as number[][];
    for (const [i, lo, hi] of [[0, 0, 40], [1, 0, 30]] as const) expect([Math.min(...v.map((p) => p[i]!)), Math.max(...v.map((p) => p[i]!))]).toEqual([lo, hi]);
    expect(v.every(([x, y]) => x === 0 || x === 40 || y === 0 || y === 30)).toBe(true);
  });
  it('TABLE: 가로가 UCS의 X축, 창 (0, 0)–(100, 50)은 왼쪽 위 구석에서', async () => {
    const h = setup(u);
    for (const [mode, points, want] of [['point', ['3,4'], [3, 4, 0]], ['window', ['0,0', '100,50'], [0, 50, 0]]] as const) {
      const done = h.app.run('TABLE');
      const field = <T extends HTMLElement>(aria: string) => document.querySelector(`.dialog [aria-label="${aria}"]`) as T;
      await vi.waitFor(() => expect(field('삽입 동작')).not.toBeNull());
      field<HTMLInputElement>('열').value = '2';
      field<HTMLSelectElement>('삽입 동작').value = mode;
      (document.querySelector('.dialog footer .btn.primary') as HTMLButtonElement).click();
      await settle();
      for (const t of points) {
        h.app.submitInput(t);
        await settle();
      }
      document.querySelector('.te-box')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await done;
      expect(seen(lastOf(h), u)).toEqual(want);
    }
  });
  it('CHANGE의 새 회전 각도: 보인 값과 친 값 모두 UCS에서', async () => {
    const h = setup(u);
    const id = add(h, text(0, 0, 'A', 3, u.angle + 20 / D));
    h.st.selection.add(id);
    await run(h, 'CHANGE', ['1,2', '', '45', '']);
    expect(seen(h.doc.entityIndex.get(id)!, u)).toEqual([1, 2, 45]);
  });
});

it('ucsBox: 두 점을 마주 보는 구석으로 하는 네모', () => {
  expect(ucsBox(WORLD, { x: 1, y: 2 }, { x: 5, y: 9 })).toEqual([1, 2, 5, 2, 5, 9, 1, 9]);
  // 45도: (0, 0)–(0, 2)를 대각선으로 하는 정사각형
  expect(ucsBox({ ox: 7, oy: 8, angle: Math.PI / 4 }, { x: 0, y: 0 }, { x: 0, y: 2 }).map(n)).toEqual([0, 0, 1, 1, 0, 2, -1, 1]);
});
