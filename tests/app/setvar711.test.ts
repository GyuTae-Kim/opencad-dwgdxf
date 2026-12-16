// @vitest-environment jsdom
/**
 * 711차: SETVAR가 도면 변수를 변수 이름 입력(promptSysvar → setSysvarText)과 다른 길로 바꾸던 것.
 * 전에는 SETVAR만 머리말에 바로 써서 읽기 전용 변수(ACADVER·HANDSEED)가 바뀌고, 없는 도면층이 현재 도면층이 되고, LTSCALE 0·LUNITS 99가 들어가
 * 저장한 도면에 남았다. 점 변수(LIMMAX)는 거꾸로 「읽기 전용」이라 바꿀 수 없었고, 「1,5」처럼 좌표 꼴로 친 값은 알림 없이 명령이 끝났다.
 * 근거: Autodesk 「SETVAR (Command)」 「You can also change the value of system variables at the Command prompt by entering the name of the variable
 * and its new value」(두 길은 같은 일)·「About System Variables and Bitcodes」 「others are read-only」.
 * 글 물음 도우미 askText(그룹 설명 등)도 친 좌표 꼴 글을 점으로 읽어 「1,250.00」이 「1,250」이 됐다 — 글 그대로.
 * DIMOVERRIDE의 새 값 물음도 좌표 꼴 글(「2,5」)을 알림 없이 버렸다 — 글 그대로 받아 값 검사가 알린다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeaderValue } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerAnnot2Commands } from '../../src/app/annot2';
import { registerSysvarCommands } from '../../src/app/sysvars';
import { registerTableCommands } from '../../src/app/tables';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { listGroups } from '../../src/edit/util/groups';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

/** 시작 머리말(명령 앞 값) */
const START: Record<string, HeaderValue> = {
  $ACADVER: 'AC1032',
  $HANDSEED: 'FFFF',
  $CLAYER: '0',
  $LTSCALE: 1,
  $LUNITS: 2,
  $TEXTSTYLE: 'Standard',
  $PROJECTNAME: 'P',
  $LIMMAX: { x: 420, y: 297 },
};

function setup(): RealApp & { said: string[] } {
  const h = makeApp();
  registerTableCommands(h.app);
  registerSysvarCommands(h.app);
  registerAnnot2Commands(h.app);
  registerUtil2SelectCommands(h.app);
  const zero = [...h.doc.layers.values()][0]!;
  h.doc.layers.set(tableKey('A'), { ...zero, name: 'A', handle: h.st.session.newHandle() });
  // 새 핸들이 HANDSEED를 올리므로 시작 머리말은 그 뒤에
  for (const [k, v] of Object.entries(START)) h.doc.header.set(k, v);
  const said: string[] = [];
  const print = h.app.cmd.print.bind(h.app.cmd) as (t: string, c?: string) => unknown;
  h.app.cmd.print = ((t: string, c?: string) => {
    said.push(t);
    return print(t, c);
  }) as never;
  h.app.osnapOn = false;
  h.app.dynOn = false;
  return Object.assign(h, { said });
}

/** 명령을 띄우고 입력을 차례로 친다. 명령이 먼저 끝나면 남은 입력은 치지 않고, 다시 묻고 있으면 취소로 끝낸다 → 다시 묻고 있었는지 */
async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<boolean> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  const asking = !!h.app.pendingInput;
  if (asking) {
    h.app.cancel();
    await settle();
  }
  return asking;
}

/** [변수, 친 값, 바랄 값(그대로면 앞 값), 알림 글 조각(없으면 null), 다시 묻는지] */
const SETS: [name: string, typed: string, want: HeaderValue, said: string | null, again: boolean][] = [
  ['ACADVER', 'AC1009', 'AC1032', '(읽기 전용)', false],
  ['HANDSEED', '1', 'FFFF', '(읽기 전용)', false],
  ['CLAYER', '없는층', '0', '이(가) 없습니다.', true],
  ['CLAYER', 'a', 'A', null, false],
  ['TEXTSTYLE', '없는스타일', 'Standard', '이(가) 없습니다.', true],
  ['LTSCALE', '0', 1, '값은 양수이고 0이 아니어야 합니다.', true],
  ['LTSCALE', '1,5', 1, '실수가 필요합니다.', true],
  ['LTSCALE', '2.5', 2.5, null, false],
  ['LUNITS', '99', 2, '1과(와) 5 사이의 정수가 필요합니다.', true],
  ['LUNITS', '4', 4, null, false],
  ['LIMMAX', '1000,500', { x: 1000, y: 500 }, null, false],
  ['PROJECTNAME', '1,250.00', '1,250.00', null, false],
  ['PROJECTNAME', '10<45', '10<45', null, false],
];

describe('711차 SETVAR = 변수 이름 입력(같은 검사·같은 값)', () => {
  it.each(SETS)('SETVAR %s에 「%s」 → %j', async (name, typed, want, text, again) => {
    const h = setup();
    const asking = await feed(h, 'SETVAR', [name, typed]);
    expect(h.doc.header.get(`$${name}`)).toEqual(want);
    expect(asking, '다시 묻기').toBe(again);
    if (text) expect(h.said.join('\n')).toContain(text);
  });

  it('SETVAR 한 번은 U 한 단계', async () => {
    const h = setup();
    await feed(h, 'SETVAR', ['LTSCALE', '3']);
    expect(h.doc.header.get('$LTSCALE')).toBe(3);
    h.st.session.undo();
    expect(h.doc.header.get('$LTSCALE')).toBe(1);
  });

  it('모르는 이름은 전처럼 알리고 끝난다', async () => {
    const h = setup();
    expect(await feed(h, 'SETVAR', ['NOSUCHVAR'])).toBe(false);
    // 이름은 파일 글 가둠 글자(109차 ft) 안에 있다
    expect(h.said.join('\n')).toMatch(/변수 ".?NOSUCHVAR.?"이\(가\) 이 도면에 없습니다\./);
  });
});

describe('711차 글 물음(askText)의 좌표 꼴 글', () => {
  it.each(['1,250.00', '3,4,5', '10<45', '@1,2', 'A,B'])('GROUP 설명 「%s」는 친 그대로', async (desc) => {
    const h = setup();
    const e = line(0, 0, 10, 0);
    e.handle = h.st.session.newHandle();
    e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    await feed(h, 'GROUP', ['D', desc, 'ALL', '']);
    expect(listGroups(h.doc).map((g) => g.group.description)).toEqual([desc]);
  });
});

describe('711차 DIMOVERRIDE 새 값의 좌표 꼴 글', () => {
  it('「2,5」를 알림 없이 버리지 않고 값 검사가 알린다', async () => {
    const h = setup();
    await feed(h, 'DIMOVERRIDE', ['DIMTXT', '2,5']);
    expect(h.said.join('\n')).toMatch(/필요|숫자|실수|맞지 않/);
  });
});
