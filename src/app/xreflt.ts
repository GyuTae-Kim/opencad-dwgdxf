/**
 * 외부 참조의 선종류 축척(762차): 부착한 참조의 점선은 참조 도면이 아니라 이 도면의 LTSCALE로 그린다. 배치에서는 뷰포트의 배율(PSLTSCALE),
 * 모형에서는 주석 축척의 배율(MSLTSCALE)이 이 도면의 선과 똑같이 걸린다. 전에는 참조 도면의 LTSCALE 그대로라, LTSCALE 1000인 도면을
 * LTSCALE 1인 도면에 부착하면 점선이 이어진 선으로 보였다.
 *
 * 참조 파일의 장면은 제 LTSCALE로 지어 두고, 배율이 다른 도면 · 뷰포트가 쓸 장면은 워커에서 따로 받아 쥔다(받는 동안은 지어 둔 장면).
 * 무늬 선이 없는 참조는 장면 하나를 모두 함께 쓴다.
 *
 * 선종류의 재지정(763차): 이 도면이 `참조|도면층`에 준 선종류, 도면층 0 객체가 따르는 삽입 도면층의 선종류, ByBlock 객체가 따르는 부착한 객체의
 * 선종류도 같은 길로 짓는다. 참조 도면의 것과 무늬가 다르고 그 도면층을 따르는 객체가 있을 때만 장면이 하나 는다(도면층의 색 · 켜짐은 장면을 늘리지 않는다).
 */
import type { CadDocument, Linetype } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import { DressMaker, type XrefDress, dressed, patternOf, samePattern } from '../render/xrefdress';
import type { App } from './app';
import type { DocState } from './docstate';
import { MAX_ENTITIES, modelLt } from './psltscale';
import type { XrefFile } from './refs';
import { SpaceScene } from './scene';

type Host = Pick<App, 'engine'> & { view: Pick<App['view'], 'renderer' | 'requestRender'> };

interface Variant {
  /** 그 배율로 지은 참조 파일. 짓지 못했으면 null(다시 청하지 않는다) */
  file: XrefFile | null;
  used: number;
}

interface Job {
  file: XrefFile;
  k: number;
  key: string;
  dress?: XrefDress;
  asked: number;
}

/** 참조 하나에 남겨 두는 배율 수. 지금 화면이 쓰는 것은 이보다 많아도 버리지 않는다 */
const KEEP = 8;
/** 배율이 바뀌는 동안(뷰포트 확대)은 멈출 때까지 기다린다 */
const WAIT_MS = 250;
/** 한 번 그릴 때 함께 쓴 것으로 보는 사이 */
const SAME_FRAME_MS = 100;

let app: Host | null = null;
let timer = 0;
let gen = 0;
const variants = new Map<XrefFile, Map<string, Variant>>();
const jobs = new Map<string, Job>();
const running = new Map<string, Promise<void>>();

export const setXrefLtHost = (a: Host): void => void (app = a);

/** 장면이 새로 오거나 버려질 때마다 는다(고르기 자료가 다시 맞춘다) */
export const xrefLtGen = (): number => gen;

/** 도면의 LTSCALE */
export const globalLt = (d: CadDocument): number => Number(d.header.get('$LTSCALE')) || 1;

/** 이 선종류를 이 도면에서 쓰는 곳: 선종류(이어진 선이면 없음)와 그것이 든 도면 */
export interface LtRef {
  doc: CadDocument;
  type: Linetype | undefined;
}

/** 제 선종류가 따로 있어도 안에 든 것(블록 · 겹친 참조의 도면층 0 객체, 여러 줄의 요소)이 도면층의 선종류를 따를 수 있는 객체 */
const HOLDERS: ReadonlySet<string> = new Set(['INSERT', 'DIMENSION', 'LEADER', 'MULTILEADER', 'ACAD_TABLE', 'MLINE']);

/** 참조 도면에서 선종류를 도면층(대문자 이름)에서 받는 객체와 ByBlock 객체가 있는지 */
const followers = new WeakMap<SpaceScene, { layers: Set<string>; block: boolean }>();
function followersOf(file: XrefFile): { layers: Set<string>; block: boolean } {
  let r = followers.get(file.scene);
  if (!r) {
    r = { layers: new Set(), block: false };
    const names = new Set<string>();
    for (const [k, b] of file.doc.blocks)
      for (const e of b.entities) {
        const lt = e.linetype ? tableKey(e.linetype) : 'BYLAYER';
        if (lt === 'BYLAYER' || HOLDERS.has(e.type)) names.add(e.layer);
        if (lt === 'BYBLOCK' && k === MODEL_SPACE) r.block = true;
      }
    for (const n of names) r.layers.add(tableKey(n));
    followers.set(file.scene, r);
  }
  return r;
}

const ids = new Map<string, number>();
const dresses = new Map<string, { file: XrefFile; at: Dressed | null }>();

/** 입힐 선종류와 그 번호(같은 내용이면 같은 번호) */
export interface Dressed {
  dress: XrefDress;
  id: number;
}

/**
 * 참조 도면에 입힐 선종류. 그림이 달라질 것이 없으면 null.
 * key = 이 도면의 도면층 세대와 부착한 자리(같으면 지난 셈), layerOf = 참조 도면의 도면층 → 이 도면이 준 것(재지정하지 않았으면 undefined), block = 부착한 객체의 선종류
 */
export function dressOf(key: string, file: XrefFile, layerOf: (key: string) => LtRef | undefined, block: LtRef): Dressed | null {
  const had = dresses.get(key);
  if (had?.file === file) return had.at;
  const use = followersOf(file);
  const maker = new DressMaker();
  const { dress } = maker;
  for (const [k, l] of file.doc.layers) {
    const want = use.layers.has(k) ? layerOf(k) : undefined;
    if (!want || samePattern(want.doc, want.type, file.doc, patternOf(file.doc, l.linetype))) continue;
    dress.layers.push([k, want.type && want.doc === file.doc ? want.type.name : maker.name(want.doc, want.type)]);
  }
  if (use.block && block.type) dress.block = maker.name(block.doc, block.type);
  let at: Dressed | null = null;
  if (dress.layers.length || dress.block) {
    const text = JSON.stringify(dress);
    let id = ids.get(text);
    if (id === undefined) ids.set(text, (id = ids.size + 1));
    at = { dress, id };
  }
  if (dresses.size >= 256) dresses.clear();
  dresses.set(key, { file, at });
  return at;
}

/** 이 도면(st)에서 그릴 참조 파일. f = 이 도면의 선에 걸린 배율(없으면 모형 탭의 것), ask가 거짓이면 이미 받은 것만, wear = 입힐 선종류(dressOf) */
export function xrefAtLt(st: DocState, file: XrefFile, f = modelLt(st), ask = true, wear: Dressed | null = null): XrefFile {
  const { dashed } = file.scene.source;
  if ((!dashed && !wear) || file.scene.entities.length > MAX_ENTITIES) return file;
  let k = (globalLt(st.doc) * f) / globalLt(file.doc);
  if (!(k > 0) || !Number.isFinite(k) || Math.abs(k - 1) < 1e-9) k = 1;
  if (k === 1 && !wear) return file;
  const key = `${k.toPrecision(8)}|${wear?.id ?? ''}`;
  const now = performance.now();
  const v = variants.get(file)?.get(key);
  if (v) {
    if (ask) v.used = now;
    return v.file ?? file;
  }
  const id = `${file.docId}|${key}`;
  if (ask && app && !running.has(id)) {
    const job = jobs.get(id);
    if (job) job.asked = now;
    else {
      jobs.set(id, { file, k, key, dress: wear?.dress, asked: now });
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        // 배율이 바뀌는 동안 지나간 것은 짓지 않는다
        let last = 0;
        for (const j of jobs.values()) last = Math.max(last, j.asked);
        for (const [i, j] of jobs) if (j.asked < last - SAME_FRAME_MS) jobs.delete(i);
        start();
      }, WAIT_MS);
    }
  }
  return file;
}

function start(): void {
  clearTimeout(timer);
  const host = app;
  for (const [id, job] of jobs) {
    jobs.delete(id);
    if (host) running.set(id, build(host, job).finally(() => running.delete(id)));
  }
}

async function build(host: Host, { file, k, key, dress, asked }: Job): Promise<void> {
  const base = file.scene;
  let made: XrefFile | null = null;
  try {
    const msg = await host.engine.build(file.docId, MODEL_SPACE, k, undefined, undefined, dress);
    // 기다리는 사이에 다시 이었거나 참조 편집이 장면을 바꿨으면 버린다
    if (file.gone || file.scene !== base) return host.view.requestRender();
    made = { ...file, doc: dress ? dressed(file.doc, dress) : file.doc, scene: new SpaceScene(host.view.renderer, msg, MODEL_SPACE), layers: msg.layers, lt: k, dress };
  } catch {
    if (file.gone || file.scene !== base) return;
  }
  let own = variants.get(file);
  if (!own) variants.set(file, (own = new Map()));
  own.set(key, { file: made, used: performance.now() });
  for (const [i, v] of own) {
    if (own.size <= KEEP) break;
    if (v.used >= asked - SAME_FRAME_MS) continue;
    v.file?.scene.dispose(host.view.renderer);
    own.delete(i);
  }
  gen++;
  host.view.requestRender();
}

/** 청한 장면을 바로 짓고 모두 올 때까지 기다린다(출력 · 내보내기 앞) */
export async function xrefLtReady(): Promise<void> {
  start();
  await Promise.all([...running.values()]);
}

/** 이 참조 파일의 다른 배율 장면을 모두 버린다(파일을 다시 잇거나 참조 편집으로 저장할 때) */
export function dropXrefLt(file: XrefFile, renderer: App['view']['renderer']): void {
  for (const v of variants.get(file)?.values() ?? []) v.file?.scene.dispose(renderer);
  variants.delete(file);
  for (const [id, j] of jobs) if (j.file === file) jobs.delete(id);
  gen++;
}

/** 그래픽 문맥을 되찾은 뒤 다시 올린다 */
export function reuploadXrefLt(renderer: App['view']['renderer']): void {
  for (const own of variants.values()) for (const v of own.values()) v.file?.scene.reupload(renderer);
}
