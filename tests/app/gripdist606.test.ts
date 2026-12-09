/**
 * 606차: 다기능 그립 이동·대칭 모드의 숫자(직접 거리 입력)가 같은 명령(MOVE·MIRROR·COPY)의 숫자와 같은 그림을 내는지 — 진짜 App,
 * 꼴마다 따로(그립 앱과 명령 앱을 같은 객체·같은 커서 자리로 따로 세워 견줌).
 * - 근거: AutoCAD 도움말 "Direct Distance Entry" — 점을 묻는 어느 물음에서나 수를 치면 마지막 점에서 커서 쪽으로 그 거리의 점.
 *   "Just Grip It!" — 그립 편집의 점은 누르기·좌표 입력·객체 스냅으로 준다(이동 모드에서 좌표를 쳐 복사하는 예).
 * - 605차 ROADMAP 다음 후보 ①은 「GRIPEDIT이 이동·대칭 숫자를 버린다」는 코드 셈이었다. 이동·대칭 물음은 수를 먼저 받지 않아(preferNumber 거짓)
 *   앱이 숫자 글을 기준점(핫 그립)에서 커서 쪽 직접 거리 점으로 바꿔 점 갈래로 넘긴다 — 고치기 전 코드로 돌려 명령과 같음을 봤다(가드).
 * - 같은 꼴의 둘레(기준점 바꾸기 B·복사 C·명령 취소 U)도 같은 명령과 견준다.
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

const r6 = (n: number) => Math.round(n * 1e6) / 1e6 + 0;

type Pt = { x: number; y: number };

/** 진짜 App 하나: 선·원·원호를 놓고(핫 그립은 선 시작 (0,0)) 커서를 `cursor`에 둔다(직접 거리의 방향) */
function setup(cursor: Pt) {
  const h = makeApp();
  registerModifyCommands(h.app);
  registerCommands(h.app);
  const pk = new FakePicker(h.doc);
  (h.app as unknown as { picker: () => unknown }).picker = () => pk;
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  (h.app as unknown as { cursorWorld: Pt }).cursorWorld = cursor;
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

/** 그립 편집 그림과 명령 그림을 같은 커서 자리로 따로 세운 두 앱에서 견줌 */
async function both(cursor: Pt, gripInput: string[], name: string, cmdInput: string[]) {
  const g = setup(cursor);
  await g.grip(...gripInput);
  const c = setup(cursor);
  await c.command(name, ...cmdInput);
  return { g, c };
}

describe('그립 이동·대칭 모드의 숫자 = 직접 거리(같은 명령과 같은 그림)', () => {
  it('이동 모드(MO) 숫자 10 — 커서 북쪽 = MOVE 둘째 점 10', async () => {
    const { g, c } = await both({ x: 0, y: 5 }, ['MO', '10'], 'MOVE', ['0,0', '10']);
    expect(c.lineEnd()).toEqual([10, 10]);
    expect(g.lineEnd()).toEqual(c.lineEnd());
    expect(g.shape()).toEqual(c.shape());
  });

  it('대칭 모드(MI) 숫자 7 — 커서 45° = MIRROR 둘째 점 7(원본 지움)', async () => {
    const { g, c } = await both({ x: 5, y: 5 }, ['MI', '7'], 'MIRROR', ['0,0', '7', 'Y']);
    expect(c.lineEnd()).toEqual([0, 10]);
    expect(g.lineEnd()).toEqual(c.lineEnd());
    expect(g.shape()).toEqual(c.shape());
  });

  it('대조: 이동 모드 좌표 3,4 = MOVE(커서와 상관없음)', async () => {
    const { g, c } = await both({ x: 0, y: 5 }, ['MO', '3,4'], 'MOVE', ['0,0', '3,4']);
    expect(c.lineEnd()).toEqual([13, 4]);
    expect(g.shape()).toEqual(c.shape());
  });
});

describe('같은 꼴의 둘레: 기준점(B)·복사(C)·명령 취소(U)', () => {
  it('기준점 바꾸기(B) 5,5 뒤 이동 숫자 10 = 그 기준점의 MOVE 둘째 점 10', async () => {
    const { g, c } = await both({ x: 5, y: 10 }, ['MO', 'B', '5,5', '10'], 'MOVE', ['5,5', '10']);
    expect(c.lineEnd()).toEqual([10, 10]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('복사(C) 뒤 이동 숫자 10 = COPY 둘째 점 10', async () => {
    const { g, c } = await both({ x: 0, y: 5 }, ['MO', 'C', '10', 'X'], 'COPY', ['0,0', '10', 'E']);
    expect(c.shape().length).toBe(6);
    expect(g.shape()).toEqual(c.shape());
  });

  it('복사 둘 뒤 명령 취소(U) = COPY 둘 뒤 U(마지막 복사만 되돌림)', async () => {
    const { g, c } = await both({ x: 0, y: 5 }, ['MO', 'C', '3,0', '6,0', 'U', 'X'], 'COPY', ['0,0', '3,0', '6,0', 'U', 'E']);
    expect(c.shape().length).toBe(6);
    expect(g.shape()).toEqual(c.shape());
  });
});
