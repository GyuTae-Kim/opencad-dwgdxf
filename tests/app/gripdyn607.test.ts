/**
 * 607차: 다기능 그립 모드 물음을 동적 입력(DYN 켬)으로 칠 때 좌표 글·숫자·잠근 칸이 같은 명령(MOVE·ROTATE·SCALE·MIRROR)과
 * 같은 그림을 내는지, 그리고 그립 축척 모드의 0·음수·기준점 위 점이 SCALE처럼 알림을 내는지 — 진짜 App, 꼴마다 따로
 * (그립 앱과 명령 앱을 같은 객체·같은 커서 자리로 따로 세워 견줌).
 * - 606차 가드(gripdist606)는 DYN 끔으로만 봤다. DYN을 켜면 기준점이 있는 물음의 좌표 글은 상대(`3,4` = `@3,4`)이고,
 *   그립 물음의 기준점은 핫 그립, 명령의 둘째 물음의 기준점은 명령의 기준점이다 — 핫 그립을 (2,1)에 두어 상대·절대가 갈리게 한다.
 * - 회전·축척 물음은 수를 먼저 받아(preferNumber) DYN 칸이 없다 — 그립·명령 모두 같다(잠근 칸은 이동으로 견줌).
 * - 신축 모드의 같은 명령(STRETCH)은 걸침 창 구석 글도 DYN 상대라 틀이 커서, 같은 그립의 DYN 끔 절대 좌표와 견준다.
 * - 축척 알림: SCALE은 0·음수·기준점 위 점에 「0보다 큰 값을 입력하십시오.」를 내고 다시 묻는다(askPositive). 그립 축척 모드는
 *   606차까지 말없이 다시 물었다(그림은 같음 — 알림만 갈림).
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
/** 친 글 하나 또는 DYN 지금 칸에 값을 넣고 Tab(그 칸을 잠금) */
type In = string | { tab: string };

const ev = { pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent;
const TAB = { key: 'Tab', shiftKey: false, ctrlKey: false, metaKey: false } as KeyboardEvent;
const POSITIVE = '0보다 큰 값을 입력하십시오.';

/** 진짜 App 하나: 선·원·원호를 놓고(핫 그립은 선 시작 (2,1)) 입력마다 커서를 `cursor`에 둔다(직접 거리 방향·DYN 칸) */
function setup(cursor: Pt, dyn = true) {
  const h = makeApp();
  registerModifyCommands(h.app);
  registerCommands(h.app);
  const pk = new FakePicker(h.doc);
  (h.app as unknown as { picker: () => unknown }).picker = () => pk;
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = dyn;
  const cl = h.cmd as unknown as DirectCommandLine;
  const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  const made = [
    { ...entityDefaults(), owner, type: 'LINE', handle: h.st.session.newHandle(), start: { x: 2, y: 1, z: 0 }, end: { x: 12, y: 1, z: 0 } },
    { ...entityDefaults(), owner, type: 'CIRCLE', handle: h.st.session.newHandle(), center: { x: 6, y: 5, z: 0 }, radius: 2 },
    { ...entityDefaults(), owner, type: 'ARC', handle: h.st.session.newHandle(), center: { x: 2, y: 6, z: 0 }, radius: 3, startAngle: 0, endAngle: Math.PI / 2 },
  ] as Entity[];
  h.st.session.commit({ label: 'T', ops: made.map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
  const hover = () => h.view.events.move!(cursor, cursor, ev);
  const type = async (ts: In[]) => {
    for (const t of ts) {
      hover();
      if (typeof t === 'string') cl.type(t);
      else {
        cl.input.value = t.tab;
        expect(cl.intercept!(TAB)).toBe(true);
      }
      await settle();
    }
  };
  const pick = () => {
    for (const e of made) h.st.selection.add(e.handle);
  };
  /** 다기능 그립: 셋을 고르고 선 시작 그립을 핫 그립으로 GRIPEDIT */
  const grip = async (...ts: In[]) => {
    pick();
    const at = { x: 2, y: 1 };
    (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: made[0]!.handle, id: 'start', point: at }] };
    void h.app.run('GRIPEDIT');
    await settle();
    await type(ts);
  };
  /** 같은 셋을 미리 고르고 명령 */
  const command = async (name: string, ...ts: In[]) => {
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
  const line = () => h.doc.entityIndex.get(made[0]!.handle) as LineEntity;
  const lineStart = () => [r6(line().start.x), r6(line().start.y)];
  const lineEnd = () => [r6(line().end.x), r6(line().end.y)];
  /** 기록 줄에서 「0보다 큰 값을 입력하십시오.」 수 */
  const notices = () => cl.historyText().split('\n').filter((l) => l.includes(POSITIVE)).length;
  return { ...h, grip, command, shape, lineStart, lineEnd, notices };
}

/** 그립 편집 그림과 명령 그림을 같은 커서 자리로 따로 세운 두 앱에서 견줌 */
async function both(cursor: Pt, gripInput: In[], name: string, cmdInput: In[]) {
  const g = setup(cursor);
  await g.grip(...gripInput);
  const c = setup(cursor);
  await c.command(name, ...cmdInput);
  return { g, c };
}

describe('DYN 켬 — 그립 모드 물음의 좌표 글·숫자 = 같은 명령', () => {
  it('이동(MO) 좌표 3,4 = MOVE 2,1 → 3,4(상대 — 선 끝 (15,5))', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['MO', '3,4'], 'MOVE', ['2,1', '3,4']);
    expect(c.lineEnd()).toEqual([15, 5]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('이동(MO) 숫자 10 — 커서 북쪽 = MOVE 둘째 점 10(선 끝 (12,11))', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['MO', '10'], 'MOVE', ['2,1', '10']);
    expect(c.lineEnd()).toEqual([12, 11]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('회전(RO) 좌표 3,4 = ROTATE 2,1 → 3,4(53.13° — 선 끝 (8,9))', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['RO', '3,4'], 'ROTATE', ['2,1', '3,4']);
    expect(c.lineEnd()).toEqual([8, 9]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('회전(RO) 숫자 30 = ROTATE 30', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['RO', '30'], 'ROTATE', ['2,1', '30']);
    expect(c.lineEnd()).toEqual([r6(2 + 10 * Math.cos(Math.PI / 6)), 6]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('축척(SC) 좌표 3,4 = SCALE 2,1 → 3,4(기준점에서 거리 5 = 5배 — 선 끝 (52,1))', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['SC', '3,4'], 'SCALE', ['2,1', '3,4']);
    expect(c.lineEnd()).toEqual([52, 1]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('축척(SC) 숫자 2 = SCALE 2', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['SC', '2'], 'SCALE', ['2,1', '2']);
    expect(c.lineEnd()).toEqual([22, 1]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('대칭(MI) 좌표 3,4 = MIRROR 2,1 → 3,4(원본 지움 — 선 끝 (−0.8,10.6))', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['MI', '3,4'], 'MIRROR', ['2,1', '3,4', 'Y']);
    expect(c.lineEnd()).toEqual([-0.8, 10.6]);
    expect(g.shape()).toEqual(c.shape());
  });
});

describe('DYN 잠근 칸(Tab)·신축', () => {
  it('이동(MO) 거리 10 Tab·각도 90 = MOVE 둘째 점의 같은 잠금(선 끝 (12,11))', async () => {
    const { g, c } = await both({ x: 7, y: 4 }, ['MO', { tab: '10' }, '90'], 'MOVE', ['2,1', { tab: '10' }, '90']);
    expect(c.lineEnd()).toEqual([12, 11]);
    expect(g.shape()).toEqual(c.shape());
  });

  it('신축 좌표 3,4(DYN 켬 — 핫 그립에서 상대) = 신축 5,5(DYN 끔 — 절대): 선 시작 (5,5)', async () => {
    const g = setup({ x: 2, y: 6 });
    await g.grip('3,4');
    const a = setup({ x: 2, y: 6 }, false);
    await a.grip('5,5');
    expect(a.lineStart()).toEqual([5, 5]);
    expect(g.shape()).toEqual(a.shape());
  });
});

describe('그립 축척 모드의 0·음수·기준점 위 점 — SCALE과 같은 알림(그림은 같음)', () => {
  it('축척(SC) 숫자 0·−2 뒤 2 = SCALE 0·−2 뒤 2: 그림 같고 알림 둘', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['SC', '0', '-2', '2'], 'SCALE', ['2,1', '0', '-2', '2']);
    expect(c.lineEnd()).toEqual([22, 1]);
    expect(g.shape()).toEqual(c.shape());
    expect(c.notices()).toBe(2);
    expect(g.notices()).toBe(c.notices());
  });

  it('축척(SC) 기준점 위 점 #2,1 뒤 2 = SCALE 같은 입력: 그림 같고 알림 하나', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['SC', '#2,1', '2'], 'SCALE', ['2,1', '#2,1', '2']);
    expect(c.lineEnd()).toEqual([22, 1]);
    expect(g.shape()).toEqual(c.shape());
    expect(c.notices()).toBe(1);
    expect(g.notices()).toBe(c.notices());
  });

  it('대조: 축척 참조 길이 0 — 그립·SCALE 모두 이미 알림 하나, 그림 그대로', async () => {
    const { g, c } = await both({ x: 2, y: 6 }, ['SC', 'R', '0', 'X'], 'SCALE', ['2,1', 'R', '0']);
    expect(c.lineEnd()).toEqual([12, 1]);
    expect(g.shape()).toEqual(c.shape());
    expect(c.notices()).toBe(1);
    expect(g.notices()).toBe(c.notices());
  });
});
