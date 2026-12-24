/**
 * 데이터 추출(DATAEXTRACTION): 객체를 행으로 모은다. 블록 참조는 이름과 속성 값, 그 밖의 객체는 종류.
 * 같은 행은 묶어 개수를 센다. 화면과 떨어진 순수 함수.
 */
import type { CadDocument, Entity, InsertEntity } from '../core/model';
import { tableKey } from '../core/model';
import { withNested } from './nested';
import { csvSafe } from './util/csv';
import { mtextPlainLines } from '../io/mtextplain';

export interface ExtractOptions {
  /** 블록 참조만(아니면 모든 객체를 종류별로) */
  blocksOnly: boolean;
  /** 블록 속성 값 열 */
  attributes: boolean;
  /** 도면층 열 */
  layer: boolean;
  /** 같은 행을 묶어 개수로 */
  combine: boolean;
  /** 블록 안의 객체도(749차 — 배열의 항목 포함. 객체마다 그 블록이 놓인 수만큼) */
  nested?: boolean;
}

export interface ExtractResult {
  columns: string[];
  rows: string[][];
  /** 묶지 않기로 했으나 블록 안의 객체까지 펼치면 이만큼이라 같은 행을 묶었다(749차 — 겹겹이 든 블록은 수십 KB 도면에서도 수억 행이 된다) */
  grouped?: number;
}

/** 블록 안의 객체를 펼쳐 따로따로 행으로 두는 한도 */
const EXPAND_ROWS = 1_000_000;

/** 블록 참조의 보이는 이름(익명 동적 블록이면 본래 이름) */
export function blockDisplayName(doc: CadDocument, e: InsertEntity): string {
  if (!/^\*U/i.test(e.block)) return e.block;
  const rec = doc.blockRecords.get(tableKey(e.block));
  const tn = rec?.xdata?.find((x) => x.app.toUpperCase() === 'ACDBDYNAMICBLOCKTRUENAME')?.items.find((i) => i.code === 1000)?.value;
  return typeof tn === 'string' && tn ? tn : e.block;
}

/** 객체 종류의 한국어 이름 */
const KIND: Record<string, string> = {
  LINE: '선',
  LWPOLYLINE: '폴리선',
  POLYLINE: '폴리선',
  CIRCLE: '원',
  ARC: '호',
  ELLIPSE: '타원',
  SPLINE: '스플라인',
  POINT: '점',
  TEXT: '문자',
  MTEXT: '여러 줄 문자',
  INSERT: '블록 참조',
  DIMENSION: '치수',
  LEADER: '지시선',
  MULTILEADER: '다중 지시선',
  HATCH: '해치',
  SOLID: '2D 솔리드',
  XLINE: '구성선',
  RAY: '광선',
  ACAD_TABLE: '표',
  MLINE: '여러 줄',
  IMAGE: '래스터 이미지',
  WIPEOUT: '가리기',
  VIEWPORT: '뷰포트',
  TOLERANCE: '공차',
};

export function kindName(type: string): string {
  return KIND[type] ?? type;
}

/** word: 열 머리글·종류 이름을 화면 언어로 옮기는 함수(741차 — 앱은 uiText, 도면에 그리는 표는 drawnText). 없으면 한국어 */
export function extractData(doc: CadDocument, entities: readonly Entity[], opt: ExtractOptions, word: (ko: string) => string = (ko) => ko): ExtractResult {
  const found = opt.nested ? withNested(doc, entities) : entities.map((e) => ({ e, n: 1 }));
  // 이름 없는 블록(배열의 *U12)은 행으로 두지 않는다 — 블록 안의 객체를 넣으면 그 항목이 센다(749차)
  const list = opt.blocksOnly ? found.filter(({ e }) => e.type === 'INSERT' && !blockDisplayName(doc, e).startsWith('*')) : found;
  // 속성 태그(처음 나온 순서)
  const tags: string[] = [];
  if (opt.attributes)
    for (const { e } of list)
      if (e.type === 'INSERT')
        for (const a of e.attribs) {
          const t = a.tag?.toUpperCase();
          if (t && !tags.includes(t)) tags.push(t);
        }
  const total = list.reduce((t, x) => t + x.n, 0);
  const grouped = !opt.combine && !!opt.nested && total > Math.max(EXPAND_ROWS, entities.length);
  const combine = opt.combine || grouped;
  const heads = [combine ? '개수' : null, opt.blocksOnly ? '이름' : '종류', opt.blocksOnly ? null : '이름', opt.layer ? '도면층' : null].filter((c): c is string => c !== null);
  const columns = [...heads.map(word), ...tags];
  // 종류 이름은 종류마다 한 번만 옮긴다(객체 수십만 개)
  const kinds = new Map<string, string>();
  const kindOf = (type: string): string => {
    let k = kinds.get(type);
    if (k === undefined) kinds.set(type, (k = KIND[type] ? word(KIND[type]) : type));
    return k;
  };
  const rowsOf = (e: Entity): string[] => {
    const ins = e.type === 'INSERT' ? (e as InsertEntity) : null;
    const name = ins ? blockDisplayName(doc, ins) : '';
    const vals = tags.map((t) => {
      const a = ins?.attribs.find((x) => x.tag?.toUpperCase() === t);
      // 여러 줄 속성은 서식 코드를 뺀 글(778차 — 전에는 CSV에 「\P」와 「{\C1;…}」가 그대로 나왔다)
      return a ? (a.mtext ? mtextPlainLines(a.mtext.text).join('\n') : (a.text ?? '')) : '';
    });
    const head = opt.blocksOnly ? [name] : [kindOf(e.type), name];
    return [...head, ...(opt.layer ? [e.layer] : []), ...vals];
  };
  const count = new Map<string, { row: string[]; n: number }>();
  for (const { e, n } of list) {
    const row = rowsOf(e);
    const k = JSON.stringify(row);
    const c = count.get(k);
    if (c) c.n += n;
    else if (n) count.set(k, { row, n });
  }
  const groups = [...count.values()].sort((a, b) => {
    for (let i = 0; i < a.row.length; i++) {
      const d = (a.row[i] ?? '').localeCompare(b.row[i] ?? '', 'ko', { numeric: true });
      if (d) return d;
    }
    return 0;
  });
  const rows: string[][] = [];
  for (const c of groups)
    if (combine) rows.push([String(c.n), ...c.row]);
    else for (let i = 0; i < c.n; i++) rows.push(c.row);
  return grouped ? { columns, rows, grouped: total } : { columns, rows };
}

/** CSV(엑셀이 한글을 알아보도록 BOM과 CRLF). 수식 머리 칸은 작은따옴표로 시작(376차 csvSafe — 도면층·블록 이름·속성 값은 남이 만든 글) */
export function toCsv(r: ExtractResult): string {
  const q = (raw: string) => {
    const s = csvSafe(raw);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [r.columns, ...r.rows].map((row) => row.map(q).join(',')).join('\r\n') + '\r\n';
}
