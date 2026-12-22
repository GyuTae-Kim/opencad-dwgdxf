/**
 * 필드 값 형식: 날짜(M/d/yyyy …), 숫자(%lu 단위·%pr 정밀도·%ct 변환·%ps 접두·접미),
 * 대소문자(%tc1 대문자·%tc2 소문자·%tc3 첫 글자 대문자·%tc4 제목 대소문자), 파일 이름(%fn 비트: 1 경로, 2 이름, 4 확장자).
 */
import { foldFullTurn, formatAngle, formatLength } from '../../core/units';

const KO_DAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const KO_DAYS_SHORT = ['일', '월', '화', '수', '목', '금', '토'];

/** AutoCAD 날짜 형식(.NET 형식 문자열과 같은 글자) */
export function formatDate(d: Date, fmt: string): string {
  const f = fmt || 'yyyy-MM-dd';
  let out = '';
  for (let i = 0; i < f.length; ) {
    const ch = f[i]!;
    if (ch === "'" || ch === '"') {
      const j = f.indexOf(ch, i + 1);
      out += f.slice(i + 1, j < 0 ? f.length : j);
      i = j < 0 ? f.length : j + 1;
      continue;
    }
    if (ch === '\\' && i + 1 < f.length) {
      out += f[i + 1];
      i += 2;
      continue;
    }
    let n = 1;
    while (f[i + n] === ch) n++;
    const pad = (v: number, w: number) => String(v).padStart(w, '0');
    switch (ch) {
      case 'y':
        out += n <= 2 ? pad(d.getFullYear() % 100, 2) : pad(d.getFullYear(), n);
        break;
      case 'M':
        out += n === 1 ? String(d.getMonth() + 1) : n === 2 ? pad(d.getMonth() + 1, 2) : `${d.getMonth() + 1}월`;
        break;
      case 'd':
        out += n === 1 ? String(d.getDate()) : n === 2 ? pad(d.getDate(), 2) : n === 3 ? KO_DAYS_SHORT[d.getDay()]! : KO_DAYS[d.getDay()]!;
        break;
      case 'h': {
        const h12 = d.getHours() % 12 || 12;
        out += n === 1 ? String(h12) : pad(h12, 2);
        break;
      }
      case 'H':
        out += n === 1 ? String(d.getHours()) : pad(d.getHours(), 2);
        break;
      case 'm':
        out += n === 1 ? String(d.getMinutes()) : pad(d.getMinutes(), 2);
        break;
      case 's':
        out += n === 1 ? String(d.getSeconds()) : pad(d.getSeconds(), 2);
        break;
      case 't':
        out += d.getHours() < 12 ? (n === 1 ? 'A' : '오전') : n === 1 ? 'P' : '오후';
        break;
      default:
        out += ch.repeat(n);
    }
    i += n;
  }
  return out;
}

export function textCase(s: string, fmt: string): string {
  const m = /%tc(\d)/.exec(fmt);
  if (!m) return s;
  switch (m[1]) {
    case '1':
      return s.toUpperCase();
    case '2':
      return s.toLowerCase();
    case '3':
      return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    case '4':
      return s.toLowerCase().replace(/(^|[\s_-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
    default:
      return s;
  }
}

/** 파일 이름 형식: %fn 비트(1 경로, 2 이름, 4 확장자). 형식이 없으면 이름과 확장자 */
export function formatFileName(fullPath: string, fmt: string): string {
  const m = /%fn(\d+)/.exec(fmt);
  const bits = m ? Number(m[1]) : 6;
  const norm = fullPath.replace(/\\/g, '/');
  const slash = norm.lastIndexOf('/');
  const dir = slash >= 0 ? fullPath.slice(0, slash + 1) : '';
  const file = slash >= 0 ? fullPath.slice(slash + 1) : fullPath;
  const dot = file.lastIndexOf('.');
  const name = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : '';
  let out = '';
  if (bits & 1) out += dir;
  if (bits & 2) out += name;
  if (bits & 4) out += ext;
  return textCase(out, fmt);
}

export interface NumberFormatContext {
  /** 기본 정밀도(LUPREC) */
  luprec: number;
  /** 기본 단위(LUNITS) */
  lunits: number;
  /** 기본 각도 단위(AUNITS)·각도 정밀도(AUPREC). 없으면 십진 도수와 LUPREC */
  aunits?: number;
  auprec?: number;
}

/** 길이만 피트-인치·분수로 쓴다. 면적과 그 밖의 수는 어느 단위 도면에서도 소수(LIST의 면적 줄과 같다) */
export type NumberKind = 'length' | 'area' | 'number';

const charOf = (m: RegExpExecArray | null, none: string): string => (m ? (m[1] ? String.fromCodePoint(Math.min(0x10ffff, Number(m[1]))) : none) : '');

/**
 * 숫자 형식: %luN(1 과학, 2 십진, 3 공학, 4 건축, 5 분수, 6 현재 단위 — 없어도 현재 단위), %prN(없으면 LUPREC), %ct8[k] 곱하기, %ps[앞,뒤],
 * %dsN 소수점 글자(글자 번호 — 44 쉼표), %thN 천 단위 글자(번호가 없으면 쉼표), %zsN 0 빼기(DIMZIN처럼 4 소수의 앞 0·8 뒤 0).
 * 749차: 전에는 3~5와 현재 단위를 모두 소수로 써 건축 단위 도면의 길이 필드가 LIST(8'-4 1/2")와 다른 100.5였고, %ds·%zs를 버리고 %th32도 쉼표로 썼다
 */
export function formatNumber(v: number, fmt: string, ctx: NumberFormatContext, kind: NumberKind = 'number'): string {
  let x = v;
  const ct = /%ct8\[([^\]]+)\]/.exec(fmt);
  if (ct) {
    const k = Number(ct[1]);
    if (Number.isFinite(k)) x *= k;
  }
  const pr = /%pr(\d+)/.exec(fmt);
  const prec = Math.min(8, pr ? Number(pr[1]) : ctx.luprec);
  const lu = Number(/%lu([1-5])/.exec(fmt)?.[1] ?? ctx.lunits);
  const unit = lu === 1 || (kind === 'length' && lu >= 3 && lu <= 5) ? lu : 2;
  let s = formatLength(x, { lunits: unit, luprec: prec }, prec);
  if (unit === 2 && !s.includes('E')) {
    const zs = Number(/%zs(\d+)/.exec(fmt)?.[1] ?? 0);
    if (zs & 8 && s.includes('.')) s = s.replace(/\.?0+$/, '');
    if (zs & 4) s = s.replace(/^(-?)0\./, '$1.');
    const th = charOf(/%th(\d*)/.exec(fmt), ',');
    const ds = charOf(/%ds(\d+)/.exec(fmt), '.') || '.';
    const [a, b] = s.split('.');
    s = (th ? a!.replace(/\B(?=(\d{3})+(?!\d))/g, th) : a!) + (b !== undefined ? ds + b : '');
  }
  const ps = /%ps\[([^,\]]*),?([^\]]*)\]/.exec(fmt);
  if (ps) s = ps[1]! + s + ps[2]!;
  return s;
}

/**
 * 각도 형식(라디안 값): %auN(0 십진 도수, 1 도/분/초, 2 그라디안, 3 라디안, 4 측량 단위, 5 현재 단위 — 없어도 현재 단위), %pr 정밀도.
 * sweep: 방향이 아니라 크기인 각(호의 사이각)이라 측량 단위면 방위가 아니라 도/분/초로 쓴다. 749차: 전에는 늘 십진 도수라 도/분/초 도면의 LIST와 달랐다
 */
export function formatAngleValue(rad: number, fmt: string, ctx: NumberFormatContext, sweep = false): string {
  const pr = /%pr(\d+)/.exec(fmt);
  const prec = Math.min(8, pr ? Number(pr[1]) : (ctx.auprec ?? Math.min(ctx.luprec, 4)));
  const au = Number(/%au([0-4])/.exec(fmt)?.[1] ?? ctx.aunits ?? 0);
  const u = { aunits: sweep && au === 4 ? 1 : au, auprec: prec };
  const s = formatAngle(sweep ? rad : foldFullTurn(rad, u), u);
  const ps = /%ps\[([^,\]]*),?([^\]]*)\]/.exec(fmt);
  return ps ? ps[1]! + s + ps[2]! : s;
}

/** 좌표 형식: 성분마다 숫자 형식, 쉼표로 잇는다. %ptN은 보일 성분(1 X · 2 Y · 4 Z — 없으면 모두) */
export function formatPoint(p: { x: number; y: number; z: number }, fmt: string, ctx: NumberFormatContext): string {
  const bits = Number(/%pt([1-7])/.exec(fmt)?.[1] ?? 7);
  const one = fmt.replace(/%ps\[[^\]]*\]/, '');
  const s = [p.x, p.y, p.z].filter((_, i) => bits & (1 << i)).map((v) => formatNumber(v, one, ctx, 'length')).join(', ');
  const ps = /%ps\[([^,\]]*),?([^\]]*)\]/.exec(fmt);
  return ps ? ps[1]! + s + ps[2]! : s;
}

/** 이 앱이 뜻을 아는 형식 코드만 들었는지(AutoCAD가 만든 필드의 모르는 코드 — %ct4%qf1 등 — 를 잘못 셈하지 않게) */
export function knownFormat(fmt: string, date: boolean): boolean {
  if (date) return !fmt.includes('%');
  const zs = /%zs(\d+)/.exec(fmt);
  if (zs && Number(zs[1]) & ~12) return false;
  return !/%/.test(fmt.replace(/%ct8\[[^\]]+\]|%ps\[[^\]]*\]|%(?:lu[1-6]|au[0-5]|pt[1-7]|pr\d+|zs\d+|ds\d+|th\d*|tc[0-4]|fn\d+)/g, ''));
}
