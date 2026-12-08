/**
 * 537차: NCOPY 변위(D) 끝 값(536차가 코드 읽기로 남긴 것 — ROADMAP 「536차에 보고 두 것」).
 * - 변위 물음은 askString으로 받아, 점으로 읽힌 입력을 `${+x.toFixed(10)},${+y.toFixed(10)}` 글로 되돌린 뒤 `e-?\d+` 꼴로 다시 읽었다.
 *   |변위| ≥ 1e21이면 toFixed가 「1e+21」 꼴을 내 다시 읽기에서 떨어져 0,0으로(제자리에) 복사했고, |변위| < 5e-11이면 「0」이 되어 역시 제자리에 복사했다.
 * - 기본점·두 번째 점 길(D가 아닌 길)은 점을 그대로 쓴다 — 변위(D) 길도 점을 그대로 쓰게 한다.
 * - MOVE 변위(D)는 점이면 점 그대로(modify.ts askDisplacement) — 가드.
 */
import { describe, expect, it } from 'vitest';
import type { BlockDef, CadDocument, InsertEntity, LineEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { registerExpressSelectCommands } from '../../src/app/express-select';
import { registerModifyCommands } from '../../src/app/modify';
import { line } from '../edit/make';
import { type Harness, type Input, makeHarness, modelEntities } from './harness';

/** 블록 BOX = 선 (0,0)-(1,1) */
function addBox(doc: CadDocument): void {
  const def: BlockDef = { name: 'BOX', handle: 'C1', recordHandle: 'C2', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [{ ...line(0, 0, 1, 1), owner: 'C2' }] };
  doc.blocks.set(tableKey('BOX'), def);
  doc.blockRecords.set(tableKey('BOX'), { name: 'BOX', handle: 'C2', flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** (100,0)에 놓은 BOX 참조 안의 선을 NCOPY 변위(D)로 복사한 새 선 */
async function ncopy(disp: Input): Promise<{ h: Harness; copy: LineEntity }> {
  const h = makeHarness(addBox);
  registerExpressSelectCommands(h.app);
  const ins = h.add({
    ...entityDefaults(),
    handle: '',
    type: 'INSERT',
    block: 'BOX',
    insert: { x: 100, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  } as InsertEntity);
  await h.run('NCOPY', [{ pick: ins.handle, at: [100.5, 0.5] }, '', 'D', disp]);
  const lines = modelEntities(h.doc, 'LINE');
  expect(lines).toHaveLength(1);
  return { h, copy: lines[0]! };
}

describe('NCOPY 변위(D)', () => {
  it('보통 값·과학 지수 글은 그 변위(가드 — 전에도 같음)', async () => {
    for (const [d, x, y] of [
      ['3,4', 103, 4],
      ['1.55E+01,2', 115.5, 2],
      ['-0.5,1e-3', 99.5, 1e-3],
    ] as const) {
      const { copy } = await ncopy(d);
      expect([copy.start.x, copy.start.y, copy.end.x, copy.end.y]).toEqual([expect.closeTo(x, 9), expect.closeTo(y, 9), expect.closeTo(x + 1, 9), expect.closeTo(y + 1, 9)]);
    }
  });

  it('|변위| ≥ 1e21(toFixed가 「1e+21」 꼴을 냄)도 그 변위로 — 전에는 0,0으로 제자리에 복사', async () => {
    const cases = [
      ['1e21,0', 1e21, 0],
      ['-1e21,5', -1e21, 5],
      ['3,2.5E+22', 103, 2.5e22],
      [{ click: [4e21, -7] }, 4e21, -7],
    ] as const;
    const got: number[][] = [];
    for (const [d] of cases) {
      const { copy } = await ncopy(d as Input);
      got.push([copy.start.x, copy.start.y]);
    }
    expect(got).toEqual(cases.map(([, x, y]) => [x + 100 === x ? x : expect.closeTo(x, 9), y]));
  });

  it('|변위| < 5e-11(toFixed(10)이 「0」을 냄)도 넣은 값 그대로 — 전에는 제자리에 복사', async () => {
    const { copy } = await ncopy({ click: [2e-11, -3e-12] });
    expect([copy.start.x, copy.start.y]).toEqual([100 + 2e-11, -3e-12]);
  });

  it('Enter(기본 <0,0,0>)는 제자리 복사 그대로(가드)', async () => {
    const { h, copy } = await ncopy('');
    expect([copy.start.x, copy.start.y, copy.end.x, copy.end.y]).toEqual([100, 0, 101, 1]);
    expect(h.printed.filter((t) => t.startsWith('중첩된 객체 '))).toEqual(['중첩된 객체 1개를 복사했습니다.']);
  });
});

describe('MOVE 변위(D) — 점이면 점 그대로(가드)', () => {
  it('1E+21,0 · 2e-11,0 은 그 변위로 옮김', async () => {
    for (const [d, x] of [
      ['1E+21,0', 1e21],
      ['2e-11,0', 2e-11],
    ] as const) {
      const h = makeHarness();
      registerModifyCommands(h.app);
      const l = h.add(line(0, 0, 1, 1));
      await h.run('MOVE', [{ sel: [l.handle] }, 'D', d]);
      const [m] = modelEntities(h.doc, 'LINE');
      expect(m!.start.x).toBe(x);
    }
  });
});
