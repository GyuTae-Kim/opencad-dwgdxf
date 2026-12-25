/** 795차: 보낼 묶음 만들기(SENDSET)의 셈 — 참조를 결합하거나 함께 넣은 묶음, 새 이름, 지우기, 목록, 다시 읽어 견주기. 답은 도면을 지은 수에서 손으로 낸다 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { packDrawing, readNeeds } from '../src/edit/batch/pack';
import { checkPacked } from '../src/edit/batch/packcheck';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
import { EngineError } from '../src/app/engine';
import { type SendEngine, SendSet, nameBy, safeName } from '../src/app/sendset';
import type { FromWorker, ToWorker } from '../src/worker/protocol';

const pt = (x: number, y: number) => ({ x, y, z: 0 });
/** 도면 하나를 짓는다. 핸들은 차례로 */
function drawing() {
  const doc = createNewDocument('metric');
  let n = 0xa00;
  const h = (): string => (n++).toString(16).toUpperCase();
  const add = (space: string, e: object): Entity => {
    const b = doc.blocks.get(space)!;
    const x = { ...entityDefaults(), layer: '0', ...e, handle: h(), owner: b.recordHandle } as Entity;
    b.entities.push(x);
    doc.entityIndex.set(x.handle, x);
    return x;
  };
  const layer = (name: string, aci: number, off = false): void => void doc.layers.set(tableKey(name), { ...doc.layers.get('0')!, name, handle: h(), color: { aci }, off });
  const block = (name: string, list: object[], more: object = {}): void => {
    const rec = h();
    doc.blocks.set(tableKey(name), { name, handle: h(), recordHandle: rec, basePoint: pt(0, 0), flags: 0, entities: [], ...more } as never);
    doc.blockRecords.set(tableKey(name), { name, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true } as never);
    for (const e of list) add(tableKey(name), e);
  };
  const xref = (name: string, xrefPath: string): void => block(name, [], { flags: 4 | 32, xrefPath });
  return { doc, add, layer, block, xref, h };
}
const line = (x: number, y: number, layer = '0') => ({ type: 'LINE', layer, start: pt(x, y), end: pt(x + 10, y) });
const ins = (block: string, x: number, y: number, scale = 1) => ({ type: 'INSERT', block, insert: pt(x, y), scale: { x: scale, y: scale, z: scale }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] as object[] });
const attrib = (h: string, tag: string, text: string) => ({ ...entityDefaults(), type: 'ATTRIB', handle: h, layer: '0', tag, text, attFlags: 0, insert: pt(0, 0), height: 3, rotation: 0, style: 'Standard', halign: 0, valign: 0, widthFactor: 1, oblique: 0, generation: 0 });

const bytes = (doc: CadDocument): ArrayBuffer => ((d) => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer)(writeDwg(doc, { version: 'AC1032' }).data);
const file = (folder: string, name: string, data: ArrayBuffer) => ({ folder, name, size: data.byteLength, arrayBuffer: async () => data.slice(0) });

/** 배경: 그리드를 다시 참조한다. 시트 둘은 배경을 깐다. 시트 1은 배경의 벽을 끄고 색을 바꿔 두었고, 그리드도 바로 참조한다 */
function files(no1 = 'A-101', no2 = 'A-102') {
  const grid = drawing();
  grid.layer('축', 3);
  grid.add(MODEL_SPACE, line(0, 0, '축'));
  const back = drawing();
  back.layer('벽', 2);
  back.block('문', [line(1, 1)]);
  back.xref('그리드', '그리드.dwg');
  for (const e of [line(5, 5, '벽'), ins('문', 100, 0), ins('그리드', 1000, 0)]) back.add(MODEL_SPACE, e);
  const sheet = (no: string, own: boolean): CadDocument => {
    const d = drawing();
    d.xref('배경', '..\\참조\\배경.dwg');
    if (own) {
      d.layer('배경|벽', 6, true);
      d.xref('그리드', 'C:\\Users\\kim\\참조\\그리드.dwg');
      d.layer('그리드|축', 5);
      d.add(MODEL_SPACE, ins('그리드', 0, 500));
      d.xref('없는것', '없는것.dwg');
      d.add(MODEL_SPACE, ins('없는것', 0, 0));
    }
    d.block('문', [line(7, 7), line(8, 8)]);
    d.block('안쓰는속', [line(0, 0)]);
    d.block('안쓰는것', [ins('안쓰는속', 0, 0)]);
    d.layer('안쓰는층', 1);
    d.add(MODEL_SPACE, ins('배경', 0, 0, 2));
    d.add(MODEL_SPACE, ins('문', 0, 0));
    d.block('표제란', [line(0, 0)]);
    d.add(PAPER_SPACE, { ...ins('표제란', 0, 0), attribs: [attrib(d.h(), '도면번호', no), attrib(d.h(), '도면명', '1/2층 평면도')] });
    return d.doc;
  };
  return [file('일/도면', 's1.dwg', bytes(sheet(no1, true))), file('일/도면', 's2.dwg', bytes(sheet(no2, false))), file('일/참조', '배경.dwg', bytes(back.doc)), file('일/참조', '그리드.dwg', bytes(grid.doc))];
}

let engine: SendEngine;
beforeAll(async () => {
  const posted: FromWorker[] = [];
  const self = { postMessage: (m: FromWorker) => void posted.push(m) } as unknown as { onmessage(ev: { data: ToWorker }): Promise<void> };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { configurable: true, value: self });
  await import('../src/worker/engine.worker');
  if (had) Object.defineProperty(globalThis, 'self', had);
  const ask = async <T>(m: object): Promise<T> => {
    posted.length = 0;
    await self.onmessage({ data: { id: 1, ...m } as ToWorker });
    const bad = posted.find((m) => m.type === 'error');
    if (bad?.type === 'error') throw new EngineError(bad.code, bad.message);
    return posted.at(-1) as T;
  };
  engine = {
    needs: async (name: string, data: ArrayBuffer) => (await ask<{ needs: never }>({ type: 'needs', name, data })).needs,
    pack: async (f: object, refs: object, job: object, target: unknown, flat: unknown) => ask({ type: 'pack', ...f, refs, job, target, ...(flat ? { flat } : {}) }),
    cancel: () => false,
  } as unknown as SendEngine;
});
/** 만든 묶음의 도면들을 다시 읽은 것 */
async function made(set: SendSet): Promise<Map<string, CadDocument>> {
  await set.read();
  await set.run();
  return new Map(await Promise.all(set.files.flatMap((f) => f.out).map(async (o) => [o.name, readCadFile(new Uint8Array(await o.blob.arrayBuffer()), o.name)] as const)));
}
/** 블록에서 이어지는 선들의 시작점과 도면층 상태: 「x,y 색 켜짐」 */
function lines(doc: CadDocument, key = MODEL_SPACE, x0 = 0, y0 = 0, k = 1): string[] {
  return doc.blocks.get(key)!.entities.flatMap((e) => {
    const l = doc.layers.get(tableKey(e.layer))!;
    if (e.type === 'LINE') return [`${x0 + e.start.x * k},${y0 + e.start.y * k} ${l.color.aci}${l.off ? ' 꺼짐' : ''}`];
    return e.type === 'INSERT' && !(doc.blocks.get(tableKey(e.block))!.flags & 4) ? lines(doc, tableKey(e.block), x0 + e.insert.x * k, y0 + e.insert.y * k, k * e.scale.x) : [];
  }).sort();
}

describe('보낼 묶음 만들기(795차)', () => {
  it('참조를 결합하면 바꿔 둔 도면층 상태까지 그대로 들고, 표제란으로 이름을 짓고, 쓰지 않는 것을 지우고, 못 찾은 것을 적는다', async () => {
    const set = new SendSet(engine);
    set.add(files(), [file('일', '메모.txt', new ArrayBuffer(1))]);
    Object.assign(set.options, { refs: 'bind', purge: true, rule: '{번호}_{이름}' });
    const out = await made(set);
    // 배경과 그리드는 표제란이 없어 따로 내지 않는다
    expect([...out.keys()]).toEqual(['일/도면/A-101_1_2층 평면도.dwg', '일/도면/A-102_1_2층 평면도.dwg']);
    const [one, two] = [...out.values()] as [CadDocument, CadDocument];
    // 시트 1: 배경은 두 배로 놓였고 벽은 6번 색으로 꺼져 있다. 배경 안의 그리드도 시트에서 바꾼 5번 색이다(결합하는 차례와 상관없이)
    expect(lines(one)).toEqual(['0,500 5', '10,10 6 꺼짐', '2000,0 5', '202,2 7', '7,7 7', '8,8 7']);
    expect(lines(two)).toEqual(['10,10 2', '2000,0 3', '202,2 7', '7,7 7', '8,8 7']);
    expect([...one.blocks.values()].filter((b) => b.flags & 4).map((b) => b.name)).toEqual(['없는것']);
    expect(['안쓰는것', '안쓰는속'].filter((n) => one.blocks.has(n))).toEqual([]);
    const sheet = set.sheet(set.plan(), (s) => s, () => []);
    const row = Object.fromEntries(sheet.columns.map((c, i) => [c, sheet.rows[0]![i]!]));
    expect([row['처음 파일'], row['새 파일'], row['결과'], row['결합한 외부 참조'], row['빠진 참조와 그림'], row['지운 것']]).toEqual(['일/도면/s1.dwg', '일/도면/A-101_1_2층 평면도.dwg', '완료', '배경, 그리드', '없는것.dwg', expect.stringMatching(/^블록 2, 도면층 \d/)]);
    expect(sheet.rows.map((r) => [r[0], r[2], r[3]]).slice(2)).toEqual([['일/참조/그리드.dwg', '뺌', ''], ['일/참조/배경.dwg', '뺌', ''], ['일/메모.txt', '뺌', '도면이 쓰지 않음']]);
  });

  it('함께 넣으면 받는 폴더 안에서 이어지게 경로를 고치고, 이름이 겹치면 만들지 않는다', async () => {
    const set = new SendSet(engine);
    set.add(files('A-1', 'A-1'));
    Object.assign(set.options, { flat: true, target: { format: 'dxf', version: 'AC1015' }, rule: '{번호}' });
    expect((await made(set)).size).toBe(0);
    expect(set.plan().clashes).toEqual(['A-1.dxf']);
    set.files.find((f) => f.file.name === 's2.dwg')!.typed = 'A:2';
    const out = await made(set);
    expect([...out.keys()].sort()).toEqual(['A-1.dxf', 'A_2.dxf', '그리드.dxf', '배경.dxf']);
    expect(Object.fromEntries([...out.get('A-1.dxf')!.blocks.values()].flatMap((b) => (b.flags & 4 ? [[b.name, b.xrefPath]] : [])))).toEqual({ 배경: '배경.dxf', 그리드: '그리드.dxf', 없는것: '없는것.dwg' });
    // 할 일이 그대로면 다시 만들지 않는다. 고치면 그 도면만 다시다
    const kept = set.files.map((f) => f.out[0]!.blob);
    set.files.find((f) => f.file.name === 's2.dwg')!.typed = 'A-3';
    await set.run();
    expect(set.files.map((f, i) => f.out[0]!.blob === kept[i])).toEqual([true, false, true, true]);
  });

  it('읽지 못한 참조는 없는 것으로 보고, 읽다가 잃은 것이 있는 참조는 결합하지 않는다', async () => {
    const [, two, back, grid] = files();
    const set = new SendSet(engine);
    set.add([two!, file('일/참조', '배경.dwg', new Uint8Array(40).buffer)]);
    set.options.refs = 'bind';
    expect((await made(set)).size).toBe(1);
    const plan = set.plan();
    expect(plan.rows.map((r) => [r.f.file.name, r.f.state, r.f.needs ? set.missing(r) : []])).toEqual([['s2.dwg', 'done', ['..\\참조\\배경.dwg']], ['배경.dwg', 'failed', []]]);
    const lost = new SendSet(engine);
    lost.add([two!, back!, grid!]);
    lost.options.refs = 'bind';
    await lost.read();
    lost.files.find((f) => f.file === grid)!.needs!.refused = { why: 'lost', lost: [] };
    await lost.run();
    expect(lost.files.map((f) => [f.file.name, f.out.length, f.report?.refused?.why])).toEqual([['s2.dwg', 0, 'lost'], ['그리드.dwg', 0, undefined], ['배경.dwg', 0, undefined]]);
  });

  it('바꿀 것이 없는 도면은 처음 파일의 바이트 그대로 넣는다', async () => {
    const set = new SendSet(engine);
    const [, , , grid] = files();
    set.add([grid!]);
    await made(set);
    expect(new Uint8Array(await set.files[0]!.out[0]!.blob.arrayBuffer())).toEqual(new Uint8Array(await grid!.arrayBuffer()));
    expect(set.files[0]!.asIs).toBe(true);
  });

  it('만든 도면에서 선 하나 · 색 하나 · 도면층의 켜고 끔 · 이름 하나만 달라도 같다고 하지 않는다', async () => {
    const [s1, , back] = files();
    const read = async (f: typeof s1): Promise<CadDocument> => readCadFile(new Uint8Array(await f!.arrayBuffer()), f!.name);
    const refs = { docs: [await read(back)], links: [{ host: 0, key: '배경', ref: 1 }] };
    const job = { bind: true, purge: false, paths: [] };
    const good = await read(s1);
    const done = packDrawing(good, refs, job);
    expect(done.bound).toEqual(['배경']);
    const judge = async (spoil: (d: CadDocument) => void): Promise<number> => {
      const d = structuredClone(good);
      spoil(d);
      const r = await checkPacked(await read(s1), refs, d, job, [], done.purged);
      return r.extra.length + r.other;
    };
    const inside = (d: CadDocument) => d.blocks.get('배경')!.entities;
    const counts = [
      await judge(() => {}),
      await judge((d) => void inside(d).splice(0, 1)),
      await judge((d) => void ((inside(d)[0] as { color: object }).color = { aci: 1 })),
      await judge((d) => void (d.layers.get('배경$0$벽')!.off = false)),
      await judge((d) => void d.blocks.delete('안쓰는것')),
      await judge((d) => void ((d.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'INSERT' && e.block === '배경') as InsertEntity).scale = pt(3, 3) as never)),
    ];
    expect(counts.map((n) => n > 0)).toEqual([false, true, true, true, true, true]);
  });

  it('이름의 규칙: 빈 칸은 앞의 밑줄과 함께 빠지고, 파일 이름에 쓸 수 없는 글자를 바꾼다', () => {
    const v = (o: Record<string, string>) => (k: string) => o[k] ?? '';
    expect([
      nameBy('{번호}_{이름}_{판}', v({ 번호: 'A-1', 이름: '1/2층: 평면' })),
      nameBy('{번호}_{이름}_{판}', v({ 이름: '평면', 판: 'B' })),
      nameBy('한빛 {번호}(제출)', v({ 번호: 'A-1' })),
      nameBy('{번호}', v({})),
      safeName('CON'),
      safeName(' 끝점. '),
    ]).toEqual(['A-1_1_2층_ 평면', '평면_B', '한빛 A-1(제출)', '', 'CON_', '끝점']);
  });

  it('도면이 쓰는 참조와 글꼴을 읽는다', () => {
    const d = drawing();
    d.xref('배경', 'C:\\일\\배경.dwg');
    d.doc.textStyles.set('손글씨', { ...d.doc.textStyles.get('STANDARD')!, name: '손글씨', handle: d.h(), font: 'myfont.shx', bigFont: 'WHGTXT.shx', fontFamily: undefined });
    const n = readNeeds(d.doc, { format: 'dwg', version: 'AC1032', binary: false });
    expect([n.refs, n.shx.filter((s) => /my|whg/.test(s))]).toEqual([[{ key: '배경', name: '배경', path: 'C:\\일\\배경.dwg', overlay: false, placed: false }], ['myfont.shx', 'whgtxt.shx']]);
  });
});
