/**
 * 바뀐 것들을 목록의 줄로 묶는 셈과, 줄을 글로 적는 데 드는 값(785차의 comparelist.ts에서 옮김 — 791차). 바뀐 것 목록과, 여러 도면을 한꺼번에 견주는
 * 워커(diff.ts)가 함께 쓴다. 글은 app/changewords.ts가 짓는다
 */
import type { CadDocument, Entity } from '../../core/model';
import { TYPE_NAMES, dimDisplayText, plainText } from '../../app/inquiry';
import type { Change } from './changes';
import { type ChangeKind, type Detail, type Motion, type Value, rawText } from './relate';

const text = (v: Value | undefined): string => (typeof v === 'string' ? v : '');

/** 옮겨지기만 했는지. 옮겨지면서 글이나 크기도 바뀐 것은 묶음에 묻히지 않게 제 줄로 선다(791차) */
const moved = (c: Change): boolean => c.details.every((d) => (d.kind === 'move' || d.kind === 'turn') && !d.label);

/** 함께 옮겨졌거나 같은 블록 정의를 따라 바뀐 것끼리 같은 열쇠. 혼자면 빈 글 */
export function groupKey(c: Change): string {
  if (c.bunch >= 0 && moved(c)) return `m${c.bunch}`;
  if (c.kinds.length === 1 && c.kinds[0] === 'block' && c.after?.type === 'INSERT') return `b${c.details.map((d) => `${d.label} ${text(d.from)} ${text(d.to)}`).join()} ${c.after.block}`;
  // 같은 쪽으로 간 것끼리(808차): 해치 오백 개를 뒤로 보낸 것이 오백 줄이 되지 않게
  if (c.kinds[0] === 'order') return `o${c.details[0]?.label}`;
  return '';
}

/** 줄마다 담은 것들. 같은 묶음은 첫째 것의 자리에 한 줄로 선다 */
export function groupChanges(list: readonly Change[]): Change[][] {
  const out: Change[][] = [];
  const at = new Map<string, Change[]>();
  for (const c of list) {
    const k = groupKey(c);
    const had = k ? at.get(k) : undefined;
    if (had) had.push(c);
    else {
      const row = [c];
      out.push(row);
      if (k) at.set(k, row);
    }
  }
  return out;
}

/** 줄 하나를 글로 적는 데 드는 것. 워커에서 메인으로 보낼 수 있게 객체를 들지 않는다 */
export interface RowFacts {
  kinds: ChangeKind[];
  details: Detail[];
  motion: Motion | null;
  /** 담은 수 */
  n: number;
  /** 묶음의 종류마다의 수, 많은 것부터. 하나짜리면 그 종류뿐이다 */
  types: [string, number][];
  /** 도면에 적힌 이름이나 글 */
  own: string;
  /** 도면층. 묶음의 것들이 저마다 다르면 빈 글 */
  layer: string;
}

const typeOf = (e: Entity): string => (e.type === 'POLYLINE' ? 'LWPOLYLINE' : e.type);

/** 도면에 적힌 이름이나 글: 블록의 이름, 문자의 글, 치수의 값 */
export function ownName(e: Entity, doc: CadDocument): string {
  const own = e.type === 'INSERT' ? (e.block.startsWith('*') ? '' : e.block) : e.type === 'TEXT' || e.type === 'ATTDEF' ? (rawText(e) ?? '') : e.type === 'MTEXT' ? plainText(e.text) : e.type === 'MULTILEADER' ? plainText(e.context.text?.text ?? '') : e.type === 'DIMENSION' ? dimDisplayText(doc, e).text : '';
  return own.replace(/\s+/g, ' ').trim();
}

export function factsOf(of: readonly Change[], before: CadDocument, after: CadDocument): RowFacts {
  const c = of[0]!;
  const e = (c.after ?? c.before)!;
  const types = new Map<string, number>();
  for (const x of of) {
    const k = typeOf((x.after ?? x.before)!);
    types.set(k, (types.get(k) ?? 0) + 1);
  }
  // 수가 같으면 종류의 정해진 차례로: 놓인 차례를 따르면 같은 도면인데 표의 글이 달라진다
  const rank = new Map(Object.keys(TYPE_NAMES).map((k, i) => [k, i]));
  return {
    kinds: c.kinds,
    details: c.details,
    motion: c.motion,
    n: of.length,
    types: [...types].sort((x, y) => y[1] - x[1] || (rank.get(x[0]) ?? 99) - (rank.get(y[0]) ?? 99)),
    own: of.length > 1 && (c.motion || c.kinds[0] === 'order') ? '' : ownName(e, c.after ? after : before),
    layer: of.every((x) => (x.after ?? x.before)!.layer === e.layer) ? e.layer : '',
  };
}
