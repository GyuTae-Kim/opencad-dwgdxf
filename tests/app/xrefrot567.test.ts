// @vitest-environment jsdom
/**
 * 567차 — 외부 참조 XATTACH 명령행 판(CMDDIA 0)의 회전 각도 물음 기본값 글.
 * - 회전 값은 R 낱말에 친 각으로만 정해진다: 삽입점 끌기는 미리 보기 고무줄만이고 점을 찍으면 그 회전 그대로다(blkcmds-xref placeWithKeywords).
 *   R에 단위 글자 꼴(227차 parseRealAngle — `1r`·`0.7854r`·`10d20'`)을 치면 도로 바꾼 값이 끝없는 소수가 된다.
 * - 그 값이 다시 R을 고를 때의 물음(`회전 각도 지정 <${rotDeg}>:`)과 삽입점 뒤 물음(`<${placed.rotDeg}>`)에 날 값으로 보이는지 센다.
 *   셈: 셋 × 두 물음 = 6자리 모두 날 값(「<57.29577951308232>」·「<45.00010522957485>」·「<10.333333333333336>」).
 * - 고칠 꼴이 갈려 결정 거리(ROADMAP 567차): 같은 뜻 회전 물음 이웃이 ATTEDIT 새 회전 각도 `+toFixed(4)`(끝 0 뺀 소수 넷째) ↔
 *   CHANGE 새 (블록) 회전 각도 `toFixed(0)`(정수)로 갈리고, 기본값이 변수인 각도 물음 넓게도 `+toFixed(4)` 4줄·`toFixed(0)` 7줄·
 *   -STYLE 기울기 `degText`(`+toFixed(6)`) 1줄이다. 같은 파일 축척 물음 `fmt4`(끝 0 남김)는 뜻이 다르고 45도 「45.0000」이 된다.
 *   꼴이 정해지면 셈을 0으로 바꾼다.
 * - 가드: 끝이 있는 값(Enter 0·`45`·`90`·`45d30'`·`100g`)은 두 물음에서 그 값 글(고치기 전 코드로 본 글과 같다).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { scriptVars } from '../../src/app/script';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** 다음 파일 고르기가 돌려줄 파일과, 외부 참조로 열 도면(227차 units227 시험과 같은 가짜) */
const picked = vi.hoisted(() => ({ file: null as File | null, xdoc: null as CadDocument | null }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => picked.file }));
vi.mock('../../src/app/refs', async (orig) => {
  const o = await orig<typeof import('../../src/app/refs')>();
  return {
    ...o,
    linkXrefFiles: async (_app: unknown, files: File[]) => files.map((f) => f.name),
    // XATTACH는 연결한 파일을 블록 이름 '?'의 시험 문서로 찾는다(blkcmds-xref linkedXref)
    xrefOfDoc: (doc: CadDocument, key: string) => (key === '?' ? { name: picked.file?.name ?? '', docId: 0, doc: picked.xdoc, scene: { bounds: null }, layers: [] } : o.xrefOfDoc(doc, key)),
    expandXrefBounds: () => {},
    linkPdfFiles: async (_app: unknown, files: File[]) => ({ linked: files.map((f) => f.name), failed: [] }),
    renderPdfPages: async () => ({ rendered: 0, failed: [] }),
  };
});
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 612, height: 792 }) }) }, close: async () => {} }),
  rasterPage: async () => null,
}));

afterEach(() => {
  scriptVars.CMDDIA = 1;
  document.body.replaceChildren();
});

/** 블록 B1(정의 기준점 0,0,0 — 선 하나, 속성 없음) */
function addBlock(doc: CadDocument): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: '9015', owner: '9013', start: { x: 0, y: 0, z: 0 }, end: { x: 5, y: 2, z: 0 } } as Entity;
  const def: BlockDef = { name: 'B1', handle: '9012', recordHandle: '9013', endHandle: '9014', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [line], layer: '0' };
  doc.blocks.set(tableKey('B1'), def);
  doc.blockRecords.set(tableKey('B1'), { name: 'B1', handle: '9013', flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

function setup(): RealApp {
  const h = makeApp(addBlock);
  registerBlkXrefCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 새 앱에서 명령행 판 XATTACH를 돌려 입력마다 그 뒤 물음을 모은다(끝나지 않은 명령은 모은 뒤 취소) */
async function promptsOf(inputs: string[]): Promise<string[]> {
  const h = setup();
  scriptVars.CMDDIA = 0;
  picked.file = { name: 'site.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
  picked.xdoc = createNewDocument('metric');
  void h.app.run('XATTACH');
  await settle();
  const seen = [h.cmd.prompt];
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
    seen.push(h.cmd.prompt);
  }
  h.app.cancel(true);
  await settle();
  return seen;
}

const ROT = /회전 각도 지정 <([^>]*)>/;
/** 다시 R을 고를 때의 물음 기본값 글: R → 각 → R */
const again = async (t: string) => (await promptsOf(['R', t, 'R'])).at(-1)?.match(ROT)?.[1] ?? null;
/** 삽입점 뒤 회전 물음 기본값 글: R → 각 → 삽입점 → X 축척 Enter */
const after = async (t: string) => (await promptsOf(['R', t, '10,20', ''])).at(-1)?.match(ROT)?.[1] ?? null;
const WHERE = [
  ['다시 R', again],
  ['삽입점 뒤', after],
] as const;

/** 끝없는 소수 도가 되는 단위 글자 각(57.2957…·45.0001…·10.3333…) */
const ENDLESS = ['1r', '0.7854r', `10d20'`];
/** 끝이 있는 값과 그 기대 글(Enter는 처음 회전 0) */
const FINITE: [string, string][] = [
  ['', '0'],
  ['45', '45'],
  ['90', '90'],
  [`45d30'`, '45.5'],
  ['100g', '90'],
];

describe('XATTACH 명령행 판 회전 각도 물음 기본값(567차)', () => {
  it('셈 고정 — R에 친 단위 글자 각이 끝없는 소수 도가 되면 두 물음 기본값이 소수 넷째를 넘는 날 값(6자리 — 결정 거리, 꼴이 정해지면 0)', async () => {
    const raw: string[] = [];
    for (const t of ENDLESS) {
      for (const [where, get] of WHERE) {
        const d = await get(t);
        if (d === null || /\.\d{5,}/.test(d)) raw.push(`${t} ${where}: <${d}>`);
      }
    }
    expect(raw, raw.join('\n')).toHaveLength(6);
  });

  it('가드 — 끝이 있는 값은 두 물음에서 그 값 글, 결정 거리 두 꼴의 셈', async () => {
    const bad: string[] = [];
    for (const [t, want] of FINITE) {
      for (const [where, get] of WHERE) {
        const d = await get(t);
        if (d !== want) bad.push(`${t || 'Enter'} ${where}: <${d}> (기대 <${want}>)`);
      }
    }
    expect(bad).toEqual([]);
    // 두 꼴로 보면: 끝 0 뺀 소수 넷째(ATTEDIT 꼴)는 끝이 있는 값 글 그대로, 정수(CHANGE 블록 회전 꼴)는 `45d30'`의 45.5가 「46」
    expect(FINITE.map(([, w]) => String(+(+w).toFixed(4)))).toEqual(FINITE.map(([, w]) => w));
    expect(FINITE.map(([, w]) => (+w).toFixed(0))).toEqual(['0', '45', '90', '46', '90']);
  });
});

it('753차: 돌린 UCS에서 회전 0은 그 UCS의 X축 — 30도 UCS에서 0이면 WCS 30도, 45면 75도(전에는 0·45도)', async () => {
  for (const [typed, want] of [['', 30], ['45', 75]] as const) {
    const h = setup();
    h.doc.header.set('$UCSXDIR', { x: Math.cos(Math.PI / 6), y: 0.5, z: 0 });
    h.doc.header.set('$UCSYDIR', { x: -0.5, y: Math.cos(Math.PI / 6), z: 0 });
    scriptVars.CMDDIA = 0;
    picked.file = { name: 'site.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
    picked.xdoc = createNewDocument('metric');
    void h.app.run('XATTACH');
    await settle();
    // 삽입점 (10, 0) → 축척 → 회전
    for (const t of ['10,0', '', typed]) {
      h.app.submitInput(t);
      await settle();
    }
    const ins = [...h.doc.entityIndex.values()].filter((e): e is InsertEntity => e.type === 'INSERT').at(-1);
    expect((ins!.rotation * 180) / Math.PI, h.cmd.prompt).toBeCloseTo(want, 9);
    expect([ins!.insert.x, ins!.insert.y]).toEqual([expect.closeTo(10 * Math.cos(Math.PI / 6), 9), expect.closeTo(5, 9)]);
  }
});
