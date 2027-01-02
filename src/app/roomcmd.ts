/**
 * 방마다의 면적표(ROOMAREAS — 777차): 방 안을 이어 누르면 번호 · 이름 · 넓이 · 둘레가 한 줄씩 쌓이고, 도면에 표나 글자로 넣거나 CSV로 저장한다.
 * AutoCAD에 같은 명령이 없어 모두 정한 것이다. 이름과 단위와 합계의 셈은 rooms.ts, 목록 판과 화면의 그림은 roompanel.ts, 닫힌 자리는 빠른 측정(quickmeasure.ts)
 *
 *  - 목록은 도면마다 하나이고 도면 파일이 아니라 이 브라우저에 간직한다(roomkeep.ts — 779차). 명령을 다시 부르면 간직한 방들을 지금 도면으로 다시 재어
 *    앞 값과 견준다(roomrecall.ts · roompast.ts). 한 공간의 자리만 담는다(배치의 자리와 모형의 방은 섞지 않는다). 배치에서 누르면 빠른 측정처럼
 *    뷰포트 하나로 보이는 모형의 방을 모형의 값으로 잰다. 방이 화면이나 뷰포트에 일부만 보여도 방 전체를 잰다(빠른 측정은 다 보이는 것만)
 *  - 목록의 값은 늘 지금 보이는 도면을 잰 것이다: 도면을 고치거나 되돌리거나 도면층을 끄거나 참조를 이으면 모든 줄을 다시 잰다. 닫히지 않게 된 줄은
 *    마지막 값을 까닭과 함께 남기고 합계 · 표 · CSV에서 뺀다. 되돌려 다시 닫히면 돌아온다. 두 줄이 한 자리가 되면 뒤의 줄을 뺀다
 *  - 이름은 도면의 글을 따라간다. 사용자가 고친 이름은 그대로 두고, 비우면 다시 도면의 글을 따른다
 *  - 도면에 넣은 표와 글자는 저절로 바뀌지 않는다. 지금 목록과 다르면 판이 알리고 한 번에 맞춘다
 *  - 무엇을 벽으로 볼지, 안쪽 도형을 뺄지, 열린 자리를 얼마까지 막을지는 목록마다 고른다(roomrule.ts — 778차). 바꾸면 모든 줄을 다시 잰다
 */
import type { CadDocument, MTextEntity, ViewportEntity } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { blockStamp } from '../core/blockstamp';
import { toCsv } from '../edit/extract';
import { escapeMText } from '../edit/field/evaluate';
import { type Piece, pathLength, pieceNearest } from '../edit/geom/curve';
import { affinePiece } from '../edit/geom/placed';
import type { Box } from '../edit/geom/math';
import { emptyBox, growBox } from '../edit/geom/math';
import type { EditOp } from '../edit/session';
import { currentLanguage, translate } from '../../site/i18n-core.mjs';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { currentProps } from './draw';
import { drawnText } from './drawntext';
import { baseName, download } from './export';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import type { Picker } from './pick';
import { type Aim, aimsAt, insideNotes } from './quickcmd';
import { NOT_KEPT } from './prefstore';
import { Placed, QuickLook, type Region, guessCap, insideOf, ringOf } from './quickmeasure';
import { recentTimeLabel } from './recent';
import { xrefOfDoc } from './refs';
import type { Way, WayKind } from '../edit/hatch/doorways';
import { type Told, heightsAt } from '../edit/finish/openings';
import { openingsFor } from './openread';
import { type Choice, type Finish, type Quantity, type Settled, type Walls, noFinish, quantityOf, saidIn, sameSpot, settle, settleBy, spotsIn, wallsOf, waysIn } from './roomfinish';
import { type KeptList, type KeptRoom, type Past, STAY, type Shift, dropList, keptLists, markOf, newUid, packList, putList, sameFile, shiftOf, sliced } from './roomkeep';
import { RoomPanel, wayNote, wayTexts } from './roompanel';
import { type NowRoom, type PastRow, VERDICTS, type Verdict, judge, pastSheet, sameShape, shapeOf, turnOf } from './roompast';
import { type Offer, bring, findKept, ownList, tryKept } from './roomrecall';
import { fileGet } from './filekeep';
import { type RoomFinish, type RoomRow, type RoomUnits, SHEET_WORDS, areaTexts, csvSheet, deepPoints, framedTexts, labelArea, lengthOf, lengthTexts, pickName, tableSheet, twinsOf, unitsOf, within } from './rooms';
import { type RoomRule, THICK, isPlain, plainRule, pressLayer, ruleKey, ruleNames, ruleNotes, scopeOf, shutsEnds } from './roomrule';
import { type PlacedText, spotOf, textsIn } from './roomtext';
import { savedListeners } from './save';
import { viewportXf } from './scene';
import { BASIS_KEEP } from '../edit/basis/mark';
import { isAside } from '../edit/elev/name';
import { extentOfPiece } from './snap-app';
import { placeTable, placedTable, refitOps, tableDiffers, titleOf } from './sheettable';
import { cellText } from './tablefit';
import { toast } from './ui/dom';
import { currentUcs } from './ucs';
import type { Pt } from './view';
import { throughViewport } from './vpsnap';

/** open = 닫히지 않음, cut = 둘레에 객체가 너무 많음, vague = 닫혔지만 벽 끝인지 알 수 없는 곳이 있어 재지 않음, same = 앞 줄과 한 자리, wait = 아직 재지 못함(공간의 그림을 기다린다) */
export type RoomState = 'ok' | 'open' | 'cut' | 'vague' | 'same' | 'wait';

export interface Room extends NowRoom {
  id: number;
  /** 간직한 줄의 이름표: 다시 열어도, 새 판에서도 같다 */
  uid: string;
  /** 사용자가 앞 목록의 그 방이라고 했다 */
  sure: boolean;
  /** 앞 방의 자리에서 지금 방의 밖에 남은 닫힌 자리: 방이 나뉜 듯하다 */
  rest: Pt | null;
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
  /** 바깥 고리의 둘레(full은 안쪽 도형의 둘레까지) */
  rim: number;
  box: Box;
  rings: Pt[][];
  /** 바깥 고리와 안쪽 도형들의 조각(면적 산출 근거가 나눈다 — 798차) */
  loops: readonly (readonly Piece[])[];
  /** 막고 잰 열린 자리들(778차) */
  openings: Pt[][];
  /** 막고 잰 벽 끝들과, 벽인지 알 수 없어 막지 않은 끝들(780차) */
  jambs: Pt[][];
  doubts: Pt[][];
  /** 도면의 단위를 몰라 벽의 두께를 가늠할 수 없다 */
  unitless: boolean;
  /** 벽 끝을 막지 않고 잰 모양. 막은 것이 없으면 null */
  bare: Omit<NowRoom, 'drawn'> | null;
  /** 누른 자리인지(안쪽 도형 안은 밖) */
  inside: (p: Pt) => boolean;
  /** 이 방만의 천장 높이(도면 단위 — 787차). null이면 목록의 높이 */
  tall: number | null;
  /** 문인지 창인지 모르는 자리를 사용자가 정한 것들 */
  said: Settled[];
  /** 벽에서 찾은 문과 창. 마감 물량을 적을 때만 찾고, 둘레에 객체가 너무 많으면 null */
  walls: Walls | null;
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
  /** 마감 물량을 적는지와 넣은 높이들(787차) */
  finish: Finish;
  /** 강조할 줄 */
  sel: number | null;
  /** 잰 도면의 상태 */
  key: string;
  job: Promise<unknown> | null;
  /** 도면에 넣은 표와 글자 */
  table: { handle: string; word: (ko: string) => string; pyeong: boolean } | null;
  notes: Map<number, { handle: string; named: boolean }>;
  /** 모두 지운 목록: 다시 방을 더하기 전까지 되살릴 수 있다 */
  cleared: Pick<RoomList, 'rooms' | 'space' | 'table' | 'notes' | 'past'> | null;
  /** 간직한 목록을 찾아보았는지: 찾은 것을 명령이 받았거나, 판에서 직접 골랐거나, 이미 방이 있다 */
  looked: boolean;
  /** 찾는 중인 것과 그때 도면의 상태 */
  seeking: { key: string; job: Promise<Offer | null> } | null;
  /** 이 브라우저에 간직한 이 도면의 기록(마지막으로 읽거나 쓴 것) */
  kept: KeptList | null;
  /** 견주는 앞 목록 */
  past: Past | null;
  /** 쓸지 묻는 앞 목록 */
  offer: Offer | null;
  /** 다시 연 목록의 값이 모두 그대로면 그 목록의 이름과 때 */
  sames: { name: string; time: number } | null;
}

const korean = (): boolean => currentLanguage(typeof location === 'undefined' ? '/' : location.href) === 'ko';
const ringsOf = (r: Region, box: Box): Pt[][] => r.loops.map((l) => ringOf(l, Math.max(box.maxX - box.minX, box.maxY - box.minY) / 4000));
const middle = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
/** 두 상자가 d만큼 옮긴 같은 상자인지 */
function movedBox(a: Box, b: Box, d: Pt): boolean {
  const slack = 1e-6 * Math.max(a.maxX - a.minX, a.maxY - a.minY) + 1e-12 * Math.max(Math.abs(b.maxX), Math.abs(b.maxY));
  return [a.minX + d.x - b.minX, a.maxX + d.x - b.maxX, a.minY + d.y - b.minY, a.maxY + d.y - b.maxY].every((q) => Math.abs(q) <= slack);
}

/** 바깥 고리를 두른 네모. deg를 주면 -deg도 돌린 고리의 것 */
const coverOf = ({ loops }: Region, deg = 0): Box => {
  const cover = emptyBox();
  const [c, s] = turnOf(deg);
  for (const pc of loops[0]!) {
    const { box: b } = extentOfPiece(deg ? affinePiece(pc, [c, -s, s, c, 0, 0]) : pc);
    growBox(cover, b.minX, b.minY);
    growBox(cover, b.maxX, b.maxY);
  }
  return cover;
};
/** 한 도면의 방은 모두 같은 각으로 견주므로 마지막 각의 것만 남긴다 */
function turnedOf(r: Region): (deg: number) => Box {
  let last: [number, Box] | null = null;
  return (deg) => (last?.[0] === deg ? last : (last = [deg, coverOf(r, deg)]))[1];
}
/** 마감 물량을 켠 표는 비고에 문과 창의 폭이 늘어선다: 글자 높이의 이만큼에서 줄을 바꾼다 */
const wideOf = (l: RoomList): number => (l.finish.on ? 30 : Infinity);
/** 줄마다 까닭을 따로 말하는 고르기 */
const LOOSE = { isles: true, gap: 0, ends: 'sure' } as const;

export interface Measured {
  region: Region;
  box: Box;
  cover: Box;
  turned: NowRoom['turned'];
  rings: Pt[][];
  inside: (p: Pt) => boolean;
  /** 벽 끝을 막지 않고 잰 모양. 막은 것이 없으면 null */
  bare: Omit<NowRoom, 'drawn'> | null;
}
export type Look = (p: Pt, view: Box) => Measured | 'open' | 'cut';
/** 보는 네모를 넓히는 배수: 먼저 둘레까지, 닫힌 경계가 없으면 구석을 크게 보며 누른 넓은 방과 벽을 지워 이어진 옆방까지 */
const REACH = [1.5, 12];
/** 목록에 있던 방은 더 멀리까지: 욕실 문을 열어 이어진 긴 복도도 닫힌 자리다(779차) */
const FAR = [...REACH, 40];

export class Rooms {
  private readonly kept = new Placed();
  private readonly lists = new WeakMap<DocState, RoomList>();
  private serial = 0;
  readonly panel: RoomPanel;

  constructor(readonly app: App) {
    this.panel = new RoomPanel(this);
    app.edited.add(() => this.touch());
    app.activated.add(() => this.touch());
    // 저장했으면 지금 값이 그 파일의 값이다. 다른 이름으로 저장했으면 새 기록이 된다
    savedListeners.add((st) => {
      onFile.add(st);
      const l = this.lists.get(st);
      if (l) void this.fresh(l).then(() => this.keep(l));
    });
  }

  /** 지금 도면의 목록(없으면 만든다) */
  list(st: DocState): RoomList {
    let l = this.lists.get(st);
    if (!l) this.lists.set(st, (l = { st, space: st.space, rooms: [], rule: plainRule(), unit: null, finish: noFinish(), sel: null, key: '', job: null, table: null, notes: new Map(), cleared: null, looked: false, seeking: null, kept: null, past: null, offer: null, sames: null }));
    return l;
  }

  /** 그 도면의 방들을 다른 고르기로 다시 잰 목록(내역서의 두 판 견주기 — 833차). 판에도 이 브라우저의 기록에도 남지 않는다. seeds = 잴 자리들: 한 방에 둘이면 앞의 것이 남는다 */
  async lent(st: DocState, like: Pick<RoomList, 'rule' | 'unit' | 'finish'>, seeds: readonly Pick<Room, 'seed' | 'box' | 'isle' | 'tall' | 'said' | 'typed' | 'name'>[]): Promise<RoomList> {
    const l: RoomList = { ...this.list(st), ...like, space: MODEL_SPACE, rooms: seeds.map((r) => ({ ...this.blank(newUid(), r.seed, r.box), isle: r.isle, tall: r.tall, said: r.said, typed: r.typed, name: r.name })) };
    await this.fresh(l);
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
      const fin = this.finishOf(l, r);
      return [{ no: i + 1, name: r.name, a: r.a, per: r.per, ...(note ? { note } : {}), ...(fin ? { fin } : {}) }];
    });
  }

  /** 표와 CSV에 낼 줄: 면적 산출 근거에서 적은 층과 용도까지(807차) */
  private withUse(l: RoomList, word: (ko: string) => string = uiText): RoomRow[] {
    const kept = (fileGet(BASIS_KEEP, l.st) as { items?: Record<string, { use?: unknown; floor?: unknown } | undefined> } | undefined)?.items ?? {};
    const own = (no: number, k: 'floor' | 'use'): Partial<RoomRow> => ((v) => (typeof v === 'string' && v.trim() ? { [k]: v.trim().slice(0, 80) } : {}))(kept[`r:${l.rooms[no - 1]!.uid}`]?.[k]);
    return this.rows(l, word).map((r) => ({ ...r, ...own(r.no, 'floor'), ...own(r.no, 'use') }));
  }

  /** 표와 CSV의 비고: 처음 고르기와 다르게 잰 것. 모두 처음 값이면 비었다 */
  private noteOf(l: RoomList, r: Room, word: (ko: string) => string): string {
    const u = this.units(l);
    const gaps = r.openings.map((o) => lengthTexts(lengthOf(o), u)[0]!);
    return [...ruleNotes(l.rule, ruleNames(l.rule, l.st.layers), word), ...(gaps.length ? [`${word('막은 자리')}: ${gaps.join(' + ')}`] : []), ...(r.jambs.length ? [`${word('막은 벽 끝')}: ${r.jambs.length}`] : []), ...(r.doubts.length ? [word('벽인지 모를 두 줄 사이 포함')] : []), ...(r.out || !r.isles.n ? [] : [word('안쪽 도형 포함')])].join(' / ');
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
    const why = [...(isPlain({ ...l.rule, ...LOOSE }) ? [] : ['고른 벽만 봅니다.']), ...(r.openings.length ? ['열린 자리를 막았습니다.'] : []), ...(r.jambs.length ? ['막히지 않은 벽 끝을 막아 벽 속을 뺐습니다.'] : []), ...(r.out || !r.isles.n ? [] : ['안쪽 도형을 빼지 않았습니다.'])];
    return why.length ? [uiFill('방 면적표의 {0}번은 {1}입니다.', String(i + 1), areaTexts(r.a, this.units(l))[0]!), ...why.map(uiText)].join(' ') : null;
  }

  // --- 재기 -----------------------------------------------------------------

  /** 이 공간(뷰포트 너머면 그 뷰포트로 본)의 고르기. 아직 그리지 않은 공간이면 null */
  picker(st: DocState, space: string, vp: Room['vp']): Picker | null {
    const own = this.app.pickerFor(st, space);
    if (!own || space !== MODEL_SPACE) return own;
    const e = vp && st.doc.blocks.get(tableKey(vp.layout))?.entities.find((x) => x.handle === vp.handle);
    // 뷰포트를 지웠거나 뷰포트 없이 눌렀으면 모형의 도면층만. 지금 들어가 있는 뷰포트의 동결은 따르지 않는다
    return throughViewport(e?.type === 'VIEWPORT' ? viewportXf(st.doc, e as ViewportEntity) : { frozen: new Set<string>() }, own, st.layers);
  }

  /** 자리를 재는 함수: 화면에 일부만 보이는 방도, 벽을 옮기거나 지워 넓어진 방도 전체를 잰다 */
  look(l: Pick<RoomList, 'st' | 'rule' | 'unit'>, picker: Picker, far = false): Look {
    const { doc, gen } = l.st;
    const scope = scopeOf(l.rule, unitsOf(l.st.units, l.unit, false).mm);
    return (p, v) => {
      const size = Math.max(v.maxX - v.minX, v.maxY - v.minY);
      let cut = false;
      let region: Region | null = null;
      for (const wide of far ? FAR : REACH) {
        if (region || cut) break;
        const pad = size * wide;
        const view: [number, number, number, number] = [Math.min(v.minX, p.x) - pad, Math.min(v.minY, p.y) - pad, Math.max(v.maxX, p.x) + pad, Math.max(v.maxY, p.y) + pad];
        region = new QuickLook({ doc, gen, picker, view, px: size / 400, tol: 0, ax: { x: 1, y: 0 }, skip: isAside, ...scope }, this.kept).region(p, () => (cut = true));
      }
      if (!region) return cut ? 'cut' : 'open';
      const rough = emptyBox();
      for (const q of ringOf(region.loops[0]!, size / 4000)) growBox(rough, q.x, q.y);
      const { bare } = region;
      return { region, bare: bare ? shapeOf(bare, coverOf(bare), turnedOf(bare)) : null, box: rough, cover: coverOf(region), turned: turnedOf(region), rings: ringsOf(region, rough), inside: insideOf(region, Math.max(rough.maxX - rough.minX, rough.maxY - rough.minY) / 4000) };
    };
  }

  /** 잰 자리에 적힌 이름. mid = 같은 글이 여럿이면 가까운 것을 고를 자리 */
  nameIn(l: RoomList, m: Measured, picker: Picker, out: boolean, mid: Pt): { text: string; from: PlacedText } | null {
    const own = new Set([...l.notes.values()].map((n) => n.handle));
    const texts = textsIn(l.st.doc, picker, m.box).filter((t) => !own.has(t.top) && !isAside(l.st.doc.entityIndex.get(t.top)));
    // 방의 글에 이름이 없으면 이름표의 테두리 안을 본다. 안쪽 도형을 빼지 않으면 그 안의 글도 이 방의 것이다
    const rest = (): PlacedText[] => (out ? framedTexts(texts, m.rings.slice(1)) : texts.filter((t) => within(m.rings[0]!, t.c)));
    return pickName(texts.filter((t) => m.inside(t.c)), mid) ?? (m.rings.length > 1 ? pickName(rest(), mid) : null);
  }

  read(l: RoomList, r: Room, m: Measured, picker: Picker): void {
    const { a, per, isles, loops, openings = [], jambs = [], doubts = [], vague } = m.region;
    [r.box, r.cover, r.turned, r.bends, r.rings, r.inside, r.openings, r.jambs, r.doubts, r.state] = [m.box, m.cover, m.turned, loops.reduce((n, q) => n + q.length, 0), m.rings, m.inside, openings, jambs, doubts, vague ? 'vague' : 'ok'];
    r.loops = loops;
    r.unitless = vague === 'unit';
    r.out = r.isle ?? l.rule.isles;
    const found = this.nameIn(l, m, picker, r.out, r.seed);
    const e = found && l.st.doc.entityIndex.get(found.from.top);
    r.from = e ? { top: e.handle, spot: spotOf(l.st.doc, e) } : null;
    r.text = found && { corners: found.from.corners, h: found.from.h };
    r.drawn = found?.text ?? '';
    if (!r.typed) r.name = found?.text ?? '';
    // 믿을 수 없는 넓이는 적지 않는다: 값은 마지막으로 잰 것이 남는다
    if (vague) return;
    r.walls = l.finish.on ? this.wallsAt(l, m, picker, r.said) : null;
    [r.raw, r.isles, r.bare] = [a, { n: loops.length - 1, a: isles }, m.bare];
    [r.full, r.rim] = [per, loops.length > 1 ? pathLength({ pieces: loops[0]!, closed: true, z: 0 }) : per];
    [r.a, r.per] = r.out ? [a, per] : [a + isles, r.rim];
  }

  /** 잰 자리의 벽에서 문과 창을 찾는다. 벽으로 고르지 않은 도면층의 문짝과 유리도 보고, 끊긴 선은 문이 도는 호만 본다. 객체가 너무 많으면 null */
  private wallsAt(l: RoomList, { region, box: b }: Measured, picker: Picker, said: readonly Settled[]): Walls | null {
    const { doc, gen } = l.st;
    const { mm } = unitsOf(l.st.units, l.unit, false);
    const cap = mm ? THICK / mm : guessCap(region.a);
    const [w, tall] = [b.maxX - b.minX, b.maxY - b.minY];
    const look = new QuickLook({ doc, gen, picker, view: [b.minX, b.minY, b.maxX, b.maxY], px: 1, tol: 0, ax: { x: 1, y: 0 }, skip: isAside, walls: { layer: () => true, broken: false, arcs: true } }, this.kept);
    // 옆방으로 열린 문짝의 끝까지 보아야 그 문이 어느 벽의 것인지 안다
    const near = look.beside({ x: b.minX + w / 2, y: b.minY + tall / 2 }, Math.max(w, tall) / 2 + 5 * cap);
    return near && settle(wallsOf(doc, region, near, cap), said);
  }

  /** 이 줄의 천장 높이와 마감 물량. 적지 않거나 문과 창을 찾지 못했으면 null */
  quantity(l: RoomList, r: Room): Quantity | null {
    if (!l.finish.on || r.state !== 'ok' || !r.walls) return null;
    const { mm } = this.units(l);
    const told = this.highs(l);
    return quantityOf(r.walls, r.tall ?? l.finish.tall, l.finish, (q) => ((t) => t && t.h / mm!)(told.get(q)));
  }
  private readonly heights = new WeakMap<RoomList, { gen: number; walls: (Walls | null)[]; by: unknown[]; got: ReadonlyMap<Way, Told> }>();
  /** 문과 창마다 창호표에서 읽은 부호와 높이(817차). 모르는 자리는 부호가 말하면 그것으로 정한다(818차). 방들을 다시 재거나 도면을 고칠 때만 다시 맞춘다 */
  highs(l: RoomList): ReadonlyMap<Way, Told> {
    let walls = l.rooms.map((r) => (r.state === 'ok' ? r.walls : null));
    const { mm } = this.units(l);
    const by = [mm, l.finish.on, l.finish.sched, l.finish.given, l.space];
    const had = this.heights.get(l);
    if (had && had.gen === l.st.gen && had.walls.length === walls.length && had.walls.every((w, i) => w === walls[i]) && by.every((x, i) => x === had.by[i])) return had.got;
    // 앞에서 부호로 정한 것은 풀고 다시 맞춘다: 부호나 창호표가 달라졌을 수 있다
    for (const r of l.rooms) if (r.walls?.ways.some((q) => q.mark)) r.walls = settle(r.walls, r.said);
    walls = l.rooms.map((r) => (r.state === 'ok' ? r.walls : null));
    const ways = walls.flatMap((w) => w?.ways.filter((q) => q.kind === 'door' || q.kind === 'window' || q.kind === 'unsure') ?? []);
    const open = l.finish.on && mm && l.finish.sched && ways.length ? openingsFor(l.st, l.finish.given).got : null;
    const told = new Map(open?.sizes.size ? heightsAt(ways.map((q) => ({ a: q.a, b: q.b, w: q.w * mm! })), open, l.space, mm!).flatMap((t, i): [Way, Told][] => (t ? [[ways[i]!, t]] : [])) : []);
    const got = new Map<Way, Told>();
    l.rooms.forEach((r, i) => {
      const was = walls[i];
      if (!was) return;
      const now = settleBy(was, (q) => ((t) => (t?.says ? { mark: t.mark, as: t.says } : null))(told.get(q)));
      was.ways.forEach((q, k) => ((t) => t && now.ways[k]!.kind !== 'unsure' && got.set(now.ways[k]!, t))(told.get(q)));
      r.walls = walls[i] = now;
    });
    this.heights.set(l, { gen: l.st.gen, walls, by, got });
    return got;
  }

  /** 표와 CSV에 적을 마감 물량 */
  private finishOf(l: RoomList, r: Room): RoomFinish | null {
    const q = this.quantity(l, r);
    const widths = (k: WayKind): number[] => waysIn(r.walls!, k).map((x) => x.w);
    return q && { skirt: q.skirt, wall: q.wall, tall: r.tall ?? l.finish.tall, door: widths('door'), open: widths('open'), window: widths('window'), unsure: widths('unsure'), loose: r.walls!.loose.n, told: [...this.highs(l)].flatMap(([q, t]) => (r.walls!.ways.includes(q) ? [{ mark: t.mark, h: t.h / this.units(l).mm! }] : [])), said: saidIn(r.walls!).map((x) => ({ as: x.kind as Choice, w: x.w })), odd: r.walls!.odd.length > 0 };
  }

  /** 마감 물량을 켜고 끄거나 높이를 넣는다. 켜면 벽을 다시 본다 */
  setFinish(l: RoomList, to: Partial<Finish>): void {
    l.finish = { ...l.finish, ...to };
    this.changed(l);
  }

  /** 이 방만의 천장 높이. null이면 목록의 높이를 따른다 */
  setTall(l: RoomList, id: number, tall: number | null): void {
    const r = this.find(l, id);
    if (!r || r.tall === tall) return;
    r.tall = tall;
    this.changed(l);
  }

  /** 문인지 창인지 모르는 자리를 정한다. null이면 다시 모르는 자리로 */
  settle(l: RoomList, id: number, { a, b, ink }: Way, as: Choice | null): void {
    const r = this.find(l, id);
    if (!r?.walls || !ink) return;
    const { slop } = r.walls;
    r.said = [...r.said.filter((q) => !sameSpot(q, { a, b }, slop)), ...(as ? [{ a, b, as, ink }] : [])];
    r.walls = settle(r.walls, r.said);
    this.changed(l);
  }

  /** 누른 자리에 보이는 모르거나 정한 자리. 작은 방에서는 방 안을 누른 것이 먼저다 */
  spotAt(l: RoomList, { p, px, space }: Aim, touch: boolean): { room: Room; way: Way } | null {
    if (!l.finish.on || l.space !== space) return null;
    let best: { room: Room; way: Way; d: number } | null = null;
    for (const room of l.rooms) {
      if (room.state !== 'ok' || !room.walls) continue;
      const { minX, minY, maxX, maxY } = room.box;
      const reach = Math.min((touch ? 22 : 10) * px, 0.2 * Math.min(maxX - minX, maxY - minY));
      for (const way of spotsIn(room.walls)) {
        const d = pieceNearest({ k: 'line', a: way.a, b: way.b }, p).d;
        if (d <= reach && d < (best?.d ?? Infinity)) best = { room, way, d };
      }
    }
    return best;
  }

  /** 아직 재지 않은 줄 */
  blank(uid: string, seed: Pt, box: Box): Room {
    return { id: ++this.serial, uid, sure: false, rest: null, isle: null, out: true, seed, vp: null, name: '', typed: false, drawn: '', from: null, text: null, state: 'wait', twin: 0, a: 0, per: 0, raw: 0, full: 0, rim: 0, isles: { n: 0, a: 0 }, box, cover: box, turned: () => box, bends: 0, rings: [], loops: [], openings: [], jambs: [], doubts: [], unitless: false, bare: null, inside: () => false, tall: null, said: [], walls: null };
  }

  /** 누른 자리를 목록에 더한다. 이미 있는 방이면 그 줄, 재지 못했으면 까닭 */
  add(l: RoomList, aim: Aim): { room: Room; old: boolean } | 'space' | 'open' | 'cut' {
    const { st } = l;
    if (!l.rooms.length) l.space = aim.space;
    if (l.space !== aim.space) return 'space';
    const vp = aim.vp ? { layout: st.displaySpace, handle: aim.vp } : null;
    const has = l.rooms.find((r) => (r.state === 'ok' || r.state === 'vague') && r.vp?.handle === vp?.handle && r.inside(aim.p));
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
    const room: Room = { ...this.blank(newUid(), seed, m.box), vp };
    this.read(l, room, m, picker);
    // 다른 뷰포트로 눌렀어도 같은 방이면 한 줄이다
    const ok = l.rooms.filter((r) => r.state === 'ok');
    const twin = room.state === 'ok' ? ok[twinsOf(raws([...ok, room])).at(-1)!] : undefined;
    if (twin) {
      l.sel = twin.id;
      return { room: twin, old: true };
    }
    l.rooms.push(room);
    [l.sel, l.cleared] = [room.id, null];
    return { room, old: false };
  }

  /** 목록의 값을 가르는 도면의 상태 */
  keyOf(l: RoomList): string {
    const { st, space, rule } = l;
    const scene = st.scenes.get(space);
    const refs = [scene?.source, st.edits.get(space)?.overlay?.source].flatMap((s) => s?.xrefs ?? []).map((x) => xrefOfDoc(st.doc, x.key)?.docId ?? 0);
    // 두 줄 벽의 두께가 단위를 따르므로 벽 끝이나 틈을 막을 때는 단위도 값을 가른다
    return [st.gen, st.layerVersion, blockStamp(st.doc), scene ? sceneNo(scene) : 0, ...refs, isPlain(rule) ? '' : ruleKey(rule), rule.gap || shutsEnds(rule) || l.finish.on ? this.units(l).mm : '', l.finish.on].join(' ');
  }

  /** 도면이 바뀌었는데 아직 다시 재지 않았는지 */
  stale(l: RoomList): boolean {
    return !l.job && l.key !== this.keyOf(l);
  }

  /** 도면이 바뀌었으면 모두 다시 잰다. 이미 재고 있으면 그것이 끝나기를 기다린다 */
  async fresh(l: RoomList): Promise<void> {
    let did = false;
    while (l.key !== this.keyOf(l)) {
      did = true;
      await (l.job ??= this.measure(l).finally(() => (l.job = null)));
    }
    if (did) this.keep(l);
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
    // 재는 동안 이 줄들은 재는 중으로 보인다
    const pause = sliced(() => this.panel.render(l, true));
    for (const r of l.rooms) {
      if ((await pause()) && this.keyOf(l) !== key) return;
      this.again(l, r, shifts);
    }
    this.pair(l);
    l.key = key;
    // 고친 도면이면 다시 연 때의 말은 지난 말이다
    if (l.sames && !this.asKept(l)) l.sames = null;
    this.panel.render(l);
  }

  /** 한 자리가 된 줄은 하나만 남긴다: 앞의 줄, 앞 목록이 있으면 그 방인 것이 분명한 줄 */
  pair(l: RoomList): void {
    const ok = l.rooms.filter((r) => r.state === 'ok');
    if (l.past) {
      const rank = new Map(ok.map((r) => [r, RANK[this.verdict(l, r)!]]));
      ok.sort((a, b) => rank.get(a)! - rank.get(b)!);
    }
    twinsOf(raws(ok)).forEach((t, i) => {
      if (t >= 0) [ok[i]!.state, ok[i]!.twin] = ['same', ok[t]!.id];
    });
  }

  private again(l: RoomList, r: Room, shifts: readonly Pt[]): void {
    const picker = this.picker(l.st, l.space, r.vp);
    if (!picker) {
      r.state = 'wait';
      return;
    }
    const look = this.look(l, picker, true);
    let m = look(r.seed, r.box);
    // 평면도를 통째로 옮겼으면 방도 따라간다: 이름 글이 옮겨진 만큼 비킨 자리에 같은 모양이 있을 때만
    if (typeof m === 'string' || !movedBox(r.box, m.box, { x: 0, y: 0 }) || Math.abs(m.region.a - r.raw) > 1e-6 * r.raw)
      for (const d of shifts) {
        const seed = { x: r.seed.x + d.x, y: r.seed.y + d.y };
        const n = look(seed, { minX: r.box.minX + d.x, minY: r.box.minY + d.y, maxX: r.box.maxX + d.x, maxY: r.box.maxY + d.y });
        if (typeof n === 'string' || !movedBox(r.box, n.box, d) || Math.abs(n.region.a - r.raw) > 1e-6 * r.raw) continue;
        [r.seed, m] = [seed, n];
        const by = (q: Pt): Pt => ({ x: q.x + d.x, y: q.y + d.y });
        r.said = r.said.map((q) => ({ ...q, a: by(q.a), b: by(q.b) }));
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
    const { rooms, space, table, notes, past } = l;
    l.cleared = { rooms, space, table, notes, past };
    [l.rooms, l.sel, l.table, l.notes, l.past] = [[], null, null, new Map(), null];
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
    void this.fresh(l).then(() => this.keep(l));
    this.app.view.requestOverlay();
  }

  // --- 간직한 목록과 앞 값(779차) ------------------------------------------------

  /** 앞 도면의 길이 1이 지금 도면의 단위로 얼마인지. 한쪽이라도 단위를 모르거나 둘 다 단위가 없으면 그림의 크기를 따른다 */
  private scale(l: RoomList, p: Past): number {
    const mm = (ins: number, unit: number | null): number | null => unitsOf({ insunits: ins, lunits: 2, luprec: 4 }, unit, false).mm;
    const { insunits } = l.st.units;
    if (mm(insunits, null) !== null && p.ins === insunits) return 1;
    const [was, now] = [mm(p.ins, p.unit), mm(insunits, l.unit)];
    return was === null || now === null || p.ins === insunits ? p.to.s : was / now;
  }

  /** 앞 목록의 그 줄 */
  wasOf(l: RoomList, r: Room): KeptRoom | null {
    if (!l.past) return null;
    let byUid = pastRooms.get(l.past);
    if (!byUid) pastRooms.set(l.past, (byUid = new Map(l.past.rooms.map((k) => [k.uid, k]))));
    return byUid.get(r.uid) ?? null;
  }

  /** 견주는 목록과 모두 같은지. 그때 재지 못한 줄은 지금도 재지 못하면 같다 */
  steady = (l: RoomList): boolean =>
    l.rooms.every((r) => {
      const was = this.wasOf(l, r);
      return !!was && (was.ok ? this.verdict(l, r) === 'same' : r.state !== 'ok');
    });

  /** 이 줄을 앞 목록과 견준 판정. 견주는 목록이 없으면 null */
  verdict(l: RoomList, r: Room): Verdict | null {
    const { past } = l;
    if (!past) return null;
    const was = this.wasOf(l, r);
    if (!was) return 'fresh';
    if (r.state !== 'ok') return r.state === 'same' ? 'merged' : r.state === 'vague' ? 'vague' : 'gone';
    if (!was.ok) return 'back';
    const [scale, { drawn, bare }] = [this.scale(l, past), r];
    const to = shiftOf(past, r.uid);
    const v = judge(was, r, to, scale, r.sure);
    if (v === 'same' || v === 'renamed' || !bare || shutsEnds(past.rule)) return v;
    // 도면은 그대로이고 벽 끝을 막아 넓이가 달라졌다
    const old = judge(was, { ...bare, drawn }, to, scale, r.sure);
    return old === 'same' ? 'rule' : old === 'renamed' ? old : v;
  }

  /** 앞 값: 지금 도면의 단위로 옮긴 넓이와 둘레. 안쪽 도형은 이 줄과 같은 방식으로 빼거나 넣는다 */
  before(l: RoomList, r: Room): { a: number; per: number; room: KeptRoom } | null {
    const room = this.wasOf(l, r);
    if (!room?.ok) return null;
    const k = this.scale(l, l.past!);
    const out = r.isle ?? l.rule.isles;
    return { a: (out ? room.raw : room.raw + room.isles.a) * k * k, per: (out ? room.full : room.rim) * k, room };
  }

  /** 앞 값을 잰 고르기가 지금과 다른지. 안쪽 도형을 빼는 것은 앞 값도 지금처럼 다시 셈한다 */
  otherRule(l: RoomList): boolean {
    const { past } = l;
    if (!past) return false;
    const gap = Number((past.rule.gap * past.to.s).toPrecision(9));
    // 벽 끝을 고를 수 없던 때의 목록이면 그래서 달라진 줄에 적힌다
    const ends = past.rule.ends === 'old' ? l.rule.ends : past.rule.ends;
    return ruleKey({ ...past.rule, isles: true, gap, ends }) !== ruleKey({ ...l.rule, isles: true, gap: Number(l.rule.gap.toPrecision(9)) });
  }

  /** 고른 도면층 가운데 이 도면에 없는 것 */
  lostLayers = (l: RoomList): string[] => [...l.rule.layers.names].filter((k) => !l.st.layers.has(k));

  /** 도면에서 이름 글이 없어져 앞 이름을 이어 쓰는 줄인지 */
  borrowed(l: RoomList, r: Room): boolean {
    const was = this.wasOf(l, r);
    return !!was?.drawn && r.state === 'ok' && !r.drawn && r.typed && r.name === was.name;
  }

  /** 앞 방의 자리에 남은 닫힌 자리가 아직 목록에 없는지 */
  split = (l: RoomList, r: Room): boolean => !!r.rest && r.state === 'ok' && !l.rooms.some((o) => o.state === 'ok' && o.inside(r.rest!));

  pastRows(l: RoomList, word: (ko: string) => string = uiText): PastRow[] {
    const verdicts = new Map(l.rooms.map((r) => [r.id, this.verdict(l, r)!]));
    return l.rooms.map((r, i) => {
      const v = verdicts.get(r.id)!;
      const was = this.before(l, r);
      const no = (id: number): string => String(l.rooms.findIndex((k) => k.id === id) + 1);
      const twin = verdicts.get(r.twin);
      const joined = v === 'merged' && !!was && (twin === 'same' || twin === 'rule' || twin === 'changed' || twin === 'renamed');
      const notes = [
        ...(v === 'merged' ? [uiFill('{0}번과 한 자리', no(r.twin))] : []),
        ...(this.split(l, r) ? [word('앞 방의 자리에 다른 방이 더 있음')] : []),
        ...(this.borrowed(l, r) ? [word('도면에 이름 글이 없어 앞 이름을 씀')] : []),
        ...(was?.room.loose ? [word('앞 값은 저장하지 않은 도면에서 잰 것')] : []),
        ...(l.past?.mirror?.includes(r.uid) && this.isBack(l, r) ? [word('평면이 거울처럼 뒤집힌 듯함')] : l.past?.parts && was ? [wayNote(shiftOf(l.past, r.uid), word)] : []),
        ...(r.state === 'ok' ? [this.noteOf(l, r, word)] : []),
      ];
      return { no: i + 1, name: r.name, wasName: this.wasOf(l, r)?.name ?? '', verdict: v, was: was?.a ?? null, now: r.state === 'ok' ? r.a : null, joined, note: notes.filter(Boolean).join(' / ') };
    });
  }

  /** 앞 목록의 그 방이 맞다고 한다: 앞 값과 견주고, 도면에 이름이 없으면 고친 이름도 돌려준다 */
  confirm(l: RoomList, id: number): void {
    const r = this.find(l, id);
    const was = r && this.wasOf(l, r);
    if (!r || !was) return;
    r.sure = true;
    if (!r.drawn && !r.typed && was.name) [r.typed, r.name] = [true, was.name];
    this.changed(l);
  }

  /** 직접 고를 수 있는 간직한 목록들: 이 도면의 기록은 뺀다 */
  others = (l: RoomList): KeptList[] => keptLists().filter((k) => k.rooms.length && k.id !== l.kept?.id);

  /** 고른 목록을 이 도면에 쓴다. 그 배치가 이 도면에 없으면 false */
  async take(l: RoomList, rec: KeptList): Promise<boolean> {
    const q = await tryKept(this, l, rec);
    if (!q || this.app.active !== l.st) return false;
    // 그 사이 명령이 이 도면의 목록을 찾아 폈거나 방을 눌렀다
    if (l.rooms.length) return true;
    await this.adopt(l, { rec, to: q.to, space: q.space, own: ownList(l.st, rec, q), why: null, ...(q.lost ? { lost: q.lost } : {}), ...(q.groups ? { groups: q.groups } : {}) });
    return true;
  }

  /** 앞 도면을 어떻게 맞춰 견줬는지: 옮김 · 크기 맞춤 · 그림의 크기와 단위가 어긋남. 돌린 각과 따라가지 않은 까닭은 따로 적는다 */
  fit(l: RoomList): 'moved' | 'scaled' | 'units' | null {
    const { past } = l;
    if (!past) return null;
    const { s, x, y } = past.to;
    if (Math.abs(this.scale(l, past) / s - 1) > 1e-6) return 'units';
    return Math.abs(s - 1) > 1e-6 ? 'scaled' : (x || y) && !past.to.r && !past.lost && !past.parts ? 'moved' : null;
  }

  /** 평면이 저마다 움직여 나눠 견줬으면 묶음마다의 옮김과 그 줄의 번호들. 한 묶음이면 비었다 */
  parts(l: RoomList): { to: Shift; nos: number[] }[] {
    const { past } = l;
    if (!past?.parts) return [];
    const out = new Map<Shift, number[]>([past.to, ...past.parts.map((q) => q.to)].map((t) => [t, []]));
    for (const [i, r] of l.rooms.entries()) if (this.wasOf(l, r)) out.get(shiftOf(past, r.uid))!.push(i + 1);
    return [...out].flatMap(([to, nos]) => (nos.length ? [{ to, nos }] : [])).sort((a, b) => a.nos[0]! - b.nos[0]!);
  }

  /** 평면이 거울처럼 뒤집힌 듯해 따라가지 않은 줄의 번호들(783차). 그 뒤에 찾았거나 사용자가 그 방이라고 한 줄은 뺀다 */
  mirrored(l: RoomList): number[] {
    const { mirror } = l.past ?? {};
    return mirror ? l.rooms.flatMap((r, i) => (mirror.includes(r.uid) && this.isBack(l, r) ? [i + 1] : [])) : [];
  }
  private isBack(l: RoomList, r: Room): boolean {
    const v = this.verdict(l, r);
    return !r.sure && v !== 'same' && v !== 'rule' && v !== 'renamed';
  }

  /** 견주기를 끝낸다: 목록과 지금 값은 남고 앞 값만 지운다 */
  endPast(l: RoomList): void {
    l.past = null;
    for (const r of l.rooms) [r.sure, r.rest] = [false, null];
    this.changed(l);
  }

  /** 명령을 부르면 한 번 간직한 목록을 찾아 다시 잰다. 확실하지 않으면 판에서 묻는다 */
  async recall(l: RoomList, ctx: CommandContext): Promise<void> {
    if (l.looked) return;
    const found = l.rooms.length ? null : await this.seek(l);
    // 그만둔 찾기는 찾아본 것이 아니다: 다음에 부르면 다시 찾는다. 찾는 사이 판에서 직접 고른 목록이 먼저다
    if (l.looked || this.gone(l, ctx)) return;
    l.looked = true;
    if (!found || l.rooms.length) return;
    if (found.why) {
      l.offer = found;
      this.panel.render(l);
      ctx.print('이 도면에 쓸 만한 앞 목록이 있습니다. 판에서 쓸지 고르십시오.');
    } else if (found.rec.rooms.length) {
      await this.adopt(l, found);
      if (!this.gone(l, ctx)) this.told(l, found, ctx);
    } else l.kept = found.rec;
  }

  /** 간직한 목록을 찾는다. 찾는 사이 명령을 그만두고 다시 불렀으면 하던 것을 이어 기다리고, 그 사이 도면을 고쳤으면 새로 찾는다 */
  private seek(l: RoomList): Promise<Offer | null> {
    const key = this.keyOf(l);
    if (l.seeking?.key === key) return l.seeking.job;
    const mine: NonNullable<RoomList['seeking']> = {
      key,
      job: findKept(this, l).finally(() => {
        if (l.seeking === mine) l.seeking = null;
      }),
    };
    l.seeking = mine;
    return mine.job;
  }

  /** 찾은 목록의 방들을 지금 도면으로 다시 잰다. 재는 사이 명령을 그만두어도 끝까지 재어 목록에 남긴다 */
  async adopt(l: RoomList, found: Offer): Promise<void> {
    l.offer = null;
    l.looked = true;
    // 누른 방 때문에 이미 만든 기록이 있으면 하나로 모은다
    const mine = l.kept;
    while (l.job) await l.job;
    await (l.job = bring(this, l, found).finally(() => (l.job = null)));
    if (mine && l.kept === found.rec && mine.id !== found.rec.id) dropList(mine.id);
    await this.fresh(l);
    this.panel.render(l);
    this.keep(l);
    this.app.view.requestOverlay();
  }

  private told(l: RoomList, { rec }: Offer, ctx: CommandContext): void {
    ctx.print(uiFill('{0}({1})에서 잰 방 {2}곳을 지금 도면으로 다시 쟀습니다.', ft(rec.name), recentTimeLabel(rec.time, Date.now()), String(rec.rooms.length)), 'res');
    if (l.sames) ctx.print('앞에 잰 값과 모두 같습니다.', 'res');
    if (!l.past) return;
    for (const t of wayTexts(this, l)) ctx.print(t, 'res');
    // 이 파일에서 잰 값과는 같아도 판은 앞 판과 견준다: 무엇과 견준 수인지 이름을 붙인다
    const which = l.sames ? `${uiText('앞 목록')} ${ft(l.past.name)} · ` : '';
    ctx.print(which + [...this.counts(l)].map(([v, n]) => `${uiText(VERDICTS[v])} ${n}`).join(' · '), 'res');
  }

  /** 판정마다의 줄 수 */
  counts(l: RoomList): Map<Verdict, number> {
    const out = new Map<Verdict, number>();
    const all = l.rooms.map((r) => this.verdict(l, r));
    for (const v of Object.keys(VERDICTS) as Verdict[]) {
      const n = all.filter((x) => x === v).length;
      if (n) out.set(v, n);
    }
    return out;
  }

  /** 간직한 줄이 지금 잰 것과 같은지: 같으면 다시 적지 않는다 */
  private still(l: RoomList, old: KeptRoom, r: Room): boolean {
    if (old.loose || old.ok !== (r.state === 'ok') || old.vp?.handle !== r.vp?.handle) return false;
    const note = l.notes.get(r.id);
    const e = note && l.st.doc.entityIndex.get(note.handle);
    return old.drawn === r.drawn && old.note?.handle === note?.handle && (!e || (e as { text?: string }).text === old.note?.text) && (!old.ok || sameShape(old, r, STAY));
  }

  private asKept(l: RoomList): boolean {
    const had = new Map(l.kept?.rooms.map((k) => [k.uid, k]));
    return l.rooms.every((r) => {
      const old = had.get(r.uid);
      return !!old && this.still(l, old, r);
    });
  }

  /** 간직할 줄 하나 */
  private keptRoom(l: RoomList, r: Room, loose: boolean): KeptRoom {
    const note = l.notes.get(r.id);
    const e = note && l.st.doc.entityIndex.get(note.handle);
    return {
      uid: r.uid, name: r.name, typed: r.typed, isle: r.isle, sure: r.sure, loose, vp: r.vp, drawn: r.drawn,
      text: r.text && { c: { x: (r.text.corners[0]!.x + r.text.corners[2]!.x) / 2, y: (r.text.corners[0]!.y + r.text.corners[2]!.y) / 2 }, h: r.text.h },
      seed: r.seed, spots: spotsOf(r), ok: r.state === 'ok', raw: r.raw, isles: r.isles, full: r.full, rim: r.rim, box: r.cover,
      note: note && e?.type === 'MTEXT' ? { ...note, text: (e as MTextEntity).text } : null, tall: r.tall, said: r.said,
    };
  }

  /**
   * 지금 목록을 이 브라우저에 간직한다. 저장하지 않은 고침이 있으면 전에 간직한 값은 그대로 두고 새 줄만 더한다: 그 고침을 버리면 파일의 값이 아니다.
   * 달라진 것이 없으면 적지 않는다(열어 보기만 한 옛 도면이 가장 새 기록이 되지 않게)
   */
  keep(l: RoomList): void {
    const { st } = l;
    if (!l.looked || l.job || this.stale(l) || l.rooms.some((r) => r.state === 'wait') || (st.doc.format === 'new' && !onFile.has(st))) return;
    const { dirty } = st.session;
    if (l.kept && !sameFile(l.kept.name, st.saveName)) {
      if (dirty) return;
      // 다른 이름으로 저장했다: 앞 파일의 기록은 두고 새 기록을 만든다. 그 사이 달라진 방이 있으면 앞 파일의 값이 앞 값이다
      const { name, time, ins, unit, rule, rooms } = l.kept;
      const was: Past = { name, time, ins, unit, rule, rooms, to: STAY };
      const old = l.past;
      l.past = was;
      if (this.steady(l)) l.past = old;
      l.kept = null;
      this.panel.render(l);
    }
    if (!l.rooms.length && !l.kept) return;
    const had = new Map(l.kept?.rooms.map((r) => [r.uid, r]));
    const rooms = l.rooms.map((r) => {
      const old = had.get(r.uid);
      if (!old || (!dirty && !this.still(l, old, r))) return this.keptRoom(l, r, dirty);
      return { ...old, isle: r.isle, sure: r.sure, tall: r.tall, said: r.said, typed: r.typed, name: r.typed ? r.name : old.typed ? old.drawn : old.name };
    });
    const scene = st.scenes.get(l.space);
    const { table } = l;
    const next: KeptList = {
      id: l.kept?.id ?? newUid(), name: st.saveName, mark: markOf(st), time: l.kept?.time ?? 0, space: l.space, layout: l.space === MODEL_SPACE ? '' : (st.layoutFor(l.space)?.name ?? ''),
      ins: st.units.insunits, unit: l.unit, rule: l.rule, rooms, past: l.past, finish: l.finish,
      // 고친 도면의 범위는 아직 모른다
      bounds: st.session.depth ? (l.kept?.bounds ?? null) : (scene?.bounds ?? null),
      table: table && { handle: table.handle, pyeong: table.pyeong, words: SHEET_WORDS.map(table.word) },
    };
    if (l.kept && JSON.stringify(packList(next)) === JSON.stringify(packList(l.kept))) return;
    next.time = Date.now();
    const { kept } = putList(next, new Set(had.keys()));
    l.kept = next;
    if (!kept && !told) {
      told = true;
      toast(NOT_KEPT);
    }
  }

  /** 이어 둔 표가 이 목록에서 넣은 그 표인지: 제목 칸의 글을 본다 */
  ownTable(l: RoomList): boolean {
    const t = placedTable(l.st.doc, l.table?.handle);
    return !!t && titleOf(l.st.doc, t) === cellText(l.table!.word('방 면적표'));
  }

  // --- 넣은 표와 글자 ----------------------------------------------------------

  /** 이 목록에서 넣은 글자의 글 */
  noteText(l: RoomList, r: Room, named: boolean): string {
    const area = escapeMText(labelArea(r.a, this.units(l)));
    return named && r.name ? `${escapeMText(r.name)}\\P${area}` : area;
  }

  private placedNotes(l: RoomList): { r: Room; e: MTextEntity; named: boolean }[] {
    return l.rooms.flatMap((r) => {
      const n = l.notes.get(r.id);
      const e = n && l.st.doc.entityIndex.get(n.handle);
      return e?.type === 'MTEXT' ? [{ r, e: e as MTextEntity, named: n!.named }] : [];
    });
  }

  private tableTexts(l: RoomList, word: (ko: string) => string, pyeong: boolean): string[][] {
    const { columns, rows } = tableSheet(this.withUse(l, word), { ...this.units(l), pyeong }, word, l.finish.on ? l.finish : undefined);
    return [columns.map((_, i) => (i ? '' : word('방 면적표'))), columns, ...rows];
  }

  /** 도면에 넣은 표와 글자 가운데 지금 목록과 다른 것 */
  outdated(l: RoomList): { table: boolean; notes: number } {
    const table = tableDiffers(l.st.doc, placedTable(l.st.doc, l.table?.handle), () => this.tableTexts(l, l.table!.word, l.table!.pyeong));
    return { table, notes: this.placedNotes(l).filter(({ r, e, named }) => r.state !== 'ok' || e.text !== this.noteText(l, r, named)).length };
  }

  /** 이 창에서 연 목록. 없으면 만들지 않는다 */
  known(st: DocState): RoomList | undefined {
    return this.lists.get(st);
  }
  /** 인쇄하기 전에: 넣은 표와 글자가 지금 도면과 다른지(804차) */
  async late(st: DocState): Promise<LateThing[]> {
    const l = this.lists.get(st);
    if (!l?.looked || (!l.table && !l.notes.size)) return [];
    await this.app.ensureScene(st, l.space);
    await this.fresh(l);
    if (l.rooms.some((r) => r.state === 'wait')) return [];
    const { table, notes } = this.outdated(l);
    const fix = (ctx: CommandContext): void => this.update(l, ctx);
    return [...(table ? [{ text: uiText('도면과 다른 방 면적표'), fix }] : []), ...(notes ? [{ text: uiFill('도면과 다른 방의 넓이 글자 {0}개', String(notes)), fix }] : [])];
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
    const t = this.outdated(l).table ? placedTable(st.doc, l.table!.handle) : null;
    if (t) ops.push(...refitOps(this.app, st, t, this.tableTexts(l, l.table!.word, l.table!.pyeong), wideOf(l)));
    if (ops.length) st.session.commit({ label: 'ROOMAREAS', ops, group: ctx.group });
    ctx.print(ops.length ? '넣은 표와 글자를 지금 목록에 맞췄습니다.' : '고칠 것이 없습니다.');
    if (left) ctx.print(`닫히지 않는 방의 글자 ${left}개는 그대로 두었습니다.`);
  }

  /** 도면의 크기에 맞는 글자 높이: 방 이름들의 가운뎃값, 없으면 방 크기에서 */
  textHeight(l: RoomList): number {
    const own = middle(l.rooms.flatMap((r) => (r.text ? [r.text.h] : [])));
    return own || Math.sqrt(middle(l.rooms.map((r) => r.a))) / 18;
  }

  async insertTable(l: RoomList, ctx: CommandContext): Promise<void> {
    const pyeong = korean();
    const used = new Set<string>();
    this.tableTexts(l, (ko) => (used.add(ko), ko), pyeong);
    const own = await drawnText(this.app, SHEET_WORDS);
    // 도면 글꼴로 그릴 수 없는 낱말이 하나라도 있으면 표를 모두 영어로: 한 표에 두 말이 섞이지 않게(786차의 바뀐 것 표와 같다)
    const word = [...used].some((ko) => own(ko) !== uiText(ko)) ? (ko: string): string => translate(ko, 'en') : own;
    const handle = await placeTable(this.app, l.st, ctx, 'ROOMAREAS', this.textHeight(l), async (picked) => {
      // 묻는 동안 판에서 이름을 고쳤을 수 있다
      if (picked) await this.fresh(l);
      return picked && this.gone(l, ctx) ? null : this.tableTexts(l, word, pyeong);
    }, { wide: wideOf(l) });
    if (!handle) return;
    l.table = { handle, word, pyeong };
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

  saveCsv(l: RoomList, ctx: CommandContext, past = false): void {
    const u = this.units(l);
    const file = baseName(l.st.saveName);
    download(new Blob([toCsv(past ? pastSheet(this.pastRows(l), u, uiText) : csvSheet(this.withUse(l), u, uiText, l.finish.on ? l.finish : undefined))], { type: 'text/csv;charset=utf-8' }), past ? uiFill('{0}_방면적비교.csv', file) : uiFill('{0}_방면적표.csv', file));
    // 보기 모드는 명령행이 숨어 있다
    if (this.app.viewOnly) toast('CSV 파일을 내려받았습니다.');
    else ctx.print('CSV 파일을 내려받았습니다.');
  }
}

const pastRooms = new WeakMap<Past, Map<string, KeptRoom>>();
/** 한 자리가 된 줄들 가운데 남길 차례 */
const RANK: Record<Verdict, number> = { same: 0, renamed: 0, rule: 0, changed: 1, back: 2, fresh: 2, other: 3, gone: 4, vague: 4, merged: 4 };
/** 이 창에서 만들어 저장한 도면: 저장한 적 없는 새 도면의 목록은 간직하지 않는다 */
const onFile = new WeakSet<DocState>();
/** 간직하지 못했다고 이 창에서 한 번 알렸는지 */
let told = false;
const spots = new WeakMap<Pt[][], Pt[]>();
/** 방 안에 흩어진 점들: 가운데에 가구나 벽이 들어서도 그 방을 찾게 깊은 점들에서 서로 먼 것 다섯 */
function spotsOf({ rings, box, inside }: Room): Pt[] {
  const had = spots.get(rings);
  if (had) return had;
  const deep = rings.length ? deepPoints(rings, box, inside) : [];
  const list = deep.filter((q) => q.d >= 0.3 * deep[0]!.d).map((q) => q.p);
  const out = list.slice(0, 1);
  while (out.length && out.length < 5) {
    const far = (p: Pt): number => out.reduce((m, q) => Math.min(m, Math.hypot(p.x - q.x, p.y - q.y)), Infinity);
    const next = list.reduce((m, p) => (far(p) > far(m) ? p : m));
    if (!(far(next) > 0)) break;
    out.push(next);
  }
  spots.set(rings, out);
  return out;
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
/** 이 창에서 연 방 면적표. 열지 않았으면 없다(808차 — 기호 세기) */
export const openedRooms = (app: App, st: DocState): { rooms: Rooms; list: RoomList } | null => ((rooms, list) => (rooms && list?.rooms.length ? { rooms, list } : null))(made.get(app), made.get(app)?.known(st));
/** 이 창에서 그 도면의 방을 셌는지: 간직한 목록은 방 면적표를 열어야 되찾는다(818차 — bill.ts) */
export const askedRooms = (app: App, st: DocState): boolean => ((l) => !!l?.looked && !l.offer)(made.get(app)?.known(st));
export function roomsOf(app: App): Rooms {
  let r = made.get(app);
  if (!r) made.set(app, (r = new Rooms(app)));
  return r;
}
lateLists.add(async (app, st) => (await made.get(app)?.late(st)) ?? []);
insideNotes.add((app, aim, region) => made.get(app)?.aside(aim, region) ?? null);

const WHY = {
  open: '이 자리를 둘러싼 닫힌 경계를 찾지 못했습니다. 문이나 벽이 열려 있으면 벽과 틈 설정에서 막을 틈을 정하거나 선으로 막은 뒤 누르십시오.',
  cut: '이 자리의 둘레에 객체가 너무 많아 닫힌 경계를 찾지 못했습니다.',
  /** 재지 않고 줄만 남긴다: 고르기를 바꾸면 그 줄이 다시 재어진다 */
  vague: '나란한 두 줄이 막히지 않고 끝난 곳이 벽인지 알 수 없어 재지 않았습니다. 도면에 붉은 점선으로 보입니다. 벽과 틈 설정의 「막히지 않은 벽 끝」에서 모두 막을지 막지 않을지 고르십시오.',
  unit: '도면의 단위를 몰라 막히지 않고 끝난 두 줄이 벽인지 알 수 없습니다. 벽과 틈 설정에서 도면의 단위를 고르십시오.',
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

/** ROOMAREAS: 방 안을 이어 누른다. arg는 바로 할 일 하나(판의 단추가 부른다): T 표, L 글자, C CSV, D 앞 값과 견준 CSV, S 넣은 것 맞추기, W 벽을 눌러 고르기 */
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
  await rooms.recall(l, ctx);
  if (rooms.gone(l, ctx)) return;
  await rooms.fresh(l);
  /** 넣거나 저장한다. 다시 잰 값으로만 */
  const send = async (key: string): Promise<void> => {
    await rooms.fresh(l);
    if (rooms.gone(l, ctx)) return;
    const n = rooms.rows(l).length;
    if (key === 'S') return rooms.update(l, ctx);
    if (key === 'D') return l.past ? rooms.saveCsv(l, ctx, true) : ctx.print('견줄 앞 목록이 없습니다.', 'err');
    if (!n) return ctx.print(l.rooms.length ? '넓이를 잰 방이 없습니다.' : '목록에 방이 없습니다. 먼저 방 안을 누르십시오.', 'err');
    if (n < l.rooms.length) ctx.print(`재지 못했거나 겹친 줄 ${l.rooms.length - n}개는 뺐습니다.`);
    if (key === 'C') rooms.saveCsv(l, ctx);
    else if (key === 'L') rooms.insertNotes(l, ctx);
    else await rooms.insertTable(l, ctx);
  };
  if (/^[CD]$/.test(want) || (/^[TLS]$/.test(want) && !app.viewOnly)) return send(want);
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
    // 모르는 자리의 붉은 점선을 눌렀으면 방을 더하지 않고 무엇인지 묻는다
    const spot = aim && rooms.spotAt(l, aim, !!r.touch);
    if (spot) {
      rooms.panel.ask(l, spot.room.id, spot.way, true);
      ctx.print(`${l.rooms.indexOf(spot.room) + 1}번 방의 모르는 자리입니다. 판에서 문 · 창 · 트인 데 · 벽 가운데 하나로 정하십시오.`);
      continue;
    }
    const got = aim ? rooms.add(l, aim) : 'open';
    if (got === 'space') ctx.print('목록에는 한 공간의 방만 담습니다. 다른 공간을 재려면 목록을 모두 지우십시오.', 'err');
    else if (typeof got === 'string') ctx.print(WHY[got === 'open' && !isPlain(l.rule) ? 'rule' : got], 'err');
    else {
      const { room, old } = got;
      const [u, no] = [rooms.units(l), l.rooms.indexOf(room) + 1];
      const [area, per] = [areaTexts(room.a, u).join(' · '), lengthTexts(room.per, u)[0]!];
      const name = room.name ? ` ${ft(room.name)}` : '';
      if (room.state === 'vague') ctx.print(WHY[room.unitless ? 'unit' : 'vague'], 'err');
      else ctx.print(old ? `${no}번${name}: 이미 목록에 있습니다.` : `${no}번${name}: 면적 = ${area}, 둘레 = ${per}`, 'res');
      rooms.changed(l);
    }
  }
}

