/**
 * 541차: 글(주석 행·치수 문자·새 문자·빨강,초록,파랑 값)을 받는 물음이 친 글을 점으로 먼저 읽던 것
 * (538·540차와 같은 뿌리 — App은 글도 받는 물음(allowText)에서도 친 글을 먼저 점으로 읽는다).
 * - QLEADER 「주석 문자의 첫 번째 행」에 「1,250.00」을 치면 점이 되어 지시선 없이 명령이 말없이 끝났고, 「다음 행」의 「@1,2」는 그 줄을 버렸다.
 * - DIMLINEAR·DIMJOGGED 문자(T)의 「치수 문자를 입력」은 친 「1,250.00」을 버리고 측정값을 썼다.
 * - CHANGE 문자의 「새 문자 입력」은 친 「1,250.00」을 버리고 옛 문자를 두었다.
 * - COLOR 트루컬러(T)의 「빨강,초록,파랑 값 입력」은 「255,0,0」을 점으로 읽어 말없이 끝났다.
 * - 넷 다 AutoCAD에서 글 입력 물음이다(LEADER 도움말 — 주석은 한 줄이나 여러 줄 문자, -COLOR 트루컬러 — 0~255 정수 셋을 쉼표로,
 *   CHANGE — 새 문자를 치거나 Enter, DIMLINEAR 문자(T) — 명령행에서 치수 문자). 538차 rawText 깃발로 친 글 그대로 읽는다(클릭은 전처럼 점).
 * - 친 글이 점이 되면 마지막 점(LASTPOINT)도 바뀌었다 — 이제 그대로.
 * - 가드: 보통 글 「Note」·「ABC」·「abc」는 전처럼.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument, CircleEntity, DimensionEntity, Entity, MTextEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
import { registerAnnot2Commands } from '../../src/app/annot2';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerPropCommands } from '../../src/app/propcmds';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';
import { FakePicker } from '../direct/fakes';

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

/** 모형 공간에 객체 하나를 넣는다 */
function add(doc: CadDocument, e: Entity): void {
  const ms = doc.blocks.get(MODEL_SPACE)!;
  const x = { ...e, owner: ms.recordHandle } as Entity;
  ms.entities.push(x);
  doc.entityIndex.set(x.handle, x);
}

function setup(fill?: (doc: CadDocument) => void): RealApp {
  const h = makeApp(fill);
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  registerAnnot2Leader(h.app);
  registerAnnot2Commands(h.app);
  registerDimCommands(h.app);
  registerPropCommands(h.app);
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

const model = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;
const dims = (h: RealApp) => model(h).filter((e): e is DimensionEntity => e.type === 'DIMENSION');

describe('QLEADER 「주석 문자의 첫 번째 행·다음 행」', () => {
  it('첫 행 「1,250.00」·다음 행 「@1,2」가 주석 글이 된다 — 마지막 점은 그대로', async () => {
    const h = setup();
    await feed(h, 'QLEADER', ['0,0', '10,10', '', '', '1,250.00', '@1,2', '']);
    const mt = model(h).filter((e): e is MTextEntity => e.type === 'MTEXT');
    expect(mt.map((e) => e.text)).toEqual(['1,250.00\\P@1,2']);
    expect(model(h).filter((e) => e.type === 'LEADER')).toHaveLength(1);
    expect(h.app.lastPoint).toMatchObject({ x: 10, y: 10 });
  });

  it('보통 글 「Note」·「ABC」는 그대로(가드)', async () => {
    const h = setup();
    await feed(h, 'QLEADER', ['0,0', '10,10', '', '', 'Note', 'ABC', '']);
    const mt = model(h).filter((e): e is MTextEntity => e.type === 'MTEXT');
    expect(mt.map((e) => e.text)).toEqual(['Note\\PABC']);
  });
});

describe('DIMLINEAR 문자(T) 「치수 문자를 입력」', () => {
  it('「1,250.00」이 치수 문자가 된다 — 마지막 점은 치수선 위치', async () => {
    const h = setup();
    await feed(h, 'DIMLINEAR', ['0,0', '100,0', 'T', '1,250.00', '50,20']);
    expect(dims(h).map((d) => d.text)).toEqual(['1,250.00']);
    expect(h.app.lastPoint).toMatchObject({ x: 50, y: 20 });
  });

  it('보통 글 「ABC」는 그대로(가드)', async () => {
    const h = setup();
    await feed(h, 'DIMLINEAR', ['0,0', '100,0', 'T', 'ABC', '50,20']);
    expect(dims(h).map((d) => d.text)).toEqual(['ABC']);
  });
});

describe('DIMJOGGED 문자(T) 「치수 문자를 입력」', () => {
  const circle = (doc: CadDocument) => add(doc, { ...entityDefaults(), type: 'CIRCLE', handle: 'C541', center: { x: 0, y: 0, z: 0 }, radius: 10 } as CircleEntity);

  /** 원 (10, 0)을 클릭으로 고른 뒤 나머지를 친다(고르기는 dimvp24 꼴 — FakePicker) */
  async function jog(text: string): Promise<RealApp> {
    const h = setup(circle);
    const picker = new FakePicker(h.doc);
    (h.app as unknown as { picker: () => unknown }).picker = () => picker;
    (h.app as unknown as { pickerFor: () => unknown }).pickerFor = () => picker;
    void h.app.run('DIMJOGGED');
    await settle();
    const p = { x: 10, y: 0 };
    h.view.events.move!(p, p, ev());
    h.view.events.click!(p, p, ev());
    await settle();
    for (const t of ['30,30', 'T', text, '7,7', '20,20']) {
      h.app.submitInput(t);
      await settle();
    }
    return h;
  }

  it('「@1,2」가 치수 문자가 된다', async () => {
    const h = await jog('@1,2');
    expect(dims(h).map((d) => d.text)).toEqual(['@1,2']);
  });

  it('보통 글 「ABC」는 그대로(가드)', async () => {
    const h = await jog('ABC');
    expect(dims(h).map((d) => d.text)).toEqual(['ABC']);
  });
});

describe('CHANGE 문자 「새 문자 입력」', () => {
  const text = (doc: CadDocument) =>
    add(doc, { ...entityDefaults(), type: 'TEXT', handle: 'T541', insert: { x: 0, y: 0, z: 0 }, height: 2.5, text: 'OLD', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as TextEntity);
  const texts = (h: RealApp) => model(h).filter((e): e is TextEntity => e.type === 'TEXT').map((e) => e.text);

  /** 미리 고른 문자(PICKFIRST) → 변경점 (5, 5) → 높이·회전 Enter → 새 문자 */
  async function change(t: string): Promise<RealApp> {
    const h = setup(text);
    h.app.setSelection(['T541']);
    await feed(h, 'CHANGE', ['5,5', '', '', t]);
    return h;
  }

  it('「1,250.00」으로 바뀐다 — 마지막 점은 변경점', async () => {
    const h = await change('1,250.00');
    expect(texts(h)).toEqual(['1,250.00']);
    expect(h.app.lastPoint).toMatchObject({ x: 5, y: 5 });
  });

  it('보통 글 「ABC」로 바뀐다(가드)', async () => {
    const h = await change('ABC');
    expect(texts(h)).toEqual(['ABC']);
  });
});

describe('COLOR 트루컬러(T) 「빨강,초록,파랑 값 입력」', () => {
  // 읽은 R,G,B의 색 번호는 가장 가까운 색상표 색(542차 — 전에는 parseColorInput이 늘 7을 돌려줌; tests/app/truecolor542)
  it('「255,0,0」을 트루컬러로 읽어 안내를 내고 현재 색상을 바꾼다 — 말없이 끝나지 않음', async () => {
    const h = setup();
    h.app.lastPoint = { x: 7, y: 8 };
    await feed(h, 'COLOR', ['T', '255,0,0']);
    expect(h.doc.header.get('$CECOLOR')).toBe(1);
    expect(h.out().filter((t) => t.includes('가장 가까운 색상표 색'))).toHaveLength(1);
    expect(h.app.lastPoint).toEqual({ x: 7, y: 8 });
  });

  it('「abc」는 전처럼 색 입력 안내(가드)', async () => {
    const h = setup();
    await feed(h, 'COLOR', ['T', 'abc']);
    expect(h.out().filter((t) => t.includes('빨강,초록,파랑 값을 입력하십시오'))).toHaveLength(1);
  });
});
