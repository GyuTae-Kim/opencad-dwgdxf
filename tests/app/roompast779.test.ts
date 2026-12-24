// @vitest-environment jsdom
/**
 * 779차: 잰 방을 이 브라우저에 간직하고, 다시 열거나 새 판을 열면 지금 도면으로 다시 재어 앞 값과 견준다. 답은 평면도를 만든 쪽에서 치수로 셈한 것이다.
 *
 * 평면도(mm): 가로 10 m, 세로 7 m. 거실 6 × 4 m · 침실 4 × 4 m가 아래, 주방 5 × 3 m(기둥 0.5 × 0.5 m) · 욕실 5 × 3 m가 위에 있다. 이웃한 방은 벽 하나를 함께 쓴다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, type CadDocument, type Entity } from '../../src/core/model';
import { ROOMS_KEY, keptLists } from '../../src/app/roomkeep';
import { settle } from '../polish/real-app';
import { type Home, type Pt, box, bytesOf, edit, fresh, line, listOf, open, panel, press, put, run, start, word } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

interface Plan {
  /** 거실과 침실 사이 벽, 아래와 위 사이 벽의 자리. null이면 벽이 없다 */
  mid?: number | null;
  floor?: number;
  names?: (string | null)[];
  /** 더 그릴 것(배율과 옮김을 함께 받는다) */
  more?: Entity[];
  /** 뺄 벽: 침실의 오른쪽 */
  open?: boolean;
  scale?: number;
  dx?: number;
  dy?: number;
  layer?: string;
  units?: number;
  mark?: string;
}
const NAMES = ['거실', '침실', '주방', '욕실'];
function entities({ mid = 6000, floor = 4000, names = NAMES, more = [], open: gone = false, layer = 'A-WALL' }: Plan): Entity[] {
  const W = (x0: number, y0: number, x1: number, y1: number): Entity => line(x0, y0, x1, y1, layer);
  const at: [number, number][] = [[1000, 3300], [8500, 3300], [600, 6300], [8000, 6300]];
  return [
    W(0, 0, 10000, 0), ...(gone ? [W(10000, floor, 10000, 7000)] : [W(10000, 0, 10000, 7000)]), W(10000, 7000, 0, 7000), W(0, 7000, 0, 0), W(0, floor, 10000, floor), W(5000, floor, 5000, 7000),
    ...(mid === null ? [] : [W(mid, 0, mid, floor)]),
    box(3000, 5000, 500, 500, layer),
    ...names.flatMap((n, i) => (n === null ? [] : [word(n, ...at[i]!, 250, 'A-ANNO')])),
    ...more,
  ];
}
const V = (p: { x: number; y: number; z: number }, k: number, x: number, y: number) => ({ x: p.x * k + x, y: p.y * k + y, z: p.z });
/** 도면 전체의 크기를 바꾸고 옮긴다 */
function moved(e: Entity, k: number, x: number, y: number): Entity {
  const o = { ...e } as Record<string, unknown> & Entity;
  for (const f of ['start', 'end', 'insert']) if (o[f]) o[f] = V(o[f] as never, k, x, y);
  if (o.type === 'LWPOLYLINE') o.verts = Float64Array.from((o as unknown as { verts: Float64Array }).verts, (v, i) => (i % 3 === 2 ? v : v * k + (i % 3 ? y : x)));
  if (typeof o.height === 'number') o.height *= k;
  return o;
}
const draw = (p: Plan = {}) => (d: CadDocument): void => {
  Object.assign(d, { format: 'dwg' });
  for (const [i, name] of ['A-WALL', 'A-ANNO'].entries()) if (name !== 'A-WALL' || (p.layer ?? 'A-WALL') === 'A-WALL') d.layers.set(name, { ...d.layers.get('0')!, name, handle: `7${i}F` });
  if (p.layer && !d.layers.has(p.layer)) d.layers.set(p.layer, { ...d.layers.get('0')!, name: p.layer, handle: '7AF' });
  d.header.set('$INSUNITS', (p.units ?? 4) as never);
  if (p.mark) d.header.set('$FINGERPRINTGUID', p.mark as never);
  put(d, MODEL_SPACE, ...entities(p).map((e) => moved(e, p.scale ?? 1, p.dx ?? 0, p.dy ?? 0)));
};
const SPOTS: Pt[] = [{ x: 3000, y: 1500 }, { x: 7200, y: 1500 }, { x: 1500, y: 5000 }, { x: 7000, y: 5000 }];
const VIEW = { mid: { x: 5000, y: 3500 }, half: 9000 };

/** 도면을 열고 방 면적표를 부른다 */
async function visit(name: string, p: Plan = {}, wait = true): Promise<Home> {
  document.body.replaceChildren();
  const h = await open((d) => {
    draw(p)(d);
  }, { mid: { x: VIEW.mid.x * (p.scale ?? 1) + (p.dx ?? 0), y: VIEW.mid.y * (p.scale ?? 1) + (p.dy ?? 0) }, half: VIEW.half * (p.scale ?? 1) });
  h.st.saveName = name;
  // 도면의 단위와 배치는 연 뒤에 정한다
  h.st.units = { ...h.st.units, insunits: p.units ?? 4 };
  if (wait) await start(h);
  return h;
}
/** 방 넷을 누른 도면을 열고 닫는다 */
async function first(name = '평면도.dwg', p: Plan = {}, spots = SPOTS): Promise<Home> {
  const h = await visit(name, p);
  for (const q of spots) await press(h, q);
  return h;
}
const m2 = (a: number | null): string => (a === null ? '-' : (a / 1e6).toFixed(4));
/** 줄: 이름 · 판정 · 앞 넓이 · 지금 넓이(㎡) */
const rows = (h: Home): string[] => {
  const l = listOf(h);
  return h.rooms.pastRows(l).map((r) => [r.name, r.verdict, m2(r.was), m2(r.now)].join('|'));
};
const all = (h: Home): string[] => listOf(h).rooms.map((r) => `${r.name}|${r.state}|${m2(r.a)}`);
const band = (): string => (panel().querySelector<HTMLElement>('.rm-past')!.hidden ? '' : panel().querySelector('.rm-past')!.textContent!);
const button = (text: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === text)!;
const tap = async (text: string): Promise<void> => {
  button(text).click();
  await settle();
  await vi.waitFor(() => expect(listOf(home!).job).toBeNull());
  await settle();
};
let home: Home | null = null;
const see = async (...a: Parameters<typeof visit>): Promise<Home> => (home = await visit(...a));

const FOUR = ['거실|ok|24.0000', '침실|ok|16.0000', '주방|ok|14.7500', '욕실|ok|15.0000'];

describe('다시 열면 지금 도면으로 다시 잰다', () => {
  it('그대로인 도면은 방 넷이 모두 같다. 열어 보기만 해서는 고침도 새 기록도 없다', async () => {
    const h = await first();
    expect(all(h)).toEqual(FOUR);
    const kept = localStorage.getItem(ROOMS_KEY);
    const again = await see('평면도.dwg');
    expect([all(again), listOf(again).past, again.st.session.dirty, band().replace(/\s·\s평면도.*$/, '')]).toEqual([FOUR, null, false, '앞에 잰 값과 모두 같습니다. 평면도.dwg · ' + band().split(' · ')[1]]);
    expect(localStorage.getItem(ROOMS_KEY)).toBe(kept);
  });
});

/** 새 판을 만든 쪽의 답: 방마다 판정과 앞뒤 넓이(㎡) */
const V2: Record<string, { p: Plan; want: string[]; rule?: 'wall' }> = {
  '그대로': { p: {}, want: ['거실|same|24.0000|24.0000', '침실|same|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '벽을 옮김': { p: { mid: 6500 }, want: ['거실|changed|24.0000|26.0000', '침실|changed|16.0000|14.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '문을 냄': { p: { open: true }, want: ['거실|same|24.0000|24.0000', '침실|gone|16.0000|-', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '방 둘을 합치고 한 이름을 지움': { p: { mid: null, names: ['거실', null, '주방', '욕실'] }, want: ['거실|changed|24.0000|40.0000', '거실|merged|16.0000|-', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '이름을 바꿈': { p: { names: ['거실', '안방', '주방', '욕실'] }, want: ['거실|same|24.0000|24.0000', '안방|renamed|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '이름과 벽을 함께 바꿈': { p: { mid: 6500, names: ['거실', '안방', '주방', '욕실'] }, want: ['거실|changed|24.0000|26.0000', '안방|other|16.0000|14.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '이름 글을 지움': { p: { names: ['거실', null, '주방', '욕실'] }, want: ['거실|same|24.0000|24.0000', '침실|same|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '두 방의 이름을 맞바꿈': { p: { names: ['침실', '거실', '주방', '욕실'] }, want: ['침실|renamed|24.0000|24.0000', '거실|renamed|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '방을 나눔': { p: { more: [line(3000, 0, 3000, 4000, 'A-WALL')] }, want: ['거실|changed|24.0000|12.0000', '침실|same|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '누른 자리와 방 가운데에 가구가 들어섬': { p: { more: [box(2000, 1000, 2500, 1500, 'A-WALL')] }, want: ['거실|changed|24.0000|20.2500', '침실|same|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '도면 전체를 옮김': { p: { dx: 512345.678, dy: -20000 }, want: ['거실|same|24.0000|24.0000', '침실|same|16.0000|16.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
  '옮기고 벽도 옮김': { p: { dx: 50000, dy: 30000, mid: 6500 }, want: ['거실|changed|24.0000|26.0000', '침실|changed|16.0000|14.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'] },
};

describe('도면의 새 판에서 앞 판의 방을 다시 잰다', () => {
  for (const [what, { p, want }] of Object.entries(V2))
    it(`${what}: 방마다의 판정과 앞뒤 값이 답과 같다`, async () => {
      await first();
      const h = await see('평면도_v2.dwg', p);
      expect([rows(h), h.st.session.dirty, listOf(h).offer]).toEqual([want, false, null]);
    });
  it('나뉜 방의 남은 자리를 알리고, 그 자리를 누르면 말이 사라지고 앞 목록에 없던 줄이 된다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', V2['방을 나눔']!.p);
    const tells = (): boolean => panel().textContent!.includes('앞 방의 자리에 다른 방이 더 있습니다');
    expect(tells()).toBe(true);
    const l = listOf(h);
    await press(h, l.rooms[0]!.inside({ x: 5000, y: 1500 }) ? { x: 1500, y: 1500 } : { x: 5000, y: 1500 });
    expect([tells(), rows(h).at(-1)]).toEqual([false, '|fresh|-|12.0000']);
  });
});

const G = '{11111111-2222-3333-4444-555555555555}';
/** 벽의 자리와 이름이 모두 다른 집 */
const OTHER: Plan = { mid: 4300, floor: 3400, names: ['회의실', '창고', '탕비실', '복도'] };

describe('어느 목록을 쓸지', () => {
  it('이름이 같아도 방이 제자리에 없으면 묻는다. 쓰지 않으면 빈 목록이고, 쓰면 다른 방으로 보인다고 한다', async () => {
    await first();
    const h = await see('평면도.dwg', OTHER);
    expect([listOf(h).rooms.length, band().includes('파일 이름은 맞지만 목록의 방이 이 도면의 제자리에 없습니다')]).toEqual([0, true]);
    await tap('쓰지 않기');
    expect([listOf(h).rooms.length, band()]).toEqual([0, '']);
    const again = await see('평면도.dwg', OTHER);
    await tap('이 목록 쓰기');
    expect(rows(again).map((r) => r.split('|').slice(0, 2).join('|'))).toEqual(['회의실|other', '창고|other', '탕비실|other', '복도|other']);
    expect(rows(again).map((r) => r.split('|')[2])).toEqual(['24.0000', '16.0000', '14.7500', '15.0000']);
  });
  it('다른 이름의 도면은 지문과 방이 모두 맞을 때만 묻는다. 지문만 같으면(템플릿) 아무 말도 하지 않는다', async () => {
    await first('평면도.dwg', { mark: G });
    const h = await see('제출용.dwg', { mark: G });
    expect([listOf(h).rooms.length, band().includes('같은 도면에서 나온 것으로 보입니다')]).toEqual([0, true]);
    await tap('이 목록 쓰기');
    expect(rows(h)).toEqual(V2['그대로']!.want);
    expect([listOf(await see('다른 집.dwg', { ...OTHER, mark: G })).offer, band()]).toEqual([null, '']);
    expect([listOf(await see('지문 없는 집.dwg')).offer, band()]).toEqual([null, '']);
  });
  it('도면의 일부만 옮겨졌으면 묻는다', async () => {
    await first();
    document.body.replaceChildren();
    // 평면도는 옮겨지고 범위를 정하는 테두리는 그대로다
    const h = await open((d) => {
      draw({ dx: 40000 })(d);
      put(d, MODEL_SPACE, box(-1000, -1000, 90000, 20000, '0'));
    }, VIEW);
    h.st.saveName = '평면도.dwg';
    home = h;
    await start(h);
    expect(band()).toContain('목록의 방들을 옮겨진 자리에서 찾았습니다. 도면 전체가 옮겨진 것은 아닙니다.');
    await tap('이 목록 쓰기');
    expect(rows(h)).toEqual(V2['그대로']!.want);
    expect(band()).toContain('도면이 옮겨져 그만큼 따라가 쟀습니다.');
  });
  it('같은 평면이 두 곳에 그려진 도면으로 바뀌었으면 묻는다', async () => {
    await first();
    document.body.replaceChildren();
    const h = await open((d) => {
      draw({ dx: 40000 })(d);
      put(d, MODEL_SPACE, ...entities({}).map((e) => ({ ...moved(e, 1, 60000, 0), handle: `F${e.handle}` }) as Entity));
    }, VIEW);
    h.st.saveName = '평면도.dwg';
    home = h;
    await start(h);
    expect(band()).toContain('같은 모양의 평면이 여러 곳에 있습니다');
  });
  /** 점마다 옮긴 새 판을 연다. deg = 이름 글의 각 */
  async function remade(at: (x: number, y: number) => [number, number], deg: number): Promise<Home> {
    document.body.replaceChildren();
    const h = await open((d) => {
      draw()(d);
      for (const e of d.blocks.get(MODEL_SPACE)!.entities as unknown as (Record<string, { x: number; y: number } | undefined> & { type: string; verts: Float64Array; rotation: number })[]) {
        for (const p of [e.start, e.end, e.insert]) if (p) [p.x, p.y] = at(p.x, p.y);
        if (e.type === 'LWPOLYLINE') for (let i = 0; i < e.verts.length; i += 3) [e.verts[i], e.verts[i + 1]] = at(e.verts[i]!, e.verts[i + 1]!);
        if (e.type === 'TEXT') e.rotation = (deg * Math.PI) / 180;
      }
    }, VIEW);
    h.st.saveName = '평면도_v2.dwg';
    home = h;
    await start(h);
    return h;
  }
  it('돌아간 새 판은 묻지 않고 돌려 견주고, 몇 도 돌렸는지 판과 명령행에 적는다(781차)', async () => {
    await first();
    const h = await remade((x, y) => [-y, x], 90);
    const told = '앞 판을 시계 반대 방향으로 90° 돌려 견줬습니다.';
    expect([rows(h), band().includes(told), band().includes('도면이 옮겨져'), h.out().includes(told)]).toEqual([V2['그대로']!.want, true, false, true]);
    const [c, n] = [Math.cos(-0.2), Math.sin(-0.2)];
    const tilted = await remade((x, y) => [x * c - y * n + 7000, x * n + y * c], (-0.2 * 180) / Math.PI);
    // -0.2 rad = -11.459°. 견주는 앞 목록은 바로 앞에 잰 90° 판이다
    expect([rows(tilted), band().includes('앞 판을 시계 방향으로 101.46° 돌려 견줬습니다.')]).toEqual([V2['그대로']!.want, true]);
  });
  it('한 층만 옮긴 새 판은 묻지 않고 층마다 따라가고, 몇 번 줄을 어떻게 견줬는지 판과 명령행에 적는다(782차)', async () => {
    /** 1층과, dx · dy만큼 옮겨 그린 똑같은 2층 */
    const floors = (name: string, dx: number, dy: number): Promise<Home> => {
      document.body.replaceChildren();
      return open((d) => {
        draw()(d);
        put(d, MODEL_SPACE, ...entities({}).map((e) => ({ ...moved(e, 1, dx, dy), handle: `F${e.handle}` }) as Entity));
      }, { mid: { x: 25000, y: 13000 }, half: 40000 }).then(async (h) => ((h.st.saveName = name), await start(h), h));
    };
    const h = await floors('평면도.dwg', 40000, 0);
    for (const q of [...SPOTS, ...SPOTS.map((p) => ({ x: p.x + 40000, y: p.y }))]) await press(h, q);
    home = await floors('평면도_v2.dwg', 40000, 20000);
    expect(rows(home)).toEqual([...V2['그대로']!.want, ...V2['그대로']!.want]);
    for (const told of ['1–4번은 제자리에서 견줬습니다.', '5–8번은 옮겨진 자리에서 견줬습니다.']) expect([band().includes(told), home.out().includes(told)]).toEqual([true, true]);
    expect(band()).not.toContain('도면이 옮겨져');
  });
  it('거울로 뒤집힌 새 판은 묻는 자리와, 쓴다고 한 뒤의 띠에 따라가지 않은 까닭을 적는다(781차)', async () => {
    await first();
    const h = await remade((x, y) => [-x, y], 0);
    const why = '도면이 거울처럼 뒤집힌 것으로 보입니다. 뒤집힌 판의 방은 따라가지 않습니다.';
    expect([listOf(h).rooms.length, band().includes(why), band().includes('다른 도면일 수 있습니다')]).toEqual([0, true, false]);
    await tap('이 목록 쓰기');
    // 맞는 방 하나를 따라 옮긴 자리에서 쟀어도, 따라가지 않았다면서 따라갔다고 하지 않는다
    expect([listOf(h).rooms.length, band().includes(why), listOf(h).past!.to.x !== 0, band().includes('도면이 옮겨져')]).toEqual([4, true, true, false]);
  });
  it('이름도 지문도 다르면 직접 골라 쓰고, 기록을 지울 수 있다', async () => {
    await first();
    const h = await see('전혀 다른 이름.dwg');
    expect(band()).toBe('');
    button('앞 목록 가져오기').click();
    expect(panel().querySelector<HTMLSelectElement>('.rm-past select')!.options[0]!.textContent).toMatch(/^평면도\.dwg · .+ · 방 4곳$/);
    await tap('이 목록 쓰기');
    expect(rows(h)).toEqual(V2['그대로']!.want);
    await see('또 다른 이름.dwg');
    button('앞 목록 가져오기').click();
    button('이 기록 지우기').click();
    await vi.waitFor(() => expect([...document.querySelectorAll('button')].some((b) => b.textContent === '지우기')).toBe(true));
    [...document.querySelectorAll('button')].find((b) => b.textContent === '지우기')!.click();
    await settle();
    expect(keptLists().map((k) => k.name)).toEqual(['평면도.dwg']);
  });
});

describe('띠의 단추', () => {
  // 침실이 열려 한 줄은 닫히지 않는다
  const FAR: Plan = { ...OTHER, open: true };
  const at = (): string => (document.activeElement as HTMLElement).title || document.activeElement!.textContent!;
  it('두 번 눌러도 목록을 한 번만 쓴다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', FAR);
    expect(band()).toContain('앞 목록을 쓸까요?');
    const use = button('이 목록 쓰기');
    use.click();
    use.click();
    await vi.waitFor(() => expect(listOf(h).job).toBeNull());
    await settle();
    expect(listOf(h).rooms.map((r) => r.state)).toEqual(['ok', 'open', 'ok', 'ok']);
  });
  /** 휴대폰 규칙(rm-adding 동안 감추는 것)을 매체와 상관없이 대어 보이는 단추와 합계 자리의 글 */
  const phone = (): string[] => {
    const css = document.getElementById('rm-style')!.textContent!;
    const hide = /\{([^{}]+)\{display:none\}/.exec(css.slice(css.lastIndexOf('@media (max-width:599.98px),(max-height:479.98px)')))![1]!;
    expect(panel().classList.contains('rm-adding')).toBe(true);
    return [...panel().querySelectorAll<HTMLElement>('.rm-acts button,.rm-past button,.rm-sum')].filter((e) => !e.closest(hide)).map((e) => (e.matches('.rm-sum') ? '합계' : e.textContent!));
  };
  it('휴대폰에서 방을 누르는 동안에도 빈 목록의 「앞 목록 가져오기」는 보인다(빈 판은 명령을 끝내면 닫혀 다른 때가 없다)', async () => {
    await first();
    expect(phone()).toEqual(['합계']);
    await see('다른 이름.dwg');
    expect(phone()).toEqual(['합계', '앞 목록 가져오기']);
    await press(home!, SPOTS[0]!);
    expect(phone()).toEqual(['합계']);
    button('모두 지우기').click();
    expect(phone()).toContain('지운 목록 되살리기');
  });
  it('휴대폰에서 쓸지 물을 때는 답할 단추를, 견줄 때는 줄을 앞세운다', async () => {
    await first();
    await see('평면도_v2.dwg', FAR);
    expect(phone()).toEqual(['이 목록 쓰기', '쓰지 않기']);
    await tap('이 목록 쓰기');
    expect([band().includes('견준 CSV 저장'), phone()]).toEqual([true, ['합계']]);
  });
  it('눕힌 휴대폰에서 명령이 끝난 판은 통째로 굴러간다: 합계와 단추가 줄과 앞 목록의 띠를 높이 0으로 누르지 않는다(782차)', async () => {
    await first();
    const css = document.getElementById('rm-style')!.textContent!;
    const low = css.slice(css.lastIndexOf('@media (max-height:479.98px){'));
    // jsdom은 높이를 재지 않으므로 규칙을 본다. 재는 동안(rm-adding)에는 판의 크기를 그대로 두므로 들지 않는다
    for (const rule of ['.rm-panel:not(.rm-adding){overflow-y:auto;scroll-padding-top:50px}', '.rm-panel:not(.rm-adding)>*{flex-shrink:0}', '.rm-panel:not(.rm-adding) .rm-head{position:sticky;top:0;']) expect(low).toContain(rule);
  });
  it('띠가 바뀌어도 초점이 판에 남는다: 같은 차례의 단추로, 단추가 없으면 설정 단추로', async () => {
    await first();
    await see('평면도_v2.dwg', FAR);
    button('이 목록 쓰기').focus();
    await tap('이 목록 쓰기');
    const used = at();
    button('앞 값 지우기').focus();
    await tap('앞 값 지우기');
    const ended = at();
    await see('다른 이름.dwg');
    button('앞 목록 가져오기').click();
    const opened = document.activeElement!.tagName;
    button('취소').focus();
    await tap('취소');
    expect([used, ended, opened, at()]).toEqual(['견준 CSV 저장', '벽과 틈 설정', 'SELECT', '벽과 틈 설정']);
  });
});

describe('단위와 고르기도 함께 간직한다', () => {
  it('밀리미터 도면을 미터로 바꾼 새 판: 같은 크기면 같음이고 앞 값은 지금 단위로 보인다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', { units: 6, scale: 0.001, mid: 6500 });
    const l = listOf(h);
    expect([h.rooms.pastRows(l).map((r) => `${r.name}|${r.verdict}|${r.was!.toFixed(4)}|${r.now!.toFixed(4)}`), h.rooms.fit(l), band().includes('도면의 크기가 바뀌어 맞춰 견줬습니다.')]).toEqual([['거실|changed|24.0000|26.0000', '침실|changed|16.0000|14.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000'], 'scaled', true]);
  });
  it('그림은 그대로인데 단위만 바뀌었으면 모든 방의 크기가 달라진 것이고 단위를 확인하라고 한다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', { units: 5 });
    const l = listOf(h);
    // 1 cm = 10 mm: 앞 24 ㎡는 지금 단위로 24e4 cm²
    expect([h.rooms.pastRows(l).map((r) => `${r.verdict}|${r.was}|${r.now}`)[0], h.rooms.fit(l), band().includes('도면의 단위를 확인하십시오')]).toEqual(['changed|240000|24000000', 'units', true]);
  });
  it('벽 도면층과 막을 틈을 이어 쓴다. 도면층의 이름이 바뀌었으면 없는 도면층을 말하고 닫히지 않는다고 한다', async () => {
    const doors: Plan = { more: [line(7000, 0, 7000, 1500, 'A-ANNO')] };
    const a = await visit('평면도.dwg', doors);
    a.rooms.setRule(listOf(a), { layers: { only: true, names: new Set(['A-WALL']) }, broken: true, isles: true, gap: 900, ends: 'sure' });
    for (const q of SPOTS) await press(a, q);
    const h = await see('평면도_v2.dwg', doors);
    const { rule } = listOf(h);
    expect([rows(h), [...rule.layers.names], rule.layers.only, rule.gap]).toEqual([V2['그대로']!.want, ['A-WALL'], true, 900]);
    const c = await see('평면도_v3.dwg', { ...doors, layer: 'WALL' });
    expect([rows(c).map((r) => r.split('|')[1]), panel().querySelector('.rm-rule')!.textContent]).toEqual([['gone', 'gone', 'gone', 'gone'], expect.stringContaining('이 도면에 없는 도면층: A-WALL')]);
    // 새 도면층을 벽으로 고르면 앞 값과 다시 견준다
    c.rooms.setRule(listOf(c), { ...listOf(c).rule, layers: { only: true, names: new Set(['WALL']) } });
    await fresh(c);
    expect([rows(c), band().includes('벽이나 막을 틈을 다르게 고르고')]).toEqual([V2['그대로']!.want, true]);
  });
  it('안쪽 도형을 넣고 재면 앞 값도 넣은 값이다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', { mid: 6500 });
    h.rooms.setRule(listOf(h), { ...listOf(h).rule, isles: false });
    await fresh(h);
    expect(rows(h)[2]).toBe('주방|same|15.0000|15.0000');
  });
});

describe('이름', () => {
  it('고친 이름은 같은 방에 이어 붙고, 도면의 이름이 바뀐 방과 다른 방으로 보이는 자리에는 붙지 않는다', async () => {
    const a = await first();
    for (const [i, n] of ['거실(확장)', '침실 A', '부엌', '화장실'].entries()) a.rooms.rename(listOf(a), listOf(a).rooms[i]!.id, n);
    await fresh(a);
    await settle();
    const h = await see('평면도_v2.dwg', { mid: 6500, names: ['거실', '안방', '팬트리', '욕실'] });
    expect(rows(h).map((r) => r.split('|').slice(0, 2).join('|'))).toEqual(['거실(확장)|changed', '안방|other', '팬트리|renamed', '화장실|same']);
    expect(h.rooms.pastRows(listOf(h)).map((r) => r.wasName)).toEqual(['거실(확장)', '침실 A', '부엌', '화장실']);
  });
  it('같은 방이라고 하면 견주고, 그 말은 다시 열어도 남는다', async () => {
    await first();
    const p: Plan = { mid: 6500, names: ['거실', '안방', '주방', '욕실'] };
    const h = await see('평면도_v2.dwg', p);
    await tap('같은 방으로 보기');
    expect(rows(h)[1]).toBe('안방|changed|16.0000|14.0000');
    const again = await see('평면도_v2.dwg', p);
    expect(rows(again)).toEqual(['거실|changed|24.0000|26.0000', '안방|changed|16.0000|14.0000', '주방|same|14.7500|14.7500', '욕실|same|15.0000|15.0000']);
  });
  it('새 판을 다시 열면 지난번에 잰 값과 같다는 말 뒤에 판과 같은 수를 앞 판의 이름과 함께 적는다', async () => {
    const said = (h: Home): string[] => (h.app.cmd as unknown as { lines: { text: string; cls?: string }[] }).lines.filter((q) => q.cls === 'res').map((q) => q.text.replace(/\(.*?\)/, ''));
    await first();
    const h = await see('평면도_v2.dwg', { mid: 6500 });
    expect(said(h)).toEqual(['평면도.dwg에서 잰 방 4곳을 지금 도면으로 다시 쟀습니다.', '같음 2 · 달라짐 2']);
    const again = await see('평면도_v2.dwg', { mid: 6500 });
    expect(said(again)).toEqual(['평면도_v2.dwg에서 잰 방 4곳을 지금 도면으로 다시 쟀습니다.', '앞에 잰 값과 모두 같습니다.', '앞 목록 평면도.dwg · 같음 2 · 달라짐 2']);
    expect(band()).toContain('같음 2 · 달라짐 2');
  });
});

const kept = (): Record<string, string[]> => Object.fromEntries(keptLists().map((k) => [k.name, k.rooms.map((r) => `${r.name}|${r.ok ? m2(r.raw) : '-'}${r.loose ? '|loose' : ''}`)]));
const KEPT = ['거실|24.0000', '침실|16.0000', '주방|14.7500', '욕실|15.0000'];
/** 거실과 침실 사이 벽을 x로 옮긴다 */
const moveWall = (h: Home, x: number): Promise<void> => {
  const e = h.doc.blocks.get(MODEL_SPACE)!.entities.find((q) => q.type === 'LINE' && (q as unknown as { start: Pt; end: Pt }).start.x === (q as unknown as { start: Pt; end: Pt }).end.x && ![0, 5000, 10000].includes((q as unknown as { start: Pt }).start.x))! as unknown as { start: Pt; end: Pt };
  return edit(h, [{ kind: 'modify', before: e, after: { ...e, start: { ...e.start, x }, end: { ...e.end, x } } } as never]);
};
const saved = async (h: Home, name = h.st.saveName): Promise<void> => {
  const { savedListeners } = await import('../../src/app/save');
  h.st.saveName = name;
  h.st.session.markSaved();
  for (const f of savedListeners) f(h.st, new Blob([]), name);
  await fresh(h);
  await settle();
};

describe('간직한 것이 놓이는 때', () => {
  it('고치는 동안에는 파일의 값을 지키고, 새 줄만 저장하지 않은 값으로 적는다. 저장하면 지금 값이 된다', async () => {
    const a = await first('평면도.dwg', {}, SPOTS.slice(0, 3));
    await moveWall(a, 6500);
    await press(a, SPOTS[3]!);
    await settle();
    expect([rows(a).length, all(a)[0], kept()]).toEqual([4, '거실|ok|26.0000', { '평면도.dwg': [...KEPT.slice(0, 3), '욕실|15.0000|loose'] }]);
    a.st.session.undo();
    await fresh(a);
    expect(all(a)[0]).toBe('거실|ok|24.0000');
    a.st.session.redo();
    await saved(a);
    expect(kept()).toEqual({ '평면도.dwg': ['거실|26.0000', '침실|14.0000', '주방|14.7500', '욕실|15.0000'] });
  });
  it('저장하지 않고 닫은 고침에서 잰 줄은 다시 열면 파일의 값으로 재고 그렇다고 적는다', async () => {
    const a = await visit('평면도.dwg');
    await moveWall(a, 6500);
    await press(a, SPOTS[0]!);
    await settle();
    const h = await see('평면도.dwg');
    expect([rows(h), h.rooms.pastRows(listOf(h))[0]!.note]).toEqual([['거실|changed|26.0000|24.0000'], '앞 값은 저장하지 않은 도면에서 잰 것']);
  });
  it('다른 이름으로 저장하면 새 기록이 되고, 달라진 방은 앞 파일의 값과 견준다. 앞 파일의 기록은 그대로다', async () => {
    const a = (home = await first());
    await moveWall(a, 6500);
    await saved(a, '평면도_v2.dwg');
    expect([kept(), rows(a)]).toEqual([{ '평면도.dwg': KEPT, '평면도_v2.dwg': ['거실|26.0000', '침실|14.0000', ...KEPT.slice(2)] }, V2['벽을 옮김']!.want]);
    // 새 판을 다시 열어도 앞 파일과의 견줌이 남는다. 앞 파일을 열면 제 값이다
    expect(rows(await see('평면도_v2.dwg', { mid: 6500 }))).toEqual(V2['벽을 옮김']!.want);
    const old = await see('평면도.dwg');
    expect([all(old), listOf(old).past]).toEqual([FOUR, null]);
  });
  it('앞 값 지우기는 값과 목록을 남기고, 모두 지우기는 다시 열어도 앞 판을 꺼내지 않는다. 되살리면 돌아온다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', { mid: 6500 });
    await tap('앞 값 지우기');
    expect([listOf(h).past, all(h)[0], band()]).toEqual([null, '거실|ok|26.0000', '']);
    await tap('모두 지우기');
    const again = await see('평면도_v2.dwg', { mid: 6500 });
    expect([listOf(again).rooms, band()]).toEqual([[], '']);
    h.app.active = h.st;
    h.rooms.restore(listOf(h));
    await settle();
    expect(kept()['평면도_v2.dwg']).toEqual(['거실|26.0000', '침실|14.0000', ...KEPT.slice(2)]);
  });
  it('다른 탭이 그 사이 더한 줄은 남기고, 이 탭이 지운 줄은 뺀다', async () => {
    await first('평면도.dwg', {}, SPOTS.slice(0, 2));
    const a = await see('평면도.dwg');
    const b = await visit('평면도.dwg');
    await press(b, SPOTS[2]!);
    a.rooms.remove(listOf(a), listOf(a).rooms[1]!.id);
    await settle();
    expect(kept()).toEqual({ '평면도.dwg': ['거실|24.0000', '주방|14.7500'] });
  });
  it('저장소가 막혔으면 이 창에서만 기억하고 한 번 알린다. 저장한 적 없는 새 도면은 적지 않는다', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const { prefSet } = await import('../../src/app/prefstore');
    try {
      await first();
      const h = await see('평면도.dwg');
      expect([all(h), document.body.textContent!.includes('이 브라우저에 보관하지 못했습니다')]).toEqual([FOUR, false]);
    } finally {
      set.mockRestore();
      prefSet(ROOMS_KEY, null);
    }
    const n = await visit('도면1.dwg', {}, false);
    n.doc.format = 'new' as never;
    await start(n);
    await press(n, SPOTS[0]!);
    expect(localStorage.getItem(ROOMS_KEY)).toBeNull();
    await saved(n, '집.dwg');
    expect(kept()).toEqual({ '집.dwg': ['거실|24.0000'] });
  });
});

describe('견준 CSV', () => {
  const csv = async (h: Home): Promise<{ name: string; lines: string[] }> => {
    await run(h, 'ROOMAREAS', 'D');
    const f = h.files.at(-1)!;
    return { name: f.name, lines: new TextDecoder().decode(await bytesOf(f.blob)).replace(/^\uFEFF/, '').trim().split('\r\n') };
  };
  it('합계는 견준 방의 셈한 값을 더하고, 다른 방 · 닫히지 않는 방 · 새 방은 따로 한 줄이다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', { mid: 6500, names: ['거실', '안방', '주방', '욕실'], more: [line(5000, 4000, 5000, 4000.001, 'A-WALL')] });
    h.app.cancel();
    await settle();
    const { name, lines } = await csv(h);
    expect(name).toBe('평면도_v2_방면적비교.csv');
    expect(lines).toEqual([
      '순번,이름,앞 이름,앞 면적 (m²),지금 면적 (m²),차이 (m²),차이 (%),판정,비고',
      '1,거실,거실,24,26,2,8.33333333333,달라짐,',
      '2,안방,침실,16,14,,,다른 방으로 보임,',
      '3,주방,주방,14.75,14.75,0,0,같음,',
      '4,욕실,욕실,15,15,0,0,같음,',
      ',합계,,53.75,55.75,2,3.72093023256,,',
      ',견주지 않은 방,,16,14,,,,',
    ]);
  });
  it('이름 글이 없어진 방: 앞 이름을 이어 쓴 줄에만 그렇다고 적고, 다른 방으로 보이는 줄에는 적지 않는다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', { mid: 6500, names: [null, '침실', null, '욕실'] });
    const says = [...panel().querySelectorAll('.rm-row .sub')].map((q) => q.textContent!.includes('앞 이름을 씀'));
    h.app.cancel();
    await settle();
    const { lines } = await csv(h);
    expect([lines.slice(1, 5), says]).toEqual([
      ['1,,거실,24,26,,,다른 방으로 보임,', '2,침실,침실,16,14,-2,-12.5,달라짐,', '3,주방,주방,14.75,14.75,0,0,같음,도면에 이름 글이 없어 앞 이름을 씀', '4,욕실,욕실,15,15,0,0,같음,'],
      [false, false, true, false],
    ]);
  });
  it('합쳐진 방의 앞 값은 합계에 넣는다: 벽만 없앴으면 합계는 그대로다', async () => {
    await first();
    const h = await see('평면도_v2.dwg', V2['방 둘을 합치고 한 이름을 지움']!.p);
    h.app.cancel();
    await settle();
    const { lines } = await csv(h);
    expect([lines[2], lines.at(-1)]).toEqual(['2,거실,침실,16,,,,다른 줄과 한 자리,1번과 한 자리', ',합계,,69.75,69.75,0,0,,']);
  });
});
