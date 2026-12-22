/**
 * 관리·출력 대화상자(BLOCK·DWGPROPS·OPTIONS·SYSVDLG·ALIASEDIT·PAGESETUP …)가 함께 쓰는 화면 도우미.
 * 탭·입력 칸·목록·결과를 돌려주는 대화상자. CSS 접두사는 mgr-.
 */
import { dialog, guardKeys, h, parseDecimal, tabKeyTarget } from './ui/dom';

const STYLE = `
.mgr-dlg{display:flex;flex-direction:column;gap:8px;min-width:0}
.mgr-tabs{display:flex;gap:2px;border-bottom:1px solid var(--border-soft);flex-wrap:wrap}
.mgr-tabs button{border:0;background:transparent;color:var(--text-dim);padding:5px 12px;cursor:pointer;font:inherit;border-bottom:2px solid transparent}
.mgr-tabs button.on{color:var(--text);border-bottom-color:var(--accent)}
.mgr-page{display:flex;flex-direction:column;gap:6px;padding-top:4px}
.mgr-page[hidden]{display:none}
.mgr-row{display:grid;grid-template-columns:140px 1fr;align-items:center;gap:8px}
.mgr-row.check{grid-template-columns:auto 1fr;justify-content:start}
.mgr-row > span{color:var(--text-dim);font-size:12.5px}
.mgr-row input[type=text],.mgr-row select,.mgr-group > select,.mgr-row textarea,.mgr-in{height:28px;min-height:min-content;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit;min-width:0;width:100%}
.mgr-row textarea{height:auto;padding:4px 6px;resize:vertical}
@supports (field-sizing:content){
.mgr-row:has(> select){display:flex;flex-wrap:wrap;gap:4px 8px}
.mgr-row:has(> select) > span{flex:0 0 140px}
.mgr-row > select{flex:1 1 auto;width:auto;max-width:100%;field-sizing:content}
.page-fields .mgr-cols .mgr-row:has(> select) > span{flex-basis:112px}
.plot-dev .mgr-row:has(> select) > span{flex-basis:auto}
}
.mgr-group{border:1px solid var(--border-soft);border-radius:6px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;margin:0;min-width:0}
.mgr-group legend{padding:0 4px;color:var(--text-dim);font-size:12px}
.mgr-cols{display:flex;gap:10px;flex-wrap:wrap}
.mgr-cols > *{flex:1;min-width:200px}
.plot-dev > :first-child{flex:2}
.page-fields .mgr-cols .mgr-row:not(.check){grid-template-columns:112px 1fr}
.plot-dev .mgr-row{grid-template-columns:auto 1fr}
.mgr-list{border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);overflow:auto;max-height:260px;min-height:120px}
.mgr-list table{width:100%;border-collapse:collapse;font-size:12.5px}
.mgr-list th{position:sticky;top:0;background:var(--bg-panel);text-align:left;font-weight:600;padding:3px 6px;border-bottom:1px solid var(--border-soft);color:var(--text-dim)}
.mgr-list td{padding:3px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:280px}
.mgr-list tr.on td{background:var(--bg-active);color:#fff}
.mgr-list tr.ro td{color:var(--text-faint)}
.mgr-list tbody tr{cursor:default}
.mgr-list tbody tr:hover td{background:var(--bg-hover)}
.mgr-list tbody tr.on:hover td{background:var(--bg-active)}
.mgr-btns{display:flex;gap:6px;flex-wrap:wrap}
.mgr-btns .btn{min-width:84px}
.mgr-note{font-size:12px;color:var(--text-dim)}
.mgr-err{font-size:12px;color:var(--danger);min-height:16px}
.mgr-prev{border:1px solid var(--border-soft);border-radius:4px;background:var(--canvas-model);width:100%;height:120px;display:block}
.mgr-inline{display:flex;gap:6px;align-items:center}
.mgr-inline > input{flex:1}
`;

export function ensureMgrStyle(): void {
  if (typeof document === 'undefined' || document.getElementById('mgr-style')) return;
  const s = document.createElement('style');
  s.id = 'mgr-style';
  s.textContent = STYLE;
  document.head.append(s);
}

/** 라벨 + 입력 한 줄 */
export function row(label: string, el: HTMLElement, title?: string): HTMLLabelElement {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return h('label', { class: 'mgr-row check', title }, el, h('span', {}, label));
  return h('label', { class: 'mgr-row', title }, h('span', {}, label), el);
}

/**
 * 한 줄 글 칸. 이름·별칭·명령·시스템 변수 값(DIMPOST 「mm」)·검색처럼 친 그대로 쓰는 값이라 화면 자판의 첫 글자 대문자·자동 고침을 끈다
 * (445차 — 대화 상자 form 글 칸(393차)과 같은 꼴). 여러 줄 사람 글은 areaIn(기본 그대로)
 */
export function textIn(value: string, aria: string, list?: string): HTMLInputElement {
  const el = h('input', { type: 'text', 'aria-label': aria, list, autocapitalize: 'off', autocorrect: 'off' }) as HTMLInputElement;
  el.value = value;
  return el;
}

/**
 * 숫자 칸. 0보다 큰(0 이상) 값만 받는 칸은 휴대폰·태블릿에 소수 자판(inputmode="decimal")을 띄운다.
 * signed: 음수도 받는 칸(좌표·각도·축척·간격띄우기·선가중치 −1~−3 등 — 288차). 소수 자판은 음수 기호를 약속하지 않아 그 칸에는 두지 않는다
 * (type="text" 그대로 — 일반 글 자판). 값 읽기·검사는 같다
 */
export function numIn(value: number, aria: string, signed = false): HTMLInputElement {
  const el = h('input', { type: 'text', inputmode: signed ? undefined : 'decimal', 'aria-label': aria }) as HTMLInputElement;
  el.value = String(+value.toFixed(8));
  return el;
}

export function checkIn(value: boolean, aria: string): HTMLInputElement {
  const el = h('input', { type: 'checkbox', 'aria-label': aria }) as HTMLInputElement;
  el.checked = value;
  return el;
}

export function selectIn(options: readonly { value: string; label: string }[], value: string, aria: string): HTMLSelectElement {
  const el = h('select', { 'aria-label': aria }, ...options.map((o) => h('option', { value: o.value }, o.label))) as HTMLSelectElement;
  el.value = value;
  if (el.value !== value && options.length) el.value = options[0]!.value;
  return el;
}

export function areaIn(value: string, aria: string, rows = 3): HTMLTextAreaElement {
  const el = h('textarea', { 'aria-label': aria, rows }) as HTMLTextAreaElement;
  el.value = value;
  return el;
}

export function group(legend: string, ...children: (Node | null | false)[]): HTMLFieldSetElement {
  return h('fieldset', { class: 'mgr-group' }, h('legend', {}, legend), ...children);
}

/**
 * 숫자 칸 읽기(빈칸·숫자가 아니면 NaN) — 403차 대화 상자 숫자 칸 규칙(parseDecimal: 유한 값만, 0x10은 NaN, 전각 숫자·소수점이 쉼표인 화면 언어의
 * 1,5는 읽음). 488차: 전에는 Number라 1e309·Infinity를 무한으로 읽어 「0보다 큰가」만 보던 EATTEDIT 높이·폭 비율이 무한 값을 도면에 넣었다
 */
export function numOf(el: HTMLInputElement): number {
  return parseDecimal(el.value);
}

/**
 * 탭 묶음: 탭 단추와 쪽. 쪽은 순서대로.
 * 탭 줄은 Tab 한 자리(260차 — W3C APG 탭 꼴·리본 탭 꼴): 고른 탭만 tabindex 0, 왼쪽·오른쪽 화살표(끝에서 돌아감)·Home·End는 초점만 옮기고
 * Enter·Space(단추 누르기)로 고른다. 수정 키와 함께 누른 키는 넘긴다(tabKeyTarget — 259차)
 */
export function tabs(pages: { label: string; body: HTMLElement }[], start = 0): { el: HTMLElement; show(i: number): void } {
  const btns = pages.map((p, i) => {
    const b = h('button', { type: 'button', role: 'tab', onclick: () => show(i) }, p.label) as HTMLButtonElement;
    b.addEventListener('keydown', (ev) => {
      const to = tabKeyTarget(ev, i, pages.length);
      if (to < 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      btns[to]!.focus();
    });
    return b;
  });
  const wraps = pages.map((p) => h('div', { class: 'mgr-page', role: 'tabpanel' }, p.body));
  const show = (i: number) => {
    btns.forEach((b, j) => {
      b.classList.toggle('on', i === j);
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
    wraps.forEach((w, j) => (w.hidden = i !== j));
  };
  show(start);
  return { el: h('div', { class: 'mgr-dlg' }, h('div', { class: 'mgr-tabs', role: 'tablist' }, ...btns), ...wraps), show };
}

/** 확인을 거절하는 결과(대화상자를 열어 두고 문구를 보인다) */
export class DialogFail {
  constructor(readonly message: string) {}
}
export const fail = (message: string): DialogFail => new DialogFail(message);

export interface ResultDialogOptions<T> {
  ok?: string;
  cancel?: string | null;
  width?: number;
  /** 확인을 누르면 부른다: 결과(닫음) 또는 fail(문구)(열어 둔다) */
  submit: () => T | DialogFail;
  /** 확인·취소 앞에 둘 단추(누른 뒤 대화상자를 열어 둔다) */
  extra?: { label: string; run: () => void }[];
  /** 확인을 코드에서 누르는 함수를 받는다(대화상자 안 단추가 결과와 함께 닫을 때) */
  bind?: (submit: () => void) => void;
}

/** 결과를 돌려주는 대화상자(취소하거나 닫으면 null). Enter는 확인(여러 줄 칸 제외), Esc는 취소 */
export function resultDialog<T>(title: string, body: HTMLElement, opt: ResultDialogOptions<T>): Promise<T | null> {
  ensureMgrStyle();
  return new Promise((resolve) => {
    let done = false;
    const err = h('div', { class: 'mgr-err', role: 'alert' });
    const wrap = h('div', { class: 'mgr-dlg' }, body, err);
    const submit = () => {
      const r = opt.submit();
      if (r instanceof DialogFail) {
        err.textContent = r.message;
        return;
      }
      done = true;
      back.remove();
      resolve(r);
    };
    guardKeys(wrap);
    wrap.addEventListener('keydown', (ev) => {
      const k = ev as KeyboardEvent;
      if (k.key === 'Enter' && !(k.target instanceof HTMLTextAreaElement) && !(k.target instanceof HTMLButtonElement)) {
        k.preventDefault();
        submit();
      }
    });
    opt.bind?.(submit);
    const buttons: { label: string; primary?: boolean; run?: () => void | boolean }[] = [];
    for (const x of opt.extra ?? []) buttons.push({ label: x.label, run: () => (x.run(), true) });
    if (opt.cancel !== null) buttons.push({ label: opt.cancel ?? '취소', run: () => undefined });
    buttons.push({ label: opt.ok ?? '확인', primary: true, run: () => (submit(), true) });
    const back = dialog(title, wrap, buttons);
    if (opt.width) (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', `min(${opt.width}px, 100%)`);
    const obs = new MutationObserver(() => {
      if (!back.isConnected) {
        obs.disconnect();
        if (!done) resolve(null);
      }
    });
    obs.observe(document.body, { childList: true });
    setTimeout(() => {
      const first = wrap.querySelector('input,select,textarea') as HTMLElement | null;
      first?.focus();
      // 미리 채운 글을 골라 둬 치면 바뀐다(748차 — form과 같다. 전에는 「블록1」 뒤에 붙어 「블록1부품A」가 되었다)
      if (first instanceof HTMLInputElement) first.select();
    });
  });
}

/** 열 머리와 행으로 고르는 목록(한 행 선택). 행을 다시 그릴 때 refresh. fileCols: 도면 글이 드는 열 번호(화면 번역층이 옮기지 않는다 — 104차) */
export function pickList<R>(
  columns: string[],
  cells: (r: R) => string[],
  opt: { onPick?: (r: R | null) => void; onActivate?: (r: R) => void; rowClass?: (r: R) => string; height?: number; fileCols?: readonly number[] } = {},
): { el: HTMLElement; refresh(rows: readonly R[], keep?: (r: R) => boolean): void; selected(): R | null; select(pred: (r: R) => boolean): void } {
  const body = h('tbody');
  const el = h('div', { class: 'mgr-list', style: opt.height ? `max-height:${opt.height}px` : undefined }, h('table', {}, h('thead', {}, h('tr', {}, ...columns.map((c) => h('th', {}, c)))), body));
  let rows: readonly R[] = [];
  let sel = -1;
  const paint = () => {
    [...body.children].forEach((tr, i) => tr.classList.toggle('on', i === sel));
  };
  const api = {
    el,
    refresh(next: readonly R[], keep?: (r: R) => boolean) {
      const prev = sel >= 0 ? rows[sel] : undefined;
      rows = next;
      body.textContent = '';
      sel = -1;
      rows.forEach((r, i) => {
        const tr = h(
          'tr',
          {
            class: opt.rowClass?.(r) ?? '',
            onclick: () => {
              sel = i;
              paint();
              opt.onPick?.(r);
            },
            ondblclick: () => opt.onActivate?.(r),
          },
          ...cells(r).map((c, k) => h('td', { title: c, translate: opt.fileCols?.includes(k) ? 'no' : undefined }, c)),
        );
        body.append(tr);
        if ((keep && keep(r)) || (!keep && prev !== undefined && r === prev)) sel = i;
      });
      paint();
      opt.onPick?.(sel >= 0 ? rows[sel]! : null);
    },
    selected: () => (sel >= 0 ? (rows[sel] ?? null) : null),
    select(pred: (r: R) => boolean) {
      sel = rows.findIndex(pred);
      paint();
      opt.onPick?.(sel >= 0 ? rows[sel]! : null);
      (body.children[sel] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
    },
  };
  return api;
}

/** 단추 */
export function btn(label: string, run: () => void, primary = false): HTMLButtonElement {
  return h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
}

/** 이 브라우저의 보관 값(저장소를 못 쓰거나 가득 차면 이 창만 — 369차부터 prefstore.ts 한 곳, 부르는 곳은 그대로) */
export { prefGet, prefSet } from './prefstore';
