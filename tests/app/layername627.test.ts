/**
 * 627차: -LAYER·-LAYERSTATE 로컬 낱말 도우미(layercmd.ts askWord·layerstate-cmd.ts askWord·askName)가 이름 물음에 친 좌표 꼴 글을
 * 점으로 먼저 읽던 것(626차 askNameWord와 같은 뿌리 — 이 두 파일은 공용 도우미 대신 제 도우미를 쓴다).
 * - -LAYER 「새 도면층(들)에 대한 이름 리스트 입력:」에 친 「01,02」는 점 → 「1,2」 글이 되어 01·02 대신 1·2를 만들었고, 「100,200,300」은
 *   「100,200」이 되어 300을 뺐고, 「1.50,2.50」은 1.5·2.5를, 쓸 수 없는 이름 「10<45」는 극좌표 점 글 이름의 도면층을 만들었다.
 *   끄기(OFF) 이름 목록 「01,02」는 고르지 않은 1·2를 껐다(AutoCAD -LAYER 이름 목록은 쉼표로 여럿을 받는다).
 * - -LAYERSTATE 편집의 이름 목록(끄기·추가)은 점이면 말없이 다시 물어 친 목록을 버렸고, 상태 이름(저장)은 점이면 Enter가 되어
 *   쓸 수 없는 이름 알림 없이 넘어갔다.
 * - 가드: 「A,B」·「1,2」·수 글 「1.50」(preferNumber — 점 읽기 앞에서 글)·색 「255,0,0」(쉼표 글은 색이 아님 — 첫 색 물음 R,G,B는
 *   622차 결정 거리 그대로)·보통 상태 이름은 전과 같다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { registerLayerStateCommands } from '../../src/app/layerstate';
import { findLayerState, listLayerStates } from '../../src/edit/layerstate/store';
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

/** 도면층을 이름마다 하나씩(0 도면층을 본뜸) */
function fill(doc: CadDocument, names: string[], tag: string): void {
  const base = doc.layers.get(tableKey('0'))!;
  names.forEach((name, i) => doc.layers.set(tableKey(name), { ...structuredClone(base), name, handle: `F627${tag}${i}` }));
}

function setup(names: string[] = []): RealApp {
  const h = makeApp((doc) => fill(doc, names, 'A'));
  registerDashLayerCommand(h.app);
  registerLayerStateCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

const has = (h: RealApp, names: string[]) => names.filter((n) => h.doc.layers.has(tableKey(n)));
const offOf = (h: RealApp, names: string[]) => names.filter((n) => h.doc.layers.get(tableKey(n))!.off);
const badName = (h: RealApp) => h.out().some((t) => t.includes('문자는 쓸 수 없습니다'));

describe('-LAYER 이름 목록(로컬 askWord)', () => {
  it('새로 만들기 「01,02」 — 01·02를 만들고 1·2는 만들지 않는다(점이면 「1,2」가 되어 다른 이름을 만들었다)', async () => {
    const h = setup();
    await feed(h, '-LAYER', ['N', '01,02', '']);
    expect(has(h, ['01', '02', '1', '2'])).toEqual(['01', '02']);
  });

  it('새로 만들기 「100,200,300」 — 셋 다 만든다(점이면 「100,200」이 되어 300을 뺐다) · 마지막 점은 그대로', async () => {
    const h = setup();
    const before = h.app.lastPoint;
    await feed(h, '-LAYER', ['N', '100,200,300', '']);
    expect(has(h, ['100', '200', '300'])).toEqual(['100', '200', '300']);
    expect(h.app.lastPoint).toEqual(before);
  });

  it('새로 만들기 「1.50,2.50」 — 1.50·2.50을 만든다(점이면 1.5·2.5)', async () => {
    const h = setup();
    await feed(h, '-LAYER', ['N', '1.50,2.50', '']);
    expect(has(h, ['1.50', '2.50', '1.5', '2.5'])).toEqual(['1.50', '2.50']);
  });

  it('새로 만들기 「10<45」 — 쓸 수 없는 이름이라 도면층이 늘지 않는다(점이면 극좌표 점 글 이름으로 만들었다)', async () => {
    const h = setup();
    const n0 = h.doc.layers.size;
    await feed(h, '-LAYER', ['N', '10<45', '']);
    expect(h.doc.layers.size).toBe(n0);
  });

  it('끄기 「01,02」 — 01·02만 끈다(점이면 고르지 않은 1·2를 껐다)', async () => {
    const h = setup(['01', '02', '1', '2']);
    await feed(h, '-LAYER', ['OFF', '01,02', '']);
    expect(offOf(h, ['01', '02', '1', '2'])).toEqual(['01', '02']);
  });
});

describe('-LAYERSTATE 이름 목록·상태 이름(로컬 askWord·askName)', () => {
  it('편집 끄기 「01,02」 — 상태 안 01·02만 끈다(점이면 말없이 다시 물어 목록을 버렸다)', async () => {
    const h = setup(['01', '02', '1', '2']);
    await feed(h, '-LAYERSTATE', ['S', 'E1', '', '']);
    await feed(h, '-LAYERSTATE', ['E', 'E1', 'OFF', '01,02', '', '']);
    const s = findLayerState(h.doc, 'E1')!.state;
    expect(s.layers.filter((l) => l.flags & 1).map((l) => l.name).sort()).toEqual(['01', '02']);
  });

  it('편집 추가 「01,02」 — 01·02를 상태에 더한다(점이면 말없이 버렸다)', async () => {
    const h = setup();
    await feed(h, '-LAYERSTATE', ['S', 'E1', '', '']);
    fill(h.doc, ['01', '02', '1', '2'], 'B');
    await feed(h, '-LAYERSTATE', ['E', 'E1', 'A', '01,02', '', '']);
    const inState = findLayerState(h.doc, 'E1')!.state.layers.map((l) => l.name);
    expect(['01', '02', '1', '2'].filter((n) => inState.includes(n))).toEqual(['01', '02']);
  });

  it('저장 이름 「01,02」 — 쓸 수 없는 이름이라 알린다(점이면 Enter가 되어 말없이 넘어갔다)', async () => {
    const h = setup();
    await feed(h, '-LAYERSTATE', ['S', '01,02', '']);
    expect(badName(h)).toBe(true);
    expect(listLayerStates(h.doc)).toEqual([]);
  });

  it('저장 이름 「10<45」 — 쓸 수 없는 이름이라 알린다(점이면 말없이 넘어갔다)', async () => {
    const h = setup();
    await feed(h, '-LAYERSTATE', ['S', '10<45', '']);
    expect(badName(h)).toBe(true);
    expect(listLayerStates(h.doc)).toEqual([]);
  });
});

describe('가드 — 전과 같음', () => {
  it('-LAYER 새로 만들기 「A,B」(점 아님)·「1,2」(되돌린 글이 친 글과 같음)', async () => {
    const h = setup();
    await feed(h, '-LAYER', ['N', 'A,B', 'N', '1,2', '']);
    expect(has(h, ['A', 'B', '1', '2'])).toEqual(['A', 'B', '1', '2']);
  });

  it('-LAYER 만들기 「1.50」 — 수 글은 점 읽기 앞에서 글 그대로', async () => {
    const h = setup();
    await feed(h, '-LAYER', ['M', '1.50', '']);
    expect(has(h, ['1.50', '1.5'])).toEqual(['1.50']);
  });

  it('-LAYER 색 「255,0,0」 — 첫 색 물음은 쉼표 글을 색으로 받지 않는다(622차 결정 거리 그대로)', async () => {
    const h = setup();
    const before = structuredClone(h.doc.layers.get(tableKey('0'))!.color);
    await feed(h, '-LAYER', ['C', '255,0,0', '', '', '']);
    expect(h.doc.layers.get(tableKey('0'))!.color).toEqual(before);
  });

  it('-LAYERSTATE 보통 이름 「평면도」 저장', async () => {
    const h = setup();
    await feed(h, '-LAYERSTATE', ['S', '평면도', '', '']);
    expect(findLayerState(h.doc, '평면도')).not.toBeNull();
    expect(badName(h)).toBe(false);
  });
});
