// @vitest-environment jsdom
/**
 * 715차 — 진짜 App 명령행과 진짜 DWG·DXF 쓰기·읽기
 *  ㉮ 편집은 모델 칸만 바꾸는데 파일에는 확장 자료로 적는 표 레코드 값(도면층 투명도·설명, 문자 스타일의 트루타입 글꼴): DWG 쓰기가 옛 확장 자료를 그대로 써
 *    -STYLE로 바꾼 글꼴과 -LAYER로 바꾼 투명도가 다시 열면 옛 값이었고, 설명은 아예 쓰지 않았다. DXF도 SHX로 바꾼 스타일은 옛 트루타입이 되살아났다.
 *  ㉯ R2004 이하 DXF는 한글을 \U+XXXX로 적는데 리더가 머리말의 이름(현재 도면층·문자 스타일·치수 스타일·여러 줄 스타일)과 글꼴 이름·설명·사전 항목 이름을 풀지 않아
 *    표의 이름과 맞지 않았다 — 새 객체가 도면층 0에 Standard로 그려졌다.
 *  ㉰ 외부 참조 도면층(`참조|도면층`)을 현재 도면층·객체의 도면층으로 고를 수 있던 것: Autodesk 「About Name Conflicts in External References」는 현재로 만들 수 없고 객체를 그릴 수 없다고 적는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { registerDimSmartCommand } from '../../src/app/dimsmart';
import { currentProps } from '../../src/app/draw';
import { registerFileCommands } from '../../src/app/filecmds';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { setCurrentLayer } from '../../src/app/layers';
import { registerLayerToolCommands } from '../../src/app/laytools';
import { registerLispCommands } from '../../src/app/lisp';
import { registerPropCommands } from '../../src/app/propcmds';
import { GENERAL_FIELDS, applyField } from '../../src/app/propedit';
import { registerSysvarCommands } from '../../src/app/sysvars';
import { registerTableCommands } from '../../src/app/tables';
import type { CadDocument, DictionaryObject, Entity, GroupObject, InsertEntity, Layer, MLineStyleObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { readHyperlink, withHyperlink } from '../../src/edit/hyperlink';
import { namedPageSetups } from '../../src/edit/script/pagesetup';
import { listGroups } from '../../src/edit/util/groups';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg';
import { drawingProps, tagsFromProps, emptyDrawingProps } from '../../src/io/dwgprops';
import { writeDxf } from '../../src/io/dxf/writer';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

type Fmt = { ext: 'dwg' | 'dxf'; version: string };
const DWG: Fmt[] = ['AC1032', 'AC1027', 'AC1024', 'AC1018', 'AC1015'].map((version) => ({ ext: 'dwg', version }));
const DXF: Fmt[] = ['AC1032', 'AC1018', 'AC1015'].map((version) => ({ ext: 'dxf', version }));
const R12: Fmt = { ext: 'dxf', version: 'AC1009' };
const reopen = (doc: CadDocument, f: Fmt): CadDocument => readCadFile((f.ext === 'dwg' ? writeDwg(doc, { version: f.version as never }) : writeDxf(doc, { version: f.version as never })).data);

function app(setup?: (doc: CadDocument) => void, ...ents: Entity[]): RealApp {
  const h = makeApp(setup);
  for (const reg of [registerCommands, registerTableCommands, registerSysvarCommands, registerLispCommands, registerPropCommands, registerDashHatchCommands, registerDashTableCommands, registerDashLayerCommand, registerLayerToolCommands, registerDashInsertCommands, registerDimSmartCommand, registerFileCommands]) reg(h.app);
  h.app.osnapOn = h.app.polarOn = h.app.otrackOn = h.app.dynOn = false;
  const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  for (const e of ents) h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: Object.assign(e, { owner }) }] });
  return h;
}
async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  if (h.app.pendingInput) h.app.cancel();
  await settle();
}
/** 리스프 식의 값 글(오류면 「거절」) — samevalue714 꼴 */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(`(strcat "R715" "=" (vl-princ-to-string ${expr}) ";")`);
  const tail = (): string => h.out().slice(n).join('\n');
  await vi.waitFor(() => expect(tail(), '리스프 끝남').toMatch(/R715=[^;]*;|거부|외부 참조 도면층/), { timeout: 3000, interval: 10 });
  await settle();
  return /R715=([^;]*);/.exec(tail())?.[1] ?? '거절';
}
const layerRec = (name: string, o: Partial<Layer> = {}): Layer => ({ name, handle: '', flags: 0, color: { aci: 7 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255, ...o });

// ---------------------------------------------------------------------------
// ㉮ 모델 칸과 확장 자료
// ---------------------------------------------------------------------------

describe('715차 ㉮ 바꾼 글꼴·투명도·설명이 저장된다(옛 확장 자료가 이기지 않는다)', () => {
  it.each([
    ['SHX', 'romans.shx', 'romans.shx', undefined],
    ['다른 트루타입', '굴림', 'gulim.ttc', '굴림'],
  ])('-STYLE Standard(Arial) → %s: DWG 다섯 판·DXF 네 판을 다시 열어도 그 글꼴', async (_, typed, font, family) => {
    const h = app();
    await feed(h, '-STYLE', ['Standard', typed, '', '', '', '', '', '']);
    expect([h.doc.textStyles.get('STANDARD')!.font, h.doc.textStyles.get('STANDARD')!.fontFamily], '앱 안').toEqual([font, family]);
    for (const f of [...DWG, ...DXF, R12]) {
      const s = reopen(h.doc, f).textStyles.get('STANDARD')!;
      expect([s.font, s.fontFamily], `${f.ext} ${f.version}`).toEqual([font, family]);
    }
  });

  it('-LAYER 투명도(TR)·설명(D): 파일에서 읽은 값을 바꾸거나 지워도 그대로(DWG 다섯 판·DXF 세 판)', async () => {
    // 한 번 저장했다가 연 도면 — 레코드가 확장 자료(AcCmTransparency·AcAecLayerStandard)를 지닌다
    const first = createNewDocument('metric');
    for (const [k, n] of [['벽', '9001'], ['창', '9002'], ['문', '9003']] as const) first.layers.set(k, layerRec(k, { handle: n, transparency: 128, description: '옛 설명' }));
    const opened = reopen(first, DWG[0]!);
    expect(opened.layers.get('벽')!.xdata?.map((x) => x.app).sort(), '전제: 확장 자료').toEqual(['AcAecLayerStandard', 'AcCmTransparency']);
    const h = app((d) => void Object.assign(d, opened));
    await feed(h, '-LAYER', ['TR', '20', '벽', 'TR', '0', '창', 'D', '새 설명', '벽', 'D', '', '창', '']);
    const cells = (d: CadDocument): unknown[] => ['벽', '창', '문'].map((k) => [d.layers.get(k)!.transparency, d.layers.get(k)!.description]);
    const want = [[204, '새 설명'], [255, undefined], [128, '옛 설명']];
    expect(cells(h.doc), '앱 안').toEqual(want);
    for (const f of [...DWG, ...DXF]) expect(cells(reopen(h.doc, f)), `${f.ext} ${f.version}`).toEqual(want);
  });

  it('가드 — 바꾸지 않은 레코드의 확장 자료는 받은 그대로(다른 앱 자료·차례 포함)', () => {
    const doc = createNewDocument('metric');
    doc.appIds.set('MYAPP', { name: 'MYAPP', handle: '9100', flags: 0 });
    const mine = { app: 'MYAPP', items: [{ code: 1070, value: 7 }] };
    doc.layers.set('벽', layerRec('벽', { handle: '9001', transparency: 128, xdata: [{ app: 'AcCmTransparency', items: [{ code: 1071, value: 0x02000080 }] }, mine] }));
    doc.textStyles.get('STANDARD')!.xdata!.push(mine);
    for (const f of [...DWG, ...DXF]) {
      const back = reopen(doc, f);
      expect(back.layers.get('벽')!.xdata, `${f.ext} ${f.version}`).toEqual(doc.layers.get('벽')!.xdata);
      expect(back.textStyles.get('STANDARD')!.xdata, `${f.ext} ${f.version}`).toEqual(doc.textStyles.get('STANDARD')!.xdata);
    }
  });
});

// ---------------------------------------------------------------------------
// ㉯ R2004 이하 DXF의 \U+XXXX
// ---------------------------------------------------------------------------

describe('715차 ㉯ R2004 이하 DXF를 다시 열면 한글 이름이 그대로', () => {
  /** 한글 이름을 여기저기 쓴 도면 */
  function korean(): CadDocument {
    const doc = createNewDocument('metric');
    const std = doc.textStyles.get('STANDARD')!;
    doc.layers.set('벽', layerRec('벽', { handle: '9001', color: { aci: 1 }, description: '벽 도면층' }));
    doc.textStyles.set('제목', { ...std, name: '제목', handle: '9002', font: 'gulim.ttc', fontFamily: '굴림', fontFlags: 34, xdata: undefined });
    doc.dimStyles.set('건축', { ...doc.dimStyles.get('ISO-25')!, name: '건축', handle: '9003', vars: { ...doc.dimStyles.get('ISO-25')!.vars, DIMPOST: '<>㎜' } });
    doc.linetypes.set('가스관', { name: '가스관', handle: '9004', flags: 0, description: '가스 ----', patternLength: 1, elements: [{ length: 0.5, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } }, { length: -0.5, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } }] });
    const root = doc.objects.get(doc.rootDictionary!) as DictionaryObject;
    const dict = (n: string): DictionaryObject => doc.objects.get(root.entries.get(n)!) as DictionaryObject;
    const mls = dict('ACAD_MLINESTYLE');
    mls.entries.set('벽선', '9005');
    doc.objects.set('9005', { ...(doc.objects.get(mls.entries.get('Standard')!) as MLineStyleObject), handle: '9005', name: '벽선', description: '벽 여러 줄' });
    const ln = { ...line(0, 0, 10, 0), handle: '9006', layer: '벽', owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, reactors: ['9007'], xdata: withHyperlink(undefined, { url: 'https://example.com', description: '상세도', location: '' }) } as Entity;
    doc.blocks.get(MODEL_SPACE)!.entities.push(ln);
    dict('ACAD_GROUP').entries.set('가구', '9007');
    doc.objects.set('9007', { type: 'GROUP', handle: '9007', owner: dict('ACAD_GROUP').handle, reactors: [dict('ACAD_GROUP').handle], description: '가구 묶음', unnamed: false, selectable: true, entities: ['9006'] } as never);
    dict('ACAD_PLOTSETTINGS').entries.set('A3 인쇄', '9008');
    doc.objects.set('9008', { type: 'PLOTSETTINGS', handle: '9008', owner: dict('ACAD_PLOTSETTINGS').handle, reactors: [dict('ACAD_PLOTSETTINGS').handle], plot: { ...structuredClone(doc.layouts[1]!.plot), pageSetupName: 'A3 인쇄' } } as never);
    root.entries.set('DWGPROPS', '9009');
    doc.objects.set('9009', { type: 'XRECORD', handle: '9009', owner: root.handle, reactors: [root.handle], cloning: 1, data: tagsFromProps({ ...emptyDrawingProps(), title: '1층 평면도', author: '홍길동' }) } as never);
    doc.blocks.set('참조', { name: '참조', handle: '900A', recordHandle: '900B', basePoint: { x: 0, y: 0, z: 0 }, flags: 4 | 32, layer: '0', endHandle: '900C', entities: [], xrefPath: '도면/참조.dwg', description: '배경' });
    doc.blockRecords.set('참조', { name: '참조', handle: '900B', flags: 4, insertUnits: 0, explodable: true, scalable: false });
    for (const [k, v] of Object.entries({ $CLAYER: '벽', $TEXTSTYLE: '제목', $DIMSTYLE: '건축', $CELTYPE: '가스관', $CMLSTYLE: '벽선', $DIMPOST: '<>㎜' })) doc.header.set(k, v);
    doc.header.set('$HANDSEED', '9100');
    return doc;
  }

  it.each([...DXF, R12])('$ext $version: 현재 도면층·스타일이 표의 이름과 맞아 새 객체가 그 도면층에 그려진다', (f) => {
    const back = reopen(korean(), f);
    const heads = ['$CLAYER', '$TEXTSTYLE', '$DIMSTYLE', '$CELTYPE', ...(f === R12 ? [] : ['$CMLSTYLE'])];
    expect(heads.map((k) => back.header.get(k))).toEqual(['벽', '제목', '건축', '가스관', ...(f === R12 ? [] : ['벽선'])]);
    const h = app((d) => void Object.assign(d, back));
    const p = currentProps(h.app);
    expect([p.layer, p.linetype]).toEqual(['벽', '가스관']);
  });

  it.each(DXF)('$ext $version: 글꼴 이름·설명·그룹·페이지 설정·도면 특성·하이퍼링크·외부 참조 경로', (f) => {
    const d = reopen(korean(), f);
    expect({
      font: d.textStyles.get('제목')!.fontFamily,
      layer: d.layers.get('벽')!.description,
      ltype: d.linetypes.get('가스관')!.description,
      dim: d.dimStyles.get('건축')!.vars.DIMPOST,
      group: listGroups(d).map((g) => [g.name, (d.objects.get('9007') as GroupObject).description]),
      page: namedPageSetups(d).items.map((x) => x.name),
      title: [drawingProps(d).title, drawingProps(d).author],
      link: readHyperlink(d.entityIndex.get('9006')!)?.description,
      xref: [d.blocks.get('참조')!.xrefPath, d.blocks.get('참조')!.description],
      mline: (d.objects.get('9005') as MLineStyleObject).description,
    }).toEqual({ font: '굴림', layer: '벽 도면층', ltype: '가스 ----', dim: '<>㎜', group: [['가구', '가구 묶음']], page: ['A3 인쇄'], title: ['1층 평면도', '홍길동'], link: '상세도', xref: ['도면/참조.dwg', '배경'], mline: '벽 여러 줄' });
  });

  it('가드 — 다시 쓴 R2000 DXF는 바이트가 그대로(푼 글자를 다시 \\U+XXXX로), 문자 내용은 파일 글 그대로 둔다', () => {
    const doc = korean();
    doc.blocks.get(MODEL_SPACE)!.entities.push({ ...entityDefaults(), type: 'TEXT', handle: '900D', owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, insert: { x: 0, y: 0, z: 0 }, height: 2.5, text: '거실', rotation: 0, widthFactor: 1, oblique: 0, style: '제목', generation: 0, halign: 0, valign: 0 } as Entity);
    const once = reopen(doc, { ext: 'dxf', version: 'AC1015' });
    expect((once.entityIndex.get('900D') as { text: string }).text).toBe('\\U+AC70\\U+C2E4');
    const b1 = writeDxf(once, { version: 'AC1015' as never }).data;
    const b2 = writeDxf(readCadFile(b1), { version: 'AC1015' as never }).data;
    // 줄마다(다른 줄만 보인다)
    const lines = (b: Uint8Array): string[] => new TextDecoder().decode(b).split(/\r?\n/);
    const [l1, l2] = [lines(b1), lines(b2)];
    expect(l2.length).toBe(l1.length);
    // 다음 핸들($HANDSEED)은 쓸 때마다 하나씩 자란다(전과 같음)
    expect(l1.flatMap((t, i) => (t === l2[i] || l1[i - 2] === '$HANDSEED' ? [] : [`${i}: ${t} → ${l2[i]}`]))).toEqual([]);
    expect(b1.every((c) => c < 0x80)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// ㉰ 외부 참조 도면층
// ---------------------------------------------------------------------------

describe('715차 ㉰ 외부 참조 도면층은 현재 도면층도 객체의 도면층도 될 수 없다(길마다 같은 알림)', () => {
  const X = '참조|벽';
  const withXref = (o: Partial<Layer> = {}) => (d: CadDocument): void => void d.layers.set(tableKey(X), layerRec(X, { handle: '9001', flags: 16, ...o }));
  const NO_CURRENT = /외부 참조 도면층 "참조\|벽"은\(는\) 현재 도면층으로 만들 수 없습니다\./;
  const NO_OBJECT = /외부 참조 도면층 "참조\|벽"에는 객체를 둘 수 없습니다\./;
  const said = (h: RealApp): string => h.out().join('\n');

  // AutoLISP은 AutoCAD처럼 setvar가 「변수 설정 거부」, entmod·entmake가 nil(글 없음)
  it.each<[string, (h: RealApp) => Promise<unknown>, RegExp?]>([
    ['SETVAR CLAYER', (h) => feed(h, 'SETVAR', ['CLAYER', X])],
    ['AutoLISP setvar', (h) => lisp(h, `(setvar "CLAYER" "${X}")`), /변수 설정 거부/],
    ['-LAYER 설정(S)', (h) => feed(h, '-LAYER', ['S', X, ''])],
    ['-LAYER 만들기(M)', (h) => feed(h, '-LAYER', ['M', X, ''])],
    ['리본·도면층 팔레트(setCurrentLayer)', async (h) => setCurrentLayer(h.app, X)],
  ])('현재 도면층: %s', async (_, run, says = NO_CURRENT) => {
    const h = app(withXref());
    await run(h);
    expect(h.doc.header.get('$CLAYER')).toBe('0');
    expect(said(h)).toMatch(says);
  });

  it.each(['S', 'M'])('현재 도면층: 꺼진 외부 참조 도면층을 -LAYER %s로 골라도 켜지 않는다', async (k) => {
    const h = app(withXref({ off: true }));
    await feed(h, '-LAYER', [k, X, '']);
    expect([h.doc.header.get('$CLAYER'), h.doc.layers.get(tableKey(X))!.off]).toEqual(['0', true]);
    expect(said(h)).toMatch(NO_CURRENT);
  });

  it.each<[string, (h: RealApp, e: Entity) => Promise<unknown>, RegExp?]>([
    ['CHPROP', (h) => feed(h, 'CHPROP', ['ALL', '', 'LA', X, ''])],
    ['LAYMCH 이름(N)', (h) => feed(h, 'LAYMCH', ['ALL', '', 'N', X])],
    ['LAYMRG 대상 이름(N)', (h) => feed(h, 'LAYMRG', ['N', 'A', '', 'N', X, 'Y'])],
    ['-HATCH 도면층(LA)', (h) => feed(h, '-HATCH', ['LA', X])],
    ['DIM 도면층(L)', (h) => feed(h, 'DIM', ['L', X])],
    ['MVSETUP 옵션 도면층(L)', async (h) => {
      // 배치 탭에서(장면은 짓지 않게 빈 것으로 — mvsetupdocs638 꼴)
      const lay = h.st.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
      h.st.scenes.set(tableKey(lay.blockName), { bounds: null } as never);
      await h.app.setSpace(lay.blockName);
      await feed(h, 'MVSETUP', ['O', 'L', X]);
    }],
    ['특성 팔레트·리본(applyField)', async (h, e) => applyField(h.app, [e.handle], GENERAL_FIELDS[0]!, X)],
    ['AutoLISP entmod', (h, e) => lisp(h, `(entmod (list (cons -1 (handent "${e.handle}")) (cons 8 "${X}")))`), /R715=nil;/],
    ['AutoLISP entmake', (h) => lisp(h, `(entmake (list (cons 0 "LINE") (cons 8 "${X}") (list 10 0.0 0.0 0.0) (list 11 1.0 0.0 0.0)))`), /R715=nil;/],
  ])('객체의 도면층: %s', async (_, run, says = NO_OBJECT) => {
    const e = Object.assign(line(0, 0, 10, 0), { handle: '9010', layer: 'A' });
    const h = app((d) => {
      withXref()(d);
      d.layers.set('A', layerRec('A', { handle: '9002' }));
    }, e);
    await run(h, e);
    expect([...h.doc.blocks.get(MODEL_SPACE)!.entities].map((x) => x.layer)).toEqual(['A']);
    expect(said(h)).toMatch(says);
  });

  it('객체의 도면층: -ATTEDIT 속성 도면층(L)', async () => {
    const at = { x: 0, y: 0, z: 0 };
    const text = { height: 2.5, text: '1', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, tag: '번호', attFlags: 0, insert: at };
    const ins = { ...entityDefaults(), type: 'INSERT', handle: '9011', block: '문', insert: at, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [{ ...entityDefaults(), ...text, type: 'ATTRIB', handle: '9012', owner: '9011' }] } as unknown as Entity;
    const h = app((d) => {
      withXref()(d);
      d.blocks.set('문', { name: '문', handle: '9013', recordHandle: '9014', basePoint: at, flags: 2, entities: [] });
    }, ins);
    await feed(h, '-ATTEDIT', ['Y', '*', '*', '*', 'ALL', '', 'L', X, 'N']);
    expect((h.doc.entityIndex.get('9011') as InsertEntity).attribs[0]!.layer).toBe('0');
    expect(said(h)).toMatch(NO_OBJECT);
  });

  it('특성 팔레트·리본의 도면층 목록에 외부 참조 도면층이 없고, 보통 도면층은 전처럼', () => {
    const h = app((d) => {
      withXref()(d);
      d.layers.set('A', layerRec('A', { handle: '9002' }));
    });
    expect(GENERAL_FIELDS[0]!.options!(h.doc).map((o) => o.value)).toEqual(['0', 'A']);
    expect(setCurrentLayer(h.app, 'A')).toBe(true);
    expect(h.doc.header.get('$CLAYER')).toBe('A');
  });

  it('가드 — 재지정(-LAYER 색·끄기)은 전처럼 되고, 이미 그 도면층인 객체는 entmod로 다른 칸을 바꿀 수 있다', async () => {
    const e = Object.assign(line(0, 0, 10, 0), { handle: '9010', layer: X });
    const h = app(withXref(), e);
    await feed(h, '-LAYER', ['C', '1', X, 'OFF', X, '']);
    expect([h.doc.layers.get(tableKey(X))!.color.aci, h.doc.layers.get(tableKey(X))!.off]).toEqual([1, true]);
    expect(await lisp(h, `(not (entmod (append (entget (handent "9010")) (list (cons 62 3)))))`)).toBe('nil');
    expect((h.doc.entityIndex.get('9010') as Entity).color.aci).toBe(3);
  });
});
