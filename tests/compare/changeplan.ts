/**
 * 바뀐 것 목록(785차)의 자: 평면도를 짓고 답을 아는 고침을 한 뒤 도면. 뒤 도면의 객체마다 앞 도면의 어느 객체였는지를 따로 적어 둔다.
 * 같은 의자가 줄지어 있고, 이름과 넓이의 글이 겹치고, 기둥이 격자로 서 있다. 핸들은 그대로 두거나(keep) 두 도면 모두 앞에서부터 새로 매긴다(dense · mix)
 */
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { type Affine, affMul, affRotate, affTranslate } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';
import { Doc, P, arc, circle, deg, insert, line, lw, text } from './make';

export type Numbers = 'keep' | 'dense' | 'mix';
type Rnd = () => number;

/** 씨앗이 같으면 같은 수를 낸다(mulberry32) */
export function rng(seed: number): Rnd {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dim(x0: number, y0: number, x1: number, y1: number, off: number, rot = 0): Entity {
  const def = rot ? P(x1 + off, y1) : P(x1, y1 + off);
  return { type: 'DIMENSION', ...entityDefaults(), layer: '0', block: '', dimStyle: 'Standard', dimType: 32, defPoint: def, textMid: P((x0 + x1) / 2, y1 + off), defPoint2: P(x0, y0), defPoint3: P(x1, y1), defPoint4: P(0, 0), defPoint5: P(0, 0), text: '', measurement: NaN, rotation: deg(rot), obliqueAngle: 0, textRotation: 0, horizontalDirection: 0, attachment: 5, leaderLength: 0, lineSpacingStyle: 1, lineSpacingFactor: 1 } as Entity;
}

export function door(x: number, y: number, no: string, size: string): Entity {
  const e = insert('DOOR', x, y);
  const attr = (tag: string, v: string, dy: number) => ({ ...text(x + 10, y + dy, v), type: 'ATTRIB', tag, attFlags: 0 });
  e.attribs = [attr('NO', no, 5), attr('SIZE', size, 10)] as never;
  return e;
}

export function blocks(d: Doc): void {
  d.block('CHAIR', [lw([[0, 0], [45, 0], [45, 45], [0, 45]], true), arc(22, 45, 20, 0, 180)]);
  d.block('DESK', [lw([[0, 0], [140, 0], [140, 70], [0, 70]], true)]);
  d.block('DOOR', [line(0, 0, 90, 0), arc(0, 0, 90, 0, 90)]);
}

function plan(r: Rnd): Doc {
  const d = new Doc();
  blocks(d);
  const names = ['거실', '안방', '주방', '욕실', '방', '방'];
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const [x, w, h] = [i * 700, 400 + 10 * Math.floor(r() * 20), 300 + 10 * Math.floor(r() * 20)];
    d.add(line(x, 0, x + w, 0));
    d.add(line(x + w, 0, x + w, h));
    d.add(line(x + w, h, x, h));
    d.add(line(x, h, x, 0));
    d.add(text(x + w / 2, h / 2, names[Math.floor(r() * names.length)]!));
    d.add(text(x + w / 2, h / 2 - 20, String(Math.round((w * h) / 1000) / 10)));
    if (r() < 0.7) d.add(dim(x, 0, x + w, 0, -50));
    if (r() < 0.5) d.add(dim(x, 0, x, h, -50, 90));
    for (let k = Math.floor(r() * 5); k > 0; k--) d.add(insert('CHAIR', x + 30 + k * 60, 40));
    if (r() < 0.6) d.add(insert('DESK', x + 40, 120, r() < 0.5 ? 0 : 90));
    if (r() < 0.8) d.add(door(x + 50, 0, `D${i}`, r() < 0.5 ? '900' : '800'));
    if (r() < 0.5) d.add(circle(x + w - 40, 40, r() < 0.5 ? 15 : 20));
  }
  if (r() < 0.6) for (let i = 0; i < 9; i++) d.add(lw([[-15, -15], [15, -15], [15, 15], [-15, 15]].map(([x, y]) => [x! + (i % 3) * 600, y! + Math.floor(i / 3) * 400 - 1000] as [number, number]), true));
  return d;
}

export interface Edited {
  before: CadDocument;
  after: CadDocument;
  /** 뒤 도면의 객체 → 앞 도면의 그 객체(새로 그린 것은 없다) */
  was: Map<Entity, Entity>;
}

export function edited(seed: number, numbers: Numbers): Edited {
  const r = rng(seed);
  const d = plan(r);
  const a = d.clone();
  const int = (lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
  const by = (): number => [30, 60, 120, 125, 333.25, 1000][int(0, 5)]! * (r() < 0.5 ? -1 : 1);
  const rows: { e: Entity; was: Entity | null }[] = a.model.map((e, i) => ({ e, was: d.model[i]! }));
  const put = (q: { e: Entity }, m: Affine): void => {
    q.e = { ...transformEntity(q.e, m, a.doc).replace![0]!, handle: q.e.handle } as Entity;
  };
  const some = (type: Entity['type']) => {
    const l = rows.filter((q) => q.e.type === type);
    return l[int(0, l.length - 1)];
  };
  for (let k = int(1, 8); k > 0 && rows.length; k--) {
    const u = r();
    const q = rows[int(0, rows.length - 1)]!;
    if (u < 0.25) put(q, affTranslate(by(), r() < 0.5 ? 0 : by()));
    else if (u < 0.45) {
      // 이웃해 그린 것들을 함께 옮기거나 돌린다
      const [i, n] = [int(0, rows.length - 1), int(4, 14)];
      const m = r() < 0.7 ? affTranslate(by(), by()) : affMul(affTranslate(by(), 0), affRotate(deg([90, 180, 30][int(0, 2)]!), { x: int(0, 2000), y: 0 }));
      for (const x of rows.slice(i, i + n)) put(x, m);
    } else if (u < 0.6) rows.splice(rows.indexOf(q), 1);
    else if (u < 0.75) {
      const e = [() => line(int(0, 2000), int(-500, 500), int(0, 2000), int(-500, 500)), () => insert('CHAIR', int(0, 40) * 30, int(0, 20) * 20), () => circle(int(0, 2000), int(0, 400), [15, 20, 33][int(0, 2)]!)][int(0, 2)]!();
      rows.splice(r() < 0.4 ? rows.length : int(0, rows.length), 0, { e, was: null });
    } else if (u < 0.88) Object.assign(some('TEXT')?.e ?? {}, { text: `${['서재', '창고', '방'][int(0, 2)]}` });
    else {
      const x = some('LINE')?.e;
      if (x?.type === 'LINE') x.end = { ...x.end, x: x.end.x + by() };
    }
  }
  // 도면을 통째로 옮기거나 돌린 판도 열에 둘
  const whole = [affTranslate(5000, -250.5), affRotate(deg(37), { x: 300, y: 100 })][seed % 10];
  if (whole) for (const q of rows) put(q, whole);
  if (numbers === 'mix') rows.sort((x, y) => (JSON.stringify(x.e).length % 7) - (JSON.stringify(y.e).length % 7));
  let next = 0x2000;
  for (const [doc, l] of [[d.doc, d.model], [a.doc, rows.map((q) => q.e)]] as const) {
    let n = 0x100;
    for (const e of l) if (numbers !== 'keep' || !e.handle) e.handle = (numbers === 'keep' ? next++ : n++).toString(16).toUpperCase();
    doc.blocks.get(MODEL_SPACE)!.entities = [...l];
    doc.entityIndex.clear();
    for (const e of l) doc.entityIndex.set(e.handle, e);
  }
  return { before: d.doc, after: a.doc, was: new Map(rows.flatMap((q) => (q.was ? [[q.e, q.was] as const] : []))) };
}
