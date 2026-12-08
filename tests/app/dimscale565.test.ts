// @vitest-environment jsdom
/**
 * 565차: 디자인센터 치수 스타일 설명의 DIMSCALE(전체 축척) 글 — 전에는 날 값 그대로(`${v.DIMSCALE ?? 1}`)라 1/3이 「0.3333333333333333」,
 * 0.1 + 0.2가 「0.30000000000000004」로 보여, 같은 스타일을 보이는 치수 스타일 관리자 설명(dimstyle.ts show — 소수 여섯째에서 자르고 꼬리 0을 뺌)의
 * 「전체 축척 0.333333」과 달랐다(562차가 같은 줄의 DIMTXT·DIMASZ는 맞추고 DIMSCALE만 셈으로 남김 — dcvalues562).
 * DIMSCALE은 단위 없는 비율이라 도면 단위(LUNITS·LUPREC) 꼴로 쓰지 않는다(417차 판단 — 564차가 읽음: 날 값을 두라는 결정이 아님) —
 * 관리자 꼴(소수 여섯째)과 같게 하고 도면 단위는 따르지 않는다(십진 LUPREC 0·건축 도면에서도 같은 수 글).
 * 가드: 끝이 있는 값(1·2.5)은 전에도 같은 글, DIMSCALE이 없는 스타일은 두 화면 모두 「1」(디자인센터 `?? 1` ↔ 관리자 기본값 1 — 전에도 같은 글).
 * 화면·명령행·엔진·글꼴은 가짜(562차 dcvalues562 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터·관리자 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(dcvalues562 꼴) */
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

interface Case {
  name: string;
  lunits: number;
  luprec: number;
  /** undefined면 스타일에서 DIMSCALE을 지운다 */
  dimscale: number | undefined;
  /** 관리자 설명이 보이는 글(시험 전제) */
  want: string;
}
const CASES: Case[] = [
  { name: '끝없는 소수 1/3 — 십진 LUPREC 0', lunits: 2, luprec: 0, dimscale: 1 / 3, want: '0.333333' },
  { name: '부동소수 0.1 + 0.2 — 건축(1/16")', lunits: 4, luprec: 4, dimscale: 0.1 + 0.2, want: '0.3' },
  { name: '가드 — 끝이 있는 값 1(전에도 같음)', lunits: 2, luprec: 4, dimscale: 1, want: '1' },
  { name: '가드 — 끝이 있는 값 2.5(전에도 같음)', lunits: 2, luprec: 4, dimscale: 2.5, want: '2.5' },
  { name: '가드 — DIMSCALE 없음(기본 1 — 전에도 같음)', lunits: 2, luprec: 4, dimscale: undefined, want: '1' },
];

/** 도면 단위 헤더와 DIMSCALE(새 도면의 치수 스타일 모두 — 관리자가 처음 고른 것이 어느 것이든 같은 값) */
function prepare(doc: CadDocument, c: Case): void {
  doc.header.set('$LUNITS', c.lunits);
  doc.header.set('$LUPREC', c.luprec);
  for (const s of doc.dimStyles.values()) {
    if (c.dimscale === undefined) Reflect.deleteProperty(s.vars, 'DIMSCALE');
    else Object.assign(s.vars, { DIMSCALE: c.dimscale });
  }
}

function app(c: Case) {
  const h = makeApp((doc) => prepare(doc, c));
  registerDimStyleCommands(h.app);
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

/** 디자인센터: 도면 줄 → 「치수 스타일」 종류 줄 → 현재 치수 스타일 이름 줄의 설명(.d)에서 DIMSCALE 글 */
async function centerScale(h: Harness): Promise<string> {
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
  const docNode = () => document.querySelector<HTMLElement>('.dc-tree .n:not(.k)');
  if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
  const name = String(h.doc.header.get('$DIMSTYLE'));
  const kind = await vi.waitFor(() => {
    const k = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === '치수 스타일');
    expect(k, '디자인센터 「치수 스타일」 종류 줄(시험 전제)').toBeTruthy();
    return k!;
  });
  kind.click();
  const m = await vi.waitFor(() => {
    const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-row')].find((x) => x.querySelector('[translate="no"]')?.textContent === name);
    const d = r?.querySelector('.d')?.textContent ?? '';
    const x = /^DIMSCALE (\S+) · DIMTXT /.exec(d);
    expect(x, `디자인센터 치수 스타일 ${name} 설명(시험 전제): ${d}`).toBeTruthy();
    return x!;
  });
  await h.app.run('ADCCLOSE');
  return m[1]!;
}

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);
/** 치수 스타일 관리자 설명의 「전체 축척」 글(마감 안 조건 기다림 — 공용 규칙 13번; 비어 있어도 잡게 줄 끝까지) */
async function managerScale(h: Harness): Promise<string> {
  void h.app.run('DIMSTYLE');
  const m = await vi.waitFor(() => {
    const t = lastBack()?.textContent ?? '';
    const x = /화살표 크기 \S+, 전체 축척 ([^\n]*)\n/.exec(t);
    expect(x, `DIMSTYLE 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
    return x!;
  });
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  h.app.cancel(true);
  await settle();
  return m[1]!;
}

describe('디자인센터 치수 스타일 설명의 DIMSCALE 글 — 치수 스타일 관리자 「전체 축척」과 같음(565차)', () => {
  it('끝없는 소수 DIMSCALE(1/3·0.1 + 0.2)이 관리자 설명과 같은 소수 여섯째 글(십진 LUPREC 0·건축), 가드 끝이 있는 값·DIMSCALE 없음', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const h = app(c);
      expect(h.doc.dimStyles.size, '치수 스타일(시험 전제)').toBeGreaterThan(0);
      for (const s of h.doc.dimStyles.values()) expect(s.vars.DIMSCALE, `${c.name}: 스타일 DIMSCALE(시험 전제)`).toBe(c.dimscale);
      const center = await centerScale(h);
      const mgr = await managerScale(h);
      n++;
      if (mgr !== c.want) bad.push(`${c.name}: 관리자 전체 축척 「${mgr}」 ≠ 바라는 「${c.want}」`);
      if (center !== mgr) bad.push(`${c.name}: 디자인센터 DIMSCALE 「${center}」 ≠ 관리자 전체 축척 「${mgr}」`);
    }
    expect(n).toBe(CASES.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
