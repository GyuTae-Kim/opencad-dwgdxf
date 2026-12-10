// @vitest-environment jsdom
/**
 * 369차: 저장소 실패 견딤 감사(STEP 256차와 같은 주제 — 기능 쪽 견딤). 표는 docs/CHANGELOG.md 369차 절.
 * 브라우저 저장소가 막히거나(사생활 보호 창·저장소 끔·iframe — localStorage에 닿기만 해도 SecurityError), 가득 차거나(setItem·IndexedDB put이
 * QuotaExceededError), 깨져도(다른 꼴 값) 앱은 도면을 열고·고치고·저장(내려받기)하고, 설정은 기본값으로 쓰다가 바꾸면 그 창에서는 듣는다.
 * 가) 공용 보관 값(prefstore.ts — mgr-ui의 「이번 세션만」 prefGet/prefSet을 옮김): 쓰기에 실패하면 이 창 기억, 읽기는 이 창 기억 먼저
 *     (전에는 저장소 먼저라 가득 찬 저장소의 옛 값이 이 창에서 바꾼 값을 가렸다 — 이 브라우저 시스템 변수·OPTIONS 값 모두)
 * 나) 설정·시스템 변수(실제 App — 명령으로 바꿈): SAVETIME·COLORTHEME(테마 단추 꼴)·HYPERLINKOPTIONS·XFADECTL·PICKBOX·COMPAREPROPS(641차 전 COMPARETEXT — 이제 도면 변수)·OFFSETGAPTYPE·보기 스냅
 * 다) 깨진 값: util2-ui loadPref는 꼴이 기본값과 다르면 기본값(MATCHPROP 설정이 new Set(5)로 던지던 것), 자동 저장 목록의 다른 꼴 항목은 거른다
 * 라) 자동 저장(IndexedDB): 열기 onerror·onblocked·SecurityError, put QuotaExceededError — 편집은 그대로, 자동 저장본을 남기지 못하면 새 판으로 새로 고치지 않는다
 * 마) 저장소를 모두 막고 견본 도면 열기·테마 두 번·SAVETIME·자동 저장·QSAVE(내려받기) — 잡히지 않은 예외·거부 0
 * 바) 셈: 저장소에 직접 닿는 자리(파일마다 줄 수)가 표 밖으로 새로 생기면 실패 — 새 자리는 공용 prefstore를 쓰거나 이 창 기억을 두고 표에 더한다
 * 가짜 저장소는 globalThis의 localStorage·sessionStorage·indexedDB 게터로 끼우고 끝에 원래 서술자로 돌린다. 가짜 시계는 setInterval만(자동 저장 30초 시계).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocState } from '../../src/app/docstate';
import { prefGet, prefSet } from '../../src/app/mgr-ui';
import { autosaveNow, listRecovery, registerAutosaveCommands, saveTime } from '../../src/app/autosave';
import { colorTheme, registerThemeCommands, setColorTheme } from '../../src/app/theme';
import { registerHyperlinkCommands } from '../../src/app/hyperlink';
import { registerRefEditCommands, xfadectl } from '../../src/app/refedit';
import { browserSysvar, setBrowserSysvar } from '../../src/app/sysvars';
import { getCompareVar, setCompareVars } from '../../src/app/compare-vars';
import { offsetGapType, setOffsetGapType } from '../../src/app/modify';
import { readViewSnaps, storeViewSnaps } from '../../src/app/ui/mobileview';
import { loadPref } from '../../src/app/util2-ui';
import { matchSettings } from '../../src/app/editcmds';
import { applyUpdate } from '../../src/app/pwa-app';
import { RecentStore } from '../../src/app/recent';
import { registerSaveCommands } from '../../src/app/save';
import { download } from '../../src/app/export';
import { toast } from '../../src/app/ui/dom';
import { type RealApp, makeApp, settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길(App.openFile)이 부르는 불러오는 동안의 미리보기만 더한다(listeners364 꼴)
  class OpenView extends FakeView {
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 10;
  // 워커 대신 DXF 읽기로 문서를 돌려주고(listeners364 꼴), 저장은 작은 바이트(자동 저장·QSAVE가 쓴다)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 저장소(막힘·가득 참·깨짐)
// ---------------------------------------------------------------------------

type Mode = 'ok' | 'blocked' | 'full';
let mode: Mode = 'ok';
const insecure = () => new DOMException('The operation is insecure.', 'SecurityError');
const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');

/** 읽기는 되고 가득 차면 쓰기만 던지는 Storage(막힘은 게터가 던진다) */
class FakeStorage {
  readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (mode === 'full') throw quota();
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
  clear(): void {
    this.map.clear();
  }
}
const local = new FakeStorage();
const session = new FakeStorage();
/** null이면 indexedDB에 닿기만 해도 SecurityError(사생활 보호 창·iframe 꼴) */
let idb: unknown = null;
const original: Record<string, PropertyDescriptor | undefined> = {};
const GLOBALS: [string, () => unknown][] = [
  [
    'localStorage',
    () => {
      if (mode === 'blocked') throw insecure();
      return local;
    },
  ],
  [
    'sessionStorage',
    () => {
      if (mode === 'blocked') throw insecure();
      return session;
    },
  ],
  [
    'indexedDB',
    () => {
      if (idb === null) throw insecure();
      return idb;
    },
  ],
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

/** tests/app/fake-idb.ts 위에 실패 갈래만: 열기가 onerror·onblocked로 끝남, put이 QuotaExceededError로 끝남 */
function failingIdb(fail: { open?: 'error' | 'blocked'; put?: 'quota' }) {
  const base = createFakeIndexedDB();
  const quotaPuts = (db: Loose) => {
    const tx0 = db.transaction.bind(db);
    db.transaction = (n: string, m?: string) => {
      const tx = tx0(n, m);
      const os0 = tx.objectStore;
      tx.objectStore = (s: string) => ({
        ...os0(s),
        put: () => {
          const r: Loose = {};
          setTimeout(() => {
            r.error = quota();
            r.onerror?.();
            tx.onerror?.();
            tx.onabort?.();
          }, 0);
          return r;
        },
      });
      return tx;
    };
  };
  const indexedDB = {
    open(name: string, version?: number): Loose {
      if (fail.open) {
        const req: Loose = {};
        setTimeout(() => {
          if (fail.open === 'error') {
            req.error = new DOMException('open failed', 'UnknownError');
            req.onerror?.();
          } else req.onblocked?.();
        }, 0);
        return req;
      }
      const req: Loose = base.indexedDB.open(name, version);
      if (fail.put !== 'quota') return req;
      // 앱이 단 onsuccess 앞에서 연결의 put을 감싼다(가짜는 나중에 onsuccess를 부른다)
      let ok: (() => void) | null = null;
      Object.defineProperty(req, 'onsuccess', {
        configurable: true,
        get: () => ok,
        set: (f: (() => void) | null) => {
          ok = f
            ? () => {
                quotaPuts(req.result);
                f();
              }
            : null;
        },
      });
      return req;
    },
  };
  return { ...base, indexedDB };
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

beforeAll(async () => {
  for (const [name, get] of GLOBALS) {
    original[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, get });
  }
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  // QSAVE가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await import('../../src/app/fieldcmds');
});
afterAll(() => {
  // 다른 시험에 새지 않게 원래 저장소로
  for (const [name] of GLOBALS) {
    const d = original[name];
    if (d) Object.defineProperty(globalThis, name, d);
    else delete (globalThis as Record<string, unknown>)[name];
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});
beforeEach(() => {
  mode = 'ok';
  idb = createFakeIndexedDB().indexedDB;
  local.clear();
  session.clear();
  unhandled.length = 0;
  vi.mocked(toast).mockClear();
  vi.mocked(download).mockClear();
});
afterEach(() => {
  mode = 'ok';
  vi.useRealTimers();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

/** 명령을 돌리고 물음마다 답을 넣는다(가짜 명령행 — 진짜 App.onInput) */
async function answer(h: RealApp, name: string, ...inputs: string[]): Promise<void> {
  const run = h.app.run(name);
  for (const t of inputs) {
    await settle();
    h.cmd.host.submit(t);
  }
  await settle();
  await run;
}

/** 이 창 기억을 비운다(저장소가 될 때 지우기 — 성공한 쓰기는 이 창 기억을 지운다) */
function forget(...keys: string[]): void {
  mode = 'ok';
  for (const k of keys) prefSet(k, null);
}

// ---------------------------------------------------------------------------
// 가) 공용 보관 값
// ---------------------------------------------------------------------------

describe('가) 공용 보관 값(prefGet/prefSet) — 쓰기에 실패하면 이 창만, 읽기는 이 창 기억 먼저', () => {
  const K = 'opencad.t369.pref';
  afterEach(() => forget(K));

  it('막힘(닿기만 해도 SecurityError): 기본값(null)으로 읽고, 바꾸면 이 창에서 듣는다 — 남기지 못했음을 돌려준다', () => {
    mode = 'blocked';
    expect(prefGet(K)).toBeNull();
    expect(prefSet(K, '1')).toBe(false);
    expect(prefGet(K)).toBe('1');
    expect(prefSet(K, null)).toBe(false);
    expect(prefGet(K)).toBeNull();
  });

  it('가득 참(쓰기만 QuotaExceededError): 저장소에 옛 값이 있어도 이 창에서 바꾼 값을 읽는다(전에는 옛 값이 가림)', () => {
    local.map.set(K, '0');
    mode = 'full';
    expect(prefSet(K, '1')).toBe(false);
    expect(prefGet(K)).toBe('1');
  });

  it('대조: 저장소가 되면 남기고(true) 이 창 기억을 지운다 — 다른 창이 바꾼 값도 그대로 읽는다', () => {
    mode = 'full';
    prefSet(K, '1');
    mode = 'ok';
    expect(prefSet(K, '2')).toBe(true);
    expect(local.map.get(K)).toBe('2');
    local.map.set(K, '3');
    expect(prefGet(K)).toBe('3');
  });
});

// ---------------------------------------------------------------------------
// 나) 설정·시스템 변수(실제 App)
// ---------------------------------------------------------------------------

describe('나) 설정·시스템 변수 — 기본값으로 쓰다가 바꾸면 그 창에서는 듣는다(새로 고치면 잊어도 됨)', () => {
  let h: RealApp;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    h = makeApp();
  });
  afterEach(() => {
    h.app.cancel(true);
    forget('opencad.savetime', 'opencad.offsetgaptype', 'opencad.sysvar.PICKBOX', 'opencad.compare.COMPAREPROPS', 'opencad-dwgdxf.mobile-snaps', 'opencad.hyperlinkoptions', 'opencad.xfadectl');
    setColorTheme(0);
  });

  it.each(['blocked', 'full'] as const)('SAVETIME(%s): 0으로 끄면 자동 저장이 꺼지고, OPTIONS 저장 간격(보관 값)도 읽는다', async (m) => {
    local.map.set('opencad.savetime', '7');
    mode = m;
    registerAutosaveCommands(h.app);
    expect(saveTime()).toBe(m === 'blocked' ? 10 : 7);
    await answer(h, 'SAVETIME', '0');
    expect(h.out().at(-1)).toBe('자동 저장을 껐습니다.');
    expect(saveTime(), 'SAVETIME 0 뒤').toBe(0);
    // OPTIONS 「저장 간격 분」은 같은 열쇠를 보관 값으로 쓴다(options.ts)
    prefSet('opencad.savetime', '15');
    expect(saveTime(), 'OPTIONS 저장 간격 뒤').toBe(15);
  });

  it.each(['blocked', 'full'] as const)('COLORTHEME(%s): 밝게로 바꾸면 그 값을 읽고, 테마 단추(밝게 ↔ 어둡게)가 어둡게로 돌아온다', async (m) => {
    mode = m;
    registerThemeCommands(h.app);
    await answer(h, 'COLORTHEME', '1');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(colorTheme(), 'COLORTHEME 1 뒤').toBe(1);
    // Shell.toggleTheme 꼴(제목 막대 단추)
    setColorTheme(colorTheme() === 1 ? 0 : 1);
    expect(colorTheme(), '단추 한 번 뒤').toBe(0);
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('HYPERLINKOPTIONS(막힘): N을 고르면 이 창에서 듣는다 — 저장하지 못한 알림은 그대로', async () => {
    mode = 'blocked';
    registerHyperlinkCommands(h.app);
    await answer(h, 'HYPERLINKOPTIONS', 'N');
    expect(vi.mocked(toast)).toHaveBeenCalledWith('설정을 저장하지 못했습니다.', 'warn');
    const again = h.app.run('HYPERLINKOPTIONS');
    await settle();
    expect(h.cmd.prompt).toContain('<아니오>');
    h.app.cancel();
    await again;
  });

  it('XFADECTL(막힘): 바꾼 흐림 정도를 이 창에서 쓴다', async () => {
    mode = 'blocked';
    registerRefEditCommands(h.app);
    expect(xfadectl()).toBe(50);
    await answer(h, 'XFADECTL', '30');
    expect(xfadectl()).toBe(30);
  });

  // 641차: 비교 변수는 레지스트리 변수(COMPAREPROPS — 「Saved in: Registry」)로 센다. COMPARETEXT는 도면 변수(「Saved in: Drawing」)라
  // 이제 이 브라우저가 아니라 그 도면의 변수 사전에 둔다(tests/app/comparevars641)
  it('가득 참: 이 브라우저 시스템 변수(PICKBOX)·비교 변수(COMPAREPROPS)·OFFSETGAPTYPE — 저장소의 옛 값이 바꾼 값을 가리지 않는다', () => {
    local.map.set('opencad.sysvar.PICKBOX', '3');
    local.map.set('opencad.compare.COMPAREPROPS', '3');
    local.map.set('opencad.offsetgaptype', '2');
    mode = 'full';
    expect([browserSysvar('PICKBOX'), getCompareVar('COMPAREPROPS'), offsetGapType()]).toEqual([3, 3, 2]);
    expect(setBrowserSysvar('PICKBOX', 12)).toBeNull();
    setCompareVars({ COMPAREPROPS: 1 });
    setOffsetGapType(1);
    expect([browserSysvar('PICKBOX'), getCompareVar('COMPAREPROPS'), offsetGapType()]).toEqual([12, 1, 1]);
  });

  it('보기 모드 스냅(막힘): 칩으로 고른 스냅을 다시 보기 모드에 들 때 읽는다', () => {
    mode = 'blocked';
    expect(readViewSnaps()).toBeNull();
    storeViewSnaps(['end', 'mid']);
    expect(readViewSnaps()).toEqual(['end', 'mid']);
  });

  it('대조: 저장소가 되면 바꾼 값을 이 브라우저에 남긴다', async () => {
    registerAutosaveCommands(h.app);
    registerThemeCommands(h.app);
    await answer(h, 'SAVETIME', '3');
    await answer(h, 'COLORTHEME', '1');
    expect(local.map.get('opencad.savetime')).toBe('3');
    expect(local.map.get('opencad.colortheme')).toBe('1');
  });
});

// ---------------------------------------------------------------------------
// 다) 깨진 값
// ---------------------------------------------------------------------------

describe('다) 깨진 값은 기본값 — 앱을 멈추지 않는다', () => {
  it('loadPref: 저장값의 꼴이 기본값과 다르면 기본값(MATCHPROP 설정이 new Set(5)로 던지던 것)', () => {
    // 저장값이 없을 때(기본값은 기억하지 않는다) 켠 설정 수
    const all = matchSettings().size;
    local.map.set('opencad.matchprop.off', '5');
    local.map.set('opencad.t369.obj', 'null');
    local.map.set('opencad.t369.num', '"x"');
    expect(() => matchSettings()).not.toThrow();
    expect(matchSettings().size).toBe(all);
    expect(loadPref<string[]>('opencad.t369.arr', [])).toEqual([]);
    expect(loadPref('opencad.t369.obj', { filters: {} })).toEqual({ filters: {} });
    expect(loadPref('opencad.t369.num', 4)).toBe(4);
  });

  it('대조(이미 거름): 테마·SAVETIME·시스템 변수·비교 변수·OFFSETGAPTYPE·보기 스냅의 다른 꼴·범위 밖 값은 기본값', () => {
    for (const [k, v] of [
      ['opencad.colortheme', '{"a":1}'],
      ['opencad.savetime', 'abc'],
      ['opencad.sysvar.PICKBOX', '999'],
      ['opencad.compare.COMPAREPROPS', 'x'],
      ['opencad.offsetgaptype', '7'],
      ['opencad-dwgdxf.mobile-snaps', 'zzz,end'],
    ])
      local.map.set(k!, v!);
    expect([colorTheme(), saveTime(), browserSysvar('PICKBOX'), getCompareVar('COMPAREPROPS'), offsetGapType()]).toEqual([0, 10, 5, 0, 0]);
    expect(readViewSnaps()).toEqual(['end']);
  });
});

// ---------------------------------------------------------------------------
// 라) 자동 저장·최근 문서(IndexedDB)
// ---------------------------------------------------------------------------

describe('라) 자동 저장(IndexedDB) — 막힘·가득 참·깨짐', () => {
  let h: RealApp;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    h = makeApp();
    h.st.session.dirty = true;
  });
  afterEach(() => h.app.cancel(true));

  /** 새 판으로 바꾸기(pwa-app applyUpdate)에서 「자동 저장하고 새로 고침」을 누른다 */
  async function update(): Promise<{ done: boolean; reloaded: boolean }> {
    const apply = vi.fn();
    const p = applyUpdate(h.app, apply);
    await vi.waitFor(() => expect(document.querySelector('.dialog')).not.toBeNull());
    [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '자동 저장하고 새로 고침')!.click();
    const done = await p;
    document.body.replaceChildren();
    return { done, reloaded: apply.mock.calls.length > 0 };
  }

  it('put이 QuotaExceededError면 자동 저장본이 없다 — 새 판으로 새로 고치지 않는다(저장하지 않은 도면을 잃지 않게)', async () => {
    idb = failingIdb({ put: 'quota' }).indexedDB;
    expect(await autosaveNow(h.app)).toBe(0);
    expect(await update()).toEqual({ done: false, reloaded: false });
    expect(h.st.session.dirty, '편집 그대로').toBe(true);
  });

  it('대조: 저장소가 되면(실패 뒤 다시) 자동 저장본을 남기고 새로 고친다', async () => {
    idb = failingIdb({ put: 'quota' }).indexedDB;
    await autosaveNow(h.app);
    idb = createFakeIndexedDB().indexedDB;
    expect(await autosaveNow(h.app)).toBe(1);
    expect(await update()).toEqual({ done: true, reloaded: true });
  });

  it.each([
    ['onerror', (): unknown => failingIdb({ open: 'error' }).indexedDB],
    ['onblocked', (): unknown => failingIdb({ open: 'blocked' }).indexedDB],
    ['SecurityError', (): unknown => null],
  ] as const)('열기 %s: 자동 저장·목록은 조용히 건너뛴다(편집 그대로)', async (_n, make) => {
    idb = make();
    expect(await autosaveNow(h.app)).toBe(0);
    expect(await listRecovery()).toEqual([]);
    expect(h.st.session.dirty).toBe(true);
  });

  it('깨짐: 다른 꼴 항목(번호 id·이름 없음·바이트 없음)은 목록에서 거르고 시작 알림이 던지지 않는다', async () => {
    const fake = createFakeIndexedDB();
    const good = { id: 'zzother-1', name: 'a.dxf', format: 'dxf', version: 'AC1032', savedAt: 2, size: 1, data: new Uint8Array([1]) };
    fake.dbs.set('opencad-recovery', {
      version: 1,
      stores: new Map([
        [
          'docs',
          {
            keyPath: 'id',
            rows: new Map<unknown, unknown>([
              [7, { id: 7, name: 'n.dxf', savedAt: 1, data: new Uint8Array([1]) }],
              ['zzother-2', { id: 'zzother-2', name: 5, savedAt: 3 }],
              ['zzother-3', { id: 'zzother-3', name: 'b.dxf', savedAt: 4 }],
              [good.id, good],
            ]),
          },
        ],
      ]),
    });
    idb = fake.indexedDB;
    expect((await listRecovery()).map((e) => e.id)).toEqual([good.id]);
    registerAutosaveCommands(h.app);
    await vi.waitFor(() => expect(vi.mocked(toast)).toHaveBeenCalledWith('복구할 수 있는 도면이 1개 있습니다. DRAWINGRECOVERY로 여십시오.', 'warn', 8000));
  });

  it('최근 문서: 열기가 onblocked로 끝나도 목록 약속이 끝난다(빈 목록)', async () => {
    idb = failingIdb({ open: 'blocked' }).indexedDB;
    const hang = new Promise((r) => setTimeout(() => r('기다림에 남음'), 500));
    expect(await Promise.race([new RecentStore().list(), hang])).toEqual([]);
    expect(await Promise.race([new RecentStore().add('a.dxf', new Uint8Array(4).buffer), hang])).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 마) 저장소를 모두 막고 — 도면 열기·설정·자동 저장·저장(내려받기)
// ---------------------------------------------------------------------------

describe('마) 저장소를 모두 막고(localStorage·sessionStorage·indexedDB 모두 SecurityError) 앱이 하는 일', () => {
  beforeAll(() => {
    // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(listeners364 꼴)
    vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  });
  afterAll(() => vi.restoreAllMocks());

  it('견본 도면 열기·테마 단추 두 번·SAVETIME·AUTOSAVENOW·QSAVE(내려받기) — 잡히지 않은 예외·거부 0', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    mode = 'blocked';
    idb = null;
    const h = makeApp();
    registerAutosaveCommands(h.app);
    registerThemeCommands(h.app);
    registerSaveCommands(h.app);
    const bytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
    const st = await h.app.openFile('opencad-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample');
    expect(st, '도면 열기').toBeTruthy();
    expect(h.app.active).toBe(st);
    setColorTheme(colorTheme() === 1 ? 0 : 1);
    expect(colorTheme()).toBe(1);
    setColorTheme(colorTheme() === 1 ? 0 : 1);
    expect(colorTheme()).toBe(0);
    await answer(h, 'SAVETIME', '5');
    expect(saveTime()).toBe(5);
    st!.session.dirty = true;
    await answer(h, 'AUTOSAVENOW');
    await answer(h, 'QSAVE');
    expect(vi.mocked(download)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(download).mock.calls[0]![1]).toBe('opencad-sample.dxf');
    expect(st!.session.dirty, '저장 뒤').toBe(false);
    h.app.cancel(true);
    forget('opencad.savetime');
    setColorTheme(0);
  });
});

// ---------------------------------------------------------------------------
// 바) 셈 — 저장소에 직접 닿는 자리(주석 줄 빼고 파일마다 줄 수)
// ---------------------------------------------------------------------------

/** 파일 → 줄 수와 까닭(쓰기에 실패해도 그 창에서 듣는 꼴) */
const DIRECT: Record<string, [number, string]> = {
  'src/app/prefstore.ts': [2, '공용 보관 값 — 쓰기 실패면 이 창 기억, 읽기는 기억 먼저'],
  'src/app/theme.ts': [2, '첫 화면 조각 — 공용 모듈을 들이지 않고 남기지 못한 테마 한 변수'],
  'src/app/assocarray-core.ts': [2, '기억(assocMemo) 먼저'],
  // 410차: FIELDEVAL 읽기가 getItem 둘(수·null 확인)을 한 번 읽기로 합쳐 5 → 4(빈 글은 기본값 — 저장된 값 읽기 견딤)
  // 639차: FIELDEVAL이 도면 변수(DICTIONARYVAR)로 옮겨 읽기·쓰기 두 줄이 빠짐 4 → 2(FIELDDISPLAY만 — 사용자 설정)
  'src/app/fieldcmds.ts': [2, '기억(display) 먼저'],
  'src/app/filecmds-stamp.ts': [2, '기억(cached) 먼저, normalizeStamp'],
  'src/app/ctblib.ts': [2, '불러온 표는 기억(tables) — 한 번 되살림'],
  'src/app/selcycle.ts': [2, 'app.selectionCycling에 둠'],
  'src/app/ui/palettes.ts': [4, '폭·시트 높이는 팔레트가 들고 있음(만들 때 한 번 읽음)'],
  'src/app/ui/mobileview.ts': [2, '보기 모드 — 시작할 때 한 번 읽음(보기 스냅은 공용)'],
  // util2-ui.ts loadPref/savePref는 380차부터 공용 보관 값(prefstore)을 쓴다 — 저장소에 직접 닿지 않음
  'src/app/openmarker.ts': [3, 'sessionStorage 여는 중 표시 — 못 쓰면 표시하지 않음(설정 아님)'],
  'src/app/textedit/palette.ts': [2, 'sessionStorage 고른 셀 — 보기 상태(설정 아님)'],
  'src/app/autosave.ts': [1, 'indexedDB — try·onerror·onblocked → 다음 차례에 다시(숨김·30초 시계가 남기지 못하면 한 번 알림 — 400차)'],
  'src/app/recent.ts': [1, 'indexedDB — 약속 안·onerror·onblocked → 거부를 부르는 쪽이 잡음'],
  'src/app/fontstore.ts': [1, 'indexedDB — try·onerror·onblocked → 건너뜀(남기지 못했음을 돌려주고 shxfonts가 알림 — 400차)'],
};

function srcFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? srcFiles(p) : /\.ts$/.test(n) ? [p] : [];
  });
}

describe('바) 셈 — 저장소에 직접 닿는 자리가 표 밖으로 새로 생기면 실패', () => {
  it('src에서 localStorage·sessionStorage·indexedDB에 닿는 코드 줄(주석 줄 빼고)이 표와 같다', () => {
    const root = process.cwd();
    const seen: Record<string, number> = {};
    for (const f of srcFiles(join(root, 'src'))) {
      const n = readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l) && /\b(localStorage|sessionStorage|indexedDB)\b/.test(l)).length;
      if (n) seen[relative(root, f).split('\\').join('/')] = n;
    }
    expect(seen).toEqual(Object.fromEntries(Object.entries(DIRECT).map(([k, [n]]) => [k, n])));
  });
});
