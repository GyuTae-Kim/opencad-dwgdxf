// @vitest-environment jsdom
/**
 * 633차: 사용자 글 값을 받는 명령행 물음 셋이 친 좌표 꼴 글(「1,250.00」·「3,4,5」·「10<45」·「@1,2」·「01,02」)을 점으로 먼저 읽던 것.
 * - -HYPERLINK 주소·명명된 위치·설명(hyperlink.ts `text()`): 점이면 null이라 명령이 말없이 끝나, 앞서 친 주소까지 버리고 하이퍼링크를 넣지 않았다.
 * - -DIMINSPECT 레이블·검사율(diminspect.ts): 점이면 레이블 없음·검사율 「100%」로 말없이 바뀌었다.
 * - TEXT 명령행 문자(textedit/commands.ts — 명령행·스크립트로 친 줄): 점이면 그 글을 넣지 않고 다음 글 자리를 그 점으로 옮겼다.
 * AutoCAD의 이 물음들은 글 물음(친 글을 그대로 받음)이다. 클릭(점)은 전처럼(TEXT는 자리 옮김) — 친 글만 rawText로 글 그대로 받는다(app.ts 글 갈래).
 * - 가드: 「A,B」(점 아님)·레이블 「1」(수 하나 — 기준점이 없어 점 아님)은 전과 같다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerHyperlinkCommands } from '../../src/app/hyperlink';
import { registerDimInspectCommands } from '../../src/app/diminspect';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { activeEditor } from '../../src/app/textedit/editor';
import { createLinearDimension } from '../../src/edit/dim';
import { readInspect } from '../../src/edit/dim/inspect';
import { readHyperlink } from '../../src/edit/hyperlink';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

const FORMS = ['1,250.00', '3,4,5', '10<45', '@1,2', '01,02'];
const V = (x: number, y: number) => ({ x, y, z: 0 });

function setup(): RealApp {
  const h = makeApp();
  registerHyperlinkCommands(h.app);
  registerDimInspectCommands(h.app);
  registerTextCommands(h.app);
  // 시험의 가짜 글꼴로는 배치하지 못한다: 문자 범위만 대략(tests/drawmod/text-insert-elev206과 같다)
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 모형 공간에 객체를 넣고 미리 고른다(선택 물음은 미리 고른 객체를 쓴다) */
function put(h: RealApp, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  h.st.selection.add(e.handle);
  return e.handle;
}

/** 명령을 띄우고 입력을 차례로 친다 — 명령이 먼저 끝나면 남은 입력은 치지 않는다(빈 Enter가 명령을 되풀이하지 않게) */
async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
}

const link = (h: RealApp, a: string) => readHyperlink(h.doc.entityIndex.get(a)!);
const inspect = (h: RealApp, d: string) => readInspect(h.doc.entityIndex.get(d)!);
const texts = (h: RealApp) =>
  h.doc.blocks
    .get(MODEL_SPACE)!
    .entities.filter((e): e is TextEntity => e.type === 'TEXT')
    .map((e) => ({ text: e.text, at: [e.insert.x, e.insert.y] }));

describe('-HYPERLINK 주소·명명된 위치·설명(hyperlink.ts 146)', () => {
  it.each(FORMS)('설명 「%s」 — 그대로 넣는다(점이면 명령이 말없이 끝나 하이퍼링크가 없었다)', async (t) => {
    const h = setup();
    const a = put(h, line(0, 0, 10, 0));
    await feed(h, '-HYPERLINK', ['I', 'https://example.com/633', '', t]);
    expect(link(h, a)).toMatchObject({ url: 'https://example.com/633', description: t });
  });

  it('주소 「10<45」 — 그대로 넣는다(점이면 말없이 끝났다)', async () => {
    const h = setup();
    const a = put(h, line(0, 0, 10, 0));
    await feed(h, '-HYPERLINK', ['I', '10<45', '', '설명']);
    expect(link(h, a)).toMatchObject({ url: '10<45', description: '설명' });
  });

  it('명명된 위치 「01,02」 — 그대로 넣는다(점이면 앞서 친 주소까지 버렸다)', async () => {
    const h = setup();
    const a = put(h, line(0, 0, 10, 0));
    await feed(h, '-HYPERLINK', ['I', 'https://example.com/633', '01,02', '설명']);
    expect(link(h, a)).toMatchObject({ url: 'https://example.com/633', location: '01,02', description: '설명' });
  });
});

describe('-DIMINSPECT 레이블·검사율(diminspect.ts 104·107)', () => {
  const dim = (h: RealApp) => put(h, createLinearDimension(h.doc, V(0, 0), V(100, 0), V(50, 20)));

  it.each(FORMS)('레이블 「%s」 — 그대로 둔다(점이면 레이블 없이 붙었다)', async (t) => {
    const h = setup();
    const d = dim(h);
    await feed(h, '-DIMINSPECT', ['', '', t, '']);
    expect(inspect(h, d)).toEqual({ on: true, shape: 'round', label: t, rate: '100%' });
  });

  it('검사율 「1,2」 — 그대로 둔다(점이면 「100%」가 됐다)', async () => {
    const h = setup();
    const d = dim(h);
    await feed(h, '-DIMINSPECT', ['', '', 'A1', '1,2']);
    expect(inspect(h, d)).toEqual({ on: true, shape: 'round', label: 'A1', rate: '1,2' });
  });
});

describe('TEXT 명령행 문자(textedit/commands.ts 291)', () => {
  it.each(FORMS)('문자 「%s」 — 그 글로 TEXT를 만든다(점이면 글을 버리고 다음 글 자리를 그 점으로 옮겼다)', async (t) => {
    const h = setup();
    await feed(h, 'TEXT', ['10,20', '3', '0', t, '']);
    expect(texts(h)).toEqual([{ text: t, at: [10, 20] }]);
  });
});

describe('가드 — 전과 같음', () => {
  it('-HYPERLINK 설명 「A,B」(점 아님)', async () => {
    const h = setup();
    const a = put(h, line(0, 0, 10, 0));
    await feed(h, '-HYPERLINK', ['I', 'https://example.com/633', '', 'A,B']);
    expect(link(h, a)).toMatchObject({ url: 'https://example.com/633', description: 'A,B' });
  });

  it('-DIMINSPECT 레이블 「1」(수 하나 — 기준점이 없어 점 아님)', async () => {
    const h = setup();
    const d = put(h, createLinearDimension(h.doc, V(0, 0), V(100, 0), V(50, 20)));
    await feed(h, '-DIMINSPECT', ['', '', '1', '']);
    expect(inspect(h, d)).toEqual({ on: true, shape: 'round', label: '1', rate: '100%' });
  });

  it('TEXT 문자 「A,B」 두 줄', async () => {
    const h = setup();
    await feed(h, 'TEXT', ['10,20', '3', '0', 'A,B', 'C', '']);
    expect(texts(h).map((x) => x.text)).toEqual(['A,B', 'C']);
  });
});
