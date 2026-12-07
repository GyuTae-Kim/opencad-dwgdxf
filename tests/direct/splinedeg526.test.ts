/**
 * 526차: 차수가 0·음수인 스플라인(규격 밖 — DXF 그룹 71은 1 이상, AutoCAD SPLINE·SPLINEDIT의 차수는 1~10이고 대칭 복사·축척·회전은
 * 차수를 바꾸지 않아 어떤 명령도 만들지 않는 값)은 523차부터 그리지 않고 entity.failed로 센다. 그런데 편집 길은 그 값을 그대로 받아
 * (edit/geom/path.ts splineNurbs·app/snap.ts 끝점·app/inquiry.ts 길이) 차수를 1로 올린 조정점 꺾은선으로 셌다 — 화면에 없는
 * 스플라인에 끝점·근처점·교차점 스냅이 잡히고(블록 참조를 잡으면 그 안의 깨진 스플라인 끝점까지), 조회(LIST·특성) 길이가 꺾은선 길이로 나왔다.
 * 고침: 그리기와 같은 판정으로 곡선이 없는 스플라인(조정점이 모자란 것과 같은 길)으로 다룬다 — 경로 없음·스냅 없음·길이 0.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽는다(523차 splinesize523 꼴).
 * - 맞춤점만 있는 스플라인은 차수를 맞춤 곡선이 정하므로(그리기와 같음) 이 시험 밖이다.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS, type CadDocument, type Entity } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { entitySnaps } from '../../src/app/snap';
import { entityLength } from '../../src/app/inquiry';
import { entityPath } from '../../src/edit/geom/path';
import { identity } from '../../src/geom/matrix';

type Pair = [number, number];
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: [number, string | number][]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
/** 열린 스플라인(평면 깃발 8 · 차수 71 · 매듭 40 · 조정점 10·20·30) */
const spline = (degree: number, knots: number[], ctrl: Pair[]): string[] =>
  ent('SPLINE', [
    [70, 8],
    [71, degree],
    [72, knots.length],
    [73, ctrl.length],
    [74, 0],
    ...knots.map((k): [number, number] => [40, k]),
    ...ctrl.flatMap(([x, y]): [number, number][] => [[10, x], [20, y], [30, 0]]),
  ]);
const LINE = ent('LINE', [[10, 10], [20, 0], [30, 0], [11, 10], [21, 5], [31, 0]]);
const CUBIC = spline(3, [0, 0, 0, 0, 1, 1, 1, 1], [[0, 0], [1, 2], [3, 2], [4, 0]]);
const DEG0 = spline(0, [0, 1, 2, 3], [[0, 0], [2, 2], [4, 0]]);
const NEG = spline(-3, [0, 0, 0, 0, 1, 1, 1, 1], [[0, 0], [1, 2], [3, 2], [4, 0]]);

function read(entities: string[][], block: string[][] = []): CadDocument {
  const blocks = block.length
    ? ['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', '2', 'B526', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B526', ...block.flat(), '0', 'ENDBLK', '8', '0', '0', 'ENDSEC']
    : [];
  const text = [...blocks, '0', 'SECTION', '2', 'ENTITIES', ...entities.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  return readDxf(new TextEncoder().encode(text));
}
const first = (doc: CadDocument): Entity => doc.blocks.get(MS)!.entities[0]!;
/** 객체 하나의 스냅 점(종류·좌표, 차례대로) */
function snaps(doc: CadDocument, e: Entity): string[] {
  const out: Parameters<typeof entitySnaps>[3] = [];
  entitySnaps(doc, e, identity(), out);
  return out.map((p) => `${p.kind}:${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`);
}
/** 스플라인 하나를 편집 길로 본 것: 경로가 있는지 · 스냅 점 · 조회 길이 */
function look(e: string[]): { path: boolean; snaps: string[]; length: number | null } {
  const doc = read([e]);
  const s = first(doc);
  const L = entityLength(s);
  return { path: entityPath(s) !== null, snaps: snaps(doc, s), length: L === null ? null : Math.round(L * 1000) / 1000 };
}

describe('526차: 차수가 0·음수인 스플라인은 편집 길(스냅·조회·경로)에서도 곡선이 없는 것으로 — 조정점 꺾은선으로 세지 않음', () => {
  it('대조 — 멀쩡한 3차 스플라인은 경로·끝점 둘·길이가 있다', () => {
    const r = look(CUBIC);
    expect(r.path).toBe(true);
    expect(r.snaps).toEqual(['end:0,0', 'end:4,0']);
    expect(r.length).toBeGreaterThan(4);
  });

  it.each<[string, string[]]>([
    ['차수 0(조정점 꺾은선 길이 5.657)', DEG0],
    ['차수 음수', NEG],
  ])('%s — 경로 없음 · 스냅 없음 · 길이 0', (_, e) => {
    expect(look(e)).toEqual({ path: false, snaps: [], length: 0 });
  });

  it('블록 참조를 잡으면 안의 깨진 스플라인 끝점은 잡지 않는다 — 멀쩡한 선만 든 블록과 같은 스냅', () => {
    const only = read([ent('INSERT', [[2, 'B526'], [10, 0], [20, 0], [30, 0]])], [LINE]);
    const mixed = read([ent('INSERT', [[2, 'B526'], [10, 0], [20, 0], [30, 0]])], [DEG0, LINE]);
    expect(snaps(mixed, first(mixed))).toEqual(snaps(only, first(only)));
  });
});
