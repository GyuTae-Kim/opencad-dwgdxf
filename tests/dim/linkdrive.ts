/** 771차: linkscene.ts의 도면에서 진짜 App의 치수 명령을 돌리는 손(vitest 없이도 쓴다). 고르기와 스냅은 장면을 지은 진짜 Picker로 한다 */
import { type CadDocument, type DimensionEntity, type Entity, MODEL_SPACE, type ViewportEntity, tableKey } from '../../src/core/model';
import type { CommandContext } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerAnnot2Commands } from '../../src/app/annot2';
import { registerDimAssocCommands } from '../../src/app/dimassoc';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerDimSmartCommand } from '../../src/app/dimsmart';
import { registerEditCmds2Dim } from '../../src/app/editcmds2-dim';
import { commitResults } from '../../src/app/modify';
import { Picker } from '../../src/app/pick';
import { transformEntity } from '../../src/edit/geom';
import type { Affine } from '../../src/edit/geom/math';
import { EditSession } from '../../src/edit/session';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { toPaper, viewport } from '../edit/viewscene';
import { type RealApp, settle } from '../polish/real-app';
import { type LinkScene, type Target, type Want, type XY, linkScene } from './linkscene';

const text = new TextEngine(null);
const ev = () => ({ pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 }) as PointerEvent;
let group = 71000;

/** 명령에 주는 것: 글 · 고른 객체들 · 뷰포트 view 너머(null이면 그 공간)의 표적을 스냅으로 · 스냅 없이 누르기(모형의 점이면 view) */
export type Act = string | { select: string[] } | { spot: Target; view: string | null } | { click: XY; view?: string | null };

export const VIEWS: Record<string, Partial<ViewportEntity>> = {
  // 바른 뷰, 1/50
  v: { id: 2, status: 2, center: { x: 100, y: 100, z: 0 }, width: 190, height: 130, viewHeight: 6500, viewCenter: { x: 1400, y: -200 } },
  // 돌린 뷰, 1/80. 표적(viewTarget)과 뷰 중심이 나뉘어 있다
  w: { id: 3, status: 3, center: { x: 340, y: 100, z: 0 }, width: 190, height: 130, viewHeight: 10400, twistAngle: 0.6, viewTarget: { x: 900, y: -200, z: 0 }, viewCenter: { x: 120, y: 340 } },
};

export class Hand {
  readonly key: string;
  s!: LinkScene;
  /** 그 자리를 명령행에 적는 글(UCS를 돌렸으면 바꿔 끼운다) */
  typed = (p: XY): string => `${p.x},${p.y}`;
  /** 스냅도 먼저 그린 치수에는 걸리지 않게 한다 */
  apart = false;
  private pickers = new Map<string, Picker>();
  constructor(readonly h: RealApp) {
    const { app, doc } = h;
    registerDimCommands(app);
    registerDimSmartCommand(app);
    registerDimAssocCommands(app);
    registerAnnot2Commands(app);
    registerEditCmds2Dim(app);
    for (const k of ['polarOn', 'otrackOn', 'dynOn'] as const) app[k] = false;
    app.osnapOn = true;
    app.snapModes.clear();
    this.key = tableKey(doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!.blockName);
    h.st.space = this.key;
    const of = (space: string) => {
      let p = this.pickers.get(space);
      if (!p) this.pickers.set(space, (p = new Picker(h.doc, buildSpace(h.doc, space, { text }).list.entities, text, space)));
      return p;
    };
    const fake = app as unknown as { picker: () => Picker; pickerFor: (st: unknown, space: string) => Picker };
    fake.picker = () => of(h.st.space);
    fake.pickerFor = (_, space) => of(space);
  }
  scene(views: Record<string, Partial<ViewportEntity>> = VIEWS, origin: XY = { x: 0, y: 0 }): this {
    const { st } = this.h;
    // 용지 전체 뷰포트(1번)
    st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: this.key, entity: viewport(st, this.key, { id: 1, status: 1, center: { x: 148, y: 105, z: 0 }, width: 420, height: 297, viewHeight: 297 }) }] });
    const moved = Object.fromEntries(Object.entries(views).map(([n, v]) => [n, { ...v, viewTarget: { x: (v.viewTarget?.x ?? 0) + origin.x, y: (v.viewTarget?.y ?? 0) + origin.y, z: 0 } }]));
    this.s = linkScene(st, this.key, moved, origin);
    return this;
  }
  get = (n: string): Entity | undefined => this.h.doc.entityIndex.get(this.s?.at[n] ?? n);
  view = (n: string): ViewportEntity => this.get(n) as ViewportEntity;
  paper = (view: string | null | undefined, p: XY): XY => (view ? toPaper(this.view(view), p) : p);
  dims = (space = this.h.st.space): DimensionEntity[] => this.h.doc.blocks.get(space)!.entities.filter((e): e is DimensionEntity => e.type === 'DIMENSION');
  private was = new Set<string>();
  private made = (): DimensionEntity[] => this.dims().filter((d) => !this.was.has(d.handle));
  async act(...acts: Act[]): Promise<void> {
    const { app, view } = this.h;
    for (const a of acts) {
      this.pickers.clear();
      app.snapModes.clear();
      if (typeof a === 'string') (this.h.cmd as unknown as { type(t: string): void }).type(a);
      else if ('select' in a) (app as unknown as { request: { resolve(r: unknown): void } }).request.resolve({ handles: a.select });
      else {
        let p: XY;
        // 먼저 그린 치수가 형상을 가리지 않게
        if (this.apart || 'click' in a) for (const d of this.dims()) app.picker()?.exclude.add(d.handle);
        if ('spot' in a) {
          app.snapModes.add(a.spot.snap as never);
          const q = this.paper(a.view, (a.spot.by ?? a.spot.at)((x) => this.h.doc.entityIndex.get(x))!);
          // 근처점은 커서에서 가장 가까운 점이라 비켜 누르지 않는다
          p = a.spot.snap === 'nea' ? q : { x: q.x + 0.31, y: q.y - 0.22 };
        } else {
          p = this.paper(a.view, a.click);
        }
        view.events.move!(p, p, ev());
        view.events.click!(p, p, ev());
      }
      await settle();
      // 앱이 편집을 확정할 때 적는 것(이어 그리는 치수가 앞 치수로 쓴다)
      const made = this.made();
      if (made.length) app.lastCreated = made.map((d) => d.handle);
    }
  }
  /** 명령 하나를 돌리고 새로 생긴 치수들을 돌려준다. 끝나지 않았으면 취소한다 */
  async run(name: string, ...acts: Act[]): Promise<DimensionEntity[]> {
    this.was = new Set(this.dims().map((d) => d.handle));
    this.pickers.clear();
    void this.h.app.run(name);
    await settle();
    await this.act(...acts);
    this.h.app.cancel();
    await settle();
    return this.made();
  }
  /** 저장했다가 다시 열어 그 도면으로 간다(핸들은 같다) */
  async reopen(kind: 'dxf' | 'dwg'): Promise<void> {
    const { h } = this;
    const file = kind === 'dxf' ? readDxf(writeDxf(h.doc).data) : await readDwg((await writeDwg(h.doc)).data);
    const doc = ((file as { doc?: CadDocument }).doc ?? file) as CadDocument;
    const st = new DocState(h.app.docs.length + 1, doc, `u.${kind}`, 0, 0);
    st.session = new EditSession(doc, () => {});
    bindCommitHooks(h.app, st);
    h.app.docs.push(st);
    st.space = h.st.space;
    h.app.active = h.st = st;
    h.doc = doc;
    this.pickers.clear();
  }
  /** 객체들을 바꿔 확정한다(확정 고리가 연관을 맞춘다) */
  replace(...es: Entity[]): void {
    const ctx = { print() {}, group: ++group } as unknown as CommandContext;
    commitResults(this.h.app, ctx, [{ replace: es }], 'T', { quiet: true });
  }
  /** 모형의 객체들을 옮기거나 돌리거나 키운다 */
  shift(m: Affine, names: readonly string[]): void {
    const ctx = { print() {}, group: ++group } as unknown as CommandContext;
    commitResults(this.h.app, ctx, names.flatMap((n) => (this.get(n) ? [transformEntity(this.get(n)!, m, this.h.doc)] : [])), 'T', { quiet: true, transform: m });
  }
}
export const SHAPES = ['a', 'b', 'p', 'c', 'r', 't', 'i', 'u', 'g'] as const;

type Get = (h: string) => Entity | undefined;
export const gap = (p: XY[]): number => Math.hypot(p[1]!.x - p[0]!.x, p[1]!.y - p[0]!.y);
export const turned = (a: XY, b: XY, c: XY, d: XY): number => {
  const [u, v] = [{ x: b.x - a.x, y: b.y - a.y }, { x: d.x - c.x, y: d.y - c.y }];
  return (Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y)) * 180) / Math.PI;
};
const TAU = 2 * Math.PI;

/** 치수의 종류: 명령과 준 것, 이어져야 하는 점들과 값. 결과가 여럿이면 차례로 */
export type Case = [name: string, command: string, acts: Act[], want: Omit<Want, 'view'>[]];
export function cases(x: Hand, view: string | null): Case[] {
  const { spots, at } = x.s;
  const S = (n: string): Act => ({ spot: spots[n]!, view });
  const g: Get = (h) => x.h.doc.entityIndex.get(h);
  const place = (p: XY): Act => x.typed(x.paper(view, p));
  const of = (h: string, snap: string, f: (e: never) => XY) => ({ snap, ids: [at[h]!], link: true, at: (get: Get) => (get(at[h]!) ? f(get(at[h]!) as never) : null) });
  type Round = { center: XY; radius: number; startAngle: number; endAngle: number };
  const on = (a: (e: Round) => number) => (e: Round): XY => ({ x: e.center.x + e.radius * Math.cos(a(e)), y: e.center.y + e.radius * Math.sin(a(e)) });
  const rim = spots['원 위']!;
  const [r0, r1, rc] = [of('r', 'end', on((e) => e.startAngle)), of('r', 'end', on((e) => e.endAngle)), spots['호의 중심']!];
  const c = g(at.c!) as unknown as Round;
  const at7 = { x: c.center.x + 300 * Math.cos(0.7), y: c.center.y + 300 * Math.sin(0.7) };
  const onArc: Act = { click: on(() => 1.2)(g(at.r!) as unknown as Round), view };
  const [a0, a1] = [spots.끝점!, spots['다른 끝점']!];
  const [b0, b1] = [of('b', 'end', (e: { start: XY }) => e.start), of('b', 'end', (e: { end: XY }) => e.end)];
  const twist = view ? x.view(view).twistAngle : 0;
  /** 종이의 X축 방향으로 잰 모형의 길이 */
  const across = (p: XY[]) => Math.abs((p[1]!.x - p[0]!.x) * Math.cos(twist) - (p[1]!.y - p[0]!.y) * Math.sin(twist));
  const up = (p: XY[]) => Math.abs((p[1]!.x - p[0]!.x) * Math.sin(twist) + (p[1]!.y - p[0]!.y) * Math.cos(twist));
  const span = (_: XY[], get: Get) => { const e = get(at.r!) as unknown as Round; return e.radius * (((e.endAngle - e.startAngle) % TAU + TAU) % TAU); };
  const radius = (_: XY[], get: Get) => (get(at.c!) as unknown as Round).radius;
  const three = (p: XY[]) => turned(p[2]!, p[0]!, p[2]!, p[1]!);
  const W = (dx: number, dy: number): XY => ({ x: x.s.origin.x + dx, y: x.s.origin.y + dy });
  const ends = [a0, a1];
  const [l0, l1] = [spots['블록 시작점']!, spots['블록 끝점']!];
  const corner = spots['폴리선 꼭짓점']!;
  return [
    ['두 점', 'DIMLINEAR', [S('끝점'), S('다른 끝점'), 'H', place(W(1500, -500))], [{ spots: ends, value: across }]],
    ['두 점 세로', 'DIMLINEAR', [S('끝점'), S('중간점'), 'V', place(W(-900, 400))], [{ spots: [a0, spots.중간점!], value: up }]],
    ['선 고르기', 'DIMLINEAR', ['', { click: W(1500, 0), view }, 'H', place(W(1500, -500))], [{ spots: ends, value: across }]],
    ['선 고르기 정렬', 'DIMALIGNED', ['', { click: W(1500, 0), view }, place(W(1500, -500))], [{ spots: ends, value: gap }]],
    ['가로로 고정', 'DIMHORIZONTAL', [S('끝점'), S('다른 끝점'), place(W(1500, -600))], [{ spots: ends, value: across }]],
    ['세로로 고정, 고르기', 'DIMVERTICAL', ['', { click: W(1200, 1100), view }, place(W(-900, 400))], [{ spots: [b0, b1], value: up }]],
    ['두 선의 각도', 'DIMANGULAR', [{ click: W(2600, 0), view }, { click: W(1200, 1100), view }, place(W(1400, 500))], [{ spots: [a0, a1, b0, b1], value: (p: XY[]) => turned(p[0]!, p[1]!, p[2]!, p[3]!) }]],
    ['호의 각도', 'DIMANGULAR', [onArc, place(W(-1400, 1400))], [{ spots: [r0, r1, rc], value: three }]],
    ['원의 각도', 'DIMANGULAR', [{ click: at7, view }, S('노드'), place(W(2600, 1600))], [{ spots: [rim, spots.노드!, spots.중심!], value: three }]],
    ['세 점의 각도', 'DIMANGULAR', ['', S('교차점'), S('다른 끝점'), S('중간점'), place(W(900, 300))], [{ spots: [a1, spots.중간점!, spots.교차점!], value: three }]],
    ['반지름', 'DIMRADIUS', [{ click: at7, view }, place(W(2300, 1600))], [{ spots: [rim, spots.중심!], value: radius }]],
    ['지름', 'DIMDIAMETER', [{ click: at7, view }, place(W(2300, 1600))], [{ spots: [rim, rim], value: gap }]],
    ['꺾은 반지름', 'DIMJOGGED', [{ click: at7, view }, place(W(2500, 1500)), place(W(2300, 1500)), place(W(2300, 1450))], [{ spots: [rim, spots.중심!, null, null] }]],
    ['호의 길이', 'DIMARC', [onArc, place(W(-1400, 1400))], [{ spots: [r0, r1, rc], value: span }]],
    ['세로좌표', 'DIMORDINATE', [S('폴리선 꼭짓점'), 'X', place(W(4000, 1700))], [{ spots: [null, corner] }]],
    ['블록 안의 두 점', 'DIMALIGNED', [S('블록 시작점'), S('블록 끝점'), place(W(2500, -2200))], [{ spots: [l0, l1], value: gap }]],
    ['블록 안과 밖', 'DIMALIGNED', [S('블록 교차점'), S('다른 끝점'), place(W(3300, -900))], [{ spots: [spots['블록 교차점']!, a1], value: gap }]],
    ['연속', 'DIMCONTINUE', [S('블록 끝점'), S('폴리선 꼭짓점'), '', ''], []],
    ['DIM 선', 'DIM', [{ click: W(1500, 0), view }, place(W(1500, -500)), ''], [{ spots: ends, value: twist ? gap : across }]],
    ['DIM 두 점', 'DIM', [S('끝점'), S('폴리선 꼭짓점'), place(W(3000, 1600)), ''], [{ spots: [a0, corner] }]],
    ['DIM 원', 'DIM', [{ click: at7, view }, place(W(2300, 1600)), ''], [{ spots: [rim, rim], value: gap }]],
    ['DIM 원의 반지름', 'DIM', [{ click: at7, view }, 'R', place(W(2300, 1600)), ''], [{ spots: [rim, spots.중심!], value: radius }]],
    ['DIM 호의 길이', 'DIM', [onArc, 'L', place(W(-1400, 1400)), ''], [{ spots: [r0, r1, rc], value: span }]],
    ['DIM 세로좌표', 'DIM', ['O', S('폴리선 꼭짓점'), place(W(4000, 1700)), '', ''], [{ spots: [null, corner] }]],
    ['DIM 호의 각도', 'DIM', ['A', onArc, place(W(-1400, 1400)), ''], [{ spots: [r0, r1, rc], value: three }]],
  ].filter((k) => (k[3] as unknown[]).length) as Case[];
}
