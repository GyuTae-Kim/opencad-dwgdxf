/**
 * 629차: 이름 물음이 친 좌표 꼴 글을 점으로 먼저 읽던 것(626차 askNameWord·627차 -LAYER 로컬 도우미·628차 -XREF와 같은 뿌리).
 * - 그룹·UCS 이름 로컬 도우미(editcmds2-query.ts askWordLine — getPoint({ allowText })만)는 점이면 빈 글을 돌려 부르는 쪽이 명령을 끝냈다:
 *   GROUPEDIT 이름 바꾸기(REN) 새 이름 「01,02」·「10<45」·「@1,2」는 쓸 수 없는 이름 알림 없이, 그룹 고르기 이름(N) 「01,02」와
 *   PLAN UCS(U) 이름 「01,02」는 「찾을 수 없습니다」 알림 없이 말없이 끝났다(고치기 전 5/12 실패). 수 글 「1.50」은 고치기 전에도 글 그대로.
 * - DIMEX(명령행 모드 — CMDDIA 0) 내보낼 치수 스타일 이름 목록은 공용 askWord라 「01,02」 → 「1,2」 글이 되어 고르지 않은 1·2를
 *   내보냈고, 「100,200,300」은 「100,200」이 되어 300을 뺐다.
 * - 가드: 보통 이름·「A,B」(점 아님)·Enter·「?」 목록·DIMEX Enter(현재 치수 스타일)는 전과 같다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createGroupOps, listGroups } from '../../src/edit/util/groups';
import { registerEditCmds2Query } from '../../src/app/editcmds2-query';
import { registerBlkMiscCommands } from '../../src/app/blkcmds-misc';
import { scriptVars } from '../../src/app/script';
import { line } from '../edit/make';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// DIMEX가 만든 .dim 글은 내려받지 않는다(내보낸 이름은 명령행 알림 줄로 본다)
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), saveText: () => {} }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

/** 선 하나를 든 그룹 하나와 이름 있는 UCS들 */
function setup(group = '벽', ucs: string[] = []): RealApp {
  const h = makeApp((doc) => {
    for (const name of ucs) doc.ucs.set(tableKey(name), { name, handle: '', flags: 0, origin: { x: 0, y: 0, z: 0 }, xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 1, z: 0 } });
  });
  registerEditCmds2Query(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const a = { ...line(0, 0, 10, 0), handle: h.st.session.newHandle() };
  h.doc.blocks.get(MODEL_SPACE)!.entities.push(a);
  const g = createGroupOps(h.doc, group, '', [a.handle], () => h.st.session.newHandle())!;
  h.st.session.commit({ label: 'GROUP', ops: g.ops });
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

const groups = (h: RealApp) => listGroups(h.doc).map((x) => x.name);
const said = (h: RealApp, s: string) => h.out().some((t) => t.includes(s));
const BAD = '이름에 쓸 수 없는 문자가 있습니다.';

describe('GROUPEDIT 이름 바꾸기(REN) 새 이름', () => {
  it('「01,02」 — 쓸 수 없는 이름이라 알리고 이름은 그대로', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '벽', 'REN', '01,02']);
    expect(said(h, BAD)).toBe(true);
    expect(groups(h)).toEqual(['벽']);
  });

  it('「10<45」 — 쓸 수 없는 이름이라 알리고 이름은 그대로', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '벽', 'REN', '10<45']);
    expect(said(h, BAD)).toBe(true);
    expect(groups(h)).toEqual(['벽']);
  });

  it('「@1,2」 — 쓸 수 없는 이름이라 알리고 이름은 그대로', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '벽', 'REN', '@1,2']);
    expect(said(h, BAD)).toBe(true);
    expect(groups(h)).toEqual(['벽']);
  });
});

describe('GROUPEDIT 그룹 고르기 이름(N)', () => {
  it('「01,02」 — 그런 그룹이 없다고 알린다', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '01,02']);
    expect(said(h, '찾을 수 없습니다')).toBe(true);
  });
});

describe('PLAN UCS(U) 이름', () => {
  it('「01,02」 — 그런 UCS가 없다고 알린다', async () => {
    const h = setup();
    await feed(h, 'PLAN', ['U', '01,02']);
    expect(said(h, '찾을 수 없습니다')).toBe(true);
  });
});

/** 치수 스타일을 이름마다 하나씩(첫 치수 스타일을 본뜸) */
function dimStyles(doc: CadDocument, names: string[]): void {
  const base = [...doc.dimStyles.values()][0]!;
  names.forEach((name, i) => doc.dimStyles.set(tableKey(name), { ...structuredClone(base), name, handle: `D629${i}` }));
}

function setupDimex(names: string[]): RealApp {
  const h = makeApp((doc) => dimStyles(doc, names));
  registerBlkMiscCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  scriptVars.CMDDIA = 0;
  return h;
}

/** 「치수 스타일 N개(…)를 …(으)로 내보냈습니다.」 줄의 이름(표시 글자 ft는 뺌) */
function exported(h: RealApp): string[] | null {
  const t = h.out().find((x) => x.includes('내보냈습니다'));
  const m = t?.replace(/[\u2068\u2069]/g, '').match(/치수 스타일 \d+개\((.*)\)를 /);
  return m ? m[1]!.split(', ').sort() : null;
}

describe('DIMEX 내보낼 치수 스타일 이름 목록(명령행 모드)', () => {
  afterEach(() => {
    scriptVars.CMDDIA = 1;
  });

  it('「01,02」 — 01·02를 내보낸다(점이면 「1,2」가 되어 고르지 않은 1·2를 내보냈다)', async () => {
    const h = setupDimex(['01', '02', '1', '2']);
    await feed(h, 'DIMEX', ['01,02', '']);
    expect(exported(h)).toEqual(['01', '02']);
  });

  it('「100,200,300」 — 셋 다 내보낸다(점이면 「100,200」이 되어 300을 뺐다)', async () => {
    const h = setupDimex(['100', '200', '300']);
    await feed(h, 'DIMEX', ['100,200,300', '']);
    expect(exported(h)).toEqual(['100', '200', '300']);
  });
});

describe('가드 — 전과 같음', () => {
  afterEach(() => {
    scriptVars.CMDDIA = 1;
  });

  it('GROUPEDIT 보통 이름 「벽」으로 고르고 「외벽」으로 바꾼다', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '벽', 'REN', '외벽']);
    expect(groups(h)).toEqual(['외벽']);
  });

  it('GROUPEDIT 수 글 이름 「1.50」 — 고르기·새 이름 모두 글 그대로', async () => {
    const h = setup('1.50');
    await feed(h, 'GROUPEDIT', ['N', '1.50', 'REN', '2.50']);
    expect(groups(h)).toEqual(['2.50']);
  });

  it('GROUPEDIT 새 이름 「A,B」(점 아님) — 쓸 수 없는 이름 알림', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '벽', 'REN', 'A,B']);
    expect(said(h, BAD)).toBe(true);
    expect(groups(h)).toEqual(['벽']);
  });

  it('GROUPEDIT 새 이름 Enter — 알림 없이 끝나고 이름 그대로', async () => {
    const h = setup();
    await feed(h, 'GROUPEDIT', ['N', '벽', 'REN', '']);
    expect(said(h, BAD)).toBe(false);
    expect(groups(h)).toEqual(['벽']);
  });

  it('PLAN 보통 UCS 이름 「FRONT」·「?」 목록', async () => {
    const h = setup('벽', ['FRONT']);
    await feed(h, 'PLAN', ['U', '?', 'FRONT']);
    expect(said(h, '재생성 중')).toBe(true);
    expect(said(h, '찾을 수 없습니다')).toBe(false);
  });

  it('PLAN 수 글 UCS 이름 「1.50」', async () => {
    const h = setup('벽', ['1.50']);
    await feed(h, 'PLAN', ['U', '1.50']);
    expect(said(h, '재생성 중')).toBe(true);
    expect(said(h, '찾을 수 없습니다')).toBe(false);
  });

  it('DIMEX 「A,B」(점 아님)·「1.50」(수 글)', async () => {
    const h = setupDimex(['A', 'B', '1.50', '1.5']);
    await feed(h, 'DIMEX', ['A,B', '']);
    expect(exported(h)).toEqual(['A', 'B']);
    await feed(h, 'DIMEX', ['1.50', '']);
    expect(h.out().filter((x) => x.includes('내보냈습니다'))).toHaveLength(2);
    expect(h.out().filter((x) => x.includes('내보냈습니다'))[1]!.replace(/[\u2068\u2069]/g, '')).toContain('1개(1.50)');
  });

  it('DIMEX Enter — 현재 치수 스타일 하나를 내보낸다', async () => {
    const h = setupDimex(['01']);
    await feed(h, 'DIMEX', ['', '']);
    expect(exported(h)).toHaveLength(1);
  });
});
