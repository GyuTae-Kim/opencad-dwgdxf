/**
 * 도면끼리 맞는지 보는 데 쓰는 말과 셈(여러 도면 점검 CHECKSET — 809차): 표의 머리글, 부호와 개수를 견주는 꼴. 도면을 모르고 글만 본다. 모두 정한 것이다
 *  - 부호는 전각 · 대소문자 · 빈칸 · 줄표가 달라도 같다(D-1 · D 1 · Ｄ１). 숫자 앞의 0은 다르다. 꼴 안에 위아래로 나눠 적은 번호와 종류(1 / SD)는 어느 쪽을 먼저 적어도 같다(SD1 · 1SD)
 *  - 개수는 수 하나, 또는 더한 수(2+1)에 단위가 붙은 것이다. 비었거나 줄표면 모르는 것이다: 0으로 보지 않는다
 */

/** 표의 열: 부호 · 뜻이 넓은 번호 · 개수 · 개수의 합계 · 도면 번호 · 도면 이름 · 개정 · 그 밖의 말 */
export type HeadRole = 'mark' | 'no' | 'count' | 'total' | 'number' | 'name' | 'rev' | 'other';

const bare = (s: string): string => s.normalize('NFKC').replace(/[\s_.,:;=\-–—·・'’"*<>[\]【】#№]/g, '').toUpperCase();
const HEADS: readonly [HeadRole, RegExp][] = [
  ['number', /^(?:도면번호|도번|도면NO|시트번호|(?:DWG|DRAWING|SHEET|DRG)(?:NO|NUM|NR|NUMBER)|図面番号|図番|图号|圖號|图纸编号|圖紙編號|(?:ZEICHNUNGS?|PLAN|BLATT)(?:NR|NUMMER))$/],
  ['name', /^(?:도면명|도면명칭|도면이름|도명|도면제목|시트명|(?:DWG|DRAWING|SHEET|DRG)(?:NAME|TITLE)|TITLE|図面名称?|図名|图名|圖名|图纸名称|圖紙名稱|(?:ZEICHNUNGS|PLAN|BLATT)(?:NAME|TITEL|INHALT|BEZEICHNUNG)|TITEL)$/],
  ['rev', /^(?:개정|개정번호|개정차수|REV|REVNO|REVISION|REVISIONNO|改訂|改訂番号|版次|修订号?|INDEX)$/],
  ['mark', /^(?:부호|기호|창호부호|창호기호|창호번호|창부호|문부호|문번호|창번호|도어번호|MARK|MARKNO|TAG|TAGNO|SYMBOL|SYM|TYPE|TYPEMARK|(?:DOOR|WINDOW|WDW|EQUIPMENT|EQUIP|UNIT|COLUMN|BEAM)(?:NO|MARK|TYPE|TAG|NUMBER|ID)|符号|記号|符號|門窗編號|门窗编号|门窗号|建具番号|建具記号|编号|編號|POS|POSITION|POSNR|TÜRNR|FENSTERNR)$/],
  ['no', /^(?:번호|순번|연번|NO|NR|NUMBER|番号|序号|序號|ID)$/],
  ['total', /^(?:합계|계|총계|총수량|합계수량|수량계|수량합계|TOTAL|TOTALQTY|QTYTOTAL|SUM|GRANDTOTAL|合計|合计|总计|總計|SUMME|GESAMT)$/],
  ['count', /^(?:수량|개수|개소|갯수|대수|수량EA|수량개소|QTY|QTYEA|QUANTITY|COUNT|EA|NOS|NOOF|個数|数量|樘数|數量|台数|ANZAHL|STK|STÜCK|MENGE)$/],
  ['other', /^(?:규격|크기|치수|폭|너비|높이|두께|W|H|WXH|SIZE|WIDTH|HEIGHT|THK|THICKNESS|DIMENSION|DIMENSIONS|재질|재료|MATERIAL|FINISH|마감|유리|GLASS|GLAZING|하드웨어|철물|HARDWARE|비고|REMARKS?|NOTES?|위치|설치위치|사용위치|실명|LOCATION|ROOM|형태|개폐방식|형식|FRAME|틀|구분|종류|품명|명칭|NAME|DESCRIPTION|DESC|SPEC|SPECIFICATION|축척|SCALE|날짜|DATE|寸法|規格|规格|材料|材質|備考|备注|備註|位置|名称|名稱|尺寸|洞口尺寸|GRÖSSE|BREITE|HÖHE|BEMERKUNG|ORT|MASSSTAB|DATUM|용량|풍량|전원|단위|UNIT|내용|적요)$/],
];
const one = (s: string): HeadRole | null => ((b) => (!b || b.length > 24 ? null : (HEADS.find(([, re]) => re.test(b))?.[0] ?? null)))(bare(s));
/**
 * 머리글 한 칸의 뜻. 두 층으로 적은 것(「수량」 아래의 「1층 | 2층 | 계」)은 줄을 바꿔 이은 글이고, 아래 것이 합계면 합계, 아니면 위의 것을 따르는 한 몫(null)이다.
 * loose = 낱말의 앞이나 뒤에 다른 말이 붙은 것까지: 볼 만한 칸을 고를 때만 쓴다
 */
export function headRole(text: string, loose = false): HeadRole | null {
  if (text.includes('\n')) {
    const [up, low] = text.split('\n') as [string, string];
    return headRole(up) === 'count' && headRole(low) === 'total' ? 'total' : (one(low.replace(/[()（）]/g, '')) ?? null);
  }
  const whole = one(text.replace(/[()（）/]/g, ''));
  if (whole) return whole;
  const parts = text.split(/[/()（）]|\s\|\s/).filter((p) => bare(p));
  if (parts.length > 1) {
    const l = parts.map(one).filter((r) => r);
    if (l.length && l.every((r) => r === l[0]) && (l.length === parts.length || /^\s*(?:EA|MM|M|개|개소)\s*$/i.test(parts.at(-1)!))) return l[0]!;
  }
  // 「부호 MARK」: 두 말을 한 줄에 적은 것
  const i = text.trim().search(/[A-Za-z]/);
  if (i > 1) {
    const [a, b] = [one(text.trim().slice(0, i)), one(text.trim().slice(i))];
    if (a && a === b) return a;
  }
  return loose && /^(?:도면|창호|창|문|부|기|번|NO|DOOR|WINDOW|DWG|SHEET|DRAWING|MARK|DRG|SHT)/.test(bare(text)) ? 'other' : null;
}

// --- 부호 ----------------------------------------------------------------------------

/** 견주는 꼴: 전각을 반각으로, 대문자로, 빈칸 · 줄표 · 점 · 밑줄을 뺀 것. 수 사이의 것은 남긴다(D1-1과 D11은 다르다) */
export const markKey = (s: string): string =>
  s
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s_.\-–—‐−]+/g, (m, i: number, all: string) => (/\d/.test(all[i - 1] ?? '') && /\d/.test(all[i + m.length] ?? '') ? '-' : ''));
/** 글자는 그대로, 수는 #으로: 같은 갈래의 부호인지 */
export const markSign = (key: string): string => key.replace(/\d+/g, '#');
/** 부호로 볼 수 있는 글인지: 글자와 수가 다 있거나 수뿐이다 */
export const isMark = (key: string): boolean => /\d/.test(key) && key.length <= 12 && /^[\p{L}\d-]+$/u.test(key);

/** 꼴 안의 글들에서 부호의 이름들. 앞의 것이 보이는 이름이다 */
export function tagNames(parts: readonly string[]): string[] {
  if (parts.length === 1) return [markKey(parts[0]!)];
  if (parts.length !== 2) return [];
  const [a, b] = [markKey(parts[0]!), markKey(parts[1]!)];
  // 번호와 종류를 위아래로 나눠 적은 것. 크기(900)를 함께 적은 것이면 한쪽만 부호다
  const both = /^\d+$/.test(a) !== /^\d+$/.test(b) && (/^\p{L}+$/u.test(a) || /^\p{L}+$/u.test(b)) ? (/^\d+$/.test(a) ? [b + a, a + b] : [a + b, b + a]) : [];
  return [...both, ...[a, b].filter((x) => isMark(x) && /\p{L}/u.test(x))];
}

/** 표의 부호 칸에서 부호들. 「D1, D2」와 「D1~D3」을 편다. 부호가 아니면 빈 목록 */
export function marksIn(text: string): string[] {
  const t = text.normalize('NFKC').replace(/\n/g, ' ').trim();
  if (!t) return [];
  const range = /^([^\d~∼〜]*)(\d+)([^\d~∼〜]*)\s*[~∼〜]\s*([^\d]*)(\d+)([^\d]*)$/.exec(t);
  if (range) {
    const [a, b] = [Number(range[2]), Number(range[5])];
    const [head, tail] = [range[1]!, range[3]!];
    if ((!range[4]!.trim() || markKey(range[4]!) === markKey(head)) && b > a && b - a < 100) return Array.from({ length: b - a + 1 }, (_, i) => markKey(head + String(a + i).padStart(range[2]!.length, '0') + tail));
  }
  const parts = t.split(/[,;&]|\s\/\s/).map((p) => p.trim()).filter(Boolean);
  const own = parts.length > 1 ? parts.map(markKey) : null;
  if (own?.every(isMark)) return own;
  const whole = markKey(t);
  if (isMark(whole)) {
    // 칸에 기호를 그려 두 글로 적은 것(1 SD)
    const two = t.split(/\s+/);
    return two.length === 2 ? tagNames(two).slice(0, 1) : [whole];
  }
  return [];
}

const UNIT = /(?:EA|개소|개|대|조|SETS?|짝|본|매|NOS?|PCS?|樘|個|台|ヶ所|か所|箇所|STK|STÜCK)?\.?$/i;
/** 개수의 칸. 읽지 못하면 null. span = 글에서 수의 자리 */
export function countIn(text: string): { n: number; span: [number, number] } | null {
  const t = text.normalize('NFKC').trim();
  const num = t.replace(UNIT, '').trimEnd();
  const n = /^(?:\d{1,3}(?:,\d{3})+|\d{1,6})$/.test(num) ? Number(num.replace(/,/g, '')) : /^\d{1,5}(?:\s*\+\s*\d{1,5})+$/.test(num) ? num.split('+').reduce((s, x) => s + Number(x), 0) : null;
  // 줄이거나 넓힌 글자가 없을 때만 자리를 안다
  const from = text.length - text.trimStart().length;
  return n === null ? null : { n, span: t === text.trim() ? [from, from + num.length] : [0, text.length] };
}

// --- 도면 번호 --------------------------------------------------------------------------

/** 도면 번호를 견주는 꼴 */
export const sheetKey = (s: string): string => s.normalize('NFKC').toUpperCase().replace(/[\s_–—‐−-]+/g, (m, i: number, all: string) => (/\d/.test(all[i - 1] ?? '') && /\d/.test(all[i + m.length] ?? '') ? '-' : ''));
/** 이름을 견주는 꼴: 빈칸과 전각 · 대소문자만 다른 것은 같다 */
export const nameKey = (s: string): string => s.normalize('NFKC').toUpperCase().replace(/\s+/g, '');
/** 도면 번호의 앞 글자들: 갈래 */
export const sheetStem = (key: string): string => /^[^\d]*/.exec(key)![0];

/** 글에 적은 참조들: 「3/A-501」은 번호와 도면, 「A-501 참조」는 도면만 */
export function callsIn(text: string): { no: string; sheet: string }[] {
  const t = text.normalize('NFKC');
  const out: { no: string; sheet: string }[] = [];
  const rest = t.replace(/(^|[^\w/])(\d{1,3}|[A-Za-z]{1,2}\d?)\s*\/\s*([A-Za-z]{1,4}[-. ]?\d{1,4}[A-Za-z]?(?:[-.]\d{1,3})?)(?![\w/])/g, (_, pre: string, no: string, sheet: string) => (out.push({ no, sheet }), `${pre} `));
  for (const m of rest.matchAll(/(^|[^\w/.-])([A-Za-z]{1,4}[-.]?\d{2,4}[A-Za-z]?(?:[-.]\d{1,3})?)(?![\w/])/g)) out.push({ no: '', sheet: m[2]! });
  return out;
}

/** 도면 이름에 적은 층의 수: 「2~5층 평면도」는 4 */
export function floorsIn(name: string): number {
  const m = /(?:지상\s*|지하\s*|B|L)?(\d{1,3})\s*(?:층|F|FL|階|层|樓)?\s*[~∼〜–-]\s*(?:지상\s*|지하\s*|B|L)?(\d{1,3})\s*(?:층|F(?:L|LOOR)?S?\b|階|层|樓|\.?\s*OG)/i.exec(name.normalize('NFKC'));
  const n = m ? Math.abs(Number(m[2]) - Number(m[1])) + 1 : 1;
  return n > 1 && n < 100 ? n : 1;
}
const ELSE = /입면|단면|전개|상세|일람|창호도|창호표|목록|범례|표지|마감표|천장|천정|ELEV|SECTION|DETAIL|SCHEDULE|LEGEND|COVER|INDEX|CEILING|\bRCP\b|立面|断面|剖面|詳細|详图|天井|天花|建具表|门窗表|門窗表|凡例|图例|目录|ANSICHT|SCHNITT|DECKEN|LEGENDE|LISTE/i;
const PLAN = /평면|PLAN\b|FLOOR|平面|GRUNDRISS|층/i;
/** 부호를 셀 평면인지를 도면 이름으로: true · false, 말하지 않으면 null */
export const isPlanName = (name: string): boolean | null => ((t) => (!t ? null : ELSE.test(t) ? false : PLAN.test(t) ? true : null))(name.normalize('NFKC').trim());
/** 상세나 단면이 놓이는 도면인지 */
export const hasDetails = (name: string): boolean => /상세|단면|DETAIL|SECTION|断面|剖面|詳細|详图|SCHNITT/i.test(name.normalize('NFKC'));
