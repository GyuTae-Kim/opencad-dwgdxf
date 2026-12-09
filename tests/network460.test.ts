/**
 * 460차 (B) CI: 시험 중 바깥 망 요청 감사(NC 338·STEP 349·SKP 352차와 같은 주제 — 공통 기준 topic-nc338). 표는 docs/CHANGELOG.md 460차 절.
 * 시험이 실제 바깥 망(fetch·소켓·바깥 자원·방문 통계)을 부르면 CI에서 느리거나 망 탓으로 흔들린다. 정적 판정(읽기만 — 시험을 돌려 망을 부르지 않는다).
 *  가) tests/의 주소 글(http·https) 호스트는 예약 이름(.example·.test·example.com)·로컬·이 사이트·저장소 글뿐 — 새 호스트는 갈래를 정해 표에 더한다
 *  나) 시험 글에 실제로 바깥을 부르는 꼴(주소 글을 넘기는 fetch·http(s) get/request·net/tls connect·WebSocket·EventSource·sendBeacon·XMLHttpRequest) 0
 *  다) 앱 망 길(주소로 열기 openUrl·예제 받기 openSample·시작 주소 ?open=)을 부르는 시험은 모두 fetch를 가짜로 바꾼다(부른 주소를 단언)
 *  라) jsdom이 바깥 자원을 받지 않는다: tests/·vite.config에 resources 'usable'·environmentOptions 0(vitest 기본 — 자원을 받지 않음)
 *  마) 앱이 망을 부르는 자리(src fetch(·방문 통계 시작)가 표와 같다 — 새 자리는 그 길을 부르는 시험이 가짜로 막는지 보고 표에 더한다
 * 460차 로컬 셈: 의심 시험 넷(fetch 가짜 없는 실제 앱 둘·도면층 시험·사이트 주소 jsdom 시험)을 net.Socket connect 셈 도구로 돌려 연결 0,
 * 최근 실패 실행 넷의 로그에 망 탓 실패(ENOTFOUND·ECONNRESET·fetch failed·getaddrinfo) 0. setupFiles에서 바깥 fetch를 막는 꼴은 득실 표만(결정 거리).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/network460.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|mts|js|mjs)$/.test(n) ? [p] : [];
  });
/** 시험 글(이 파일 빼고) */
const TESTS = new Map(
  walk(join(ROOT, 'tests'))
    .map((f) => [rel(f), readFileSync(f, 'utf8')] as const)
    .filter(([f]) => f !== SELF),
);

// ---------------------------------------------------------------------------
// 가) 주소 글의 호스트
// ---------------------------------------------------------------------------

const URL_HOST = /https?:\/\/([A-Za-z0-9.-]+)/g;
/** 로컬(시험 jsdom 문서 주소·확인 단계 글) */
const LOCAL = new Set(['localhost', '127.0.0.1', 'x']);
/** 예약 이름(RFC 2606·6761 — 바깥에 닿지 않음) */
const reserved = (host: string): boolean => /^(?:[a-z0-9-]+\.)*example\.(?:com|net|org)$/.test(host) || /\.(?:example|test|invalid|localhost)$/.test(host);
/** 글로만 쓰는 진짜 호스트(부르지 않음 — 갈래와 까닭) */
const TEXT_ONLY: Readonly<Record<string, string>> = {
  'gyutae-kim.github.io': '이 사이트 — jsdom 문서 주소(new JSDOM url)·사이트 글·링크 글',
  'github.com': '저장소·actions 실행 주소 글(워크플로 요약·보고 글·취약점 보고 글)',
};

describe('460차 (B) 가) 시험 속 주소 글의 호스트', () => {
  it('예약 이름·로컬·글로만 쓰는 이 사이트·저장소 호스트뿐 — 새 호스트는 갈래를 정해 표에 더한다', () => {
    const files = new Set<string>();
    const unknown: string[] = [];
    const seen = new Map<string, number>();
    for (const [f, t] of TESTS)
      for (const m of t.matchAll(URL_HOST)) {
        const host = m[1]!.toLowerCase().replace(/\.$/, '');
        files.add(f);
        seen.set(host, (seen.get(host) ?? 0) + 1);
        if (!LOCAL.has(host) && !reserved(host) && !(host in TEXT_ONLY)) unknown.push(`${f}: ${host}`);
      }
    expect(files.size, '주소 글이 든 시험 파일(시험 전제 — 460차 88)').toBeGreaterThan(80);
    for (const h of Object.keys(TEXT_ONLY)) expect(seen.has(h), `글로만 쓰는 호스트 ${h}(표가 낡으면 뺀다)`).toBe(true);
    expect(unknown, `갈래 없는 호스트 ${unknown.length}: ${unknown.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 실제로 바깥을 부르는 꼴
// ---------------------------------------------------------------------------

const CALLS: readonly [string, RegExp][] = [
  ['주소 글을 넘기는 fetch', /fetch\(\s*['"`]https?:/],
  ['http(s) get·request', /https?\.(?:get|request)\(/],
  ['net·tls connect', /(?:net|tls)\.connect\(/],
  ['WebSocket', /new\s+WebSocket\(/],
  ['EventSource', /new\s+EventSource\(/],
  ['sendBeacon', /sendBeacon\(/],
  ['XMLHttpRequest', /new\s+XMLHttpRequest\(/],
];

describe('460차 (B) 나) 시험 글에 실제로 바깥을 부르는 꼴 0', () => {
  it('fetch(주소 글)·http(s) get/request·net/tls connect·WebSocket·EventSource·sendBeacon·XMLHttpRequest를 쓰지 않는다', () => {
    const fails: string[] = [];
    for (const [f, t] of TESTS) for (const [what, re] of CALLS) if (re.test(t)) fails.push(`${f}: ${what}`);
    expect(TESTS.size, '훑은 시험 글(시험 전제)').toBeGreaterThan(700);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 앱 망 길을 부르는 시험은 fetch를 가짜로
// ---------------------------------------------------------------------------

/** 앱이 망을 부르는 길을 실제로 부르는 꼴(주소로 열기·시작 주소 확인 뒤 받기 openStartUrl·시작 화면 「주소로 열기」 askUrl·예제 받기·시작 주소 ?open=) */
const APP_FETCH = [/\.openUrl\(/, /\.openStartUrl\(/, /\.askUrl\(/, /openSample\(\)/, /\.openSample\(/, /fetchSample\(/, /(?:replaceState|pushState|url:)[^\n]*\?open=/];
/** fetch를 가짜로 바꾸는 꼴(patch(globalThis, 'fetch', …)·vi.stubGlobal('fetch', …)·defineProperty·spyOn) */
const FETCH_FAKE = /(?:patch|stubGlobal|defineProperty|spyOn)\([^)\n]*['"]fetch['"]/;

describe('460차 (B) 다) 앱 망 길을 부르는 시험은 fetch를 가짜로 바꾼다', () => {
  it('주소로 열기·예제 받기·시작 주소 ?open=을 부르는 시험 파일은 모두 fetch 가짜가 있다', () => {
    const callers = [...TESTS].filter(([, t]) => APP_FETCH.some((re) => re.test(t)));
    expect(callers.length, '앱 망 길을 부르는 시험(시험 전제 — 460차 넷: urlinput371·openlink413·fetcherr281·pagetranslate389)').toBeGreaterThanOrEqual(4);
    const bare = callers.filter(([, t]) => !FETCH_FAKE.test(t)).map(([f]) => f);
    expect(bare, `fetch 가짜 없이 앱 망 길을 부르는 시험 ${bare.length}: ${bare.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) jsdom 바깥 자원
// ---------------------------------------------------------------------------

describe('460차 (B) 라) jsdom이 바깥 자원을 받지 않는다', () => {
  it("tests/·vite.config에 resources 'usable'·environmentOptions가 없다(vitest jsdom 기본 — 스크립트·링크·그림·틀을 받지 않음)", () => {
    const fails: string[] = [];
    for (const [f, t] of TESTS) if (/resources:\s*['"]usable['"]/.test(t)) fails.push(`${f}: resources usable`);
    const vite = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    if (/resources:\s*['"]usable['"]/.test(vite)) fails.push('vite.config.ts: resources usable');
    if (vite.includes('environmentOptions')) fails.push('vite.config.ts: environmentOptions(판정을 다시 한다)');
    if (!vite.includes("setupFiles: ['tests/setup.ts']")) fails.push('vite.config.ts: setupFiles가 바뀜(판정을 다시 한다)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 앱이 망을 부르는 자리(src)
// ---------------------------------------------------------------------------

/** src의 fetch( 자리 — 파일 → 수와 길(시험은 그 길을 부르면 fetch를 가짜로 — 다)) */
const SRC_FETCH: Readonly<Record<string, [number, string]>> = {
  'src/app/filecmds.ts': [1, '최근 문서 다시 열기의 예제 도면(같은 출처 samples/)'],
  'src/app/ui/shell.ts': [2, '예제 받기(같은 출처)·주소로 열기 ?open=·시작 화면 「주소로 열기」(같은 사이트·다른 사이트 https — opencad-site-kit/open-url, 시험은 모두 가짜)'],
  'src/text/fonts.ts': [1, '윤곽 글꼴 조각(같은 출처 fonts/ — 앱 시험은 글꼴 가짜 FakeFonts·엔진 가짜)'],
};

describe('460차 (B) 마) 앱이 망을 부르는 자리가 표와 같다', () => {
  it('src fetch( 자리 넷(표)·방문 통계 시작(initAnalytics)은 입구 다섯(src/main.ts·src/convert/main.ts·src/convert/pdf-main.ts·src/commands/main.ts·src/wechat/main.ts)뿐이고 시험은 입구를 가져오지 않는다', () => {
    const fails: string[] = [];
    const got: Record<string, number> = {};
    const init: string[] = [];
    for (const f of walk(join(ROOT, 'src'))) {
      const name = rel(f);
      const t = readFileSync(f, 'utf8');
      const n = t.split('\n').filter((l) => /(?:^|[^\w.])fetch\(/.test(l)).length;
      if (n) got[name] = n;
      if (/initAnalytics\(/.test(t)) init.push(name);
    }
    const sorted = (o: Record<string, number>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
    const want = Object.fromEntries(Object.entries(SRC_FETCH).map(([k, [n]]) => [k, n]));
    if (sorted(got) !== sorted(want))
      fails.push(`src fetch( 자리 ${JSON.stringify(got)} ↔ 표 ${JSON.stringify(want)} — 새 자리는 그 길을 부르는 시험이 fetch를 가짜로 바꾸는지 보고 표에 더한다`);
    // 입구 다섯: 앱(src/main.ts)·DWG 버전 변환 쪽(src/convert/main.ts)·DWG PDF 변환 쪽(src/convert/pdf-main.ts)·AutoCAD 명령어 사전 쪽(src/commands/main.ts — 망을 부르지 않는다)·
    // 위챗 파일 열기 쪽(src/wechat/main.ts — 망을 부르지 않는다)
    if (init.join() !== 'src/commands/main.ts,src/convert/main.ts,src/convert/pdf-main.ts,src/main.ts,src/wechat/main.ts')
      fails.push(`initAnalytics 부르는 곳 ${init.join(', ')}(바람 src/commands/main.ts, src/convert/main.ts, src/convert/pdf-main.ts, src/main.ts, src/wechat/main.ts — 시험은 입구를 가져오지 않음)`);
    for (const [f, t] of TESTS)
      if (/(?:from\s+|import\()\s*['"](?:\.\.\/)+src\/(?:(?:convert\/(?:pdf-)?)|commands\/|wechat\/)?main['"]/.test(t)) fails.push(`${f}: 입구(src/main·src/convert/main·src/convert/pdf-main·src/commands/main·src/wechat/main)를 가져옴(방문 통계 시작 — 바깥 스크립트)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
