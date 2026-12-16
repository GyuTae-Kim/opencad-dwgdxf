/**
 * 도면층 편집: 켜기·동결·잠금·색·선종류·선가중치·이름·만들기·지우기·현재 도면층.
 * 모두 문서의 도면층 표를 바꾸는 트랜잭션이라 저장되고 명령 취소로 되돌릴 수 있다.
 */
import type { Entity, Layer } from '../core/model';
import { tableKey } from '../core/model';
import type { EditOp, EditSession, Transaction } from '../edit/session';
import { isXrefLayer } from '../edit/layerfilter/match';
import { dropLayerFromFiltersOps } from '../edit/layerfilter/store';
import { hintOnce, modifyOp } from '../edit/session';
import type { App } from './app';
import type { DocState } from './docstate';
import { ft } from './filetext';
import { combineLayerOps } from './undocmd';

export type LayerPatch = Partial<Pick<Layer, 'off' | 'frozen' | 'locked' | 'color' | 'linetype' | 'lineweight' | 'plot' | 'transparency' | 'description'>>;

/**
 * 여러 도면층을 한 번에 바꾼다(바뀐 것이 없으면 아무것도 하지 않는다).
 * group: 명령 묶음 번호 — 한 명령이 고를 때마다 부르면(LAYOFF·LAYFRZ·LAYLCK·LAYULK) U 한 번이 명령 전체를 되돌린다(636차)
 */
export function patchLayers(app: App, label: string, patches: Iterable<[string, LayerPatch]>, group?: number): number {
  const st = app.active;
  if (!st) return 0;
  const ops: EditOp[] = [];
  for (const [name, patch] of patches) {
    const key = tableKey(name);
    const before = st.doc.layers.get(key);
    if (!before) continue;
    const after: Layer = { ...structuredClone(before), ...structuredClone(patch) };
    if (JSON.stringify(after) === JSON.stringify(before)) continue;
    ops.push({ kind: 'layer', key, before, after });
  }
  if (ops.length) st.session.commit({ label, ops, group });
  return ops.length;
}

/** 도면층 팔레트의 앞 작업(문서마다): 그 명령 취소 항목·묶음 번호·그때 받은 번호·보기 모드였는지 */
const dialogSteps = new WeakMap<EditSession, { tx: Transaction; group: number; serial: number; view: boolean }>();

/**
 * 도면층 팔레트(모드 없는 창 — 명령 밖) 작업 한 번(709차): 잇따른 팔레트 도면층 작업은 명령 취소 한 단계로 합친다 — Autodesk UNDOCTL 32
 * 「Layer property operations are grouped as a single action」(처음 값 53 — 켜짐)·UNDO 조정(C) 도면층(L). 전에는 누를 때마다 한 단계였다.
 * 잇따름: 앞 팔레트 작업 뒤로 명령이 없고(명령마다 묶음 번호가 오른다 — 받은 번호가 앞 번호 + 1) 맨 위 명령 취소 항목이 그 작업 항목 그대로이며
 * 보기 모드가 같음(보기 모드 바닥 — 251차: 편집 화면 항목에 보기 모드에서 켠 것을 합치면 보기 모드에서 되돌릴 수 없다).
 * UNDO 조정 도면층(L)이 「아니오」면 전처럼 하나씩(group 없음). 돌려주는 값은 run의 값(710차 — 팔레트 필터 작업의 알림 글·바뀐 수)
 */
export function layerDialogStep<T>(app: App, run: (group: number | undefined) => T): T {
  const s = app.active?.session;
  if (!s || !combineLayerOps(s)) return run(undefined);
  const serial = app.nextGroup();
  const last = dialogSteps.get(s);
  const group = last && last.serial + 1 === serial && last.view === app.viewOnly && s.undoTop() === last.tx ? last.group : serial;
  const out = run(group);
  const top = s.undoTop();
  if (top && top.group === group) dialogSteps.set(s, { tx: top, group, serial, view: app.viewOnly });
  return out;
}

/**
 * 외부 참조 도면층(`참조|도면층`)을 현재 도면층으로(current) 또는 이 도면 객체의 도면층으로 고른 것을 거절하는 글(쓸 수 있으면 null — 715차).
 * Autodesk 「About Name Conflicts in External References」: 외부 참조에 종속된 이름은 바로 쓸 수 없다 — 도면층을 현재로 만들어 객체를 그릴 수 없다(참조 도면이 바뀌면
 * 정의가 달라지거나 없어진다). 켜기·동결·색 같은 재지정은 전처럼 된다. 도면층 복사·이름 바꾸기·지우기·도면층 상태는 전부터 거절했다
 */
export function xrefLayerError(l: Layer | undefined, current = false): string | null {
  if (!l || !isXrefLayer(l)) return null;
  return current ? `외부 참조 도면층 "${ft(l.name)}"은(는) 현재 도면층으로 만들 수 없습니다.` : `외부 참조 도면층 "${ft(l.name)}"에는 객체를 둘 수 없습니다.`;
}

export function currentLayer(app: App): string {
  const v = app.active?.doc.header.get('$CLAYER');
  return typeof v === 'string' && v ? v : '0';
}

/** 현재 도면층을 바꾼다. group: 명령 묶음 번호(-LAYER 한 번·도면층 팔레트 잇따름 — 709차) */
export function setCurrentLayer(app: App, name: string, group?: number): boolean {
  const st = app.active;
  if (!st) return false;
  const l = st.doc.layers.get(tableKey(name));
  if (!l) return false;
  const xref = xrefLayerError(l, true);
  if (xref) {
    app.cmd.print(xref, 'err');
    return false;
  }
  if (l.frozen) {
    app.cmd.print(`동결된 도면층 "${ft(l.name)}"은(는) 현재 도면층으로 만들 수 없습니다.`, 'err');
    return false;
  }
  const before = st.doc.header.get('$CLAYER');
  if (typeof before === 'string' && tableKey(before) === tableKey(l.name)) return true;
  st.session.commit({ label: 'CLAYER', ops: [{ kind: 'header', name: '$CLAYER', before, after: l.name }], group });
  return true;
}

/** 쓸 수 없는 도면층 이름 문자 */
const BAD_NAME = /[<>/\\":;?*|,=`]/;

export function validLayerName(name: string): string | null {
  const n = name.trim();
  if (!n) return '이름이 비어 있습니다.';
  if (n.length > 255) return '이름이 너무 깁니다.';
  if (BAD_NAME.test(n)) return '이름에 < > / \\ " : ; ? * | , = ` 문자는 쓸 수 없습니다.';
  return null;
}

/** 새 도면층(이름이 겹치면 번호를 붙인다) */
export function newLayerName(app: App, base = '도면층'): string {
  const st = app.active!;
  for (let i = 1; ; i++) {
    const n = `${base}${i}`;
    if (!st.doc.layers.has(tableKey(n))) return n;
  }
}

/**
 * 새 도면층을 만든다(이름이 틀리거나 이미 있으면 알리고 null).
 * group: 명령 묶음 번호 — 다른 단계도 확정하는 명령 안에서 부르면(MVSETUP 옵션 도면층(L)) U 한 번이 명령 전체를 되돌린다(637차)
 */
export function createLayer(app: App, name: string, props: LayerPatch = {}, group?: number): Layer | null {
  const st = app.active;
  if (!st) return null;
  const err = validLayerName(name);
  if (err) {
    app.cmd.print(err, 'err');
    return null;
  }
  const key = tableKey(name.trim());
  if (st.doc.layers.has(key)) {
    app.cmd.print(`도면층 "${ft(name)}"이(가) 이미 있습니다.`, 'err');
    return null;
  }
  const layer: Layer = {
    name: name.trim(),
    handle: st.session.newHandle(),
    flags: 0,
    color: { aci: 7 },
    off: false,
    frozen: false,
    locked: false,
    linetype: 'Continuous',
    lineweight: -3,
    plot: true,
    transparency: 255,
    ...props,
  } as Layer;
  st.session.commit({ label: 'LAYER', ops: [{ kind: 'layer', key, before: null, after: layer }], group });
  return layer;
}

/** 도면마다 마지막으로 센 도면층 쓰임과 그때의 편집 세대 */
const usageOf = new WeakMap<DocState, { gen: number; used: ReadonlyMap<string, number> }>();

/**
 * 도면층을 쓰는 객체 수(블록 정의 안 포함). 편집 세대(st.gen — 명령·명령 취소·다시 하기마다 1)가 같으면 지난 셈을 다시 쓴다(411차 — 도면층 팔레트는
 * 거르기 칸 글자·행 누름마다 다시 그려 그때마다 모든 블록의 객체를 훑었다: 객체 10만에 약 8 ms씩 같은 셈). 돌려준 표는 읽기만 한다
 */
export function layerUsage(app: App): ReadonlyMap<string, number> {
  const st = app.active;
  if (!st) return new Map();
  const had = usageOf.get(st);
  if (had && had.gen === st.gen) return had.used;
  const used = new Map<string, number>();
  for (const b of st.doc.blocks.values()) {
    for (const e of b.entities) {
      const k = tableKey(e.layer);
      used.set(k, (used.get(k) ?? 0) + 1);
    }
  }
  usageOf.set(st, { gen: st.gen, used });
  return used;
}

/** 지울 수 있는지(지울 수 없으면 까닭) */
export function cannotDeleteLayer(app: App, key: string): string | null {
  const st = app.active!;
  const k = tableKey(key);
  if (k === '0') return '도면층 0은 지울 수 없습니다.';
  if (k === 'DEFPOINTS') return 'Defpoints 도면층은 지울 수 없습니다.';
  if (k === tableKey(currentLayer(app))) return '현재 도면층은 지울 수 없습니다.';
  if ((st.doc.layers.get(k)?.flags ?? 0) & 16 || k.includes('|')) return '외부 참조 도면층은 지울 수 없습니다.';
  if ((layerUsage(app).get(k) ?? 0) > 0) return '객체가 있는 도면층은 지울 수 없습니다.';
  return null;
}

/** 도면층 지우기. group: 명령 묶음 번호(도면층 팔레트 잇따름 — 709차) */
export function deleteLayer(app: App, key: string, group?: number): boolean {
  const st = app.active;
  if (!st) return false;
  const why = cannotDeleteLayer(app, key);
  if (why) {
    app.cmd.print(why, 'err');
    return false;
  }
  const k = tableKey(key);
  const before = st.doc.layers.get(k)!;
  // 그룹 필터(도면층 필터)에서도 뺀다
  const filterOps = dropLayerFromFiltersOps(st.doc, before.handle, () => st.session.newHandle());
  st.session.commit({ label: 'LAYER', ops: [...filterOps, { kind: 'layer', key: k, before, after: null }], group });
  return true;
}

/** 이름 바꾸기: 그 도면층을 쓰는 모든 객체와 현재 도면층도 함께 바꾼다. group: 명령 묶음 번호(-LAYER 한 번·도면층 팔레트 잇따름 — 709차) */
export function renameLayer(app: App, key: string, name: string, group?: number): boolean {
  const st = app.active;
  if (!st) return false;
  const k = tableKey(key);
  const before = st.doc.layers.get(k);
  if (!before) return false;
  if (k === '0' || k === 'DEFPOINTS') {
    app.cmd.print(`도면층 "${ft(before.name)}"의 이름은 바꿀 수 없습니다.`, 'err');
    return false;
  }
  const err = validLayerName(name);
  if (err) {
    app.cmd.print(err, 'err');
    return false;
  }
  const nk = tableKey(name.trim());
  if (nk !== k && st.doc.layers.has(nk)) {
    app.cmd.print(`도면층 "${ft(name)}"이(가) 이미 있습니다.`, 'err');
    return false;
  }
  const after: Layer = { ...structuredClone(before), name: name.trim() };
  const ops: EditOp[] = [];
  if (nk === k) ops.push({ kind: 'layer', key: k, before, after });
  else ops.push({ kind: 'layer', key: k, before, after: null }, { kind: 'layer', key: nk, before: null, after });
  // 바뀌는 칸만 새 객체로(110차 — 깊은 복사 없이. 확정한 문서 객체는 제자리에서 고치지 않아 나머지 칸은 원본과 함께 쓴다)
  const fix = (e: Entity): Entity | null => {
    const top = tableKey(e.layer) === k;
    const inAttribs = e.type === 'INSERT' && e.attribs.some((a) => tableKey(a.layer) === k);
    if (!top && !inAttribs) return null;
    const c = { ...e };
    if (top) c.layer = after.name;
    if (inAttribs && c.type === 'INSERT') c.attribs = c.attribs.map((a) => (tableKey(a.layer) === k ? { ...a, layer: after.name } : a));
    return c;
  };
  // 훑은 자리를 자리 짐작으로 단다(109차 — 핸들이 하나씩인 문서만, EditSession.scanHints. 적용이 큰 블록의 자리 표를 만들지 않게.
  // 판정은 바꿀 객체가 있을 때만)
  const hint = hintOnce(() => st.session.scanHints());
  for (const [bk, b] of st.doc.blocks) {
    const list = b.entities;
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!;
      const c = fix(e);
      if (c) ops.push(modifyOp(bk, e, c, hint() ? i : undefined));
    }
  }
  const cl = st.doc.header.get('$CLAYER');
  if (typeof cl === 'string' && tableKey(cl) === k) ops.push({ kind: 'header', name: '$CLAYER', before: cl, after: after.name });
  st.session.commit({ label: 'RENAME', ops, group });
  return true;
}

/** 잠긴 도면층의 객체를 빼고 돌려준다(뺀 것이 있으면 알린다). 핸들 색인에 없는 핸들도 뺀다(편집 명령의 선택이 이것에 기댄다) */
export function unlockedOnly(app: App, handles: string[]): string[] {
  const st = app.active;
  if (!st) return [];
  const out: string[] = [];
  let locked = 0;
  // 잠김은 도면층 이름마다 한 번만 찾는다(106차 — 객체 42만 개를 고른 EXPLODE는 객체마다 이름을 대문자로 바꿔 명령 시간의 약 5%였다)
  const lockedOf = new Map<string, boolean>();
  for (const h of handles) {
    const e = st.doc.entityIndex.get(h);
    if (!e) continue;
    let lk = lockedOf.get(e.layer);
    if (lk === undefined) lockedOf.set(e.layer, (lk = !!st.doc.layers.get(tableKey(e.layer))?.locked));
    if (lk) locked++;
    else out.push(h);
  }
  if (locked) app.cmd.print(`잠긴 도면층의 객체 ${locked}개는 뺐습니다.`);
  return out;
}
