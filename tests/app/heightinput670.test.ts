// @vitest-environment jsdom
/**
 * 670차 — 리드가 정함(669차 다음 후보 ⓐ): 문자 높이 물음의 길이 단위 꼴 입력(진짜 App).
 *
 * 669차가 -STYLE 높이 물음 기본값을 도면 길이 꼴(formatLength — 건축 단위면 0'-2 1/2")로 바꿨는데, 입력은 `Number(r.text)`라
 * 그 꼴(0'-3"·3"·분수 1/2)을 친 사용자는 「0 이상의 높이가 필요합니다.」를 받았다. 이웃 TEXT 높이 물음(textedit/commands.ts
 * askLength)도 `parseFloat`라 0'-3"는 거절, 1'은 1, 1/2는 1로 읽었다.
 * AutoLISP getdist 도움말 「The user can also specify a distance by entering a number in the AutoCAD current distance units
 * format.」 — 길이 물음은 지금 단위 꼴(건축 = 피트-인치)을 받는다. 두 물음은 앱의 다른 길이 물음(383차)과 같은 읽기 한 곳
 * `parseLength`(피트-인치·분수·지수, 유한한 값만)를 지난다.
 * 십진 도면에서 피트-인치 입력을 받을지는 앱 모든 길이 물음의 383차 규칙이라 이 시험은 본 값만 적는다(결정 거리 — 단언 없음).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { CadDocument } from '../../src/core/model';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 명령을 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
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
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  return h;
}

async function type(h: RealApp, inputs: string[]): Promise<void> {
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

/** 지금 문자 스타일 */
function curStyle(h: RealApp) {
  const n = String(h.doc.header.get('$TEXTSTYLE') ?? 'Standard').toLowerCase();
  return [...h.doc.textStyles.values()].find((s) => s.name.toLowerCase() === n);
}

interface Case {
  name: string;
  input: string;
  /** 받아야 할 높이 — null이면 본 값만 적음(결정 거리) */
  want: number | null;
}

const REJECT = '거절';

/** -STYLE 지금 스타일: 이름·글꼴 Enter → 높이 물음에 input → 남은 물음 Enter → 스타일 높이(높이 물음이 다시 나오면 거절) */
async function styleHeight(h: RealApp, input: string): Promise<number | typeof REJECT> {
  const from = h.cmd.lines.length;
  void h.app.run('-STYLE');
  await settle();
  await type(h, ['', '']);
  expect(h.cmd.prompt, '-STYLE 높이 물음(시험 전제)').toMatch(/^문자 높이 지정 또는 \[주석\(A\)\] </);
  await type(h, [input]);
  if (!/^폭 비율 지정/.test(h.cmd.prompt)) {
    h.app.cancel(true);
    await settle();
    return REJECT;
  }
  const done = () => h.cmd.lines.slice(from).some((l) => /이제 현재 문자 스타일입니다/.test(l.text));
  // 남은 물음(폭 비율·기울기·반대로·거꾸로·수직)마다 Enter — 끝난 뒤에는 치지 않는다(Enter = 직전 명령 다시)
  for (let i = 0; i < 8 && !done(); i++) await type(h, ['']);
  expect(done(), '-STYLE 끝(시험 전제)').toBe(true);
  return curStyle(h)!.height;
}

/** TEXT: 시작점 → 높이 물음에 input → 회전 물음이 나오면 받은 높이($TEXTSIZE), 높이 물음이 다시 나오면 거절 */
async function textHeight(h: RealApp, input: string): Promise<number | typeof REJECT> {
  void h.app.run('TEXT');
  await settle();
  await type(h, ['0,0']);
  expect(h.cmd.prompt, 'TEXT 높이 물음(시험 전제)').toMatch(/^높이 지정 </);
  await type(h, [input]);
  const got = /^문자의 회전 각도 지정/.test(h.cmd.prompt) ? Number(h.doc.header.get('$TEXTSIZE')) : REJECT;
  h.app.cancel(true);
  await settle();
  return got;
}

const STYLE_ARCH: Case[] = [
  { name: `0'-3"`, input: `0'-3"`, want: 3 },
  { name: '3"', input: '3"', want: 3 },
  { name: '분수 1/2', input: '1/2', want: 0.5 },
  { name: '3(가드)', input: '3', want: 3 },
  { name: '2.5(가드)', input: '2.5', want: 2.5 },
  { name: 'Enter — 기본값 그대로(가드)', input: '', want: 2.5 },
];
const STYLE_DEC: Case[] = [
  { name: '3(가드)', input: '3', want: 3 },
  { name: '2.5(가드)', input: '2.5', want: 2.5 },
  { name: 'Enter — 기본값 그대로(가드)', input: '', want: 2.5 },
  { name: `0'-3" — 본 값만(결정 거리: AutoCAD는 십진 도면에서 거절)`, input: `0'-3"`, want: null },
];
const TEXT_ARCH: Case[] = [
  { name: `0'-3"`, input: `0'-3"`, want: 3 },
  { name: `1'`, input: `1'`, want: 12 },
  { name: '분수 1/2', input: '1/2', want: 0.5 },
  { name: '2.5(가드)', input: '2.5', want: 2.5 },
  { name: 'Enter — 기본값 그대로(가드)', input: '', want: 2.5 },
];
const TEXT_DEC: Case[] = [{ name: '2.5(가드)', input: '2.5', want: 2.5 }];

function judge(label: string, c: Case, got: number | typeof REJECT, bad: string[], rows: string[]): void {
  rows.push(`${label} ${c.name}: ${got}`);
  if (c.want === null) return;
  if (got === REJECT || Math.abs(got - c.want) > 1e-9) bad.push(`${label} ${c.name}: ${got} ≠ ${c.want}`);
}

describe('문자 높이 물음의 길이 단위 꼴 입력 — -STYLE·TEXT 같은 읽기 한 곳(670차)', () => {
  it('-STYLE 높이 물음: 건축 단위 피트-인치·분수 입력을 길이로 읽음, 수·Enter는 그대로(가드)', async () => {
    const bad: string[] = [];
    const rows: string[] = [];
    for (const [label, lunits, cases] of [
      ['건축 LUNITS 4', 4, STYLE_ARCH],
      ['십진 LUNITS 2', 2, STYLE_DEC],
    ] as const) {
      const h = app((doc) => {
        doc.header.set('$LUNITS', lunits);
        doc.header.set('$LUPREC', 4);
        for (const s of doc.textStyles.values()) s.height = 2.5;
      }, registerDashTableCommands);
      expect(h.st.units.lunits, '도면 단위(시험 전제)').toBe(lunits);
      for (const c of cases) {
        curStyle(h)!.height = 2.5;
        judge(label, c, await styleHeight(h, c.input), bad, rows);
      }
      for (const f of cleanups.splice(0)) f();
      await settle();
    }
    expect(rows).toHaveLength(STYLE_ARCH.length + STYLE_DEC.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });

  it('TEXT 높이 물음: 같은 읽기 — 건축 0\'-3"·1\'·1/2를 길이로, 수·Enter는 그대로(가드)', async () => {
    const bad: string[] = [];
    const rows: string[] = [];
    for (const [label, lunits, cases] of [
      ['건축 LUNITS 4', 4, TEXT_ARCH],
      ['십진 LUNITS 2', 2, TEXT_DEC],
    ] as const) {
      const h = app((doc) => {
        doc.header.set('$LUNITS', lunits);
        doc.header.set('$LUPREC', 4);
        doc.header.set('$TEXTSIZE', 2.5);
        for (const s of doc.textStyles.values()) s.height = 0;
      }, registerTextCommands);
      expect(h.st.units.lunits, '도면 단위(시험 전제)').toBe(lunits);
      for (const c of cases) {
        h.doc.header.set('$TEXTSIZE', 2.5);
        judge(label, c, await textHeight(h, c.input), bad, rows);
      }
      for (const f of cleanups.splice(0)) f();
      await settle();
    }
    expect(rows).toHaveLength(TEXT_ARCH.length + TEXT_DEC.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
