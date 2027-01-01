/** 827차: 지붕 물량(ROOFQTY) — 물매의 글, 면마다의 기운 넓이, 마루 · 추녀 · 골 · 합각 · 단의 이름과 기운 길이, 어긋난 높이, 모르는 것, 재료의 장수, 표와 내역서. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { type RoofQty, gradeText, roofOf } from '../src/app/roof';
import { MODEL_SPACE } from '../src/core/model';
import { stuffCount, stuffLacks } from '../src/edit/roof/calc';
import { cfgOf } from '../src/edit/roof/mark';
import { isHoleWord, pitchIn, pitchOf } from '../src/edit/roof/words';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

const near = (v: number | null): string => (v === null ? '?' : v.toFixed(3));
type P = [number, number];
/** 지붕의 도면층에 둘레와 안의 선을 그린 도면 */
class RoofDoc extends PlanDoc {
  constructor(unit = 4, s = 1) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.at = { x: 0, y: 0, s, turn: 0 } as never;
    this.layer('지붕');
  }
  ring(...p: P[]): this {
    p.forEach((a, i) => this.line(...a, ...p[(i + 1) % p.length]!));
    return this;
  }
  open(cfg: Partial<RoofQty['cfg']> = {}): RoofQty {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    const q = roofOf(app, st);
    q.set(cfg);
    return q;
  }
}
/** 이름마다의 수와 기운 길이(m) */
const lines = (q: RoofQty): string[] => q.total().lines.map((l) => `${l.name} ${l.n} ${l.long.toFixed(2)}`);
const at = (q: RoofQty, x: number, y: number) => q.read.faces.filter((f) => f.loops.reduce((n, l) => n + Number(l.reduce((on, a, i) => ((b) => (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x) ? !on : on))(l[(i + 1) % l.length]!), false)), 0) % 2).sort((a, b) => a.plan - b.plan)[0]!;
/** 12 × 8 m의 모임지붕 */
const hipped = (): RoofDoc => {
  const d = new RoofDoc().ring([0, 0], [12000, 0], [12000, 8000], [0, 8000]);
  d.path([0, 0], [4000, 4000], [8000, 4000], [12000, 0]);
  d.path([0, 8000], [4000, 4000]);
  d.path([8000, 4000], [12000, 8000]);
  return d;
};

describe('물매의 글', () => {
  it('10분의 얼마와 퍼센트와 도를 가려 읽는다. 단위가 없거나 차례를 모르거나 축척인 것은 읽지 않는다', () => {
    const tan = (d: number): number => Math.tan((d * Math.PI) / 180);
    const read = ['4/10', '4:12', '물매 4.5/10', 'S=4/10', '4 IN 12', '10분의 4', '4寸勾配', '40%', '구배 2 %', 'i=2%', '40°', '21°48\'', '경사 22도', '물매 1/100', '1/2.5', '12/10'].map(pitchOf);
    expect(read.map(near)).toEqual([0.4, 1 / 3, 0.45, 0.4, 1 / 3, 0.4, 0.4, 0.4, 0.02, 0.02, tan(40), tan(21.8), tan(22), 0.01, 0.4, 1.2].map(near));
    expect(['4', '0.4', '10:4', '12:5', '1/100', 'S=1/50', '90°', '21°75\'', '4/0', 'A-4/10', '2400', '4/10 4/12'].map(pitchOf)).toEqual(Array(12).fill(null));
    expect([pitchIn(['지붕', '물매 4/10'])?.said, pitchIn(['4/10', '5/10']), gradeText(0.4)]).toEqual(['물매 4/10', null, '4/10 \u00b7 21.8\u00b0']);
    expect(['천창', 'SKYLIGHT-2', '굴뚝', 'OPEN', '천창 상세 참조', '거실'].map(isHoleWord)).toEqual([true, true, true, true, false, false]);
  });
});

describe('면과 선', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());

  it('모임지붕: 추녀는 √(평면² + 높이²)이다. 4 m 올라가는 평면 5.657 m의 추녀는 물매 4/10을 곱한 6.093 m가 아니라 5.879 m다', () => {
    const q = hipped().open({ pitch: '4/10', eave: 3000 });
    const k = Math.hypot(1, 0.4);
    expect(q.roofs.map((f) => near(f.area! / 1e6)).sort()).toEqual([16, 16, 32, 32].map((v) => near(v * k)).sort());
    expect(lines(q)).toEqual(['ridge 1 4.00', `hip 4 ${(4 * Math.hypot(4, 4, 1.6)).toFixed(2)}`, 'eave 4 40.00']);
    expect([q.total().least, q.total().short, q.read.runs.every((r) => r.off === 0)]).toEqual([false, false, true]);
    // 면마다 물매가 다른데 추녀를 45°로 그렸으면 꼭대기에서 어긋난 만큼을 말하고, 긴 쪽으로 센다
    q.face(at(q, 500, 4000), { pitch: '60 %' });
    expect(q.read.runs.filter((r) => r.off).map((r) => [r.name, Math.round(r.off), near(r.long / 1000)])).toEqual(Array(2).fill(['hip', 800, near(Math.hypot(4, 4, 2.4))]));
  });

  it('박공지붕의 면은 바깥 변이 셋이지만 마루에서 만나는 쪽으로 낮아진다. 마루를 비켜 그리면 두 면의 높이 차를 말한다. m 도면도 같다', () => {
    for (const [unit, s] of [[4, 1], [6, 0.001]] as const) {
      const d = new RoofDoc(unit, s).ring([0, 0], [10000, 0], [10000, 8000], [0, 8000]);
      d.line(0, 4000, 10000, 4000);
      const q = d.open({ pitch: '5/10', eave: 3000 });
      expect([lines(q), q.read.runs.find((r) => r.name === 'ridge')!.off]).toEqual([['ridge 1 10.00', 'eave 2 20.00', `gable 4 ${(4 * Math.hypot(4, 2)).toFixed(2)}`], 0]);
      const low = at(q, 5000, 100);
      q.face(low, { eave: 2700 });
      expect(Math.round(q.read.runs.find((r) => r.name === 'ridge')!.off)).toBe(300);
    }
  });

  it('ㄱ자의 박공이 몸채에 드는 두 선은 골이고, 꺾인 물매의 선과 마루를 가른다', () => {
    // 몸채 12 × 8, 날개 4 × 5가 남쪽으로. 같은 물매라 골은 45°
    const d = new RoofDoc();
    d.path([0, 0], [4000, 0], [4000, -5000], [8000, -5000], [8000, 0], [12000, 0], [12000, 8000], [0, 8000], [0, 0]);
    d.line(0, 4000, 12000, 4000);
    d.path([4000, 0], [6000, 2000], [8000, 0]);
    d.line(6000, 2000, 6000, -5000);
    expect(lines(d.open({ pitch: '4/10' }))).toEqual(['ridge 2 19.00', `valley 2 ${(2 * Math.hypot(2, 2, 0.8)).toFixed(2)}`, 'eave 5 30.00', `gable 6 ${(4 * Math.hypot(4, 1.6) + 2 * Math.hypot(2, 0.8)).toFixed(2)}`]);
    const e = new RoofDoc().ring([0, 0], [10000, 0], [10000, 8000], [0, 8000]);
    for (const y of [1000, 4000, 7000]) e.line(0, y, 10000, y);
    const q = e.open();
    for (const y of [500, 7500]) q.face(at(q, 5000, y), { pitch: '10/10' });
    for (const y of [2000, 6000]) q.face(at(q, 5000, y), { pitch: '4/10' });
    expect(lines(q).slice(0, 3)).toEqual(['ridge 1 10.00', 'bend 2 20.00', 'eave 2 20.00']);
  });

  it('합각의 벽 선은 위의 면에는 박공, 밑의 면에는 벽에 닿는 데로 센다. 1 ~ 2 mm 어긋나게 겹쳐 그려도 같다', () => {
    const d = new RoofDoc().ring([0, 0], [12000, 0], [12000, 8000], [0, 8000]);
    d.line(2000, 4000, 12000, 4000);
    d.path([0, 0], [2000, 2000], [2000, 6000], [0, 8000]);
    d.line(2001, 2001, 1999, 4001);
    const q = d.open({ pitch: '4/10', eave: 3000 });
    expect(lines(q)).toEqual(['ridge 1 10.00', `hip 2 ${(2 * Math.hypot(2, 2, 0.8)).toFixed(2)}`, 'eave 3 32.00', `gable 4 ${(2 * Math.hypot(4, 1.6) + 2 * Math.hypot(2, 0.8)).toFixed(2)}`, 'wall 1 4.00']);
  });

  it('끝이 떨어진 추녀, 물매를 적지 않은 면, 홀로 그린 도형은 모른다고 하고 합에 넣지 않는다', () => {
    const d = new RoofDoc().ring([0, 0], [12000, 0], [12000, 8000], [0, 8000]);
    d.path([30, 30], [4000, 4000], [8000, 4000], [12000, 0]);
    d.line(0, 8000, 4000, 4000);
    d.line(8000, 4000, 12000, 8000);
    const q = d.open({ pitch: '4/10' });
    // 남은 것: 북쪽의 32와 동쪽의 16
    expect([q.roofs.map((f) => f.why).filter((w) => w.length), q.read.loose.length, q.total().area.toFixed(2), q.total().least, q.total().short]).toEqual([[['dir', 'loose']], 1, (48 * Math.hypot(1, 0.4)).toFixed(2), true, true]);
    const e = hipped();
    e.ring([5000, 1000], [6000, 1000], [6000, 2000], [5000, 2000]);
    const r = e.open({ pitch: '4/10' });
    expect([r.total().least, r.total().plan, r.sheet((w) => w).find((x) => x[0] === '합계')]).toEqual([true, 95, ['합계', '', '95.00', `\u2265 ${(95 * Math.hypot(1, 0.4)).toFixed(2)}`]]);
    r.face(at(r, 5500, 1500), { use: 'join' });
    expect([r.total().least, r.total().plan]).toEqual([false, 96]);
    r.face(at(r, 5500, 1500), { use: 'hole' });
    expect([r.total().plan, lines(r).at(-1)]).toEqual([95, `hole 4 ${(2 + 2 * Math.hypot(1, 0.4)).toFixed(2)}`]);
  });

  it('정사각형 모임지붕의 X는 추녀이고, 지붕면 안의 X는 뚫린 데다', () => {
    const d = new RoofDoc().ring([0, 0], [8000, 0], [8000, 8000], [0, 8000]);
    d.line(0, 0, 8000, 8000);
    d.line(0, 8000, 8000, 0);
    d.ring([3600, 600], [4400, 600], [4400, 1400], [3600, 1400]);
    d.line(3600, 600, 4400, 1400);
    d.line(3600, 1400, 4400, 600);
    const q = d.open({ pitch: '4/10' });
    expect([q.roofs.length, q.total().plan, q.total().least, lines(q)[0]]).toEqual([4, 63.36, false, `hip 4 ${(4 * Math.hypot(4, 4, 1.6)).toFixed(2)}`]);
  });

  it('도면에 적힌 물매와 화살표는 쓰겠다고 해야 쓴다. 가운데가 골인 지붕은 화살표가 말한다. 글자와 화살표의 선은 면을 나누지 않는다', () => {
    const d = new RoofDoc().ring([0, 0], [10000, 0], [10000, 8000], [0, 8000]);
    d.line(0, 4000, 10000, 4000);
    for (const [y, v] of [[2000, 1], [6000, -1]] as const) {
      d.path([5000, y - 400 * v], [5000, y + 400 * v]);
      if (v > 0) (d.line(5000, y + 400, 4930, y + 200), d.line(5000, y + 400, 5070, y + 200));
      else d.add({ type: 'SOLID', points: [[5000, y - 400], [4930, y - 200], [5070, y - 200], [5070, y - 200]].map(([x, z]) => ({ x, y: z, z: 0 })) });
      d.text(v > 0 ? '물매 5/10' : '30%', 2000, y, { h: 200, align: 1, layer: '글' });
    }
    const q = d.open();
    expect([q.total().area, q.seen, q.roofs.map((f) => f.read!.said).sort(), q.sheet((w) => w)[1]!.slice(1)]).toEqual([0, { pitches: 2, arrows: 2 }, ['30%', '물매 5/10'], ['?', '40.00', '?']]);
    q.set({ trust: true });
    expect([q.total().area.toFixed(2), lines(q)]).toEqual([(Math.round(4000 * Math.hypot(1, 0.5)) / 100 + Math.round(4000 * Math.hypot(1, 0.3)) / 100).toFixed(2), ['valley 1 10.00', `gable 4 ${(2 * Math.hypot(4, 2) + 2 * Math.hypot(4, 1.2)).toFixed(2)}`, 'top 2 20.00']]);
    q.set({ uphill: true });
    expect(lines(q).map((l) => l.split(' ')[0])).toEqual(['ridge', 'eave', 'gable']);
  });

  it('낮은 지붕이 높은 지붕의 밑에 닿으면 처마와 벽에 닿는 데로 저마다 센다. 선의 이름은 사람이 고칠 수 있다', () => {
    const d = new RoofDoc().ring([0, 0], [10000, 0], [10000, 6000], [0, 6000]);
    d.ring([0, -3000], [10000, -3000], [10000, 0], [0, 0]);
    const q = d.open({ pitch: '4/10', eave: 5600 });
    for (const [y, eave] of [[-1000, 2700], [3000, 5600]] as const) q.face(at(q, 5000, y), { eave, dir: 270 });
    expect(lines(q)).toEqual(['eave 2 20.00', `gable 4 ${(2 * Math.hypot(3, 1.2) + 2 * Math.hypot(6, 2.4)).toFixed(2)}`, 'top 1 10.00', 'wall 1 10.00']);
    q.name(q.read.runs.find((r) => r.name === 'top')!, 'wall');
    expect(lines(q).at(-1)).toBe('wall 2 20.00');
    q.name(q.read.runs.find((r) => r.name === 'eave')!, null);
    expect(lines(q)[0]).toBe('eave 1 10.00');
  });
});

describe('둘레만 그린 지붕의 마루와 추녀(828차)', () => {
  const L: P[] = [[0, 0], [10000, 0], [10000, 4000], [4000, 4000], [4000, 12000], [0, 12000]];
  const box: P[] = [[0, 0], [12000, 0], [12000, 8000], [0, 8000]];
  const on = (p: P[], cfg: Partial<RoofQty['cfg']> = {}): RoofQty => new RoofDoc().ring(...p).open({ pitch: '5/10', draft: true, ...cfg });
  /** 셈한 선을 그린 뒤 지붕 물량이 읽은 것 */
  const drawn = (q: RoofQty): unknown[] => [q.drafts.map((d) => d.folds.length), q.drawFolds(ctx()), (q.load(), q.drafts.length), lines(q), q.total().area, q.read.runs.filter((r) => r.off).length, q.total().short];

  it('켤 때만 셈하고, 그린 선을 지붕 물량이 그대로 세며, 명령 취소 한 번으로 되돌아간다', () => {
    const q = on(L, { draft: false });
    expect(q.drafts).toEqual([]);
    q.set({ draft: true });
    const n = q.st.doc.blocks.get(MODEL_SPACE)!.entities.length;
    // 폭 4 m의 두 날개가 높이 1 m에서 만난다: 마루 6과 8 m, 추녀 다섯과 골 하나가 √(2² + 2² + 1²) = 3 m. 평면 72 m²
    expect(drawn(q)).toEqual([[8], 8, 0, ['ridge 2 14.00', 'hip 5 15.00', 'valley 1 3.00', 'eave 6 44.00'], 80.5, 0, false]);
    q.st.session.undo();
    q.load();
    expect([q.st.doc.blocks.get(MODEL_SPACE)!.entities.length, q.drafts[0]!.folds.length]).toEqual([n, 8]);
    // 정사각형은 한 점에 모인다: 4 m 안에서 2 m 오른 √(4² + 4² + 2²) = 6 m의 추녀 넷
    expect(drawn(on([[0, 0], [8000, 0], [8000, 8000], [0, 8000]]))).toEqual([[4], 4, 0, ['hip 4 24.00', 'eave 4 32.00'], 71.56, 0, false]);
  });
  it('변마다 물매가 다르거나 박공이어도 맞고, 지금 도면층이 지붕의 것이 아니면 둘레의 도면층에 그린다', () => {
    const steep = on(box);
    for (const x of steep.drafts[0]!.rims.filter((r) => Math.abs(r.a.x - r.b.x) < 1)) steep.rim(x, { pitch: '10/10' });
    // 짧은 쪽이 1/1이면 2 m 오를 동안 2 m 들어간다: 마루 8 m, 추녀 √(2² + 4² + 2²), 긴 면 40 m² × √1.25, 짧은 면 8 m² × √2
    expect(drawn(steep).slice(3, 5)).toEqual([['ridge 1 8.00', `hip 4 ${(4 * Math.sqrt(24)).toFixed(2)}`, 'eave 4 40.00'], +(2 * (+(40 * Math.sqrt(1.25)).toFixed(2) + +(8 * Math.SQRT2).toFixed(2))).toFixed(2)]);
    const gable = on(box);
    for (const x of gable.drafts[0]!.rims.filter((r) => Math.abs(r.a.x - r.b.x) < 1)) gable.rim(x, { gable: true });
    expect(drawn(gable).slice(1, 4)).toEqual([1, 0, ['ridge 1 12.00', 'eave 2 24.00', `gable 4 ${(4 * Math.hypot(4, 2)).toFixed(2)}`]]);
    expect(gable.st.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)!.layer).toBe('지붕');
    // 넣은 값은 저장하고 다시 읽어도 같다
    expect(cfgOf(JSON.parse(JSON.stringify(gable.cfg)))).toEqual(gable.cfg);
  });
  it('20 mm보다 짧은 변은 처마가 아니다(831차): 한 벽의 15 mm 턱이나 12 mm 모따기가 지붕을 나누지 않는다', () => {
    const shape = (...p: P[]): string[] => {
      const q = new RoofDoc().ring([0, 0], [12000, 0], [12000, 8000], ...p).open({ pitch: '5/10', draft: true });
      const sum = new Map<string, number>();
      for (const f of q.drafts[0]!.folds) sum.set(f.name, (sum.get(f.name) ?? 0) + Math.hypot(f.a.x - f.b.x, f.a.y - f.b.y, f.za - f.zb) / 1000);
      return [...sum].map(([k, v]) => `${k} ${v.toFixed(1)}`).sort();
    };
    // 12 × 8 m의 모임지붕 그대로: 마루 4 m, 추녀 √(4² + 4² + 2²) = 6 m 넷
    expect([shape([6000, 8000], [6000, 7985], [0, 7985]), shape([10, 8000], [0, 7993])]).toEqual(Array(2).fill(['hip 24.0', 'ridge 4.0']));
  });
  it('중정의 둘레도 처마로 볼 수 있고, 풀 수 없으면 그리지 않고 어디서 왜 그런지 말한다', () => {
    const d = new RoofDoc().ring([0, 0], [12000, 0], [12000, 12000], [0, 12000]).ring([4000, 4000], [8000, 4000], [8000, 8000], [4000, 8000]);
    (d.line(4000, 4000, 8000, 8000), d.line(4000, 8000, 8000, 4000));
    const q = d.open({ pitch: '5/10', draft: true });
    expect(q.drafts.map((x) => x.folds.map((f) => f.name).join())).toEqual(['hip,hip,hip,hip']);
    q.set({ yard: true });
    expect(['ridge', 'hip', 'valley'].map((n) => ((l) => [l.length, Math.round(l.reduce((m, f) => m + Math.hypot(f.a.x - f.b.x, f.a.y - f.b.y), 0))])(q.drafts[0]!.folds.filter((f) => f.name === n)))).toEqual([[4, 32000], [4, 11314], [4, 11314]]);
    // 박공이 오목한 귀에 닿음 · 나란한 두 처마의 물매가 다른 채 한 줄에서 만남(높이 1 m, x 3 m · y 2 m)
    const notch = on(L);
    notch.rim(notch.drafts[0]!.rims.find((r) => r.a.x === 4000 && r.b.x === 4000)!, { gable: true });
    const step = on([[0, 0], [5000, 0], [5000, 1000], [10000, 1000], [10000, 8000], [0, 8000]]);
    step.rim(step.drafts[0]!.rims.find((r) => r.a.y === 1000 && r.b.y === 1000)!, { pitch: '10/10' });
    expect([notch, step].map((x) => x.drafts.map((y) => [y.folds.length, y.stuck && [y.stuck.why, Math.round(y.stuck.at.x), Math.round(y.stuck.at.y)]]))).toEqual([[[0, ['notch', 4000, 4000]]], [[0, ['parallel', 3000, 2000]]]]);
    // 물매가 비었거나 모두 박공이면 셈하지 않는다
    const all = on(box);
    for (let i = 0; i < 4; i++) all.rim(all.drafts[0]!.rims[i]!, { gable: true });
    expect([on(box, { pitch: '' }), on(box, { pitch: '0/10' }), all].map((x) => x.drafts.map((y) => y.lack))).toEqual([['pitch'], ['pitch'], ['eave']]);
  });
});

describe('장수와 표', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());
  const sheet = { id: 'm1', name: '징크', on: 'area' as const, w: 1000, h: 2000, lapW: 100, lapH: 150, waste: 10 };

  it('면에는 겹친 만큼을 뺀 한 장의 넓이로, 선에는 줄마다 따로 이어 올린다. 비었으면 셈하지 않는다', () => {
    // 33.3 m² ÷ (0.9 × 1.85) × 1.1 = 22
    expect([stuffCount(sheet, 33.3e6, []), stuffCount({ ...sheet, waste: 0 }, 33.3e6, []), stuffCount({ ...sheet, waste: 0 }, 33.300001e6, [])]).toEqual([22, 20, 21]);
    const cap = { ...sheet, on: ['ridge', 'hip'] as never, w: null, lapW: null, h: 3000, lapH: 100, waste: 0 };
    // 3 m씩 100을 겹쳐: 3.0은 하나, 5.9는 둘, 5.91은 셋. 처마는 세지 않는다
    expect(stuffCount(cap, 0, [{ name: 'ridge', long: 3000 }, { name: 'hip', long: 5900 }, { name: 'hip', long: 5910 }, { name: 'eave', long: 9000 }])).toBe(6);
    expect([stuffLacks({ ...sheet, lapW: null, waste: null }), stuffLacks({ ...sheet, lapW: 1000 }), stuffLacks({ ...cap, on: [] }), stuffCount({ ...sheet, waste: null }, 1e6, [])]).toEqual([['lapW', 'waste'], ['over'], ['on'], null]);
  });

  it('간직한 값에서 바른 것만 읽는다', () => {
    const c = cfgOf({ pitch: '4', eave: '3', trust: 1, faces: [{ x: 1, y: 2, pitch: '40%', dir: 900, use: 'x' }, { x: 1, y: 2 }], edges: [{ x: 0, y: 0, name: 'hip' }, { x: 0, y: 0, name: 'zz' }], stuff: [{ name: 'a', on: ['hip', 'q'], w: -1, h: 300 }, { id: 'm1', on: 'area' }] });
    expect([c.pitch, c.eave, c.trust, c.faces, c.edges, c.stuff.map((s) => [s.id, s.on, s.w, s.h])]).toEqual(['', null, false, [{ x: 1, y: 2, pitch: '40%' }], [{ x: 0, y: 0, name: 'hip' }], [['m1', ['hip'], null, 300], ['m2', 'area', null, null]]]);
  });

  it('표를 넣고, 평면을 고치면 다르다고 하고, 맞추고, 명령 취소 한 번으로 되돌린다. 내역서에 품목으로 든다', async () => {
    const d = hipped();
    const q = d.open({ pitch: '4/10', stuff: [sheet] });
    const { app, st } = q;
    Object.assign(app, { setSelection: () => {}, currentProps: {} });
    const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
    const n = count();
    expect(await q.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 0, y: -2000 } }) } as never)).toBe(true);
    expect([count(), await q.tableLate()]).toEqual([n + 1, false]);
    st.session.undo();
    expect(count()).toBe(n);
    st.session.redo();
    q.set({ pitch: '5/10' });
    expect(await q.tableLate()).toBe(true);
    expect([await q.refit(ctx()), await q.tableLate()]).toEqual([true, false]);
    // 다른 데서 열면 표에 적어 둔 값으로 다시 센다
    globalThis.localStorage?.clear?.();
    const again = planApp(d);
    Object.assign(again.app, { ensureScene: async () => {}, text: new TextEngine(null) });
    expect([roofOf(again.app, again.st).cfg.pitch, roofOf(again.app, again.st).total().area]).toEqual(['5/10', q.total().area]);
    const part = (await partsOf(app, st, 0)).find((p) => p.src === 'roof')!;
    expect([part.gaps, part.takes.map((t) => [t.name, t.spec, t.unit, t.qty, t.had])]).toEqual([0, [['지붕면', '기운 넓이', 'm²', q.total().area, undefined], ['마루', '지붕', 'm', 4, undefined], ['추녀', '지붕', 'm', q.total().lines[1]!.long, undefined], ['처마', '지붕', 'm', 40, undefined], ['징크', '1000\u00d72000', '장', Math.ceil(((96 * Math.hypot(1, 0.5)) / (0.9 * 1.85)) * 1.1), 10]]]);
    const csv = q.csv((w) => w);
    expect([csv.columns.length, csv.rows.every((r) => r.length === csv.columns.length), csv.rows.filter((r) => r[1] === '추녀').length]).toEqual([10, true, 5]);
  });
});
