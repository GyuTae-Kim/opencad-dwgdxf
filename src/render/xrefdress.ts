/**
 * 다른 도면에 부착한 참조의 선종류(763차): 색 · 굵기 · 투명도는 스타일 표만 다시 풀면 되지만, 점선은 그린 선분에 이미 들어 있어 장면을 다시 지어야 한다.
 * 이 도면이 `참조|도면층`에 준 선종류, 도면층 0 객체가 따르는 삽입 도면층의 선종류, ByBlock 객체가 따르는 부착한 객체의 선종류를 참조 도면에 입힌다.
 * 워커(장면)와 메인(깊이 확대 · 스냅)이 같은 함수를 쓴다.
 */
import type { CadDocument, Linetype, TextStyle } from '../core/model';
import { tableKey } from '../core/model';

export interface XrefDress {
  /** 참조 도면의 도면층 열쇠 → 선종류 이름(참조 도면의 것이거나 types의 것) */
  layers: [string, string][];
  /** 모형 공간에 바로 놓인 ByBlock 객체의 선종류(없으면 이어진 선) */
  block?: string;
  /** 다른 도면에서 온 선종류. 이름은 `*번호`라 참조 도면의 것과 겹치지 않는다 */
  types: Linetype[];
  /** types의 글자 · 도형이 쓰는 문자 스타일(핸들도 `*번호`) */
  styles: TextStyle[];
}

/** 참조 도면에 입힌 도면. 도면층 · 선종류 · 문자 스타일의 표만 새로 만들고 객체는 함께 쓴다 */
export function dressed(doc: CadDocument, d: XrefDress): CadDocument {
  const layers = new Map(doc.layers);
  for (const [k, linetype] of d.layers) {
    const l = layers.get(k);
    if (l) layers.set(k, { ...l, linetype });
  }
  const linetypes = new Map(doc.linetypes);
  for (const t of d.types) linetypes.set(tableKey(t.name), t);
  const textStyles = new Map(doc.textStyles);
  for (const s of d.styles) textStyles.set(tableKey(s.name), s);
  return { ...doc, layers, linetypes, textStyles };
}

/** 이름이 그리는 무늬가 있는 선종류. 이어진 선이면 undefined(장면 빌더의 판정과 같다) */
export function patternOf(doc: CadDocument, name: string | undefined): Linetype | undefined {
  const k = tableKey(name ?? '');
  if (!k || k === 'CONTINUOUS' || k === 'BYLAYER' || k === 'BYBLOCK') return undefined;
  const t = doc.linetypes.get(k);
  return t?.elements.length && t.patternLength > 0 ? t : undefined;
}

/** 두 도면의 선종류를 한 참조 도면에 모은다 */
export class DressMaker {
  readonly dress: XrefDress = { layers: [], types: [], styles: [] };
  private readonly names = new Map<Linetype, string>();
  private readonly styleNames = new Map<TextStyle, string>();

  /** from 도면의 선종류 t를 쓸 이름 */
  name(from: CadDocument, t: Linetype | undefined): string {
    if (!t) return 'Continuous';
    const had = this.names.get(t);
    if (had) return had;
    const name = `*${this.names.size}`;
    this.names.set(t, name);
    const elements = t.elements.map((e) => {
      const s = e.styleHandle ? [...from.textStyles.values()].find((x) => x.handle === e.styleHandle) : undefined;
      return { ...e, styleHandle: s && this.style(s) };
    });
    this.dress.types.push({ name, handle: name, flags: 0, description: '', patternLength: t.patternLength, elements });
    return name;
  }

  private style(s: TextStyle): string {
    let n = this.styleNames.get(s);
    if (!n) {
      this.styleNames.set(s, (n = `*${this.styleNames.size}`));
      const { height, widthFactor, oblique, generation, lastHeight, font, bigFont, fontFamily, fontFlags } = s;
      this.dress.styles.push({ name: n, handle: n, flags: 0, height, widthFactor, oblique, generation, lastHeight, font, bigFont, fontFamily, fontFlags });
    }
    return n;
  }
}

/** 두 선종류가 같은 무늬를 그리는지 */
export function samePattern(a: CadDocument, s: Linetype | undefined, b: CadDocument, t: Linetype | undefined): boolean {
  if (s === t || !s || !t) return s === t;
  const of = (d: CadDocument, l: Linetype) => {
    const m = new DressMaker();
    m.name(d, l);
    return JSON.stringify(m.dress);
  };
  return of(a, s) === of(b, t);
}
