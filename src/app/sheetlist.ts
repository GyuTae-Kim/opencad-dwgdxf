/**
 * 도면 목록표(SHEETLIST — 794차): 넣은 도면들의 표제란에서 번호 · 이름 · 판 · 날짜 · 축척을 모아 한 표로. 표제란 읽기와 짐작은 여러 도면 표제란 고치기(edit/batch/titles.ts)와
 * 여러 도면 점검(checkset.ts guessed)의 것이다. 줄 하나가 표제란 하나이고(배치마다), 번호의 차례로 놓는다
 */
import { tableKey } from '../core/model';
import type { TitleRow } from '../edit/batch/titles';
import type { ExtractResult } from '../edit/extract';
import type { Word } from './changewords';
import { NUMBERS, SCALES, cellFor, guess, guessed, roleTag } from './checkset';
import { DRAWN } from '../edit/batch/job';
import { nameOrder } from './nameorder';
import { type QtyFile, type QtySet, pathOf } from './qtyset';

/** 표제란을 읽는 창들이 함께 하는 말 */
export const GUESSED = '글로 적은 표제란 {0}개는 칸의 이름과 선으로 짐작해 읽었습니다. 다르면 「여러 도면 표제란 고치기」에서 칸을 찍으십시오.';

export const ROLES = { number: '도면 번호', name: '도면 이름', rev: '개정', date: '날짜', scale: '축척' } as const;
export type Role = keyof typeof ROLES;
export const ROLE_ORDER = Object.keys(ROLES) as Role[];

/** 칸을 짐작하는 태그. 앞의 것이 먼저다. 빈칸 · 밑줄 · 점을 뺀 대문자로 본다 */
const TAGS: Record<Role, readonly RegExp[]> = {
  number: NUMBERS,
  name: [/^(?:도면명|도면이름|도명|시트명|도면제목)$|^(?:DWG|DRAWING|SHEET|DRG)(?:NAME|TITLE)$|^図面名称?$|^図名$|^[图圖]名$|^[图圖][纸紙]名[称稱]$|^(?:ZEICHNUNGS|PLAN|BLATT)(?:NAME|TITEL|INHALT|BEZEICHNUNG)$/, /^(?:TITLE\d?|제목|명칭|NAME|標題|标题|TITEL|INHALT|BENENNUNG)$/],
  rev: [/^(?:개정|개정번호|판|판번호|변경번호)$|^(?:DWG|SHEET)?REV(?:ISION)?(?:NO|NUM|NUMBER)?$|^版(?:本|次)?$|^(?:改訂|修订|修訂)(?:番号|号|號|版本|版次)?$|^INDEX$|^ÄNDERUNG$/],
  date: [/^(?:날짜|일자|작성일|도면일자|작성일자|발행일)$|^(?:DWG|DRAWING|SHEET|ISSUE|PLOT)?DATE$|^(?:日付|作成日|日期|出图日期|出圖日期)$|^(?:DATUM|ZEICHNUNGSDATUM)$/, /^(?:DRAWN|REV|REVISION|CHECKED)DATE$|^개정일자?$/],
  scale: SCALES,
};

export interface SheetRow {
  file: QtyFile;
  title: TitleRow;
  values: Record<Role, string>;
}

export class SheetList {
  /** 고른 표제란 블록(이름의 대문자). 빈 글이면 짐작한다 */
  block = '';
  /** 고른 태그. 없으면 짐작하고, 빈 글이면 그 칸을 두지 않는다 */
  readonly picked = new Map<Role, string>();
  /** 파일 이름의 칸 */
  withFile = false;

  constructor(private readonly set: Pick<QtySet, 'files' | 'twinOf'>) {}

  private files(): QtyFile[] {
    return this.set.files.filter((f) => f.on && f.facts && !this.set.twinOf(f));
  }
  blocks(): string[] {
    return [...new Map(this.files().flatMap((f) => f.facts!.titles.map((t) => [tableKey(t.block), t.block] as const))).values()].sort(nameOrder);
  }
  private titles(): { file: QtyFile; title: TitleRow }[] {
    const files = this.files();
    const keys = this.block ? new Set([this.block]) : guessed(files.map((f) => f.facts!.titles));
    return files.flatMap((file) => file.facts!.titles.filter((t) => keys.has(tableKey(t.block))).map((title) => ({ file, title })));
  }
  tags(): string[] {
    return [...new Set(this.titles().flatMap((l) => l.title.cells.map((c) => c.tag)))];
  }
  /** 칸마다의 태그: 고른 것, 아니면 짐작한 것 */
  roles(): Record<Role, string> {
    const tags = this.tags();
    const of = (r: Role): string => {
      const own = this.picked.get(r);
      return own === '' || (own && tags.includes(own)) ? own : guess(tags, TAGS[r]) || roleTag(this.titles().map((l) => l.title), r);
    };
    return { number: of('number'), name: of('name'), rev: of('rev'), date: of('date'), scale: of('scale') };
  }
  rows(): SheetRow[] {
    const roles = this.roles();
    const value = (t: TitleRow, r: Role): string => (roles[r] ? (cellFor(t, roles[r], r)?.value ?? '') : '').replace(/\s*\n\s*/g, ' ').trim();
    const rows = this.titles().map(({ file, title }): SheetRow => ({ file, title, values: { number: value(title, 'number'), name: value(title, 'name'), rev: value(title, 'rev'), date: value(title, 'date'), scale: value(title, 'scale') } }));
    // 번호가 없는 것은 뒤로. 같으면 넣은 차례다
    return rows.map((r, i) => ({ r, i })).sort((a, b) => +!a.r.values.number - +!b.r.values.number || nameOrder(a.r.values.number, b.r.values.number) || a.i - b.i).map(({ r }) => r);
  }
  /** 글로 적은 표제란에서 짐작한 줄의 수 */
  drawn(): number {
    return this.titles().filter((l) => l.title.block === DRAWN).length;
  }
  /** 표제란을 찾지 못한 도면 */
  bare(): QtyFile[] {
    const has = new Set(this.titles().map((l) => l.file));
    return this.files().filter((f) => !has.has(f));
  }
  columns(): Role[] {
    const roles = this.roles();
    return ROLE_ORDER.filter((r) => roles[r]);
  }

  sheet(word: Word): ExtractResult {
    const cols = this.columns();
    return {
      columns: [...cols.map((r) => word(ROLES[r])), word('파일'), word('배치')],
      rows: [...this.rows().map((r) => [...cols.map((c) => r.values[c]), pathOf(r.file), r.title.place || word('모형')]), ...this.bare().map((f) => [...cols.map(() => ''), pathOf(f), ''])],
    };
  }

  /** 도면에 넣을 표의 글: 제목 · 머리글 · 줄 */
  table(word: Word): string[][] {
    const cols = this.columns();
    const head = [...cols.map((r) => word(ROLES[r])), ...(this.withFile ? [word('파일')] : [])];
    return [head.map((_, i) => (i ? '' : word('도면 목록표'))), head, ...this.rows().map((r) => [...cols.map((c) => r.values[c]), ...(this.withFile ? [r.file.file.name] : [])])];
  }
}
