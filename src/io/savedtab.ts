/**
 * 저장할 때의 탭(713차). AutoCAD는 TILEMODE·CTAB을 도면에 저장하고 도면을 열면 그 탭으로 연다. 파일에는 머리말 $TILEMODE(1 모형·0 배치)와
 * 「*Paper_Space」라는 블록 이름(마지막으로 본 배치 — 다른 배치는 *Paper_Space0 …)으로 남는다.
 * 화면 문서의 블록 열쇠(장면·카메라·명령 취소 기록이 쓴다)는 그대로 두고, 쓸 때만 이름을 맞바꾼 얕은 사본을 낸다.
 */
import type { CadDocument, HeaderValue } from '../core/model';
import { PAPER_SPACE, tableKey } from '../core/model';

export interface SavedTab {
  /** 모형 탭을 보고 있다($TILEMODE 1) */
  model: boolean;
  /** 마지막으로 본 배치의 블록 열쇠(없으면 null — 이름을 바꾸지 않는다) */
  layout: string | null;
}

/** $TILEMODE와 활성 배치(*Paper_Space)를 tab으로 맞춘 문서(얕은 사본 — 원본은 그대로) */
export function withSavedTab(doc: CadDocument, tab: SavedTab): CadDocument {
  const header = new Map<string, HeaderValue>(doc.header).set('$TILEMODE', tab.model ? 1 : 0);
  const key = tab.layout;
  const def = key && key !== PAPER_SPACE ? doc.blocks.get(key) : undefined;
  if (!key || !def) return { ...doc, header };
  const rename = new Map([
    [key, '*Paper_Space'],
    [PAPER_SPACE, def.name],
  ]);
  const swap = <V extends { name: string }>(m: Map<string, V>): Map<string, V> =>
    new Map(
      [...m].map(([k, v]): [string, V] => {
        const name = rename.get(k);
        return name === undefined ? [k, v] : [tableKey(name), { ...v, name }];
      }),
    );
  const layouts = doc.layouts.map((l) => {
    const name = rename.get(tableKey(l.blockName));
    return name === undefined ? l : { ...l, blockName: name };
  });
  // 머리말의 종이 공간 한계·범위는 활성 배치의 것이다(배치 객체가 없는 R12는 이 값만 쓴다)
  const lay = layouts.find((l) => tableKey(l.blockName) === PAPER_SPACE);
  if (lay) {
    const paper: [string, HeaderValue][] = [['$PLIMMIN', lay.limitsMin], ['$PLIMMAX', lay.limitsMax], ['$PINSBASE', lay.insertionBase], ['$PEXTMIN', lay.extMin], ['$PEXTMAX', lay.extMax]];
    for (const [k, v] of paper) if (header.has(k)) header.set(k, v);
  }
  return { ...doc, header, blocks: swap(doc.blocks), blockRecords: swap(doc.blockRecords), layouts };
}
