/**
 * 632차: VPLAYER 도면층 이름 물음(vpcmds.ts — 동결·동결 해제·재설정, 새 동결, 뷰포트 기본 가시성)이 친 좌표 꼴 글을 점으로 먼저 읽던 것.
 * 세 물음은 이름 목록을 쉼표로 나눠 받는데(AutoCAD VPLAYER도 쉼표로 여럿 — 도면층 이름에는 쉼표를 못 쓴다), 친 「01,02」·「1.50,2.50」·
 * 「100,200,300」은 점이 되어:
 * - 동결(F)·동결 해제(T)·재설정(R)은 친 목록을 버리고 「객체 선택:」으로 넘어갔고(고른 객체의 도면층이 대상이 됨),
 * - 새 동결(N)·뷰포트 기본 가시성(V)은 말없이 옵션을 다시 물어 친 목록을 버렸다.
 * 클릭(점)은 전처럼 객체 고르기·다시 묻기 — 친 글만 rawText로 글 그대로 받는다.
 * - 가드: 「A,B」(점 아님)·「0」(수 하나 — 기준점 없어 점 아님)·새 동결 「A,B」는 전과 같다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

const NAMES = ['0', '01', '02', '1', '2', '1.50', '2.50', '1.5', '2.5', '100', '200', '300', 'A', 'B'];

/** 도면층을 이름마다 하나씩(0 도면층을 본뜸) */
function fill(doc: CadDocument, names: string[]): void {
  const base = doc.layers.get(tableKey('0'))!;
  names.forEach((name, i) => {
    if (!doc.layers.has(tableKey(name))) doc.layers.set(tableKey(name), { ...structuredClone(base), name, handle: `F632${i}` });
  });
}

type Vp = RealApp & { vps: string[] };

/** 배치 Layout1(종이 공간)에 전체 용지 뷰포트(id 1)와 뷰포트 둘(id 2·3) — viewonly 시험 틀 */
function setup(layers: string[] = NAMES, frozen: string[] = []): Vp {
  const h = makeApp((doc) => fill(doc, layers));
  registerViewportCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const lay = h.doc.layouts.find((l) => l.name === 'Layout1')!;
  const blk = h.doc.blocks.get(PAPER_SPACE)!;
  const put = <T extends Entity>(e: T): T => {
    e.owner = lay.blockRecord;
    blk.entities.push(e);
    h.doc.entityIndex.set(e.handle, e);
    return e;
  };
  const vp = (id: number, cx: number, cy: number, w: number, ht: number): ViewportEntity => ({
    ...entityDefaults(),
    type: 'VIEWPORT',
    handle: h.st.session.newHandle(),
    paperSpace: true,
    center: { x: cx, y: cy, z: 0 },
    width: w,
    height: ht,
    status: id === 1 ? 1 : 2,
    id,
    viewCenter: { x: 0, y: 0 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 10, y: 10 },
    gridSpacing: { x: 10, y: 10 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: ht,
    snapAngle: 0,
    twistAngle: 0,
    circleSides: 1000,
    flags: 32864,
    frozenLayers: [...frozen],
    renderMode: 0,
    ucsPerViewport: true,
  });
  put(vp(1, 210, 148.5, 420, 297));
  const vps = [put(vp(2, 130, 100, 100, 60)).handle, put(vp(3, 290, 100, 100, 60)).handle];
  h.st.space = PAPER_SPACE;
  return { ...h, vps };
}

async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

/** 뷰포트마다 동결 도면층(이름 차례대로 정렬) */
const frozenOf = (h: Vp) => h.vps.map((v) => [...(h.doc.entityIndex.get(v) as ViewportEntity).frozenLayers].sort());
const has = (h: RealApp, names: string[]) => names.filter((n) => h.doc.layers.has(tableKey(n)));
const vpDefaultFrozen = (h: RealApp, names: string[]) => names.filter((n) => (h.doc.layers.get(tableKey(n))!.flags & 2) !== 0);
const askedSelect = (h: RealApp) => h.out().some((t) => t.includes('객체 선택:'));

describe('VPLAYER 동결·동결 해제·재설정 이름 목록(vpcmds.ts 285)', () => {
  it('동결 「01,02」 — 두 뷰포트에서 01·02를 동결한다(점이면 친 목록을 버리고 「객체 선택:」으로 넘어갔다)', async () => {
    const h = setup();
    await feed(h, 'VPLAYER', ['F', '01,02', 'A', '']);
    expect(frozenOf(h)).toEqual([
      ['01', '02'],
      ['01', '02'],
    ]);
    expect(askedSelect(h)).toBe(false);
  });

  it('동결 「1.50,2.50」 — 1.50·2.50을 동결한다(점이면 버렸다)', async () => {
    const h = setup();
    await feed(h, 'VPLAYER', ['F', '1.50,2.50', 'A', '']);
    expect(frozenOf(h)).toEqual([
      ['1.50', '2.50'],
      ['1.50', '2.50'],
    ]);
  });

  it('동결 「100,200,300」 — 셋 다 동결한다(점이면 버렸다) · 마지막 점은 그대로', async () => {
    const h = setup();
    const before = h.app.lastPoint;
    await feed(h, 'VPLAYER', ['F', '100,200,300', 'A', '']);
    expect(frozenOf(h)).toEqual([
      ['100', '200', '300'],
      ['100', '200', '300'],
    ]);
    expect(h.app.lastPoint).toEqual(before);
  });

  it('동결 해제 「01,02」 — 01·02만 푼다(점이면 버렸다)', async () => {
    const h = setup(NAMES, ['01', '02', '1', '2']);
    await feed(h, 'VPLAYER', ['T', '01,02', 'A', '']);
    expect(frozenOf(h)).toEqual([
      ['1', '2'],
      ['1', '2'],
    ]);
  });

  it('재설정 「01,02」 — 기본 가시성(동결 해제)대로 01·02만 푼다(점이면 버렸다)', async () => {
    const h = setup(NAMES, ['01', '02', '1', '2']);
    await feed(h, 'VPLAYER', ['R', '01,02', 'A', '']);
    expect(frozenOf(h)).toEqual([
      ['1', '2'],
      ['1', '2'],
    ]);
  });
});

describe('VPLAYER 새 동결·뷰포트 기본 가시성 이름 목록(vpcmds.ts 252·267)', () => {
  it('새 동결 「01,02」 — 01·02를 만들고 모든 뷰포트에서 동결한다(점이면 말없이 옵션을 다시 물어 목록을 버렸다)', async () => {
    const h = setup(['0', '1', '2']);
    await feed(h, 'VPLAYER', ['N', '01,02', '']);
    expect(has(h, ['01', '02'])).toEqual(['01', '02']);
    expect(frozenOf(h)).toEqual([
      ['01', '02'],
      ['01', '02'],
    ]);
  });

  it('기본 가시성 「01,02」 동결 — 01·02만 새 뷰포트에서 동결로 둔다(점이면 버렸다)', async () => {
    const h = setup();
    await feed(h, 'VPLAYER', ['V', '01,02', 'F', '']);
    expect(vpDefaultFrozen(h, ['01', '02', '1', '2'])).toEqual(['01', '02']);
  });
});

describe('가드 — 전과 같음', () => {
  it('동결 「A,B」(점 아님)', async () => {
    const h = setup();
    await feed(h, 'VPLAYER', ['F', 'A,B', 'A', '']);
    expect(frozenOf(h)).toEqual([
      ['A', 'B'],
      ['A', 'B'],
    ]);
  });

  it('동결 「0」(수 하나 — 기준점이 없어 점이 아님)', async () => {
    const h = setup();
    await feed(h, 'VPLAYER', ['F', '0', 'A', '']);
    expect(frozenOf(h)).toEqual([['0'], ['0']]);
  });

  it('새 동결 「A,B」', async () => {
    const h = setup(['0']);
    await feed(h, 'VPLAYER', ['N', 'A,B', '']);
    expect(has(h, ['A', 'B'])).toEqual(['A', 'B']);
    expect(frozenOf(h)).toEqual([
      ['A', 'B'],
      ['A', 'B'],
    ]);
  });
});
