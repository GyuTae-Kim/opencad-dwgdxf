/**
 * 527차: 반지름이 0·음수인 원·호, 축비가 0·음수이거나 주축 길이가 0인 타원(규격 밖 — CIRCLE·ARC는 양수 반지름만, ELLIPSE는
 * 0 < 비율 ≤ 1만 만들고, SCALE 배율은 양수만, MIRROR·ROTATE는 반지름·비율 부호를 바꾸지 않아 어떤 명령도 만들지 않는 값)은
 * 522차부터 그리지 않고 entity.failed로 센다. 그런데 편집 길은 그 값을 그대로 받아(app/snap.ts 정의 스냅·edit/geom/path.ts 경로·
 * app/inquiry.ts 길이) 화면에 없는 원의 중심·사분점, 중심 건너편으로 뒤집힌 호의 끝점을 잡고(블록 참조를 잡으면 그 안의 깨진 원까지),
 * 경로 편집(근처점·교차점·자르기·늘리기)이 없는 곡선을 세고, 조회(LIST·선택 정보) 길이 합에 음수 둘레를 더했다.
 * 고침: 그리기와 같은 판정으로 곡선이 없는 것(526차 스플라인 꼴) — 경로 없음·스냅 없음·길이 0.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽는다(526차 splinedeg526 꼴).
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS, type CadDocument, type Entity } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { entitySnaps } from '../../src/app/snap';
import { entityLength } from '../../src/app/inquiry';
import { entityPath } from '../../src/edit/geom/path';
import { identity } from '../../src/geom/matrix';
import { gripPoints } from '../../src/edit/geom/grips';
import { offsetEntity } from '../../src/edit/geom/offset';

/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: [number, string | number][]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
const circle = (r: number): string[] => ent('CIRCLE', [[10, 0], [20, 0], [30, 0], [40, r]]);
const arc = (r: number): string[] => ent('ARC', [[10, 0], [20, 0], [30, 0], [40, r], [50, 0], [51, 90]]);
/** 온 타원(중심 원점 · 주축 끝 (ax, 0) · 축비 ratio) */
const ellipse = (ax: number, ratio: number): string[] =>
  ent('ELLIPSE', [[10, 0], [20, 0], [30, 0], [11, ax], [21, 0], [31, 0], [40, ratio], [41, 0], [42, 2 * Math.PI]]);
const LINE = ent('LINE', [[10, 10], [20, 0], [30, 0], [11, 10], [21, 5], [31, 0]]);

function read(entities: string[][], block: string[][] = []): CadDocument {
  const blocks = block.length
    ? ['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', '2', 'B527', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B527', ...block.flat(), '0', 'ENDBLK', '8', '0', '0', 'ENDSEC']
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
/** 곡선 하나를 편집 길로 본 것: 경로가 있는지 · 스냅 점 · 조회 길이 */
function look(e: string[]): { path: boolean; snaps: string[]; length: number | null } {
  const doc = read([e]);
  const s = first(doc);
  const L = entityLength(s);
  return { path: entityPath(s) !== null, snaps: snaps(doc, s), length: L === null ? null : Math.round(L * 1000) / 1000 };
}

describe('527차: 반지름 0·음수 원·호, 축비 0·음수·주축 0 타원은 편집 길(스냅·조회·경로)에서도 곡선이 없는 것으로', () => {
  it('대조 — 멀쩡한 원·호·타원은 경로·스냅·길이가 있다', () => {
    const c = look(circle(2));
    expect(c.path).toBe(true);
    expect(c.snaps).toContain('cen:0,0');
    expect(c.length).toBe(12.566);
    const a = look(arc(2));
    expect(a.path).toBe(true);
    expect(a.snaps).toContain('end:2,0');
    expect(a.length).toBe(3.142);
    const el = look(ellipse(4, 0.5));
    expect(el.path).toBe(true);
    expect(el.snaps).toContain('cen:0,0');
    // 747차부터 타원도 길이 합계에 든다(깨진 타원은 원·호처럼 0)
    expect(el.length).toBe(19.377);
  });

  it.each<[string, string[], number]>([
    ['원 반지름 0', circle(0), 0],
    ['원 반지름 음수(둘레 −12.566)', circle(-2), 0],
    ['호 반지름 0', arc(0), 0],
    ['호 반지름 음수(중심 건너편 호)', arc(-2), 0],
    ['타원 축비 0', ellipse(4, 0), 0],
    ['타원 축비 음수', ellipse(4, -0.5), 0],
    ['타원 주축 길이 0', ellipse(0, 0.5), 0],
  ])('%s — 경로 없음 · 스냅 없음 · 길이 0', (_, e, length) => {
    expect(look(e)).toEqual({ path: false, snaps: [], length });
  });

  it('블록 참조를 잡으면 안의 깨진 원·호·타원은 잡지 않는다 — 멀쩡한 선만 든 블록과 같은 스냅', () => {
    const insert = ent('INSERT', [[2, 'B527'], [10, 0], [20, 0], [30, 0]]);
    const only = read([insert], [LINE]);
    const mixed = read([insert], [circle(-2), arc(0), ellipse(4, -0.5), LINE]);
    expect(snaps(mixed, first(mixed))).toEqual(snaps(only, first(only)));
  });
});

// 리드: 경로가 없어진 원·호·타원을 경로가 늘 있다고 믿던 자리(그립 `entityPath(e)!`·간격 띄우기·EXTRIM 절단 모서리)가 멈추지 않는다
describe('527차 리드: 경로가 없는 규격 밖 원·호·타원을 그립·간격 띄우기가 멈추지 않고 넘긴다', () => {
  const BAD: [string, string[]][] = [
    ['원 반지름 0', circle(0)],
    ['원 반지름 음수', circle(-2)],
    ['호 반지름 0', arc(0)],
    ['호 반지름 음수', arc(-2)],
    ['타원 축비 0', ellipse(4, 0)],
    ['타원 축비 음수', ellipse(4, -0.5)],
    ['타원 주축 길이 0', ellipse(0, 0.5)],
  ];

  it.each(BAD)('%s — 그립 목록이 멈추지 않는다(호·타원은 그립 없음, 원은 옛 그립 그대로)', (name, e) => {
    const doc = read([e]);
    const s = first(doc);
    const grips = gripPoints(s, doc);
    if (s.type === 'CIRCLE') expect(grips.map((g) => g.id)).toEqual(['center', 'q0', 'q1', 'q2', 'q3']);
    else expect(grips, name).toEqual([]);
  });

  it.each(BAD)('%s — 간격 띄우기는 새 객체 없이 알림 글', (_, e) => {
    const r = offsetEntity(first(read([e])), 1, { x: 5, y: 5 });
    expect(r.add ?? []).toEqual([]);
    expect(r.message).toBeTruthy();
  });

  it('대조 — 멀쩡한 호의 그립 넷 · 간격 띄우기 호 하나', () => {
    const doc = read([arc(2)]);
    expect(gripPoints(first(doc), doc).map((g) => g.id)).toEqual(['center', 'start', 'mid', 'end']);
    expect(offsetEntity(first(doc), 1, { x: 5, y: 5 }).add).toHaveLength(1);
  });
});
