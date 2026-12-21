/**
 * 739차: 번역층이 옮기지 않는 칸에 앱이 만든 한국어(IFC 15차 꼴 — 다른 언어 화면 훑기).
 * - 화면 번역층(src/app/i18n.ts)은 글 마디·title·aria-label·aria-description·placeholder·alt만 옮긴다. 입력 칸 값·translate="no" 칸·캔버스 글·
 *   내려받기 이름·클립보드 글에는 닿지 않는다. 327차 「한글 0」 걸음을 영어·독일어로 다시 지나며 그 칸을 세고(i18n-screens327-shared.ts의 훑기에 더함),
 *   걸음 밖 상자는 진짜 시작 길(startEditor + 번역층)로 열어 셌다 — 고치기 전 영어·독일어 각 25자리(아래 가)~마)), 소스로만 본 5자리(바)).
 * - 고침: 앱이 짓는 글을 화면 언어로(uiText·uiFill — 사전 틀 「스타일{0}」·「{0} 사본」·「{0}-배치.pdf」 등). 도면 글·파일 이름·번호는 그대로 끼운다.
 *   틀이 없던 새 뷰·블록·페이지 설정 기본 이름은 사전 낱말 + 번호(「한글 낱말 + {0}」 틀은 331차가 지운 꼴 — 번역층이 도면 이름 「뷰1」을 옮기지 않게; i18n-ask331 (라)).
 *   한국어 화면은 글자 하나 바뀌지 않는다(uiText는 ko에서 그대로 — 아래 한국어 대조).
 * 가) 문자 스타일 대화 상자: 앱 글꼴 목록의 한글 패밀리 이름 아홉(translate="no" 고르기 항목) — 이름표만 「Malgun Gothic」 꼴(문자 편집기 329차와 같이, 값은 그대로)
 * 나) 문자 스타일 미리보기 캔버스 「AaBb123 가나다」 — 다른 언어는 AutoCAD 미리보기 견본 「AaBb123」
 * 다) 입력 칸 기본값 일곱: 새 문자 스타일 「스타일1」·새 치수 스타일 「… 사본」·데이터 추출 표 제목·새 페이지 설정 「설정1」·새 도면층 상태·새 뷰 「뷰1」·블록 정의 「블록1」
 *     (+ 다중 지시선·테이블 스타일 새로 만들기 「…의 복사본」·「…의 복사」 — 걸음에 더함)
 * 라) 클립보드 둘: 치수 스타일 비교 「클립보드로 복사」의 설명 칸, 도면 비교 정보 「클립보드로 복사」(「도면에 삽입」 글도 같은 줄)
 * 마) 내려받기 이름: PUBLISH 「…-게시.pdf」·「…-배치.pdf」, DATAEXTRACTION 「…_데이터추출.csv」
 * 바) 소스로만 본 자리(이 시험의 소스 가드): PLOT 모든 배치 「-배치」, LAYTRANS 「…-도면층 매핑.dws」, PASTESPEC 그림 파일 「…_붙여넣기_…」 둘, 치수 스타일 재지정 「… 재지정」
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app/app';
import { activeCompare } from '../src/app/compare';
import { CompareSession } from '../src/app/compare-session';
import { DocState } from '../src/app/docstate';
import { bindCommitHooks } from '../src/app/hooks';
import { installLocalization } from '../src/app/i18n';
import { MODEL_SPACE, entityDefaults } from '../src/core/model';
import type { LineEntity, MTextEntity } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { EditSession } from '../src/edit/session';
import { startEditor } from '../src/editor';
import { translate } from '../site/i18n.mjs';
import { stubDom } from './i18n-screens327-shared';
import { settle } from './polish/real-app';

vi.mock('../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('./polish/fakes')).FakeView }));
// 시작 길은 엔진의 save를 감싼다(refedit.ts installSaveGuard) — 가짜 엔진에 EngineClient의 나머지 메서드도 둔다(i18n-screens327 꼴)
vi.mock('../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('./polish/fakes');
  class StartEngine extends FakeEngine {
    async open(): Promise<never> {
      throw new Error('open');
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
  return { ...(await orig<object>()), EngineClient: StartEngine };
});
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../src/app/pwa-app', () => ({ installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// PDF 만들기·쪽 그리기는 빈 쪽(용지만 — cancel469 꼴): 내려받기 이름만 본다
vi.mock('../src/app/export', async (orig) => ({
  ...(await orig<object>()),
  pdfDocument: vi.fn(async () => new Blob(['%PDF'])),
  modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }),
  layoutPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }),
}));

const HANGUL = /[ㄱ-ㆎ가-힣]/;
/** 앱이 쓰는 앱 글꼴 목록의 한글 패밀리 이름(styledlg.ts TTF_FONTS) */
const KO_FONTS = ['맑은 고딕', '굴림', '굴림체', '바탕', '바탕체', '돋움', '돋움체', '궁서', '궁서체'];

interface Seen {
  fonts: string[];
  canvas: string[];
  inputs: Record<string, string>;
  clipboard: Record<string, string>;
  downloads: Record<string, string>;
  inserted: string;
  errors: string[];
}

/** 진짜 시작 길(startEditor + 번역층)로 한 언어를 열어 걸음마다 옮기지 않는 칸의 글을 모은다 */
async function walk(lang: string): Promise<Seen> {
  const seen: Seen = { fonts: [], canvas: [], inputs: {}, clipboard: {}, downloads: {}, inserted: '', errors: [] };
  const dom = stubDom(lang);
  const w = dom.window as unknown as { HTMLAnchorElement: typeof HTMLAnchorElement; HTMLCanvasElement: typeof HTMLCanvasElement; Event: typeof Event; KeyboardEvent: typeof KeyboardEvent };
  let step = '';
  // 내려받기(export.ts download — 숨은 a를 눌러 받는다)·캔버스 글(그리기 함수를 모두 빈 것으로, fillText만 모음)·클립보드
  w.HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (this.download) seen.downloads[step] = this.download;
  };
  w.HTMLCanvasElement.prototype.getContext = function () {
    return new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k === 'fillText' ? (s: string) => void seen.canvas.push(String(s)) : k === 'measureText' ? (s: string) => ({ width: String(s).length * 6 }) : k in t ? t[k] : () => {}),
      set: (t, k: string, v) => ((t[k] = v), true),
    });
  } as never;
  // Node의 navigator에는 클립보드가 없다 — 이 걸음 동안만 둔다(exportfail370 꼴: 끝에 원래 서술자로 되돌림)
  const hadClip = Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard');
  Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, get: () => ({ writeText: async (s: string) => void (seen.clipboard[step] = s) }) });
  const blobUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:739');
  const root = document.getElementById('app')!;
  startEditor(root);
  const app = (window as unknown as { opencad: App }).opencad;
  const dispose = await installLocalization(root);
  await settle();
  app.ensureScene = async () => {};
  const tr = (k: string) => translate(k, lang);
  const dialogs = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'));
  const top = () => dialogs().at(-1)!;
  const button = (where: ParentNode, ko: string) => Array.from(where.querySelectorAll<HTMLButtonElement>('button')).find((b) => (b.textContent ?? '').trim() === tr(ko))!;
  const waitTitle = async (ko: string) => {
    await vi.waitFor(() => expect(dialogs().some((d) => d.getAttribute('aria-label') === tr(ko)), ko).toBe(true), { timeout: 5000 });
    await settle();
  };
  const inputValue = () => top().querySelector<HTMLInputElement>('input[type="text"]')!.value;
  const closeAll = async () => {
    for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
    app.cancel(true);
    await settle();
  };
  const run = async (name: string, f: () => Promise<void>) => {
    step = name;
    try {
      await f();
    } catch (e) {
      seen.errors.push(`${name}: ${String(e).slice(0, 300)}`);
    }
    await closeAll();
  };
  let id = 1;
  const open = (name: string) => {
    const doc = createNewDocument('metric');
    const st = new DocState(id++, doc, name, 10, 0);
    st.session = new EditSession(doc, () => {});
    bindCommitHooks(app, st);
    app.docs.push(st);
    app.activate(st);
    return st;
  };
  try {
    const house = open('house.dwg');
    const ms = house.doc.blocks.get(MODEL_SPACE)!;
    const ln: LineEntity = { ...entityDefaults(), handle: 'C739', owner: ms.recordHandle, layer: '0', type: 'LINE', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } };
    ms.entities.push(ln);
    await settle();
    // 가)·나)·다) 문자 스타일: 글꼴 목록·미리보기·새 스타일 이름
    await run('STYLE', async () => {
      void app.run('STYLE');
      await waitTitle('문자 스타일');
      const sel = Array.from(top().querySelectorAll<HTMLSelectElement>('select')).find((s) => [...s.options].some((o) => o.value.startsWith('ttf:')))!;
      seen.fonts = [...sel.options].filter((o) => KO_FONTS.includes(o.value.slice(4))).map((o) => o.textContent ?? '');
      button(top(), '새로 만들기...').click();
      await waitTitle('새 문자 스타일');
      seen.inputs.STYLE = inputValue();
    });
    // 다)·라) 치수 스타일: 새 스타일 이름, 비교 「클립보드로 복사」(둘째 스타일은 값 둘이 다름)
    await run('DIMSTYLE', async () => {
      void app.run('DIMSTYLE');
      await waitTitle('치수 스타일 관리자');
      button(top(), '새로 만들기...').click();
      await waitTitle('새 치수 스타일 작성');
      seen.inputs.DIMSTYLE = inputValue();
    });
    await run('DIMSTYLE 비교', async () => {
      const std = [...house.doc.dimStyles.values()][0]!;
      house.doc.dimStyles.set('B739', { ...std, name: 'B739', handle: 'B739', vars: { ...std.vars, DIMCLRD: 1, DIMTXT: 5 } });
      void app.run('DIMSTYLE');
      await waitTitle('치수 스타일 관리자');
      button(top(), '비교...').click();
      await waitTitle('치수 스타일 비교');
      button(top(), '클립보드로 복사').click();
      await vi.waitFor(() => expect(seen.clipboard['DIMSTYLE 비교']).toBeTruthy(), { timeout: 5000 });
      house.doc.dimStyles.delete('B739');
    });
    // 다) 다중 지시선·테이블 스타일 새로 만들기
    await run('MLEADERSTYLE', async () => {
      void app.run('MLEADERSTYLE');
      await waitTitle('다중 지시선 스타일 관리자');
      button(top(), '새로 만들기...').click();
      await waitTitle('새 다중 지시선 스타일 작성');
      seen.inputs.MLEADERSTYLE = inputValue();
    });
    await run('TABLESTYLE', async () => {
      void app.run('TABLESTYLE');
      await waitTitle('테이블 스타일');
      button(top(), '새로 만들기...').click();
      await waitTitle('새 테이블 스타일 작성');
      seen.inputs.TABLESTYLE = inputValue();
    });
    // 다)·마) 데이터 추출: 표 제목 기본값, CSV 내려받기 이름(모든 객체 종류·CSV만)
    await run('DATAEXTRACTION', async () => {
      void app.run('DATAEXTRACTION');
      await waitTitle('데이터 추출');
      seen.inputs.DATAEXTRACTION = inputValue();
      for (const [key, value] of [
        ['kind', 'all'],
        ['output', 'csv'],
      ]) {
        const s = Array.from(top().querySelectorAll<HTMLSelectElement>('select')).find((x) => [...x.options].some((o) => o.value === value))!;
        expect(s, key).toBeTruthy();
        s.value = value!;
        s.dispatchEvent(new w.Event('change', { bubbles: true }));
      }
      top().querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
      await vi.waitFor(() => expect(seen.downloads.DATAEXTRACTION).toBeTruthy(), { timeout: 5000 });
    });
    // 다) 새 페이지 설정·새 도면층 상태·새 뷰(관리자 상자를 닫고 이름 상자를 연다)·블록 정의
    for (const [name, mgr, btn, title] of [
      ['PAGESETUP', '페이지 설정 관리자', '새로 만들기(N)...', '새 페이지 설정'],
      ['LAYERSTATE', '도면층 상태 관리자', '새로 만들기(N)...', '저장할 새 도면층 상태'],
      ['VIEW', '뷰 관리자', '새로 만들기(N)...', '새 뷰'],
    ] as const)
      await run(name, async () => {
        void app.run(name);
        await waitTitle(mgr);
        button(top(), btn).click();
        await waitTitle(title);
        seen.inputs[name] = inputValue();
      });
    await run('BLOCK', async () => {
      void app.run('BLOCK');
      await waitTitle('블록 정의');
      seen.inputs.BLOCK = inputValue();
    });
    // 마) PUBLISH: 지금 도면의 배치만(「…-배치.pdf」), 두 도면의 시트 모두(「…-게시.pdf」)
    const plan = open('plan.dwg');
    for (const [name, all] of [
      ['PUBLISH 배치', false],
      ['PUBLISH 게시', true],
    ] as const)
      await run(name, async () => {
        void app.run('PUBLISH');
        await waitTitle('게시');
        if (all) for (const c of Array.from(top().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))) c.checked = true;
        top().querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
        await vi.waitFor(() => expect(seen.downloads[name]).toBeTruthy(), { timeout: 5000 });
      });
    // 라) 도면 비교 정보: 「클립보드로 복사」와 「도면에 삽입」(같은 줄 — 여러 줄 문자). 비교 셈·도구 막대는 가짜(cancel469 withCompare 꼴)
    vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
      const r = { onlyCurrent: [], onlyCompare: [], common: 3, filtered: { current: 0, compare: 0 }, sameLineage: false };
      this.result = r as never;
      return r as never;
    });
    vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
    app.activate(house);
    await app.run('-COMPARE', plan.name);
    expect(activeCompare(), '도면 비교(시험 전제)').not.toBeNull();
    await run('COMPAREINFO', async () => {
      void app.run('COMPAREINFO');
      await waitTitle('도면 비교 정보');
      button(top(), '클립보드로 복사(C)').click();
      await vi.waitFor(() => expect(seen.clipboard.COMPAREINFO).toBeTruthy(), { timeout: 5000 });
    });
    await run('COMPAREINFO 삽입', async () => {
      const before = new Set(ms.entities);
      void app.run('COMPAREINFO');
      await waitTitle('도면 비교 정보');
      button(top(), '도면에 삽입(I)').click();
      await vi.waitFor(() => expect(app.pendingInput, '삽입점 물음').toBeTruthy(), { timeout: 5000 });
      app.cmd.input.value = '0,0';
      app.cmd.input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await vi.waitFor(() => expect(ms.entities.some((e) => !before.has(e) && e.type === 'MTEXT')).toBe(true), { timeout: 5000 });
      seen.inserted = (ms.entities.find((e) => !before.has(e) && e.type === 'MTEXT') as MTextEntity).text;
    });
    return seen;
  } finally {
    app.cancel(true);
    await settle();
    dispose();
    dom.window.close();
    await settle();
    if (hadClip) Object.defineProperty(globalThis.navigator, 'clipboard', hadClip);
    else Reflect.deleteProperty(globalThis.navigator, 'clipboard');
    blobUrl.mockRestore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
}

/** 다) 입력 칸 기본값의 원문(한국어 화면 그대로)과 사전 틀(틀이 아니면 낱말 + 값) */
const INPUTS: Record<string, [string, string, string]> = {
  STYLE: ['스타일1', '스타일{0}', '1'],
  DIMSTYLE: ['ISO-25 사본', '{0} 사본', 'ISO-25'],
  MLEADERSTYLE: ['Standard의 복사본', '{0}의 복사본', 'Standard'],
  TABLESTYLE: ['Standard의 복사', '{0}의 복사', 'Standard'],
  DATAEXTRACTION: ['데이터 추출', '데이터 추출', ''],
  PAGESETUP: ['설정1', '설정', '1'],
  LAYERSTATE: ['도면층 상태1', '도면층 상태{0}', '1'],
  VIEW: ['뷰1', '뷰', '1'],
  BLOCK: ['블록1', '블록', '1'],
};
/** 마) 내려받기 이름의 원문과 사전 틀 */
const DOWNLOADS: Record<string, [string, string, string]> = {
  DATAEXTRACTION: ['house_데이터추출.csv', '{0}_데이터추출.csv', 'house'],
  'PUBLISH 배치': ['plan-배치.pdf', '{0}-배치.pdf', 'plan'],
  'PUBLISH 게시': ['plan-게시.pdf', '{0}-게시.pdf', 'plan'],
};
const fill = (lang: string, [, tpl, v]: [string, string, string]) => (tpl.includes('{0}') ? translate(tpl, lang).replace('{0}', v) : translate(tpl, lang) + v);

describe('번역층이 옮기지 않는 칸의 한국어(739차)', () => {
  for (const lang of ['en', 'de'])
    it(
      `${lang}: 글꼴 목록·미리보기 캔버스·입력 칸 기본값·클립보드·내려받기 이름에 앱이 만든 한글 0(도면 글·파일 이름은 그대로)`,
      async () => {
        const s = await walk(lang);
        expect(s.errors, lang).toEqual([]);
        // 가) 이름표는 문자 편집기와 같은 로마자 이름(값은 그대로 「ttf:맑은 고딕」)
        expect(s.fonts).toEqual(KO_FONTS.map((f) => translate(f, lang)));
        expect(s.fonts).toContain('Malgun Gothic');
        // 나) 미리보기 견본
        expect(s.canvas).toContain('AaBb123');
        expect(s.canvas.filter((t) => HANGUL.test(t))).toEqual([]);
        // 다) 입력 칸 기본값: 사전 틀에 번호·바탕 스타일 이름을 그대로 끼운 것
        expect(Object.keys(s.inputs).sort()).toEqual(Object.keys(INPUTS).sort());
        for (const [k, v] of Object.entries(s.inputs)) {
          expect(v, k).toBe(fill(lang, INPUTS[k]!));
          expect(v, k).not.toMatch(HANGUL);
        }
        if (lang === 'en') {
          expect(s.inputs.DIMSTYLE).toBe('Copy of ISO-25');
          expect(s.inputs.STYLE).toBe('Style1');
          expect(s.inputs.VIEW).toBe('View1');
        }
        // 라) 클립보드·도면에 넣은 글: 앱 낱말은 화면 언어, 파일 이름은 그대로
        expect(Object.keys(s.clipboard).sort()).toEqual(['COMPAREINFO', 'DIMSTYLE 비교']);
        for (const [k, v] of Object.entries(s.clipboard)) expect(v, k).not.toMatch(HANGUL);
        expect(s.clipboard['DIMSTYLE 비교']).toContain(`${translate('문자 높이', lang)}\tDIMTXT\t2.5\t5`);
        expect(s.clipboard.COMPAREINFO!.split('\n')[0]).toBe(translate('도면 비교 정보', lang));
        expect(s.clipboard.COMPAREINFO).toContain(`${translate('이름', lang)}: house.dwg`);
        expect(s.clipboard.COMPAREINFO).toContain(`${translate('차이 없음', lang)}: 3`);
        expect(s.inserted.split('\\P')).toEqual(s.clipboard.COMPAREINFO!.split('\n'));
        // 마) 내려받기 이름
        expect(s.downloads).toEqual(Object.fromEntries(Object.entries(DOWNLOADS).map(([k, d]) => [k, fill(lang, d)])));
        for (const v of Object.values(s.downloads)) expect(v).not.toMatch(HANGUL);
      },
      120_000,
    );
  it(
    'ko: 한국어 화면은 그대로(글꼴 이름·견본 「AaBb123 가나다」·기본 이름·클립보드·내려받기 이름 모두 전과 같은 글)',
    async () => {
      const s = await walk('ko');
      expect(s.errors).toEqual([]);
      expect(s.fonts).toEqual(KO_FONTS);
      expect(s.canvas).toContain('AaBb123 가나다');
      expect(s.inputs).toEqual(Object.fromEntries(Object.entries(INPUTS).map(([k, [ko]]) => [k, ko])));
      expect(s.clipboard['DIMSTYLE 비교']).toContain('문자 높이\tDIMTXT\t2.5\t5');
      expect(s.clipboard.COMPAREINFO).toContain('[비교 결과]\n현재 도면에서만: 0개');
      expect(s.downloads).toEqual(Object.fromEntries(Object.entries(DOWNLOADS).map(([k, [ko]]) => [k, ko])));
    },
    120_000,
  );
});

// ---------------------------------------------------------------- 바) 소스 가드
const SRC = new URL('../src/', import.meta.url).pathname;
const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : f.endsWith('.ts') ? [join(d, f)] : []));
const lines = files(SRC).flatMap((f) =>
  readFileSync(f, 'utf8')
    .split('\n')
    .map((text, i) => ({ at: `${f.slice(SRC.length)}:${i + 1}`, text }))
    .filter(({ text }) => !/^\s*(\/\/|\*|\/\*)/.test(text)),
);
const load = (l: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'));

describe('앱이 짓는 이름·내려받기 이름의 소스 가드(739차)', () => {
  it('한글이 든 파일 이름 글(「…배치.pdf」 꼴)과 글 입력 칸의 한글 기본값을 날 글로 쓰지 않는다 — uiFill·uiText로 화면 언어에', () => {
    const EXT = 'pdf|csv|dws|dwg|dxf|dxx|png|svg|txt|zip|lin|log|mpr|wmf|jpg|bmp|scr|ctb|stb|las';
    const fileName = new RegExp(`\`[^\`]*[가-힣][^\`]*\\.(?:${EXT})\`|'[^'\\n]*[가-힣][^'\\n]*\\.(?:${EXT})'`);
    const defaults = /type: '(?:text|textarea)'[^}]*value: (?:`[^`]*[가-힣]|'[^']*[가-힣])|textIn\((?:`[^`]*[가-힣]|'[^']*[가-힣])/;
    // uiFill·uiText에 넘긴 글(사전 열쇠)은 빼고 본다
    const bare = (t: string) => t.replace(/\bui(?:Fill|Text)\('(?:[^'\\]|\\.)*'/g, "ui('')");
    expect(lines.filter(({ text }) => fileName.test(bare(text))).map(({ at, text }) => `${at} ${text.trim()}`)).toEqual([]);
    expect(lines.filter(({ text }) => defaults.test(bare(text))).map(({ at, text }) => `${at} ${text.trim()}`)).toEqual([]);
  });
  it('uiFill 틀은 네 사전에 있고 옮긴 글에 한글이 없다(바)의 소스로만 본 자리 — PLOT 「-배치」·LAYTRANS·PASTESPEC·치수 스타일 재지정 — 도 이 틀로)', () => {
    const used = new Set(lines.flatMap(({ text }) => [...text.matchAll(/\buiFill\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]!)));
    for (const k of ['{0}-도면층 매핑.dws', '{0}_붙여넣기_{1}.png', '{0}_붙여넣기_{1}.{2}', '{0} 재지정', '{0}-게시.pdf']) expect(used, k).toContain(k);
    expect(lines.some(({ text }) => text.includes("uiText('-배치')"))).toBe(true);
    for (const l of ['en', 'de', 'ja', 'zh-CN']) {
      const d = load(l);
      for (const k of [...used, '-배치', 'AaBb123 가나다']) {
        expect(d[k], `${l} ${k}`).toBeTruthy();
        expect(d[k], `${l} ${k}`).not.toMatch(HANGUL);
      }
      // 미리보기 견본: AutoCAD 문자 스타일 미리보기 「AaBb123」(검색 요지 — CHANGELOG 739차)
      expect(d['AaBb123 가나다'], l).toBe('AaBb123');
    }
  });
});
