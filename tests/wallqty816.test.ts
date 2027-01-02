/** 816차: 벽의 물량(WALLQTY) — 평면에서 벽을 읽어 길이 · 넓이 · 벽돌 · 보드 · 스터드. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { WallQty, wasText } from '../src/app/wallqty';
import { type WallCfg, cfgOf, readTableMark, tableMark } from '../src/edit/wallqty/mark';
import { facesOf } from '../src/edit/wallqty/faces';
import { type Curve, pieceToCurve } from '../src/edit/hatch/curves';
import { buildGraph } from '../src/edit/hatch/graph';
import { PlanDoc, planApp } from './plansheet';

const H: Partial<WallCfg> = { tall: 3000, door: 2100, window: 1200 };
function read(draw: (d: PlanDoc) => void, cfg: Partial<WallCfg> = H, unit = 4, s = 1): WallQty {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', unit);
  d.at = { ...d.at, s };
  draw(d.layer('벽체'));
  const { st, app } = planApp(d);
  const q = new WallQty(app, st);
  Object.assign(q.cfg, cfg);
  q.load();
  return q;
}
const box = (d: PlanDoc, x0: number, y0: number, x1: number, y1: number): unknown => d.rect([x0, y0, x1, y1]);
/** 줄마다의 두께와 길이(m)와, 세지 않은 까닭들 */
const said = (q: WallQty): string => [...q.rows.map((r) => `${Math.round(r.t[0]!)}: ${(r.sum.long / 1000).toFixed(3)}`), ...q.faults.map((f) => `${f.why} ${wasText(f)}`.trim())].join(' | ');
const door = (d: PlanDoc, x: number, y: number): void => {
  d.layer('문');
  d.line(x, y, x, y + 900);
  d.arc(x, y, 900, 0, 90);
};

describe('벽 읽기', () => {
  it('만나는 데를 한 번만 센다: ㄱ자 · T자 · 십자 · 겹쳐 그린 것', () => {
    expect(
      [
        (d: PlanDoc) => d.path([0, 0], [5000, 0], [5000, 200], [200, 200], [200, 3000], [0, 3000], [0, 0]),
        (d: PlanDoc) => (box(d, 0, 0, 5000, 200), box(d, 0, 0, 200, 3000)),
        (d: PlanDoc) => d.path([0, 0], [6000, 0], [6000, 200], [3100, 200], [3100, 3200], [3000, 3200], [3000, 200], [0, 200], [0, 0]),
        // 얇은 벽이 지나가고 두꺼운 벽이 붙음
        (d: PlanDoc) => (box(d, 0, 0, 6000, 100), box(d, 3000, 100, 3300, 3100)),
        (d: PlanDoc) => (box(d, 0, 2900, 6000, 3000), box(d, 2900, 0, 3200, 6000)),
      ].map((f) => said(read(f))),
    ).toEqual(['200: 7.800', '200: 7.800', '100: 3.000 | 200: 6.000', '100: 6.000 | 300: 3.000', '100: 5.700 | 300: 6.000']);
  });
  it('마구리를 한 줄 위에서 두 토막으로 나눠 그려도 벽 끝은 온 두께다. 한 면이 짧은 벽 끝에서(835차)', () => {
    // 가로 벽 150(y 1,675 ~ 1,825)의 1,700 트인 데: 오른쪽 끝의 벽은 위 면이 340뿐이고(세로 벽의 문이 바로 위에 붙음) 마구리를 1,750에서 나눴다. 전에는 벽 끝을 반 두께로 읽어 트인 데를 어느 벽에도 넣지 못했다
    const q = read((d) => {
      d.path([835, 1675], [0, 1675], [0, 1825], [835, 1825], [835, 1675]);
      d.path([2535, 1750], [2535, 1675], [2875, 1675], [2875, -1000], [3025, -1000], [3025, 1675], [6000, 1675], [6000, 1825], [3025, 1825], [2875, 1825], [2535, 1825], [2535, 1750]);
      d.path([2875, 2725], [2875, 4000], [3025, 4000], [3025, 2725], [2875, 2725]);
      d.layer('문');
      d.line(3025, 2725, 3925, 2725);
      d.arc(3025, 2725, 900, 270, 360);
    });
    expect([said(q), q.rows[0]!.sum.opens, q.rows[0]!.sum.doors]).toEqual(['150: 10.850', 1, 1]);
  });
  it('세로에 가까운 긴 선이 찾는 칸의 경계 곁 어디에 놓여도, 거기서 0.5 mm 못 미쳐 끝난 선과 만난다(835차)', () => {
    // 두 방을 나누는 세로줄에 가로줄이 0.5 mm 못 미친다. 찾는 칸은 500 mm라(3 × 2 m 안에 선 96개) 그 경계의 앞뒤로 0.1 mm씩 옮겨 본다: 전에는 1,500에서 가로줄이 매달린 선으로 버려져 아래위가 한 방이 되었다
    const ticks = Array.from({ length: 90 }, (_, i) => [2000 + 10 * i, 1900, 2000 + 10 * i, 1905]);
    const missed: number[] = [];
    for (let x = 1498; x < 1502; x += 0.1) {
      const lines = [[0, 0, 3000, 0], [3000, 0, 3000, 2000], [3000, 2000, 0, 2000], [0, 2000, 0, 0], [x, 0, x + 0.3, 2000], [0, 900, x - 0.4, 900], ...ticks];
      const g = buildGraph(lines.flatMap(([x0, y0, x1, y1]): Curve[] => ((c) => (c ? [c] : []))(pieceToCurve({ k: 'line', a: { x: x0!, y: y0! }, b: { x: x1!, y: y1! } }))), { mergeTol: 3, sampleTol: 2, gapTol: 0 });
      if (facesOf(g).faces.length !== 4) missed.push(x);
    }
    expect(missed).toEqual([]);
  });
  it('비스듬한 벽은 가운데 줄로 재고, m와 인치 도면도 같다', () => {
    const h = 75 * Math.SQRT2;
    const slant = read((d) => (box(d, 0, 0, 8000, 200), box(d, 0, 3200, 8000, 3400), d.path([2000 - h, 200], [5000 - h, 3200]), d.path([2000 + h, 200], [5000 + h, 3200])));
    // 두 벽 사이 3 m를 45도로: 3 / sin 45
    expect([said(slant), said(read((d) => box(d, 0, 0, 5000, 200), H, 6, 0.001)), said(read((d) => box(d, 0, 0, 240, 6), H, 1))]).toEqual(['150: 4.243 | 200: 16.000', '200: 5.000', '152: 6.096']);
  });
  it('샤프트 · 마감선 · 홀로 선 기둥 · 계단은 벽이 아니다', () => {
    expect(
      [
        // 바깥벽 200 안쪽에 600 × 7,600의 빈 데를 두고 200 벽: 긴 변 8 + 7.6씩
        (d: PlanDoc) => (box(d, 0, 0, 5000, 8000), box(d, 200, 200, 800, 7800), box(d, 1000, 200, 4800, 7800)),
        (d: PlanDoc) => (box(d, 0, 0, 5000, 200), box(d, 0, 200, 5000, 220), box(d, 0, -20, 5000, 0)),
        (d: PlanDoc) => (box(d, 0, 0, 5000, 200), box(d, 2000, 2000, 2500, 2500)),
        (d: PlanDoc) => (box(d, 0, 0, 5000, 200), [0, 1, 2, 3, 4, 5].forEach((i) => d.line(1000 + 280 * i, 1000, 1000 + 280 * i, 2200))),
      ].map((f) => said(read(f))),
    ).toEqual(['200: 32.800', '200: 5.000', '200: 5.000 | loner 500×500', '200: 5.000 | steps 6 @ 280']);
  });
  it('꼭 1.5배인 기둥(600 × 400)은 돌린 도면과 m · 인치 도면에서도 벽이 아니고, 그보다 긴 것은 벽이다(826차)', () => {
    const post = (w: number, h: number, unit: number, s: number, turn: number): string =>
      said(
        read(
          (d) => {
            d.at = { ...d.at, turn };
            box(d, 0, 0, 5000, 200);
            box(d, 2000, 2000, 2000 + w, 2000 + h);
          },
          H,
          unit,
          s,
        ),
      );
    const turns = [0, 0.3, 0.7, -1.2, Math.PI / 2];
    for (const [unit, s] of [[4, 1], [6, 0.001], [1, 1 / 25.4]] as const) for (const turn of turns) expect([post(600, 400, unit, s, turn), post(400, 600, unit, s, turn)].map((x) => x.replace(/(\d+)×(\d+)/, (_, a, b) => [a, b].sort().join('×')))).toEqual(['200: 5.000 | loner 400×600', '200: 5.000 | loner 400×600']);
    expect(turns.map((t) => post(610, 400, 4, 1, t).includes('400: 0.610'))).toEqual(turns.map(() => true));
  });
  it('벽이 만난 귀에 문과 창이 바로 붙어도 벽을 잃지 않는다(821차)', () => {
    const kinds = (q: WallQty): string => `${said(q)} · 문 ${q.rows.reduce((n, r) => n + r.sum.doors, 0)} 창 ${q.rows.reduce((n, r) => n + r.sum.windows, 0)}`;
    const swing = (d: PlanDoc, x: number, y: number, r: number, open: number, from: number): void => {
      d.layer('문');
      d.line(x, y, x + r * Math.round(Math.cos((open * Math.PI) / 180)), y + r * Math.round(Math.sin((open * Math.PI) / 180)));
      d.arc(x, y, r, from, from + 90);
    };
    const glass = (d: PlanDoc, x0: number, y0: number, x1: number, y1: number): void => {
      d.layer('창');
      for (const k of [0, 0.4, 0.6, 1]) x1 - x0 < y1 - y0 ? d.line(x0 + k * (x1 - x0), y0, x0 + k * (x1 - x0), y1) : d.line(x0, y0 + k * (y1 - y0), x1, y0 + k * (y1 - y0));
    };
    expect(
      [
        // 마구리가 없는 칸막이의 창과, 그 칸막이의 면을 따라 열린 1 m 문짝: 면이 문짝보다 30 길다
        (d: PlanDoc) => {
          d.path([3100, 1130], [3100, 100]);
          d.path([3100, 100], [3100, -100], [0, -100], [0, 100], [3000, 100], [3000, 1130]);
          d.path([3000, 2630], [3000, 4000], [3100, 4000], [3100, 2630]);
          box(d, 4100, -100, 6000, 100);
          swing(d, 3100, 100, 1000, 90, 0);
          glass(d, 3000, 1130, 3100, 2630);
        },
        // 벽 셋이 만난 100 × 100에 문 셋
        (d: PlanDoc) => {
          for (const [x0, y0, x1, y1] of [[0, 0, 2000, 100], [3000, 0, 3100, 100], [3900, 0, 6000, 100], [3000, 1000, 3100, 4000]] as const) box(d, x0, y0, x1, y1);
          swing(d, 2000, 100, 1000, 90, 0);
          swing(d, 3900, 100, 800, 90, 90);
          swing(d, 3100, 1000, 900, 0, 270);
        },
        // 귀의 짧은 벽 530 × 120의 두 쪽에 창
        (d: PlanDoc) => {
          for (const [x0, y0, x1, y1] of [[1300, 2100, 1830, 2220], [1300, 3870, 1420, 4420], [1300, 5270, 1420, 6500], [3380, 2100, 3500, 6500]] as const) box(d, x0, y0, x1, y1);
          glass(d, 1830, 2100, 3380, 2220);
          glass(d, 1300, 2220, 1420, 3870);
          swing(d, 1420, 4420, 850, 0, 0);
        },
      ].map((f) => kinds(read(f))),
    ).toEqual(['100: 3.900 | 200: 6.000 · 문 1 창 1', '100: 9.900 · 문 3 창 0', '120: 10.760 · 문 1 창 2']);
  });
  it('귀에 붙은 문의 열린 문짝이 벽 끝과 맞은편 벽 사이를 메우면 문이라고 세지 않고 모른다고 말한다. 그 줄에 제 문이 있으면 문이다(824차)', () => {
    /** 폭 855의 복도: 벽이 아래에서 올라와(x 2,000 ~ 2,100) 복도의 벽과 귀를 이룬다. wide = 귀에 바로 붙은 개구부의 폭 */
    const plan = (wide: number, leaves: [at: number, way: 1 | -1, r: number, leaf: boolean][], more: (d: PlanDoc) => void = () => {}): string => {
      const q = read((d) => {
        for (const [x0, y0, x1, y1] of [[0, 0, 6000, 6000], [200, 200, 5800, 5800]] as const) box(d, x0, y0, x1, y1);
        d.path([2000, 200], [2000, 4945], [2100, 4945], [2100, 200]);
        d.path([5800, 4945], [2100 + wide, 4945], [2100 + wide, 4845], [5800, 4845]);
        d.layer('문');
        for (const [at, way, r, leaf] of leaves) {
          if (leaf) d.line(at, 4945, at, 4945 + r);
          d.arc(at, 4945, r, way > 0 ? 0 : 90, way > 0 ? 90 : 180);
        }
        more(d);
      });
      return q.groups.flatMap((g) => g.spans.flatMap((x) => x.holes)).sort((a, b) => b.at.x - a.at.x).map((h) => h.kind + (h.lent ? ' 빌림' : '')).join(', ');
    };
    const two: Parameters<typeof plan>[1] = [[2100, 1, 850, true], [3800, -1, 850, true]];
    expect([
      plan(1700, two),
      plan(850, [[2100, 1, 850, true]]),
      // 문짝 없이 호만: 어느 벽의 문인지 알 수 없다
      plan(850, [[2100, 1, 850, false]]),
      // 제 문이 있는 것 셋: 직각으로 연 것, 닫힌 채 그린 것, 옆이 문 없이 트인 것
      plan(1700, two, (d) => (d.line(2000, 5800, 1145, 5800), d.arc(2000, 5800, 855, 180, 270))),
      plan(1700, two, (d) => (d.line(2000, 4945, 2000, 5800), d.arc(2000, 4945, 855, 90, 180))),
      plan(850, [], (d) => (d.line(2000, 4945, 2000, 5800), d.arc(2000, 4945, 855, 90, 180))),
    ]).toEqual(['door, unsure 빌림', 'door, unsure 빌림', 'unsure 빌림, unsure 빌림', 'door, door', 'door, door', 'open, door']);
  });
  it('벽의 선이 없이 기둥 사이에 보의 두 줄만 그은 줄은 세지 않는다. 기둥 사이에 창이 있으면 벽이다(818차)', () => {
    const got = (more: (d: PlanDoc) => void): string =>
      said(
        read((d) => {
          box(d, 0, 9000, 5000, 9200);
          d.layer('기둥');
          for (const x of [0, 4000, 8000]) box(d, x, 0, x + 600, 600);
          more(d);
        }),
      );
    const two = (layer: string, ...ys: number[]) => (d: PlanDoc): void => {
      d.layer(layer);
      for (const y of ys) for (const x of [600, 4600]) d.line(x, y, x + 3400, y);
    };
    expect([got(two('보', 100, 500)), got(two('창', 280, 320))]).toEqual(['200: 5.000', '200: 5.000 | 600: 6.800']);
    // 819차: 기둥 겉에 맞춘 보의 두 줄. 이름이 없으면 창인지 모른다고 말하고, 유리의 줄이 있거나 이름이 창이면 창이다
    expect([two('S-BEAM', 0, 600), two('선', 0, 600), two('선', 0, 300, 600), two('창', 0, 600)].map(got)).toEqual(['200: 5.000', '200: 5.000 | bay 3.40 | bay 3.40', '200: 5.000 | 600: 6.800', '200: 5.000 | 600: 6.800']);
  });
  it('켜로 그린 벽은 묻고, 고르면 하나로나 줄 사이마다 센다', () => {
    const cavity = (d: PlanDoc): void => {
      for (const v of [0, 100, 150, 250]) d.line(0, v, 5000, v);
      for (const x of [0, 5000]) d.line(x, 0, x, 250);
    };
    expect((['ask', 'whole', 'each'] as const).map((plies) => said(read(cavity, { ...H, plies })))).toEqual(['layers 100 + 50 + 100', '250: 5.000', '50: 5.000 | 100: 10.000']);
  });
  it('기둥은 벽의 두께를 다 막은 것만 빼고, 고르면 지나 센다', () => {
    const plan = (y0: number, y1: number) => (d: PlanDoc) => {
      box(d, 0, 0, 5000, 300);
      d.layer('기둥');
      box(d, 2000, y0, 2500, y1);
    };
    expect([read(plan(-100, 400)), read(plan(-100, 400), { ...H, cut: false }), read(plan(0, 150))].map(said)).toEqual(['300: 4.500', '300: 5.000', '300: 5.000']);
  });
  it('짝이 없는 선 · 두 옆의 두께가 다른 문 · 굽은 벽은 세지 않고 말한다', () => {
    expect(
      [
        (d: PlanDoc) => (box(d, 0, 0, 5000, 200), box(d, 0, 3200, 5000, 3400), d.line(2500, 200, 2500, 3200)),
        (d: PlanDoc) => (box(d, 0, 0, 2000, 200), box(d, 2900, 50, 5000, 150), door(d, 2000, 200)),
        (d: PlanDoc) => (d.arc(0, 0, 3000, 0, 90), d.arc(0, 0, 3200, 0, 90), d.line(3000, 0, 3200, 0), d.line(0, 3000, 0, 3200)),
      ].map((f) => said(read(f))),
    ).toEqual(['200: 10.000 | single 3.00', '100: 2.100 | 200: 2.000 | between 0.90', 'curve 0.97']);
  });
  it('옆벽에 붙여 연 문짝과 한 줄인 벽의 면도 벽이다', () => {
    // 바깥벽 200의 문이 칸막이 100에 붙어 열린다: 문짝이 칸막이의 오른쪽 면 위에 놓인다
    const q = read((d) => {
      d.path([0, 0], [3000, 0], [3000, 200], [2900, 200], [2900, 1100], [2900, 3000], [3000, 3000], [3000, 200]);
      d.path([2900, 200], [0, 200], [0, 0]);
      box(d, 3900, 0, 6000, 200);
      door(d, 3000, 200);
    });
    expect([said(q), q.rows[1]!.sum.doors]).toEqual(['100: 2.800 | 200: 6.000', 1]);
  });
});

describe('종류와 물량', () => {
  it('두께는 1.5 mm 안에서 같고, 도면층과 부호로 나누며, 이름이 같으면 더한다', () => {
    const q = read((d) => {
      box(d, 0, 0, 3000, 100.4);
      box(d, 0, 2000, 3000, 2100.6);
      box(d.layer('벽-조적'), 0, 4000, 4000, 4100);
      d.layer('문자');
      d.text('W1', 1500, 4050, { h: 80, align: 1 });
    });
    const list = (): string[] => q.rows.map((r) => `${q.label(r)} ${(r.sum.long / 1000).toFixed(1)}`);
    expect(list()).toEqual(['W1 4.0', '100 mm \u00b7 벽체 6.0']);
    for (const g of q.groups) q.setKind(g, { name: '칸막이' });
    expect(list()).toEqual(['칸막이 10.0']);
    q.setKind(q.groups.find((g) => g.mark)!, { off: true });
    expect([list(), q.offs.length]).toEqual([['칸막이 6.0'], 1]);
  });
  it('넣지 않은 높이는 짐작하지 않고, 모르는 창은 넓이를 「≥」로 둔다', () => {
    const draw = (d: PlanDoc): void => {
      box(d, 0, 0, 3000, 200);
      box(d, 4500, 0, 6000, 200);
      d.layer('창호');
      // 벽의 두 면을 막은 줄이 없다: 창인지 미서기문인지 모른다
      for (const v of [80, 120]) d.line(3000, v, 4500, v);
    };
    const [blank, q] = [read(draw, {}), read(draw)];
    expect([blank.rows[0]!.sum.area, blank.rows[0]!.sum.lack]).toEqual([null, ['tall']]);
    expect([q.rows[0]!.least, q.rows[0]!.sum.area, q.holes('unsure').length]).toEqual([true, 13.5, 1]);
    // 모르는 자리가 없는 종류의 장수는 합에서도 그대로다
    const two = read((d) => (draw(d), box(d.layer('벽-조적'), 0, 3000, 4000, 3100)));
    two.setKind(two.groups[0]!, { how: 'brick', per: 10 });
    expect(two.sheet((w) => w).at(-1)!.slice(2)).toEqual(['10.00', '\u2265 25.50', '\u2265 3.900', '120']);
    q.settle(q.holes('unsure')[0]!.at, 'window');
    expect([q.rows[0]!.least, q.rows[0]!.sum.area!.toFixed(3)]).toEqual([false, (18 - 1.5 * 1.2).toFixed(3)]);
  });
  it('벽돌 · 보드 · 스터드 · 러너', () => {
    // 5 m × 2.7 m, 문 900 × 2,100이 1,000에서: 13.5 - 1.89 = 11.61 m²
    const q = read((d) => (box(d, 0, 0, 1000, 100), box(d, 1900, 0, 5000, 100), door(d, 1000, 100)), { tall: 2700, door: 2100 });
    const [g] = q.groups;
    q.setKind(g!, { how: 'brick', per: 75, spare: 3 });
    expect(q.rows[0]!.sum.bricks).toBe(897);
    // 넓이로: 11.61 × 3 / 1.62 = 21.5. 버리면: 한 면에 여섯 줄 × 둘. 문에 통째로 드는 장은 없다
    q.setKind(g!, { how: 'board', plyA: 2, plyB: 1, wide: 900, high: 1800, step: 450 });
    expect(q.rows[0]!.sum.boards).toEqual({ area: 22, whole: 36 });
    // 0 · 450 · 900 · 1,000 · 1,900 · 2,250 … 4,950 · 5,000 = 13개, 문 위의 짧은 것 둘 × 0.6 m. 러너 5 + 4.1
    const { n, run, track } = q.rows[0]!.sum.studs!;
    expect([n, run!.toFixed(2), track.toFixed(2)]).toEqual([13, '36.30', '9.10']);
  });
  it('장의 줄과 1 ~ 2 mm 어긋나게 그린 자리 때문에 보드의 한 줄과 스터드가 늘지 않는다(826차)', () => {
    // 5.4 m에 바닥부터 꼭대기까지 모르는 자리 900 ~ 1,800: 여섯 줄에서 한 줄을 뺀 다섯 줄 × 두 단 × 두 면 × 두 겹
    const at = (off: number) => {
      const q = read((d) => (box(d, 0, 0, 900 + off, 100), box(d, 1800, 0, 5400 + off, 100), d.layer('창호'), d.line(900 + off, 40, 1800, 40), d.line(900 + off, 60, 1800, 60)), { tall: 3000 });
      q.setKind(q.groups[0]!, { how: 'board', plyA: 2, plyB: 2, wide: 900, high: 1800, step: 450 });
      const s = q.rows[0]!.sum;
      return [s.unsure, s.boards!.whole, s.studs!.n];
    };
    expect([at(0), at(1.2), at(2.4)]).toEqual([[1, 40, 12], [1, 40, 12], [1, 40, 12]]);
    // 4 mm부터는 제 폭이 있는 벽이다
    expect(at(4)[1]).toBe(56);
  });
  it('넣은 값을 표에 적어 두고 그대로 읽는다. 바르지 않은 값은 버린다', () => {
    const cfg = cfgOf({ tall: 2700, door: -1, times: 2.5, plies: 'x', walls: ['벽 체', 3], area: [0, 0, 1, 1], kinds: [{ t: 200, layer: '벽체', pat: '', mark: '', name: '1.0B 쌓기', how: 'brick', per: 149, plyA: 1.5 }, { t: 'a' }], own: [{ x: 1.25, y: -3, as: 'door' }, { x: 1, y: 1, as: 'gate' }] });
    expect([cfg.door, cfg.times, cfg.plies, cfg.walls, cfg.kinds.length, cfg.kinds[0]!.plyA, cfg.own.length]).toEqual([null, 1, 'ask', ['벽 체'], 1, null, 1]);
    const mark = tableMark(cfg);
    expect([readTableMark({ xdata: [mark] } as never), mark.items.every((i) => /^[\x21-\x7e]{1,240}$/.test(String(i.value)))]).toEqual([cfg, true]);
  });
});
