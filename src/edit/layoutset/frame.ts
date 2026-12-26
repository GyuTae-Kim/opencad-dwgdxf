/**
 * 배치 한꺼번에 만들기(LAYOUTSET — 801차)의 틀: 배치 하나에서 뷰포트의 자리와, 표제란 · 제목 글의 꼴을 읽는다. 글마다 꼴(「{이름}  S={축척}」)을 짐작해 보이고 사람이 고친다.
 *
 * AutoCAD의 시트 세트는 시트 만들기 템플릿과 레이블 블록으로 같은 일을 하지만(도움말을 읽음) 열린 도면의 배치를 틀로 쓰지는 않는다. 아래는 모두 정한 것이다:
 *  - 글의 꼴에 쓰는 말은 보낼 묶음의 이름 규칙(sendset.ts)과 같은 중괄호이고, 한국어와 영어를 함께 받는다
 *  - 표제란(번호의 속성이 든 블록이나 글로 적은 표제란)의 글은 장 전체의 것이고, 나머지 글은 가까운 뷰포트의 것이다. 제목은 대개 뷰포트의 아래에 적어 아래쪽을 가깝게 본다
 *  - 앞뒤 글은 그대로 두고 값이 놓인 글자만 바꾼다: 서식과 곁의 글이 남는다
 */
import type { CadDocument, Entity, Layout, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { layoutViewports, paperInfo } from '../../app/paperinfo';
import { type FindKind, slotLines, textSlots } from '../annot/textslots';
import { type TitleMap, readDrawn } from '../batch/drawntitle';
import { placeKey } from '../batch/job';
import { NAMES, NUMBERS, SCALES, guess, scaleText, scalesIn } from '../batch/titletags';
import { type LabelRole, pureLabel } from '../batch/titlewords';
import type { Rect } from '../filecmds/layoutgeom';
import { boundsOf } from '../geom/query';
import { denomOf } from './regions';

export interface Slot {
  handle: string;
  rect: Rect;
  denom: number;
  /** 잘라 낸 뷰포트: 크기를 바꾸지 않는다 */
  clipped: boolean;
  layer: string;
  frozen: string[];
}
export interface FrameText {
  /** 글 자리(job.ts placeKey) */
  at: string;
  text: string;
  /** 속성의 태그. 글이면 없다 */
  tag?: string;
  /** 어느 뷰포트의 글인지. −1이면 장 전체의 것 */
  slot: number;
  /** 짐작한 꼴. text와 같으면 그대로 둔다 */
  pattern: string;
  /** 필드가 정하는 글이라 바꾸지 않는다 */
  field: boolean;
}
export interface Frame {
  layout: Layout;
  key: string;
  /** 배치 단위 하나의 mm */
  mm: number;
  paper: Rect;
  slots: Slot[];
  texts: FrameText[];
  /** 표제란에 적힌 번호와 이름 */
  number: string;
  name: string;
  /** 테두리가 인쇄되는 뷰포트의 도면층 */
  inked: string[];
}

/** 틀로 쓸 수 있는 배치: 켜진 뷰포트가 있는 것 */
export const frameLayouts = (doc: CadDocument): Layout[] => doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE && layoutViewports(doc, l).length > 0).sort((a, b) => a.tabOrder - b.tabOrder);

const rectOf = (v: ViewportEntity): Rect => [v.center.x - v.width / 2, v.center.y - v.height / 2, v.center.x + v.width / 2, v.center.y + v.height / 2];
/** 위의 줄부터, 왼쪽에서 오른쪽으로. 높이가 반 넘게 겹치면 같은 줄이다 */
function inOrder(vps: readonly ViewportEntity[]): ViewportEntity[] {
  const left = [...vps].sort((a, b) => b.center.y + b.height / 2 - a.center.y - a.height / 2);
  const out: ViewportEntity[] = [];
  while (left.length) {
    const [top] = left;
    const [y0, y1] = [top!.center.y - top!.height / 2, top!.center.y + top!.height / 2];
    const row = left.filter((v) => Math.min(y1, v.center.y + v.height / 2) - Math.max(y0, v.center.y - v.height / 2) > 0.5 * Math.min(top!.height, v.height));
    for (const v of row.sort((a, b) => a.center.x - b.center.x)) {
      left.splice(left.indexOf(v), 1);
      out.push(v);
    }
  }
  return out;
}

/** 비어 있어도 채울 칸 */
const FILLED: ReadonlySet<LabelRole> = new Set<LabelRole>(['number', 'name', 'scale', 'date']);
const KINDS: ReadonlySet<FindKind> = new Set(['text', 'attrib', 'mleader']);
/** 글에 적힌 축척들: 1/4" = 1'-0", 1/100, 1:1,000. 「A1:1/100」의 앞은 용지의 이름이다. 끝의 갈래는 축척이 아닌 긴 숫자를 한 번에 건너뛴다(807차) */
const SCALE = /(?:^|[^A-Za-z])([A-Ea-e]\d)(?=\s*[:=\uff1a-]?\s*\d+(?:\.\d+)?\s*[:/\uff1a\uff0f]\s*\d)|\d+(?:[-\s]\d+\/\d+|\/\d+)?\s*"\s*=\s*\d+\s*'(?:\s*-?\s*\d+\s*")?|\d+(?:\.\d+)?\s*([:/\uff1a\uff0f])\s*(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)|\d+(?=\d)/g;
/** 축척을 적는 말: 쌍점으로 적었으면 {축척:}, 뷰포트의 몇 배인 축척(A1에 1/100, A3에 1/200)은 {축척x2} */
const scaleWord = (sep: string, times = 1): string => `{축척${times === 1 ? '' : `x${times}`}${/[:\uff1a]/.test(sep) ? ':' : ''}}`;
/** 그 분모를 적은 글을 말로 바꾼다. must면 맞는 분모가 없어도 첫째 축척을 */
function withScale(text: string, denom: number, must: boolean): string {
  const list = [...text.matchAll(SCALE)].filter((m) => !m[1] && /\D/.test(m[0])).map((m) => ({ at: m.index, to: m.index + m[0].length, sep: m[2] ?? '/', d: scalesIn(m[0])[0] ?? 0 }));
  const same = (a: number, b: number): boolean => Math.abs(a / b - 1) < 1e-3;
  const base = list.some((x) => same(x.d, denom)) ? denom : must ? list[0]?.d : undefined;
  if (!base) return must ? '{축척}' : text;
  return list.reduceRight((t, x) => ((k) => (k ? t.slice(0, x.at) + scaleWord(x.sep, k) + t.slice(x.to) : t))([1, 2, 4].find((n) => same(x.d, base * n))), text);
}
const dateWord = (text: string): string => ((m) => `{날짜${m?.[1] === '.' || m?.[1] === '/' ? m[1] : ''}}`)(/^\s*\d{2,4}\s*([./-])\s*\d/.exec(text));
/** 글에 든 이름을 말로 바꾼다. 다른 낱말이 함께 있으면(「가구 평면도」의 「평면도」) 그 이름이 아니다 */
function withName(text: string, name: string): string {
  if (name.trim().length < 2 || !text.includes(name)) return text;
  const rest = text.replace(name, ' ').replace(/\b(?:SCALE|SC|S|M)\b|축척|척도|縮尺|尺度|比例|Ma(?:ß|ss)stab/gi, ' ');
  return /\p{L}/u.test(rest.replace(/[A-Z]{1,3}[-.]?\d+/g, ' ')) ? text : text.replace(name, () => '{이름}');
}

function guessed(text: string, role: LabelRole | undefined, denom: number, known: { number: string; name: string; layout: string }): string {
  if (role === 'number') return '{번호}';
  if (role === 'name') return '{이름}';
  if (role === 'date') return dateWord(text);
  if (role === 'scale') return withScale(text, denom, true);
  // 개정 · 매수 · 공사 번호처럼 다른 것을 적는 칸이다
  if (role) return text;
  const named = [known.name, known.layout].reduce((t, v) => (t === text ? withName(t, v) : t), text);
  const { number } = known;
  return withScale(number.trim().length > 1 ? named.replace(number, () => '{번호}') : named, denom, false);
}

/** 일의 양: 그 배치의 객체를 두 번, 글로 적은 표제란을 찾느라 도면을 한 번 */
export function readFrame(doc: CadDocument, layout: Layout, maps: readonly TitleMap[] = []): Frame {
  const key = tableKey(layout.blockName);
  const block = doc.blocks.get(key);
  const p = paperInfo(layout, null);
  const vps = inOrder(layoutViewports(doc, layout));
  const slots = vps.map((v): Slot => ({ handle: v.handle, rect: rectOf(v), denom: denomOf(doc, v.height / v.viewHeight, p.mmPerUnit), clipped: !!v.clipBoundary, layer: v.layer, frozen: v.frozenLayers }));
  const entities = block?.entities ?? [];
  // 글로 적은 표제란: 칸마다의 구실
  const drawn = new Map<string, { role?: LabelRole; from?: number; to?: number; value: string }>();
  const title = new Set<string>();
  for (const r of readDrawn(doc, maps).rows) {
    if (r.drawn?.space !== key) continue;
    for (const h of r.drawn.handles) title.add(h);
    for (const c of r.cells) {
      const m = /^([^/&*=#!]+)(?:#(\d+)-(\d+))?$/.exec(c.at);
      if (m && !c.hold) drawn.set(m[1]!, { value: c.value, ...(c.role ? { role: c.role } : {}), ...(m[2] ? { from: Number(m[2]), to: Number(m[3]) } : {}) });
    }
  }
  interface Raw {
    at: string;
    text: string;
    tag?: string;
    e: Entity;
    role?: LabelRole;
    span?: [number, number];
    field: boolean;
  }
  const raws: Raw[] = [];
  let [number, name] = ['', ''];
  for (const e of entities) {
    const own = textSlots(e, doc, KINDS).filter((s) => !s.hidden);
    const tags = own.flatMap((s) => (s.tag ? [s.tag] : []));
    const [no, nm, sc] = [guess(tags, NUMBERS.slice(0, 1)), guess(tags, NAMES), guess(tags, SCALES)];
    // 번호의 속성이 있거나, 이름과 축척에 다른 속성이 더 있는 블록이 표제란이다
    const isTitle = !!no || (!!nm && !!sc && tags.length > 3);
    if (isTitle) title.add(e.handle);
    for (const s of own) {
      const at = placeKey(e.handle, s);
      const text = slotLines(s.src, s.mode);
      const d = drawn.get(at);
      const role = s.tag === undefined ? d?.role : isTitle && s.tag === no ? 'number' : isTitle && s.tag === nm ? 'name' : isTitle && s.tag === sc ? 'scale' : ((r) => (r === 'number' || r === 'name' || r === 'scale' ? undefined : r))(pureLabel(s.tag)?.role);
      if (role === 'number') number ||= d?.value ?? text;
      if (role === 'name') name ||= d?.value ?? text;
      if (text.trim() || (role && FILLED.has(role))) raws.push({ at, text, e, field: !!s.field, ...(s.tag === undefined ? {} : { tag: s.tag }), ...(role ? { role } : {}), ...(d?.from === undefined ? {} : { span: [d.from, d.to!] }) });
    }
  }
  const near = (e: Entity): number => {
    if (slots.length < 2 || title.has(e.handle)) return -1;
    const b = boundsOf([e], doc);
    if (!b) return -1;
    const [x, y] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
    const far = slots.map(({ rect: r }) => Math.hypot(Math.max(0, r[0] - x, x - r[2]), y < r[1] ? (r[1] - y) / 2 : Math.max(0, y - r[3])));
    return far.reduce((m, d, i) => (d < far[m]! ? i : m), 0);
  };
  const texts = raws.map(({ at, text, tag, e, role, span, field }): FrameText => {
    const slot = near(e);
    const known = { number, name, layout: layout.name };
    const denom = slots[Math.max(slot, 0)]?.denom ?? 1;
    const pattern = field ? text : span ? text.slice(0, span[0]) + guessed(text.slice(...span), role, denom, known) + text.slice(span[1]) : guessed(text, role, denom, known);
    return { at, text, slot, pattern, field, ...(tag === undefined ? {} : { tag }) };
  });
  // 도면층이 인쇄되고 켜져 있으면 뷰포트의 테두리도 인쇄된다. 잘라 낸 뷰포트의 테두리는 경계 객체다
  const inked = [...new Set(vps.map((v) => v.layer))].filter((n) => ((l) => !l || (l.plot && !l.off && !l.frozen && tableKey(n) !== 'DEFPOINTS'))(doc.layers.get(tableKey(n))));
  return { layout, key, mm: p.mmPerUnit, paper: [p.minX, p.minY, p.maxX, p.maxY], slots, texts, number, name, inked };
}

// --- 꼴을 글로 -------------------------------------------------------------------------

type Word = 'number' | 'name' | 'scale' | 'date' | 'nth' | 'total' | 'spot';
export const WORDS: Readonly<Record<string, Word>> = { 번호: 'number', 이름: 'name', 축척: 'scale', 날짜: 'date', 차례: 'nth', 장수: 'total', 자리: 'spot', number: 'number', name: 'name', scale: 'scale', date: 'date', nth: 'nth', total: 'total', spot: 'spot' };
/** 영어 화면에서 보일 꼴. 어느 쪽으로 적어도 같다 */
const ENGLISH: Readonly<Record<string, string>> = { 번호: 'number', 이름: 'name', 축척: 'scale', 날짜: 'date', 차례: 'nth', 장수: 'total', 자리: 'spot' };
const TOKEN = /\{([^{}:./]+?)(?:\s*x\s*(\d+))?([:./]?)\}/g;
export const inEnglish = (pattern: string): string => pattern.replace(TOKEN, (m, w: string, n: string | undefined, t: string) => (ENGLISH[w.trim()] ? `{${ENGLISH[w.trim()]}${n ? `x${n}` : ''}${t}}` : m));
/** 꼴에 값이 드는지 */
export const hasWords = (pattern: string): boolean => [...pattern.matchAll(TOKEN)].some((m) => m[1]!.trim() in WORDS);

export interface Values {
  number: string;
  name: string;
  /** 축척의 분모들. 여럿이면 쉼표로 잇는다 */
  denoms: readonly number[];
  /** YYYY-MM-DD나 사람이 적은 글 */
  date: string;
  nth: number;
  total: number;
  /** 장 안에서 몇째 자리인지(1부터) */
  spot: number;
}
/** 모르는 말은 적힌 그대로 둔다. named = 축척 목록의 이름으로 적을 분모(1/4" = 1'-0") */
export function fillWords(pattern: string, v: Values, named: (denom: number) => string | undefined = () => undefined): string {
  return pattern.replace(TOKEN, (m, w: string, times: string | undefined, tail: string) => {
    switch (WORDS[w.trim()]) {
      case 'number':
        return v.number;
      case 'name':
        return v.name;
      case 'scale':
        return [...new Set(v.denoms)].map((one) => one * Number(times ?? 1)).map((d) => named(d) ?? (tail === ':' ? scaleText(d).replace('/', ':') : scaleText(d))).join(', ');
      case 'date':
        return tail === '.' || tail === '/' ? v.date.replace(/-/g, tail) : v.date;
      case 'nth':
        return String(v.nth);
      case 'total':
        return String(v.total);
      case 'spot':
        return String(v.spot);
      default:
        return m;
    }
  });
}

/** 도면 번호의 n번째 뒤: 마지막 숫자 묶음을 올리고 자릿수를 지킨다(A-09 → A-10, A-101a → A-102a). 숫자가 없으면 뒤에 붙인다 */
export function laterNumber(first: string, n: number): string {
  if (!n || !first) return first;
  const m = /^(.*?)(\d+)(\D*)$/s.exec(first);
  return m ? `${m[1]}${String(BigInt(m[2]!) + BigInt(n)).padStart(m[2]!.length, '0')}${m[3]}` : `${first}${n + 1}`;
}
/** 배치의 이름으로 쓸 수 있게: 쓸 수 없는 글자는 _로, 255자까지 */
export const layoutName = (s: string): string => s.normalize('NFC').replace(/[<>/\\":;?*|,=`\u0000-\u001f\u007f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 255).trim();
/** 이미 있는 이름과 겹치지 않게(대소문자를 가리지 않는다) */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(tableKey(name))) return name;
  for (let i = 2; ; i++) {
    const tail = ` (${i})`;
    const next = name.slice(0, 255 - tail.length) + tail;
    if (!taken.has(tableKey(next))) return next;
  }
}
