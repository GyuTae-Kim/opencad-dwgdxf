/**
 * 474차: 배열 명령의 빠진 번역(ROADMAP 285·286차 「보고 두 것」 (1))을 진짜 앱에서 확인한다.
 * - 285차 (1) 키워드 조각 11·그립 프롬프트 조각·그립 머리·예/아니오 물음 조각은 286차가 사전에 더했고(tests/i18n-arraykw286 — 소스에서 모은 프롬프트),
 *   286차 (1) 결과 줄에 틀로 끼우는 앱 낱말(항목 자리 「열 {0}, 행 {1}{2}」·배열 유형·「항목은 돌리지 않았습니다.」)과 (2) ARRAYEDIT 「연관 = 예」는
 *   339차가 화면 언어로 끼우게 고쳤다(tests/i18n-front337 — 결과 줄 꼴 전수). 두 시험은 사전·번역층·명령행 조각을 따로 본다.
 * - 이 시험은 명령을 실제로 돌린다: 진짜 App(가짜 화면·엔진 — tests/polish/real-app)에 배열 명령을 걸고 명령행에 친 대답으로 ARRAY·ARRAYRECT·
 *   ARRAYPOLAR(편집 고리 옵션 모두·그립마다 그립 머리와 프롬프트·예/아니오 물음·연관 예/아니오 결과)·-ARRAY(직사각형·원형)·ARRAYEDIT(직사각형·원형,
 *   소스(S) → ARRAYCLOSE)를 지나며, 진짜 명령행의 물음 줄·기록 줄과 휴대폰 물음 카드(본문·키워드 단추)를 영어·독일어 번역층으로 옮긴 글에 한글이 없는지 본다.
 * - 키워드의 바로 가기 글자(COU·S·COL…)는 언어와 상관없이 같은 글자로 받는다(친 대답이 모두 한국어판과 같은 글자).
 * ARRAYPATH는 경로 곡선을 화면에서 골라야 해(가짜 엔진은 고르기 장면이 없음) 286차 소스 시험 몫으로 둔다.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CommandLine } from '../src/app/commandline';
import { registerArrayCommands } from '../src/app/arraycmd';
import { registerAssocArrayCommands } from '../src/app/assocarray';
import { arrayOf, setArrayAssociativity } from '../src/app/assocarray-core';
import { arrayGripPoints } from '../src/app/assocarray-grips';
import { registerDashArrayCommand } from '../src/app/dashcmds-array';
import { installFileGuard } from '../src/app/fileguard';
import { installLocalization } from '../src/app/i18n';
import { MobileView } from '../src/app/ui/mobileview';
import { MODEL_SPACE, entityDefaults, type CadDocument, type Entity, type InsertEntity } from '../src/core/model';
import { makeApp, settle } from './polish/real-app';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

vi.mock('../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('./polish/fakes')).FakeView }));
vi.mock('../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('./direct/fakes')).DirectCommandLine, RealCommandLine: (await orig<{ CommandLine: unknown }>()).CommandLine }));
vi.mock('../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('./polish/fakes')).FakeEngine }));
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(LANGS.map((l) => [l, load(l)])) as Record<Lang, Record<string, string>>;

// 기다리지 않는 동적 가져오기를 미리 받아 둔다(공용 규칙 5번 — 휴대폰 카드의 안내·명령의 필드 고치기)
beforeAll(async () => {
  await Promise.all([import('../src/app/refs'), import('../src/app/shxfonts'), import('../src/app/fieldcmds')]);
});

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of closers.splice(0).reverse()) await c();
  setArrayAssociativity(true);
  vi.unstubAllGlobals();
});

function stubDom(lang: Lang): { window: { close(): void } } {
  const dom = new JSDOM('<!doctype html><html lang="ko"><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div id="cmd"></div></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${lang}/`,
  });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const name of ['window', 'document', 'Node', 'NodeFilter', 'Element', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'HTMLAnchorElement', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent'])
    vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string) => dom.window.getComputedStyle(el, pseudo));
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return dom;
}

/** el이 타이머 두 바퀴 잇달아 조용할 때까지(번역층·카드가 다시 그리기를 마침 — 마감 2초, 공용 규칙 13번) */
const quiet = async (el: Node): Promise<void> => {
  let seen = 0;
  const mo = new MutationObserver(() => {
    seen++;
  });
  mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
  const end = Date.now() + 2000;
  for (let calm = 0; calm < 2 && Date.now() < end; ) {
    const before = seen;
    // 타이머 한 바퀴(settle — 고정 대기 자리를 늘리지 않음: sleeps458 예산)
    await settle();
    calm = seen === before ? calm + 1 : 0;
  }
  mo.disconnect();
};

/** 원본 원(반지름 0.2) — 명령마다 따로(연관 배열은 원본을 배열 블록으로 옮긴다) */
const SOURCES = { rect: 'C474A', array: 'C474B', polar: 'C474C', dash: 'C474D' } as const;

function addCircles(doc: CadDocument): void {
  const ms = doc.blocks.get(MODEL_SPACE)!;
  Object.values(SOURCES).forEach((handle, i) => {
    const e = { ...entityDefaults(), handle, owner: ms.recordHandle, layer: '0', type: 'CIRCLE', center: { x: 50 * i, y: 0, z: 0 }, radius: 0.2 } as unknown as Entity;
    ms.entities.push(e);
    doc.entityIndex.set(handle, e);
  });
}

/** 진짜 App·진짜 명령행(물음 줄·기록 줄 — App의 명령행을 지켜보는 쪽으로 이음)·휴대폰 보기 카드·번역층을 한 언어로 띄운다(i18n-relabel341 꼴) */
async function open(lang: Lang) {
  const dom = stubDom(lang);
  const h = makeApp(addCircles);
  registerArrayCommands(h.app);
  registerAssocArrayCommands(h.app);
  registerDashArrayCommand(h.app);
  const { RealCommandLine } = (await import('../src/app/commandline')) as unknown as { RealCommandLine: typeof CommandLine };
  const root = document.getElementById('app')!;
  const line = new RealCommandLine(document.getElementById('cmd')!, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {} });
  h.app.cmd.watchers.add({ prompt: (t) => line.setPrompt(t), print: (t, cls) => line.print(t, cls) });
  const mv = new MobileView(h.app, { openPalette() {}, closePalette() {}, modeChanged() {} }, root);
  root.append(mv.bar, mv.card);
  installFileGuard({ docs: h.app.docs });
  const off = await installLocalization(root);
  mv.apply(true);
  await settle();
  const typed = h.app.cmd as unknown as { type(t: string): void; prompt: string };
  /** 지나며 본 물음 줄·카드(물음 본문 · 키워드·<기본값> 단추) */
  const seen: string[] = [];
  /** 물음마다 한국어 원문 → 보인 물음 줄 */
  const prompts = new Map<string, string>();
  const look = async () => {
    await settle();
    await quiet(root);
    const shown = root.querySelector('.cmd-prompt')?.textContent ?? '';
    if (typed.prompt) prompts.set(typed.prompt, shown);
    seen.push(shown, mv.card.querySelector('.mv-prompt')?.textContent ?? '', ...[...mv.card.querySelectorAll('.mv-acts .mv-chip')].map((c) => c.textContent ?? ''));
  };
  const close = async () => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    await settle();
    off();
    vi.unstubAllGlobals();
    dom.window.close();
  };
  closers.push(close);
  const history = () => [...root.querySelectorAll('.cmd-history > div')].map((d) => d.textContent ?? '');
  return { h, root, typed, seen, prompts, look, history };
}
type Session = Awaited<ReturnType<typeof open>>;

/** 대답 하나를 친다('' = Enter) */
async function say(s: Session, t: string): Promise<void> {
  s.typed.type(t);
  await s.look();
}

/** 지금 물음이 고리 물음(loop로 시작)으로 돌아오거나 명령이 끝날 때까지 Enter(기본값 받기 — 열 번까지) */
async function back(s: Session, loop: string, fails: string[]): Promise<void> {
  for (let i = 0; s.h.app.busyCommand && !s.typed.prompt.startsWith(loop); i++) {
    if (i === 10) return void fails.push(`고리로 돌아오지 않음: ${s.typed.prompt}`);
    await say(s, '');
  }
}

/** 배열의 그립마다: 그립 자리를 쳐서 고르고(그립 머리 「** 라벨 **」·「라벨 지정 또는 [종료(X)]:」) 바꾸지 않고 끝냄 */
async function grips(s: Session, handle: string, loop: string, fails: string[]): Promise<number> {
  const ins = s.h.doc.entityIndex.get(handle) as InsertEntity;
  const list = arrayGripPoints(s.h.doc, ins);
  for (const g of list) {
    await say(s, `${g.point.x.toFixed(6)},${g.point.y.toFixed(6)}`);
    if (s.typed.prompt.startsWith(loop)) {
      fails.push(`그립 못 고름: ${g.id}`);
      continue;
    }
    // 그립 프롬프트는 종료(X), 이동 그립(원형 중심과 같은 자리)의 「이동점 지정:」은 Enter
    await say(s, /\[종료\(X\)\]:$/.test(s.typed.prompt) ? 'X' : '');
    await back(s, loop, fails);
  }
  return list.length;
}

/** 편집 고리를 도는 명령: 고리 물음마다 picks의 [키워드, …대답]을 치고 나머지 물음은 Enter, 'GRIPS'면 그립 모두 */
async function loopCommand(s: Session, cmd: string, select: string, before: string[], loop: string, picks: (readonly string[] | 'GRIPS')[], fails: string[]): Promise<number> {
  s.h.app.setSelection([select], 'replace');
  void s.h.app.run(cmd);
  await s.look();
  for (const t of before) await say(s, t);
  let gripCount = 0;
  for (const p of picks) {
    if (!s.typed.prompt.startsWith(loop)) {
      fails.push(`${cmd}: 고리 물음이 아님 — ${s.typed.prompt}`);
      break;
    }
    if (p === 'GRIPS') {
      const handle = s.h.doc.blocks
        .get(MODEL_SPACE)!
        .entities.filter((e) => e.type === 'INSERT')
        .at(-1)!.handle;
      gripCount = await grips(s, handle, loop, fails);
      continue;
    }
    for (const t of p) await say(s, t);
    await back(s, loop, fails);
  }
  if (s.h.app.busyCommand) await say(s, '');
  if (s.h.app.busyCommand) fails.push(`${cmd}: 끝나지 않음 — ${s.typed.prompt}`);
  return gripCount;
}

/** 대답 목록을 치는 명령(끝나지 않으면 Enter 몇 번) */
async function plainCommand(s: Session, cmd: string, select: string, answers: readonly string[], fails: string[]): Promise<void> {
  s.h.app.setSelection([select], 'replace');
  void s.h.app.run(cmd);
  await s.look();
  for (const t of answers) await say(s, t);
  for (let i = 0; s.h.app.busyCommand && i < 5; i++) await say(s, '');
  if (s.h.app.busyCommand) fails.push(`${cmd}: 끝나지 않음 — ${s.typed.prompt}`);
}

const RECT_LOOP = '그립을 선택하여 배열을 편집하거나 [';
const EDIT_LOOP = '옵션 입력 [';
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 틀 값 → 기록 줄에서 찾는 정규식({n} 자리는 fills 아니면 수) */
const lineOf = (l: Lang, key: string, fills: Record<number, string> = {}): RegExp =>
  new RegExp(`^${esc(dict[l][key]!).replace(/\\\{(\d+)\\\}/g, (_, i: string) => (fills[Number(i)] !== undefined ? esc(fills[Number(i)]!) : '\\d+'))}$`);

describe('배열 명령의 보이는 글 — 진짜 앱에서 영어·독일어(474차, 285·286차 보고 (1))', () => {
  for (const l of LANGS)
    it(`${l}: ARRAY·ARRAYRECT·ARRAYPOLAR·-ARRAY·ARRAYEDIT·ARRAYCLOSE의 물음 줄·키워드·그립 머리·그립 프롬프트·예/아니오 물음·결과 줄·휴대폰 카드에 한글 0`, async () => {
      const s = await open(l);
      const fails: string[] = [];
      // ARRAYRECT: 편집 고리 옵션 모두(간격두기는 거리·단위 셀 두 길, 열은 전체(T)까지), 연관 물음, 그립 모두, 연관 = 예로 끝냄
      const rectGrips = await loopCommand(
        s,
        'ARRAYRECT',
        SOURCES.rect,
        [],
        RECT_LOOP,
        [['COU'], ['S'], ['S', 'U', '0,0', '3,2'], ['COL', '', 'T'], ['R'], ['L', '2'], ['B', 'K', '0,0'], ['AS', 'Y'], 'GRIPS'],
        fails,
      );
      // ARRAY(유형 물음 → 직사각형) → 연관 = 아니오로 끝냄(사본 결과 줄)
      await loopCommand(s, 'ARRAY', SOURCES.array, [''], RECT_LOOP, [['AS', 'N']], fails);
      // ARRAYPOLAR: 회전축(A) 안내·기준점(B) <중심> 뒤 중심점, 편집 고리 옵션 모두(항목 회전 = 아니오), 그립 모두
      const polarGrips = await loopCommand(
        s,
        'ARRAYPOLAR',
        SOURCES.polar,
        ['A', 'B', '', '200,50'],
        RECT_LOOP,
        // 채울 각도 180·행 2 — 채울 각도·행 간격 그립이 생긴다(원 한 바퀴·한 행이면 반지름·사이각 둘뿐)
        [['I'], ['A'], ['F', '180'], ['ROW', '2'], ['L', '2'], ['ROT', 'N'], ['B'], ['AS', 'Y'], 'GRIPS'],
        fails,
      );
      // -ARRAY 직사각형·원형(기준(B) 뒤 중심점·항목 수·채울 각도·회전 물음)
      await plainCommand(s, '-ARRAY', SOURCES.dash, ['R', '2', '3', '5', '5'], fails);
      await plainCommand(s, '-ARRAY', SOURCES.dash, ['P', 'B', '150,0', '170,20', '4', '', ''], fails);
      // ARRAYEDIT 직사각형(첫 줄 「유형 = … 연관 = 예」·재설정·옵션 → 소스(S)로 편집 상태(항목 이름표)) → ARRAYCLOSE 취소, ARRAYEDIT 원형
      const arrays = s.h.doc.blocks
        .get(MODEL_SPACE)!
        .entities.filter((e) => e.type === 'INSERT' && arrayOf(s.h.st, e.handle))
        .map((e) => ({ handle: e.handle, kind: arrayOf(s.h.st, e.handle)!.state.params.kind }));
      expect(arrays.map((a) => a.kind)).toEqual(['rect', 'polar']);
      await loopCommand(s, 'ARRAYEDIT', arrays[0]!.handle, [], EDIT_LOOP, [['RES'], ['COL'], ['R'], ['L'], ['B'], ['S', '0.2,0']], fails);
      await plainCommand(s, 'ARRAYCLOSE', arrays[0]!.handle, ['D'], fails);
      await loopCommand(s, 'ARRAYEDIT', arrays[1]!.handle, [], EDIT_LOOP, [['I'], ['A'], ['F'], ['ROW'], ['L'], ['ROT', 'Y'], ['B'], ['RES'], ['X']], fails);

      const history = s.history();
      const left = [...s.seen, ...history].filter((t) => HANGUL.test(t));
      expect(fails, fails.join('\n')).toEqual([]);
      expect(left, `${l} 한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);

      // 시험이 그 길을 지났는지: 그립(직사각형 다섯·원형 넷 이상)·물음 수·결과 줄
      expect(rectGrips).toBeGreaterThanOrEqual(5);
      expect(polarGrips).toBeGreaterThanOrEqual(4);
      expect(s.prompts.size).toBeGreaterThan(40);
      const d = dict[l];
      const want = [
        lineOf(l, '항목 {0}개의 연관 배열({1})을 만들었습니다.', { 1: d['직사각형']! }),
        lineOf(l, '항목 {0}개의 연관 배열({1})을 만들었습니다.', { 1: d['원형']! }),
        lineOf(l, '항목 {0}개(새 객체 {1}개)를 만들었습니다.'),
      ];
      for (const re of want) expect(history.some((t) => re.test(t)), `${l} 결과 줄 ${re}`).toBe(true);
      for (const k of ['** 열 간격 **', '** 행 및 열 수 **', '** 반지름 **', '** 채울 각도 **', '** 행 간격 **', '배열 편집 상태의 변경 내용을 버렸습니다.', '지우거나 대체한 항목이 없습니다.'])
        expect(history, `${l} ${k}`).toContain(d[k]);
      // 항목 이름표(339차 — 화면 언어로 끼움)
      expect(history.some((t) => t.includes(d['열 {0}, 행 {1}{2}']!.replace('{0}', '1').replace('{1}', '1').replace('{2}', ''))), `${l} 항목 이름표`).toBe(true);
      // 키워드 바로 가기 글자는 그대로(설명 글만 옮김): 편집 고리 물음 줄에 「개수(COU)」·「항목 회전(ROT)」 번역
      const rectLoop = [...s.prompts].find(([k]) => k.startsWith(RECT_LOOP) && k.includes('개수(COU)'))![1];
      const polarLoop = [...s.prompts].find(([k]) => k.startsWith(RECT_LOOP) && k.includes('항목 회전(ROT)'))![1];
      expect(rectLoop.replace(/\s/g, '')).toContain(d['개수(COU)']!.replace(/\s/g, ''));
      expect(polarLoop.replace(/\s/g, '')).toContain(d['항목 회전(ROT)']!.replace(/\s/g, ''));
      // 고친 것(474차): 간격두기(S)의 행 사이 거리 — 물음 글에 옵션을 두어 명령행 앞 조각·통째 열쇠로 옮겨진다
      // (전에는 App이 기본값 뒤에 덧붙인 「행 사이의 거리 지정 <1.5000> [표현식(E)]:」 — 앞 글이 한국어로 남음)
      const rows = [...s.prompts].find(([k]) => k.startsWith('행 사이의 거리 지정 또는 [표현식(E)] <'))!;
      expect(rows[0]).toBe('행 사이의 거리 지정 또는 [표현식(E)] <1.5000>:');
      expect(rows[1].replace(/\s/g, '')).toBe(`${d['행 사이의 거리 지정 또는 [']}${d['표현식(E)']}]<1.5000>:`.replace(/\s/g, ''));
    });

  it('배열 명령의 표현식(E)을 받는 물음(askNumber)은 물음 글에 옵션 목록을 둔다 — App이 기본값 뒤에 덧붙이는 꼴은 사전 열쇠와 맞지 않는다', () => {
    const files = ['arraycmd.ts', 'assocarray.ts', 'arraypath.ts', 'assocarray-grips.ts'];
    const calls = files.flatMap((f) =>
      [...readFileSync(new URL(`../src/app/${f}`, import.meta.url), 'utf8').matchAll(/askNumber\(\s*ctx,\s*(`[^`]*`|'[^']*')/g)].map((m) => `${f}: ${m[1]}`),
    );
    expect(calls.length).toBeGreaterThan(15);
    expect(calls.filter((c) => !c.includes('['))).toEqual([]);
    // 통째 열쇠(기록 줄·휴대폰 카드)는 명령행 앞 조각 + 옵션 번역(286차 규칙)
    for (const l of LANGS) {
      const d = dict[l];
      expect(d['행 사이의 거리 지정 또는 [표현식(E)] <{0}>:'], l).toBe(`${d['행 사이의 거리 지정 또는 [']}${d['표현식(E)']}] <{0}>:`);
      expect(d['행 사이의 거리 지정 <{0}>:'], l).toBeUndefined();
    }
  });
});
