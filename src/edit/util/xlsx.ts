/**
 * 글만 든 표를 엑셀 통합 문서(XLSX)로 쓰고 읽는다(두 말 도면 — 800차). 의존성 없이 ZIP과 XML을 바로 다룬다.
 *  - 쓸 때 모든 칸은 「텍스트」 서식의 글이다: 스프레드시트가 1/2을 날짜로, 0012를 12로, =를 수식으로 바꾸지 않는다. 수로 정한 열(좌표 — 803차)만 자릿수를 붙인 수다
 *  - 읽을 때 첫 시트의 글과 수를 글로 준다. 수식은 셈해 둔 값, 서식 · 병합 · 숨긴 줄은 보지 않는다. 글에 단 읽는 소리(후리가나)는 뺀다
 */
import { ZipError, readZip } from '../transmit/unzip';
import { buildZip } from '../transmit/zip';

const esc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // XML에 적을 수 없는 글자와, 그 표기처럼 생긴 글
    .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, (c) => `_x${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`);
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACK = 'http://schemas.openxmlformats.org/package/2006';

/** 글이거나, 자릿수가 있는 수와 그 식(818차 — 내역서). 식의 셈해 둔 값이 v다 */
export type XCell = string | { v: string; places: number; f?: string };
/** 첫 줄이 머리글인 표. widths = 열의 너비(글자 수), nums = 수로 적을 열과 그 소수 자릿수 */
export const writeXlsx = (rows: readonly (readonly XCell[])[], widths: readonly number[] = [], name = 'Sheet1', nums?: { cols: ReadonlySet<number>; places: number }): Promise<Uint8Array> => writeBook([{ name, rows, widths }], nums);

export interface XSheet {
  name: string;
  rows: readonly (readonly XCell[])[];
  widths: readonly number[];
}
/** 시트의 이름들을 통합 문서가 받는 꼴로: 31자까지, 쓸 수 없는 글자는 빈칸, 대소문자를 가리지 않고 겹치지 않게(832차) */
export function sheetNames(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const base = n.replace(/[\\/?*[\]:\u0000-\u001f]/g, ' ').replace(/^'+|'+$/g, ' ').trim() || 'Sheet';
    let got = base.slice(0, 31);
    for (let i = 2; out.some((o) => o.toUpperCase() === got.toUpperCase()); i++) got = `${base.slice(0, 31 - ` (${i})`.length)} (${i})`;
    out.push(got);
  }
  return out;
}
/** 시트 여럿. 다른 시트의 칸을 가리키는 식은 sheetNames가 준 이름으로 적는다 */
export async function writeBook(sheets: readonly XSheet[], nums?: { cols: ReadonlySet<number>; places: number }): Promise<Uint8Array> {
  const isNum = (t: string, r: number, c: number): boolean => r > 0 && !!nums?.cols.has(c) && /^-?\d+(?:\.\d+)?$/.test(t);
  // 식과 수의 칸: 자릿수마다 서식 하나. 세 자리마다 쉼표
  const kinds = [...new Set(sheets.flatMap(({ rows }) => rows.flatMap((r) => r.flatMap((t) => (typeof t === 'string' ? [] : [t.places])))))].sort((a, b) => a - b);
  const base = nums ? 4 : 3;
  const cell = (t: XCell, r: number, c: number): string => (typeof t !== 'string' ? `<c r="${column(c)}${r + 1}" s="${base + kinds.indexOf(t.places)}">${t.f ? `<f>${esc(t.f)}</f>` : ''}<v>${t.v}</v></c>` : isNum(t, r, c) ? `<c r="${column(c)}${r + 1}" s="3"><v>${t}</v></c>` : t ? `<c r="${column(c)}${r + 1}" t="inlineStr" s="${r ? 1 : 2}"><is><t xml:space="preserve">${esc(t)}</t></is></c>` : `<c r="${column(c)}${r + 1}" s="${r ? 1 : 2}"/>`);
  const sheet = ({ rows, widths }: XSheet): string => `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((t, c) => cell(t, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const names = sheetNames(sheets.map((s) => s.name));
  const last = sheets.length + 1;
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACK}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACK}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${last}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="${MAIN}">${nums || kinds.length ? `<numFmts count="${(nums ? 1 : 0) + kinds.length}">${nums ? `<numFmt numFmtId="164" formatCode="0${nums.places ? `.${'0'.repeat(nums.places)}` : ''}"/>` : ''}${kinds.map((p, i) => `<numFmt numFmtId="${165 + i}" formatCode="#,##0${p ? `.${'0'.repeat(p)}` : ''}"/>`).join('')}</numFmts>` : ''}<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${base + kinds.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>${nums ? '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' : ''}${kinds.map((_, i) => `<xf numFmtId="${165 + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs></styleSheet>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)])),
  };
  return buildZip(Object.entries(files).map(([path, text]) => ({ name: path, data: new TextEncoder().encode(text) })));
}

const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string): string => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (NAMED[name!] ?? all))).replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const attr = (tag: string, name: string): string | undefined => ((m) => (m ? plain(m[2]!) : undefined))(new RegExp(`\\s(?:\\w+:)?${name}=(["'])([^]*?)\\1`).exec(tag));
/** 그 이름의 요소들: 여는 꼬리표와 안의 글 */
const parts = (xml: string, name: string): { tag: string; body: string }[] => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([^]*?)</(?:\\w+:)?${name}>)`, 'g'))].map((m) => ({ tag: m[1] ?? '', body: m[2] ?? '' }));
/** 글자 모양으로 나뉜 글을 하나로 */
const textIn = (xml: string): string => parts(xml.replace(/<(?:\w+:)?rPh[\s>][^]*?<\/(?:\w+:)?rPh>/g, ''), 't').map((t) => plain(t.body)).join('');

/** 첫 시트의 줄들. 통합 문서가 아니면 null */
export async function readXlsx(file: Blob): Promise<string[][] | null> {
  const items = new Map((await readZip(file).catch((e: unknown) => (e instanceof ZipError ? [] : Promise.reject(e)))).map((i) => [i.path.replace(/^\//, ''), i]));
  const read = async (path: string): Promise<string | null> => {
    const bytes = await items.get(path)?.bytes();
    return bytes ? new TextDecoder().decode(bytes) : null;
  };
  const book = await read('xl/workbook.xml');
  if (book === null) return null;
  const first = parts(book, 'sheet')[0];
  const id = first && attr(first.tag, 'id');
  const rel = parts((await read('xl/_rels/workbook.xml.rels')) ?? '', 'Relationship').find((r) => attr(r.tag, 'Id') === id);
  const target = (rel && attr(rel.tag, 'Target')) ?? 'worksheets/sheet1.xml';
  const sheet = await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (sheet === null) return null;
  const shared = parts((await read('xl/sharedStrings.xml')) ?? '', 'si').map((s) => textIn(s.body));
  const rows: string[][] = [];
  for (const r of parts(sheet, 'row')) {
    const row: string[] = [];
    for (const c of parts(r.body, 'c')) {
      const at = /^([A-Z]+)/.exec(attr(c.tag, 'r') ?? '')?.[1];
      const i = at ? [...at].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : row.length;
      const type = attr(c.tag, 't');
      const v = parts(c.body, 'v')[0]?.body ?? '';
      while (row.length < i) row.push('');
      row[i] = (type === 's' ? (shared[Number(v)] ?? '') : type === 'inlineStr' ? textIn(c.body) : plain(v)).replace(/\r\n?/g, '\n');
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x !== ''));
}
