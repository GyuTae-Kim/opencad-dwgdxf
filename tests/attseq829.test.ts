/** 829차: 속성 번호 매기기(ATTNUMBER) — 마지막 수, 글자와 자릿수, 도면에 없는 다음 번호, 겹친 번호, 차례. 답은 손으로 적었다 */
import { describe, expect, it } from 'vitest';
import { type InsertEntity, MODEL_SPACE, entityDefaults } from '../src/core/model';
import { inOrder, nextOf, numIn, numberOps, planNumbers, runFrom, tagsIn, twinsIn, usedIn } from '../src/edit/blkcmds/attseq';
import { PlanDoc } from './plansheet';

/** 그릴 때 드는 나머지 */
const PLAIN = { ...entityDefaults(), handle: 'A1', owner: '0', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 };
const at = (tag: string, text: string, more: object = {}): object => ({ type: 'ATTRIB', tag, text, insert: { x: 0, y: 0, z: 0 }, height: 100, attFlags: 0, ...PLAIN, ...more });
class Signs extends PlanDoc {
  private mark = this.block('감지기', () => void this.rect([-100, -100, 100, 100]));
  sign(no: string | null, x = 0, y = 0, more: object[] = []): InsertEntity {
    return this.doc.entityIndex.get(this.mark({ insert: { x, y, z: 0 }, attribs: [...(no === null ? [] : [at('NO', no)]), ...more] as never })) as InsertEntity;
  }
}
const spot = (e: InsertEntity) => ({ x0: e.insert.x - 100, y0: e.insert.y - 100, x1: e.insert.x + 100, y1: e.insert.y + 100 });

describe('번호', () => {
  it('마지막 수가 번호이고 앞뒤의 글자와 자릿수를 지킨다', () => {
    expect(['S-12', '2F-S007A', '가', '', 'B1-CCTV 09', '10'].map((t) => ((n) => n && [n.head, n.digits, n.tail])(numIn(t)))).toEqual([['S-', '12', ''], ['2F-S', '007', 'A'], null, null, ['B1-CCTV ', '09', ''], ['', '10', '']]);
    const d = new Signs();
    for (const t of ['S-09', 's-3', 'S-011A', 'H-40', '없음']) d.sign(t);
    const used = usedIn(d.doc, 'NO');
    // 9 다음은 10, 벌이 다르면 따로, 없는 벌이면 그대로, 수가 없으면 모름
    expect(['S-09', 'S-3', 'S-011A', 'H-1', 'X-5', '가'].map((t) => nextOf(used, t))).toEqual(['S-10', 'S-10', 'S-012A', 'H-41', 'X-5', null]);
    // 쓰인 3과 9를 건너뛰고, 자릿수를 넘으면 늘어난다
    expect([runFrom(used, 'S-02', 8), runFrom(used, 'S-98', 3), runFrom(used, '번호', 1)]).toEqual([['S-02', 'S-04', 'S-05', 'S-06', 'S-07', 'S-08', 'S-10', 'S-11'], ['S-98', 'S-99', 'S-100'], null]);
  });
  it('다른 블록 안에 든 번호와 앞의 0만 다른 번호도 쓰인 것이고, 겹친 것을 말한다', () => {
    const d = new Signs();
    const plate = d.block('천장판', () => void d.sign('S-20'));
    plate();
    const list = ['S-1', 'S-01', 'S-5', 'S-5', 'S-5'].map((t) => d.sign(t));
    expect([nextOf(usedIn(d.doc, 'NO'), 'S-1'), twinsIn(usedIn(d.doc, 'NO')).map((t) => [t.text, t.on.length])]).toEqual(['S-21', [['S-1', 2], ['S-5', 3]]]);
    // 겹친 것만: 차례가 앞선 것이 지키고, 고르지 않은 것과 겹치면 고른 것이 바뀐다
    expect(planNumbers(d.doc, list.slice(0, 4), 'NO', 'rest', null)!.rows.map((r) => [list.indexOf(r.e), r.from, r.to])).toEqual([[1, 'S-01', 'S-21'], [2, 'S-5', 'S-22'], [3, 'S-5', 'S-23']]);
  });
  it('모두 다시 매기면 고른 것의 가장 작은 번호부터, 고르지 않은 것의 번호는 건너뛴다. 번호가 없는 것과 첫 번호를 넣은 것', () => {
    const d = new Signs();
    d.sign('S-13');
    const list = ['S-15', 'S-12', '', 'S-12'].map((t) => d.sign(t));
    const p = planNumbers(d.doc, [...list, d.sign(null)], 'NO', 'all', null)!;
    expect([p.first, p.rows.map((r) => r.to), p.twins.map((t) => t.text)]).toEqual(['S-12', ['S-12', 'S-14', 'S-15', 'S-16'], ['S-12']]);
    expect([planNumbers(d.doc, list, 'NO', 'rest', 'K-001')!.rows.map((r) => r.to), planNumbers(d.doc, list, 'NO', 'all', '가'), planNumbers(d.doc, [list[2]!], 'NO', 'all', null)]).toEqual([['K-001', 'K-002'], null, { first: '', rows: [{ e: list[2], from: '', to: '' }], twins: p.twins }]);
    // 적는 작업: 그대로인 것은 빼고, 여러 줄 속성의 글도 바꾼다
    const two = d.sign(null, 0, 0, [at('NO', 'S-1', { mtext: { type: 'MTEXT', text: 'S-1' } }), at('NAME', '연기 2')]);
    const ops = numberOps([{ e: two, to: 'S-30' }, { e: list[0]!, to: 'S-15' }], 'NO', (h) => d.session.ownerOf(h));
    const after = (ops[0] as { after: InsertEntity }).after;
    expect([ops.length, after.attribs.map((a) => [a.text, a.mtext?.text]), tagsIn([two, list[0]!]).map((t) => [t.tag, t.n, t.of, t.like])]).toEqual([1, [['S-30', 'S-30'], ['연기 2', undefined]], [['NO', 2, 2, ['S-1', 'S-15']], ['NAME', 1, 1, ['연기 2']]]]);
    d.session.commit({ label: 'X', ops });
    expect(d.doc.blocks.get(MODEL_SPACE)!.entities.some((e) => e.type === 'INSERT' && e.attribs[0]?.text === 'S-30')).toBe(true);
  });
  it('위의 줄부터 왼쪽에서 오른쪽으로, 왼쪽의 열부터 위에서 아래로. 조금 어긋난 것은 한 줄이다', () => {
    const d = new Signs();
    const list = ([[2000, 3000], [0, 3040], [1000, 2950], [1020, 0], [0, 40], [30, 1500]] as const).map(([x, y]) => d.sign('1', x, y));
    const nos = (o: 'pick' | 'rows' | 'cols'): number[] => inOrder(list, spot, o).map((e) => list.indexOf(e));
    expect([nos('pick'), nos('rows'), nos('cols')]).toEqual([[0, 1, 2, 3, 4, 5], [1, 2, 0, 5, 4, 3], [1, 5, 4, 2, 3, 0]]);
  });
});
