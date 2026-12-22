/**
 * 디자인센터(ADCENTER·ADC·DC, ADCCLOSE): 열린 도면과 사용자가 고른 DWG·DXF·DWS·DWT 파일(여러 개)의
 * 블록·치수 스타일·도면층·배치·선종류·다중 지시선 스타일·테이블 스타일·문자 스타일을 트리로 보이고, 고른 항목을 지금 도면에 넣는다.
 *
 * - 블록: 삽입점을 지정해 삽입(축척(S)·회전(R), 블록 단위가 다르면 단위 축척). 정의만 추가할 수도 있다.
 * - 나머지: 정의를 복사한다(쓰는 선종류·문자 스타일·중첩 블록이 함께 온다). 이름이 이미 있으면 이 도면의 정의를 두고 알린다.
 * - 한 번의 추가·삽입이 명령 취소 한 단계다. 파일은 이 브라우저 안에서만 읽고 이 세션 동안 "사용 내역"에 남는다.
 * - 폴더 탭은 없다(브라우저가 디스크 폴더를 탐색할 수 없다). 외부 참조 부착은 하지 않는다.
 */
import type { AttribEntity, CadDocument, InsertEntity, Layer } from '../core/model';
import { entityDefaults, tableKey } from '../core/model';
import { formatLength, numberAngleDegrees, unitSettings, valueText } from '../core/units';
import { DEF_KIND_LABEL, type DefKind, DefinitionCopier, listDefinitions, mleaderStyles } from '../edit/layertools/clone';
import { colorLabel, lineweightLabel } from '../edit/layertools/standards';
import { listTableStyles } from '../edit/table/style';
import { INSUNITS_MM } from '../edit/util/calc';
import type { App, CommandContext } from './app';
import { makeAttribs } from './blocks';
import { styleVars } from './dimstyle';
import { blockGeometry, drawGeometry } from './blockpreview';
import { addEntities, currentProps } from './draw';
import { type LoadedDrawing, loadedDrawings, onLoadedDrawingsChange, pickAndReadDrawings } from './drawingfiles';
import { ensureLtStyle, guardKeys } from './layertools-ui';
import { shortcutKey } from './keys';
import { layerSwatch } from './laywalk';
import { Ghost } from './modify';
import type { Affine } from './modify';
import { closeOnBack, form, h, holdDrag, printing, showMenu, tabKeyTarget, visibleInterval } from './ui/dom';
import { icon } from './ui/icons';
import { ft } from './filetext';
import { uiText } from './i18n-text';
import { paperSizeText } from './papers';
import { typedDirection } from './ucs';

/*
 * 562차: 설명의 스타일 값 수 글(valueText — 563차부터 core/units.ts, MLEADERSTYLE 관리자 설명과 함께 씀)은 같은 값을 보이는 그 스타일 관리자와
 * 같은 꼴(소수 digits째에서 자르고 꼬리 0을 뺌 — 문자 스타일 높이 칸·치수 스타일 관리자·다중 지시선 스타일 관리자 6, 테이블 스타일 관리자 4).
 * 관리자들처럼 도면 단위(LUNITS·LUPREC)는 따르지 않는다.
 */

const STYLE = `
.dc-panel{position:fixed;right:12px;top:120px;width:min(700px,calc(100vw - 24px));height:min(480px,calc(100vh - 140px));z-index:60;display:flex;flex-direction:column;
 border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 10px 32px rgba(0,0,0,.45);color:var(--text);font-size:12px;min-width:360px;min-height:260px;resize:both;overflow:hidden}
.dc-head{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid var(--border);cursor:move;user-select:none}
.dc-head .t{font-weight:600}
.dc-head .sp{flex:1}
.dc-tabs{display:flex;gap:2px;padding:4px 8px 0;border-bottom:1px solid var(--border)}
.dc-tabs button{border:0;border-bottom:2px solid transparent;background:transparent;color:var(--text-dim);padding:4px 10px;font:inherit;cursor:pointer}
.dc-tabs button.on{color:var(--text);border-bottom-color:var(--accent)}
.dc-main{flex:1;display:flex;min-height:0}
.dc-tree{width:210px;flex:none;overflow:auto;border-right:1px solid var(--border);padding:4px 0;user-select:none}
.dc-tree .n{display:flex;align-items:center;gap:4px;padding:2px 6px;white-space:nowrap;cursor:default}
.dc-tree .n:hover{background:var(--bg-hover)}
.dc-tree .n.on{background:var(--bg-active);color:#fff}
.dc-tree .n .c{color:var(--text-faint);margin-left:auto;font-size:11px}
.dc-tree .n.on .c{color:#dfe8f5}
.dc-tree .k{padding-left:22px}
.dc-tree .tw{width:12px;text-align:center;color:var(--text-dim)}
.dc-right{flex:1;display:flex;flex-direction:column;min-width:0}
.dc-content{flex:1;overflow:auto;padding:6px;display:flex;flex-wrap:wrap;align-content:flex-start;gap:4px;user-select:none}
.dc-content.rows{flex-direction:column;flex-wrap:nowrap;gap:0}
.dc-item{display:flex;flex-direction:column;align-items:center;width:84px;padding:4px;border-radius:4px;cursor:default;border:1px solid transparent}
.dc-item canvas{width:72px;height:56px;background:var(--canvas-model);border-radius:3px}
.dc-item span{max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}
.dc-row{display:flex;align-items:center;gap:6px;padding:2px 6px;border-radius:3px;cursor:default;white-space:nowrap}
.dc-row .sw{display:inline-block;width:10px;height:10px;border:1px solid rgba(0,0,0,.4);border-radius:2px}
.dc-row .d{color:var(--text-faint);margin-left:auto;padding-left:12px;overflow:hidden;text-overflow:ellipsis}
.dc-item:hover,.dc-row:hover{background:var(--bg-hover)}
.dc-item.sel,.dc-row.sel{background:var(--bg-active);color:#fff}
.dc-row.sel .d{color:#dfe8f5}
.dc-content:focus .act{outline:2px solid var(--accent);outline-offset:-2px}
.dc-bottom{display:flex;gap:8px;padding:6px;border-top:1px solid var(--border);align-items:stretch;height:118px;flex:none}
.dc-bottom canvas{width:140px;height:104px;background:var(--canvas-model);border-radius:4px;flex:none}
.dc-desc{flex:1;overflow:auto;color:var(--text-dim);line-height:1.5}
.dc-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px;border-top:1px solid var(--border)}
.dc-foot .st{flex:1 1 200px;color:var(--text-dim);overflow-wrap:anywhere}
.dc-foot .st + .btn{margin-left:auto}
.dc-empty{color:var(--text-faint);padding:12px}
`;

function ensureStyle(): void {
  ensureLtStyle();
  if (document.getElementById('dc-style')) return;
  const s = document.createElement('style');
  s.id = 'dc-style';
  s.textContent = STYLE;
  document.head.append(s);
}

/** 트리 순서(AutoCAD 디자인센터와 같은 가나다·알파벳 순서의 종류) */
const KIND_ORDER: DefKind[] = ['block', 'dimStyle', 'layer', 'layout', 'linetype', 'mleaderStyle', 'tableStyle', 'textStyle'];

interface Source {
  key: string;
  label: string;
  doc: CadDocument;
  open: boolean;
}

/** 디자인센터가 ADCADD에 넘기는 일 */
interface Pending {
  doc: CadDocument;
  label: string;
  kind: DefKind;
  names: string[];
  insert: boolean;
}
let pending: Pending | null = null;
let panel: DesignCenter | null = null;

let resizeWatched = false;
/** 창 크기가 바뀌면 머리를 끌어 옮긴 디자인센터를 끌기와 같은 한계로 새 창 안에 둔다(375차 — 블록 팔레트와 같은 꼴, 듣개는 처음 열 때 하나) */
function watchResize(): void {
  if (resizeWatched) return;
  resizeWatched = true;
  window.addEventListener('resize', () => panel?.keepInWindow());
}

/**
 * 블록 미리보기 선 색: 미리보기 바탕이 도면 바탕(--canvas-model — 테마와 상관없음, INSERT·참조 편집 미리보기 꼴)이라 밝은 고정 색(406차 — 전에는
 * 그릴 때 읽은 --text로 테마 바탕(--bg-input) 위에 그려, 연 채 테마가 바뀌면 바탕만 바뀌어 선이 안 보였다(대비 약 1.0~1.2))
 */
const PREVIEW_INK = '#e8ebf0';

class DesignCenter {
  readonly el: HTMLDivElement;
  private tab: 'open' | 'history' = 'open';
  private readonly treeEl: HTMLDivElement;
  private readonly contentEl: HTMLDivElement;
  private readonly previewCanvas: HTMLCanvasElement;
  private readonly descEl: HTMLDivElement;
  private readonly statusEl: HTMLSpanElement;
  private readonly addBtn: HTMLButtonElement;
  private readonly insertBtn: HTMLButtonElement;
  private readonly tabBtns: Record<'open' | 'history', HTMLButtonElement>;
  private cur: { source: string; kind: DefKind } | null = null;
  private readonly expanded = new Set<string>();
  /** 원본 열쇠 → 이름(같은 파일을 다시 읽었을 때 따라가기) */
  private readonly labels = new Map<string, string>();
  private items: string[] = [];
  private readonly sel = new Set<string>();
  private anchor = -1;
  /** 내용 목록 활성 항목(573차 — 키보드 커서, aria-activedescendant): 이름이라 다시 그려도 같은 항목, 없어지면 지움 */
  private active: string | null = null;
  /** 항목 이름 → 요소 id(573차 — 다시 그려도 같은 이름이면 같은 id; 이름에 빈칸이 있어도 IDREF가 갈리지 않게 번호) */
  private readonly optIds = new Map<string, string>();
  /** 나무에 보이는 줄(그린 차례 — 키보드 옮김·다시 그린 뒤 같은 줄로 초점, 572차): key는 도면 열쇠(종류 줄은 `도면 열쇠|종류`), act는 누름과 같은 일 */
  private treeRows: { el: HTMLElement; key: string; level: 1 | 2; open: boolean; act: () => void; parent?: HTMLElement }[] = [];
  private sig = '';
  /** 800 ms 다시 보기 시계를 끄는 함수(394차 — 보이는 동안만 돈다) */
  private stopPoll: () => void = () => {};
  private thumbJob = 0;
  private readonly unlisten: () => void;
  /** 뒤로 단추 감시자를 거두는 것(398차) */
  private readonly offBack: () => void;

  constructor(private readonly app: App) {
    ensureStyle();
    const btn = (label: string, title: string, run: () => void) => {
      const b = h('button', { class: 'ltx-btn', type: 'button', title }, label) as HTMLButtonElement;
      b.addEventListener('click', run);
      return b;
    };
    const close = h('button', { class: 'icon-btn', title: '닫기 (ADCCLOSE)', 'aria-label': '디자인센터 닫기', html: icon('close2') });
    close.addEventListener('click', () => this.close());
    // 창 제목은 머리글(454차 — WCAG 1.3.1: 굵은 보이는 제목이 머리글 목록에 없었다; 공용 대화 상자 h2와 같은 단계, 요소·CSS 그대로)
    const head = h('div', { class: 'dc-head' }, h('span', { class: 't', role: 'heading', 'aria-level': 2 }, '디자인센터'), h('span', { class: 'sp' }), btn('로드(L)...', 'DWG·DXF·DWS·DWT 파일을 골라 사용 내역에 넣습니다', () => void this.load()), close);
    this.tabBtns = {
      open: h('button', { type: 'button', role: 'tab' }, '열린 도면') as HTMLButtonElement,
      history: h('button', { type: 'button', role: 'tab' }, '사용 내역') as HTMLButtonElement,
    };
    this.tabBtns.open.addEventListener('click', () => this.setTab('open'));
    this.tabBtns.history.addEventListener('click', () => this.setTab('history'));
    // 탭 줄은 Tab 한 자리(260차 — W3C APG 탭 꼴·리본 탭 꼴, 고른 탭·tabindex는 markTab): 왼쪽·오른쪽 화살표(끝에서 돌아감)·Home·End는 초점만 옮기고
    // Enter·Space(단추 누르기)로 고른다(수정 키와 함께면 넘김 — tabKeyTarget). 탭 위 Enter는 탭 고르기만 — 패널의 Enter(고른 항목 넣기)로 넘기지 않는다
    const order = [this.tabBtns.open, this.tabBtns.history];
    order.forEach((b, i) =>
      b.addEventListener('keydown', (ev) => {
        const to = tabKeyTarget(ev, i, order.length);
        if (to >= 0) {
          ev.preventDefault();
          ev.stopPropagation();
          order[to]!.focus();
        } else if (ev.key === 'Enter') ev.stopPropagation();
      }),
    );
    this.treeEl = h('div', { class: 'dc-tree', role: 'tree', 'aria-label': '도면과 종류' });
    this.treeEl.addEventListener('keydown', (ev) => this.treeKey(ev));
    this.contentEl = h('div', { class: 'dc-content', role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': '내용', tabindex: 0 });
    this.contentEl.addEventListener('keydown', (ev) => this.contentKey(ev));
    // 목록에 초점이 오면 활성 항목이 없을 때 첫 고른 항목(없으면 첫 항목)을 활성으로 — 고름은 그대로(573차, APG 여러 개 고르기 listbox). 누름은 누른 항목이 먼저 활성
    this.contentEl.addEventListener('focus', () => {
      if (this.active === null && this.items.length) this.setActive(this.startIndex());
    });
    this.previewCanvas = h('canvas', { 'aria-label': '미리보기' }) as HTMLCanvasElement;
    this.descEl = h('div', { class: 'dc-desc' });
    this.statusEl = h('span', { class: 'st' });
    this.addBtn = btn('도면에 추가(A)', '고른 정의를 지금 도면에 추가합니다', () => this.act(false));
    this.insertBtn = btn('삽입(I)...', '고른 블록을 삽입점을 지정해 넣습니다', () => this.act(true));
    this.el = h(
      'div',
      { class: 'dc-panel', role: 'dialog', 'aria-label': '디자인센터' },
      head,
      h('div', { class: 'dc-tabs', role: 'tablist' }, this.tabBtns.open, this.tabBtns.history),
      h('div', { class: 'dc-main' }, this.treeEl, h('div', { class: 'dc-right' }, this.contentEl, h('div', { class: 'dc-bottom' }, this.previewCanvas, this.descEl))),
      h('div', { class: 'dc-foot' }, this.statusEl, this.insertBtn, this.addBtn),
    );
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'wheel', 'contextmenu']) this.el.addEventListener(t, (ev) => ev.stopPropagation());
    guardKeys(this.el);
    this.el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') this.close();
      else if (ev.key === 'Enter' && this.sel.size) this.act(this.cur?.kind === 'block');
    });
    this.contentEl.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (!this.cur || !this.sel.size) return;
      const blk = this.cur.kind === 'block';
      showMenu(ev.clientX, ev.clientY, [
        ...(blk ? [{ label: '블록 삽입(I)...', disabled: this.sel.size !== 1, run: () => this.act(true) }] : []),
        { label: blk ? '정의만 추가(D)' : `${DEF_KIND_LABEL[this.cur.kind]} 추가(A)`, run: () => this.act(false) },
      ]);
    });
    this.dragHead(head);
    watchResize();
    this.unlisten = onLoadedDrawingsChange(() => this.refresh());
    document.body.append(this.el);
    // 뒤로 단추(398차)는 창의 Esc와 같게 닫는다
    this.offBack = closeOnBack(() => this.close());
    this.setTab(app.docs.length ? 'open' : 'history');
    this.stopPoll = visibleInterval(() => this.poll(), 800);
  }

  private dragHead(head: HTMLElement): void {
    head.addEventListener('pointerdown', (ev) => {
      // 왼쪽(손가락·펜 끝)만(409차 — 오른쪽·가운데·펜 옆 단추로도 창을 끌었다)
      if (ev.button !== 0 || (ev.target as HTMLElement).closest('button')) return;
      const r = this.el.getBoundingClientRect();
      const dx = ev.clientX - r.left;
      const dy = ev.clientY - r.top;
      // 떼기·취소에서 끝나고, 누른 채 탭이 숨어도 끝난다(485차 — 전에는 떼기만 보아 취소·숨김 뒤 단추 없이 머리 위를 지나면 창이 커서를 따라다녔다)
      holdDrag(head, ev, (e) => {
        this.el.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dx))}px`;
        this.el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy))}px`;
        this.el.style.right = 'auto';
      });
    });
    // 끌지 않는 대안(390차 — WCAG 2.5.7 끌기 동작): 머리를 두 번 누르면 창을 반대쪽(오른쪽 ↔ 왼쪽)으로 — AutoCAD 팔레트 제목 막대 두 번 누르기 꼴
    head.addEventListener('dblclick', (ev) => {
      if ((ev.target as HTMLElement).closest('button')) return;
      const r = this.el.getBoundingClientRect();
      const left = r.left + r.width / 2 > window.innerWidth / 2 ? 8 : window.innerWidth - r.width - 8;
      this.el.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, left))}px`;
      this.el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, r.top))}px`;
      this.el.style.right = 'auto';
    });
  }

  /** 끌어 옮긴 자리(style.left·top)를 지금 창 안으로 — 끌기(dragHead)와 같은 한계. 옮기지 않았으면 CSS 자리(right·top) 그대로. 인쇄 중(388차)에는 그대로 */
  keepInWindow(): void {
    const s = this.el.style;
    if (!s.left || printing()) return;
    s.left = `${Math.max(0, Math.min(window.innerWidth - 80, parseFloat(s.left) || 0))}px`;
    s.top = `${Math.max(0, Math.min(window.innerHeight - 40, parseFloat(s.top) || 0))}px`;
  }

  close(): void {
    this.stopPoll();
    this.unlisten();
    this.offBack();
    this.el.remove();
    if (panel === this) panel = null;
  }

  focus(): void {
    this.refresh();
    this.contentEl.focus();
  }

  private sources(): Source[] {
    if (this.tab === 'open') return this.app.docs.map((st) => ({ key: `open:${st.docId}`, label: st.name, doc: st.doc, open: true }));
    return loadedDrawings().map((d: LoadedDrawing) => ({ key: `file:${d.serial}`, label: d.name, doc: d.doc, open: false }));
  }

  private signature(): string {
    return `${this.tab}|${this.app.docs.map((d) => `${d.docId}:${d.gen}`).join(',')}|${this.app.active?.docId ?? ''}|${loadedDrawings().map((d) => d.serial).join(',')}`;
  }

  private poll(): void {
    if (this.signature() !== this.sig) this.refresh();
  }

  /** 고른 탭 표시: 모양(class on)·화면 읽기 상태(aria-selected — 260차)·Tab 차례(고른 탭만 tabindex 0) */
  private markTab(t: 'open' | 'history'): void {
    for (const [k, b] of Object.entries(this.tabBtns) as ['open' | 'history', HTMLButtonElement][]) {
      b.classList.toggle('on', k === t);
      b.setAttribute('aria-selected', String(k === t));
      b.tabIndex = k === t ? 0 : -1;
    }
  }

  private setTab(t: 'open' | 'history'): void {
    this.tab = t;
    this.markTab(t);
    this.cur = null;
    const first = this.sources()[0];
    if (first) {
      this.expanded.add(first.key);
      this.cur = { source: first.key, kind: 'block' };
    }
    this.refresh();
  }

  private async load(): Promise<void> {
    const got = await pickAndReadDrawings(this.app, (t, c) => this.app.cmd.print(t, c));
    if (!got.length) return;
    this.tab = 'history';
    const src = `file:${got[0]!.serial}`;
    this.expanded.add(src);
    this.cur = { source: src, kind: 'block' };
    this.markTab('history');
    this.refresh();
  }

  refresh(): void {
    this.sig = this.signature();
    const sources = this.sources();
    // 같은 파일을 다시 읽어 열쇠가 바뀌었으면 그 파일을 따라간다
    for (const k of [...this.expanded]) {
      if (sources.some((s) => s.key === k)) continue;
      this.expanded.delete(k);
      const label = this.labels.get(k);
      const same = label ? sources.find((s) => s.label === label) : undefined;
      if (same) this.expanded.add(same.key);
    }
    if (this.cur && !sources.some((s) => s.key === this.cur!.source)) {
      const label = this.labels.get(this.cur.source);
      const same = label ? sources.find((s) => s.label === label) : undefined;
      this.cur = same ? { source: same.key, kind: this.cur.kind } : null;
    }
    for (const s of sources) this.labels.set(s.key, s.label);
    this.renderTree(sources);
    this.renderContent(sources);
  }

  private renderTree(sources: Source[]): void {
    // 다시 그리기 전 초점 줄(572차): 초점이 나무 줄에 있었으면 다시 그린 같은 열쇠 줄로 돌려준다(없어졌으면 Tab 자리 줄) — 전에는 replaceChildren이 초점 줄을 떼어 초점을 잃었다
    const had = document.activeElement;
    const focusKey = had && this.treeEl.contains(had) ? (this.treeRows.find((r) => r.el === had)?.key ?? '') : null;
    this.treeRows = [];
    const rows = this.treeRows;
    if (!sources.length) {
      this.treeEl.replaceChildren(h('div', { class: 'dc-empty' }, this.tab === 'open' ? '열린 도면이 없습니다.' : '로드(L)로 도면 파일을 고르십시오.'));
      return;
    }
    for (const s of sources) {
      const open = this.expanded.has(s.key);
      const active = s.open && this.app.active?.doc === s.doc;
      // aria-level: 평평한 나무 — 도면 1, 그 밑 종류 2(들여쓰기를 화면 낭독기에도 — 428차, WCAG 1.3.1)
      const n = h('div', { class: 'n', role: 'treeitem', 'aria-level': 1, 'aria-expanded': open ? 'true' : 'false', title: ft(s.label) }, h('span', { class: 'tw' }, open ? '▾' : '▸'), h('span', {}, `${ft(s.label)}${active ? ' (현재)' : ''}`));
      const toggle = () => {
        if (open) this.expanded.delete(s.key);
        else this.expanded.add(s.key);
        this.refresh();
      };
      n.addEventListener('click', toggle);
      rows.push({ el: n, key: s.key, level: 1, open, act: toggle });
      if (!open) continue;
      for (const k of KIND_ORDER) {
        const count = listDefinitions(s.doc, k).length;
        const on = this.cur?.source === s.key && this.cur.kind === k;
        // 고른 종류 줄은 모양(class on)과 화면 읽기 상태(aria-selected — 다른 종류 줄은 false)를 함께(572차, WCAG 4.1.2). 도면 줄은 누르면 펼침만 바꾸고 고름이 없어 붙이지 않는다
        const kn = h('div', { class: `n k${on ? ' on' : ''}`, role: 'treeitem', 'aria-level': 2, 'aria-selected': on ? 'true' : 'false' }, h('span', {}, DEF_KIND_LABEL[k]), h('span', { class: 'c' }, String(count)));
        const pick = () => {
          this.cur = { source: s.key, kind: k };
          this.sel.clear();
          this.refresh();
        };
        kn.addEventListener('click', pick);
        rows.push({ el: kn, key: `${s.key}|${k}`, level: 2, open: false, act: pick, parent: n });
      }
    }
    // 로빙 tabindex(572차 — W3C APG 나무 꼴, 탭 줄 markTab과 같은 생각): 나무에 Tab 한 자리 — 다시 그리기 전 초점 줄, 없으면 고른 종류 줄, 없으면 첫 줄만 0
    const stop = rows.find((r) => r.key === focusKey) ?? rows.find((r) => r.el.classList.contains('on')) ?? rows[0]!;
    for (const r of rows) r.el.tabIndex = r === stop ? 0 : -1;
    this.treeEl.replaceChildren(...rows.map((r) => r.el));
    if (focusKey !== null) stop.el.focus({ preventScroll: true });
  }

  /**
   * 나무 키보드(572차 — W3C APG 나무 꼴, WCAG 2.1.1: 전에는 click만이라 키보드로 종류를 고를 수 없었다): ↑↓ 보이는 줄 사이(끝에서 돌지 않음)·Home·End 처음·끝 줄,
   * → 닫힌 도면 줄은 펼침·펼친 도면 줄은 첫 종류 줄로, ← 종류 줄은 도면 줄로·펼친 도면 줄은 접음 — 화살표는 초점만 옮긴다(종류를 고르면 내용을 다시 그리므로).
   * Enter·Space는 누름과 같은 일(종류 줄은 고름, 도면 줄은 펼침 바꿈). Alt·Ctrl·⌘·Shift와 함께면 넘김(tabKeyTarget·387차 — Alt+← 브라우저 뒤로).
   * 받은 키는 창으로 올리지 않는다 — 창 Enter(고른 항목 넣기)가 나무 Enter와 겹치지 않게(탭 줄 260차 꼴). Esc는 받지 않아 창이 닫는다
   */
  private treeKey(ev: KeyboardEvent): void {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const rows = this.treeRows;
    const i = rows.findIndex((r) => r.el === ev.target);
    if (i < 0) return;
    const r = rows[i]!;
    let to: HTMLElement | undefined;
    switch (ev.key) {
      case 'ArrowDown':
        to = rows[i + 1]?.el;
        break;
      case 'ArrowUp':
        to = rows[i - 1]?.el;
        break;
      case 'Home':
        to = rows[0]!.el;
        break;
      case 'End':
        to = rows[rows.length - 1]!.el;
        break;
      case 'ArrowRight':
        if (r.level === 1 && r.open) to = rows[i + 1]?.level === 2 ? rows[i + 1]!.el : undefined;
        else if (r.level === 1) r.act();
        break;
      case 'ArrowLeft':
        if (r.level === 2) to = r.parent;
        else if (r.open) r.act();
        break;
      case 'Enter':
      case ' ':
        r.act();
        break;
      default:
        return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    if (to) this.focusTreeRow(to);
  }

  /** 로빙 tabindex로 나무 안 초점 옮김 — 옮긴 줄만 Tab 자리(0). 화살표 옮김은 줄이 보이게 스크롤(탭 줄·도면층 필터 나무 화살표와 같은 꼴) */
  private focusTreeRow(el: HTMLElement): void {
    for (const r of this.treeRows) r.el.tabIndex = r.el === el ? 0 : -1;
    el.focus();
  }

  private source(): Source | null {
    if (!this.cur) return null;
    return this.sources().find((s) => s.key === this.cur!.source) ?? null;
  }

  private renderContent(sources: Source[]): void {
    const s = this.cur ? sources.find((x) => x.key === this.cur!.source) : null;
    const kind = this.cur?.kind;
    window.clearTimeout(this.thumbJob);
    if (!s || !kind) {
      this.items = [];
      this.contentEl.replaceChildren(h('div', { class: 'dc-empty' }, '왼쪽에서 도면과 종류를 고르십시오.'));
      this.setActive(-1, false);
      this.update();
      return;
    }
    this.items = listDefinitions(s.doc, kind);
    for (const k of [...this.sel]) if (!this.items.includes(k)) this.sel.delete(k);
    this.contentEl.classList.toggle('rows', kind !== 'block');
    if (!this.items.length) {
      this.contentEl.replaceChildren(h('div', { class: 'dc-empty' }, `${DEF_KIND_LABEL[kind]}이(가) 없습니다.`));
      this.setActive(-1, false);
      this.update();
      return;
    }
    const color = PREVIEW_INK;
    const pendingThumbs: [HTMLCanvasElement, string][] = [];
    const els = this.items.map((name, i) => {
      let el: HTMLElement;
      // 고른 항목은 모양(class sel)과 화면 읽기 상태(aria-selected — 여러 개 고르는 listbox라 안 고른 것도 false)를 함께(571차, WCAG 4.1.2).
      // id는 활성 항목(aria-activedescendant)이 가리키는 이름표 — 다시 그려도 같은 이름이면 같은 id(573차)
      const picked = this.sel.has(name);
      const id = this.optId(name);
      if (kind === 'block') {
        const cv = h('canvas', {}) as HTMLCanvasElement;
        el = h('div', { class: `dc-item${picked ? ' sel' : ''}`, role: 'option', id, 'aria-selected': picked ? 'true' : 'false', title: ft(name) }, cv, h('span', { translate: 'no' }, name));
        pendingThumbs.push([cv, name]);
      } else {
        el = h('div', { class: `dc-row${picked ? ' sel' : ''}`, role: 'option', id, 'aria-selected': picked ? 'true' : 'false', title: ft(name) }, ...this.rowParts(s.doc, kind, name));
      }
      el.addEventListener('mousedown', (ev) => {
        // 오른쪽은 문맥 메뉴 대상 고르기(이미 고른 줄이면 그대로), 가운데·그 밖 단추는 고르지 않는다(409차 — layertools-ui 꼴)
        if ((ev.button === 2 && this.sel.has(name)) || (ev.button !== 0 && ev.button !== 2)) return;
        this.click(i, ev);
      });
      el.addEventListener('dblclick', () => {
        this.sel.clear();
        this.sel.add(name);
        this.act(kind === 'block');
      });
      return el;
    });
    this.contentEl.replaceChildren(...els);
    // 다시 그린 뒤(800 ms 다시 보기·종류 바뀜) 활성 항목이 그대로 있으면 그 항목, 없으면 지움 — 사용자가 굴려 둔 자리를 옮기지 않게 스크롤하지 않음(573차)
    this.setActive(this.active === null ? -1 : this.items.indexOf(this.active), false);
    // 썸네일은 조금씩 그린다
    const step = () => {
      const t0 = performance.now();
      while (pendingThumbs.length && performance.now() - t0 < 24) {
        const [cv, name] = pendingThumbs.shift()!;
        if (cv.isConnected) drawGeometry(cv, blockGeometry(this.app, s.doc, name), color);
      }
      if (pendingThumbs.length) this.thumbJob = window.setTimeout(step, 0);
    };
    step();
    this.update();
  }

  private rowParts(doc: CadDocument, kind: DefKind, name: string): (HTMLElement | string)[] {
    const d = this.describe(doc, kind, name, true);
    if (kind === 'layer') {
      const l = doc.layers.get(tableKey(name)) as Layer;
      return [h('span', { class: 'sw', style: `background:${layerSwatch(l)}` }), h('span', { translate: 'no' }, name), h('span', { class: 'd' }, d)];
    }
    return [h('span', { translate: 'no' }, name), h('span', { class: 'd' }, d)];
  }

  /** 항목 설명 */
  private describe(doc: CadDocument, kind: DefKind, name: string, short = false): string {
    const k = tableKey(name);
    switch (kind) {
      case 'block': {
        const b = doc.blocks.get(k);
        if (!b) return '';
        const att = b.entities.filter((e) => e.type === 'ATTDEF').length;
        // 560차: 기준점은 그 블록이 든 도면의 단위(LUNITS·LUPREC — doc은 훑는 원천 도면, 열린 다른 도면·읽은 파일도 그 헤더)로 — 같은 도면에서 ID가 보이는 글과 같다
        const u = unitSettings(doc);
        return `${b.description ? `${ft(b.description)} · ` : ''}객체 ${b.entities.length}개${att ? `, 속성 ${att}개` : ''} · 기준점 ${formatLength(b.basePoint.x, u)}, ${formatLength(b.basePoint.y, u)}`;
      }
      case 'layer': {
        const l = doc.layers.get(k);
        return l ? `${colorLabel(l.color)} · ${ft(l.linetype)} · ${lineweightLabel(l.lineweight)}${!short && l.description ? ` · ${ft(l.description)}` : ''}` : '';
      }
      case 'linetype': {
        const l = doc.linetypes.get(k);
        return l?.description ? ft(l.description) : '';
      }
      case 'textStyle': {
        const s = doc.textStyles.get(k);
        // 562차: 높이는 문자 스타일 대화 상자 높이 칸과 같은 글(소수 여섯째 — 전에는 날 값 「0.30000000000000004」)
        return s ? `${ft(s.fontFamily || s.font || '')}${s.bigFont ? ` + ${ft(s.bigFont)}` : ''}${s.height ? ` · 높이 ${valueText(s.height, 6)}` : ''}` : '';
      }
      case 'dimStyle': {
        const s = doc.dimStyles.get(k);
        if (!s) return '';
        const v = s.vars;
        // 562차: DIMTXT·DIMASZ는 치수 스타일 관리자 설명(문자 높이·화살표 크기)과 같은 글. 565차: DIMSCALE도 관리자 설명(전체 축척)과 같은 소수 여섯째 —
        // 단위 없는 비율이라 도면 단위 꼴은 아님(417차 판단).
        // 669차: 스타일에 없는 값은 관리자와 같은 셈 한 곳(styleVars — 관리자·편집 커널·DWG 저장이 쓰는 기본값)으로 — 전에는 「-」.
        // AutoCAD 치수 스타일은 모든 변수에 값이 있다(AutoCAD 원칙 — 문장 없음). 문자 스타일 이름은 스타일에 있을 때만(기본값 이름을 붙이지 않음)
        const d = styleVars(s);
        return `DIMSCALE ${valueText(d.DIMSCALE, 6)} · DIMTXT ${valueText(d.DIMTXT, 6)} · DIMASZ ${valueText(d.DIMASZ, 6)}${v.DIMTXSTY ? ` · ${ft(String(v.DIMTXSTY))}` : ''}`;
      }
      case 'mleaderStyle': {
        // 562차 셈: 다중 지시선 스타일 관리자 설명도 날 값이라 같은 글 — 그대로
        const s = mleaderStyles(doc).find((x) => tableKey(x.name) === k)?.obj;
        return s ? `문자 높이 ${valueText(s.textHeight, 6)} · 화살촉 ${valueText(s.arrowSize, 6)}` : '';
      }
      case 'tableStyle': {
        const s = listTableStyles(doc).find((x) => tableKey(x.name) === k)?.style;
        // 562차: 데이터 문자 높이는 테이블 스타일 관리자 설명과 같은 글(소수 넷째)
        return s ? `${s.description ? `${ft(s.description)} · ` : ''}데이터 문자 ${ft(s.cells.data.textStyle)} ${valueText(s.cells.data.height, 4)}` : '';
      }
      case 'layout': {
        const l = doc.layouts.find((x) => tableKey(x.name) === k);
        if (!l) return '';
        const n = doc.blocks.get(tableKey(l.blockName))?.entities.length ?? 0;
        // 용지 크기는 페이지 설정 관리자·플롯 「배치 용지」·플롯 스탬프와 같은 글(559차 — 전에는 날 값 그대로 「600.25×450.75 mm」)
        return `${l.plot.paperName ? ft(l.plot.paperName) : '용지'} ${paperSizeText(l.plot.paperWidth, l.plot.paperHeight)} · 객체 ${n}개`;
      }
    }
  }

  /** 항목 고름(누름·키보드 같은 길): 그냥은 그것만·Ctrl/⌘는 바꿈·Shift는 anchor부터 범위. 고른 항목은 활성도(573차 — 누름도 키보드 커서를 그 항목으로) */
  private click(i: number, ev: Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>): void {
    const name = this.items[i]!;
    if (ev.shiftKey && this.anchor >= 0) {
      const [a, b] = this.anchor < i ? [this.anchor, i] : [i, this.anchor];
      if (!(ev.ctrlKey || ev.metaKey)) this.sel.clear();
      for (let k = a; k <= b; k++) this.sel.add(this.items[k]!);
    } else if (ev.ctrlKey || ev.metaKey) {
      if (this.sel.has(name)) this.sel.delete(name);
      else this.sel.add(name);
      this.anchor = i;
    } else {
      this.sel.clear();
      this.sel.add(name);
      this.anchor = i;
    }
    this.setActive(i);
    this.markSel();
  }

  /** 고른 항목 모양(class sel)과 화면 읽기 상태(aria-selected — 571차)를 sel에 맞추고 미리보기·설명·단추를 다시 */
  private markSel(): void {
    for (const [j, el] of [...this.contentEl.children].entries()) {
      const picked = this.sel.has(this.items[j] ?? '');
      el.classList.toggle('sel', picked);
      el.setAttribute('aria-selected', picked ? 'true' : 'false');
    }
    this.update();
  }

  /**
   * 내용 목록 키보드(573차 — W3C APG 여러 개 고르기 listbox 꼴, WCAG 2.1.1: 전에는 Tab으로 닿아도 화살표·Space가 없어 키보드로 항목을 고를 수 없었다).
   * ↑↓·Home·End는 활성 항목(aria-activedescendant — polar-addlist 꼴)만 옮긴다(끝에서 돌지 않음). 블록 격자는 ←→도 앞뒤 한 칸 — listbox는 한 줄 차례이고
   * 블록 항목은 가로로 이어지는 차례라 ←→가 같은 앞뒤(열 수는 창 크기 따라 바뀌어 세지 않음). Shift와 함께면 anchor부터 그 항목까지 범위(Shift+누름과 같은 일).
   * Space는 활성 항목 고름 바꿈(Ctrl+누름과 같은 일 — Shift+Space는 범위), Ctrl/⌘+A는 모두 고름(한글 자판은 같은 자리 키 — 377차 shortcutKey, 도면층 도구 목록 꼴).
   * Enter(고른 항목 넣기)·Esc는 받지 않아 창 keydown이 그대로 받고, 더블클릭도 그대로. Alt와 함께면·Ctrl/⌘와 함께인 화살표는 넘김
   */
  private contentKey(ev: KeyboardEvent): void {
    const n = this.items.length;
    if (ev.altKey || !n) return;
    if ((ev.ctrlKey || ev.metaKey) && shortcutKey(ev) === 'a') {
      ev.preventDefault();
      for (const x of this.items) this.sel.add(x);
      this.markSel();
      return;
    }
    const cur = this.active === null ? -1 : this.items.indexOf(this.active);
    if (ev.key === ' ') {
      ev.preventDefault();
      this.click(cur < 0 ? this.startIndex() : cur, { shiftKey: ev.shiftKey, ctrlKey: !ev.shiftKey, metaKey: false });
      return;
    }
    if (ev.ctrlKey || ev.metaKey) return;
    const grid = this.cur?.kind === 'block';
    let to: number;
    switch (ev.key) {
      case 'ArrowDown':
        to = cur + 1;
        break;
      case 'ArrowUp':
        to = cur - 1;
        break;
      case 'ArrowRight':
        if (!grid) return;
        to = cur + 1;
        break;
      case 'ArrowLeft':
        if (!grid) return;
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
    if (ev.shiftKey) {
      if (this.anchor < 0) this.anchor = cur < 0 ? to : cur;
      this.click(to, { shiftKey: true, ctrlKey: false, metaKey: false });
    } else this.setActive(to);
  }

  /** 초점이 처음 올 때·활성 항목이 없을 때 시작 자리: 첫 고른 항목, 없으면 첫 항목(APG 여러 개 고르기 listbox) */
  private startIndex(): number {
    return Math.max(0, this.items.findIndex((x) => this.sel.has(x)));
  }

  /** 항목 이름의 요소 id(다시 그려도 같은 이름이면 같은 id) */
  private optId(name: string): string {
    let id = this.optIds.get(name);
    if (!id) this.optIds.set(name, (id = `dc-opt-${this.optIds.size + 1}`));
    return id;
  }

  /** 활성 항목을 i번째로(-1이면 지움): 모양(class act — 목록에 초점이 있을 때 outline)·aria-activedescendant·보이게 스크롤(scroll이면 — polar-addlist 꼴) */
  private setActive(i: number, scroll = true): void {
    this.active = this.items[i] ?? null;
    const els = [...this.contentEl.children];
    for (const [j, el] of els.entries()) el.classList.toggle('act', j === i);
    const el = this.active === null ? undefined : els[i];
    if (el) {
      this.contentEl.setAttribute('aria-activedescendant', el.id);
      if (scroll) el.scrollIntoView?.({ block: 'nearest' });
    } else this.contentEl.removeAttribute('aria-activedescendant');
  }

  /** 미리보기·설명·단추 */
  private update(): void {
    const s = this.source();
    const kind = this.cur?.kind;
    const one = this.sel.size === 1 ? [...this.sel][0]! : null;
    if (s && kind === 'block' && one) drawGeometry(this.previewCanvas, blockGeometry(this.app, s.doc, one), PREVIEW_INK);
    else drawGeometry(this.previewCanvas, null, PREVIEW_INK);
    this.descEl.textContent = s && kind && one ? `${ft(one)}\n${this.describe(s.doc, kind, one)}` : s && kind ? `${ft(s.label)} — ${DEF_KIND_LABEL[kind]} ${this.items.length}개` : '';
    this.descEl.style.whiteSpace = 'pre-line';
    const target = this.app.active;
    this.statusEl.textContent = !target ? '항목을 넣을 도면을 먼저 여십시오.' : this.sel.size ? `${this.sel.size}개 선택 → ${ft(target.name)}` :'항목을 고르십시오(Ctrl·Shift로 여러 개, 더블클릭으로 바로 추가).';
    this.addBtn.disabled = !target || !this.sel.size;
    this.insertBtn.hidden = kind !== 'block';
    this.insertBtn.disabled = !target || this.sel.size !== 1;
    this.addBtn.textContent = kind === 'block' ? '정의만 추가(D)' : '도면에 추가(A)';
  }

  /** 고른 항목을 지금 도면에 넣는다(ADCADD 명령으로) */
  private act(insert: boolean): void {
    const s = this.source();
    if (!s || !this.cur || !this.sel.size) return;
    if (!this.app.active) {
      this.app.cmd.print('항목을 넣을 도면을 먼저 여십시오.', 'err');
      return;
    }
    const names = this.items.filter((n) => this.sel.has(n));
    pending = { doc: s.doc, label: s.label, kind: this.cur.kind, names: insert ? names.slice(0, 1) : names, insert: insert && this.cur.kind === 'block' };
    void this.app.run('ADCADD');
  }
}

// ---------------------------------------------------------------------------
// 넣기
// ---------------------------------------------------------------------------

function unitFactor(srcUnits: number, dstUnits: number): number {
  const a = INSUNITS_MM[srcUnits];
  const b = INSUNITS_MM[dstUnits];
  return srcUnits && dstUnits && a && b ? a / b : 1;
}

/** 수 하나 묻기. read: 글 → 수(기본 Number — 회전 각도는 numberAngleDegrees, 226차) */
async function askNumber(ctx: CommandContext, prompt: string, def: number, ok: (v: number) => boolean, read: (t: string) => number = Number): Promise<number> {
  for (;;) {
    const r = await ctx.getPoint(`${prompt} <${Math.round(def * 1e6) / 1e6}>:`, { preferNumber: true, allowText: true });
    if ('enter' in r) return def;
    if ('text' in r) {
      const v = read(r.text.trim());
      if (Number.isFinite(v) && ok(v)) return v;
    }
    ctx.print('올바른 값을 입력하십시오.', 'err');
  }
}

async function insertBlock(app: App, ctx: CommandContext, p: Pending): Promise<void> {
  const st = app.active!;
  const doc = st.doc;
  const name = p.names[0]!;
  const key = tableKey(name);
  const srcDef = p.doc.blocks.get(key);
  if (!srcDef) {
    ctx.print(`블록 "${ft(name)}"을(를) 찾을 수 없습니다.`, 'err');
    return;
  }
  const exists = doc.blocks.has(key);
  if (exists && p.doc !== doc) ctx.print(`블록 "${ft(doc.blocks.get(key)!.name)}"의 중복 정의는 무시됩니다.`);
  const def = exists ? doc.blocks.get(key)! : srcDef;
  const geomDoc = exists ? doc : p.doc;
  const units = (d: CadDocument, k: string) => d.blockRecords.get(k)?.insertUnits || Number(d.header.get('$INSUNITS') ?? 0) || 0;
  let scale = unitFactor(units(geomDoc, key), Number(doc.header.get('$INSUNITS') ?? 0) || 0);
  let rotDeg = 0;
  const g = blockGeometry(app, geomDoc, def.name);
  const ghost = g ? Ghost.of(g) : null;
  const xf = (q: { x: number; y: number }): Affine => {
    // 회전의 0도는 지금 UCS의 X축(753차)
    const r = typedDirection(st, (rotDeg * Math.PI) / 180);
    const a = scale * Math.cos(r);
    const b = scale * Math.sin(r);
    const bx = def.basePoint.x;
    const by = def.basePoint.y;
    return [a, b, -b, a, q.x - (a * bx - b * by), q.y - (b * bx + a * by)];
  };
  let at: { x: number; y: number } | null = null;
  for (;;) {
    const r = await ctx.getPoint('삽입점 지정 또는 [축척(S)/회전(R)]:', {
      keywords: [
        { key: 'S', label: '축척' },
        { key: 'R', label: '회전' },
      ],
      ghost: ghost ? (q) => ghost.at(xf(q)) : undefined,
    });
    if ('point' in r) {
      at = r.point;
      break;
    }
    if ('keyword' in r && r.keyword === 'S') scale = await askNumber(ctx, 'XYZ 축에 대한 축척 비율 지정', scale, (v) => v !== 0);
    // 226차: 회전 각도는 단위 글자 꼴(`50g` 등)도 그 각(전에는 「올바른 값을 입력하십시오.」 뒤 다시 물었다)
    else if ('keyword' in r && r.keyword === 'R') rotDeg = await askNumber(ctx, '회전 각도 지정', rotDeg, () => true, numberAngleDegrees);
    else return;
  }
  // 정의(없으면 복사) → 삽입, 명령 취소 한 단계
  let dstName = def.name;
  if (!exists) {
    const cp = new DefinitionCopier(p.doc, doc, () => st.session.newHandle());
    const n = cp.block(name);
    if (!n) {
      ctx.print(`블록 "${ft(name)}"을(를) 가져올 수 없습니다(외부 참조 블록 등).`, 'err');
      return;
    }
    dstName = n;
    st.session.commit({ label: 'ADCENTER', ops: cp.finish(), group: ctx.group });
    // 옮기지 못한 객체 종류(DXF 이름)와 「n개」는 「{0} {1}개」 틀로 화면 언어로(340차 — 이은 목록은 틀 {0} 자리라 「개」가 한국어로 남았다)
    const skipped = [...cp.skipped].map(([t, c]) => uiText(`${t} ${c}개`)).join(', ');
    if (skipped) ctx.print(`블록 안의 옮길 수 없는 객체(${skipped})는 뺐습니다.`);
  }
  const dstDef = doc.blocks.get(tableKey(dstName))!;
  const defs = dstDef.entities.filter((e): e is AttribEntity => e.type === 'ATTDEF' && !((e as AttribEntity).attFlags & 2));
  const values = new Map<string, string>();
  const askDefs = defs.filter((d) => !(d.attFlags & 8));
  if (askDefs.length) {
    const v = await form(
      '속성 값',
      askDefs.map((d, i) => ({ key: `a${i}`, label: d.prompt || d.tag, type: 'text' as const, value: d.text })),
      { ok: '확인' },
    );
    if (v) askDefs.forEach((d, i) => values.set(d.tag, String(v[`a${i}`])));
  }
  const handle = st.session.newHandle();
  const insPt = { x: at.x, y: at.y, z: 0 };
  const sc = { x: scale, y: scale, z: scale };
  const rot = typedDirection(st, (rotDeg * Math.PI) / 180);
  const ins: InsertEntity = {
    ...entityDefaults(),
    ...currentProps(app),
    type: 'INSERT',
    handle,
    block: dstDef.name,
    insert: insPt,
    scale: sc,
    rotation: rot,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  };
  if (/^\*PAPER_SPACE/i.test(st.space)) ins.paperSpace = true;
  ins.attribs = makeAttribs(app, dstDef, insPt, sc, rot, values, handle);
  const added = addEntities(app, ctx, [ins], 'ADCENTER');
  app.lastCreated = added;
}

function addDefinitions(app: App, ctx: CommandContext, p: Pending): void {
  const st = app.active!;
  const label = DEF_KIND_LABEL[p.kind];
  const added: string[] = [];
  const dup: string[] = [];
  const miss: string[] = [];
  const cp = new DefinitionCopier(p.doc, st.doc, () => st.session.newHandle());
  for (const n of p.names) {
    const r = p.doc === st.doc ? 'exists' : cp.copy(p.kind, n);
    if (r === 'added') added.push(n);
    else if (r === 'exists') dup.push(n);
    else miss.push(n);
  }
  const ops = cp.finish();
  if (ops.length) st.session.commit({ label: 'ADCENTER', ops, group: ctx.group });
  if (added.length) ctx.print(`${label} ${added.length}개가 추가되었습니다(${added.map(ft).join(', ')}).`);
  if (dup.length) {
    if (p.kind === 'block') for (const n of dup) ctx.print(`블록 "${n}"의 중복 정의는 무시됩니다.`);
    else ctx.print(`중복된 정의는 무시됩니다(이 도면에 이미 있는 ${uiText(label)}: ${dup.map(ft).join(', ')}).`);
  }
  if (miss.length) ctx.print(`${label} ${miss.map(ft).join(', ')}을(를) 가져올 수 없습니다.`, 'err');
  const req = new Set(added.map((n) => `${p.kind}:${tableKey(n)}`));
  const deps = cp.added.filter((a) => !req.has(`${a.kind}:${tableKey(a.name)}`));
  if (deps.length) {
    const byKind = new Map<DefKind, number>();
    for (const d of deps) byKind.set(d.kind, (byKind.get(d.kind) ?? 0) + 1);
    ctx.print(`함께 가져온 정의: ${[...byKind].map(([k, c]) => uiText(`${uiText(DEF_KIND_LABEL[k])} ${c}개`)).join(', ')}`);
  }
  const skipped = [...cp.skipped].map(([t, c]) => uiText(`${t} ${c}개`)).join(', ');
  if (skipped) ctx.print(`옮길 수 없는 객체(${skipped})는 뺐습니다(파일을 가리키는 이미지·언더레이 등).`);
}

export function registerDesignCenterCommands(app: App): void {
  app.register({
    name: 'ADCENTER',
    aliases: ['ADC', 'DC', 'DCENTER'],
    title: '디자인센터',
    noDoc: true,
    run() {
      if (panel) {
        panel.close();
        return;
      }
      panel = new DesignCenter(app);
      panel.focus();
    },
  });
  app.register({
    name: 'ADCCLOSE',
    title: '디자인센터 닫기',
    noDoc: true,
    run() {
      panel?.close();
    },
  });
  app.register({
    name: 'ADCADD',
    title: '디자인센터 항목 추가',
    async run(ctx) {
      const p = pending;
      pending = null;
      if (!p || !p.names.length) {
        ctx.print('디자인센터(ADCENTER)에서 넣을 항목을 고르십시오.');
        return;
      }
      if (p.insert) await insertBlock(app, ctx, p);
      else addDefinitions(app, ctx, p);
      panel?.refresh();
    },
  });
}

/** 다른 도면(또는 지금 도면)의 블록 하나를 디자인센터와 같은 방법으로 삽입한다(ADCADD 명령, 블록 팔레트가 쓴다) */
export function insertBlockFrom(app: App, doc: CadDocument, label: string, name: string): Promise<void> {
  pending = { doc, label, kind: 'block', names: [name], insert: true };
  return app.run('ADCADD');
}
