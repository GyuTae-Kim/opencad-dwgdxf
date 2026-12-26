/**
 * 모형 공간 하나에 늘어놓은 도면들을 찾는다(797차): 테두리마다 한 장이고, 용지 · 축척 · 표제란의 번호와 이름을 함께 준다. 워커에서 돌고 화면을 모른다.
 *
 * AutoCAD에서 찾지 못한 기능이라 모두 정한 것이고, 답은 짐작이다. 그래서 테두리로 본 까닭을 함께 주고, 모르는 것은 sure가 거짓이다: 창이 묻는다.
 *  - 테두리는 네 변이 다 있는 네모다(titleplane.ts). 블록 안의 것과 돌려 놓은 것도 본다. 네 변이 끊긴 틀은 표제란 블록이 덮는 자리로 짐작한다
 *  - 까닭: 안에 표제란이 있음(title) · 규격 용지에 딱 맞음(paper) · 재단선과 도곽의 겹 네모(border) · 크기가 같은 테두리가 또 있음(twin)
 *  - 표제란이 저마다 든 네모가 둘 넘게 든 네모는 묶음을 두른 것이다. 테두리 안의 네모는 표나 상세다
 *  - 표제란이 없는 네모는 표제란이 있는 테두리와 크기가 같거나, 규격 용지에 딱 맞는 겹 네모일 때만 테두리로 본다. 용지에 맞기만 하거나 한 변만 같으면 모르는 것으로 두고 묻는다. 크기의 비만
 *    비슷한 것은 버린다
 *  - 사람이 집은 테두리(798차)는 그대로 도면이고, 그것과 겹치는 찾은 테두리는 뺀다
 *  - 일의 양: 객체를 몇 번 훑고, 네모를 찾는 데 곧은 선의 수와 글자 크기의 갈래 수의 곱, 네모끼리 견주는 데 용지와 비가 비슷한 네모의 수의 제곱
 */
import type { CadDocument, Vec2 } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { PAPERS } from '../../app/papers';
import type { TitleMap } from './drawntitle';
import { type Rect, type Word, Plane, SheetInk, areaOf, holds, inRect } from './titleplane';
import { NAMES, NUMBERS, SCALES, bareTag, scalesIn } from './titletags';
import { type TitleRow, readTitles } from './titles';

export type SheetWhy = 'title' | 'paper' | 'border' | 'twin' | 'hand';

/** 사람이 집은 테두리(798차). 귀는 왼쪽 아래부터 반시계 */
export interface HandFrame {
  corners: [Vec2, Vec2, Vec2, Vec2];
  /** 세 귀로 집어 글이 서는 방향까지 정했다. 아니면 안의 글을 따른다 */
  turned: boolean;
}

export interface SheetPaper {
  /** 용지 목록의 열쇠(A1). 규격이 아니면 빈 글 */
  key: string;
  /** 놓인 방향 그대로의 크기(mm) */
  w: number;
  h: number;
}

/** 모형에 든 도면 한 장 */
export interface ModelSheet {
  /** 테두리의 네 귀: 글이 바로 서게 놓았을 때의 왼쪽 아래부터 반시계로 */
  corners: [Vec2, Vec2, Vec2, Vec2];
  /** 글이 바로 서는 방향(라디안) */
  turn: number;
  /** 도면 단위의 너비와 높이 */
  w: number;
  h: number;
  paper: SheetPaper;
  /** 용지 1 mm가 몇 도면 단위인지 */
  per: number;
  /** 축척의 분모(1/100이면 100) */
  denom: number;
  why: SheetWhy[];
  /** 거짓이면 표나 상세의 네모일 수도 있다 */
  sure: boolean;
  /** 표제란에 적힌 것. 없으면 빈 글 */
  number: string;
  name: string;
  /** 표제란의 줄(readTitles의 handle) */
  title: string | null;
  /** 집은 것이면 집은 차례 */
  hand?: number;
}

export interface ModelSheets {
  sheets: ModelSheet[];
  /** 표제란은 읽었으나 테두리를 찾지 못한 것 */
  bare: { number: string; name: string; at: Vec2 }[];
  /** 놓여 있지만 파일이 없어 안을 보지 못한 외부 참조의 이름 */
  unseen: string[];
}

/** 표제란 하나와 그 자리(돌린 평면의) */
interface Title {
  row: TitleRow;
  number: string;
  name: string;
  scales: number[];
  words: Word[];
  /** 글이 선 방향 */
  dir: number;
  /** 가장 작은 글자의 높이 */
  h: number;
}

const HALF = Math.PI / 2;
/** 흔한 축척. 앞의 것이 더 흔하다 */
const COMMON = [1, 10, 20, 50, 100, 200, 500, 1000, 5, 30, 60, 300, 600, 1200, 2000, 5000];
const NICE = [...COMMON, 2, 2.5, 3, 4, 6, 8, 15, 25, 40, 75, 80, 120, 125, 150, 250, 400, 750, 800, 1500, 2500, 3000, 6000, 10000, 20000, 25000, 50000];
/** 인치 용지에서만 쓰는 축척(1/4" = 1'-0"는 1/48) */
const INCHES = [...COMMON, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 384, 120, 240, 360, 480, 720];
const LISTED = PAPERS.flatMap((p) => (/^(?:A\d|ANSI|ARCH|TABLOID|LETTER)/.test(p.key) ? [{ ...p, inch: !/^A\d/.test(p.key) }] : []));
const one = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** 종이 한 장의 긴 변이 표제란의 글자 높이의 몇 배까지인지: A1에 2 mm 글자. 정한 것이다 */
const SHEET = 420;

// --- 용지와 축척 ---------------------------------------------------------------------

/** 도면 단위의 후보: 1 mm가 몇 단위인지. INSUNITS를 정한 도면이면 그것만 */
function units(doc: CadDocument): number[] {
  const u = Number(doc.header.get('$INSUNITS') ?? 0);
  const own = ({ 1: 1 / 25.4, 2: 1 / 304.8, 4: 1, 5: 0.1, 6: 0.001, 14: 0.01 } as Record<number, number>)[u];
  // 단위를 미리미터로 두고 미터로 그린 도면이 있어, 정한 것이 먼저이되 나머지도 본다
  return [...new Set([own ?? 1, 1, 0.001, 1 / 25.4])];
}

export interface PaperFit {
  paper: SheetPaper;
  per: number;
  denom: number;
  /** 용지와 크기가 같다. 아니면 도곽이거나 규격이 아니다 */
  exact: boolean;
}

/** 용지와 같은 크기로 보는 어긋남의 몫. A1을 840으로 그린 것까지. 넓히면 묶음 상자가 어쩌다 어느 용지의 어느 축척과 맞는다 */
const EXACT = 0.0015;
/** 규격 용지에 흔한 축척으로 꼭 맞는지 */
const fitsExactly = (w: number, h: number, us: readonly number[]): boolean =>
  us.some((u) => LISTED.some((p) => (p.inch ? INCHES : NICE).some((n) => ((a, b) => Math.abs(w / (n * u) - a) <= EXACT * a && Math.abs(h / (n * u) - b) <= EXACT * b)(...((w >= h ? [p.h, p.w] : [p.w, p.h]) as [number, number])))));

/** 테두리의 크기에 맞는 용지와 축척. told = 표제란에 적힌 축척들, text = 도면 글자의 높이(도면 단위, 모르면 0) */
export function paperOfFrame(w: number, h: number, us: readonly number[], told: readonly number[], text: number): PaperFit {
  let best: (PaperFit & { cost: number }) | null = null;
  us.forEach((u, i) => {
    for (const denom of new Set([...told, ...NICE, ...INCHES])) {
      const per = denom * u;
      const [pw, ph] = [w / per, h / per];
      if (Math.max(pw, ph) > 1700 || Math.max(pw, ph) < 150) continue;
      // 글자가 종이에서 2.5 ~ 3 mm쯤 되는 축척이 그럴듯하다: A1의 1/100과 A3의 1/200은 테두리의 크기가 같다
      const letter = text > 0 ? Math.min(2, Math.abs(Math.log(text / per / 2.7))) : 0;
      const named = told.length ? (told[0] === denom ? -3 : told.includes(denom) ? -2.5 : 0) : 0;
      for (const p of LISTED) {
        if (!told.includes(denom) && !(p.inch ? INCHES : NICE).includes(denom)) continue;
        const [a, b] = w >= h ? [p.h, p.w] : [p.w, p.h];
        const [mx, my] = [a - pw, b - ph];
        const exact = Math.abs(mx) <= EXACT * a && Math.abs(my) <= EXACT * b;
        // 도곽은 용지보다 조금 작다: 철하는 쪽까지 두 여백의 합
        if (!exact && !(mx >= 0 && my >= 0 && mx <= Math.max(48, 0.08 * a) && my <= Math.max(42, 0.08 * b))) continue;
        // 규격 용지는 A가 흔하다
        const cost = (exact ? 0 : 1 + (3 * (mx + my)) / (a + b)) + letter + named + i * 0.6 + (p.inch ? 0.7 : 0) + (told.includes(denom) ? 0 : ((k) => (k < 0 ? 0.6 : k > 7 ? 0.2 : 0))(COMMON.indexOf(denom)));
        if (!best || cost < best.cost) best = { paper: { key: p.key, w: a, h: b }, per, denom, exact, cost };
      }
    }
  });
  if (best) return (({ cost: _, ...fit }: PaperFit & { cost: number }) => fit)(best);
  // 규격이 아니면 테두리가 곧 용지다: 적힌 축척, 아니면 글자의 크기가 그럴듯한 축척
  const fits = (denom: number): boolean => ((l) => l >= 150 && l <= 3000)(Math.max(w, h) / (denom * us[0]!));
  const denom = told.find(fits) ?? NICE.filter(fits).sort((x, y) => (text ? Math.abs(Math.log(text / (x * us[0]!) / 2.7)) - Math.abs(Math.log(text / (y * us[0]!) / 2.7)) : x - y))[0] ?? 1;
  const per = denom * us[0]!;
  return { paper: { key: '', w: w / per, h: h / per }, per, denom, exact: false };
}

// --- 표제란 --------------------------------------------------------------------------

const median = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;

/** 모형에 놓인 표제란들: 속성 블록은 번호의 태그가 있는 것, 없으면 뜻이 넓은 번호와 이름이 다 있는 것, 그것도 없으면 이름이 있는 것 */
function titlesIn(rows: readonly TitleRow[], ink: SheetInk): Title[] {
  const words = new Map<string, Word[]>();
  for (const w of ink.words) words.set(w.at, [...(words.get(w.at) ?? []), w]);
  const own = rows.filter((r) => !r.place && !r.inBlock);
  const drawn = own.filter((r) => r.drawn);
  const blocks = own.filter((r) => !r.drawn);
  const has = (r: TitleRow, rules: readonly RegExp[]): boolean => r.cells.some((c) => rules.some((x) => x.test(bareTag(c.tag))));
  const strict = blocks.filter((r) => has(r, NUMBERS.slice(0, 1)));
  const loose = blocks.filter((r) => has(r, NUMBERS) && has(r, NAMES));
  const picked = strict.length || drawn.length ? strict : loose.length ? loose : blocks.filter((r) => has(r, NAMES.slice(0, 1)));
  return [...picked, ...drawn].flatMap((row): Title[] => {
    // 글로 적은 칸의 자리는 여러 글을 이은 것이다(job.ts expandCell). 값을 비운 속성도 자리는 있다
    const all = row.cells.flatMap((c) => c.at.replace(/^!/, '').split('#')[0]!.split(/[/&=]/).flatMap((k) => words.get(k.replace(/\*\d+$/, '')) ?? []));
    // 틀 블록 하나를 도면마다 놓으면 그 안에 적은 글(칸의 이름, 공사명)은 자리마다 열쇠가 같다: 이 표제란의 자리에 있는 것만(800차)
    const b = row.drawn?.box;
    const at = b ? all.filter((w) => w.x >= b.minX - w.h && w.x <= b.maxX + w.h && w.y >= b.minY - w.h && w.y <= b.maxY + w.h) : all;
    if (!at.length) return [];
    const value = (rules: readonly RegExp[], role: 'number' | 'name' | 'scale'): string => one((row.drawn ? row.cells.find((c) => c.role === role) : rules.map((x) => row.cells.find((c) => x.test(bareTag(c.tag)))).find(Boolean))?.value ?? '');
    return [{ row, number: value(NUMBERS, 'number'), name: value(NAMES, 'name'), scales: scalesIn(value(SCALES, 'scale')), words: at, dir: at[0]!.dir, h: at.reduce((m, w) => Math.min(m, w.h), Infinity) }];
  });
}

// --- 테두리 --------------------------------------------------------------------------

interface Frame {
  plane: Plane;
  rect: Rect;
  why: Set<SheetWhy>;
  sure: boolean;
  titles: Title[];
  fit: PaperFit;
}
const [wide, tall] = [(r: Rect): number => r[2] - r[0], (r: Rect): number => r[3] - r[1]];
const long = (r: Rect): number => Math.max(wide(r), tall(r));
const short = (r: Rect): number => Math.min(wide(r), tall(r));
const mid = (r: Rect): [number, number] => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
/** 이 네모의 변에서 어긋나도 되는 만큼 */
const near = (r: Rect): number => 0.0015 * long(r);
const apart = (a: Rect, b: Rect, tol = Math.min(near(a), near(b))): boolean => a[2] <= b[0] + tol || b[2] <= a[0] + tol || a[3] <= b[1] + tol || b[3] <= a[1] + tol;
/** 크기가 같은지. 가로와 세로로 놓은 것은 다르다 */
const alike = (a: Rect, b: Rect): boolean => Math.abs(wide(a) / wide(b) - 1) < 0.003 && Math.abs(tall(a) / tall(b) - 1) < 0.003;
/** 바깥 네모와 안쪽 네모가 재단선과 도곽인지: 네 쪽의 틈이 모두 있고 좁다 */
const lined = (o: Rect, i: Rect): boolean => ((gaps) => gaps.every((g) => g > 0.002 * long(o) && g < 0.075 * long(o)))([i[0] - o[0], i[1] - o[1], o[2] - i[2], o[3] - i[3]]);

/** 평면 하나에서 테두리를 고른다 */
class Picker {
  private readonly boxes: Map<Title, { box: Rect; x: number; y: number }>;
  constructor(
    readonly plane: Plane,
    readonly rects: readonly Rect[],
    readonly titles: readonly Title[],
    readonly us: readonly number[],
    readonly text: number,
    /** 표제란 블록이 덮는 점들 */
    private readonly points: ReadonlyMap<string, readonly Vec2[]>,
  ) {
    this.boxes = new Map(
      titles.map((t) => {
        const at = t.words.map((w) => plane.to(w.x, w.y));
        const box: Rect = [Infinity, Infinity, -Infinity, -Infinity];
        for (const p of at) [box[0], box[1], box[2], box[3]] = [Math.min(box[0], p.x), Math.min(box[1], p.y), Math.max(box[2], p.x), Math.max(box[3], p.y)];
        return [t, { box, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 }];
      }),
    );
  }
  /** 글자의 크기는 테두리 안의 글에서: 축척이 다른 도면이 섞여 있다 */
  fit = (r: Rect, titles: readonly Title[]): PaperFit => paperOfFrame(wide(r), tall(r), this.us, titles.flatMap((t) => t.scales), median(this.plane.within(r).map((s) => s.w.h)) || this.text);
  inside = (r: Rect, t: Title): boolean => ((b) => inRect(r, b.x, b.y))(this.boxes.get(t)!);

  /** 그 표제란의 테두리로 볼 만한 네모인지: 표제란만 두른 칸이 아니고, 종이로 볼 만큼 크다 */
  private roomy(r: Rect, own: readonly Title[]): boolean {
    const h = own.reduce((m, t) => Math.min(m, t.h), Infinity);
    const box = this.boxes.get(own[0]!)!.box;
    return short(r) >= 45 * h && areaOf(r) >= 2 * areaOf(box) && long(r) <= 5 * short(r);
  }
  private why(r: Rect): Set<SheetWhy> {
    const out = new Set<SheetWhy>();
    if (fitsExactly(wide(r), tall(r), this.us)) out.add('paper');
    if (this.rects.some((x) => x !== r && lined(r, x))) out.add('border');
    return out;
  }
  private score(r: Rect, own: readonly Title[]): number {
    const w = this.why(r);
    const k = long(r) / short(r);
    // 다른 표제란을 두른 같은 크기의 네모
    const twin = this.rects.some((x) => x !== r && alike(x, r) && apart(x, r) && this.titles.some((t) => !own.includes(t) && this.inside(x, t)));
    // 표제란이 든 네모와 크기가 같은 네모가 곁에 또 있으면 둘을 함께 두른 것이다(A4 두 장은 A3와 크기가 같다)
    const pair = this.rects.some((x) => x !== r && holds(r, x, near(x)) && areaOf(x) < 0.7 * areaOf(r) && own.every((t) => this.inside(x, t)) && this.roomy(x, own) && this.rects.some((y) => alike(x, y) && apart(x, y) && holds(r, y, near(y))));
    // 표제란 블록에 함께 든 틀이다
    const framed = own.some((t) => ((q) => !!q && q.every((v, i) => Math.abs(v - r[i]!) <= near(r)))(this.span(t)));
    return (framed ? 2 : 0) + (w.has('paper') ? 3 : 0) + (w.has('border') ? 2 : 0) + (twin ? 2 : 0) + (k > 1.36 && k < 1.48 ? 1 : 0) - (pair ? 6 : 0);
  }

  /** 네 변이 끊긴 틀(모서리 표시뿐인 것)이 든 표제란 블록이 덮는 자리. 종이로 볼 수 없으면 null */
  span(t: Title): Rect | null {
    const r: Rect = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of (t.row.drawn ? null : this.points.get(t.row.handle)) ?? []) {
      const { x, y } = this.plane.to(p.x, p.y);
      [r[0], r[1], r[2], r[3]] = [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)];
    }
    const k = long(r) / short(r);
    return short(r) >= 45 * t.h && k > 1.2 && k < 1.75 ? r : null;
  }

  /** 그 네모가 이 표제란의 도면 안일 수 있는지 */
  reach(t: Title, tops: readonly string[], r: Rect, known: boolean): boolean {
    const own = tops.flatMap((h) => this.points.get(h) ?? []);
    const box: Rect = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of [...own, ...t.words]) {
      const { x, y } = this.plane.to(p.x, p.y);
      [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    }
    // 모서리 표시든 표제란 칸이든 그 블록이 종이만큼 크면 그것이 이 도면이다
    if (short(box) >= 45 * t.h) return holds(box, r, near(r));
    // 표제란이 있는 테두리와 크기가 같은 것은 곁에 놓인 표지다
    if (known) return false;
    const all: Rect = [Math.min(box[0], r[0]), Math.min(box[1], r[1]), Math.max(box[2], r[2]), Math.max(box[3], r[3])];
    return long(all) <= SHEET * t.h;
  }

  /** 표제란마다 테두리를 고른다 */
  titled(): Frame[] {
    const out: Frame[] = [];
    const rest = new Set(this.titles);
    const go = (list: readonly Title[], rects: readonly Rect[]): void => {
      for (const f of rects) {
        const own = list.filter((t) => rest.has(t) && this.inside(f, t));
        if (!own.length || !this.roomy(f, own)) continue;
        const within = rects.filter((x) => x !== f && holds(f, x, near(x)) && areaOf(x) < 0.97 * areaOf(f));
        const kids: Rect[] = [];
        for (const x of within) {
          const t = own.filter((o) => this.inside(x, o));
          // 도면 귀퉁이의 번호 칸이나 표제란만 두른 칸은 종이로 볼 만큼 크지 않다
          if (t.length && t.length < own.length && this.roomy(x, t) && kids.every((k) => apart(k, x))) kids.push(x);
        }
        if (kids.length > 1) {
          go(own, within);
          continue;
        }
        // 번호가 다르거나, 번호와 이름을 다 갖춘 표제란이 여럿인데 저마다의 네모가 없으면 묶음을 두른 것이다. 재단선과 도곽이 있을 때만 한 장으로 본다
        const full = own.filter((t) => t.number && t.name).length;
        if ((new Set(own.flatMap((t) => (t.number ? [t.number] : []))).size > 1 || full > 1) && !this.why(f).has('border')) continue;
        // 같은 표제란을 두른 네모들 가운데 가장 그럴듯한 것. 같으면 바깥 것
        const same = [f, ...within.filter((x) => own.every((t) => this.inside(x, t)) && this.roomy(x, own))];
        let [best, top] = [f, -1];
        for (const x of same) if (this.score(x, own) > top) [best, top] = [x, this.score(x, own)];
        for (const t of own) rest.delete(t);
        // 비만 비슷한 네모(도면 하나만 남은 묶음 상자)보다는 표제란 블록이 덮는 자리다
        const span = own.length === 1 && top < 2 ? this.span(own[0]!) : null;
        if (span && areaOf(span) < 0.95 * areaOf(best) && fitsExactly(wide(span), tall(span), this.us)) best = span;
        out.push({ plane: this.plane, rect: best, why: new Set<SheetWhy>(['title', ...this.why(best)]), sure: true, titles: own, fit: this.fit(best, own) });
      }
    };
    go(this.titles, this.rects);
    return out;
  }
}

/** 네모의 네 귀를 글이 바로 서는 방향으로 */
function cornersOf(plane: Plane, r: Rect, q: number): ModelSheet['corners'] {
  const all = ([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]] as const).map(([x, y]) => plane.from(x, y));
  return [0, 1, 2, 3].map((i) => all[(i + q) % 4]!) as ModelSheet['corners'];
}
const inCorners = (c: readonly Vec2[], p: Vec2): boolean => c.every((a, i) => ((b) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0)(c[(i + 1) % 4]!));

/** 모형의 도면들. 위에서 아래로, 왼쪽에서 오른쪽으로. hand = 사람이 집은 테두리들: 그것과 겹치는, 찾은 테두리는 뺀다 */
export function findSheets(doc: CadDocument, maps: readonly TitleMap[] = [], rows: readonly TitleRow[] = readTitles(doc, maps).rows, hand: readonly HandFrame[] = []): ModelSheets {
  const ink = new SheetInk(doc, MODEL_SPACE, new Map());
  const us = units(doc);
  const titles = titlesIn(rows, ink);
  const found: Frame[] = [];
  const mod = (d: number): number => ((t) => (HALF - t < 0.003 || t < 0.003 ? 0 : t))(d - Math.floor(d / HALF) * HALF);
  const turns: number[] = [];
  for (const t of [...titles.map((x) => mod(x.dir)), 0]) if (!turns.some((o) => Math.abs(o - t) < 0.003)) turns.push(t);
  const text = median(ink.words.map((w) => w.h));
  // 글로 적은 표제란은 그 글이 든 것들이다: 틀이 블록이고 값만 밖에 적은 것이 있다
  const tops = (t: Title): readonly string[] => t.row.drawn?.handles ?? [t.row.handle];
  const points = ink.pointsOf(new Set(titles.flatMap(tops)));
  const planes: { p: Picker; rects: Rect[] }[] = [];
  for (const turn of turns) {
    const own = titles.filter((t) => Math.abs(mod(t.dir) - turn) < 0.003);
    const plane = new Plane(ink.words, ink.segments(), turn);
    // 축척이 다른 도면이 섞여 있으면 글자의 크기도, 어긋나도 되는 만큼도 다르다: 크기의 갈래마다 찾는다
    const sizes: number[] = [];
    for (const h of own.map((t) => t.h).sort((a, b) => a - b)) if (!sizes.length || h > 1.6 * sizes.at(-1)!) sizes.push(h);
    if (!sizes.length) sizes.push(text || plane.sets.reduce((m, s) => Math.max(m, Math.abs(s.x), Math.abs(s.y)), 1) / 2000);
    const at = own.map((t) => plane.to(t.words[0]!.x, t.words[0]!.y));
    // 표제란이 없는 네모는 용지처럼 생긴 것만 본다: 방과 가구의 네모가 수천이다
    const paper = (r: Rect): boolean => ((k) => k > 1.2 && k < 1.75)(long(r) / short(r));
    const keep = (r: Rect): boolean => paper(r) || (own.length > 0 && long(r) < 3 * short(r)) || at.some((p) => inRect(r, p.x, p.y));
    const rects: Rect[] = [];
    // 찾은 네모의 끝은 옆 변의 끝이라 조금 넘거나 모자란다: 변마다 거기에 그린 선의 자리로 맞춘다
    for (const h of sizes) for (const r of plane.divided(plane.frames(40 * h, 0.25 * h, keep, true), 40 * h, 0.25 * h, keep).map((x) => plane.snapped(x, near(x)))) if (!rects.some((o) => o.every((v, i) => Math.abs(v - r[i]!) <= near(o)))) rects.push(r);
    rects.sort((a, b) => areaOf(b) - areaOf(a));
    planes.push({ p: new Picker(plane, rects, own, us, text, points), rects });
  }
  for (const { p } of planes) found.push(...p.titled());
  // 네 변을 찾지 못한 표제란: 그 블록이 덮는 자리가 용지처럼 생겼으면 그것이다
  const done = new Set(found.flatMap((f) => f.titles));
  const bare: Title[] = [];
  for (const { p } of planes)
    for (const t of p.titles) {
      if (done.has(t)) continue;
      const r = p.span(t);
      if (r && !found.some((f) => f.plane === p.plane && !apart(f.rect, r))) found.push({ plane: p.plane, rect: r, why: new Set(['title']), sure: true, titles: [t], fit: p.fit(r, [t]) });
      else bare.push(t);
    }
  // 표제란이 없는 테두리: 표지 · 빈 장
  const taken = found.map((f) => cornersOf(f.plane, f.rect, 0));
  const lone: Frame[] = [];
  /**
   * 테두리를 찾지 못한 표제란의 도면 안일 수 있는 네모인지(800차): 용지 비의 겹 네모로 그린 상세가 모서리 표시뿐인 틀 안에 있으면, 규격 용지에 꼭 맞아 확실한 도면으로 보였다. 표제란이 든
   * 블록이 덮는 자리 안이거나, 그런 블록이 없으면 표제란의 글과 함께 종이 한 장에 들 만큼 가깝다
   */
  const within = (p: Picker, r: Rect, known: boolean): boolean => bare.some((t) => p.reach(t, tops(t), r, known));
  for (const { p, rects } of planes) {
    // 세로로 놓은 표지처럼 방향만 다른 것도 같은 용지다
    const twin = (r: Rect): Frame | undefined => found.find((f) => f.plane === p.plane && (alike(f.rect, r) || alike([0, 0, tall(f.rect), wide(f.rect)], r)));
    const size = (r: Rect): boolean => !!twin(r);
    // 길이만 늘인 용지: 한 변이 표제란이 있는 테두리와 같고 그만큼은 크다
    const part = (r: Rect): boolean => found.some(({ plane, rect: f }) => plane === p.plane && short(r) >= 0.997 * short(f) && [wide(f), tall(f)].some((v) => [wide(r), tall(r)].some((o) => Math.abs(o / v - 1) < 0.003)));
    const free = rects.filter((r) => {
      const c = cornersOf(p.plane, r, 0);
      const center = p.plane.from(...mid(r));
      return !taken.some((o) => inCorners(o, center) || inCorners(c, { x: (o[0].x + o[2].x) / 2, y: (o[0].y + o[2].y) / 2 }));
    });
    const facts = free.map((r) => ({ r, exact: fitsExactly(wide(r), tall(r), us), border: free.some((x) => x !== r && lined(r, x)), known: size(r), part: part(r) })).filter((x) => x.known || x.exact || x.border || x.part);
    const kept: Rect[] = [];
    for (const x of facts) {
      if (kept.some((k) => !apart(k, x.r))) continue;
      const inner = facts.filter((o) => o !== x && holds(x.r, o.r, near(o.r)) && !lined(x.r, o.r) && (o.known || o.exact));
      // 테두리 둘 넘게를 두른 네모는 묶음이다
      if (inner.some((a) => inner.some((b) => apart(a.r, b.r)))) continue;
      const twins = facts.filter((o) => o !== x && alike(o.r, x.r) && apart(o.r, x.r)).length;
      const n = +x.exact + +x.border + +(twins > 0);
      // 겹 네모이기만 한 것은 표일 때가 많다. 규격 용지에 꼭 맞는 것은 묻는다
      if (!x.known && n < 2 && !(x.exact || x.part || !found.length)) continue;
      kept.push(x.r);
      lone.push({ plane: p.plane, rect: x.r, why: new Set<SheetWhy>([...(x.exact ? ['paper' as const] : []), ...(x.border ? ['border' as const] : []), ...(x.known || twins ? ['twin' as const] : [])]), sure: (x.known || n > 1) && !within(p, x.r, x.known), titles: [], fit: ((f) => (f ? (alike(f.rect, x.r) ? f.fit : { ...f.fit, paper: { ...f.fit.paper, w: f.fit.paper.h, h: f.fit.paper.w } }) : p.fit(x.r, [])))(twin(x.r)) });
    }
  }
  const sheets = [...found, ...lone].map((f): ModelSheet => {
    const { plane, rect, fit } = f;
    // 글이 바로 서는 방향: 표제란의 글, 없으면 안에서 가장 많은 글
    const n = [0, 0, 0, 0];
    for (const s of plane.within(rect)) if (s.q >= 0) n[s.q]!++;
    const q = f.titles.length ? Math.round((f.titles[0]!.dir - plane.turn) / HALF) & 3 : n.reduce((m, v, i) => (v > n[m]! ? i : m), 0);
    const flat = q % 2 === 1;
    const t = f.titles.find((x) => x.number) ?? f.titles[0];
    const twin = found.some((o) => o !== f && o.plane === plane && alike(o.rect, rect));
    return {
      corners: cornersOf(plane, rect, q),
      turn: plane.turn + q * HALF,
      w: flat ? tall(rect) : wide(rect),
      h: flat ? wide(rect) : tall(rect),
      paper: flat ? { ...fit.paper, w: fit.paper.h, h: fit.paper.w } : fit.paper,
      per: fit.per,
      denom: fit.denom,
      why: (['title', 'paper', 'border', 'twin'] as const).filter((k) => f.why.has(k) || (k === 'twin' && twin)),
      sure: f.sure,
      number: t?.number ?? '',
      name: t?.name ?? '',
      title: t?.row.handle ?? null,
    };
  });
  const hands = hand.map((f, i) => handSheet(f, i, titles, ink.words, us, text));
  const held = new Set(hands.flatMap((h) => h.own));
  const free = sheets.filter((s) => !hands.some(({ sheet: h, own }) => own.some((t) => t.row.handle === s.title) || inCorners(h.corners, middleOf(s.corners)) || inCorners(s.corners, middleOf(h.corners))));
  const placed = new Set((doc.blocks.get(MODEL_SPACE)?.entities ?? []).flatMap((e) => (e.type === 'INSERT' ? [tableKey(e.block)] : [])));
  return {
    sheets: inOrder([...free, ...hands.map((h) => h.sheet)]),
    bare: bare.filter((t) => !held.has(t)).map((t) => ({ number: t.number, name: t.name, at: { x: t.words[0]!.x, y: t.words[0]!.y } })),
    unseen: [...doc.blocks].flatMap(([k, b]) => (b.flags & 4 && placed.has(k) ? [b.name] : [])),
  };
}

// --- 집은 테두리(798차) -----------------------------------------------------------------

const middleOf = (c: readonly Vec2[]): Vec2 => ({ x: (c[0]!.x + c[2]!.x) / 2, y: (c[0]!.y + c[2]!.y) / 2 });
const angle = (a: Vec2, b: Vec2): number => Math.atan2(b.y - a.y, b.x - a.x);
const insideOf = (c: readonly Vec2[], t: Title): boolean => inCorners(c, middleOfWords(t));
const middleOfWords = (t: Title): Vec2 => ({ x: t.words.reduce((s, w) => s + w.x, 0) / t.words.length, y: t.words.reduce((s, w) => s + w.y, 0) / t.words.length });

/** 집은 네모를 도면 한 장으로: 용지 · 축척 · 번호는 찾은 것과 같은 셈으로 안의 글에서 짐작한다 */
function handSheet(f: HandFrame, i: number, titles: readonly Title[], words: readonly Word[], us: readonly number[], text: number): { sheet: ModelSheet; own: Title[] } {
  const own = titles.filter((t) => insideOf(f.corners, t));
  const inside = words.filter((w) => inCorners(f.corners, w));
  const base = angle(f.corners[0], f.corners[1]);
  const quarter = (dir: number): number => ((k) => (Math.abs(k - Math.round(k)) < 0.03 ? Math.round(k) & 3 : -1))((dir - base) / HALF);
  const n = [0, 0, 0, 0];
  for (const w of inside) if (quarter(w.dir) >= 0) n[quarter(w.dir)]!++;
  const q = f.turned ? 0 : own.length ? Math.max(0, quarter(own[0]!.dir)) : n.reduce((m, v, k) => (v > n[m]! ? k : m), 0);
  const corners = [0, 1, 2, 3].map((k) => f.corners[(k + q) % 4]!) as ModelSheet['corners'];
  const [w, h] = [Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y), Math.hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y)];
  const fit = paperOfFrame(w, h, us, own.flatMap((t) => t.scales), median(inside.map((x) => x.h)) || text);
  const t = own.find((x) => x.number) ?? own[0];
  return { sheet: { corners, turn: angle(corners[0], corners[1]), w, h, paper: fit.paper, per: fit.per, denom: fit.denom, why: ['hand', ...(own.length ? ['title' as const] : []), ...(fitsExactly(w, h, us) ? ['paper' as const] : [])], sure: true, number: t?.number ?? '', name: t?.name ?? '', title: t?.row.handle ?? null, hand: i }, own };
}

/**
 * 집은 테두리와 같은 틀이 놓인 다른 자리들. known = 이미 있는 테두리들.
 *  - 변에 놓인 선이 두 변 넘게 있으면 그 선들의 길이와 놓인 꼴이 같은 데를 찾는다(옮기고 돌린 것까지. 크기는 같아야 한다)
 *  - 변에 선이 없거나 그렇게 찾은 것이 없으면, 안에 든 것과 같은 표제란에서 같은 만큼 떨어진 자리다(글자 크기의 비만큼 키운 것까지)
 *  - 일의 양: 선을 열 번쯤 훑고, 드문 길이의 선과 길이가 같은 선마다 변의 선 예순넷까지
 */
export function likeFrames(doc: CadDocument, maps: readonly TitleMap[], frame: HandFrame, known: readonly (readonly Vec2[])[]): HandFrame[] {
  const ink = new SheetInk(doc, MODEL_SPACE, new Map());
  const c = frame.corners;
  const size = Math.max(Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y), Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y));
  const tol = 0.002 * size;
  const out: HandFrame[] = [];
  /** r = 얼마나 돌렸나: 돌린 틀은 180도 뒤집어도 같은 꼴일 수 있어, 서는 방향은 안의 글을 따른다 */
  const add = (to: (p: Vec2) => Vec2, r: number): void => {
    const corners = c.map(to) as unknown as HandFrame['corners'];
    const mid = middleOf(corners);
    if (![c, ...known, ...out.map((o) => o.corners)].some((o) => inCorners(o, mid) || inCorners(corners, middleOf(o)))) out.push({ corners, turned: frame.turned && Math.abs(r) < 1e-6 });
  };
  const segs = ink.segments();
  interface Seg { x: number; y: number; l: number; a: number }
  const seg = (i: number): Seg => ({ x: (segs[i]! + segs[i + 2]!) / 2, y: (segs[i + 1]! + segs[i + 3]!) / 2, l: Math.hypot(segs[i + 2]! - segs[i]!, segs[i + 3]! - segs[i + 1]!), a: Math.atan2(segs[i + 3]! - segs[i + 1]!, segs[i + 2]! - segs[i]!) });
  const own: { s: Seg; edge: number }[] = [];
  const cells = new Map<string, Seg[]>();
  const all: Seg[] = [];
  for (let i = 0; i < segs.length; i += 4) {
    const s = seg(i);
    if (!(s.l > 0.004 * size)) continue;
    all.push(s);
    const key = `${Math.round(s.x / tol)} ${Math.round(s.y / tol)}`;
    const cell = cells.get(key);
    if (cell) cell.push(s);
    else cells.set(key, [s]);
    const edge = c.findIndex((a, k) => {
      const b = c[(k + 1) % 4]!;
      const [ux, uy, l] = ((d) => [(b.x - a.x) / d, (b.y - a.y) / d, d] as const)(Math.hypot(b.x - a.x, b.y - a.y));
      return [0, 2].every((o) => ((dx, dy) => Math.abs(dx * uy - dy * ux) <= tol && ((t) => t >= -tol && t <= l + tol)(dx * ux + dy * uy))(segs[i + o]! - a.x, segs[i + o + 1]! - a.y));
    });
    if (edge >= 0) own.push({ s, edge });
  }
  own.sort((a, b) => b.s.l - a.s.l);
  if (new Set(own.map((o) => o.edge)).size > 1) {
    // 견줄 선은 예순넷까지 고루. 맞춰 볼 자리가 가장 적은, 길이가 드문 선에서 시작한다
    const step = Math.ceil(own.length / 64);
    const marks = own.filter((_, i) => i % step === 0).map((o) => o.s);
    const rare = (m: Seg): number => all.reduce((k, s) => k + +(Math.abs(s.l - m.l) <= 0.002 * m.l), 0);
    const f = marks.slice(0, 8).map((m) => ({ m, k: rare(m) })).reduce((a, b) => (b.k < a.k ? b : a)).m;
    const same = (a: number, b: number): boolean => Math.abs(Math.sin(a - b)) < 0.002;
    const has = (x: number, y: number, l: number, a: number): boolean => {
      const [i, j] = [Math.round(x / tol), Math.round(y / tol)];
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (cells.get(`${i + di} ${j + dj}`)?.some((s) => Math.abs(s.l - l) <= tol && same(s.a, a) && Math.hypot(s.x - x, s.y - y) <= tol)) return true;
      return false;
    };
    const turns = all.flatMap((s) => (Math.abs(s.l - f.l) <= Math.min(tol, 0.002 * f.l) ? [0, Math.PI].map((half) => ({ s, r: ((d) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI)))(s.a - f.a + half) })) : []));
    const fits = turns.map(({ s, r }) => {
      const [k, n] = [Math.cos(r), Math.sin(r)];
      const to = (p: Vec2): Vec2 => ({ x: s.x + k * (p.x - f.x) - n * (p.y - f.y), y: s.y + n * (p.x - f.x) + k * (p.y - f.y) });
      return { to, r, n: marks.filter((m) => ((p) => has(p.x, p.y, m.l, m.a + r))(to(m))).length };
    });
    // 토막이 되풀이되는 변은 한 토막 비켜서도 거의 맞는다: 많이 맞는 것부터. 뒤집어 보아도 같은 틀이면 덜 돌린 쪽이다
    // 선만으로 가를 수 없는 두 방향(90도와 −90도)은 안의 글이 함께 돌아간 쪽이다
    const inner = ink.words.filter((w) => inCorners(c, w)).map((w) => w.dir);
    const lean = (to: (p: Vec2) => Vec2, r: number): number => {
      const q = c.map(to);
      return ink.words.reduce((k, w) => k + +(inCorners(q, w) && inner.some((d) => Math.cos(w.dir - d - r) > 0.999)), 0);
    };
    const near = fits.filter((x) => x.n >= 0.9 * marks.length).sort((a, b) => b.n - a.n || Math.abs(a.r) - Math.abs(b.r));
    const level = (a: (typeof near)[number], b: (typeof near)[number]): boolean => a.n === b.n && Math.abs(Math.abs(a.r) - Math.abs(b.r)) < 1e-6;
    for (let i = 0; i < near.length; ) {
      const j = near.findIndex((x, k) => k > i && !level(near[i]!, x));
      const tie = near.slice(i, j < 0 ? near.length : j);
      i += tie.length;
      if (tie.some((x) => x.r * tie[0]!.r < 0)) tie.sort((a, b) => lean(b.to, b.r) - lean(a.to, a.r));
      for (const { to, r } of tie) add(to, r);
    }
  }
  if (out.length) return out;
  const titles = titlesIn(readTitles(doc, maps).rows, ink);
  const mine = titles.find((t) => insideOf(c, t));
  const kind = (t: Title): string => [t.row.drawn ? '' : t.row.block, ...t.row.cells.map((x) => x.tag)].join('\n').toUpperCase();
  const a = mine?.words[0];
  for (const t of mine ? titles : []) {
    const b = t.words[0]!;
    if (t === mine || kind(t) !== kind(mine!)) continue;
    const [z, r] = [b.h / a!.h, b.dir - a!.dir];
    const [k, n] = [z * Math.cos(r), z * Math.sin(r)];
    add((p) => ({ x: b.x + k * (p.x - a!.x) - n * (p.y - a!.y), y: b.y + n * (p.x - a!.x) + k * (p.y - a!.y) }), 0);
  }
  return out;
}

/** 위에서 아래로, 같은 줄에서는 왼쪽부터. 줄은 첫 장과 높이의 반이 겹치는 것들이다 */
function inOrder(list: ModelSheet[]): ModelSheet[] {
  const box = new Map(list.map((s) => [s, { x: Math.min(...s.corners.map((c) => c.x)), top: Math.max(...s.corners.map((c) => c.y)), low: Math.min(...s.corners.map((c) => c.y)) }]));
  const left = [...list].sort((a, b) => box.get(b)!.top - box.get(a)!.top);
  const out: ModelSheet[] = [];
  while (left.length) {
    const f = box.get(left[0]!)!;
    const row = left.filter((s) => ((b) => Math.min(b.top, f.top) - Math.max(b.low, f.low) > 0.5 * Math.min(b.top - b.low, f.top - f.low))(box.get(s)!));
    for (const s of row.sort((a, b) => box.get(a)!.x - box.get(b)!.x)) out.push(s);
    for (const s of row) left.splice(left.indexOf(s), 1);
  }
  return out;
}
