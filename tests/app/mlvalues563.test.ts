// @vitest-environment jsdom
/**
 * 563차: 다중 지시선 스타일의 문자 높이·화살촉 크기 글 — 전에는 디자인센터 설명(designcenter.ts mleaderStyle 갈래)과
 * MLEADERSTYLE 관리자 설명(annot2-leader.ts)이 둘 다 날 값(`${s.textHeight}`·`${s.arrowSize}`)이라 0.1 + 0.2 같은 부동소수 값이
 * 「0.30000000000000004」, 1/3이 「0.3333333333333333」으로 보였다(562차 시험은 두 화면이 서로 같은지만 봐 날 값끼리 같아 셈 0).
 * 같은 뜻의 값(문자 높이·화살표 크기)을 보이는 이웃 관리자 — 치수 스타일 관리자 설명(dimstyle.ts show — 소수 여섯째에서 자르고 꼬리 0을 뺌,
 * 562차가 디자인센터의 DIMTXT·DIMASZ를 맞춘 꼴) — 과 같은 수 글이어야 한다. 셋 다 도면 단위(LUNITS·LUPREC)를 따르지 않는다(LUPREC 0 벌).
 * 같은 값을 치수 스타일 DIMTXT·DIMASZ에도 넣고 세 화면 글을 견준다. 가드: 끝이 있는 값(2.5·0.18)은 전에도 같은 글.
 * 화면·명령행·엔진·글꼴은 가짜(562차 dcvalues562 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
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
  /** 다중 지시선 문자 높이 = 치수 스타일 DIMTXT */
  text: number;
  /** 다중 지시선 화살촉 크기 = 치수 스타일 DIMASZ */
  arrow: number;
}
const CASES: Case[] = [
  { name: '끝없는 소수(1/3 · 0.1 + 0.2) — 십진 LUPREC 4', lunits: 2, luprec: 4, text: 1 / 3, arrow: 0.1 + 0.2 },
  { name: '끝없는 소수(2/3 · 1.1 × 3) — 십진 LUPREC 0', lunits: 2, luprec: 0, text: 2 / 3, arrow: 1.1 * 3 },
  { name: '가드 — 끝이 있는 값(2.5 · 0.18, 전에도 같음)', lunits: 2, luprec: 4, text: 2.5, arrow: 0.18 },
];

/** 도면 단위 헤더와 같은 값(새 도면의 치수·다중 지시선 스타일 모두 — 관리자가 처음 고른 것이 어느 것이든 같은 값) */
function prepare(doc: CadDocument, c: Case): void {
  doc.header.set('$LUNITS', c.lunits);
  doc.header.set('$LUPREC', c.luprec);
  for (const s of doc.dimStyles.values()) Object.assign(s.vars, { DIMTXT: c.text, DIMASZ: c.arrow });
  for (const o of doc.objects.values()) if (o.type === 'MLEADERSTYLE') Object.assign(o, { textHeight: c.text, arrowSize: c.arrow });
}

function app(c: Case) {
  const h = makeApp((doc) => prepare(doc, c));
  registerDimStyleCommands(h.app);
  registerAnnot2Leader(h.app);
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

/** 문자 높이·화살촉(화살표) 크기 글 한 쌍 */
interface Pair {
  text: string;
  arrow: string;
}

/** 디자인센터: 도면 줄 → 「다중 지시선 스타일」 종류 줄 → Standard 줄의 설명(.d) */
async function centerPair(h: Harness): Promise<Pair> {
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
  const docNode = () => document.querySelector<HTMLElement>('.dc-tree .n:not(.k)');
  if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
  const kind = await vi.waitFor(() => {
    const k = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === '다중 지시선 스타일');
    expect(k, '디자인센터 「다중 지시선 스타일」 종류 줄(시험 전제)').toBeTruthy();
    return k!;
  });
  kind.click();
  const m = await vi.waitFor(() => {
    const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-row')].find((x) => x.querySelector('[translate="no"]')?.textContent === 'Standard');
    const d = r?.querySelector('.d')?.textContent ?? '';
    const x = /^문자 높이 (\S+) · 화살촉 (\S+)$/.exec(d);
    expect(x, `디자인센터 다중 지시선 스타일 Standard 설명(시험 전제): ${d}`).toBeTruthy();
    return x!;
  });
  await h.app.run('ADCCLOSE');
  return { text: m[1]!, arrow: m[2]! };
}

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);
/** 관리자를 열고 맨 위 상자 글에서 정규식으로(마감 안 조건 기다림 — 공용 규칙 13번) */
async function managerPair(h: Harness, cmd: string, re: RegExp): Promise<Pair> {
  void h.app.run(cmd);
  const m = await vi.waitFor(() => {
    const t = lastBack()?.textContent ?? '';
    const x = re.exec(t);
    expect(x, `${cmd} 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
    return x!;
  });
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  h.app.cancel(true);
  await settle();
  return { text: m[1]!, arrow: m[2]! };
}

const LABEL: Record<keyof Pair, string> = { text: '문자 높이', arrow: '화살촉 크기' };

describe('다중 지시선 스타일의 문자 높이·화살촉 크기 글 — 이웃 치수 스타일 관리자와 같은 수 꼴(563차)', () => {
  it('디자인센터 설명·MLEADERSTYLE 관리자 설명이 같은 값의 치수 스타일 관리자 글(소수 여섯째)과 같음 — 끝없는 소수 두 벌, 가드 끝이 있는 값', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const h = app(c);
      const dim = await managerPair(h, 'DIMSTYLE', /문자 높이 (\S+), 화살표 크기 (\S+), 전체 축척/);
      // 기준 꼴(시험 전제): 치수 스타일 관리자는 소수 여섯째에서 자르고 꼬리 0을 뺀다
      expect(dim, `${c.name}: 치수 스타일 관리자(시험 전제)`).toEqual({ text: String(+c.text.toFixed(6)), arrow: String(+c.arrow.toFixed(6)) });
      const center = await centerPair(h);
      const ml = await managerPair(h, 'MLEADERSTYLE', /문자 높이 (\S+), 화살촉 크기 (\S+),/);
      n++;
      for (const k of Object.keys(LABEL) as (keyof Pair)[]) {
        if (center[k] !== dim[k]) bad.push(`${c.name}: 디자인센터 ${LABEL[k]} 「${center[k]}」 ≠ 치수 스타일 관리자 「${dim[k]}」`);
        if (ml[k] !== dim[k]) bad.push(`${c.name}: MLEADERSTYLE 관리자 ${LABEL[k]} 「${ml[k]}」 ≠ 치수 스타일 관리자 「${dim[k]}」`);
      }
    }
    expect(n).toBe(3);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
