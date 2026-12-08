/**
 * 540차: 이름을 받는 물음(-VPORTS 저장·복원할 뷰포트 구성 이름, ATTSYNC 블록 이름 등)이 친 이름을 점으로 먼저 읽던 것
 * (538차 askString과 같은 뿌리 — App은 글도 받는 물음(allowText)에서도 친 글을 먼저 점으로 읽는다).
 * - 이름 물음은 글이 아니면 명령을 끝낸다. 그래서 좌표처럼 생긴 이름을 치면 점이 되어 명령이 말없이 끝나고 마지막 점(LASTPOINT)도 바뀌었다.
 * - AutoCAD의 이 물음은 이름(글) 입력이라 점을 받지 않는다. 538차 rawText 깃발로 친 글 그대로 읽는다(클릭은 전처럼 점 — 이름 물음은 끝냄).
 * - 가드: 보통 이름 「A1」은 그대로.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { registerVportCommands } from '../../src/app/vports';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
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

/** 속성 정의 없는 블록 하나(이름 name)를 넣는다 */
function addBlock(doc: CadDocument, name: string, n: number): void {
  const def: BlockDef = { name, handle: `F${n}0`, recordHandle: `F${n}2`, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: `F${n}2`, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

function setup(fill?: (doc: CadDocument) => void): RealApp {
  const h = makeApp(fill);
  registerVportCommands(h.app);
  registerUtil2BlockCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.lastPoint = { x: 7, y: 8 };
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

/** 출력 줄 가운데 조각 둘을 모두 품은 줄 수(이름은 ft()의 보이지 않는 감싸기 글자가 붙을 수 있어 조각으로 셈) */
const lines = (h: RealApp, a: string, b: string) => h.out().filter((t) => t.includes(a) && t.includes(b)).length;

describe('-VPORTS 저장·복원할 뷰포트 구성 이름', () => {
  it('「100」으로 저장하고 복원한다 — 마지막 점은 그대로', async () => {
    const h = setup();
    await feed(h, '-VPORTS', ['S', '100']);
    expect(lines(h, '100', '저장했습니다')).toBe(1);
    expect(h.doc.vports.some((v) => v.name === '100')).toBe(true);
    await feed(h, '-VPORTS', ['R', '100']);
    expect(lines(h, '100', '찾을 수 없습니다')).toBe(0);
    expect(h.app.lastPoint).toEqual({ x: 7, y: 8 });
  });

  it('「1,250.00」은 이름 글로 읽어 「이름이 올바르지 않습니다」(쉼표는 이름에 못 씀) — 말없이 끝나지 않음', async () => {
    const h = setup();
    await feed(h, '-VPORTS', ['S', '1,250.00']);
    expect(h.out().filter((t) => t.includes('이름이 올바르지 않습니다'))).toHaveLength(1);
    expect(h.app.lastPoint).toEqual({ x: 7, y: 8 });
  });

  it('보통 이름 「A1」은 그대로 저장(가드)', async () => {
    const h = setup();
    await feed(h, '-VPORTS', ['S', 'A1']);
    expect(lines(h, 'A1', '저장했습니다')).toBe(1);
  });
});

describe('ATTSYNC 「블록 이름 입력」', () => {
  it('「100」은 블록 100을 찾는다(속성 정의 없음 알림) — 마지막 점은 그대로', async () => {
    const h = setup((doc) => addBlock(doc, '100', 3));
    await feed(h, 'ATTSYNC', ['N', '100']);
    expect(lines(h, '100', '속성 정의가 없습니다')).toBe(1);
    expect(h.app.lastPoint).toEqual({ x: 7, y: 8 });
  });

  it('「@1,2」는 그 이름의 블록을 찾고 없다고 알린다 — 말없이 끝나지 않음', async () => {
    const h = setup();
    await feed(h, 'ATTSYNC', ['N', '@1,2']);
    expect(lines(h, '@1,2', '찾을 수 없습니다')).toBe(1);
    expect(h.app.lastPoint).toEqual({ x: 7, y: 8 });
  });

  it('보통 이름 「A1」은 그대로 찾는다(가드)', async () => {
    const h = setup((doc) => addBlock(doc, 'A1', 4));
    await feed(h, 'ATTSYNC', ['N', 'A1']);
    expect(lines(h, 'A1', '속성 정의가 없습니다')).toBe(1);
  });
});
