/**
 * 538차: 글을 받는 물음(express-util askString — Express 도구의 이름·속성 값·찾을 글·TCOUNT 「시작,증분」)에 친 글이 좌표처럼 생기면
 * 점으로 읽혀 좌표 글로 바뀌던 것(537차 NCOPY 변위와 같은 뿌리 — 점을 소수 10자리 글로 되돌린 뒤 다시 읽음).
 * - App은 글도 받는 물음(allowText)에서도 친 글을 먼저 점으로 읽고, askString은 그 점을 좌표 글로 되돌렸다:
 *   「1.00,1」→「1,1」(TCOUNT 소수 자리가 0이 되어 번호 1·2·3), 「1,250.00」→「1,250」(GATTE가 블록 참조 모두에 쓰는 속성 값),
 *   「10<45」→ 극좌표 값, 「3,4,5」→「3,4」, 「@1,2」→ 마지막 점을 더한 좌표, 「1e21,5」→「1e+21,5」, 「1.5e-11,1」→「0,1」(TCOUNT 시작 0).
 *   점으로 읽혔으니 마지막 점(LASTPOINT)도 바뀌었다.
 * - AutoCAD Express 도구의 이 물음은 글 입력(getstring)이라 친 글을 그대로 쓴다. 클릭은 전처럼 그 점의 좌표 글(askString 주석 그대로).
 * - 가드: 「abc」·Enter(기본값)·TCOUNT 지수 꼴 「1e21,1」 거절(parseStartIncrement가 지수를 받지 않음 — 고치기 전에도 거절).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { askString } from '../../src/app/express-util';
import { registerExpressTextCommands } from '../../src/app/express-text';
import { registerExpressSelectCommands } from '../../src/app/express-select';
import { text } from '../edit/make';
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

/** 모형 공간에 객체를 넣는다(문서를 만들 때 — 핸들은 F로 시작해 새 도면의 핸들과 겹치지 않게) */
function put(doc: CadDocument, e: Entity): void {
  const ms = doc.blocks.get(MODEL_SPACE)!;
  const x = { ...e, owner: ms.recordHandle } as Entity;
  ms.entities.push(x);
  doc.entityIndex.set(x.handle, x);
}

function setup(fill?: (doc: CadDocument) => void): RealApp {
  const h = makeApp(fill);
  registerExpressTextCommands(h.app);
  registerExpressSelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

async function feed(h: RealApp, inputs: string[]): Promise<void> {
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

/** 모형 공간 문자 셋(F01·F02·F03)을 고른 채 TCOUNT 덮어쓰기 — 바뀐 글 */
async function tcount(start: string[]): Promise<{ h: RealApp; texts: string[] }> {
  const h = setup((doc) => ['가', '나', '다'].forEach((s, i) => put(doc, text(0, -10 * i, s, 2.5, 0, { handle: `F0${i + 1}` }))));
  h.app.setSelection(['F01', 'F02', 'F03']);
  void h.app.run('TCOUNT');
  await feed(h, ['', ...start, 'O']);
  const texts = ['F01', 'F02', 'F03'].map((k) => (h.doc.entityIndex.get(k) as TextEntity).text);
  return { h, texts };
}

/** 속성 PRICE가 있는 블록 TB의 참조 하나를 GATTE(B → TB → PRICE → 새 값 → 모두)로 바꾼 값 */
async function gatte(value: string): Promise<string> {
  const h = setup((doc) => {
    const attdef = text(0, 0, '0', 2.5, 0, { type: 'ATTDEF', handle: 'F11', owner: 'F12', tag: 'PRICE', prompt: '가격', attFlags: 0 });
    const def: BlockDef = { name: 'TB', handle: 'F10', recordHandle: 'F12', basePoint: { x: 0, y: 0, z: 0 }, flags: 2, entities: [attdef] };
    doc.blocks.set(tableKey('TB'), def);
    doc.blockRecords.set(tableKey('TB'), { name: 'TB', handle: 'F12', flags: 2, insertUnits: 0, explodable: true, scalable: true });
    const att = text(0, 0, '0', 2.5, 0, { type: 'ATTRIB', handle: 'F21', owner: 'F20', tag: 'PRICE', attFlags: 0 });
    put(doc, {
      ...entityDefaults(),
      handle: 'F20',
      type: 'INSERT',
      block: 'TB',
      insert: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      rotation: 0,
      columnCount: 1,
      rowCount: 1,
      columnSpacing: 0,
      rowSpacing: 0,
      attribs: [att],
    } as InsertEntity);
  });
  void h.app.run('GATTE');
  await feed(h, ['B', 'TB', 'PRICE', value, '']);
  return (h.doc.entityIndex.get('F20') as InsertEntity).attribs[0]!.text;
}

const START_ERR = '시작 번호와 증분을';

describe('글을 받는 물음(askString)에 친 좌표 꼴 글', () => {
  it('친 그대로 돌려주고 마지막 점(LASTPOINT)을 바꾸지 않는다 — 전에는 점으로 읽어 좌표 글로 바꿈', async () => {
    const h = setup();
    const typed = ['1.00,1', '1,250.00', '10<45', '3,4,5', '@1,2', '1e21,5', '1.5e-11,1', 'abc', ''];
    const got: unknown[] = [];
    h.app.register({ name: 'T538STR', title: 'T538STR', run: async (ctx) => {
      for (let i = 0; i < typed.length; i++) got.push(await askString(ctx, '글 입력:', 'D'));
    } });
    h.app.lastPoint = { x: 7, y: 8 };
    void h.app.run('T538STR');
    await feed(h, typed);
    expect(got).toEqual([...typed.slice(0, -1), 'D']);
    expect(h.app.lastPoint).toEqual({ x: 7, y: 8 });
  });
});

describe('진짜 TCOUNT 「시작,증분」', () => {
  it('「1.00,1」은 소수 두 자리 번호 1.00·2.00·3.00 — 전에는 「1,1」로 바뀌어 1·2·3', async () => {
    const { h, texts } = await tcount(['1.00,1']);
    expect(texts).toEqual(['1.00', '2.00', '3.00']);
    expect(h.out().filter((t) => t.startsWith(START_ERR))).toEqual([]);
  });

  it('「1.5e-11,1」(지수 꼴)은 거절하고 다시 물음 — 전에는 「0,1」로 바뀌어 시작 0으로 번호', async () => {
    const { h, texts } = await tcount(['1.5e-11,1', '1,1']);
    expect(h.out().filter((t) => t.startsWith(START_ERR))).toHaveLength(1);
    expect(texts).toEqual(['1', '2', '3']);
  });

  it('「1e21,1」도 거절하고 다시 물음(가드)', async () => {
    const { h, texts } = await tcount(['1e21,1', '2,2']);
    expect(h.out().filter((t) => t.startsWith(START_ERR))).toHaveLength(1);
    expect(texts).toEqual(['2', '4', '6']);
  });
});

describe('진짜 GATTE 「새 문자 입력」', () => {
  it('「1,250.00」·「10<45」를 친 그대로 속성 값으로 — 전에는 「1,250」·극좌표 값', async () => {
    expect([await gatte('1,250.00'), await gatte('10<45')]).toEqual(['1,250.00', '10<45']);
  });

  it('보통 글 「A-12」는 그대로(가드)', async () => {
    expect(await gatte('A-12')).toBe('A-12');
  });
});
