// @vitest-environment jsdom
/**
 * 754차: 친 방향 각과 ANGBASE·ANGDIR, 돌린 UCS의 지시선·공차(표는 docs/CHANGELOG.md 754차 절).
 * 근거(AutoCAD 도움말, 우리말 요약): Direction Control — 0도의 방향은 각도 입력·표시 형식·극좌표 입력에 듣는다, ANGBASE — 지금 UCS에 대한 0도의 방향,
 * ANGDIR — 양의 각도의 방향, UCS — 문자와 치수의 정렬·각도. 값은 모두 손으로 셌다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerAnnotateCommands } from '../../src/app/annotate';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
import { toleranceEntities } from '../../src/app/annot2-misc';
import { registerBlockCommands } from '../../src/app/blocks';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerDrawCommands } from '../../src/app/draw';
import { registerLeaderCommand } from '../../src/app/leaderold';
import { registerPropCommands } from '../../src/app/propcmds';
import { getSysVar, setSysVar } from '../../src/app/lisp-host';
import { registerSysvarCommands, setSysvarText, sysvarInfo, sysvarText } from '../../src/app/sysvars';
import { activeEditor } from '../../src/app/textedit/editor';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import { lwVertices } from '../../src/core/lwpoly';
import { leaderVertices } from '../../src/core/flat3';
import type { CadDocument, DimensionEntity, Entity, InsertEntity, LeaderEntity, LwPolylineEntity, MLeaderEntity, MTextEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { Real } from '../../src/edit/lisp/types';
import { addLeaderLine } from '../../src/edit/annot/mleader';
import { affRotate } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';
import { text } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

const D = Math.PI / 180;
const n = (v: number) => +v.toFixed(6) + 0;
/** 0 이상 360 미만의 도 */
const turn = (a: number) => n(((n(a / D) % 360) + 360) % 360);
const xy = (p: { x: number; y: number }) => [n(p.x), n(p.y)];

/** base·dir = ANGBASE(도)·ANGDIR, ucs = 원점 (0, 0)에서 돌린 각(도) */
function setup({ base = 0, dir = 0, ucs = 0 }: { base?: number; dir?: number; ucs?: number } = {}) {
  const h = makeApp((doc) => {
    if (base) doc.header.set('$ANGBASE', base * D);
    if (dir) doc.header.set('$ANGDIR', dir);
    if (!ucs) return;
    doc.header.set('$UCSORG', { x: 0, y: 0, z: 0 });
    doc.header.set('$UCSXDIR', { x: Math.cos(ucs * D), y: Math.sin(ucs * D), z: 0 });
    doc.header.set('$UCSYDIR', { x: -Math.sin(ucs * D), y: Math.cos(ucs * D), z: 0 });
  });
  for (const f of [registerDrawCommands, registerBlockCommands, registerDashInsertCommands, registerUtil2BlockCommands, registerPropCommands, registerAnnotateCommands, registerLeaderCommand, registerAnnot2Leader, registerDimCommands]) f(h.app);
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  const s = h.st.session;
  h.doc.blocks.set('B1', { name: 'B1', handle: s.newHandle(), recordHandle: s.newHandle(), basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [{ ...entityDefaults(), type: 'LINE', handle: s.newHandle(), start: { x: 0, y: 0, z: 0 }, end: { x: 1, y: 0, z: 0 } }] });
  return h;
}
type H = ReturnType<typeof setup>;
async function run(h: H, name: string, inputs: string[], arg?: string): Promise<void> {
  void h.app.run(name, arg);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}
async function type(t: string): Promise<void> {
  const box = document.querySelector('.te-box') as HTMLElement;
  const span = box.querySelector('.te-r');
  if (span) span.firstChild!.nodeValue = t;
  else box.firstElementChild!.replaceChildren(document.createTextNode(t));
  box.dispatchEvent(new InputEvent('input', { bubbles: true }));
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
  await settle();
}
const all = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities;
const last = (h: H) => all(h.doc).at(-1)!;
/** 놓인 객체의 방향(WCS, 도) */
const heading = (e: Entity): number => {
  if (e.type === 'XLINE') return turn(Math.atan2(e.direction.y, e.direction.x));
  if (e.type === 'LWPOLYLINE') {
    const [a, b] = lwVertices(e as LwPolylineEntity);
    return turn(Math.atan2(b!.y - a!.y, b!.x - a!.x));
  }
  return turn((e as TextEntity | InsertEntity).rotation);
};

describe('친 방향 각은 ANGBASE·ANGDIR을 따른다', () => {
  const CASES: [string, string[]][] = [
    ['TEXT', ['1,2', '3', 'A', '가', '']],
    ['-INSERT', ['B1', '3,4', '1', '1', 'A']],
    ['-INSERT', ['B1', 'R', 'A', '3,4', '1', '1']],
    ['MINSERT', ['B1', '3,4', '1', '1', 'A', '1', '1']],
    ['MINSERT', ['B1', 'R', 'A', '3,4', '1', '1', '1', '1']],
    ['XLINE', ['A', 'A', '3,4', '']],
  ];
  // [도면, 친 30의 WCS 방향, 그냥 Enter의 WCS 방향]
  const DRAWINGS: [string, Parameters<typeof setup>[0], number, number][] = [
    ['두 변수 0', {}, 30, 0],
    ['ANGBASE 90', { base: 90 }, 120, 90],
    ['ANGDIR 1', { dir: 1 }, 330, 0],
    ['둘 다(나침반)', { base: 90, dir: 1 }, 60, 90],
    ['둘 다 + UCS 20도', { base: 90, dir: 1, ucs: 20 }, 80, 110],
  ];
  describe.each(DRAWINGS)('%s', (_, d, typed, enter) => {
    it.each(CASES)('%s %j', async (name, inputs) => {
      for (const [ans, want] of [['30', typed], ['', enter]] as const) {
        const h = setup(d);
        await run(h, name, inputs.map((x, i) => (x === 'A' && !(name === 'XLINE' && i === 0) ? ans : x)));
        expect(all(h.doc).length, h.out().join('\n')).toBe(1);
        expect(heading(last(h)), `친 값 「${ans}」`).toBe(want);
      }
    });
    it('INSERT(이름을 준 꼴)와 그라드·방위', async () => {
      const h = setup(d);
      await run(h, 'INSERT', ['3,4'], 'B1');
      expect(heading(last(h))).toBe(enter);
      await run(h, 'TEXT', ['1,2', '3', '100g', '가', '']);
      expect(heading(last(h))).toBe((enter + (d?.dir ? -90 : 90) + 360) % 360);
      // 방위는 절대 방향이라 두 변수와 상관없다
      await run(h, 'TEXT', ['1,2', '3', "N45d0'0\"E", '가', '']);
      expect(heading(last(h))).toBe(45 + (d?.ucs ?? 0));
    });
  });

  it('ANGBASE 변수: 명령행은 도, 도면과 AutoLISP는 라디안', async () => {
    const h = setup();
    // 머리말이 바뀌면 도면 단위를 다시 읽는 길(app/edits.ts)
    h.app.edits.attach(h.st);
    registerSysvarCommands(h.app);
    void h.app.run('ANGBASE');
    await settle();
    expect(h.cmd.prompt).toContain('<0>');
    h.app.submitInput('90');
    await settle();
    expect(h.doc.header.get('$ANGBASE')).toBeCloseTo(Math.PI / 2, 12);
    expect(sysvarText(sysvarInfo(h.app, 'ANGBASE')!.value, 'angle')).toBe('90');
    await run(h, 'TEXT', ['1,2', '3', '30', '가', '']);
    expect(heading(last(h))).toBe(120);
    expect(setSysVar(h.app, 'ANGBASE', new Real(Math.PI / 4))).toBeNull();
    expect((getSysVar(h.app, 'ANGBASE') as Real).v).toBeCloseTo(Math.PI / 4, 12);
    expect(setSysvarText(h.app, 'ANGBASE', '가')).toBe('실수가 필요합니다.');
  });

  it('RECTANG 회전과 다음 물음의 기본값', async () => {
    const h = setup({ base: 90, dir: 1 });
    // 나침반 60 = 동쪽에서 반시계 30도
    await run(h, 'RECTANG', ['0,0', 'R', '60', 'D', '40', '30', '10,40']);
    expect(heading(last(h))).toBe(30);
    void h.app.run('RECTANG');
    await settle();
    for (const t of ['0,0', 'R']) {
      h.app.submitInput(t);
      await settle();
    }
    expect(h.cmd.prompt).toContain('<60>');
  });

  it('CHANGE: 보이는 각과 친 각이 같은 기준이다', async () => {
    const h = setup({ base: 90, dir: 1 });
    const e = { ...text(0, 0, '가', 3), rotation: 30 * D };
    e.handle = h.st.session.newHandle();
    h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    h.st.selection.add(e.handle);
    await run(h, 'CHANGE', ['5,5', '']);
    expect(h.cmd.prompt).toContain('<60>');
    h.app.submitInput('90');
    await settle();
    h.app.submitInput('');
    await settle();
    expect(turn((h.doc.entityIndex.get(e.handle) as TextEntity).rotation)).toBe(0);
  });

  it('DIMLINEAR 회전(R): 친 각은 두 변수를 따르고, 두 점으로도 준다', async () => {
    for (const ans of [['60'], ['0,0', '10,10']]) {
      const h = setup({ base: 90, dir: 1 });
      await run(h, 'DIMLINEAR', ['0,0', '100,0', 'R', ...ans, '0,50']);
      // 100을 30도(45도) 쪽으로 잰 길이
      expect(n((last(h) as DimensionEntity).measurement!)).toBe(n(100 * Math.cos((ans.length > 1 ? 45 : 30) * D)));
    }
  });
});

describe.each([['표준 좌표계', 0], ['UCS 90도', 90], ['UCS 30도', 30]])('%s: 새로 그린 지시선·공차의 글과 연결선은 UCS의 X축', (_, ucs) => {
  const c = Math.cos(ucs * D);
  const s = Math.sin(ucs * D);
  /** UCS에서 잰 점 */
  const U = (p: { x: number; y: number }) => [n(p.x * c + p.y * s), n(-p.x * s + p.y * c)];
  it('MLEADER: 연결선과 글', async () => {
    const h = setup({ ucs });
    await run(h, 'MLEADER', ['0,0', '30,20']);
    await type('가');
    const e = last(h) as MLeaderEntity;
    const ld = e.context.leaders[0]!;
    expect([U(ld.lines[0]!.vertices[0]!), U(ld.lastLeaderPoint!), U(ld.doglegVector!)]).toEqual([[0, 0], [30, 20], [1, 0]]);
    expect(turn(e.context.text!.rotation)).toBe(ucs);
    expect(U(e.context.text!.direction)).toEqual([1, 0]);
    // 연결선 끝 + 간격, 첫 줄 가운데가 연결선 높이
    const at = U(e.context.text!.location);
    expect(at).toEqual([n(30 + ld.doglegLength + e.context.landingGap), n(20 + e.context.textHeight / 2)]);
    // 왼쪽 화살촉은 연결선도 왼쪽
    await run(h, 'MLEADER', ['0,0', '-30,20']);
    await type('나');
    expect(U((last(h) as MLeaderEntity).context.leaders[0]!.doglegVector!)).toEqual([-1, 0]);
  });
  it('MLEADEREDIT: 반대쪽 화살촉은 지시선의 축에서 본 건너편에 새 연결선', () => {
    const h = setup();
    void h;
    const e0 = { ...entityDefaults(), type: 'MULTILEADER', handle: 'A1', doglegLength: 8, dogleg: true, arrowSize: 4, contentType: 2, context: { scale: 1, contentBase: { x: 38, y: 20, z: 0 }, basePoint: { x: 38, y: 20, z: 0 }, baseDirection: { x: 1, y: 0, z: 0 }, baseVertical: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 0, z: 1 }, textHeight: 4, arrowSize: 4, landingGap: 2, leaders: [{ lastLeaderPoint: { x: 30, y: 20, z: 0 }, doglegVector: { x: 1, y: 0, z: 0 }, doglegLength: 8, hasLastPoint: true, hasDogleg: true, index: 0, attachmentDirection: 0, lines: [{ vertices: [{ x: 0, y: 0, z: 0 }], index: 0 }] }] } } as unknown as MLeaderEntity;
    const e = transformEntity(e0, affRotate(ucs * D), h.doc).replace![0] as MLeaderEntity;
    const W = (x: number, y: number) => ({ x: x * c - y * s, y: x * s + y * c });
    // 내용 폭 12: 왼쪽 끝 40 · 오른쪽 끝 52. 오른쪽 화살촉의 연결 점은 52 + 간격 2 + 연결선 8 = 62
    const r = addLeaderLine(e, W(90, 0), 12).context.leaders;
    expect(r.map((l) => [U(l.lastLeaderPoint!), U(l.doglegVector!), l.lines.length])).toEqual([[[30, 20], [1, 0], 1], [[62, 20], [-1, 0], 1]]);
    expect(addLeaderLine(e, W(0, 50), 12).context.leaders.map((l) => l.lines.length)).toEqual([2]);
  });
  it.each(['LEADER', 'QLEADER'])('%s: 글과 갈고리선', async (name) => {
    const h = setup({ ucs });
    await run(h, name, name === 'LEADER' ? ['0,0', '10,40', '', '가', ''] : ['0,0', '10,40', '', '0', '가', '']);
    const ents = all(h.doc);
    expect(ents.length, h.out().join('\n')).toBe(2);
    const l = ents.find((e): e is LeaderEntity => e.type === 'LEADER')!;
    const m = ents.find((e): e is MTextEntity => e.type === 'MTEXT')!;
    expect(turn(m.rotation)).toBe(ucs);
    const v = leaderVertices(l).map(U);
    // 가파른 끝이라 마지막 점 앞에 가로 갈고리선
    expect([v.length, v[0], v[2]]).toEqual([3, [0, 0], [10, 40]]);
    expect([v[1]![1], v[1]![0]! < 10]).toEqual([40, true]);
    expect(U(m.insert)[1]).toBe(n(40 + m.height / 2));
    expect(U(m.insert)[0]! > 10).toBe(true);
    expect(U(l.horizontalDirection!)).toEqual([1, 0]);
  });
  it('LEADER 블록(B): 각도 물음의 Enter는 UCS의 X축', async () => {
    const h = setup({ ucs });
    await run(h, 'LEADER', ['0,0', '10,5', '', '', 'B', 'B1', '10,5', '', '', '']);
    const ins = all(h.doc).find((e): e is InsertEntity => e.type === 'INSERT')!;
    expect([turn(ins.rotation), U(ins.insert)]).toEqual([ucs, [10, 5]]);
  });
  it('공차 틀 미리보기: 칸 선과 글이 그 각으로 눕는다', () => {
    const h = setup({ ucs });
    const flat = toleranceEntities(h.app, h.doc, '{\\Fgdt;j}%%v0.1%%vA', { x: 0, y: 0 }, 'Standard');
    const got = toleranceEntities(h.app, h.doc, '{\\Fgdt;j}%%v0.1%%vA', { x: 0, y: 0 }, 'Standard', ucs * D);
    const pts = (l: Entity[], f: (p: { x: number; y: number }) => number[]) => l.map((e) => (e.type === 'LWPOLYLINE' ? lwVertices(e as LwPolylineEntity).map(f) : f((e as MTextEntity).insert)));
    expect(got.length).toBeGreaterThan(2);
    expect(pts(got, U)).toEqual(pts(flat, xy));
    expect(got.filter((e) => e.type === 'MTEXT').every((e) => turn((e as MTextEntity).rotation) === ucs)).toBe(true);
  });
});
