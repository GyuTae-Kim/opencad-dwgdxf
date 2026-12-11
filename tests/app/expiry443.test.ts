// @vitest-environment jsdom
/**
 * 443차: 시간 지나 잃는 자료 감사(WCAG 2.2.6 — AAA라 판단 거리, NC 321·STEP 332·SKP 335차와 같은 주제). 표는 docs/CHANGELOG.md 443차 절.
 * 인지·기억 장애·느리게 일하는 사용자는 「며칠 뒤 다시 오면 최근 문서가 있겠지」라고 믿는다. 앱은 navigator.storage.persist()를 부르지 않으므로(Firefox가
 * 권한 물음 창을 띄우는 끼어듦 — 2.2.4, 저절로 부르지 않는다) 비공개 창 닫음·Safari 7일·저장 공간 압박에 브라우저가 이 사이트 자료를 지울 수 있다.
 *  가) 자료 자리 표: IndexedDB 셋(최근 문서·자동 저장본·SHX 글꼴)·localStorage를 바로 읽고 쓰는 파일 아홉(나머지는 prefstore)·sessionStorage 둘·
 *      Cache Storage는 서비스 워커만, 최근 문서 한도(8개·한 파일 60 MB). 진짜 앱이 연 저장소도 표 안,
 *  나) persist()·persisted()·estimate()를 부르는 곳 0(소스 글), 진짜 앱이 시작·최근 문서 넣기·시작 화면 다시 그리기 동안 가짜 navigator.storage를 부른 수 0,
 *  다) 최근 문서가 지워지면 카드는 「아직 연 문서가 없습니다.」만 보여 까닭이 없었다 → 같은 카드 안내 아래 문단 하나(새 원문 1 — 비공개 창 닫음·Safari 7일),
 *      목록이 비어도·차 있어도 보인다,
 *  라) 되돌리기 알림 10초(올림·초점·숨은 탭 동안 멈춤 — 425·355차)는 남은 시간 글이 없다(판단 거리 — 표 그대로),
 *  마) 새 문단은 네 언어(en·ja·zh-CN·de) 사전으로 옮겨진다,
 *  바) (B) 시험 조각이 작업 시간 제한·그룹 취소로 끊기면 작업 요약이 비었다 → 맨 끝 `if: cancelled()` 단계 하나가 걸린 초·제한·끊긴 단계를 한 줄
 *      (NC 321차 꼴 — 그 작업만 actions: read, continue-on-error, 성공·실패 실행은 건너뜀). 단계 셸은 가짜 gh로 — 요약 파일은 시험이 만든 임시 폴더 안(공용 규칙 26번).
 * 진짜 시작 길(src/editor.ts startEditor — undo425 꼴)과 시험용 IndexedDB(tests/app/fake-idb). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { RECENT_MAX, RECENT_MAX_SIZE, type RecentStore } from '../../src/app/recent';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { sourceMessage, translate } from '../../site/i18n.mjs';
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
// 표
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
const walk = (d: string): string[] =>
  readdirSync(join(ROOT, d)).flatMap((n) => {
    const p = `${d}/${n}`;
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.ts$/.test(n) ? [p] : [];
  });

/** IndexedDB 자리: 파일 → [저장소, 칸] */
const IDB: Record<string, [string, string]> = {
  'src/app/recent.ts': ['opencad-2d', 'recent'],
  'src/app/autosave.ts': ['opencad-recovery', 'docs'],
  'src/app/fontstore.ts': ['opencad-fonts', 'shx'],
};
/** localStorage를 바로 읽고 쓰는 파일(나머지 설정·이 브라우저 변수·별칭·필터는 prefstore.ts를 거친다) */
const LOCAL = [
  'src/app/assocarray-core.ts',
  'src/app/ctblib.ts',
  'src/app/fieldcmds.ts',
  'src/app/filecmds-stamp.ts',
  'src/app/prefstore.ts',
  'src/app/selcycle.ts',
  'src/app/theme.ts',
  'src/app/ui/mobileview.ts',
  'src/app/ui/palettes.ts',
];
/** sessionStorage(탭 동안만 — 열기 표지·문자 편집 팔레트 자리) */
const SESSION = ['src/app/openmarker.ts', 'src/app/textedit/palette.ts'];
/** 카드에 있던 안내와 443차 새 문단 */
const STORED = '최근 문서는 이 기기의 이 브라우저에만 저장하며 서버로 보내지 않습니다.';
const NOTE = '브라우저가 사이트 자료를 지우면 사라집니다(비공개 창을 닫을 때, Safari에서 7일 동안 열지 않을 때).';
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const DICT = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>])) as Record<(typeof LANGS)[number], Record<string, string>>;
const HANGUL = /[가-힣]/;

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
/** 가짜 navigator.storage를 부른 차례(persist·persisted·estimate) */
const storageCalls: string[] = [];
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
async function refresh(): Promise<void> {
  await shell().refreshRecent();
  await quiet();
}

beforeAll(async () => {
  // 명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/autosave'), import('../../src/app/shxfonts')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', idb.indexedDB);
  patch(navigator, 'storage', {
    persist: async () => (storageCalls.push('persist'), true),
    persisted: async () => (storageCalls.push('persisted'), false),
    estimate: async () => (storageCalls.push('estimate'), { usage: 0, quota: 1 }),
  });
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
    for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await shell().recent.clear();
    await quiet();
  }
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// (A) 시간 지나 잃는 자료
// ---------------------------------------------------------------------------

describe('443차 (A) 시간 지나 잃는 자료(실제 앱)', () => {
  it('가) 자료 자리 표 — IndexedDB 셋·localStorage 바로 쓰는 파일 아홉·sessionStorage 둘·Cache Storage는 서비스 워커만, 최근 문서 8개·60 MB, 진짜 앱이 연 저장소도 표 안', async () => {
    const fails: string[] = [];
    const files = walk('src');
    const has = (re: RegExp) => files.filter((f) => re.test(read(f))).sort();
    const idbFiles = has(/indexedDB\.open\(/);
    if (idbFiles.join(',') !== Object.keys(IDB).sort().join(',')) fails.push(`indexedDB.open 파일 ${idbFiles.join('·')}(표 ${Object.keys(IDB).join('·')})`);
    for (const [f, [db, store]] of Object.entries(IDB)) {
      const t = read(f);
      if (!t.includes(`const DB = '${db}';`) || !t.includes(`const STORE = '${store}';`)) fails.push(`${f}: 저장소 이름이 표(${db}/${store})와 다름`);
    }
    const local = has(/localStorage\??\.(?:getItem|setItem|removeItem)\(/);
    if (local.join(',') !== [...LOCAL].sort().join(',')) fails.push(`localStorage를 바로 쓰는 파일 ${local.join('·')}(표 ${LOCAL.join('·')} — 새 자리는 표에 더하고 지우는 조건·알 길을 적는다)`);
    const session = has(/sessionStorage\??\.(?:getItem|setItem|removeItem)\(/);
    if (session.join(',') !== [...SESSION].sort().join(',')) fails.push(`sessionStorage 파일 ${session.join('·')}(표 ${SESSION.join('·')})`);
    const cacheUse = has(/(?:^|[^\w.])caches\.(?:open|keys|delete|match)\(/m);
    if (cacheUse.length) fails.push(`src가 Cache Storage를 씀 ${cacheUse.join('·')}(표 — 서비스 워커만)`);
    if (!/caches\.open\(/.test(read('tools/sw-template.js'))) fails.push('서비스 워커 캐시 자리를 찾지 못함(tools/sw-template.js)');
    if (RECENT_MAX !== 8 || RECENT_MAX_SIZE !== 60 * 1024 * 1024) fails.push(`최근 문서 한도 ${RECENT_MAX}개·${RECENT_MAX_SIZE} B(표 8개·60 MB)`);
    // 진짜 앱이 시작하고 시작 화면을 그리는 동안 연 저장소
    await refresh();
    const known = Object.values(IDB).map(([d]) => d);
    const opened = [...idb.dbs.keys()].sort();
    for (const d of opened) if (!known.includes(d)) fails.push(`진짜 앱이 표 밖 IndexedDB를 엶: ${d}`);
    if (!opened.includes('opencad-2d')) fails.push(`진짜 앱 시작 화면이 최근 문서 저장소를 읽지 않음(연 것 ${opened.join('·') || '없음'})`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나)·다) persist 부름 0, 최근 문서 카드 안내 아래 지워질 수 있는 까닭 한 문단 — 목록이 비어도·차 있어도 보인다', async () => {
    const fails: string[] = [];
    for (const f of [...walk('src'), 'tools/sw-template.js', 'index.html']) if (/storage\??\.(?:persist|persisted|estimate)\(/.test(read(f))) fails.push(`${f}: navigator.storage를 부름(저절로 부르지 않는다 — 누를 칸은 결정 거리)`);
    const check = (label: string) => {
      const card = document.querySelector<HTMLElement>('.start .recent-card');
      if (!card) return void fails.push(`${label}: 최근 문서 카드 없음`);
      const notes = [...card.querySelectorAll<HTMLElement>('p.recent-note')];
      const texts = notes.map((p) => p.textContent ?? '');
      if (!texts.includes(STORED)) fails.push(`${label}: 「이 브라우저에만」 안내가 없음 — ${texts.join(' / ')}`);
      const p = notes.find((x) => x.textContent === NOTE);
      if (!p) return void fails.push(`${label}: 브라우저가 지울 수 있다는 문단이 없음 — 카드 안내 ${texts.join(' / ') || '없음'}`);
      for (let e: HTMLElement | null = p; e && e !== card.parentElement; e = e.parentElement) if (e.hidden) fails.push(`${label}: 문단이 숨음(${e.className || e.tagName})`);
      const list = card.querySelector('ul.recent');
      if (!list || !(list.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)) fails.push(`${label}: 문단이 목록 뒤가 아님`);
      if (texts.indexOf(NOTE) < texts.indexOf(STORED)) fails.push(`${label}: 문단이 「이 브라우저에만」 안내 앞`);
    };
    await shell().recent.clear();
    await refresh();
    if (!document.querySelector('.start ul.recent .recent-empty')) fails.push('빈 목록: 「아직 연 문서가 없습니다.」 줄 없음');
    check('빈 목록');
    expect(await shell().recent.add('r443.dxf', new Uint8Array([4, 4, 3]).buffer)).toBe(true);
    await refresh();
    if (!document.querySelector('.start ul.recent .recent-row')) fails.push('한 줄: 최근 문서 줄 없음');
    check('한 줄');
    await shell().recent.clear();
    await refresh();
    if (storageCalls.length) fails.push(`navigator.storage를 저절로 부름: ${storageCalls.join('·')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('라) 되돌리기 알림은 24시간(705차 — WCAG 2.2.1 20 Hour Exception, 전 10초)·올림·초점·숨은 탭 동안 멈춤, 알림 글에 남은 시간이 없다', () => {
    const fails: string[] = [];
    const dom = read('src/app/ui/dom.ts');
    if (!dom.includes('const RECENT_UNDO_MS = 24 * 60 * 60 * 1000;')) fails.push('되돌리기 알림 시간 상수가 24시간이 아님(705차 — 20시간 넘게)');
    const at = dom.indexOf('export function undoToast(text: string, undo: () => void, ms = RECENT_UNDO_MS): HTMLDivElement {');
    if (at < 0) fails.push('undoToast(…, ms = RECENT_UNDO_MS) 없음(되돌리기 시간이 바뀜 — 표를 고친다)');
    else {
      const body = dom.slice(at, dom.indexOf('\n}\n', at));
      if (!body.includes("toast(text, 'info', 0, { label: '되돌리기', run: undo })")) fails.push('되돌리기 알림 글이 지운 소식 그대로가 아님(남은 시간 글이 생겼으면 판단 거리 표를 고친다)');
      if (!body.includes('closeAfter(t, ms)')) fails.push('되돌리기 알림이 멈추는 시계(closeAfter)를 쓰지 않음');
    }
    const close = dom.slice(dom.indexOf('function closeAfter('), dom.indexOf('\n}\n', dom.indexOf('function closeAfter(')));
    for (const k of ["'pointerenter'", "'focusin'", 'tabIsHidden()']) if (!close.includes(k)) fails.push(`closeAfter에 ${k} 멈춤 없음`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('마) 새 문단은 네 언어 사전으로 옮겨지고(Safari·7을 그대로) 제 원문으로 돌아온다', () => {
    const left: string[] = [];
    for (const l of LANGS) {
      const v = DICT[l][NOTE];
      if (!v) {
        left.push(`${l}: 사전에 열쇠 없음`);
        continue;
      }
      if (HANGUL.test(translate(NOTE, l))) left.push(`${l}: 한글이 남음 — ${translate(NOTE, l)}`);
      if (sourceMessage(v) !== NOTE) left.push(`${l}: 거꾸로 찾기 ${sourceMessage(v)}`);
      if (!v.includes('Safari') || !v.includes('7')) left.push(`${l}: Safari·7이 값에 없음 — ${v}`);
    }
    expect(left, `어긴 것 ${left.length}: ${left.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// (B) 끊긴 시험 조각의 작업 요약(443차 — NC 321차 꼴)
// ---------------------------------------------------------------------------

describe('443차 (B) 끊긴 시험 조각 요약', () => {
  const STEP = 'Note where a cancelled test shard stopped';
  const lines = read('.github/workflows/mobile-validation.yml').split('\n');
  const jobStart = lines.findIndex((l) => /^ {2}test:\s*$/.test(l));
  const jobEnd = lines.findIndex((l, i) => i > jobStart && /^ {2}[\w-]+:\s*$/.test(l));
  const job = jobStart < 0 ? [] : lines.slice(jobStart + 1, jobEnd < 0 ? undefined : jobEnd);
  const heads = job.map((l, i) => (/^ {6}- /.test(l) ? i : -1)).filter((i) => i >= 0);
  const at = job.findIndex((l) => new RegExp(`^ {6}- name: ${STEP}\\s*$`).test(l));
  const step = at < 0 ? [] : job.slice(at, heads.find((h) => h > at));
  const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  const script = step
    .slice(runAt + 1)
    .filter((l) => l.startsWith('          ') || !l.trim())
    .map((l) => l.slice(10))
    .join('\n');
  /** 작업 머리·단계 env의 YAML 키 값(요약 글 안 낱말에 걸리지 않게 키 꼴로 — NC 321차) */
  const key = (rows: string[], indent: number, name: string) => rows.map((l) => new RegExp(`^ {${indent}}${name}:\\s*(.+?)\\s*$`).exec(l)?.[1]).find(Boolean);
  const header = job.slice(0, job.findIndex((l) => /^ {4}steps:\s*$/.test(l)));
  const jobName = key(header, 4, 'name') ?? '';
  const jobLimit = Number(key(header, 4, 'timeout-minutes') ?? NaN);
  const envName = key(step, 10, 'JOB_NAME') ?? '';
  const envLimit = Number(key(step, 10, 'LIMIT_MIN') ?? NaN);
  const dir = mkdtempSync(join(tmpdir(), 'shard-cancel-443-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // 가짜 gh: 받은 인자를 줄마다 적고, 정해 둔 출력(--jq를 거친 꼴 「초<탭>단계」) 또는 FAKE_GH_RC로 실패
  writeFileSync(
    join(dir, 'gh'),
    ['#!/bin/sh', 'printf \'%s\\n\' "$*" >> "$FAKE_GH_ARGS"', 'if [ "${FAKE_GH_RC:-0}" != 0 ]; then echo "HTTP 403: Resource not accessible by integration" >&2; exit "$FAKE_GH_RC"; fi', 'printf \'%s\\n\' "$FAKE_GH_OUT"', ''].join('\n'),
    { mode: 0o755 },
  );
  const NAME = envName.replace('${{ matrix.shard }}', '3');
  /**
   * 단계 셸 상한(569차 — tests/provenmerge465·workflow-node24-400과 같은 꼴): 멈춘 셸만 잡는 몫. 셸 안 쉼이 없어 따로 돌리면 짧은데, 같은 꼴 셸 시험이
   * 568차 끝 묶음(가져오기 합 598 s)에서 20 s 상한에 끊겨 「끝 값 null」로만 실패했다 — 상한을 넉넉히 하고, 끊기거나 못 띄우면 그 까닭으로 곧 실패한다.
   * `it` 상한(vite.config.ts testTimeout 120 s)보다 작게 둔다: 셸을 기다리는 동안 시험 몸이 이벤트 고리를 막아 vitest 시계는 몸이 끝난 뒤에야 세므로,
   * 이 상한이 먼저 끊고 까닭을 남긴다(남은 반은 같은 시험의 다른 셸 몫). 이름은 파일 맨 위 `shell()`(앱 셸)과 겹치지 않게 `stepShell`.
   */
  const SHELL_LIMIT_MS = 60_000;
  const stepShell = (args: string[], options: { cwd?: string; env: NodeJS.ProcessEnv }) => {
    const r = spawnSync('bash', args, { ...options, encoding: 'utf8', timeout: SHELL_LIMIT_MS });
    if (r.error || r.signal) {
      const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
      const why =
        code === 'ETIMEDOUT'
          ? `시간 초과 — ${SHELL_LIMIT_MS} ms 상한 안에 끝나지 않아 끊음(신호 ${r.signal ?? '없음'})`
          : r.error
            ? `셸을 띄우지 못함(${code ?? r.error.message})`
            : `신호 ${r.signal}로 끝남`;
      throw new Error(`단계 셸 ${why} — 그때까지 출력 「${`${r.stdout ?? ''}${r.stderr ?? ''}`.slice(0, 300)}」`);
    }
    return r;
  };
  let seq = 0;
  const run = (out: string, rc = 0) => {
    const summary = join(dir, `summary-${++seq}.md`);
    const args = join(dir, `args-${seq}.txt`);
    const r = stepShell(['-e', '-o', 'pipefail', '-c', script], {
      env: {
        PATH: `${dir}:${process.env.PATH ?? ''}`,
        GITHUB_REPOSITORY: 'owner/repo',
        GITHUB_RUN_ID: '4711',
        GITHUB_RUN_ATTEMPT: '2',
        GITHUB_STEP_SUMMARY: summary,
        JOB_NAME: NAME,
        LIMIT_MIN: String(envLimit),
        FAKE_GH_OUT: out,
        FAKE_GH_RC: String(rc),
        FAKE_GH_ARGS: args,
      },
    });
    return {
      status: r.status,
      out: `${r.stdout}${r.stderr}`,
      summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
      args: existsSync(args) ? readFileSync(args, 'utf8').split('\n').filter((l) => l.trim()) : [],
    };
  };

  it('mobile-validation.yml test 작업 맨 끝에 if: cancelled() 단계 하나 — continue-on-error·GH_TOKEN, 제한·이름은 작업 것을 되풀이, 그 작업만 actions: read, 단계 제한 없음', () => {
    const fails: string[] = [];
    if (at < 0) fails.push(`test 작업에 「${STEP}」 단계 없음`);
    else if (heads[heads.length - 1] !== at) fails.push('끊긴 자리 요약 단계가 test 작업 맨 끝이 아님');
    for (const need of [/^ {8}if: cancelled\(\)\s*$/, /^ {8}continue-on-error: true\s*$/, /^ {10}GH_TOKEN: \$\{\{ github\.token \}\}\s*$/])
      if (!step.some((l) => need.test(l))) fails.push(`단계에 ${need.source} 없음`);
    if (step.some((l) => /^ {8}timeout-minutes:/.test(l))) fails.push('단계 단위 timeout-minutes(structure428 STEP_MAX 표 밖 — 두지 않는다)');
    if (!(jobLimit > 0) || envLimit !== jobLimit) fails.push(`LIMIT_MIN ${envLimit} ≠ 작업 timeout-minutes ${jobLimit}`);
    if (!jobName || envName !== jobName) fails.push(`JOB_NAME 「${envName}」 ≠ 작업 name 「${jobName}」`);
    if (!/^ {4}permissions:\s*\n {6}contents: read\s*\n {6}actions: read\s*$/m.test(header.join('\n'))) fails.push('test 작업 permissions가 contents: read·actions: read가 아님');
    const top = lines.slice(0, lines.findIndex((l) => /^jobs:\s*$/.test(l))).join('\n');
    if (/actions:\s*read/.test(top) || !/^permissions:\s*\n {2}contents: read\s*$/m.test(top)) fails.push('워크플로 전체 permissions가 contents: read 하나가 아님(actions: read는 그 작업만)');
    for (const need of ['gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100"', 'select(.name == env.JOB_NAME)', 'started_at | fromdateiso8601', '.conclusion == "cancelled"', '.status == "in_progress"', `.name != "${STEP}"`, '$((LIMIT_MIN * 60 - 30))', '| tee -a "$GITHUB_STEP_SUMMARY"'])
      if (!script.includes(need)) fails.push(`단계 셸에 「${need}」 없음`);
    // main 배포 조각은 그대로 — 끊긴 main 배포는 PR browser-check 「Note a failed main deploy」 cancelled 갈래(441차)가 드러낸다
    if (read('.github/workflows/deploy.yml').includes(STEP)) fails.push('deploy.yml test 조각에 끊긴 자리 요약이 들어감(단계 수 6 — workflow-node24-400)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('가짜 gh로 단계 셸을 돌린다: 제한 30초 앞부터는 「timed out」, 그 전은 그룹·사람 취소 — 요약 한 줄, 읽기 실패·작업 못 찾음은 까닭 한 줄·요약 0·끝 값 0', () => {
    const fails: string[] = [];
    const ARGS = 'api repos/owner/repo/actions/runs/4711/attempts/2/jobs?per_page=100 --jq ';
    const limit = envLimit * 60;
    const cases: { label: string; out: string; summary: string }[] = [
      { label: '제한 20초 앞', out: `${limit - 20}\tRun npx vitest run --shard=3/7`, summary: `**${NAME} timed out:** cancelled after ${limit - 20} s of its ${envLimit} min limit, in the step "Run npx vitest run --shard=3/7"` },
      { label: '경계(30초 앞)', out: `${limit - 30}\tRun npx vitest run --shard=3/7`, summary: `**${NAME} timed out:** cancelled after ${limit - 30} s of its ${envLimit} min limit, in the step "Run npx vitest run --shard=3/7"` },
      { label: '경계 밑(31초 앞)', out: `${limit - 31}\tRun npx vitest run --shard=3/7`, summary: `**${NAME} cancelled:** after ${limit - 31} s, before its ${envLimit} min limit - a newer commit's run in the same group or a person cancelled it (step "Run npx vitest run --shard=3/7")` },
      { label: '그룹 취소(106초 — 46050655092)', out: '106\tRun npm ci', summary: `**${NAME} cancelled:** after 106 s, before its ${envLimit} min limit - a newer commit's run in the same group or a person cancelled it (step "Run npm ci")` },
      { label: '끊긴 단계 모름', out: '300\t', summary: `**${NAME} cancelled:** after 300 s, before its ${envLimit} min limit - a newer commit's run in the same group or a person cancelled it (step "unknown")` },
    ];
    for (const c of cases) {
      const r = run(c.out);
      if (r.status !== 0) fails.push(`${c.label}: 끝 값 ${r.status} — ${r.out}`);
      if (r.summary !== `${c.summary}\n`) fails.push(`${c.label}: 요약 「${r.summary}」(바람 「${c.summary}」)`);
      if (r.args.length !== 1 || !r.args[0]!.startsWith(ARGS)) fails.push(`${c.label}: gh 부름 ${JSON.stringify(r.args)}`);
    }
    const broken = run('', 1);
    if (broken.status !== 0 || broken.summary || !broken.out.includes('could not read the jobs of this run: HTTP 403')) fails.push(`읽기 실패: 끝 값 ${broken.status}·요약 「${broken.summary}」 — ${broken.out}`);
    for (const [label, out] of [
      ['작업 못 찾음', ''],
      ['읽을 수 없는 초', 'abc\tRun npm ci'],
    ] as const) {
      const r = run(out);
      if (r.status !== 0 || r.summary || !r.out.includes(`could not find ${NAME} in the jobs of this run`)) fails.push(`${label}: 끝 값 ${r.status}·요약 「${r.summary}」 — ${r.out}`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
