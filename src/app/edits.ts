/**
 * 편집 관리자: 편집 세션의 변경을 화면·고르기·워커에 반영한다.
 * - 바뀐 객체의 옛 그림은 기본 장면에서 숨기고, 새 모양은 덧그림 장면으로 바로 그린다.
 * - 편집이 잠시 멈추면 워커가 그 공간을 다시 그려(그리기 순서·메모리 정리) 기본 장면을 바꾼다.
 */
import { plotStyleNames } from '../render/styles';
import type { Entity } from '../core/model';
import { tableKey } from '../core/model';
import { unitSettings } from '../core/units';
import { type ChangeSummary, EditSession, type Transaction } from '../edit/session';
import type { App } from './app';
import type { DocState } from './docstate';
import { OverlayScene } from './scene';
import { collectTextUsage } from '../text/collect';
import { expandXrefBounds } from './refs';

const REBUILD_DELAY = 1200;

export class EditManager {
  private timers = new Map<DocState, number>();
  /** 돌고 있는 다시 그리기(flush가 기다린다) */
  private readonly building = new Map<DocState, Promise<unknown>>();
  /** 다음 다시 그리기 때 모든 공간을 다시 그릴 문서 */
  private readonly rebuildAll = new Set<DocState>();
  /** 공간별 지운 객체 → 지운 세대(다시 그리기 사이에 지운 것을 가리기 위해) */
  private readonly dead = new WeakMap<DocState, Map<string, Map<string, number>>>();

  constructor(private readonly app: App) {}

  attach(st: DocState): void {
    st.session = new EditSession(st.doc, (tx, sum) => this.onApply(st, tx, sum));
    // 고침 표시가 바뀌면 떠나기 경고를 맞춘다(387차 — 고친 도면이 있는 동안만)
    st.session.onDirty = () => this.app.syncLeaveGuard();
  }

  private deadOf(st: DocState, space: string): Map<string, number> {
    let m = this.dead.get(st);
    if (!m) {
      m = new Map();
      this.dead.set(st, m);
    }
    let d = m.get(space);
    if (!d) {
      d = new Map();
      m.set(space, d);
    }
    return d;
  }

  private onApply(st: DocState, tx: Transaction, sum: ChangeSummary): void {
    const app = this.app;
    st.gen++;
    app.engine.edit(st.docId, tx.ops);
    // 만든 객체는 그 문서의 고르기 단서에(648차 — 전에는 App 하나의 목록이라 다른 도면의 핸들이 섞였다)
    const created = app.pickMemoOf(st).created;
    for (const op of tx.ops) if (op.kind === 'add') created.push(op.entity.handle);
    if (created.length > 50) created.splice(0, created.length - 50);
    const renderer = app.view.renderer;
    for (const [space, ch] of sum.spaces) {
      // 아직 그리지 않은 공간(처음 여는 배치, 열지 않은 블록)은 나중에 워커가 편집된 문서로 그린다
      if (!st.scenes.has(space)) continue;
      const ed = st.spaceEdits(space);
      const base = st.scenes.get(space);
      const dead = this.deadOf(st, space);
      const hide: string[] = [];
      for (const h of ch.removed) {
        if (base && !ed.hidden.has(h)) {
          hide.push(h);
          ed.hidden.add(h);
        }
        ed.live.delete(h);
        dead.set(h, st.gen);
      }
      base?.hide(renderer, hide);
      for (const e of ch.changed) {
        ed.live.set(e.handle, st.gen);
        dead.delete(e.handle);
      }
      this.rebuildOverlay(st, space, [...ch.removed, ...ch.changed.map((e) => e.handle)]);
    }
    this.newFonts(st, tx);
    if (sum.tablesChanged || sum.layersChanged) this.syncLayers(st);
    // 타일 뷰포트 구성(VPORTS, 명령 취소 포함)
    if (tx.ops.some((o) => o.kind === 'vports')) app.onVportsChanged?.(st);
    if (sum.layoutsChanged) {
      // 보고 있던 배치가 없어졌으면 모형으로
      if (!st.blockEdit && !st.isModel && !st.layoutFor(st.space)) st.space = tableKey('*Model_Space');
      app.ui.refreshLayouts();
      app.view.setState(st);
    }
    if (tx.ops.some((o) => o.kind === 'header' && /^\$(LUNITS|LUPREC|AUNITS|AUPREC|INSUNITS|ANGBASE|ANGDIR|MEASUREMENT)$/.test(o.name))) st.units = unitSettings(st.doc);
    // 지워진 객체는 선택에서 뺀다
    for (const h of [...st.selection]) if (!st.doc.entityIndex.has(h)) st.selection.delete(h);
    // 그림에 영향을 주는 시스템 변수(선종류 축척, 점 모양, 채우기)는 모든 공간을 다시 그린다
    const drawVars = tx.ops.some(
      (o) =>
        (o.kind === 'header' && /^\$(LTSCALE|PSLTSCALE|PDMODE|PDSIZE|FILLMODE|MIRRTEXT|QTEXTMODE|TEXTFILL|ATTMODE)$/.test(o.name)) ||
        // 이미지·가리기 테두리 설정(IMAGEFRAME·WIPEOUTFRAME)
        (o.kind === 'object' && /^(RASTERVARIABLES|WIPEOUTVARIABLES)$/.test((o.after ?? o.before)?.type ?? '')) ||
        // 주석 축척(CANNOSCALE 변수 사전, 배치의 ANNOALLVISIBLE)
        (o.kind === 'object' && /^(DICTIONARYVAR|LAYOUT)$/.test((o.after ?? o.before)?.type ?? '')) ||
        // 그리기 순서 표(DRAWORDER가 목록은 그대로 두고 표만 고칠 때)
        (o.kind === 'object' && (o.after ?? o.before)?.type === 'SORTENTSTABLE'),
    );
    if (sum.spaces.size || sum.blocksChanged || sum.tablesChanged || drawVars) this.schedule(st, sum.blocksChanged || sum.tablesChanged || drawVars, tx.rebuildNow || drawVars ? 0 : REBUILD_DELAY);
    // 마우스 아래 객체의 강조는 바뀌기 전 도형이라 지운다(745차 — 자르기로 잘린 조각이 마우스를 움직일 때까지 굵게 남았다)
    app.clearHover();
    app.view.requestRender();
    app.scheduleDetail();
    if (sum.blocksChanged) app.blocksEdited(st);
    app.refreshSelectionOverlay();
    app.ui.refreshPalette();
    app.ui.refreshStatus();
    app.ui.refreshTabs();
    for (const f of app.edited) f();
  }

  /** 새로 쓴 글자의 글꼴 조각을 받고, 받으면 덧그림을 다시 짓는다(784차 — 워커도 제 조각을 받는다: engine.worker.ts newFonts) */
  private newFonts(st: DocState, tx: Transaction): void {
    const { app } = this;
    const entities: Entity[] = [];
    for (const o of tx.ops) {
      if (o.kind === 'add') entities.push(o.entity);
      else if (o.kind === 'modify') entities.push(o.after);
      else if (o.kind === 'blockDef' && o.after) for (const e of o.after.entities) entities.push(e);
    }
    const { needsOutline, codes, latin } = collectTextUsage({ textStyles: st.doc.textStyles, linetypes: new Map(), blocks: new Map([['', { entities }]]) });
    if (!needsOutline) return;
    // 어느 글꼴에도 없는 글자를 새로 썼으면 바로 말한다
    const tell = (): void => {
      const note = st.noteBoxed(Array.from(app.text.boxed).flatMap((c) => (codes.has(c) ? String.fromCodePoint(c) : [])));
      if (note) app.cmd.print(`참고: ${note}`);
    };
    if (app.fontLib.ready(codes, latin)) return tell();
    void Promise.all([app.fontLib.require(codes), app.fontLib.requireLatin(latin)])
      .then(() => {
        if (!app.docs.includes(st)) return;
        for (const [space, ed] of st.edits) if (ed.live.size && st.scenes.has(space)) this.rebuildOverlay(st, space, [...ed.live.keys()]);
        app.view.requestRender();
        app.refreshSelectionOverlay();
        tell();
      })
      // 받지 못했으면(오프라인) 대체 글꼴로 둔다
      .catch(() => undefined);
  }

  /** 문서의 도면층 표를 화면 상태(켜기·색)와 맞춘다 */
  syncLayers(st: DocState): void {
    const psn = plotStyleNames(st.doc);
    for (const [k, l] of st.doc.layers) {
      const cur = st.layers.get(k);
      const state = {
        plotStyleName: l.plotStyle ? psn.get(l.plotStyle) : undefined,
        name: l.name,
        rgb: l.color.rgb ?? 0,
        aci: l.color.aci,
        hasRgb: l.color.rgb !== undefined,
        on: !l.off,
        frozen: l.frozen,
        lineweight: l.lineweight,
        transparency: l.transparency,
        plot: l.plot,
      };
      if (cur) Object.assign(cur, state);
      else st.layers.set(k, state);
    }
    st.touchLayers();
  }

  private rebuildOverlay(st: DocState, space: string, changed: string[]): void {
    const app = this.app;
    const ed = st.spaceEdits(space);
    ed.overlay?.dispose(app.view.renderer);
    ed.overlay = null;
    const block = st.doc.blocks.get(space);
    const order = new Map<string, number>();
    block?.entities.forEach((e, i) => order.set(e.handle, i));
    const list = [...ed.live.keys()]
      .map((h) => st.doc.entityIndex.get(h))
      .filter((e): e is Entity => !!e && order.has(e.handle) && !st.hiddenObjects.has(e.handle))
      .sort((a, b) => order.get(a.handle)! - order.get(b.handle)!);
    if (list.length) ed.overlay = new OverlayScene(app.view.renderer, st.doc, list, app.text, space, undefined, app.imageKeys, app.pdfPages);
    app.updatePicker(st, space, changed);
  }

  /** 편집이 멈추면 바뀐 공간을 다시 그린다 */
  private schedule(st: DocState, all: boolean, delay = REBUILD_DELAY): void {
    clearTimeout(this.timers.get(st));
    if (all) this.rebuildAll.add(st);
    this.timers.set(
      st,
      window.setTimeout(() => {
        this.timers.delete(st);
        const everything = this.rebuildAll.delete(st);
        const spaces = everything ? [...st.scenes.keys()] : [...st.edits.entries()].filter(([, e]) => e.live.size || e.hidden.size).map(([k]) => k);
        const job = Promise.all(spaces.map((sp) => this.rebuild(st, sp))).finally(() => {
          if (this.building.get(st) === job) this.building.delete(st);
        });
        this.building.set(st, job);
      }, delay),
    );
  }

  /** 워커가 공간을 다시 그리면 기본 장면을 바꾸고, 그 뒤에 바뀐 객체만 덧그림으로 남긴다 */
  async rebuild(st: DocState, space: string): Promise<void> {
    const app = this.app;
    const key = tableKey(space);
    const reqGen = st.gen;
    let msg;
    try {
      msg = await app.engine.build(st.docId, key);
    } catch {
      return;
    }
    if (!app.docs.includes(st)) return;
    try {
      st.addScene(app.view.renderer, msg, key);
    } catch (e) {
      // 새 장면을 올리다 메모리가 모자라면(381차) 그 공간 장면은 빈다(docstate addScene — 놓은 옛 장면을 뺌) — 잡히지 않은 거부 대신 알린다
      app.reportFailure(e);
      return;
    }
    expandXrefBounds(app, st, key);
    const ed = st.spaceEdits(key);
    const base = st.scenes.get(key)!;
    const dead = this.deadOf(st, key);
    ed.hidden = new Set();
    for (const [h, g] of [...ed.live]) if (g <= reqGen) ed.live.delete(h);
    for (const [h, g] of [...dead]) if (g <= reqGen) dead.delete(h);
    const hide = [...ed.live.keys(), ...dead.keys()];
    base.hide(app.view.renderer, hide);
    for (const h of hide) ed.hidden.add(h);
    ed.baseGen = reqGen;
    app.resetPicker(st, key);
    this.rebuildOverlay(st, key, []);
    app.view.requestRender();
    app.refreshSelectionOverlay();
  }

  /** 모든 공간을 곧바로 다시 그린다(글꼴을 새로 불러왔을 때 등) */
  rebuildEverything(st: DocState): void {
    this.schedule(st, true, 0);
  }

  /**
   * 돌고 있는 다시 그리기와 미뤄 둔 다시 그리기를 끝낸다. 장면의 범위와 객체 목록은 다시 그리기 전까지 옛 값이므로
   * 내보내기·출력, 전체 보기, 모두 선택처럼 장면을 읽는 일은 이것을 먼저 기다린다
   */
  async flush(st: DocState): Promise<void> {
    await this.building.get(st);
    if (!this.timers.has(st)) return;
    clearTimeout(this.timers.get(st));
    this.timers.delete(st);
    const everything = this.rebuildAll.delete(st);
    const spaces = everything ? [...st.scenes.keys()] : [...st.edits.entries()].filter(([, e]) => e.live.size || e.hidden.size).map(([k]) => k);
    await Promise.all(spaces.map((sp) => this.rebuild(st, sp)));
  }

  /** 문서를 닫을 때 */
  detach(st: DocState): void {
    clearTimeout(this.timers.get(st));
    this.timers.delete(st);
    this.rebuildAll.delete(st);
    this.app.engine.closeDoc(st.docId);
  }
}
