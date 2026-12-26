// @vitest-environment jsdom
/**
 * 777차: 방마다의 면적표(ROOMAREAS). 답은 치수에서 손으로 셈한 닫힌 식이다(roomplan.ts)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, LineEntity, MTextEntity, SpatialFilterObject, TableEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, tableKey } from '../../src/core/model';
import { type EditOp, applyOps } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { lateThings } from '../../src/app/drawnlate';
import { moveOps } from './roommove';
import { type Answer, HOUSE, type Home, OPEN, type Pt, box, bytesOf, define, drawHouse, edit, fresh, house, insert, line, link, listOf, newDoc, open, panel, press, put, run, seen, start, want, word, xrefBlock } from './roomplan';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const ALL = Object.values(HOUSE);
/** 방들을 누르고 명령을 끝낸다 */
async function pickAll(h: Home, list: Answer[]): Promise<void> {
  await start(h);
  for (const r of list) await press(h, r.at);
  h.app.cancel();
  await settle();
}
const entities = (h: Home, sp = MODEL_SPACE): Entity[] => h.doc.blocks.get(sp)!.entities;
const find = <T extends Entity>(h: Home, f: (e: Entity) => boolean): T => entities(h).find(f) as T;
const wall = (h: Home, x0: number, y0: number, x1: number, y1: number): LineEntity =>
  find(h, (e) => e.type === 'LINE' && [e.start.x - x0, e.start.y - y0, e.end.x - x1, e.end.y - y1].every((v) => Math.abs(v) < 1e-9));
const textOf = (h: Home, t: string): Entity => find(h, (e) => e.type === 'TEXT' && e.text === t);
const gone = (e: Entity): EditOp => ({ kind: 'remove', block: MODEL_SPACE, entity: e }) as EditOp;
const undo = async (h: Home): Promise<void> => {
  h.st.session.undo();
  await fresh(h);
};

describe('방 안을 이어 누르면', () => {
  it('자리마다 이름 · 넓이 · 둘레가 쌓이고, 열린 자리는 까닭을 말한다', async () => {
    const h = await open(drawHouse);
    await start(h);
    const out: string[] = [];
    for (const r of ALL) out.push(...(await press(h, r.at)));
    expect(seen(h)).toEqual(want(ALL));
    expect(out.slice(0, 2)).toEqual(['1번 거실: 면적 = 24.00 m² · 7.26평 · 24000000 mm², 둘레 = 20.00 m', '2번 침실 1: 면적 = 14.40 m² · 4.36평 · 14400000 mm², 둘레 = 15.20 m']);
    // 열린 방, 이미 있는 방
    const [no] = await press(h, OPEN);
    const [old] = await press(h, { x: 2000, y: 3000 });
    expect([no!.slice(0, 25), old, listOf(h).rooms.length, listOf(h).sel]).toEqual(['이 자리를 둘러싼 닫힌 경계를 찾지 못했습니다', '1번 거실: 이미 목록에 있습니다.', ALL.length, listOf(h).rooms[0]!.id]);
  });
  it('화면에 일부만 보이는 방도 방 전체를 잰다', async () => {
    const h = await open(drawHouse, { mid: { x: 5000, y: 3000 }, half: 1500 });
    await pickAll(h, [HOUSE.거실, HOUSE.침실].map((r) => ({ ...r, at: { x: r === HOUSE.거실 ? 5000 : 6300, y: 3500 } })));
    expect(seen(h)).toEqual(want([HOUSE.거실, HOUSE.침실]));
  });
  it('방 안의 기둥 · 가구를 빼면 몇 개를 얼마나 뺐는지 그 줄에 적는다. 도면에 넣은 표는 빼지 않는다', async () => {
    const h = await open((d) => {
      define(d, 'SOFA', [box(0, 0, 2000, 800), line(1000, 0, 1000, 800)]);
      put(d, MODEL_SPACE, box(0, 0, 20000, 10000), insert('SOFA', 3000, 4000), box(15000, 2000, 600, 600), box(30000, 0, 5000, 5000));
    });
    await pickAll(h, [HOUSE.거실, HOUSE.홀].map((r, i) => ({ ...r, at: { x: i ? 33000 : 10000, y: 3000 } })));
    await start(h, 'T');
    await press(h, { x: 8000, y: 9000 });
    await fresh(h);
    expect(seen(h)).toEqual(['|198.0400|68.0000|ok', '|25.0000|20.0000|ok']);
    expect([...panel().querySelectorAll('.sub')].map((e) => e.textContent!.split(' · ').slice(3))).toEqual([['68000 mm', '안쪽 도형 2개(1.96 m²)를 뺌'], ['20000 mm']]);
  });
  it('측량 좌표에서도 같다', async () => {
    const [X, Y] = [4_123_456_780, 412_345_670];
    const h = await open((d) => (define(d, 'PLAN', house()), define(d, 'TAG', []), put(d, MODEL_SPACE, insert('PLAN', X, Y))), { mid: { x: X + 12000, y: Y + 4000 } });
    await pickAll(h, ALL.map((r) => ({ ...r, at: { x: r.at.x + X, y: r.at.y + Y } })));
    expect(seen(h)).toEqual(want(ALL));
  });
});

describe('벽이 든 곳', () => {
  const turn = (p: Pt, a: number, k: number, x: number, y: number): Pt => ({ x: x + k * (p.x * Math.cos(a) - p.y * Math.sin(a)), y: y + k * (p.x * Math.sin(a) + p.y * Math.cos(a)) });
  const big = (r: Answer, k: number): Answer => ({ ...r, a: r.a * k * k, per: r.per * k });
  it('블록 · 겹친 블록 안의 벽과 글자', async () => {
    const h = await open((d) => {
      define(d, 'TAG', []);
      define(d, 'PLAN', house());
      define(d, 'FLOOR', [insert('PLAN', 100, 200, { rotation: 0.4 })]);
      put(d, MODEL_SPACE, insert('FLOOR', 0, 0, { scale: { x: 2, y: 2, z: 2 } }));
    }, { mid: { x: 20000, y: 16000 }, half: 60000 });
    await pickAll(h, ALL.map((r) => ({ ...r, at: turn(turn(r.at, 0.4, 1, 100, 200), 0, 2, 0, 0) })));
    expect(seen(h)).toEqual(want(ALL.map((r) => big(r, 2))));
  });
  it('이은 외부 참조 안의 벽과 글자. 잇기 전의 목록은 이은 뒤 다시 잰다', async () => {
    const x = newDoc(drawHouse);
    // 참조를 잇기 전에는 맨 위의 큰 네모만 보인다
    const h = await open((d) => (xrefBlock(d), put(d, MODEL_SPACE, insert('P', 0, 0), box(-10000, -10000, 50000, 30000))), { x, later: true });
    await start(h);
    await press(h, HOUSE.거실.at);
    expect(seen(h)).toEqual(['|1500.0000|160.0000|ok']);
    h.app.cancel();
    await link(h);
    await fresh(h);
    // 처음 잰 방의 깊은 안쪽 점에서 다시 잰 것이다(홀)
    expect(listOf(h).rooms[0]!.state).toBe('ok');
    expect(listOf(h).rooms[0]!.a).not.toBe(1.5e9);
    h.rooms.clear(listOf(h));
    await pickAll(h, ALL);
    expect(seen(h)).toEqual(want(ALL));
  });
  it('자른 참조는 보이는 만큼만: 잘린 벽은 막지 않고, 잘린 글자는 이름이 되지 않는다', async () => {
    const run = async (rect: Pt[], inverted: boolean): Promise<(string | undefined)[]> => {
      const h = await open((d) => {
        define(d, 'PLAN', [box(0, 0, 4000, 3000), line(2500, 0, 2500, 3000), word('작업실', 800, 1500), word('창고', 3000, 1500)]);
        const e = insert('PLAN', 0, 0);
        put(d, MODEL_SPACE, e);
        let n = 0xf000;
        applyOps(d, setXclipOps(d, e, MODEL_SPACE, rect, () => (n++).toString(16).toUpperCase()));
        for (const o of d.objects.values()) if (o.type === 'SPATIAL_FILTER' && inverted) (o as SpatialFilterObject).inverted = true;
      }, { mid: { x: 2000, y: 1500 }, half: 4000 });
      await start(h);
      const out = [];
      for (const x of [300, 3800]) out.push((await press(h, { x, y: 300 }))[0]!.split(/ · |\. /)[0]);
      return out;
    };
    const none = '이 자리를 둘러싼 닫힌 경계를 찾지 못했습니다';
    // 오른쪽 벽이 잘리면 오른쪽 방은 열린다
    expect(await run([{ x: -100, y: -100 }, { x: 3900, y: 3100 }], false)).toEqual(['1번 작업실: 면적 = 7.50 m²', none]);
    // 「작업실」 둘레만 도려내면 벽은 그대로이고 이름만 없다
    expect(await run([{ x: 600, y: 1300 }, { x: 2300, y: 2000 }], true)).toEqual(['1번: 면적 = 7.50 m²', '2번 창고: 면적 = 4.50 m²']);
  });
});

describe('도면을 고친 뒤', () => {
  it('벽을 옮기면 다시 재고, 되돌리면 처음 값으로 돌아온다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.침실, HOUSE.홀]);
    const w = wall(h, 6000, 0, 6000, 7000);
    await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: w, after: { ...w, start: { ...w.start, x: 6500 }, end: { ...w.end, x: 6500 } } }]);
    const moved = [{ ...HOUSE.거실, a: 26e6, per: 21000 }, { ...HOUSE.침실, a: 12.4e6, per: 14200 }, HOUSE.홀];
    expect(seen(h)).toEqual(want(moved));
    // 판과 합계도 새 값이다
    const shown = [...panel().querySelectorAll('.rm-row .big')].map((e) => e.textContent);
    expect([shown, panel().querySelector('.rm-sum b')!.textContent]).toEqual([['26.00 m²', '12.40 m²', '94.00 m²'], '132.40 m²']);
    await undo(h);
    expect(seen(h)).toEqual(want([HOUSE.거실, HOUSE.침실, HOUSE.홀]));
    h.st.session.redo();
    await fresh(h);
    expect(seen(h)).toEqual(want(moved));
  });
  it('벽을 지워 열리면 마지막 값을 까닭과 함께 남기고 합계에서 뺀다. 되돌리면 돌아온다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.현관]);
    await edit(h, [gone(wall(h, 24000, 0, 24000, 1000))]);
    expect(seen(h)).toEqual([...want([HOUSE.거실]), ...want([HOUSE.현관], 'open')]);
    const row = panel().querySelectorAll('.rm-row')[1]!;
    expect([row.className, row.querySelector('.big')!.textContent, row.querySelector('.why')!.textContent, panel().querySelector('.rm-sum')!.textContent]).toEqual(['rm-row on bad', '9.64 m²', '둘레가 닫혀 있지 않습니다', '합계 1곳 24.00 m² 7.26평 · 24000000 mm² · 둘레 20.00 m · 20000 mm · 뺀 줄 1개']);
    await undo(h);
    expect(seen(h)).toEqual(want([HOUSE.거실, HOUSE.현관]));
  });
  it('사이 벽을 지워 두 방이 한 자리가 되면 뒤 줄을 빼고, 되돌리면 저마다 제 방으로 돌아온다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.침실]);
    const w = wall(h, 6000, 0, 6000, 7000);
    await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: w, after: { ...w, start: { ...w.start, y: 4000 } } }]);
    // 이름은 큰 글자 · 가까운 글의 차례로 저마다 고른다
    expect(seen(h).map((s) => s.slice(s.indexOf('|')))).toEqual(['|38.4000|27.2000|ok', '|38.4000|27.2000|same']);
    expect(panel().querySelectorAll('.why')[0]!.textContent).toBe('1번과 한 자리입니다');
    await undo(h);
    expect(seen(h)).toEqual(want([HOUSE.거실, HOUSE.침실]));
  });
  it('작은 방의 벽을 지워 훨씬 큰 방과 이어져도 닫히지 않은 것이 아니라 한 자리다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.화장실, HOUSE.홀]);
    const [r] = listOf(h).rooms;
    await edit(h, [gone(h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'LWPOLYLINE' && e.verts[0] === 12000)!)]);
    // 화장실 자리에서 재면 홀 전체(100 ㎡ · 40 m)
    expect([r!.box.maxX - r!.box.minX, ...seen(h).map((s) => s.slice(s.indexOf('|')))]).toEqual([10000, '|100.0000|40.0000|ok', '|100.0000|40.0000|same']);
  });
  it('평면도를 통째로 옮기면 줄도 따라가고, 이름 글만 옮기면 따라가지 않는다', async () => {
    const h = await open((d) => {
      drawHouse(d);
      // 거실과 크기가 같은 옆집
      put(d, MODEL_SPACE, box(40000, 0, 6000, 4000), word('서재', 42000, 2000));
    });
    await pickAll(h, [HOUSE.거실, HOUSE.곡면, HOUSE.홀, { at: { x: 41000, y: 500 }, name: '서재', a: 24e6, per: 20000 }]);
    const all = [HOUSE.거실, HOUSE.곡면, HOUSE.홀, { ...HOUSE.거실, name: '서재' }];
    const before = seen(h);
    expect(before).toEqual(want(all));
    await edit(h, moveOps(entities(h), 100_000, 7000));
    expect(seen(h)).toEqual(want(all));
    expect(listOf(h).rooms.every((r) => r.box.minX > 90_000)).toBe(true);
    await undo(h);
    expect(seen(h)).toEqual(want(all));
    // 「거실」을 옆집으로: 줄은 제자리에 있고 이름만 달라진다
    await edit(h, moveOps([textOf(h, '거실')], 40_000, 1000));
    expect([seen(h).map((s) => s.split('|')[1]), listOf(h).rooms.map((r) => r.box.minX > 30_000)]).toEqual([['24.0000', '18.2832', '94.0000', '24.0000'], [false, false, false, true]]);
    expect(listOf(h).rooms[0]!.name).toBe('');
  });
  it('이름은 도면의 글을 따라가고, 고친 이름은 남고, 비우면 다시 따라간다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.홀]);
    const l = listOf(h);
    h.rooms.rename(l, l.rooms[1]!.id, '  큰   홀 ');
    const change = async (t: string, to: string) => {
      const e = textOf(h, t);
      await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, text: to } as Entity }]);
    };
    await change('거실', '가족실');
    await change('홀', '로비');
    expect(l.rooms.map((r) => r.name)).toEqual(['가족실', '큰 홀']);
    h.rooms.rename(l, l.rooms[1]!.id, '');
    await fresh(h);
    expect(l.rooms.map((r) => r.name)).toEqual(['가족실', '로비']);
  });
  it('도면층을 끄면 보이는 도면대로 다시 재고, 켜면 돌아온다', async () => {
    const h = await open((d) => {
      d.layers.set('W2', { ...d.layers.get('0')!, name: 'W2', handle: 'EE1' });
      put(d, MODEL_SPACE, box(0, 0, 8000, 4000), line(5000, 0, 5000, 4000, 'W2'), word('방', 1000, 1000));
    });
    await pickAll(h, [{ ...HOUSE.거실, at: { x: 500, y: 500 } }]);
    const layer = h.st.layers.get('W2')!;
    const flip = async (on: boolean) => {
      layer.on = on;
      h.st.layerVersion++;
      // 화면을 그릴 때 알아챈다
      h.view.overlay.rooms!({ g: new Proxy({}, { get: () => () => ({ width: 10 }), set: () => true }), W: (x: number, y: number) => ({ x, y }), dark: true, area: { x0: 0, y0: 0, x1: 800, y1: 600 }, avoid: [], cursor: null });
      await settle();
    };
    const values = [seen(h)];
    for (const on of [false, true]) {
      await flip(on);
      values.push(seen(h));
    }
    expect(values).toEqual([['방|20.0000|18.0000|ok'], ['방|32.0000|24.0000|ok'], ['방|20.0000|18.0000|ok']]);
  });
});

const cellsOf = (h: Home, handle: string): string[][] => {
  const t = h.doc.entityIndex.get(handle) as TableEntity;
  const cols = t.columns;
  return Array.from({ length: t.rows }, (_, r) => t.cells!.slice(r * cols, (r + 1) * cols).map((c) => c.text));
};
/** 한 번 되돌리면 넣기 전의 도면인지 */
async function undoes(h: Home, act: () => Promise<unknown>): Promise<string[]> {
  const before = entities(h).map((e) => e.handle);
  const depth = h.st.session.depth;
  await act();
  const added = entities(h).map((e) => e.handle).filter((x) => !before.includes(x));
  const steps = h.st.session.depth - depth;
  await undo(h);
  expect([entities(h).map((e) => e.handle), steps]).toEqual([before, added.length ? 1 : 0]);
  h.st.session.redo();
  await fresh(h);
  return added;
}

describe('넣기와 저장', () => {
  it('표: 줄과 합계, 방 이름의 크기에 맞춘 글자, 한 번에 되돌리기', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.드레스룸, HOUSE.곡면]);
    h.rooms.rename(listOf(h), listOf(h).rooms[2]!.id, '=1+1 {서재}');
    const [handle] = await undoes(h, async () => {
      await start(h, 'T');
      await press(h, { x: 0, y: -2000 });
    });
    expect(cellsOf(h, handle!)).toEqual([
      ['방 면적표', '', '', '', ''],
      ['순번', '이름', '면적 (m²)', '면적 (평)', '둘레 (m)'],
      ['1', '거실', '24.00', '7.26', '20.00'],
      ['2', '드레스룸', '10.44', '3.16', '15.60'],
      ['3', '=1+1 \\{서재\\}', '18.28', '5.53', '16.28'],
      ['', '합계', '52.72', '15.95', '51.88'],
    ]);
    const t = h.doc.entityIndex.get(handle!) as TableEntity;
    // 방 이름 250 · 200의 가운뎃값에 맞춘 글자 높이
    const heights = h.doc.blocks.get(tableKey(t.block))!.entities.flatMap((e) => (e.type === 'MTEXT' ? [e.height] : []));
    expect([t.insert.x, t.insert.y, Math.max(...heights) >= 200 && Math.max(...heights) <= 400]).toEqual([0, -2000, true]);
  });
  it('넣은 표가 묵으면 알리고 한 번에 맞춘다. 되돌리면 다시 알린다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.침실]);
    const l = listOf(h);
    await start(h, 'T');
    await press(h, { x: 0, y: -2000 });
    const handle = l.table!.handle;
    const w = wall(h, 6000, 0, 6000, 7000);
    const old: unknown[] = [h.rooms.outdated(l).table];
    await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: w, after: { ...w, start: { ...w.start, x: 6500 }, end: { ...w.end, x: 6500 } } }]);
    old.push(h.rooms.outdated(l).table, panel().querySelector('.rm-note')!.textContent);
    // 판을 닫고 인쇄해도 안다(804차)
    expect((await lateThings(h.app, h.st)).map((t) => t.text)).toEqual(['도면과 다른 방 면적표']);
    await run(h, 'ROOMAREAS', 'S');
    old.push(h.rooms.outdated(l).table, cellsOf(h, handle)[2]);
    await undo(h);
    old.push(h.rooms.outdated(l).table);
    // 줄이 늘어도 같은 표를 고친다
    await pickAll(h, [HOUSE.홀]);
    await run(h, 'ROOMAREAS', 'S');
    old.push(h.rooms.outdated(l).table, cellsOf(h, handle).map((r) => r[1]));
    expect(old).toEqual([false, true, '도면에 넣은 표가 지금 목록과 다릅니다. 지금 목록에 맞추기', false, ['1', '거실', '26.00', '7.87', '21.00'], true, false, ['', '이름', '거실', '침실 1', '홀', '합계']]);
  });
  it('방마다 글자: 이름이 있으면 넓이만, 없으면 고친 이름과 넓이. 방 안에 겹치지 않게, 한 번에 되돌리기', async () => {
    const h = await open(drawHouse);
    await pickAll(h, ALL);
    const l = listOf(h);
    h.rooms.rename(l, l.rooms[4]!.id, '서재');
    const added = await undoes(h, () => run(h, 'ROOMAREAS', 'L'));
    const notes = added.map((x) => h.doc.entityIndex.get(x) as MTextEntity);
    expect(notes.map((e) => e.text)).toEqual(['24.00 m²', '14.40 m²', '15.00 m²', '10.44 m²', '서재\\P18.28 m²', '94.00 m²', '6.00 m²', '9.64 m²']);
    expect(notes.filter((e, i) => !l.rooms[i]!.inside(e.insert))).toEqual([]);
    // 다시 넣으면 새로 만들지 않고, 넓이가 달라진 것만 고친다
    expect((await run(h, 'ROOMAREAS', 'L')).filter((s) => s.includes('곳'))).toEqual(['방 8곳에는 이미 같은 글자가 있습니다.']);
    const w = wall(h, 6000, 0, 6000, 7000);
    await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: w, after: { ...w, start: { ...w.start, x: 6500 }, end: { ...w.end, x: 6500 } } }]);
    // 옮긴 벽은 네 방의 것이다
    expect(h.rooms.outdated(l).notes).toBe(4);
    await run(h, 'ROOMAREAS', 'S');
    expect([h.rooms.outdated(l).notes, notes.slice(0, 2).map((e) => (h.doc.entityIndex.get(e.handle) as MTextEntity).text)]).toEqual([0, ['26.00 m²', '12.40 m²']]);
    expect(l.rooms.map((r) => r.name).slice(0, 5)).toEqual(['거실', '침실 1', '주방', '드레스룸', '서재']);
  });
  it('CSV: 도면 단위와 미터를 함께, 이름이 식이나 다른 칸이 되지 않는다', async () => {
    const h = await open(drawHouse);
    await pickAll(h, [HOUSE.거실, HOUSE.곡면, HOUSE.현관]);
    h.rooms.rename(listOf(h), listOf(h).rooms[1]!.id, '=SUM(A1), "서재"');
    await edit(h, [gone(wall(h, 24000, 0, 24000, 1000))]);
    const out = await run(h, 'ROOMAREAS', 'C');
    const bytes = await bytesOf(h.files[0]!.blob);
    const a = 12e6 + 2e6 * Math.PI;
    const per = 10000 + 2000 * Math.PI;
    const n = (v: number) => String(Number(v.toPrecision(12)));
    expect([h.files[0]!.name, [...bytes.slice(0, 3)], new TextDecoder().decode(bytes)]).toEqual([
      't_방면적표.csv', [0xef, 0xbb, 0xbf],
      '순번,이름,면적 (mm²),면적 (m²),면적 (평),둘레 (mm),둘레 (m)\r\n' +
        `1,거실,24000000,24,${n(24 / 3.305785)},20000,20\r\n` +
        `2,"'=SUM(A1), ""서재""",${n(a)},${n(a / 1e6)},${n(a / 1e6 / 3.305785)},${n(per)},${n(per / 1e3)}\r\n` +
        `,합계,${n(a + 24e6)},${n(a / 1e6 + 24)},${n((a / 1e6 + 24) / 3.305785)},${n(per + 20000)},${n(per / 1e3 + 20)}\r\n`,
    ]);
    expect(out.slice(1)).toEqual(['재지 못했거나 겹친 줄 1개는 뺐습니다.', 'CSV 파일을 내려받았습니다.']);
  });
  it('단위가 없는 도면은 단위 없이 적고, 고르면 ㎡로. 도면의 단위는 그대로다', async () => {
    const h = await open((d) => (drawHouse(d), d.header.set('$INSUNITS', 0 as never)));
    await pickAll(h, [HOUSE.거실]);
    const big = () => panel().querySelector('.big')!.textContent;
    const values = [big(), panel().querySelector('.rm-note')!.textContent];
    const unit = panel().querySelector('select')!;
    unit.value = '4';
    unit.dispatchEvent(new Event('change'));
    await settle();
    values.push(big());
    expect([values, h.doc.header.get('$INSUNITS'), h.st.session.depth]).toEqual([['24000000', '도면에 단위가 없습니다. 단위를 고르면 m²로도 보입니다. 단위 고르기', '24.00 m²'], 0, 0]);
  });
});

describe('배치의 뷰포트 너머', () => {
  const view = (id: number, x: number, k: number, more: Partial<ViewportEntity> = {}) => ({ ...newViewport([x, 0, x + 200, 200], { handle: `F${id}`, id, scale: k, bounds: { minX: 5000, minY: 3000, maxX: 5000, maxY: 3000 } }), ...more }) as ViewportEntity;
  const prep = (d: CadDocument): void => {
    drawHouse(d);
    d.layers.set('ICE', { ...d.layers.get('0')!, name: 'ICE', handle: 'EE2' });
    put(d, MODEL_SPACE, line(3000, 0, 3000, 4000, 'ICE'));
    put(d, PAPER_SPACE, view(1, 1000, 1), view(2, 0, 1 / 50), view(3, 300, 1 / 50, { frozenLayers: ['ICE'] }), box(500, 0, 100, 50));
  };
  const at = (r: Pt, x: number): Pt => ({ x: x + 100 + (r.x - 5000) / 50, y: 100 + (r.y - 3000) / 50 });
  it('모형의 값으로 재고, 뷰포트에서 동결한 도면층을 따르고, 일부만 보여도 방 전체를 잰다', async () => {
    const h = await open(prep, { mid: { x: 300, y: 100 }, half: 400 });
    h.st.space = PAPER_SPACE;
    await start(h);
    // 왼쪽 뷰포트: ICE의 선이 거실을 반으로 가른다. 오른쪽: 동결해 거실 전체
    await press(h, at({ x: 1000, y: 1000 }, 0));
    await press(h, at({ x: 1000, y: 1000 }, 300));
    // 뷰포트의 폭은 모형 10 m: 홀은 보이지 않고, 침실은 오른쪽 끝까지 보인다
    await press(h, at({ x: 9000, y: 500 }, 0));
    expect(seen(h)).toEqual(['거실|12.0000|14.0000|ok', ...want([HOUSE.거실, HOUSE.침실])]);
    // 종이의 자리는 함께 담지 않는다
    const [no] = await press(h, { x: 550, y: 25 });
    expect(no).toBe('목록에는 한 공간의 방만 담습니다. 다른 공간을 재려면 목록을 모두 지우십시오.');
    h.app.cancel();
    // 글자는 모형에, 표는 보고 있는 종이에 표 유형의 크기 그대로
    await run(h, 'ROOMAREAS', 'L');
    await start(h, 'T');
    await press(h, { x: 0, y: -50 });
    const t = h.doc.entityIndex.get(listOf(h).table!.handle) as TableEntity;
    expect([[...listOf(h).notes.values()].every((n) => entities(h).some((e) => e.handle === n.handle)), entities(h, PAPER_SPACE).includes(t), t.rowHeights.every((v) => v < 20)]).toEqual([true, true, true]);
  });
});
