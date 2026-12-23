/**
 * PDF 가져오기(PDFIMPORT)의 변환: PDF 페이지에서 뽑은 경로·채우기·문자를 도면 객체로(UI 없음).
 * 이어진 선과 호는 LWPOLYLINE(하나면 LINE·ARC·CIRCLE), 원·타원으로 그린 베지에는 그 원·타원, 그 밖의 베지에는 정확히 같은 3차 SPLINE,
 * 채우기는 SOLID 해치(흰색 채우기는 종이 바탕이라 뺀다), 문자는 TEXT. 검정은 배경에 따라 바뀌는 색 7로 둔다.
 * 761차: 자르기 경로·채움 규칙·점선·PDF 도면층을 따르고, 옮기지 않은 것은 수를 돌려준다(셈은 pdfgeom.ts).
 */
import type { CadColor, Entity, HatchPath, Layer, Linetype, TextStyle, Vec2 } from '../core/model';
import { entityDefaults, tableKey } from '../core/model';
import type { CadDocument } from '../core/model';
import { createHatch } from './hatch';
import { nearestAci } from '../core/color';
import { packBulge, packLw } from '../core/lwpoly';
import { pack3 } from '../core/flat3';
import { EMPTY_F64 } from '../core/f64pool';
import { type Chain, PAPER_TOL, type Prim, Region, bulgeRing, bulgeVerts, chainOf, clipChain, clipLoops, ellipseOf, fillRings, flatten, linkSubpaths, mergeTriangles } from './pdfgeom';

export type PdfSeg = { k: 'L'; x: number; y: number } | { k: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

export interface PdfSubpath {
  x0: number;
  y0: number;
  segs: PdfSeg[];
  closed: boolean;
}

export interface PdfShape {
  stroke: boolean;
  fill: boolean;
  /** 0xRRGGBB */
  strokeRgb: number;
  fillRgb: number;
  /** 선 두께(PDF 단위, 0 = 가장 가는 선) */
  width: number;
  subpaths: PdfSubpath[];
  /** 채움이 홀짝 규칙(없으면 감김 규칙) */
  evenOdd?: boolean;
  /** 점선(PDF 단위, 선·틈 차례) */
  dash?: number[];
  /** 선 끝이 버트가 아님(길이 0인 선이 점으로 찍힌다) */
  dots?: boolean;
  /** 불투명도 0~1(없으면 1) */
  strokeAlpha?: number;
  fillAlpha?: number;
  /** PDF 도면층(선택 내용 그룹) 이름 */
  layer?: string;
  /** 자르기 영역들(모두 겹친 곳만 보인다) */
  clips?: readonly Region[];
}

export interface PdfText {
  str: string;
  x: number;
  y: number;
  /** 글자 높이(대문자 높이, PDF 단위) */
  height: number;
  /** 라디안 */
  rotation: number;
  rgb: number;
  widthFactor?: number;
  /** 라디안 */
  oblique?: number;
  /** 2 좌우 반전 · 4 상하 반전 */
  generation?: number;
  alpha?: number;
  layer?: string;
  font?: PdfFont;
  /** 보이지 않는 글(그리기 방식 3 — 스캔한 쪽의 검색 글 등) */
  hidden?: boolean;
}

export interface PdfFont {
  family: string;
  bold: boolean;
  italic: boolean;
}

/** 옮기지 않은 것의 수 */
export interface PdfSkipped {
  images: number;
  /** 무늬(타일링 — 곧은 선만으로 된 것은 선으로 옮긴다)·음영 채우기 */
  patterns: number;
  /** 유니코드로 되돌릴 수 없는 글 */
  unreadable: number;
  /** 보이지 않는 글 */
  invisible: number;
  /** 꺼진 PDF 도면층의 것 */
  off: number;
  /** 쪽 바탕이 아닌 흰색 채우기 */
  white: number;
}

export const noneSkipped = (): PdfSkipped => ({ images: 0, patterns: 0, unreadable: 0, invisible: 0, off: 0, white: 0 });

export interface PdfPageData {
  /** 페이지 왼쪽 아래(PDF 단위) */
  originX: number;
  originY: number;
  width: number;
  height: number;
  shapes: PdfShape[];
  texts: PdfText[];
  skipped?: PdfSkipped;
}

export interface PdfImportOptions {
  /** 도면 단위 / PDF 단위 */
  scale: number;
  insert: Vec2;
  /** 라디안 */
  rotation: number;
  geometry: boolean;
  fills: boolean;
  text: boolean;
  lineweights: boolean;
  /** true면 PDF_Geometry·PDF_Solid Fills·PDF_Text 도면층, 아니면 currentLayer */
  pdfLayers: boolean;
  /** PDF 도면층에 든 것은 그 이름 앞에 PDF_를 붙인 도면층으로(든 것이 아니면 위 도면층) */
  ocgLayers?: boolean;
  currentLayer: string;
  /** 축척 1일 때의 도면 단위 / PDF 단위(없으면 scale — 점선의 무늬는 종이 크기로 정의하고 축척은 객체의 선종류 축척으로 준다) */
  unit?: number;
  /** 이어진 선과 호를 폴리선으로(기본 켬) */
  join?: boolean;
  /** 보이지 않는 글도 가져온다(기본 끔) */
  hidden?: boolean;
  /** 한 줄로 늘어선 짧은 선들을 점선으로(기본 끔) */
  infer?: boolean;
  /** 객체의 고도 */
  elevation?: number;
}

export const PDF_LAYERS = { geometry: 'PDF_Geometry', fills: 'PDF_Solid Fills', text: 'PDF_Text' } as const;

const LWS = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];

function colorOf(rgb: number): CadColor {
  // 검정은 배경에 맞춰 보이는 색 7. 흰색은 흰색 그대로(색 7은 흰 종이에서 검게 찍힌다)
  if (rgb === 0) return { aci: 7 };
  return { aci: nearestAci(rgb), rgb };
}

/** 선 두께 → 선가중치(1/100 mm). 선가중치는 종이의 굵기라 가져오는 축척과 상관없다. 0은 가장 가는 선 */
function lineweightOf(width: number): number {
  const mm100 = (width * 2540) / 72;
  let best = LWS[0]!;
  for (const w of LWS) if (Math.abs(w - mm100) < Math.abs(best - mm100)) best = w;
  return best;
}

/** 자동 해치 투명도: 불투명한 채움은 50%(PDFIMPORT 도움말 — 밑의 객체가 보이게), PDF가 더 투명하면 그 값 */
const alphaByte = (a: number) => Math.max(25, Math.min(255, Math.round(a * 255)));

/** 도면층·선종류·문자 스타일 이름에 쓸 수 없는 글자를 _로 */
const nameOf = (s: string) => s.replace(/[<>/\\":;?*|,=`\u0000-\u001f]/g, '_').trim().slice(0, 250);

export interface PdfImportResult {
  entities: Entity[];
  layers: string[];
  /** 새 선종류(점선 무늬 — 도면 단위, 음수는 틈) */
  linetypes: { name: string; dashes: number[] }[];
  /** 새 문자 스타일 */
  styles: { name: string; font: PdfFont }[];
  skipped: PdfSkipped;
}

interface Style {
  layer: string;
  color: CadColor;
  lw: number;
  /** 2.11 mm보다 굵은 선의 폭(도면 단위) */
  wide: number;
  alpha: number;
  dash: string;
  linetype: string;
  key: string;
}

export function pdfToEntities(doc: CadDocument, page: PdfPageData, opt: PdfImportOptions): PdfImportResult {
  const c = Math.cos(opt.rotation);
  const s = Math.sin(opt.rotation);
  const z = opt.elevation ?? 0;
  const P = (x: number, y: number): Vec2 => {
    const lx = (x - page.originX) * opt.scale;
    const ly = (y - page.originY) * opt.scale;
    return { x: opt.insert.x + c * lx - s * ly, y: opt.insert.y + s * lx + c * ly };
  };
  const P3 = (x: number, y: number) => ({ ...P(x, y), z });
  const skipped: PdfSkipped = { ...noneSkipped(), ...page.skipped };
  const out: Entity[] = [];
  const used = new Set<string>();
  const layerFor = (k: keyof typeof PDF_LAYERS, pdf?: string) => {
    const own = opt.ocgLayers && pdf ? nameOf(`PDF_${pdf}`) : '';
    const name = own || (opt.pdfLayers || opt.ocgLayers ? PDF_LAYERS[k] : opt.currentLayer);
    used.add(name);
    return name;
  };
  const base = (st: Style) => ({
    ...entityDefaults(),
    handle: '',
    layer: st.layer,
    color: st.color,
    lineweight: st.lw,
    ...(st.linetype ? { linetype: st.linetype, ltscale: ltscale } : {}),
    ...(st.alpha < 1 ? { transparency: alphaByte(st.alpha) } : {}),
  });

  // --- 점선: 무늬는 종이 크기로 정의하고, 축척과 $LTSCALE은 객체의 선종류 축척으로 맞춘다
  const unit = opt.unit ?? opt.scale;
  const ltscale = opt.scale / unit / (Number(doc.header.get('$LTSCALE') ?? 1) || 1);
  const linetypes: PdfImportResult['linetypes'] = [];
  const dashNames = new Map<string, string>();
  const linetypeOf = (dash: readonly number[]): string => {
    // 홀수 개면 두 번 되풀이한 무늬다
    const d = (dash.length & 1 ? [...dash, ...dash] : [...dash]).map((v, i) => Math.round(v * unit * 1e4) / (i & 1 ? -1e4 : 1e4));
    if (!d.some((v) => v < 0)) return '';
    const key = d.join(' ');
    let name = dashNames.get(key);
    if (name) return name;
    for (const lt of doc.linetypes.values()) if (/^PDF_Import/i.test(lt.name) && lt.elements.length === d.length && lt.elements.every((e, i) => Math.abs(e.length - d[i]!) < 1e-6)) name = lt.name;
    if (!name) {
      for (let i = 1; ; i++) {
        name = i === 1 ? 'PDF_Import' : `PDF_Import${i}`;
        if (!doc.linetypes.has(tableKey(name)) && !linetypes.some((l) => l.name === name)) break;
      }
      linetypes.push({ name, dashes: d });
    }
    dashNames.set(key, name);
    return name;
  };

  // --- 선: 같은 꼴로 이어 그린 사슬을 모아 두었다가 한꺼번에 낸다
  let run: { style: Style; chains: Chain[] } | null = null;
  const flush = () => {
    const r = run;
    run = null;
    if (!r) return;
    let list: { chain: Chain; style: Style }[] = [];
    if (opt.infer && !r.style.dash) {
      for (const g of inferDashes(r.chains)) list.push({ chain: g.chain, style: g.dash ? { ...r.style, dash: 'infer', linetype: linetypeOf(g.dash) } : r.style });
    } else list = r.chains.map((chain) => ({ chain, style: r.style }));
    if (opt.join !== false) list = joinChains(list);
    for (const g of list) emitChain(g.chain, g.style);
  };

  const emitRun = (x0: number, y0: number, prims: Prim[], closed: boolean, st: Style) => {
    const one = prims.length === 1 ? prims[0]! : null;
    if (one?.k === 'A' && !st.wide) {
      const center = P3(one.cx, one.cy);
      const radius = one.r * opt.scale;
      if (Math.abs(one.sweep) >= Math.PI * 2 - 1e-9) out.push({ type: 'CIRCLE', ...base(st), center, radius } as Entity);
      else {
        const a = one.a0 + opt.rotation;
        const [startAngle, endAngle] = one.sweep > 0 ? [a, a + one.sweep] : [a + one.sweep, a];
        out.push({ type: 'ARC', ...base(st), center, radius, startAngle: norm(startAngle), endAngle: norm(endAngle) } as Entity);
      }
      return;
    }
    if (one?.k === 'L' && !st.wide) {
      out.push({ type: 'LINE', ...base(st), start: P3(x0, y0), end: P3(one.x, one.y) } as Entity);
      return;
    }
    if (opt.join === false && !st.wide) {
      let x = x0;
      let y = y0;
      for (const p of prims) {
        emitRun(x, y, [p], false, st);
        x = p.x;
        y = p.y;
      }
      return;
    }
    const vs = bulgeVerts({ x0, y0, prims, closed });
    const full = one?.k === 'A' && Math.abs(one.sweep) >= Math.PI * 2 - 1e-9;
    out.push({
      type: 'LWPOLYLINE',
      ...base(st),
      ...packLw((full ? vs.slice(0, 2) : vs).map((v) => ({ ...P(v.x, v.y), bulge: v.bulge, startWidth: 0, endWidth: 0 }))),
      closed: closed || full,
      // PDF의 점선은 꼭짓점을 돌아 이어진다
      plinegen: !!st.linetype,
      constantWidth: st.wide,
      elevation: z,
    } as Entity);
  };

  const emitChain = (ch: Chain, st: Style) => {
    if (!ch.prims.length) {
      // 점: PDFIMPORT 도움말의 "zero-length polylines"
      emitDot(ch.x0, ch.y0, st);
      return;
    }
    if (!ch.prims.some((p) => p.k === 'C')) {
      emitRun(ch.x0, ch.y0, ch.prims, ch.closed && ch.prims.length > 1, st);
      return;
    }
    const el = ellipseOf(ch);
    if (el) {
      const m = { x: el.mx * opt.scale, y: el.my * opt.scale };
      out.push({ type: 'ELLIPSE', ...base(st), center: P3(el.cx, el.cy), majorAxis: { x: c * m.x - s * m.y, y: s * m.x + c * m.y, z: 0 }, ratio: el.ratio, startParam: 0, endParam: Math.PI * 2 } as Entity);
      return;
    }
    let x = ch.x0;
    let y = ch.y0;
    for (let i = 0; i < ch.prims.length; ) {
      const curve = ch.prims[i]!.k === 'C';
      let j = i;
      while (j < ch.prims.length && (ch.prims[j]!.k === 'C') === curve) j++;
      const part = ch.prims.slice(i, j);
      if (curve) emitSpline(x, y, part as Extract<Prim, { k: 'C' }>[], st);
      else emitRun(x, y, part, false, st);
      x = part[part.length - 1]!.x;
      y = part[part.length - 1]!.y;
      i = j;
    }
  };

  const emitDot = (x: number, y: number, st: Style) => {
    const p = { ...P(x, y), bulge: 0, startWidth: 0, endWidth: 0 };
    out.push({ type: 'LWPOLYLINE', ...base(st), linetype: 'ByLayer', ltscale: 1, ...packLw([p, p]), closed: false, plinegen: false, constantWidth: st.wide, elevation: z } as Entity);
  };

  const emitSpline = (x0: number, y0: number, cs: Extract<Prim, { k: 'C' }>[], st: Style) => {
    // 이어진 3차 베지에 n개 = 매듭 0,0,0,0,1,1,1,…,n,n,n,n의 3차 NURBS(정확히 같은 곡선)
    const n = cs.length;
    const knots = [0, 0, 0, 0];
    for (let i = 1; i < n; i++) knots.push(i, i, i);
    knots.push(n, n, n, n);
    const ctrl = [P3(x0, y0)];
    for (const g of cs) ctrl.push(P3(g.x1, g.y1), P3(g.x2, g.y2), P3(g.x, g.y));
    out.push({
      type: 'SPLINE',
      ...base(st),
      degree: 3,
      flags: 8,
      knots,
      controlVerts: pack3(ctrl),
      fitVerts: EMPTY_F64,
      knotTolerance: 1e-10,
      controlTolerance: 1e-10,
      fitTolerance: 1e-10,
    } as Entity);
  };

  /** 채우기 하나 */
  const emitFill = (sh: PdfShape) => {
    let loops = sh.subpaths.map((sp) => flatten(chainOf({ ...sp, closed: true }))).filter((l) => l.length >= 6);
    if (sh.fillRgb === 0xffffff) {
      // 흰색 채우기는 종이 바탕이므로 뺀다. 쪽을 다 덮는 바탕이 아니면 뺀 수를 알린다
      if (loops.length && !loops.some((l) => coversPage(l, page))) skipped.white++;
      return;
    }
    const groups = (sh.evenOdd ? null : mergeTriangles(loops)) ?? [fillRings(loops, !!sh.evenOdd)];
    for (let g of groups) {
      for (const r of sh.clips ?? []) g = clipLoops(g, r);
      loops = g;
      if (!loops.length) continue;
      const paths: HatchPath[] = loops.map((l) => ({ flags: 1 | 2, polyline: { closed: true, verts: packBulge(bulgeRing(l).map((v) => ({ ...P(v.x, v.y), bulge: v.bulge }))) } }));
      try {
        const h = createHatch(doc, paths, { pattern: 'SOLID', associative: false, layer: layerFor('fills', sh.layer) });
        Object.assign(h, { color: colorOf(sh.fillRgb), elevation: z, transparency: Math.min(128, alphaByte(sh.fillAlpha ?? 1)) });
        out.push(h);
      } catch {
        /* 넓이 없는 채우기는 건너뛴다 */
      }
    }
  };

  for (const sh of page.shapes) {
    if (sh.fill && opt.fills) {
      flush();
      emitFill(sh);
    }
    if (!sh.stroke || !opt.geometry) continue;
    const mm = (sh.width * 25.4) / 72;
    const wide = opt.lineweights && mm > 2.11 ? sh.width * opt.scale : 0;
    const dash = sh.dash?.length ? sh.dash : null;
    const st: Style = {
      layer: layerFor('geometry', sh.layer),
      color: colorOf(sh.strokeRgb),
      lw: opt.lineweights ? lineweightOf(sh.width) : -1,
      wide,
      alpha: sh.strokeAlpha ?? 1,
      dash: dash ? dash.join(' ') : '',
      linetype: dash ? linetypeOf(dash) : '',
      key: '',
    };
    st.key = [st.layer, sh.strokeRgb, st.lw, wide, st.alpha, st.dash].join('|');
    let chains: Chain[] = [];
    for (const sp of linkSubpaths(sh.subpaths)) {
      const ch = chainOf(sp);
      // 길이 0인 선은 선 끝이 둥글거나 네모일 때만 점으로 찍힌다
      if (ch.prims.length || sh.dots) chains.push(ch);
    }
    for (const r of sh.clips ?? []) {
      const next: Chain[] = [];
      for (const ch of chains) {
        if (!ch.prims.length) {
          if (r.inside(ch.x0, ch.y0)) next.push(ch);
        } else for (const q of clipChain(ch, r)) next.push(q);
      }
      chains = next;
    }
    if (!chains.length) continue;
    if (run && run.style.key !== st.key) flush();
    if (!run) run = { style: st, chains };
    else for (const ch of chains) run.chains.push(ch);
  }
  flush();

  const styles = new Map<string, PdfFont>();
  if (opt.text)
    for (const t of page.texts) {
      if (!t.str.trim() || !(t.height > 0)) continue;
      if (t.hidden && !opt.hidden) {
        skipped.invisible++;
        continue;
      }
      let style = 'Standard';
      if (t.font) {
        style = nameOf(`PDF_${t.font.family}${t.font.bold ? ' Bold' : ''}${t.font.italic ? ' Italic' : ''}`);
        styles.set(style, t.font);
      }
      const generation = t.generation ?? 0;
      out.push({
        type: 'TEXT',
        ...base({ layer: layerFor('text', t.layer), color: colorOf(t.rgb), lw: -1, wide: 0, alpha: t.alpha ?? 1, dash: '', linetype: '', key: '' }),
        insert: P3(t.x, t.y),
        height: t.height * opt.scale,
        // 앞뒤로 붙은 %%는 제어 글자로 읽히지 않게 %%%로 쓴다
        text: t.str.replace(/%{2,}/g, (m) => '%%%'.repeat(m.length)),
        rotation: t.rotation + opt.rotation,
        widthFactor: t.widthFactor ?? 1,
        oblique: t.oblique ?? 0,
        style,
        generation,
        halign: 0,
        valign: 0,
      } as Entity);
    }
  return { entities: out, layers: [...used], linetypes, styles: [...styles].map(([name, font]) => ({ name, font })), skipped };
}

const norm = (a: number) => {
  const r = a % (Math.PI * 2);
  return r < 0 ? r + Math.PI * 2 : r;
};

/** 고리가 쪽 전체를 덮는지(1 PDF 단위 안) */
function coversPage(l: readonly number[], page: PdfPageData): boolean {
  if (l.length !== 8) return false;
  const near = (x: number, y: number, qx: number, qy: number) => (qx ? x >= page.originX + page.width - 1 : x <= page.originX + 1) && (qy ? y >= page.originY + page.height - 1 : y <= page.originY + 1);
  return [0, 1, 2, 3].every((q) => [0, 2, 4, 6].some((i) => near(l[i]!, l[i + 1]!, q & 1, q >> 1)));
}

/** 그려진 차례로 이어지는(앞 끝 = 다음 시작) 같은 꼴의 선·호 사슬을 하나로 잇는다. 시작으로 돌아오면 닫는다 */
function joinChains(list: { chain: Chain; style: Style }[]): { chain: Chain; style: Style }[] {
  const out: { chain: Chain; style: Style }[] = [];
  let own = false;
  const plain = (c: Chain) => !c.closed && c.prims.length > 0 && !c.prims.some((p) => p.k === 'C');
  for (const g of list) {
    const last = out[out.length - 1];
    if (last && last.style === g.style && plain(g.chain) && (own ? !last.chain.closed : plain(last.chain))) {
      const e = last.chain.prims[last.chain.prims.length - 1]!;
      if (Math.abs(e.x - g.chain.x0) <= 1e-3 && Math.abs(e.y - g.chain.y0) <= 1e-3) {
        if (!own) {
          last.chain = { ...last.chain, prims: last.chain.prims.slice() };
          own = true;
        }
        for (const p of g.chain.prims) last.chain.prims.push(p);
        const q = last.chain.prims[last.chain.prims.length - 1]!;
        if (last.chain.prims.length > 2 && Math.abs(q.x - last.chain.x0) <= 1e-3 && Math.abs(q.y - last.chain.y0) <= 1e-3) last.chain.closed = true;
        continue;
      }
    }
    own = false;
    out.push({ chain: g.chain, style: g.style });
  }
  return out;
}

/** 같은 길이로 볼 수 있는지(대시 추정) */
const same = (a: number, b: number) => Math.abs(a - b) <= 0.05 + 0.03 * Math.max(a, b);

/**
 * 한 직선 위에 차례로 늘어선 짧은 선(과 점)들을 점선 하나로 읽는다. 선·틈 한 쌍~세 쌍이 두 번 넘게 되풀이되어야 하고, 되풀이가 깨지는
 * 자리에서 끊는다(같은 줄에 이어 그린 다른 점선 · 실선은 따로다). 양 끝의 선은 길이가 달라도 되지만 무늬의 선보다 훨씬 길면 다른 선이다.
 * 되풀이가 없으면 받은 그대로 둔다
 */
function inferDashes(chains: Chain[]): { chain: Chain; dash?: number[] }[] {
  const out: { chain: Chain; dash?: number[] }[] = [];
  const single = (c: Chain) => !c.prims.length || (c.prims.length === 1 && c.prims[0]!.k === 'L');
  const endOf = (c: Chain): [number, number] => (c.prims.length ? [c.prims[0]!.x, c.prims[0]!.y] : [c.x0, c.y0]);
  for (let i = 0; i < chains.length; ) {
    const a = chains[i]!;
    const d: number[] = [];
    const g: number[] = [];
    // 되풀이가 이어진 조각 수와 그 쌍의 수
    let good = 0;
    let by = 0;
    const next = chains[i + 1];
    if (single(a) && next && single(next)) {
      const [ax, ay] = endOf(next);
      const L = Math.hypot(ax - a.x0, ay - a.y0);
      const ux = (ax - a.x0) / L;
      const uy = (ay - a.y0) / L;
      const along = (x: number, y: number) => (x - a.x0) * ux + (y - a.y0) * uy;
      // 방향은 첫 두 조각에서 정하므로 멀어질수록 좌표 반올림이 커진다
      const near = (x: number, y: number) => Math.abs((x - a.x0) * uy - (y - a.y0) * ux) <= PAPER_TOL * Math.max(1, along(x, y) / L);
      let end = along(...endOf(a));
      if (L > 0 && end >= 0 && near(...endOf(a))) {
        d.push(end);
        let open = [1, 2, 3];
        for (let j = i + 1; j < chains.length; j++) {
          const b = chains[j]!;
          if (!single(b)) break;
          const s0 = along(b.x0, b.y0);
          const [ex, ey] = endOf(b);
          const s1 = along(ex, ey);
          if (s0 - end <= PAPER_TOL || s1 < s0 || !near(b.x0, b.y0) || !near(ex, ey)) break;
          g.push(s0 - end);
          d.push(s1 - s0);
          end = s1;
          // 새 틈과, 이제 가운데가 된 앞의 선이 한 되풀이 앞과 같은지
          const k = g.length - 1;
          open = open.filter((p) => (k < p || same(g[k]!, g[k - p]!)) && (k - p < 1 || same(d[k]!, d[k - p]!)));
          if (!open.length) break;
          const p = open.find((q) => g.length >= 2 * q && Math.max(d[0]!, d[k + 1]!) <= 0.05 + 2 * d.slice(1, q + 1).reduce((m, v) => Math.max(m, v), 0));
          if (!p) continue;
          good = d.length;
          by = p;
        }
      }
    }
    if (!good) {
      out.push({ chain: a });
      i++;
      continue;
    }
    const [x, y] = endOf(chains[i + good - 1]!);
    out.push({ chain: { x0: a.x0, y0: a.y0, prims: [{ k: 'L', x, y }], closed: false }, dash: period(d.slice(0, good), g.slice(0, good - 1), by) });
    i += good;
  }
  return out;
}

/** 선 길이 d와 틈 g의 되풀이(선·틈 p쌍)의 평균 */
function period(d: readonly number[], g: readonly number[], p: number): number[] {
  const sum = new Array<number>(p * 2).fill(0);
  const cnt = new Array<number>(p * 2).fill(0);
  for (let i = 0; i < g.length; i++) {
    // 양 끝의 선은 길이가 달라질 수 있어 평균에 넣지 않는다
    if (i > 0) {
      sum[(i % p) * 2]! += d[i]!;
      cnt[(i % p) * 2]!++;
    }
    sum[(i % p) * 2 + 1]! += g[i]!;
    cnt[(i % p) * 2 + 1]!++;
  }
  const v = sum.map((x, i) => x / Math.max(1, cnt[i]!));
  // 가장 긴 선에서 시작하는 무늬로
  let k = 0;
  for (let i = 1; i < p; i++) if (v[i * 2]! > v[k * 2]!) k = i;
  return [...v.slice(k * 2), ...v.slice(0, k * 2)].map((x) => (x < 0.05 ? 0 : x));
}

/** 새 도면층(없는 것만) */
export function pdfLayerRecords(doc: CadDocument, names: string[], newHandle: () => string): Layer[] {
  const out: Layer[] = [];
  for (const n of names) {
    if (doc.layers.has(n.toUpperCase())) continue;
    out.push({ name: n, handle: newHandle(), flags: 0, color: { aci: 7 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer);
  }
  return out;
}

const FILES: Record<string, string> = { Arial: 'arial.ttf', 'Times New Roman': 'times.ttf', 'Courier New': 'cour.ttf', '맑은 고딕': 'malgun.ttf' };

/** 새 문자 스타일과 선종류(없는 것만) */
export function pdfStyleRecords(doc: CadDocument, styles: PdfImportResult['styles'], newHandle: () => string): TextStyle[] {
  const out: TextStyle[] = [];
  for (const { name, font } of styles) {
    if (doc.textStyles.has(tableKey(name))) continue;
    // 확장 데이터 1071: 굵게 0x2000000 · 기울임 0x1000000 · 가변 폭 스위스 34
    const fontFlags = 34 | (font.bold ? 0x2000000 : 0) | (font.italic ? 0x1000000 : 0);
    const file = FILES[font.family] ?? `${font.family}.ttf`;
    out.push({
      name,
      handle: newHandle(),
      flags: 0,
      height: 0,
      widthFactor: 1,
      oblique: 0,
      generation: 0,
      lastHeight: 2.5,
      font: file,
      bigFont: '',
      fontFamily: font.family,
      fontFlags,
      xdata: [
        {
          app: 'ACAD',
          items: [
            { code: 1000, value: font.family },
            { code: 1071, value: fontFlags },
          ],
        },
      ],
    });
  }
  return out;
}

export function pdfLinetypeRecords(doc: CadDocument, list: PdfImportResult['linetypes'], newHandle: () => string): Linetype[] {
  return list
    .filter((l) => !doc.linetypes.has(tableKey(l.name)))
    .map((l) => ({
      name: l.name,
      handle: newHandle(),
      flags: 0,
      description: 'PDF Import',
      patternLength: l.dashes.reduce((a, b) => a + Math.abs(b), 0),
      elements: l.dashes.map((length) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } })),
    }));
}
