/** 796차: 선과 글로 그린 표제란 읽기 — 실제 도면의 꼴마다 손으로 적은 답과 같은지. 다른 칸의 값을 넣지 않는 것이 먼저다 */
import { describe, expect, it } from 'vitest';
import { expandCell } from '../src/edit/batch/job';
import { type TitleMap, readDrawn } from '../src/edit/batch/drawntitle';
import { readTitles } from '../src/edit/batch/titles';
import { labelsOf } from '../src/edit/batch/titlewords';
import { newTableBlock, newTableEntity } from '../src/edit/table/build';
import { createTable } from '../src/edit/table/model';
import { defaultTableStyle } from '../src/edit/table/style';
import { SheetDoc, told } from './titlesheet';

const read = (draw: (s: SheetDoc) => void, maps?: TitleMap[]): string[][] => {
  const s = new SheetDoc();
  draw(s);
  return told(readDrawn(s.doc, maps).rows);
};

describe('칸의 이름과 값', () => {
  it('글 하나에서 이름과 값을 가른다. 이름처럼 시작하는 다른 글은 값이다', () => {
    const say = (t: string): string => labelsOf(t).map((l) => `${l.role}:${l.tag}${l.value ? `=${l.value.text}[${l.value.from},${l.value.to}]` : ''}`).join(' ');
    const cases: [string, string][] = [
      ['도  면  명', 'name:도면명'],
      ['도\n면\n명', 'name:도면명'],
      ['DWG. NO. :', 'number:DWG NO'],
      ['DWG #', 'number:DWG #'],
      ['도면명 / DRAWING TITLE', 'name:도면명'],
      ['축척(SCALE)', 'scale:축척'],
      ['공사명 PROJECT NAME', 'project:공사명'],
      ['SCALE : 1:100', 'scale:SCALE=1:100[8,13]'],
      ['SCALE 1/50', 'scale:SCALE=1/50[6,10]'],
      ['DRAWING TITLE\nFIRST FLOOR\nPLAN', 'name:DRAWING TITLE=FIRST FLOOR\nPLAN[14,30]'],
      ['축척: 1/100\n날짜: 2026.1.5', 'scale:축척=1/100[4,9] date:날짜=2026.1.5[14,22]'],
      // 값: 이름의 낱말로 시작하지만 이름이 아니다
      ['DATE PALM DETAIL 3', ''],
      ['SHEET INDEX', ''],
      ['축척 변경 상세', ''],
      ['A1 : 1/100', ''],
      ['설계/검토', ''],
    ];
    expect(cases.map(([t]) => [t, say(t)])).toEqual(cases);
  });

  it('오른쪽 칸 · 아래 칸 · 같은 칸 · 같은 글에서 값을 읽고, 빈 칸은 비었다고 한다', () => {
    const rows = read((s) => {
      // 이름이 왼쪽: 아래에 회사 이름 칸이 붙어 있다
      s.grid(0, 100, [25, 75], [10], [['.도 면 명', '1층 평면도'], ['.축척', '1/100'], ['.날짜', '']]);
      s.grid(0, 70, [100], [10], [['(주)한빛건축']]);
      // 이름이 위: 오른쪽 끝은 옆이 비었다
      s.grid(100, 100, [40, 40], [6, 14], [['.도면번호', '.개정'], ['A-101', 'B']]);
      // 이름과 값이 한 칸에, 한 글에
      s.rect([100, 60, 180, 80]);
      s.text('공사명', 101, 77);
      s.text('한빛동 신축공사', 104, 70, { h: 3.5 });
      s.text('2단계', 104, 64, { h: 3.5 });
    });
    expect(rows).toEqual([['도면번호=A-101', '도면명=1층 평면도', '공사명=한빛동 신축공사\n2단계', '개정=B', '날짜= (blank)', '축척=1/100']]);
  });

  it('선이 하나도 없는 도면은 쌍점으로 이은 것만, 번호와 이름이 다 있을 때 읽는다', () => {
    const lines = (...t: string[]) => (s: SheetDoc): void => t.forEach((x, i) => void s.text(x, 0, -4 * i));
    expect([read(lines('도면번호 : A-101', '도면명 : 1층 평면도', '축척 : 1/100')), read(lines('도면번호', 'A-101', '도면명', '1층 평면도')), read(lines('축척 : 1/50', '날짜 : 2026.1.5'))]).toEqual([[['도면번호=A-101', '도면명=1층 평면도', '축척=1/100']], [], []]);
  });

  it('두 말로 적은 이름은 하나로 보고, 모르는 말의 이름은 값으로 넣지 않는다', () => {
    const rows = read((s) => {
      s.grid(0, 100, [60, 60, 60], [10, 12], [['', '', ''], ['A-101', 'SECTION', '김철수']]);
      s.text('도면번호', 30, 97, { align: 1 });
      s.text('DWG NO', 30, 93, { align: 1 });
      s.text('도면명', 90, 97, { align: 1 });
      s.text('TITLE', 90, 93, { align: 1 });
      // 「심의」는 모르는 이름이다: 값의 칸이 따로 있으니 읽지 않는다
      s.text('승인', 150, 97, { align: 1 });
      s.text('심의위원', 150, 93, { align: 1 });
    });
    expect(rows).toEqual([['도면번호=A-101', '도면명=SECTION']]);
  });

  it('값이 칸의 이름과 같은 말이거나 칸을 넘쳐도 다른 칸의 값을 넣지 않는다', () => {
    const rows = read((s) => {
      s.grid(0, 100, [25, 55, 25, 55], [10], [['.도면번호', 'A-1', '.작성', '김철수'], ['.도면명', '설계', '.검토', '박영희'], ['.공사명', '', '.승인', '홍길동']]);
      // 옆 칸까지 넘친 긴 이름: 시작한 칸의 것이다
      s.text('한빛동 근린생활시설 및 업무시설 신축공사 2단계', 26, 73.5, { h: 3 });
    });
    expect(rows[0]).toEqual(expect.arrayContaining(['도면번호=A-1', '공사명=한빛동 근린생활시설 및 업무시설 신축공사 2단계', '작성=김철수', '검토=박영희', '승인=홍길동']));
    expect(rows[0]!.filter((c) => /^(?:도면명=(?!설계$)|설계=)/.test(c))).toEqual([]);
  });

  it('이름의 칸 아래에 큰 글자로 적은 「설계」 · 「SCALE」은 그 도면의 이름이다: 옆 칸의 개정을 그 값으로 읽지 않는다(834차)', () => {
    const title = (name: string): string[] => read((s) => {
      // 이름의 칸에 다른 말로 적은 이름이 함께 있다
      s.grid(0, 100, [60, 60, 30, 40], [8, 12], [['.공사명', '', '.개정', '.도면번호'], ['한빛동 신축', name, 'R1', 'A-101']]);
      s.text('도면명', 90, 97.5, { h: 2, align: 1 });
      s.text('Blattinhalt X', 90, 94, { h: 2, align: 1 });
    })[0]!;
    for (const name of ['설계', 'SCALE']) expect(title(name).filter((c) => !/^(?:공사명=한빛동 신축|개정=R1|도면번호=A-101|도면명=(?:설계|SCALE)?(?: \(.*\))?)$/.test(c))).toEqual([]);
    // 글자가 같은 크기면 전처럼 칸의 이름이다
    expect(read((s) => s.grid(0, 100, [30, 50, 30, 50], [10], [['.도면명', '1층 평면도', '.도면번호', 'A-101'], ['.설계', '김철수', '.축척', '1/100']]))[0]).toEqual(expect.arrayContaining(['도면명=1층 평면도', '설계=김철수', '축척=1/100']));
  });
});

describe('표제란이 아닌 것', () => {
  it('개정 표 · 서명란 · 도면 목록 · 그림 아래의 축척은 표제란의 칸으로 읽지 않는다', () => {
    const rows = read((s) => {
      s.rect([0, 0, 400, 280]);
      s.grid(220, 20, [25, 65, 25, 65], [10], [['.도면번호', 'A-101', '.도면명', '1층 평면도'], ['.축척', '1/100', '.날짜', '2026.01.05']]);
      s.grid(220, 32, [20, 40, 80, 40], [6], [['.번호', '.날짜', '.내용', '.작성'], ['1', '2025.03.02', '착공 도면', '김철수']]);
      s.grid(220, 50, [45, 45, 45, 45], [6], [['.구분', '.설계', '.검토', '.승인'], ['.성명', '김', '이', '박'], ['.날짜', '1.2', '1.3', '1.5']]);
      s.text('도면 목록', 20, 250);
      s.grid(20, 248, [30, 60, 25], [6], [['.도면번호', '.도면명', '.축척'], ['A-901', '표지', '1/1']]);
      s.text('A-A 단면도', 60, 120);
      s.text('축척 : 1/30', 60, 115);
    });
    expect(rows).toEqual([['도면번호=A-101', '도면명=1층 평면도', '날짜=2026.01.05', '축척=1/100']]);
    // 표제란이 없는 도면: 창호표와 목록뿐이다
    expect(read((s) => {
      s.grid(0, 100, [20, 40, 40, 30], [6], [['.부호', '.도면명', '.규격', '.비고'], ['D1', '현관문', '900', ''], ['D2', '방문', '800', '']]);
      s.text('SCALE : 1/50', 0, 20);
      s.text('DATE : 2026.1.5', 0, 10);
    })).toEqual([]);
  });

  it('이름을 값의 아래에 적은 표제란은 어긋난 값을 넣지 않는다', () => {
    expect(read((s) => s.grid(0, 100, [60, 60], [12, 6, 12, 6], [['A-101', '1/100'], ['.도면번호', '.축척'], ['1층 평면도', '김철수'], ['.도면명', '.작성']]))).toEqual([]);
  });

  it('속성으로 된 표제란은 전과 같이 한 줄이고, 글로 다시 읽지 않는다', () => {
    const s = new SheetDoc();
    s.into = s.layout;
    const put = s.block('표제란', () => void s.grid(0, 20, [25, 55, 25, 55], [10], [['.도면번호', '', '.도면명', ''], ['.축척', '', '.날짜', '']]));
    const attrib = (tag: string, text: string, x: number, y: number) => ({ type: 'ATTRIB', layer: '0', tag, text, insert: { x, y, z: 0 }, height: 3, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0, handle: s.session.newHandle(), color: { aci: 256 }, linetype: 'BYLAYER', lineweight: -1, linetypeScale: 1 });
    put({ attribs: [attrib('NO', 'A-1', 30, 14), attrib('NAME', '', 110, 14), attrib('SCALE', '1/50', 30, 4), attrib('DATE', '', 110, 4)] as never });
    const { rows } = readTitles(s.doc);
    expect([rows.length, rows[0]!.block, rows[0]!.drawn, rows[0]!.cells.map((c) => `${c.tag}=${c.value}`)]).toEqual([1, '표제란', undefined, ['NO=A-1', 'NAME=', 'SCALE=1/50', 'DATE=']]);
  });
});

describe('도면이 놓인 꼴', () => {
  const title = (s: SheetDoc, no: string, name: string): void => void s.grid(240, 30, [25, 65, 25, 65], [10], [['.도면번호', no, '.도면명', name], ['.축척', '1/100', '.개정', '0']]);

  it('한 모형의 테두리마다 한 장이고, 묶음을 두른 네모는 도면이 아니다. 돌리고 키운 도면도 같다', () => {
    const s = new SheetDoc();
    [0, 1, 2].forEach((i) => {
      s.at = { x: i * 45000, y: 0, s: 100, turn: 0 };
      s.rect([0, 0, 430, 300]);
      title(s, `A-10${i + 1}`, `${i + 1}층 평면도`);
    });
    s.at = { x: 0, y: 0, s: 100, turn: 0 };
    s.rect([-20, -20, 1350, 320]);
    expect(told(readDrawn(s.doc).rows).map((r) => r[0])).toEqual(['도면번호=A-101', '도면번호=A-102', '도면번호=A-103']);
    for (const turn of [Math.PI / 2, 0.2, Math.PI]) {
      const one = new SheetDoc();
      one.at = { x: 5000, y: -300, s: 50, turn };
      one.rect([0, 0, 430, 300]);
      title(one, 'A-1', '배치도');
      const { rows } = readDrawn(one.doc);
      expect(told(rows)).toEqual([['도면번호=A-1', '도면명=배치도', '개정=0', '축척=1/100']]);
    }
  });

  it('표제란만 세로로 돌렸거나, 이름만 세로로 적었거나, 겹 블록에 들었거나, 표 객체로 만든 것도 읽는다. 거울에 비친 글은 읽지 않는다', () => {
    const grid = (s: SheetDoc): void => void s.grid(0, 20, [25, 65, 25, 65], [10], [['.도면번호', 'A-101', '.도면명', '평면도'], ['.축척', '1/100', '.개정', '0']]);
    const whole = [['도면번호=A-101', '도면명=평면도', '개정=0', '축척=1/100']];
    const strip = read((s) => {
      s.rect([0, 0, 420, 297]);
      s.at = { x: 415, y: 100, s: 1, turn: Math.PI / 2 };
      grid(s);
    });
    const names = read((s) => {
      [['도\\P면\\P번\\P호', 'A-101'], ['도\\P면\\P명', '평면도']].forEach(([name, v], i) => {
        s.rect([300, i * 20, 308, i * 20 + 20]);
        s.rect([308, i * 20, 410, i * 20 + 20]);
        s.mtext(name!, 304, i * 20 + 10, { attachment: 5 });
        s.text(v!, 312, i * 20 + 8, { h: 3 });
      });
    });
    const nested = read((s) => {
      const inner = s.block('안', () => grid(s));
      s.block('밖', () => void inner({ insert: { x: 50, y: 10, z: 0 }, scale: { x: 2, y: 2, z: 2 }, rotation: Math.PI / 2 }))();
    });
    const mirrored = read((s) => void s.block('거울', () => grid(s))({ scale: { x: -1, y: 1, z: 1 } }));
    const table = read((s) => {
      const style = defaultTableStyle(true);
      const t = createTable({ cols: 4, colWidth: 40, dataRows: 2, rowLines: 1, first: 'data', second: 'data' }, style);
      ['도면번호', 'A-101', '도면명', '평면도', '축척', '1/100', '개정', '0'].forEach((x, i) => (t.cells[i]!.text = x));
      s.doc.blocks.set('*T1', newTableBlock('*T1', t, style));
      s.add({ ...newTableEntity(t, { insert: { x: 0, y: 0, z: 0 }, blockName: '*T1' }), handle: s.session.newHandle() });
    });
    expect([strip, names, nested, mirrored, table]).toEqual([whole, [['도면번호=A-101', '도면명=평면도']], whole, [], whole]);
  });

  it('이름과 선은 블록 안에 있고 값만 밖에 있어도 읽는다. 여러 곳에 놓인 블록 안의 값과 숨긴 도면층의 옛 값은 가린다', () => {
    const s = new SheetDoc();
    s.into = s.layout;
    s.doc.layers.set('옛것', { ...s.doc.layers.get('0')!, name: '옛것', frozen: true, handle: s.session.newHandle() });
    const put = s.block('도곽', () => {
      s.rect([0, 0, 430, 300]);
      s.grid(240, 30, [25, 65, 25, 65], [10], [['.도면번호', '', '.도면명', ''], ['.축척', '', '.공사명', '한빛동 신축']]);
    });
    put();
    put({ insert: { x: 1000, y: 0, z: 0 } } as never);
    s.text('A-101', 290, 25, { h: 3, align: 1 });
    s.text('A-000', 290, 25, { h: 3, align: 1, layer: '옛것' });
    s.text('평면도', 380, 25, { h: 3, align: 1 });
    const [row] = readDrawn(s.doc).rows;
    expect([told([row!])[0], row!.place, row!.drawn!.box.maxX]).toEqual([['도면번호=A-101', '도면명=평면도', '공사명=한빛동 신축 (shared)', '축척= (blank)'], '배치 1', 420]);
  });
});

describe('찍어 둔 자리표', () => {
  const sheet = (k: number, no: string, name: string, move = 0): SheetDoc => {
    const s = new SheetDoc();
    s.at = { x: 100, y: 50, s: k, turn: 0 };
    s.rect([0, 0, 420, 297]);
    // 이름이 없는 칸들
    s.grid(300 + move, 40, [120 - move], [20], [[name], [no]]);
    return s;
  };

  it('이름 없는 칸을 찍으면, 테두리가 같은 도면은 크기가 달라도 그 자리에서 읽는다. 칸이 다른 도면에는 쓰지 않는다', () => {
    const first = sheet(1, 'A-101', '1층 평면도');
    const look = readDrawn(first.doc, [], true);
    expect([look.rows, look.sheets.map((x) => x.read)]).toEqual([[], [false]]);
    const view = look.view(0)!;
    const word = (t: string) => view.words.find((w) => w.text === t)!;
    expect([view.words.length, word('A-101').lined, view.ratio.toFixed(4)]).toEqual([2, true, (297 / 420).toFixed(4)]);
    const map: TitleMap = { ratio: view.ratio, paper: false, cells: [{ tag: '도면번호', role: 'number', box: word('A-101').seat, lined: true }, { tag: '도면명', role: 'name', box: word('1층 평면도').seat, lined: true }] };
    const of = (s: SheetDoc) => told(readDrawn(s.doc, [map]).rows);
    expect([of(sheet(100, 'A-102', '2층 평면도')), of(sheet(2, 'S-1', '지붕 평면도'))]).toEqual([[['도면번호=A-102', '도면명=2층 평면도']], [['도면번호=S-1', '도면명=지붕 평면도']]]);
    // 같은 용지지만 표제란의 칸이 다르다
    expect(of(sheet(1, 'A-103', '3층 평면도', 30))).toEqual([]);
  });

  it('짐작한 칸을 찍은 칸이 갈음하고, 읽지 않기로 한 칸은 빠진다', () => {
    const s = new SheetDoc();
    s.rect([0, 0, 420, 297]);
    s.grid(240, 30, [25, 65, 25, 65], [10], [['.도면번호', 'A-101', '.도면명', '평면도'], ['.개정', '0', '', 'A-101R']]);
    const view = readDrawn(s.doc, [], true).view(0)!;
    const map: TitleMap = { ratio: view.ratio, paper: false, cells: [{ tag: '도면번호', role: 'number', box: view.words.find((w) => w.text === 'A-101R')!.seat, lined: true }, { tag: '개정', role: 'rev', box: view.cells.find((c) => c.role === 'rev')!.box, lined: true, off: true }] };
    const [row] = readDrawn(s.doc, [map]).rows;
    expect([told([row!])[0]!.sort(), row!.drawn!.mapped]).toEqual([['도면명=평면도', '도면번호=A-101R'], true]);
  });
});

it('칸 하나의 값을 글 자리마다로 푼다', () => {
  expect([expandCell({ at: 'A1', value: '한\n줄' }), expandCell({ at: 'A1/B2', value: '가\n나\n다' }), expandCell({ at: 'A1/B2/C3', value: '가' }), expandCell({ at: 'A1&B2=C3', value: '가 나' }), expandCell({ at: 'A1*2/B2', value: '1\n2\n3' }), expandCell({ at: 'A1#3-8', value: 'x' })]).toEqual([
    [{ at: 'A1', value: '한\n줄' }],
    [{ at: 'A1', value: '가' }, { at: 'B2', value: '나\n다' }],
    [{ at: 'A1', value: '가' }, { at: 'B2', value: '' }, { at: 'C3', value: '' }],
    [{ at: 'A1', value: '가 나' }, { at: 'B2', value: '' }, { at: 'C3', value: '' }],
    [{ at: 'A1', value: '1\n2' }, { at: 'B2', value: '3' }],
    [{ at: 'A1', value: 'x', range: [3, 8] }],
  ]);
});
