// @vitest-environment jsdom
/**
 * 566차: 해치 무늬 축척 글 — -HATCHEDIT 축척 물음 기본값 `<${c.scale}>`(hatchedit.ts)와 HATCH 「현재 설정 … 축척 = ${s.scale}」(hatchcmd.ts)는
 * 날 값이라 끝없는 소수 축척(파일의 $HPSCALE·해치 축척 1/3·0.1 + 0.2)이 「0.3333333333333333」·「0.30000000000000004」로 보인다(셈 4 — 두 값 × 두 자리).
 * 같은 뜻(무늬 축척 — 단위 없는 비율)을 보이는 이웃: -HATCH 축척 물음 기본값(dashcmds-hatch.ts `fmt4` — 소수 넷째, 끝 0 남김)·
 * LIST(inquiry.ts `toFixed(4)`)·대화 상자 숫자 칸(날 값 — 564차 결정 거리 「보이는 글 ↔ 저장 값」 꼴).
 * 결정 거리(이 차수는 고치지 않고 셈을 굳힘): 명령행 이웃 꼴(소수 넷째 끝 0 남김)을 따르면 끝이 있는 값도 「1」→「1.0000」으로 바뀌고,
 * 끝이 있는 값을 그대로 두는 끝 0 뺀 소수 넷째(`+toFixed(4)` — MLEADER 연결선·-HATCH 선 각도 물음 꼴)는 같은 뜻 이웃에 없는 꼴이다.
 * 고칠 꼴이 정해지면 셈 4를 0으로 바꾼다.
 * 가드: 끝이 있는 값 1·2.5는 두 자리 모두 「1」·「2.5」(이웃 -HATCH는 「1.0000」·「2.5000」).
 * (나) 셈만: 치수 스타일에 DIMTXT·DIMASZ가 없을 때 디자인센터 설명 ↔ 치수 스타일 관리자 설명 글.
 * 화면·명령행·엔진·글꼴은 가짜(565차 dimscale565·226차 units226 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { CadDocument, Entity, HatchEntity, HatchPath } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { packBulge } from '../../src/core/lwpoly';
import { createHatch } from '../../src/edit/hatch';
import { registerHatchCommands } from '../../src/app/hatchcmd';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerHatchEditCommands } from '../../src/app/hatchedit';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터·관리자 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(dimscale565 꼴) */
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

async function type(h: RealApp, inputs: string[]): Promise<void> {
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

/** 지금 물음이 `<머리> <기본값>:`이면 기본값 글(아니면 시험 전제 실패) */
function promptDefault(h: RealApp, head: string): string {
  const p = h.cmd.prompt;
  const m = new RegExp(`^${head} <(.*)>:$`).exec(p);
  expect(m, `물음(시험 전제): ${p}`).toBeTruthy();
  return m![1]!;
}

/** 사각형 (0,0)–(10,10) 경로(units226 꼴) */
const square: HatchPath = {
  flags: 3,
  polyline: {
    closed: true,
    verts: packBulge([
      { x: 0, y: 0, bulge: 0 },
      { x: 10, y: 0, bulge: 0 },
      { x: 10, y: 10, bulge: 0 },
      { x: 0, y: 10, bulge: 0 },
    ]),
  },
};

interface Case {
  name: string;
  scale: number;
  /** 끝이 있는 값이면 두 자리가 보이는 글(가드), 끝없는 소수면 null */
  want: string | null;
  /** 이웃 -HATCH 축척 물음 기본값(fmt4 — 시험 전제) */
  dash: string;
}
const CASES: Case[] = [
  { name: '끝없는 소수 1/3', scale: 1 / 3, want: null, dash: '0.3333' },
  { name: '부동소수 0.1 + 0.2', scale: 0.1 + 0.2, want: null, dash: '0.3000' },
  { name: '가드 — 끝이 있는 값 1', scale: 1, want: '1', dash: '1.0000' },
  { name: '가드 — 끝이 있는 값 2.5', scale: 2.5, want: '2.5', dash: '2.5000' },
];
/** 소수 다섯째 넘는 자리 = 날 값(이웃 -HATCH·LIST는 소수 넷째) */
const RAW = /\.\d{5,}/;

/** HATCH 시작에 찍는 「현재 설정: 무늬 = …, 축척 = …, 각도 = …」의 축척 글 */
async function hatchStatus(h: RealApp): Promise<string> {
  const from = h.cmd.lines.length;
  void h.app.run('HATCH');
  await settle();
  const line = h.cmd.lines
    .slice(from)
    .map((l) => l.text)
    .find((t) => t.startsWith('현재 설정: 무늬 = '));
  const m = /^현재 설정: 무늬 = [^,]+, 축척 = (.*?), 각도 = /.exec(line ?? '');
  expect(m, `HATCH 현재 설정 줄(시험 전제): ${line}`).toBeTruthy();
  h.app.cancel(true);
  await settle();
  return m![1]!;
}

/** -HATCH 특성(P) → 무늬 이름 ANSI31 → 「패턴 축척 지정 <…>:」의 기본값 글 */
async function dashDefault(h: RealApp): Promise<string> {
  void h.app.run('-HATCH');
  await settle();
  await type(h, ['P', 'ANSI31']);
  const d = promptDefault(h, '패턴 축척 지정');
  h.app.cancel(true);
  await settle();
  return d;
}

/** 그 축척의 ANSI31 해치 하나를 고르고 -HATCHEDIT 옵션 Enter → 무늬 이름 Enter → 「무늬에 대한 축척 지정 <…>:」의 기본값 글 */
async function editDefault(h: RealApp, scale: number): Promise<string> {
  const made = { ...createHatch(h.doc, [square], { pattern: 'ANSI31', scale }), handle: h.st.session.newHandle(), owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle } as Entity;
  h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: made }] });
  h.st.selection.add(made.handle);
  expect((h.doc.entityIndex.get(made.handle) as HatchEntity).patternScale, '해치 축척(시험 전제)').toBe(scale);
  void h.app.run('-HATCHEDIT');
  await settle();
  await type(h, ['', '']);
  const d = promptDefault(h, '무늬에 대한 축척 지정');
  h.app.cancel(true);
  await settle();
  return d;
}

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);

describe('해치 무늬 축척 글 — HATCHEDIT 물음 기본값·HATCH 현재 설정(566차)', () => {
  it('셈 — 끝없는 소수 축척(1/3·0.1 + 0.2)이 두 자리에서 날 값(결정 거리 — 셈 4를 굳힘), 가드 끝이 있는 값 1·2.5, 이웃 -HATCH 꼴', async () => {
    const raw: string[] = [];
    const bad: string[] = [];
    const rows: string[] = [];
    for (const c of CASES) {
      const h = app((doc) => doc.header.set('$HPSCALE', c.scale), registerHatchCommands, registerDashHatchCommands, registerHatchEditCommands);
      const status = await hatchStatus(h);
      const dash = await dashDefault(h);
      const edit = await editDefault(h, c.scale);
      rows.push(`${c.name}: HATCHEDIT 「${edit}」 · HATCH 현재 설정 「${status}」 · -HATCH 「${dash}」`);
      if (c.want === null) {
        if (RAW.test(edit)) raw.push(`${c.name}: -HATCHEDIT 축척 물음 기본값 날 값 「${edit}」`);
        if (RAW.test(status)) raw.push(`${c.name}: HATCH 현재 설정 축척 날 값 「${status}」`);
      } else {
        if (edit !== c.want) bad.push(`${c.name}: -HATCHEDIT 축척 물음 기본값 「${edit}」 ≠ 「${c.want}」`);
        if (status !== c.want) bad.push(`${c.name}: HATCH 현재 설정 축척 「${status}」 ≠ 「${c.want}」`);
      }
      if (dash !== c.dash) bad.push(`${c.name}: -HATCH 축척 물음 기본값 「${dash}」 ≠ 「${c.dash}」(이웃 꼴 — 시험 전제)`);
    }
    const seen = `\n— 본 글 —\n${rows.join('\n')}`;
    expect(rows).toHaveLength(CASES.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}${seen}`).toEqual([]);
    // 결정 거리 셈(두 값 × 두 자리): 고칠 꼴(① -HATCH·LIST 꼴 소수 넷째 끝 0 남김 ② 끝 0 뺀 소수 넷째)이 정해지면 0으로
    expect(raw, `날 값 자리 ${raw.length}\n${raw.join('\n')}${seen}`).toHaveLength(4);
  });

  it('(나) 셈만 — DIMTXT·DIMASZ가 없는 치수 스타일: 디자인센터 설명 ↔ 치수 스타일 관리자 설명', async () => {
    const h = app(
      (doc) => {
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
    const center = await vi.waitFor(() => {
      const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-row')].find((x) => x.querySelector('[translate="no"]')?.textContent === name);
      const d = r?.querySelector('.d')?.textContent ?? '';
      const x = /^DIMSCALE \S+ · DIMTXT (\S+) · DIMASZ (\S+)/.exec(d);
      expect(x, `디자인센터 치수 스타일 ${name} 설명(시험 전제): ${d}`).toBeTruthy();
      return [x![1]!, x![2]!];
    });
    await h.app.run('ADCCLOSE');
    void h.app.run('DIMSTYLE');
    const manager = await vi.waitFor(() => {
      const t = lastBack()?.textContent ?? '';
      const x = /문자 높이 ([^,]*), 화살표 크기 ([^,]*), 전체 축척 /.exec(t);
      expect(x, `DIMSTYLE 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
      return [x![1]!, x![2]!];
    });
    // 셈(566차 — 그때 디자인센터는 값이 없음을 「-」로, 관리자는 앱 기본값 0.18(DIM_VAR_DEFAULTS)을 보였다).
    // 669차(사용자 결정 12-10 「오토캐드와 같은 방향으로」): 디자인센터도 관리자와 같은 셈 한 곳(styleVars)이라 기대만 새 동작으로 —
    // 미터식 2.5로 가를지(MEASUREMENT)는 그리기·저장까지 바뀌는 리드 결정 거리(tests/app/acadvalues669.test.ts)
    expect({ measurement: h.doc.header.get('$MEASUREMENT'), center, manager }).toEqual({ measurement: 1, center: ['0.18', '0.18'], manager: ['0.18', '0.18'] });
  });
});
