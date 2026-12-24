// @vitest-environment jsdom
/**
 * 780차: 마구리 없이 끝난 두 줄 벽의 벽 속이 방에 붙지 않게 하고, 벽인지 알 수 없으면 재지 않고 까닭과 자리를 말한다. 답은 치수에서 손으로 셈한 것이다.
 *
 * 평면도(mm): 거실 6 × 4 m와 침실 4 × 4 m, 두께 200의 두 줄 벽. 사이 벽(6000~6200)의 문 자리 1000~1900에 마구리가 없고, 문짝과 문이 도는 호는 거실 쪽이다.
 * 거실은 문짝과 호로 닫힌다. 침실은 문간(0.2 × 0.9)과 문이 도는 자리까지이고, 막지 않으면 벽 속이 모두 붙는다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, type CadDocument, type Entity } from '../../src/core/model';
import { ROOMS_KEY } from '../../src/app/roomkeep';
import type { Ends } from '../../src/app/roomrule';
import { settle } from '../polish/real-app';
import { moveOps } from './roommove';
import { type Home, type Pt, arc, box, bytesOf, fresh, line, listOf, open, panel, press, put, run, start, word } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

const QUARTER = (Math.PI * 0.81) / 4;
const m = (a: number): string => a.toFixed(4);
/** 침실: 벽 속을 뺀 답과, 벽 속이 모두 붙은 답(겉 10.6 × 4.4 m에서 거실을 뺀 것) */
const RIGHT = 16 + 0.2 * 0.9 + QUARTER;
const LEAKED = 10.6 * 4.4 - (24 - QUARTER);
const runs = (...p: [number, number][]): Entity[] => p.slice(1).map((b, i) => line(...p[i]!, ...b));
interface Plan { more?: Entity[]; capped?: boolean; units?: number; right?: number; at?: Pt; window?: boolean }
const draw = ({ more = [], capped = false, units = 4, right = 10200, at = { x: 0, y: 0 }, window = false }: Plan) => (d: CadDocument): void => {
  Object.assign(d, { format: 'dwg' });
  d.header.set('$INSUNITS', units as never);
  const list = [
    box(-200, -200, right + 400, 4400),
    // window = 거실 아랫벽의 안쪽 줄이 1200 끊긴 창 자리
    ...runs([6000, 1000], [6000, 0], [window ? 3200 : 0, 0]), ...runs([window ? 2000 : 0, 0], [0, 0], [0, 4000], [6000, 4000], [6000, 1900]), ...runs([6200, 1900], [6200, 4000], [right, 4000], [right, 0], [6200, 0], [6200, 1000]),
    line(6000, 1000, 5100, 1000), arc(6000, 1000, 900, Math.PI / 2, Math.PI), word('거실', 2500, 2000), word('침실', 8000, 2000),
    ...(capped ? [line(6000, 1000, 6200, 1000), line(6000, 1900, 6200, 1900)] : []), ...more,
  ];
  put(d, MODEL_SPACE, ...(at.x || at.y ? moveOps(list, at.x, at.y).map((o) => (o as { after: Entity }).after) : list));
};
/** 침실의 오른쪽 벽에서 나온 두 단(사이 300, 길이 1000): 벽인지 알 수 없다 */
const STEPS = (): Entity[] => [line(10200, 3000, 9200, 3000), line(10200, 3300, 9200, 3300)];
const LIVING = { x: 1000, y: 700 };
const BED = { x: 7000, y: 700 };
async function visit(name: string, p: Plan = {}): Promise<Home> {
  document.body.replaceChildren();
  const { x, y } = p.at ?? { x: 0, y: 0 };
  const h = await open(draw(p), { mid: { x: 5000 + x, y: 2000 + y }, half: 9000 });
  h.st.saveName = name;
  h.st.units = { ...h.st.units, insunits: p.units ?? 4 };
  await start(h);
  return h;
}
/** 연 뒤 자리들을 누른다. 마지막으로 나온 줄 */
async function measure(p: Plan, spots: Pt[] = [BED], name = '평면도.dwg'): Promise<{ h: Home; out: string[] }> {
  const h = await visit(name, p);
  const out: string[] = [];
  for (const q of spots) out.push(...(await press(h, q)));
  return { h, out };
}
const rows = (h: Home): string[] => listOf(h).rooms.map((r) => `${r.name}|${r.state === 'vague' ? '?' : m(r.a / 1e6)}|${r.state}`);
const sub = (i = 0): string => panel().querySelectorAll('.rm-row .sub')[i]!.textContent!;
const big = (): string[] => [...panel().querySelectorAll('.rm-row .big')].map((x) => x.textContent!);
const pick = (): HTMLSelectElement => [...panel().querySelectorAll<HTMLElement>('.rm-field')].find((x) => x.textContent!.startsWith('막히지 않은 벽 끝'))!.querySelector('select')!;
async function choose(h: Home, v: Ends): Promise<void> {
  pick().value = v;
  pick().dispatchEvent(new Event('change'));
  await fresh(h);
}
async function csv(h: Home, key: string): Promise<{ lines: string[]; said: string[] }> {
  const said = await run(h, 'ROOMAREAS', key);
  return { said, lines: new TextDecoder().decode(await bytesOf(h.files.at(-1)!.blob)).replace(/^\uFEFF/, '').trim().split('\r\n') };
}

describe('막히지 않은 벽 끝', () => {
  it('벽 속을 빼고 재고, 막은 곳의 수와 자리를 줄과 비고에 적는다. 거실처럼 벽 끝이 닿지 않은 방은 그대로다', async () => {
    const { h } = await measure({}, [LIVING, BED]);
    expect([rows(h), sub(0).includes('벽 끝'), sub(1).includes('벽 끝 2곳을 막음'), listOf(h).rooms[1]!.jambs.map((x) => x.map((p) => `${p.x},${p.y}`).sort().join(' ')).sort()]).toEqual([
      [`거실|${m(24 - QUARTER)}|ok`, `침실|${m(RIGHT)}|ok`], false, true, ['6000,1000 6200,1000', '6000,1900 6200,1900'],
    ]);
    const { lines } = await csv(h, 'C');
    expect(lines.slice(1, 3).map((x) => x.split(',').at(-1))).toEqual(['', '막은 벽 끝: 2']);
  });
  it('막지 않기를 고르면 전과 같이 재고 그렇게 쟀다고 적는다', async () => {
    const { h } = await measure({});
    await choose(h, 'no');
    expect([rows(h), sub().includes('벽 끝'), panel().querySelector('.rm-rule')!.textContent]).toEqual([[`침실|${m(LEAKED)}|ok`], false, '벽 끝을 막지 않음']);
    expect((await csv(h, 'C')).lines[1]!.split(',').at(-1)).toBe('벽 끝 막지 않음');
    await choose(h, 'sure');
    expect([rows(h), panel().querySelector<HTMLElement>('.rm-rule')!.hidden]).toEqual([[`침실|${m(RIGHT)}|ok`], true]);
  });
  it('벽 끝이 막힌 도면은 고르기와 상관없이 같은 값이고 아무것도 덧붙지 않는다', async () => {
    const { h } = await measure({ capped: true }, [LIVING, BED]);
    const seen: unknown[] = [];
    for (const v of ['sure', 'all', 'no'] as const) {
      await choose(h, v);
      seen.push(listOf(h).rooms.map((r) => [r.a, r.per, r.name, r.jambs.length + r.doubts.length]));
    }
    expect([seen[1], seen[2], rows(h)]).toEqual([seen[0], seen[0], [`거실|${m(24 - QUARTER)}|ok`, `침실|${m(RIGHT)}|ok`]]);
  });
  it('빠른 측정은 그은 선만 보므로 넓이가 다르고, 방 면적표가 왜 다른지 덧붙인다', async () => {
    const { h } = await measure({});
    h.app.cancel();
    await settle();
    void h.app.run('MEASUREGEOM', 'Q');
    await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
    const out = await press(h, { x: 7200, y: 900 });
    h.app.cancel();
    await settle();
    expect(out.filter((t) => t.includes('방 면적표'))).toEqual([`방 면적표의 1번은 ${RIGHT.toFixed(2)} m²입니다. 막히지 않은 벽 끝을 막아 벽 속을 뺐습니다.`]);
  });
});

describe('벽인지 알 수 없을 때', () => {
  it('재지 않고 까닭과 자리를 말한다. 합계와 표에서 빠지고, 모두 막기나 막지 않기를 고르면 그 줄을 다시 잰다', async () => {
    const { h, out } = await measure({ more: STEPS() }, [LIVING, BED]);
    expect([rows(h), out.at(-1), big()[1], sub(1), listOf(h).rooms[1]!.doubts]).toEqual([
      [`거실|${m(24 - QUARTER)}|ok`, '침실|?|vague'], expect.stringMatching(/벽인지 알 수 없어 재지 않았습니다/), '?', '벽인지 알 수 없는 끝 1곳이 있어 재지 않았습니다', [expect.arrayContaining([{ x: 9200, y: 3000 }, { x: 9200, y: 3300 }])],
    ]);
    // 뺀 넓이에 긋는 취소선을 「?」에 그으면 「2」로 읽힌다
    expect(getComputedStyle([...panel().querySelectorAll<HTMLElement>('.rm-row .big')][1]!).textDecoration).not.toContain('line-through');
    const { lines, said } = await csv(h, 'C');
    expect([lines.filter((x) => x.includes('침실')), said]).toEqual([[], expect.arrayContaining(['재지 못했거나 겹친 줄 1개는 뺐습니다.'])]);
    // 같은 방을 다시 눌러도 줄이 늘지 않는다
    await start(h);
    await press(h, { x: 7500, y: 500 });
    expect(rows(h)).toHaveLength(2);
    await choose(h, 'all');
    expect([rows(h)[1], sub(1).includes('벽 끝 3곳을 막음')]).toEqual([`침실|${m(RIGHT - 0.3)}|ok`, true]);
    await choose(h, 'no');
    expect(rows(h)[1]).toBe(`침실|${m(LEAKED)}|ok`);
  });
  it('막은 벽 끝이 없으면 전과 같이 재되, 벽일 수도 있는 자리가 든 값이라고 적는다', async () => {
    const { h } = await measure({ more: STEPS(), capped: true });
    expect([rows(h), sub().includes('벽인지 알 수 없는 끝 1곳은 막지 않음'), (await csv(h, 'C')).lines[1]!.split(',').at(-1)]).toEqual([[`침실|${m(RIGHT)}|ok`], true, '벽인지 모를 두 줄 사이 포함']);
  });
  it('도면의 단위를 모르면 벽의 두께를 가늠할 수 없다: 단위를 고르면 잰다', async () => {
    const { h, out } = await measure({ units: 0 });
    expect([rows(h), out.at(-1), sub()]).toEqual([['침실|?|vague'], expect.stringMatching(/도면의 단위를 고르십시오/), '단위를 몰라 벽 끝인지 알 수 없어 재지 않았습니다']);
    h.rooms.setUnit(listOf(h), 4);
    await fresh(h);
    expect(rows(h)).toEqual([`침실|${m(RIGHT)}|ok`]);
  });
  it('단위를 몰라도 벽 끝이 막힌 도면은 잰다', async () => {
    const { h } = await measure({ units: 0, capped: true });
    expect(rows(h)).toEqual([`침실|${m(RIGHT)}|ok`]);
  });
});

describe('간직한 목록', () => {
  const past = (h: Home): string[] => h.rooms.pastRows(listOf(h)).map((r) => [r.name, r.verdict, r.was === null ? '-' : m(r.was / 1e6), r.now === null ? '-' : m(r.now / 1e6)].join('|'));
  const band = (): string => panel().querySelector('.rm-past')!.textContent!;
  /** 779차가 간직한 목록: 벽 끝을 막지 않고 쟀고, 고르기에 벽 끝이 없다 */
  async function old(p: Plan = {}, spots: Pt[] = [LIVING, BED]): Promise<void> {
    const h = await visit('평면도.dwg', p);
    h.rooms.setRule(listOf(h), { ...listOf(h).rule, ends: 'no' });
    for (const q of spots) await press(h, q);
    const all = JSON.parse(localStorage.getItem(ROOMS_KEY)!) as { lists: { rule: { ends?: string } }[] };
    for (const l of all.lists) delete l.rule.ends;
    localStorage.setItem(ROOMS_KEY, JSON.stringify(all));
  }
  it('도면은 그대로인데 벽 끝을 막아 넓이가 줄었으면 「재는 법이 달라짐」이라 하고 까닭을 적는다', async () => {
    await old();
    const h = await visit('평면도_v2.dwg');
    await fresh(h);
    expect([past(h), listOf(h).rule.ends, sub(1).includes('재는 법이 달라짐'), band().includes('지금은 벽 속을 뺍니다'), band().includes('벽이나 막을 틈을 다르게')]).toEqual([
      [`거실|same|${m(24 - QUARTER)}|${m(24 - QUARTER)}`, `침실|rule|${m(LEAKED)}|${m(RIGHT)}`], 'sure', true, true, false,
    ]);
    const { lines } = await csv(h, 'D');
    expect(lines.filter((x) => x.includes('재는 법이 달라짐'))).toHaveLength(1);
  });
  it('앞 값에 벽 속으로 이어진 옆방까지 들어 있었으면 그 자리에 다른 방이 더 있다고 알린다', async () => {
    await old({ window: true }, [LIVING]);
    const h = await visit('평면도_v2.dwg', { window: true });
    await fresh(h);
    expect([past(h), sub().includes('앞 방의 자리에 다른 방이 더 있습니다')]).toEqual([[`거실|rule|${m(10.6 * 4.4)}|${m(24 - QUARTER + 1.2 * 0.2)}`], true]);
  });
  it('옮겨진 도면도 앞에 막지 않고 잰 모양으로 찾아 따라간다', async () => {
    await old({}, [BED]);
    const h = await visit('평면도_v2.dwg', { at: { x: 52000, y: 31000 } });
    await fresh(h);
    expect([past(h), h.rooms.fit(listOf(h))]).toEqual([[`침실|rule|${m(LEAKED)}|${m(RIGHT)}`], 'moved']);
  });
  it('방의 크기도 달라졌으면 「달라짐」이다', async () => {
    await old();
    const h = await visit('평면도_v2.dwg', { right: 10700 });
    await fresh(h);
    expect(past(h)).toEqual([`거실|same|${m(24 - QUARTER)}|${m(24 - QUARTER)}`, `침실|changed|${m(LEAKED)}|${m(RIGHT + 2)}`]);
  });
  it('새 판에서 벽인지 알 수 없게 되었으면 닫히지 않았다고 하지 않는다', async () => {
    await old();
    const h = await visit('평면도_v2.dwg', { more: STEPS() });
    await fresh(h);
    expect([past(h)[1], sub(1), band().includes('벽 끝을 알 수 없음')]).toEqual([`침실|vague|${m(LEAKED)}|-`, `벽인지 알 수 없는 끝 1곳이 있어 재지 않았습니다 · 앞 값: ${LEAKED.toFixed(2)} m²`, true]);
  });
  it('막지 않기를 고른 목록은 다시 열어도 막지 않고 잰다', async () => {
    const a = await visit('평면도.dwg');
    await choose(a, 'no');
    for (const q of [LIVING, BED]) await press(a, q);
    const h = await visit('평면도_v2.dwg');
    await fresh(h);
    panel().querySelector<HTMLButtonElement>('.set')!.click();
    expect([past(h).map((x) => x.split('|')[1]), listOf(h).rule.ends, pick().value]).toEqual([['same', 'same'], 'no', 'no']);
  });
  it('재지 않은 줄만 있는 목록도 남고, 다시 열면 그 줄이 그대로 있다. 이제 잴 수 있으면 견줄 앞 값이 없다고 한다', async () => {
    await measure({ more: STEPS() }, [BED]);
    const h = await visit('평면도.dwg', { more: STEPS() });
    await fresh(h);
    expect(rows(h)).toEqual(['침실|?|vague']);
    const b = await visit('평면도_v2.dwg');
    await fresh(b);
    expect([rows(b), past(b)]).toEqual([[`침실|${m(RIGHT)}|ok`], [`침실|back|-|${m(RIGHT)}`]]);
  });
});
