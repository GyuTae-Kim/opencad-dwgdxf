/**
 * 명령행: 기록, 프롬프트(키워드 클릭), 입력, 명령 자동 완성.
 * AutoCAD처럼 Enter·Space로 입력을 마치고, 빈 입력의 Enter는 직전 명령을 다시 실행한다.
 * 닫히지 않은 AutoLISP 식("(" 로 시작)을 치는 동안은 Space가 글자다.
 * 앱이 키를 먼저 볼 수 있다(intercept: 동적 입력의 Tab, 올가미 중 스페이스바). 기록·프롬프트의 오른쪽 클릭은 onContext로 넘긴다
 * (입력란은 브라우저의 복사·붙여넣기 메뉴 그대로).
 */
import { lispUnclosed } from '../edit/lisp/reader';
import type { MeasureResult } from './measure-result';
import { type AngleConvention, angleBase, clockwise, fromDrawingAngle } from './polar';
import { digitsApart, parseBearing, parseLength, parseUnitAngle } from '../core/units';
import { edgeUnmark, unmark } from './filetext';
import { browserKey } from './keys';
import { clickKind, h, iconSpan, noteLogged, showText } from './ui/dom';
/**
 * 차례로 이어 붙일 글 조각들: 도면 글 표시(ft — filetext.ts)가 조각 경계에서 나뉘면 그 조각 안에서 닫고 다음 조각에서 다시 연다
 * (프롬프트를 키워드 단추로 나눌 때 — 번역층은 글 마디마다 지킨다)
 */
export function balanceMarks(parts: readonly string[]): string[] {
  let open = false;
  return parts.map((p) => {
    const start = open;
    for (const ch of p) if (ch === '⁨') open = true;
    else if (ch === '⁩') open = false;
    return (start ? '⁨' : '') + p + (open ? '⁩' : '');
  });
}

export interface Suggestion {
  name: string;
  title: string;
}

export interface CommandLineHost {
  submit(text: string): void;
  cancel(): void;
  suggest(prefix: string): Suggestion[];
  keyword(k: string): void;
  /** 명령이 아닌 상태에서 입력란이 비었을 때 Enter·Space */
  repeat(): void;
  /** 지금 물음이 객체 고르기인지(Enter 단추 글 「완료」) */
  selecting?(): boolean;
}

/**
 * 프롬프트·출력을 지켜보는 쪽. 받는 글은 화면에 보일 글이라 도면 글 표시(ft — filetext.ts)를 그대로 둔다(106차 — 휴대폰 보기의 결과·프롬프트 카드도
 * 번역층이 표시로 도면 글을 지킨다). 값(명령 이름·키워드·비교)으로 쓸 때는 unmark로 뺀다
 */
export interface CommandLineWatcher {
  prompt?(text: string): void;
  /** measure: 측정 명령이 이 결과 줄과 함께 넘긴 값(휴대폰 보기 모드의 결과 카드) */
  print?(text: string, cls?: 'err' | 'res', measure?: MeasureResult): void;
}

/** 물음 글 id 번호(명령행이 둘이어도 겹치지 않게) */
let promptSerial = 0;

/**
 * 1초 안에 화면 낭독기가 읽는 기록 줄 수(399차). 기록 칸(role=log)은 새 줄을 모두 차례로 읽어, LIST·DBLIST처럼 한 번에 수백 줄을 찍으면 그 줄을 다
 * 읽느라 다른 말을 덮었다. 넘는 줄은 그 줄만 aria-live="off" — 기록(보이는 줄·스크롤·복사)은 그대로이고 읽기만 앞 줄까지. 한꺼번에 찍은 줄의 끝 줄
 * (요약 — 「길이 합계(n개)」·「객체 n개.」)은 찍기가 끝난 뒤 한 번 읽힌다(창마다 한 번 — 400줄 넘게 찍으면 앞 줄은 기록에서 빠지므로)
 */
const LOG_BURST = 10;

/** 낮은 화면(styles.css의 max-height: 479.98px — 가로로 눕힌 휴대폰)인지. 창의 크기가 없는 곳에서는 아니다 */
const isLow = (): boolean => globalThis.innerHeight < 480;

export class CommandLine {
  readonly el: HTMLDivElement;
  private readonly hist: HTMLDivElement;
  private readonly promptEl: HTMLSpanElement;
  readonly input: HTMLInputElement;
  private readonly sugg: HTMLDivElement;
  /** 손가락 기기의 Enter·Esc 단추(746차 — 물음이 있을 때만) */
  private readonly keys: HTMLSpanElement;
  private readonly enterKey: HTMLButtonElement;
  private items: Suggestion[] = [];
  private selIdx = 0;
  private history: string[] = [];
  private histIdx = -1;
  /** 공백을 입력으로 받는지(문자열 입력 중) */
  acceptSpaces = false;
  /** 닫히지 않은 AutoLISP 식을 이어 받는 중(공백은 글자) */
  lispContinue = false;

  constructor(
    parent: HTMLElement,
    private readonly host: CommandLineHost,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'cmdline';
    this.hist = document.createElement('div');
    this.hist.className = 'cmd-history';
    // 기록 줄(명령 결과·오류·찾은 수·열기 요약·켜고 끄기·팔레트 칸 오류)은 초점을 옮기지 않고 생기는 상태 글이라 알림 영역으로 둔다(356차 — WCAG 4.1.3).
    // 전에는 role·aria-live가 없어 화면 읽기 프로그램이 바로 읽지 않았다. log는 새로 붙인 줄만 차례로 읽는다(지난 줄·400줄 넘어 빠지는 줄은 읽지 않음)
    this.hist.setAttribute('role', 'log');
    this.hist.setAttribute('aria-live', 'polite');
    const row = document.createElement('div');
    row.className = 'cmd-row';
    this.promptEl = document.createElement('span');
    this.promptEl.className = 'cmd-prompt';
    this.promptEl.id = `cmd-prompt-${++promptSerial}`;
    this.input = document.createElement('input');
    this.input.className = 'cmd-input';
    this.input.placeholder = '명령 입력';
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    // 화면 자판의 첫 글자 대문자 끔(393차): 명령·옵션은 대소문자를 가리지 않지만 물음이 받는 글(DIMPOST 「mm」·하이퍼링크 주소·찾을 문자열)은 친 대로 쓰인다
    this.input.setAttribute('autocapitalize', 'off');
    // 자동 고침도 끔(445차): iOS는 spellcheck=false여도 낱말 꼴 명령·별칭(pline·dimlin)을 사전 낱말로 바꿀 수 있다
    this.input.setAttribute('autocorrect', 'off');
    this.input.setAttribute('aria-label', '명령 입력');
    // 물음 글(「점 지정 또는 [윈도우(W)/…]:」)이 입력 칸의 보이는 이름표 겸 안내라 그 글을 칸에 잇는다(360차 — WCAG 3.3.2). 이름은 「명령 입력」 그대로
    // (빈 물음이면 물음 글이 비어 설명도 빈다 — 그때 보이는 것은 자리 글 「명령 입력」뿐: 360차에 보고 둔 것)
    this.input.setAttribute('aria-describedby', this.promptEl.id);
    this.sugg = document.createElement('div');
    this.sugg.className = 'cmd-suggest';
    this.sugg.hidden = true;
    // 손가락 기기 편집 화면의 Enter·Esc(746차): 화면 자판은 입력 칸을 눌러야 떠, 「객체 선택:」을 끝내거나 <기본값>을 받거나 그만둘 길이 보이지 않았다.
    // 휴대폰 보기 모드 카드의 「완료」·✕와 같은 짝. 보임은 styles.css .cmd-keys(손가락 기기만), 보기 모드에서는 명령행째 숨는다. 친 글이 있으면 그 글을 넣는다(Enter와 같다)
    this.enterKey = h('button', { type: 'button', class: 'btn primary', title: 'Enter', onclick: (ev: Event) => clickKind(ev) === 'first' && this.finish(false) });
    this.keys = h(
      'span',
      { class: 'cmd-keys', hidden: true },
      this.enterKey,
      h('button', { type: 'button', class: 'btn', title: '취소', onclick: (ev: Event) => clickKind(ev) === 'first' && this.escape() }, iconSpan('close2')),
    );
    // 누르기는 입력란 초점(떠 있는 화면 자판)을 지킨다 — 키워드 단추와 같다
    this.keys.addEventListener('mousedown', (ev) => ev.preventDefault());
    row.append(this.promptEl, this.input, this.keys);
    this.el.append(this.hist, row, this.sugg);
    parent.append(this.el);
    this.input.addEventListener('keydown', (ev) => this.onKey(ev));
    this.input.addEventListener('input', () => this.updateSuggest());
    // 여러 줄 붙여넣기(383차): 한 줄 칸은 브라우저가 줄바꿈을 지우거나(10,20↵30,40 → 10,2030,40 — 한 점으로 읽혔다) 빈칸으로 바꾼다. 명령행 메뉴의
    // 붙여넣기(ctxmenu)처럼 줄바꿈을 빈칸으로 넣는다 — 빈칸을 사이에 둔 수는 점·수로 읽지 않는다(parsePointInput). 한 줄은 브라우저 몫
    // 451차: 화면에서 고른 이름(기록 줄·도면층 칸)의 가장자리 가둠 글자(FSI…PDI — 450차 가둠)는 떼고 넣는다(edgeUnmark — 이름 표와 맞게). 그 밖 한 줄은 그대로 브라우저 몫
    this.input.addEventListener('paste', (ev) => {
      const raw = ev.clipboardData?.getData('text/plain') ?? '';
      const t = edgeUnmark(raw);
      if (t === raw && !/[\r\n]/.test(t)) return;
      ev.preventDefault();
      const v = this.input.value;
      const a = this.input.selectionStart ?? v.length;
      const b = this.input.selectionEnd ?? a;
      const one = t.replace(/\r\n?|\n/g, ' ');
      this.input.value = v.slice(0, a) + one + v.slice(b);
      this.input.setSelectionRange(a + one.length, a + one.length);
      this.updateSuggest();
    });
    this.hist.addEventListener('dblclick', () => isLow() || this.hist.classList.toggle('expanded'));
    // 낮은 화면은 마지막 줄만 보인다(779차): 한 번 눌러 펴고 접는다. 두 번 누름의 둘째 누름은 세지 않고, 끌어 고른 글이 있으면 그대로 둔다
    this.hist.addEventListener('click', (ev) => {
      if (isLow() && ev.detail < 2 && !this.selectedText()) this.toggleHistory();
    });
    this.el.addEventListener('contextmenu', (ev) => {
      if (ev.target === this.input || !this.onContext) return;
      ev.preventDefault();
      this.onContext(ev);
    });
    this.setPrompt('');
  }

  /** 키를 앱이 먼저 본다(처리했으면 true, 기본 동작은 앱이 막는다) */
  intercept: ((ev: KeyboardEvent) => boolean) | null = null;
  /** 기록·프롬프트를 오른쪽 클릭했을 때(명령행 바로 가기 메뉴) */
  onContext: ((ev: MouseEvent) => void) | null = null;

  /** 자동 완성 목록이 떠 있는지 */
  get suggesting(): boolean {
    return !this.sugg.hidden;
  }

  /** 입력란 글을 비운다(동적 입력 칸을 잠근 뒤 등) */
  clearInput(): void {
    this.input.value = '';
    this.onChange?.('');
    this.sugg.hidden = true;
  }

  /** 입력란 끝에 글을 넣는다(붙여넣기 — 가장자리 가둠 글자는 뗀다: 451차 edgeUnmark) */
  insertText(t: string): void {
    this.input.focus({ preventScroll: true });
    this.input.value += edgeUnmark(t);
    this.updateSuggest();
  }

  /** 기록 전체(기록 복사) */
  historyText(): string {
    return [...this.hist.children].map((c) => unmark(c.textContent ?? '')).join('\n');
  }

  /** 기록에서 고른 글(없으면 빈 글). 기록 복사처럼 도면 글 표시·가둠 글자를 뺀다(451차 — 전에는 고른 글 그대로라 오른쪽 글자 이름의 FSI…PDI가 클립보드로 샜다) */
  selectedText(): string {
    const sel = typeof window !== 'undefined' ? window.getSelection?.() : null;
    return sel && !sel.isCollapsed && this.hist.contains(sel.anchorNode) ? unmark(sel.toString()) : '';
  }

  /** 입력란의 글을 Enter로 넣은 것처럼(Ctrl+J·Ctrl+M). held: 누르고 있는 키의 되풀이(384차 — finish) */
  submitCurrent(held = false): void {
    this.finish(false, held);
  }

  /** 빈 입력의 Enter(프롬프트의 <기본값> 고르기·마치기). 명령이 없으면 아무것도 하지 않는다(직전 명령 반복 없이) */
  pressEnter(): void {
    this.clearInput();
    if (this.promptEl.hidden) return;
    this.submit('');
  }

  /** 프롬프트 키워드 고르기(대괄호 안 키워드를 누른 것과 같다) */
  chooseKeyword(key: string): void {
    this.host.keyword(key);
  }

  /** Esc와 같다: 입력을 비우고 취소(Ctrl+\\) */
  escape(): void {
    this.clearInput();
    this.host.cancel();
  }

  toggleHistory(): void {
    this.hist.classList.toggle('expanded');
    this.toEnd();
  }

  /** 기록 칸을 맨 아래로 굴렸을 때의 자리. 지금 자리가 이와 다르면 사용자가 지난 줄을 보는 중이다 */
  private endTop = 0;
  private settling = false;
  private toEnd(): void {
    this.hist.scrollTop = this.hist.scrollHeight;
    this.endTop = this.hist.scrollTop;
    this.measure();
  }
  /** 새 줄을 보이게 굴린다. 화면 번역(i18n.ts의 관찰자)은 붙인 줄의 글을 이 차례가 끝난 뒤에 바꾸므로, 길어진 끝 줄이 칸 밑으로 숨지 않게 그다음에 한 번 더(781차) */
  private follow(): void {
    this.toEnd();
    if (this.settling) return;
    this.settling = true;
    queueMicrotask(() => {
      this.settling = false;
      if (this.hist.scrollTop === this.endTop) this.toEnd();
    });
  }

  /** 기록 칸을 맨 아래로 굴렸을 때의 보이는 높이(404차 — keepEnd가 크기 바뀜 앞의 높이로 견준다) */
  private histClient = 0;
  /** 낮은 화면이라 마지막 줄만 보였는지(779차 — 지난 줄이 흐름에서 빠져 굴린 자리가 0이 된다) */
  private lastOnly = false;
  private measure(): void {
    this.histClient = this.hist.clientHeight;
    this.lastOnly = isLow() && !this.hist.classList.contains('expanded');
  }

  /**
   * 기록 칸 높이가 바뀐 뒤(404차 — 휴대폰을 돌리거나 창이 낮아지면 CSS가 기록 칸을 64 → 50 → 37px로 줄이는데 scrollTop은 그대로라 마지막 줄이
   * 가려졌다) 맨 아래를 보던 칸은 맨 아래로 다시 굴린다. 위로 굴려 지난 줄을 보던 칸은 그대로. 셸의 창 크기 처리기(150ms 뒤 한 번)가 부른다
   */
  keepEnd(): void {
    const h = this.hist;
    const end = this.lastOnly || h.scrollTop + this.histClient >= h.scrollHeight - 2;
    if (end) this.toEnd();
    else this.measure();
  }

  /** 출력을 지켜보는 고리(스크립트 실행기가 오류 출력을 알아챈다). text는 표시를 뺀 글, shown은 표시를 둔 글(다시 찍을 때 — 107차) */
  onPrint: ((text: string, cls?: 'err' | 'res', shown?: string) => void) | null = null;
  /** 프롬프트·출력을 함께 지켜보는 쪽(휴대폰 보기 모드의 측정 띠). onPrint와 달리 여럿이 붙는다 */
  readonly watchers = new Set<CommandLineWatcher>();

  /** 지금 프롬프트(없으면 빈 글). 도면 글 표시를 뺀 값 */
  get prompt(): string {
    return this.promptText;
  }

  /** 화면에 보일 지금 프롬프트(도면 글 표시 그대로 — 휴대폰 보기의 프롬프트 카드) */
  get shownPrompt(): string {
    return this.promptShown;
  }

  private promptText = '';
  private promptShown = '';
  /** 읽히는 줄을 세는 1초 창의 시작 시각과 그 창에 찍은 줄 수, 그 창의 끝 줄 읽기를 걸었는지(399차 — LOG_BURST) */
  private burstAt = -Infinity;
  private burstLines = 0;
  private burstTail = false;

  /**
   * 기록에 한 줄. measure는 지켜보는 쪽에만 넘기고 기록 글은 그대로다.
   * text의 도면 글 표시(ft — filetext.ts)는 화면에 보이는 기록 줄과 지켜보는 쪽(휴대폰 보기 카드)에 남겨 화면 번역층이 지키게 하고,
   * 출력 고리(onPrint — 스크립트 실행기가 글을 견준다)에는 뺀 글을 주고, 그 글을 다시 찍는 쪽을 위해 표시를 둔 글도 함께 준다
   */
  print(text: string, cls?: 'err' | 'res', measure?: MeasureResult): void {
    this.onPrint?.(unmark(text), cls, text);
    for (const w of this.watchers) w.print?.(text, cls, measure);
    const div = document.createElement('div');
    if (cls) div.className = cls;
    // 날 오류 글(rawMark)은 lang="en" 마디로(447차 — showText)
    showText(div, text);
    // 붙이기 전에 정한다(399차 — LOG_BURST). 단조 시계(378차 — 시계 뜀에 창이 멈추지 않게)
    const now = performance.now();
    if (now - this.burstAt >= 1000) [this.burstAt, this.burstLines, this.burstTail] = [now, 0, false];
    if (++this.burstLines > LOG_BURST) {
      div.setAttribute('aria-live', 'off');
      // 찍기(같은 일 차례의 고리)가 끝나면 끝 줄을 새 마디(같은 글)로 바꿔 한 번 읽힌다 — 기록 글·줄 수는 그대로
      if (!this.burstTail) {
        this.burstTail = true;
        queueMicrotask(() => {
          const last = this.hist.lastElementChild;
          if (last?.getAttribute('aria-live') !== 'off') return;
          const fresh = last.cloneNode(true) as Element;
          fresh.removeAttribute('aria-live');
          last.replaceWith(fresh);
        });
      }
    }
    this.hist.append(div);
    while (this.hist.childElementCount > 400) this.hist.firstElementChild?.remove();
    this.follow();
    // 같은 틱에 같은 소식을 알림 줄로도 띄우는 곳(열기·받기 실패·LISP 알림 등)이 거듭 읽히지 않게 알린다(356차 — ui/dom.ts noteLogged)
    noteLogged(this.el);
  }

  /** "점 지정 또는 [윈도우(W)/이전(P)] <범위>:" 형식. 대괄호 안 키워드는 눌러서 고를 수 있다 */
  setPrompt(text: string): void {
    this.promptText = unmark(text);
    this.promptShown = text;
    for (const w of this.watchers) w.prompt?.(text);
    this.promptEl.textContent = '';
    delete this.promptEl.dataset.kw;
    if (!text) this.leaveKeys();
    this.keys.hidden = !text;
    this.enterKey.textContent = this.host.selecting?.() ? '완료' : 'Enter';
    if (!text) {
      this.promptEl.hidden = true;
      this.input.placeholder = '명령 입력';
      return;
    }
    this.promptEl.hidden = false;
    this.input.placeholder = '';
    const m = /^(.*?)\[(.*?)\](.*)$/.exec(text);
    if (!m) {
      this.promptEl.textContent = text;
      return;
    }
    const parts = m[2]!.split('/');
    // 번역층이 뒤 글의 기본값(" <예>:")을 옵션 번역으로 옮기도록 옵션 목록을 남긴다(fileguard.ts defaultWord — 118차)
    this.promptEl.dataset.kw = parts.map(unmark).join('/');
    // 글 마디(앞 글·키워드·/·뒤 글)마다 도면 글 표시(ft)를 닫고 다시 연다 — 번역층은 마디 단위로 지킨다
    const shown = balanceMarks([m[1] + '[', ...parts.flatMap((p, i) => (i < parts.length - 1 ? [p, '/'] : [p])), ']' + m[3]]);
    this.promptEl.append(document.createTextNode(shown[0]!));
    parts.forEach((p, i) => {
      const span = document.createElement('span');
      span.className = 'kw';
      span.textContent = shown[1 + i * 2]!;
      const key = /\(([^)]+)\)/.exec(unmark(p))?.[1] ?? unmark(p);
      // 누르기는 입력란 초점만 지키고(기본 동작 막기) 고르기는 click에서(357차 — WCAG 2.5.2 포인터 취소: 전에는 누르는 순간 옵션을 돌렸다.
      // 누른 채 밖으로 빼고 떼면 고르지 않는다)
      span.addEventListener('mousedown', (ev) => ev.preventDefault());
      span.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.host.keyword(key);
      });
      this.promptEl.append(span);
      if (i < parts.length - 1) this.promptEl.append(document.createTextNode(shown[2 + i * 2]!));
    });
    this.promptEl.append(document.createTextNode(shown[shown.length - 1]!));
  }

  /** 곧 숨을 완료·취소 단추에 초점이 있으면 입력란으로(문서로 빠지지 않게 — 물음이 끝날 때·마우스를 꽂아 손가락 판정이 풀릴 때) */
  leaveKeys(): void {
    if (this.keys.contains(document.activeElement)) this.input.focus({ preventScroll: true });
  }

  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  /** 도면 영역에서 누른 글자를 입력란으로 보낸다 */
  typeChar(ch: string): void {
    this.input.focus({ preventScroll: true });
    this.input.value += ch;
    this.updateSuggest();
  }

  /** 입력란 글자가 바뀔 때(동적 입력 표시) */
  onChange: ((text: string) => void) | null = null;

  private updateSuggest(): void {
    this.onChange?.(this.input.value);
    const v = this.input.value.trim();
    // AutoLISP 식("(…)"·"!변수")에는 명령 이름을 권하지 않는다
    if (!v || this.promptEl.hidden === false || v.startsWith('(') || v.startsWith('!')) {
      this.sugg.hidden = true;
      this.items = [];
      return;
    }
    this.items = this.host.suggest(v).slice(0, 8);
    this.selIdx = 0;
    this.sugg.innerHTML = '';
    this.items.forEach((it, i) => {
      const d = document.createElement('div');
      if (i === 0) d.className = 'sel';
      // 명령 이름은 브라우저 쪽 번역도 옮기지 않게(389차 — 설명은 앱 글이라 옮긴다)
      d.innerHTML = `<span translate="no"></span><small></small>`;
      d.firstElementChild!.textContent = it.name;
      d.lastElementChild!.setAttribute('data-i18n-ui-copy','');
      d.lastElementChild!.textContent = it.title;
      // 키워드와 같은 꼴(357차): 누르기는 입력란 초점만 지키고 명령은 click에서
      d.addEventListener('mousedown', (ev) => ev.preventDefault());
      d.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.input.value = '';
        this.onChange?.('');
        this.sugg.hidden = true;
        this.submit(it.name);
      });
      this.sugg.append(d);
    });
    this.sugg.hidden = this.items.length === 0;
  }

  private submit(text: string): void {
    if (text) {
      this.history.push(text);
      if (this.history.length > 100) this.history.shift();
    }
    this.histIdx = -1;
    this.host.submit(text);
  }

  private onKey(ev: KeyboardEvent): void {
    // Shift+Esc(브라우저 작업 관리자) 같은 브라우저 몫 조합은 명령행 취소로 먹지 않는다(459차 — keys.ts browserKey)
    if (browserKey(ev)) return;
    if (this.intercept?.(ev)) {
      ev.preventDefault();
      return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.escape();
      return;
    }
    if (!this.sugg.hidden && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault();
      this.selIdx = (this.selIdx + (ev.key === 'ArrowDown' ? 1 : this.items.length - 1)) % this.items.length;
      [...this.sugg.children].forEach((c, i) => c.classList.toggle('sel', i === this.selIdx));
      return;
    }
    if (this.sugg.hidden && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && this.history.length) {
      ev.preventDefault();
      if (this.histIdx < 0) this.histIdx = this.history.length;
      this.histIdx = Math.max(0, Math.min(this.history.length - 1, this.histIdx + (ev.key === 'ArrowUp' ? -1 : 1)));
      this.input.value = this.history[this.histIdx] ?? '';
      return;
    }
    const space = ev.key === ' ' && !this.acceptSpaces && !this.lispContinue && !lispUnclosed(this.input.value);
    if (ev.key === 'Enter' || space || ev.key === 'Tab') {
      if (ev.key === 'Tab' && this.sugg.hidden) return;
      ev.preventDefault();
      this.finish(ev.key === 'Tab', ev.repeat);
    }
  }

  /**
   * 입력을 마친다(Tab이면 자동 완성 목록의 고른 항목). held: 누르고 있는 키의 되풀이(384차) — 물음에는 그대로 넣고,
   * 빈 입력의 직전 명령 반복은 처음 누름만(전에는 Enter·Space를 누르고 있으면 되풀이마다 직전 명령이 다시 돌았다)
   */
  private finish(tab: boolean, held = false): void {
    let v = this.input.value.trim();
    if (!this.sugg.hidden && this.items.length) {
      const exact = this.items.find((x) => x.name.toUpperCase() === v.toUpperCase());
      if (tab || !exact) v = this.items[this.selIdx]!.name;
    }
    this.input.value = '';
    this.onChange?.('');
    this.sugg.hidden = true;
    if (!v && this.promptEl.hidden) {
      if (!held) this.host.repeat();
      return;
    }
    this.submit(v);
  }
}

/**
 * 전각 숫자·좌표 글(입력기 전각 모드의 １００，２００·＠１００＜４５·－３·．５·전각 빈칸)을 반각으로(377차 — NFKC).
 * 바꾼 글이 수·좌표 글자(숫자 . , < @ # * + - e E 빈칸)뿐일 때만 — 그 밖(１층·ＡＢＣ 같은 이름 글)은 받은 그대로라 글 인자를 바꾸지 않는다
 */
export function halfwidthNumber(s: string): string {
  const n = s.normalize('NFKC');
  return n !== s && /\d/.test(n) && /^[\d.,<@#*+\-eE\s]+$/.test(n) ? n : s;
}

/** 좌표 입력으로 읽은 점. z는 입력이 Z를 정했을 때만(없으면 명령이 고도를 쓴다) */
export interface PointInput {
  x: number;
  y: number;
  z?: number;
}

/** 좌표의 수. 지수는 e·E 뒤에 부호(+·-)를 붙여도 된다(223차 — 상태 막대 과학 단위 꼴 1.55E+01, 도움말 "About Coordinate Entry") */
const NUM_BODY = '-?[\\d.]+(?:e[-+]?\\d+)?';
const NUM = `(${NUM_BODY})`;
/** 각 자리의 단위 글자 꼴(224차 — unitAngles): 도/분/초 45d30'15"·45°, 그라드 50g, 라디안 0.7854r(읽기는 core/units parseUnitAngle) */
const UNIT_ANG = `[-+]?[\\d.]+(?:[d°][\\d.'"]*|[gr])`;
/** 극좌표·원통·구 좌표의 XY 각도: 수(도), 측량 방위(N45d0'0"E·정방위 글자 하나 — 223차), 단위 글자 꼴(224차) — xyAngle */
const ANG = `(${NUM_BODY}|[NS][^<,]*[EW]|[NSEW]|${UNIT_ANG})`;
/** 구 좌표의 올려 본 각: 수(도) 또는 단위 글자 꼴(224차 — elevAngle) */
const ELEV = `(${NUM_BODY}|${UNIT_ANG})`;
const RE_NUM = new RegExp(`^${NUM_BODY}$`, 'i');
const RE_XY = new RegExp(`^${NUM},${NUM}(?:,${NUM})?$`, 'i');
/** 극좌표 d<a, 원통 좌표 d<a,z */
const RE_POLAR = new RegExp(`^${NUM}<${ANG}(?:,${NUM})?$`, 'i');
/** 구 좌표 d<a<b(b = XY 평면에서 올려 본 각) */
const RE_SPHERE = new RegExp(`^${NUM}<${ANG}<${ELEV}$`, 'i');

/**
 * 극좌표·원통·구 좌표의 XY 각도 글 → UCS X축에서 시계 반대 방향 라디안. 수는 도면 단위의 0 방향·양의 방향(conv)에서 잰 도.
 * 측량 방위(도움말 "About Unit Format Conventions" 예 `@72'8"<n45d20'6"e`)는 동쪽 0·반시계 각(core/units parseBearing — AutoLISP angtof 4).
 * 방위를 절대 방향으로 볼지 도면의 0 방향·방향에서 잰 수처럼 볼지 도움말이 적지 않아, 두 해석이 같은 ANGBASE 0·ANGDIR 0 도면에서만 받는다
 * (그 밖은 NaN — 전처럼 점이 아니다).
 * 단위 글자 꼴(`45d30'`·`50g`·`0.7854r` — 224차, unitAngles일 때만)은 방향 글자가 없는 수 각도라 수와 같은 0 방향·방향에서 잰다
 * (같은 도움말: 각도는 현재 단위와 상관없이 다른 꼴로도 넣는다. 극좌표 설정 추가 각도 parseAngleText도 방위만 절대 방향으로 읽는다)
 */
function xyAngle(t: string, conv: AngleConvention, unitAngles: boolean): number {
  if (/^[NSEW]/i.test(t)) return angleBase(conv) || clockwise(conv) ? NaN : (parseBearing(t) ?? NaN);
  if (RE_NUM.test(t)) return fromDrawingAngle((Number(t) * Math.PI) / 180, conv);
  const a = unitAngles ? parseUnitAngle(t) : null;
  return a === null ? NaN : fromDrawingAngle(a, conv);
}

/** 구 좌표의 올려 본 각 글 → 라디안(0 방향 없음). 수는 도, 단위 글자 꼴은 unitAngles일 때만(224차) */
function elevAngle(t: string, unitAngles: boolean): number {
  if (RE_NUM.test(t)) return (Number(t) * Math.PI) / 180;
  return (unitAngles ? parseUnitAngle(t) : null) ?? NaN;
}

/**
 * 좌표·거리 자리의 피트-인치·분수 인치(`2'6-1/2"`·`72'8"`·`1/2`) → 인치 수 글(748차 — 전에는 건축·공학 단위 도면에서도 `@2'6",0`이 점이 아니었다).
 * `<` 뒤 각도 자리의 '·"는 분·초라 그대로 둔다. 못 읽는 자리도 그대로(점이 아니게)
 */
function inchNumbers(body: string): string {
  return body.replace(/(^|,)([^,<]*['"/][^,<]*)/g, (m, sep: string, v: string) => {
    const n = parseLength(v);
    return n === null ? m : `${sep}${n}`;
  });
}

/**
 * 점 입력 해석(AutoCAD 좌표 입력): "x,y", "x,y,z", "@dx,dy[,dz]", "d<a", "@d<a", 원통 "d<a,z"·"@d<a,dz",
 * 구 "d<a<b"·"@d<a<b", 숫자(직접 거리). 각도는 도.
 * Z: 절대 좌표는 Z를 준 때만 z가 있다. @ 상대 좌표·직접 거리는 마지막 점(last)의 Z를 잇는다. last에 z가 없으면(평면 점)
 * 평면 상대 좌표에는 z가 없고, dz를 준 상대 좌표는 relZ0(고도)에서 잰다.
 * 극좌표·원통·구 좌표의 XY 평면 각도는 도면 단위의 0 방향(ANGBASE)에서 양의 방향(ANGDIR)으로 잰다(conv — AutoCAD 도움말
 * "About Entering 2D Polar Coordinates": 기본은 시계 반대 방향, 각도 규칙은 UNITS로 바꾼다). 구 좌표의 올려 본 각은 그대로.
 * 좌표·거리는 피트-인치 `2'6"`·분수 `1/2`도(748차 — inchNumbers. 숫자 하나인 직접 거리는 unitAngles일 때만),
 * 수는 지수 `1.55E+01`도, XY 각도는 측량 방위 `N45d0'0"E`·`N`도 받는다(223차 — ANGBASE 0·ANGDIR 0 도면만, xyAngle).
 * 직접 거리(숫자 하나)의 지수는 전과 같다(`1E1`은 받고 `1E+01`은 점이 아니다 — 글을 받는 프롬프트에서 글 갈래가 따로 있어서).
 * unitAngles(224차)면 극좌표·원통·구 좌표의 각 자리(XY 각·올려 본 각)에 단위 글자 꼴 `45d30'`·`45°`·`50g`·`0.7854r`도 받는다. App은 글을 받지 않는
 * 점 프롬프트에서만 켠다 — 글을 받는 프롬프트(allowText)는 그 글을 전처럼 글로 넘긴다(CIRCLE 반지름 `10<45d` → parseFloat 10 등 결과 그대로).
 */
export function parsePointInput(s: string, last: { x: number; y: number; z?: number } | null, cursorDir: { x: number; y: number } | null, relZ0 = 0, conv: AngleConvention = {}, unitAngles = false): PointInput | null {
  // 빈칸을 사이에 둔 두 수(「10 20」·천 단위 「1 234」·빈칸으로 바뀐 붙여 넣은 두 줄 「10,20 30,40」)는 점이 아니다(383차 — 전에는 빈칸을 모두 지워 1020·(10,2030,40))
  if (digitsApart(s)) return null;
  const t = s.trim().replace(/\s+/g, '');
  if (!t) return null;
  const rel = t.startsWith('@');
  const typed = rel ? t.slice(1) : t.startsWith('#') ? t.slice(1) : t;
  const body = unitAngles || /[,<]/.test(typed) ? inchNumbers(typed) : typed;
  const base = rel ? (last ?? { x: 0, y: 0 }) : { x: 0, y: 0 };
  const baseZ = rel ? last?.z : undefined;
  /** dz를 주었으면 기준 Z(절대면 0, 상대면 마지막 점 — 없으면 relZ0)에 더하고, 주지 않았으면 상대 좌표만 마지막 점의 Z */
  const zOf = (dz: number | null): number | undefined => (dz === null ? baseZ : (rel ? (baseZ ?? relZ0) : 0) + dz);
  const out = (x: number, y: number, z: number | undefined): PointInput | null => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || (z !== undefined && !Number.isFinite(z))) return null;
    return z === undefined ? { x, y } : { x, y, z };
  };
  // 수 자리는 Number로(383차 — parseFloat는 「1.2.3」을 1.2로 꼬리를 버렸다; Number는 NaN이라 out이 점이 아니라고 본다)
  const sph = RE_SPHERE.exec(body);
  if (sph) {
    const d = Number(sph[1]!);
    const a = xyAngle(sph[2]!, conv, unitAngles);
    const b = elevAngle(sph[3]!, unitAngles);
    const h = d * Math.cos(b);
    return out(base.x + h * Math.cos(a), base.y + h * Math.sin(a), zOf(d * Math.sin(b)));
  }
  const polar = RE_POLAR.exec(body);
  if (polar) {
    const d = Number(polar[1]!);
    const a = xyAngle(polar[2]!, conv, unitAngles);
    return out(base.x + d * Math.cos(a), base.y + d * Math.sin(a), zOf(polar[3] !== undefined ? Number(polar[3]) : null));
  }
  const xy = RE_XY.exec(body);
  if (xy) return out(base.x + Number(xy[1]!), base.y + Number(xy[2]!), zOf(xy[3] !== undefined ? Number(xy[3]) : null));
  const dist = /^-?[\d.]+(?:e-?\d+)?$/i.exec(body);
  if (dist && last && cursorDir && typed === t) {
    const d = Number(body);
    const l = Math.hypot(cursorDir.x, cursorDir.y);
    if (!Number.isFinite(d) || l < 1e-12) return null;
    // 직접 거리는 평면도의 커서 방향(수평)으로: Z는 마지막 점 그대로
    return out(last.x + (cursorDir.x / l) * d, last.y + (cursorDir.y / l) * d, last.z);
  }
  return null;
}
