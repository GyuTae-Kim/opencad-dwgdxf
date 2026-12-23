/**
 * 773차: 블록 안의 객체 수가 객체 스냅의 답을 바꾸지 않는다. 전에는 객체가 400개를 넘는 블록에서 삽입점 말고는 아무 점도 잡히지 않았다.
 * 같은 도면 둘을 견준다: 커서 둘레의 객체와 네 귀의 선만 든 블록, 거기에 먼 자리의 선 410개를 섞은 블록
 */
import { describe, expect, it } from 'vitest';
import { viewportXf } from '../../src/app/scene';
import { Picker } from '../../src/app/pick';
import { entitySnaps, findExtAnchor, findSnaps, segmentDirAt } from '../../src/app/snap';
import { piecesNear } from '../../src/app/snap-exact';
import { SNAP_EXPAND_LIMIT, expandBudget } from '../../src/core/limits';
import type { SnapKind } from '../../src/app/view';
import { modelToPaperVp, viewportSnaps } from '../../src/app/vpsnap';
import { type CadDocument, type Entity, type InsertEntity, type LineEntity, MODEL_SPACE, type UnderlayEntity, type ViewportEntity, entityDefaults, tableKey } from '../../src/core/model';
import { pack3 } from '../../src/core/flat3';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { pdfSnapGeo } from '../../src/edit/pdfsnap';
import { type EditOp, EditSession } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { identity } from '../../src/geom/matrix';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { FORMS, H, type Pt, define, insertOf, item, of, pick, pickerOf, put, randomPut, reseed, roll } from './nestmodel';
import { P, circle, line, lw, newDoc, rect } from '../hatch/helpers';

const FAR = 410;
const named = <T extends Entity>(e: T): T => ({ ...e, handle: H() });
/** 네 귀의 선: 두 블록의 크기를 같게 한다(화면 좌표의 칸이 크기를 따른다) */
const corners = (r = 900): Entity[] => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => named(line(x!, y!, x! * 0.99, y!)));
/** 커서에서 먼 자리의 작은 선들 */
const far = (n = FAR): Entity[] => Array.from({ length: n }, (_, i) => named(line(500 + (i % 20) * 1.5, 500 + Math.floor(i / 20) * 1.5, 501 + (i % 20) * 1.5, 500.4 + Math.floor(i / 20) * 1.5)));
/** list 사이사이에 먼 선을 섞는다(그리는 차례는 그대로) */
const mixed = (list: Entity[]): Entity[] => { const f = far(); return [...f.slice(0, 200), ...list, ...f.slice(200)]; };
const plain = { at: [0, 0, 0], s: [1, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 } as const;
const ref = (block: string, x: number, y: number, more: object = {}): InsertEntity => ({ ...insertOf(block, { ...plain, at: [x, y, 0] }), ...more });
const xy = (s: Pt | undefined): string => (s ? `${s.x.toFixed(6)}, ${s.y.toFixed(6)}` : '없음');
const one = (doc: CadDocument, p: Pt, kind: SnapKind, base: Pt | null = null, ctx?: Parameters<typeof findSnaps>[6]) => findSnaps(doc, pickerOf(doc), p, 1, new Set([kind]), base, ctx)[0];
const base = (type: string) => ({ ...entityDefaults(), type, handle: H() });
const word = (x: number, y: number, more: object = {}) => ({ ...base('TEXT'), insert: P(x, y), height: 2, text: 'A', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, ...more }) as unknown as Entity;
/** 곡선이 없이 점만 내는 객체들 */
function pointy(o: Pt): Entity[] {
  const at = () => P(o.x + of(-6, 6), o.y + of(-6, 6), of(-2, 2));
  return [
    { ...base('MTEXT'), insert: at(), height: 2, width: 20, text: 'MT', attachment: 1, rotation: 0, style: 'Standard', lineSpacing: 1, lineSpacingStyle: 1, direction: P(1, 0) },
    word(0, 0, { type: 'ATTDEF', insert: at(), tag: 'T', prompt: '', attFlags: 2 }),
    { ...base('SOLID'), points: [at(), at(), at(), at()] },
    { ...base('3DFACE'), points: [at(), at(), at(), at()], edgeFlags: 0 },
    { ...base('LEADER'), verts: pack3([at(), at(), at()]), arrow: false, path: 0, dimStyle: 'Standard', annotationType: 3, hookline: false },
    { ...base('MULTILEADER'), leaderLineColor: { aci: 0 }, leaderLineType: 1, arrowSize: 1, dogleg: false, doglegLength: 0, context: { arrowSize: 1, leaders: [{ lastLeaderPoint: at(), lines: [{ vertices: [at(), at()] }] }] } },
    { ...base('DIMENSION'), dimType: 1, block: '', defPoint: at(), defPoint2: at(), defPoint3: at(), defPoint4: at(), textMid: at(), text: '', dimStyle: 'Standard' },
    ref('SMALL', o.x + of(-6, 6), o.y + of(-6, 6), { attribs: [word(0, 0, { type: 'ATTRIB', insert: at(), tag: 'T', attFlags: 0 })] }),
  ] as unknown as Entity[];
}
const ALL: SnapKind[] = ['end', 'mid', 'cen', 'gcen', 'nod', 'qua', 'int', 'ins', 'per', 'tan', 'nea'];
const show = (l: unknown): string => JSON.stringify(l);

describe('객체가 400개를 넘는 블록에서', () => {
  it('손으로 셈한 자리마다 잡히고 안쪽 객체에 이어진다', () => {
    const doc = newDoc();
    const [a, c, u, v, r, arcs] = [line(0, 0, 20, 0), circle(60, 0, 5), line(20, 40, 30, 40), line(25, 35, 25, 45), rect(-40, 0, -20, 10), lw([[-60, 40, 1], [-40, 40]])].map(named) as [Entity, Entity, Entity, Entity, Entity, Entity];
    const dot = { ...base('POINT'), position: P(0, 40) } as unknown as Entity;
    const t = word(0, -40);
    define(doc, 'SMALL', [named(line(0, 0, 3, 0))]);
    const s = ref('SMALL', 40, -40);
    define(doc, 'B', mixed([a, c, u, v, r, arcs, dot, t, s]));
    // 두 배로 키우고 90도 돌림: (x, y) → (1000 − 2y, 2000 + 2x)
    put(doc, { ...ref('B', 1000, 2000), handle: 'I', scale: P(2, 2, 2), rotation: Math.PI / 2 } as InsertEntity);
    const M = (x: number, y: number): Pt => ({ x: 1000 - 2 * y, y: 2000 + 2 * x });
    const spots: [SnapKind, Pt, Pt, ...Entity[]][] = [
      ['end', M(20, 0), M(20, 0), a],
      ['mid', M(10, 0), M(10, 0), a],
      ['cen', M(60, 0), M(60, 0), c],
      ['cen', M(60, 0), M(57, 4), c],
      ['qua', M(60, 5), M(60, 5), c],
      ['int', M(25, 40), M(25, 40), u, v],
      ['nod', M(0, 40), M(0, 40), dot],
      ['ins', M(0, -40), M(0, -40), t],
      ['ins', M(40, -40), M(40, -40), s],
      ['gcen', M(-30, 5), M(-30, 0), r],
      ['cen', M(-50, 40), M(-50, 40), arcs],
      ['nea', { x: 1000, y: 2007 }, { x: 1000.2, y: 2007 }, a],
      ['per', M(6, 0), M(6, 0), a],
      ['tan', M(60 + 5 * 0.6, 4), M(60 + 5 * 0.6, 4), c],
    ];
    const bad: string[] = [];
    for (const [kind, want, cur, ...on] of spots) {
      // 접점: (60 + 25 / 3, 0)에서 원에 그은 접선. 수직: (6, 30)에서 내린 수선
      const from = kind === 'per' ? M(6, 30) : kind === 'tan' ? M(60 + 25 / 3, 0) : null;
      const got = one(doc, { x: cur.x + 0.11, y: cur.y - 0.07 }, kind, from);
      const wrong = !got || Math.hypot(got.x - want.x, got.y - want.y) > (kind === 'nea' ? 0.08 : 1e-6);
      if (wrong || show(got?.on) !== show(on.map((e) => ['I', e.handle]))) bad.push(`${kind} ${xy(got)} ${show(got?.on)} ≠ ${xy(want)}`);
    }
    expect(bad).toEqual([]);
  });

  it('먼 객체를 뺀 블록과 모든 목록이 같다: 놓는 꼴 다섯 × 객체 스물둘 × 모드 열다섯', () => {
    reseed(77310);
    const bad: string[] = [];
    const seen = new Map<string, number>();
    const PLACES = ['블록', '겹친 블록', '다중 삽입', '세 겹', '자른 블록'] as const;
    for (let i = 0; i < 25; i++) {
      const place = PLACES[i % 5]!;
      const put1 = randomPut(FORMS[i % 5]!, place === '다중 삽입', i % 4 === 3);
      const small = [named(circle(0, 0, 2)), named(line(-3, 0, 4, 1))];
      const kids = [
        ...(['선', '원', '호', '타원', '타원호', '스플라인', '닫힌 폴리선', '열린 폴리선', '무거운 폴리선', '3D 폴리선', '점', '글자'] as const).map((t) => item(t, [of(-14, 14), of(-14, 14), 0], pick([[0, 0, 1], [0, 0, 1], [0, 0, -1]])).e),
        ...pointy({ x: of(-14, 14), y: of(-14, 14) }),
        ...(i % 6 === 5 ? [item('구성선', [0, 0, 0], [0, 0, 1]).e, item('광선', [5, 0, 0], [0, 0, 1]).e] : []),
        ...corners(),
      ];
      const [mid, top, inner] = [randomPut('고름', false, false), { ...insertOf('B', put1), handle: 'TOP' }, ref('B', 3, -2)];
      const [edge, rim] = [corners(1900), corners(2900)];
      const make = (list: Entity[], fill: Entity[]) => {
        const doc = newDoc();
        define(doc, 'SMALL', small);
        define(doc, 'B', list);
        if (place === '겹친 블록' || place === '세 겹') define(doc, 'O', [...fill.slice(0, 205), inner, ...fill.slice(205), ...edge]);
        if (place === '세 겹') define(doc, 'OO', [...fill, { ...inner, handle: 'MID', block: 'O', rotation: mid.rot } as InsertEntity, ...rim]);
        const e = place === '블록' || place === '다중 삽입' || place === '자른 블록' ? top : { ...top, block: place === '세 겹' ? 'OO' : 'O' };
        put(doc, e);
        if (place === '자른 블록') {
          let n = 0;
          const [x, y] = put1.at;
          for (const op of setXclipOps(doc, e, MODEL_SPACE, [{ x: x - 9, y: y - 12 }, { x: x + 14, y: y - 8 }, { x: x + 6, y: y + 13 }], () => `X${n++}`)) {
            if (op.kind === 'object') doc.objects.set(op.key, op.after as never);
            else if (op.kind === 'modify') { doc.blocks.get(MODEL_SPACE)!.entities = [op.after]; doc.entityIndex.set('TOP', op.after); }
          }
        }
        return { doc, pk: pickerOf(doc) };
      };
      const [a, b] = [make(kids, []), make(mixed(kids), far())];
      const { segs } = a.pk.geometry('TOP');
      for (let k = 0; k < 8; k++) {
        const j = 4 * Math.floor((roll() * segs.length) / 4);
        const [t, ap] = [pick([0, 1, roll()]), pick([0.4, 1.5, 4])];
        const p = { x: segs[j]! + (segs[j + 2]! - segs[j]!) * t + of(-ap, ap) / 2, y: segs[j + 1]! + (segs[j + 3]! - segs[j + 1]!) * t + of(-ap, ap) / 2 };
        const from = { x: p.x + of(-20, 20), y: p.y + of(-20, 20) };
        const check = (name: string, f: (s: typeof a) => unknown) => {
          const [x, y] = [show(f(a)), show(f(b))];
          if (x !== '[]' && x !== 'null') seen.set(name, (seen.get(name) ?? 0) + 1);
          if (x !== y) bad.push(`${i} ${place} ${name} ${x} ≠ ${y}`);
        };
        for (const kind of [...ALL, 'app'] as SnapKind[]) check(kind, (s) => findSnaps(s.doc, s.pk, p, ap, new Set([kind]), from));
        check('모두', (s) => findSnaps(s.doc, s.pk, p, ap, new Set(ALL), from));
        check('뒤에 정할 접점', (s) => findSnaps(s.doc, s.pk, p, ap, new Set(['tan']), null, { deferTan: true, deferTanLines: true }));
        check('연장', (s) => findExtAnchor(s.pk, p, ap, s.doc));
        check('평행', (s) => segmentDirAt(s.doc, s.pk, p, ap));
      }
    }
    expect(bad.slice(0, 4)).toEqual([]);
    // 헛돌지 않았는지: 모드마다 답이 있는 것을 적어도 몇 번 보았다
    expect([...ALL, 'app', '모두', '뒤에 정할 접점', '연장', '평행'].filter((n) => (seen.get(n) ?? 0) < 4)).toEqual([]);
  });

  it('뷰포트 너머로도 잡힌다', () => {
    const doc = newDoc();
    define(doc, 'B', mixed([named(line(0, 0, 20, 0))]));
    put(doc, { ...ref('B', 1000, 2000), handle: 'I' } as InsertEntity);
    const v: ViewportEntity = { ...newViewport([20, 20, 220, 170], { handle: 'V', id: 2, scale: 1 / 5, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } }), viewTarget: P(1000, 2000), viewCenter: { x: 0, y: 0 }, twistAngle: 0.4 };
    const vx = viewportXf(doc, v);
    const at = modelToPaperVp(vx, { x: 1020, y: 2000 });
    const [s] = viewportSnaps(doc, [vx], pickerOf(doc), new Map(), { x: at.x + 0.2, y: at.y }, 1, new Set<SnapKind>(['end']), null, new Map());
    expect([xy(s), s?.on]).toEqual([xy(at), [['I', doc.blocks.get('B')!.entities[200]!.handle]]]);
  });

  it('PDF 밑그림의 선도 잡힌다', () => {
    const doc = newDoc();
    doc.objects.set('D1', { type: 'PDFDEFINITION', handle: 'D1', fileName: 'Sheet.pdf', name: '1' } as never);
    const sheet = { ...entityDefaults(), handle: 'U1', type: 'PDFUNDERLAY', definition: 'D1', insert: P(0, 0), scale: P(10, 10, 1), rotation: 0, flags: 2, contrast: 100, fade: 0, clipBoundary: [] } as UnderlayEntity as Entity;
    define(doc, 'S', [sheet]);
    define(doc, 'B', mixed([ref('S', 0, 0)]));
    put(doc, ref('B', 100, 0));
    // 쪽 (0.5, 0.5) → (3, 0.5)의 선 하나: 블록에서 (5, 5) → (30, 5)
    const geo = pdfSnapGeo({ originX: 0, originY: 0, width: 288, height: 216, shapes: [{ stroke: true, fill: false, strokeRgb: 0, fillRgb: 0, width: 1, subpaths: [{ x0: 36, y0: 36, segs: [{ k: 'L', x: 216, y: 36 }], closed: false }] }], texts: [], skipped: { images: 0, patterns: 0, unreadable: 0, invisible: 0, off: 0, white: 0 } } as never);
    const [text, pages] = [new TextEngine(null), new Map([['pdf:sheet.pdf#1', [4, 3] as const]])];
    const pk = new Picker(doc, buildSpace(doc, MODEL_SPACE, { text, pdfPages: pages } as never).list.entities, text, MODEL_SPACE, pages);
    pk.underlays = () => () => ({ geo, size: [4, 3] });
    const got = (['end', 'mid'] as const).map((k) => xy(findSnaps(doc, pk, { x: k === 'end' ? 130.2 : 117.6, y: 5.1 }, 1, new Set([k]))[0]));
    expect(got).toEqual([xy({ x: 130, y: 5 }), xy({ x: 117.5, y: 5 })]);
  });
});

describe('안쪽을 고친 뒤에는', () => {
  it('새 자리에서만 잡힌다: 객체 옮기기 · 취소 · 다시 · 지우기 · 블록 다시 정의 · 도면층 끄기', () => {
    const doc = newDoc();
    const a = named(line(0, 0, 20, 0)) as LineEntity;
    define(doc, 'IN', mixed([a]));
    define(doc, 'B', mixed([ref('IN', 0, 0)]));
    put(doc, { ...ref('B', 1000, 0), handle: 'I' } as InsertEntity);
    const s = new EditSession(doc, () => {});
    const at = (x: number, y: number): boolean => !!one(doc, { x: x + 0.2, y }, 'end');
    const now = () => [at(1000, 0), at(1000, 30), at(1000, -30)];
    const log = [now()];
    const step = (...ops: EditOp[]) => { s.commit({ label: 'TEST', ops }); log.push(now()); };
    const inner = doc.blocks.get('IN')!;
    step({ kind: 'modify', block: 'IN', before: a, after: { ...a, start: P(0, 30), end: P(20, 30) } as Entity });
    s.undo();
    log.push(now());
    s.redo();
    log.push(now());
    step({ kind: 'remove', block: 'IN', entity: doc.entityIndex.get(a.handle)!, index: inner.entities.findIndex((e) => e.handle === a.handle) });
    s.undo();
    log.push(now());
    const defs = doc.blocks.get(tableKey('IN'))!;
    step({ kind: 'blockDef', key: 'IN', before: defs, after: { ...defs, entities: [...far(), named(line(0, -30, 20, -30))] } });
    const zero = doc.layers.get('0')!;
    step({ kind: 'layer', key: '0', before: zero, after: { ...zero, off: true } });
    expect(log).toEqual([[true, false, false], [false, true, false], [true, false, false], [false, true, false], [false, false, false], [false, true, false], [false, false, true], [false, false, false]]);
  });
});

describe('호와 자르기', () => {
  /** 네모(세계 좌표)로 자른 참조를 넣은 도면 */
  const cut = (kid: Entity, e: InsertEntity, [x0, y0, x1, y1]: readonly [number, number, number, number]): CadDocument => {
    const doc = newDoc();
    // 경계 테두리의 선이 근처점으로 잡히지 않게
    doc.header.set('$XCLIPFRAME', 0);
    let n = 0;
    define(doc, 'B', [kid]);
    put(doc, e);
    for (const op of setXclipOps(doc, e, MODEL_SPACE, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y! })), () => `X${n++}`)) {
      if (op.kind === 'object') doc.objects.set(op.key, op.after as never);
      else if (op.kind === 'modify') { doc.blocks.get(MODEL_SPACE)!.entities = [op.after]; doc.entityIndex.set(e.handle, op.after); }
    }
    return doc;
  };

  it('폴리선의 호 구간에 커서를 두면 그 호의 중심이 높이까지 잡힌다: 맨 위 · 블록 · 다중 삽입의 둘째 칸 · 기운 폴리선', () => {
    // (0, 0) → (20, 0)은 곧고, 오른쪽으로 부푼 반지름 10의 반원이 (20, 20)으로, 다시 곧게 (0, 20)까지, 위로 부푼 반지름 5의 반원이 (−10, 20)으로
    const track = named({ ...lw([[0, 0], [20, 0, 1], [20, 20], [0, 20, 1], [-10, 20]]), elevation: 7 } as Entity);
    const top = newDoc();
    put(top, track);
    const doc = newDoc();
    define(doc, 'B', [track]);
    put(doc, { ...ref('B', 100, 0, { columnCount: 2, columnSpacing: 200 }), handle: 'I' } as InsertEntity);
    const tilted = newDoc();
    put(tilted, { ...track, extrusion: P(0, -0.6, 0.8) } as Entity);
    const at = (d: CadDocument, x: number, y: number) => { const s = one(d, { x, y }, 'cen'); return s && [s.x, s.y, s.z ?? NaN].map((v) => +v.toFixed(6)); };
    expect([at(top, 30.2, 10), at(top, -5, 25.2), at(top, 10, 0.2), at(doc, 130.2, 10), at(doc, 295, 25.2), one(doc, { x: 130.2, y: 10 }, 'cen')?.on]).toEqual([[20, 10, 7], [-5, 20, 7], undefined, [120, 10, 7], [295, 20, 7], [['I', track.handle]]]);
    // 돌출 (0, −0.6, 0.8): 평면의 y는 (0, 0.8, 0.6), 높이 7은 (0, −4.2, 5.6)을 더한다
    expect(at(tilted, 30.2, 10 * 0.8 - 4.2)).toEqual([20, 3.8, 11.6]);
    // 닫힌 폴리선에서 기하학적 중심이 먼저인 것은 그대로다
    const ring = newDoc();
    put(ring, named(lw([[0, 0], [20, 0, 1], [20, 20], [0, 20]], true)));
    expect(findSnaps(ring, pickerOf(ring), { x: 30.2, y: 10 }, 1, new Set(['cen', 'gcen'])).map((s) => s.kind)).toEqual(['gcen', 'cen']);
  });

  it('잘린 곡선의 근처점은 보이는 끝까지 정확하다', () => {
    const [c, s] = [Math.cos(0.4), Math.sin(0.4)];
    const kids: [string, Entity, InsertEntity, Pt][] = [
      // 원 (100, 200) 반지름 10을 x ≤ 106에서: 끝은 (106, 208)
      ['원', named(circle(0, 0, 10)), ref('B', 100, 200), { x: 106, y: 208 }],
      // 두 배로 늘인 타원 x = 100 + 20cos t, y = 200 + 10sin t를 x ≤ 112에서
      ['타원', named(circle(0, 0, 10)), ref('B', 100, 200, { scale: P(2, 1, 1) }), { x: 112, y: 208 }],
      // 돌린 선: (100, 200)에서 0.4rad으로 20. 경계는 크기의 1e-9만큼 넓게 적힌다
      ['선', named(line(0, 0, 20, 0)), ref('B', 100, 200, { rotation: 0.4 }), { x: 110, y: 200 + (10 * s) / c }],
    ];
    const bad: string[] = [];
    for (const [name, kid, e, end] of kids) {
      const doc = cut(kid, e, [0, 0, end.x, 400]);
      // 잘린 쪽으로 0.5쯤 더 간 곡선 위의 자리
      const p = name === '선' ? { x: end.x + 0.5 * c, y: end.y + 0.5 * s } : { x: end.x + 0.4, y: end.y - 0.3 };
      const got = one(doc, p, 'nea');
      if (!got || Math.hypot(got.x - end.x, got.y - end.y) > 1e-6) bad.push(`${name} ${xy(got)} ≠ ${xy(end)}`);
      // 보이는 쪽은 곡선의 가장 가까운 점 그대로
      if (!one(doc, { x: 2 * end.x - p.x, y: 2 * end.y - p.y }, 'nea')) bad.push(`${name} 보이는 쪽`);
    }
    expect(bad).toEqual([]);
  });
});

describe('커서를 움직일 때 보는 것은', () => {
  const steps = (doc: CadDocument, p: Pt) => {
    const [points, pieces, budget] = [{ boxes: 0 }, { boxes: 0 }, expandBudget(0, SNAP_EXPAND_LIMIT)];
    const out: { x: number; y: number }[] = [];
    entitySnaps(doc, doc.entityIndex.get('I')!, identity(), out as never, 0, budget, () => undefined, undefined, undefined, undefined, { at: [p], reach: 1, work: points });
    const own = piecesNear(doc, pickerOf(doc), 'I', p, 1, pieces);
    return { points: points.boxes, pieces: pieces.boxes, spent: SNAP_EXPAND_LIMIT - budget.left, found: out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1), own: own.length };
  };

  it('블록의 크기만큼 늘지 않는다', () => {
    const doc = newDoc();
    // 평면도: 바둑판의 선 900개를 담은 블록 넷을 담은 블록
    define(doc, 'IN', Array.from({ length: 900 }, (_, i) => named(line((i % 30) * 10, Math.floor(i / 30) * 10, (i % 30) * 10 + 6, Math.floor(i / 30) * 10 + 1))));
    define(doc, 'B', [0, 1, 2, 3].map((i) => ref('IN', (i % 2) * 400, Math.floor(i / 2) * 400)));
    put(doc, { ...ref('B', 0, 0), handle: 'I' } as InsertEntity);
    const got = steps(doc, { x: 550.2, y: 160 });
    expect([got.found, got.spent, got.own]).toEqual([true, 2, 1]);
    expect(Math.max(got.points, got.pieces)).toBeLessThan(150);
  });

  it('수백만 개가 한자리에 겹쳐도 한도에서 그치고, 커서의 점은 잡힌다', () => {
    const doc = newDoc();
    const heap = (f: (x: number) => Entity): Entity[] => Array.from({ length: 200 }, (_, i) => f(i * 1e-4));
    define(doc, 'A', heap((x) => named(line(x, 0, x + 6, 1))));
    define(doc, 'IN', heap((x) => ref('A', x, 0)));
    define(doc, 'B', heap((x) => ref('IN', x, 0)));
    put(doc, { ...ref('B', 0, 0), handle: 'I' } as InsertEntity, named(line(500, 0, 510, 0)));
    const pk = { entity: (h: string) => doc.entityIndex.get(h), layers: () => undefined, drawnNear: () => ({ segs: [], tris: [] }), xrefs: null } as never;
    const [points, pieces, budget, out] = [{ boxes: 0 }, { boxes: 0 }, expandBudget(0, SNAP_EXPAND_LIMIT), [] as Pt[]];
    entitySnaps(doc, doc.entityIndex.get('I')!, identity(), out as never, 0, budget, () => undefined, undefined, undefined, undefined, { at: [{ x: 0, y: 0 }], reach: 1, work: points });
    const own = piecesNear(doc, pk, 'I', { x: 0, y: 0 }, 1, pieces);
    expect([out.some((q) => Math.hypot(q.x, q.y) < 1e-9), own.length > 0, budget.left >= 0]).toEqual([true, true, true]);
    expect(out.length).toBeLessThan(SNAP_EXPAND_LIMIT * 4);
    expect([points.boxes < 3_000_000, pieces.boxes < 3_000_000]).toEqual([true, true]);
  });
});
