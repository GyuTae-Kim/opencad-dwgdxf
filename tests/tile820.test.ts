/** 820차: 타일 나누기(TILELAYOUT) — 온 장과 자른 장, ㄱ자 조각, 엇갈림, 옆면, 좁은 조각, 다시 쓰는 장수, 전개도의 벽과 바닥에 긋고 맞추기. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { elevsOf } from '../src/app/elev';
import { filePut } from '../src/app/filekeep';
import { Tiles, lateTiles, tilesOf } from '../src/app/tile';
import { MODEL_SPACE } from '../src/core/model';
import { type Box, axisOf, carve, inset, printOf, samePrint, wallFace } from '../src/edit/tile/faces';
import { type Face, type Lay, type Tile, betterShift, layFace, linesOf, thinIn, turnLay, turned, withSpare } from '../src/edit/tile/lay';
import { cfgOf, readTileMark, sameLay, tileMark } from '../src/edit/tile/mark';
import { reuseOf } from '../src/edit/tile/reuse';
import { PlanDoc, ctx, planApp } from './plansheet';

const LAY: Lay = { bond: 'stack', sx: 'lo', sy: 'lo', p: { x: 0, y: 0 }, dx: 0, dy: 0 };
const face = (w: number, h: number, by: Box[] = []): Face => ({ parts: [carve([0, 0, w, h], by)], sides: [] });
/** 「온 장/자른 장 조각들」 */
const say = (f: Face, t: Tile, lay: Partial<Lay> = {}): string => ((r) => [`${r.full}/${r.cut}`, ...r.kinds.map((k) => `${Math.round(k.w * 10) / 10}x${Math.round(k.h * 10) / 10}${k.notch ? `-${Math.round(k.notch.w)}x${Math.round(k.notch.h)}${k.notch.at}` : ''}*${k.n}`)].join(' '))(layFace(f, t, { ...LAY, ...lay }));
const T300 = { w: 300, h: 300, g: 0 };

describe('자르기', () => {
  it('줄눈의 폭을 더해 세고, 0.5 mm보다 덜 어긋난 것은 맞은 것이다. 넓이의 합은 면의 넓이다', () => {
    // 303씩: 303 × 4 − 3 = 1,209가 꼭 넷. 0.3 넓어도 넷이고, 3 mm 더 넓으면 줄눈이 놓일 뿐이며, 10이면 7 mm 조각이 난다
    const t = { w: 300, h: 600, g: 3 };
    expect([1209, 1209.3, 1212, 1219].map((w) => say(face(w, 600), t))).toEqual(['4/0', '4/0', '4/0', '4/1 7x600*1']);
    const r = layFace(face(1219, 1000), t, LAY);
    // 둘째 줄은 603에서 시작해 397 높다. 줄눈 = 면 − 타일
    expect([r.area, r.tiled]).toEqual([1219 * 1000, 4 * 300 * 600 + 7 * 600 + 4 * 300 * 397 + 7 * 397]);
  });
  it('꼭 0.5 mm 어긋난 데는 소수의 끝자리에 따라 온 장과 자른 장으로 갈리지 않는다: 늘 자른 장이다(827차)', () => {
    // 왼쪽 아래의 폭 152.2만 바닥까지 내려온 벽. 1/3씩 밀린 타일의 오른쪽 변이 꼭 0.5 mm 넘는 줄이 있다(571 − 109 − 3 × 153.9 + 152.4 = 152.7)
    const at = (x: number): string => say(face(922.2, 2400, [[152.2, 0, 922.2, 650]]), { w: 152.4, h: 304.8, g: 1.5 }, { bond: 'third', sx: 'point', p: { x, y: 0 }, dx: 462 - x }).split(' ')[0]!;
    expect([...new Set([571, 462, 0, 100.1, 333.3].map(at))]).toEqual(['22/21']);
  });
  it('창의 귀에 걸린 ㄱ자는 한 장이고, 가운데가 끊긴 칸은 한 장에서 난 두 조각이다', () => {
    expect(say(face(900, 900, [[200, 200, 700, 700]]), T300)).toBe('0/8 300x300-100x100rt*1 300x300-100x100lt*1 300x300-100x100rb*1 300x300-100x100lb*1 300x200*2 200x300*2');
    // 폭 100의 기둥이 칸의 가운데를 지난다
    const r = layFace(face(300, 300, [[100, 0, 200, 300]]), T300, LAY);
    expect([r.full, r.cut, r.bits]).toEqual([0, 1, 2]);
    // 창의 옆면이 줄눈에서 0.2 mm 안이면 그 위와 아래는 폭이 0인 목으로 이어진 하나가 아니라 두 조각이다(834차). 한쪽만 그러면 ㄷ자 하나
    const neck = (c: Box): unknown[] => ((q) => [q.cut, q.bits, q.spots.map((x) => [x.piece.h, x.piece.thin, x.piece.loops.length])])(layFace(face(600, 300, [c]), T300, LAY));
    expect([neck([100, 100, 299.8, 200]), neck([300.2, 100, 599.9, 200]), neck([0.3, 100, 299.8, 200])]).toEqual([[1, 1, [[300, 100, 1]]], [1, 2, [[100, 100, 1], [100, 100, 1]]], [1, 2, [[100, 100, 1], [100, 100, 1]]]]);
    // 줄눈에 꼭 맞은 창은 자른 장을 만들지 않고, 콘센트 구멍은 조각 안의 구멍이다
    expect([say(face(900, 900, [[300, 300, 600, 600]]), T300), layFace(face(900, 900, [[100, 100, 160, 160]]), T300, LAY).kinds[0]!.holes]).toEqual(['8/0', 1]);
  });
  it('반 엇갈림과 1/3 엇갈림은 줄마다 끝 조각이 다르고, 45°의 둘레는 세모다', () => {
    // 900 폭: 짝수 줄은 온 셋, 홀수 줄은 온 둘과 반 둘
    expect(say(face(900, 600), T300, { bond: 'half' })).toBe('5/2 150x300*2');
    expect(say(face(900, 900), T300, { bond: 'third' })).toBe('7/4 200x300*2 100x300*2');
    // 대각선의 길이가 폭인 네모: 네거리가 구석이면 가운데도 네거리라 반으로 자른 넷이다
    const d = 300 * Math.SQRT2;
    const r = layFace(face(d, d), T300, { ...LAY, bond: 'diag' });
    expect([r.full, r.cut, r.kinds.map((k) => k.kind), Math.round(r.tiled)]).toEqual([0, 4, ['tri'], 180000]);
    expect(say(face(d, d), T300, { bond: 'diag', sx: 'tile', sy: 'tile' }).split(' ')[0]).toBe('1/4');
  });
  it('시작하는 법: 가운데의 타일과 줄눈은 두 끝이 같고, 찍은 점에는 타일의 왼쪽 아래 귀가 온다', () => {
    const f = face(1000, 300);
    expect([say(f, T300), say(f, T300, { sx: 'hi' }), say(f, T300, { sx: 'tile' }), say(f, T300, { sx: 'joint' }), say(f, T300, { sx: 'point', p: { x: 40, y: 0 } })]).toEqual(['3/1 100x300*1', '3/1 100x300*1', '3/2 50x300*2', '2/2 200x300*2', '3/2 60x300*1 40x300*1']);
    expect(linesOf(f, T300, LAY).map(([a, b]) => [a.x, a.y, b.x, b.y])).toEqual([[300, 0, 300, 300], [600, 0, 600, 300], [900, 0, 900, 300]]);
  });
  it('모서리 줄에서 나눠 자르고, 그림에 보이지 않는 옆면도 센다', () => {
    // 폭 2,400, 가운데 400이 300 튀어나왔다
    const f = wallFace({ w: 2400, y0: 0, y1: 600, cut: [0, 0], steps: [{ x: 1000, d: 300 }, { x: 1400, d: 300 }], opens: [] });
    const r = layFace(f, T300, LAY);
    // 1,000: 온 셋 + 100. 기둥 앞: 200 + 200. 오른쪽: 100 + 온 셋. 옆면: 온 하나씩. 두 줄
    expect([r.full, r.cut, r.side]).toEqual([16, 8, { full: 4, cut: 0 }]);
  });
  it('기운 벽에서는 줄마다 조각이 다르다', () => {
    const f: Face = { parts: [[[{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 660, y: 600 }, { x: 0, y: 600 }]]], sides: [] };
    const r = layFace(f, T300, LAY);
    expect([r.full, r.cut, r.kinds.map((k) => [Math.round(k.w), k.kind])]).toEqual([4, 2, [[60, 'other'], [30, 'tri']]]);
    // 위로 갈수록 넓어지는 조각에서 가장 좁은 데는 아래의 30이다
    expect(r.spots.map((s) => Math.round(s.piece.thin)).sort((a, b) => a - b)).toEqual([30, 30]);
  });
});

describe('구석을 돌아 이어 붙이기(822차)', () => {
  const walls = (widths: number[], t: Tile, saw: number, more: Partial<Lay> = {}, h = 300): [string, number][] => {
    let lay: Lay = { ...LAY, ...more };
    return widths.map((w, i) => {
      const was = lay;
      if (i) lay = turnLay(face(widths[i - 1]!, h), t, was, face(w, h), saw);
      return [say(face(w, h), t, lay), i ? turned(face(widths[i - 1]!, h), t, was, face(w, h), lay, saw) : 0];
    });
  };
  it('앞 벽에서 자르고 남은 쪽이 톱날만큼 짧아져 다음 벽에 오고, 온 장으로 끝나면 온 장에서 시작한다', () => {
    // 1,000 = 300 셋 + 100. 남은 200에서 톱날 3을 빼면 197. 497 = 197 + 300이라 셋째 벽은 온 장에서
    expect(walls([1000, 497, 650], T300, 3)).toEqual([['3/1 100x300*1', 0], ['1/1 197x300*1', 1], ['2/1 50x300*1', 0]]);
    // 120짜리 벽감은 한 장이 셋에 걸린다: 100 + 120 + 80
    expect(walls([1000, 120, 380], T300, 0)).toEqual([['3/1 100x300*1', 0], ['0/1 120x300*1', 1], ['1/1 80x300*1', 1]]);
    // 줄눈 5: 305 × 3 = 915 → 85, 남은 215 뒤에 줄눈
    expect(walls([1000, 520], { w: 300, h: 300, g: 5 }, 0)).toEqual([['3/1 85x300*1', 0], ['1/1 215x300*1', 1]]);
    // 반 엇갈림은 줄마다 이어진다: 100과 250이 남긴 200과 50
    expect(walls([1000, 500], T300, 0, { bond: 'half' }, 600)[1]).toEqual(['2/3 200x300*1 150x300*1 50x300*1', 2]);
    // 45°의 네거리도 이어진다: 두 벽을 편 한 면과 넓이와 칸의 수가 같다
    const [a, b] = [layFace(face(1000, 900), T300, { ...LAY, bond: 'diag' }), layFace(face(1700, 900), T300, { ...LAY, bond: 'diag' })];
    const next = turnLay(face(1000, 900), T300, { ...LAY, bond: 'diag' }, face(700, 900), 0);
    const c = layFace(face(700, 900), T300, next);
    expect(a.full + a.cut + c.full + c.cut - turned(face(1000, 900), T300, { ...LAY, bond: 'diag' }, face(700, 900), next, 0)).toBe(b.full + b.cut);
  });
  it('방의 벽 넷을 차례로 잇고 마지막 구석만 맞지 않는다. 한 벽의 시작을 정하면 거기서 새로 시작한다', async () => {
    // 안쪽 1,820 × 2,400: 한 줄이 8,440이라 300이 28장과 40이다
    const { t } = await open((d) => (d.layer('벽체').rect([0, 0, 1820, 2400]), d.rect([-200, -200, 2020, 2600]), void d.layer('글').text('욕실', 900, 1200, { h: 150 })));
    t.pick(t.sides.at(-1)!, false);
    const need = (): number[] => ((s) => [s.full, s.cut, s.one, s.need])(t.sums[0]!);
    expect(need()).toEqual([4 * (6 + 8 + 6 + 8), 8, 0, 120]);
    t.set({ wrap: true });
    // 톱날의 폭을 모르면 한 장으로 세지 않는다
    expect(need()).toEqual([100, 28, 0, 128]);
    t.set({ kerf: 0 });
    expect([need(), t.meets().map((m) => [m.ends, m.turn])]).toEqual([[100, 28, 12, 116], [[[20, 280], true], [[20, 280], true], [[40, 260], true], [[40, 300], undefined]]]);
    // 다시 쓴다고 해도 이보다 많이 들지 않는다
    t.set({ reuse: true });
    expect(need()[3]).toBeLessThanOrEqual(116);
    t.set({ reuse: false, least: 50 });
    // 좁은 조각은 이어진 벽 모두에서 보고, 첫 벽을 옮긴다
    const b = t.better(t.done[2]!)!;
    t.setOwn(t.headOf(t.done[2]!).side, { dx: b.dx });
    expect([t.headOf(t.done[3]!).side.letter, t.done.reduce((n, d) => n + t.thin(d).length, 0)]).toEqual(['A', b.left]);
    t.setOwn(t.sides[0]!, null);
    t.setOwn(t.sides[2]!, { sx: 'lo' });
    // C에서 새로 시작하면 A가 D에서 이어진다: C 1,820 → D 280 … 20 → A 280 … 40 → B 260 … 40
    expect(t.meets().map((m) => m.turn)).toEqual([true, undefined, true, true]);
    expect(t.done.map((d) => d.got.kinds.map((k) => k.w).sort((p, q) => p - q))).toEqual([[40, 280], [40, 260], [20], [20, 280]]);
  });
});

describe('좁은 조각과 드는 장수', () => {
  it('좁은 조각이 없어지게 가장 조금 옮긴다. ㄱ자의 가는 다리도 좁은 데다', () => {
    const f = face(920, 300);
    const s = betterShift(f, T300, LAY, 50)!;
    // 20이 남는다: 왼쪽으로 20을 물리면 없어지지만 30 옮기면 50이 된다. −30: 왼쪽 270, 오른쪽 50. 오른쪽으로는 50 옮겨야 한다
    expect([s, thinIn(layFace(f, T300, { ...LAY, dx: s.dx }), 50).length, betterShift(face(900, 300), T300, LAY, 50)]).toEqual([{ dx: -30, dy: 0, left: 0 }, 0, null]);
    expect(thinIn(layFace(face(600, 600, [[20, 20, 300, 600]]), T300, LAY), 30).length).toBe(2);
  });
  it('남은 조각을 다시 쓸 때 톱날의 폭이 없어지고, 가장 적은지 모르면 적어도 드는 수가 작다', () => {
    const bit = (w: number, h: number) => ({ w, h, area: w * h });
    // 100 + 200: 톱날이 없으면 한 장, 3이면 두 장
    expect([reuseOf([bit(100, 300), bit(200, 300)], 300, 300, 0, false), reuseOf([bit(100, 300), bit(200, 300)], 300, 300, 3, false)]).toEqual([{ n: 1, least: 1 }, { n: 2, least: 2 }]);
    // 돌리지 않으면 가로 300 × 세로 100 여섯이 두 장이고, 세로로 긴 것은 돌려야 함께 든다
    expect([reuseOf(Array.from({ length: 6 }, () => bit(300, 100)), 300, 300, 0, false).n, reuseOf([bit(300, 150), bit(150, 300)], 300, 300, 0, false).n, reuseOf([bit(300, 150), bit(150, 300)], 300, 300, 0, true).n]).toEqual([2, 2, 1]);
    // ㄱ자에서 따낸 귀에 작은 조각이 든다
    expect(reuseOf([{ w: 300, h: 300, area: 300 * 300 - 200 * 200, notch: { w: 200, h: 200 } }, bit(190, 190)], 300, 300, 3, false).n).toBe(1);
    // 끝수는 올린다. 이진 소수의 끝자리로 한 장이 늘지 않는다
    expect([withSpare(120, 5), withSpare(101, 5), withSpare(100, 10), withSpare(110, 0)]).toEqual([126, 107, 110, 110]);
  });
  it('면을 안으로 물리고, 긴 변이 바닥의 축이고, 콘센트를 옮기면 지문이 갈린다. 표지는 그대로 돌아온다', () => {
    const ring = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 900, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2000 }, { x: 0, y: 2000 }];
    // 문(200 ~ 900)에서는 물리지 않는다
    expect(inset(ring, [10, 0, 10, 10, 10, 10]).map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual([[10, 10], [200, 10], [200, 0], [900, 0], [900, 10], [2990, 10], [2990, 1990], [10, 1990]]);
    expect([axisOf(ring), axisOf(ring.map((p) => ({ x: p.y, y: p.x })))]).toEqual([0, Math.PI / 2]);
    const at = (x: number): number[][] => printOf(face(3000, 2400, [[x, 300, x + 70, 370]]));
    expect([samePrint(at(500), at(500)), samePrint(at(500), at(503))]).toEqual([true, false]);
    const m = { key: 'w:x:1', print: at(500), tile: { w: 300, h: 600, g: 2 }, lay: { ...LAY, sx: 'point' as const, p: { x: 12.5, y: 0 } }, th: 80, sum: 3.5, cfg: cfgOf({ walls: [['x', 1]], spare: 7 }) };
    const back = readTileMark({ type: 'INSERT', xdata: [tileMark(m)] } as never)!;
    expect([samePrint(back.print, m.print), sameLay(back, m), sameLay(back, { ...m, lay: { ...m.lay, p: { x: 13, y: 0 } } }), back.cfg!.walls, back.cfg!.spare]).toEqual([true, true, false, [['x', 1]], 7]);
  });
});

/** 안쪽 1,800 × 2,400의 욕실: 아래 벽에 문(200 ~ 1,000), 위 벽에 창(600 ~ 1,200), 오른쪽 벽에 폭 400이 300 나온 기둥 */
function bath(d: PlanDoc): void {
  d.layer('벽체');
  d.path([200, 0], [0, 0], [0, 2400], [600, 2400], [600, 2600], [-200, 2600], [-200, -200], [200, -200], [200, 0]);
  d.path([1000, 0], [1800, 0], [1800, 2400], [1200, 2400], [1200, 2600], [2000, 2600], [2000, -200], [1000, -200], [1000, 0]);
  d.layer('창');
  for (const y of [2400, 2480, 2520, 2600]) d.line(600, y, 1200, y);
  d.layer('문').line(200, 0, 200, 800);
  d.arc(200, 0, 800, 0, 90);
  d.layer('기둥').rect([1500, 1000, 2000, 1400]);
  d.layer('글').text('욕실', 700, 1200, { h: 150 });
}
async function open(draw = bath) {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  draw(d);
  const { st, app } = planApp(d);
  Object.assign(app, { ensureScene: async () => {} });
  const e = elevsOf(app, st);
  e.set({ tall: 2400, door: 2100, window: 600, sill: 1200 });
  await e.put(e.rooms, { x: 20000, y: 0 }, ctx());
  const t = tilesOf(app, st);
  t.spec('wall', { w: 300, h: 600, g: 0, sx: 'lo' });
  t.spec('floor', { ...T300, sx: 'lo', sy: 'lo' });
  for (const k of t.sides.map((s) => s.key)) t.pick(t.sides.find((s) => s.key === k)!, true);
  return { st, app, e, t };
}

describe('전개도의 벽과 바닥', () => {
  it('면마다의 장수와 합계, 구석의 두께, 내역서', async () => {
    const { t, st, app } = await open();
    expect(t.done.map((d) => [d.side.name, d.got.full, d.got.cut])).toEqual([['욕실 A', 22, 0], ['욕실 B', 32, 16], ['욕실 C', 8, 10], ['욕실 D', 32, 0], ['욕실 바닥면', 46, 2]]);
    expect(t.meets().map((m) => m.off)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    t.setOwn(t.sides[0]!, { dx: 40, dy: 25 });
    const [ab, , , da, floor] = t.meets();
    expect([ab!.off, da!.off, floor!.b.name, floor!.off]).toEqual([25, -25, '욕실 A', 40]);
    t.setOwn(floor!.b, { dx: 40 + floor!.fix! });
    expect(t.meets()[4]!.off).toBe(0);
    t.setOwn(t.sides[0]!, null);
    // A · C를 먼저 붙이면 B · D가 두 쪽에서 10씩 짧고, 벽을 먼저 붙이면 바닥이 좁다
    t.spec('wall', { t: 10 });
    t.set({ lap: 'odd', under: 'wall' });
    expect(t.sums.map((s) => Math.round(s.area))).toEqual([2 * 1800 * 2400 + 2 * 2380 * 2400 + 2 * 300 * 2400 - 800 * 2100 - 600 * 600, 1780 * 2380 - 300 * 420 + 800 * 10]);
    t.set({ lap: 'none', under: 'none', spare: 5 });
    const part = (await partsOf(app, st, 0)).find((p) => p.src === 'tile')!;
    expect(part.takes.map((x) => [x.name, x.spec, x.unit, x.qty, x.had])).toEqual([['벽의 타일', '300\u00d7600', '장', 126, 5], ['바닥의 타일', '300\u00d7300', '장', 51, 5]]);
  });
  it('긋고 · 되돌리고 · 전개도가 바뀐 벽만 옛것이라 하고 맞춘다. 사람이 고친 그림은 묻지 않고 바꾸지 않는다', async () => {
    const { t, st, app, e } = await open();
    const home = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
    const late = (): (string | undefined)[] => t.nexts().filter((x) => x.late).map((x) => x.done?.side.name);
    const before = home();
    expect([t.draw(ctx()), home() - before, late(), e.rooms.length, t.sums.map((s) => s.order)]).toEqual([5, 5, [], 1, [120, 48]]);
    st.session.undo();
    expect(home()).toBe(before);
    st.session.redo();
    t.load();
    e.set({ door: 2000 });
    await e.refit(ctx());
    t.load();
    expect([late(), (await lateTiles(app, st)).map((x) => x.text)]).toEqual([['욕실 C'], ['면과 다른 타일의 줄눈 그림 1개']]);
    const x = t.drawn[2]!;
    // 문 위의 ㄱ자는 두 줄로 적고, 돌아간 바닥의 글도 거꾸로 서지 않는다
    const labels = (i: number) => st.doc.blocks.get(t.drawn[i]!.e.block.toUpperCase())!.entities.flatMap((q) => (q.type === 'TEXT' ? [[q.text, Math.round(((q.rotation + t.drawn[i]!.e.rotation) * 180) / Math.PI)] as const] : []));
    expect([labels(2).filter(([s]) => s.startsWith('-')).length, labels(4).every(([, a]) => a > -90 && a <= 90)]).toEqual([2, true]);
    const def = st.doc.blocks.get(x.e.block.toUpperCase())!;
    st.session.commit({ label: 'B', ops: [{ kind: 'blockDef', key: x.e.block.toUpperCase(), before: def, after: { ...def, entities: def.entities.slice(1) } }] });
    expect([await t.refit(ctx()), t.kept.hand, late(), await t.refit(ctx(), true), late()]).toEqual([0, 1, ['욕실 C'], 1, []]);
    // 이 브라우저에 값이 없어도 도면에 적힌 값으로 같은 답이다
    filePut('opencad.tile.v1', st, null);
    const again = new Tiles(app, st);
    again.load();
    expect([again.sums.map((s) => s.order), again.nexts().filter((q) => q.late).length]).toEqual([t.sums.map((s) => s.order), 0]);
    // 베껴 다른 데 놓은 것은 자리를 옮기지 않는다
    const own = t.drawn[0]!.e;
    st.session.commit({ label: 'COPY', ops: [{ kind: 'add', block: MODEL_SPACE, entity: { ...own, handle: st.session.newHandle(), insert: { x: 90000, y: 0, z: 0 } } }] });
    t.spec('wall', { bond: 'half' });
    expect([late().length, await t.refit(ctx()), late(), t.drawn.map((q) => q.e.insert.x).filter((v) => v === 90000).length]).toEqual([5, 5, [], 1]);
    st.session.undo();
    st.session.undo();
    t.load();
    // 붙이지 않게 된 면의 그림은 맞출 때 뺀다
    t.pick(t.sides[0]!, false);
    await t.refit(ctx());
    expect([t.kept.gone, t.drawn.length]).toEqual([1, 4]);
  });
});
