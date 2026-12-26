/**
 * 바뀐 것을 글로 적기(785차의 comparelist.ts에서 옮김 — 791차): 「글이 바뀜 · 방 → 서재」, 「↗ 1236.93 (X 1200 · Y 300)」. 바뀐 것 목록과, 여러 도면을 한꺼번에
 * 견준 표와 PDF(compareset.ts · comparesetpdf.ts)가 함께 쓴다
 */
import { type UnitSettings, dirDegText, formatLength } from '../core/units';
import { type ChangeKind, type Detail, type Motion, type Value, isShift } from '../edit/compare/relate';
import type { RowFacts } from '../edit/compare/rows';
import { type Fill, plainFill } from '../edit/util/fill';
import { uiText } from './i18n-text';
import { TYPE_NAMES, colorText, lineweightText, transparencyText } from './inquiry';

export const KINDS: Readonly<Record<ChangeKind, string>> = {
  text: '글이 바뀜',
  dim: '치수 값이 바뀜',
  attr: '속성 값이 바뀜',
  block: '블록이 바뀜',
  shape: '모양이 바뀜',
  turn: '돌아감 · 크기 바뀜',
  move: '옮겨짐',
  prop: '특성이 바뀜',
  order: '그리기 차례가 바뀜',
  add: '새로 생김',
  del: '지워짐',
};

export type Word = (ko: string) => string;

/** 소수 끝의 0을 뗀다(1200.0000 → 1200). 분수 · 지수 꼴은 그대로 */
const trim = (s: string): string => (/^-?\d+\.\d+$/.test(s) ? s.replace(/\.?0+$/, '') : s);

export class ChangeWords {
  constructor(
    private readonly units: UnitSettings,
    /** 화면의 글이면 화면 언어로, 도면에 넣는 글이면 도면 글꼴로 그릴 수 있는 말로 */
    readonly word: Word = uiText,
    /** 도면이나 종이에 적는 글인지 */
    private readonly onSheet = false,
  ) {}

  /** 도면이나 종이에 적을 말로 */
  on(word: Word): ChangeWords {
    return new ChangeWords(this.units, word, true);
  }

  readonly fill: Fill = (tpl, ...v) => plainFill(this.word(tpl), ...v);

  private length(v: number): string {
    return trim(formatLength(v, this.units));
  }

  value(v: Value | undefined): string {
    if (v === null || v === undefined) return this.word('없음');
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim() || this.word('빈 글');
    if ('len' in v) return this.length(v.len);
    if ('ang' in v) return `${trim(dirDegText((v.ang * 180) / Math.PI, 3))}°`;
    if ('num' in v) return String(+v.num.toFixed(4));
    if ('color' in v) return this.word(colorText(v.color));
    if ('weight' in v) return this.word(lineweightText(v.weight));
    return transparencyText(v.clear);
  }

  /** 얼마나 어느 쪽으로: 「↗ 1236.93 (X 1200 · Y 300)」. 높이만 달라졌으면 Z만 */
  shift(t: Motion): string {
    const axes = (['x', 'y', 'z'] as const).flatMap((k) => {
      const s = this.length(t[`d${k}`]);
      return /[1-9]/.test(s) ? [`${k.toUpperCase()} ${s}`] : [];
    });
    if (!axes.length) return '';
    const way = '→↗↑↖←↙↓↘'[(Math.round(Math.atan2(t.dy, t.dx) / (Math.PI / 4)) + 8) % 8]!;
    return axes.every((a) => a.startsWith('Z')) ? axes[0]! : `${way} ${this.length(Math.hypot(t.dx, t.dy, t.dz))} (${axes.join(' · ')})`;
  }

  /** 옮긴 법. 묶음이면 저마다 간 거리가 달라 도는 각과 배율만 적는다 */
  motion(t: Motion, many = false): string {
    if (isShift(t)) return this.shift(t);
    const full = (t.angle * 180) / Math.PI;
    // 아주 조금 돈 것도 0°라고 적지 않는다. 도면 글꼴에는 도는 화살표가 없어 표에는 부호로 적는다(시계 방향이 −)
    const deg = Math.abs(full) < 1e-9 ? 0 : +(Math.abs(full) < 0.001 ? full.toPrecision(2) : full.toFixed(3));
    const parts = [...(t.mirror ? [this.word('거울에 비춤')] : deg ? [this.onSheet ? this.fill('{0}° 돌아감', String(deg)) : `${deg > 0 ? '↺' : '↻'} ${this.fill('{0}° 돌아감', String(Math.abs(deg)))}`] : []), ...(Math.abs(t.scale - 1) > 1e-9 ? [this.fill('크기 {0}배', String(+t.scale.toFixed(4)))] : [])];
    const far = many ? '' : this.shift(t);
    return [...parts, ...(far ? [far] : [])].join(' · ');
  }

  /** 종류의 이름 */
  type(type: string): string {
    return this.word(type === 'POLYLINE' ? '폴리선' : (TYPE_NAMES[type] ?? type));
  }

  title(r: RowFacts): { kind: string; name: string } {
    const kind = this.type(r.types[0]![0]);
    const named = r.own ? `${kind} ${r.own}` : kind;
    // 바뀐 글과 치수는 앞뒤 값을 따로 적으므로 이름에 되풀이하지 않는다
    if (r.n === 1) return { kind: this.word(r.kinds[0] === 'text' && (r.kinds.includes('move') || r.kinds.includes('turn')) ? '글과 자리가 바뀜' : KINDS[r.kinds[0]!]), name: r.kinds.includes('dim') || r.kinds.includes('text') ? kind : named };
    if (!r.motion) return r.kinds[0] === 'order' ? { kind: this.word(KINDS.order), name: r.types.map(([k, n]) => `${this.type(k)} ${n}`).join(' · ') } : { kind: this.fill('블록 {0}개가 함께 바뀜', String(r.n)), name: named };
    return { kind: this.fill(isShift(r.motion) ? '{0}개가 함께 옮겨짐' : '{0}개가 함께 돌아감 · 크기 바뀜', String(r.n)), name: r.types.map(([k, n]) => `${this.type(k)} ${n}`).join(' · ') };
  }

  /** 바뀐 점 하나의 글 */
  detail(d: Detail, motion: Motion | null): string {
    if (d.kind === 'move' || d.kind === 'turn') if (!d.label && motion) return this.motion(motion);
    const label = d.own ? d.label : d.label ? this.word(d.label) : this.word(KINDS[d.kind]);
    return d.from === undefined && d.to === undefined ? label : `${label} ${this.value(d.from)} → ${this.value(d.to)}`;
  }

  /** 줄의 둘째 글 */
  about(r: RowFacts): string {
    if (r.n > 1 && r.motion) return this.motion(r.motion, true);
    if (!r.details.length) return `${this.word('도면층')} ${r.layer}`;
    return r.details.map((d) => this.detail(d, r.motion)).join(' · ');
  }
}
