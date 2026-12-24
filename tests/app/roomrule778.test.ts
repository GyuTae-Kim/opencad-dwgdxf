// @vitest-environment jsdom
/**
 * 778차: 방 면적표의 고르기 — 벽으로 볼 도면층, 끊긴 선, 안쪽 도형, 막을 틈, 테두리 안의 이름. 답은 치수에서 손으로 셈한 것이다.
 *
 * 평면도(mm): 거실 6 × 4 m와 침실 4 × 4 m가 벽(6, 0)~(6, 4) 하나를 함께 쓰고 그 벽에 900 문이 있다.
 *  - A-WALL 벽 · A-DOOR 문짝과 문이 도는 호(침실 쪽) · A-FURN 거실의 소파 2 × 1 m, 침실의 이름표 테두리 · A-GRID 거실을 가르는 중심선(CENTER) · A-ANNO 이름
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, PAPER_SPACE, type CadDocument, type Entity, type TableEntity, tableKey } from '../../src/core/model';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { settle } from '../polish/real-app';
import { type Home, type Pt, arc, box, bytesOf, define, edit, fresh, insert, line, listOf, newDoc, open, panel, press, put, run, seen, start, word, xrefBlock } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const LAYERS = ['A-WALL', 'A-DOOR', 'A-FURN', 'A-GRID', 'A-ANNO'];
function layers(d: CadDocument): void {
  d.linetypes.set('CENTER', { name: 'CENTER', handle: 'LT9', description: '', patternLength: 50, elements: [{ length: 30 }, { length: -5 }, { length: 10 }, { length: -5 }] } as never);
  for (const [i, name] of LAYERS.entries()) d.layers.set(name, { ...d.layers.get('0')!, name, handle: `7${i}F`, linetype: name === 'A-GRID' ? 'CENTER' : 'Continuous' });
}
const on = (layer: string, ...list: Entity[]): Entity[] => list.map((e) => ({ ...e, layer }));
/** 벽만. 블록 안이면 layer를 0으로도 */
const walls = (layer = 'A-WALL'): Entity[] =>
  on(layer, line(0, 0, 10000, 0), line(10000, 0, 10000, 4000), line(10000, 4000, 0, 4000), line(0, 4000, 0, 0), line(6000, 0, 6000, 1000), line(6000, 1900, 6000, 4000));
const rest = (): Entity[] => [
  ...on('A-DOOR', line(6000, 1000, 6900, 1000), arc(6000, 1000, 900, 0, Math.PI / 2)),
  ...on('A-FURN', box(500, 2500, 2000, 1000), box(8400, 2850, 1200, 400)),
  ...on('A-GRID', line(3000, -500, 3000, 4500)),
  ...on('A-ANNO', word('거실', 1200, 2900), word('침실', 8700, 2920)),
];
const flat = (d: CadDocument): void => (layers(d), put(d, MODEL_SPACE, ...walls(), ...rest()));
const LIVING = { x: 1000, y: 700 };
const BED = { x: 9500, y: 700 };
const WALL = { x: 5000, y: 0 };
const VIEW = { mid: { x: 5000, y: 2000 }, half: 8000 };
const QUARTER = (Math.PI * 0.81) / 4;
const OPENED = `거실|${(24 + QUARTER).toFixed(4)}|ok`;

/** 물음에 글쇠로 답한다 */
const answer = async (h: Home, k: string): Promise<string[]> => {
  const from = h.out().length;
  h.app.submitInput(k);
  await settle();
  return h.out().slice(from);
};
/** 벽을 누르고 방을 누른다 */
async function byWall(h: Home, wall: Pt[], rooms: Pt[]): Promise<string[]> {
  await start(h, 'W');
  const out: string[] = [];
  for (const p of wall) out.push(...(await press(h, p)));
  await answer(h, 'R');
  for (const p of rooms) out.push(...(await press(h, p)));
  return out;
}
const rule = (h: Home, more: object): Promise<void> => (h.rooms.setRule(listOf(h), { ...listOf(h).rule, ...more }), fresh(h));
const m2 = (h: Home): string[] => seen(h).map((s) => s.split('|').filter((_, i) => i !== 2).join('|'));
const subs = (): string[] => [...panel().querySelectorAll('.rm-row .sub')].map((x) => x.textContent!);
const q = <T extends HTMLElement>(s: string): T => panel().querySelector<T>(s)!;

describe('벽으로 볼 도면층', () => {
  it('처음에는 777차와 같이 보이는 것을 모두 벽으로 본다: 문이 도는 자리 · 중심선 · 가구', async () => {
    const h = await open(flat, VIEW);
    await start(h);
    for (const p of [LIVING, BED]) await press(h, p);
    expect(m2(h)).toEqual(['|10.0000|ok', `침실|${(16 - QUARTER - 0.48).toFixed(4)}|ok`]);
  });
  it('벽 하나를 누르면 그 도면층만 벽이다: 문이 도는 자리와 중심선이 사라지고 가구 안의 이름도 찾는다. 이어 누르면 넣고 뺀다', async () => {
    const h = await open(flat, VIEW);
    const out = await byWall(h, [WALL], [LIVING]);
    // 문이 열려 두 방이 한 자리다. 이름은 누른 자리에 가까운 것
    expect([out[0], m2(h)]).toEqual(['벽으로 볼 도면층: A-WALL', ['거실|40.0000|ok']]);
    await answer(h, 'W');
    expect(await press(h, { x: 6500, y: 1000 })).toEqual(['벽으로 볼 도면층: A-WALL, A-DOOR']);
    // 문이 도는 자리는 문짝과 호의 이쪽이다
    expect(m2(h)).toEqual([OPENED]);
    expect(await press(h, { x: 6500, y: 1000 })).toEqual(['벽으로 볼 도면층: A-WALL']);
    expect(await press(h, { x: 1000, y: 700 })).toEqual(['누른 자리에 벽으로 볼 객체가 없습니다.']);
    expect((await answer(h, 'A')).at(-1)).toBe('보이는 도면층을 모두 벽으로 봅니다.');
    expect(m2(h)).toEqual(['|10.0000|ok']);
  });
  it.each([
    ['블록 안 제 도면층', (d: CadDocument) => (define(d, 'PLAN', [...walls(), ...rest()]), insert('PLAN', 0, 0)), 'A-WALL'],
    ['블록 안 도면층 0은 블록이 놓인 도면층', (d: CadDocument) => (define(d, 'PLAN', [...walls('0'), ...rest()]), { ...insert('PLAN', 0, 0), layer: 'A-WALL' }), 'A-WALL'],
    ['겹친 블록', (d: CadDocument) => (define(d, 'PLAN', [...walls('0'), ...rest()]), define(d, 'FLOOR', [{ ...insert('PLAN', 0, 0), layer: '0' }]), { ...insert('FLOOR', 0, 0), layer: 'A-WALL' }), 'A-WALL'],
  ])('%s을 눌러 고른다', async (_, make, name) => {
    const h = await open((d) => (layers(d), put(d, MODEL_SPACE, make(d) as Entity)), VIEW);
    expect((await byWall(h, [WALL], [LIVING]))[0]).toBe(`벽으로 볼 도면층: ${name}`);
    await rule(h, { gap: 900 });
    expect(m2(h)).toEqual(['거실|24.0000|ok']);
  });
  it('이은 외부 참조의 도면층은 이 도면의 이름으로 고르고, 조각이 200개를 넘는 참조도 벽이 빠지지 않는다', async () => {
    // 벽 하나를 300조각으로: 스냅의 몫(200개)에서 끊기면 열린 자리로 읽힌다
    const bits = on('A-WALL', ...Array.from({ length: 300 }, (_, i) => line((i * 10000) / 300, 4000, ((i + 1) * 10000) / 300, 4000)));
    const x = newDoc((d) => (layers(d), put(d, MODEL_SPACE, ...walls().filter((_, i) => i !== 2), ...bits, ...rest())));
    const h = await open((d) => (xrefBlock(d), put(d, MODEL_SPACE, insert('P', 0, 0))), { ...VIEW, x });
    expect((await byWall(h, [WALL], [LIVING]))[0]).toMatch(/^벽으로 볼 도면층: P\|A-WALL$/i);
    await rule(h, { gap: 900 });
    expect(m2(h)).toEqual(['거실|24.0000|ok']);
    // 중심선만 빼도 같은 이름의 종이다
    await rule(h, { layers: { only: false, names: new Set([tableKey('P|A-DOOR')]) }, broken: false });
    expect(m2(h)[0]!.slice(-10)).toBe('22.0000|ok');
  });
  it('배치의 뷰포트 너머에서도 벽을 누르고 고른 도면층만 본다. 뷰포트에서 동결한 벽은 고를 수 없다', async () => {
    const view = (id: number, x: number, frozenLayers: string[] = []) => ({ ...newViewport([x, 0, x + 200, 200], { handle: `F${id}`, id, scale: id === 1 ? 1 : 1 / 50, bounds: { minX: 5000, minY: 2000, maxX: 5000, maxY: 2000 } }), frozenLayers }) as unknown as Entity;
    const h = await open((d) => (flat(d), put(d, PAPER_SPACE, view(1, 1000), view(2, 0), view(3, 300, ['A-WALL']))), { mid: { x: 300, y: 100 }, half: 400 });
    h.st.space = PAPER_SPACE;
    const at = (p: Pt, x: number): Pt => ({ x: x + 100 + (p.x - 5000) / 50, y: 100 + (p.y - 2000) / 50 });
    await start(h, 'W');
    expect([await press(h, at(WALL, 300)), await press(h, at(WALL, 0))]).toEqual([['누른 자리에 벽으로 볼 객체가 없습니다.'], ['벽으로 볼 도면층: A-WALL']]);
    await answer(h, 'R');
    await rule(h, { gap: 900 });
    await press(h, at(LIVING, 0));
    expect(m2(h)).toEqual(['거실|24.0000|ok']);
  });
  it('끈 도면층은 넣어도 벽이 아니고, 켜면 다시 잰다. 끊긴 선만 빼면 중심선이 사라진다', async () => {
    const h = await open(flat, VIEW);
    await byWall(h, [WALL, { x: 6500, y: 1000 }], [LIVING]);
    expect(m2(h)).toEqual([OPENED]);
    const s = h.st.layers.get('A-DOOR')!;
    s.on = false;
    h.st.layerVersion++;
    await fresh(h);
    expect(m2(h)).toEqual(['거실|40.0000|ok']);
    s.on = true;
    h.st.layerVersion++;
    await fresh(h);
    await answer(h, 'W');
    await answer(h, 'A');
    await rule(h, { broken: false });
    expect(m2(h)).toEqual([`|${(22 + QUARTER).toFixed(4)}|ok`]);
  });
});

describe('막을 틈과 안쪽 도형', () => {
  it('한도 안의 열린 자리를 막고 줄에 적고 도면에 그린다. 도면을 고치거나 되돌려도 지금 도면으로 다시 잰다', async () => {
    const h = await open(flat, VIEW);
    await byWall(h, [WALL], [LIVING]);
    await rule(h, { gap: 899 });
    expect(m2(h)).toEqual(['거실|40.0000|ok']);
    await rule(h, { gap: 900 });
    expect([seen(h), subs()[0]!.includes('열린 자리 1곳(0.90 m)을 막음'), listOf(h).rooms[0]!.openings]).toEqual([['거실|24.0000|20.0000|ok'], true, [[{ x: 6000, y: 1000 }, { x: 6000, y: 1900 }]]]);
    await press(h, BED);
    expect(m2(h)).toEqual(['거실|24.0000|ok', '침실|16.0000|ok']);
    // 문 옆 벽을 200 줄이면 한도 밖이다
    const w = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'LINE' && e.start.x === 6000 && e.end.y === 1000)! as Entity & { end: Pt };
    await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: w, after: { ...w, end: { ...w.end, y: 800 } } as Entity }]);
    expect(m2(h)).toEqual(['거실|40.0000|ok', '침실|40.0000|same']);
    h.st.session.undo();
    await fresh(h);
    expect(m2(h)).toEqual(['거실|24.0000|ok', '침실|16.0000|ok']);
  });
  it('안쪽 도형은 모두 또는 한 줄만 넣고, 넣은 줄에 적는다. 다른 줄의 방이 그 안에 있으면 두 번 더했다고 알린다', async () => {
    const h = await open((d) => put(d, MODEL_SPACE, box(0, 0, 8000, 6000), box(1000, 1000, 2000, 2000), box(6000, 1000, 1000, 1000)), VIEW);
    await start(h);
    for (const p of [{ x: 4000, y: 5000 }, { x: 2000, y: 2000 }]) await press(h, p);
    expect([seen(h), subs()[0]!.split(' · ').at(-1)]).toEqual([['|43.0000|40.0000|ok', '|4.0000|8.0000|ok'], '안쪽 도형 2개(5.00 m²)를 뺌']);
    q<HTMLButtonElement>('.rm-row .sub button').click();
    await fresh(h);
    expect([seen(h), subs()[0]!.split(' · ').at(-1), q('.rm-sum .why').textContent]).toEqual([['|48.0000|28.0000|ok', '|4.0000|8.0000|ok'], '안쪽 도형 2개(5.00 m²)를 넣음', '안쪽 도형을 빼지 않은 방 안에 다른 줄의 방이 있어 두 번 더했습니다']);
    // 모두 넣으면 줄의 예외는 사라지고, 다시 모두 빼면 처음 값이다
    await rule(h, { isles: false });
    expect(listOf(h).rooms.map((r) => r.isle)).toEqual([null, null]);
    await rule(h, { isles: true });
    expect([m2(h), panel().querySelector('.rm-sum .why')]).toEqual([['|43.0000|ok', '|4.0000|ok'], null]);
  });
  it('이름표 테두리 안의 이름은 찾고, 가구와 방 안의 방에 적힌 글은 그 방의 이름으로 쓰지 않는다', async () => {
    const h = await open(
      (d) =>
        put(d, MODEL_SPACE, box(0, 0, 5000, 4000), box(1000, 1800, 1300, 500), word('서재', 1200, 1900), box(5000, 0, 5000, 4000), box(6000, 500, 3000, 3000), word('창고', 7000, 2000)),
      VIEW,
    );
    await start(h);
    for (const p of [{ x: 300, y: 300 }, { x: 5300, y: 300 }]) await press(h, p);
    expect(m2(h)).toEqual(['서재|19.3500|ok', '|11.0000|ok']);
  });
});

describe('판과 표와 다른 명령', () => {
  it('설정 칸: 벽을 고르고 틈을 치면 바로 다시 재고, 틀린 수는 까닭을 적고 전 값을 지킨다. Esc는 설정만 접는다', async () => {
    const h = await open(flat, VIEW);
    await start(h);
    await press(h, LIVING);
    expect([q('.rm-set').hidden, q('.rm-rule').hidden]).toEqual([true, true]);
    q<HTMLButtonElement>('.set').click();
    expect([q('.rm-set').hidden, q('.rm-list').hidden, document.activeElement?.tagName, q('.set').getAttribute('aria-expanded')]).toEqual([false, true, 'SELECT', 'true']);
    const boxes = () => [...panel().querySelectorAll<HTMLElement>('.rm-layers label')].map((l) => `${l.textContent}${l.querySelector('input')!.checked ? '+' : ''}`);
    expect(boxes()).toEqual(['0+', 'A-ANNO+', 'A-DOOR+', 'A-FURN+', 'A-GRID+', 'A-WALL+']);
    const tap = (i: number) => panel().querySelectorAll<HTMLInputElement>('.rm-layers input')[i]!.click();
    for (const i of [2, 4]) tap(i);
    await fresh(h);
    const gap = q<HTMLInputElement>('.rm-field input');
    const type = async (v: string) => {
      gap.value = v;
      gap.dispatchEvent(new Event('change'));
      await fresh(h);
    };
    await type('1000');
    // 소파는 아직 안쪽 도형이다
    expect(m2(h)).toEqual(['|22.0000|ok']);
    await type('0x10');
    expect([gap.getAttribute('aria-invalid'), document.getElementById(gap.getAttribute('aria-describedby')!)!.textContent, listOf(h).rule.gap]).toEqual(['true', '0 이상인 숫자를 입력하십시오.', 1000]);
    await type('');
    // 두 방이 이어진 자리에는 테두리 안의 이름이 하나 있다
    expect([gap.hasAttribute('aria-invalid'), listOf(h).rule.gap, m2(h)]).toEqual([false, 0, ['침실|37.5200|ok']]);
    await type('950');
    gap.focus();
    gap.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect([q('.rm-set').hidden, h.app.busyCommand, document.activeElement, q('.rm-rule').textContent]).toEqual([true, 'ROOMAREAS', q('.set'), '벽에서 뺀 도면층: A-DOOR, A-GRID · 열린 자리 0.95 m까지 막음']);
    expect(panel().hidden).toBe(false);
  });
  it('넣은 표와 CSV에는 다르게 잰 까닭이 비고로 남고, 고르기를 바꾸면 넣은 것이 묵었다고 알린다. 처음 고르기의 표에는 비고가 없다', async () => {
    const h = await open(flat, VIEW);
    await byWall(h, [WALL], [LIVING]);
    await rule(h, { gap: 1000 });
    await press(h, BED);
    h.app.cancel();
    await settle();
    await start(h, 'T');
    await press(h, { x: 12000, y: 0 });
    const table = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'ACAD_TABLE') as TableEntity;
    const cells = table.cells!.map((c) => (c as { text?: string }).text ?? '');
    expect(cells.filter((t) => t.includes('벽'))).toEqual(['벽: A-WALL / 막은 자리: 0.90 m', '벽: A-WALL / 막은 자리: 0.90 m']);
    expect(q('.rm-note').hidden).toBe(true);
    await rule(h, { isles: false, layers: { only: false, names: new Set() }, gap: 0 });
    expect(q('.rm-note').hidden).toBe(false);
    await run(h, 'ROOMAREAS', 'C');
    const lines = new TextDecoder().decode(await bytesOf(h.files[0]!.blob)).split('\r\n');
    expect([lines[0]!.split(',').at(-1), lines[1]!.split(',').at(-1), lines[3]!.split(',').at(-1)]).toEqual(['비고', '안쪽 도형 포함', '']);
    await rule(h, { isles: true });
    await run(h, 'ROOMAREAS', 'C');
    expect(new TextDecoder().decode(await bytesOf(h.files[1]!.blob))).not.toContain('비고');
  });
  it('빠른 측정이 같은 자리를 다른 넓이로 말하면 방 면적표의 값과 까닭을 덧붙이고, 같으면 덧붙이지 않는다', async () => {
    const h = await open(flat, VIEW);
    await byWall(h, [WALL], [LIVING]);
    await rule(h, { gap: 1000 });
    h.app.cancel();
    await settle();
    const quick = async (): Promise<string[]> => {
      void h.app.run('MEASUREGEOM', 'Q');
      await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
      const out = await press(h, { x: 1500, y: 1200 });
      h.app.cancel();
      await settle();
      return out.filter((t) => t.includes('방 면적표'));
    };
    expect(await quick()).toEqual(['방 면적표의 1번은 24.00 m²입니다. 고른 벽만 봅니다. 열린 자리를 막았습니다.']);
    await rule(h, { layers: { only: false, names: new Set() }, gap: 0 });
    expect(await quick()).toEqual([]);
  });
});
