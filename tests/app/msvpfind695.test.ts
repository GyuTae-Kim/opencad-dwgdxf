// @vitest-environment jsdom
/**
 * 695차: MSPACE 중인 배치 뷰포트 객체 찾기 — 화면 카메라의 `CadView.msInfo`(객체 색인 `entityIndex`로 핸들을 찾음)와
 * `DocState.msViewportEntity`(그 배치 블록에서 핸들을 찾음 — VP 동결 `shown`·`thawed`·`layerstate-core`가 씀)가 같은 셈 두 곳이었다
 * (685차 결정 거리 ⑬ — 679차 ⓐⓑ). 결정(12-11 — 원칙: 같은 셈은 한 곳).
 * 정상 도면에서는 두 셈이 같은 객체를 돌려주지만, 한 핸들을 두 객체가 나눈 깨진 파일(앱 쓰기로 쓴 DXF의 핸들을 고쳐 만듦 — 진짜 `readDxf`로
 * 읽음)에서는 색인이 다른 객체를 쥐어 카메라는 다른 뷰포트(또는 뷰포트 없음 — 종이 카메라)로, VP 동결은 배치의 뷰포트로 셌다.
 * - 가드: ① 정상 도면 — 두 셈이 같은 뷰포트
 * - 셈: ② 모형 선이 뷰포트 핸들을 나눔 ③ 같은 배치의 다른 뷰포트가 핸들을 나눔
 * - 세는 길: 진짜 App(가짜 보기에 진짜 `CadView.prototype.msInfo`를 얹음) + `enterViewport`(viewerr270 꼴)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const real = await orig<typeof import('../../src/app/view')>();
  const { FakeView } = await import('../polish/fakes');
  const msInfo = (real.CadView.prototype as unknown as { msInfo(s: DocState): { vp: ViewportEntity } | null }).msInfo;
  // 그리기는 가짜, MSPACE 뷰포트 찾기는 진짜 화면의 것
  class MsView extends FakeView {
    msInfo(s: DocState) {
      return msInfo.call(this, s);
    }
  }
  return { ...real, CadView: MsView };
});
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const dec = (b: Uint8Array) => new TextDecoder().decode(b);
const enc = (s: string) => new TextEncoder().encode(s);

function vp(handle: string, id: number, cx: number, cy: number, w: number, ht: number, owner: string): ViewportEntity {
  return {
    ...entityDefaults(),
    type: 'VIEWPORT',
    handle,
    owner,
    paperSpace: true,
    center: { x: cx, y: cy, z: 0 },
    width: w,
    height: ht,
    status: id,
    id,
    viewCenter: { x: 0, y: 0 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 10, y: 10 },
    gridSpacing: { x: 10, y: 10 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: ht,
    snapAngle: 0,
    twistAngle: 0,
    circleSides: 1000,
    flags: 32864,
    frozenLayers: [],
    renderMode: 0,
    ucsPerViewport: true,
  } as ViewportEntity;
}

/** 배치 Layout1: 전체 용지 뷰포트(id 1)·뷰포트 V(id 2, 가운데 100,100)·뷰포트 W(id 3, 가운데 300,100), 모형: 선 L — 앱 쓰기로 DXF */
function writeSample(): { text: string; lay: string } {
  const doc = createNewDocument('metric');
  const lay = doc.layouts.find((l) => l.name === 'Layout1');
  expect(lay, 'Layout1(시험 전제)').toBeTruthy();
  const add = (block: string, e: Entity) => {
    doc.blocks.get(block)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  };
  add(PAPER_SPACE, vp('2A0', 1, 210, 148.5, 420, 297, lay!.blockRecord));
  add(PAPER_SPACE, vp('2A1', 2, 100, 100, 80, 60, lay!.blockRecord));
  add(PAPER_SPACE, vp('2A2', 3, 300, 100, 80, 60, lay!.blockRecord));
  add(MODEL_SPACE, { ...entityDefaults(), type: 'LINE', handle: '2B0', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as Entity);
  return { text: dec(writeDxf(doc, { version: 'AC1032' }).data), lay: lay!.name };
}

/** 다시 읽은 도면에서 뷰포트 V·W와 선 L의 핸들(쓰기가 핸들을 다시 매길 수 있어 읽어서 앎) */
function handlesOf(doc: CadDocument): { v: string; w: string; l: string } {
  const ps = doc.blocks.get(PAPER_SPACE)!.entities.filter((e): e is ViewportEntity => e.type === 'VIEWPORT');
  const v = ps.find((e) => Math.round(e.center.x) === 100)!;
  const w = ps.find((e) => Math.round(e.center.x) === 300)!;
  const l = doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'LINE')!;
  expect([v, w, l].every(Boolean), '다시 읽은 V·W·L(시험 전제)').toBe(true);
  return { v: v.handle, w: w.handle, l: l.handle };
}

/** 객체 코드 5(핸들) 줄 하나를 다른 핸들로 — 한 핸들을 두 객체가 나눈 깨진 파일 */
function shareHandle(text: string, from: string, to: string): string {
  const re = new RegExp(`(\\n\\s*5\\r?\\n)${from}(\\r?\\n)`);
  expect(re.test(text), `핸들 ${from} 줄(시험 전제)`).toBe(true);
  return text.replace(re, `$1${to}$2`);
}

/** 그 DXF 글을 진짜 읽기로 읽어 진짜 App에서 열고 Layout1의 뷰포트 V(배치 블록 안의 것)에 MSPACE로 들어감 */
async function enterV(text: string, vHandle: string): Promise<{ h: RealApp; st: DocState; v: ViewportEntity }> {
  const h = makeApp();
  const doc = readDxf(enc(text));
  const st = new DocState(2, doc, 'msvp695.dxf', 0, 0);
  h.app.edits.attach(st);
  h.app.docs.push(st);
  h.app.activate(st);
  await settle();
  st.space = PAPER_SPACE;
  if (!st.cameras.get(PAPER_SPACE)) st.cameras.set(PAPER_SPACE, { cx: 0, cy: 0, scale: 1 });
  const v = doc.blocks.get(PAPER_SPACE)!.entities.find((e): e is ViewportEntity => e.type === 'VIEWPORT' && e.handle === vHandle && Math.round(e.center.x) === 100)!;
  expect(v, '배치 블록의 뷰포트 V(시험 전제)').toBeTruthy();
  expect(h.app.enterViewport(st, v), 'MSPACE로 들어감(시험 전제)').toBe(true);
  expect(st.msVp).toEqual({ layout: PAPER_SPACE, handle: vHandle });
  return { h, st, v };
}

type Seen = { camera: string; vpFreeze: string; indexed: string };
const tag = (e: Entity | null | undefined): string => (e ? `${e.type}@${e.type === 'VIEWPORT' ? Math.round((e as ViewportEntity).center.x) : '-'}` : 'null');

function seen(h: RealApp, st: DocState): Seen {
  const cam = (h.app.view as unknown as { msInfo(s: DocState): { vp: ViewportEntity } | null }).msInfo(st);
  return { camera: tag(cam?.vp), vpFreeze: tag(st.msViewportEntity), indexed: tag(st.doc.entityIndex.get(st.msVp!.handle)) };
}

describe('695차: MSPACE 뷰포트 찾기 — 카메라(msInfo)와 VP 동결(msViewportEntity)이 같은 뷰포트', () => {
  it('① 정상 도면(가드)', async () => {
    const { text } = writeSample();
    const hs = handlesOf(readDxf(enc(text)));
    const { h, st } = await enterV(text, hs.v);
    const r = seen(h, st);
    console.log(`695 ⑬ ① ${JSON.stringify(r)}`);
    expect(r.camera).toBe('VIEWPORT@100');
    expect(r.vpFreeze).toBe('VIEWPORT@100');
  });

  it('② 모형 선 L이 뷰포트 V의 핸들을 나눈 깨진 DXF', async () => {
    const { text } = writeSample();
    const hs = handlesOf(readDxf(enc(text)));
    const broken = shareHandle(text, hs.l, hs.v);
    const { h, st } = await enterV(broken, hs.v);
    const r = seen(h, st);
    console.log(`695 ⑬ ② ${JSON.stringify(r)}`);
    expect(r.vpFreeze).toBe('VIEWPORT@100');
    expect(r.camera).toBe(r.vpFreeze);
  });

  it('③ 같은 배치의 뷰포트 W가 뷰포트 V의 핸들을 나눈 깨진 DXF', async () => {
    const { text } = writeSample();
    const hs = handlesOf(readDxf(enc(text)));
    const broken = shareHandle(text, hs.w, hs.v);
    const { h, st } = await enterV(broken, hs.v);
    const r = seen(h, st);
    console.log(`695 ⑬ ③ ${JSON.stringify(r)}`);
    expect(r.vpFreeze).toBe('VIEWPORT@100');
    expect(r.camera).toBe(r.vpFreeze);
  });
});
