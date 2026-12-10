// @vitest-environment jsdom
/**
 * 623차(622차 다음 후보 ③·②):
 * - ③ 필드(FIELD) 왕복 — 진짜 FIELD 명령(필드 대화 상자를 DOM으로 고르고 확인 → 시작점 새 여러 줄 문자, 또는 문자에 추가(A))로 넣은
 *   필드를 이 앱의 DXF·DWG 쓰기로 저장하고 이 앱의 읽기로 다시 열어, 필드 템플릿(확장 자료 OPENCAD_FIELD — `edit/field/store.ts`)·
 *   표시 값(문자 내용)·객체 특성 필드가 가리키는 객체(템플릿 안 `_ObjId` 핸들)가 같은지, 다시 연 도면에서 다시 계산해도 같은 값인지.
 *   고치기 전에도 같았다(가드). 대화 상자 틀은 210차 `tests/drawmod/attach-field-elev210.test.ts`, 도면에서 객체 고르기는 541차
 *   `tests/app/textstr541.test.ts`(FakePicker).
 * - ② CHPROP·CHANGE 특성(P)의 색 밖 물음(도면층·선종류·선가중치·투명도)에 친 좌표 꼴 글 「1,2」 — 622차가 색 물음만 글 그대로(rawText)
 *   받게 고쳤고, 다른 물음은 「1,2」를 점으로 읽어 Enter(기본값)와 같게 다뤘다: 선종류·선가중치·투명도는 객체를 ByLayer·BYLAYER로 말없이 덮고,
 *   도면층은 알림에 빈 이름을 냈다. 이제 친 글 그대로 — 없는 이름·값이면 알림만, 객체는 그대로.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, type MTextEntity, tableKey } from '../../src/core/model';
import { registerFieldCommands } from '../../src/app/fieldcmds';
import { registerDrawCommands } from '../../src/app/draw';
import { registerPropCommands } from '../../src/app/propcmds';
import { fieldTemplate, updateEntityFields } from '../../src/edit/field/store';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { line as makeLine } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';
import { FakePicker } from '../direct/fakes';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  document.body.replaceChildren();
});

function setup() {
  const h = makeApp();
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  registerFieldCommands(h.app);
  registerDrawCommands(h.app);
  const picker = new FakePicker(h.doc);
  (h.app as unknown as { picker: () => unknown }).picker = () => picker;
  (h.app as unknown as { pickerFor: () => unknown }).pickerFor = () => picker;
  return Object.assign(h, { picker });
}

type H = ReturnType<typeof setup>;

const dlg = () => document.querySelector('.dialog') as HTMLElement | null;
const ev = () => ({ pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 }) as PointerEvent;

async function type(h: { app: H['app'] }, inputs: string[]): Promise<void> {
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

/** 도면에서 한 점을 클릭(객체 고르기 프롬프트) */
async function clickAt(h: H, x: number, y: number): Promise<void> {
  const p = { x, y };
  h.view.events.move!(p, p, ev());
  h.view.events.click!(p, p, ev());
  await settle();
}

async function ok(): Promise<void> {
  await vi.waitFor(() => expect(dlg()?.querySelector('footer .btn.primary')).not.toBeNull());
  (dlg()!.querySelector('footer .btn.primary') as HTMLButtonElement).click();
  await settle();
}

/** 필드 대화 상자를 열고 필드 이름을 고른다 */
async function openField(h: H, name: string): Promise<void> {
  void h.app.run('FIELD');
  await settle();
  await vi.waitFor(() => expect(dlg()?.querySelector('select[aria-label="필드 이름"]')).not.toBeNull());
  const names = dlg()!.querySelector('select[aria-label="필드 이름"]') as HTMLSelectElement;
  names.value = name;
  names.dispatchEvent(new Event('change'));
}

/** 파일 이름 필드 → 확인 → 시작점(새 여러 줄 문자) */
async function fileField(h: H, at: string): Promise<void> {
  await openField(h, 'Filename');
  await ok();
  await type(h, [at]);
}

/** 객체 필드: 객체 선택 단추 → 도면에서 클릭 → 특성 → 확인 → 시작점 */
async function objectField(h: H, x: number, y: number, prop: string, at: string): Promise<void> {
  await openField(h, 'Object');
  const btn = [...dlg()!.querySelectorAll('button')].find((b) => b.textContent === '객체 선택') as HTMLButtonElement;
  btn.click();
  await settle();
  await clickAt(h, x, y);
  const props = dlg()!.querySelector('select[aria-label="특성"]') as HTMLSelectElement;
  props.value = prop;
  props.dispatchEvent(new Event('change'));
  await ok();
  await type(h, [at]);
}

/** 파일 이름 필드 → 확인 → 문자에 추가(A) → 그 문자를 클릭(가짜 고르기는 문자 모양이 없어 그 핸들을 돌려줌) */
async function appendField(h: H, handle: string): Promise<void> {
  await openField(h, 'Filename');
  await ok();
  await type(h, ['A']);
  h.picker.pick = () => handle;
  await clickAt(h, 201, 99);
}

async function drawLine(h: H, a: string, b: string): Promise<void> {
  void h.app.run('LINE');
  await settle();
  await type(h, [a, b, '']);
}

const mtexts = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MTEXT') as MTextEntity[];
const objId = (tpl: string | null) => /_ObjId\s+([0-9A-Fa-f]+)/.exec(tpl ?? '')?.[1]?.toUpperCase() ?? null;

/** 필드 문자 하나를 견줄 값: 내용·템플릿(핸들은 #)·템플릿이 가리키는 객체 종류·다시 계산한 내용 */
function look(doc: CadDocument, m: MTextEntity | undefined) {
  if (!m) return null;
  const tpl = fieldTemplate(m);
  const id = objId(tpl);
  const again = updateEntityFields(m, { doc, fileName: 't.dwg', fileSize: 0, now: new Date(2026, 11, 10) }).entity as MTextEntity;
  return { text: m.text, template: tpl?.replace(/_ObjId\s+[0-9A-Fa-f]+/, '_ObjId #') ?? null, target: id ? (doc.entityIndex.get(id)?.type ?? '없음') : null, again: again.text };
}

const VERSIONS = ['AC1015', 'AC1032'] as const;
const reread = (doc: CadDocument) => [
  ...VERSIONS.map((v) => [`DXF ${v}`, readDxf(writeDxf(doc, { version: v }).data)] as const),
  ...VERSIONS.map((v) => [`DWG ${v}`, readDwg(writeDwg(doc, { version: v }).data)] as const),
];

describe('③ FIELD 왕복 — 가드(고치기 전에도 같음)', () => {
  it('파일 이름 필드(새 여러 줄 문자): DXF·DWG로 쓰고 다시 읽어도 내용·템플릿이 같고 다시 계산해도 같은 값', async () => {
    const h = setup();
    await fileField(h, '200,100');
    const [m] = mtexts(h.doc);
    const want = look(h.doc, m);
    expect(want?.text).toBe('t.dwg');
    expect(want?.template).toContain('Filename');
    for (const [name, doc] of reread(h.doc)) expect(look(doc, mtexts(doc)[0]), name).toEqual(want);
  });

  it('객체 특성 필드(선 길이): 다시 읽은 도면에서도 템플릿이 그 선을 가리키고 다시 계산해도 같은 값', async () => {
    const h = setup();
    await drawLine(h, '0,0', '100,0');
    await objectField(h, 50, 0, 'Length', '200,100');
    const [m] = mtexts(h.doc);
    const want = look(h.doc, m);
    expect(want?.target, h.out().join('\n')).toBe('LINE');
    expect(want?.text).toBe('100.00');
    for (const [name, doc] of reread(h.doc)) expect(look(doc, mtexts(doc)[0]), name).toEqual(want);
  });

  it('문자에 추가(A): 필드가 든 여러 줄 문자에 둘째 필드를 붙여도 다시 읽은 템플릿·내용이 같다', async () => {
    const h = setup();
    await fileField(h, '200,100');
    await appendField(h, mtexts(h.doc)[0]!.handle);
    const [m] = mtexts(h.doc);
    const want = look(h.doc, m);
    expect(want?.text, h.out().join('\n')).toBe('t.dwgt.dwg');
    for (const [name, doc] of reread(h.doc)) expect(look(doc, mtexts(doc)[0]), name).toEqual(want);
  });
});

/** CHPROP·CHANGE용: 특성을 다 가진 선 하나(선종류 Continuous·선가중치 0.25·투명도 50%·두께 3·선종류 축척 2)와 도면층 R */
function propSetup() {
  const ln = { ...makeLine(0, 0, 10, 0), linetype: 'Continuous', lineweight: 25, transparency: 128, thickness: 3, ltscale: 2 } as Entity;
  const h = makeApp((doc) => {
    doc.blocks.get(MODEL_SPACE)!.entities.push(ln);
    doc.entityIndex.set(ln.handle, ln);
    const z = doc.layers.get(tableKey('0'))!;
    doc.layers.set(tableKey('R'), { ...structuredClone(z), name: 'R', handle: 'FF0', color: { aci: 1 } });
  });
  registerPropCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.setSelection([ln.handle]);
  return { h, ln };
}

type PropH = ReturnType<typeof propSetup>['h'];

async function feed(h: PropH, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  await type(h, inputs);
}

/** 선의 특성 다섯과 도면층 */
const props = (h: PropH, handle: string) => {
  const e = h.doc.entityIndex.get(handle) as Entity & { thickness?: number; ltscale?: number; transparency?: number };
  return { layer: e.layer, linetype: e.linetype, lineweight: e.lineweight, transparency: e.transparency, thickness: e.thickness, ltscale: e.ltscale };
};
const BEFORE = { layer: '0', linetype: 'Continuous', lineweight: 25, transparency: 128, thickness: 3, ltscale: 2 };
/** 명령행 출력(이름을 감싼 방향 고립 글자 U+2068·U+2069는 뺌 — 날 글자를 시험 글에 두지 않게 코드 값으로) */
const ISOLATES = [String.fromCharCode(0x2068), String.fromCharCode(0x2069)];
const said = (h: PropH) => h.out().map((s) => ISOLATES.reduce((t, c) => t.split(c).join(''), s)).join('\n');

describe('② CHPROP·CHANGE 특성(P) — 친 「1,2」를 Enter(기본값)로 읽지 않는다', () => {
  it('CHPROP 도면층 「1,2」: 객체는 그대로, 알림에 친 이름 「1,2」', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHPROP', ['LA', '1,2', '']);
    expect(props(h, ln.handle)).toEqual(BEFORE);
    expect(said(h)).toContain('도면층 "1,2"을(를) 찾을 수 없습니다.');
  });

  it('CHPROP 선종류 「1,2」: ByLayer로 덮지 않고 그대로, 찾을 수 없다는 알림', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHPROP', ['LT', '1,2', '']);
    expect(props(h, ln.handle)).toEqual(BEFORE);
    expect(said(h)).toContain('선종류 "1,2"을(를) 찾을 수 없습니다.');
  });

  it('CHPROP 선가중치 「1,2」: BYLAYER로 덮지 않고 그대로, 오류 알림', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHPROP', ['LW', '1,2', '']);
    expect(props(h, ln.handle)).toEqual(BEFORE);
    expect(said(h)).toContain('선가중치는 mm 값(예: 0.25)이나 BYLAYER로 입력하십시오.');
  });

  it('CHPROP 투명도 「1,2」: BYLAYER로 덮지 않고 그대로, 오류 알림', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHPROP', ['TR', '1,2', '']);
    expect(props(h, ln.handle)).toEqual(BEFORE);
    expect(said(h)).toContain('0에서 90 사이의 값을 입력하십시오.');
  });

  it('CHANGE 특성(P) 선종류 「1,2」: ByLayer로 덮지 않고 그대로', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHANGE', ['P', 'LT', '1,2', '']);
    expect(props(h, ln.handle)).toEqual(BEFORE);
  });

  // 두께(수 「지정」 물음)에 친 「1,2」는 고치기 전에 두께를 0으로 덮었다(셈) — AutoCAD가 두 점 거리로 받는지 근거가 없어 결정 거리, 여기서 시험하지 않음
  it('가드 — CHPROP 선종류 축척 「1,2」는 전처럼 그대로', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHPROP', ['S', '1,2', '']);
    expect(props(h, ln.handle)).toEqual(BEFORE);
  });

  it('가드 — 도면층 R·선종류 ByLayer·선가중치 0.3·투명도 0·Enter는 전처럼', async () => {
    const { h, ln } = propSetup();
    await feed(h, 'CHPROP', ['LA', 'R', 'LT', 'ByLayer', 'LW', '0.3', 'TR', '0', '']);
    expect(props(h, ln.handle)).toEqual({ ...BEFORE, layer: 'R', linetype: 'ByLayer', lineweight: 30, transparency: 255 });
    const e = propSetup();
    await feed(e.h, 'CHPROP', ['LT', '', 'LW', '', 'TR', '', '']);
    expect(props(e.h, e.ln.handle)).toEqual({ ...BEFORE, linetype: 'ByLayer', lineweight: -1, transparency: -1 });
  });
});
