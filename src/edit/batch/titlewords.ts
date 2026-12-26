/**
 * 글로 적은 표제란(796차)에서 칸의 이름을 알아보는 말들과, 글 하나에서 이름과 값을 가르는 셈. 도면을 모르고 글만 본다.
 *
 * AutoCAD에는 글로 적은 표제란을 읽는 기능이 없다. 모두 정한 것이다. 이름은 다섯 언어의 도면에서 흔히 쓰는 말만 알아보고, 뜻이 넓은 말(번호 · 명칭)은 표의 머리글로만 본다
 */

/** 값을 쓰는 데가 있는 칸 */
export type TitleRole = 'number' | 'name' | 'rev' | 'date' | 'scale';
/** list = 표의 머리글에 쓰는 말: 표제란의 칸으로 읽지 않지만, 값도 아니다 */
export type LabelRole = TitleRole | 'project' | 'job' | 'client' | 'drawn' | 'design' | 'check' | 'approve' | 'sheet' | 'kind' | 'phase' | 'size' | 'unit' | 'list';

/** 빈칸과 부호를 뺀 대문자로 견준다. 앞의 것이 더 뚜렷한 말이다 */
const LABELS: readonly [LabelRole, RegExp][] = [
  ['number', /^(?:도면번호|도번|도면NO|도면NUMBER|시트번호|시트NO|(?:DWG|DRAWING|SHEET|DRG)(?:NO|NUM|NR|NUMBER)|図面番号|図番|図面NO|图号|圖號|图纸编号|圖紙編號|图纸号|圖紙號|(?:ZEICHNUNGS?|PLAN|BLATT)(?:NR|NUMMER))$/],
  ['name', /^(?:도면명|도면명칭|도면이름|도명|도면제목|시트명|(?:DWG|DRAWING|SHEET|DRG)(?:NAME|TITLE)|TITLEOFDRAWING|図面名称?|図名|图名|圖名|图纸名称|圖紙名稱|(?:ZEICHNUNGS|PLAN|BLATT)(?:NAME|TITEL|INHALT|BEZEICHNUNG))$/],
  ['name', /^(?:TITLE|제목|標題|标题|TITEL|BENENNUNG)$/],
  ['scale', /^(?:(?:DWG|DRAWING|도면)?SCALES?|축척|척도|縮尺|尺度|比例|MA(?:SS|ẞ|ß)STAB)$/],
  ['date', /^(?:날짜|일자|작성일자?|도면일자|발행일자?|(?:DWG|DRAWING|SHEET|ISSUE|PLOT)?DATE|DATEOFISSUE|日付|作成日|日期|出图日期|出圖日期|DATUM|ZEICHNUNGSDATUM)$/],
  ['rev', /^(?:개정|개정번호|변경번호|REV|REVNO|REVISION|REVISIONNO|REVISIONNUMBER|改訂|改訂番号|版次|修订号?|修订版次)$/],
  ['project', /^(?:공사명|사업명|공사명칭|프로젝트명?|현장명|건명|PROJECT|PROJECTNAME|PROJECTTITLE|JOBTITLE|JOBNAME|工事名称?|件名|工程名称|工程名稱|项目名称|項目名稱|PROJEKT|PROJEKTNAME|BAUVORHABEN)$/],
  ['job', /^(?:공사번호|사업번호|프로젝트번호|(?:PROJECT|JOB)(?:NO|NUMBER)|工事番号|工程编号|工程編號|项目编号|項目編號|PROJEKT(?:NR|NUMMER))$/],
  ['client', /^(?:발주처|발주자|건축주|시행사|사업주|CLIENT|OWNER|CUSTOMER|発注者|施主|建设单位|建設單位|业主|業主|BAUHERR|AUFTRAGGEBER)$/],
  ['design', /^(?:설계|설계자|설계사|DESIGNED|DESIGNEDBY|DESIGN|設計|設計者|设计|设计人|ENTWURF|BEARBEITET|BEARBEITER)$/],
  ['drawn', /^(?:작성|작성자|제도|제도자|DRAWN|DRAWNBY|DRAFTER|製図|作図|制图|制圖|GEZEICHNET|GEZ)$/],
  ['check', /^(?:검토|검토자|확인|확인자|심사|CHECKED|CHECKEDBY|CHECK|CHKD|CHKDBY|REVIEWED|REVIEWEDBY|検図|照査|校对|校對|审核|審核|GEPRÜFT|GEPR)$/],
  ['approve', /^(?:승인|승인자|결재|APPROVED|APPROVEDBY|APPD|APPDBY|承認|批准|审定|審定|FREIGEGEBEN|GENEHMIGT)$/],
  ['sheet', /^(?:매수|장수|SHEET|SHEETS|BLATT|PAGE|枚数|页次|頁次|页码)$/],
  ['kind', /^(?:공종|분야|도면종류|도면구분|DISCIPLINE|工種|专业|專業|图别|圖別|GEWERK)$/],
  ['phase', /^(?:단계|설계단계|PHASE|STAGE|STATUS|阶段|階段|LEISTUNGSPHASE)$/],
  ['size', /^(?:용지|용지크기|도면크기|SIZE|SHEETSIZE|PAPERSIZE|FORMAT|用紙|图幅|圖幅|BLATTGRÖSSE)$/],
  ['unit', /^(?:단위|UNITS?|単位|单位|單位|EINHEIT)$/],
  ['list', /^(?:번호|순번|연번|NO|NR|NUMBER|명칭|품명|품번|이름|성명|NAME|기호|부호|MARK|SYMBOL|규격|SPEC|재질|재료|MATERIAL|수량|QTY|QUANTITY|비고|REMARKS?|NOTES?|특기사항|내용|개정내용|변경내용|적요|사유|DESCRIPTION|DESC|ISSUEDFOR|BY|위치|LOCATION|구분|항목|ITEM|番号|記号|名称|数量|備考|内容|摘要|编号|編號|序号|序號|备注|備註|说明|說明|修改内容|変更内容|POS|MENGE|BEMERKUNG|BESCHREIBUNG|ÄNDERUNG|AND)$/],
];
const TITLE_ROLES: ReadonlySet<LabelRole> = new Set<LabelRole>(['number', 'name', 'rev', 'date', 'scale']);
export const isTitleRole = (r: LabelRole): r is TitleRole => TITLE_ROLES.has(r);

const bareOf = (s: string): string => s.normalize('NFKC').replace(/[#№]/g, 'NO').replace(/[\s_.,:;=\-–—·・'’"*<>〈〉[\]【】]/g, '').toUpperCase();
/** 낱말 하나가 칸의 이름인지. 순위가 낮을수록 뚜렷한 말이다 */
function roleOf(s: string): { role: LabelRole; rank: number } | null {
  const b = bareOf(s);
  if (!b || b.length > 24) return null;
  const rank = LABELS.findIndex(([, re]) => re.test(b));
  return rank < 0 ? null : { role: LABELS[rank]![0], rank };
}

/** 이름만 적은 글인지. 「도면명 / DRAWING TITLE」 「축척(SCALE)」처럼 두 말로 적은 것도. 뜻이 다른 이름이 섞이면 아니다 */
export function pureLabel(s: string): { role: LabelRole; rank: number; tag: string } | null {
  const whole = roleOf(s.replace(/[()（）/]/g, ' '));
  const parts = s.split(/[/()（）\n]|\s\|\s/).filter((p) => bareOf(p));
  const each = whole ? [whole] : parts.map(roleOf);
  if (!each.length || each.some((r) => !r)) {
    // 「도면명 DRAWING TITLE」: 한 줄에 빈칸만 두고 두 말을 적은 것. 두 글자 체계의 사이에서 가른다
    const t = s.trim();
    const i = t.search(/[A-Za-z]/);
    const [m, n] = i > 1 && /\s/.test(t[i - 1]!) && /^[A-Za-z\s.]*$/.test(t.slice(i)) ? [t.slice(0, i).trimEnd(), t.slice(i)] : ['', ''];
    const [a, b] = m ? [roleOf(m), roleOf(n)] : [null, null];
    return a && b && a.role === b.role ? { ...a, tag: tagOf(m) } : null;
  }
  if (new Set(each.map((r) => r!.role)).size > 1) return null;
  return { ...each[0]!, tag: tagOf(whole ? s : parts[0]!) };
}

/** 열의 이름: 부호를 떼고, 띄어 적은 한글과 한자는 붙인다(도 면 명 → 도면명) */
export function tagOf(s: string): string {
  const t = s
    .normalize('NFKC')
    .replace(/[:;=*<>〈〉[\]【】()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+/g, (dots, at: number, all: string) => (/^(?:\s|$)/.test(all.slice(at + dots.length, at + dots.length + 1)) ? '' : dots))
    .replace(/([^\u0000-\u024f]) (?=[^\u0000-\u024f])/g, '$1');
  return t.toUpperCase();
}

// --- 값의 꼴 ------------------------------------------------------------------------

/** 옆에 붙은 회사 칸의 전화번호: 어느 칸의 값도 아니다(797차). 「전화 배선도」는 번호가 아니다 */
const PHONE = /^\s*(?:TEL|FAX|전화|팩스|電話|电话|传真)\s*[.:\uff1a]?\s*[+(]?\d{2,4}[)\s.-]+\d{3,4}[\s.-]+\d{4}/i;
const NO_SCALE = /^(?:none|n\.?\/?a\.?|n\.?t\.?s\.?|not to scale|as (?:shown|noted|indicated)|varies|-+|없음|표기|도면\s*참조|도시|각도면\s*참조|なし|図示|如图|見圖|见图|ohne|o\.?\s?m\.?)$/i;
const SCALE = /\d\s*[:/\uff1a\uff0f=]\s*\d|^\d+(?:\.\d+)?%?$|"\s*=\s*\d/;
const DATE = /^\D{0,12}\d[\d\s./\-,'’年月日년월일]*\D{0,9}\d{0,4}\D{0,3}$/;
/** 그 칸의 값으로 볼 만한지: 아니면 칸을 잘못 짚은 것이라 읽지 않는다 */
export function fits(role: LabelRole, v: string): boolean {
  const lines = v.split('\n').length;
  if (/^[-–—.\s]*$/.test(v)) return true;
  if (PHONE.test(v)) return false;
  if (role === 'scale') return v.length <= 80 && v.split('\n').some((l) => SCALE.test(l) || NO_SCALE.test(l.trim()));
  if (role === 'date') return lines === 1 && v.length <= 30 && DATE.test(v.trim());
  if (role === 'number') return lines <= 2 && v.length <= 40 && /\d/.test(v) && !/[.。]\s/.test(v);
  if (role === 'rev') return lines === 1 && v.length <= 20;
  if (role === 'name' || role === 'project' || role === 'client') return v.length <= 200 && lines <= 6;
  return v.length <= 60 && lines <= 3;
}
/** 쌍점 없이 이름 뒤에 바로 적은 값: 이 꼴일 때만 이름과 값으로 가른다 */
const TIGHT: Partial<Record<LabelRole, RegExp>> = {
  scale: /^(?:A\d\s*[:=]?\s*)?\d+(?:\.\d+)?\s*[:/\uff1a\uff0f]\s*\d[\d,.]*$/i,
  date: /^\d{2,4}\s?[./\-年년]\s?\d{1,2}(?:\s?[./\-月월]\s?\d{1,2}\s?[.日일]?)?$/,
  number: /^[A-Z]{0,5}[-. ]?\d[\w\-./]*$/i,
};

/** 글 하나에서 찾은 칸. from · to는 값이 놓인 글자의 자리(보이는 글에서). 값이 없으면 이름만 적은 것이다 */
export interface Label {
  role: LabelRole;
  rank: number;
  tag: string;
  value?: { text: string; from: number; to: number };
}

/** 줄 하나가 「이름 : 값」인지 */
function pairOf(line: string): { role: LabelRole; rank: number; tag: string; from: number } | null {
  const m = /[:\uff1a=]/.exec(line);
  if (m && m.index <= 40) {
    const head = pureLabel(line.slice(0, m.index));
    if (head) return { ...head, from: m.index + 1 + /^\s*/.exec(line.slice(m.index + 1))![0].length };
  }
  // 이름은 짧다: 긴 글의 앞머리만 본다
  for (const s of [...line.slice(0, 40).matchAll(/\s+/g)].reverse()) {
    const head = pureLabel(line.slice(0, s.index));
    const rest = line.slice(s.index + s[0].length);
    if (head && TIGHT[head.role]?.test(rest.trim())) return { ...head, from: s.index + s[0].length };
  }
  return null;
}

/** 글 하나에 적힌 칸들. 이름으로 시작하지 않으면 빈 목록이다(값이나 다른 글) */
export function labelsOf(text: string): Label[] {
  const whole = pureLabel(text);
  if (whole) return [whole];
  // 이름을 세로로 적은 것(도↵면↵명)
  const lines = text.split('\n');
  if (lines.length > 1 && lines.every((l) => l.trim().length <= 1)) {
    const up = pureLabel(lines.map((l) => l.trim()).join(''));
    return up ? [up] : [];
  }
  const out: Label[] = [];
  let at = 0;
  for (const line of lines) {
    const [from, to] = [at, at + line.length];
    at = to + 1;
    const last = out.at(-1);
    const head = pureLabel(line);
    const pair = head ? null : pairOf(line);
    if (head) {
      if (last && !last.value && last.role === head.role) continue;
      out.push(head);
    } else if (pair && line.slice(pair.from).trim()) {
      const { from: k, ...own } = pair;
      out.push({ ...own, value: { text: line.slice(k).trimEnd(), from: from + k, to: from + line.trimEnd().length } });
    } else if (last && line.trim()) {
      last.value = last.value ? { ...last.value, text: `${last.value.text}\n${line.trimEnd()}`, to: from + line.trimEnd().length } : { text: line.trim(), from: from + (line.length - line.trimStart().length), to: from + line.trimEnd().length };
    } else if (!last && line.trim()) return [];
  }
  return out;
}

/** 표의 제목이나 머리글로 보이는 글: 도면 목록표 · 개정 이력 · 범례 */
export const LIST_HEAD = /목록|일람|리스트|범례|개정\s*(?:이력|사항|내역|표)|변경\s*(?:이력|사항|내역)|\bLISTS?\b|SCHEDULE|LEGEND|\bREVISIONS\b|一覧|一览|目录|目錄|凡例|图例|圖例|VERZEICHNIS|LEGENDE|ÄNDERUNGEN/i;
