/** 읽은 배광 파일들(ROOMLIGHT — 823차). 이름으로 이 브라우저에 간직해 다른 도면에서도 쓴다. 40만 글자를 넘으면 오래된 것부터 버린다 */
import { type Ies, foldOf } from '../edit/light/ies';
import { prefJson, prefSet } from './prefstore';

const KEY = 'opencad.ies.v1';
const LIMIT = 400_000;
const isIes = (v: unknown): v is Ies => {
  const o = v as Ies | null;
  const nums = (l: unknown): l is number[] => Array.isArray(l) && l.every((x) => typeof x === 'number' && Number.isFinite(x));
  return !!o && typeof o === 'object' && nums(o.v) && nums(o.h) && o.v.length > 1 && !!foldOf(o.h) && Array.isArray(o.cd) && o.cd.length === o.h.length && o.cd.every((l) => nums(l) && l.length === o.v.length) && o.out > 0 && (o.lamp === null || o.lamp > 0) && (o.watt === null || o.watt > 0) && [o.wide, o.long].every(Number.isFinite);
};
/** 이 창에서 읽은 것 */
const here = new Map<string, Ies>();
const shelf = (): [string, Ies][] => ((v) => (Array.isArray(v) ? v.filter((x): x is [string, Ies] => Array.isArray(x) && typeof x[0] === 'string' && isIes(x[1])) : []))((prefJson(KEY) as { files?: unknown } | null | undefined)?.files);

export const iesNamed = (name: string): Ies | null => (name ? (here.get(name) ?? shelf().find(([n]) => n === name)?.[1] ?? null) : null);
/** 간직하고 쓸 이름을 돌려준다. 이름이 같고 내용이 다른 것이 있으면 번호를 붙인다 */
export function keepIes(file: string, ies: Ies): string {
  const all = shelf();
  const same = (n: string): boolean => ((had) => !had || JSON.stringify(had) === JSON.stringify(ies))(here.get(n) ?? all.find(([x]) => x === n)?.[1]);
  let name = file;
  for (let i = 2; !same(name); i++) name = `${file} (${i})`;
  here.set(name, ies);
  let sum = 0;
  prefSet(KEY, JSON.stringify({ files: [[name, ies] as const, ...all.filter(([n]) => n !== name)].filter((x) => (sum += JSON.stringify(x).length) <= LIMIT) }));
  return name;
}
