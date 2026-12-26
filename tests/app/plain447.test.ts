/**
 * 447차 — 쉬운 말·날 오류 글 감사(WCAG 3.1.5 읽기 수준 — AAA라 판단 거리, 3.1.2 부분 언어 — AA라 고침) + (B) 시험 환경 맞춤 감사.
 * 브라우저·엔진이 던진 영어 예외 글(err.message — 「Failed to fetch」·「Maximum call stack size exceeded」·「Read permission denied.」)이 명령행 기록·
 * 휴대폰 결과 카드·알림·시작 화면 열기 실패 상자·대화 상자 오류 칸에서 한국어(일본어·중국어·독일어) 화면 글 마디 안에 lang 없이 섞였다(3.1.2 어김).
 * 날 글은 지우지 않고(진단에 필요 — AutoCAD 명령행 꼴) lang="en" 마디로 나누고(filetext.ts rawMark·errText → ui/dom.ts showText), 날 글만 홀로 찍던 줄은
 * 이미 있는 원문 「오류: {0}」로 감싼다(errLine — 새 원문 0). 나눈 줄은 번역층의 도면 글 지킴(fileguard.ts)이 줄 통째로 옮겨 글 마디마다 나눠 주므로
 * 다른 언어 화면의 번역은 고치기 전과 같다.
 * 가) 글 자리 표: src/app·editor.ts에서 예외 값을 잇는 줄을 모두 뽑아 표(화면 밖·날 글 아님 — 까닭)와 견주고, 표시를 붙이는 자리 수를 파일마다 고정.
 * 나) 보여 주는 칸(명령행 기록·알림·시작 화면 상자·휴대폰 결과 카드·매개변수 관리자 오류 칸·편집기 시작 실패 쪽)이 showText를 쓰는지 소스 글로.
 * 다) 진짜 명령행(jsdom)·번역층·도면 글 지킴, 다섯 언어: 날 글은 lang="en"·translate="no" 마디에 글 그대로, 둘레 원문은 그 언어(한글 0 — 한국어는 원문 그대로),
 *     한국어 앱 오류 글은 lang 없이 그대로.
 * 라) 독일어 화면의 열기 오류(internal) 알림·시작 화면 상자.
 * 마) 표시 함수의 뜻(한글 없는 라틴 글만 줄마다 감쌈).
 * 바) (B) 시험 환경: 워크플로·vite 설정에 TZ·LANG 없음(test.env를 두지 않음 — 로컬이 사용자 시간대 글을 보는 길), 날짜·지역 API를 쓰는 시험 파일 표와 판정
 *     (447차: 로컬 KST·LANG 빔과 TZ=UTC LANG=C.UTF-8 두 번 — 그 파일들 결과 같음).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installLocalization } from '../../src/app/i18n';
import { installFileGuard } from '../../src/app/fileguard';
import { errLine, errText, ft, rawMark, unmark } from '../../src/app/filetext';
import { CommandLine } from '../../src/app/commandline';
import { failureLine, openErrorInfo, openErrorText } from '../../src/app/openerror';
import { showText, toast } from '../../src/app/ui/dom';
import { createNewDocument } from '../../src/core/newdoc';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SELF = 'tests/app/plain447.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
const HANGUL = /[가-힣]/;
/** 날 글 표시(U+2066·U+2069)와 도면 글 표시(U+2068) — 화면 글에 남으면 안 된다 */
const MARKS = /[\u2066\u2068\u2069]/;
const comment = (l: string): boolean => /^\s*(?:\/\/|\*|\/\*)/.test(l);

/** 예외 값을 잇는 꼴(e·err·error의 message, String(e), 템플릿 ${e}) */
const RAW_USE = /\b(?:e|err|error)\.message\b|String\((?:e|err|error)\)|\$\{(?:e|err)\}/;
/**
 * 날 글을 화면 글에 잇지 않거나 날 글이 아닌 줄(파일 · 그 줄의 조각 · 줄 수 · 까닭). 그 밖의 줄은 errText·errLine·failureLine·rawMark를 거친다.
 * 고치기 전(447차 grep): 명령 실패 기록 줄 28(CAL·LAS 두 줄은 앱 오류 조각이 표에 걸려 아래 SITES 셈이 잡음)·날 글만 홀로 6·failureLine 1·열기 오류로 넘기는 줄 1·
 * 클립보드 1·매개변수 관리자 2·편집기 시작 실패 1
 */
const ALLOWED: readonly (readonly [string, string, number, string])[] = [
  ['src/app/filetext.ts', 'export const errText', 1, '날 글 표시를 붙이는 그 함수'],
  ['src/app/app.ts', "openErrorInfo(e instanceof EngineError ? e.code : 'internal', e instanceof Error ? e.message : String(e))", 1, '열기 오류 안내로 넘김 — openErrorInfo가 rawMark로 감쌈'],
  ['src/app/compareset.ts', 'convertFailure(e.code, e.message)', 1, '여러 도면 비교의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(791차)'],
  ['src/app/checkset.ts', 'convertFailure(e.code, e.message)', 1, '여러 도면 점검의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(793차)'],
  ['src/app/qtyset.ts', 'convertFailure(e.code, e.message)', 1, '여러 도면 수량의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(794차)'],
  ['src/app/sendset.ts', 'convertFailure(e.code, e.message)', 1, '보낼 묶음의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(795차)'],
  ['src/app/sendset.ts', 'detail: e.message', 1, '결합하면 겹치는 그림의 경로 — 도면에 적힌 글이라 까닭 뒤에 그대로 붙이고, 창은 옮기지 않는 칸(translate=no)에 적는다(795차)'],
  ['src/app/wordset.ts', 'convertFailure(e.code, e.message)', 1, '두 말 도면의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(800차)'],
  ['src/app/titleset.ts', 'convertFailure(e.code, e.message)', 1, '표제란 고치기의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(792차)'],
  ['src/app/reviseset.ts', 'convertFailure(e.code, e.message)', 1, '개정 표시의 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(806차)'],
  ['src/app/runset.ts', 'convertFailure(e.code, e.message)', 1, '여러 도면의 배관을 셀 때 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(806차)'],
  ['src/app/symbolset.ts', 'convertFailure(e.code, e.message)', 1, '여러 도면의 기호를 셀 때 도면마다 난 까닭 — 여러 도면 바꾸기와 같다(808차)'],
  ['src/app/batchrun.ts', 'convertFailure(e.code, e.message)', 1, '여러 도면 바꾸기의 파일마다 난 까닭 — 변환 쪽과 같이 안내 문장과 따로 lang=en 칸에(790차)'],
  ['src/app/openerror.ts', 'MEMORY.test(e instanceof Error', 1, '메모리 실패 판정(글을 내지 않음)'],
  ['src/app/openerror.ts', 'CHUNK.test(e instanceof Error', 1, '조각 받기 실패 판정(글을 내지 않음)'],
  ['src/app/engine.ts', 'const message = e instanceof Error ? e.message : String(e);', 1, '콘솔 기록·다시 맞춤(알림은 한국어 원문)'],
  ['src/app/transmit.ts', '"{0}"을(를) 넣지 못했습니다: {1}', 1, '전송 보고서 .txt 파일 글 — 화면이 아니라 표시 글자를 넣지 않음'],
  ['src/app/util2-misc.ts', 'e instanceof CalcError ? `CAL: ${e.message}`', 1, 'CalcError — 앱이 던진 한국어 글'],
  ['src/app/util2-misc.ts', 'err.textContent = e instanceof CalcError ? e.message', 1, 'CalcError — 한국어'],
  ['src/app/layerstate-core.ts', 'e instanceof LasFormatError ? e.message', 1, 'LasFormatError — 한국어'],
  ['src/app/layerfilter-core.ts', 'if (e instanceof FilterStoreError) return e.message;', 1, 'FilterStoreError — 한국어'],
  ['src/app/constraints.ts', 'e instanceof MakeError ? e.message : errLine(String(e))', 2, 'MakeError — 한국어, 그 밖은 errLine(String(e) — 이름까지 그대로)'],
  ['src/app/blkcmds-att.ts', 'ctx.print(`** ${e}`', 1, '속성 추출 템플릿 오류 — 앱 글(한국어)'],
  ['src/app/blkcmds-io.ts', '`${t}${e}`', 1, '확장자 변수 e — 오류 아님'],
];
/** 표시를 붙이는 자리 수(파일 → errText(e) · errLine( · rawMark( — filetext.ts 정의 줄은 셈 밖) */
const SITES: Readonly<Record<string, readonly [number, number, number]>> = {
  'src/app/filecmds-plot.ts': [1, 0, 0],
  // 797차 하나: 막대에서 고른 공간을 견주지 못한 까닭
  'src/app/compare.ts': [3, 0, 0],
  'src/app/util2-blocks.ts': [1, 0, 0],
  'src/app/util2-misc.ts': [1, 0, 0],
  'src/app/laytrans.ts': [1, 0, 0],
  'src/app/layoutcmds-file.ts': [3, 0, 0],
  'src/app/layerstate-core.ts': [1, 0, 0],
  'src/app/blkcmds-xref.ts': [1, 2, 0],
  'src/app/transmit.ts': [1, 0, 0],
  'src/app/constraints.ts': [2, 2, 1],
  'src/app/pdfimport.ts': [1, 0, 0],
  'src/app/refs.ts': [2, 0, 0],
  'src/app/arraypath.ts': [1, 0, 0],
  'src/app/dashcmds-plot.ts': [1, 0, 0],
  'src/app/exportlayout.ts': [1, 0, 0],
  'src/app/assocarray-core.ts': [1, 0, 0],
  // 790차: 낸 파일을 저장하지 못한 까닭
  'src/app/batch-ui.ts': [1, 0, 0],
  // 791차: PDF를 저장하지 못한 까닭
  'src/app/compareset-ui.ts': [1, 0, 0],
  // 795차: 묶음을 저장하지 못한 까닭
  'src/app/sendset-ui.ts': [1, 0, 0],
  // 797차: 모형에 든 도면을 찾거나 내지 못한 까닭
  'src/app/modelsheets-ui.ts': [1, 0, 0],
  // 803차: 잰 좌표의 파일을 읽지 못한 까닭
  'src/app/pointset-ui.ts': [1, 0, 0],
  // 805차: 측량 파일을 읽지 못한 까닭(번역하지 않는 칸에 표시와 함께)
  'src/app/terrain-ui.ts': [1, 0, 0],
  // 798차: 근거를 도면에 넣거나 내지 못한 까닭
  'src/app/basis-ui.ts': [1, 0, 0],
  // 793차: PDF를 저장하지 못한 까닭
  'src/app/checkset-ui.ts': [1, 0, 0],
  // 801차: 배치를 만들거나 틀을 넣고 기억하지 못한 까닭
  'src/app/layoutset-ui.ts': [1, 0, 0],
  // 800차: 옮긴 표를 읽지 못한 까닭, 표나 낸 파일을 저장하지 못한 까닭
  'src/app/wordset-ui.ts': [2, 0, 0],
  // 792차: CSV를 읽지 못한 까닭, 낸 파일을 저장하지 못한 까닭
  'src/app/titleset-ui.ts': [3, 0, 0],
  'src/app/reviseset-ui.ts': [1, 0, 0],
  'src/app/runset-ui.ts': [1, 0, 0],
  // 808차: 기호 파일이나 더한 도면을 읽지 못한 까닭
  'src/app/symbolcount-ui.ts': [2, 0, 0],
  'src/app/refedit.ts': [2, 0, 0],
  'src/app/wblockcmd.ts': [1, 0, 0],
  'src/app/lisp.ts': [1, 0, 0],
  'src/app/drawingfiles.ts': [1, 0, 0],
  'src/app/filecmds-export.ts': [1, 0, 0],
  'src/app/save.ts': [3, 0, 0],
  'src/app/blkcmds-misc.ts': [1, 0, 0],
  'src/app/openerror.ts': [1, 0, 1],
  'src/app/dashcmds-hatch.ts': [0, 1, 0],
  'src/app/blkcmds-att.ts': [0, 1, 0],
  'src/editor.ts': [1, 0, 0],
};
/** 날 글을 보여 주는 칸(파일 · 소스 조각 · 자리) — 표시를 lang="en" 마디로 나눠 넣는다 */
const SHOWN: readonly (readonly [string, string, string])[] = [
  ['src/app/commandline.ts', 'showText(div, text);', '명령행 기록 줄'],
  ['src/app/ui/dom.ts', "showText(h('span', { class: 'toast-text', id: textId }), text)", '알림 글'],
  ['src/app/ui/dom.ts', "showText(t.querySelector('.toast-text')!, text);", '언어를 바꾼 뒤 다시 쓴 알림 글(relangToasts)'],
  ['src/app/ui/shell.ts', "showText(h('p', { class: 'start-error-msg' }), info.message)", '시작 화면 열기 실패 상자의 까닭'],
  ['src/app/ui/mobileview.ts', 'showText(h(\'div\', { class: `mv-res ${l.cls}` }), l.text)', '휴대폰 보기 물음 카드의 직전 결과'],
  ['src/app/ui/mobileview.ts', "showText(h('div', { class: `mv-res ${b.line.cls ?? ''}` }), b.line.text)", '휴대폰 보기 결과 카드'],
  ['src/app/constraints.ts', 'showText(err, s);', '매개변수 관리자 오류 칸(식 오류)'],
  ['src/app/constraints.ts', 'showText(err, `${ft(r.name)}: ${rawMark(e)}`)', '매개변수 관리자 오류 칸(계산 오류)'],
  ['src/editor.ts', "showText(h('p'), errText(e))", '편집기를 시작하지 못한 쪽의 까닭'],
  ['src/app/openerror.ts', '`파일을 열지 못했습니다: ${rawMark(detail)}`', '열기 오류(internal) 까닭'],
  ['src/app/openerror.ts', 'line(errText(e))', 'failureLine'],
  ['src/app/blkcmds-misc.ts', 'out.error = errText(e);', 'PASTESPEC 시스템 클립보드 까닭'],
  ['src/app/fileguard.ts', "el.getAttribute('data-raw')", '번역층 지킴 — 나눈 줄을 통째로 옮겨 마디마다'],
];

describe('447차 가)·나) 글 자리 표(소스)', () => {
  it('가) 예외 값을 잇는 줄은 표(화면 밖·날 글 아님) 밖이면 표시 함수를 거치고, 표시를 붙이는 자리 수가 파일마다 같다', () => {
    const files = [...walk(join(ROOT, 'src/app')), join(ROOT, 'src/editor.ts')];
    const bad: string[] = [];
    const used = new Map<number, number>();
    const counts: Record<string, [number, number, number]> = {};
    for (const f of files) {
      const name = rel(f);
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, k) => {
        if (comment(l)) return;
        if (RAW_USE.test(l)) {
          const i = ALLOWED.findIndex(([file, frag]) => file === name && l.includes(frag));
          if (i < 0) bad.push(`${name}:${k + 1} ${l.trim().slice(0, 170)}`);
          else used.set(i, (used.get(i) ?? 0) + 1);
        }
        if (name === 'src/app/filetext.ts') return;
        const c = [(l.match(/errText\(e\)/g) ?? []).length, (l.match(/errLine\(/g) ?? []).length, (l.match(/rawMark\(/g) ?? []).length] as const;
        if (c[0] + c[1] + c[2]) {
          const o = (counts[name] ??= [0, 0, 0]);
          for (let j = 0; j < 3; j++) o[j] = (o[j] ?? 0) + (c[j] ?? 0);
        }
      });
    }
    ALLOWED.forEach(([file, frag, n], i) => {
      if ((used.get(i) ?? 0) !== n) bad.push(`표 ${file} 「${frag}」: ${used.get(i) ?? 0}줄(표 ${n})`);
    });
    const names = new Set([...Object.keys(SITES), ...Object.keys(counts)]);
    for (const name of [...names].sort()) {
      const got = counts[name] ?? [0, 0, 0];
      const want = SITES[name] ?? [0, 0, 0];
      if (got.join() !== want.join()) bad.push(`${name}: errText·errLine·rawMark ${got.join('·')}(표 ${want.join('·')})`);
    }
    expect(bad, `날 글을 표시 없이 잇는 줄·표와 다른 자리 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('나) 날 글을 보여 주는 칸은 showText로 표시를 lang 마디로 나눠 넣는다(textContent로 넣으면 표시 글자만 남고 lang이 없다)', () => {
    const missing = SHOWN.filter(([file, frag]) => !read(file).includes(frag)).map(([file, frag, why]) => `${file} — ${why}: ${frag}`);
    expect(missing, missing.join('\n')).toEqual([]);
  });
});

let dispose: (() => void) | undefined;
let win: { close(): void } | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.unstubAllGlobals();
  win?.close();
  win = undefined;
});

const LANGS = ['ko', 'en', 'ja', 'zh-CN', 'de'] as const;
/** 그 언어 화면(번역층 + 도면 글 지킴 — 편집기가 다는 것과 같은 꼴, i18n-filetext 꼴) */
async function screen(l: string): Promise<void> {
  const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div id="cmd"></div><p id="start-msg"></p></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${l === 'ko' ? '' : `${l}/`}`,
  });
  const w = dom.window as unknown as Record<string, unknown> & { getComputedStyle(el: Element): CSSStyleDeclaration; close(): void };
  for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLAnchorElement', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent']) vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element) => w.getComputedStyle(el));
  win = w;
  installFileGuard({ docs: [{ doc: createNewDocument('metric') }] });
  dispose = await installLocalization(document.getElementById('app')!);
}
const tick = () => new Promise((r) => setTimeout(r, 0));
/** 번역층이 다 옮길 때까지: DOM이 타이머 세 바퀴 잇달아 조용하면(마감 3초 — 공용 규칙 13번, i18n-filetext switched 꼴) */
async function calm(): Promise<void> {
  let seen = 0;
  const mo = new MutationObserver(() => void seen++);
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  const end = Date.now() + 3000;
  for (let still = 0; still < 3 && Date.now() < end; ) {
    const before = seen;
    await tick();
    still = seen === before ? still + 1 : 0;
  }
  mo.disconnect();
}

/** 칸 하나: lang 마디(언어|translate|글), 마디 밖 글, 보이는 글 */
function parts(el: Element): { spans: string[]; around: string; shown: string } {
  return {
    spans: [...el.querySelectorAll('[lang]')].map((s) => `${s.getAttribute('lang')}|${s.getAttribute('translate')}|${s.textContent}`),
    around: [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join(''),
    shown: el.textContent ?? '',
  };
}

type Case = { name: string; make: () => string; raw: string | null; keep?: string };
/** 명령행 기록 줄 꼴(부르는 곳과 같은 틀 — 사전 넷에 있는 열쇠) */
const CASES: readonly Case[] = [
  { name: 'failureLine — PDF 열기(원문 뒤)', make: () => failureLine(new TypeError('Failed to fetch'), (m) => `PDF를 열지 못했습니다: ${m}`), raw: 'Failed to fetch' },
  { name: 'failureLine — 명령 오류(오류: {0})', make: () => failureLine(new RangeError('Maximum call stack size exceeded'), (m) => `오류: ${m}`), raw: 'Maximum call stack size exceeded' },
  { name: '열기 오류(internal) 기록 줄', make: () => `${ft('b.dwg')} — ${openErrorInfo('internal', 'Invalid typed array length: -1').message}`, raw: 'Invalid typed array length: -1', keep: 'b.dwg' },
  { name: '괄호 안 날 글(도면 비교 꼴)', make: () => `${ft('a.dwg')}: 도면을 읽지 못했습니다(${errText(new Error('Invalid PDF structure.'))}).`, raw: 'Invalid PDF structure.', keep: 'a.dwg' },
  { name: '클립보드 까닭(PASTESPEC 꼴)', make: () => `클립보드에 붙여 넣을 내용이 없습니다. (시스템 클립보드: ${errText(new DOMException('Read permission denied.', 'NotAllowedError'))})`, raw: 'Read permission denied.' },
  { name: '날 글만 홀로 → 오류: {0}', make: () => errLine(new TypeError("Cannot read properties of undefined (reading 'x')")), raw: "Cannot read properties of undefined (reading 'x')" },
  { name: '한국어 앱 오류 글(그대로·lang 없음)', make: () => errLine(new Error('선택된 객체가 없습니다.')), raw: null },
];

describe('447차 다)·라) 실제 화면(jsdom — 진짜 명령행·알림·번역층·도면 글 지킴)', () => {
  it('다) 명령행 기록 줄: 다섯 언어 모두 날 글은 lang="en" 마디에 글 그대로, 둘레 원문은 그 언어(한국어는 원문 그대로), 표시 글자 0', async () => {
    const fails: string[] = [];
    for (const l of LANGS) {
      await screen(l);
      const cmd = new CommandLine(document.getElementById('cmd')!, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {} });
      const made: { c: Case; text: string }[] = [];
      for (const c of CASES) {
        try {
          made.push({ c, text: c.make() });
        } catch (err) {
          fails.push(`${l} ${c.name}: 줄을 만들지 못함 — ${String(err)}`);
        }
      }
      for (const m of made) cmd.print(m.text, 'err');
      await calm();
      const rows = [...document.querySelectorAll('.cmd-history > div')];
      made.forEach(({ c, text }, i) => {
        const row = rows[i];
        if (!row) return void fails.push(`${l} ${c.name}: 기록 줄 없음`);
        const p = parts(row);
        const want = c.raw === null ? [] : [`en|no|${c.raw}`];
        if (JSON.stringify(p.spans) !== JSON.stringify(want)) fails.push(`${l} ${c.name}: lang 마디 ${JSON.stringify(p.spans)}(기대 ${JSON.stringify(want)}) — 보이는 글 「${p.shown}」`);
        if (MARKS.test(p.shown)) fails.push(`${l} ${c.name}: 표시 글자가 남음 — ${JSON.stringify(p.shown)}`);
        if (l === 'ko' ? p.shown !== unmark(text) : HANGUL.test(p.around)) fails.push(`${l} ${c.name}: 보이는 글 「${p.shown}」${l === 'ko' ? `(기대 「${unmark(text)}」)` : ' — 한글이 남음'}`);
        if (c.keep && !p.shown.includes(c.keep)) fails.push(`${l} ${c.name}: 도면 글 「${c.keep}」이 바뀜 — 「${p.shown}」`);
      });
      dispose?.();
      dispose = undefined;
      vi.unstubAllGlobals();
      win?.close();
      win = undefined;
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('라) 독일어 화면 — 열기 오류(internal) 알림·시작 화면 상자: 날 글 마디 lang="en", 이름 — 까닭·할 일은 독일어', async () => {
    await screen('de');
    const raw = "Cannot read properties of null (reading 'handle')";
    const info = openErrorInfo('internal', raw);
    const fails: string[] = [];
    let msg: Element | null = null;
    try {
      msg = showText(document.getElementById('start-msg')!, info.message);
    } catch (err) {
      fails.push(`시작 화면 상자: 넣지 못함 — ${String(err)}`);
    }
    const t = toast(openErrorText('plan.dwg', info), 'error', 0);
    await calm();
    for (const [where, el] of [
      ['알림', t.querySelector('.toast-text')],
      ['시작 화면 상자', msg],
    ] as const) {
      if (!el) continue;
      const p = parts(el);
      if (JSON.stringify(p.spans) !== JSON.stringify([`en|no|${raw}`])) fails.push(`${where}: lang 마디 ${JSON.stringify(p.spans)} — 「${p.shown}」`);
      if (HANGUL.test(p.around) || MARKS.test(p.shown)) fails.push(`${where}: 한글·표시 글자가 남음 — ${JSON.stringify(p.shown)}`);
    }
    if (!(t.textContent ?? '').includes('plan.dwg')) fails.push('알림: 파일 이름이 없음');
    t.remove();
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

describe('447차 마) 표시 함수', () => {
  it('rawMark·errText·errLine·unmark — 한글 없는 라틴 글만 줄마다 감싸고, 한국어·한국어 섞인 글·글자 없는 글은 그대로', () => {
    expect(rawMark('Failed to fetch')).toBe('\u2066Failed to fetch\u2069');
    expect(rawMark('a b\nc')).toBe('\u2066a b\u2069\n\u2066c\u2069');
    expect(rawMark('파일 a.dwg')).toBe('파일 a.dwg');
    expect(rawMark('404')).toBe('404');
    expect(rawMark('')).toBe('');
    expect(errText(new TypeError('x y'))).toBe('\u2066x y\u2069');
    expect(errText('boom')).toBe('\u2066boom\u2069');
    expect(errLine(new Error('선택된 객체가 없습니다.'))).toBe('선택된 객체가 없습니다.');
    expect(errLine(new Error('boom'))).toBe('오류: \u2066boom\u2069');
    expect(unmark(`${ft('A')} ${rawMark('B')}`)).toBe('A B');
    expect(openErrorInfo('internal', '깨진 표').message).toBe('파일을 열지 못했습니다: 깨진 표');
  });
});

/** 시험이 기대는 날짜·지역 API(바 — 447차 grep 꼴) */
const ENV_API = /toLocaleString|toLocaleDateString|toLocaleTimeString|Intl\.|localeCompare|getHours|getMinutes|getSeconds|getDate\(|getDay\(|getMonth|getFullYear|getTimezoneOffset|setSystemTime|timeZone|process\.env\.(?:TZ|LANG)|navigator\.language/;
const SORT = '파일 경로·이름 localeCompare 정렬 — 보고 글 차례·객체 키(toEqual은 키 차례 무관)';
const SAME = '인자 없는 localeCompare — 두 쪽 같은 정렬 함수·같은 꼴 이름(두 환경 결과 같음)';
/** 그 API를 쓰는 시험 파일과 판정(447차: 로컬 KST·LANG 빔 ↔ TZ=UTC LANG=C.UTF-8 — 23파일 208 통과·16 건너뜀으로 같음) */
const ENV_TESTS: Readonly<Record<string, string>> = {
  'tests/i18n-julian346.test.ts': '시간대를 스스로 바꿈(process.env.TZ — getTimezoneOffset로 먼저 확인), 견줄 값도 그 시간대',
  'tests/i18n-numfmt344.test.ts': 'de-DE 지역 흉내(가짜 toLocaleString)·소스 줄 표',
  'tests/i18n-datefmt345.test.ts': '지역·timeZone UTC 명시, 지역 시각 견줄 값은 같은 시간대로 지음',
  'tests/dwg/dwgsave126.test.ts': '그 시험 안에서 TZ=UTC 뒤 되돌림',
  'tests/dxf/dxfsave126.test.ts': '그 시험 안에서 TZ=UTC 뒤 되돌림',
  'tests/dwg/xref-block.test.ts': SAME,
  'tests/layerfilter/store.test.ts': SAME,
  'tests/layerstate/record.test.ts': SAME,
  'tests/layertools/translate.test.ts': SAME,
  'tests/ui/latecallbacks365.test.ts': SORT,
  'tests/ui/pointercancel357.test.ts': SORT,
  'tests/ui/status356.test.ts': SORT,
  'tests/ui/keyboardtrap358.test.ts': SORT,
  'tests/ui/textspacing350.test.ts': SORT,
  'tests/ui/listeners364.test.ts': SORT,
  'tests/ui/liveregion399.test.ts': SORT,
  'tests/app/concurrent436.test.ts': SORT,
  'tests/app/interrupt439.test.ts': SORT,
  'tests/lisp/funcs.test.ts': 'vl-file-systime 견줄 값도 같은 지역 시각',
  'tests/app/location442.test.ts': 'Node 23·24 낱말 표 글뿐(Intl 새 API 이름 — 이 표에 그 이름을 쓰지 않는다: location442가 tests도 훑음)',
  'tests/app/timejump378.test.ts': 'setSystemTime 상대 이동',
  'tests/app/clock466.test.ts': 'setSystemTime 상대 이동(UTC 기점 — 벽시계만 뛰게, 견주는 값도 같은 가짜 시계)',
  'tests/app/storagefail400.test.ts': 'setSystemTime 절대 시각(UTC Z)',
  'tests/table2/field.test.ts': '지역 성분으로 지은 날짜의 해',
  'tests/sort456.test.ts': 'src의 localeCompare 자리 표(소스 글 낱말 — 부르지 않음), nameOrder는 화면 언어를 정해 부름(환경 지역을 읽지 않음 — 두 환경 같음)',
  [SELF]: '이 시험(표·정규식 글)',
};

describe('447차 바) (B) 시험 환경 맞춤', () => {
  it('워크플로·vite 설정에 TZ·LANG·LC_ALL·test.env가 없고, 날짜·지역 API를 쓰는 시험 파일은 표(판정)와 같다', () => {
    const fails: string[] = [];
    const dir = join(ROOT, '.github/workflows');
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) if (/\b(?:TZ|LANG|LC_ALL)\s*[:=]/.test(readFileSync(join(dir, f), 'utf8'))) fails.push(`워크플로 ${f}: TZ·LANG 설정`);
    const vite = read('vite.config.ts');
    if (/\benv\s*:/.test(vite.slice(vite.indexOf('test: {')))) fails.push('vite.config.ts test.env');
    const found = walk(join(ROOT, 'tests'))
      .map(rel)
      .filter((f) => readFileSync(join(ROOT, f), 'utf8').split('\n').some((l) => ENV_API.test(l)))
      .sort();
    const table = Object.keys(ENV_TESTS).sort();
    for (const f of found) if (!table.includes(f)) fails.push(`표 밖 시험 ${f} — 환경(TZ·지역)에 따라 결과가 바뀌는지 보고 판정을 더한다`);
    for (const f of table) if (!found.includes(f)) fails.push(`표의 ${f}가 그 API를 쓰지 않음 — 표에서 뺀다`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
