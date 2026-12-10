// @vitest-environment jsdom
/**
 * 621차: 이 앱의 진짜 명령으로 만든 객체를 DXF·DWG로 저장 → 다시 읽는 왕복에서 값이 바뀌는 자리(620차 다음 후보 ③).
 * - 고친 것: DXF 쓰기(`io/dxf/wentities.ts` `writeGradient`)가 트루컬러 없는(ACI만 있는) 그라데이션 색의 421(그 색의 트루컬러 값)을 0으로 써,
 *   GRADIENT 기본(ACI 5·2 — 파랑 → 노랑)을 DXF로 저장하고 다시 열면 읽기(421 → rgb)와 그리기(rgb가 있으면 그것)가 검정 → 검정으로 그렸다.
 *   DWG 쓰기는 CMC로 ACI를 그대로 써 같았다. 이제 421에 그 ACI의 RGB(그리기와 같은 `ACI_RGB` 표)를 쓴다 — 63으로 읽든 421로 읽든 같은 색.
 * - 셈(꼴마다 따로): GRADIENT 기본 — DXF(AC1032·AC1018) · -HATCH 그라데이션 ACI 1·3 · DXF 두 번 왕복.
 * - 견줌(고치기 전에도 같음): 트루컬러 빨강·검정(rgb 0 — 차림은 편집 세션) · DWG(AC1032·AC1018) 왕복.
 * - 가드(DXF·DWG 견줌 시험 `tests/dwg/writer-compare.ts`가 건너뛰는 반응자·확장 사전·하이퍼링크·확장 자료 칸 — 고치기 전에도 같음):
 *   연관 해치 · 연관 치수(끝점 스냅) · 지시선 주석 · 주석 축척(-OBJECTSCALE) · -HYPERLINK · 이름·설명 있는 그룹 — DWG 다시 읽기 = DXF 다시 읽기.
 * - 세는 길: 명령 흐름 틀(tests/cmds2/harness.ts — 진짜 문서·편집 세션·등록한 명령, 입력은 흉내) + 이름 있는 객체 사전이 있는 새 도면.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { CadColor, CadDocument, Entity, HatchEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { ACI_RGB } from '../../src/core/color';
import { createNewDocument } from '../../src/core/newdoc';
import { registerHatchCommands } from '../../src/app/hatchcmd';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerLeaderCommand } from '../../src/app/leaderold';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerHyperlinkCommands } from '../../src/app/hyperlink';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { ScaleIndex, annoState, makeAnnotative } from '../../src/edit/annoscale';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { type Harness, type Input, makeHarness } from '../cmds2/harness';
import { line, lw, text } from '../edit/make';

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

type Version = 'AC1032' | 'AC1018';

function setup(): Harness {
  const h = makeHarness((doc) => {
    // 이름 있는 객체 사전(그룹·축척 리스트)이 있는 새 도면
    Object.assign(doc, createNewDocument('metric'));
    doc.header.set('$CLAYER', '0');
  });
  // 시험 도우미(line·lw·text)가 미리 단 핸들은 새 도면의 표·객체 핸들과 겹칠 수 있다 — 편집 세션이 새로 준다
  const add = h.add.bind(h);
  h.add = (e: Entity) => add({ ...e, handle: '' } as Entity);
  return h;
}

/** 저장 뒤 다시 읽은 문서 */
function reread(doc: CadDocument, fmt: 'dxf' | 'dwg', version: Version = 'AC1032'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: version as 'AC1032' }).data : writeDwg(doc, { version: version as 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

const model = (h: Harness): string[] => h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
const added = async (h: Harness, name: string, inputs: Input[]): Promise<string[]> => {
  const before = new Set(model(h));
  await h.run(name, inputs);
  return model(h).filter((x) => !before.has(x));
};

/** 10 × 10 사각형(닫힌 LWPOLYLINE) 안 내부 점으로 명령이 지은 해치 — [사각형, 해치] */
async function hatchIn(h: Harness, name: string, inputs: Input[]): Promise<[string, string]> {
  const sq = h.add(lw([[0, 0], [10, 0], [10, 10], [0, 10]], true)).handle;
  const made = await added(h, name, inputs);
  expect(made.length, '새 해치 하나(시험 전제)').toBe(1);
  return [sq, made[0]!];
}

/** -HATCH 특성(P) → 그라데이션(G) → 이름 기본 → 색 1 → 색 2 → 각도 0 → 가운데 맞춤 → 사각형 안 내부 점 → 적용 */
const dashGradient = (c1: Input[], c2: Input[]): Input[] => ['P', 'G', '', ...c1, ...c2, '0', 'Y', { click: [5, 5] }, ''];

const gradientOf = (doc: CadDocument, handle: string) => (doc.entityIndex.get(handle) as HatchEntity).gradient!;
/** 그리는 색 — 그리기(`render/build.ts` `colorRgb`)와 같은 셈: 트루컬러가 있으면 그것, 없으면 ACI 표 */
const paint = (c: CadColor): number => c.rgb ?? ACI_RGB[c.aci & 255]!;
const look = (doc: CadDocument, handle: string) => {
  const g = gradientOf(doc, handle);
  return { aci: [g.color1.aci, g.color2.aci], paint: [paint(g.color1), paint(g.color2)] };
};
/** GRADIENT 기본: ACI 5(파랑) → 2(노랑) */
const BLUE_YELLOW = { aci: [5, 2], paint: [ACI_RGB[5], ACI_RGB[2]] };

describe('621차: ACI 그라데이션 색 — DXF 저장 → 다시 읽기', () => {
  for (const version of ['AC1032', 'AC1018'] as const)
    it(`GRADIENT 기본(ACI 5·2) — DXF(${version}) 저장 → 다시 읽기: 그리는 색 파랑·노랑, ACI 5·2(원본과 같음)`, async () => {
      const h = setup();
      registerHatchCommands(h.app);
      const [, g] = await hatchIn(h, 'GRADIENT', [{ click: [5, 5] }, '']);
      expect(look(h.doc, g), '원본(시험 전제)').toEqual(BLUE_YELLOW);
      expect(look(reread(h.doc, 'dxf', version), g)).toEqual(BLUE_YELLOW);
    });

  it('-HATCH 그라데이션 ACI 1·3 — DXF 저장 → 다시 읽기: 그리는 색 빨강·초록', async () => {
    const h = setup();
    registerDashHatchCommands(h.app);
    const [, g] = await hatchIn(h, '-HATCH', dashGradient(['1'], ['3']));
    const want = { aci: [1, 3], paint: [ACI_RGB[1], ACI_RGB[3]] };
    expect(look(h.doc, g), '원본(시험 전제)').toEqual(want);
    expect(look(reread(h.doc, 'dxf'), g)).toEqual(want);
  });

  it('DXF → 다시 읽기 → DXF(두 번째 저장) → 다시 읽기: 그리는 색 파랑·노랑 그대로', async () => {
    const h = setup();
    registerHatchCommands(h.app);
    const [, g] = await hatchIn(h, 'GRADIENT', [{ click: [5, 5] }, '']);
    expect(look(reread(reread(h.doc, 'dxf'), 'dxf'), g)).toEqual(BLUE_YELLOW);
  });

  it('견줌 — 트루컬러 빨강 255,0,0·검정 0,0,0: DXF 다시 읽기의 색 칸 그대로(rgb 0 = 검정 그대로, 고치기 전에도 같음)', async () => {
    const h = setup();
    registerHatchCommands(h.app);
    const [, g] = await hatchIn(h, 'GRADIENT', [{ click: [5, 5] }, '']);
    // 차림: 색만 트루컬러로 — 명령 흐름 틀은 명령행 트루 컬러 「255,0,0」을 점으로 읽어(askWord → 「255,0」) 그 길은 셈 밖
    const before = h.doc.entityIndex.get(g) as HatchEntity;
    const after = { ...before, gradient: { ...before.gradient!, color1: { aci: 1, rgb: 0xff0000 }, color2: { aci: 7, rgb: 0 } } };
    h.st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: MODEL_SPACE, before, after }] });
    const back = gradientOf(reread(h.doc, 'dxf'), g);
    expect([back.color1, back.color2]).toEqual([
      { aci: 1, rgb: 0xff0000 },
      { aci: 7, rgb: 0 },
    ]);
    expect([paint(back.color1), paint(back.color2)]).toEqual([0xff0000, 0]);
  });

  for (const version of ['AC1032', 'AC1018'] as const)
    it(`견줌 — DWG(${version}) 저장 → 다시 읽기: ACI 5·2 그대로(고치기 전에도 같음)`, async () => {
      const h = setup();
      registerHatchCommands(h.app);
      const [, g] = await hatchIn(h, 'GRADIENT', [{ click: [5, 5] }, '']);
      const back = gradientOf(reread(h.doc, 'dwg', version), g);
      expect([back.color1, back.color2]).toEqual([{ aci: 5 }, { aci: 2 }]);
    });
});

type Wide = { reactors: string[]; xdict: string[]; xdata: { app: string; items: unknown[] }[] };

const objectOf = (doc: CadDocument, x: string | undefined) => (x ? [...doc.objects.values()].find((o) => o.handle.toUpperCase() === x.toUpperCase()) : undefined);
const entriesOf = (o: unknown): [string, string][] => {
  const e = (o as { entries?: Map<string, string> | Record<string, string> } | undefined)?.entries;
  return e instanceof Map ? [...e] : Object.entries(e ?? {});
};
const typeOf = (doc: CadDocument, x: string): string => doc.entityIndex.get(x)?.type ?? objectOf(doc, x)?.type ?? `?${x}`;

/** 넓힌 칸: 반응자(가리키는 것의 종류) · 확장 사전 항목(이름=종류) · 확장 자료(앱 이름·항목) — 핸들 값이 아니라 가리키는 것으로 견줌 */
function wide(doc: CadDocument, handle: string): Wide | null {
  const e = doc.entityIndex.get(handle) as unknown as { reactors?: string[]; xdict?: string; xdata?: { app: string; items: { code: number; value: unknown }[] }[] } | undefined;
  if (!e) return null;
  return {
    reactors: (e.reactors ?? []).map((r) => typeOf(doc, r)),
    xdict: entriesOf(objectOf(doc, e.xdict)).map(([k, x]) => `${k}=${typeOf(doc, x)}`),
    xdata: (e.xdata ?? []).map((d) => ({ app: d.app.toUpperCase(), items: d.items.map((i) => [i.code, i.value]) })),
  };
}

/** DXF 다시 읽기와 DWG 다시 읽기의 넓힌 칸이 같음 — DXF 쪽 값 */
function sameWide(doc: CadDocument, hs: readonly string[]): (Wide | null)[] {
  const dxf = hs.map((x) => wide(reread(doc, 'dxf'), x));
  expect(hs.map((x) => wide(reread(doc, 'dwg'), x)), 'DWG 다시 읽기 = DXF 다시 읽기').toEqual(dxf);
  return dxf;
}

describe('621차 가드: 견줌 시험이 건너뛰는 칸(반응자·확장 사전·하이퍼링크·확장 자료) — DWG 다시 읽기 = DXF 다시 읽기', () => {
  it('HATCH 내부 점(연관 해치): 경계 사각형의 반응자 = [해치]', async () => {
    const h = setup();
    registerHatchCommands(h.app);
    const [sq, g] = await hatchIn(h, 'HATCH', [{ click: [5, 5] }, '']);
    const [w] = sameWide(h.doc, [sq, g]);
    expect(w?.reactors).toEqual(['HATCH']);
  });

  it('DIMLINEAR 끝점 스냅 둘(연관 치수): 선의 반응자 = [DIMASSOC], 치수 확장 사전 = ACAD_DIMASSOC', async () => {
    const h = setup();
    registerDimCommands(h.app);
    const a = h.add(line(0, 0, 100, 0)).handle;
    const [d] = await added(h, 'DIMLINEAR', [{ click: [0, 0], snap: 'end' }, { click: [100, 0], snap: 'end' }, '50,20']);
    const [wl, wd] = sameWide(h.doc, [a, d!]);
    expect(wl?.reactors).toEqual(['DIMASSOC']);
    expect(wd?.xdict).toEqual(['ACAD_DIMASSOC=DIMASSOC']);
  });

  it('LEADER(MTEXT 주석): 주석의 반응자 = [지시선]', async () => {
    const h = setup();
    registerLeaderCommand(h.app);
    const made = await added(h, 'LEADER', ['0,0', '10,10', '', 'Hello', 'World', '']);
    const ws = sameWide(h.doc, made);
    expect(made.map((x) => h.doc.entityIndex.get(x)?.type)).toEqual(['LEADER', 'MTEXT']);
    expect(ws[1]?.reactors).toEqual(['LEADER']);
  });

  it('주석 TEXT(1:1) + -OBJECTSCALE 추가 1:2: 확장 사전·확장 자료·축척 목록', async () => {
    const h = setup();
    registerAnnoScaleCommands(h.app);
    const t = h.add(text(0, 0, 'A'));
    const r = makeAnnotative(envFor(h.st), t, '1:1');
    h.st.session.commit({ label: 'ANNO', ops: [...r.ops, { kind: 'modify', block: MODEL_SPACE, before: t, after: r.entity }] });
    await h.run('-OBJECTSCALE', [{ sel: [t.handle] }, 'A', '1:2', '']);
    const [w] = sameWide(h.doc, [t.handle]);
    expect(w?.xdict).toEqual(['AcDbContextDataManager=DICTIONARY']);
    expect(w?.xdata.map((d) => d.app)).toEqual(['ACADANNOTATIVE']);
    for (const fmt of ['dxf', 'dwg'] as const) {
      const d = reread(h.doc, fmt);
      expect(annoState(d, d.entityIndex.get(t.handle)!, new ScaleIndex(d))?.scales, fmt).toEqual(['1:1', '1:2']);
    }
  });

  it('-HYPERLINK 삽입(주소·설명): 확장 자료 PE_URL', async () => {
    const h = setup();
    registerHyperlinkCommands(h.app);
    const a = h.add(line(0, 0, 10, 0)).handle;
    await h.run('-HYPERLINK', ['I', { sel: [a] }, 'https://example.com/621', '', '설명 621']);
    const [w] = sameWide(h.doc, [a]);
    expect(w?.xdata.map((d) => d.app)).toEqual(['PE_URL']);
    expect(w?.xdata[0]?.items.filter((i) => (i as [number, unknown])[0] === 1000).map((i) => (i as [number, unknown])[1])).toEqual(['https://example.com/621', '설명 621']);
  });

  it('GROUP 이름·설명: 구성원 반응자 = [그룹], 이름·설명·선택 가능 그대로', async () => {
    const h = setup();
    registerUtil2SelectCommands(h.app);
    const a = h.add(line(0, 0, 10, 0)).handle;
    const b = h.add(line(0, 5, 10, 5)).handle;
    await h.run('GROUP', ['N', 'G621', 'D', '설명 621', { sel: [a, b] }]);
    expect(sameWide(h.doc, [a, b]).map((w) => w?.reactors)).toEqual([['GROUP'], ['GROUP']]);
    const groups = (doc: CadDocument) => {
      const objs = [...doc.objects.values()];
      return objs
        .filter((o) => o.type === 'GROUP')
        .map((g) => {
          const name = objs.flatMap((o) => (o.type === 'DICTIONARY' ? entriesOf(o) : [])).find(([, x]) => x.toUpperCase() === g.handle.toUpperCase())?.[0];
          const { description, selectable, unnamed, entities } = g as unknown as { description: string; selectable: boolean; unnamed: boolean; entities: string[] };
          return { name, description, selectable, unnamed, n: entities.length };
        });
    };
    const want = [{ name: 'G621', description: '설명 621', selectable: true, unnamed: false, n: 2 }];
    expect(groups(reread(h.doc, 'dxf'))).toEqual(want);
    expect(groups(reread(h.doc, 'dwg'))).toEqual(want);
  });
});
