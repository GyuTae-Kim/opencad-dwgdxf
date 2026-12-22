/**
 * 도면층 도구·디자인센터·CAD 표준 화면의 공통 부품: 스타일, 넓은 대화상자, 여러 개 고르는 목록,
 * 도면층을 잠시 보이거나 감추는 화면 표시(도면 자료는 바꾸지 않는다).
 */
import { tableKey } from '../core/model';
import type { App } from './app';
import type { DocState } from './docstate';
import { shortcutKey } from './keys';
import { dialog, h } from './ui/dom';
import { ft } from './filetext';

const STYLE = `
.ltx-dialog{width:min(var(--ltx-w,760px),100%)!important}
.ltx-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ltx-col{display:flex;flex-direction:column;gap:6px;min-width:0}
.ltx-grow{flex:1 1 0;min-width:0}
.ltx-h{font-weight:600;color:var(--text-dim);font-size:11.5px;margin:2px 0}
.ltx-list{border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);overflow:auto;min-height:120px;max-height:260px;user-select:none}
.ltx-list .it{display:flex;align-items:center;gap:6px;padding:2px 8px;cursor:default;white-space:nowrap}
.ltx-list .it:hover{background:var(--bg-hover)}
.ltx-list .it.sel{background:var(--bg-active);color:#fff}
.ltx-list:focus .it.act{outline:2px solid var(--accent);outline-offset:-2px}
.ltx-list .it.dim{color:var(--text-faint)}
.ltx-list .it .sw{display:inline-block;width:10px;height:10px;border:1px solid rgba(0,0,0,.4);border-radius:2px;flex:none}
.ltx-list .it .tag{margin-left:auto;color:var(--text-faint);font-size:11px}
.ltx-list .it.sel .tag{color:#dfe8f5}
.ltx-input{background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;padding:4px 6px;font:inherit;min-width:0}
.ltx-btn{height:26px;min-height:min-content;padding:0 10px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-ribbon);color:var(--text);font:inherit;cursor:pointer;white-space:nowrap}
.ltx-btn:hover:not(:disabled){background:var(--bg-hover)}
.ltx-btn:disabled{opacity:.45;cursor:default}
.ltx-table{width:100%;border-collapse:collapse;font-size:12px}
.ltx-table th{overflow-wrap:normal;text-align:left;font-weight:600;color:var(--text-dim);padding:3px 6px;border-bottom:1px solid var(--border-soft);position:sticky;top:0;background:var(--bg-input)}
.ltx-table td{padding:2px 6px;white-space:nowrap}
.ltx-table tr.sel td{background:var(--bg-active);color:#fff}
.ltx-table tr:hover td{background:var(--bg-hover)}
.ltx-note{color:var(--text-dim);font-size:11.5px;line-height:1.5}
.ltx-check{display:flex;align-items:center;gap:6px}
.ltx-box{border:1px solid var(--border-soft);border-radius:4px;padding:6px 8px;background:var(--bg-input);min-height:40px;overflow:auto}
.ltx-pass{pointer-events:none;background:transparent!important;justify-content:flex-start!important;align-items:flex-start!important;padding-top:80px!important}
.ltx-pass .dialog{pointer-events:auto}
`;

export function ensureLtStyle(): void {
  if (document.getElementById('ltx-style')) return;
  const s = document.createElement('style');
  s.id = 'ltx-style';
  s.textContent = STYLE;
  document.head.append(s);
}

/** 입력 칸의 키가 도면 단축키로 새지 않게 */
export function guardKeys(el: HTMLElement): void {
  el.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key !== 'Escape') ev.stopPropagation();
  });
}

export interface WideDialog {
  back: HTMLDivElement;
  box: HTMLDivElement;
  /** 닫히면 끝나는 약속(고른 단추 값) */
  closed: Promise<string | null>;
  close(): void;
}

/**
 * 넓은 대화상자. buttons의 value가 결과로 돌아온다(닫기 단추·Esc·바깥 누르기는 null).
 * passThrough면 바깥이 어둡지 않고 도면을 확대·초점이동할 수 있다(도면층 탐색).
 */
export function wideDialog(title: string, body: Node, buttons: { label: string; value: string; primary?: boolean; keep?: () => boolean }[], width = 760, passThrough = false): WideDialog {
  ensureLtStyle();
  let result: string | null = null;
  const back = dialog(
    title,
    body,
    buttons.map((b) => ({
      label: b.label,
      primary: b.primary,
      run: () => {
        if (b.keep?.()) return true;
        result = b.value;
        return undefined;
      },
    })),
  );
  const box = back.querySelector('.dialog') as HTMLDivElement;
  box.classList.add('ltx-dialog');
  box.style.setProperty('--ltx-w', `${width}px`);
  if (passThrough) back.classList.add('ltx-pass');
  guardKeys(box);
  const closed = new Promise<string | null>((resolve) => {
    const obs = new MutationObserver(() => {
      if (!back.isConnected) {
        obs.disconnect();
        resolve(result);
      }
    });
    obs.observe(document.body, { childList: true });
  });
  return { back, box, closed, close: () => back.remove() };
}

export interface ListItem {
  key: string;
  label: string;
  /** 오른쪽 작은 글 */
  tag?: string;
  /** tag가 도면에서 온 글(설명·파일 이름) — 화면 번역층이 옮기지 않는다 */
  fileTag?: boolean;
  /** 색 견본(CSS 색) */
  swatch?: string;
  dim?: boolean;
  /** 풍선 도움말(없으면 label). 도면 글은 ft()로 감싼다 */
  title?: string;
}

/** 목록마다 다른 항목 id 접두어 번호(575차 — 한 상자에 같은 도면층 이름을 보이는 목록 둘(도면층 변환 「변환 시작」·「변환 대상」)이 있어도 문서 안 id가 겹치지 않게) */
let listSeq = 0;
/** 키보드 고름의 「그냥 누름」(Shift·Ctrl 없음) */
const NO_MODS = { shiftKey: false, ctrlKey: false, metaKey: false };

/**
 * 여러 개 고르는 목록(클릭·Ctrl·Shift). 더블클릭과 오른쪽 클릭을 알린다.
 * 키보드(575차 — W3C APG listbox, WCAG 2.1.1: 전에는 Tab으로 닿아도 Ctrl/⌘+A 말고는 키가 없어 키보드로 항목을 고를 수 없었다 — 573차 디자인센터 내용 목록 꼴):
 * 활성 항목(aria-activedescendant — 항목마다 id)을 ↑↓·Home·End로 옮긴다(끝에서 돌지 않음). 여러 개 고르기는 활성만 옮기고, Space는 활성 항목 고름 바꿈
 * (Ctrl+누름과 같은 일 — Shift+Space는 범위)·Shift+↑↓는 anchor부터 범위(Shift+누름과 같은 일)·Ctrl/⌘+A는 모두. 하나 고르기는 ↑↓·Home·End가 고름도 함께
 * 옮긴다(APG — 고름이 초점을 따름; Space·Shift 범위·Ctrl+A 없음). Enter는 onActivate가 있을 때만 받아 더블클릭과 같은 일(하나 고르기는 활성이 안 골라져 있으면
 * 누름처럼 먼저 고름 — 여러 개 고르기의 onActivate(그룹 필터·필터 삭제)는 그 열쇠 하나만 옮겨 고름을 읽지 않으므로 고름 그대로). Alt와 함께·Ctrl/⌘ 화살표는 넘김.
 * 키보드 길의 onChange는 고름이 바뀔 때만(마우스 누름은 전처럼 늘).
 */
export class PickList {
  readonly el: HTMLDivElement;
  private items: ListItem[] = [];
  readonly selected = new Set<string>();
  private anchor = -1;
  /** 활성 항목 열쇠(키보드 커서 — 다시 그려도 같은 열쇠면 그대로, 없어지면 지움 — 575차) */
  private active: string | null = null;
  /** 열쇠 → 항목 id(다시 그려도 같은 열쇠면 같은 id; 열쇠에 빈칸이 들 수 있어 번호 — IDREF는 빈칸으로 나뉨) */
  private readonly optIds = new Map<string, string>();
  private readonly idPrefix = `ltx-opt-${++listSeq}-`;
  onChange: (() => void) | null = null;
  onActivate: ((key: string) => void) | null = null;
  onContext: ((ev: MouseEvent) => void) | null = null;

  constructor(
    label: string,
    private readonly multi = true,
  ) {
    ensureLtStyle();
    this.el = h('div', { class: 'ltx-list', role: 'listbox', 'aria-label': label, 'aria-multiselectable': multi ? 'true' : 'false', tabindex: 0 });
    this.el.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      this.onContext?.(ev);
    });
    this.el.addEventListener('keydown', (ev) => this.onKey(ev));
    // 초점이 오면 활성 항목이 없을 때 첫 고른 항목(없으면 첫 항목)을 활성으로 — 고름은 그대로(하나 고르기도: 도면층으로 복사는 고름이 입력 칸 글을 바꾼다)
    this.el.addEventListener('focus', () => {
      if (this.active === null && this.items.length) this.setActive(this.startIndex());
    });
  }

  setItems(items: ListItem[]): void {
    this.items = items;
    const keys = new Set(items.map((i) => i.key));
    for (const k of [...this.selected]) if (!keys.has(k)) this.selected.delete(k);
    // 다시 그린 뒤 활성 항목 열쇠가 남으면 그대로(render — 스크롤하지 않음), 없으면 지움(575차)
    if (this.active !== null && !keys.has(this.active)) this.active = null;
    this.render();
  }

  get keys(): string[] {
    return this.items.map((i) => i.key);
  }

  selection(): string[] {
    return this.items.filter((i) => this.selected.has(i.key)).map((i) => i.key);
  }

  setSelection(keys: Iterable<string>, notify = true): void {
    this.selected.clear();
    for (const k of keys) if (this.items.some((i) => i.key === k)) this.selected.add(k);
    this.render();
    if (notify) this.onChange?.();
  }

  /**
   * 항목 고름(누름·키보드 같은 길): 그냥은 그것만·Ctrl/⌘는 바꿈·Shift는 anchor부터 범위(여러 개 고르기). 고른 항목은 활성도(575차 — 누름도 키보드 커서를 그 항목으로).
   * always면 늘 알리고(마우스 — 전과 같음), 아니면 고름이 바뀔 때만(키보드)
   */
  private click(i: number, ev: Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>, always = true): void {
    const before = always ? '' : JSON.stringify(this.selection());
    const key = this.items[i]!.key;
    if (this.multi && ev.shiftKey && this.anchor >= 0) {
      const [a, b] = this.anchor < i ? [this.anchor, i] : [i, this.anchor];
      if (!(ev.ctrlKey || ev.metaKey)) this.selected.clear();
      for (let k = a; k <= b; k++) this.selected.add(this.items[k]!.key);
    } else if (this.multi && (ev.ctrlKey || ev.metaKey)) {
      if (this.selected.has(key)) this.selected.delete(key);
      else this.selected.add(key);
      this.anchor = i;
    } else {
      this.selected.clear();
      this.selected.add(key);
      this.anchor = i;
    }
    this.active = key;
    this.render();
    this.setActive(i);
    if (always || JSON.stringify(this.selection()) !== before) this.onChange?.();
  }

  /** 키보드(575차 — 클래스 설명) */
  private onKey(ev: KeyboardEvent): void {
    const n = this.items.length;
    if (ev.altKey || !n) return;
    // 한글·키릴 자판은 같은 자리의 키(377차 — shortcutKey)
    if ((ev.ctrlKey || ev.metaKey) && shortcutKey(ev) === 'a') {
      if (!this.multi) return;
      ev.preventDefault();
      this.setSelection(this.items.map((i) => i.key));
      return;
    }
    const cur = this.active === null ? -1 : this.items.findIndex((x) => x.key === this.active);
    if (ev.key === 'Enter') {
      if (cur < 0 || !this.onActivate) return;
      ev.preventDefault();
      const key = this.items[cur]!.key;
      if (!this.multi && !this.selected.has(key)) this.click(cur, NO_MODS, false);
      this.onActivate(key);
      return;
    }
    if (ev.key === ' ') {
      if (!this.multi) return;
      ev.preventDefault();
      this.click(cur < 0 ? this.startIndex() : cur, { shiftKey: ev.shiftKey, ctrlKey: !ev.shiftKey, metaKey: false }, false);
      return;
    }
    if (ev.ctrlKey || ev.metaKey) return;
    let to: number;
    switch (ev.key) {
      case 'ArrowDown':
        to = cur + 1;
        break;
      case 'ArrowUp':
        to = cur - 1;
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = n - 1;
        break;
      default:
        return;
    }
    ev.preventDefault();
    if (cur < 0 && ev.key !== 'Home' && ev.key !== 'End') to = this.startIndex();
    to = Math.max(0, Math.min(n - 1, to));
    if (!this.multi) this.click(to, NO_MODS, false);
    else if (ev.shiftKey) {
      if (this.anchor < 0) this.anchor = cur < 0 ? to : cur;
      this.click(to, { shiftKey: true, ctrlKey: false, metaKey: false }, false);
    } else this.setActive(to);
  }

  /** 초점이 처음 올 때·활성 항목이 없을 때 시작 자리: 첫 고른 항목, 없으면 첫 항목(APG listbox) */
  private startIndex(): number {
    return Math.max(0, this.items.findIndex((x) => this.selected.has(x.key)));
  }

  private optId(key: string): string {
    let id = this.optIds.get(key);
    if (!id) this.optIds.set(key, (id = `${this.idPrefix}${this.optIds.size + 1}`));
    return id;
  }

  /** 활성 항목을 i번째로(-1이면 지움): 모양(class act — 목록에 초점이 있을 때 outline)·aria-activedescendant·보이게 스크롤(scroll이면 — 573차 꼴) */
  private setActive(i: number, scroll = true): void {
    const el = this.items[i] ? this.el.children[i] : undefined;
    this.active = el ? this.items[i]!.key : null;
    for (const old of this.el.querySelectorAll('.act')) if (old !== el) old.classList.remove('act');
    if (el) {
      el.classList.add('act');
      this.el.setAttribute('aria-activedescendant', el.id);
      if (scroll) el.scrollIntoView?.({ block: 'nearest' });
    } else this.el.removeAttribute('aria-activedescendant');
  }

  render(): void {
    this.el.replaceChildren(
      ...this.items.map((it, i) => {
        const row = h(
          'div',
          // label은 늘 도면에서 온 이름(도면층·도면층 상태·필터·표준 파일) — 화면 번역층이 옮기지 않는다(104차). id는 활성 항목(aria-activedescendant)이 가리키는 이름표(575차)
          { class: `it${this.selected.has(it.key) ? ' sel' : ''}${it.dim ? ' dim' : ''}`, id: this.optId(it.key), role: 'option', 'aria-selected': this.selected.has(it.key) ? 'true' : 'false', title: it.title ?? ft(it.label) },
          it.swatch ? h('span', { class: 'sw', style: `background:${it.swatch}` }) : null,
          h('span', { translate: 'no' }, it.label),
          it.tag ? h('span', { class: 'tag', translate: it.fileTag ? 'no' : undefined }, it.tag) : null,
        );
        row.addEventListener('mousedown', (ev) => {
          if (ev.button === 2 && this.selected.has(it.key)) return;
          if (ev.button === 0 || ev.button === 2) this.click(i, ev);
        });
        row.addEventListener('dblclick', () => this.onActivate?.(it.key));
        return row;
      }),
    );
    // 다시 그린 뒤 활성 항목 그대로(같은 열쇠 — 스크롤하지 않음, 575차)
    this.setActive(this.active === null ? -1 : this.items.findIndex((x) => x.key === this.active), false);
  }
}

/**
 * 도면층을 잠시 보이거나 감추는 화면 표시(LAYWALK·LAYTRANS "선택 시 도면층 내용 표시").
 * 도면의 도면층 표는 바꾸지 않고 화면 상태(DocState.layers)만 바꾼다. restore()로 원래대로.
 */
export class TempLayerView {
  private readonly saved = new Map<string, { on: boolean; frozen: boolean }>();
  private visible: Set<string> | null = null;

  constructor(
    private readonly app: App,
    private readonly st: DocState,
  ) {}

  /** 보일 도면층(대문자 이름). null이면 원래대로 */
  show(keys: ReadonlySet<string> | null): void {
    this.visible = keys ? new Set(keys) : null;
    this.apply();
  }

  /** 도면 편집(소거 등)으로 화면 상태가 다시 맞춰진 뒤 다시 적용 */
  apply(): void {
    const st = this.st;
    if (!this.visible) {
      this.restore();
      return;
    }
    for (const [k, l] of st.layers) {
      if (!this.saved.has(k)) this.saved.set(k, { on: l.on, frozen: l.frozen });
      const show = this.visible.has(tableKey(k));
      l.on = show;
      l.frozen = show ? false : this.saved.get(k)!.frozen;
    }
    this.refresh();
  }

  restore(): void {
    for (const [k, s] of this.saved) {
      const l = this.st.layers.get(k);
      if (!l) continue;
      l.on = s.on;
      l.frozen = s.frozen;
    }
    this.saved.clear();
    this.visible = null;
    this.refresh();
  }

  /** 원래(저장한) 상태를 잊는다: 지금 화면 상태가 도면과 같아졌을 때(편집으로 다시 맞춘 뒤) */
  forget(): void {
    this.saved.clear();
  }

  private refresh(): void {
    this.st.touchLayers();
    this.app.view.requestRender();
  }
}
