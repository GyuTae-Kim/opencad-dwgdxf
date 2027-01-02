/**
 * 도면 파일마다 이 브라우저에 간직하는 작은 기록(798차): 「모형에 든 도면」에서 집은 테두리와 고른 용지, 면적 산출 근거의 용도 · 층 · 나누는 선. 도면 파일은 바꾸지 않는다.
 *  - 파일 이름이 같고, 도면의 지문을 둘 다 알면 그것도 같을 때 그 파일의 것이다. 저장한 적 없는 새 도면의 것은 이 창에서만 기억한다
 *  - 갈래(열쇠)마다 40만 글자까지. 넘으면 오래된 파일의 것부터 버린다
 */
import { sameFile } from '../edit/util/filestem';
import type { DocState } from './docstate';
import { prefJson, prefSet, unknownFields, withUnknown } from './prefstore';
import { markOf } from './roomkeep';

const LIMIT = 400_000;
interface Rec {
  name: string;
  mark: string;
  time: number;
  v: unknown;
}
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && typeof (v as Rec).name === 'string' && typeof (v as Rec).mark === 'string' && Number.isFinite((v as Rec).time);
const mine = (st: DocState) => (r: unknown): boolean => isRec(r) && sameFile(r.name, st.saveName) && (!r.mark || !markOf(st) || r.mark === markOf(st));
/** 이 창에서 연 도면의 것 */
const here = new WeakMap<DocState, Map<string, unknown>>();

const shelf = (key: string): { all: unknown[]; rest: Record<string, unknown> } => {
  const v = prefJson(key);
  const files = (v as { files?: unknown } | null | undefined)?.files;
  return { all: Array.isArray(files) ? files : [], rest: unknownFields(v, ['files']) };
};

/** 이 도면에 간직한 것. 없으면 undefined */
export function fileGet(key: string, st: DocState): unknown {
  const own = here.get(st);
  return own?.has(key) ? own.get(key) : (shelf(key).all.find(mine(st)) as Rec | undefined)?.v;
}

/** 이 창에서만, 그 도면인 척하는 것에 빌려 준다: 두 판을 한 설정으로 셀 때 도면의 것과 기록은 그대로 둔다(833차) */
export function fileLend(key: string, st: DocState, v: unknown): void {
  here.set(st, (here.get(st) ?? new Map<string, unknown>()).set(key, v));
}
/** 간직한다(null이면 지운다). 이 창에만 기억했으면 거짓 */
export function filePut(key: string, st: DocState, v: unknown): boolean {
  const own = here.get(st) ?? new Map<string, unknown>();
  here.set(st, own.set(key, v ?? undefined));
  if (st.doc.format === 'new') return false;
  const { all, rest } = shelf(key);
  const next = [...(v === null ? [] : [{ name: st.saveName, mark: markOf(st), time: Date.now(), v } satisfies Rec]), ...all.filter((r) => !mine(st)(r)).sort((a, b) => (isRec(b) ? b.time : 0) - (isRec(a) ? a.time : 0))];
  let sum = 0;
  const kept = next.filter((r, i) => (sum += JSON.stringify(r).length) <= LIMIT || i === 0);
  return prefSet(key, kept.length || Object.keys(rest).length ? withUnknown(rest, { files: kept }) : null);
}
