/**
 * 데이터 추출(DATAEXTRACTION): 객체를 행으로 모은다. 블록 참조는 이름과 속성 값, 그 밖의 객체는 종류.
 * 같은 행은 묶어 개수를 센다. 화면과 떨어진 순수 함수.
 */
import type { CadDocument, Entity, InsertEntity } from '../core/model';
import { tableKey } from '../core/model';
import { csvSafe } from './util/csv';

export interface ExtractOptions {
  /** 블록 참조만(아니면 모든 객체를 종류별로) */
  blocksOnly: boolean;
  /** 블록 속성 값 열 */
  attributes: boolean;
  /** 도면층 열 */
  layer: boolean;
  /** 같은 행을 묶어 개수로 */
  combine: boolean;
}

export interface ExtractResult {
  columns: string[];
  rows: string[][];
}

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
  const list = opt.blocksOnly ? entities.filter((e): e is InsertEntity => e.type === 'INSERT') : entities;
  // 속성 태그(처음 나온 순서)
  const tags: string[] = [];
  if (opt.attributes)
    for (const e of list)
      if (e.type === 'INSERT')
        for (const a of e.attribs) {
          const t = a.tag?.toUpperCase();
          if (t && !tags.includes(t)) tags.push(t);
        }
  const heads = [opt.combine ? '개수' : null, opt.blocksOnly ? '이름' : '종류', opt.blocksOnly ? null : '이름', opt.layer ? '도면층' : null].filter((c): c is string => c !== null);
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
      return a ? (a.mtext?.text ?? a.text ?? '') : '';
    });
    const head = opt.blocksOnly ? [name] : [kindOf(e.type), name];
    return [...head, ...(opt.layer ? [e.layer] : []), ...vals];
  };
  const raw = list.map(rowsOf);
  let rows: string[][];
  if (opt.combine) {
    const count = new Map<string, { row: string[]; n: number }>();
    for (const r of raw) {
      const k = JSON.stringify(r);
      const c = count.get(k);
      if (c) c.n++;
      else count.set(k, { row: r, n: 1 });
    }
    rows = [...count.values()].map((c) => [String(c.n), ...c.row]);
  } else rows = raw;
  const off = opt.combine ? 1 : 0;
  rows.sort((a, b) => {
    for (let i = off; i < a.length; i++) {
      const d = (a[i] ?? '').localeCompare(b[i] ?? '', 'ko', { numeric: true });
      if (d) return d;
    }
    return 0;
  });
  return { columns, rows };
}

/** CSV(엑셀이 한글을 알아보도록 BOM과 CRLF). 수식 머리 칸은 작은따옴표로 시작(376차 csvSafe — 도면층·블록 이름·속성 값은 남이 만든 글) */
export function toCsv(r: ExtractResult): string {
  const q = (raw: string) => {
    const s = csvSafe(raw);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [r.columns, ...r.rows].map((row) => row.map(q).join(',')).join('\r\n') + '\r\n';
}
