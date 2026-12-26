/**
 * 점검에서 찾은 것을 고치는 쪽의 셈(여러 도면 점검 CHECKSET — 799차): 찾은 것마다 고칠 수 있는지와 어떻게 바뀌는지, 도면마다의 할 일, 고친 것의 표. 화면(checkset-ui.ts) 없이 돈다.
 * 고치는 일은 워커가 하고(edit/check/fix.ts), 거기서 다시 본다. 여기의 답은 고치기 전에 보이는 것이다
 */
import { tableKey } from '../core/model';
import { type FixJob, type FixKind, type FixLine, type Hold, type LayerLook, moveHold, noJob, sameLook } from '../edit/check/looks';
import type { ExtractResult } from '../edit/extract';
import type { Word } from './changewords';
import { ASSUMED, BUNDLED, CHECKS, type CheckFile, type CheckKind, type CheckSet, type Fill, type Finding, pathOf } from './checkset';

/** 고칠 수 있는 갈래와, 한꺼번에 고르는 칸의 글 */
export const FIXES: Readonly<Record<FixKind, string>> = {
  tag: '일람표의 개수를 평면에서 센 수로 바꾸기',
  index: '도면 목록의 이름과 개정을 표제란의 값으로 바꾸기',
  unit: '단위가 없는 도면에 다른 도면의 단위를 적기',
  dim: '치수의 글을 잰 값으로 되돌리기',
  lfac: '배치 치수의 값을 뷰포트의 축척에 맞추기',
  font: '찾지 못한 글꼴을 고른 글꼴로 바꾸기',
  lock: '뷰포트 잠그기',
  anno: '주석 축척을 뷰포트의 축척에 맞추기',
  twin: '겹친 객체를 하나만 남기고 지우기',
  zero: '도면층 0의 객체를 고른 도면층으로 옮기기',
  defp: 'Defpoints의 객체를 고른 도면층으로 옮기기',
  layer: '표준에 없는 도면층을 고른 도면층으로 옮기기',
  empty: '빈 도면층과 쓰지 않는 블록 지우기',
};
export const FIX_ORDER = Object.keys(FIXES) as FixKind[];
export const fixable = (k: CheckKind): k is FixKind => k in FIXES;

export const HOLDS: Readonly<Record<Hold, string>> = {
  many: '문자에서 값을 적은 수를 하나로 정할 수 없음',
  paper: '되돌리면 용지에서의 길이가 나오는 치수',
  field: '필드가 정하는 값',
  locked: '잠긴 도면층',
  linked: '그룹 · 해치 · 치수가 가리키거나 딸린 자료가 다름',
  covered: '지우면 사이에 놓인 것에 가려짐',
  hidden: '옮길 도면층이 꺼졌거나 동결됨',
  viewport: '뷰포트마다 동결한 것이나 색이 다른 도면층',
  noscale: '뷰포트의 축척이 도면의 축척 목록에 없음',
  scaleless: '새 축척의 표현이 없는 주석 객체가 사라짐',
  drawn: '그 단위로 그린 도면일 수 있음',
  refused: '새 파일로 낼 수 없는 도면',
  gone: '다시 보니 고칠 것이 없음',
};

/** 찾은 것 하나를 고치는 법: 할 수 있거나, 먼저 고를 것이 있거나, 할 수 없는 까닭 */
export type Remedy = { ok: true; after?: string; from?: LayerLook; to?: LayerLook; made?: boolean; left?: number; /** 빈 도면층이라 지우면 된다 */ bare?: boolean } | { need: 'layer' | 'font' } | { hold: Hold };

const lookOf = (f: CheckFile, name: string): LayerLook | undefined => f.facts?.looks.find((l) => tableKey(l.name) === tableKey(name));

/** 이 도면에 없는 도면층의 정의: 표준의 것, 없으면 그 층이 있는 다른 도면의 것, 그것도 없으면 옮겨 오는 층의 것 */
function defOf(set: CheckSet, file: CheckFile, name: string, from: LayerLook): LayerLook {
  const key = tableKey(name);
  const known = [...(set.standard?.looks ?? []), ...set.files.flatMap((f) => f.facts?.looks ?? [])].find((l) => tableKey(l.name) === key);
  const def: LayerLook = { ...(known ?? from), name: known?.name ?? name, off: false, frozen: false, locked: from.locked, frozenIn: from.frozenIn, own: false };
  // 그 판의 파일에 적을 수 없는 값은 빼고 만든다: 트루컬러는 2004부터, 선가중치와 투명도와 인쇄 여부는 2000부터
  const version = file.facts?.source?.version ?? '';
  if (version && version < 'AC1018') def.color = { aci: def.color.aci };
  return version && version < 'AC1015' ? { ...def, lineweight: -3, transparency: 255, plot: true, description: undefined } : def;
}

/** 객체가 하나도 없는 도면층 */
export const isBare = (f: CheckFile, name: string): boolean => !!f.facts?.unused.layers.some((l) => tableKey(l) === tableKey(name));

/** 고르는 도면층: 표준을 정했으면 표준의 것, 아니면 넣은 도면들의 것 */
export function targetLayers(set: CheckSet): string[] {
  const names = set.standard ? set.standard.names : set.files.flatMap((f) => (f.facts?.looks ?? []).map((l) => l.name));
  const by = new Map<string, string>();
  for (const n of names) if (!['0', 'DEFPOINTS'].includes(tableKey(n)) && !by.has(tableKey(n))) by.set(tableKey(n), n);
  return [...by.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** 고르는 글꼴: 이 브라우저에 불러온 것과 함께 넣은 것, AutoCAD에 함께 든 것. 큰 글꼴 자리에는 큰 글꼴만 */
export function targetFonts(set: CheckSet, font: string): string[] {
  const big = set.files.some((f) => f.facts?.big.includes(font));
  const own = [...set.fontNames(), ...[...set.rest].filter((n) => n.endsWith('.shx'))].map((n) => n.toLowerCase());
  const plain = (n: string): boolean => n === 'txt.shx' || n === 'simplex.shx';
  const list = [...new Set([...own, ...[...BUNDLED].filter((n) => plain(n) !== big), ...(big ? [] : ['romans.shx', 'isocp.shx'].filter((n) => ASSUMED.has(n)))])];
  return list.filter((n) => n !== font).sort();
}

export function remedyOf(set: CheckSet, f: Finding): Remedy | null {
  const { file, kind, src } = f;
  if (!file?.facts || !fixable(kind)) return null;
  if (file.facts.refused && !file.file.live) return { hold: 'refused' };
  const shut = (layer: string): boolean => !set.locked && !!lookOf(file, layer)?.locked;
  const move = (name: string, target: string): Remedy => {
    const from = lookOf(file, name);
    if (!from) return { hold: 'gone' };
    if (!target || tableKey(target) === tableKey(name)) return { need: 'layer' };
    const have = lookOf(file, target);
    const hold = moveHold(from, have, set.locked);
    return hold ? { hold } : { ok: true, from, to: have ?? defOf(set, file, target, from), made: !have };
  };
  switch (kind) {
    case 'tag':
    case 'index':
      return f.put ? { ok: true, after: f.put.value } : null;
    case 'dim': {
      if (!src || !('fix' in src)) return null;
      if ('hold' in src.fix) return { hold: src.fix.hold };
      return shut(src.on) ? { hold: 'locked' } : { ok: true, after: src.fix.shows };
    }
    case 'lfac':
      if (!src || !('was' in src)) return null;
      return shut(src.on) ? { hold: 'locked' } : { ok: true, after: src.shows };
    case 'twin': {
      if (!src || !('drop' in src)) return null;
      if (shut(src.on)) return { hold: 'locked' };
      return src.drop.length ? { ok: true, left: f.n - src.drop.length } : { hold: src.hold[0] ?? 'gone' };
    }
    case 'lock':
      return src && 'on' in src && shut(src.on) ? { hold: 'locked' } : { ok: true };
    case 'anno': {
      if (!src || !('from' in src)) return null;
      return src.hold ? { hold: src.hold } : shut(src.on) ? { hold: 'locked' } : { ok: true, after: src.to };
    }
    case 'zero':
    case 'defp':
      return move(f.name, set.to[kind]);
    case 'layer':
      return isBare(file, f.name) ? { ok: true, bare: true } : move(f.name, set.to.layers.get(tableKey(f.name)) ?? '');
    case 'font': {
      const to = set.to.fonts.get(f.name);
      return to ? { ok: true, after: to } : { need: 'font' };
    }
    case 'unit':
      return f.mine === '0' ? { ok: true } : { hold: 'drawn' };
    case 'empty':
      return { ok: true };
  }
}

/** 고를 수 있는 것들 */
export const fixables = (set: CheckSet, kind: FixKind): Finding[] => set.findings.filter((f) => f.kind === kind && ((r) => !!r && 'ok' in r)(remedyOf(set, f)));

/** 도면 하나에서 고른 것을 할 일로 */
export function jobOf(set: CheckSet, file: CheckFile): FixJob {
  const job = noJob();
  const layers = new Set<string>();
  for (const f of set.findings) {
    if (f.file !== file || !set.isChosen(f)) continue;
    const r = remedyOf(set, f);
    if (!r || !('ok' in r)) continue;
    const { src } = f;
    if ((f.kind === 'tag' || f.kind === 'index') && f.put) job.cells.push({ kind: f.kind, ...f.put });
    else if (f.kind === 'dim' && src && 'at' in src) {
      job.dims.push(src.at);
      if ('fix' in src && 'to' in src.fix) job.lfac.push({ at: src.at });
    } else if (f.kind === 'lfac' && src && 'was' in src) job.lfac.push({ at: src.at });
    else if (f.kind === 'twin' && src && 'drop' in src) job.drop.push(...src.drop);
    else if (f.kind === 'lock') job.lock.push(...f.spot!.handles);
    else if (f.kind === 'anno') job.anno.push(...f.spot!.handles);
    else if (f.kind === 'font') job.fonts.push({ from: f.name, to: r.after! });
    else if (f.kind === 'unit') job.unit = Number(f.other);
    else if (f.kind === 'empty') {
      job.empty.blocks = file.facts!.unused.blocks;
      for (const l of [...file.facts!.unused.layers, ...file.facts!.unused.inner]) if (!set.standard?.layers.has(tableKey(l))) layers.add(l);
    } else if (r.bare) layers.add(f.name);
    else if (r.to) job.moves.push({ from: r.from!.name, to: r.to, ...(f.kind === 'layer' ? {} : { space: f.spot!.space }) });
  }
  job.empty.layers = [...layers];
  return job;
}

/** 고치면 어떻게 되는지를 글로 */
export function remedyText(f: Finding, r: Remedy, word: Word, fill: Fill): string {
  if ('hold' in r) return `${word('고칠 수 없음')}: ${word(HOLDS[r.hold])}`;
  if ('need' in r) return word(r.need === 'layer' ? '「고치기」에서 옮길 도면층을 고르십시오' : '「고치기」에서 바꿀 글꼴을 고르십시오');
  switch (f.kind) {
    case 'twin':
      return fill('{0}개를 지움', String(f.n - (r.left ?? 0))) + (r.left ? ` · ${fill('{0}개는 가리키는 것이 있어 그대로 둠', String(r.left))}` : '');
    case 'lock':
      return word('잠금');
    case 'unit':
      return word('단위만 적고 객체의 크기는 그대로 둠');
    case 'empty':
      return word('지움');
    case 'zero':
    case 'defp':
    case 'layer': {
      if (r.bare) return word('빈 도면층이라 지움');
      const { from, to } = r as { from: LayerLook; to: LayerLook };
      return [to.name, ...(r.made ? [word('도면에 새로 만듦')] : []), ...(sameLook(from, to) ? [] : [word('도면층을 따르는 색 · 선종류가 달라짐')]), ...(to.plot ? [] : [word('인쇄하지 않는 도면층')])].join(' · ');
    }
    default:
      return r.after ?? '';
  }
}

/** 고친 것 하나를 글로: [무엇이 어떻게, 그대로 둔 까닭] */
export function lineText(l: FixLine, word: Word, fill: Fill): string {
  const n = fill('객체 {0}개', String(l.n));
  const inBlock = l.block ? ` · ${word('블록')} ${l.block}` : '';
  switch (l.kind) {
    case 'tag':
    case 'index':
    case 'dim':
      return `${[l.before, l.after].filter(Boolean).join(' → ')}${inBlock}`;
    case 'twin':
      return [...(l.name ? [`${word('도면층')} ${l.name}`] : []), n].join(' · ');
    case 'lock':
      return word('뷰포트 잠그기');
    case 'unit':
      return `${l.before ? word(l.before) : word('단위 없음')} → ${word(l.after)}`;
    case 'empty':
      return l.before || String(l.n);
    case 'zero':
    case 'defp':
    case 'layer':
      return `${l.before} → ${l.after} · ${n}`;
    default:
      return `${l.before} → ${l.after}`;
  }
}

/** 고친 것마다 한 줄 */
export function fixSheet(set: CheckSet, word: Word, fill: Fill, why: (f: CheckFile) => readonly string[]): ExtractResult {
  return {
    columns: ['파일', '배치', '점검 갈래', '내용', '앞의 값', '바꾼 값', '객체 수', '결과'].map(word),
    rows: set.files.flatMap((f) => [
      ...f.log.map((l) => [
        pathOf(f),
        l.block ? `${word('블록')} ${l.block}` : l.place === null ? '' : l.place || word('모형'),
        word(CHECKS[l.kind]),
        lineText(l, word, fill),
        l.kind === 'unit' && l.before ? word(l.before) : l.before,
        l.kind === 'unit' ? word(l.after) : l.after,
        String(l.n),
        l.why ? `${word('그대로 둠')}: ${word(HOLDS[l.why])}` : word('고침'),
      ]),
      ...((w) => (w.length ? [[pathOf(f), '', '', '', '', '', '', `${word('내지 않음')}: ${w.join(' ')}`]] : []))(why(f)),
    ]),
  };
}

/** 고친 것의 수: 갈래마다. 그대로 둔 것은 뺀다 */
export const fixedCounts = (log: readonly FixLine[]): [FixKind, number][] => FIX_ORDER.flatMap((k): [FixKind, number][] => ((n) => (n ? [[k, n]] : []))(log.filter((l) => l.kind === k && !l.why).length));
