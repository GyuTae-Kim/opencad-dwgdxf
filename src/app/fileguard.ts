/**
 * 화면 번역층의 도면 글 지킴(104차 — 편집기 조각에 둔다. 첫 화면 조각의 i18n.ts에는 고리 fileGuard만 있다).
 *
 * - ft()로 감싼 자리(filetext.ts)는 사용 영역 글자로 바꿔 옮긴 뒤 되돌리고 표시를 지운다.
 * - <option>의 글이 값(value 속성)과 같으면(대소문자 무시 — 값이 표 열쇠인 목록) 도면 글로 본다(앱이 쓰는 고르기 항목은 값이 영문 부호다 —
 *   도면층·선종류·스타일 목록은 값과 글이 같다).
 * - 명령행 기록·프롬프트·알림은 ft() 없이 쓴 곳이 많아, 열린 도면의 이름 표(도면층·블록·선종류·문자 스타일·치수 스타일·뷰·UCS·배치)에
 *   있는 글이 줄 전체·나눔 조각(" · ", " — ", " | ", ", ", 줄바꿈)·따옴표·<기본값> 안에 통째로 있으면 같은 방법으로 지킨다.
 *   앱 글이 우연히 이름과 같으면(도면층 "모형"과 앱 줄 "모형") 그 줄·조각은 한국어로 남는다 — 이름을 바꾸는 것보다 낫다.
 */
import { type CadDocument, tableKey } from '../core/model';
import { currentLanguage, translate } from '../../site/i18n-core.mjs';
import { fileGuard } from './i18n';
import { RAW_MARK, hasRtl, isolateText, unmark } from './filetext';

/** 자리 표시 글자(사용 영역). 원문에 이미 있으면(기호 글꼴 등) 자리 표시를 쓰지 않는다 */
const HOLD = /[-]/;
/** 명령행 기록·프롬프트·알림(휴대폰 보기의 결과·프롬프트·<기본값> 단추 포함): 이름 표로 지키는 곳 */
const LOG = '.cmd-history, .cmd-prompt, .toast-text, .mv-res, .mv-prompt, .mv-raw, .mv-chip';
/** 따옴표·<기본값> 안의 글 */
const QUOTED = /(["“「<])([^"”」<>\n]+)(["”」>])/g;
/** 번역층이 조각마다 옮기는 나눔(사전 쪽과 같은 것에 쉼표 목록을 더함) */
const PIECES = /(\n| · | \| | — |, )/;

const edge = (s: string, re: RegExp): string => s.match(re)?.[0] ?? '';
const hangul = (s: string): number => s.match(/[가-힣]/g)?.length ?? 0;
/** 프롬프트 본문 · 기본값 꼬리(" <값>:") · 기록 줄이면 뒤에 친 입력 */
const TAIL = /^(.*?\S)(\s*<[^<>\n]*>:)([ \t][^\n]*)?$/;
/** 본문의 옵션 목록([…]) */
const OPTS = /\[([^[\]\n]*)\]/;
/** 옵션 하나: 이름과 고를 글자("예(Y)" → 예, Y) */
const OPT = /^(.*?\S)\s*\(([^()]+)\)$/;
/** 번역 끝의 고를 글자("Yes (Y)"·"はい(Y)") */
const OPT_KEY = /\s*[(（][A-Za-z0-9]{1,8}[)）]$/;

/**
 * 기본값이 옵션 이름인 꼬리(118차): "… [예(Y)/아니오(N)] <예>:"·"<켜기>"처럼 도우미가 옵션 이름을 기본값으로 끼우면
 * 그 글이 네 언어 모두 한국어로 남았다(틀 {0}은 옮기지 않는다). 기본값이 옵션 목록의 이름(또는 옵션 그대로)과 같으면
 * 그 옵션의 번역에서 고를 글자를 뗀 글로 옮긴다("Yes (Y)" → Yes, "ON"은 그대로) — 버튼에 보이는 옵션 번역과 같은 낱말이다.
 * 옵션이 아닌 기본값(수·도면 글)이나 옵션 번역이 한국어로 남으면 null
 */
export function defaultWord(tail: string, opts: readonly string[], tr: (s: string) => string): { from: string; to: string } | null {
  const m = /<([^<>\n]*)>/.exec(tail);
  const want = m ? unmark(m[1]!).trim() : '';
  if (!want || !hangul(want) || want !== m![1]) return null;
  for (const o of opts) {
    const p = unmark(o).trim();
    const om = OPT.exec(p);
    if (want !== p && want !== om?.[1]) continue;
    const t = tr(p).trim();
    if (!t || hangul(t)) return null;
    const to = want === p ? t : t.replace(OPT_KEY, '').trim() || t;
    return { from: want, to };
  }
  return null;
}

/** s의 마지막 <from>을 <to>로 */
const swapDefault = (s: string, d: { from: string; to: string }): string => {
  const i = s.lastIndexOf(`<${d.from}>`);
  return i < 0 ? s : s.slice(0, i) + `<${d.to}>` + s.slice(i + d.from.length + 2);
};

/**
 * 기본값을 붙인 프롬프트(117차): 도우미가 "간격 거리 지정"에 " <1>:"을 붙이면 그 꼴의 사전 열쇠가 없어 일반 틀("{0} 입력 <{1}>:")에
 * 걸리거나 통째로 한국어로 남았다. 통째 번역(whole)이 한국어를 남기면 프롬프트(본문 + 꼬리)나 본문만 옮기고 기본값·친 입력은 그대로 붙여,
 * 한국어가 줄어들 때만 그것을 쓴다(사전·도면 이름 지킴은 tr이 한다). language는 화면 언어(기본값 없는 물음의 기록 줄에 붙일 쌍점 — 331차 askedLine)
 */
export function translateTail(text: string, whole: string, tr: (s: string) => string, language = ''): string {
  const k = hangul(whole);
  const m = k ? TAIL.exec(text) : null;
  if (!m) return k ? askedLine(text, whole, tr, language) : whole;
  const body = m[1]!;
  const tail = m[2]!;
  const rest = m[3] ? unmark(m[3]) : '';
  // 기록 줄(프롬프트 + 친 입력)은 프롬프트 통째 열쇠를 먼저 본다
  const tries = m[3] ? [glue(tr(body + tail), rest), tr(body) + unmark(tail) + rest] : [tr(body) + unmark(tail)];
  // 338차: 코드가 낱말·옵션을 끼워 만든 물음(「(출력 ${인치|밀리미터}=도면 단위)」·「[…${'/현재 제외(X)'}]」·「${ft(이름)}이(가) …」)은 통째 열쇠가 없어
  // 틀이 끼운 한국어가 남았다(물음 줄은 앞 조각 열쇠로 옮겨짐) — 물음 줄처럼 조각마다(앞 글 「… [」·옵션·「] <기본값>:」)도 견준다
  if (OPTS.test(unmark(body))) tries.push(glue(asPrompt(body + tail, tr, language), rest));
  // 기본값이 옵션 이름이면 그 옵션의 번역으로(통째 번역의 문장을 먼저 — 118차)
  const opts = OPTS.exec(unmark(body))?.[1]?.split('/');
  const dw = opts ? defaultWord(tail, opts, tr) : null;
  if (dw) tries.unshift(swapDefault(whole, dw), ...tries.map((c) => swapDefault(c, dw)));
  let best = whole;
  for (const c of tries) if (hangul(c) < hangul(best)) best = c;
  return best;
}

/** 쌍점 + 빈칸(기록 줄의 물음과 친 입력 사이 — 330차) */
const ASKED = /[:：](?=[ \t])/g;
/**
 * 기록 줄에 원문 쌍점 대신 붙일 쌍점(331차): 그 언어 사전에서 기본값 없는 물음 값이 끝에 쓰는 쌍점의 다수 꼴(jq — zh-CN 「：」 566 · 「:」 79,
 * ja 「:」 590 · 「：」 49, en·de 「:」뿐). 사전 열쇠로 두지 않는다(기호 열쇠는 조각을 이어 옮길 때 빈칸을 잃는다 — 공용 규칙 9번). 표에 없으면 원문 쌍점
 */
const ASK_COLON: Readonly<Record<string, string>> = { 'zh-CN': '：' };
/**
 * 옮긴 물음 + 친 입력(343차 — 331차에 보고 두 것 (5)): 전각 쌍점 뒤에는 빈칸을 두지 않는다(같은 사전 다수 꼴 — jq, zh-CN 값의 「：」 뒤가 글자 652·빈칸 7
 * (343차가 일곱을 고침), ja 179·0, 기록 줄 틀 「…]：{0}」도 빈칸 없음). 물음 끝이 「：」이면 친 입력 앞 빈칸을 뗀다(한국어·반각 쌍점은 원문 빈칸 그대로)
 */
const glue = (head: string, rest: string): string => (head.endsWith('：') ? head + rest.replace(/^[ \t]+/, '') : head + rest);
/** 물음 줄의 조각(commandline.ts setPrompt와 같은 나눔): 앞 글 「… [」 · 옵션 목록 · 「]」 뒤 글 */
const PROMPT_PARTS = /^(.*?)\[(.*?)\](.*)$/;

/**
 * 물음 줄처럼 조각마다 옮긴 물음(331차): 명령행 물음 줄은 앞 글 「… [」·옵션 하나씩·「]」 뒤 글을 다른 글 마디로 두어 마디마다 옮긴다. 기록 줄은 한 마디라
 * 통째 열쇠가 없으면 틀(「{0} 지정 또는 [양쪽(B)]:」·「정렬 입력 [{0}]:」 등)이 앞 낱말·옵션 목록을 옮기지 않고 끼웠다(틀이 잡은 값은 그대로).
 * 도면 글 표시가 조각 사이에 걸치는 물음은 나누지 않는다 — 그대로 돌려줘 쓰이지 않게 한다(338차: 표시가 조각마다 닫혀 있으면 나눈다 — 물음 줄도 그 마디로 지킨다).
 * 334차: q는 쌍점까지 받고 「]」 뒤 마디(「]」 + 뒤 글 + 쌍점)를 물음 줄처럼 한 마디로 옮긴다(closeTail — 뒤 글이 있는 「] 입력:」 꼴도 두 줄이 같은 꼬리)
 */
const asPrompt = (q: string, tr: (s: string) => string, language: string): string => {
  const m = PROMPT_PARTS.exec(q);
  const opts = m ? m[2]!.split('/') : [];
  if (!m || ![m[1]!, m[3]!, ...opts].every((p) => p.split('⁨').length === p.split('⁩').length)) return q;
  return tr(`${m[1]}[`) + opts.map(tr).join('/') + closeTail(`]${m[3]}`, tr, language);
};

/**
 * 물음 줄 끝 마디(334차): 뒤 글이 없는 「]:」은 한글이 없어 번역층이 거꾸로 찾기(sourceMessage — 등록된 사전의 값 → 열쇠)로 en 값이 「]:」인
 * 열쇠 「] 입력:」을 되찾아 ja 「] を入力:」·de 「] ein:」·한국어 「] 입력:」(언어를 바꾼 뒤)로 보였다(zh 사전만이면 「]:」 — 기록 줄 「]：」와 갈림).
 * 기본값 없는 「…[…]:」 물음 값의 끝 꼴 다수(jq, 334차 고치기 전 네 사전 207씩 — en 「]:」 207, ja 「]:」 198, zh 「]：」 159, de 「]:」 169)는 「]」 + 그 언어 쌍점이라
 * ASK_COLON으로 정한다(한국어는 원문 그대로). 뒤 글이 있는 마디(「] 입력:」·「] <예>:」)는 사전 열쇠로
 */
const closeTail = (piece: string, tr: (s: string) => string, language: string): string =>
  /^\][:：]$/.test(piece) ? (language === 'ko' ? piece : `]${ASK_COLON[language] ?? ':'}`) : tr(piece);

/**
 * 기본값 없는 물음의 기록 줄(330차): 명령행은 「물음 + 빈칸 + 친 입력」을 한 글 마디로 적는다(app.ts promptOf). 물음이 「… [높이(H)/…/열(C)]:」·
 * 「첫 번째 점 지정:」처럼 쌍점으로 끝나면 기본값 꼬리(TAIL)가 없어 기록 줄 틀(「…]: {0}」 — 329차 MTEXT 하나)이 있어야 옮겨졌다.
 * 쌍점 + 빈칸 자리를 뒤에서부터 보며 앞이 물음 통째 열쇠(쌍점까지 — 없으면 쌍점 앞까지 + 원문 쌍점)로 한국어 없이 옮겨지는 첫 자리에서 나누고,
 * 뒤(친 입력 — 좌표·수·옵션 글자·도면 글)는 친 그대로 붙여 한국어가 줄어들 때만 쓴다. 친 입력은 사전 낱말이어도 옮기지 않는다(명령행이 받은 글
 * 그대로 — 옵션은 글자나 한국어 원문 이름으로만 받는다: dashcmds-ask.ts keywordLabelIs). 도면 글 표시(⁨…⁩) 안의 쌍점에서는 나누지 않는다.
 * 331차: 쌍점 앞까지만 옮길 때 붙이는 쌍점은 화면 언어 사전의 물음 꼴(ASK_COLON), 두 통째 시도가 한국어를 남기면 물음 줄처럼 조각마다(asPrompt).
 * 334차: 친 입력이 없는 「…]:」 물음 통째(휴대폰 카드 물음 .mv-prompt·커서 옆 물음 — 한 마디)는 쌍점 + 빈칸 자리가 없어 나누지 못했다 —
 * 끝 쌍점에서도(맨 나중에) 나눠 물음 줄과 같은 조각 번역으로
 */
function askedLine(text: string, whole: string, tr: (s: string) => string, language: string): string {
  const cuts = [...text.matchAll(ASKED)].map((c) => (c.index ?? 0) + 1).reverse();
  if (/\][:：]$/.test(text)) cuts.push(text.length);
  for (const i of cuts) {
    const body = text.slice(0, i);
    if (!hangul(body) || body.split('⁨').length !== body.split('⁩').length) continue;
    const q = body.slice(0, -1);
    const colon = ASK_COLON[language] ?? body.slice(-1);
    for (const head of [tr(body), tr(q) + colon, asPrompt(body, tr, language)]) {
      if (hangul(head)) continue;
      const out = glue(head, unmark(text.slice(i)));
      return hangul(out) < hangul(whole) ? out : whole;
    }
  }
  return whole;
}

/**
 * ft() 표시 자리를 fn으로 바꾼다 — 바깥 짝만(450차). 파일 글 안의 LRI·RLI·FSI…PDI는 ft()가 짝을 맞춰 두어 안쪽 짝은 파일 글이다(filetext.ts bidiEdges).
 * 전에는 정규식(FSI [^FSI PDI]* PDI)이 안쪽 짝에서 끊어 짝 없는 PDI 뒤 파일 글이 앱 글로 옮겨지고 그 덮어쓰기가 칸 밖으로 샜다. 닫히지 않은 표시는 그대로 둔다
 */
function swapMarked(text: string, fn: (s: string) => string): string {
  let out = '';
  let from = 0;
  let open = -1;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    // 바깥은 FSI(0x2068 — ft 표시)로만 열고, 안에서는 LRI·RLI·FSI(0x2066~0x2068) 모두 한 겹
    if (depth ? c >= 0x2066 && c <= 0x2068 : c === 0x2068) {
      if (!depth++) open = i;
    } else if (c === 0x2069 && depth && !--depth) {
      out += text.slice(from, open) + fn(text.slice(open + 1, i));
      from = i + 1;
    }
  }
  return out + text.slice(from);
}

/**
 * 도면 글 자리를 지켜 옮긴다. isName이 있으면 표시 없는 글에서도 이름 표에 있는 글을 찾아 지킨다.
 * 지킬 것이 없으면 undefined(번역층이 늘 하던 대로)
 */
export function guardedTranslate(text: string, language: string, isName?: (s: string) => boolean, ui = false): string | undefined {
  const marked = text.includes('⁨');
  if (!marked && !isName) return undefined;
  if (HOLD.test(text)) return marked ? unmark(text) : undefined;
  const files: string[] = [];
  const hold = (s: string) => String.fromCharCode(0xe000 + files.push(s) - 1);
  let t = marked ? swapMarked(text, hold) : text;
  if (isName) {
    const whole = t.trim();
    if (whole && !HOLD.test(whole) && isName(whole)) return unmark(text);
    t = t.replace(QUOTED, (m, a: string, s: string, b: string) => (isName(s) ? a + hold(s) + b : m));
    t = t
      .split(PIECES)
      .map((p) => {
        const s = p.trim();
        return s && !HOLD.test(s) && isName(s) ? edge(p, /^\s*/) + hold(s) + edge(p, /\s*$/) : p;
      })
      .join('');
  }
  if (!files.length) return marked ? unmark(text) : undefined;
  const r = translate(t, language, ui);
  const out = r === t ? t : edge(t, /^\s*/) + r + edge(t, /\s*$/);
  // 450차: 오른쪽에서 왼쪽으로 쓰는 파일 글은 FSI…PDI로 가둔 채 되돌린다(속성·섞은 글 마디 — 둘레 앱 글의 차례를 지킴, WCAG 1.3.2). 왼쪽 글자뿐이면 전처럼 표시를 지운다
  return unmark(out).replace(/[-]/g, (c) => {
    const s = files[c.charCodeAt(0) - 0xe000];
    return s === undefined ? c : hasRtl(s) ? isolateText(s) : unmark(s);
  });
}

/** 이름 표를 볼 문서들(열린 도면) */
export interface NameSource {
  readonly docs: readonly { readonly doc: CadDocument }[];
}

/** 열린 도면의 이름 표에 있는 글인지(대소문자 무시 — 표 열쇠와 같다) */
export function docNameTest(src: NameSource): (s: string) => boolean {
  return (s) => {
    if (s.length > 255) return false;
    const k = tableKey(s);
    for (const { doc: d } of src.docs) {
      if (d.layers.has(k) || d.blocks.has(k) || d.linetypes.has(k) || d.textStyles.has(k) || d.dimStyles.has(k) || d.views.has(k) || d.ucs.has(k)) return true;
      if (d.layouts.some((l) => tableKey(l.name) === k)) return true;
    }
    return false;
  };
}

let names: ((s: string) => boolean) | undefined;

/**
 * 커서 옆 안내에서 앱이 잘라 낸 물음 끝(477차): 되붙일 글 · 옮긴 뒤 다시 뗄 끝. app.ts는 물음에서 「[」부터 끝과 끝 쌍점을 잘라(고르기 물음은 끝 쌍점만 —
 * AutoCAD 동적 프롬프트 꼴) 커서 옆에 둔다. 사전에는 명령행 앞 조각(「… [」)·통째(「…:」) 열쇠만 있다
 */
const TIP_ENDS: readonly (readonly [(t: string) => string, RegExp])[] = [
  [(t) => `${t.trimEnd()} [`, /\s*\[$/],
  [(t) => `${t}[`, /\s*\[$/],
  [(t) => `${t}:`, /\s*[:：]$/],
];

/**
 * 캔버스에 그리는 앱 글(커서 옆 프롬프트 — 번역층이 보지 않는다)을 지금 화면 언어로. 프롬프트의 <기본값>·따옴표 안 도면 이름은
 * 명령행과 같이 지킨다(i18n-text.ts의 uiText와 같은 번역에 지킴만 더함).
 * 477차: 잘린 물음(「다음 점 지정 또는 」·「주석 객체 선택」·「도넛의 중심 지정 <종료>」)은 그 꼴 열쇠가 없고 쌍점이 잘린 기본값 꼬리는 translateTail도
 * 알아보지 못해 영어·독일어 화면에 한국어로 남았다(477차 셈 — 통째는 한국어 없이 옮겨지는데 안내만 남는 것 710). 그대로 옮겨 한국어가 남으면
 * 잘라 낸 끝을 되붙여 옮기고, 번역 끝에도 그 끝이 있으면 떼어 한국어가 줄어들 때만 쓴다(이미 옮겨지던 안내는 그대로)
 */
export function uiTextGuarded(text: string): string {
  const language = currentLanguage(typeof location === 'undefined' ? '/' : location.href);
  const tr = (s: string) => guardedTranslate(s, language, names) ?? translate(s, language);
  if (language === 'ko') return tr(text);
  const shown = (s: string) => translateTail(s, tr(s), tr, language);
  let best = shown(text);
  for (const [add, end] of TIP_ENDS) {
    if (!hangul(best)) break;
    const out = shown(add(text));
    if (end.test(out) && hangul(out.replace(end, '')) < hangul(best)) best = out.replace(end, '');
  }
  return best;
}

/** 화면 번역층에 도면 글 지킴을 붙인다(편집기가 앱을 만든 뒤 한 번) */
export function installFileGuard(src: NameSource): void {
  const isName = docNameTest(src);
  names = isName;
  // el은 글 마디면 부모 요소, 속성이면 그 요소(고르기 항목·명령행 줄에는 번역할 속성을 두지 않는다)
  fileGuard.fn = (text, language, el) => {
    // 날 오류 글을 lang="en" 마디로 나눈 줄(447차 — dom.ts showText): 줄 통째(날 글 자리는 도면 글처럼 지킴)를 옮겨 이 글 마디 몫을 준다 —
    // 마디마다 옮기면 「…하지 못했습니다: 」가 틀 「…: {0}」에 맞지 않아 한국어로 남는다
    const rawLine = el.getAttribute('data-raw');
    if (rawLine !== null) {
      const pieces = rawLine.split(RAW_MARK);
      const i = pieces.findIndex((p, k) => k % 2 === 0 && p === text);
      if (i >= 0) {
        const names = el.closest(LOG) ? isName : undefined;
        const out = guardedTranslate(pieces.map((p, k) => (k % 2 ? '\u2068\u001f\u2069' : p)).join(''), language, names)!.split('\u001f');
        if (out.length * 2 - 1 === pieces.length) return out[i / 2];
      }
    }
    const t = text.trim();
    // 값이 글 그대로이거나 표 열쇠(대문자)인 고르기 항목. 보이는 글도 값과 같을 때만(329차): 다시 훑을 때 text는 기록해 둔 원문이라,
    // 앱이 이름표를 먼저 옮긴 항목(편집기 글꼴 「Malgun Gothic」 — 값 「맑은 고딕」)이 원문 = 값으로 보여 한국어로 되돌아갔다
    const up = t.toUpperCase();
    if (el.tagName === 'OPTION' && t && el.getAttribute('value')?.toUpperCase() === up && (el.textContent ?? '').trim().toUpperCase() === up) return text;
    const log = !!el.closest(LOG);
    // 물음 줄 끝 마디 「]:」(334차 — closeTail): 그냥 넘기면 번역층이 거꾸로 찾기로 다른 열쇠(「] 입력:」)를 되찾는다. 그 언어 끝 꼴로 정해 돌려준다
    if (log && t === ']:' && el.hasAttribute('data-kw')) return text.replace(t, closeTail(t, (s) => s, language));
    // 글자 없는 마디(335차 — 기호·숫자뿐: 「]:」·「: 」·「(」·「%」): 사전 열쇠는 모두 한글이나 {n}을 품어(공용 규칙 9번) 옮길 것이 없는데, 그냥 넘기면 번역층이
    // 거꾸로 찾기로 값이 같은 다른 열쇠를 되찾아 그 번역으로 바꾼다(「]:」 → 「] 입력:」 → ja 「] を入力:」·한국어 「] 입력:」, 「{0}」 → 「{0}할」) — 원문 그대로.
    // 라틴 글은 막지 않는다(언어 쪽 HTML은 빌드가 옮겨 두어 번역층이 옮긴 글을 거꾸로 찾기로 원문에 되돌려야 언어를 바꿀 수 있다)
    if (!/\p{L}/u.test(text) && !text.includes('⁨')) return text;
    if (!log && !text.includes('⁨')) return undefined;
    const ui = !!el.closest('[data-i18n-ui-copy]');
    const r = guardedTranslate(text, language, log ? isName : undefined, ui);
    if (!log || language === 'ko') return r;
    // 명령행·휴대폰 카드의 기본값 붙은 프롬프트(117차): 통째 번역이 한국어를 남기면 본문만 옮긴다
    const whole = r ?? translate(text, language, ui);
    const tr = (s: string) => guardedTranslate(s, language, isName, ui) ?? translate(s, language, ui);
    const out = translateTail(text, whole, tr, language);
    // 명령행 프롬프트의 마지막 조각("] <예>:")은 옵션이 다른 마디라, 명령행이 적어 둔 옵션 목록(data-kw)으로 기본값을 옮긴다(118차)
    const kw = el.getAttribute('data-kw');
    if (kw && t.startsWith(']')) {
      const dw = defaultWord(text, kw.split('/'), tr);
      if (dw) return swapDefault(out, dw);
    }
    return out === whole ? r : out;
  };
}
