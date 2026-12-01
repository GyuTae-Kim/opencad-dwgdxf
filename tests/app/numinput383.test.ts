// @vitest-environment jsdom
/**
 * 383차: 숫자 입력 견딤 감사(SKP 271·NC 255·STEP 269차와 같은 주제). 표는 docs/CHANGELOG.md 383차 절.
 * 사용자가 치거나 붙여 넣는 수 — 명령행 물음(점·거리·각도·정수), 대화 상자 숫자 칸(ui/dom form — 숫자 칸이 함께 쓰는 읽기), SETVAR, 특성 팔레트 칸 — 를
 * 실제 사용 꼴(독일어 쉼표·천 단위 빈칸·유니코드 빼기·지수·넘침·피트-인치·분수·0·음수·소수 개수·붙여 넣은 여러 줄·보이지 않는 글자·전각)로 넣는다.
 * 가) 잘못 읽어 엉뚱한 값을 쓰면 어김: 「5'6」을 5로·「10abc」를 10으로(parseFloat), 「1e3」을 1로·「4.5」를 4로(parseInt), 「1.2.3,4」를 (1.2,4)로,
 *     빈칸을 사이에 둔 수를 붙여 하나로(「10 20」 → 1020, 빈칸으로 바뀐 두 줄 「10,20 30,40」 → 3D 점 (10,2030,40)), 1e400·Infinity 반지름의 원,
 *     특성 각도 칸 1e400 → 무한 회전, 배열 개수 2.4를 2로, 대화 상자 빈 칸을 0으로 — 383차가 읽기 함수에서 고침.
 * 나) 거절은 이미 있는 글로 알리고 같은 물음을 다시 묻는다(CIRCLE 반지름의 0·음수·못 읽는 글은 전에 아무 글 없이 다시 물었다).
 * 다) 명령행 읽기는 화면 언어를 보지 않는다(쉼표는 늘 좌표 나눔 — 「2,5」는 점 (2,5)).
 * 라) 표시한 값(formatLength·formatAngle·sysvarText)을 다시 넣으면 같은 값.
 * 진짜 시작 길(src/editor.ts startEditor — dragdrop382 꼴), 엔진은 가짜(견본 DXF를 읽는다). 눈에 안 보이는 글자는 String.fromCharCode로(공용 규칙 15번).
 * NUM383_TABLE=1이면 글 꼴 × 읽기 함수 표를 stderr에 적는다(383차 진행 기록의 「지금 값」).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { App, CommandContext } from '../../src/app/app';
import { askNumber as askArrayNumber } from '../../src/app/assocarray-core';
import { halfwidthNumber, parsePointInput } from '../../src/app/commandline';
import { parseReal, parseRealAngle } from '../../src/app/dashcmds-ask';
import { DocState } from '../../src/app/docstate';
import { getDistance } from '../../src/app/draw';
import { askNumber as askModifyNumber } from '../../src/app/modify2-util';
import { parseValue } from '../../src/app/propedit';
import { setSysvarText, sysvarText } from '../../src/app/sysvars';
import { form, toast } from '../../src/app/ui/dom';
import { type CircleEntity, type Entity, type LineEntity, MODEL_SPACE } from '../../src/core/model';
import { formatAngle, formatLength, numberAngleDegrees, parseAngle, parseAngleDegrees, parseBearing, parseLength } from '../../src/core/units';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = document.createElement('div') as never;
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 글 꼴 × 읽기 함수 표
// ---------------------------------------------------------------------------

const ch = (...c: number[]) => String.fromCharCode(...c);
const R6 = (v: number) => Math.round(v * 1e6) / 1e6;
const DEG = 180 / Math.PI;

/** 글 꼴(이름, 글) — (1) 언어 꼴 (2) 기호 (3) 수 꼴 (4) 값 범위 (5) 붙여넣기 */
const INPUTS: [string, string][] = [
  ['수', '10'],
  ['독일어 2,5', '2,5'],
  ['독일어 1.234,5', '1.234,5'],
  ['빈칸 천 단위', '1 234'],
  ['NBSP 천 단위', `1${ch(0xa0)}234`],
  ['좁은 NBSP 천 단위', `1${ch(0x202f)}234`],
  ['유니코드 빼기', `${ch(0x2212)}5`],
  ['대시', `${ch(0x2013)}5`],
  ['전각 빼기', `${ch(0xff0d)}5`],
  ['앞 +', '+5'],
  ['지수', '1e3'],
  ['지수 큰 E', '1E-3'],
  ['지수 넘침', '1e400'],
  ['Infinity', 'Infinity'],
  ['NaN', 'NaN'],
  ['.5', '.5'],
  ['5.', '5.'],
  ['16진', '0x10'],
  ["피트-인치 5'6", "5'6"],
  ['건축', `5'6-1/2"`],
  ['공학(표시 꼴)', `5'-6.5000"`],
  ['분수', '6 1/2'],
  ['과학(표시 꼴)', '1.5500E+01'],
  ['0', '0'],
  ['음수', '-5'],
  ['1e15', '1e15'],
  ['MAX_VALUE', String(Number.MAX_VALUE)],
  ['소수 개수', '2.5'],
  ['앞뒤 빈칸', ' 5 '],
  ['앞 탭', '\t5'],
  ['끝 줄바꿈', '5\n'],
  ['두 줄', '10,20\n30,40'],
  ['두 줄(빈칸으로 바뀜)', '10,20 30,40'],
  ['ZWSP', `1${ch(0x200b)}0`],
  ['BOM 가운데', `1${ch(0xfeff)}0`],
  ['전각 숫자', ch(0xff11, 0xff10)],
  ['점 둘', '1.2.3'],
  ['꼬리 글', '10abc'],
  ['빈칸 사이 수', '10 20'],
  ['도분초', `45d30'15"`],
  ['그라드', '50g'],
  ['방위', `N45d30'E`],
  ['빈칸 사이 각', '4 5'],
  ['상대 극좌표', '@10<45'],
];

/** 앱이 점 물음 글을 읽는 길(App.onInput — 전각을 반각으로 바꾼 뒤 parsePointInput) */
const P = (s: string, last: { x: number; y: number } | null = { x: 0, y: 0 }, dir: { x: number; y: number } | null = { x: 1, y: 0 }) => parsePointInput(halfwidthNumber(s.trim()), last, dir);

const READERS: [string, (s: string) => unknown][] = [
  ['점 물음', (s) => P(s)],
  ['parseLength', parseLength],
  ['parseReal', parseReal],
  ['parseFloat', (s) => parseFloat(s)],
  ['parseInt', (s) => parseInt(s, 10)],
  ['Number(trim)', (s) => Number(s.trim())],
  ['parseAngle 도', (s) => {
    const a = parseAngle(s, 0);
    return a === null ? null : a * DEG;
  }],
  ['parseAngleDegrees', parseAngleDegrees],
  ['numberAngleDegrees', numberAngleDegrees],
  ['parseRealAngle', parseRealAngle],
];

const show = (v: unknown): string =>
  v === null ? 'null' : typeof v === 'number' ? String(R6(v)) : typeof v === 'object' ? `(${Object.values(v as object).map((x) => String(R6(x as number))).join(',')})` : String(v);

describe('표 — 글 꼴 × 읽기 함수', () => {
  it('값을 셈한다(NUM383_TABLE=1이면 stderr에 적는다)', () => {
    const rows = INPUTS.map(([label, s]) => [label, JSON.stringify(s), ...READERS.map(([, f]) => show(f(s)))].join('\t'));
    if (process.env.NUM383_TABLE) process.stderr.write(`${['글 꼴', '글', ...READERS.map(([n]) => n)].join('\t')}\n${rows.join('\n')}\n`);
    expect(rows).toHaveLength(INPUTS.length);
  });
});

// ---------------------------------------------------------------------------
// 가) 읽기 함수 — 엉뚱한 값 대신 거절
// ---------------------------------------------------------------------------

/** 물음 가짜: 답을 차례로 주고, 다 쓰면 거부(읽기 고리가 끝나게) */
function stub(answers: string[]) {
  const printed: string[] = [];
  let asked = 0;
  const ctx = {
    print: (t: string) => void printed.push(t),
    getPoint: async () => {
      const t = answers[asked++];
      if (t === undefined) throw new Error('물음이 더 남음');
      return { text: t };
    },
  } as unknown as CommandContext;
  return { ctx, printed, asked: () => asked };
}

describe('가) 읽기 함수 — 엉뚱한 값 대신 거절', () => {
  it('유한하지 않은 값: parseLength·parseAngle은 1e400(Infinity)을 null, numberAngleDegrees는 NaN(부르는 곳의 앞 값·오류 길)', () => {
    expect(parseLength('1e400')).toBeNull();
    expect(parseLength('-1e400')).toBeNull();
    expect(parseAngle('1e400')).toBeNull();
    expect(parseAngle('1e400', 3)).toBeNull();
    expect(parseAngleDegrees('1e400')).toBeNull();
    expect(numberAngleDegrees('1e400')).toBeNaN();
    expect(numberAngleDegrees('Infinity')).toBeNaN();
    // 전과 같은 것: Number가 읽는 유한한 글은 그 값(226차), 단위 글자 꼴은 그 각
    expect(numberAngleDegrees('45')).toBe(45);
    expect(numberAngleDegrees('50g')).toBeCloseTo(45, 9);
  });

  it('점 읽기: 「1.2.3」·빈칸(NBSP·좁은 NBSP 포함)을 사이에 둔 수는 점이 아니다(전에는 1.2·1020·3D 점)', () => {
    for (const s of ['1.2.3,4', '1..2,3', '10 20', '1 0,2 0', '10,20 30,40', `1${ch(0xa0)}234,5`, `1${ch(0x202f)}234`, '@1 0<45', '10<4 5'])
      expect(P(s), JSON.stringify(s)).toBeNull();
    expect(parseAngle('4 5')).toBeNull();
    expect(parseBearing('N 4 5 E')).toBeNull();
  });

  it('이미 되던 꼴은 그대로: 쉼표 좌표(언어와 상관없이 점 — 「2,5」), @ 상대, < 극, 지수, 쉼표 둘레 빈칸, 직접 거리, 전각(377차), 보이지 않는 BOM', () => {
    expect(P('2,5')).toEqual({ x: 2, y: 5 });
    expect(P('1.234,5')).toEqual({ x: 1.234, y: 5 });
    expect(P('10, 20')).toEqual({ x: 10, y: 20 });
    expect(P(' @ 10 , 20 ', { x: 1, y: 1 })).toEqual({ x: 11, y: 21 });
    const q = P('@10<90', { x: 1, y: 1 })!;
    expect([R6(q.x), R6(q.y)]).toEqual([1, 11]);
    expect(P('1e3,0')).toEqual({ x: 1000, y: 0 });
    expect(P('1E+01,-5')).toEqual({ x: 10, y: -5 });
    expect(P('-5.,.5')).toEqual({ x: -5, y: 0.5 });
    expect(P('10,20,30')).toEqual({ x: 10, y: 20, z: 30 });
    expect(P('5', { x: 1, y: 1 }, { x: 0, y: 2 })).toEqual({ x: 1, y: 6 });
    expect(P(ch(0xff11, 0xff10, 0xff0c, 0xff12, 0xff10))).toEqual({ x: 10, y: 20 });
    expect(P(`1${ch(0xfeff)}0,5`)).toEqual({ x: 10, y: 5 });
    expect(parseLength("5'6")).toBe(66);
    expect(parseLength(`5'6-1/2"`)).toBe(66.5);
    expect(parseLength('6 1/2')).toBe(6.5);
    expect(parseLength('1.5500E+01')).toBe(15.5);
    expect(parseLength('.5')).toBe(0.5);
    expect(parseLength('5.')).toBe(5);
    expect(parseAngle(`45d30'15"`)! * DEG).toBeCloseTo(45 + 30 / 60 + 15 / 3600, 9);
    expect(parseAngle('45 d')! * DEG).toBeCloseTo(45, 9);
    expect(parseBearing(`N 45d30' E`)! * DEG).toBeCloseTo(44.5, 9);
  });

  it('거리 물음(getDistance — PLINE 폭·호 반지름 등): 피트-인치는 그 값, 꼬리 글·넘침·Infinity는 「숫자를 입력하거나 점을 지정하십시오.」 뒤 다시(전에는 parseFloat가 5·10)', async () => {
    const a = stub(["5'6"]);
    expect(await getDistance(a.ctx, '거리', null)).toBe(66);
    const b = stub(['10abc', '1e400', 'Infinity', '1.2.3', '7']);
    expect(await getDistance(b.ctx, '거리', null)).toBe(7);
    expect(b.printed).toEqual(Array(4).fill('숫자를 입력하거나 점을 지정하십시오.'));
  });

  it('수 물음(modify2-util askNumber — DIVIDE·PEDIT 정밀도 등): 정수 칸의 4.5·1e3x는 거절(전에는 4.5를 5로 반올림), 길이 칸은 5\'6을 66', async () => {
    const a = stub(['4.5', '1e3x', '7']);
    expect(await askModifyNumber(a.ctx, '분할 수 입력', null, { int: true, min: 1, max: 100, distance: false })).toBe(7);
    expect(a.printed).toEqual(Array(2).fill('1에서 100 사이의 정수를 입력하십시오.'));
    const b = stub(["5'6"]);
    expect(await askModifyNumber(b.ctx, '길이', null, { positive: true })).toBe(66);
  });

  it('배열 개수(assocarray-core askNumber — ARRAYRECT 열·행 수): 2.4는 「정수가 필요합니다.」 뒤 다시(전에는 2로 반올림)', async () => {
    const a = stub(['2.4', '5']);
    expect(await askArrayNumber(a.ctx, '열 수 입력', 4, { integer: true, check: (v) => (v < 1 ? '1 이상의 정수를 입력하십시오.' : null) })).toBe(5);
    expect(a.printed).toEqual(['정수가 필요합니다.']);
    expect(a.asked()).toBe(2);
  });

  it('특성 팔레트 칸(propedit parseValue): 각도 1e400은 「각도를 입력하십시오.」(전에는 무한 회전), 길이 5\'6은 66', () => {
    const u = { lunits: 4, luprec: 4, aunits: 0, auprec: 4 } as never;
    expect(parseValue({ kind: 'angle' } as never, '1e400', u)).toEqual({ error: '각도를 입력하십시오.' });
    expect(parseValue({ kind: 'length' } as never, "5'6", u)).toEqual({ value: 66 });
    expect(parseValue({ kind: 'length' } as never, '1e400', u)).toEqual({ error: '숫자를 입력하십시오.' });
  });
});

// ---------------------------------------------------------------------------
// 라) 표시한 값을 다시 넣으면 같은 값
// ---------------------------------------------------------------------------

describe('라) 표시한 값을 다시 넣으면 같은 값', () => {
  it('길이: formatLength(LUNITS 1~5) → parseLength, 1e21 이상의 과학 꼴(379차)', () => {
    for (const lunits of [1, 2, 3, 4, 5])
      for (const v of [12.5, 66.5, -3.25, 1234.0625]) {
        const s = formatLength(v, { lunits, luprec: 8 });
        expect(parseLength(s), `${lunits} ${s}`).toBeCloseTo(v, 6);
      }
    expect(parseLength(formatLength(1e21, { lunits: 2, luprec: 4 }))).toBe(1e21);
  });

  it('각도: formatAngle(AUNITS 0~4) → parseBearing ?? parseAngle', () => {
    for (const aunits of [0, 1, 2, 3, 4])
      for (const a of [0.5, 1.2, 2.7, 4, 5.9]) {
        const s = formatAngle(a, { aunits, auprec: 8 });
        const r = parseBearing(s) ?? parseAngle(s, aunits);
        expect(r, `${aunits} ${s}`).not.toBeNull();
        expect(r!, `${aunits} ${s}`).toBeCloseTo(a, 6);
      }
  });
});

// ---------------------------------------------------------------------------
// 실제 앱
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const intervals: unknown[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
let print: MockInstance;
const ISO = new RegExp(`[${ch(0x2068)}${ch(0x2069)}]`, 'g');
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]).replace(ISO, ''));
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dialog-back footer button')].find((b) => b.textContent === label)!;
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;
const model = (): Entity[] => st.doc.blocks.get(MODEL_SPACE)!.entities;
const prompt = () => (app as unknown as { request: { prompt?: string } | null }).request?.prompt ?? '';
async function start(cmd: string): Promise<void> {
  void app.run(cmd);
  await settle();
}
async function send(...ts: string[]): Promise<void> {
  for (const t of ts) {
    app.submitInput(t);
    await settle();
  }
}
/** 머리말 값을 잠시 바꾸고 되돌린다 */
async function withHeader(key: string, value: number, f: () => Promise<void> | void): Promise<void> {
  const had = st.doc.header.has(key);
  const old = st.doc.header.get(key);
  st.doc.header.set(key, value);
  try {
    await f();
  } finally {
    if (had) st.doc.header.set(key, old!);
    else st.doc.header.delete(key);
  }
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  document.body.append(app.view.el as unknown as HTMLElement);
  await settle();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  print?.mockClear();
  vi.mocked(toast).mockClear();
  unhandled.length = 0;
});

afterEach(async () => {
  closeDialogs();
  app.cancel(true);
  await settle();
  if (app) {
    app.cmd.clearInput();
    app.setSelection([]);
  }
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

describe('실제 앱 — 명령행 물음', () => {
  it("CIRCLE 반지름: 5'6(LUNITS 4)은 66, 1e3은 1000, 점 2,5는 그 점까지 — 꼬리 글·넘침·Infinity·점 둘은 「숫자를 입력하거나 점을 지정하십시오.」, 0·음수는 「값은 양수이고 0이 아니어야 합니다.」 뒤 같은 물음", async () => {
    const circle = async (t: string) => {
      print.mockClear();
      const before = new Set(model());
      await start('CIRCLE');
      await send('0,0', t);
      const r = { radii: model().filter((e): e is CircleEntity => !before.has(e) && e.type === 'CIRCLE').map((e) => e.radius), prompt: prompt(), errs: errs() };
      app.cancel(true);
      await settle();
      return r;
    };
    await withHeader('$LUNITS', 4, async () => {
      expect((await circle("5'6")).radii).toEqual([66]);
      expect((await circle(`5'6-1/2"`)).radii).toEqual([66.5]);
    });
    expect((await circle('1e3')).radii).toEqual([1000]);
    expect((await circle('2,5')).radii.map(R6)).toEqual([R6(Math.hypot(2, 5))]);
    for (const t of ['10abc', '1e400', 'Infinity', '1.2.3']) {
      const r = await circle(t);
      expect(r.radii, t).toEqual([]);
      expect(r.prompt, t).toMatch(/^원의 반지름 지정/);
      expect(r.errs, t).toEqual(['숫자를 입력하거나 점을 지정하십시오.']);
    }
    for (const t of ['0', '-5']) {
      const r = await circle(t);
      expect(r.radii, t).toEqual([]);
      expect(r.prompt, t).toMatch(/^원의 반지름 지정/);
      expect(r.errs, t).toEqual(['값은 양수이고 0이 아니어야 합니다.']);
    }
  });

  it('POLYGON 면의 수: 1e3은 1000, 4.5·6abc는 「3에서 1024 사이의 정수를 입력하십시오.」 뒤 같은 물음(전에는 parseInt가 4·6, 1e3은 1)', async () => {
    const sides = async (t: string) => {
      print.mockClear();
      await start('POLYGON');
      await send(t);
      const r = { prompt: prompt(), errs: errs() };
      app.cancel(true);
      await settle();
      return r;
    };
    for (const t of ['4.5', '6abc', '2.5e1x']) {
      const r = await sides(t);
      expect(r.prompt, t).toMatch(/^면의 수 입력/);
      expect(r.errs, t).toEqual(['3에서 1024 사이의 정수를 입력하십시오.']);
    }
    for (const t of ['1e3', '5', ' 7 ']) {
      const r = await sides(t);
      expect(r.prompt, t).toMatch(/^다각형의 중심/);
      expect(r.errs, t).toEqual([]);
    }
  });

  it('LINE 점: 1.2.3,4·「1 0,2 0」·빈칸으로 바뀐 두 줄은 「점이 올바르지 않습니다」 뒤 같은 물음(전에는 (1.2,4)·(10,20)·3D 점); 쉼표·지수·@·<는 그대로', async () => {
    const before = new Set(model());
    await start('LINE');
    const first = prompt();
    expect(first).not.toBe('');
    for (const t of ['1.2.3,4', '1 0,2 0', '10,20 30,40', `1${ch(0xa0)}234,5`]) {
      print.mockClear();
      await send(t);
      expect(prompt(), t).toBe(first);
      expect(errs().filter((e) => e.startsWith('점이 올바르지 않습니다')), t).toHaveLength(1);
    }
    await send('0,0', '1e3,0', '@0,2.5', '@10<90', '');
    const made = model().filter((e): e is LineEntity => !before.has(e) && e.type === 'LINE');
    expect(made.map((e) => [e.start.x, e.start.y, e.end.x, e.end.y].map(R6))).toEqual([
      [0, 0, 1000, 0],
      [1000, 0, 1000, 2.5],
      [1000, 2.5, 1000, 12.5],
    ]);
  });

  it('명령행 붙여넣기: 여러 줄은 줄바꿈을 빈칸으로 넣는다(브라우저가 줄바꿈을 지우면 10,20↵30,40이 10,2030,40 한 점) — 그 글은 점이 아니라 다시 묻고, 한 줄은 브라우저 몫', async () => {
    const input = app.cmd.input;
    await start('LINE');
    const first = prompt();
    const paste = (text: string) => {
      const ev = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? text : '') } });
      input.dispatchEvent(ev);
      return ev;
    };
    input.value = '';
    input.setSelectionRange(0, 0);
    expect(paste('10,20\r\n30,40\n').defaultPrevented).toBe(true);
    expect(input.value).toBe('10,20 30,40 ');
    print.mockClear();
    app.cmd.submitCurrent();
    await settle();
    expect(prompt()).toBe(first);
    expect(errs().filter((e) => e.startsWith('점이 올바르지 않습니다'))).toHaveLength(1);
    expect(paste('10,20').defaultPrevented, '한 줄은 막지 않는다').toBe(false);
  });
});

describe('실제 앱 — 대화 상자·SETVAR', () => {
  it('대화 상자 숫자 칸(form): 빈 칸·16진·쉼표 소수(한국어 화면)·넘침·유니코드 빼기·피트-인치는 「값: 숫자를 입력하십시오.」와 aria-invalid, 상자는 남는다; 소수·지수·앞뒤 빈칸·부호·전각(403차 — 명령행 377차와 같게 반각으로)은 그 값', async () => {
    for (const bad of ['', '0x10', '1,5', '1e400', `${ch(0x2212)}5`, "5'6", 'Infinity']) {
      const p = form('시험', [{ key: 'a', label: '값', type: 'number', value: 1 }]);
      const inp = document.querySelector<HTMLInputElement>('.dialog-back input')!;
      inp.value = bad;
      button('확인').click();
      expect(document.querySelector('.form-error')?.textContent, JSON.stringify(bad)).toBe('값: 숫자를 입력하십시오.');
      expect(inp.getAttribute('aria-invalid'), JSON.stringify(bad)).toBe('true');
      closeDialogs();
      expect(await p).toBeNull();
    }
    for (const [good, v] of [
      ['2.5', 2.5],
      [' 1e3 ', 1000],
      ['-.5', -0.5],
      ['+5', 5],
      ['0', 0],
      [ch(0xff15), 5],
    ] as const) {
      const p = form('시험', [{ key: 'a', label: '값', type: 'number', value: 1 }]);
      document.querySelector<HTMLInputElement>('.dialog-back input')!.value = good;
      button('확인').click();
      expect(await p, good).toEqual({ a: v });
    }
  });

  it('ARRAYCLASSIC 직사각형 대화 상자: 행 수 2.5는 확인 글 뒤 상자가 남는다(전에는 3행으로 반올림해 만들었다)', async () => {
    const before = model().length;
    app.setSelection([model()[0]!.handle]);
    await start('ARRAYCLASSIC');
    await send('R');
    const rows = document.querySelector<HTMLInputElement>('input[aria-label="행 수"]');
    expect(rows, '직사각형 배열 상자').toBeTruthy();
    rows!.value = '2.5';
    button('배열').click();
    await settle();
    expect(document.querySelector('input[aria-label="행 수"]'), '상자가 남음').toBeTruthy();
    expect(document.querySelector('.form-error')?.textContent).toBe('행 × 열은 2에서 100000 사이여야 합니다.');
    expect(model().length).toBe(before);
  });

  it('SETVAR 점 값 「5,」·「,5」는 「점(x,y)이 필요합니다.」(전에는 빈 칸을 0으로); 실수 1e400은 거절; sysvarText로 보인 실수·점(1e21 이상은 과학 꼴)은 다시 넣어도 같은 값', async () => {
    const ins = st.doc.header.get('$INSBASE');
    const ts = st.doc.header.get('$TEXTSIZE');
    try {
      expect(setSysvarText(app, 'INSBASE', '5,')).toBe('점(x,y)이 필요합니다.');
      expect(setSysvarText(app, 'INSBASE', ',5')).toBe('점(x,y)이 필요합니다.');
      expect(st.doc.header.get('$INSBASE')).toEqual(ins);
      expect(setSysvarText(app, 'TEXTSIZE', '1e400')).toBe('실수가 필요합니다.');
      for (const v of [2.5, 1e21, 12]) {
        st.doc.header.set('$TEXTSIZE', v);
        expect(setSysvarText(app, 'TEXTSIZE', sysvarText(v, 'real')), String(v)).toBeNull();
        expect(st.doc.header.get('$TEXTSIZE')).toBe(v);
      }
      const p = { x: 1e21, y: -3.25, z: 0 };
      st.doc.header.set('$INSBASE', p);
      expect(setSysvarText(app, 'INSBASE', sysvarText(p))).toBeNull();
      expect(st.doc.header.get('$INSBASE')).toEqual(p);
    } finally {
      if (ins === undefined) st.doc.header.delete('$INSBASE');
      else st.doc.header.set('$INSBASE', ins);
      if (ts === undefined) st.doc.header.delete('$TEXTSIZE');
      else st.doc.header.set('$TEXTSIZE', ts);
    }
  });
});
