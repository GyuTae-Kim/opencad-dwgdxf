/**
 * 777차: 돌출 방향을 (0, 0, −1)로 적은 블록 참조도 위로 적은 것과 같은 그림이면 비교가 차이로 세지 않는다. 같은 그림인지는 앱이 그린 획으로 정하고,
 * 그림에 드러나지 않는 높이는 손으로 답을 정한다
 */
import { describe, expect, it } from 'vitest';
import { expandDisplayList } from '../../src/app/pick';
import type { AttribEntity, CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { compareDrawings } from '../../src/edit/compare/match';
import { DEFAULT_OPTIONS } from '../../src/edit/compare/signature';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { Doc, P, circle, insert, line, text } from './make';

const te = new TextEngine(null);
const DOWN = P(0, 0, -1);

/** 문의 꼴: 어느 쪽으로 뒤집어도 다른 그림 */
const door = (): Entity[] => [line(0, 0, 9, 0), line(0, 0, 0, 4), circle(6, 2, 1), text(1, 1, 'F')];
function docOf(e: InsertEntity, start = 0x100, blocks: Record<string, Entity[]> = {}): CadDocument {
  const d = new Doc(start);
  for (const [name, l] of Object.entries({ DOOR: door(), ...blocks })) d.block(name, structuredClone(l), P(1, 1));
  d.add(structuredClone(e));
  return d.doc;
}
const differs = (a: CadDocument, b: CadDocument): boolean => {
  const r = compareDrawings(a, b, DEFAULT_OPTIONS);
  return r.onlyCurrent.length + r.onlyCompare.length > 0;
};
/** 어느 쪽을 현재 도면으로 두어도 같은 답 */
function same(x: InsertEntity, y: InsertEntity, blocks?: Record<string, Entity[]>): boolean {
  const [a, b] = [docOf(x, 0x100, blocks), docOf(y, 0x900, blocks)];
  const r = !differs(a, b);
  expect(!differs(b, a)).toBe(r);
  return r;
}
/** 그린 획(차례와 상관없이) */
function drawn(e: InsertEntity): string {
  const g = expandDisplayList(buildSpace(docOf(e), MODEL_SPACE, { text: te }).list);
  const at = (i: number) => `${Math.round(g.segs[i]! * 100) / 100 + 0},${Math.round(g.segs[i + 1]! * 100) / 100 + 0}`;
  const l = Array.from({ length: g.segs.length / 4 }, (_, i) => [at(i * 4), at(i * 4 + 2)].sort().join(' '));
  return `${l.length > 8 && l.sort().join(';')}`;
}
const put = (over: Partial<InsertEntity>, name = 'DOOR'): InsertEntity => ({ ...insert(name, 20, 8), ...over });
/** 위로 적은 것을 아래로(되풀이하면 제자리) */
const flip = (e: InsertEntity): InsertEntity => ({ ...e, extrusion: e.extrusion ? undefined : DOWN, insert: P(-e.insert.x, e.insert.y, -e.insert.z), scale: P(-e.scale.x, e.scale.y, -e.scale.z), rotation: -e.rotation, columnSpacing: -e.columnSpacing });
/** 반 바퀴 더 돌리고 X · Y 배율의 부호를 바꾼 것 */
const half = (e: InsertEntity): InsertEntity => ({ ...e, scale: P(-e.scale.x, -e.scale.y, e.scale.z), rotation: e.rotation + Math.PI, columnSpacing: -e.columnSpacing, rowSpacing: -e.rowSpacing });

describe('돌출 방향 (0, 0, −1)로 적은 블록 참조', () => {
  it('같은 그림일 때만 같다: 자리 · 배율 · 회전 · 간격의 부호를 하나씩 틀리게 적어 그린 것과 견준다', () => {
    const bad: string[] = [];
    const seen = { same: 0, diff: 0 };
    const MISS: ((e: InsertEntity) => InsertEntity)[] = [
      (e) => e,
      (e) => ({ ...e, insert: P(-e.insert.x, e.insert.y, e.insert.z) }),
      (e) => ({ ...e, scale: P(-e.scale.x, e.scale.y, e.scale.z) }),
      (e) => ({ ...e, scale: P(e.scale.x, -e.scale.y, e.scale.z) }),
      (e) => ({ ...e, rotation: -e.rotation }),
      (e) => ({ ...e, rotation: e.rotation + Math.PI }),
      (e) => ({ ...e, columnSpacing: -e.columnSpacing }),
      (e) => ({ ...e, rowSpacing: -e.rowSpacing }),
      (e) => ({ ...e, extrusion: e.extrusion ? undefined : DOWN }),
    ];
    for (const [sx, sy] of [[1, 1], [-2, 1], [1, -1.5], [-1, -1]] as const)
      for (const rows of [1, 2]) {
        const x = put({ scale: P(sx, sy, 1), rotation: 0.3, columnCount: rows, rowCount: rows, columnSpacing: rows > 1 ? 30 : 0, rowSpacing: rows > 1 ? 17 : 0 });
        const pic = drawn(x);
        const as: [string, InsertEntity][] = [['뒤집기', flip(x)], ['반 바퀴', half(x)], ['둘 다', half(flip(x))]];
        for (const [how, y] of as)
          MISS.forEach((f, i) => {
            const z = f(y);
            const want = drawn(z) === pic;
            seen[want ? 'same' : 'diff']++;
            if (same(x, z) !== want) bad.push(`${want} 배율 ${sx},${sy} 줄 ${rows} ${how} 틀린 것 ${i}`);
          });
      }
    expect(bad).toEqual([]);
    expect([seen.same >= 24, seen.diff >= 150]).toEqual([true, true]);
  });

  it('높이: 놓인 높이의 부호가 반대여야 같다. Z 배율의 부호는 평평한 블록에서만 상관없다', () => {
    const x = put({ insert: P(20, 8, 5) });
    const y = flip(x);
    const wrong = { ...y, insert: P(-20, 8, 5) };
    const other = { ...y, scale: P(-1, 1, 1) };
    const tall = { DOOR: [...door(), { ...(line(0, 0, 3, 3) as object), end: P(3, 3, 2) } as Entity] };
    const raised = { DOOR: [...door(), { ...(circle(2, 2, 1) as object), thickness: 3 } as Entity] };
    const nest = (z: number) => ({ IN: [line(0, 0, 3, 3)], DOOR: [...door(), { ...insert('IN', 1, 1), insert: P(1, 1, z) }] });
    const got = [undefined, tall, raised, nest(0), nest(2)].map((b) => [same(x, y, b), same(x, other, b), same(x, wrong, b)].join());
    expect(got).toEqual(['true,true,false', 'true,false,false', 'true,false,false', 'true,true,false', 'true,false,false']);
  });

  it('속성은 제 돌출 방향을 따른다. 거꾸로 쓰지 않은 글은 다른 그림이다', () => {
    const tag = (over: object): AttribEntity => ({ ...(text(24, 9, 'A7') as object), ...entityDefaults(), type: 'ATTRIB', tag: 'NO', prompt: '', attFlags: 0, ...over }) as unknown as AttribEntity;
    const x = put({ rotation: 0.3, attribs: [tag({ rotation: 0.3 })] });
    const y = (over: object) => ({ ...flip(x), attribs: [tag({ insert: P(-24, 9), rotation: -0.3, extrusion: DOWN, ...over })] });
    const list = [y({ generation: 2 }), y({}), y({ generation: 2, rotation: 0.3 }), y({ generation: 2, insert: P(24, 9) }), { ...flip(x), attribs: x.attribs }];
    expect(list.map((e) => same(x, e))).toEqual(list.map((e) => drawn(e) === drawn(x)));
    expect(list.map((e) => same(x, e))).toEqual([true, false, false, false, true]);
  });

  it('DXF와 DWG로 저장했다 열어도 같고, 안쪽 블록의 참조도 같다', () => {
    const inner = put({ rotation: 0.4, scale: P(-1, 2, 1) });
    const [a, b] = [docOf(put({ rotation: 0.2 }, 'ROOM'), 0x100, { ROOM: [inner, line(0, 0, 50, 0)] }), docOf(flip(put({ rotation: 0.2 }, 'ROOM')), 0x900, { ROOM: [flip(inner), line(50, 0, 0, 0)] })];
    const got = [b, readDxf(writeDxf(b, { version: 'AC1032' }).data), readDwg(writeDwg(b, { version: 'AC1032' }).data)].map((d) => differs(a, d));
    expect(got).toEqual([false, false, false]);
  });
});
