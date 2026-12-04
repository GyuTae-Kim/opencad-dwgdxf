/**
 * 467차 — 오류 글의 날 원문 감사(NC 345차와 같은 주제). 사용자에게 보이는 오류 글(명령행 기록 줄·오류 알림 role="alert")에
 * ② 내부 꼴(「[object Object]」·「undefined」·「null」·이름만 남은 「TypeError」·빈 까닭 「…: 」)이 새지 않고, ③ 알려진 까닭(메모리·조각 받기)은
 * 이미 있는 안내 글 한 줄로, ④ 다른 언어 화면에서 틀이 깨지지 않으며(둘레 글에 한글 0), ⑤ 알림 칸에도 내부 꼴이 없는지 실제 화면(jsdom — 진짜 명령행·알림·
 * 번역층·도면 글 지킴, 화면 언어 ko·en)에서 본다. 오류 길마다 부르는 곳과 같은 틀(소스 조각을 함께 고정)에 가짜 예외를 넣는다(파일 픽스처 0).
 * 앞 차수 판단(447차 plain447): 모르는 날 문장(브라우저·엔진 영어 예외 글 — 「Failed to fetch」·「network error」·DOMException 글)은 지우지 않고 lang="en" 마디에
 * 그대로 둔다(진단에 필요 — AutoCAD 명령행 꼴). 467차 고침: 값이 없는 예외의 글(filetext.ts errText)은 틀 자리를 「—」로(화면 언어마다 같은 글자 — 번역층은
 * 틀이 잡은 값을 옮기지 않아 한국어 글을 넣으면 다른 언어에서 섞인다; 새 원문 0), 열기 오류(openErrorInfo)는 까닭 없이 이미 있는 「파일을 열지 못했습니다.」.
 *  가) 오류 길 소스 조각(이 시험이 흉내 내는 틀이 실제 부르는 곳과 같다)
 *  나) 명령행 기록 줄: 값마다 · 길마다 · ko·en — ② 내부 꼴 0 · 빈 까닭 0 · ③ 메모리·조각 받기는 있는 안내 글 · ① 날 글은 lang="en" 마디 · ④ en 둘레 글 한글 0
 *  다) 오류 알림(role="alert"): 열기 실패·복구본 내려받기 실패 — ⑤ 내부 꼴 0
 *  라) 표시 함수의 뜻(errText·errLine·openErrorInfo — 내부 꼴 갈래)
 * 표시 글자(U+2066·U+2068·U+2069)는 공용 규칙 15번대로 String.fromCharCode로 짓는다(날 글자 0).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installLocalization } from '../../src/app/i18n';
import { installFileGuard } from '../../src/app/fileguard';
import { errLine, errText, ft, unmark } from '../../src/app/filetext';
import { CommandLine } from '../../src/app/commandline';
import { CHUNK_TEXT, MEMORY_TEXT, failureLine, openErrorInfo, openErrorText } from '../../src/app/openerror';
import { toast } from '../../src/app/ui/dom';
import { createNewDocument } from '../../src/core/newdoc';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
const HANGUL = /[가-힣]/;
const LRI = String.fromCharCode(0x2066);
const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
/** 날 글 표시(LRI·PDI)·도면 글 표시(FSI) — 화면 글에 남으면 안 된다 */
const MARKS = new RegExp(`[${LRI}${FSI}${PDI}]`);
/** ② 내부 꼴: 값을 글로 바꾼 꼴·이름만 남은 예외 이름·빈 까닭(틀 끝 「: 」·빈 괄호) */
const INNER = /\[object |\bundefined\b|\bnull\b|(?:^|[\s:(])[A-Za-z]*(?:Error|Exception)(?=$|[\s).,])|:\s*$|\(\s*\)/;

let dispose: (() => void) | undefined;
let win: { close(): void } | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.unstubAllGlobals();
  win?.close();
  win = undefined;
});

/** 그 언어 화면(번역층 + 도면 글 지킴 — plain447 꼴) */
async function screen(l: string): Promise<Record<string, unknown>> {
  const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div id="cmd"></div></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${l === 'ko' ? '' : `${l}/`}`,
  });
  const w = dom.window as unknown as Record<string, unknown> & { getComputedStyle(el: Element): CSSStyleDeclaration; close(): void };
  for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLAnchorElement', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent']) vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element) => w.getComputedStyle(el));
  win = w;
  installFileGuard({ docs: [{ doc: createNewDocument('metric') }] });
  dispose = await installLocalization(document.getElementById('app')!);
  return w;
}
/** 번역층이 다 옮길 때까지: DOM이 타이머 세 바퀴 잇달아 조용하면(마감 3초 — 공용 규칙 13번, 조건을 보는 마감 고리 한 줄) */
async function calm(): Promise<void> {
  let seen = 0;
  let before = -1;
  let still = 0;
  const mo = new MutationObserver(() => void seen++);
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  const end = Date.now() + 3000;
  while (still < 3 && Date.now() < end) await new Promise<void>((r) => setTimeout(r, 0)).then(() => ((still = seen === before ? still + 1 : 0), (before = seen)));
  mo.disconnect();
}
/** 칸 하나: lang 마디(언어|글), 마디 밖 글, 보이는 글 */
function parts(el: Element): { spans: string[]; around: string; shown: string } {
  return {
    spans: [...el.querySelectorAll('[lang]')].map((s) => `${s.getAttribute('lang')}|${s.textContent}`),
    around: [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join(''),
    shown: el.textContent ?? '',
  };
}

type Kind = 'inner' | 'raw' | 'memory' | 'chunk';
interface Value {
  name: string;
  make: (w: Record<string, unknown>) => unknown;
  kind: Kind;
  raw?: string;
}
/** 던지는 값(이름 · 만들기 · 갈래 · 날 글) — 워커 오류 사건은 그 화면의 Event·ErrorEvent로 */
const VALUES: readonly Value[] = [
  { name: 'DOMException NotFoundError', make: () => new DOMException('A requested file or directory could not be found.', 'NotFoundError'), kind: 'raw', raw: 'A requested file or directory could not be found.' },
  { name: 'DOMException QuotaExceededError', make: () => new DOMException('The quota has been exceeded.', 'QuotaExceededError'), kind: 'raw', raw: 'The quota has been exceeded.' },
  { name: 'DOMException SecurityError', make: () => new DOMException('The operation is insecure.', 'SecurityError'), kind: 'raw', raw: 'The operation is insecure.' },
  { name: 'TypeError 「Failed to fetch」', make: () => new TypeError('Failed to fetch'), kind: 'raw', raw: 'Failed to fetch' },
  { name: 'TypeError 「network error」(Chrome 몸 끊김)', make: () => new TypeError('network error'), kind: 'raw', raw: 'network error' },
  { name: '워커 오류 사건 — 글 있음(ErrorEvent)', make: (w) => new (w.ErrorEvent as typeof ErrorEvent)('error', { message: 'Uncaught ReferenceError: q is not defined' }), kind: 'raw', raw: 'Uncaught ReferenceError: q is not defined' },
  { name: '워커 오류 사건 — 글 없음(Event)', make: (w) => new (w.Event as typeof Event)('error'), kind: 'inner' },
  { name: '[object Object]', make: () => ({}), kind: 'inner' },
  { name: 'undefined', make: () => undefined, kind: 'inner' },
  { name: 'null', make: () => null, kind: 'inner' },
  { name: '글 없는 Error', make: () => new Error(''), kind: 'inner' },
  { name: '이름만 남은 TypeError', make: () => new TypeError(), kind: 'inner' },
  { name: '글이 [object Object]인 Error', make: () => new Error(String({})), kind: 'inner' },
  { name: '글이 undefined인 글', make: () => 'undefined', kind: 'inner' },
  { name: '메모리 실패', make: () => new RangeError('Array buffer allocation failed'), kind: 'memory', raw: 'Array buffer allocation failed' },
  { name: '조각 받기 실패', make: () => new TypeError('Failed to fetch dynamically imported module: https://x.test/a.js'), kind: 'chunk', raw: 'Failed to fetch dynamically imported module: https://x.test/a.js' },
];

/** 열기 오류로 넘기는 글(app.ts openFile catch와 같은 꼴) */
const detail = (v: unknown): string => (v instanceof Error ? v.message : String(v));
/** 열기 길은 Error·글만 글로 넘긴다(app.ts — 그 밖의 값은 String(e), 곧 내부 꼴) */
const openKind = (v: Value, value: unknown): Kind => (!(value instanceof Error) && typeof value !== 'string' ? 'inner' : v.kind);
/** 명령행 기록 줄 길(이름 · 소스 파일 · 소스 조각 · 틀 · failureLine 길인지 · 열기 길인지) */
const PATHS: readonly { name: string; file: string; frag: string; make: (v: unknown) => string; failure?: boolean; open?: boolean }[] = [
  { name: '명령 실패(run·reportFailure)', file: 'src/app/app.ts', frag: 'failureLine(e, (m) => `오류: ${m}`)', make: (v) => failureLine(v, (m) => `오류: ${m}`), failure: true },
  { name: '도면 열기 기록 줄(reportOpenError)', file: 'src/app/app.ts', frag: 'this.cmd.print(`${ft(label())} — ${info.message}`', make: (v) => `${ft('plan.dwg')} — ${openErrorInfo('internal', detail(v)).message}`, open: true },
  { name: '외부 참조 붙이기(XATTACH)', file: 'src/app/blkcmds-xref.ts', frag: '`외부 참조를 열지 못했습니다: ${errText(e)}`', make: (v) => `외부 참조를 열지 못했습니다: ${errText(v)}` },
  { name: '외부 참조 다시 읽기', file: 'src/app/refs.ts', frag: '`${ft(f.name)}: 외부 참조를 열지 못했습니다(${errText(e)}).`', make: (v) => `${ft('base.dwg')}: 외부 참조를 열지 못했습니다(${errText(v)}).` },
  { name: 'PDF 가져오기', file: 'src/app/pdfimport.ts', frag: 'failureLine(e, (m) => `PDF를 열지 못했습니다: ${m}`)', make: (v) => failureLine(v, (m) => `PDF를 열지 못했습니다: ${m}`), failure: true },
  { name: '인쇄·변환', file: 'src/app/filecmds-plot.ts', frag: '`변환하지 못했습니다: ${errText(e)}`', make: (v) => `변환하지 못했습니다: ${errText(v)}` },
  { name: '저장', file: 'src/app/save.ts', frag: 'failureLine(e, (m) => `저장하지 못했습니다: ${m}`)', make: (v) => failureLine(v, (m) => `저장하지 못했습니다: ${m}`), failure: true },
  { name: '파일 쓰기 → 내려받기', file: 'src/app/save.ts', frag: '`파일에 쓰지 못해 내려받기로 저장합니다: ${errText(e)}`', make: (v) => `파일에 쓰지 못해 내려받기로 저장합니다: ${errText(v)}` },
  { name: '날 글만 홀로(해치·외부 참조·속성)', file: 'src/app/dashcmds-hatch.ts', frag: 'ctx.print(errLine(e), ', make: (v) => errLine(v) },
];
/** 오류 알림 길(role="alert") */
const ALERTS: readonly { name: string; file: string; frag: string; make: (v: unknown) => string; open?: boolean }[] = [
  { name: '열기 실패 알림', file: 'src/app/app.ts', frag: 'const text = openErrorText(ft(label()), info);', make: (v) => openErrorText(ft('plan.dwg'), openErrorInfo('internal', detail(v))), open: true },
  { name: '복구본 내려받기 실패 알림', file: 'src/app/autosave.ts', frag: "toast(failureLine(err, (m) => `저장하지 못했습니다: ${m}`), 'error')", make: (v) => failureLine(v, (m) => `저장하지 못했습니다: ${m}`) },
];

describe('467차 가) 오류 길 소스 조각', () => {
  it('이 시험이 흉내 내는 틀이 실제 부르는 곳의 글과 같다', () => {
    const missing = [...PATHS, ...ALERTS].filter((p) => !read(p.file).includes(p.frag)).map((p) => `${p.file} — ${p.name}: ${p.frag}`);
    expect(missing, missing.join('\n')).toEqual([]);
  });
});

/** 한 줄 판정(어긴 것을 fails에) — whole: ③ 이미 있는 안내 글(빈 글이면 열기 오류의 메모리 갈래) */
function judge(fails: string[], where: string, l: string, kind: Kind, raw: string | undefined, el: Element, text: string, whole?: string): void {
  const p = parts(el);
  if (MARKS.test(p.shown)) fails.push(`${where}: 표시 글자가 남음 — ${JSON.stringify(p.shown)}`);
  if (kind === 'inner') {
    if (INNER.test(p.shown)) fails.push(`${where}: ② 내부 꼴 — 「${p.shown}」`);
    if (p.spans.length) fails.push(`${where}: 내부 꼴이 날 글 마디로 — ${JSON.stringify(p.spans)}`);
  } else if (whole === '') {
    // 열기 오류의 메모리 갈래 — 이미 있는 「메모리가 모자라 도면을 열지 못했습니다.」(날 글 마디 0)
    if (p.spans.length || INNER.test(p.shown)) fails.push(`${where}: ③ 메모리 안내가 아님 — 「${p.shown}」`);
  } else if (whole !== undefined) {
    // ③ 알려진 까닭: 이미 있는 안내 글 한 줄(한국어는 그 글 그대로, en은 사전 값 — 한글 0·날 글 마디 0)
    if (l === 'ko' ? p.shown !== whole : HANGUL.test(p.shown) || p.spans.length) fails.push(`${where}: ③ 안내 글이 아님 — 「${p.shown}」`);
  } else if (raw && !p.spans.includes(`en|${raw}`)) fails.push(`${where}: ① 날 글이 lang="en" 마디에 없음 — ${JSON.stringify(p.spans)} 「${p.shown}」`);
  if (l === 'ko' ? p.shown !== unmark(text) : HANGUL.test(p.around)) fails.push(`${where}: ④ 보이는 글 「${p.shown}」${l === 'ko' ? `(기대 「${unmark(text)}」)` : ' — 둘레에 한글이 남음'}`);
}

describe('467차 나)·다) 실제 화면(jsdom — 진짜 명령행·알림·번역층·도면 글 지킴, ko·en)', () => {
  it('나) 명령행 기록 줄·다) 오류 알림: ② 내부 꼴 0 · ③ 메모리·조각 받기는 있는 안내 글 · ① 날 글은 lang="en" · ④ en 둘레 한글 0 · ⑤ 알림 칸 내부 꼴 0', async () => {
    const fails: string[] = [];
    let lines = 0;
    for (const l of ['ko', 'en'] as const) {
      const w = await screen(l);
      const cmd = new CommandLine(document.getElementById('cmd')!, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {} });
      for (const v of VALUES) {
        const made = PATHS.map((p) => {
          const value = v.make(w);
          const kind = p.open ? openKind(v, value) : v.kind;
          return { p, kind, text: p.make(value), whole: p.failure && kind === 'memory' ? MEMORY_TEXT : p.failure && kind === 'chunk' ? CHUNK_TEXT : p.open && kind === 'memory' ? '' : undefined };
        });
        const start = document.querySelectorAll('.cmd-history > div').length;
        for (const m of made) cmd.print(m.text, 'err');
        await calm();
        const rows = [...document.querySelectorAll('.cmd-history > div')].slice(start);
        made.forEach((m, i) => {
          const row = rows[i];
          const where = `${l} ${m.p.name} ← ${v.name}`;
          if (!row) return void fails.push(`${where}: 기록 줄 없음`);
          lines++;
          judge(fails, where, l, m.kind, v.raw, row, m.text, m.whole);
        });
        // ⑤ 오류 알림(role="alert") — 명령행 줄과 다른 틱에
        for (const a of ALERTS) {
          const value = v.make(w);
          const inner = (a.open ? openKind(v, value) : v.kind) === 'inner';
          const t = toast(a.make(value), 'error', 0);
          await calm();
          const where = `${l} 알림 ${a.name} ← ${v.name}`;
          const el = t.querySelector('.toast-text');
          const shown = el?.textContent ?? '';
          if (t.getAttribute('role') !== 'alert' || !el) fails.push(`${where}: role="alert" 알림이 아님`);
          else if (inner && INNER.test(shown)) fails.push(`${where}: ⑤ 알림 칸 내부 꼴 — 「${shown}」`);
          else if (MARKS.test(shown)) fails.push(`${where}: 표시 글자가 남음`);
          else if (l === 'en' && HANGUL.test(parts(el).around)) fails.push(`${where}: ④ 둘레에 한글 — 「${shown}」`);
          t.remove();
        }
      }
      dispose?.();
      dispose = undefined;
      vi.unstubAllGlobals();
      win?.close();
      win = undefined;
    }
    expect(lines, '기록 줄 수(2 언어 × 값 × 길)').toBe(2 * VALUES.length * PATHS.length);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('467차 라) 표시 함수 — 내부 꼴 갈래', () => {
  it('errText·errLine은 내부 꼴을 「—」로(날 글·한국어 앱 글은 그대로), openErrorInfo는 내부 꼴이면 까닭 없이', () => {
    for (const v of [undefined, null, {}, '', 'undefined', 'null', '[object Object]', new Error(''), new TypeError(), new Error('[object Object]'), new Error('TypeError: undefined'), 0])
      expect(errText(v), JSON.stringify(String(v))).toBe('—');
    expect(errLine(undefined)).toBe('오류: —');
    expect(errText({ message: 'Uncaught RangeError: x' })).toBe(`${LRI}Uncaught RangeError: x${PDI}`);
    expect(errText(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(`${LRI}Cannot read properties of undefined (reading 'x')${PDI}`);
    expect(errLine(new Error('선택된 객체가 없습니다.'))).toBe('선택된 객체가 없습니다.');
    for (const d of ['[object Object]', 'undefined', 'null', 'Error', '[object Event]']) expect(openErrorInfo('internal', d).message, d).toBe('파일을 열지 못했습니다.');
    expect(openErrorInfo('internal', 'bad handle').message).toBe(`파일을 열지 못했습니다: ${LRI}bad handle${PDI}`);
  });
});
