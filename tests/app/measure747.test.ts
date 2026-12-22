// @vitest-environment jsdom
/**
 * 747차(표는 docs/CHANGELOG.md 747차 절): 답을 손으로 아는 작은 도면으로 화면에 적힌 값을 견준다.
 *  (가) 해치 면적·넓이 필드·닫힌 3D 폴리선 길이·가는 타원 둘레·스플라인 길이가 AREA(정확한 곡선)와 달랐다. 해치 면적은 무늬 축척을 따라 바뀌기까지 했다.
 *      공학 단위(LUNITS 3)의 11.99999는 0'-12.0000"이었다.
 *  (나) 돌출 방향이 −Z인 원·호·블록 참조·문자의 중심·위치 칸이 저장된 OCS 값(X 부호 반대)이었고, 화면에서 읽은 X를 넣으면 거울상 자리로 갔다.
 *  (다) 대화 상자의 칸에 초점이 있으면 Esc가 상자를 닫지 않았다(398차가 그때의 동작으로 못 박음) — 친 글이 있으면 첫 Esc는 칸에서만 나온다.
 *  (라) 세로 휴대폰의 편집 화면이 데스크톱 비율로 저장된 보기로 열려 도면 양옆이 잘렸고, 명령행 옵션 낱말의 누르는 높이가 글 높이뿐이었다.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { objectArea, registerCommands } from '../../src/app/commands';
import { entityLength, entityProperties } from '../../src/app/inquiry';
import { type Field, geometryFields } from '../../src/app/propedit';
import { form } from '../../src/app/ui/dom';
import { packEdges } from '../../src/core/hatchedges';
import type { CadDocument, Entity, HatchEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { formatLength, type UnitSettings } from '../../src/core/units';
import { objectProperty } from '../../src/edit/field/evaluate';
import { cloneEntity } from '../../src/edit/session';
import { propValue } from '../../src/edit/util/select';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { makeHarness } from '../cmds2/harness';
import { makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

type P = [number, string | number];
let hn = 0x100;
const ent = (type: string, sub: string, ...p: P[]): P[] => [[0, type], [5, (hn++).toString(16).toUpperCase()], [100, 'AcDbEntity'], [8, '0'], [100, sub], ...p];
const at = (x: number, y: number, z = 0): P[] => [[10, x], [20, y], [30, z]];
const NEG: P[] = [[210, 0], [220, 0], [230, -1]];
const arc = (x: number, y: number, r: number, a0: number, a1: number, ...ext: P[]): P[] => [...ent('ARC', 'AcDbCircle', ...at(x, y), [40, r], ...ext), [100, 'AcDbArc'], [50, a0], [51, a1]];
const ellipse = (a: number, ratio: number, t1: number): P[] => ent('ELLIPSE', 'AcDbEllipse', ...at(0, 0), [11, a], [21, 0], [31, 0], [40, ratio], [41, 0], [42, t1]);
const lwp = (vs: [number, number, number][], closed: boolean): P[] => ent('LWPOLYLINE', 'AcDbPolyline', [90, vs.length], [70, closed ? 1 : 0], [43, 0], ...vs.flatMap(([x, y, b]) => [[10, x], [20, y], [42, b]] as P[]));
const poly3 = (closed: boolean, ...vs: [number, number, number][]): P[] => [
  ...ent('POLYLINE', 'AcDb3dPolyline', [66, 1], ...at(0, 0), [70, closed ? 9 : 8]),
  ...vs.flatMap(([x, y, z]) => ent('VERTEX', 'AcDb3dPolylineVertex', ...at(x, y, z), [70, 32])),
  ...ent('SEQEND', 'AcDbSeqend').slice(0, 4),
];
const loop = (vs: [number, number, number][], flag: number): P[] => [[92, flag], [72, 1], [73, 1], [93, vs.length], ...vs.flatMap(([x, y, b]) => [[10, x], [20, y], [42, b]] as P[]), [97, 0]];
/** 100 × 100 사각형에 반지름 20인 원 구멍 */
const hatch = (scale: number): P[] =>
  ent('HATCH', 'AcDbHatch', ...at(0, 0), [210, 0], [220, 0], [230, 1], [2, 'ANSI31'], [70, 0], [71, 0], [91, 2], ...loop([[300, 0, 0], [400, 0, 0], [400, 100, 0], [300, 100, 0]], 3), ...loop([[330, 50, 1], [370, 50, 1]], 18), [75, 0], [76, 1], [52, 0], [41, scale], [77, 0], [78, 1], [53, 45], [43, 0], [44, 0], [45, -2.245 * scale], [46, 2.245 * scale], [79, 0], [98, 0]);

const TAU = Math.PI * 2;
/** 이름, DXF, 참값: 길이(닫힌 것은 둘레)·면적(열린 곡선은 현으로 닫은 면적). 타원 둘레는 산술·기하 평균으로 따로 셈 */
const CASES: [string, P[], number | null, number | null][] = [
  ['선', ent('LINE', 'AcDbLine', ...at(0, 0), [11, 30], [21, 40], [31, 0]), 50, null],
  ['원 r10', ent('CIRCLE', 'AcDbCircle', ...at(100, 0), [40, 10]), 20 * Math.PI, 100 * Math.PI],
  ['호 r10 30°~120°', arc(0, 100, 10, 30, 120), 5 * Math.PI, 25 * Math.PI - 50],
  ['타원 20 × 10', ellipse(20, 0.5, TAU), 96.88448220547676, 200 * Math.PI],
  ['가는 타원 100 × 5', ellipse(100, 0.05, TAU), 401.9425619145963, 500 * Math.PI],
  ['타원호 0°~90°', ellipse(20, 0.5, Math.PI / 2), 96.88448220547676 / 4, 50 * Math.PI - 100],
  ['둥근 홈(닫힌 호 폴리선)', lwp([[0, 0, 0], [40, 0, 1], [40, 20, 0], [0, 20, 1]], true), 80 + 20 * Math.PI, 800 + 100 * Math.PI],
  ['열린 폴리선', lwp([[0, 0, 0], [30, 0, 0], [30, 40, 0]], false), 70, 600],
  ['닫힌 3D 폴리선', poly3(true, [0, 0, 0], [10, 0, 0], [10, 10, 0]), 20 + Math.sqrt(200), 50],
  ['기운 3D 폴리선', poly3(false, [0, 0, 0], [3, 4, 12], [3, 4, 24]), 25, null],
  ['유리 스플라인(원의 사분 r10)', ent('SPLINE', 'AcDbSpline', [210, 0], [220, 0], [230, 1], [70, 12], [71, 2], [72, 6], [73, 3], [74, 0], [40, 0], [40, 0], [40, 0], [40, 1], [40, 1], [40, 1], [41, 1], [41, Math.SQRT1_2], [41, 1], ...at(10, 0), ...at(10, 10), ...at(0, 10)), 5 * Math.PI, 25 * Math.PI - 50],
  ['해치 축척 1', hatch(1), null, 10000 - 400 * Math.PI],
  ['해치 축척 50', hatch(50), null, 10000 - 400 * Math.PI],
];
const FLIPPED: P[][] = [
  ent('CIRCLE', 'AcDbCircle', ...at(-200, 5), [40, 10], ...NEG),
  arc(-50, 100, 10, 0, 90, ...NEG),
  [...ent('TEXT', 'AcDbText', ...at(-70, 8), [40, 2.5], [1, 'A'], ...NEG), [100, 'AcDbText']],
];
const dxf = (units: number, ents: P[][]): Uint8Array =>
  new TextEncoder().encode([[0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1015'], [9, '$INSUNITS'], [70, units], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], ...ents.flat(), [0, 'ENDSEC'], [0, 'EOF']].map(([c, v]) => `${c}\n${v}`).join('\n') + '\n');
const model = (d: CadDocument): Entity[] => d.blocks.get(MODEL_SPACE)!.entities;
const UNITS: UnitSettings = { lunits: 2, luprec: 4, aunits: 0, auprec: 4, insunits: 4 } as UnitSettings;
const row = (d: CadDocument, e: Entity, ...keys: string[]): string | undefined => {
  const rows = entityProperties(d, e, UNITS).flatMap((g) => g.rows);
  return keys.map((k) => rows.find((r) => r.k === k)?.v).find((v) => v !== undefined);
};
const f4 = (v: number): string => v.toFixed(4);

afterEach(() => document.body.replaceChildren());

describe('(가) 화면에 적힌 길이·면적은 참값이고 자리마다 같다', () => {
  const docs: [string, CadDocument][] = [];
  beforeAll(() => {
    for (const [name, units] of [['mm', 4], ['inch', 1]] as const) {
      const d = readCadFile(dxf(units, CASES.map((c) => c[1])), 'a.dxf');
      docs.push([name, d], [`${name} → DXF`, readCadFile(writeDxf(d).data, 'b.dxf')], [`${name} → DWG`, readCadFile(writeDwg(d, { version: 'AC1032' }).data, 'b.dwg')]);
    }
  });
  it.each(CASES.map((c, i) => [c[0], i] as const))('%s', (_name, i) => {
    const [, , len, area] = CASES[i]!;
    const bad: string[] = [];
    const same = (where: string, got: string | number | null | undefined, want: number) => {
      if ((typeof got === 'string' ? got : typeof got === 'number' ? f4(got) : got) !== f4(want)) bad.push(`${where}: ${String(got)}(${f4(want)}이어야)`);
    };
    for (const [doc, d] of docs) {
      expect(model(d)).toHaveLength(CASES.length);
      const e = model(d)[i]!;
      const field = (p: string) => (objectProperty(e, p) as { num: number } | null)?.num;
      if (len !== null) {
        same(`${doc} 특성·LIST 길이`, row(d, e, '길이', '둘레', '호 길이'), len);
        same(`${doc} 길이 합계`, entityLength(e), len);
        same(`${doc} 길이 필드`, field('length'), len);
      }
      if (area !== null) {
        // 열린 폴리선도 끝점을 이은 면적(748차). 3D 폴리선·열린 스플라인은 특성에 면적 줄이 없다(그대로)
        if (!(e.type === 'POLYLINE' && e.kind === '3d') && e.type !== 'SPLINE') same(`${doc} 특성·LIST 면적`, row(d, e, '면적'), area);
        same(`${doc} AREA`, objectArea(e)?.a, area);
        if (e.type !== 'HATCH') same(`${doc} 면적 필드`, field('area'), area);
      }
    }
    expect(bad).toEqual([]);
  });
  it('닫힌 3D 폴리선은 「닫힘」을 보이고, 끊긴 해치 경계(모서리가 이어지지 않음)는 화면이 채우는 꺾은선 넓이', () => {
    const [, d] = docs[0]!;
    expect(row(d, model(d)[8]!, '닫힘')).toBe('예');
    expect(row(d, model(d)[9]!, '닫힘')).toBe('아니요');
    const h = cloneEntity(model(d)[11]!) as HatchEntity;
    const line = (x0: number, y0: number, x1: number, y1: number) => ({ type: 'line' as const, start: { x: x0, y: y0 }, end: { x: x1, y: y1 } });
    // 100 × 100에서 오른쪽 변이 빠진 모서리 셋 — 채우기는 끝을 이어 사각형
    h.paths = [{ flags: 1, polyline: undefined, edgeData: packEdges([line(0, 0, 100, 0), line(100, 100, 0, 100), line(0, 100, 0, 0)]) } as never];
    expect(objectArea(h)?.a).toBeCloseTo(10000, 6);
  });
});

describe('(가) 인치 도면의 피트-인치 글', () => {
  it('반올림한 인치가 12면 1피트로 올린다 — 공학(3)·건축(4)이 같은 규칙, 음수는 크기로', () => {
    const got = [3, 4].map((lunits) => [11.99999, 23.99996, -11.99999, 11.9999, 12, 5.5].map((v) => formatLength(v, { lunits, luprec: 4 })));
    expect(got).toEqual([
      ["1'-0.0000\"", "2'-0.0000\"", "-1'-0.0000\"", "0'-11.9999\"", "1'-0.0000\"", "0'-5.5000\""],
      ["1'-0\"", "2'-0\"", "-1'-0\"", "1'-0\"", "1'-0\"", "0'-5 1/2\""],
    ]);
    expect(formatLength(11.6, { lunits: 3, luprec: 0 })).toBe("1'-0\"");
  });
});

describe('(나) 돌출 방향이 −Z인 객체의 자리 값은 화면 자리', () => {
  const flipped = () => {
    const d = readCadFile(dxf(4, FLIPPED), 'n.dxf');
    return { d, es: model(d) };
  };
  const field = (e: Entity, label: string): Field => geometryFields(e.type).find((f) => f.label === label)!;
  it('특성 칸·목록·빠른 선택이 같은 X — 저장 값 −200·−50·−70이 200·50·70으로', () => {
    const { d, es } = flipped();
    const got = es.map((e) => {
      const n = e.type === 'TEXT' ? '위치' : '중심';
      return [field(e, `${n} X`).get(e), field(e, `${n} Y`).get(e), row(d, e, n), propValue(e, 'x')];
    });
    expect(got).toEqual([
      [200, 5, '200.0000, 5.0000', 200],
      [50, 100, '50.0000, 100.0000', 50],
      [70, 8, '70.0000, 8.0000', 70],
    ]);
  });
  it('블록 참조의 위치 X도 화면 자리로 보이고 받는다', () => {
    const { d } = flipped();
    const e = cloneEntity({ ...model(d)[2]!, type: 'INSERT', name: 'B', insert: { x: -40, y: 7, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, attribs: [], columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0 } as unknown as Entity) as Extract<Entity, { type: 'INSERT' }>;
    expect([field(e, '위치 X').get(e), field(e, '위치 Y').get(e), propValue(e, 'x')]).toEqual([40, 7, 40]);
    field(e, '위치 X').set(e, 30);
    expect([e.insert.x, e.insert.y]).toEqual([-30, 7]);
  });
  it('화면에서 읽은 X를 넣으면 그 자리로 간다(저장 값은 −X, Y·Z는 그대로)', () => {
    for (const e0 of flipped().es) {
      const e = cloneEntity(e0);
      const n = e.type === 'TEXT' ? '위치' : '중심';
      field(e, `${n} X`).set(e, 30);
      const p = (e.type === 'TEXT' ? e.insert : (e as { center: { x: number; y: number; z: number } }).center);
      expect([p.x, p.y, p.z + 0]).toEqual([-30, n === '위치' ? 8 : e.type === 'CIRCLE' ? 5 : 100, 0]);
      expect(field(e, `${n} X`).get(e)).toBe(30);
    }
  });
  it('각도 재기: −Z 원은 화면 자리의 중심으로 — (210,5)에서 (200,15)까지 90°', async () => {
    const h = makeHarness();
    (h.app as unknown as { entity(hd: string): Entity | undefined }).entity = (hd) => h.doc.entityIndex.get(hd);
    registerCommands(h.app as App);
    const c = h.add({ ...flipped().es[0]!, handle: '' } as Entity);
    await h.run('MEASUREANGLE', [{ pick: c.handle, at: [210, 5] }, '200,15']);
    expect(h.printed.at(-1)).toMatch(/^각도 = 90(\.0+)?°?$/);
  });
});

describe('(다) 대화 상자의 칸에서 누른 Esc', () => {
  const esc = (el: Element) => {
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  const open = async () => {
    const p = form('시험', [
      { key: 'n', label: '값', type: 'number', value: 5 },
      { key: 's', label: '고르기', type: 'select', value: 'a', options: [{ value: 'a', label: '가' }, { value: 'b', label: '나' }] },
      { key: 'c', label: '켬', type: 'check', value: false },
      { key: 't', label: '글', type: 'textarea', value: '' },
    ]);
    const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(`.dialog ${s}`)!;
    // 상자가 첫 칸에 초점을 옮긴 뒤
    await vi.waitFor(() => expect(document.activeElement).toBe(q('input')));
    return { w: { p }, q };
  };
  const answer = (p: Promise<unknown>) => Promise.race([p, new Promise((r) => setTimeout(() => r('열려 있음'), 0))]);
  it('친 글이 없으면 어느 칸에서든 한 번에 닫고(취소), 밖으로 새지 않는다', async () => {
    let leaked = 0;
    const leak = () => leaked++;
    window.addEventListener('keydown', leak);
    for (const s of ['input:not([type=checkbox])', 'select', 'input[type=checkbox]', 'textarea']) {
      const { w: { p }, q } = await open();
      q(s).focus();
      expect(esc(q(s)), s).toBe(true);
      expect(await answer(p), s).toBeNull();
    }
    window.removeEventListener('keydown', leak);
    expect(leaked).toBe(0);
  });
  it('칸에 든 뒤 글을 쳤으면 첫 Esc는 글을 둔 채 칸에서 나오고, 다음 Esc가 닫는다', async () => {
    for (const s of ['input:not([type=checkbox])', 'textarea']) {
      const { w: { p }, q } = await open();
      const el = q<HTMLInputElement>(s);
      el.focus();
      el.value = '12.5';
      esc(el);
      expect([await answer(p), el.value, document.activeElement?.className], s).toEqual(['열려 있음', '12.5', 'dialog']);
      esc(document.activeElement!);
      expect(await answer(p), s).toBeNull();
    }
  });
  it('다른 키는 도면 단축키로 새지 않는다(전과 같음)', async () => {
    let leaked = 0;
    const leak = () => leaked++;
    window.addEventListener('keydown', leak);
    const { w: { p }, q } = await open();
    q('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    window.removeEventListener('keydown', leak);
    expect(leaked).toBe(0);
    esc(q('input'));
    expect(await answer(p)).toBeNull();
  });
  it('재발 막기: 키를 통째로 막는 칸은 대화 상자가 아닌 팔레트의 셀 글 하나뿐', () => {
    const src = join(process.cwd(), 'src/app');
    const hits = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts'))
      .filter((f) => readFileSync(join(src, f), 'utf8').includes("addEventListener('keydown', (ev) => ev.stopPropagation())"));
    expect(hits).toEqual(['textedit/palette.ts']);
  });
});

describe('(라) 세로 휴대폰의 편집 화면', () => {
  it.each([
    [390, 648, '전체'],
    [800, 600, '저장된 보기'],
    [480, 300, '저장된 보기'],
  ])('%i × %i — %s', (width, height, want) => {
    const h = makeApp((d) => (d.vports = [{ ...d.vports[0]!, name: '*ACTIVE', center: { x: 140, y: 30 }, height: 160, aspect: 1.34 }]));
    h.st.scenes.set(MODEL_SPACE, { bounds: { minX: -16, minY: -31, maxX: 282, maxY: 100 } } as never);
    Object.assign(h.view, { width, height });
    const calls: string[] = [];
    Object.assign(h.view, { zoomExtents: () => calls.push('전체'), zoomRect: () => calls.push('저장된 보기') });
    (h.app as unknown as { initialView(st: unknown): void }).initialView(h.st);
    expect(calls).toEqual([want]);
  });
  it('손가락 기기의 옵션 낱말은 24px 이상', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
    const block = /@media \(pointer: coarse\) \{\n  #app:not\(\.view-mode\) \.mode-btn\.edit-only[\s\S]*?\n\}/.exec(css)![0];
    expect(block).toMatch(/\.cmd-prompt \.kw \{\s*display: inline-block;\s*min-width: 24px;\s*padding: 4px 0;/);
  });
});
