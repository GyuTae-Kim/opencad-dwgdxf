/**
 * 625차: 글을 받는 대시 명령 도우미 askLine(dashcmds-ask.ts — -INSERT·INSERT 명령행 속성 값, -ATTEDIT 바꿀 글·새 글·새 속성 값,
 * -PLOT 파일 이름, -XREF·-IMAGE 새 경로)이 친 좌표 꼴 글을 점으로 먼저 읽고 그 점을 「x,y」 글로 되돌리던 것.
 * - 「1,250.00」·「3,4,5」·「10<45」·「@1,2」가 점으로 읽혀 다른 글(소수 자리·Z를 잃은 x,y, 극좌표·마지막 점에서 잰 x,y)로 속성 값에 말없이 들어갔다.
 * - 538차 askString·541차 글 물음·622차 askRgb와 같은 뿌리 — rawText로 친 글 그대로 읽는다(클릭은 전처럼 점 → 「x,y」 글).
 * - 가드: 보통 글 「ABC」·Enter(기본값)·「1,2」(되돌린 글이 친 글과 같음)·클릭은 전과 같다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AttribEntity, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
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

const ev = () => ({ pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 }) as PointerEvent;

/** 블록 B1: 물어보는 속성 정의 N 하나(기본값 「v」) */
function setup(): RealApp {
  const h = makeApp();
  registerDashInsertCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const s = h.st.session;
  const att: AttribEntity = {
    ...entityDefaults(),
    type: 'ATTDEF',
    handle: s.newHandle(),
    insert: { x: 1, y: 2, z: 0 },
    height: 1,
    text: 'v',
    rotation: 0,
    widthFactor: 1,
    oblique: 0,
    style: 'Standard',
    generation: 0,
    halign: 0,
    valign: 0,
    tag: 'N',
    prompt: '값',
    attFlags: 0,
  };
  h.doc.blocks.set('B1', { name: 'B1', handle: s.newHandle(), recordHandle: s.newHandle(), basePoint: { x: 0, y: 0, z: 0 }, flags: 2, entities: [att as Entity] });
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

const inserts = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT');
const values = (h: RealApp) => inserts(h).flatMap((e) => e.attribs.map((a) => a.text));

/** -INSERT B1을 (10, 20)에 축척·회전 Enter로 넣고 「값」 물음에 t를 친다 */
async function insertWith(t: string): Promise<RealApp> {
  const h = setup();
  await feed(h, '-INSERT', ['B1', '10,20', '', '', '', t]);
  return h;
}

describe('-INSERT 「속성 값 입력」(askLine)', () => {
  it('「1,250.00」이 속성 값이 된다 — 마지막 점은 삽입점 그대로', async () => {
    const h = await insertWith('1,250.00');
    expect(values(h)).toEqual(['1,250.00']);
    expect(h.app.lastPoint).toMatchObject({ x: 10, y: 20 });
  });

  it('「3,4,5」가 속성 값이 된다', async () => {
    const h = await insertWith('3,4,5');
    expect(values(h)).toEqual(['3,4,5']);
  });

  it('「10<45」가 속성 값이 된다', async () => {
    const h = await insertWith('10<45');
    expect(values(h)).toEqual(['10<45']);
  });

  it('「@1,2」가 속성 값이 된다', async () => {
    const h = await insertWith('@1,2');
    expect(values(h)).toEqual(['@1,2']);
  });
});

describe('-ATTEDIT 전역 「새 문자열 입력」(askLine)', () => {
  it('「1,250.00」으로 바뀐다', async () => {
    const h = await insertWith('ABC');
    await feed(h, '-ATTEDIT', ['N', 'N', '', '', '', '', '1,250.00']);
    expect(values(h)).toEqual(['1,250.00']);
  });
});

describe('가드 — 전과 같음', () => {
  it('보통 글 「ABC」는 그대로', async () => {
    const h = await insertWith('ABC');
    expect(values(h)).toEqual(['ABC']);
  });

  it('Enter는 기본값 「v」', async () => {
    const h = await insertWith('');
    expect(values(h)).toEqual(['v']);
  });

  it('「1,2」는 그대로', async () => {
    const h = await insertWith('1,2');
    expect(values(h)).toEqual(['1,2']);
  });

  it('클릭은 점 → 「x,y」 글', async () => {
    const h = setup();
    await feed(h, '-INSERT', ['B1', '10,20', '', '', '']);
    const p = { x: 3, y: 4 };
    h.view.events.move!(p, p, ev());
    h.view.events.click!(p, p, ev());
    await settle();
    expect(values(h)).toEqual(['3,4']);
  });
});
