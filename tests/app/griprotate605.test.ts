/**
 * 605차: 다기능 그립의 이동·회전·축척·대칭 모드(GRIPEDIT)가 함께 고른 객체(선·원·원호)를 같은 명령
 * (MOVE·ROTATE·SCALE·MIRROR)과 같은 그림으로 옮기는지 — 진짜 App, 꼴마다 따로(그립 앱과 명령 앱을 같은 단위·같은 객체로 따로 세워 견줌).
 * - 회전 모드의 숫자 각도는 ROTATE처럼 도면 단위로 읽는다: 회전 각도는 ANGDIR 1이면 시계 방향(도움말 "About Rotating Objects"),
 *   참조 각도·새 각도는 지금 UCS X축 + ANGBASE에서 ANGDIR 쪽으로 잰 절대 각도(도움말 "Direction Control"). 고치기 전에는 도를 그대로
 *   세계 X축에서 시계 반대 방향으로 읽어, 같은 글을 쳐도 ROTATE와 반대쪽·다른 각도로 돌았다.
 * - 이동·축척(참조 포함)·대칭·기준점 바꾸기(B)·복사(C)와 점으로 준 회전은 고치기 전에도 같았다(대조 — 객체 종류마다 같은 transformAll).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Entity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { registerCommands } from '../../src/app/commands';
import { browserGlobals } from '../polish/fakes';
import { makeApp, settle } from '../polish/real-app';
import type { DirectCommandLine } from '../direct/fakes';
import { FakePicker } from '../direct/fakes';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

const D = Math.PI / 180;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6 + 0;

type Units = { angbase?: number; angdir?: number };

/** 진짜 App 하나: 도면 단위를 머리말에 두고 선·원·원호를 놓는다(핫 그립은 선 시작 (0,0)) */
function setup(units: Units) {
  const h = makeApp((d) => {
    if (units.angbase !== undefined) d.header.set('$ANGBASE', units.angbase);
    if (units.angdir !== undefined) d.header.set('$ANGDIR', units.angdir);
  });
  registerModifyCommands(h.app);
  registerCommands(h.app);
  const pk = new FakePicker(h.doc);
  (h.app as unknown as { picker: () => unknown }).picker = () => pk;
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const cl = h.cmd as unknown as DirectCommandLine;
  const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  const made = [
    { ...entityDefaults(), owner, type: 'LINE', handle: h.st.session.newHandle(), start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } },
    { ...entityDefaults(), owner, type: 'CIRCLE', handle: h.st.session.newHandle(), center: { x: 5, y: 5, z: 0 }, radius: 2 },
    { ...entityDefaults(), owner, type: 'ARC', handle: h.st.session.newHandle(), center: { x: 0, y: 5, z: 0 }, radius: 3, startAngle: 0, endAngle: Math.PI / 2 },
  ] as Entity[];
  h.st.session.commit({ label: 'T', ops: made.map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
  const type = async (ts: string[]) => {
    for (const t of ts) {
      cl.type(t);
      await settle();
    }
  };
  const pick = () => {
    for (const e of made) h.st.selection.add(e.handle);
  };
  /** 다기능 그립: 셋을 고르고 선 시작 그립을 핫 그립으로 GRIPEDIT */
  const grip = async (...ts: string[]) => {
    pick();
    const at = { x: 0, y: 0 };
    (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: made[0]!.handle, id: 'start', point: at }] };
    void h.app.run('GRIPEDIT');
    await settle();
    await type(ts);
  };
  /** 같은 셋을 미리 고르고 명령 */
  const command = async (name: string, ...ts: string[]) => {
    pick();
    void h.app.run(name);
    await settle();
    await type(ts);
  };
  /** 모형 공간 그림(차례 그대로 — 핸들·소유는 빼고 수는 소수 6자리) */
  const shape = () =>
    h.doc.blocks
      .get(MODEL_SPACE)!
      .entities.map((e) => JSON.parse(JSON.stringify(e, (k, v) => (k === 'handle' || k === 'owner' ? undefined : typeof v === 'number' ? r6(v) : v))) as unknown);
  const lineEnd = () => {
    const e = h.doc.entityIndex.get(made[0]!.handle) as LineEntity;
    return [r6(e.end.x), r6(e.end.y)];
  };
  return { ...h, grip, command, shape, lineEnd };
}

/** 그립 편집 그림과 명령 그림을 따로 세운 두 앱에서 견줌 */
async function both(units: Units, gripInput: string[], name: string, cmdInput: string[]) {
  const g = setup(units);
  await g.grip(...gripInput);
  const c = setup(units);
  await c.command(name, ...cmdInput);
  return { g, c };
}

describe('그립 회전 모드의 숫자 각도 = ROTATE(도면 단위)', () => {
  it('회전 각도 숫자: ANGDIR 1이면 ROTATE처럼 시계 방향으로 돈다', async () => {
    const { g, c } = await both({ angdir: 1 }, ['RO', '30'], 'ROTATE', ['0,0', '30']);
    expect(c.lineEnd()).toEqual([r6(10 * Math.cos(30 * D)), r6(-10 * Math.sin(30 * D))]);
    expect(g.lineEnd()).toEqual(c.lineEnd());
    expect(g.shape()).toEqual(c.shape());
  });

  it('대조: 회전 각도 숫자는 ANGBASE와 상관없다(시계 반대 방향 도면)', async () => {
    const { g, c } = await both({ angbase: 90 * D }, ['RO', '30'], 'ROTATE', ['0,0', '30']);
    expect(c.lineEnd()).toEqual([r6(10 * Math.cos(30 * D)), r6(10 * Math.sin(30 * D))]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('참조 각도 숫자: ANGBASE 90이면 0 방향(북쪽)에서 잰 절대 각도 — 새 각도를 점으로', async () => {
    const { g, c } = await both({ angbase: 90 * D }, ['RO', 'R', '0', '-10,0'], 'ROTATE', ['0,0', 'R', '0', '-10,0']);
    // 참조 = 북쪽, 새 각도 = 서쪽 → 시계 반대 방향 90
    expect(c.lineEnd()).toEqual([0, 10]);
    expect(g.lineEnd()).toEqual(c.lineEnd());
    expect(g.shape()).toEqual(c.shape());
  });

  it('참조 뒤 새 각도 숫자: ANGDIR 1이면 0 방향에서 시계 쪽 절대 각도 — 참조를 두 점으로', async () => {
    const { g, c } = await both({ angdir: 1 }, ['RO', 'R', '0,0', '10,0', '90'], 'ROTATE', ['0,0', 'R', '0,0', '10,0', '90']);
    expect(c.lineEnd()).toEqual([0, -10]);
    expect(g.lineEnd()).toEqual(c.lineEnd());
    expect(g.shape()).toEqual(c.shape());
  });

  it('대조: 참조도 새 각도도 점이면 도면 단위와 상관없이 같다', async () => {
    const { g, c } = await both({ angbase: 90 * D, angdir: 1 }, ['RO', 'R', '0,0', '10,0', '0,10'], 'ROTATE', ['0,0', 'R', '0,0', '10,0', '0,10']);
    expect(c.lineEnd()).toEqual([0, 10]);
    expect(g.shape()).toEqual(c.shape());
  });
});

describe('대조: 이동·축척·대칭·기준점·복사 모드 = 같은 명령(고치기 전에도 같음)', () => {
  it('이동 모드(MO) = MOVE', async () => {
    const { g, c } = await both({}, ['MO', '3,4'], 'MOVE', ['0,0', '3,4']);
    expect(c.lineEnd()).toEqual([13, 4]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('축척 모드 참조(R) 길이 5 → 10 = SCALE 참조', async () => {
    const { g, c } = await both({}, ['SC', 'R', '5', '10'], 'SCALE', ['0,0', 'R', '5', '10']);
    expect(c.lineEnd()).toEqual([20, 0]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('대칭 모드 둘째 점 = MIRROR(원본 지움)', async () => {
    const { g, c } = await both({}, ['MI', '10,10'], 'MIRROR', ['0,0', '10,10', 'Y']);
    expect(c.lineEnd()).toEqual([0, 10]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('기준점 바꾸기(B) 뒤 회전(점) = 그 기준점의 ROTATE', async () => {
    const { g, c } = await both({ angdir: 1 }, ['RO', 'B', '5,5', '5,10'], 'ROTATE', ['5,5', '5,10']);
    expect(c.lineEnd()).toEqual([10, 10]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('복사(C) 뒤 회전(점) = ROTATE 복사', async () => {
    const { g, c } = await both({}, ['RO', 'C', '0,10', 'X'], 'ROTATE', ['0,0', 'C', '0,10']);
    expect(c.shape().length).toBe(6);
    expect(g.shape()).toEqual(c.shape());
  });
});
