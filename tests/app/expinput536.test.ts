/**
 * 536차: 과학 단위(LUNITS 1) 표시 꼴 `1.55E+01`을 수를 먼저 받는 물음에 다시 넣기(222차 「보인 글을 다시 넣기」).
 * - 223차가 명령행 좌표·상대 좌표·극좌표의 지수 `E+`를 받게 했지만(commandline.ts NUM_BODY), 수를 먼저 받는 점 물음(preferNumber — App 입력 처리)의
 *   수 꼴은 `e-?\d+`로 남았다. `1.55E+01`은 수로 가지 않고 점 읽기에서도 떨어져(직접 거리는 227차 결정 거리라 점이 아님), 글을 받지 않는 물음
 *   (XLINE 각도·각도 프롬프트·간격띄우기 거리 등)이 「점이 올바르지 않습니다」로 거절했다. `1.55E01`·`1.55E-01`은 받았다.
 * - 같은 꼴의 중심 표식 크기 글(edit/annot/center.ts lengthOrMultiple — `0.1x` 꼴 배수)도 `1.5E+00x`를 0으로 읽었다.
 * - 근거: Autodesk 도움말 "About Coordinate Entry"(좌표는 과학 표기로도 넣는다 — 223차 인용) + 화면에 보인 글을 그대로 다시 넣기.
 * - 그대로 둔 것: 직접 거리 `1E+01`(숫자 하나 — 점 갈래, 227차 결정 거리 (4)), 전에 받던 꼴의 결과.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { XLineEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import type { UnitSettings } from '../../src/core/units';
import { parsePointInput } from '../../src/app/commandline';
import { type Field, parseValue } from '../../src/app/propedit';
import { askAngle } from '../../src/app/annot2-common';
import { registerDrawCommands } from '../../src/app/draw';
import { lengthOrMultiple } from '../../src/edit/annot/center';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';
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
const C = (v: number) => expect.closeTo(v, 9);
/** 넣어 볼 지수 꼴 넷과 그 값 */
const FORMS: [string, number][] = [
  ['1.55E+01', 15.5],
  ['1.55e+01', 15.5],
  ['1.55E-01', 0.155],
  ['1.55E01', 15.5],
];
const BAD = '점이 올바르지 않습니다';

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  const pk = new FakePicker(h.doc);
  (h.app as unknown as { picker: () => unknown }).picker = () => pk;
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

async function feed(h: RealApp, inputs: string[]): Promise<void> {
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

describe('명령행 좌표의 지수 꼴(223차가 고침 — 가드)', () => {
  it('x,2 · @x,2 · @x<45 에 넷 꼴 모두 점', () => {
    for (const [t, v] of FORMS) {
      expect(parsePointInput(`${t},2`, null, null)).toEqual({ x: C(v), y: 2 });
      expect(parsePointInput(`@${t},2`, { x: 1, y: 1 }, null)).toEqual({ x: C(1 + v), y: 3 });
      expect(parsePointInput(`@${t}<45`, { x: 0, y: 0 }, null)).toEqual({ x: C(v * Math.cos(45 * D)), y: C(v * Math.sin(45 * D)) });
    }
  });

  it('직접 거리(숫자 하나)는 그대로 — E+ 꼴은 점이 아니다(227차 결정 거리), e-·부호 없는 지수는 전처럼 점', () => {
    const last = { x: 0, y: 0 };
    const dir = { x: 1, y: 0 };
    expect(FORMS.map(([t]) => parsePointInput(t, last, dir))).toEqual([null, null, { x: C(0.155), y: 0 }, { x: C(15.5), y: 0 }]);
  });
});

describe('수를 먼저 받는 물음(preferNumber)', () => {
  it('넷 꼴 모두 수 글로 가고 거절 0, 명령 기록에 「물음 입력」 줄이 꼴마다 하나(전에는 E+ 꼴만 글을 받는 갈래로 가 기록 줄이 빠졌다)', async () => {
    const h = setup();
    const got: unknown[] = [];
    h.app.register({ name: 'T536NUM', title: 'T536NUM', run: async (ctx) => {
      for (let i = 0; i < FORMS.length; i++) got.push(await ctx.getPoint('값 입력:', { preferNumber: true }));
    } });
    void h.app.run('T536NUM');
    await feed(h, FORMS.map(([t]) => t));
    expect(got).toEqual(FORMS.map(([t]) => ({ text: t })));
    expect(h.out().filter((t) => t.startsWith(BAD))).toEqual([]);
    // 도면 글 표시(ft)의 방향 고립 글자 U+2068·U+2069를 빼고 견준다
    const unmark = (s: string): string => s.replace(new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g'), '');
    expect(h.out().map(unmark).filter((t) => t.startsWith('값 입력: '))).toEqual(FORMS.map(([t]) => `값 입력: ${t}`));
  });

  it('각도 프롬프트(annot2-common askAngle): 넷 꼴을 그 도로', async () => {
    const h = setup();
    const got: (number | null)[] = [];
    h.app.register({ name: 'T536ANG', title: 'T536ANG', run: async (ctx) => {
      for (let i = 0; i < FORMS.length; i++) got.push(await askAngle(ctx, '치수 문자의 각도 지정:'));
    } });
    void h.app.run('T536ANG');
    await feed(h, FORMS.map(([t]) => t));
    expect(got).toEqual(FORMS.map(([, v]) => C(v * D)));
    expect(h.out().filter((t) => t.startsWith(BAD))).toEqual([]);
  });

  it('진짜 XLINE 각도(A): 1.55E+01 → 15.5도 구성선', async () => {
    const h = setup();
    void h.app.run('XLINE');
    await feed(h, ['A', '1.55E+01', '0,0', '']);
    const xs = h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'XLINE') as XLineEntity[];
    expect(xs.map((e) => Math.atan2(e.direction.y, e.direction.x) / D)).toEqual([C(15.5)]);
    expect(h.out().filter((t) => t.startsWith(BAD))).toEqual([]);
  });
});

describe('같은 수 꼴을 쓰는 다른 입력', () => {
  it('중심 표식 크기·틈 글(lengthOrMultiple): 지수 뒤 부호도 배수로', () => {
    expect(['1.5E+00x', '1.5e+0x', '1.5E-01x', '1.5E0x', '0.1x', '3', 'abc'].map((t) => lengthOrMultiple(t, 2))).toEqual([C(3), C(3), C(0.3), C(3), C(0.2), 3, 0]);
  });

  it('특성 팔레트 길이 칸(parseValue): 넷 꼴 모두 그 값(가드)', () => {
    const F = { label: '길이', kind: 'length', get: () => 0, set: () => undefined } as Field;
    const u: UnitSettings = { lunits: 1, luprec: 2, aunits: 0, auprec: 0, insunits: 0, angbase: 0, angdir: 0, measurement: 1 };
    expect(FORMS.map(([t]) => parseValue(F, t, u))).toEqual(FORMS.map(([, v]) => ({ value: C(v) })));
  });
});
