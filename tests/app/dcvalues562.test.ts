// @vitest-environment jsdom
/**
 * 562차: 디자인센터 설명의 스타일 값 글 — 전에는 날 값 그대로(`${s.height}`·`${v.DIMTXT}`·`${s.cells.data.height}`)라 0.1 + 0.2 같은 부동소수 값이
 * 「0.30000000000000004」, 1/3이 「0.3333333333333333」으로 보여, 같은 도면의 같은 값을 보이는 그 스타일 관리자 글과 달랐다 —
 * 문자 스타일 대화 상자 높이 칸(styledlg.ts — 소수 여섯째에서 자르고 꼬리 0을 뺌)·치수 스타일 관리자 설명(dimstyle.ts show — 같은 꼴)·
 * 테이블 스타일 관리자 설명(tablecmds.ts styleSummary — 소수 넷째). 넷 다 도면 단위(LUNITS·LUPREC)를 따르지 않으므로
 * (십진 LUPREC 0·건축 도면에서도 같은 수 글) 디자인센터도 도면 단위 꼴이 아니라 그 화면의 수 꼴로 보인다.
 * 가드: 다중 지시선 스타일은 관리자 설명도 날 값이라 전에도 같은 글(셈 0 — 그대로; 563차부터 둘 다 소수 여섯째 — mlvalues563), 끝이 있는 값(2.5 등)은 전에도 같은 글.
 * DIMSCALE(전체 축척)은 단위 없는 비율(417차 판단)이라 셈만 — 관리자 설명과 다른 수를 따로 센다(다음 후보).
 * 화면·명령행·엔진·글꼴은 가짜(560차 basepoint560 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
import { registerTableEditCommands } from '../../src/app/tablecmds';
import { registerTableCommands } from '../../src/app/tables';
import { cloneTableStyle, docVersionNumber, listTableStyles, tableStyleRaw } from '../../src/edit/table/style';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터·관리자 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(basepoint560 꼴) */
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

interface Units {
  lunits: number;
  luprec: number;
}
/** 스타일 값 — 문자 스타일 높이·치수 스타일 DIMTXT·DIMASZ·DIMSCALE·다중 지시선 문자 높이·화살촉·테이블 데이터 문자 높이 */
interface Vals {
  text: number;
  dimtxt: number;
  dimasz: number;
  dimscale: number;
  mlText: number;
  mlArrow: number;
  table: number;
}

/** 도면 단위 헤더와 스타일 값(새 도면의 문자·치수·다중 지시선·테이블 스타일 모두 — 관리자가 처음 고른 것이 어느 것이든 같은 값) */
function prepare(doc: CadDocument, u: Units, v: Vals): void {
  doc.header.set('$LUNITS', u.lunits);
  doc.header.set('$LUPREC', u.luprec);
  for (const s of doc.textStyles.values()) s.height = v.text;
  for (const s of doc.dimStyles.values()) Object.assign(s.vars, { DIMTXT: v.dimtxt, DIMASZ: v.dimasz, DIMSCALE: v.dimscale });
  for (const o of doc.objects.values()) if (o.type === 'MLEADERSTYLE') Object.assign(o, { textHeight: v.mlText, arrowSize: v.mlArrow });
  for (const e of listTableStyles(doc)) {
    const s = cloneTableStyle(e.style);
    s.cells.data.height = v.table;
    (e.obj as { raw?: unknown }).raw = tableStyleRaw(s, docVersionNumber(doc));
  }
}

interface Case {
  name: string;
  units: Units;
  vals: Vals;
}
const NOISY: Vals = { text: 0.1 + 0.2, dimtxt: 1 / 3, dimasz: 0.1 + 0.2, dimscale: 1 / 3, mlText: 1 / 3, mlArrow: 0.1 + 0.2, table: 1 / 3 };
const PLAIN: Vals = { text: 2.5, dimtxt: 2.5, dimasz: 1.25, dimscale: 1, mlText: 4, mlArrow: 3.5, table: 4.5 };
const CASES: Case[] = [
  { name: '십진 LUPREC 0', units: { lunits: 2, luprec: 0 }, vals: NOISY },
  { name: '건축(1/16")', units: { lunits: 4, luprec: 4 }, vals: NOISY },
  { name: '가드 — 십진 LUPREC 4, 끝이 있는 값(전에도 같음)', units: { lunits: 2, luprec: 4 }, vals: PLAIN },
];

function app(c: Case) {
  const h = makeApp((doc) => prepare(doc, c.units, c.vals));
  registerTableCommands(h.app);
  registerDimStyleCommands(h.app);
  registerAnnot2Leader(h.app);
  registerTableEditCommands(h.app);
  registerDesignCenterCommands(h.app);
  cleanups.push(() => {
    void h.app.run('ADCCLOSE');
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return h;
}
type Harness = ReturnType<typeof app>;

/** 같은 값 글 한 벌(디자인센터 설명에서 또는 관리자 화면에서 뽑음) */
interface Texts {
  text: string;
  dimtxt: string;
  dimasz: string;
  dimscale: string;
  mlText: string;
  mlArrow: string;
  table: string;
}

/** 디자인센터: 도면 줄 → 종류 줄 → 그 이름 줄의 설명(.d)에서 kind마다 정규식으로 값 글 */
async function centerTexts(h: Harness): Promise<Texts> {
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
  const docNode = () => document.querySelector<HTMLElement>('.dc-tree .n:not(.k)');
  if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
  const dimName = String(h.doc.header.get('$DIMSTYLE'));
  const row = async (label: string, name: string, re: RegExp): Promise<RegExpExecArray> => {
    const kind = await vi.waitFor(() => {
      const k = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === label);
      expect(k, `디자인센터 「${label}」 종류 줄(시험 전제)`).toBeTruthy();
      return k!;
    });
    kind.click();
    // 같은 이름(Standard)이 여러 종류에 있어 설명 꼴(정규식)로 그 종류의 줄인지 가린다
    return vi.waitFor(() => {
      const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-row')].find((x) => x.querySelector('[translate="no"]')?.textContent === name);
      const d = r?.querySelector('.d')?.textContent ?? '';
      const m = re.exec(d);
      expect(m, `디자인센터 ${label} ${name} 설명(시험 전제): ${d}`).toBeTruthy();
      return m!;
    });
  };
  const t = await row('문자 스타일', 'Standard', / · 높이 (\S+)$/);
  const d = await row('치수 스타일', dimName, /^DIMSCALE (\S+) · DIMTXT (\S+) · DIMASZ (\S+)/);
  const m = await row('다중 지시선 스타일', 'Standard', /^문자 높이 (\S+) · 화살촉 (\S+)$/);
  const b = await row('테이블 스타일', 'Standard', /데이터 문자 \S+ (\S+)$/);
  await h.app.run('ADCCLOSE');
  return { text: t[1]!, dimscale: d[1]!, dimtxt: d[2]!, dimasz: d[3]!, mlText: m[1]!, mlArrow: m[2]!, table: b[1]! };
}

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);
async function quit(h: Harness): Promise<void> {
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  h.app.cancel(true);
  await settle();
}
/** 관리자를 열고 맨 위 상자 글에서 정규식으로(마감 안 조건 기다림 — 공용 규칙 13번) */
async function managerText(h: Harness, cmd: string, re: RegExp): Promise<RegExpExecArray> {
  void h.app.run(cmd);
  const m = await vi.waitFor(() => {
    const t = lastBack()?.textContent ?? '';
    const x = re.exec(t);
    expect(x, `${cmd} 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
    return x!;
  });
  await quit(h);
  return m;
}

/** 같은 값을 보이는 관리자 화면: STYLE 높이 칸 · DIMSTYLE 설명 · MLEADERSTYLE 설명 · TABLESTYLE 설명 */
async function managerTexts(h: Harness): Promise<Texts> {
  void h.app.run('STYLE');
  const hi = await vi.waitFor(() => {
    const el = lastBack()?.querySelector<HTMLInputElement>('input[aria-label="높이"]');
    expect(el, 'STYLE 높이 칸(시험 전제)').toBeTruthy();
    return el!;
  });
  const text = hi.value;
  await quit(h);
  const d = await managerText(h, 'DIMSTYLE', /문자 높이 (\S+), 화살표 크기 (\S+), 전체 축척 (\S+)/);
  const m = await managerText(h, 'MLEADERSTYLE', /문자 높이 (\S+), 화살촉 크기 (\S+),/);
  const b = await managerText(h, 'TABLESTYLE', /데이터 \S+ (\S+) · /);
  return { text, dimtxt: d[1]!, dimasz: d[2]!, dimscale: d[3]!, mlText: m[1]!, mlArrow: m[2]!, table: b[1]! };
}

const LABEL: Record<keyof Texts, string> = {
  text: '문자 스타일 높이(STYLE 높이 칸)',
  dimtxt: 'DIMTXT(치수 스타일 관리자 문자 높이)',
  dimasz: 'DIMASZ(치수 스타일 관리자 화살표 크기)',
  dimscale: 'DIMSCALE(치수 스타일 관리자 전체 축척)',
  mlText: '다중 지시선 문자 높이(관리자)',
  mlArrow: '다중 지시선 화살촉(관리자 화살촉 크기)',
  table: '테이블 데이터 문자 높이(관리자 설명)',
};

describe('디자인센터 스타일 설명의 값 글 — 같은 값을 보이는 관리자 글과 같음(562차)', () => {
  it('문자 스타일 높이·DIMTXT·DIMASZ·다중 지시선 문자 높이·화살촉·테이블 데이터 문자 높이가 관리자 화면 글과 같음(십진 LUPREC 0·건축, 가드 끝이 있는 값) — DIMSCALE은 셈만', async () => {
    const bad: string[] = [];
    const ratio: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const h = app(c);
      expect(listTableStyles(h.doc)[0]?.style.cells.data.height, '테이블 스타일 데이터 높이(시험 전제)').toBe(c.vals.table);
      const center = await centerTexts(h);
      const mgr = await managerTexts(h);
      n++;
      for (const k of Object.keys(LABEL) as (keyof Texts)[]) {
        if (center[k] === mgr[k]) continue;
        const line = `${c.name}: ${LABEL[k]} — 디자인센터 「${center[k]}」 ≠ 「${mgr[k]}」`;
        if (k === 'dimscale') ratio.push(line);
        else bad.push(line);
      }
    }
    expect(n).toBe(3);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 562차 셈: DIMSCALE 1/3은 디자인센터 날 값 ↔ 관리자 소수 여섯째 — 단위 없는 비율(417차 판단)이라 고치지 않고 셈만(다음 후보 — 고치면 이 셈도 0으로)
    expect(ratio, `DIMSCALE 셈 ${ratio.length}\n${ratio.join('\n')}`).toHaveLength(2);
  });
});
