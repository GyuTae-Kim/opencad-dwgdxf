/** 809차: 도면끼리 맞는지 보기(CHECKSET) — 평면의 부호와 일람표, 참조 기호와 상세, 도면 목록과 표제란. 도면 묶음은 손으로 짓고 답은 손셈이다 */
import { expect, it } from 'vitest';
import { fixables, jobOf } from '../src/app/checkfix';
import { tableKeyOf } from '../src/app/crosscheck';
import { countIn, floorsIn, headRole, marksIn, tagNames } from '../src/edit/check/crosswords';
import { readFacts } from '../src/edit/check/facts';
import { fixChecks } from '../src/edit/check/fix';
import { newViewport } from '../src/edit/filecmds/layoutgeom';
import { EditSession } from '../src/edit/session';
import { entityDefaults } from '../src/core/model';
import { TextEngine } from '../src/text/layout';
import { CrossDoc, type How, type TagShape, crossed } from './crosssheet';

const TAGS = ['D1', 'D1', 'D1', 'D2', 'D2', 'W1'];
const ROWS = [['D1', '900x2100', '3'], ['D2', '800x2100', '2'], ['W1', '1500x1200', '1']];
const plan = (file: string, number: string, name: string, tags: readonly (string | [string, string])[], opt: { shape?: TagShape; how?: How } = {}): CrossDoc => {
  const d = new CrossDoc(file).title(number, name);
  d.at = { x: 0, y: 0, s: 100, turn: 0 };
  tags.forEach((t, i) => d.tag(t, 20 + i * 15, 100, opt));
  return d;
};
const schedule = (rows: string[][], how: 'drawn' | 'object' | 'ruled' = 'drawn', head = ['부호', '규격', '수량'], more = {}, title = {}): CrossDoc => {
  const d = new CrossDoc('표').title('A-601', '창호 일람표', title);
  d.table('창호 일람표', [head, ...rows], 0, 200, { how, ...more });
  return d;
};

it('부호 · 개수 · 층수 · 머리글을 글에서 읽는다', () => {
  expect([marksIn('D1, D2'), marksIn('D1 ~ D3'), marksIn('1 SD'), marksIn('합계'), tagNames(['1', 'SD']), tagNames(['3', 'A-501'])]).toEqual([['D1', 'D2'], ['D1', 'D2', 'D3'], ['SD1'], [], ['SD1', '1SD'], ['A501']]);
  expect(['3EA', '1,200', '2 + 1', '4 개소', '-', '', '별도'].map((t) => countIn(t)?.n ?? null)).toEqual([3, 1200, 3, 4, null, null, null]);
  expect(['2~5층 평면도', '3F-15F PLAN', '1층 평면도', 'A-101 평면도'].map(floorsIn)).toEqual([4, 13, 1, 1]);
  expect(['창호 부호', '부호 / MARK', '수량(EA)', '수량\n합계', '수량\n1층', '도 면 번 호', '날짜'].map((t) => headRole(t))).toEqual(['mark', 'mark', 'count', 'total', null, 'number', 'other']);
});

it('부호의 꼴과 그린 법, 표의 꼴이 달라도 평면에서 센 수가 일람표와 같으면 아무 말도 하지 않는다', () => {
  const ways: [TagShape, How, 'drawn' | 'object' | 'ruled'][] = [['round', 'plain', 'drawn'], [6, 'block', 'object'], [6, 'lines', 'ruled'], ['text', 'plain', 'drawn']];
  expect(ways.flatMap(([shape, how, table]) => crossed([plan('평면', 'A-101', '1층 평면도', TAGS, { shape, how }), schedule(ROWS, table)]).said)).toEqual([]);
});

it('조금 돌려 그린 평면이 한 장에 있어도 표는 제 방향에서 한 번만 읽는다(825차)', () => {
  const read = [0.004, 0.01, 0.02, 0.035].map((turn) => {
    // 일람표의 D1은 4개인데 평면에는 3개다
    const d = schedule([['D1', '900x2100', '2', '2', '4', ''], ['D2', '800x2100', '1', '1', '2', ''], ['W1', '1500x1200', '1', '0', '1', '']], 'object', ['부호', '규격', '1층', '2층', '합계', '비고']);
    d.at = { x: 900, y: 0, s: 1, turn };
    d.text('비고', 0, 0, { h: 2.5 });
    return [readFacts(d.doc).cross.tables.length, crossed([plan('평면', 'A-101', '1층 평면도', TAGS), d]).said];
  });
  expect(read).toEqual(Array(4).fill([1, ['표 | D1: 일람표 4개, 평면 3개(A-101 3)']]));
});

it('개수가 다른 줄, 평면에 없는 줄, 일람표에 없는 부호를 두 값과 함께 말하고, 층마다의 평면을 더한다', () => {
  const docs = [plan('1층', 'A-101', '1층 평면도', ['D1', 'D2', 'W1', 'D4']), plan('기준층', 'A-102', '2~3층 평면도', ['D1', 'WD1']), plan('천장', 'A-201', '1층 천장 평면도', TAGS), schedule([...ROWS, ['D3', '', '2'], ['W2', '', '별도'], ['합계', '', '8']])];
  const { set, said, notes } = crossed(docs);
  expect(said).toEqual(['1층 | D4: 평면에 1개, 일람표에는 없음', '기준층 | WD1: 평면에 1개, 일람표에는 없음', '표 | D2: 일람표 2개, 평면 1개(A-101 1)', '표 | D3: 일람표에는 2개, 평면에는 없음', '표 | W2: 일람표의 개수 「별도」을(를) 읽지 못함, 평면 0개']);
  expect(notes).toEqual(['천장 | 평면으로 보지 않은 도면의 부호 6개는 세지 않음']);
  // 사람이 고친 대로 다시 견준다: 기준층은 세 층, 천장도도 센다
  const [floor, ceiling] = ['A-102 2~3층 평면도', 'A-201 1층 천장 평면도'].map((l) => set.cross.sheets.find((s) => s.label === l)!);
  expect([floor!.times, ceiling!.on]).toEqual([2, false]);
  set.pick.sheets.set(floor!.key, { times: 3 });
  set.pick.sheets.set(ceiling!.key, { on: true });
  set.gather();
  expect(set.findings.filter((f) => f.say === 'count').map((f) => f.args)).toEqual([['D1', '3', '7', 'A-101 1, A-102 1×3, A-201 3'], ['D2', '2', '3', 'A-101 1, A-201 2'], ['W1', '1', '2', 'A-101 1, A-201 1']]);
  // 규격의 열을 개수로 고르면 수가 아니라고 한다. 표를 끄면 아무것도 견주지 않는다
  const key = tableKeyOf(set.files.find((f) => f.file.name === '표.dwg')!.facts!.cross.tables[0]!);
  set.pick.tables.set(key, { mark: 0, count: 1 });
  set.gather();
  expect(set.findings.filter((f) => f.kind === 'vague').length).toBe(5);
  set.pick.tables.set(key, { off: true });
  set.gather();
  expect(set.findings.filter((f) => f.kind === 'tag' || f.kind === 'vague')).toEqual([]);
});

it('범례 · 축선 · 주석 안의 부호와 다른 분야의 표에 속지 않고, 세지 않은 것과 읽지 못한 것을 따로 말한다', () => {
  const d = plan('평면', 'A-101', '1층 평면도', [...TAGS, ['3', 'S-301']]);
  for (const y of [0, 300]) d.line(0, y, 400, y);
  d.text('범례', 20, 60);
  d.rect([10, 30, 80, 70]);
  for (const [t, x] of [['D1', 20], ['W1', 60]] as const) d.tag(t, x, 45);
  for (const [i, t] of ['X1', 'X2', 'A', '1'].entries()) {
    d.tag(t, 120 + 40 * i, 20, { r: 6 });
    d.line(120 + 40 * i, 26, 120 + 40 * i, 290);
  }
  d.text('D1 참조', 200, 60);
  d.text('D1', 230, 60);
  // 꼭 겹쳐 그린 것과, 글이 겹친 것
  d.tag('D1', 20, 100);
  d.circle(300, 60, 5);
  d.text('D1', 300, 60, { h: 2.5, align: 1 });
  d.text('D7', 300.3, 60, { h: 2.5, align: 1 });
  const fans = new CrossDoc('장비').title('M-601', '장비 일람표');
  fans.table('장비 일람표', [['기호', '명칭', '수량'], ['EF-1', '배기팬', '2']], 0, 200);
  const { said, notes } = crossed([d, schedule(ROWS), fans]);
  expect(said).toEqual(['평면 | 글이 겹쳐 읽지 못한 부호: D1 · D7']);
  expect(notes.sort()).toEqual(['장비 | 「장비 일람표」의 부호 1개를 어느 평면에서도 찾지 못해 비교하지 않음', '평면 | 겹쳐 그린 부호 1개는 한 번만 셈', '평면 | 묶음에 없는 갈래의 도면을 가리키는 곳 1: S-301', '평면 | 범례의 부호 2개는 세지 않음', '평면 | 테두리 없이 적은 부호 1개는 세지 않음: D1']);
});

it('일람표에 같은 글자가 없는 부호가 여덟 가지를 넘으면 몇 가지가 더인지 말한다(827차)', () => {
  const d = plan('평면', 'A-101', '1층 평면도', TAGS);
  for (let i = 1; i <= 10; i++) d.tag(`Q${i}`, 20 * i, 250);
  expect(crossed([d, schedule(ROWS)]).notes).toEqual(['평면 | 일람표에 같은 글자가 없어 비교하지 않은 부호 10개: Q1, Q2, Q3, Q4, Q5, Q6, Q7, Q8 … (+2)']);
});

it('모형을 배치의 뷰포트로 앉힌 도면은 그 배치의 이름으로 셀지 정하고, 모형 하나에 테두리가 여럿이면 테두리마다 한 장이다', () => {
  // 모형의 왼쪽을 평면으로 앉힌 배치. 오른쪽의 천장도는 어느 배치에도 앉히지 않았다
  const hosted = plan('배치', 'A-101', '1층 평면도', ['D1', 'D1']);
  hosted.doc.blocks.get(hosted.layout)!.entities.push({ ...newViewport([0, 0, 420, 297], { handle: '', id: 1 } as never), status: 1, handle: 'FE01' }, { ...newViewport([0, 0, 100, 100], { handle: '', id: 2, scale: 0.01 } as never), viewCenter: { x: 3500, y: 10000 }, handle: 'FE02' });
  const [one] = crossed([hosted, schedule([['D1', '', '3']])]).set.cross.sheets;
  expect([one!.label, one!.n, one!.on]).toEqual(['A-101 1층 평면도', 2, true]);
  const framed = new CrossDoc('모형');
  const block = framed.block('표제란', () => framed.rect([0, 0, 100, 40]));
  for (const [i, [no, name]] of ([['A-101', '2~3층 평면도'], ['A-201', '천장 평면도'], ['A-601', '창호 일람표']] as const).entries()) {
    const x = 50000 * i;
    framed.at = { x, y: 0, s: 100, turn: 0 };
    framed.rect([0, 0, 420, 297]);
    framed.rect([10, 10, 410, 287]);
    const own = { ...entityDefaults(), type: 'ATTRIB', height: 300, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0 };
    block({ insert: { x: x + 31000, y: 1000, z: 0 }, attribs: [['도면번호', no], ['도면명', name]].map(([tag, text], k) => ({ ...own, handle: `FD${i}${k}`, tag, text, insert: { x: x + 31500, y: 4000 - 800 * k, z: 0 } })) } as never);
    if (i < 2) ['D1', 'D2'].forEach((t, k) => framed.tag(t, 40 + 40 * k, 150));
    else framed.table('창호 일람표', [['부호', '규격', '수량'], ['D1', '', '2'], ['D2', '', '5']], 30, 250);
  }
  const { said, notes } = crossed([framed]);
  expect([said, notes]).toEqual([['모형 | D2: 일람표 5개, 평면 2개(A-101 1×2)'], ['모형 | 평면으로 보지 않은 도면의 부호 2개는 세지 않음']]);
});

it('옆으로 나눈 일람표의 한 토막에 평면에 없는 부호만 있어도 말한다(816차)', () => {
  const d = schedule(ROWS);
  d.table('', [['부호', '규격', '수량'], ['D8', '900x2100', '2']], 120, 200, {});
  const { said, notes } = crossed([plan('평면', 'A-101', '1층 평면도', TAGS), d]);
  expect([said, notes]).toEqual([['표 | D8: 일람표에는 2개, 평면에는 없음'], []]);
});

it('나눠 적은 부호, 합친 칸, 층마다의 열과 합계, 옆으로 나눈 표, 왼쪽에 머리글이 있는 표를 읽는다', () => {
  const split = [plan('평면', 'A-101', '1층 평면도', [['1', 'SD'], ['1', 'SD'], ['2', 'AW']]), schedule([['SD1', '', '2'], ['2 AW', '', '3']])];
  const merged = [plan('평면', 'A-101', '1층 평면도', TAGS), schedule([['D1', '900', '4'], ['', '유리', ''], ['D2', '', '2'], ['W1', '', '1']], 'object', undefined, { merges: [[1, 0, 2, 0], [1, 2, 2, 2]] })];
  const floors = [plan('평면', 'A-101', '1층 평면도', TAGS), schedule([['D1', '1', '2', '3'], ['D2', '2', '0', '2'], ['W1', '1', '1', '2']], 'drawn', ['부호', '1F', '2F', '합계'])];
  const aside = new CrossDoc('표').title('A-601', '창호 일람표');
  aside.table('창호 일람표', [['부호', '규격', '수량', '부호', '규격', '수량'], ['D1', '', '3', 'W1', '', '1'], ['D2', '', '1', '', '', '']], 0, 200, { how: 'ruled' });
  const left = [plan('평면', 'A-101', '1층 평면도', TAGS), schedule([['규격', '900', '800', '1500'], ['수량', '3', '1', '1']], 'ruled', ['부호', 'D1', 'D2', 'W1'])];
  expect([split, merged, floors, [plan('평면', 'A-101', '1층 평면도', TAGS), aside], left].map((docs) => crossed(docs).said)).toEqual([
    ['표 | 2 AW: 일람표 3개, 평면 1개(A-101 1)'],
    ['표 | D1: 일람표 4개, 평면 3개(A-101 3)'],
    ['표 | W1: 일람표 2개, 평면 1개(A-101 1)'],
    ['표 | D2: 일람표 1개, 평면 2개(A-101 2)'],
    ['표 | D2: 일람표 1개, 평면 2개(A-101 2)'],
  ]);
});

it('참조 기호가 가리키는 도면과 상세가 있는지, 단면의 양 끝이 같은지, 아무도 가리키지 않는 상세가 있는지 본다', () => {
  const d = new CrossDoc('평면').title('A-101', '1층 평면도');
  d.at = { x: 0, y: 0, s: 100, turn: 0 };
  ([['1', 'A-501'], ['4', 'A-501'], ['3', 'A-502']] as [string, string][]).forEach((t, i) => d.tag(t, 20 + 30 * i, 100));
  // 단면선: 끝에서 끝까지 그은 것
  d.tag(['1', 'A-501'], 20, 200);
  d.tag(['2', 'A-501'], 220, 200);
  d.line(25, 200, 215, 200);
  // 축척과 분수는 참조가 아니다
  ['축척 1/100', '1/2"', '12/27'].forEach((t, i) => d.text(t, 20 + 40 * i, 50));
  d.text('A-509 참조', 200, 50);
  const e = new CrossDoc('상세').title('A-501', '창호 상세도');
  for (const [no, title, x] of [['1', '문틀 상세', 20], ['2', '창대 상세', 120], ['3', '문지방 상세', 220]] as const) {
    e.tag(no, x, 200, { r: 6, h: 4 });
    e.line(x + 6, 200, x + 60, 200);
    e.text(title, x + 9, 202, { h: 3.5 });
  }
  e.tag(['9', '-'], 20, 100);
  expect(crossed([d, e]).said).toEqual(['상세 | 3번 문지방 상세: 가리키는 기호가 없음', '상세 | 9/-: A-501 도면에 9번이 없음(있는 번호 1, 2, 3)', '평면 | 3/A-502: A-502 도면이 묶음에 없음', '평면 | 4/A-501: A-501 도면에 4번이 없음(있는 번호 1, 2, 3)', '평면 | A-509: A-509 도면이 묶음에 없음', '평면 | 단면 기호의 양 끝이 다름: 1/A-501, 2/A-501']);
});

it('도면 목록을 표제란과 견주고, 고른 개수와 이름을 표에 적은 뒤 되돌린다', () => {
  const list = new CrossDoc('표지').title('A-001', '도면 목록표');
  const drawn = list.table('도면 목록표', [['도면번호', '도면명', '개정'], ['A-101', '1층 바닥 평면도', '1'], ['A-103', '3층 평면도', ''], ['A-601', '창호일람표', '2'], ['S-101', '기초', ''], ['S-102', '보', '']], 0, 250, { how: 'object', w: 45 });
  const docs = [list, plan('평면', 'A-101', '1층 평면도', TAGS), new CrossDoc('2층').title('A-102', '2층 평면도'), schedule([['D1', '', '5EA'], ...ROWS.slice(1)], undefined, undefined, {}, { REV: 'R1' })];
  const { set, said } = crossed(docs);
  expect(said).toEqual(['2층 | A-102 2층 평면도: 도면 목록에 없음', '표 | D1: 일람표 5개, 평면 3개(A-101 3)', '표지 | A-101의 이름: 목록은 「1층 바닥 평면도」, 표제란은 「1층 평면도」', '표지 | A-601의 개정: 목록은 2, 표제란은 R1', '표지 | 목록에서 S(으)로 시작하는 도면 2장이 묶음에 없음: S-101, S-102', '표지 | 목록의 A-103 3층 평면도: 묶음에 없음']);
  set.choose([...fixables(set, 'tag'), ...fixables(set, 'index')], true);
  const text = new TextEngine(null);
  const wrote = [docs[0]!, docs[3]!].map((d) => {
    const file = set.files.find((f) => f.file.name === `${d.name}.dwg`)!;
    const session = new EditSession(d.doc, () => {});
    const was = JSON.stringify(readFacts(d.doc).cross);
    const { lines } = fixChecks(d.doc, session, jobOf(set, file), text, { group: 1 });
    file.facts = readFacts(d.doc) as never;
    set.gather();
    const left = set.findings.filter((f) => f.file === file && f.put).length;
    session.undo();
    return [lines.map((l) => `${l.before} → ${l.after}${l.why ?? ''}`), left, JSON.stringify(readFacts(d.doc).cross) === was];
  });
  expect(drawn).toHaveLength(1);
  // 단위는 남기고 수만 바꾼다
  expect(wrote).toEqual([[['1층 바닥 평면도 → 1층 평면도', '2 → R1'], 0, true], [['5EA → 3EA'], 0, true]]);
});

it('선이 없거나 가로줄만 그은 표도 줄과 칸을 맞춰 읽고, 다중 삽입 안의 부호는 칸마다 센다(810차)', () => {
  const rows = [['D1', '900x2100', '4', '강화유리'], ['D2', '800x2100', '2', ''], ['W1', '1500x1200', '3', '복층유리']];
  const note = (d: CrossDoc): CrossDoc => (d.text('주기: D1은 현장 실측 후 제작한다.', 0, 160, { h: 3 }), d);
  const open = (how: 'open' | 'lined', aligns: number[]): CrossDoc => {
    const d = new CrossDoc('표').title('A-601', '창호 일람표');
    d.table('창호 일람표', [['부호', '규격', '수량', '비고'], ...rows], 0, 200, { how, aligns });
    return note(d);
  };
  const want = ['표 | D1: 일람표 4개, 평면 3개(A-101 3)', '표 | W1: 일람표 3개, 평면 1개(A-101 1)'];
  // 머리글만 가운데인 것까지
  for (const [how, aligns] of [['open', [0, 0, 2, 0]], ['open', [10, 1, 12, 10]], ['lined', [1, 1, 1, 1]]] as ['open' | 'lined', number[]][]) expect(crossed([plan('평면', 'A-101', '1층 평면도', TAGS), open(how, aligns)]).said).toEqual(want);
  // 옆으로 나눠 적은 것
  const aside = new CrossDoc('표').title('A-601', '창호 일람표');
  aside.table('창호 일람표', [['부호', '수량', '부호', '수량'], ['D1', '3', 'W1', '1'], ['D2', '5', '', '']], 0, 200, { how: 'open', aligns: [0, 1] });
  expect(crossed([plan('평면', 'A-101', '1층 평면도', TAGS), aside]).said).toEqual(['표 | D2: 일람표 5개, 평면 2개(A-101 2)']);
  // 가로 셋 · 세로 둘로 늘어놓은 부호 하나
  const d = plan('평면', 'A-101', '1층 평면도', ['D2']);
  const put = d.block('묶음', () => d.tag('D1', 0, 0));
  put({ insert: { x: 9000, y: 3000, z: 0 }, scale: { x: 100, y: 100, z: 100 }, rotation: 0.5, columnCount: 3, rowCount: 2, columnSpacing: 1500, rowSpacing: 1800 } as never);
  expect(crossed([d, schedule([['D1', '', '6'], ['D2', '', '1']])]).said).toEqual([]);
});

it('분해한 다각형의 귀를 지시선이 살짝 뚫고 들어와도 부호로 읽고, 일람표에서 빠진 부호를 말할 때 설명 속의 같은 글은 세지 않는다(810차)', () => {
  const d = plan('평면', 'A-101', '1층 평면도', ['D2']);
  d.tag('D1', 90, 40, { shape: 6, how: 'lines' });
  d.line(94.8, 40.05, 130, 60);
  expect(crossed([d, schedule([['D1', '', '1'], ['D2', '', '1']])]).said).toEqual([]);
  const e = plan('평면', 'A-101', '1층 평면도', ['D1', 'D1', 'W1']);
  e.text('D1', 200, 30);
  expect(crossed([e, schedule([['D2', '', '0'], ['W1', '', '1']])]).said).toEqual(['평면 | D1: 평면에 2개, 일람표에는 없음']);
});
