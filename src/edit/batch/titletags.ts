/**
 * 표제란의 칸 가운데 번호 · 이름 · 축척을 태그의 말로 짐작하는 규칙과, 축척을 적은 글을 읽는 셈(797차에 app/checkset.ts와 sheetlist.ts에서 나눔). 여러 도면을 다루는 창들과
 * 워커(모형의 테두리 찾기 — modelsheets.ts)가 함께 쓴다
 */

/** 태그를 견주는 꼴: 빈칸 · 밑줄 · 점 · 줄표를 뺀 대문자 */
export const bareTag = (tag: string): string => tag.replace(/[\s_.\-]/g, '').toUpperCase();
/** 도면 번호로 볼 태그: 앞의 것이 먼저다. 개정 번호 · 공사 번호는 아니다 */
export const NUMBERS = [/^(?:도면|시트)번호$|^도번$|^(?:DWG|DRAWING|SHEET|DRG)(?:NO|NUM|NUMBER)$|^(?:図面|図)番号?$|^[图圖]号?$|^[图圖][号號]$|^(?:ZEICHNUNGS?|PLAN|BLATT)(?:NR|NUMMER)$/, /^(?:NO|NR|NUMBER|번호|番号|编号|編號|SHEET|BLATT)$/];
/** 도면 이름으로 볼 태그 */
export const NAMES = [/^(?:도면명|도면이름|도명|시트명|도면제목)$|^(?:DWG|DRAWING|SHEET|DRG)(?:NAME|TITLE)$|^図面名称?$|^図名$|^[图圖]名$|^[图圖][纸紙]名[称稱]$|^(?:ZEICHNUNGS|PLAN|BLATT)(?:NAME|TITEL|INHALT|BEZEICHNUNG)$/, /^(?:TITLE\d?|제목|명칭|NAME|標題|标题|TITEL|INHALT|BENENNUNG)$/];
export const SCALES = [/^(?:DWG|DRAWING|SHEET|도면)?(?:SCALES?|축척|척도)$|^縮尺$|^尺度$|^比例$|^MA(?:SS|\u1e9e|\u00df)STAB$/];
/** 개정의 부호로 볼 태그 */
export const REVS = [/^(?:개정|개정번호|판|판번호|변경번호)$|^(?:DWG|SHEET)?REV(?:ISION)?(?:NO|NUM|NUMBER)?$|^版(?:本|次)?$|^(?:改訂|修订|修訂)(?:番号|号|號|版本|版次)?$|^INDEX$|^ÄNDERUNG$/];
export const guess = (tags: readonly string[], rules: readonly RegExp[]): string => rules.flatMap((r) => tags.filter((t) => r.test(bareTag(t))))[0] ?? '';

/** 표제란의 줄에 번호가 적혔는지. 문의 이름표도 갖는 넓은 태그(NO)는 번호로 보지 않는다 */
export const numbered = (r: { drawn?: unknown; cells: readonly { tag: string; value: string; role?: string }[] }): boolean => r.cells.some((c) => !!c.value.trim() && (r.drawn ? c.role === 'number' : NUMBERS[0]!.test(bareTag(c.tag))));

/** 칸의 글에서 축척의 분모들. 1/100 · 1:100 · A1 1/100 A3 1/200 · 1/4"=1'-0". 수가 없으면 빈 목록 */
export function scalesIn(text: string): number[] {
  const out: number[] = [];
  // 「A1:1/100」의 앞은 용지의 이름이다
  const rest = text.replace(/(^|[^A-Za-z])[A-E]\d\s*[:=\uff1a-]?\s*(?=\d+(?:\.\d+)?\s*[:/\uff1a\uff0f]\s*\d)/gi, '$1 ').replace(/(\d+(?:(?:\s+|\s*-\s*)\d+\/\d+|\/\d+)?)\s*"\s*=\s*(\d+)\s*'(?:\s*-?\s*(\d+)\s*")?|\d+(?=\d)/g, (whole, paper?: string, ft?: string, inch?: string) => {
    // 축척이 아닌 긴 숫자는 한 번에 건너뛴다(807차): 숫자마다 끝까지 다시 훑지 않는다
    if (!paper) return whole;
    const v = paper.split(/[\s-]+/).reduce((s, x) => s + ((a) => (a.length > 1 ? Number(a[0]) / Number(a[1]) : Number(a[0])))(x.split('/')), 0);
    if (v > 0) out.push((Number(ft) * 12 + Number(inch ?? 0)) / v);
    return ' ';
  });
  for (const m of rest.matchAll(/(\d+(?:\.\d+)?)\s*[:/\uff1a\uff0f]\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)|\d+(?=\d)/g)) {
    if (!m[2]) continue;
    const d = Number(m[2].replace(/,/g, '')) / Number(m[1]);
    if (d > 0 && Number.isFinite(d)) out.push(d);
  }
  return out;
}
/** 분모를 글로: 100이면 1/100, 0.5면 2/1 */
export const scaleText = (d: number): string => ((s) => (d >= 1 ? `1/${s(d)}` : `${s(1 / d)}/1`))((v: number) => String(+v.toPrecision(6)));
