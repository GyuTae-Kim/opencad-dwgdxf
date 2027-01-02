/**
 * 앱이 셈해 넣는 그림(관로 종단도 — 812차, 철근 일람표 — 813차)을 블록 안의 객체로 짓고, 넣은 뒤에 사람이 고쳤는지 아는 값을 낸다. 한곳에서: 두 그림이 같은 규칙을 쓴다
 */
import { packLw } from '../core/lwpoly';
import { type CadDocument, type Entity, type Vec2, entityDefaults, tableKey } from '../core/model';
import { missingAppOps } from '../edit/editcmds2/appid';
import type { EditOp, EditSession } from '../edit/session';

/** 왼쪽 위가 (0, 0)인 그림의 조각 */
export type FigItem<K extends string> = { k: 'path'; pts: Vec2[]; ink: K; shut?: boolean } | { k: 'text'; text: string; at: Vec2; h: number; turn: number; align: 'left' | 'mid' | 'right' };

/** 새 글이 따를 문자 스타일 */
export function textStyleOf(doc: CadDocument): string {
  return ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
}
/** 트루타입이 아닌 글꼴에는 ‰이 없다: 그 글자만 글꼴을 정해 적는다 */
export function permilOf(doc: CadDocument): (t: string) => string {
  const st = doc.textStyles.get(tableKey(textStyleOf(doc)));
  const own = !!st && (!!st.fontFamily || /\.(?:ttf|ttc|otf)$/i.test(st.font));
  return (t) => (own ? t : t.replace(/\u2030/g, '{\\fArial|b0|i0|c0|p34;\u2030}'));
}
/** 그림을 블록 안의 객체로. k = 그림의 길이 하나에 드는 도면 단위의 역수, inks = 선의 갈래마다의 색 */
export function figEntities<K extends string>(doc: CadDocument, items: readonly FigItem<K>[], k: number, inks: Record<K, number>, owner: string, handle: () => string): Entity[] {
  const permil = permilOf(doc);
  const base = (color = 0): object => ({ ...entityDefaults(), handle: handle(), owner, ...(color ? { color: { aci: color } } : {}) });
  const style = textStyleOf(doc);
  return items.map((x): Entity => {
    if (x.k === 'path') return { ...base(inks[x.ink]), type: 'LWPOLYLINE', ...packLw(x.pts.map((p) => ({ x: p.x / k, y: p.y / k, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: !!x.shut, plinegen: false, constantWidth: 0, elevation: 0 } as Entity;
    const at = { x: x.at.x / k, y: x.at.y / k, z: 0 };
    if (x.text.includes('\u2030')) return { ...base(), type: 'MTEXT', insert: at, height: x.h / k, width: 0, attachment: x.align === 'left' ? 7 : x.align === 'mid' ? 5 : 6, drawingDirection: 1, text: permil(x.text), style, rotation: x.turn, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 } as Entity;
    return { ...base(), type: 'TEXT', text: x.text, insert: at, ...(x.align === 'left' ? {} : { alignPoint: at }), halign: x.align === 'left' ? 0 : x.align === 'mid' ? 1 : 2, valign: x.align === 'left' ? 0 : 2, height: x.h / k, rotation: x.turn, widthFactor: 1, oblique: 0, style, generation: 0 } as Entity;
  });
}
/** 블록 안의 자리들과 글을 더한 값: 넣은 뒤 사람이 고쳤는지, 그림이 바뀌었는지 안다 */
export function figSum(list: readonly Entity[]): string {
  let [s, t] = [list.length, 0];
  const add = (p: Vec2): void => void (s += p.x + 1.618 * p.y);
  for (const e of list) {
    if (e.type === 'LWPOLYLINE') for (let i = 0; i + 2 < e.verts.length; i += 3) add({ x: e.verts[i]!, y: e.verts[i + 1]! });
    else if (e.type === 'TEXT' || e.type === 'MTEXT') {
      add(e.type === 'TEXT' ? (e.halign ? (e.alignPoint ?? e.insert) : e.insert) : e.insert);
      for (let i = 0; i < e.text.length; i++) t = (Math.imul(t, 31) + e.text.charCodeAt(i)) | 0;
    }
  }
  return `${s} ${t}`;
}
export const sameFig = (a: string, b: string): boolean => (([p, q], [r, s]) => q === s && Math.abs(Number(p) - Number(r)) <= 1e-6 * (1 + Math.abs(Number(p))))(a.split(' '), b.split(' '));
const spotsOf = (e: Entity): readonly number[] => (e.type === 'LWPOLYLINE' ? Array.from(e.verts) : e.type === 'TEXT' ? [e.insert.x, e.insert.y] : e.type === 'MTEXT' ? [e.insert.x, e.insert.y] : []);
/** 새로 지은 그림과 블록 안의 것이 점마다 같은지(832차). 더한 값만 보면 온 그림의 백만분의 일보다 적게 움직인 선과, 서로 반대로 움직여 합이 같은 것을 옛것인 채로 두었다 */
export const sameInk = (a: readonly Entity[], b: readonly Entity[]): boolean =>
  a.length === b.length && a.every((e, i) => ((o) => e.type === o.type && ((p, q) => p.length === q.length && p.every((v, k) => Math.abs(v - q[k]!) <= 1e-7 + 1e-10 * (Math.abs(v) + Math.abs(q[k]!))))(spotsOf(e), spotsOf(o)))(b[i]!));
/** 바꾸는 일의 앞에 확장 자료의 이름을 더한다 */
export const withApp = (doc: CadDocument, session: EditSession, app: string, ops: EditOp[]): EditOp[] => (ops.length ? [...missingAppOps(doc, [app], () => session.newHandle()), ...ops] : []);
