// @vitest-environment jsdom
/**
 * 465차 (A) 초점 복귀 감사(WCAG 2.4.3·2.4.7 — NC 343·STEP 354·SKP 357차와 같은 주제, 공통 기준 topic-nc343). 표는 docs/CHANGELOG.md 465차 절.
 * 진짜 시작 길(src/editor.ts startEditor — landmarks446 꼴 가짜: 화면·엔진·글꼴)에서 겹쳐 뜨는 것마다 키보드로 연 단추에 초점 → 열기 → 닫는 길마다 닫고
 * 초점이 연 자리인지·body가 아닌지·바깥 누름 뒤에는 누른 칸에 남는지·aria-expanded가 false인지 본다(어긴 것 목록 전체를 메시지로).
 *  가) 메뉴 단추(응용프로그램 A·객체 스냅 ▾): Esc·Tab·항목·바깥 누름·연 단추 다시 누르기(사파리 꼴 — 초점을 항목에 둔 채 누름: 다시 연다, body로 빠지지 않음)
 *  나) 대화 상자(OpenCAD 정보): Esc·닫기 단추·주 단추·막 누름 → 연 칸, 이미 다른 칸으로 간 초점은 빼앗지 않음
 *  다) 글 편집기: 확인·취소·Esc → 명령행(AutoCAD 꼴 — 앞 차수 판단)에 화면을 옮기지 않고(preventScroll), 「형식 더 보기」·휴대폰 「⋯ 도구 더 보기」를 다시 눌러
 *      접을 때 초점이 접히는 칸 안이면(누름에 단추 초점을 주지 않는 사파리·맥 파이어폭스 꼴) 그 단추로 — 465차가 고침(전에는 숨은 칸에 남았다 body로)
 *  라) 정적 표: preventScroll 없이 쓰는 focus는 파일마다 표와 같다(여는 자리·화살표·Tab 차례·목록 안 칸·상자 안 옮김·다음 차수 다시 그림만),
 *      편집기가 닫거나 하위 상자 뒤 돌려주는 focus와 메뉴·대화 상자가 돌려주는 focus는 preventScroll
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  // 문서는 열지 않는다 — 시작 길이 덮는 저장·받기만 있으면 된다(landmarks446 꼴)
  class StartEngine extends FakeEngine {
    override async build(): Promise<never> {
      return {} as never;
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
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
async function quiet(): Promise<void> {
  await settle();
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
  await settle();
}

let app: App;
const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const menu = () => q('.menu');
const key = (k: string, o: KeyboardEventInit = {}): KeyboardEvent => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o });
  (document.activeElement ?? document.body).dispatchEvent(ev);
  return ev;
};
/** 누름 시작(바깥 누르기 지켜보기는 창 capture 단계 pointerdown) */
const press = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
const name = (el: Element | null): string => (el === document.body ? 'body' : el ? `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}` : 'null');

beforeAll(async () => {
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(window, 'innerWidth', 1280);
  patch(window, 'innerHeight', 800);
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  closeMenu();
  activeEditor()?.cancel();
  for (const b of [...document.querySelectorAll('.dialog-back')]) b.remove();
  if (app) app.cancel(true);
  await quiet();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const u of undo.splice(0).reverse()) u();
});

describe('465차 (A) 가) 메뉴 단추 — 닫는 길마다 연 단추로, aria-expanded false', () => {
  it('응용프로그램 A·객체 스냅 ▾: Esc·Tab·항목·바깥 누름·연 단추 다시 누르기(사파리 꼴)', async () => {
    const fails: string[] = [];
    const openers: [string, HTMLButtonElement | null][] = [
      ['응용프로그램 메뉴', q<HTMLButtonElement>('.app-button')],
      ['객체 스냅 종류', q<HTMLButtonElement>('[aria-label="객체 스냅 종류"]')],
    ];
    const other = q<HTMLElement>('[role="tab"]');
    if (!other) fails.push('바깥 누를 리본 탭이 없음(시험 전제)');
    for (const [label, btn] of openers) {
      if (!btn) {
        fails.push(`${label}: 단추 없음(시험 전제)`);
        continue;
      }
      const open = async (): Promise<boolean> => {
        btn.focus();
        btn.click();
        await quiet();
        const m = menu();
        if (!m || !m.contains(document.activeElement) || btn.getAttribute('aria-expanded') !== 'true') {
          fails.push(`${label} 열기: 메뉴 ${m ? '있음' : '없음'}·초점 ${name(document.activeElement)}·aria-expanded ${btn.getAttribute('aria-expanded')}`);
          return false;
        }
        return true;
      };
      const closed = (how: string, want: Element | null) => {
        if (menu()) fails.push(`${label} ${how}: 메뉴가 남음`);
        if (document.activeElement !== want || document.activeElement === document.body) fails.push(`${label} ${how}: 초점 ${name(document.activeElement)}(바람 ${name(want)})`);
        if (btn.getAttribute('aria-expanded') !== 'false') fails.push(`${label} ${how}: aria-expanded ${btn.getAttribute('aria-expanded')}`);
      };
      if (await open()) {
        key('Escape');
        await quiet();
        closed('Esc', btn);
      }
      if (await open()) {
        key('Tab');
        await quiet();
        closed('Tab', btn);
      }
      if (label === '객체 스냅 종류' && (await open())) {
        // 항목 고르기(켜고 끄기 — 두 번 골라 되돌린다)
        for (let i = 0; i < 2; i++) {
          if (i && !(await open())) break;
          (document.activeElement as HTMLElement).click();
          await quiet();
          closed(`항목 고르기 ${i + 1}`, btn);
        }
      }
      if (other && (await open())) {
        // 바깥 누름: 창 capture 단계가 메뉴를 닫고(돌려주지 않음) 브라우저가 누른 칸에 초점을 준다 — 그 뒤 빼앗아 오지 않는다(③)
        press(other);
        other.focus();
        await quiet();
        closed('바깥 누름', other);
      }
      if (await open()) {
        // 연 단추 다시 누르기(사파리 꼴 — 초점을 항목에 둔 채 누름, 단추는 초점을 받지 않는다): 누름 시작이 메뉴를 닫고 click이 다시 연다(W3C APG 메뉴 단추)
        press(btn);
        btn.click();
        await quiet();
        const m = menu();
        if (!m || !m.contains(document.activeElement) || btn.getAttribute('aria-expanded') !== 'true') fails.push(`${label} 다시 누름: 메뉴 ${m ? '있음' : '없음'}·초점 ${name(document.activeElement)}·aria-expanded ${btn.getAttribute('aria-expanded')}(바람 다시 연 메뉴 안·true)`);
        key('Escape');
        await quiet();
        closed('다시 누른 뒤 Esc', btn);
      }
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('465차 (A) 나) 대화 상자 — 닫는 길마다 연 칸으로, 다른 칸으로 간 초점은 그대로', () => {
  it('OpenCAD 정보: Esc·닫기 단추·주 단추·막 누름 → 연 칸(리본 탭), 코드로 닫기 전에 옮긴 초점은 빼앗지 않음', async () => {
    const fails: string[] = [];
    const tab = q<HTMLElement>('[role="tab"]')!;
    const other = q<HTMLButtonElement>('.app-button')!;
    const open = async (): Promise<HTMLElement | null> => {
      tab.focus();
      void app.run('ABOUT');
      await vi.waitFor(() => expect(q('.dialog-back')).not.toBeNull());
      await quiet();
      const back = q('.dialog-back');
      if (!back?.contains(document.activeElement)) fails.push(`열기: 초점 ${name(document.activeElement)}(바람 상자 안)`);
      return back;
    };
    const ways: [string, (back: HTMLElement) => void, Element][] = [
      ['Esc', () => key('Escape'), tab],
      ['닫기 단추', (back) => q<HTMLButtonElement>('.dialog header .icon-btn', back)!.click(), tab],
      ['주 단추', (back) => q<HTMLButtonElement>('.dialog footer .btn.primary', back)!.click(), tab],
      [
        '막 누름',
        (back) => {
          press(back);
          back.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        },
        tab,
      ],
      [
        '다른 칸으로 옮긴 뒤 코드로 닫기',
        (back) => {
          other.focus();
          back.remove();
        },
        other,
      ],
    ];
    for (const [how, close, want] of ways) {
      const back = await open();
      if (!back) continue;
      close(back);
      await quiet();
      if (back.isConnected) fails.push(`${how}: 상자가 남음`);
      if (document.activeElement !== want) fails.push(`${how}: 초점 ${name(document.activeElement)}(바람 ${name(want)})`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('465차 (A) 다) 글 편집기 — 닫으면 명령행(화면 옮기지 않음), 펼침을 다시 눌러 접으면 그 단추로', () => {
  it('확인·취소·Esc → 명령행 입력란에 { preventScroll: true }', async () => {
    const fails: string[] = [];
    const input = app.cmd.input as HTMLInputElement;
    const got: (FocusOptions | undefined)[] = [];
    patch(input, 'focus', function (this: HTMLElement, o?: FocusOptions) {
      got.push(o);
      HTMLElement.prototype.focus.call(this, o);
    });
    const ways: [string, () => void][] = [
      ['확인', () => q<HTMLButtonElement>('.te-bar .te-ok')!.click()],
      ['취소', () => q<HTMLButtonElement>('.te-bar [title="취소 (Esc)"]')!.click()],
      ['Esc', () => key('Escape')],
    ];
    for (const [how, close] of ways) {
      const p = openTextEditor(app, { mode: 'mtext', label: '초점 465', text: 'abc', height: 2.5, style: 'Standard' });
      await quiet();
      if (!activeEditor()) {
        fails.push(`${how}: 편집기가 열리지 않음`);
        continue;
      }
      got.length = 0;
      close();
      await p;
      await quiet();
      if (activeEditor()) fails.push(`${how}: 편집기가 남음`);
      if (document.activeElement !== input) fails.push(`${how}: 초점 ${name(document.activeElement)}(바람 명령행 — AutoCAD 꼴)`);
      if (!got.length || got.some((o) => o?.preventScroll !== true)) fails.push(`${how}: 명령행 focus 인자 ${JSON.stringify(got)}(바람 모두 {"preventScroll":true})`);
    }
    undo.pop()?.();
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('「형식 더 보기」·「⋯ 도구 더 보기」: 다시 눌러 접을 때 초점이 접히는 칸 안이면(사파리 꼴) 그 단추로, 밖이면 그대로', async () => {
    const fails: string[] = [];
    const kinds: [string, boolean, string, string, string][] = [
      ['형식 더 보기', false, '[aria-label^="형식 더 보기"]', 'te-show-more', '.te-more input'],
      ['도구 더 보기', true, '[aria-label="도구 더 보기"]', 'te-show-sec', '.te-sec input[aria-label="문자 높이"]'],
    ];
    for (const [label, compact, sel, cls, inner] of kinds) {
      const p = openTextEditor(app, { mode: 'mtext', label: `펼침 465 ${label}`, text: 'abc', height: 2.5, style: 'Standard', compact });
      await quiet();
      const ed = activeEditor();
      const bar = q('.te-bar');
      const btn = bar ? q<HTMLButtonElement>(sel, bar) : null;
      if (!ed || !bar || !btn) {
        fails.push(`${label}: 편집기·도구 모음·단추 없음(시험 전제)`);
        ed?.cancel();
        await p;
        continue;
      }
      // 키보드로 펼침 → 접히는 칸 안 칸으로 → 다시 누름(단추는 초점을 받지 않는다 — 사파리 꼴)
      btn.focus();
      btn.click();
      const field = q<HTMLElement>(inner, bar);
      if (!bar.classList.contains(cls) || !field) fails.push(`${label}: 펼치지 못함(${cls} ${bar.classList.contains(cls)}·칸 ${field ? '있음' : '없음'})`);
      field?.focus();
      btn.click();
      if (bar.classList.contains(cls)) fails.push(`${label}: 다시 눌러도 접히지 않음`);
      if (document.activeElement !== btn) fails.push(`${label} 사파리 꼴: 초점 ${name(document.activeElement)}(바람 그 단추 — 숨은 칸에 남으면 브라우저가 body로)`);
      if (compact && btn.getAttribute('aria-expanded') !== 'false') fails.push(`${label}: aria-expanded ${btn.getAttribute('aria-expanded')}`);
      // 초점이 접히는 칸 밖(글 상자)이면 빼앗지 않는다(③)
      btn.click();
      ed.box.focus();
      btn.click();
      if (document.activeElement !== ed.box) fails.push(`${label} 밖에서 접기: 초점 ${name(document.activeElement)}(바람 글 상자 그대로)`);
      ed.cancel();
      await p;
      await quiet();
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('465차 (A) 라) 정적 표 — preventScroll 없이 쓰는 focus·돌려주는 focus', () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
    });
  const SRC = new Map(walk(join(ROOT, 'src/app')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')]));

  it('preventScroll 없는 focus(파일마다 — 여는 자리·화살표·Tab 차례·목록 안 칸·상자 안 옮김·오류 칸, 다음 차수 다시 그림 넷)가 표와 같다', () => {
    const got: Record<string, number> = {};
    for (const [f, t] of [...SRC].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const n = t.split('\n').filter((l) => /\.focus(?:\?\.)?\(/.test(l) && !l.includes('preventScroll') && !/^\s*(?:\/\/|\*)/.test(l)).length;
      if (n) got[f] = n;
    }
    expect(got).toEqual({
      'src/app/annoscale-ui.ts': 3, // 여는 자리(목록)
      'src/app/app.ts': 1, // this.cmd.focus() — CommandLine.focus가 preventScroll
      'src/app/arctext.ts': 1, // 여는 자리
      'src/app/blkcmds-palette.ts': 4, // 화살표 1·여는 자리 3
      // 도면 비교 설정 다시 채운 뒤 같은 칸은 570차가 preventScroll로(compare-ui.ts 0)
      'src/app/copytolayer.ts': 1, // 여는 자리
      'src/app/designcenter.ts': 4, // 화살표 2(탭 줄·나무 — 572차)·여는 자리 2(다시 그린 나무 줄로 돌려줌은 572차가 preventScroll로)
      'src/app/dimstyle.ts': 1, // 탭 화살표 1(다시 그린 탭은 570차가 preventScroll로)
      'src/app/fieldcmds.ts': 1, // 도면에서 객체를 고르고 온 뒤 다음 칸(특성)으로 옮김 — 넘치는 상자에서 그 칸이 보여야 한다(749차)
      'src/app/layerfilter-ui.ts': 5, // 트리 화살표 2·여는 자리 3
      'src/app/layerqty-panel.ts': 2, // 화살표로 이웃한 줄(굴리는 표 안 — 그 줄이 보여야 한다)·다시 센 표의 같은 차례 단추(없으면 머리의 접기 단추)(783차)
      'src/app/mgr-ui.ts': 2, // 화살표 1·여는 자리 1
      'src/app/polar-addlist.ts': 8, // 목록 안 고치기 칸 열고 닫기(굴리는 목록 안)
      'src/app/refedit-ui.ts': 1, // 탭 화살표
      'src/app/roompanel.ts': 11, // 화살표·지운 뒤 다음 줄(굴리는 목록 안 — 그 줄이 보여야 한다)·빈 목록의 첫 단추, 단추를 감춘 작은 화면이면 접기 단추(머리 줄 — 늘 보인다)·다시 만든 단추 줄(777차)·설정을 펴고 접을 때 첫 칸과 톱니 단추·안쪽 도형을 바꾼 줄의 단추(778차)·앞 목록을 고르는 칸과 「같은 방으로 보기」를 누른 줄·다시 만든 띠의 같은 차례 단추(779차)
      'src/app/roomfin-ui.ts': 2, // 마감 물량을 펴면 첫 높이 칸, 모르는 자리를 물으면 첫 고르기(둘 다 굴리는 칸 안의 여는 자리 — 787차)
      'src/app/roomset.ts': 1, // 도면층을 더 보인 뒤 첫 새 칸(굴리는 칸 안)
      'src/app/sysvars.ts': 1, // 고치기 칸 열기
      'src/app/tablecmds.ts': 3, // 셀 다음 칸 2·여는 자리 1
      'src/app/textedit/editor.ts': 8, // 여는 자리 1·도구 모음 → 글 상자 7(편집기 안 옮김)
      'src/app/titleset-ui.ts': 1, // Enter로 아래 줄의 같은 칸(굴리는 표 안 — 그 칸이 보여야 한다)(792차)
      'src/app/ui/dom.ts': 9, // 메뉴 화살표·여는 자리 2·대화 상자 Tab 가두기 3·여는 자리·오류 칸·폼 여는 자리
      'src/app/ui/palettes.ts': 3, // 찾기 여는 자리·탭 화살표·여는 자리(다시 그린 특성 칸은 570차가 preventScroll로)
      'src/app/ui/shell.ts': 6, // Tab 차례 잇기(focusAfter)·건너뛰기·탭 화살표 3·최근 목록 되살린 줄(알림 → 목록 다른 자리 — 스크롤이 맞음, 570차 셈)
      'src/app/util2-misc.ts': 4, // 목록 고르기 → 칸 3·여는 자리
    });
  });

  it('돌려주는 focus는 preventScroll — 메뉴·대화 상자·접힌 패널·시트, 편집기 닫기(명령행)·하위 상자 뒤 글 상자·펼침 접기(465차)', () => {
    const dom = SRC.get('src/app/ui/dom.ts')!;
    expect(dom).toContain('back.focus({ preventScroll: true });');
    expect(dom).toContain('opener.focus({ preventScroll: true });');
    expect(SRC.get('src/app/ui/shell.ts')).toContain('if (back && inside && f.btn.isConnected) f.btn.focus({ preventScroll: true });');
    expect(SRC.get('src/app/ui/palettes.ts')).toContain('if (opener?.isConnected) opener.focus({ preventScroll: true });');
    const ed = SRC.get('src/app/textedit/editor.ts')!;
    const close = ed.slice(ed.indexOf('  private close(): void {'), ed.indexOf('  /** 지금 내용(편집기는 닫지 않는다) */'));
    expect(close).toContain('focus?.({ preventScroll: true })');
    // 글 상자로 돌려주는 자리: 하위 상자 뒤 7(스택 특성·줄 간격·단·필드·필드 편집·색·적용)과 열린 직후 되돌림 1은 preventScroll, 나머지 8은 여는 자리·도구 모음 안 옮김
    expect([ed.split('this.box.focus({ preventScroll: true })').length - 1, ed.split('this.box.focus()').length - 1]).toEqual([8, 8]);
    for (const fn of ['async stackProps(', 'setLineSpacing(', 'setColumns(', 'async insertField(', 'async editField(', 'private setProps(']) {
      const body = ed.slice(ed.indexOf(fn), ed.indexOf('\n  }\n', ed.indexOf(fn)));
      expect(body, fn).toContain('this.box.focus({ preventScroll: true })');
      expect(body, fn).not.toContain('this.box.focus()');
    }
    // 펼침 둘: 접을 때 초점이 접히는 칸 안이면 그 단추로
    expect(ed.match(/closest\('\.te-(?:more|sec)'\)\) (?:more|tools)\.focus\(\{ preventScroll: true \}\)/g)?.length ?? 0).toBe(2);
  });
});
