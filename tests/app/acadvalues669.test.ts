// @vitest-environment jsdom
/**
 * 669차 — 사용자 결정 12-10 「오토캐드와 같은 방향으로」: 566차 옛 결정 거리(진짜 App).
 *
 * ② 치수 스타일에 DIMTXT·DIMASZ가 없을 때 디자인센터 설명은 「-」, 치수 스타일 관리자 설명은 앱 기본값 0.18이었다(566차 셈).
 *    AutoCAD 치수 스타일은 모든 변수에 값이 있다(AutoCAD 원칙 — 문장 없음). 값이 없는 변수는 관리자·편집 커널·DWG 저장이 모두
 *    `styleVars`(기본값 표)로 풀어 쓰므로, 디자인센터도 같은 셈 한 곳으로 같은 글을 보인다.
 *    MEASUREMENT(DIMTXT 도움말 「Initial value: 0.1800 (imperial) or 2.5000 (metric)」)로 기본값을 가를지는 그리기·저장까지 바뀌는
 *    리드 결정 거리라 이 차수는 두 단위 모두 지금 기본값으로 같음만 본다.
 *
 * ③ 563차 결정 거리 — -STYLE ? 목록 높이·높이 물음 기본값이 소수 넷째 고정(fmt4)이었다. AutoCAD LUPREC 「Sets the display precision
 *    for linear units and coordinates.」 — 문자 높이는 길이 값이라 이웃 TEXT 높이 물음(formatLength)과 같은 LUNITS·LUPREC 꼴.
 *    폭 비율(단위 없는 비율)은 그대로 소수 넷째. STYLE 대화 상자 높이 칸(입력 칸 — 소수 여섯째)은 저장 값을 지키려 그대로.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { CadDocument } from '../../src/core/model';
import { formatLength } from '../../src/core/units';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터·관리자 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(hatchscale566 꼴) */
const undo: (() => void)[] = [];
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const had = Object.getOwnPropertyDescriptor(proto, 'getContext');
  Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: () => null });
  undo.push(() => (had ? Object.defineProperty(proto, 'getContext', had) : Reflect.deleteProperty(proto, 'getContext')));
});
afterAll(() => {
  for (const f of undo.splice(0)) f();
});

/** 시험이 끝난 뒤 명령·상자·디자인센터를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

function app(setup: (doc: CadDocument) => void, ...regs: ((a: App) => void)[]): RealApp {
  const h = makeApp(setup);
  for (const r of regs) r(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  cleanups.push(() => {
    void h.app.run('ADCCLOSE');
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return h;
}

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);

/** 디자인센터 「치수 스타일」에서 지금 치수 스타일 줄 설명의 DIMTXT·DIMASZ 글 */
async function centerText(h: RealApp, name: string): Promise<[string, string]> {
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
  const docNode = () => document.querySelector<HTMLElement>('.dc-tree .n:not(.k)');
  if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
  const kind = await vi.waitFor(() => {
    const k = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === '치수 스타일');
    expect(k, '디자인센터 「치수 스타일」 종류 줄(시험 전제)').toBeTruthy();
    return k!;
  });
  kind.click();
  const got = await vi.waitFor(() => {
    const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-row')].find((x) => x.querySelector('[translate="no"]')?.textContent === name);
    const d = r?.querySelector('.d')?.textContent ?? '';
    const x = /^DIMSCALE \S+ · DIMTXT (\S+) · DIMASZ (\S+)/.exec(d);
    expect(x, `디자인센터 치수 스타일 ${name} 설명(시험 전제): ${d}`).toBeTruthy();
    return [x![1]!, x![2]!] as [string, string];
  });
  await h.app.run('ADCCLOSE');
  return got;
}

/** 치수 스타일 관리자(DIMSTYLE) 설명의 문자 높이·화살표 크기 글 */
async function managerText(h: RealApp): Promise<[string, string]> {
  void h.app.run('DIMSTYLE');
  return vi.waitFor(() => {
    const t = lastBack()?.textContent ?? '';
    const x = /문자 높이 ([^,]*), 화살표 크기 ([^,]*), 전체 축척 /.exec(t);
    expect(x, `DIMSTYLE 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
    return [x![1]!, x![2]!] as [string, string];
  });
}

interface DimCase {
  name: string;
  /** 머리말 $MEASUREMENT(0 영국식·1 미터식) */
  measurement: 0 | 1;
  /** 모든 치수 스타일에서 DIMTXT·DIMASZ를 지움 */
  drop: boolean;
  /** 두 화면이 함께 보일 글 [DIMTXT, DIMASZ] */
  want: [string, string];
}
const DIM_CASES: DimCase[] = [
  { name: '미터식 도면 — 스타일에 값 없음', measurement: 1, drop: true, want: ['0.18', '0.18'] },
  { name: '영국식 도면 — 스타일에 값 없음', measurement: 0, drop: true, want: ['0.18', '0.18'] },
  { name: '가드 — 스타일에 값 있음(ISO-25 2.5)', measurement: 1, drop: false, want: ['2.5', '2.5'] },
];

describe('② 치수 스타일의 빈 DIMTXT·DIMASZ — 디자인센터 ↔ 치수 스타일 관리자 같은 셈(669차)', () => {
  it('두 단위 도면 × 두 화면: 값이 없으면 두 화면 모두 관리자 기본값(같은 셈 한 곳), 값이 있으면 그 값(가드)', async () => {
    const bad: string[] = [];
    const rows: string[] = [];
    for (const c of DIM_CASES) {
      const h = app(
        (doc) => {
          doc.header.set('$MEASUREMENT', c.measurement);
          if (c.drop)
            for (const s of doc.dimStyles.values()) {
              Reflect.deleteProperty(s.vars, 'DIMTXT');
              Reflect.deleteProperty(s.vars, 'DIMASZ');
            }
        },
        registerDimStyleCommands,
        registerDesignCenterCommands,
      );
      expect(h.doc.dimStyles.size, '치수 스타일(시험 전제)').toBeGreaterThan(0);
      const name = String(h.doc.header.get('$DIMSTYLE'));
      const center = await centerText(h, name);
      const manager = await managerText(h);
      rows.push(`${c.name}: 디자인센터 ${center.join(' / ')} · 관리자 ${manager.join(' / ')}`);
      for (const [i, v] of ['DIMTXT', 'DIMASZ'].entries()) {
        if (center[i] !== c.want[i]) bad.push(`${c.name}: 디자인센터 ${v} 「${center[i]}」 ≠ 「${c.want[i]}」`);
        if (manager[i] !== c.want[i]) bad.push(`${c.name}: 관리자 ${v} 「${manager[i]}」 ≠ 「${c.want[i]}」`);
      }
      for (const f of cleanups.splice(0)) f();
      await settle();
    }
    expect(rows).toHaveLength(DIM_CASES.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 글 —\n${rows.join('\n')}`).toEqual([]);
  });
});

async function type(h: RealApp, inputs: string[]): Promise<void> {
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

interface StyleCase {
  name: string;
  lunits: number;
  luprec: number;
  /** -STYLE 두 자리가 보일 높이 2.5의 글 */
  want: string;
}
const STYLE_CASES: StyleCase[] = [
  { name: '십진 LUPREC 2', lunits: 2, luprec: 2, want: '2.50' },
  // 건축 꼴은 TEXT 높이 물음과 같은 셈(formatLength)으로 — 소수 넷째 「2.5000」이 아니어야 시험이 뜻이 있다(아래 전제)
  { name: '건축 LUNITS 4', lunits: 4, luprec: 4, want: formatLength(2.5, { lunits: 4, luprec: 4 }) },
  { name: '가드 — 십진 LUPREC 4(처음 값)', lunits: 2, luprec: 4, want: '2.5000' },
];
/** 폭 비율은 단위 없는 비율 — 단위 꼴과 상관없이 소수 넷째(가드) */
const WIDTH = '1.0000';

describe('③ -STYLE 문자 높이 — LUNITS·LUPREC 꼴(669차)', () => {
  it('? 목록 높이·높이 물음 기본값이 TEXT 높이 물음과 같은 길이 꼴, 폭 비율은 소수 넷째 그대로', async () => {
    expect(STYLE_CASES[1]!.want, '건축 꼴(시험 전제)').not.toBe('2.5000');
    const bad: string[] = [];
    const rows: string[] = [];
    for (const c of STYLE_CASES) {
      const h = app(
        (doc) => {
          doc.header.set('$LUNITS', c.lunits);
          doc.header.set('$LUPREC', c.luprec);
          for (const s of doc.textStyles.values()) s.height = 2.5;
        },
        registerDashTableCommands,
      );
      expect([h.st.units.lunits, h.st.units.luprec], '도면 단위(시험 전제)').toEqual([c.lunits, c.luprec]);
      const from = h.cmd.lines.length;
      void h.app.run('-STYLE');
      await settle();
      await type(h, ['?', '']);
      const list = h.cmd.lines
        .slice(from)
        .map((l) => /높이: (.*?) +폭 비율: (\S+)/.exec(l.text))
        .filter((m): m is RegExpExecArray => !!m);
      expect(list.length, '-STYLE ? 목록 줄(시험 전제)').toBeGreaterThan(0);
      await type(h, ['', '']);
      const m = /^문자 높이 지정 또는 \[주석\(A\)\] <(.*)>:$/.exec(h.cmd.prompt);
      expect(m, `높이 물음(시험 전제): ${h.cmd.prompt}`).toBeTruthy();
      const ask = m![1]!;
      h.app.cancel(true);
      await settle();
      rows.push(`${c.name}: ? 목록 ${list.map((x) => `${x[1]}/${x[2]}`).join(', ')} · 물음 기본값 ${ask}`);
      for (const x of list) {
        if (x[1] !== c.want) bad.push(`${c.name}: ? 목록 높이 「${x[1]}」 ≠ 「${c.want}」`);
        if (x[2] !== WIDTH) bad.push(`${c.name}: ? 목록 폭 비율 「${x[2]}」 ≠ 「${WIDTH}」(가드)`);
      }
      if (ask !== c.want) bad.push(`${c.name}: 높이 물음 기본값 「${ask}」 ≠ 「${c.want}」`);
      for (const f of cleanups.splice(0)) f();
      await settle();
    }
    expect(rows).toHaveLength(STYLE_CASES.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 글 —\n${rows.join('\n')}`).toEqual([]);
  });
});
