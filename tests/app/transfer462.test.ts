// @vitest-environment jsdom
/**
 * 462차 (A) 창↔워커 큰 자료 복제·옮김 감사(NC 340·STEP 351·SKP 354차와 같은 주제 — 공통 기준 topic-nc340). 표는 docs/CHANGELOG.md 462차 절.
 * 진짜 App(가짜 화면·명령행·글꼴)·진짜 EngineClient와 진짜 엔진 워커 처리기(engine.worker.ts — 처리기를 직접 부름)를 가짜 Worker 다리로 잇는다.
 * 다리는 양쪽 postMessage(msg, transfer)를 structuredClone(msg, { transfer })으로 건넨다 — 옮긴 버퍼는 보낸 쪽에서 떼어져 byteLength 0(브라우저와 같음),
 * 옮김 목록에 보기(view)·겹친 버퍼가 들면 DataCloneError. 건네기 전에 메시지 안 ArrayBuffer·형식 배열을 모두 훑어 옮긴 바이트와 복제된 바이트(옮김 목록 밖 버퍼 —
 * 보기는 그 버퍼 전체)를 센다. 큰 버퍼는 만들지 않고 작은 자료로 비율만 본다(저부하).
 *  가) 도면 열기(App.openFile): 파일 바이트는 옮기고(복제 0) 보낸 버퍼는 떼어진다 — 장면·미리 보기는 옮기고 진행 알림에 큰 자료 0(⑤)
 *  나) 여러 파일 읽기(readDrawingFile 셋 — 디자인센터·도면층 변환기 길): 파일마다 옮김, 같은 File을 다시 읽어도 처음과 같다(②)
 *  다) SHX 글꼴 등록(addShxFonts): 사본 버퍼를 옮긴다(462차 ① 고침 — 전에는 사본을 또 복제해 순간 세 벌), 메인 원본은 그대로 메인 글꼴 판이 쓴다(②)
 *  라) 저장(save): 워커가 저장 바이트를 옮긴다 — 메인 결과는 그 길이 그대로
 *  마) 큰 편집(256개 넘게 — editEncoded): 부호화 버퍼는 옮기고 메인 작업 버퍼는 다음 큰 편집에 다시 쓴다, 작은 편집은 버퍼 0
 *  바) 메인 문서를 넘기는 두 길(adopt·replace)은 옮김 0 — 메인이 그 문서를 계속 쓴다(표의 「복제가 맞음」)
 *  모든 길: 옮김 목록은 ArrayBuffer만·겹침 0(NC 340 꼴), 옮김 목록 밖 버퍼 복제는 표의 「복제가 맞음」 갈래뿐(①), 같은 버퍼를 두 메시지가 복제 0(③)
 *  사) 정적 표: src postMessage( 6줄·new Worker 2파일(765차에 PDF 밑그림의 스냅 읽기 워커를 더함), 보내기 자리(메인 12·워커 17)마다 옮김 목록 유무가 표와 같다 — 새 자리는 판정과 함께 표에
 * 462차 고치기 전에는 사)가 shx(옮김 목록 없음)로 실패했다(가)~바)는 그 실행에서 다리가 self를 다른 객체로 바꿔 워커를 띄우지 못해 셈 전에 멈춤 — 시험 흠, 고침).
 * 어긴 것은 목록 전체를 메시지로 낸다. 가짜 전역(postMessage·Worker)은 시험마다 되돌린다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocState } from '../../src/app/docstate';
import { readDrawingFile } from '../../src/app/drawingfiles';
import { addShxFonts } from '../../src/app/shxfonts';
import { MODEL_SPACE, entityDefaults, type LineEntity } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import type { EditOp } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/loadpreview', () => ({ LoadPreview: class { empty = true; add() {} dispose() {} } }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');

// ---------------------------------------------------------------------------
// 다리와 셈
// ---------------------------------------------------------------------------

/** 메시지 하나의 셈 */
type Note = { from: '메인' | '워커'; type: string; moved: number; cloned: number; clonedBufs: ArrayBuffer[]; bad: string[] };
const notes: Note[] = [];
/** 다리가 건넨 워커 처리기 일(끝날 때까지 기다린다) */
const jobs: Promise<void>[] = [];

const tag = (v: object): string => Object.prototype.toString.call(v);

/** 메시지 안 버퍼를 모두 훑어 옮김 목록 안(옮김)·밖(복제)으로 센다. 옮김 목록에 ArrayBuffer 아닌 것·겹친 버퍼가 있으면 bad */
function measure(from: Note['from'], m: { type: string }, transfer: readonly unknown[]): void {
  const bad: string[] = [];
  const moving = new Set<unknown>();
  for (const t of transfer) {
    if (typeof t !== 'object' || t === null || tag(t) !== '[object ArrayBuffer]') bad.push(`옮김 목록에 ArrayBuffer가 아닌 것(${typeof t === 'object' && t ? tag(t) : typeof t})`);
    else if (moving.has(t)) bad.push('옮김 목록에 같은 버퍼 두 번');
    moving.add(t);
  }
  const bufs = new Set<ArrayBuffer>();
  const seen = new Set<object>();
  const stack: unknown[] = [m];
  while (stack.length) {
    const v = stack.pop();
    if (typeof v !== 'object' || v === null || seen.has(v)) continue;
    seen.add(v);
    if (ArrayBuffer.isView(v)) bufs.add(v.buffer as ArrayBuffer);
    else if (tag(v) === '[object ArrayBuffer]') bufs.add(v as ArrayBuffer);
    else if (tag(v) === '[object Map]') for (const [k, x] of v as Map<unknown, unknown>) stack.push(k, x);
    else if (tag(v) === '[object Set]') for (const x of v as Set<unknown>) stack.push(x);
    else for (const x of Object.values(v)) stack.push(x);
  }
  let moved = 0;
  let cloned = 0;
  const clonedBufs: ArrayBuffer[] = [];
  for (const b of bufs) {
    if (moving.has(b)) moved += b.byteLength;
    else {
      cloned += b.byteLength;
      clonedBufs.push(b);
    }
  }
  notes.push({ from, type: m.type, moved, cloned, clonedBufs, bad });
}

type Handler = (ev: { data: ToWorker }) => Promise<void>;
/**
 * 워커 처리기 — vitest jsdom 환경에서 self는 전역 자체라(populateGlobal) 워커 모듈이 불러올 때 전역 onmessage에 단 것을 받아 두고,
 * 워커의 post(self.postMessage)는 전역 postMessage를 이 다리로 바꿔 끼워 받는다(self를 다른 객체로 바꾸면 메인 쪽 워커 띄우기가 실패했다)
 */
let handler: Handler | null = null;
function workerPost(m: FromWorker, transfer: Transferable[] = []): void {
  measure('워커', m, transfer);
  const data = structuredClone(m, { transfer });
  const w = BridgeWorker.last;
  queueMicrotask(() => w?.onmessage?.({ data } as MessageEvent<FromWorker>));
}

/** 엔진 워커 대신: 받은 것을 진짜 워커 처리기에 건넨다 */
class BridgeWorker {
  static last: BridgeWorker | null = null;
  onmessage: ((ev: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: MessageEvent) => void) | null = null;
  constructor() {
    BridgeWorker.last = this;
  }
  postMessage(m: ToWorker, transfer: Transferable[] = []): void {
    measure('메인', m, transfer);
    const data = structuredClone(m, { transfer });
    queueMicrotask(() => void jobs.push(handler!({ data })));
  }
  terminate(): void {}
}

/** 다리에 걸린 처리기 일과 그 응답이 끝날 때까지 */
async function drain(): Promise<void> {
  await settle();
  await Promise.all(jobs);
  await settle();
}

/**
 * 옮김 목록 밖 버퍼 복제가 맞는 갈래(보낸 쪽이 그 자료를 계속 쓴다 — 표의 「둠」): 워커 문서 껍데기·부호화하지 못한 묶음(워커가 문서를 씀),
 * 메인 문서를 워커에 넘김·다시 맞춤(메인이 문서를 씀)
 */
const CLONE_OK: ReadonlySet<string> = new Set(['document', 'docpart', 'adopt', 'replace']);

/** 모든 메시지: 옮김 목록 꼴·① 복제·③ 같은 버퍼 두 번 복제·⑤ 진행 알림에 큰 자료 */
function verdict(): string[] {
  const fails: string[] = [];
  const owner = new Map<ArrayBuffer, string>();
  for (const [i, n] of notes.entries()) {
    const who = `${n.from} ${n.type}#${i}`;
    for (const b of n.bad) fails.push(`${who}: ${b}`);
    if (n.type === 'progress' && n.moved + n.cloned > 0) fails.push(`⑤ ${who}: 진행 알림에 버퍼 ${n.moved + n.cloned} B`);
    if (!CLONE_OK.has(n.type) && n.cloned > 0) fails.push(`① ${who}: 옮김 목록 밖 버퍼 ${n.cloned} B 복제`);
    for (const b of n.clonedBufs) {
      const first = owner.get(b);
      if (first) fails.push(`③ ${who}: ${first}이(가) 복제한 버퍼를 또 복제(${b.byteLength} B)`);
      else owner.set(b, who);
    }
  }
  return fails;
}

const brief = (n: Note): string => `${n.from} ${n.type} 옮김 ${n.moved}·복제 ${n.cloned}`;
const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;

/** 선 n개 DXF 파일 바이트(부를 때마다 새 버퍼) */
function dxfBytes(n: number): ArrayBuffer {
  const doc = createNewDocument('metric');
  const ms = doc.blocks.get(MODEL_SPACE)!;
  for (let i = 0; i < n; i++) {
    const e: LineEntity = { ...entityDefaults(), type: 'LINE', handle: (0x10000 + i).toString(16).toUpperCase(), start: { x: i, y: 0, z: 0 }, end: { x: i, y: 10, z: 0 } };
    ms.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  }
  const r = writeDxf(doc, { version: 'AC1032' as never });
  return r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) as ArrayBuffer;
}

/** 도형 하나짜리 SHX(shapes) — 해석되는 가장 작은 꼴(storagefail400 꼴) */
function tinyShx(): Uint8Array {
  const head = Array.from('AutoCAD-86 shapes 1.0\r\n', (c) => c.charCodeAt(0));
  return new Uint8Array([...head, 0x1a, 0, 0, 0, 0, 1, 0, 65, 0, 3, 0, 0x41, 0, 0]);
}

beforeAll(async () => {
  // 워커 모듈은 한 번만 평가된다 — 전역(self)에 단 처리기를 받아 두고 전역 자리는 비운다
  await import('../../src/worker/engine.worker');
  const scope = globalThis as unknown as { onmessage: Handler | null; onmessageerror: unknown };
  handler = scope.onmessage;
  scope.onmessage = null;
  scope.onmessageerror = null;
  if (!handler) throw new Error('워커 모듈이 전역 onmessage에 처리기를 달지 않음 — 다리를 다시 본다');
  // 열기 뒤 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/drawingfiles')]);
  // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(progress461 꼴)
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
});

beforeEach(() => {
  vi.stubGlobal('postMessage', workerPost);
  vi.stubGlobal('Worker', BridgeWorker);
  notes.length = 0;
  jobs.length = 0;
});

afterEach(async () => {
  await drain();
  vi.unstubAllGlobals();
  BridgeWorker.last = null;
  document.body.replaceChildren();
});

afterAll(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 가)~바) 길마다
// ---------------------------------------------------------------------------

describe('462차 (A) 창↔워커 옮김 — 길마다 ①②③⑤', () => {
  it('가) 도면 열기(App.openFile): 파일 바이트는 옮기고(복제 0) 보낸 버퍼는 떼어진다 — 장면·미리 보기는 옮기고 진행 알림에 큰 자료 0', async () => {
    const h = makeApp();
    const buf = dxfBytes(300);
    const size = buf.byteLength;
    const st = await h.app.openFile('a462.dxf', buf);
    const fails: string[] = [];
    if (!st) fails.push('전제: 열기가 문서로 끝나지 않음');
    else if (st.doc.entityIndex.size < 300) fails.push(`전제: 객체 ${st.doc.entityIndex.size}(바람 300 넘게)`);
    if (buf.byteLength !== 0) fails.push(`② 보낸 파일 버퍼가 떼어지지 않음(${buf.byteLength} B — 옮기지 않고 복제)`);
    const open = notes.filter((n) => n.type === 'open');
    if (open.length !== 1 || open[0]!.moved !== size || open[0]!.cloned !== 0) fails.push(`① 열기: ${open.map(brief).join(' / ')}(바람 옮김 ${size}·복제 0)`);
    if (!notes.some((n) => n.type === 'scene' && n.moved > 0)) fails.push('전제: 옮긴 장면 없음');
    if (!notes.some((n) => n.type === 'progress')) fails.push('전제: 진행 알림 없음');
    fails.push(...verdict());
    expect(fails, report(fails)).toEqual([]);
  });

  it('나) 여러 파일 읽기(readDrawingFile 셋): 파일마다 옮기고 복제 0 — 같은 File을 다시 읽어도 처음과 같다(앞 버퍼를 다시 쓰지 않음)', async () => {
    const h = makeApp();
    // 고른 파일 흉내 — jsdom File에는 arrayBuffer가 없다. 브라우저 File처럼 읽을 때마다 새 버퍼
    const picked = (name: string, bytes: ArrayBuffer): File => ({ name, size: bytes.byteLength, arrayBuffer: async () => bytes.slice(0) }) as unknown as File;
    const files = [1, 2, 3].map((k) => picked(`m${k}-462.dxf`, dxfBytes(40 * k)));
    const got: number[] = [];
    for (const [i, f] of files.entries()) got.push((await readDrawingFile(h.app, f, i, files.length)).doc.entityIndex.size);
    const again = (await readDrawingFile(h.app, files[0]!, 0, 1)).doc.entityIndex.size;
    const fails: string[] = [];
    if (got.length !== 3 || got.some((n, k) => n < 40 * (k + 1))) fails.push(`전제: 읽은 객체 ${got.join()}(바람 40·80·120개 넘게)`);
    if (again !== got[0]) fails.push(`② 같은 File을 다시 읽은 객체 ${again}(처음 ${got[0]})`);
    const open = notes.filter((n) => n.type === 'open');
    const want = [...files.map((f) => f.size), files[0]!.size];
    if (open.map((n) => n.moved).join() !== want.join() || open.some((n) => n.cloned !== 0)) fails.push(`① 열기: ${open.map(brief).join(' / ')}(바람 옮김 ${want.join()}·복제 0)`);
    fails.push(...verdict());
    expect(fails, report(fails)).toEqual([]);
  });

  it('다) SHX 글꼴 등록(addShxFonts): 사본 버퍼를 옮긴다(복제 0) — 메인 원본은 떼어지지 않고 메인 글꼴 판이 쓴다', async () => {
    const h = makeApp();
    // 글꼴 등록 뒤 열린 도면마다 다시 그린다 — 문서 없는 앱으로(다시 그리기는 이 시험 밖)
    h.app.docs.length = 0;
    h.app.active = null;
    const files = ['a462.shx', 'b462.shx'].map((name) => ({ name, data: tinyShx() }));
    const sizes = files.map((f) => f.data.byteLength);
    const n = await addShxFonts(h.app, files, false);
    await drain();
    const fails: string[] = [];
    if (n !== 2) fails.push(`전제: 등록한 글꼴 ${n}(바람 2)`);
    const total = sizes.reduce((a, b) => a + b, 0);
    const shx = notes.filter((x) => x.type === 'shx');
    if (shx.length !== 1 || shx[0]!.cloned !== 0 || shx[0]!.moved !== total) fails.push(`① SHX: ${shx.map(brief).join(' / ')}(바람 옮김 ${total}·복제 0 — 사본을 또 복제하면 순간 세 벌)`);
    for (const [i, f] of files.entries()) if (f.data.byteLength !== sizes[i]) fails.push(`② 메인 원본 ${f.name}이 떼어짐(${f.data.byteLength} B)`);
    for (const f of files) if (!h.app.text.shx?.has(f.name)) fails.push(`② 메인 글꼴 판에 ${f.name} 없음`);
    fails.push(...verdict());
    expect(fails, report(fails)).toEqual([]);
  });

  it('라) 저장(engine.save): 워커가 저장 바이트를 옮긴다 — 메인 결과는 그 길이 그대로', async () => {
    const h = makeApp();
    const st = await h.app.openFile('s462.dxf', dxfBytes(50));
    const fails: string[] = [];
    if (!st) fails.push('전제: 열기가 문서로 끝나지 않음');
    else {
      const res = await h.app.engine.save(st.docId, 'dxf', 'AC1032');
      const saved = notes.filter((n) => n.type === 'saved');
      if (res.data.byteLength === 0) fails.push('전제: 저장 바이트 0');
      if (saved.length !== 1 || saved[0]!.cloned !== 0 || saved[0]!.moved !== res.data.byteLength) fails.push(`① 저장: ${saved.map(brief).join(' / ')}(바람 옮김 ${res.data.byteLength}·복제 0)`);
    }
    fails.push(...verdict());
    expect(fails, report(fails)).toEqual([]);
  });

  it('마) 큰 편집(256개 넘게 — editEncoded): 부호화 버퍼는 옮기고 메인 작업 버퍼는 다음 큰 편집에 다시 쓴다 — 작은 편집은 버퍼 0', async () => {
    const h = makeApp();
    const st = await h.app.openFile('e462.dxf', dxfBytes(20));
    const fails: string[] = [];
    if (!st) fails.push('전제: 열기가 문서로 끝나지 않음');
    else {
      const ops = (n: number): EditOp[] => Array.from({ length: n }, () => ({ kind: 'header', name: '$CLAYER', before: '0', after: '0' }) as EditOp);
      h.app.engine.edit(st.docId, ops(300));
      h.app.engine.edit(st.docId, ops(300));
      h.app.engine.edit(st.docId, ops(3));
      await drain();
      const enc = notes.filter((n) => n.type === 'editEncoded');
      if (enc.length !== 2 || enc.some((n) => n.cloned !== 0 || n.moved === 0)) fails.push(`① 큰 편집: ${enc.map(brief).join(' / ')}(바람 둘 — 옮김 있음·복제 0, 둘째는 같은 작업 버퍼로)`);
      const small = notes.filter((n) => n.type === 'edit');
      if (small.length !== 1 || small[0]!.moved + small[0]!.cloned !== 0) fails.push(`작은 편집: ${small.map(brief).join(' / ')}(바람 하나·버퍼 0)`);
      if (notes.some((n) => n.type === 'editFailed')) fails.push('워커가 편집을 적용하지 못함');
    }
    fails.push(...verdict());
    expect(fails, report(fails)).toEqual([]);
  });

  it('바) 메인 문서를 넘기는 두 길(adopt·replace)은 옮김 0 — 메인이 그 문서를 계속 쓴다(복제가 맞음)', async () => {
    const h = makeApp();
    const res = await h.app.engine.adopt('n462.dxf', createNewDocument('metric'));
    h.app.engine.replace(res.docId, res.doc);
    await drain();
    const fails: string[] = [];
    const sent = notes.filter((n) => n.type === 'adopt' || n.type === 'replace');
    if (sent.map((n) => n.type).join() !== 'adopt,replace' || sent.some((n) => n.moved !== 0)) fails.push(`메인 문서 넘김: ${sent.map(brief).join(' / ')}(바람 adopt·replace — 옮김 0)`);
    if (!res.doc.blocks.has(MODEL_SPACE)) fails.push('② 넘긴 뒤 메인 문서에 모형 공간 없음');
    fails.push(...verdict());
    expect(fails, report(fails)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 사) 정적 표
// ---------------------------------------------------------------------------

/** 메시지 글 `{ type: 'x', … }`마다 옮김 목록 인자가 뒤따르는지(중괄호 짝을 세어 메시지 끝을 찾고 그 뒤가 쉼표인지) */
function sites(src: string, head: RegExp): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(head)) {
    let i = m.index! + m[0].lastIndexOf('{');
    let depth = 0;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    out.push(`${m[1]}:${src.slice(i + 1).trimStart().startsWith(',') ? '옮김' : '없음'}`);
  }
  return out.sort();
}
const table = (t: Readonly<Record<string, number>>): string[] => Object.entries(t).flatMap(([k, n]) => Array.from({ length: n }, () => k)).sort();

/** 메인 → 워커 보내기 자리(engine.ts) — 462차 표 */
const MAIN: Readonly<Record<string, number>> = {
  'init:없음': 1, // 글꼴 주소
  'open:옮김': 1, // 파일 바이트 — 부르는 곳 모두 새 버퍼
  'adopt:없음': 1, // 메인 문서(객체 나무 — 메인이 씀)
  'hide:없음': 1, // 핸들 글
  'images:없음': 1, // 그림 열쇠·쪽 크기
  'shx:옮김': 1, // SHX 사본 버퍼(462차 — 원본은 메인 글꼴 판이 씀)
  'editEncoded:옮김': 1, // 부호화 버퍼(작업 버퍼와 따로)
  'edit:없음': 1, // 작은 편집 — 버퍼 없음
  'replace:없음': 1, // 메인 문서(메인이 씀)
  'close:없음': 1,
  'save:없음': 1, // 요청 — 결과는 워커가 옮김
  'build:없음': 1, // 요청 — 장면은 워커가 옮김
  'batch:옮김': 1, // 파일 바이트(여러 도면 바꾸기 — 도면마다 새로 읽은 버퍼, 790차)
  'check:옮김': 2, // 파일 바이트(여러 도면 점검 — 도면마다 새로 읽은 버퍼: 셈과 그림, 793차)
  'needs:옮김': 1, // 파일 바이트(보낼 묶음 — 도면마다 새로 읽은 버퍼, 795차)
  'pack:옮김': 1, // 보낼 도면과 참조들의 바이트(보낼 묶음 — 도면마다 새로 읽은 버퍼, 795차)
  'takeoff:옮김': 1, // 파일 바이트(여러 도면 수량 — 도면마다 새로 읽은 버퍼, 794차)
  'titles:옮김': 1, // 파일 바이트(표제란 읽기 — 도면마다 새로 읽은 버퍼, 792차)와 틀이 든 참조들의 바이트(800차)
  'words:옮김': 1, // 파일 바이트(두 말 도면 — 도면마다 새로 읽은 버퍼, 800차)
  'diff:옮김': 2, // 두 파일의 바이트(여러 도면 비교 — 짝마다 새로 읽은 버퍼: 셈과 그림, 791차)
  'revise:옮김': 1, // 두 파일의 바이트(개정 표시 — 짝마다 새로 읽은 버퍼, 806차)
  'sheetlike:없음': 1, // 요청 — 집은 테두리의 귀(798차)
  'modelsheets:없음': 1, // 요청 — 열린 도면의 번호와 이은 참조의 번호(797차)
  'sheetparts:없음': 1, // 고른 도면의 차례
  'sheetcut:없음': 1, // 요청 — 바이트는 워커가 옮김
  'sheetlayouts:없음': 1, // 요청 — 바이트는 워커가 옮김
  'paper:없음': 1, // 표의 글 — 버퍼 없음
  'convert:옮김': 1, // 파일 바이트(DWG 버전 변환 쪽 — 부르는 곳이 변환할 때마다 새로 읽은 버퍼)
};
/** 워커 → 메인 보내기 자리(engine.worker.ts post) — 462차 표 */
const WORKER: Readonly<Record<string, number>> = {
  'sheetlike:없음': 1, // 같은 틀이 놓인 자리의 귀들(버퍼 없음, 798차)
  'modelsheets:없음': 1, // 찾은 도면들의 귀와 글(버퍼 없음, 797차)
  'sheetparts:없음': 1, // 도면마다 드는 것의 수(버퍼 없음)
  'sheetcut:없음': 1, // 다시 읽어 보니 달라 내지 않은 결과
  'sheetcut:옮김': 1, // 나눈 도면이나 배치를 더한 도면의 바이트
  'needed:없음': 1, // 참조 · 그림 · 글꼴의 이름과 표제란의 글(버퍼 없음, 795차)
  'packed:옮김': 1, // 만든 도면과 PDF로 그릴 사본의 바이트(795차)
  'tallied:없음': 1, // 갈래마다 묶은 수와 이름(버퍼 없음, 794차)
  'progress:없음': 20, // 806차 +2: 두 도면 읽기 몫과 비교의 몫. 단계·몫(⑤) + 변환 읽기 몫·쓰기 시작 + 여러 도면 바꾸기의 같은 둘(790차) + 두 파일 읽기 몫·견주기 시작(791차) + 표제란 읽기 몫·다시 읽어 확인하는 몫(792차) + 점검할 도면 읽기 몫(793차) + 수량을 셀 도면 읽기 몫(794차) + 보낼 도면 읽기 몫과 만드는 몫(795차)
  'checked:없음': 1, // 점검한 것들 — 글과 상자의 수(버퍼 없음, 793차)
  'marked:옮김': 1, // 구름과 번호를 놓은 그림들의 표시 목록·묶은 상자(793차)
  'worded:없음': 1, // 뽑은 글들(버퍼 없음, 800차)
  'titled:없음': 1, // 표제란의 줄들 — 글(버퍼 없음, 792차)
  'diffed:없음': 2, // 견준 결과 — 줄마다의 글과 수(버퍼 없음)
  'revised:없음': 2, // 개정 표시: 읽다 잃은 것 · 다시 읽어 보니 달라 내지 않은 것(버퍼 없음, 806차)
  'revised:옮김': 2, // 808차 +1: 미리 본 것에 붙인 그림의 선(물었을 때만 — 없으면 빈 목록). // 구름과 줄을 넣은 도면의 바이트(806차)
  'sheets:옮김': 1, // 종이에 놓을 그림들의 표시 목록·묶은 상자
  'paper:옮김': 1, // 표를 놓은 쪽들의 장면
  'batched:없음': 2, // 바뀔 글만 본 결과, 다시 읽어 보니 달라 내지 않은 결과(792차) — 버퍼 없음
  'batched:옮김': 1, // 바꿔 쓴 바이트
  'partial:옮김': 1, // 미리 보기 표시 목록
  'scene:옮김': 3, // 표시 목록·묶은 상자
  'document:옮김': 1, // 큰 블록·비도형 객체 부호화 버퍼(껍데기는 복제 — 워커가 문서를 씀)
  'docpart:옮김': 1,
  'editFailed:없음': 1,
  'error:없음': 12, // 806차 +1: 개정 표시의 쓰기 실패. + 집는 사이 도면을 고침(798차) + 변환 쓰기 실패(code write) + 여러 도면 바꾸기의 쓰기 실패 + 보낼 도면의 쓰기 실패(795차) + 찾은 뒤 도면을 고침 둘 · 나누기의 쓰기 실패(797차)
  'saved:옮김': 1, // 저장 바이트
  'converted:옮김': 1, // 변환 바이트
};
/** src에서 postMessage( 줄(주석 밖) — 파일마다 */
const POST_LINES: Readonly<Record<string, number>> = {
  'src/app/engine.ts': 2,
  'src/app/pdfsnaps.ts': 1, // PDF 바이트 — 옮기지 않음(메인이 그 쪽을 다시 그릴 때 씀 — 복제가 맞음, 쪽마다 한 번)
  'src/app/pwa-app.ts': 1,
  'src/worker/engine.worker.ts': 1,
  'src/worker/pdfsnap.worker.ts': 1, // 읽은 조각의 배열 — 모두 옮김
};

describe('462차 (A) 사) 보내기 자리 정적 표', () => {
  it('src postMessage( 6줄·new Worker 2파일, 메인 30·워커 64자리의 옮김 목록 유무가 표와 같다 — 옮김 목록을 instanceof로 만들지 않고 창 message 듣개 0', () => {
    const fails: string[] = [];
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) ? [p] : [];
      });
    const posts: Record<string, number> = {};
    const workers: string[] = [];
    let listens = 0;
    for (const f of walk(join(ROOT, 'src'))) {
      const text = readFileSync(f, 'utf8');
      const n = text.split('\n').filter((l) => !/^\s*(\*|\/\/)/.test(l) && l.includes('postMessage(')).length;
      if (n) posts[rel(f)] = n;
      if (text.includes('new Worker(')) workers.push(rel(f));
      listens += text.split("addEventListener('message'").length - 1;
    }
    if (JSON.stringify(Object.entries(posts).sort()) !== JSON.stringify(Object.entries(POST_LINES).sort())) fails.push(`postMessage( 줄 ${JSON.stringify(posts)}(표 ${JSON.stringify(POST_LINES)}) — 새 자리는 옮김 목록을 판정해 표에`);
    if (workers.join() !== 'src/app/engine.ts,src/app/pdfsnaps.ts') fails.push(`new Worker 파일 ${workers.join()}(표 src/app/engine.ts,src/app/pdfsnaps.ts)`);
    if (listens !== 0) fails.push(`창 message 듣개 ${listens}(표 0 — 다른 창 배열이 닿으면 옮김 목록 판정을 다시 본다)`);
    const engine = readFileSync(join(ROOT, 'src/app/engine.ts'), 'utf8');
    const worker = readFileSync(join(ROOT, 'src/worker/engine.worker.ts'), 'utf8');
    const main = sites(engine, /(?:send|post|request|postMessage)\((?:id, \{[^}]*\}, )?\{ type: '([a-zA-Z]+)'/g);
    const back = sites(worker, /post\(\{ type: '([a-zA-Z]+)'/g);
    if (main.join() !== table(MAIN).join()) fails.push(`메인 보내기 ${main.join(' ')}(표 ${table(MAIN).join(' ')})`);
    if (back.join() !== table(WORKER).join()) fails.push(`워커 보내기 ${back.join(' ')}(표 ${table(WORKER).join(' ')})`);
    // 옮김 목록을 만드는 곳(엔진 두 파일 전체·encodedTransfer·transferables 몸)은 모두 손으로(.buffer·[data]) — instanceof 가름 0
    const body = (f: string, name: string): string => {
      const t = readFileSync(join(ROOT, f), 'utf8');
      const at = t.indexOf(`export function ${name}(`);
      if (at < 0) fails.push(`${f}: ${name} 없음 — 옮김 목록 만드는 곳을 표에서 다시 본다`);
      return at < 0 ? '' : t.slice(at, t.indexOf('\n}', at));
    };
    const lists: [string, string][] = [
      ['src/app/engine.ts', engine],
      ['src/worker/engine.worker.ts', worker],
      ['src/worker/codec.ts encodedTransfer', body('src/worker/codec.ts', 'encodedTransfer')],
      ['src/render/displaylist.ts transferables', body('src/render/displaylist.ts', 'transferables')],
    ];
    for (const [f, t] of lists) if (/instanceof (?:Uint8Array|ArrayBuffer)/.test(t)) fails.push(`${f}: 옮김 목록을 instanceof로 가름 — 다른 창 배열을 놓친다(ArrayBuffer.isView로)`);
    expect(fails, report(fails)).toEqual([]);
  });
});
