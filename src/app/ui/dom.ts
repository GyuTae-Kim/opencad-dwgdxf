/** DOM 도우미: 요소 만들기, 알림, 메뉴, 대화상자 */
import { icon } from './icons';
import { SHORT_HEIGHT, clampBox } from './layout';
import { decimalText } from '../datetext';
import { uiText } from '../i18n-text';
import { RAW_MARK, bidiEdges, isolateText } from '../filetext';

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | number | ((ev: Event) => void) | undefined> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  // 파일 글만 담은 마디(translate="no" — filetext.ts)의 글이 오른쪽 글자·방향 제어 글자를 품거나 가둠 글자 짝이 어긋나면 방향을 가둔다(450차 — WCAG 1.3.2):
  // dir="auto"(둘레 앱 글과 떼어 첫 글자 방향으로)와 짝 맞춤(bidiEdges — 짝 없는 PDI·닫지 않은 가둠이 칸 밖으로 새지 않게). 왼쪽 글자뿐인 글은 그대로
  const own = attrs.translate === 'no';
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (own && typeof c === 'string' && isolateText(c) !== c) {
      if (!el.hasAttribute('dir')) el.setAttribute('dir', 'auto');
      el.append(bidiEdges(c));
    } else el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

/**
 * 글을 el에 넣는다(447차 — WCAG 3.1.2 부분 언어): 날 오류 글 표시(filetext.ts rawMark)는 lang="en"·translate="no" 마디로 나누고, 나눈 줄은 data-raw에
 * 원문 줄을 두어 번역층의 지킴(fileguard.ts)이 줄 통째로 옮긴 뒤 글 마디마다 제 몫을 준다(틀 「…: {0}」이 그대로 맞음). 표시가 없으면 textContent와 같다
 */
export function showText<E extends Element>(el: E, text: string): E {
  const parts = text.split(RAW_MARK);
  el.replaceChildren(...parts.map((p, i) => (i % 2 ? h('span', { lang: 'en', translate: 'no' }, p) : p)).filter((p) => p !== ''));
  if (parts.length > 1) el.setAttribute('data-raw', text);
  else el.removeAttribute('data-raw');
  return el;
}

export function iconSpan(name: string, cls = 'ic'): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.innerHTML = icon(name);
  return s;
}

let toastWrap: HTMLDivElement | null = null;
/** 알림 글 id 차례(424차 — 단추 든 알림 둘의 「새로 고침」·「알림 닫기」가 제 알림 글을 설명으로 가리킨다) */
let toastSeq = 0;
/**
 * 단추 없는 알림의 종류와 부른 쪽 글(271차 — 같은 알림을 하나로). 번역층(i18n.ts)이 떠 있는 알림의 글 마디를 번역 글로 바꾸므로
 * 화면 글이 아니라 이것으로 견준다
 */
const toastKeys = new WeakMap<Element, string>();
/**
 * 한 번에 보이는 단추 없는 알림 수(280차). 알림 영역은 최대 높이 없이 아래로 쌓여, 두 줄 알림 셋이 세로 휴대폰 화면 위 31~40%까지 오고 다섯이면 작은 화면의
 * 보기 모드 카드를 덮는다. 낮은 화면(가로로 눕힌 휴대폰 — CSS가 명령행 기록을 두 줄로 줄이는 높이)은 셋이면 66%라 둘
 */
const TOAST_LIMIT = 3;
const TOAST_LIMIT_SHORT = 2;

/** 알림에 붙는 단추(예: 새 버전 → 새로 고침) */
export interface ToastAction {
  label: string;
  run: () => void;
}

/**
 * 방금 기록 줄을 붙인 명령행(356차 — CommandLine.print가 noteLogged로 알린다). 명령행 기록은 알림 영역(role="log")이라, 같은 틱(다음 마이크로태스크 전)에
 * 같은 소식을 알림 줄로도 띄우면(열기·받기 실패·LISP 알림·외부 참조 바뀜·참조 편집 내려받음·외부 파일·SHX 글꼴 연결) 화면 읽기 프로그램이 거듭 읽는다.
 * 그 틱의 첫 단추 없는 알림은 기록이 읽히는 상태면 화면에만 둔다(aria-hidden). 기록이 숨었으면(보기 모드 — 명령행 display:none, 좁은 화면에서 키보드가
 * 올라와 시트에서 입력 중 — visibility:hidden) 알림이 그대로 읽힌다
 */
let logged: Element | null = null;
export function noteLogged(el: Element): void {
  if (!logged) queueMicrotask(() => (logged = null));
  logged = el;
}

/** 기록이 화면 읽기 프로그램에 읽히는 상태인가: 문서에 붙어 있고 보기 모드가 아니며 숨김·display:none·visibility:hidden이 아님 */
function logShown(el: Element): boolean {
  if (!el.isConnected || el.closest('.view-mode') || getComputedStyle(el).visibility === 'hidden') return false;
  for (let e: Element | null = el; e; e = e.parentElement) if ((e instanceof HTMLElement && e.hidden) || getComputedStyle(e).display === 'none') return false;
  return true;
}

/** 같은 틱에 명령행 기록에 줄을 붙였고 그 기록이 읽히는가(399차 — 시작 화면 열기 실패 안내 상자가 기록과 같은 소식을 다시 알리지 않게) */
export function loggedNow(): boolean {
  return logged !== null && logShown(logged);
}

/**
 * 알림 상자 칸(알림 영역 — toast가 쓴다). 없으면 빈 채로 만들어 붙인다. 앱은 시작에 한 번 부른다(399차): 알림 영역이 글과 함께 붙으면 화면 낭독기는
 * 그 글을 읽지 않는다 — 전에는 첫 알림 때 칸을 만들어 같은 일 차례에 첫 알림을 넣어, 오류(role=alert) 아닌 첫 알림이 읽히지 않았다
 */
export function toastArea(): HTMLDivElement {
  if (!toastWrap || !toastWrap.isConnected) {
    toastWrap = h('div', { class: 'toast-wrap', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastWrap);
  }
  return toastWrap;
}

/**
 * 잠깐 보이는 알림. 오류는 화면 읽기 프로그램이 바로 읽게 role="alert"로 둔다.
 * action이 있으면 단추와 닫기 단추를 붙이고 시간으로 닫지 않는다(355차 — WCAG 2.2.1: 누를 단추가 든 알림은 누를 때까지). 단추 없는 알림은 ms 뒤 닫히되
 * 포인터를 올리거나 초점이 든 동안 시간을 멈추고 떠나면 ms를 처음부터 다시 준다(closeAfter). ms가 0이면 닫을 때까지 남는다.
 * 단추 없는 알림은 같은 종류·같은 글의 단추 없는 알림이 떠 있으면 그것을 지우고 새로 붙인다(271차 — 쌓이지 않고 하나만, 시간은 마지막 알림부터).
 * 글이 다른 단추 없는 알림이 TOAST_LIMIT(낮은 화면은 TOAST_LIMIT_SHORT)를 넘으면 가장 오래된 것부터 지운다(280차).
 * text가 글을 만드는 함수면(349차 — 파일 크기 「1.5 KB」처럼 화면 언어 꼴 수가 든 알림) 떠 있는 채 언어를 바꿀 때 relangToasts가 그 함수로 새 꼴 글을 다시 쓴다
 */
export function toast(source: string | (() => string), kind: 'info' | 'warn' | 'error' = 'info', ms = 4200, action?: ToastAction): HTMLDivElement {
  const text = typeof source === 'function' ? source() : source;
  // 붙어 있는 알림 상자 칸(이 함수 안에서는 이 이름이 모듈 칸을 가린다 — 늘 붙은 칸)
  const toastWrap = toastArea();
  if (!dodging) {
    dodging = true;
    document.addEventListener('focusin', (ev) => dodgeToasts(ev.target instanceof Element ? ev.target : null));
  }
  // 알림이 모두 사라진 뒤 새 알림은 다시 제자리(위쪽)에서(352차 — 비킨 자리는 그때의 초점 칸 몫)
  if (!toastWrap.firstElementChild) toastWrap.classList.remove('low');
  // 같은 틱에 같은 소식을 명령행 기록(알림 영역)에 넣었으면 화면에만(356차 — noteLogged). 단추 든 알림은 늘 읽히고 그 틱의 둘째 알림부터는 그대로
  const quiet = !action && logged !== null && logShown(logged);
  if (!action) logged = null;
  const textId = `toast-text-${++toastSeq}`;
  const t = h('div', { class: `toast ${kind === 'info' ? '' : kind}`, role: kind === 'error' && !quiet ? 'alert' : undefined, 'aria-hidden': quiet ? 'true' : undefined }, showText(h('span', { class: 'toast-text', id: textId }), text));
  if (action) {
    t.classList.add('has-action');
    // 단추 든 알림은 쌓인다 — 둘이면(새 버전·조각 받기 실패) 「새로 고침」·「알림 닫기」가 둘씩 같은 이름이었다(424차 — WCAG 2.4.6·4.1.2): 두 단추 모두 제 알림 글을 설명으로
    const run = h('button', { type: 'button', class: 'toast-action', 'aria-describedby': textId }, action.label);
    run.addEventListener('click', () => {
      dropToast(t);
      action.run();
    });
    const close = h('button', { type: 'button', class: 'toast-close', 'aria-label': '알림 닫기', 'aria-describedby': textId, title: '알림 닫기', html: icon('close2') });
    close.addEventListener('click', () => dropToast(t));
    t.append(run, close);
  } else {
    // 같은 오류를 거듭 내면(보기 모드에서 비틀린 뷰포트를 거듭 두 번 누르기 등) 알림이 하나씩 쌓여 도면을 가렸다(271차). 옛 것의 시간만 늘리지 않고
    // 지운 뒤 새로 붙이는 까닭: 알림 영역(aria-live)·오류 알림(role="alert")은 새로 들어온 마디를 화면 읽기 프로그램이 다시 읽는다.
    // 옛 알림의 시간 재기는 그 요소만 지운다(이미 빠져 새 알림에 닿지 않음). 단추 있는 알림은 사용자가 처리할 때까지 쌓아 둔다
    const key = `${kind}\n${text}`;
    for (const old of Array.from(toastWrap.children)) if (toastKeys.get(old) === key) old.remove();
    toastKeys.set(t, key);
  }
  toastWrap.append(t);
  const limit = window.innerHeight < SHORT_HEIGHT ? TOAST_LIMIT_SHORT : TOAST_LIMIT;
  if (!action) {
    // 글이 다른 알림(참조 파일 고르기·여러 파일 열기에서 파일마다 다른 오류 등)은 위에서 묶이지 않아 수 한도 없이 쌓였다(280차). 새 알림은 맨 뒤라 남아
    // 화면 읽기 프로그램이 읽고, 오래된 것부터 빠진다. 오류 알림은 명령행 기록에도 남는다(보기 모드 명령 밖 오류 줄·열기 실패·받기 실패(281차) — 부르는 쪽이 적음).
    // 단추 있는 알림은 여기서 세지 않는다(아래 따로). 같은 글은 위에서 옛 것이 빠져 수가 그대로다
    const plain = Array.from(toastWrap.children).filter((c) => toastKeys.has(c));
    for (const old of plain.slice(0, Math.max(0, plain.length - limit))) old.remove();
  } else {
    // 단추 든 알림도 같은 수 한도를 저희끼리(706차 — STEP pushToast 꼴): 전에는 세지 않아, 24시간 남는 「되돌리기」 알림(705차)이 ✕·「되돌리기」를
    // 누를 때까지 쌓이며 저마다 지운 사본을 쥐었다. 넘으면 새 알림과 초점이 든 알림(시간 닫힘이 초점 동안 멈추는 것과 같은 뜻 — 초점이 문서로 빠지지 않음)은
    // 두고, 가장 오래된 안내(경고·오류 아님 — 되돌리기)부터, 없으면 가장 오래된 것부터 뺀다. 빠지는 알림은 dropToast로 시계까지 거둬 사본을 놓는다
    const acts = () => Array.from(toastWrap.children).filter((c) => c.classList.contains('has-action'));
    while (acts().length > limit) {
      const free = acts().filter((c) => c !== t && !c.contains(document.activeElement));
      const out = free.find((c) => !c.classList.contains('warn') && !c.classList.contains('error')) ?? free[0];
      if (!out) break;
      dropToast(out);
    }
  }
  if (typeof source === 'function') toastSources.set(t, { kind, make: source });
  if (ms > 0 && !action) closeAfter(t, ms);
  // 초점이 있는 칸 위로 새 알림이 떴으면(리본 「저장」을 키보드로 누른 뒤 「저장했습니다」 등) 곧바로 비킨다
  dodgeToasts(document.activeElement);
  return t;
}

/**
 * 「되돌리기」 알림이 저절로 닫히기까지(705차 — 앱 공통 리드 결정, STEP 503 꼴). 지운 최근 문서를 되살리는 길은 이 알림 하나라(ui/shell.ts offerUndo)
 * WCAG 2.2.1(Timing Adjustable, A)의 「20 Hour Exception」대로 20시간 넘게 — 24시간, setTimeout 한도(2^31 − 1 ms) 안. 전에는 10초 뒤 닫혀
 * 그 뒤로는 되살릴 길이 없었다(올림·초점·숨은 탭 동안 멈춤은 끄기·고치기·늘이기 어느 것도 아님)
 */
const RECENT_UNDO_MS = 24 * 60 * 60 * 1000;

/**
 * 지운 뒤 「되돌리기」 알림(425차 — 잘못 누른 한 번에 최근 문서처럼 다시 만들 수 없는 자료가 말없이 사라졌다; NC 303차 꼴). 단추 든 알림이지만 되돌릴 사본을
 * 쥐므로 ms(24시간 — 705차) 뒤 닫혀 사본을 놓는다. 그 전에는 ✕·「되돌리기」로 닫히고, 단추 든 알림이 수 한도를 넘으면 가장 오래된 것부터 빠진다(706차).
 * 어느 길이든 dropToast로 시계까지 거둬 사본을 놓는다. 포인터·초점이 든 동안과 숨은 탭에서는 멈추고 떠나면 처음부터(closeAfter, 355차)
 */
export function undoToast(text: string, undo: () => void, ms = RECENT_UNDO_MS): HTMLDivElement {
  const t = toast(text, 'info', 0, { label: '되돌리기', run: undo });
  closeAfter(t, ms);
  return t;
}

/**
 * 알림을 떼고 그 닫힘 시계를 거둔다(706차 — 단추 누름·✕·단추 든 알림 수 한도가 함께 쓰는 한 길). 전에는 떼기만 해 걸린 시계가 떼어 낸 알림을 쥐었고,
 * 「되돌리기」 알림이면 단추가 쥔 지운 사본을 시계가 울릴 때까지(24시간 — 705차) 놓지 못했다. 시계를 다시 거는 함수는 떼어 낸 알림에 시계를 걸지 않는다
 */
function dropToast(t: Element): void {
  t.remove();
  toastClocks.get(t)?.();
}

/**
 * 단추 없는 알림을 ms 뒤 닫는다(355차 — WCAG 2.2.1 시간 조절). 전에는 포인터를 올려 읽는 중에도 시간이 되면 닫혔다(경고 가운데 명령행 기록에도 남지 않는
 * 글 — 클립보드·전체 화면·자동 저장본 안내 등). 포인터가 알림 위에 있거나 초점이 알림 안에 든 동안은 시간을 멈추고, 둘 다 떠나면 남은 시간이 아니라
 * ms를 처음부터 다시 준다(다시 읽을 만큼). 탭이 숨은 동안도 멈추고 보이면 ms를 처음부터 준다(394차 — 전에는 숨은 동안 뜬 오류·경고가 사용자가 돌아오기 전에
 * 닫혔다; 앱의 숨김 듣개가 setTabHidden으로 다시 건다). 같은 글 알림이 새로 떠 옛 것이 빠지면(271차) 옛 것의 시간은 빠진 요소만 지운다.
 * 떼어 낸 알림에는 시계를 다시 걸지 않는다 — dropToast가 이 함수로 시계를 거둔다(706차)
 */
function closeAfter(t: HTMLElement, ms: number): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  let inside = false;
  const arm = () => {
    clearTimeout(timer);
    timer = over || inside || tabIsHidden() || !t.isConnected ? undefined : setTimeout(() => t.remove(), ms);
  };
  toastClocks.set(t, arm);
  t.addEventListener('pointerenter', () => {
    over = true;
    arm();
  });
  t.addEventListener('pointerleave', () => {
    over = false;
    arm();
  });
  t.addEventListener('focusin', () => {
    inside = true;
    arm();
  });
  t.addEventListener('focusout', (ev) => {
    // 알림 안의 다른 칸으로 옮긴 초점은 그대로 멈춤
    const to = (ev as FocusEvent).relatedTarget;
    inside = to instanceof Node && t.contains(to);
    arm();
  });
  arm();
}

// ---------------------------------------------------------------------------
// 탭 숨김(394차): 숨은 탭(백그라운드 탭·화면 꺼짐·앱 바꾸기)에서는 폴링이 깨어나지 않고 시간으로 닫는 알림은 시계를 멈춘다.
// 숨김 듣개는 앱에 하나(app.ts — visibilitychange)이고 setTabHidden으로 알린다
// ---------------------------------------------------------------------------

/** 탭이 숨었는가(문서가 없는 곳 — 노드 시험 — 은 보임) */
const tabIsHidden = (): boolean => !!globalThis.document?.hidden;
/** 시간으로 닫는 알림마다 시계를 다시 거는 함수(빠진 알림은 알림 줄에 없어 함께 잊힌다) */
const toastClocks = new WeakMap<Element, () => void>();
type Poll = { fn: () => void; ms: number; id: number };
/** 보이는 동안만 도는 시계들 */
const polls = new Set<Poll>();
/** 시계 하나를 다시 건다(stop이면 멈춘 채로) */
function rearm(p: Poll, stop: boolean): void {
  clearInterval(p.id);
  p.id = stop ? 0 : window.setInterval(p.fn, p.ms);
}

/**
 * fn을 ms마다 부르되 탭이 숨은 동안은 멈추고 보이면 다시 건다(394차 — 참조 편집·참조 비교·도면 비교 250 ms, 디자인센터·블록 팔레트 800 ms 폴링이
 * 숨은 탭에서도 1초마다 깨어 도면 세대·블록 이름을 셌다). 끄는 함수를 돌려준다
 */
export function visibleInterval(fn: () => void, ms: number): () => void {
  const p: Poll = { fn, ms, id: 0 };
  rearm(p, tabIsHidden());
  polls.add(p);
  return () => {
    rearm(p, true);
    polls.delete(p);
  };
}

/** 앱의 숨김 듣개가 부른다: 숨으면 폴링·알림 시계를 멈추고 누른 채 끌던 손잡이를 놓으며(485차), 보이면 폴링을 다시 걸고 떠 있는 알림에 ms를 처음부터 준다 */
export function setTabHidden(hidden: boolean): void {
  for (const p of polls) rearm(p, hidden);
  for (const t of Array.from(toastWrap?.children ?? [])) toastClocks.get(t)?.();
  if (hidden) for (const stop of [...drags.values()]) stop();
}

/** 누른 채 끄는 손잡이마다 그 끌기를 취소로 끝내는 함수(485차 — 숨으면 setTabHidden이 모두 부른다) */
const drags = new Map<EventTarget, () => void>();

/**
 * 손잡이(팔레트 크기·디자인센터·블록 팔레트 머리·글 편집기 폭)를 누른 채 끈다(485차 — SKP 379차 꼴, 394차 그리기 화면 「숨으면 놓기」의 둘째 장부):
 * 누를 때 그 손잡이에 움직임·떼기·취소 듣개를 달고(누른 포인터 것만 받음) 떼기·취소에서 모두 뗀 뒤 end(뗐는가)를 부른다. 누른 채 탭이 숨으면 떼기·취소가
 * 오지 않아 전에는 듣개가 남아, 돌아와 단추 없이 손잡이 위를 지나기만 해도 디자인센터·블록 팔레트 창이 커서를 따라다니고(두 창은 취소도 보지 않았다)
 * 글 편집기 폭이 바뀌었으며, 팔레트 손잡이는 한 번 누르면 옛 떼기도 함께 돌아 크기가 두 칸 뛰었다. 이제 숨으면 취소로 끝내고, 같은 손잡이를 다시 누르면
 * 남은 끌기를 먼저 취소로 끝낸다
 */
export function holdDrag(el: HTMLElement, down: PointerEvent, move: (e: PointerEvent) => void, end?: (up: boolean) => void): void {
  drags.get(el)?.();
  const id = down.pointerId;
  const onMove = (e: PointerEvent) => {
    if (e.pointerId === id) move(e);
  };
  const onEnd = (e: PointerEvent) => {
    if (e.pointerId === id) stop(e.type === 'pointerup');
  };
  const stop = (up: boolean) => {
    drags.delete(el);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onEnd);
    el.removeEventListener('pointercancel', onEnd);
    end?.(up);
  };
  drags.set(el, () => stop(false));
  el.setPointerCapture?.(id);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onEnd);
  el.addEventListener('pointercancel', onEnd);
}

/** 초점 사건 듣개를 한 번만 단다(알림을 처음 띄울 때) */
let dodging = false;

/**
 * 키보드 초점을 받은 칸을 떠 있는 알림 하나가 통째로 덮으면 알림 줄을 화면 아래쪽(.low)으로, 아래쪽에서 덮으면 위로 비킨다(352차 — WCAG 2.4.11
 * 초점이 가려지지 않음). 알림 줄(오른쪽 위 top 76px — 휴대폰은 폭 가득)은 리본 오른쪽 작은 단추·휴대폰 파일 탭·팔레트 머리를 통째로 덮을 수 있고,
 * 알림은 앱이 띄운 내용이라(사용자가 연 메뉴가 아님) 단추 없는 알림은 시간 말고는 닫을 길도 없다. 일부만 덮으면(최소 기준 통과)·알림 안 칸·
 * 배치가 없는 칸(크기 0)은 그대로 둔다
 */
function dodgeToasts(el: Element | null): void {
  const wrap = toastWrap;
  if (!wrap?.firstElementChild || !el || wrap.contains(el)) return;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  for (const t of Array.from(wrap.children)) {
    const b = t.getBoundingClientRect();
    if (b.left <= r.left && b.top <= r.top && b.right >= r.right && b.bottom >= r.bottom) {
      wrap.classList.toggle('low');
      return;
    }
  }
}

/** 글을 만드는 함수로 띄운 알림(349차) — 빠진 알림은 relangToasts가 지운다 */
const toastSources = new Map<HTMLElement, { kind: string; make: () => string }>();

/**
 * 화면 언어를 바꾼 뒤(349차 — Shell.relang이 languagechange에서 부른다): 함수로 띄운 알림 가운데 떠 있는 것의 글을 새 꼴로 다시 쓴다.
 * 번역층은 글 마디를 원문으로 다시 옮기지만 틀 {0}에 넣은 수(「1.5 KB」 ↔ 독일어 「1,5 KB」)는 넣은 때 꼴 그대로라서. 다시 쓴 한국어 글은 번역층이 새 언어로 옮긴다
 */
export function relangToasts(): void {
  for (const [t, { kind, make }] of toastSources) {
    if (!t.isConnected) {
      toastSources.delete(t);
      continue;
    }
    const text = make();
    showText(t.querySelector('.toast-text')!, text);
    // 같은 글 알림 묶기(271차)도 새 글로
    if (toastKeys.has(t)) toastKeys.set(t, `${kind}\n${text}`);
  }
}

/** 키보드로 초점을 옮겨 온 요소인지(:focus-visible — 마우스로 누른 단추는 아니다). 이 판별을 못 하는 환경은 false */
export function focusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

/** 키보드로 초점을 옮겨 온 단추·링크·탭 같은 컨트롤인지(그림 영역·문서 본문은 아니다). 앱의 Enter·Space·Tab 처리가 이것을 비켜 간다 */
export function keyboardControl(t: Element | null): boolean {
  if (!t || typeof t.matches !== 'function' || t === document.body || t.tagName === 'CANVAS') return false;
  return t.matches('button, a[href], summary, select, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [tabindex]') && focusVisible(t);
}

/**
 * 가로 탭 줄의 키보드 옮기기(W3C APG 탭 꼴 — 리본 탭·도면 탭·팔레트 탭(259차)과 관리·치수 스타일·참조 편집 대화 상자·디자인센터·블록 팔레트 탭(260차)·배치 탭(261차)이
 * 함께 쓴다): 지금 탭 i(탭 n개)에서 왼쪽·오른쪽 화살표(끝에서 돌아감)·
 * Home·End로 옮겨 갈 탭 차례, 아니면 -1. Alt·Ctrl·Meta·Shift와 함께 누른 키도 -1 — 탭이 가로채지 않아 Alt+←·→(브라우저 뒤로·앞으로)·Ctrl+Home 같은
 * 브라우저·앱 단축키가 그대로 닿는다(APG 탭 꼴은 수정 키 없는 화살표만). 고르기(자동·수동)는 부르는 쪽이 정한다
 */
export function tabKeyTarget(ev: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>, i: number, n: number): number {
  if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return -1;
  const k = ev.key;
  return k === 'ArrowRight' ? (i + 1) % n : k === 'ArrowLeft' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
}

/** 키보드로 옮겨 다닐 수 있는(보이는) 요소들 */
export function focusables(root: ParentNode): HTMLElement[] {
  const sel = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
  return [...root.querySelectorAll<HTMLElement>(sel)].filter(shown);
}

/**
 * 보이는지: [hidden]·[inert] 안이거나 display none·visibility hidden이면 숨음(focusables·메뉴를 닫을 때 연 단추 — 264차).
 * 계산된 꼴을 읽지 못하는 환경(window만 가짜인 시험)은 속성만 본다(overlay-place.ts 꼴)
 */
function shown(el: HTMLElement): boolean {
  if (el.closest('[hidden], [inert]')) return false;
  if (typeof getComputedStyle !== 'function') return true;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden';
}

/** 초점을 받을 수 있는지: 문서에 붙어 있고, 막히지 않았고(:disabled), 보인다(289차) */
function canFocus(el: HTMLElement): boolean {
  return el.isConnected && !el.matches(':disabled') && shown(el);
}

/**
 * 누른 단추가 그 누름 때문에 막히거나(disabled) 숨거나(hidden) 문서에서 빠진 뒤의 초점(289차 — WCAG 2.4.3 초점 순서): 초점이 있던 요소가 막히거나 숨으면
 * 브라우저의 focus fixup이 초점을 문서(body)로 옮기고, 떼어 낸 요소도 초점을 잃어 초점 표시가 사라지고 Enter·Space가 듣지 않으며 키보드 사용자가 제자리를 잃는다.
 * held는 누르기 처리를 시작할 때 초점이 있던 요소(document.activeElement). held가 from 가운데 하나이고 이제 초점을 받을 수 없으며, 초점이 문서로 빠졌거나
 * held에 남았을 때만 to에서 처음으로 초점을 받는 것에 준다(막혔거나 숨은 것은 건너뛴다, 화면은 옮기지 않음). 초점이 다른 곳(새로 연 상자 등)에 있거나
 * held가 아직 초점을 받을 수 있으면 그대로 — 마우스로 눌러 단추가 초점을 받지 않는 브라우저(Safari·iOS)는 held가 그 단추가 아니라 그대로다. 준 곳이 있으면 true
 */
export function refocusStuck(held: Element | null, from: readonly (Element | null | undefined)[], to: readonly (HTMLElement | null | undefined)[]): boolean {
  if (!held || !from.includes(held) || canFocus(held as HTMLElement)) return false;
  const now = document.activeElement;
  if (now && now !== document.body && now !== held && now.isConnected) return false;
  for (const el of to) {
    if (!el || !canFocus(el)) continue;
    el.focus({ preventScroll: true });
    if (document.activeElement === el) return true;
  }
  return false;
}

/** 지금 일 차례의 키가 Esc인가(398차 — 처음 뒤로 감시자를 만들 때 창 앞 단계 듣개 하나가 세우고 다음 일 차례에 내린다) */
let escNow = false;
let escWatched = false;
interface BackWatcher {
  onclose: (() => void) | null;
  destroy(): void;
}

/**
 * 뒤로 단추·뒤로 몸짓으로 칸 닫기(398차 — 휴대폰 뒤로 가기 견딤): 안드로이드 크롬은 뒤로 단추를 CloseWatcher의 닫기 요청으로 준다 — 받지 않으면
 * 앞 쪽으로 가 앱을 떠났다(고친 도면이면 387차 떠나기 경고가 묻지만 사용자가 원한 것은 칸 닫기). Esc로 닫는 칸이 열 때 Esc와 같은 닫기를 넘기고,
 * 칸을 다른 길로 닫을 때 돌려받은 함수를 부른다(destroy). 겹친 칸은 나중에 연 것부터 닫힌다(브라우저 차례). CloseWatcher가 없으면(사파리 등)
 * 아무것도 하지 않는다 — history(pushState) 꼴은 쓰지 않는다. 데스크톱 크롬은 Esc도 닫기 요청으로 준다: 칸의 Esc 처리가 막은(preventDefault) Esc는
 * 오지 않고, 막지 않은 Esc(디자인센터의 Esc 등)는 같은 일 차례에 온다 — 그때는 닫지 않고 새로 걸어 Esc 동작을 칸마다의 처리 그대로 둔다
 */
export function closeOnBack(close: () => void): () => void {
  const CW = (globalThis as { CloseWatcher?: new () => BackWatcher }).CloseWatcher;
  if (typeof CW !== 'function') return () => undefined;
  if (!escWatched) {
    escWatched = true;
    window.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key !== 'Escape' || escNow) return;
        escNow = true;
        setTimeout(() => (escNow = false));
      },
      true,
    );
  }
  let w: BackWatcher | null = null;
  const arm = (): void => {
    try {
      w = new CW();
      w.onclose = () => (escNow ? arm() : close());
    } catch {
      w = null;
    }
  };
  arm();
  return () => {
    const x = w;
    w = null;
    x?.destroy();
  };
}

export interface MenuItem {
  label?: string;
  icon?: string;
  kbd?: string;
  disabled?: boolean;
  separator?: boolean;
  heading?: string;
  run?: () => void;
  /** 마우스가 올라갈 때(선택 순환의 강조 등) */
  hover?: () => void;
}

let openMenu: HTMLDivElement | null = null;
/** 연 단추(showMenu opt.opener), 없으면 메뉴를 열기 전에 초점이 있던 곳(Esc·Tab·항목 고르기로 닫으면 돌려준다) */
let menuOpener: HTMLElement | null = null;
/** 연 단추가 숨었을 때 대신 돌려줄 곳: 메뉴를 열기 전에 초점이 있던 곳(264차 — 좁은 화면에서 상태 막대 「⋯」 메뉴로 연 「▾」·주석 축척 메뉴는 그 「⋯」) */
let menuFallback: HTMLElement | null = null;
/** 지금 메뉴가 닫힐 때 부를 것(항목을 고르든 Esc·바깥 누르기·다른 메뉴로 닫히든) */
let menuClosed: (() => void) | null = null;
/** 메뉴 이름을 잇는 id(연 단추·머리글에 id가 없을 때) */
let menuNameSeq = 0;
/** 초점 없이 뜬 메뉴(커서를 올려 연 다기능 그립 메뉴)의 Esc 듣개를 떼는 것(351차 — 메뉴가 어떻게 닫히든 함께 뗀다) */
let menuEscOff: (() => void) | null = null;
/**
 * 메뉴 바깥 누르기 듣개를 떼는 것(364차 — Esc 듣개처럼 메뉴가 어떻게 닫히든 함께 뗀다). 전에는 바깥을 눌러 닫을 때만 그 듣개가 스스로 떼어,
 * 항목 고르기·Esc·Tab·다른 메뉴 열기로 닫은 메뉴마다 창에 하나씩 남았다(다음 누르기에는 열린 메뉴가 없어 스스로도 떼지 못해 앱이 사는 동안 쌓임)
 */
let menuOutsideOff: (() => void) | null = null;
/** 뒤로 단추 감시자를 거두는 것(398차 — closeOnBack, 메뉴가 어떻게 닫히든 함께) */
let menuBackOff: (() => void) | null = null;

export function closeMenu(restoreFocus = false): void {
  const had = !!openMenu;
  openMenu?.remove();
  openMenu = null;
  menuEscOff?.();
  menuEscOff = null;
  menuOutsideOff?.();
  menuOutsideOff = null;
  menuBackOff?.();
  menuBackOff = null;
  if (had && restoreFocus && menuOpener?.isConnected) {
    // 연 단추가 붙어 있지만 보이지 않으면(좁은 화면에서 「⋯」 메뉴로 옮겨 숨은 단추 — 그 단추에는 초점을 줄 수 없어 본문으로 빠졌다) 열기 전 초점(그 「⋯」)으로.
    // 그것도 없거나 숨었으면 지금처럼 연 단추
    const back = !shown(menuOpener) && menuFallback?.isConnected && shown(menuFallback) ? menuFallback : menuOpener;
    back.focus({ preventScroll: true });
  }
  menuOpener = null;
  menuFallback = null;
  const done = menuClosed;
  menuClosed = null;
  done?.();
}

/**
 * 열린 메뉴의 연 단추가 from 안이면 닫을 때(Esc·Tab·항목 고르기) 초점을 돌려줄 곳을 to로 바꾼다(283차 — 접힌 리본 패널 팝업 안 펼침 단추(▾)로 연 메뉴:
 * 팝업이 닫히며 그 단추가 문서에서 빠져, 메뉴를 닫으면 초점이 본문으로 갔다. 위 「숨은 연 단추면 열기 전 초점」(264차)은 붙어 있는 단추만 다룬다 —
 * 열기 전 초점도 같은 팝업 안이라 함께 빠지므로 비운다)
 */
export function moveMenuOpener(from: Node, to: HTMLElement): void {
  if (!openMenu || !menuOpener || !from.contains(menuOpener)) return;
  menuOpener = to;
  if (menuFallback && from.contains(menuFallback)) menuFallback = null;
}

/**
 * 메뉴 항목의 이름: 단추 바로 아래 글 마디(번역층이 그 자리에서 바꾼 화면 글 — 아이콘·단축키 kbd는 뺌). 맨 앞의 켜짐 표시 「✓」는 상태라 뗀다.
 * 글 마디는 3으로 가린다(Node 전역이 없는 시험 환경)
 */
function itemName(b: HTMLElement): string {
  let s = '';
  for (const n of Array.from(b.childNodes)) if (n.nodeType === 3) s += n.nodeValue ?? '';
  return s.trim().replace(/^✓\s*/u, '');
}

/**
 * 첫 글자 찾기(265차 — W3C APG 메뉴 꼴): 인쇄 가능한 한 글자 key로 이름이 시작하는 다음 항목의 차례(지금 i 다음부터 돌아 i까지 — 하나뿐이면 i), 없으면 -1.
 * 대소문자는 가리지 않는다(APG 예제와 같음 — 영어 항목은 대문자로 시작하고 글자 키는 소문자를 낸다). 한글은 음절 그대로 견준다(초성 찾기 없음).
 * 빈칸(Space는 고르기)·이름 키(Process 등 입력기 키)는 -1
 */
function typeAhead(list: HTMLElement[], i: number, key: string): number {
  if ([...key].length !== 1 || !/\S/u.test(key)) return -1;
  const want = key.toLowerCase();
  const n = list.length;
  for (let j = 1; j <= n; j++) {
    const at = (i + j + n) % n;
    const first = [...itemName(list[at]!)][0];
    if (first !== undefined && first.toLowerCase() === want) return at;
  }
  return -1;
}

/** 메뉴를 (x, y)에 두되 보이는 영역(소프트 키보드가 올라오면 그만큼 줄어든다) 안으로 자른다. 데스크톱에서는 창 크기와 같다 */
function placeMenu(m: HTMLElement, x: number, y: number): void {
  const r = m.getBoundingClientRect();
  const vv = window.visualViewport;
  const ox = vv?.offsetLeft ?? 0;
  const oy = vv?.offsetTop ?? 0;
  const pos = clampBox(x - ox, y - oy, r.width, r.height, vv?.width ?? window.innerWidth, vv?.height ?? window.innerHeight);
  m.style.left = `${pos.left + ox}px`;
  m.style.top = `${pos.top + oy}px`;
}

/**
 * 인쇄 중인가(388차): 인쇄 미리보기가 쪽을 짜는 동안 창 폭을 쪽 폭으로 바꿔 보내는 resize에 화면 자리(끌어 둔 떠 있는 팔레트·열린 메뉴)를
 * 쪽 폭으로 잘라 두면 인쇄 뒤에도 그대로 남는다(창 안으로 들이기는 되돌리지 않는다). 인쇄 매체 동안의 resize는 건너뛴다
 */
export const printing = (): boolean => typeof matchMedia === 'function' && matchMedia('print').matches;

/**
 * 홈 화면에 더하거나 설치한 앱 창인가(421차 — display-mode: standalone, iOS 홈 화면은 navigator.standalone): 주소 막대·뒤로·새로 고침 단추·탭이 없다
 */
export function inAppWindow(): boolean {
  try {
    return (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

/**
 * 앱 창 밖으로 가는 링크(포트폴리오·OpenCAD 도구 목록·안내 — target이 없는 것)를 설치 앱 창에서는 새 창으로 연다(421차): 같은 창에서 넘어가면
 * 연 도면을 말없이 버리고(고친 도면은 떠나기 경고만 — 387차) iOS 홈 화면 앱은 뒤로 단추가 없어 돌아올 길이 없었다. 보통 탭은 그대로(같은 탭에서 넘어감)
 */
export function linksOutOfAppWindow(root: ParentNode): void {
  if (!inAppWindow()) return;
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href]:not([target])')) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
}

let menuFitWatched = false;
/**
 * 열린 메뉴를 크기가 바뀐 보이는 영역 안으로 다시 둔다(375차 — 화면 크기 바뀜 견딤: 전에는 연 때의 자리에 남아, 넓은 창 오른쪽 아래에 연 메뉴가
 * 휴대폰을 세로로 돌리거나 창을 줄이거나 소프트 키보드가 올라오면 창 밖·자판 밑에 남았다). 지금 자리(부르는 쪽이 옮긴 자리 — 상태 막대 「⋯」 메뉴는
 * 단추 위)에서 넘친 만큼만 들인다. 듣개는 처음 메뉴를 열 때 창 resize·visualViewport resize·scroll에 하나씩(앱 한 번 — 메뉴마다 달지 않아
 * 쌓이지 않고, 열린 메뉴가 없으면 아무것도 하지 않는다). 인쇄 중(388차)에는 옮기지 않는다
 */
function watchMenuFit(): void {
  if (menuFitWatched) return;
  menuFitWatched = true;
  const refit = () => {
    if (openMenu && !printing()) placeMenu(openMenu, parseFloat(openMenu.style.left) || 0, parseFloat(openMenu.style.top) || 0);
  };
  window.addEventListener('resize', refit);
  window.visualViewport?.addEventListener('resize', refit);
  window.visualViewport?.addEventListener('scroll', refit);
}

/** 마지막 새 누름(click detail 0·1)을 받은 단추(405차 — clickKind) */
let pressed: EventTarget | null = null;

/**
 * 단추 click의 누름 꼴(405차 — 버튼 연타 견딤). 마우스 두 번 누르기·손가락 연타는 click을 detail 1·2·3…으로 거듭 보낸다(둘째 뒤 dblclick).
 * 'first' 새 누름(detail 0 — 키보드 Enter·Space·코드, 1), 'same' 둘째 이후이고 첫 누름도 이 단추, 'stray' 둘째 이후인데 첫 누름은 다른 곳 —
 * 첫 누름이 닫은 메뉴·대화 상자 뒤에 있던 단추, 닫은 탭·지운 줄 뒤로 당겨진 단추, 첫 누름이 연 대화 상자의 막·단추(사용자가 겨눈 곳이 아니다).
 * 한 번만 할 일(파일 고르기·저장·새 도면·명령 시작·대화 상자 확인·닫기·지우기)은 'first'만 하고, 누를 때마다 한 걸음인 일(되돌리기·확대·켜고 끄기)은 'stray'만 거른다
 */
export function clickKind(ev: Event, el: EventTarget | null = ev.currentTarget): 'first' | 'same' | 'stray' {
  if (!((ev as MouseEvent).detail > 1)) {
    pressed = el;
    return 'first';
  }
  return pressed === el ? 'same' : 'stray';
}

/**
 * 바로가기 메뉴. 키보드: 위·아래 화살표·Home·End로 옮기고 Enter·Space로 고르며, Esc는 닫고 연 곳으로 초점을 돌린다(Tab도 닫는다).
 * 글자 한 자를 치면 그 글자로 이름이 시작하는 다음 켜진 항목으로 옮긴다(265차 — 같은 글자를 다시 치면 그다음, 끝에서 처음으로, 없으면 그대로.
 * 고르지는 않는다. Ctrl·Alt·⌘와 함께 친 글자는 브라우저·앱 단축키로 넘긴다).
 * 열면 첫 켜진 항목에 초점을 둔다 — 키보드로 연 메뉴도, 손가락·마우스로 누르거나 오른쪽 클릭해 연 메뉴도(262차 — W3C APG 메뉴 단추 꼴, WCAG 2.4.3.
 * 전에는 키보드로 연 메뉴만 옮겨, 화면 읽기 프로그램의 두 번 톡(click)으로 연 메뉴는 초점이 밖에 남았다). 보이는 초점 표시는 :focus-visible 규칙대로
 * (styles.css — 손가락·마우스로 연 메뉴에는 그리지 않는다). opt.hover(커서를 올리면 뜨는 메뉴 — 다기능 그립)는 지금처럼 키보드로 옮긴 초점이 있을 때만.
 * 켜진 항목이 없는 메뉴는 메뉴 자체에 초점을 둔다(263차 — Esc·Tab으로 닫을 수 있게).
 * opt.opener는 연 단추: 누르기로 초점을 받지 않는 브라우저(Safari·iOS)에서도 닫을 때 그 단추로 돌려준다(없으면 열 때의 초점). 그 단추가 숨었으면
 * 열 때의 초점으로(264차 — 상태 막대 「⋯」 메뉴로 옮긴 「▾」·주석 축척). 메뉴 이름도 그 단추로 잇는다(264차 — aria-labelledby, W3C APG 메뉴 단추 꼴).
 * 연 단추가 없는 메뉴는 맨 앞 머리글이 그 메뉴의 하나뿐인 머리글이면 그것이 이름이다(여럿이면 묶음 이름이라 이름 없음).
 * 메뉴 단추(aria-haspopup="menu")는 onClose로 aria-expanded를 false로 되돌리고 연 뒤에 true로 둔다(253·254·263차 — 부르는 쪽).
 * onClose는 메뉴가 닫힐 때 한 번(항목의 run보다 먼저)
 */
export function showMenu(x: number, y: number, items: MenuItem[], opt: { onClose?: () => void; opener?: HTMLElement; hover?: boolean } = {}): void {
  closeMenu();
  const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const opener = opt.opener ?? active;
  const m = h('div', { class: 'menu', role: 'menu' });
  const heads: HTMLElement[] = [];
  for (const it of items) {
    if (it.separator) {
      m.append(h('hr', { role: 'separator' }));
      continue;
    }
    if (it.heading) {
      const head = h('div', { class: 'label', role: 'presentation' }, it.heading);
      heads.push(head);
      m.append(head);
      continue;
    }
    const b = h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        tabindex: -1,
        disabled: !!it.disabled,
        // 둘째 누름은 하지 않는다(405차 — 앞 메뉴를 닫고 같은 자리에 뜬 메뉴의 항목이면 'stray')
        onclick: (ev: Event) => {
          if (clickKind(ev) !== 'first') return;
          closeMenu(true);
          it.run?.();
        },
        onmouseenter: () => it.hover?.(),
      },
      it.icon ? iconSpan(it.icon) : h('span', { class: 'ic' }),
      it.label ?? '',
      it.kbd ? h('kbd', {}, it.kbd) : null,
    );
    m.append(b);
  }
  // 메뉴 이름(264차 — WCAG 4.1.2): 연 단추(id가 없으면 새로), 없으면 하나뿐인 맨 앞 머리글. 열 때의 초점(오른쪽 클릭 길)은 이름에 쓰지 않는다.
  // 숨은 연 단추도 aria-labelledby가 직접 가리키면 이름 셈에 든다(접근 이름 계산 규칙)
  const named = opt.opener ?? (heads.length === 1 && m.firstElementChild === heads[0] ? heads[0] : null);
  if (named) {
    if (!named.id) named.id = `menu-name-${++menuNameSeq}`;
    m.setAttribute('aria-labelledby', named.id);
  }
  const enabled = () => [...m.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])')];
  m.addEventListener('keydown', (ev) => {
    const k = ev as KeyboardEvent;
    const list = enabled();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (k.key === 'ArrowDown') next = (i + 1) % list.length;
    else if (k.key === 'ArrowUp') next = (i - 1 + list.length) % list.length;
    else if (k.key === 'Home') next = 0;
    else if (k.key === 'End') next = list.length - 1;
    else if (k.key === 'Escape') {
      k.preventDefault();
      k.stopPropagation();
      closeMenu(true);
      return;
    } else if (k.key === 'Tab') {
      closeMenu(true);
      return;
    } else if (!k.ctrlKey && !k.altKey && !k.metaKey && !k.isComposing) next = typeAhead(list, i, k.key);
    if (next >= 0 && list.length) {
      k.preventDefault();
      k.stopPropagation();
      list[next]!.focus();
    }
  });
  document.body.append(m);
  placeMenu(m, x, y);
  watchMenuFit();
  openMenu = m;
  menuOpener = opener;
  menuFallback = opt.opener && active !== opt.opener ? active : null;
  menuClosed = opt.onClose ?? null;
  const moved = !opt.hover || !!(active && focusVisible(active));
  // 뒤로 단추(398차)는 그 메뉴의 Esc와 같게 닫는다 — 초점을 옮긴 메뉴는 연 곳으로 돌려주고, 초점을 두고 뜬 메뉴는 그대로
  menuBackOff = closeOnBack(() => closeMenu(moved));
  // 메뉴 안 첫 켜진 항목으로. 커서를 올려 연 메뉴는 키보드로 옮긴 초점이 있던 곳에서만 — 누르지 않고 뜨는 메뉴가 치던 자리의 초점을 빼앗지 않게.
  // 켜진 항목이 없으면 메뉴 자체(tabindex -1)에(263차 — 위 키 처리는 메뉴 안의 초점만 받아, 초점이 밖에 남으면 Esc로 닫을 수 없었다. 화살표는 옮길 곳이 없어 그대로).
  // 초점 표시는 대화 상자(tabindex -1 상자)처럼 브라우저 기본 — 앱의 :focus-visible 규칙은 tabindex -1을 빼고, 키보드로 연 메뉴에만 그려진다
  if (moved) {
    const first = enabled()[0];
    if (first) first.focus();
    else {
      m.tabIndex = -1;
      m.focus();
    }
  } else {
    // 초점을 옮기지 않은 메뉴(351차 — WCAG 1.4.13 닫을 수 있음): 위 키 처리는 메뉴 안의 초점만 받아, 초점이 본문·마우스로 누른 단추에 남으면
    // Esc가 앱으로 가 선택만 풀리고(그립은 사라짐) 메뉴는 옛 그립 항목으로 남았다. 창 capture 단계에서 Esc를 먼저 받아 메뉴만 닫는다(초점은 그대로).
    // 차례는 떠 있는 메뉴가 먼저 — 초점을 옮긴 메뉴·대화 상자의 Esc처럼 뒤의 명령 취소·선택 해제로 넘기지 않는다(다음 Esc가 선택을 푼다).
    // 입력기 조합 중의 Esc는 조합 취소라 넘긴다. 메뉴가 어떻게 닫히든 closeMenu가 이 듣개를 뗀다
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.isComposing || openMenu !== m) return;
      ev.preventDefault();
      ev.stopPropagation();
      closeMenu();
    };
    window.addEventListener('keydown', esc, true);
    menuEscOff = () => window.removeEventListener('keydown', esc, true);
  }
  // 바깥 누르기는 다음 틱부터(연 누름이 곧바로 닫지 않게). 그사이 닫혔거나 다른 메뉴로 바뀌었으면 달지 않는다. 떼기는 closeMenu가(364차)
  setTimeout(() => {
    if (openMenu !== m) return;
    const off = (ev: Event) => {
      if (openMenu && !openMenu.contains(ev.target as Node)) closeMenu();
    };
    window.addEventListener('pointerdown', off, true);
    menuOutsideOff = () => window.removeEventListener('pointerdown', off, true);
  });
}

let dialogSeq = 0;

/**
 * 대화 상자 칸의 키가 도면 단축키로 새지 않게 한다. Esc만은 상자로 보내 상자가 닫는다(747차 — WAI-ARIA APG 대화 상자 꼴 「Escape: Closes the dialog.」에는
 * 칸에 초점이 있을 때의 예외가 없다. 전에는 도면층 도구 상자만 이 길이고 플롯·도면 단위·글 상자 등은 Esc까지 막아, 첫 칸에 초점을 두고 여는 상자가
 * 열자마자 누른 Esc에 그대로였다)
 */
export function guardKeys(el: HTMLElement): void {
  el.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key !== 'Escape') ev.stopPropagation();
  });
}

/** 글을 치는 칸이면 그 글(아니면 빈 글) */
const typedText = (t: EventTarget | null): string =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !/^(?:checkbox|radio|range|color|file|button)$/.test(t.type)) ? t.value : '';

/**
 * 대화상자(모달). 키보드: 열면 주 단추(없으면 상자)에 초점, Tab·Shift+Tab은 상자 안에서만 돈다, Esc는 닫는다(칸에 든 뒤 글을 쳤으면 첫 Esc는 칸에서만 나온다 — 747차).
 * 어떻게 닫히든(단추·Esc·바깥 누르기·back.remove()) 열기 전에 초점이 있던 곳으로 초점을 돌린다
 */
export function dialog(title: string, body: Node | string, buttons: { label: string; primary?: boolean; run?: () => void | boolean }[] = [{ label: '닫기', primary: true }]): HTMLDivElement {
  const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const back = h('div', { class: 'dialog-back' });
  const close = () => back.remove();
  const titleId = `dialog-title-${++dialogSeq}`;
  const box = h(
    'div',
    // 이름은 aria-label(제목과 같은 글 — 다른 코드·시험이 이것으로 상자를 찾는다), 제목은 h2로 둬 화면 읽기 프로그램의 제목 이동에도 잡힌다
    { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 },
    // 머리·바닥 줄은 role=none(446차 — WCAG 1.3.1): role=dialog는 header·footer를 가두지 않아(HTML-AAM) 상자 제목 줄이 쪽 banner, 단추 줄이 쪽 contentinfo로 나갔다
    h('header', { role: 'none' }, h('h2', { class: 'dialog-title', id: titleId }, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '닫기', title: '닫기', onclick: (ev: Event) => clickKind(ev) === 'first' && close(), html: icon('close2') })),
    h('div', { class: 'body' }, typeof body === 'string' ? h('div', { html: body }) : body),
    h(
      'footer',
      { role: 'none' },
      ...buttons.map((b) =>
        h(
          'button',
          {
            type: 'button',
            class: `btn ${b.primary ? 'primary' : ''}`,
            // 한 번만(405차 — 남는 상자의 적용 두 번, 확인이 같은 자리에 연 다음 상자의 단추를 둘째 누름이 누르지 않게)
            onclick: (ev: Event) => {
              if (clickKind(ev) !== 'first') return;
              const keep = b.run?.();
              if (keep !== true) close();
            },
          },
          b.label,
        ),
      ),
    ),
  );
  back.append(box);
  // 상자 안 단추에 처음 닿은 둘째 누름(clickKind 'stray' — 첫 누름이 지운 줄 자리로 올라온 다음 줄 단추, 첫 누름이 연 이 상자의 단추)은 그 단추에 보내지 않는다
  // (405차 — 목록 줄 「삭제」를 두 번 누르면 다음 줄까지 지웠다). 같은 단추의 둘째·키보드(detail 0)·dblclick(두 번 눌러 고르기)은 그대로
  box.addEventListener(
    'click',
    (ev) => {
      const b = (ev.target as Element | null)?.closest?.('button');
      if (b && clickKind(ev, b) === 'stray') {
        ev.stopPropagation();
        ev.preventDefault();
      }
    },
    true,
  );
  // 막(바깥) 누르기로 닫기는 click에서(357차 — WCAG 2.5.2 포인터 취소): 전에는 누르는 순간 닫아 넣던 값·답을 버렸고(form·ask는 null),
  // 손가락 톡은 막이 빠진 뒤 오는 click이 밑 칸(리본 단추 등)을 눌렀다. 막에서 누르고 막에서 뗀 click만 닫는다 — 상자 안에서 누른 채(글 고르기)
  // 막으로 끌어 뗀 click(공통 조상 = 막)은 닫지 않는다
  let downOnBack = false;
  back.addEventListener('pointerdown', (ev) => {
    downOnBack = ev.target === back;
  });
  // 상자를 연 단추를 두 번 누른 둘째 누름(그 자리를 덮은 막에 닿는다 — 'stray')은 닫지 않는다(405차 — 전에는 연 상자가 곧바로 닫혔다)
  back.addEventListener('click', (ev) => {
    if (downOnBack && ev.target === back && clickKind(ev, back) !== 'stray') close();
    downOnBack = false;
  });
  // 칸에 든 뒤 친 글은 Esc 한 번에 버리지 않는다(747차): 첫 Esc는 글을 둔 채 상자로 초점을 옮기고, 다음 Esc가 닫는다. 입력기 조합 중의 Esc는 앱이 먼저 거른다(app.ts composing)
  let field: EventTarget | null = null;
  let before = '';
  back.addEventListener('focusin', (ev) => {
    field = ev.target;
    before = typedText(field);
  });
  back.addEventListener('keydown', (ev) => {
    const k = ev as KeyboardEvent;
    if (k.key === 'Escape') {
      // 명령 중에 연 도움말 같은 상자를 Esc로 닫아도 진행 중인 명령은 그대로 둔다
      k.preventDefault();
      k.stopPropagation();
      if (k.target === field && typedText(field) !== before) box.focus({ preventScroll: true });
      else close();
      return;
    }
    if (k.key !== 'Tab') return;
    const list = focusables(box);
    if (!list.length) {
      k.preventDefault();
      box.focus();
      return;
    }
    const first = list[0]!;
    const last = list[list.length - 1]!;
    const cur = document.activeElement;
    if (k.shiftKey && (cur === first || cur === box || !box.contains(cur))) {
      k.preventDefault();
      last.focus();
    } else if (!k.shiftKey && (cur === last || !box.contains(cur))) {
      k.preventDefault();
      first.focus();
    }
  });
  document.body.append(back);
  // 뒤로 단추(398차)는 Esc와 같게 닫는다(ask·form은 null로 풀림) — 상자가 어떻게 닫히든 아래 관찰자가 거둔다
  const offBack = closeOnBack(close);
  const obs = new MutationObserver(() => {
    if (back.isConnected) return;
    obs.disconnect();
    offBack();
    const now = document.activeElement;
    if (opener?.isConnected && (!now || now === document.body || !now.isConnected)) opener.focus({ preventScroll: true });
  });
  obs.observe(document.body, { childList: true });
  ((box.querySelector('footer .btn.primary') as HTMLButtonElement | null) ?? box).focus();
  return back;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 파일 크기 글(셈 소수 — 소수점은 화면 언어 꼴: 독일어 「1,5 KB」, 348차) */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${decimalText(n / 1024, 1)} KB`;
  return `${decimalText(n / 1024 / 1024, 1)} MB`;
}

/**
 * 대화 상자 숫자 칸의 글 → 수(못 읽으면 NaN) — 숫자 칸이 함께 쓰는 읽기. 부호·소수·지수 꼴만(383차 — dashcmds-ask parseReal과 같은 규칙, 공용 조각이라
 * 그 모듈을 가져오지 않고 같은 정규식; Number는 빈 칸을 0으로·0x10을 16으로 읽었다), 유한한 값만(1e309·Infinity는 NaN — 403차: 「0보다 큰가」만 보던
 * 칸이 무한 높이·축척·여백을 받았다). 403차: 전각 숫자·기호(입력기 전각 모드 １２．５·－３ — 명령행 halfwidthNumber와 같은 NFKC)는 반각으로,
 * 화면 언어의 소수점이 쉼표(독일어 — decimalText)면 쉼표 하나인 소수 1,5를 1.5로 읽는다(그 밖 언어의 1,5와 천 단위 1.234,5는 헷갈려 NaN).
 * 명령행은 이 길을 쓰지 않는다(쉼표는 언어와 상관없이 좌표 나눔)
 */
export function parseDecimal(text: string): number {
  let t = text.trim().normalize('NFKC');
  if (decimalText(0.5, 1) === '0,5' && /^[-+]?\d*,\d+$/.test(t)) t = t.replace(',', '.');
  const v = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
  return Number.isFinite(v) ? v : NaN;
}

/** 버튼을 고르게 하는 질문 상자(닫으면 null). text는 글이나 마디(주소 줄처럼 꼴이 다른 줄을 함께 — 다른 사이트 파일 열기 확인 창) */
export function ask<T extends string>(title: string, text: string | Node, buttons: { label: string; value: T; primary?: boolean }[]): Promise<T | null> {
  return new Promise((resolve) => {
    let done = false;
    const back = dialog(
      title,
      h('div', {}, text),
      buttons.map((b) => ({
        label: b.label,
        primary: b.primary,
        run: () => {
          done = true;
          resolve(b.value);
        },
      })),
    );
    const obs = new MutationObserver(() => {
      if (!back.isConnected) {
        obs.disconnect();
        if (!done) resolve(null);
      }
    });
    obs.observe(document.body, { childList: true });
  });
}

export type FormField =
  /**
   * list: 고를 수 있는 값(입력 칸에 목록으로 뜬다 — 다른 값도 칠 수 있다).
   * signed: 음수도 받는 숫자 칸(각도·간격띄우기 등 — 288차). 숫자 칸은 휴대폰·태블릿에 소수 자판(inputmode="decimal")을 띄우는데
   * 그 자판은 음수 기호를 약속하지 않아 signed 칸에는 두지 않는다(일반 글 자판). 값 읽기·검사는 같다.
   * autocomplete: 사용자 자신에 관한 정보를 받는 칸의 입력 목적 토큰(445차 — WCAG 1.3.5, 예: 플롯 스탬프 로그인 이름 'username'). 다른 칸은 두지 않는다.
   * url: 웹 주소를 받는 글 칸(type=url — 휴대폰은 주소 자판을 띄운다. 값 읽기·검사는 글 칸과 같다 — 시작 화면 「주소로 열기」)
   */
  | { key: string; label: string; type: 'text' | 'number'; value: string | number; placeholder?: string; wide?: boolean; list?: readonly string[]; signed?: boolean; autocomplete?: string; url?: boolean }
  | { key: string; label: string; type: 'select'; value: string; options: { value: string; label: string }[] }
  | { key: string; label: string; type: 'check'; value: boolean }
  | { key: string; label: string; type: 'textarea'; value: string }
  /**
   * 부른 쪽이 만든 칸(단추가 있는 목록 등 — 키는 그 칸이 받는다, Enter로 상자를 확인하지 않는다). read: 돌려줄 값(글).
   * check: 확인 직전에 부른다(넣다 만 값을 넣어 보고, 안 되면 문구 — 상자를 닫지 않는다)
   */
  | { key: string; label: string; type: 'custom'; el: HTMLElement; read: () => string; check?: () => string | null };

let formListSerial = 0;
let formErrorSerial = 0;

/** 입력 칸 여러 개를 받는 대화상자(취소하면 null). check는 boolean, number는 숫자로 돌려준다 */
export function form(title: string, fields: FormField[], opt: { ok?: string; note?: string; validate?: (v: Record<string, string | number | boolean>) => string | null } = {}): Promise<Record<string, string | number | boolean> | null> {
  return new Promise((resolve) => {
    let done = false;
    const inputs = new Map<string, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>();
    // 확인 글은 틀린 칸의 aria-describedby가 가리킨다(354차 — WCAG 3.3.1, mark)
    const err = h('div', { class: 'form-error', role: 'alert', id: `form-error-${++formErrorSerial}` });
    const rows = fields.map((f) => {
      if (f.type === 'custom') {
        // 단추를 담은 칸은 <label>로 감싸지 않는다(이름표를 누르면 첫 단추가 눌린다). 이름은 칸 안의 요소가 스스로 단다
        return h('div', { class: 'form-row custom' }, h('span', {}, f.label), f.el);
      }
      let el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      if (f.type === 'select') {
        el = h('select', { 'aria-label': f.label }, ...f.options.map((o) => h('option', { value: o.value }, o.label)));
        el.value = f.value;
      } else if (f.type === 'check') {
        el = h('input', { type: 'checkbox', 'aria-label': f.label });
        (el as HTMLInputElement).checked = f.value;
      } else if (f.type === 'textarea') {
        el = h('textarea', { 'aria-label': f.label, rows: 4 });
        el.value = f.value;
      } else {
        // 화면 자판의 첫 글자 대문자 끔(393차): 글 칸은 하이퍼링크 주소·찾을·바꿀 문자열·파일 이름처럼 친 대로 쓰는 값을 받는다. 자동 고침도 끔(445차 — iOS는 낱말을 바꾼다)
        el = h('input', { type: f.type === 'number' ? 'text' : 'text', inputmode: f.type === 'number' && !f.signed ? 'decimal' : undefined, autocapitalize: 'off', autocorrect: 'off', autocomplete: f.autocomplete, 'aria-label': f.label, placeholder: f.placeholder ?? '' });
        // 웹 주소 칸은 type=url(휴대폰 주소 자판 — 값 읽기·검사는 글 칸과 같다)
        if (f.url) (el as HTMLInputElement).type = 'url';
        el.value = String(f.value);
      }
      // 고를 수 있는 값 목록(입력 칸 + datalist — 다른 값도 칠 수 있다)
      const list = 'list' in f && f.list?.length ? h('datalist', { id: `form-list-${++formListSerial}` }, ...f.list.map((v) => h('option', { value: v }))) : null;
      if (list) el.setAttribute('list', list.id);
      inputs.set(f.key, el);
      el.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Enter' && f.type !== 'textarea') submit();
      });
      guardKeys(el);
      return h('label', { class: `form-row ${f.type === 'check' ? 'check' : ''}` }, h('span', {}, f.label), el, list);
    });
    const read = () => {
      const out: Record<string, string | number | boolean> = {};
      for (const f of fields) {
        if (f.type === 'custom') {
          out[f.key] = f.read();
          continue;
        }
        const el = inputs.get(f.key)!;
        if (f.type === 'check') out[f.key] = (el as HTMLInputElement).checked;
        // 숫자 칸은 parseDecimal(383·403차). 못 읽으면 NaN이라 아래 확인이 「{칸}: 숫자를 입력하십시오.」와 aria-invalid로 알리고 상자를 남긴다
        else if (f.type === 'number') out[f.key] = parseDecimal(el.value);
        else out[f.key] = el.value;
      }
      return out;
    };
    /**
     * 틀린 칸 표시(354차 — WCAG 3.3.1): 그 칸에 aria-invalid="true"와 aria-describedby(확인 글)를 달고 초점·고름을 그 칸으로 옮긴다.
     * 확인할 때마다 모두 떼고 다시 판정한다(null이면 떼기만)
     */
    const mark = (key: string | null) => {
      for (const el of inputs.values()) {
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
      }
      const el = key === null ? undefined : inputs.get(key);
      if (!el) return;
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', err.id);
      el.focus();
      if (!(el instanceof HTMLSelectElement)) el.select();
    };
    // 값 칸(글·수·여러 줄)이 하나뿐이고 고르기·custom 칸이 없는 상자는 상자 전체의 확인 글(validate)도 그 칸의 것(확인 칸은 셈 밖).
    // 값 칸이 여럿이면 validate가 어느 칸인지 돌려주지 않아 칸에 잇지 않는다(354차에 보고 둔 것)
    const values = fields.filter((f) => f.type === 'text' || f.type === 'number' || f.type === 'textarea');
    const lone = values.length === 1 && !fields.some((f) => f.type === 'select' || f.type === 'custom') ? values[0]!.key : null;
    const submit = () => {
      mark(null);
      for (const f of fields) {
        const e = f.type === 'custom' ? (f.check?.() ?? null) : null;
        if (e) {
          err.textContent = e;
          return;
        }
      }
      const v = read();
      for (const f of fields) {
        if (f.type === 'number' && !Number.isFinite(v[f.key] as number)) {
          // 칸 이름표는 앱 낱말: 틀 「{0}: 숫자를 입력하십시오.」의 {0}은 번역층이 옮기지 않아 네 언어에서 한국어로 남았다 — 화면 언어로 끼운다(342차)
          err.textContent = `${uiText(f.label)}: 숫자를 입력하십시오.`;
          mark(f.key);
          return;
        }
      }
      const e = opt.validate?.(v) ?? null;
      if (e) {
        err.textContent = e;
        mark(lone);
        return;
      }
      done = true;
      back.remove();
      resolve(v);
    };
    const body = h('div', { class: 'form' }, ...rows, opt.note ? h('div', { class: 'form-note' }, opt.note) : null, err);
    const back = dialog(title, body, [
      { label: '취소', run: () => undefined },
      { label: opt.ok ?? '확인', primary: true, run: () => (submit(), true) },
    ]);
    const obs = new MutationObserver(() => {
      if (!back.isConnected) {
        obs.disconnect();
        if (!done) resolve(null);
      }
    });
    obs.observe(document.body, { childList: true });
    setTimeout(() => {
      const first = inputs.values().next().value as HTMLElement | undefined;
      first?.focus();
      if (first instanceof HTMLInputElement) first.select();
    });
  });
}
