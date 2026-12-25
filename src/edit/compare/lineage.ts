/**
 * 두 도면의 핸들이 같은 객체를 가리키는지(785차). 한 도면을 고쳐 저장한 것이면 핸들은 도면이 살아 있는 동안 그대로다(DXF 참조). 다른 프로그램으로 다시 내보내거나
 * 핸들이 없는 파일(R12)을 읽으면 앞에서부터 새로 매기므로, 객체 하나가 끼거나 빠진 뒤로는 번호가 한 칸씩 밀려 **이웃한 객체**를 가리킨다. 가구처럼 똑같은 것이 줄지어
 * 있으면 겉으로는 맞는 짝처럼 보인다. 그래서 핸들을 쓰기 전에 다음을 본다.
 *
 *  - 바뀌지 않은 객체(COMPARE가 같다고 한 쌍)의 핸들이 서로 다르고, 그 번호가 다른 객체에 쓰였으면 번호가 다시 매겨진 것이다. 그때는 번호의 차례로 가장 가까운,
 *    바뀌지 않은 이웃들의 핸들이 그대로인 자리에서만 믿는다
 *  - 지운 객체의 번호가 빈 채로 남아 있거나 도면의 지문이 같으면 번호가 다시 매겨지지 않았다는 증거다
 */
import type { CadDocument, Entity } from '../../core/model';

export interface LineageInput {
  before: CadDocument;
  after: CadDocument;
  listB: readonly Entity[];
  listA: readonly Entity[];
  onlyB: ReadonlySet<string>;
  onlyA: ReadonlySet<string>;
  /** 같은 그림인데 핸들이 다른 쌍 [앞, 뒤] */
  renamed: readonly (readonly [string, string])[];
}

export interface Lineage {
  /** 이 핸들이 두 도면에서 같은 객체를 가리킨다고 볼 수 있는지 */
  trusts(handle: string): boolean;
  /**
   * 번호가 밀리지 않았다는 증거가 있는지. 뒤에 바뀌지 않은 객체가 하나도 없는 끝자리의 번호는, 객체가 끼거나 빠져 밀렸어도 드러나지 않는다.
   * 그런 것은 똑같은 것들 사이에서 가려 쓴다
   */
  firm(handle: string): boolean;
  /** 지운 번호가 비어 있거나 지문이 같아, 어디서도 밀리지 않았다 */
  proven: boolean;
  /** 번호가 다시 매겨진 것이 드러났다 */
  shuffled: boolean;
}

/** 핸들의 차례(16진 글자) */
export const byHandle = (x: string, y: string): number => x.length - y.length || (x < y ? -1 : x > y ? 1 : 0);

const guid = (doc: CadDocument): string => {
  const v = doc.header.get('$FINGERPRINTGUID');
  return typeof v === 'string' ? v.trim().toUpperCase() : '';
};

export function lineageOf(q: LineageInput): Lineage {
  const none: Lineage = { trusts: () => false, firm: () => false, proven: false, shuffled: true };
  // 파일에 핸들이 없어 읽을 때 붙인 번호는 아무것도 가리키지 않는다
  if (q.before.handlesMade || q.after.handlesMade) return none;
  const kept = q.listA.length - q.onlyA.size - q.renamed.length;
  if (kept <= 0 && q.renamed.length) return none;
  const clash = q.renamed.some(([b, a]) => q.before.entityIndex.has(a) || q.after.entityIndex.has(b));
  const other = new Set(q.renamed.map((r) => r[1]));
  let last = '';
  for (const e of q.listA) if (!q.onlyA.has(e.handle) && !other.has(e.handle) && byHandle(e.handle, last) > 0) last = e.handle;
  const before = (h: string): boolean => byHandle(h, last) < 0;
  if (!clash) {
    const mark = guid(q.before);
    const proven = (!!mark && mark === guid(q.after)) || leavesHoles(q, last) || leavesHoles({ ...q, before: q.after, after: q.before, listB: q.listA, listA: q.listB, onlyB: q.onlyA, onlyA: q.onlyB }, last);
    return { trusts: () => true, firm: (h) => proven || before(h), proven, shuffled: false };
  }
  const [okB, okA] = [steady(q.listB, q.onlyB, new Set(q.renamed.map((r) => r[0]))), steady(q.listA, q.onlyA, other)];
  return { trusts: (h) => okB.has(h) && okA.has(h), firm: before, proven: false, shuffled: true };
}

/** 앞 도면에서 지운 객체의 번호가 뒤 도면에서 비어 있고, 그보다 큰 번호가 그대로 쓰이며, 새 객체는 모두 더 큰 번호를 받았다 */
function leavesHoles(q: LineageInput, last: string): boolean {
  let top = '';
  for (const e of q.listB) if (byHandle(e.handle, top) > 0) top = e.handle;
  for (const e of q.listA) if (!q.before.entityIndex.has(e.handle) && byHandle(e.handle, top) <= 0) return false;
  for (const h of q.onlyB) if (!q.after.entityIndex.has(h) && byHandle(h, last) < 0) return true;
  return false;
}

/** 바뀐 객체 가운데, 번호의 차례로 가장 가까운 바뀌지 않은 이웃들의 핸들이 그대로인 것들 */
function steady(list: readonly Entity[], only: ReadonlySet<string>, other: ReadonlySet<string>): Set<string> {
  const all = list.map((e) => e.handle).sort(byHandle);
  const bad = new Set<string>();
  for (const l of [all, [...all].reverse()]) {
    let state: 'kept' | 'other' | 'none' = 'none';
    let run: string[] = [];
    for (const h of l) {
      if (only.has(h)) {
        if (state === 'other') bad.add(h);
        else if (state === 'none') run.push(h);
        continue;
      }
      state = other.has(h) ? 'other' : 'kept';
      run = [];
    }
    // 바뀌지 않은 것이 하나도 없다
    if (state === 'none') for (const h of run) bad.add(h);
  }
  return new Set([...only].filter((h) => !bad.has(h)));
}
