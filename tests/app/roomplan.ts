/**
 * 777차 시험의 평면도와 앱. 앱은 화면 · 엔진만 가짜(tests/polish/fakes)이고 장면 · 고르기 · 편집 · 되돌리기 · 판은 진짜다.
 * 방의 넓이와 둘레는 치수에서 손으로 셈한 닫힌 식이다(밀리미터)
 */
import { expect, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { registerCommands } from '../../src/app/commands';
import { expandXrefBounds, linkXrefFiles } from '../../src/app/refs';
import type { DocState } from '../../src/app/docstate';
import type { RoomList, Rooms } from '../../src/app/roomcmd';
import type { EditOp } from '../../src/edit/session';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

export type Pt = { x: number; y: number };
type XY = [number, number];
const PI = Math.PI;
const text = new TextEngine(null);
export const renderer = { upload: () => ({}), dispose() {}, hideEntities() {}, gl: { getParameter: () => 4096 } } as never;
let serial = 0xa000;
const base = (type: string, layer = '0') => ({ ...entityDefaults(), type, layer, handle: (serial++).toString(16).toUpperCase() });
const V = (x: number, y: number, z = 0) => ({ x, y, z });
export const line = (x0: number, y0: number, x1: number, y1: number, layer?: string) => ({ ...base('LINE', layer), start: V(x0, y0), end: V(x1, y1) }) as unknown as Entity;
export const arc = (x: number, y: number, r: number, a0: number, a1: number) => ({ ...base('ARC'), center: V(x, y), radius: r, startAngle: a0, endAngle: a1 }) as unknown as Entity;
export const poly = (vs: XY[], layer?: string) => ({ ...base('LWPOLYLINE', layer), ...packLw(vs.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 }) as unknown as Entity;
export const box = (x: number, y: number, w: number, h: number, layer?: string) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], layer);
export const word = (t: string, x: number, y: number, height = 250, layer?: string) => ({ ...base('TEXT', layer), text: t, insert: V(x, y), height, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 }) as unknown as Entity;
export const note = (t: string, x: number, y: number, height = 250) => ({ ...base('MTEXT'), text: t, insert: V(x, y), height, width: 0, attachment: 5, drawingDirection: 1, style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 }) as unknown as Entity;
const attrib = (tag: string, t: string, x: number, y: number, height: number) => ({ ...(word(t, x, y, height) as object), ...base('ATTRIB'), tag, attFlags: 0 });
export const insert = (block: string, x: number, y: number, more: Partial<InsertEntity> = {}) =>
  ({ ...base('INSERT'), block, insert: V(x, y), scale: V(1, 1, 1), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as InsertEntity;
export const put = (d: CadDocument, space: string, ...ents: Entity[]) => {
  for (const e of ents) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};
export const define = (d: CadDocument, name: string, entities: Entity[]) => {
  d.blocks.set(tableKey(name), { name, handle: 'B' + name, recordHandle: 'R' + name, basePoint: V(0, 0), flags: 0, entities });
  for (const e of entities) d.entityIndex.set(e.handle, e);
};

/** 방마다 누르는 자리 · 이름 · 넓이 · 둘레 */
export interface Answer { at: Pt; name: string; a: number; per: number }
const room = (x: number, y: number, name: string, a: number, per: number): Answer => ({ at: { x, y }, name, a, per });
export const HOUSE = {
  거실: room(1000, 1000, '거실', 24e6, 20000),
  침실: room(7000, 500, '침실 1', 14.4e6, 15200),
  주방: room(500, 4500, '주방', 15e6, 18000),
  드레스룸: room(6300, 6700, '드레스룸', 10.8e6 - 0.36e6, 13200 + 2400),
  곡면: room(-1000, 300, '', 12e6 + 2e6 * PI, 10000 + 2000 * PI),
  홀: room(10500, 9000, '홀', 100e6 - 6e6, 40000 + 10000),
  화장실: room(12200, 2200, '화장실', 6e6, 10000),
  현관: room(21500, 2500, '현관', 9e6 + (PI * 0.81e6) / 4, 12000 + 450 * PI),
} satisfies Record<string, Answer>;
export const OPEN: Pt = { x: 27000, y: 1500 };

/** 네모 · ㄴ자 · 기둥 · 반원 벽 · 방 안의 방 · 문짝과 호로 닫힌 방 · 정말 열린 방. 이웃한 방은 벽 하나를 함께 쓴다 */
export function house(): Entity[] {
  return [
    // 거실과 침실 1: 가운데 벽은 한 번만 그린다
    line(0, 0, 9600, 0), line(6000, 0, 6000, 7000), line(9600, 0, 9600, 7000), line(0, 4000, 9600, 4000), line(0, 0, 0, 4000),
    word('거실', 2500, 2000), word('6000', 2800, 100, 400), word('CH=2400', 2500, 1600), note('침실 1\\PCH=2400', 7800, 2200),
    // 주방(ㄴ자): 이름은 블록의 속성이고, 더 큰 글자의 번호 속성과 숫자가 함께 있다
    line(0, 4000, 0, 6000), line(0, 6000, 3000, 6000), line(3000, 6000, 3000, 7000), line(3000, 7000, 9600, 7000),
    insert('TAG', 2000, 5000, { attribs: [attrib('ROOM_NO', 'R-03', 2000, 5000, 400), attrib('ROOM_NAME', '주방', 2000, 4600, 200)] as never }), word('3600', 4500, 5000, 500),
    // 드레스룸: 기둥 600 × 600 안의 글자는 방의 것이 아니다
    box(7500, 5200, 600, 600), word('기둥', 7520, 5400, 260), word('드레스룸', 8200, 6300, 200),
    // 벽 하나가 반원인 방(이름 없음)
    line(-3000, 0, 0, 0), line(0, 4000, -3000, 4000), arc(-3000, 2000, 2000, PI / 2, PI * 1.5), word('12.5㎡', -1500, 2000),
    // 방 안의 방
    box(10000, 0, 10000, 10000), box(12000, 2000, 3000, 2000), word('화장실', 12800, 2800, 400), word('홀', 17000, 7000, 300),
    // 문으로 닫힌 방: 문짝과 문이 도는 호
    line(21000, 0, 24000, 0), line(24000, 0, 24000, 1000), line(24000, 1900, 24000, 3000), line(24000, 3000, 21000, 3000), line(21000, 3000, 21000, 0),
    line(24000, 1000, 24900, 1000), arc(24000, 1000, 900, 0, PI / 2), word('현관', 22000, 1500),
    // 열린 방: 오른쪽 벽에 문이 없다
    line(26000, 0, 29000, 0), line(29000, 0, 29000, 1000), line(29000, 1900, 29000, 3000), line(29000, 3000, 26000, 3000), line(26000, 3000, 26000, 0), word('창고', 27000, 2000),
  ];
}
export const drawHouse = (d: CadDocument, sp = MODEL_SPACE): void => {
  define(d, 'TAG', []);
  put(d, sp, ...house());
};

export interface Home extends RealApp {
  rooms: Rooms;
  /** 내려받은 파일들(이름과 글) */
  files: { name: string; blob: Blob }[];
}
const msgOf = (doc: CadDocument, sp = MODEL_SPACE) => {
  const s = buildSpace(doc, sp, { text });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};

/** 앱을 연다. x를 주면 블록 P에 외부 참조로 잇는다. 보이는 네모는 가운데 mid에서 half만큼 */
export async function open(prep: (d: CadDocument) => void, { mid = { x: 12000, y: 4000 }, half = 20000, x, later = false }: { mid?: Pt; half?: number; x?: CadDocument; later?: boolean } = {}): Promise<Home> {
  const h = makeApp((d) => {
    d.header.set('$LUPREC', 1 as never);
    d.header.set('$INSUNITS', 4 as never);
    prep(d);
  });
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  // 고친 글도 처음 장면과 같은 글꼴로 그린다
  Object.assign(h.app, { text });
  const root = document.createElement('div');
  root.id = 'app';
  const el = document.createElement('div');
  root.append(el);
  document.body.append(root);
  (h.app.view as unknown as { el: HTMLElement }).el = el;
  // 가짜 화면은 800 × 600, 보이는 네모의 왼쪽 위가 원점
  let seen: [number, number, number, number] = [mid.x - half, mid.y - half * 0.75, mid.x + half, mid.y + half * 0.75];
  h.view.visibleWorld = () => seen;
  h.view.pixelSize = () => (seen[2] - seen[0]) / 800;
  h.view.worldToScreen = (a: number, b: number) => ({ x: (a - seen[0]) / h.view.pixelSize(), y: (seen[3] - b) / h.view.pixelSize() });
  (h.view as unknown as { zoomRect: (...v: number[]) => void }).zoomRect = (...v) => void (seen = [v[0]!, v[1]!, v[2]!, v[3]!]);
  registerCommands(h.app);
  Object.assign(h.app, { osnapOn: true, polarOn: true, otrackOn: true, dynOn: true });
  h.app.edits.attach(h.st);
  h.app.edits.syncLayers(h.st);
  const docs = new Map<number, CadDocument>([[1, h.doc]]);
  Object.assign(h.app.engine, { open: async () => (docs.set(50, x!), { docId: 50, doc: x, model: msgOf(x!) }), build: async (d: number, sp: string) => msgOf(docs.get(d)!, sp) });
  for (const sp of [MODEL_SPACE, PAPER_SPACE]) h.st.addScene(renderer, msgOf(h.doc, sp) as never, sp);
  const files: Home['files'] = [];
  const blobs = new Map<string, Blob>();
  Object.assign(URL, { createObjectURL: (b: Blob) => (blobs.set(`blob:${blobs.size}`, b), `blob:${blobs.size - 1}`), revokeObjectURL: () => {} });
  root.ownerDocument.addEventListener('click', (ev) => {
    const a = ev.target as HTMLAnchorElement;
    if (!a.download || !blobs.has(a.href)) return;
    // jsdom은 주소로 옮겨 가지 못한다
    ev.preventDefault();
    files.push({ name: a.download, blob: blobs.get(a.href)! });
  });
  const { roomsOf } = await import('../../src/app/roomcmd');
  const home = { ...h, rooms: roomsOf(h.app), files };
  if (x && !later) await link(home);
  return home;
}

/** 외부 참조를 잇는다 */
export async function link(h: Home): Promise<void> {
  await linkXrefFiles(h.app, [{ name: 'p.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
  h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
  expandXrefBounds(h.app, h.st);
  h.app.resetPicker(h.st, MODEL_SPACE);
}
export const xrefBlock = (d: CadDocument): void => {
  define(d, 'P', []);
  Object.assign(d.blocks.get('P')!, { flags: 4, xrefPath: 'p.dxf' });
};
export const newDoc = (prep: (d: CadDocument) => void): CadDocument => {
  const d = createNewDocument('metric');
  prep(d);
  return d;
};

const mouse = (more: object = {}) => ({ pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0, ...more }) as PointerEvent;
/** 명령을 시작하고 물음이 뜰 때까지 */
export async function start(h: Home, arg?: string): Promise<void> {
  void h.app.run('ROOMAREAS', arg);
  await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
}
/** 끝나는 명령을 돌리고 새로 나온 줄 */
export async function run(h: Home, name: string, arg?: string): Promise<string[]> {
  const from = h.out().length;
  await h.app.run(name, arg);
  await settle();
  return h.out().slice(from);
}
export async function press(h: Home, p: Pt, more: object = {}): Promise<string[]> {
  const from = h.out().length;
  h.view.events.move!(p, p, mouse(more));
  h.view.events.click!(p, p, mouse(more));
  await settle();
  return h.out().slice(from);
}
export const bytesOf = (b: Blob): Promise<Uint8Array> =>
  new Promise((ok, no) => {
    const f = new FileReader();
    f.onload = () => ok(new Uint8Array(f.result as ArrayBuffer));
    f.onerror = no;
    f.readAsArrayBuffer(b);
  });
export const listOf = (h: Home, st: DocState = h.st): RoomList => h.rooms.list(st);
/** 목록의 줄: 이름, ㎡와 m로 소수 넷째 자리까지 */
export const seen = (h: Home): string[] => listOf(h).rooms.map((r) => `${r.name}|${(r.a / 1e6).toFixed(4)}|${(r.per / 1e3).toFixed(4)}|${r.state}`);
export const want = (list: Answer[], state = 'ok'): string[] => list.map((r) => `${r.name}|${(r.a / 1e6).toFixed(4)}|${(r.per / 1e3).toFixed(4)}|${state}`);
export async function edit(h: Home, ops: EditOp[], sp = MODEL_SPACE): Promise<void> {
  h.st.session.commit({ label: 'TEST', ops: ops.map((o) => (o.kind === 'add' || o.kind === 'modify' || o.kind === 'remove' ? { ...o, block: sp } : o)) });
  await fresh(h);
}
export const fresh = (h: Home): Promise<void> => h.rooms.fresh(listOf(h));
export const panel = (): HTMLElement => document.querySelector('.rm-panel')!;
