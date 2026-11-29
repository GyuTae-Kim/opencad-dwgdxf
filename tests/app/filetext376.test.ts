// @vitest-environment jsdom
/**
 * 376차: 파일에서 온 글 안전 감사(STEP 262·SKP 264·NC 248차와 같은 주제 — 보안 쪽 견딤). 표는 docs/CHANGELOG.md 376차 절.
 * 사용자가 연 DWG·DXF 안의 글(도면층·블록 이름, 문자 내용, 하이퍼링크 주소·설명)은 남이 만든 것일 수 있다. 그 글이 화면·속성·열기·내보내기에 들어가도 —
 * 가) 도면층 관리자: 이름은 글로만(HTML로 풀리지 않음), 이름 칸 말풍선(title)도 ft()로 가둔다(376차가 고침 — 방향 바꿈 글자가 「 — 설명」까지 뒤집었다).
 * 나) 블록 팔레트: 블록 이름은 글로만.
 * 다) LIST: 도면층 이름·10만 글자 문자 내용이 명령행에 글로만 — 앱이 멈추지 않는다.
 * 라) 하이퍼링크 Ctrl+클릭(app/hyperlink.ts followHyperlink → window.open): http·https(·mailto — 설계)만 연다. javascript:·data:·vbscript:·file:·대소문자 섞음·
 *     앞 탭·앞 제어 문자·가운데 줄바꿈은 열지 않고, www.는 https로. 깨진 주소로 window.open이 던져도 잡히지 않은 거부가 없다.
 * 마) DATAEXTRACTION CSV·TABLEEXPORT(csvField): 숫자 꼴이 아닌 수식 머리(=·+·-·@·탭·CR) 칸은 작은따옴표로 시작한다(376차가 고침 — CSV 수식 주입), 수 꼴(-3·-0.25E3)은 그대로.
 * 바) DXF 저장 글(io/dxf/tagwriter.ts caret): 이름의 줄바꿈이 그룹 짝을 깨 개체를 끼워 넣지 못한다(^J 표기 — 다시 읽어 개체·도면층이 같다). 짝 없는 서로게이트도 쓴다.
 * 사) 글 편집기 CSS(textedit/dom.ts cssFamily): 글꼴 이름의 제어 문자(줄바꿈 등)를 뺀다(376차가 고침 — 따옴표 글을 끝내 뒤 선언을 삼키거나 다른 선언을 끼웠다).
 * 아) 다른 도면·PDF를 읽는 바쁨 글·명령행 줄의 파일 이름을 ft()로 가둔다(376차가 고침 — 도면 열기의 「여는 중…」과 같은 꼴).
 * 끝에 globalThis.__xss가 서지 않고, DOM에 [onerror]·[onload]·javascript: 링크가 없고, 잡히지 않은 예외가 없다.
 * 진짜 시작 길(src/editor.ts startEditor — resize375 꼴), 가짜 화면·글꼴·엔진(견본 DXF의 이름·글을 바꾼 DXF를 읽고 장면은 짓지 않음).
 * 눈에 안 보이는 글자는 String.fromCharCode로 만든다(공용 규칙 15번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { readDrawingFile } from '../../src/app/drawingfiles';
import { ft } from '../../src/app/filetext';
import { presetPdfImportFile } from '../../src/app/pdfimport';
import { cssFamily } from '../../src/app/textedit/dom';
import type { CadDocument, Entity } from '../../src/core/model';
import { csvField } from '../../src/edit/editcmds2/table';
import { withHyperlink } from '../../src/edit/hyperlink';
import { startEditor } from '../../src/editor';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(resize375 꼴). 열기 진행도 한 번씩 알린다(바쁨 글 — 아)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer, progress?: (stage: string, f: number) => void) {
      progress?.('read', 0.5);
      progress?.('document', 1);
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 남이 만든 글
// ---------------------------------------------------------------------------

const C = String.fromCharCode;
/** 도면층 이름(견본 DXF의 모형 공간 도면층을 줄 통째로 바꾼다) */
const L = {
  img: '<img src=x onerror=globalThis.__xss=1>',
  svg: '"><svg onload=globalThis.__xss=1>',
  // 수식 머리(@) + 방향 바꿈(U+202E). 리더가 표 이름의 앞뒤 공백·제어 문자를 빼므로 탭 머리·제어 문자 칸은 csvField 단위로 본다
  rlo: `@SUM(1+1) ${C(0x202e)}gpj.exe`,
  formula: '=HYPERLINK("http://x")',
  neg: '-3',
  exp: '-0.25E3',
  inject: '이름\n  0\nLINE',
};
const BLOCK = '<svg onload=globalThis.__xss=1>';
const LONG = 'W'.repeat(100_000);
const RENAME = new Map<string, string>([
  ['가공', L.img],
  ['문자', L.svg],
  ['숨은선', L.rlo],
  ['해치', L.formula],
  ['외형선', L.neg],
  ['치수', L.exp],
  ['중심선', L.inject],
  ['M8_BOLT', BLOCK],
  ['측면도 (단면 A-A)', LONG],
]);
/** DXF 글 값(제어 문자는 ^ 표기 — 리더가 decodeCaret으로 푼다, AutoCAD 꼴) */
const dxfText = (s: string) => s.replace(/[\u0000-\u001f^]/g, (c) => (c === '^' ? '^ ' : `^${C(c.charCodeAt(0) + 64)}`));
function hostileDxf(): ArrayBuffer {
  const lines = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'), 'utf8').split('\n');
  const b = new TextEncoder().encode(lines.map((l) => (RENAME.has(l) ? dxfText(RENAME.get(l)!) : l)).join('\n'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다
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

// 내려받기(export.ts download): 만든 임시 주소·거둔 주소·그 Blob
const made: string[] = [];
const blobs: Blob[] = [];
const revoked = new Set<string>();
// window.open: 부른 주소(tried)·연 주소(opened). 깨진 주소는 브라우저처럼 SyntaxError를 던진다
const tried: string[] = [];
const opened: string[] = [];

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const xss = () => (globalThis as { __xss?: unknown }).__xss;
/** 파일 글이 HTML로 풀려 생긴 요소(사건 처리기 속성·javascript: 링크) */
const injected = () => [
  ...[...document.querySelectorAll('[onerror], [onload]')].map((e) => e.tagName),
  ...[...document.querySelectorAll('a[href]')].filter((a) => /^\s*javascript:/i.test(a.getAttribute('href') ?? '')).map((a) => a.tagName),
];
const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const blobText = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(b);
  });
/** RFC 4180 CSV 읽기(따옴표 칸 안의 줄바꿈·"" 풀기) */
function parseCsv(s: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c !== '"') f += c;
      else if (s[i + 1] === '"') {
        f += '"';
        i++;
      } else q = false;
    } else if (c === '"' && f === '') q = true;
    else if (c === ',') {
      row.push(f);
      f = '';
    } else if (c === '\r' && s[i + 1] === '\n') {
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
      i++;
    } else f += c;
  }
  if (f || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}
/** 스프레드시트가 수식으로 읽는 칸(수 꼴 빼고) */
const formulaHead = (f: string) => /^[=+\-@\t\r]/.test(f) && !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(f);

let app: App;
const model = (): Entity[] => app.active!.doc.blocks.get(app.active!.space)!.entities;
const textOf = (e: Entity) => (e as { text?: string }).text;
const layerNames = (d: CadDocument) => [...d.layers.values()].map((l) => l.name).sort();

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(URL, 'createObjectURL', (b: Blob) => {
    const u = `blob:filetext376/${made.length + 1}`;
    made.push(u);
    blobs.push(b);
    return u;
  });
  patch(URL, 'revokeObjectURL', (u: string) => void revoked.add(u));
  patch(HTMLAnchorElement.prototype, 'click', () => {});
  patch(window, 'open', (u: string) => {
    tried.push(u);
    try {
      new URL(u);
    } catch {
      throw new DOMException(`Unable to open a window with invalid URL '${u}'.`, 'SyntaxError');
    }
    opened.push(u);
    return null;
  });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  expect(await app.openFile('hostile.dxf', hostileDxf(), 'sample')).toBeTruthy();
  await quiet();
  // 리더가 ^ 표기를 풀어 이름·글이 남이 만든 그대로 들었다(시험의 앞 조건)
  expect(layerNames(app.active!.doc)).toEqual(expect.arrayContaining(Object.values(L)));
  expect([...app.active!.doc.blocks.values()].map((b) => b.name)).toContain(BLOCK);
  expect(model().some((e) => textOf(e) === LONG)).toBe(true);
});

afterAll(async () => {
  // 내려받기가 1초 뒤 거두는 주소까지 기다린 뒤 가짜를 돌린다(조건 기다림 — 공용 규칙 13번)
  await vi.waitFor(() => expect(made.filter((u) => !revoked.has(u)), '거두지 않은 임시 주소').toEqual([]), { timeout: 4000 });
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

// ---------------------------------------------------------------------------
// 가)~다) 화면
// ---------------------------------------------------------------------------

describe('가)~다) 화면 — 파일 글은 글로만(HTML로 풀리지 않음)', () => {
  it('가) 도면층 관리자: 이름 칸은 글 그대로, 주입 요소 0, 이름 칸 말풍선은 ft(이름)(376차가 고침)', async () => {
    app.ui.openPalette('layers');
    await quiet();
    const cells = [...document.querySelectorAll<HTMLTableCellElement>('td.layer-name')];
    const names = cells.map((c) => c.textContent);
    for (const n of Object.values(L)) expect(names).toContain(n);
    expect(injected()).toEqual([]);
    expect(xss()).toBeUndefined();
    // 방향 바꿈 글자가 든 이름: 말풍선(title)도 ft로 가둔다 — 전에는 날 이름이라 「 — 설명」까지 뒤집고 번역층이 옮길 수 있었다
    const rlo = cells.find((c) => c.textContent === L.rlo)!;
    expect(rlo.title.startsWith(ft(L.rlo))).toBe(true);
  });

  it('나) 블록 팔레트: 블록 이름은 글 그대로, 주입 요소 0', async () => {
    void app.run('BLOCKSPALETTE');
    await quiet();
    const items = [...document.querySelectorAll('.bp-item span[translate="no"]')].map((s) => s.textContent);
    expect(items).toContain(BLOCK);
    expect(injected()).toEqual([]);
    expect(xss()).toBeUndefined();
    void app.run('BLOCKSPALETTECLOSE');
    await quiet();
  });

  it('다) LIST: 도면층 이름·10만 글자 문자 내용이 명령행에 글로만, 주입 요소 0', async () => {
    const onImg = model().find((e) => e.layer === L.img)!;
    const long = model().find((e) => textOf(e) === LONG)!;
    expect(onImg).toBeTruthy();
    app.setSelection([onImg.handle, long.handle]);
    await app.run('LIST');
    await quiet();
    const hist = app.cmd.historyText();
    expect(hist).toContain(`도면층: "${L.img}"`);
    expect(hist).toContain(LONG);
    expect(injected()).toEqual([]);
    expect(xss()).toBeUndefined();
    app.clearSelection();
  });
});

// ---------------------------------------------------------------------------
// 라) 하이퍼링크 따라가기
// ---------------------------------------------------------------------------

describe('라) 하이퍼링크 Ctrl+클릭 — window.open은 http·https(·mailto)만', () => {
  /** [하이퍼링크 주소, 열려야 할 주소(null이면 열지 않음)] */
  const LINKS: [string, string | null][] = [
    ['javascript:globalThis.__xss=1', null],
    ['JaVaScRiPt:globalThis.__xss=1', null],
    ['\tjavascript:globalThis.__xss=1', null],
    ['  javascript:globalThis.__xss=1  ', null],
    [`${C(1)}javascript:globalThis.__xss=1`, null],
    ['java\nscript:globalThis.__xss=1', null],
    ['data:text/html,<script>globalThis.__xss=1</script>', null],
    ['vbscript:msgbox(1)', null],
    ['file:///etc/passwd', null],
    ['\\\\server\\share\\a.dwg', null],
    ['www.example.com/javascript:globalThis.__xss=1', 'https://www.example.com/javascript:globalThis.__xss=1'],
    ['https://example.com/a?b=<c>', 'https://example.com/a?b=<c>'],
    ['HTTP://EXAMPLE.COM/b', 'HTTP://EXAMPLE.COM/b'],
    // 메일 앱(스크립트 없음) — 설계로 받는다(edit/hyperlink.ts isWebUrl)
    ['mailto:a@example.com', 'mailto:a@example.com'],
  ];
  let host: Entity;
  async function follow(url: string): Promise<void> {
    (host as { xdata?: unknown }).xdata = withHyperlink(undefined, { url, description: L.img, location: '' });
    expect(app.linkClick!(host.handle)).toBe(true);
    await quiet();
  }

  it('javascript:·data:·vbscript:·file:·대소문자 섞음·앞 탭·앞 제어 문자·가운데 줄바꿈은 열지 않고, www.는 https로', async () => {
    host = model().find((e) => textOf(e) === '정면도')!;
    expect(host).toBeTruthy();
    for (const [u] of LINKS) await follow(u);
    expect(opened).toEqual(LINKS.flatMap(([, o]) => (o ? [o] : [])));
    for (const u of opened) expect(['http:', 'https:', 'mailto:']).toContain(new URL(u).protocol);
    expect(xss()).toBeUndefined();
    // 말풍선(hoverTip)은 설명·주소를 ft로 가둔 글
    expect(app.hoverTip!(host.handle)!.startsWith(ft(`${L.img} (mailto:a@example.com)`))).toBe(true);
  });

  it('깨진 주소(https://[)로 window.open이 SyntaxError를 던져도 잡히지 않은 거부가 없다', async () => {
    const n = opened.length;
    await follow('https://[');
    expect(tried.at(-1)).toBe('https://[');
    expect(opened.length).toBe(n);
    expect(unhandled).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) CSV
// ---------------------------------------------------------------------------

describe('마) 표 꼴 내보내기 — 수식 머리 칸은 작은따옴표로(376차가 고침), 수 꼴은 그대로', () => {
  it('DATAEXTRACTION → CSV 내려받기: 도면층 칸 =HYPERLINK·탭+@ 머리는 \' 머리, -3·-0.25E3은 그대로, 수식 머리 칸 0', async () => {
    app.clearSelection();
    const before = blobs.length;
    const run = app.run('DATAEXTRACTION');
    await vi.waitFor(() => expect(dlg('데이터 추출'), '데이터 추출 상자').not.toBeNull(), { timeout: 5000 });
    const d = dlg('데이터 추출')!;
    d.querySelector<HTMLSelectElement>('select[aria-label="객체"]')!.value = 'all';
    d.querySelector<HTMLInputElement>('input[aria-label="도면층 열"]')!.checked = true;
    d.querySelector<HTMLSelectElement>('select[aria-label="출력"]')!.value = 'csv';
    d.querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
    await run;
    await quiet();
    expect(blobs.length).toBe(before + 1);
    let csv = await blobText(blobs.at(-1)!);
    if (csv.startsWith(C(0xfeff))) csv = csv.slice(1);
    const rows = parseCsv(csv);
    // 머리 넷 뒤는 블록 속성 열(견본 표제란 블록의 SIZE — 「블록 속성 값 열」 기본 켬)
    expect(rows[0]!.slice(0, 4)).toEqual(['개수', '종류', '이름', '도면층']);
    const layers = rows.slice(1).map((r) => r[3]);
    expect(layers).toContain(`'${L.formula}`);
    expect(layers).toContain(`'${L.rlo}`);
    expect(layers).toContain(L.neg);
    expect(layers).toContain(L.exp);
    expect(layers).toContain(L.img);
    expect(layers).toContain(L.svg);
    expect(layers).toContain(L.inject);
    expect(rows.flat().filter(formulaHead)).toEqual([]);
  });

  it('TABLEEXPORT 칸(csvField): 수식 머리는 \' 머리(따옴표 규칙은 그대로), 수 꼴·빈 칸·보통 글은 그대로', () => {
    expect(csvField('=1+1')).toBe("'=1+1");
    expect(csvField('+1+1')).toBe("'+1+1");
    expect(csvField('-1+1')).toBe("'-1+1");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvField('\t=1')).toBe("'\t=1");
    expect(csvField('\r=1')).toBe(`"'\r=1"`);
    expect(csvField('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvField('-')).toBe("'-");
    for (const n of ['-3', '+1.5', '-0.25E3', '-.5', '12', '1e-3', '']) expect(csvField(n)).toBe(n);
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField(' 앞')).toBe('" 앞"');
  });
});

// ---------------------------------------------------------------------------
// 바) DXF 저장 글
// ---------------------------------------------------------------------------

describe('바) DXF 저장 글 — 이름의 줄바꿈이 개체를 끼워 넣지 못한다', () => {
  it('도면층 이름 「이름\\n  0\\nLINE」은 한 줄 ^J 표기, 다시 읽어 개체 수·LINE 수·도면층 이름이 같다, 짝 없는 서로게이트는 U+FFFD로', () => {
    const doc = app.active!.doc;
    const t = model().find((e) => textOf(e) === '정면도')!;
    (t as { text: string }).text = `${C(0xd800)}끝`;
    const { data } = writeDxf(doc);
    const text = new TextDecoder().decode(data);
    expect(text).toContain(dxfText(L.inject));
    expect(text.split('\n').filter((l) => l.replace(/\r$/, '') === '이름')).toEqual([]);
    const back = readDxf(data);
    const lines = (d: CadDocument) => [...d.entityIndex.values()].filter((e) => e.type === 'LINE').length;
    expect(back.entityIndex.size).toBe(doc.entityIndex.size);
    expect(lines(back)).toBe(lines(doc));
    expect(layerNames(back)).toEqual(layerNames(doc));
    expect(textOf(back.entityIndex.get(t.handle)!)).toBe(`${C(0xfffd)}끝`);
  });
});

// ---------------------------------------------------------------------------
// 사)·아) CSS 글꼴 이름·파일 이름
// ---------------------------------------------------------------------------

describe('사)·아) 글꼴 이름 CSS·파일 이름 ft(376차가 고침)', () => {
  it('사) cssFamily: 따옴표·역빗금에 더해 제어 문자(줄바꿈·CR·FF·NUL·DEL)도 뺀다 — 따옴표 글을 끝낼 수 없다', () => {
    const nasty = `A${C(10)}B${C(13)}C${C(12)}D${C(0)}E${C(0x7f)}"\\;background:url(https://e.example/x);x:`;
    expect(cssFamily(nasty)).toBe('"ABCDE;background:url(https://e.example/x);x:", var(--font)');
    expect(cssFamily('Arial.ttf')).toBe('"Arial", var(--font)');
  });

  it('아) 다른 도면을 읽는 바쁨 글(readDrawingFile)·PDFIMPORT 명령행 줄의 파일 이름을 ft로', async () => {
    const dwg = `${C(0x202e)}gpj.exe.dxf`;
    const busy = vi.spyOn(app.ui, 'setBusy');
    await readDrawingFile(app, { name: dwg, size: 10, arrayBuffer: async () => hostileDxf() } as unknown as File);
    app.ui.setBusy(null);
    const texts = busy.mock.calls.map((c) => c[0]);
    expect(texts).toContain(`${ft(dwg)} 읽는 중…`);
    expect(texts).toContain(`${ft(dwg)} 준비 중…`);
    busy.mockRestore();

    const pdf = `${C(0x202e)}fdp.exe.pdf`;
    const print = vi.spyOn(app.cmd, 'print');
    presetPdfImportFile({ name: pdf, size: 9, arrayBuffer: async () => new TextEncoder().encode('not a pdf').buffer } as unknown as File);
    const run = app.run('PDFIMPORT');
    await vi.waitFor(() => expect(app.cmd.historyText().includes('PDF를 열지 못했습니다') || dlg('PDF 가져오기') !== null).toBe(true), { timeout: 10000 });
    for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
    await run;
    expect(print.mock.calls.map((c) => c[0])).toContain(`${ft(pdf)} 읽는 중…`);
    print.mockRestore();
  });
});

describe('끝', () => {
  it('globalThis.__xss가 서지 않고, DOM에 사건 처리기 속성·javascript: 링크가 없고, 잡히지 않은 예외가 없다', async () => {
    await quiet();
    expect(xss()).toBeUndefined();
    expect(injected()).toEqual([]);
    expect(unhandled).toEqual([]);
  });
});
