// @vitest-environment jsdom
/**
 * 425차: 되돌리기 어려운 일·실수 회복 감사(NC 303·SKP 317차와 같은 주제). 표는 docs/CHANGELOG.md 425차 절.
 * 사용자는 잘못 누른다 — 작은 화면에서는 더 자주. 잘못 누른 한 번으로 다시 만들 수 없는 사용자 자료(최근 문서 바이트·자동 저장본)가 말없이 사라지면 어김
 * (도면 안의 일 — PURGE·도면층 상태·명명된 보기 — 은 UNDO가 되돌려 지킴, 도면 탭 닫기·자동 저장본 「모두 삭제」는 묻는 상자가 있어 지킴):
 *  가) 시작 화면 최근 문서 ✕·「모두 지우기」는 지금처럼 바로 지우되(다른 탭·서비스 워커도 곧 본다) 「되돌리기」 알림을 띄우고(705차부터 24시간 — 전 10초, 올림·초점·숨은 탭 동안
 *      멈춤, 355차 도우미), 되돌리면 이름·크기·때·바이트·차례가 그대로 돌아오며 알림과 함께 빠진 초점은 되살린 줄로 간다. 되돌리지 않고 시간이 지나면 지금처럼 사라진다,
 *  나) 지울 크기 합(열쇠 「이름:크기」로 셈)이 한 파일 최대(RECENT_MAX_SIZE 60 MB)를 넘으면 바이트를 읽지 않고 되돌리기 없이 지금처럼 지운다(휴대폰 탭 메모리),
 *  다) 도면 복구 관리자 줄 「삭제」는 같은 상자 「모두 삭제」처럼 묻는다(관리자는 모달이라 알림 줄이 막 뒤에 가린다) — 「취소」면 남고 「삭제」면 지운다,
 *  라) 새 알림·묻는 글은 알림 영역(aria-live)에서 읽히고 네 언어(en·ja·zh-CN·de) 사전으로 옮겨진다.
 * 진짜 시작 길(src/editor.ts startEditor — names424 꼴)과 시험용 IndexedDB(tests/app/fake-idb — 부른 차례 calls). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { RecentStore } from '../../src/app/recent';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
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
  class QuietEngine extends FakeEngine {
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: QuietEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}

let app: App;
const idb = createFakeIndexedDB();
const shell = () => app.ui as unknown as { recent: RecentStore; refreshRecent(): Promise<void> };
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
async function closeDialogs(): Promise<void> {
  for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
  await quiet();
}

beforeAll(async () => {
  // 명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/autosave'), import('../../src/app/shxfonts')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', idb.indexedDB);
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
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  if (app) {
    closeMenu();
    await closeDialogs();
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await shell().recent.clear();
    await quiet();
  }
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
/** ft()로 가둔 파일 이름(사전 밖이 맞다) */
const MARKED = new RegExp(`${FSI}[^${PDI}]*${PDI}`, 'g');
const MARKS = new RegExp(`[${FSI}${PDI}]`, 'g');
const HANGUL = /[가-힣]/;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
/** 시험이 본 새 알림·묻는 글(라) */
const pieces = new Set<string>();

type Rec = { id: string; name: string; size: number; time: number; data: ArrayBuffer };
const recentRows = () => idb.dbs.get('opencad-2d')?.stores.get('recent')?.rows ?? new Map<unknown, unknown>();
/** 저장소의 최근 문서 기록 그대로(이름·크기·때·바이트) */
const snap = () =>
  JSON.stringify(
    [...recentRows().values()]
      .map((v) => {
        const r = v as Rec;
        return [r.id, r.name, r.size, r.time, [...new Uint8Array(r.data)]];
      })
      .sort(),
  );
const rows = () => [...document.querySelectorAll<HTMLElement>('ul.recent .recent-row')];
const listed = () => rows().map((r) => r.querySelector('.recent-name')?.textContent ?? '');
const del = (name: string) => rows().find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLButtonElement>('.recent-del');
const clearBtn = () => document.querySelector<HTMLButtonElement>('.recent-clear');
const undoBtns = () => [...document.querySelectorAll<HTMLButtonElement>('.toast .toast-action')].filter((b) => b.textContent === '되돌리기');
const toastText = (b: Element) => b.closest('.toast')?.querySelector('.toast-text')?.textContent ?? '';
async function refresh(): Promise<void> {
  await shell().refreshRecent();
  await quiet();
}

/** 조건을 시간 안에서 기다린다(공용 규칙 13번). 못 이루면 어김 목록에 적고 false */
async function until(what: string, ok: () => boolean, fails: string[], timeout = 3000): Promise<boolean> {
  try {
    await vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout, interval: 10 },
    );
    return true;
  } catch {
    fails.push(`기다림 끝남: ${what}`);
    return false;
  }
}

/** 지우기(op) 앞에 최근 문서 값(바이트)을 읽었는가 — 한 파일 최대를 넘는 사본 */
function readBefore(calls: string[], op: 'delete' | 'clear', what: string, fails: string[]): void {
  const at = calls.indexOf(`opencad-2d/recent.${op}`);
  if (at < 0) return void fails.push(`${what}: 저장소에서 지우지 않음(${calls.join(' ') || '부름 없음'})`);
  const read = calls.slice(0, at).filter((c) => c === 'opencad-2d/recent.get' || c === 'opencad-2d/recent.getAll');
  if (read.length) fails.push(`${what}: 지우기 전에 바이트를 읽음(${read.join('·')}) — 한 파일 최대를 넘는 되돌리기 사본`);
}

async function putRecovery(list: [string, string, number][]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('opencad-recovery', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('docs', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('docs', 'readwrite');
      for (const [id, name, savedAt] of list) tx.objectStore('docs').put({ id, name, format: 'dxf', version: 'AC1032', savedAt, size: 2, data: new Uint8Array([48, 10]) });
      tx.oncomplete = () => (db.close(), resolve());
      tx.onerror = () => reject(tx.error);
    };
  });
}

describe('425차 되돌리기 어려운 일·실수 회복(실제 앱)', () => {
  it('가)·라) 최근 문서 ✕·「모두 지우기」 — 바로 지우고 「되돌리기」 알림, 되돌리면 그대로(차례·크기·때·바이트·초점), 되돌리지 않고 시간이 지나면 지금처럼 사라진다', async () => {
    const fails: string[] = [];
    for (const [n, bytes] of [
      ['a425.dxf', [1]],
      ['b425.dxf', [2, 2]],
      ['c425.dxf', [3, 3, 3]],
    ] as const)
      expect(await shell().recent.add(n, new Uint8Array(bytes).buffer)).toBe(true);
    await refresh();
    const before = snap();
    const order = listed();
    expect(order).toEqual(['c425.dxf', 'b425.dxf', 'a425.dxf']);

    // (1) 가운데 줄 ✕ → 「되돌리기」
    del('b425.dxf')!.click();
    if (await until('✕ 뒤 줄 둘', () => listed().length === 2, fails) && recentRows().has('b425.dxf:2')) fails.push('✕: 저장소에서 바로 지우지 않음(지금처럼 바로 지워야 다른 탭이 본다)');
    if (await until('✕ 뒤 「되돌리기」 알림', () => undoBtns().length === 1, fails)) {
      const b = undoBtns()[0]!;
      pieces.add(toastText(b));
      if (!toastText(b).replace(MARKS, '').includes('b425.dxf')) fails.push(`✕ 알림 글에 지운 파일 이름이 없음: ${toastText(b)}`);
      if (b.closest('[aria-live]')?.getAttribute('aria-live') !== 'polite' || b.closest('[aria-hidden="true"]')) fails.push('✕ 알림이 알림 영역(aria-live polite)에서 읽히지 않음');
      // 키보드 사용자: 알림 단추에서 누르면 알림과 함께 초점이 빠진다 — 되살린 줄로
      b.focus();
      b.click();
      if (await until('되돌린 뒤 줄 셋', () => listed().length === 3, fails)) {
        if (snap() !== before) fails.push('✕ 되돌리기: 저장소 기록(이름·크기·때·바이트)이 원래와 다름');
        if (listed().join() !== order.join()) fails.push(`✕ 되돌리기: 차례 ${listed().join(',')} ≠ ${order.join(',')}`);
        const at = document.activeElement?.closest('.recent-row')?.querySelector('.recent-name')?.textContent;
        if (at !== 'b425.dxf' || !document.activeElement?.classList.contains('recent-open')) fails.push(`✕ 되돌리기: 빠진 초점이 되살린 줄로 가지 않음(${document.activeElement?.tagName ?? '없음'} ${at ?? ''})`);
      }
      if (undoBtns().length) fails.push('✕ 되돌리기: 누른 뒤에도 알림이 남음');
    }

    // (2) ✕ 뒤 되돌리지 않고 시간이 지나면(알림이 24시간 뒤 닫힘 — 705차 WCAG 2.2.1 20 Hour Exception, 전에는 10초) 지금처럼 사라진다
    const timers = vi.spyOn(globalThis, 'setTimeout');
    del('a425.dxf')!.click();
    await until('둘째 ✕ 뒤 줄 둘', () => listed().length === 2, fails);
    const shown = await until('둘째 ✕ 뒤 「되돌리기」 알림', () => undoBtns().length === 1, fails);
    const closers = timers.mock.calls.filter((c) => c[1] === 24 * 60 * 60 * 1000).map((c) => c[0] as () => void);
    timers.mockRestore();
    if (shown) {
      if (!closers.length) fails.push('되돌리기 알림을 24시간 뒤 닫는 시계가 없음(사본을 쥔 채 남는다)');
      else closers.at(-1)!();
      if (undoBtns().length) fails.push('24시간이 지나도 되돌리기 알림이 남음');
      await quiet();
      if (recentRows().has('a425.dxf:1') || listed().includes('a425.dxf')) fails.push('되돌리지 않았는데 시간이 지나 다시 나타남');
    }

    // (3) 「모두 지우기」 → 「되돌리기」
    const before2 = snap();
    const order2 = listed();
    clearBtn()!.click();
    if (await until('모두 지우기 뒤 빈 목록', () => !!document.querySelector('ul.recent .recent-empty'), fails) && recentRows().size) fails.push('모두 지우기: 저장소에서 바로 지우지 않음');
    if (await until('모두 지우기 뒤 「되돌리기」 알림', () => undoBtns().length === 1, fails)) {
      const b = undoBtns()[0]!;
      pieces.add(toastText(b));
      if (!toastText(b).includes('2')) fails.push(`모두 지우기 알림 글에 지운 수가 없음: ${toastText(b)}`);
      b.click();
      if (await until('모두 되돌린 뒤 줄 둘', () => listed().length === 2, fails)) {
        if (snap() !== before2) fails.push('모두 지우기 되돌리기: 저장소 기록(이름·크기·때·바이트)이 원래와 다름');
        if (listed().join() !== order2.join()) fails.push(`모두 지우기 되돌리기: 차례 ${listed().join(',')} ≠ ${order2.join(',')}`);
      }
    }
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await shell().recent.clear();
    await refresh();
    expect(fails).toEqual([]);
  });

  it('나) 지울 크기 합이 한 파일 최대(60 MB)를 넘으면 바이트를 읽지 않고 되돌리기 없이 지금처럼 지운다', async () => {
    const fails: string[] = [];
    const now = Date.now();
    // 열쇠·크기만 큰 기록(바이트는 한 자 — 시험이 큰 할당을 만들지 않는다)
    const put = (name: string, size: number, time: number) => recentRows().set(`${name}:${size}`, { id: `${name}:${size}`, name, size, time, data: new Uint8Array([7]).buffer });
    put('huge425.dxf', 70_000_000, now);
    await refresh();
    let mark = idb.calls.length;
    del('huge425.dxf')?.click();
    await until('큰 줄 ✕ 뒤 빈 목록', () => listed().length === 0, fails);
    await quiet();
    readBefore(idb.calls.slice(mark), 'delete', '큰 줄 ✕(70 MB)', fails);
    if (undoBtns().length) fails.push('큰 줄 ✕: 한 파일 최대를 넘는데 되돌리기 알림을 띄움');
    put('big1-425.dxf', 40_000_000, now - 2);
    put('big2-425.dxf', 40_000_000, now - 1);
    await refresh();
    mark = idb.calls.length;
    clearBtn()?.click();
    await until('큰 합 모두 지우기 뒤 빈 목록', () => listed().length === 0, fails);
    await quiet();
    readBefore(idb.calls.slice(mark), 'clear', '큰 합 모두 지우기(40 MB 둘)', fails);
    if (undoBtns().length) fails.push('큰 합 모두 지우기: 한 파일 최대를 넘는데 되돌리기 알림을 띄움');
    if (recentRows().size) fails.push('큰 합 모두 지우기: 저장소에 남음');
    expect(fails).toEqual([]);
  });

  it('다)·라) 도면 복구 관리자 줄 「삭제」는 묻는다 — 한 번 눌러서는 남고, 「취소」면 그대로, 「삭제」면 지운다', async () => {
    const fails: string[] = [];
    const now = Date.now();
    await putRecovery([
      ['zz425a-1', 'rec-a425.dxf', now - 1000],
      ['zz425b-2', 'rec-b425.dxf', now],
    ]);
    void app.run('DRAWINGRECOVERY');
    const box = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="도면 복구 관리자"]');
    const dels = () => [...(box()?.querySelectorAll<HTMLButtonElement>('tbody button') ?? [])].filter((b) => b.textContent === '삭제');
    const left = () => [...(idb.dbs.get('opencad-recovery')?.stores.get('docs')?.rows.keys() ?? [])].filter((k) => String(k).startsWith('zz425')).length;
    const asks = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter((d) => (d.textContent ?? '').includes('지울까요'));
    const btn = (root: HTMLElement, label: string) => [...root.querySelectorAll<HTMLButtonElement>('footer button')].find((b) => b.textContent === label);
    if (await until('관리자 줄 둘', () => dels().length === 2, fails)) {
      const first = dels()[0]!.closest('tr')?.querySelector('td')?.textContent ?? '';
      dels()[0]!.click();
      await quiet();
      if (left() !== 2) fails.push(`관리자 줄 「삭제」 한 번 누름: 묻지 않고 자동 저장본을 지움(남은 ${left()}개)`);
      if (await until('줄 「삭제」의 묻는 상자', () => asks().length === 1, fails)) {
        const q = asks()[0]!;
        const text = q.querySelector('.body')?.textContent ?? '';
        pieces.add(text);
        if (!text.replace(MARKS, '').includes(first)) fails.push(`묻는 글에 지울 자동 저장본 이름(${first})이 없음: ${text}`);
        btn(q, '취소')?.click();
        await quiet();
        if (left() !== 2 || dels().length !== 2) fails.push(`묻는 상자 「취소」: 자동 저장본이 사라짐(남은 ${left()}개·줄 ${dels().length})`);
        dels()[0]?.click();
        if (await until('다시 묻는 상자', () => asks().length === 1, fails)) {
          btn(asks()[0]!, '삭제')?.click();
          if ((await until('「삭제」 뒤 줄 하나', () => dels().length === 1, fails)) && left() !== 1) fails.push(`묻는 상자 「삭제」 뒤 남은 자동 저장본 ${left()}개(1이어야)`);
        }
      }
    }
    await closeDialogs();
    expect(fails).toEqual([]);
  });

  it('라) 새 알림·단추·묻는 글이 네 언어 사전으로 옮겨진다(가둔 파일 이름은 사전 밖)', () => {
    // 위 시험이 본 글 + 고친 뒤 나올 글(고치기 전에는 사전에 없어 실패)
    const all = new Set([...pieces, '되돌리기', `최근 문서에서 지웠습니다: ${FSI}b425.dxf${PDI}`, '최근 문서 2개를 모두 지웠습니다.', `자동 저장본 "${FSI}rec-b425.dxf${PDI}"을(를) 지울까요?`]);
    const left: string[] = [];
    for (const p of all) {
      if (!HANGUL.test(p.replace(MARKED, ''))) continue;
      const miss = LANGS.filter((lang) => [translate(p, lang), translate(p, lang, true)].every((t) => HANGUL.test(String(t).replace(MARKED, ''))));
      if (miss.length) left.push(`「${p.replace(MARKS, '')}」 — ${miss.join('·')}`);
    }
    expect(left).toEqual([]);
  });
});
