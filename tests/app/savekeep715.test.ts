// @vitest-environment jsdom
/**
 * 715차 — 진짜 App 명령행과 진짜 DWG·DXF 쓰기·읽기
 *  ㉮ 편집은 모델 칸만 바꾸는데 파일에는 확장 자료로 적는 표 레코드 값(도면층 투명도·설명, 문자 스타일의 트루타입 글꼴): DWG 쓰기가 옛 확장 자료를 그대로 써
 *    -STYLE로 바꾼 글꼴과 -LAYER로 바꾼 투명도가 다시 열면 옛 값이었고, 설명은 아예 쓰지 않았다. DXF도 SHX로 바꾼 스타일은 옛 트루타입이 되살아났다.
 *  ㉯ R2004 이하 DXF는 한글을 \U+XXXX로 적는데 리더가 머리말의 이름(현재 도면층·문자 스타일·치수 스타일·여러 줄 스타일)과 글꼴 이름·설명·사전 항목 이름을 풀지 않아
 *    표의 이름과 맞지 않았다 — 새 객체가 도면층 0에 Standard로 그려졌다.
 *  ㉰ 외부 참조 도면층(`참조|도면층`)을 현재 도면층·객체의 도면층으로 고를 수 있던 것: Autodesk 「About Name Conflicts in External References」는 현재로 만들 수 없고 객체를 그릴 수 없다고 적는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { registerDimSmartCommand } from '../../src/app/dimsmart';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { currentProps, registerDrawCommands } from '../../src/app/draw';
import { registerFileCommands } from '../../src/app/filecmds';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { registerModifyCommands } from '../../src/app/modify';
import { setCurrentLayer } from '../../src/app/layers';
import { registerLayerToolCommands } from '../../src/app/laytools';
import { registerLispCommands } from '../../src/app/lisp';
import { registerPropCommands } from '../../src/app/propcmds';
import { type Field, GENERAL_FIELDS, applyField, geometryFields } from '../../src/app/propedit';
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
import { line, text } from '../edit/make';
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

// ---------------------------------------------------------------------------
// 721차 ② 같은 값을 바꾸는 여러 길이 같은 검사를 한다
// ---------------------------------------------------------------------------

describe('721차 ② 잠긴 도면층의 객체 — AutoLISP entmod도 CHPROP·CHANGE·특성 팔레트처럼 바꾸지 않는다', () => {
  const setup = (d: CadDocument): void => {
    d.layers.set('L', layerRec('L', { handle: '9002', locked: true }));
    d.layers.set('A', layerRec('A', { handle: '9003' }));
    d.textStyles.set('S2', { ...d.textStyles.get('STANDARD')!, name: 'S2', handle: '9004' });
  };
  const ents = (layer = 'L'): Entity[] => [Object.assign(line(0, 0, 10, 0), { handle: '9010', layer }), Object.assign(text(0, 5, 'ab'), { handle: '9011', layer })];
  /** 선의 색·도면층, 문자의 스타일 */
  const state = (h: RealApp): unknown[] => {
    const e = h.doc.entityIndex.get('9010') as Entity;
    return [e.color.aci, e.layer, (h.doc.entityIndex.get('9011') as Entity & { style: string }).style];
  };
  const style = (): Field => geometryFields('TEXT').find((f) => f.label === '문자 스타일')!;
  const mod = (h: RealApp, hd: string, code: number, v: string): Promise<string> =>
    lisp(h, `(entmod (append (vl-remove (assoc ${code} (entget (handent "${hd}"))) (entget (handent "${hd}"))) (list (cons ${code} ${v}))))`);

  it.each<[string, (h: RealApp) => Promise<unknown>]>([
    ['CHPROP 색·도면층', (h) => feed(h, 'CHPROP', ['ALL', '', 'C', '1', 'LA', 'A', ''])],
    ['CHANGE 특성(P) 색·도면층', (h) => feed(h, 'CHANGE', ['ALL', '', 'P', 'C', '1', 'LA', 'A', ''])],
    ['특성 팔레트 색·도면층·문자 스타일', async (h) => {
      applyField(h.app, ['9010', '9011'], GENERAL_FIELDS[1]!, { aci: 1 });
      applyField(h.app, ['9010'], GENERAL_FIELDS[0]!, 'A');
      applyField(h.app, ['9011'], style(), 'S2');
    }],
    ['AutoLISP entmod 색(62)·도면층(8)·문자 스타일(7) — nil', async (h) => {
      expect([await mod(h, '9010', 62, '1'), await mod(h, '9010', 8, '"A"'), await mod(h, '9011', 7, '"S2"')]).toEqual(['nil', 'nil', 'nil']);
    }],
  ])('%s: 잠긴 도면층의 객체는 그대로', async (_, run) => {
    const h = app(setup, ...ents());
    await run(h);
    expect(state(h)).toEqual([256, 'L', 'Standard']);
  });

  it('잠긴 도면층의 블록 참조: 속성의 entmod도 -ATTEDIT처럼 바꾸지 않는다(속성은 풀린 도면층에 있어도)', async () => {
    const at = { x: 0, y: 0, z: 0 };
    const tx = { height: 2.5, text: '1', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, tag: '번호', attFlags: 0, insert: at };
    const ins = { ...entityDefaults(), type: 'INSERT', handle: '9020', layer: 'L', block: '문', insert: at, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [{ ...entityDefaults(), ...tx, type: 'ATTRIB', handle: '9021', owner: '9020', layer: 'A' }] } as unknown as Entity;
    const h = app((d) => {
      setup(d);
      d.blocks.set('문', { name: '문', handle: '9013', recordHandle: '9014', basePoint: at, flags: 2, entities: [] });
    }, ins);
    expect(await mod(h, '9021', 1, '"2"')).toBe('nil');
    await feed(h, '-ATTEDIT', ['Y', '*', '*', '*', 'ALL', '', 'V', 'R', '3', 'N']);
    expect((h.doc.entityIndex.get('9020') as InsertEntity).attribs[0]!.text).toBe('1');
  });

  it('가드 — 풀린 도면층의 객체는 entmod로 바꾸고, 잠긴 도면층으로 옮기는 것은 CHPROP처럼 된다', async () => {
    const h = app(setup, ...ents('A'));
    expect(await mod(h, '9010', 62, '1')).not.toBe('nil');
    expect(await mod(h, '9011', 7, '"S2"')).not.toBe('nil');
    expect(await mod(h, '9010', 8, '"L"')).not.toBe('nil');
    expect(state(h)).toEqual([1, 'L', 'S2']);
    await feed(h, 'CHPROP', ['ALL', '', 'LA', 'L', '']);
    expect((h.doc.entityIndex.get('9011') as Entity).layer).toBe('L');
  });
});

describe('721차 ② 외부 참조에 종속된 선종류·문자 스타일·치수 스타일은 현재로도 객체에도 쓸 수 없다(외부 참조 도면층처럼 길마다 같은 알림)', () => {
  const LT = '참조|DASHED';
  const ST = '참조|ST';
  const DS = '참조|DS';
  const setup = (d: CadDocument): void => {
    const cont = d.linetypes.get('CONTINUOUS')!;
    const dash = { ...cont, flags: 0, elements: [{ length: 5, flags: 0 }, { length: -2.5, flags: 0 }] as never, patternLength: 7.5 };
    d.linetypes.set(tableKey(LT), { ...dash, name: LT, handle: '9060', flags: 48 });
    d.linetypes.set('DASHED2', { ...dash, name: 'DASHED2', handle: '9063' });
    d.textStyles.set(tableKey(ST), { ...d.textStyles.get('STANDARD')!, name: ST, handle: '9061', flags: 48 });
    d.textStyles.set('S2', { ...d.textStyles.get('STANDARD')!, name: 'S2', handle: '9064' });
    const ds = [...d.dimStyles.values()][0]!;
    d.dimStyles.set(tableKey(DS), { ...ds, name: DS, handle: '9062', flags: 48 });
    d.dimStyles.set('DS2', { ...ds, name: 'DS2', handle: '9065' });
  };
  const ents = (): Entity[] => [Object.assign(line(0, 0, 10, 0), { handle: '9010' }), Object.assign(text(0, 5, 'ab'), { handle: '9011' })];
  const style = (): Field => geometryFields('TEXT').find((f) => f.label === '문자 스타일')!;
  const said = (h: RealApp): string => h.out().join('\n');
  /** 선의 선종류, 문자의 스타일, 현재 선종류·문자 스타일·치수 스타일 */
  const state = (h: RealApp): unknown[] => [
    (h.doc.entityIndex.get('9010') as Entity).linetype,
    (h.doc.entityIndex.get('9011') as Entity & { style: string }).style,
    ...['$CELTYPE', '$TEXTSTYLE', '$DIMSTYLE'].map((k) => h.doc.header.get(k)),
  ];
  const NO_LT = /외부 참조 선종류 "참조\|DASHED"은\(는\) 이 도면에서 쓸 수 없습니다\./;
  const NO_ST = /외부 참조 문자 스타일 "참조\|ST"은\(는\) 이 도면에서 쓸 수 없습니다\./;
  const NO_DS = /외부 참조 치수 스타일 "참조\|DS"은\(는\) 이 도면에서 쓸 수 없습니다\./;
  const NIL = /R715=nil;/;
  const REFUSED = /변수 설정 거부/;

  it.each<[string, (h: RealApp) => Promise<unknown>, RegExp]>([
    ['CHPROP 선종류(LT)', (h) => feed(h, 'CHPROP', ['ALL', '', 'LT', LT, '']), NO_LT],
    ['CHANGE 특성 선종류(LT)', (h) => feed(h, 'CHANGE', ['ALL', '', 'P', 'LT', LT, '']), NO_LT],
    ['특성 팔레트·리본 선종류', async (h) => applyField(h.app, ['9010'], GENERAL_FIELDS[2]!, LT), NO_LT],
    ['AutoLISP entmod 선종류(6)', (h) => lisp(h, `(entmod (append (entget (handent "9010")) (list (cons 6 "${LT}"))))`), NIL],
    ['AutoLISP entmake 선종류(6)', (h) => lisp(h, `(entmake (list (cons 0 "LINE") (cons 6 "${LT}") (list 10 0.0 0.0 0.0) (list 11 1.0 0.0 0.0)))`), NIL],
    ['-LINETYPE 설정(S)', (h) => feed(h, '-LINETYPE', ['S', LT, '']), NO_LT],
    ['SETVAR CELTYPE', (h) => feed(h, 'SETVAR', ['CELTYPE', LT]), NO_LT],
    ['AutoLISP setvar CELTYPE', (h) => lisp(h, `(setvar "CELTYPE" "${LT}")`), REFUSED],
    ['특성 팔레트 문자 스타일', async (h) => applyField(h.app, ['9011'], style(), ST), NO_ST],
    ['AutoLISP entmod 문자 스타일(7)', (h) => lisp(h, `(entmod (subst (cons 7 "${ST}") (assoc 7 (entget (handent "9011"))) (entget (handent "9011"))))`), NIL],
    ['SETVAR TEXTSTYLE', (h) => feed(h, 'SETVAR', ['TEXTSTYLE', ST]), NO_ST],
    ['AutoLISP setvar TEXTSTYLE', (h) => lisp(h, `(setvar "TEXTSTYLE" "${ST}")`), REFUSED],
    ['-DIMSTYLE 복원(R)', (h) => feed(h, '-DIMSTYLE', ['R', DS]), NO_DS],
    ['SETVAR DIMSTYLE', (h) => feed(h, 'SETVAR', ['DIMSTYLE', DS]), NO_DS],
    ['AutoLISP setvar DIMSTYLE', (h) => lisp(h, `(setvar "DIMSTYLE" "${DS}")`), REFUSED],
  ])('%s', async (_, run, says) => {
    const h = app(setup, ...ents());
    const before = state(h);
    const n = h.doc.blocks.get(MODEL_SPACE)!.entities.length;
    await run(h);
    expect(state(h)).toEqual(before);
    expect(h.doc.blocks.get(MODEL_SPACE)!.entities.length).toBe(n);
    expect(said(h)).toMatch(says);
  });

  it('특성 팔레트·리본의 선종류·문자 스타일·치수 스타일 목록에 외부 참조 이름이 없다(전부터 없던 치수 스타일과 같게)', () => {
    const h = app(setup);
    const opts = (f: Field): string[] => f.options!(h.doc).map((o) => o.value);
    expect([opts(GENERAL_FIELDS[2]!).includes(LT), opts(style()).includes(ST)]).toEqual([false, false]);
    expect([opts(GENERAL_FIELDS[2]!).includes('DASHED2'), opts(style()).includes('S2')]).toEqual([true, true]);
  });

  it('가드 — 이 도면의 이름은 전처럼 되고, 이미 외부 참조 선종류인 객체는 entmod로 다른 칸을 바꿀 수 있다', async () => {
    const h = app(setup, ...ents());
    await feed(h, 'CHPROP', ['ALL', '', 'LT', 'DASHED2', '']);
    applyField(h.app, ['9011'], style(), 'S2');
    await feed(h, 'SETVAR', ['CELTYPE', 'DASHED2']);
    expect(await lisp(h, '(setvar "TEXTSTYLE" "S2")')).toBe('S2');
    await feed(h, '-DIMSTYLE', ['R', 'DS2']);
    expect(state(h)).toEqual(['DASHED2', 'S2', 'DASHED2', 'S2', 'DS2']);
    (h.doc.entityIndex.get('9010') as Entity).linetype = LT;
    expect(await lisp(h, `(not (entmod (append (entget (handent "9010")) (list (cons 62 3)))))`)).toBe('nil');
    expect([(h.doc.entityIndex.get('9010') as Entity).color.aci, (h.doc.entityIndex.get('9010') as Entity).linetype]).toEqual([3, LT]);
  });
});

// ---------------------------------------------------------------------------
// 722차 ① 잠긴 도면층의 객체를 지우는 길이 같은 검사를 한다
// ---------------------------------------------------------------------------

// STRETCH도 같은 거르기(unlockedOnly)를 쓴다 — 가짜 화면은 창 고르기를 하지 않아 여기서는 세지 않는다(코드로 봄)
describe('722차 ① 잠긴 도면층의 객체 — AutoLISP entdel도 ERASE·MOVE·COPY처럼 손대지 않는다(721차 entmod와 같은 판단)', () => {
  const setup = (d: CadDocument): void => {
    d.layers.set('L', layerRec('L', { handle: '9002', locked: true }));
    d.layers.set('A', layerRec('A', { handle: '9003' }));
  };
  const ents = (layer: string): Entity[] => [Object.assign(line(0, 0, 10, 0), { handle: '9010', layer }), Object.assign(text(0, 5, 'ab'), { handle: '9011', layer })];
  /** 그리기·수정 명령까지 등록한 App */
  const editApp = (layer: string, ...more: Entity[]): RealApp => {
    const h = app(setup, ...ents(layer), ...more);
    registerDrawCommands(h.app);
    registerModifyCommands(h.app);
    return h;
  };
  /** 모형의 객체 핸들과 선의 시작점 */
  const state = (h: RealApp): string => JSON.stringify([h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle), (h.doc.entityIndex.get('9010') as (Entity & { start: unknown }) | undefined)?.start]);

  it.each<[string, (h: RealApp) => Promise<unknown>]>([
    ['ERASE', (h) => feed(h, 'ERASE', ['ALL', ''])],
    ['MOVE', (h) => feed(h, 'MOVE', ['ALL', '', '0,0', '5,5'])],
    ['COPY', (h) => feed(h, 'COPY', ['ALL', '', '0,0', '5,5', ''])],
    ['AutoLISP (command "_.ERASE" …)', (h) => lisp(h, '(command "_.ERASE" (handent "9010") (handent "9011") "")')],
    ['AutoLISP entdel', (h) => lisp(h, '(progn (entdel (handent "9010")) (entdel (handent "9011")))')],
  ])('%s: 잠긴 도면층의 객체는 그대로(대조 — 풀린 도면층이면 바뀐다)', async (_, run) => {
    const h = editApp('L');
    const before = state(h);
    await run(h);
    expect(state(h), '잠긴 도면층').toBe(before);
    const o = editApp('A');
    const was = state(o);
    await run(o);
    expect(state(o), '풀린 도면층(그 길을 지났다)').not.toBe(was);
  });

  it('entdel은 잠긴 도면층의 객체에 nil. 풀린 도면층이면 지우고 다시 부르면 되살리며, 지운 뒤 그 도면층을 잠그면 되살리지 않는다(되살림도 객체를 바꾸는 것)', async () => {
    const h = editApp('L', Object.assign(line(0, 9, 10, 9), { handle: '9012', layer: 'A' }));
    expect([await lisp(h, '(entdel (handent "9010"))'), await lisp(h, '(entdel (handent "9011"))')]).toEqual(['nil', 'nil']);
    expect(await lisp(h, '(progn (setq e722 (handent "9012")) (entdel e722))')).not.toBe('nil');
    expect(h.doc.entityIndex.has('9012')).toBe(false);
    expect(await lisp(h, '(entdel e722)')).not.toBe('nil');
    expect(h.doc.entityIndex.has('9012')).toBe(true);
    expect(await lisp(h, '(entdel e722)')).not.toBe('nil');
    const a = h.doc.layers.get('A')!;
    h.st.session.commit({ label: 'T', ops: [{ kind: 'layer', key: 'A', before: a, after: { ...a, locked: true } }] });
    expect(await lisp(h, '(entdel e722)')).toBe('nil');
    expect(h.doc.entityIndex.has('9012')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 722차 ③ 스타일 대화상자의 외부 참조 스타일
// ---------------------------------------------------------------------------

describe('722차 ③ 외부 참조 문자 스타일·치수 스타일 — 스타일 대화상자에서도 고치거나 지우거나 이름을 바꿀 수 없고, 새 스타일의 바탕으로는 쓴다', () => {
  const ST = '참조|ST';
  const DS = '참조|DS';
  const setup = (d: CadDocument): void => {
    d.textStyles.set(tableKey(ST), { ...d.textStyles.get('STANDARD')!, name: ST, handle: '9061', flags: 48, height: 0 });
    d.dimStyles.set(tableKey(DS), { ...[...d.dimStyles.values()][0]!, name: DS, handle: '9062', flags: 48 });
  };
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다 — stylemgr708 꼴)
  beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));
  afterEach(() => vi.restoreAllMocks());
  const box = (label: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label') === label);
  const press = (root: ParentNode | null | undefined, label: string): void => {
    const b = [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((x) => x.textContent === label);
    expect(b, `단추 ${label}`).toBeTruthy();
    b!.click();
  };
  /** 상자의 스타일 줄을 누름(줄 글은 이름을 방향 고립 글자로 감싼다 — ft) */
  const row = async (label: string, name: string): Promise<void> => {
    const r = [...(box(label)?.querySelectorAll<HTMLElement>('[role=option]') ?? [])].find((x) => (x.textContent ?? '').includes(name));
    expect(r, `줄 ${name}`).toBeTruthy();
    r!.click();
    await settle();
  };
  const key = async (label: string, k: string): Promise<void> => {
    box(label)!.querySelector('[role=listbox]')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    await settle();
  };
  /** 물음·이름 상자가 뜨면(고치기 전) 그대로 받아들인다 */
  const accept = async (label: string, button: string, fill?: string): Promise<void> => {
    const b = box(label);
    if (!b) return;
    if (fill !== undefined) b.querySelector<HTMLInputElement>('input')!.value = fill;
    press(b, button);
    await settle();
  };
  const tables = (h: RealApp): string => JSON.stringify([h.doc.textStyles.get(tableKey(ST)), h.doc.dimStyles.get(tableKey(DS)), [...h.doc.textStyles.keys()], [...h.doc.dimStyles.keys()]]);
  const styleApp = (): RealApp => {
    const h = app(setup);
    registerDimStyleCommands(h.app);
    return h;
  };
  const openStyle = async (h: RealApp): Promise<void> => {
    void h.app.run('STYLE');
    await vi.waitFor(() => expect(box('문자 스타일')).toBeTruthy(), { timeout: 3000, interval: 5 });
    await row('문자 스타일', ST);
  };
  const openDim = async (h: RealApp): Promise<void> => {
    void h.app.run('DIMSTYLE');
    await vi.waitFor(() => expect(box('치수 스타일 관리자')).toBeTruthy(), { timeout: 3000, interval: 5 });
    await row('치수 스타일 관리자', DS);
  };
  const closeAll = async (h: RealApp): Promise<void> => {
    if (box('문자 스타일')) press(box('문자 스타일')!.querySelector('footer'), '닫기');
    if (box('치수 스타일 관리자')) press(box('치수 스타일 관리자')!.querySelector('footer'), '닫기');
    await vi.waitFor(() => expect(h.app.busyCommand).toBeFalsy(), { timeout: 3000, interval: 5 });
    await settle();
  };
  const NO_EDIT_ST = /외부 참조 문자 스타일 "참조\|ST"은\(는\) 고치거나 지울 수 없습니다\./;
  const NO_EDIT_DS = /외부 참조 치수 스타일 "참조\|DS"은\(는\) 고치거나 지울 수 없습니다\./;
  /** 명령행과 문자 스타일 상자의 확인 글(이름을 감싼 방향 고립 글자 U+2066~U+2069는 뺀다) */
  const shown = (h: RealApp): string => `${h.out().join('\n')}\n${box('문자 스타일')?.querySelector('.form-error')?.textContent ?? ''}`.replace(/[\u2066-\u2069]/g, '');

  it.each<[string, (h: RealApp) => Promise<void>, RegExp]>([
    ['STYLE — 높이를 바꾸고 적용', async (h) => {
      await openStyle(h);
      const f = box('문자 스타일')!.querySelector<HTMLInputElement>('input[aria-label="높이"]')!;
      f.value = '5';
      f.dispatchEvent(new Event('change'));
      press(box('문자 스타일')!.querySelector('footer'), '적용');
      await settle();
    }, NO_EDIT_ST],
    ['STYLE — 삭제', async (h) => {
      await openStyle(h);
      press(box('문자 스타일'), '삭제');
      await settle();
      await accept('문자 스타일 - 삭제', '예');
    }, NO_EDIT_ST],
    ['STYLE — 이름 바꾸기(F2)', async (h) => {
      await openStyle(h);
      await key('문자 스타일', 'F2');
      await accept('이름 바꾸기', '확인', 'X722');
    }, /외부 참조에 종속된 이름은 바꿀 수 없습니다\./],
    ['치수 스타일 관리자 — 수정', async (h) => {
      await openDim(h);
      press(box('치수 스타일 관리자'), '수정...');
      await settle();
      const dlg = box(`치수 스타일 수정: ${DS}`);
      if (dlg) {
        [...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === '1차 단위')?.click();
        const f = dlg.querySelector<HTMLInputElement>('input[aria-label="정밀도(소수 자릿수)"]')!;
        f.value = '1';
        f.dispatchEvent(new Event('change'));
        press(dlg.querySelector('footer'), '확인');
        await settle();
      }
    }, NO_EDIT_DS],
    ['치수 스타일 관리자 — 삭제(Delete)', async (h) => {
      await openDim(h);
      await key('치수 스타일 관리자', 'Delete');
      await accept('치수 스타일 - 삭제', '예');
    }, NO_EDIT_DS],
  ])('%s: 외부 참조 스타일은 그대로이고 까닭을 알린다', async (_, run, says) => {
    const h = styleApp();
    const before = tables(h);
    await run(h);
    const msg = shown(h);
    await closeAll(h);
    expect(tables(h)).toBe(before);
    expect(msg).toMatch(says);
  });

  it('STYLE — 외부 참조 스타일을 바탕으로 새로 만든 스타일은 이 도면의 것(외부 참조 표지 없음)이라 현재로 설정된다(치수 스타일 관리자처럼)', async () => {
    const h = styleApp();
    await openStyle(h);
    press(box('문자 스타일'), '새로 만들기...');
    await settle();
    await accept('새 문자 스타일', '확인', 'N722');
    press(box('문자 스타일'), '현재로 설정');
    await settle();
    await closeAll(h);
    expect([h.doc.header.get('$TEXTSTYLE'), (h.doc.textStyles.get('N722')?.flags ?? -1) & 48]).toEqual(['N722', 0]);
  });
});
