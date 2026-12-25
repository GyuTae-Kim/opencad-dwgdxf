/**
 * 보낼 묶음 만들기(SENDSET — 795차)의 도면 하나: 보낼 때 드는 것을 읽고(readNeeds), 외부 참조를 묶고 · 쓰지 않는 것을 지우고 · 경로를 바꾼다(packDrawing). 워커에서 돌고 화면을
 * 모른다. 쓴 파일이 처음 도면과 같은지는 packcheck.ts가 본다.
 *
 * 묶기는 BIND(refedit/bind.ts), 지우기는 PURGE(purge.ts)의 셈이다. 어느 파일이 어느 참조인지와 새 경로는 app/sendset.ts가 정해 준다
 */
import type { BlockDef, CadDocument, Entity, ImageDefObject, Layer, UnderlayDefObject } from '../../core/model';
import { tableKey } from '../../core/model';
import { isShxFont } from '../../text/layout';
import { ShxLibrary } from '../../text/shx';
import type { BatchReport, WriteWarning } from '../../worker/protocol';
import { type Purged, purgeAll } from '../purge';
import { bindXrefOps } from '../refedit/bind';
import { seedAllocator } from '../refedit/workset';
import { applyOps, isLayoutBlock } from '../session';
import type { TitleMap } from './drawntitle';
import type { Refusal } from './job';
import { type TitleRow, readTitles } from './titles';

export interface NeedRef {
  /** 참조 블록의 열쇠와 이름 */
  key: string;
  name: string;
  /** 도면에 적힌 경로 */
  path: string;
  /** 덮어씌운 참조: 이 도면을 참조하는 도면에는 보이지 않는다 */
  overlay: boolean;
  /** 이 도면에 놓였는지. 참조 안의 참조는 이름만 적혀 있다 */
  placed: boolean;
}
export interface NeedFile {
  kind: 'image' | 'pdf' | 'other';
  path: string;
  /** PDF의 쪽 */
  page?: string;
}
/** 도면 하나를 보낼 때 드는 것 */
export interface PackNeeds {
  source: BatchReport['source'];
  refs: NeedRef[];
  files: NeedFile[];
  /** SHX 글꼴 파일의 이름(소문자)과, 트루타입 글꼴의 파일이나 이름 */
  shx: string[];
  ttf: string[];
  /** 플롯 스타일 파일(CTB · STB) */
  sheets: string[];
  titles: TitleRow[];
  /** 새 파일로 내면 사라지는 것이 있다 */
  refused?: Refusal;
}

const FILE_KIND = { IMAGEDEF: 'image', PDFDEFINITION: 'pdf', DWFDEFINITION: 'other', DGNDEFINITION: 'other' } as const;
type FileDef = ImageDefObject | UnderlayDefObject;
export const isFileDef = (o: { type: string }): o is FileDef => o.type in FILE_KIND;

export function readNeeds(doc: CadDocument, source: PackNeeds['source'], refused?: Refusal, maps?: readonly TitleMap[]): PackNeeds {
  const placed = new Set<string>();
  for (const b of doc.blocks.values()) for (const e of b.entities) if (e.type === 'INSERT') placed.add(tableKey(e.block));
  const files = [...doc.objects.values()].filter(isFileDef).filter((o) => o.fileName);
  const [shx, ttf] = [new Set<string>(), new Set<string>()];
  for (const s of doc.textStyles.values()) {
    if (s.fontFamily) ttf.add(s.fontFamily);
    else if (s.font) isShxFont(s.font) ? shx.add(`${ShxLibrary.key(s.font)}.shx`) : ttf.add(s.font);
    if (s.bigFont) shx.add(`${ShxLibrary.key(s.bigFont)}.shx`);
  }
  return {
    source,
    refs: [...doc.blocks].filter(([, b]) => b.flags & 4).map(([key, b]) => ({ key, name: b.name, path: b.xrefPath || `${b.name}.dwg`, overlay: !!(b.flags & 8), placed: placed.has(key) })),
    files: files.map((o) => ({ kind: FILE_KIND[o.type], path: o.fileName, ...('name' in o ? { page: o.name } : {}) })),
    shx: [...shx].sort(),
    ttf: [...ttf].sort(),
    sheets: [...new Set(doc.layouts.map((l) => l.plot.styleSheet).filter(Boolean))].sort(),
    titles: readTitles(doc, maps).rows,
    ...(refused ? { refused } : {}),
  };
}

/** 도면에 적힌 경로를 견주는 글 */
export const pathKey = (p: string): string => p.trim().normalize('NFC').replace(/[\\/]+/g, '/').replace(/^(?:\.\/)+/, '').toUpperCase();

export interface PackJob {
  /** 외부 참조를 묶는다 */
  bind: boolean;
  /** 쓰지 않는 것을 지운다 */
  purge: boolean;
  /** 도면에 적힌 경로(pathKey) → 새 경로. 묶은 참조 안의 것은 이 도면에서 본 경로로 찾는다 */
  paths: [string, string][];
}

/** 참조 도면들과, 어느 도면의 어느 블록이 어느 참조 도면인지. host 0이 이 도면이고 참조 도면은 1부터다 */
export interface PackRefs {
  docs: readonly CadDocument[];
  links: readonly { host: number; key: string; ref: number }[];
}

/** 참조의 도면층에 이 도면이 정해 둔 상태(`배경|벽`). VISRETAIN이 0이면 참조 파일의 것을 쓴다(화면과 같다 — app/refs.ts) */
export const ownStates = (doc: CadDocument): ReadonlyMap<string, Layer> => (doc.header.get('$VISRETAIN') === 0 ? new Map() : doc.layers);

export interface PackDone {
  /** 묶은 참조의 이름 */
  bound: string[];
  /** 묶지 못한 객체와, 파일이 없어 넣지 못한 참조 안의 참조의 수 */
  skipped: number;
  nested: number;
  purged: Purged;
}

export const newPaths = (job: Pick<PackJob, 'paths'>): ((p: string) => string) => ((m) => (p: string) => m.get(pathKey(p)) ?? p)(new Map(job.paths));

/** 도면을 바로 고친다. 참조 도면들은 그대로 둔다 */
export function packDrawing(doc: CadDocument, refs: PackRefs, job: PackJob): PackDone {
  const out: PackDone = { bound: [], skipped: 0, nested: 0, purged: {} };
  if (job.bind) {
    const all = [doc, ...refs.docs];
    const file = new Map<BlockDef, CadDocument>();
    for (const { host, key, ref } of refs.links) {
      const def = all[host]?.blocks.get(key);
      if (def && all[ref]) file.set(def, all[ref]);
    }
    const own = refs.links.filter((l) => l.host === 0);
    const placed = new Set<string>();
    for (const b of doc.blocks.values()) for (const e of b.entities) if (e.type === 'INSERT') placed.add(tableKey(e.block));
    const alloc = seedAllocator(doc);
    const layers = new Map(ownStates(doc));
    // 이 도면에 놓인 참조부터: 그 안의 참조는 함께 들어간다
    for (const { key, ref } of [...own].sort((a, b) => +placed.has(b.key) - +placed.has(a.key))) {
      const def = doc.blocks.get(key);
      if (!def || !(def.flags & 4) || !all[ref]) continue;
      const r = bindXrefOps(doc, key, all[ref], alloc.newHandle, { nested: (b) => file.get(b) ?? null, layers });
      if (!r) continue;
      applyOps(doc, r.ops);
      out.bound.push(def.name);
      out.skipped += r.skipped;
      out.nested += r.nested;
    }
    applyOps(doc, alloc.finish());
  }
  const to = newPaths(job);
  for (const [key, b] of doc.blocks) if (b.flags & 4) applyOps(doc, [{ kind: 'blockDef', key, before: b, after: { ...b, xrefPath: to(b.xrefPath || `${b.name}.dwg`) } }]);
  for (const o of [...doc.objects.values()]) {
    if (!isFileDef(o) || !o.fileName || to(o.fileName) === o.fileName) continue;
    const after = { ...o, fileName: to(o.fileName) };
    delete after.dwgRaw;
    applyOps(doc, [{ kind: 'object', key: o.handle, before: o, after }]);
  }
  if (job.purge) out.purged = purgeAll(doc);
  return out;
}

/** 단으로 나뉜 여러 줄 문자인지. R2018 전의 판에서는 단마다 하나의 문자가 된다 */
export const hasColumns = (e: Entity): boolean => e.type === 'MTEXT' && !!e.columns && e.columns.type > 0;

export interface PackReport extends PackDone {
  /** 단마다 나눠 쓴 여러 단 문자의 수 */
  columns: number;
  source: BatchReport['source'];
  /** 쓴 형식. 내지 않았으면 null */
  wrote: BatchReport['wrote'];
  /** 쓰면서 바뀌거나 빠진 것 */
  warnings: WriteWarning[];
  refused?: Refusal;
}

/** 표 항목의 이름을 쓰는 데가 모두 있는지: 없는 이름을 부르는 객체의 수 */
export function dangling(doc: CadDocument): number {
  let n = 0;
  const gone = (t: ReadonlyMap<string, unknown>, name: string | undefined, fixed: readonly string[] = []): void => {
    if (name && !t.has(tableKey(name)) && !fixed.includes(tableKey(name))) n++;
  };
  for (const [k, b] of doc.blocks) {
    if (b.flags & 4 || (!isLayoutBlock(k) && b.name.startsWith('*'))) continue;
    for (const e of b.entities) {
      gone(doc.layers, e.layer);
      gone(doc.linetypes, e.linetype, ['BYLAYER', 'BYBLOCK', 'CONTINUOUS']);
      if (e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTDEF') gone(doc.textStyles, e.style);
      if (e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE') gone(doc.dimStyles, e.dimStyle);
      if (e.type === 'INSERT') gone(doc.blocks, e.block);
    }
  }
  return n;
}
