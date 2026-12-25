/**
 * 바뀐 것 목록(COMPARELIST)이 도면에 넣은 표 · 번호 · 구름의 표지(786차). 넣은 것은 도면의 객체라 다음 비교에서 「새로 생김」으로 나오고, 넣자마자 목록이
 * 넣은 표와 달라진다. 그래서 확장 자료로 적어 두고 비교에서 뺀다. 저장하고 다시 열어도, 다른 도면이 되어 견주어도 알아본다. 형식은 정한 것이다:
 * 1000 종류 · 1000 어느 비교의 것인지(견준 도면이나 외부 참조의 이름) · 1000 거른 갈래. 번호는 1071 번호 · 1040 X · 1040 Y(가리키는 자리) · 1071 함께 넣은 번호의 수
 */
import type { CadDocument, Entity, XData } from '../../core/model';

export const MARK_APP = 'OPENCAD_COMPARE';

export interface ChangeMark {
  kind: 'table' | 'number' | 'cloud';
  /** 어느 비교의 것인지 */
  key: string;
  /** 거른 갈래. 비면 모두 */
  only: string;
  /** 번호와, 그 번호가 가리키는 자리와, 함께 넣은 번호의 수 */
  at?: { no: number; x: number; y: number; of: number };
}

/** 확장 자료의 글 하나는 255바이트까지다. 한글은 세 바이트까지 든다 */
export const markKey = (s: string): string => [...s].slice(0, 80).join('');

export const isChangeMark = (e: Entity): boolean => !!e.xdata && e.xdata.some((x) => x.app === MARK_APP);

export function markData({ kind, key, only, at }: ChangeMark): XData {
  const items: XData['items'] = [kind, key, only].map((value) => ({ code: 1000, value }));
  if (at) items.push({ code: 1071, value: at.no }, { code: 1040, value: at.x }, { code: 1040, value: at.y }, { code: 1071, value: at.of });
  return { app: MARK_APP, items };
}

export function readMark(e: Entity): ChangeMark | null {
  const x = e.xdata?.find((d) => d.app === MARK_APP);
  if (!x) return null;
  const [kind, key, only] = x.items.filter((i) => i.code === 1000).map((i) => String(i.value));
  if ((kind !== 'table' && kind !== 'number' && kind !== 'cloud') || key === undefined) return null;
  const [no, of] = x.items.filter((i) => i.code === 1071).map((i) => Number(i.value));
  const [ax, ay] = x.items.filter((i) => i.code === 1040).map((i) => Number(i.value));
  return { kind, key, only: only ?? '', ...(no !== undefined && of !== undefined && ax !== undefined && ay !== undefined ? { at: { no, x: ax, y: ay, of } } : {}) };
}

export interface PutMark {
  e: Entity;
  /** 놓인 공간의 블록 이름(대문자 열쇠) */
  space: string;
  mark: ChangeMark;
}

/** 도면에 넣은 것 모두(모형과 배치의 맨 위) */
export function putMarks(doc: CadDocument): PutMark[] {
  const out: PutMark[] = [];
  for (const [space, b] of doc.blocks) {
    if (!/^\*(MODEL|PAPER)_SPACE/i.test(space)) continue;
    for (const e of b.entities) {
      const mark = e.xdata && readMark(e);
      if (mark) out.push({ e, space, mark });
    }
  }
  return out;
}
