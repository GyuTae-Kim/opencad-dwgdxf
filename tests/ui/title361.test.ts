// @vitest-environment jsdom
/**
 * 361차: 문서 제목·페이지 언어·부분 언어(WCAG 2.4.2 Page Titled·3.1.1 Language of Page·3.1.2 Language of Parts).
 * 창 제목은 「파일 이름 - 사이트 이름」(filetext.ts docTitle — app.ts activate·save.ts·filecmds.ts SAVEALL). 꼬리가 site/metadata.json siteName과 같아야
 * 번역층(i18n.ts metadata()·제목 고리)이 앞 파일 이름은 그대로 두고 꼬리만 그 언어 사전 값으로 옮긴다. 고치기 전 꼬리 「OpenCAD DWG·DXF」는 사이트 이름과 달라
 * 제목 통째가 틀에 걸려 「도면층 정리.dwg」가 영어 화면에서 「Layer 정리.dwg」(틀 「도면층 {0}」)로 바뀌었고, 탭을 바꾸면 탭 글(saveName)이 아닌
 * 처음 이름(name)이 제목에 나왔다. 닫으면 og:title(metadata()가 언어마다 다시 씀) — 지금 언어 앱 이름. html lang은 언어마다 그 언어, 언어 메뉴 항목은 그 언어 lang.
 * 표는 .runtime 진행 기록과 CHANGELOG 361차 절.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/app';
import { installLocalization } from '../../src/app/i18n';
import { metadataForLanguage } from '../../site/i18n-core.mjs';

// jsdom 환경에서는 import.meta.url이 file: 주소가 아니다 — 저장소 뿌리(vitest가 도는 곳)에서 찾는다
const ROOT = process.cwd();
const src = (f: string) => readFileSync(join(ROOT, 'src', f), 'utf8');
const HANGUL = /[가-힣]/;

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  document.head.replaceChildren();
  document.documentElement.lang = '';
  history.replaceState(null, '', '/');
});

/** 정적 쪽 l의 제목(빌드가 그 언어 사전 값으로 쓴다 — 사전 등록과 상관없이 파일에서 읽음) */
const staticTitle = (l: string): string => {
  const ko = metadataForLanguage('ko').title;
  return l === 'ko' ? ko : (JSON.parse(readFileSync(join(ROOT, `site/locales/${l}.json`), 'utf8')) as Record<string, string>)[ko]!;
};

/** 빌드한 쪽처럼 <title>과 og:title(l 쪽 값)을 둔다 — 번역층의 제목 고리는 설치 때 있는 <title>을 본다 */
function page(l = 'ko'): HTMLElement {
  const first = staticTitle(l);
  const og = document.createElement('meta');
  og.setAttribute('property', 'og:title');
  og.setAttribute('content', first);
  document.head.replaceChildren(Object.assign(document.createElement('title'), { textContent: first }), og);
  const root = document.createElement('div');
  root.append(Object.assign(document.createElement('header'), { className: 'titlebar' }));
  document.body.append(root);
  return root;
}

/** 언어 메뉴로 l을 고르고 html lang이 바뀔 때까지(마감 3초) */
async function switchTo(root: HTMLElement, l: string): Promise<void> {
  root.querySelector<HTMLButtonElement>('.language-trigger')!.click();
  document.querySelector<HTMLButtonElement>(`.language-list [data-language="${l}"]`)!.click();
  await vi.waitFor(() => expect(document.documentElement.lang).toBe(l), { timeout: 3000 });
}

/** 진짜 App.activate(제목을 쓰는 곳)를 화면 없이 부른다 — 셸·보기 갱신은 빈 함수 */
function fakeApp(): App {
  const ui = { showStart() {}, refreshTabs() {}, refreshLayouts() {}, refreshStatus() {}, refreshPalette() {} };
  return { active: null, hoverHandle: null, activated: new Set(), cancel() {}, view: { setState() {} }, ui, refreshSelectionOverlay() {} } as unknown as App;
}
const activate = (app: App, st: unknown) => App.prototype.activate.call(app, st as never);

/** 제목이 기대 값이 될 때까지(번역층 제목 고리는 MutationObserver — 마감 3초) */
const titleIs = (want: string, step: string) => vi.waitFor(() => expect(document.title, step).toBe(want), { timeout: 3000 });

describe('창 제목·html lang·언어 메뉴 lang — 언어를 바꾼 뒤 열기·연 뒤 바꾸기·탭 바꾸기·닫기(361차)', () => {
  it('(가) 파일 이름은 그대로(틀에 걸리는 이름도), 앱 이름은 그 언어 사이트 이름 사전 값, 탭을 바꾸면 탭 글과 같은 저장 이름, 닫으면 그 언어 og:title, html lang은 그 언어', async () => {
    history.replaceState(null, '', '/');
    const root = page();
    dispose = await installLocalization(root);
    // 다른 이름으로 저장한 도면(처음 「….dxf」 → 저장 이름 「….dwg」 — 탭 글은 저장 이름, shell.ts refreshTabs) — 이름은 en 틀 「도면층 {0}」에 걸린다
    const a = { name: '도면층 정리.dxf', saveName: '도면층 정리.dwg' };
    const b = { name: '평면도.dwg', saveName: '평면도.dwg' };
    const app = fakeApp();
    const site = (l: string) => metadataForLanguage(l).siteName;
    const check = async (l: string, want: string, step: string) => {
      expect(document.documentElement.lang, step).toBe(l);
      await titleIs(want, `${l} ${step}`);
      // 앱 이름 부분은 그 언어 사전 값(한국어 밖에서 한글 0 — 고유 이름 「OpenCAD」를 품은 번역)
      if (l !== 'ko') expect(HANGUL.test(site(l)), `${l} 사이트 이름 ${site(l)}`).toBe(false);
    };

    activate(app, null);
    await check('ko', metadataForLanguage('ko').title, '처음 닫힌 화면');
    await switchTo(root, 'en');
    await check('en', metadataForLanguage('en').title, '닫은 채 언어 바꿈');
    activate(app, a);
    await check('en', `도면층 정리.dwg - ${site('en')}`, '언어를 바꾼 뒤 열기');
    activate(app, b);
    await check('en', `평면도.dwg - ${site('en')}`, '탭 바꿈');
    await switchTo(root, 'ja');
    await check('ja', `평면도.dwg - ${site('ja')}`, '연 뒤 언어 바꿈');
    activate(app, a);
    await check('ja', `도면층 정리.dwg - ${site('ja')}`, '탭 바꿈');
    activate(app, null);
    await check('ja', metadataForLanguage('ja').title, '닫기');
    await switchTo(root, 'zh-CN');
    await check('zh-CN', metadataForLanguage('zh-CN').title, '닫은 뒤 언어 바꿈');
    activate(app, a);
    await check('zh-CN', `도면층 정리.dwg - ${site('zh-CN')}`, '열기');
    await switchTo(root, 'de');
    await check('de', `도면층 정리.dwg - ${site('de')}`, '연 뒤 언어 바꿈');
    await switchTo(root, 'ko');
    await check('ko', `도면층 정리.dwg - ${site('ko')}`, '한국어로 되돌림');
    activate(app, null);
    await check('ko', metadataForLanguage('ko').title, '닫기');

    // 언어 메뉴(번역층이 앱 머리줄에 붙임 — site-kit language-menu): 항목 다섯은 그 언어로 쓴 이름에 그 언어 lang, 메뉴는 번역하지 않음
    const items = [...document.querySelectorAll<HTMLButtonElement>('.language-list [data-language]')];
    expect(items.map((i) => [i.dataset.language, i.lang, i.textContent])).toEqual([
      ['ko', 'ko', '한국어'],
      ['en', 'en', 'English'],
      ['ja', 'ja', '日本語'],
      ['zh-CN', 'zh-CN', '简体中文'],
      ['de', 'de', 'Deutsch'],
    ]);
    expect(document.querySelector('.language-list')?.getAttribute('translate')).toBe('no');
  });

  it('(나) 소스 꼴: 제목을 쓰는 줄(app·save·filecmds)은 docTitle로, docTitle 꼬리는 site/metadata.json siteName, 번역층은 사이트 이름 꼬리면 앞을 그대로 — 새 제목 자리가 생기면 실패', () => {
    const siteName = (JSON.parse(readFileSync(join(ROOT, 'site/metadata.json'), 'utf8')) as { siteName: string }).siteName;
    expect(src('app/filetext.ts')).toContain(`'${siteName}'`);
    expect(src('app/filetext.ts')).toContain('export const docTitle = (name: string): string =>');
    // document.title에 넣는 줄(=, 견줌 빼고) — 361차 셈. i18n.ts 넷은 번역층(metadata() 둘·제목 고리 둘)
    const SET = /document\.title\s*=(?!=)/;
    const seen: Record<string, number> = {};
    for (const f of ['app/app.ts', 'app/save.ts', 'app/filecmds.ts', 'app/i18n.ts'])
      for (const s of src(f).split('\n'))
        if (SET.test(s)) {
          seen[f] = (seen[f] ?? 0) + 1;
          if (f !== 'app/i18n.ts') expect(s, f).toContain('docTitle(');
        }
    expect(seen).toEqual({ 'app/app.ts': 1, 'app/save.ts': 1, 'app/filecmds.ts': 1, 'app/i18n.ts': 4 });
    for (const f of ['app/app.ts', 'app/save.ts', 'app/filecmds.ts']) expect(src(f), f).not.toContain(' - OpenCAD DWG·DXF`');
    // 활성 문서 제목은 탭 글과 같은 저장 이름(shell.ts refreshTabs의 d.saveName)
    expect(src('app/app.ts')).toContain('document.title = st ? docTitle(st.saveName)');
    expect(src('app/i18n.ts')).toContain("const originalName = metadataForLanguage('ko').siteName;");
    // 제목 고리는 되찾은 원문(titleSource)을 옮겨 쓴다 — 지금 글(current)을 다시 쓰면 한글 없는 다른 언어 값에서 끝없이 돈다((다))
    expect(src('app/i18n.ts')).toContain('else document.title=translate(titleSource,language);');
    expect(src('app/i18n.ts')).not.toContain('document.title=translate(current,language)');
  });

  it('(다) 제목 고리가 끝없이 돌지 않는다 — 다른 언어 쪽(/en/)에서 열고 언어를 바꾼 뒤 열기·닫기(og:title 길)·og:title 없는 닫기·한글 없는 제목, 다른 언어 값이 제목에 든 때(STEP 249차 꼴)', async () => {
    history.replaceState(null, '', '/en/');
    const root = page('en');
    dispose = await installLocalization(root);
    expect(document.documentElement.lang).toBe('en');
    // 제목이 바뀐 차례 수(바뀜 기록을 받은 번). 고리가 돌면(마이크로태스크라 타이머가 서지 않는다) 상한에서 번역층을 떼어 끊는다
    const CAP = 200;
    let passes = 0;
    const counter = new MutationObserver(() => {
      passes++;
      if (passes > CAP) {
        dispose?.();
        dispose = undefined;
      }
    });
    counter.observe(document.querySelector('title')!, { childList: true, subtree: true, characterData: true });
    const app = fakeApp();
    const site = (l: string) => metadataForLanguage(l).siteName;
    // 앱이 쓴 차례 하나 + 번역층이 고쳐 쓴 차례 하나 + 견주고 그치는 차례 — 셋 넘으면 고리
    const step = async (l: string, want: string, name: string, act: () => unknown) => {
      passes = 0;
      await act();
      await titleIs(want, `${l} ${name}`);
      await new Promise((r) => setTimeout(r, 30));
      expect(passes, `${l} ${name}: 제목 바뀜 차례 수`).toBeLessThanOrEqual(3);
      expect(document.title, `${l} ${name}: 그친 뒤`).toBe(want);
      expect(document.documentElement.lang, `${l} ${name}`).toBe(l);
    };
    await step('ja', staticTitle('ja'), '언어 바꿈', () => switchTo(root, 'ja'));
    await step('ja', `plan.dwg - ${site('ja')}`, '한글 없는 이름 열기', () => activate(app, { name: 'plan.dwg', saveName: 'plan.dwg' }));
    await step('ja', staticTitle('ja'), '닫기(og:title)', () => activate(app, null));
    await step('de', staticTitle('de'), '닫은 채 언어 바꿈', () => switchTo(root, 'de'));
    await step('de', `도면층 정리.dwg - ${site('de')}`, '열기', () => activate(app, { name: '도면층 정리.dwg', saveName: '도면층 정리.dwg' }));
    await step('de', staticTitle('de'), '닫기(og:title)', () => activate(app, null));
    document.querySelector('meta[property="og:title"]')!.remove();
    await step('de', 'OpenCAD DWG·DXF', 'og:title 없는 닫기(한글 없는 고유 이름)', () => activate(app, null));
    // 앱 길에는 없음(og:title은 metadata()가 언어마다 다시 쓴다): 다른 언어의 한글 없는 제목 값이 들면 지금 언어 값으로 한 번 고쳐 쓰고 그친다
    await step('de', staticTitle('de'), '다른 언어(en) 제목 값', () => {
      document.title = staticTitle('en');
    });
    counter.disconnect();
  });
});
