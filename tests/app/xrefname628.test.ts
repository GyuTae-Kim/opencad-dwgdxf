/**
 * 628차: -XREF·-IMAGE(dashcmds-misc.ts)의 이름·이름 목록 물음이 공용 askWord로 친 좌표 꼴 글을 점으로 먼저 읽고 「x,y」 글로 되돌리던 것.
 * - -XREF 분리(D) 「01,02」가 「1,2」가 되어 고르지 않은 참조 1·2를 떼고 01·02는 남겼다(일 잃음). 「100,200,300」은 300을 남기고,
 *   「1.50,2.50」은 「1.5,2.5」가 되어 하나도 못 뗐다. 나열(?)도 다른 이름을 나열했다.
 * - -IMAGE 분리(D)·나열(?)도 같은 꼴 — 고르지 않은 이미지 정의를 뗐다.
 * - 626차 askNameWord(rawText)로 친 글 그대로 읽는다(새 도우미 0 — 따옴표 벗기기는 askWord 몸 그대로).
 * - 가드: 「A,B」(점 아님)·「1,2」(되돌린 글이 친 글과 같음)·「"01"」(따옴표 벗기기)·Enter는 전과 같다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { registerDashMiscCommands } from '../../src/app/dashcmds-misc';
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

/** 외부 참조 블록(flags 4)을 이름마다 하나씩(첫 블록을 본뜸 — 객체 없음) */
function addXrefs(doc: CadDocument, names: string[]): void {
  const base = [...doc.blocks.values()][0]!;
  names.forEach((name, i) =>
    doc.blocks.set(tableKey(name), { ...structuredClone(base), name, flags: 4, xrefPath: `${name}.dwg`, entities: [], handle: `7A6${i}` } as typeof base),
  );
}

/** 이미지 정의(사전 없음 — 이름은 파일 이름 바탕)를 이름마다 하나씩 */
function addImages(doc: CadDocument, names: string[]): void {
  names.forEach((name, i) => {
    const handle = `7B6${i}`;
    doc.objects.set(handle, { type: 'IMAGEDEF', handle, owner: '0', fileName: `${name}.png`, loaded: true } as never);
  });
}

function setup(fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp(fill);
  registerDashMiscCommands(h.app);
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

const xrefsLeft = (h: RealApp, names: string[]) => names.filter((n) => h.doc.blocks.has(tableKey(n)));
const imagesLeft = (h: RealApp, names: string[]) =>
  names.filter((n) => [...h.doc.objects.values()].some((o) => o.type === 'IMAGEDEF' && (o as unknown as { fileName: string }).fileName === `${n}.png`));
/** 이름 고립 글자(U+2066~U+2069)를 뺀 글 */
const plain = (s: string) =>
  [...s]
    .filter((c) => {
      const n = c.charCodeAt(0);
      return n < 0x2066 || n > 0x2069;
    })
    .join('');
/** 나열 줄(이름을 24칸으로 채운 머리)에 나온 이름 */
const listed = (h: RealApp, names: string[]) => names.filter((n) => h.out().some((l) => plain(l).startsWith(n.padEnd(24))));

describe('-XREF 이름 물음(askWord → 이름 물음)', () => {
  it('분리 「01,02」 — 01·02를 떼고 1·2는 둔다(점이면 「1,2」가 되어 고르지 않은 1·2를 뗐다)', async () => {
    const h = setup((doc) => addXrefs(doc, ['01', '02', '1', '2']));
    await feed(h, '-XREF', ['D', '01,02']);
    expect(xrefsLeft(h, ['01', '02', '1', '2'])).toEqual(['1', '2']);
  });

  it('분리 「100,200,300」 — 셋 다 뗀다(점이면 「100,200」이 되어 300을 남겼다) · 마지막 점은 그대로', async () => {
    const h = setup((doc) => addXrefs(doc, ['100', '200', '300']));
    const before = h.app.lastPoint;
    await feed(h, '-XREF', ['D', '100,200,300']);
    expect(xrefsLeft(h, ['100', '200', '300'])).toEqual([]);
    expect(h.app.lastPoint).toEqual(before);
  });

  it('분리 「1.50,2.50」 — 둘 다 뗀다(점이면 「1.5,2.5」가 되어 하나도 못 뗐다)', async () => {
    const h = setup((doc) => addXrefs(doc, ['1.50', '2.50']));
    await feed(h, '-XREF', ['D', '1.50,2.50']);
    expect(xrefsLeft(h, ['1.50', '2.50'])).toEqual([]);
  });

  it('나열 「01,02」 — 01·02만 나열한다(점이면 1·2를 나열했다)', async () => {
    const h = setup((doc) => addXrefs(doc, ['01', '02', '1', '2']));
    await feed(h, '-XREF', ['?', '01,02']);
    expect(listed(h, ['01', '02', '1', '2'])).toEqual(['01', '02']);
  });
});

describe('-IMAGE 이름 물음(askWord → 이름 물음)', () => {
  it('분리 「01,02」 — 01·02 정의를 떼고 1·2는 둔다(점이면 고르지 않은 1·2를 뗐다)', async () => {
    const h = setup((doc) => addImages(doc, ['01', '02', '1', '2']));
    await feed(h, '-IMAGE', ['D', '01,02']);
    expect(imagesLeft(h, ['01', '02', '1', '2'])).toEqual(['1', '2']);
  });

  it('나열 「100,200,300」 — 셋 다 나열한다(점이면 300이 빠졌다)', async () => {
    const h = setup((doc) => addImages(doc, ['100', '200', '300']));
    await feed(h, '-IMAGE', ['?', '100,200,300']);
    expect(listed(h, ['100', '200', '300'])).toEqual(['100', '200', '300']);
  });
});

describe('가드 — 전과 같음', () => {
  it('-XREF 분리 「A,B」(점 아님)는 A·B를 뗀다', async () => {
    const h = setup((doc) => addXrefs(doc, ['A', 'B', 'C']));
    await feed(h, '-XREF', ['D', 'A,B']);
    expect(xrefsLeft(h, ['A', 'B', 'C'])).toEqual(['C']);
  });

  it('-XREF 분리 「1,2」(되돌린 글이 친 글과 같음)는 1·2를 뗀다', async () => {
    const h = setup((doc) => addXrefs(doc, ['1', '2', '3']));
    await feed(h, '-XREF', ['D', '1,2']);
    expect(xrefsLeft(h, ['1', '2', '3'])).toEqual(['3']);
  });

  it('-XREF 분리 「"01"」은 따옴표를 벗겨 01만 뗀다', async () => {
    const h = setup((doc) => addXrefs(doc, ['01', '1']));
    await feed(h, '-XREF', ['D', '"01"']);
    expect(xrefsLeft(h, ['01', '1'])).toEqual(['1']);
  });

  it('-XREF 분리에 Enter는 아무것도 떼지 않는다', async () => {
    const h = setup((doc) => addXrefs(doc, ['01', '02']));
    await feed(h, '-XREF', ['D', '']);
    expect(xrefsLeft(h, ['01', '02'])).toEqual(['01', '02']);
  });

  it('-IMAGE 분리 「A」는 A만 뗀다', async () => {
    const h = setup((doc) => addImages(doc, ['A', 'B']));
    await feed(h, '-IMAGE', ['D', 'A']);
    expect(imagesLeft(h, ['A', 'B'])).toEqual(['B']);
  });
});
