/**
 * 보낼 도면이 처음 도면과 같은지(SENDSET — 795차): 쓴 파일을 다시 읽어, 처음 도면과 참조 파일들을 저마다 견준다. 묶는 셈(refedit/bind.ts)을 쓰지 않는다.
 *  - 묶은 참조는 풀어 놓고 본다: 이 도면에서는 그 참조가 놓인 법을, 묶어 만든 블록의 속은 참조 파일의 모형을 견준다. 참조 안의 참조도 같다
 *  - 묶으며 붙은 이름(`평면$0$벽`)은 묶기 전에 부르던 이름(`평면|벽`)과 같은 것으로 본다. 도면층의 상태는 이 도면에서 바꿔 둔 것이 있으면 그것이다
 *  - 견주는 셈은 여러 도면 비교와 같다(compare/diff.ts). 해치 · 특성 · 끄거나 동결한 도면층까지 모두 본다. 표 항목(도면층 · 선종류 · 문자와 치수 스타일)의 값도 견준다
 *  - 낮은 판으로 쓰며 바뀐다고 쓰기가 알린 종류의 객체는 달라도 된다. 그것이 있던 자리 밖에 생긴 것과, 다른 종류가 달라진 것은 안 된다
 */
import type { BlockDef, CadDocument, DimStyle, Entity, Layer, Linetype, TextStyle } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import type { WriteWarning } from '../../worker/protocol';
import type { Change } from '../compare/changes';
import { type SpaceChanges, compareSpace, compareSpaces } from '../compare/diff';
import { type Detail, REST } from '../compare/relate';
import { factsOf, groupChanges } from '../compare/rows';
import { entityBounds } from '../geom/query';
import { isFixedName } from '../refedit/names';
import { isLayoutBlock } from '../session';
import type { Purged } from '../purge';
import type { CheckResult } from './check';
import { type PackJob, type PackRefs, dangling, hasColumns, isFileDef, newPaths, ownStates } from './pack';
import { pathThrough } from '../util/refpath';

const OPTIONS = { tolerance: 6, text: true, hatch: true, props: 127 };

/** 묶으며 붙은 이름을 묶기 전의 꼴로 */
const loose = (name: string): string => name.replace(/\$\d+\$/g, '|');
type Kind = 'layer' | 'linetype' | 'textStyle' | 'dimStyle' | 'block';

interface Tables {
  layer: Map<string, Layer>;
  linetype: Map<string, Linetype>;
  textStyle: Map<string, TextStyle>;
  dimStyle: Map<string, DimStyle>;
}
const tablesOf = (d: CadDocument): Tables => ({ layer: d.layers, linetype: d.linetypes, textStyle: d.textStyles, dimStyle: d.dimStyles });
interface Look {
  name(kind: Kind, n: string): string;
  /** 속을 보지 않을 블록: 참조와, 묶어 만든 블록 */
  stub(def: BlockDef): { name: string; path?: string } | null;
  layer?(name: string): Layer | undefined;
  file?(p: string): string;
}
/** 바꾼 이름으로 찾는, 견줄 데에서 쓰는 표 항목들 */
interface Aligned {
  doc: CadDocument;
  used: Tables;
}

/** 견줄 꼴로 바꾼 도면. 공간과, 거기서 이어지는 블록과 거기에 쓴 표 항목만 담는다: 두 번 묶은 이름(평면$0$벽 · 평면$1$벽)도 한 블록 안에서는 하나다 */
function aligned(doc: CadDocument, roots: readonly string[], q: Look): Aligned {
  const all = tablesOf(doc);
  const used: Tables = { layer: new Map(), linetype: new Map(), textStyle: new Map(), dimStyle: new Map() };
  const name = (kind: Exclude<Kind, 'block'>, n: string): string => {
    const to = q.name(kind, n);
    const rec = all[kind].get(tableKey(n));
    if (rec && !used[kind].has(tableKey(to))) {
      (used[kind] as Map<string, { name: string }>).set(tableKey(to), rec);
      if (kind === 'layer') name('linetype', (rec as Layer).linetype);
    }
    return to;
  };
  const blocks = new Map<string, BlockDef>();
  const entityIndex = new Map<string, Entity>();
  const named = (e: Entity): Entity => {
    const x = { ...e, layer: name('layer', e.layer), linetype: name('linetype', e.linetype) } as Entity & { style?: string; dimStyle?: string };
    if (typeof x.style === 'string') x.style = name('textStyle', x.style);
    if (typeof x.dimStyle === 'string') x.dimStyle = name('dimStyle', x.dimStyle);
    if (x.type === 'INSERT') {
      const def = doc.blocks.get(tableKey(x.block));
      x.block = (def && q.stub(def)?.name) ?? (x.block.startsWith('*') ? x.block : q.name('block', x.block));
      x.attribs = x.attribs.map((a) => named(a) as typeof a);
    }
    entityIndex.set(e.handle, x);
    return x;
  };
  const next = [...roots];
  const seen = new Set<string>();
  for (let key = next.pop(); key !== undefined; key = next.pop()) {
    const b = doc.blocks.get(key);
    if (!b || seen.has(key)) continue;
    seen.add(key);
    const s = roots.includes(key) ? null : q.stub(b);
    if (s) {
      blocks.set(tableKey(s.name), { ...b, name: s.name, flags: s.path === undefined ? 0 : 4, xrefPath: s.path, entities: [] });
      continue;
    }
    for (const e of b.entities) if ('block' in e && typeof e.block === 'string' && e.block) next.push(tableKey(e.block));
    const to = b.name.startsWith('*') || roots.includes(key) ? b.name : q.name('block', b.name);
    blocks.set(tableKey(to), { ...b, name: to, entities: b.entities.map(named) });
  }
  // 도면층의 상태를 이 도면에서 바꿔 두었으면 그것으로
  for (const [k, l] of used.layer) used.layer.set(k, { ...l, ...q.layer?.(l.name), name: l.name, linetype: l.linetype });
  const { file } = q;
  const table = <T extends { name: string }>(kind: Exclude<Kind, 'block'>, t: ReadonlyMap<string, T>, more: (r: T) => T = (r) => r): Map<string, T> => new Map([...t].map(([k, r]) => [k, more({ ...r, name: q.name(kind, r.name) })]));
  return {
    used,
    doc: {
      ...doc,
      blocks,
      entityIndex,
      // 도면층을 끄거나 동결해 두었어도 모두 견준다. 켜고 끈 것은 표에서 견준다
      layers: table('layer', used.layer, (l) => ({ ...l, off: false, frozen: false, linetype: q.name('linetype', l.linetype) })),
      linetypes: table('linetype', used.linetype),
      textStyles: table('textStyle', used.textStyle),
      dimStyles: table('dimStyle', used.dimStyle),
      ...(file ? { objects: new Map([...doc.objects].map(([k, o]) => [k, isFileDef(o) ? { ...o, fileName: file(o.fileName) } : o])) } : {}),
    },
  };
}

/** 값만 빠진다고 알린 갈래(io/verloss.ts)와, 그 때문에 「그 밖의 값」이나 모양이 달라지는 종류 */
const VALUES: readonly (readonly [string, readonly string[]])[] = [
  ['나선', ['HELIX', 'SPLINE']],
  ['그라데이션', ['HATCH', 'MPOLYGON']],
  ['뒤집은 자르기', ['IMAGE', 'WIPEOUT', 'PDFUNDERLAY', 'DWFUNDERLAY', 'DGNUNDERLAY']],
  ['치수 재지정', ['DIMENSION', 'LEADER', 'TOLERANCE']],
  ['치수 화살표', ['DIMENSION']],
];

/** 쓰기가 바뀐다고 알린 종류들과, 값만 빠진다고 알린 것들 */
function fallen(warnings: readonly WriteWarning[]): { types: Set<string>; labels: Set<string>; rest: Set<string>; styles: boolean } {
  const types = new Set<string>();
  const labels = new Set<string>();
  const rest = new Set<string>();
  const add = (...l: string[]): void => l.forEach((t) => types.add(t));
  let styles = false;
  for (const w of warnings) {
    const named = Object.keys((w.detail as { types?: Record<string, number> } | undefined)?.types ?? {});
    if (/mleader/.test(w.code)) add('MULTILEADER');
    else if (/table/.test(w.code)) add('ACAD_TABLE');
    else if (/^mtext\./.test(w.code)) add('MTEXT');
    else if (/dimension/.test(w.code)) add('DIMENSION');
    else if (/mesh_as/.test(w.code)) add('MESH');
    else if (w.code === 'dwg.write_mpolygon') add('MPOLYGON', 'HATCH');
    else if (w.code === 'dwg.write_spline_fit_dropped') add('SPLINE');
    else if (/^(?:entity|dwg\.write_entity)/.test(w.code)) add(...named);
    else if (w.code === 'version.dimvars_dropped') styles = true;
    else if (w.code === 'version.values_dropped') {
      if (named.some((n) => n.includes('투명도'))) ['투명도', '도면층의 투명도'].forEach((x) => labels.add(x));
      if (named.some((n) => n.includes('트루컬러'))) ['색상', '도면층의 색상'].forEach((x) => labels.add(x));
      for (const [kind, of] of VALUES) if (named.some((n) => n.startsWith(kind))) for (const t of of) rest.add(t);
    }
  }
  return { types, labels, rest, styles };
}

interface Rect { minX: number; minY: number; maxX: number; maxY: number }
const boxOf = (e: Entity, doc: CadDocument): Rect | null => {
  const b = entityBounds(e, doc);
  return b && Number.isFinite(b.minX + b.maxX + b.minY + b.maxY) ? b : null;
};

/** 값이 같은지. 핸들과 이름은 보지 않는다 */
const plain = (v: unknown): unknown => (typeof v === 'number' ? +v.toPrecision(9) : v);
const facts = (r: object, keys: readonly string[]): string => JSON.stringify(keys.map((k) => ((v) => (v && typeof v === 'object' ? JSON.stringify(v, (_, x) => plain(x)) : (plain(v) ?? null)))((r as Record<string, unknown>)[k])));
const dashes = (l: Linetype): string => JSON.stringify((l.elements ?? []).map((e) => plain(e.length)));
const font = (n: string): string => n.toLowerCase().replace(/\.shx$/, '');
const LAYER = ['color', 'off', 'frozen', 'locked', 'plot', 'lineweight'];
const STYLE = ['height', 'widthFactor', 'oblique', 'generation', 'fontFamily'];

export async function checkPacked(first: CadDocument, refs: PackRefs, made: CadDocument, job: PackJob, warnings: readonly WriteWarning[], purged: Purged): Promise<CheckResult> {
  const all = [first, ...refs.docs];
  const fell = fallen(warnings);
  // R2018 전의 판에서는 여러 단 문자를 단마다 하나의 문자로 나눠 쓴다(io/mtextcols.ts). 그림이 같아 쓰기가 알리지 않는다
  const falls = (e: Entity): boolean => fell.types.has(e.type) || (made.version !== 'AC1032' && hasColumns(e));
  const to = newPaths(job);
  const extra: CheckResult['extra'] = [];
  let other = dangling(made) - dangling(first);
  if (other < 0) other = 0;
  /** 참조 파일로 풀어 볼 블록 */
  const linked = new Map<BlockDef, number>();
  if (job.bind)
    for (const { host, key, ref } of refs.links) {
      const def = all[host]?.blocks.get(key);
      if (def && all[ref]) linked.set(def, ref);
    }

  const judge = ({ name, list, whole }: SpaceChanges, before: CadDocument, after: CadDocument): void => {
    if (whole) other++;
    /** 바뀐다고 알린 객체가 든 블록들 */
    const inside = new Map<string, boolean>();
    const touched = (key: string): boolean => {
      const had = inside.get(key);
      if (had !== undefined) return had;
      inside.set(key, false);
      const yes = !!before.blocks.get(key)?.entities.some((e) => falls(e) || fell.rest.has(e.type) || (fell.labels.size > 0 && e.type !== 'INSERT') || (e.type === 'INSERT' && touched(tableKey(e.block))));
      inside.set(key, yes);
      return yes;
    };
    const lost = list.filter((c) => c.before && !c.after && falls(c.before)).flatMap((c) => boxOf(c.before!, before) ?? []);
    const within = (e: Entity): boolean => {
      const b = boxOf(e, after);
      return !!b && lost.some((l) => ((m) => b.minX >= l.minX - m && b.maxX <= l.maxX + m && b.minY >= l.minY - m && b.maxY <= l.maxY + m)(0.05 * (l.maxX - l.minX + l.maxY - l.minY) + 1e-6));
    };
    const known = (e: Entity, d: Detail): boolean => (d.kind === 'prop' && fell.labels.has(d.label)) || (fell.rest.has(e.type) && ((d.kind === 'prop' && d.label === REST) || d.kind === 'shape'));
    const expected = (c: Change): boolean => {
      const { before: b, after: a, details } = c;
      if (b && falls(b)) return true;
      if (!b) return within(a!);
      if (!a) return false;
      if (details.every((d) => known(b, d))) return true;
      return b.type === 'INSERT' && a.type === 'INSERT' && details.every((d) => d.kind === 'block' || known(b, d)) && touched(tableKey(b.block));
    };
    for (const of of groupChanges(list.filter((c) => !expected(c)))) extra.push({ space: name, row: factsOf(of, before, after) });
  };

  /** 견준 데에서 쓰는 표 항목의 값: 도면층의 색과 켜고 끔, 선종류의 무늬, 글꼴, 치수 스타일의 수 */
  const records = (x: Aligned, y: Aligned): void => {
    const each = <T>(was: ReadonlyMap<string, T>, now: ReadonlyMap<string, T>, eq: (a: T, b: T) => boolean): void => {
      for (const [k, r] of was) {
        const got = now.get(k);
        if (got && !eq(r, got)) other++;
      }
    };
    const color = fell.labels.has('색상') ? { color: 0 } : {};
    each(x.used.layer, y.used.layer, (a, b) => facts({ ...a, ...color }, LAYER) === facts({ ...b, ...color }, LAYER));
    each(x.used.linetype, y.used.linetype, (a, b) => dashes(a) === dashes(b));
    each(x.used.textStyle, y.used.textStyle, (a, b) => facts(a, STYLE) === facts(b, STYLE) && font(a.font || 'txt') === font(b.font || 'txt') && font(a.bigFont ?? '') === font(b.bigFont ?? ''));
    if (!fell.styles) each(x.used.dimStyle, y.used.dimStyle, (a, b) => Object.entries(a.vars ?? {}).every(([k, v]) => typeof v !== 'number' || b.vars?.[k] === undefined || plain(v) === plain(b.vars[k])));
  };

  /** 묶어 만든 블록의 속을 참조 파일의 모형과. block = 만든 도면에서의 열쇠, chain = 거쳐 온 참조 도면들 */
  const seen = new Set<string>();
  const inner = async (def: BlockDef, block: string, chain: readonly CadDocument[], via: string): Promise<void> => {
    const src = all[linked.get(def)!]!;
    const once = `${block}\n${linked.get(def)}`;
    if (seen.has(once)) return;
    seen.add(once);
    const got = made.blocks.get(block);
    if (!got || got.flags & 4) return void other++;
    const p = def.name;
    /** 참조 안의 참조: 순환하는 것과 덮어씌운 것은 보이지 않는다 */
    const shown = (b: BlockDef): boolean => !!(b.flags & 4) && !(b.flags & 8) && linked.has(b) && all[linked.get(b)!] !== src && !chain.includes(all[linked.get(b)!]!) && chain.length < 8;
    // 파일이 없거나 되돌아오는 참조 안의 참조는 묶은 블록에 들지 않는다. 그 수는 따로 말한다
    const seenIn = (e: Entity): boolean => e.type !== 'INSERT' || ((b) => !b || !(b.flags & 4) || shown(b))(src.blocks.get(tableKey(e.block)));
    const open: CadDocument = { ...src, blocks: new Map([...src.blocks].map(([k, b]) => [k, b.entities.every(seenIn) ? b : { ...b, entities: b.entities.filter(seenIn) }])) };
    // 참조 안의 참조가 만든 도면에서 어느 블록이 되었는지: 이 블록에서 이어지는 것들 가운데서 찾는다
    const kids = new Map<string, BlockDef>();
    const refs = [...src.blocks.values()].filter(shown);
    const own = new Set([...src.blocks.values()].filter((b) => !shown(b)).map((b) => tableKey(loose(`${p}|${b.name}`))));
    // 두 길로 닿는 참조는 먼저 닿은 길의 이름을 받는다(`다른참조$0$배경`)
    const kidOf = (name: string): BlockDef | undefined => ((n) => (own.has(n) ? undefined : refs.find((b) => n === tableKey(b.name) || n.endsWith(`|${tableKey(loose(b.name))}`))))(tableKey(loose(name)));
    const next = [block];
    const been = new Set<string>();
    for (let k = next.pop(); k !== undefined; k = next.pop()) {
      if (been.has(k)) continue;
      been.add(k);
      for (const e of made.blocks.get(k)?.entities ?? []) {
        if (e.type !== 'INSERT') continue;
        const to = tableKey(e.block);
        const kid = kidOf(e.block);
        if (kid) kids.set(to, kid);
        else next.push(to);
      }
    }
    const before = aligned(open, [MODEL_SPACE], {
      name: (kind, n) => (isFixedName(kind, n) ? n : loose(`${p}|${n}`)),
      stub: (b) => (shown(b) ? { name: `=${b.name}` } : null),
      layer: (n) => (isFixedName('layer', n) ? undefined : ((k) => ownStates(first).get(k) ?? (chain.length ? ownStates(chain.at(-1)!).get(k) : undefined))(tableKey(`${p}|${n}`))),
      file: (f) => to(pathThrough(via, f)),
    });
    const after = aligned(made, [block], { name: (_, n) => loose(n), stub: (b) => ((k) => (k ? { name: `=${k.name}` } : null))(kids.get(tableKey(b.name))) });
    judge(await compareSpace(before.doc, after.doc, OPTIONS, p, { before: MODEL_SPACE, after: block }), before.doc, after.doc);
    records(before, after);
    // 묶기와 같은 차례로: 두 길로 닿는 참조는 먼저 닿은 길의 도면층 상태를 따른다
    const rank = [...src.blocks.values()];
    for (const [k, b] of [...kids].sort((x, y) => rank.indexOf(x[1]) - rank.indexOf(y[1]))) await inner(b, k, [...chain, src], pathThrough(via, b.xrefPath ?? ''));
  };

  // 이 도면의 이름은 묶어도 그대로다
  const mine = new Set([...first.blocks].filter(([, b]) => linked.has(b)).map(([k]) => k));
  const host = (doc: CadDocument, file?: (p: string) => string): Aligned =>
    aligned(doc, [...doc.blocks.keys()].filter(isLayoutBlock), {
      name: (_, n) => n,
      stub: (b) => (mine.has(tableKey(b.name)) ? { name: b.name } : b.flags & 4 ? { name: b.name, path: file ? file(b.xrefPath || `${b.name}.dwg`) : (b.xrefPath ?? '') } : null),
      ...(file ? { file } : {}),
    });
  const [b, a] = [host(first, to), host(made)];
  // 지운 도면층은 뷰포트에서 동결해 둔 목록에서도 빠진다
  const cut = new Set((purged.layers ?? []).map(tableKey));
  if (cut.size) for (const x of b.doc.blocks.values()) for (const e of x.entities) if (e.type === 'VIEWPORT') e.frozenLayers = e.frozenLayers.filter((n) => !cut.has(tableKey(n)));
  const { spaces, added, removed } = await compareSpaces(b.doc, a.doc, OPTIONS);
  for (const s of spaces) judge(s, b.doc, a.doc);
  records(b, a);
  // 놓지 않고 이름만 적힌 참조는 대개 참조 안의 참조다. 그것은 부르는 참조를 따라가며 본다
  const placed = new Set([...first.blocks.values()].flatMap((x) => x.entities.flatMap((e) => (e.type === 'INSERT' ? [tableKey(e.block)] : []))));
  for (const k of mine) if (placed.has(k)) await inner(first.blocks.get(k)!, k, [], first.blocks.get(k)!.xrefPath ?? '');
  // 처음 도면에 있던 이름은 지웠다고 말한 것이 아니면 그대로 있어야 한다. 묶어 없어진 참조의 이름(평면|벽)은 뺀다
  const said = (kind: keyof Purged): Set<string> => new Set((purged[kind] ?? []).map(tableKey));
  for (const [kind, was, now] of [['blocks', first.blocks, made.blocks], ['layers', first.layers, made.layers], ['linetypes', first.linetypes, made.linetypes], ['textStyles', first.textStyles, made.textStyles], ['dimStyles', first.dimStyles, made.dimStyles]] as const) {
    const gone = said(kind);
    for (const [k, r] of was) if (r.name && !r.name.startsWith('*') && !r.name.includes('|') && !now.has(k) && !gone.has(k)) other++;
  }
  return { extra, other: other + added.length + removed.length, missed: [] };
}

