// @vitest-environment jsdom
/**
 * 564차: MLEADERSTYLE 관리자 설명 한 줄의 연결선 길이·축척 글 — 563차가 같은 줄의 문자 높이·화살촉 크기는 `valueText(…, 6)`
 * (소수 여섯째에서 자르고 꼬리 0을 뺌)로 맞췄지만 연결선 `${s.doglegLength}`·축척 `${s.scale}`은 날 값이라, 한 줄 안에 두 꼴이 섞여
 * 0.1 + 0.2가 「0.30000000000000004」, 1/3이 「0.3333333333333333」으로 보였다.
 * - 연결선 길이: 같은 줄 이웃 값(문자 높이 — 같은 값을 넣음)과 같은 글이어야 한다(정한 것 — 같은 설명 줄의 꼴).
 * - 축척: 단위 없는 비율 — 417차 판단(길이·각도 서식 밖, 소수 넷째·여섯째 꼴)대로 도면 단위(LUNITS·LUPREC)를 따르지 않고,
 *   같은 뜻의 값(전체 축척)을 보이는 이웃 치수 스타일 관리자 설명(dimstyle.ts show — 소수 여섯째)과 같은 글이어야 한다(DIMSCALE에 같은 값).
 * 가드: 끝이 있는 값(2.5·2)과 연결선 없음(「없음」)은 전에도 같은 글. 화면·명령행·엔진·글꼴은 가짜(563차 mlvalues563 꼴).
 * 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 관리자 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(mlvalues563 꼴) */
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

/** 시험이 끝난 뒤 명령·상자를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

interface Case {
  name: string;
  lunits: number;
  luprec: number;
  /** 다중 지시선 연결선 길이 = 같은 줄 문자 높이 */
  dogleg: number;
  /** 다중 지시선 축척 = 치수 스타일 DIMSCALE */
  scale: number;
  landing: boolean;
}
const CASES: Case[] = [
  { name: '끝없는 소수(0.1 + 0.2 · 1/3) — 십진 LUPREC 4', lunits: 2, luprec: 4, dogleg: 0.1 + 0.2, scale: 1 / 3, landing: true },
  { name: '끝없는 소수(1.1 × 3 · 2/3) — 십진 LUPREC 0', lunits: 2, luprec: 0, dogleg: 1.1 * 3, scale: 2 / 3, landing: true },
  { name: '가드 — 끝이 있는 값(2.5 · 2, 전에도 같음)', lunits: 2, luprec: 4, dogleg: 2.5, scale: 2, landing: true },
  { name: '가드 — 연결선 없음(「없음」 · 축척 1.5, 전에도 같음)', lunits: 2, luprec: 4, dogleg: 0.1 + 0.2, scale: 1.5, landing: false },
];

/** 도면 단위 헤더와 같은 값(새 도면의 치수·다중 지시선 스타일 모두 — 관리자가 처음 고른 것이 어느 것이든 같은 값) */
function prepare(doc: CadDocument, c: Case): void {
  doc.header.set('$LUNITS', c.lunits);
  doc.header.set('$LUPREC', c.luprec);
  for (const s of doc.dimStyles.values()) Object.assign(s.vars, { DIMSCALE: c.scale });
  for (const o of doc.objects.values()) if (o.type === 'MLEADERSTYLE') Object.assign(o, { textHeight: c.dogleg, doglegLength: c.dogleg, scale: c.scale, landing: c.landing });
}

function app(c: Case) {
  const h = makeApp((doc) => prepare(doc, c));
  registerDimStyleCommands(h.app);
  registerAnnot2Leader(h.app);
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return h;
}
type Harness = ReturnType<typeof app>;

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);
/** 관리자를 열고 고른 글에서 정규식으로(마감 안 조건 기다림 — 공용 규칙 13번) */
async function manager(h: Harness, cmd: string, pick: (back: HTMLElement) => string, re: RegExp): Promise<RegExpExecArray> {
  void h.app.run(cmd);
  const m = await vi.waitFor(() => {
    const back = lastBack();
    const t = back ? pick(back) : '';
    const x = re.exec(t);
    expect(x, `${cmd} 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
    return x!;
  });
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  h.app.cancel(true);
  await settle();
  return m;
}
/** MLEADERSTYLE 관리자의 설명 칸(자식 없는 div — 「내용: 」으로 시작) 글 하나만 — 뒤 칸 글이 축척 값에 붙지 않게 */
const mlInfo = (back: HTMLElement): string => [...back.querySelectorAll('div')].find((d) => d.childElementCount === 0 && d.textContent?.startsWith('내용: '))?.textContent ?? '';

describe('MLEADERSTYLE 관리자 설명의 연결선 길이·축척 글 — 같은 줄 이웃 값·이웃 치수 스타일 관리자와 같은 수 꼴(564차)', () => {
  it('연결선 = 같은 줄 문자 높이 글, 축척 = 치수 스타일 관리자 전체 축척 글(소수 여섯째) — 끝없는 소수 두 벌, 가드 끝이 있는 값·연결선 없음', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const h = app(c);
      const dim = await manager(h, 'DIMSTYLE', (b) => b.textContent ?? '', /전체 축척 (\S+)/);
      // 기준 꼴(시험 전제): 치수 스타일 관리자 전체 축척은 소수 여섯째에서 자르고 꼬리 0을 뺀다
      expect(dim[1], `${c.name}: 치수 스타일 관리자 전체 축척(시험 전제)`).toBe(String(+c.scale.toFixed(6)));
      const ml = await manager(h, 'MLEADERSTYLE', mlInfo, /^내용: .+, 문자 높이 (\S+), 화살촉 크기 \S+, 연결선 (\S+), 축척 (\S+)$/);
      // 같은 줄 문자 높이(563차 꼴 — 시험 전제)
      expect(ml[1], `${c.name}: MLEADERSTYLE 관리자 문자 높이(시험 전제)`).toBe(String(+c.dogleg.toFixed(6)));
      n++;
      const dogleg = c.landing ? ml[1]! : '없음';
      if (ml[2] !== dogleg) bad.push(`${c.name}: MLEADERSTYLE 관리자 연결선 「${ml[2]}」 ≠ ${c.landing ? '같은 줄 문자 높이' : '연결선 없음'} 「${dogleg}」`);
      if (ml[3] !== dim[1]) bad.push(`${c.name}: MLEADERSTYLE 관리자 축척 「${ml[3]}」 ≠ 치수 스타일 관리자 전체 축척 「${dim[1]}」`);
    }
    expect(n).toBe(4);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
