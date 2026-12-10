/**
 * 630차: -INSERT·-ATTEDIT 이름 물음(dashcmds-insert.ts — 공용 askWord)이 친 좌표 꼴 글을 점으로 먼저 읽고 「x,y」 글로 되돌리던 것
 * (626차 askNameWord·627~629차와 같은 뿌리 — 626차 다음 후보 ① 섞인 파일 가운데 -INSERT·-ATTEDIT 한 파일).
 * - -ATTEDIT 블록 이름·태그·값 사양(쉼표 목록·와일드카드): 「01,02」 → 「1,2」, 「100,200,300」 → 「100,200」, 「1.50,2.50」 → 「1.5,2.5」,
 *   「10<45」 → 「7.07…,7.07…」 사양이 되어 고르지 않은 블록·태그·값의 속성을 바꾸거나 고른 속성을 빼먹었다.
 * - -INSERT 블록 이름·나열(?), -ATTEDIT 새 문자 스타일·새 도면층 이름: 다른 이름으로 찾아 다른 이름을 알리거나 다른 블록을 나열했다.
 * - 가드: 「1,2」(되돌린 글이 친 글과 같음)·Enter(*)·수 글 「1.50」·클릭(점 → 「x,y」 글)·색 물음(askColor — 좌표·색·수 물음은
 *   askWord 그대로)은 전과 같다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AttribEntity, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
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

/** 알림 글의 이름 둘레 방향 격리 글자(ft) */
const ISO = new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');

/** 블록 name: 물어보는 속성 정의(태그 tags — 기본값 「v」) */
function defBlock(h: RealApp, name: string, tags: string[]): void {
  const s = h.st.session;
  const entities: Entity[] = tags.map((tag, i) => {
    const att: AttribEntity = {
      ...entityDefaults(),
      type: 'ATTDEF',
      handle: s.newHandle(),
      insert: { x: 1, y: 2 + i, z: 0 },
      height: 1,
      text: 'v',
      rotation: 0,
      widthFactor: 1,
      oblique: 0,
      style: 'Standard',
      generation: 0,
      halign: 0,
      valign: 0,
      tag,
      prompt: `값 ${tag}`,
      attFlags: 0,
    };
    return att as Entity;
  });
  h.doc.blocks.set(tableKey(name), { name, handle: s.newHandle(), recordHandle: s.newHandle(), basePoint: { x: 0, y: 0, z: 0 }, flags: 2, entities });
}

function setup(blocks: [string, string[]][] = [['B1', ['N']]]): RealApp {
  const h = makeApp();
  registerDashInsertCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  for (const [name, tags] of blocks) defBlock(h, name, tags);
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
const said = (h: RealApp, ...parts: string[]) => h.out().some((t) => parts.every((p) => t.replace(ISO, '').includes(p)));

/** -INSERT로 블록 name을 (at, 0)에 축척·회전 Enter로 넣고 속성 물음마다 vals */
const put = (h: RealApp, name: string, at: number, vals: string[]) => feed(h, '-INSERT', [name, `${at},0`, '', '', '', ...vals]);

/** B1(속성 N)을 값 vals로 하나씩 넣은 앱 */
async function withValues(vals: string[]): Promise<RealApp> {
  const h = setup();
  for (const [i, v] of vals.entries()) await put(h, 'B1', i * 10, [v]);
  return h;
}

/** -ATTEDIT 전역(보이는 것만 N) — 블록·태그·값 사양 뒤 바꿀 글 Enter(통째) · 새 글 X */
const globalEdit = (h: RealApp, b: string, t: string, v: string) => feed(h, '-ATTEDIT', ['N', 'N', b, t, v, '', 'X']);

/** -ATTEDIT 하나씩(Y) — 사양 셋 Enter(*) · 앞 선택(P = 넣은 블록 참조) · 옵션 답 · 다음(N) */
async function oneEdit(h: RealApp, answers: string[]): Promise<void> {
  (h.app as unknown as { lastSelection: string[] }).lastSelection = inserts(h).map((e) => e.handle);
  await feed(h, '-ATTEDIT', ['Y', '', '', '', 'P', '', ...answers, 'N']);
}

describe('-ATTEDIT 전역 값 사양(askWord → askNameWord)', () => {
  it('「01,02」 — 값 01·02인 속성만 바꾼다(1·2는 그대로)', async () => {
    const h = await withValues(['01', '02', '1', '2']);
    await globalEdit(h, '', '', '01,02');
    expect(values(h)).toEqual(['X', 'X', '1', '2']);
  });

  it('「100,200,300」 — 셋째 300도 바꾼다', async () => {
    const h = await withValues(['100', '200', '300']);
    await globalEdit(h, '', '', '100,200,300');
    expect(values(h)).toEqual(['X', 'X', 'X']);
  });

  it('「1.50,2.50」 — 값 1.50·2.50인 속성만 바꾼다(1.5·2.5는 그대로)', async () => {
    const h = await withValues(['1.50', '2.50', '1.5', '2.5']);
    await globalEdit(h, '', '', '1.50,2.50');
    expect(values(h)).toEqual(['X', 'X', '1.5', '2.5']);
  });

  it('「10<45」 — 값 10<45인 속성을 바꾼다', async () => {
    const h = await withValues(['10<45', '7.07']);
    await globalEdit(h, '', '', '10<45');
    expect(values(h)).toEqual(['X', '7.07']);
  });
});

describe('-ATTEDIT 전역 블록 이름·태그 사양', () => {
  it('블록 사양 「01,02」 — 블록 01의 속성만 바꾼다(블록 1은 그대로)', async () => {
    const h = setup([
      ['01', ['N']],
      ['1', ['N']],
    ]);
    await put(h, '01', 0, ['v']);
    await put(h, '1', 10, ['v']);
    await globalEdit(h, '01,02', '', '');
    expect(inserts(h).map((e) => [e.block, e.attribs[0]!.text])).toEqual([
      ['01', 'X'],
      ['1', 'v'],
    ]);
  });

  it('태그 사양 「01,02」 — 태그 01만 바꾼다(태그 1은 그대로)', async () => {
    const h = setup([['BT', ['01', '1']]]);
    await put(h, 'BT', 0, ['v', 'v']);
    await globalEdit(h, '', '01,02', '');
    const byTag = Object.fromEntries(inserts(h)[0]!.attribs.map((a) => [a.tag, a.text]));
    expect(byTag).toEqual({ '01': 'X', '1': 'v' });
  });
});

describe('-INSERT 블록 이름·나열', () => {
  it('이름 「01,02」 — 친 이름 그대로 찾고 그 이름을 알린다', async () => {
    const h = setup();
    await feed(h, '-INSERT', ['01,02']);
    expect(said(h, '찾을 수 없습니다', '"01,02"')).toBe(true);
    expect(inserts(h)).toHaveLength(0);
  });

  it('나열(?) 「01,02」 — 블록 01·02를 나열한다(1·2 아님)', async () => {
    const h = setup([
      ['01', []],
      ['1', []],
      ['02', []],
      ['2', []],
    ]);
    await feed(h, '-INSERT', ['?', '01,02', '']);
    const listed = h.out().flatMap((t) => /^\s*"([^"]*)"$/.exec(t.replace(ISO, ''))?.[1] ?? []);
    expect(listed).toEqual(['01', '02']);
  });
});

describe('-ATTEDIT 하나씩 새 문자 스타일·새 도면층', () => {
  it('스타일 「01,02」 — 그 이름을 찾을 수 없다고 알린다', async () => {
    const h = await withValues(['v']);
    await oneEdit(h, ['S', '01,02']);
    expect(said(h, '문자 스타일', '"01,02"', '찾을 수 없습니다')).toBe(true);
    expect(inserts(h)[0]!.attribs[0]!.style).toBe('Standard');
  });

  it('도면층 「10<45」 — 그 이름을 찾을 수 없다고 알린다', async () => {
    const h = await withValues(['v']);
    await oneEdit(h, ['L', '10<45']);
    expect(said(h, '도면층', '"10<45"', '찾을 수 없습니다')).toBe(true);
    expect(inserts(h)[0]!.attribs[0]!.layer).toBe('0');
  });
});

describe('가드 — 전과 같음', () => {
  it('값 사양 「1,2」는 그대로(되돌린 글이 친 글과 같음)', async () => {
    const h = await withValues(['1', '2', '01']);
    await globalEdit(h, '', '', '1,2');
    expect(values(h)).toEqual(['X', 'X', '01']);
  });

  it('값 사양 Enter는 * — 모두 바꾼다', async () => {
    const h = await withValues(['a', 'b']);
    await globalEdit(h, '', '', '');
    expect(values(h)).toEqual(['X', 'X']);
  });

  it('값 사양 수 글 「1.50」은 그대로', async () => {
    const h = await withValues(['1.50', '1.5']);
    await globalEdit(h, '', '', '1.50');
    expect(values(h)).toEqual(['X', '1.5']);
  });

  it('값 사양 물음에 클릭하면 점 → 「x,y」 글(3,4)', async () => {
    const h = await withValues(['3', '4', '34']);
    await feed(h, '-ATTEDIT', ['N', 'N', '', '']);
    const p = { x: 3, y: 4 };
    h.view.events.move!(p, p, ev());
    h.view.events.click!(p, p, ev());
    await settle();
    for (const t of ['', 'X']) {
      h.app.submitInput(t);
      await settle();
    }
    expect(values(h)).toEqual(['X', 'X', '34']);
  });

  it('새 색상(askColor — 색 물음은 askWord 그대로) 「1」은 빨강', async () => {
    const h = await withValues(['v']);
    await oneEdit(h, ['C', '1']);
    expect(inserts(h)[0]!.attribs[0]!.color.aci).toBe(1);
  });
});
