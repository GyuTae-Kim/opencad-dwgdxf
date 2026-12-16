// @vitest-environment jsdom
/**
 * 463차 (A) 주소로 열기 응답 처리 감사(NC 341·STEP 352·SKP 355차와 같은 주제 — 공통 기준 topic-nc341). 표는 docs/CHANGELOG.md 463차 절.
 * 받는 길은 시작 물음 ?open= 하나(editor.ts → ui/shell.ts openUrl). 가짜 fetch가 돌려주는 진짜 Response(시험 안 글·바이트 — 파일 픽스처 0)를 갈래마다 만들어
 * 진짜 App(가짜 화면·명령행·글꼴, 엔진은 진짜 형식 판별·읽기 readCadFile)에서 연 문서 이름·창 제목·명령행 줄·오류 알림·진행 몫을 본다.
 *  ① 이름: 서버가 준 이름(Content-Disposition filename*=UTF-8''… > filename — 날 UTF-8은 latin1 글자로 온 바이트를 UTF-8로 다시 풂) > 주소 끝(%풀기)·
 *     되돌린 뒤 최종 주소 끝(DWG·DXF 확장자가 있는 쪽 먼저) > 「drawing」 — 마지막 마디만·제어 글자 0, 빈 경로에 확장자를 지어내지 않는다
 *     (463차 고침 — 전에는 주소 끝만 읽고 빈 경로는 「drawing.dxf」라 DWG 내용이면 확장자 참고가 거짓이었다)
 *  ② 웹 페이지(content-type 없음·text/html)는 엔진 형식 판별이 해석 전에 거른다 — 「DXF나 DWG 파일이 아닙니다」, 문서 0(413차 판단 그대로).
 *     대조: text/html로 잘못 보낸 DXF는 내용으로 연다
 *  ③ gzip 머리와 짧은 Content-Length: 받기 몫이 0.3(ui/shell.ts URL_SHARE)을 넘지 않고 뒤로 가지 않는다, 끊긴 몸은 호스트와 안내 줄
 *  ④ 200~203만 연다 — 204·205·206은 「HTTP n」(463차 고침 — 전에는 206 부분 몸을 다 받은 도면으로 열었다), 빈 200은 「빈 파일입니다」, 304는 「HTTP 304」
 *  ⑤ 망 실패는 호스트와 안내 줄, http 다른 출처로 되돌리면 https 거름 줄(413차 그대로)
 * 어긴 것은 목록 전체를 메시지로 낸다. fetch 가짜는 시험마다 걸고 되돌린다.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocState } from '../../src/app/docstate';
import { docTitle, ft } from '../../src/app/filetext';
import { CHUNK_TEXT } from '../../src/app/openerror';
import { OPEN_URL_REFUSALS, crossOriginFailure } from '../../src/app/openurl';
import { toast } from '../../src/app/ui/dom';
import { Shell } from '../../src/app/ui/shell';
import { createNewDocument } from '../../src/core/newdoc';
import { writeDwg } from '../../src/io/dwg/index';
import { writeDxf } from '../../src/io/dxf/writer';
import { makeApp, settle, type RealApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/loadpreview', () => ({ LoadPreview: class { empty = true; add() {} dispose() {} } }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 워커 대신 진짜 형식 판별·읽기(io/index readCadFile) — HTML·0바이트는 워커처럼 EngineError(file.unrecognized·file.empty)(openlink413 꼴)
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readCadFile } = await import('../../src/io/index');
  const { CadReadError } = await import('../../src/core/errors');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      try {
        return { docId: ++docId, doc: readCadFile(new Uint8Array(data), name), readMs: 0, model: { ms: 0 } };
      } catch (e) {
        if (e instanceof CadReadError) throw new real.EngineError(e.code, e.message);
        throw e;
      }
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});

// ---------------------------------------------------------------------------
// 가짜 받기·기록
// ---------------------------------------------------------------------------

/** 받기는 경우마다 정한다(기본은 망 없음 — Chrome 글) */
const offline = async (): Promise<Response> => {
  throw new TypeError('Failed to fetch');
};
let respond: () => Promise<Response> = offline;
const fetchMock = vi.fn(async (_u: unknown) => respond());

/** 새 도면을 DXF로 쓴 바이트·그것을 DWG로 쓴 바이트(시험 안에서 만든다 — 파일 픽스처 0) */
let DXF: Uint8Array = new Uint8Array(0);
let DWG: Uint8Array = new Uint8Array(0);

beforeAll(async () => {
  DXF = writeDxf(createNewDocument('metric')).data;
  const { readCadFile } = await import('../../src/io/index');
  DWG = writeDwg(readCadFile(DXF.slice(), 'n.dxf'), { version: 'AC1032' as never }).data;
  // 장면 올리기(GL)는 셈 밖 — 문서·탭만 본다(openlink413 꼴)
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
});

afterAll(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  respond = offline;
  fetchMock.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

type Busy = { text: string | null; f: number | undefined; cancel: boolean };
type Run = { h: RealApp; busy: Busy[] };

/** 진짜 App 하나(시험마다) — 진행 상자 부름은 글·몫·「취소」가 있는지로 남긴다 */
function realApp(): Run {
  const h = makeApp();
  const busy: Busy[] = [];
  h.app.ui.setBusy = (text: string | null, f?: number, c?: () => void): void => void busy.push({ text, f, cancel: typeof c === 'function' });
  return { h, busy };
}

/** 주소를 열고 끝까지 기다린다 — 명령행 줄·알림·진행 기록은 경우마다 새로 */
async function open(r: Run, url: string, make: () => Response | Promise<Response>): Promise<number> {
  respond = async () => make();
  r.h.cmd.lines.length = 0;
  r.busy.length = 0;
  vi.mocked(toast).mockClear();
  const before = r.h.app.docs.length;
  await Shell.prototype.openUrl.call({ app: r.h.app } as unknown as Shell, url);
  await settle();
  return before;
}

const errs = (r: Run): string[] => r.h.cmd.lines.filter((l) => l.cls === 'err').map((l) => l.text);
const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;
/** 몸을 조각 n개로 보내는 흐름 */
function chunks(bytes: Uint8Array, n: number): ReadableStream<Uint8Array> {
  const step = Math.ceil(bytes.byteLength / n);
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.byteLength; i += step) c.enqueue(bytes.slice(i, i + step));
      c.close();
    },
  });
}
/** 되돌린 뒤 닿은 주소(진짜 Response의 redirected·url은 읽기 전용 — 이 응답 하나에만 덮는다) */
function moved(res: Response, url: string): Response {
  Object.defineProperties(res, { redirected: { value: true }, url: { value: url } });
  return res;
}
/** 서버가 날 UTF-8 바이트로 보낸 머리 값 — 브라우저는 바이트마다 latin1 글자 하나로 준다 */
const latin1 = (s: string): string => String.fromCharCode(...new TextEncoder().encode(s));
const html = (s: string) => new TextEncoder().encode(s);

// ---------------------------------------------------------------------------
// ① 이름
// ---------------------------------------------------------------------------

describe('463차 ① 받은 도면의 이름 — 서버 이름 > 주소 끝·최종 주소 끝(확장자 있는 쪽) > drawing, 마지막 마디·제어 글자 0', () => {
  it('문서 이름·창 제목·여는 중 글·명령행 줄이 그 이름이고, 지어낸 확장자 참고가 없다', async () => {
    const r = realApp();
    const fails: string[] = [];
    const dxf = () => new Response(DXF.slice());
    const cases: { what: string; url: string; make: () => Response; want: string }[] = [
      { what: '%인코딩 경로', url: 'https://files.example/plans/%ED%95%9C%EA%B8%80-463.dxf', make: dxf, want: '한글-463.dxf' },
      { what: '끊긴 % 꼴(371차 — 주소 글 그대로)', url: 'https://files.example/broken%E0%A4%A-463.dxf', make: dxf, want: 'broken%E0%A4%A-463.dxf' },
      {
        what: '내려받기 주소 + filename*=UTF-8 한글(filename보다 앞)',
        url: 'https://files.example/download?id=463',
        make: () => new Response(DXF.slice(), { headers: { 'content-disposition': `attachment; filename="fallback.dxf"; filename*=UTF-8''${encodeURIComponent('평면 463.dxf')}` } }),
        want: '평면 463.dxf',
      },
      {
        what: '날 UTF-8 filename(latin1 꼴 머리)',
        url: 'https://files.example/get?id=463',
        make: () => new Response(DXF.slice(), { headers: { 'content-disposition': `attachment; filename="${latin1('단면-463.dxf')}"` } }),
        want: '단면-463.dxf',
      },
      {
        what: '서버 이름에 경로 나눔(/)',
        url: 'https://files.example/a-463.dxf',
        make: () => new Response(DXF.slice(), { headers: { 'content-disposition': 'attachment; filename="../../etc/plan-463.dxf"' } }),
        want: 'plan-463.dxf',
      },
      {
        what: '서버 이름에 경로 나눔(\\)·제어 글자(%07)',
        url: 'https://files.example/b-463.dxf',
        make: () => new Response(DXF.slice(), { headers: { 'content-disposition': "attachment; filename*=utf-8''..%5Cwin%5Cbe%07ll-463.dxf" } }),
        want: 'bell-463.dxf',
      },
      { what: '주소 끝 %0A(줄바꿈)·%2F(경로 나눔)', url: 'https://files.example/dir%2Fline%0Abreak-463.dxf', make: dxf, want: 'linebreak-463.dxf' },
      { what: '서버 이름이 주소 끝보다 앞', url: 'https://files.example/x-463.dxf', make: () => new Response(DXF.slice(), { headers: { 'content-disposition': 'inline; filename=server-463.dxf' } }), want: 'server-463.dxf' },
      { what: '빈 경로 끝 + DWG 내용 — 확장자를 지어내지 않음', url: 'https://files.example/', make: () => new Response(DWG.slice()), want: 'drawing' },
      {
        what: '확장자 없는 주소 → 되돌린 뒤 최종 주소 끝(.dwg)',
        url: 'https://files.example/get/463',
        make: () => moved(new Response(DWG.slice()), 'https://cdn.example/plans/site-463.dwg'),
        want: 'site-463.dwg',
      },
    ];
    for (const c of cases) {
      const before = await open(r, c.url, c.make);
      const st = r.h.app.active;
      if (r.h.app.docs.length !== before + 1) {
        fails.push(`${c.what}: 열지 않음(오류 ${JSON.stringify(errs(r))})`);
        continue;
      }
      if (st?.name !== c.want) fails.push(`${c.what}: 문서 이름 ${JSON.stringify(st?.name)} ≠ ${JSON.stringify(c.want)}`);
      if (document.title !== docTitle(c.want)) fails.push(`${c.what}: 창 제목 ${JSON.stringify(document.title)}`);
      if (!r.busy.some((b) => b.text === `${ft(c.want)} 여는 중…`)) fails.push(`${c.what}: 여는 중 글 ${JSON.stringify([...new Set(r.busy.map((b) => b.text))])}`);
      if (!r.h.out().some((l) => l.startsWith(`${c.want}: `))) fails.push(`${c.what}: 명령행 줄 ${JSON.stringify(r.h.out())}`);
      if (st?.doc.warnings.some((w) => w.code === 'file.extension_mismatch')) fails.push(`${c.what}: 확장자 참고 「${st.doc.warnings.find((w) => w.code === 'file.extension_mismatch')?.message}」`);
      if (errs(r).length) fails.push(`${c.what}: 오류 줄 ${JSON.stringify(errs(r))}`);
    }
    expect(fetchMock).toHaveBeenCalledTimes(cases.length);
    expect(fails, report(fails)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ② 웹 페이지
// ---------------------------------------------------------------------------

describe('463차 ② 웹 페이지(로그인·만료 쪽)는 해석 전에 걸러 「DXF나 DWG 파일이 아닙니다」 — 문서 0', () => {
  it('content-type 없는 HTML·text/html; charset — 이름 줄과 까닭, 대조: text/html로 잘못 보낸 DXF는 내용으로 연다', async () => {
    const r = realApp();
    const fails: string[] = [];
    const pages: [string, () => Response][] = [
      ['login-463.dxf', () => new Response(html('<!doctype html><title>Sign in</title><form></form>'))],
      ['expired-463.dwg', () => new Response(html('<html><body>Link expired</body></html>'), { headers: { 'content-type': 'text/html; charset=utf-8' } })],
    ];
    for (const [name, make] of pages) {
      const before = await open(r, `https://files.example/${name}`, make);
      if (JSON.stringify(errs(r)) !== JSON.stringify([`${name} — DXF나 DWG 파일이 아닙니다.`])) fails.push(`${name}: 오류 줄 ${JSON.stringify(errs(r))}`);
      if (r.h.app.docs.length !== before) fails.push(`${name}: 도면이 열림`);
    }
    const before = await open(r, 'https://files.example/typed-463.dxf', () => new Response(DXF.slice(), { headers: { 'content-type': 'text/html' } }));
    if (r.h.app.docs.length !== before + 1 || errs(r).length) fails.push(`대조 text/html DXF: 열지 않음 ${JSON.stringify(errs(r))}`);
    expect(fails, report(fails)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ③ 압축·끊김
// ---------------------------------------------------------------------------

describe('463차 ③ gzip 머리·짧은 Content-Length와 끊긴 몸', () => {
  it('받기 몫이 0.3을 넘지 않고 뒤로 가지 않으며 다 받으면 연다, 끊긴 몸은 호스트와 망 안내 줄(문서 0)', async () => {
    const r = realApp();
    const fails: string[] = [];
    let before = await open(r, 'https://files.example/gzip-463.dxf', () =>
      new Response(chunks(DXF.slice(), 5), { headers: { 'content-encoding': 'gzip', 'content-length': String(Math.floor(DXF.byteLength / 3)) } }),
    );
    const down = r.busy.filter((b) => b.cancel).map((b) => b.f ?? 0);
    if (down.length < 3) fails.push(`전제: 받는 동안 기록 ${down.length}`);
    const over = down.filter((f) => f > 0.3);
    if (over.length) fails.push(`받기 몫 0.3 넘음 ${JSON.stringify(over)}`);
    // 모름(−1 — 714차: 몸이 Content-Length보다 크면)은 폭이 아니다
    const all = r.busy.filter((b) => b.text !== null && (b.f ?? 0) >= 0).map((b) => b.f ?? 0);
    const back = all.filter((f, i) => i > 0 && f < all[i - 1]!);
    if (back.length) fails.push(`뒤로 감 ${JSON.stringify(all)}`);
    if (r.h.app.docs.length !== before + 1 || r.h.app.active?.name !== 'gzip-463.dxf') fails.push(`다 받은 뒤 열지 않음 ${JSON.stringify(errs(r))}`);
    before = await open(r, 'https://files.example/cut-463.dxf', () => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(DXF.slice(0, 64));
          c.error(new TypeError('network error'));
        },
      });
      return new Response(body, { headers: { 'content-length': String(DXF.byteLength) } });
    });
    const line = '파일을 받지 못했습니다: files.example';
    if (JSON.stringify(errs(r)) !== JSON.stringify([line])) fails.push(`끊긴 몸: 오류 줄 ${JSON.stringify(errs(r))}`);
    const shown = vi.mocked(toast).mock.calls.filter((c) => c[1] === 'error').map((c) => String(c[0]));
    if (JSON.stringify(shown) !== JSON.stringify([`${line}\n${CHUNK_TEXT}`])) fails.push(`끊긴 몸: 알림 ${JSON.stringify(shown)}`);
    if (r.h.app.docs.length !== before) fails.push('끊긴 몸: 도면이 열림');
    expect(fails, report(fails)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ④ 200 아닌 2xx·빈 200·304
// ---------------------------------------------------------------------------

describe('463차 ④ 200~203만 연다 — 204·205·206·304는 「HTTP n」, 빈 200은 「빈 파일입니다」', () => {
  it('상태마다 오류 줄 하나·문서 0, 대조: 203은 연다', async () => {
    const r = realApp();
    const fails: string[] = [];
    const half = () => DXF.slice(0, Math.floor(DXF.byteLength / 2));
    const cases: [string, () => Response, string][] = [
      ['204', () => new Response(null, { status: 204 }), '파일을 받지 못했습니다: HTTP 204'],
      ['205', () => new Response(null, { status: 205 }), '파일을 받지 못했습니다: HTTP 205'],
      ['206 부분 몸', () => new Response(half(), { status: 206, headers: { 'content-range': `bytes 0-${half().byteLength - 1}/${DXF.byteLength}` } }), '파일을 받지 못했습니다: HTTP 206'],
      ['304', () => new Response(null, { status: 304 }), '파일을 받지 못했습니다: HTTP 304'],
      ['빈 200', () => new Response(new Uint8Array(0), { status: 200 }), 'status-463.dxf — 빈 파일입니다.'],
    ];
    for (const [what, make, line] of cases) {
      const before = await open(r, 'https://files.example/status-463.dxf', make);
      if (JSON.stringify(errs(r)) !== JSON.stringify([line])) fails.push(`${what}: 오류 줄 ${JSON.stringify(errs(r))} ≠ ${JSON.stringify([line])}`);
      if (r.h.app.docs.length !== before) fails.push(`${what}: 도면이 열림(${r.h.app.active?.name})`);
    }
    const before = await open(r, 'https://files.example/proxy-463.dxf', () => new Response(DXF.slice(), { status: 203 }));
    if (r.h.app.docs.length !== before + 1 || errs(r).length) fails.push(`대조 203: 열지 않음 ${JSON.stringify(errs(r))}`);
    expect(fails, report(fails)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ⑤ 망 실패·되돌림(413차 그대로)
// ---------------------------------------------------------------------------

describe('463차 ⑤ 망 실패와 되돌림 판정(413차 — 파일 주소로 열기 규칙으로)', () => {
  it('같은 사이트 망 실패 = 호스트와 안내 줄, 다른 사이트 망 실패 = 그 사이트 이름 한 줄, http 다른 출처로 되돌림 = https 거름 줄, https로 되돌림 = 연다', async () => {
    const r = realApp();
    const fails: string[] = [];
    const host = location.host;
    let before = await open(r, '/net-463.dxf', offline);
    if (JSON.stringify(errs(r)) !== JSON.stringify([`파일을 받지 못했습니다: ${host}`])) fails.push(`망: 오류 줄 ${JSON.stringify(errs(r))}`);
    const lines = r.h.out();
    if (lines[lines.indexOf(`파일을 받지 못했습니다: ${host}`) + 1] !== CHUNK_TEXT) fails.push(`망: 다음 줄 ${JSON.stringify(lines)}`);
    before = await open(r, 'https://files.example/net-463.dxf', offline);
    if (JSON.stringify(errs(r)) !== JSON.stringify([crossOriginFailure('files.example')])) fails.push(`다른 사이트 망: 오류 줄 ${JSON.stringify(errs(r))}`);
    if (r.h.app.docs.length !== before) fails.push('다른 사이트 망: 도면이 열림');
    before = await open(r, 'https://files.example/plain-463.dxf', () => moved(new Response(DXF.slice()), 'http://plain.example/x.dxf'));
    if (JSON.stringify(errs(r)) !== JSON.stringify([`파일을 받지 못했습니다: ${OPEN_URL_REFUSALS.insecure}`])) fails.push(`http 되돌림: 오류 줄 ${JSON.stringify(errs(r))}`);
    if (r.h.app.docs.length !== before) fails.push('http 되돌림: 도면이 열림');
    before = await open(r, 'https://files.example/moved-463.dxf', () => moved(new Response(DXF.slice()), 'https://cdn.example/shared/moved.dxf'));
    if (r.h.app.docs.length !== before + 1 || r.h.app.active?.name !== 'moved-463.dxf') fails.push(`https 되돌림: ${r.h.app.active?.name} ${JSON.stringify(errs(r))}`);
    expect(fails, report(fails)).toEqual([]);
  });
});
