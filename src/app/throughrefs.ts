/**
 * 넣은 도면들이 서로 어떻게 부르는지(보낼 묶음 — 795차)와, 틀이 외부 참조에 든 도면의 표제란을 그 참조와 함께 다시 읽기(800차). 여러 도면을 다루는 창들이 함께 쓴다.
 * 참조는 넣은 파일에서만 찾는다. 한 번에 한 도면과 그 참조들만 읽는다
 */
import type { NeedRef } from '../edit/batch/pack';
import type { TitleRow } from '../edit/batch/titles';
import type { DrawingFile, PackFiles } from '../worker/protocol';
import { numbered } from '../edit/batch/titletags';
import type { BatchFile } from './batchrun';
import type { EngineClient } from './engine';

export const segs = (p: string): string[] => p.split(/[\\/]+/).filter((s) => s && s !== '.');
/** 이름을 견주는 꼴: macOS에서 온 이름은 자모가 풀려 있다 */
export const same = (s: string): string => s.normalize('NFC').toLowerCase();

/** 도면에 적힌 경로가 가리키는 넣은 파일. guess = 적힌 자리에 없어 이름이 같은 여럿에서 골랐다 */
export function findFile<T>(from: BatchFile, path: string, list: readonly T[], file: (x: T) => BatchFile): { hit: T | null; guess: boolean } {
  const want = segs(path);
  const last = same(want.pop() ?? '');
  const named = list.filter((x) => file(x) !== from && [last, `${last}.dwg`].includes(same(file(x).name)));
  if (named.length < 2) return { hit: named[0] ?? null, guess: false };
  // 적힌 폴더를 그 도면의 폴더에서 푼 자리
  const at = segs(from.folder);
  for (const s of want) s === '..' ? at.pop() : at.push(s);
  const exact = named.find((x) => same(segs(file(x).folder).join('/')) === same(at.join('/')));
  if (exact) return { hit: exact, guess: false };
  const down = want.filter((s) => s !== '..').map(same);
  const score = (x: T): number => {
    const own = segs(file(x).folder).map(same);
    let n = 0;
    while (n < down.length && n < own.length && down.at(-1 - n) === own.at(-1 - n)) n++;
    return n * 2 + +(file(x).folder === from.folder);
  };
  const best = [...named].sort((a, b) => score(b) - score(a));
  return { hit: best[0]!, guess: score(best[0]!) < 2 || score(best[0]!) === score(best[1]!) };
}

/** 도면 하나가 부르는 참조들을 끝까지. 이 도면이 0번이다. to = 그 도면의 참조마다 찾은 파일 */
export function chainOf<T>(first: T, to: (x: T) => readonly { key: string; hit: T | null }[]): { files: T[]; links: PackFiles['links'] } {
  const files = [first];
  const links: PackFiles['links'] = [];
  for (let i = 0; i < files.length; i++)
    for (const { key, hit } of to(files[i]!)) {
      if (!hit) continue;
      if (!files.includes(hit)) files.push(hit);
      links.push({ host: i, key, ref: files.indexOf(hit) });
    }
  // 서로 부르는 도면: 이 도면으로 되돌아오는 참조는 풀지 않는다
  return { files: files.slice(1), links: links.filter((l) => l.ref > 0) };
}

/** 넣은 도면 하나. links · veiled = 워커가 읽은 것(edit/batch/through.ts) */
export interface Behind {
  file: BatchFile;
  links?: readonly NeedRef[];
  veiled?: readonly string[];
}

/** 풀어 보아야 하는 참조들과 그 안의 참조들. 넣은 파일에 하나도 없으면 null */
export function refsBehind(f: Behind, all: readonly Behind[]): { files: BatchFile[]; links: PackFiles['links'] } | null {
  if (!f.veiled?.length) return null;
  const { files, links } = chainOf(f, (x) => (x.links ?? []).filter((r) => x !== f || f.veiled!.includes(r.key)).map((r) => ({ key: r.key, hit: findFile(x.file, r.path, all, (o) => o.file).hit })));
  return files.length ? { files: files.map((x) => x.file), links } : null;
}
export const readBehind = async (r: { files: readonly BatchFile[]; links: PackFiles['links'] }): Promise<PackFiles> => ({ files: await Promise.all(r.files.map(async (x): Promise<DrawingFile> => ({ name: x.name, data: await x.arrayBuffer() }))), links: r.links });

/** 다시 읽을 도면 하나와 그 참조들 */
export interface ThroughJob<T extends Behind> {
  f: T;
  refs: NonNullable<ReturnType<typeof refsBehind>>;
  key: string;
}

/** 넣은 도면들의 표제란을, 틀이 든 참조와 함께 다시 읽는다. 읽지 못하면 도면만 보고 읽은 것이 남는다 */
export class SeeThrough {
  /** 읽을 때마다 새로 오는 links가 열쇠다: 도면을 다시 읽으면 참조도 다시 본다 */
  private readonly done = new WeakMap<object, string>();
  private readonly ids = new WeakMap<BatchFile, number>();
  private serial = 0;
  constructor(private readonly engine: Pick<EngineClient, 'titles'>) {}

  /** 다시 볼 도면들: 틀이 든 참조를 넣은 것. 같은 참조로 이미 본 것은 뺀다 */
  todo<T extends Behind>(all: readonly T[]): ThroughJob<T>[] {
    return all.flatMap((f) => {
      const refs = refsBehind(f, all);
      if (!refs) return [];
      for (const x of refs.files) if (!this.ids.has(x)) this.ids.set(x, ++this.serial);
      const key = refs.files.map((x) => this.ids.get(x)).join();
      return this.done.get(f.links!) === key ? [] : [{ f, refs, key }];
    });
  }

  async read<T extends Behind>({ f, refs, key }: ThroughJob<T>, live: () => boolean, put: (rows: TitleRow[], f: T) => void): Promise<void> {
    try {
      const [data, files] = [await f.file.arrayBuffer(), await readBehind(refs)];
      if (!live()) return;
      const { rows } = await this.engine.titles(f.file.name, data, undefined, files);
      if (live()) put(rows, f);
    } catch {
      // 참조 하나를 읽지 못했다: 도면만 보고 읽은 것이 남는다
    }
    if (live()) this.done.set(f.links!, key);
  }

  /**
   * 차례로 모두. titles = 그 도면에서 지금까지 읽은 줄, put = 새로 읽은 줄을 둔다. 번호를 적지 않은 표제란이 든 참조가 다른 도면의 번호를 알려 주었으면 그것은 도면이 아니라 틀이다:
   * 번호가 빠진 도면이라고 하지 않게 비운다
   */
  async all<T extends Behind>(list: readonly T[], live: () => boolean, titles: (f: T) => readonly TitleRow[], put: (rows: TitleRow[], f: T) => void): Promise<void> {
    for (const job of this.todo(list)) {
      if (!live()) return;
      const known = titles(job.f).filter(numbered).length;
      await this.read(job, live, put);
      if (!live() || titles(job.f).filter(numbered).length <= known) continue;
      for (const x of list) if (job.refs.files.includes(x.file) && titles(x).length && !titles(x).some(numbered)) put([], x);
    }
  }
}
