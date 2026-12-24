/**
 * 방마다의 면적표(ROOMAREAS — 777차): 방 안을 이어 누르면 번호 · 이름 · 넓이 · 둘레가 한 줄씩 쌓이고, 도면에 표나 글자로 넣거나 CSV로 저장한다.
 * AutoCAD에 같은 명령이 없어 모두 정한 것이다. 이름과 단위와 합계의 셈은 rooms.ts, 목록 판과 화면의 그림은 roompanel.ts, 닫힌 자리는 빠른 측정(quickmeasure.ts)
 *
 *  - 목록은 도면마다 하나이고 저장하지 않는다. 한 공간의 자리만 담는다(배치의 자리와 모형의 방은 섞지 않는다). 배치에서 누르면 빠른 측정처럼
 *    뷰포트 하나로 보이는 모형의 방을 모형의 값으로 잰다. 방이 화면이나 뷰포트에 일부만 보여도 방 전체를 잰다(빠른 측정은 다 보이는 것만)
 *  - 목록의 값은 늘 지금 보이는 도면을 잰 것이다: 도면을 고치거나 되돌리거나 도면층을 끄거나 참조를 이으면 모든 줄을 다시 잰다. 닫히지 않게 된 줄은
 *    마지막 값을 까닭과 함께 남기고 합계 · 표 · CSV에서 뺀다. 되돌려 다시 닫히면 돌아온다. 두 줄이 한 자리가 되면 뒤의 줄을 뺀다
 *  - 이름은 도면의 글을 따라간다. 사용자가 고친 이름은 그대로 두고, 비우면 다시 도면의 글을 따른다
 *  - 도면에 넣은 표와 글자는 저절로 바뀌지 않는다. 지금 목록과 다르면 판이 알리고 한 번에 맞춘다
 *  - 무엇을 벽으로 볼지, 안쪽 도형을 뺄지, 열린 자리를 얼마까지 막을지는 목록마다 고른다(roomrule.ts — 778차). 바꾸면 모든 줄을 다시 잰다
 */
import type { CadDocument, InsertEntity, MTextEntity, TableEntity, ViewportEntity } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { blockStamp } from '../core/blockstamp';
import { toCsv } from '../edit/extract';
import { escapeMText } from '../edit/field/evaluate';
import { pathLength } from '../edit/geom/curve';
import type { Box } from '../edit/geom/math';
import { emptyBox, growBox } from '../edit/geom/math';
import type { EditOp } from '../edit/session';
import { type TableData, createTable, tableHeight, tableWidth } from '../edit/table/model';
import { addTableOps, updateTableOps } from '../edit/table/ops';
import { readTable } from '../edit/table/read';
import { type TableStyle, currentTableStyle, defaultTableStyle, isMetric } from '../edit/table/style';
import { currentLanguage } from '../../site/i18n-core.mjs';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { currentElevation, currentProps } from './draw';
import { drawnText } from './drawntext';
import { baseName, download } from './export';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import type { Picker } from './pick';
import { type Aim, aimsAt, insideNotes } from './quickcmd';
import { Placed, QuickLook, type Region, insideOf, ringOf } from './quickmeasure';
import { xrefOfDoc } from './refs';
import { RoomPanel } from './roompanel';
import { type RoomRow, type RoomUnits, SHEET_WORDS, areaTexts, csvSheet, deepPoints, framedTexts, labelArea, lengthOf, lengthTexts, pickName, tableSheet, twinsOf, unitsOf, within } from './rooms';
import { type RoomRule, isPlain, plainRule, pressLayer, ruleKey, ruleNames, ruleNotes, scopeOf } from './roomrule';
import { type PlacedText, spotOf, textsIn } from './roomtext';
import { viewportXf } from './scene';
import { cellMeasure, cellText, colWidths } from './tablefit';
import { toast } from './ui/dom';
import { currentUcs, toUcs, toWcs, ucsBox } from './ucs';
import type { Pt } from './view';
import { throughViewport } from './vpsnap';

/** open = 닫히지 않음, cut = 둘레에 객체가 너무 많음, same = 앞 줄과 한 자리, wait = 아직 재지 못함(공간의 그림을 기다린다) */
export type RoomState = 'ok' | 'open' | 'cut' | 'same' | 'wait';

export interface Room {
  id: number;
  /** 이 줄만 안쪽 도형을 빼거나(true) 넣는다(false). null이면 목록의 고르기 */
  isle: boolean | null;
  /** 지금 값이 안쪽 도형을 뺀 것인지 */
  out: boolean;
  /** 다시 잴 자리(목록의 공간) */
  seed: Pt;
  /** 뷰포트 너머로 눌렀으면 그 뷰포트: 거기서 동결한 도면층을 따른다 */
  vp: { layout: string; handle: string } | null;
  name: string;
  /** 사용자가 고친 이름 */
  typed: boolean;
  /** 이름 글이 든 맨 위 객체와 그 자리 */
  from: { top: string; spot: Pt | null } | null;
  /** 이름 글의 네 구석과 높이 */
  text: { corners: Pt[]; h: number } | null;
  state: RoomState;
  /** state가 same이면 같은 자리를 재는 줄 */
  twin: number;
  /** 마지막으로 잰 값 */
  a: number;
  per: number;
  /** 안쪽 도형을 뺀 넓이: 같은 방인지 볼 때 쓴다 */
  raw: number;
  /** 안쪽 도형(기둥 · 가구)의 수와 넓이 */
  isles: { n: number; a: number };
  box: Box;
  rings: Pt[][];
  /** 막고 잰 열린 자리들(778차) */
  openings: Pt[][];
  /** 누른 자리인지(안쪽 도형 안은 밖) */
  inside: (p: Pt) => boolean;
}

export interface RoomList {
  st: DocState;
  /** 자리들이 있는 공간. 비었으면 다음에 누른 자리가 정한다 */
  space: string;
  rooms: Room[];
  /** 무엇을 벽으로 보고 무엇을 빼고 막는지. 목록을 비워도 남는다 */
  rule: RoomRule;
  /** 고른 단위(코드). null이면 도면의 단위 */
  unit: number | null;
  /** 강조할 줄 */
  sel: number | null;
  /** 잰 도면의 상태 */
  key: string;
  job: Promise<void> | null;
  /** 도면에 넣은 표와 글자 */
  table: { handle: string; word: (ko: string) => string; pyeong: boolean } | null;
  notes: Map<number, { handle: string; named: boolean }>;
  /** 모두 지운 목록: 다시 방을 더하기 전까지 되살릴 수 있다 */
  cleared: Pick<RoomList, 'rooms' | 'space' | 'table' | 'notes'> | null;
}

/** 이 조각을 다시 재는 데 이어서 쓰는 시간(밀리초) */
const SLICE = 12;
const korean = (): boolean => currentLanguage(typeof location === 'undefined' ? '/' : location.href) === 'ko';
const ringsOf = (r: Region, box: Box): Pt[][] => r.loops.map((l) => ringOf(l, Math.max(box.maxX - box.minX, box.maxY - box.minY) / 4000));
const middle = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
/** 두 상자가 d만큼 옮긴 같은 상자인지 */
function movedBox(a: Box, b: Box, d: Pt): boolean {
  const slack = 1e-6 * Math.max(a.maxX - a.minX, a.maxY - a.minY) + 1e-12 * Math.max(Math.abs(b.maxX), Math.abs(b.maxY));
  return [a.minX + d.x - b.minX, a.maxX + d.x - b.maxX, a.minY + d.y - b.minY, a.maxY + d.y - b.maxY].every((q) => Math.abs(q) <= slack);
}

interface Measured {
  region: Region;
  box: Box;
  rings: Pt[][];
  inside: (p: Pt) => boolean;
}
type Look = (p: Pt, view: Box) => Measured | 'open' | 'cut';
/** 보는 네모를 넓히는 배수: 먼저 둘레까지, 닫힌 경계가 없으면 구석을 크게 보며 누른 넓은 방과 벽을 지워 이어진 옆방까지 */
const REACH = [1.5, 12];

export class Rooms {
  private readonly kept = new Placed();
  private readonly lists = new WeakMap<DocState, RoomList>();
  private serial = 0;
  readonly panel: RoomPanel;

  constructor(readonly app: App) {
    this.panel = new RoomPanel(this);
    app.edited.add(() => this.touch());
    app.activated.add(() => this.touch());
  }

  /** 지금 도면의 목록(없으면 만든다) */
  list(st: DocState): RoomList {
    let l = this.lists.get(st);
    if (!l) this.lists.set(st, (l = { st, space: st.space, rooms: [], rule: plainRule(), unit: null, sel: null, key: '', job: null, table: null, notes: new Map(), cleared: null }));
    return l;
  }

  get current(): RoomList | null {
    const st = this.app.active;
    return (st && this.lists.get(st)) ?? null;
  }

  units(l: RoomList): RoomUnits {
    return unitsOf(l.st.units, l.unit, korean());
  }

  /** 넓이가 든 줄들. 번호는 목록의 차례 */
  rows(l: RoomList, word: (ko: string) => string = uiText): RoomRow[] {
    return l.rooms.flatMap((r, i) => {
      if (r.state !== 'ok') return [];
      const note = this.noteOf(l, r, word);
      return [{ no: i + 1, name: r.name, a: r.a, per: r.per, ...(note ? { note } : {}) }];
    });
  }

  /** 표와 CSV의 비고: 처음 고르기와 다르게 잰 것. 모두 처음 값이면 비었다 */
  private noteOf(l: RoomList, r: Room, word: (ko: string) => string): string {
    const u = this.units(l);
    const gaps = r.openings.map((o) => lengthTexts(lengthOf(o), u)[0]!);
    return [...ruleNotes(l.rule, ruleNames(l.rule, l.st.layers), word), ...(gaps.length ? [`${word('막은 자리')}: ${gaps.join(' + ')}`] : []), ...(r.out || !r.isles.n ? [] : [word('안쪽 도형 포함')])].join(' / ');
  }

  // --- 고르기(778차) ----------------------------------------------------------

  setRule(l: RoomList, rule: RoomRule): void {
    if (ruleKey(rule) === ruleKey(l.rule)) return;
    // 줄마다 따로 정한 것이 목록과 같아지면 다시 목록을 따른다
    for (const r of l.rooms) if (r.isle === rule.isles) r.isle = null;
    l.rule = rule;
    this.changed(l);
  }

  /** 이 줄만 안쪽 도형을 빼거나 넣는다 */
  flipIsles(l: RoomList, id: number): void {
    const r = this.find(l, id);
    if (!r) return;
    r.isle = !r.out === l.rule.isles ? null : !r.out;
    l.key = '';
    this.changed(l);
  }

  /** 안쪽 도형을 빼지 않은 줄 안에 다른 줄의 방이 있는지: 합계에 두 번 든다 */
  doubled(l: RoomList): boolean {
    const ok = l.rooms.filter((r) => r.state === 'ok');
    return ok.some((r) => !r.out && r.isles.n > 0 && ok.some(({ id, seed: p }) => id !== r.id && p.x > r.box.minX && p.x < r.box.maxX && p.y > r.box.minY && p.y < r.box.maxY && within(r.rings[0]!, p)));
  }

  /** 누른 자리의 객체가 놓인 도면층(외부 참조의 것은 이 도면의 이름). 아무것도 없으면 null */
  layerAt(l: RoomList, aim: Aim, tol: number): string | null {
    const picker = this.picker(l.st, aim.space, aim.vp ? { layout: l.st.displaySpace, handle: aim.vp } : null);
    const { doc, gen } = l.st;
    return picker && (new QuickLook({ doc, gen, picker, view: aim.view, px: aim.px, tol, ax: { x: 1, y: 0 }, walls: { layer: () => true, broken: true } }, this.kept).under(aim.p)?.on ?? null);
  }

  /** 빠른 측정이 같은 자리에서 다른 값을 말할 때 덧붙일 까닭. 없으면 null */
  aside(aim: Aim, region: Region | null): string | null {
    const l = this.current;
    if (!l || l.space !== aim.space || this.stale(l)) return null;
    const i = l.rooms.findIndex((r) => r.state === 'ok' && r.inside(aim.p));
    const r = l.rooms[i];
    if (!r || (region && Math.abs(region.a - r.a) <= 1e-6 * r.a)) return null;
    const why = [...(isPlain({ ...l.rule, isles: true, gap: 0 }) ? [] : ['고른 벽만 봅니다.']), ...(r.openings.length ? ['열린 자리를 막았습니다.'] : []), ...(r.out || !r.isles.n ? [] : ['안쪽 도형을 빼지 않았습니다.'])];
    return why.length ? [uiFill('방 면적표의 {0}번은 {1}입니다.', String(i + 1), areaTexts(r.a, this.units(l))[0]!), ...why.map(uiText)].join(' ') : null;
  }

  // --- 재기 -----------------------------------------------------------------

  /** 이 공간(뷰포트 너머면 그 뷰포트로 본)의 고르기. 아직 그리지 않은 공간이면 null */
  private picker(st: DocState, space: string, vp: Room['vp']): Picker | null {
    const own = this.app.pickerFor(st, space);
    if (!own || space !== MODEL_SPACE) return own;
    const e = vp && st.doc.blocks.get(tableKey(vp.layout))?.entities.find((x) => x.handle === vp.handle);
    // 뷰포트를 지웠거나 뷰포트 없이 눌렀으면 모형의 도면층만. 지금 들어가 있는 뷰포트의 동결은 따르지 않는다
    return throughViewport(e?.type === 'VIEWPORT' ? viewportXf(st.doc, e as ViewportEntity) : { frozen: new Set<string>() }, own, st.layers);
  }

  /** 자리를 재는 함수: 화면에 일부만 보이는 방도, 벽을 옮기거나 지워 넓어진 방도 전체를 잰다 */
  private look(l: RoomList, picker: Picker): Look {
    const { doc, gen } = l.st;
    const scope = scopeOf(l.rule, this.units(l).mm);
    return (p, v) => {
      const size = Math.max(v.maxX - v.minX, v.maxY - v.minY);
      let cut = false;
      let region: Region | null = null;
      for (const wide of REACH) {
        if (region || cut) break;
        const pad = size * wide;
        const view: [number, number, number, number] = [Math.min(v.minX, p.x) - pad, Math.min(v.minY, p.y) - pad, Math.max(v.maxX, p.x) + pad, Math.max(v.maxY, p.y) + pad];
        region = new QuickLook({ doc, gen, picker, view, px: size / 400, tol: 0, ax: { x: 1, y: 0 }, ...scope }, this.kept).region(p, () => (cut = true));
      }
      if (!region) return cut ? 'cut' : 'open';
      const rough = emptyBox();
      for (const q of ringOf(region.loops[0]!, size / 4000)) growBox(rough, q.x, q.y);
      return { region, box: rough, rings: ringsOf(region, rough), inside: insideOf(region, Math.max(rough.maxX - rough.minX, rough.maxY - rough.minY) / 4000) };
    };
  }

  private read(l: RoomList, r: Room, m: Measured, picker: Picker): void {
    const { a, per, isles, loops, openings = [] } = m.region;
    [r.raw, r.isles, r.box, r.rings, r.inside, r.openings, r.state] = [a, { n: loops.length - 1, a: isles }, m.box, m.rings, m.inside, openings, 'ok'];
    r.out = r.isle ?? l.rule.isles;
    [r.a, r.per] = r.out ? [a, per] : [a + isles, pathLength({ pieces: loops[0]!, closed: true, z: 0 })];
    const own = new Set([...l.notes.values()].map((n) => n.handle));
    const texts = textsIn(l.st.doc, picker, m.box).filter((t) => !own.has(t.top));
    // 방의 글에 이름이 없으면 이름표의 테두리 안을 본다. 안쪽 도형을 빼지 않으면 그 안의 글도 이 방의 것이다
    const rest = (): PlacedText[] => (r.out ? framedTexts(texts, m.rings.slice(1)) : texts.filter((t) => within(m.rings[0]!, t.c)));
    const found = pickName(texts.filter((t) => m.inside(t.c)), r.seed) ?? (m.rings.length > 1 ? pickName(rest(), r.seed) : null);
    const e = found && l.st.doc.entityIndex.get(found.from.top);
    r.from = e ? { top: e.handle, spot: spotOf(l.st.doc, e) } : null;
    r.text = found && { corners: found.from.corners, h: found.from.h };
    if (!r.typed) r.name = found?.text ?? '';
  }

  /** 누른 자리를 목록에 더한다. 이미 있는 방이면 그 줄, 재지 못했으면 까닭 */
  add(l: RoomList, aim: Aim): { room: Room; old: boolean } | 'space' | 'open' | 'cut' {
    const { st } = l;
    if (!l.rooms.length) l.space = aim.space;
    if (l.space !== aim.space) return 'space';
    const vp = aim.vp ? { layout: st.displaySpace, handle: aim.vp } : null;
    const has = l.rooms.find((r) => r.state === 'ok' && r.vp?.handle === vp?.handle && r.inside(aim.p));
    if (has) {
      l.sel = has.id;
      return { room: has, old: true };
    }
    const picker = this.picker(st, l.space, vp);
    if (!picker) return 'open';
    const look = this.look(l, picker);
    const [x0, y0, x1, y1] = aim.view;
    const view = { minX: x0, minY: y0, maxX: x1, maxY: y1 };
    let m = look(aim.p, view);
    if (typeof m === 'string') return m;
    // 다시 잴 자리는 방의 깊은 안쪽으로: 벽을 조금 옮겨도 그 방 안에 남는다
    let seed = aim.p;
    const { a } = m.region;
    for (const { p } of deepPoints(m.rings, m.box, m.inside).slice(0, 4)) {
      const n = look(p, m.box);
      if (typeof n === 'string' || Math.abs(n.region.a - a) > 1e-9 * a) continue;
      [seed, m] = [p, n];
      break;
    }
    const room: Room = { id: ++this.serial, isle: null, out: true, seed, vp, name: '', typed: false, from: null, text: null, state: 'ok', twin: 0, a: 0, per: 0, raw: 0, isles: { n: 0, a: 0 }, box: m.box, rings: [], openings: [], inside: m.inside };
    this.read(l, room, m, picker);
    // 다른 뷰포트로 눌렀어도 같은 방이면 한 줄이다
    const ok = l.rooms.filter((r) => r.state === 'ok');
    const twin = ok[twinsOf(raws([...ok, room])).at(-1)!];
    if (twin) {
      l.sel = twin.id;
      return { room: twin, old: true };
    }
    l.rooms.push(room);
    [l.sel, l.cleared] = [room.id, null];
    return { room, old: false };
  }

  /** 목록의 값을 가르는 도면의 상태 */
  private keyOf(l: RoomList): string {
    const { st, space, rule } = l;
    const scene = st.scenes.get(space);
    const refs = [scene?.source, st.edits.get(space)?.overlay?.source].flatMap((s) => s?.xrefs ?? []).map((x) => xrefOfDoc(st.doc, x.key)?.docId ?? 0);
    // 두 줄 벽의 두께가 단위를 따르므로 막을 때는 단위도 값을 가른다
    return [st.gen, st.layerVersion, blockStamp(st.doc), scene ? sceneNo(scene) : 0, ...refs, isPlain(rule) ? '' : ruleKey(rule), rule.gap ? this.units(l).mm : ''].join(' ');
  }

  /** 도면이 바뀌었는데 아직 다시 재지 않았는지 */
  stale(l: RoomList): boolean {
    return !l.job && l.key !== this.keyOf(l);
  }

  /** 도면이 바뀌었으면 모두 다시 잰다. 이미 재고 있으면 그것이 끝나기를 기다린다 */
  async fresh(l: RoomList): Promise<void> {
    while (l.key !== this.keyOf(l)) await (l.job ??= this.measure(l).finally(() => (l.job = null)));
  }

  private async measure(l: RoomList): Promise<void> {
    const key = this.keyOf(l);
    const { st } = l;
    const shifts: Pt[] = [];
    for (const { from } of l.rooms) {
      const e = from?.spot && st.doc.entityIndex.get(from.top);
      const now = e && spotOf(st.doc, e);
      if (!now || shifts.length > 3) continue;
      const d = { x: now.x - from.spot!.x, y: now.y - from.spot!.y };
      if (Math.hypot(d.x, d.y) > 0 && !shifts.some((s) => Math.hypot(s.x - d.x, s.y - d.y) <= 1e-9 * Math.hypot(d.x, d.y))) shifts.push(d);
    }
    let until = performance.now() + SLICE;
    for (const r of l.rooms) {
      if (performance.now() > until) {
        // 오래 걸리면 화면을 그릴 틈을 준다. 그동안 이 줄들은 재는 중으로 보인다
        this.panel.render(l, true);
        await new Promise((ok) => setTimeout(ok));
        if (this.keyOf(l) !== key) return;
        until = performance.now() + SLICE;
      }
      this.again(l, r, shifts);
    }
    const ok = l.rooms.filter((r) => r.state === 'ok');
    twinsOf(raws(ok)).forEach((t, i) => {
      if (t >= 0) [ok[i]!.state, ok[i]!.twin] = ['same', ok[t]!.id];
    });
    l.key = key;
    this.panel.render(l);
  }

  private again(l: RoomList, r: Room, shifts: readonly Pt[]): void {
    const picker = this.picker(l.st, l.space, r.vp);
    if (!picker) {
      r.state = 'wait';
      return;
    }
    const look = this.look(l, picker);
    let m = look(r.seed, r.box);
    // 평면도를 통째로 옮겼으면 방도 따라간다: 이름 글이 옮겨진 만큼 비킨 자리에 같은 모양이 있을 때만
    if (typeof m === 'string' || !movedBox(r.box, m.box, { x: 0, y: 0 }) || Math.abs(m.region.a - r.raw) > 1e-6 * r.raw)
      for (const d of shifts) {
        const seed = { x: r.seed.x + d.x, y: r.seed.y + d.y };
        const n = look(seed, { minX: r.box.minX + d.x, minY: r.box.minY + d.y, maxX: r.box.maxX + d.x, maxY: r.box.maxY + d.y });
        if (typeof n === 'string' || !movedBox(r.box, n.box, d) || Math.abs(n.region.a - r.raw) > 1e-6 * r.raw) continue;
        [r.seed, m] = [seed, n];
        break;
      }
    if (typeof m === 'string') r.state = m;
    else this.read(l, r, m, picker);
  }

  /** 도면이나 보는 도면이 바뀐 뒤: 판을 맞추고, 값이 묵었으면 다시 잰다 */
  touch(): void {
    const l = this.current;
    if (!l) {
      this.panel.hide();
      return;
    }
    if (this.panel.wanted(l)) this.panel.show(l);
    if (this.stale(l)) void this.fresh(l);
  }

  /** 기다리는 사이 명령을 그만두었거나 다른 도면으로 갔는지 */
  gone(l: RoomList, ctx: CommandContext): boolean {
    return !!ctx.signal?.aborted || this.app.active !== l.st;
  }

  /** 명령이 끝났다 */
  ended(l: RoomList): void {
    if (l.rooms.length || this.app.busyCommand === 'ROOMAREAS') this.panel.render(l);
    else if (this.current === l) this.panel.close();
  }

  // --- 목록 고치기 ------------------------------------------------------------

  find = (l: RoomList, id: number): Room | undefined => l.rooms.find((r) => r.id === id);

  remove(l: RoomList, id: number): void {
    l.rooms = l.rooms.filter((r) => r.id !== id);
    l.notes.delete(id);
    if (l.sel === id) l.sel = null;
    this.changed(l);
  }

  clear(l: RoomList): void {
    const { rooms, space, table, notes } = l;
    l.cleared = { rooms, space, table, notes };
    [l.rooms, l.sel, l.table, l.notes] = [[], null, null, new Map()];
    this.changed(l);
  }

  restore(l: RoomList): void {
    if (!l.cleared || l.rooms.length) return;
    Object.assign(l, l.cleared, { cleared: null, key: '' });
    this.changed(l);
  }

  /** 이름을 고친다. 비우면 다시 도면의 글을 따른다 */
  rename(l: RoomList, id: number, name: string): void {
    const r = this.find(l, id);
    if (!r) return;
    const text = name.replace(/\s+/g, ' ').trim();
    if (text === r.name) return;
    r.typed = text !== '';
    r.name = text;
    if (!r.typed) l.key = '';
    this.changed(l);
  }

  setUnit(l: RoomList, unit: number | null): void {
    l.unit = unit;
    this.changed(l);
  }

  /** 줄을 더하거나 뺀 뒤: 겹친 줄이 하나만 남았을 수 있어 다시 잰다 */
  changed(l: RoomList): void {
    if (l.rooms.some((r) => r.state === 'same')) l.key = '';
    this.panel.render(l);
    void this.fresh(l);
    this.app.view.requestOverlay();
  }

  // --- 넣은 표와 글자 ----------------------------------------------------------

  /** 이 목록에서 넣은 글자의 글 */
  noteText(l: RoomList, r: Room, named: boolean): string {
    const area = escapeMText(labelArea(r.a, this.units(l)));
    return named && r.name ? `${escapeMText(r.name)}\\P${area}` : area;
  }

  private placedTable(l: RoomList): { e: TableEntity | InsertEntity; space: string } | null {
    const e = l.table && l.st.doc.entityIndex.get(l.table.handle);
    if (!e || (e.type !== 'ACAD_TABLE' && e.type !== 'INSERT')) return null;
    for (const [space, b] of l.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space) && b.entities.some((x) => x.handle === e.handle)) return { e, space };
    return null;
  }

  private placedNotes(l: RoomList): { r: Room; e: MTextEntity; named: boolean }[] {
    return l.rooms.flatMap((r) => {
      const n = l.notes.get(r.id);
      const e = n && l.st.doc.entityIndex.get(n.handle);
      return e?.type === 'MTEXT' ? [{ r, e: e as MTextEntity, named: n!.named }] : [];
    });
  }

  private tableTexts(l: RoomList, word: (ko: string) => string, pyeong: boolean): string[][] {
    const { columns, rows } = tableSheet(this.rows(l, word), { ...this.units(l), pyeong }, word);
    return [columns.map((_, i) => (i ? '' : word('방 면적표'))), columns, ...rows];
  }

  /** 도면에 넣은 표와 글자 가운데 지금 목록과 다른 것 */
  outdated(l: RoomList): { table: boolean; notes: number } {
    const t = this.placedTable(l);
    const data = t && readTable(t.e, l.st.doc)?.data;
    const want = data && this.tableTexts(l, l.table!.word, l.table!.pyeong);
    const cols = want?.[0]?.length ?? 0;
    const table = !!data && (data.cols !== cols || data.rows !== want!.length || want!.some((row, i) => row.some((s, k) => (data.cells[i * cols + k]?.text ?? '') !== cellText(s))));
    return { table, notes: this.placedNotes(l).filter(({ r, e, named }) => r.state !== 'ok' || e.text !== this.noteText(l, r, named)).length };
  }

  /** 넣은 표와 글자를 지금 목록에 맞춘다(한 번에 되돌려진다). 닫히지 않는 방의 글자는 그대로 둔다 */
  update(l: RoomList, ctx: CommandContext): void {
    const { st } = l;
    const ops: EditOp[] = [];
    let left = 0;
    for (const { r, e, named } of this.placedNotes(l)) {
      const text = this.noteText(l, r, named);
      if (r.state !== 'ok') left++;
      else if (e.text !== text && unlockedOnly(this.app, [e.handle]).length) ops.push({ kind: 'modify', block: l.space, before: e, after: { ...e, text } });
    }
    const t = this.outdated(l).table ? this.placedTable(l) : null;
    const rt = t && unlockedOnly(this.app, [t.e.handle]).length ? readTable(t.e, st.doc) : null;
    if (t && rt) {
      const texts = this.tableTexts(l, l.table!.word, l.table!.pyeong);
      const { data } = rt;
      // 줄 수가 같으면 사용자가 고친 서식을 남기고 글만 바꾼다
      const same = data.rows === texts.length && data.cols === texts[0]!.length;
      const next = same ? { ...data, cells: data.cells.map((c, i) => ({ ...c, text: cellText(texts[Math.floor(i / data.cols)]![i % data.cols]!) })) } : this.tableData(texts, rt.style, (data.cells[data.cols]?.height ?? rt.style.cells.header.height) / rt.style.cells.header.height);
      ops.push(...updateTableOps(st.doc, () => st.session.newHandle(), t.e, t.space, next, rt.style, rt.styleEntry?.handle).ops);
    }
    if (ops.length) st.session.commit({ label: 'ROOMAREAS', ops, group: ctx.group });
    ctx.print(ops.length ? '넣은 표와 글자를 지금 목록에 맞췄습니다.' : '고칠 것이 없습니다.');
    if (left) ctx.print(`닫히지 않는 방의 글자 ${left}개는 그대로 두었습니다.`);
  }

  /** 표의 글을 칸에 넣는다. k = 표 유형의 문자 높이에 곱할 배율 */
  private tableData(texts: readonly string[][], style: TableStyle, k: number): TableData {
    const [, columns, ...rows] = texts as [string[], string[], ...string[][]];
    const measure = cellMeasure(this.app, this.app.active!.doc, style);
    const data = createTable({ cols: columns.length, colWidth: 10, dataRows: rows.length, rowLines: 1, first: 'title', second: 'header' }, style);
    data.colWidths = colWidths({ columns, rows }, style.cells.data.height * k, style.hMargin * k, (t, head) => measure(t, head) * k);
    data.rowHeights = data.rowHeights.map((h) => h * k);
    data.baseRowHeights = [...data.rowHeights];
    texts.forEach((row, r) =>
      row.forEach((s, c) => {
        const cell = data.cells[r * data.cols + c]!;
        cell.text = cellText(s);
        if (Math.abs(k - 1) < 1e-9) return;
        // 여백은 표 유형의 것이라 키운 칸에서는 글을 위아래 가운데에 둔다
        const own = style.cells[data.rowKinds[r]!];
        cell.height = own.height * k;
        cell.align = ((own.align - 1) % 3) + 4;
      }),
    );
    return data;
  }

  /** 도면의 크기에 맞는 글자 높이: 방 이름들의 가운뎃값, 없으면 방 크기에서 */
  private textHeight(l: RoomList): number {
    const own = middle(l.rooms.flatMap((r) => (r.text ? [r.text.h] : [])));
    return own || Math.sqrt(middle(l.rooms.map((r) => r.a))) / 18;
  }

  async insertTable(l: RoomList, ctx: CommandContext): Promise<void> {
    const { app } = this;
    const { st } = l;
    const { doc } = st;
    const word = await drawnText(app, SHEET_WORDS);
    const pyeong = korean();
    const entry = currentTableStyle(doc);
    const style = entry?.style ?? defaultTableStyle(isMetric(doc));
    // 모형에는 방 이름의 크기로, 종이에는 표 유형 그대로. 표 유형이 그 도면의 크기에 맞으면(3배 안) 그것을 따른다
    const own = style.cells.data.height;
    const h = this.textHeight(l);
    const k = st.space === MODEL_SPACE && h > 0 && (h > own * 3 || h < own / 3) ? h / own : 1;
    const make = (): TableData => this.tableData(this.tableTexts(l, word, pyeong), style, k);
    const shape = make();
    const [w, tall] = [tableWidth(shape), tableHeight(shape)];
    const u = currentUcs(st);
    const p = await ctx.getPoint('테이블 삽입점 지정:', {
      rubber: (q) => {
        const o = toUcs(u, q);
        return [{ pts: ucsBox(u, q, toWcs(u, { x: o.x + w, y: style.flow === 1 ? o.y + tall : o.y - tall })), closed: true, dashed: true }];
      },
    });
    if (!('point' in p)) return;
    // 묻는 동안 판에서 이름을 고쳤을 수 있다
    await this.fresh(l);
    if (this.gone(l, ctx)) return;
    const r = addTableOps(doc, () => st.session.newHandle(), { space: st.space, data: make(), style, styleHandle: entry?.handle, insert: { x: p.point.x, y: p.point.y, z: currentElevation(app) }, rotation: u.angle, props: currentProps(app) });
    st.session.commit({ label: 'ROOMAREAS', ops: r.ops, group: ctx.group });
    app.lastCreated = [r.table.handle];
    l.table = { handle: r.table.handle, word, pyeong };
    this.panel.render(l);
    ctx.print(`방 ${this.rows(l).length}곳의 면적표를 넣었습니다.`);
  }

  /** 방마다 이름과 넓이를 글자로. 도면에 이름이 있으면 넓이만 그 아래에. 앞서 넣은 것은 고친다 */
  insertNotes(l: RoomList, ctx: CommandContext): void {
    const { app } = this;
    const { st } = l;
    const { doc } = st;
    const old = new Map(this.placedNotes(l).map((n) => [n.r.id, n]));
    const height = this.textHeight(l);
    const owner = doc.blocks.get(l.space)?.recordHandle;
    const u = currentUcs(st);
    const ops: EditOp[] = [];
    const put: [number, { handle: string; named: boolean }][] = [];
    let has = 0;
    for (const r of l.rooms) {
      if (r.state !== 'ok') continue;
      // 도면의 글과 같은 이름이면 다시 적지 않는다
      const named = r.name !== '' && !(r.text && !r.typed);
      const text = this.noteText(l, r, named);
      const before = old.get(r.id);
      if (before) {
        if (before.e.text === text) has++;
        else if (unlockedOnly(app, [before.e.handle]).length) {
          ops.push({ kind: 'modify', block: l.space, before: before.e, after: { ...before.e, text } });
          put.push([r.id, { handle: before.e.handle, named }]);
        }
        continue;
      }
      const picker = this.picker(st, l.space, r.vp);
      const texts = picker ? textsIn(doc, picker, r.box) : [];
      // 다른 때에 넣어 둔 같은 넓이가 있다
      if (texts.some((t) => r.inside(t.c) && t.lines.some((s) => s.trim() === labelArea(r.a, this.units(l))))) {
        has++;
        continue;
      }
      const e: MTextEntity = {
        ...entityDefaults(),
        ...currentProps(app),
        type: 'MTEXT',
        handle: st.session.newHandle(),
        ...(owner ? { owner } : {}),
        ...(l.space === MODEL_SPACE ? {} : { paperSpace: true }),
        insert: { x: 0, y: 0, z: 0 },
        height: r.text?.h ?? height,
        width: 0,
        attachment: 5,
        drawingDirection: 1,
        text,
        style: textStyle(doc),
        rotation: r.text ? angleOf(r.text.corners) : u.angle,
        lineSpacingStyle: 1,
        lineSpacingFactor: 1,
        backgroundFlags: 0,
        backgroundScale: 1.5,
      };
      this.place(r, e, texts);
      ops.push({ kind: 'add', block: l.space, entity: e });
      put.push([r.id, { handle: e.handle, named }]);
    }
    if (ops.length) st.session.commit({ label: 'ROOMAREAS', ops, group: ctx.group });
    for (const [id, n] of put) l.notes.set(id, n);
    this.panel.render(l);
    if (ops.length) ctx.print(`방 ${ops.length}곳에 면적 글자를 넣었습니다.`);
    if (has) ctx.print(`방 ${has}곳에는 이미 같은 글자가 있습니다.`);
  }

  /** 글자를 놓을 자리: 이름 바로 아래, 그 위, 방의 깊은 안쪽 가운데 방 안이고 다른 글과 겹치지 않는 첫 자리. 없으면 줄여서 다시 본다 */
  private place(r: Room, e: MTextEntity, texts: readonly PlacedText[]): void {
    const size = this.app.text.layoutMText({ text: e.text, height: e.height, width: 0, attachment: 5, lineSpacingStyle: 1, lineSpacingFactor: 1, style: this.app.active!.doc.textStyles.get(tableKey(e.style)) });
    const [w, h] = [size.maxX - size.minX, size.maxY - size.minY].map((v) => (Number.isFinite(v) && v > 0 ? v : e.height)) as [number, number];
    const [cos, sin] = [Math.cos(e.rotation), Math.sin(e.rotation)];
    const taken = texts.map((t) => boxOf(t.corners));
    const at = (c: Pt, k: number): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: c.x + ((x! * w * cos - y! * h * sin) * k) / 2, y: c.y + ((x! * w * sin + y! * h * cos) * k) / 2 }));
    const spots = (k: number): Pt[] => {
      const out: Pt[] = [];
      if (r.text) {
        const [a, b, , d] = r.text.corners as [Pt, Pt, Pt, Pt];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const tall = Math.hypot(d.x - a.x, d.y - a.y);
        for (const s of [0, 1, 2, -1]) {
          const down = s < 0 ? -(tall + (h * k) / 2 + e.height * 0.5) : (h * k) / 2 + e.height * (0.5 + s * 1.5);
          out.push({ x: mid.x + sin * down, y: mid.y - cos * down });
        }
      }
      return [...out, r.seed, ...deepPoints(r.rings, r.box, r.inside).slice(0, 40).map((q) => q.p)];
    };
    for (const k of [1, 0.7, 0.5])
      for (const c of spots(k)) {
        const q = at(c, k);
        const box = boxOf(q);
        if (!r.inside(c) || !q.every(r.inside) || taken.some((t) => Math.min(t.maxX, box.maxX) > Math.max(t.minX, box.minX) && Math.min(t.maxY, box.maxY) > Math.max(t.minY, box.minY))) continue;
        [e.insert, e.height] = [{ ...c, z: 0 }, e.height * k];
        return;
      }
    [e.insert, e.height] = [{ ...r.seed, z: 0 }, e.height / 2];
  }

  saveCsv(l: RoomList, ctx: CommandContext): void {
    download(new Blob([toCsv(csvSheet(this.rows(l), this.units(l), uiText))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_방면적표.csv', baseName(l.st.saveName)));
    // 보기 모드는 명령행이 숨어 있다
    if (this.app.viewOnly) toast('CSV 파일을 내려받았습니다.');
    else ctx.print('CSV 파일을 내려받았습니다.');
  }
}

const raws = (list: readonly Room[]): { a: number; box: Box }[] => list.map(({ raw: a, box }) => ({ a, box }));
const angleOf = ([a, b]: readonly Pt[]): number => Math.atan2(b!.y - a!.y, b!.x - a!.x);
const boxOf = (pts: readonly Pt[]): Box => {
  const b = emptyBox();
  for (const q of pts) growBox(b, q.x, q.y);
  return b;
};
const textStyle = (doc: CadDocument): string => {
  const s = doc.header.get('$TEXTSTYLE');
  return typeof s === 'string' && doc.textStyles.has(tableKey(s)) ? s : 'Standard';
};

/** 공간을 다시 그릴 때마다 바뀌는 수: 숨긴 객체는 다시 그린 다음에야 고르기에서 빠진다 */
const scenes = new WeakMap<object, number>();
let sceneSerial = 0;
function sceneNo(s: object): number {
  let n = scenes.get(s);
  if (!n) scenes.set(s, (n = ++sceneSerial));
  return n;
}

const made = new WeakMap<App, Rooms>();
export function roomsOf(app: App): Rooms {
  let r = made.get(app);
  if (!r) made.set(app, (r = new Rooms(app)));
  return r;
}
insideNotes.add((app, aim, region) => made.get(app)?.aside(aim, region) ?? null);

const WHY = {
  open: '이 자리를 둘러싼 닫힌 경계를 찾지 못했습니다. 문이나 벽이 열려 있으면 벽과 틈 설정에서 막을 틈을 정하거나 선으로 막은 뒤 누르십시오.',
  cut: '이 자리의 둘레에 객체가 너무 많아 닫힌 경계를 찾지 못했습니다.',
  /** 고르기를 바꾼 목록 */
  rule: '지금 고른 벽으로는 이 자리를 둘러싼 닫힌 경계를 찾지 못했습니다. 벽과 틈 설정을 고치십시오.',
};

/** 벽을 눌러 그 도면층만 벽으로 본다. 이어 누르면 넣고 뺀다 */
async function pressWalls(app: App, ctx: CommandContext, rooms: Rooms, l: RoomList, kept: Placed): Promise<void> {
  for (;;) {
    const r = await ctx.getPoint('벽으로 볼 객체 지정 또는 [모든 도면층(A)/방 누르기(R)]:', { keywords: [{ key: 'A', label: '모든 도면층' }, { key: 'R', label: '방 누르기' }], free: () => {} });
    if ('keyword' in r && r.keyword === 'A') {
      rooms.setRule(l, { ...l.rule, layers: plainRule().layers });
      ctx.print('보이는 도면층을 모두 벽으로 봅니다.');
      return;
    }
    if (!('point' in r)) return;
    if (rooms.gone(l, ctx)) return;
    const aim = aimsAt(app, kept, r.point, !!r.touch, undefined, true).at(-1);
    const key = aim && rooms.layerAt(l, aim, app.view.overlay.pickbox * aim.px * (r.touch ? 3 : 1));
    if (!key) {
      ctx.print('누른 자리에 벽으로 볼 객체가 없습니다.', 'err');
      continue;
    }
    rooms.setRule(l, pressLayer(l.rule, key));
    const names = ruleNames(l.rule, l.st.layers);
    ctx.print(names.length ? `벽으로 볼 도면층: ${names.map(ft).join(', ')}` : '벽으로 볼 도면층이 없습니다.', 'res');
  }
}

/** ROOMAREAS: 방 안을 이어 누른다. arg는 바로 할 일 하나(판의 단추가 부른다): T 표, L 글자, C CSV, S 넣은 것 맞추기, W 벽을 눌러 고르기 */
export async function roomAreas(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  // 조각을 받는 사이 도면을 닫았다
  if (!st) return;
  if (st.blockEdit) {
    ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
    return;
  }
  const rooms = roomsOf(app);
  const l = rooms.list(st);
  if (rooms.gone(l, ctx)) return;
  rooms.panel.show(l);
  try {
    await steps(app, ctx, rooms, l, arg?.trim().toUpperCase().slice(0, 1) ?? '');
  } finally {
    // 명령이 끝난 다음: 빈 목록이면 판을 닫고, 아니면 판의 단추를 맞춘다
    setTimeout(() => rooms.ended(l));
  }
}

async function steps(app: App, ctx: CommandContext, rooms: Rooms, l: RoomList, want: string): Promise<void> {
  await rooms.fresh(l);
  /** 넣거나 저장한다. 다시 잰 값으로만 */
  const send = async (key: string): Promise<void> => {
    await rooms.fresh(l);
    if (rooms.gone(l, ctx)) return;
    const n = rooms.rows(l).length;
    if (key === 'S') return rooms.update(l, ctx);
    if (!n) return ctx.print(l.rooms.length ? '넓이를 잰 방이 없습니다.' : '목록에 방이 없습니다. 먼저 방 안을 누르십시오.', 'err');
    if (n < l.rooms.length) ctx.print(`닫히지 않거나 겹친 줄 ${l.rooms.length - n}개는 뺐습니다.`);
    if (key === 'C') rooms.saveCsv(l, ctx);
    else if (key === 'L') rooms.insertNotes(l, ctx);
    else await rooms.insertTable(l, ctx);
  };
  if (want === 'C' || (/^[TLS]$/.test(want) && !app.viewOnly)) return send(want);
  const kept = new Placed();
  if (want === 'W') await pressWalls(app, ctx, rooms, l, kept);
  for (;;) {
    if (rooms.gone(l, ctx)) return;
    const keywords = [
      ...(app.viewOnly ? [] : [{ key: 'T', label: '표 넣기' }, { key: 'L', label: '글자 넣기' }]),
      { key: 'C', label: 'CSV 저장' },
      { key: 'W', label: '벽 고르기' },
      { key: 'U', label: '되돌리기' },
      { key: 'X', label: '종료' },
    ];
    const prompt = app.viewOnly ? '방 안쪽 점 지정 또는 [CSV 저장(C)/벽 고르기(W)/되돌리기(U)/종료(X)]:' : '방 안쪽 점 지정 또는 [표 넣기(T)/글자 넣기(L)/CSV 저장(C)/벽 고르기(W)/되돌리기(U)/종료(X)]:';
    const r = await ctx.getPoint(prompt, { keywords, free: () => {} });
    if ('enter' in r) return;
    if ('keyword' in r) {
      if (r.keyword === 'X') return;
      if (r.keyword === 'W') {
        await pressWalls(app, ctx, rooms, l, kept);
        continue;
      }
      if (r.keyword === 'U') {
        const last = l.rooms.at(-1);
        if (last) rooms.remove(l, last.id);
        else ctx.print('목록에 방이 없습니다. 먼저 방 안을 누르십시오.', 'err');
      } else await send(r.keyword);
      continue;
    }
    if (!('point' in r)) continue;
    await rooms.fresh(l);
    if (rooms.gone(l, ctx)) return;
    const aim = aimsAt(app, kept, r.point, !!r.touch, undefined, true).at(-1);
    const got = aim ? rooms.add(l, aim) : 'open';
    if (got === 'space') ctx.print('목록에는 한 공간의 방만 담습니다. 다른 공간을 재려면 목록을 모두 지우십시오.', 'err');
    else if (typeof got === 'string') ctx.print(WHY[got === 'open' && !isPlain(l.rule) ? 'rule' : got], 'err');
    else {
      const { room, old } = got;
      const [u, no] = [rooms.units(l), l.rooms.indexOf(room) + 1];
      const [area, per] = [areaTexts(room.a, u).join(' · '), lengthTexts(room.per, u)[0]!];
      const name = room.name ? ` ${ft(room.name)}` : '';
      ctx.print(old ? `${no}번${name}: 이미 목록에 있습니다.` : `${no}번${name}: 면적 = ${area}, 둘레 = ${per}`, 'res');
      rooms.changed(l);
    }
  }
}

