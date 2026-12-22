/**
 * 다각형 뷰포트의 확정 고리(755차): 편집이 끝난 트랜잭션에서 뷰포트와 자르기 경계의 짝을 맞춘다. 같은 트랜잭션에 더하므로 명령 취소 한 단계다.
 *  - 비스듬히 돌린 네모 뷰포트 → 돌아간 네모를 경계 객체로 만들어 잇는다(edit/geom/vpframe.ts).
 *  - 함께 복사한 뷰포트와 경계 → 복사본끼리 잇는다. 뷰포트만 복사했으면 네모 틀로.
 *  - 경계를 지웠으면 네모 틀로, 뷰포트나 경계의 모양이 바뀌었으면 틀을 경계의 범위로 맞춘다. 보이는 그림의 자리와 축척은 그대로.
 */
import type { Entity, ViewportEntity } from '../core/model';
import { normalizeHandle } from '../core/model';
import { packLwPoints } from '../core/lwpoly';
import type { EditOp, Transaction } from '../edit/session';
import { copySourceOf } from '../edit/geom/query';
import { VP_NONRECT, dropClip, relinkClip, turnedFrameOf } from '../edit/geom/vpframe';
import { paperToModel, viewCenterFor } from '../edit/viewtools/vpsync';
import type { App } from './app';
import type { DocState } from './docstate';
import { addHook } from './hooks';
import { outlineOf } from './scene';

/** 틀을 경계의 범위로. 종이에 보이는 모형 점과 축척은 그대로다 */
export function fitToClip(v: ViewportEntity, clip: Entity): void {
  const pts = outlineOf(clip);
  if (!pts || pts.length < 6) return;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i + 1 < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]!);
    x1 = Math.max(x1, pts[i]!);
    y0 = Math.min(y0, pts[i + 1]!);
    y1 = Math.max(y1, pts[i + 1]!);
  }
  const w = x1 - x0;
  const h = y1 - y0;
  if (!(w > 0 && h > 0 && v.height > 0 && v.viewHeight > 0)) return;
  const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const tol = Math.max(w, h) * 1e-9;
  if (Math.abs(v.center.x - c.x) <= tol && Math.abs(v.center.y - c.y) <= tol && Math.abs(v.width - w) <= tol && Math.abs(v.height - h) <= tol) return;
  const k = v.height / v.viewHeight;
  v.viewCenter = viewCenterFor(v, paperToModel(v, c));
  v.center = { x: c.x, y: c.y, z: v.center.z };
  v.width = w;
  v.height = h;
  v.viewHeight = h / k;
}

function frameMoved(a: Entity, b: ViewportEntity): boolean {
  return a.type !== 'VIEWPORT' || a.center.x !== b.center.x || a.center.y !== b.center.y || a.width !== b.width || a.height !== b.height;
}

/** 트랜잭션의 뷰포트와 경계를 맞춘다. 배치를 건드리지 않은 편집은 그대로 돌려준다 */
export function viewportClipOps(st: DocState, tx: Transaction): Transaction {
  const spaces = new Set<string>();
  let last = '';
  for (const op of tx.ops) {
    if ((op.kind !== 'add' && op.kind !== 'modify' && op.kind !== 'remove') || op.block === last) continue;
    last = op.block;
    if (/^\*PAPER_SPACE/i.test(last)) spaces.add(last);
  }
  if (!spaces.size) return tx;
  const front: EditOp[] = [];
  const back: EditOp[] = [];
  for (const block of spaces) {
    /** 이 편집 뒤의 객체(바뀐 것과 새 것) */
    const now = new Map<string, Entity>();
    const gone = new Set<string>();
    const added: Entity[] = [];
    /** 바뀐 뷰포트와 새 뷰포트. before가 없으면 새 것 */
    const vps: { v: ViewportEntity; before?: Entity }[] = [];
    for (const op of tx.ops) {
      if (op.kind === 'remove' && op.block === block) gone.add(op.entity.handle);
      else if (op.kind === 'modify' && op.block === block) {
        now.set(op.before.handle, op.after);
        if (op.after.type === 'VIEWPORT') vps.push({ v: op.after, before: op.before });
      } else if (op.kind === 'add' && op.block === block) {
        now.set(op.entity.handle, op.entity);
        added.push(op.entity);
        if (op.entity.type === 'VIEWPORT') vps.push({ v: op.entity });
      }
    }
    // 복사본끼리 잇기: 같은 원본의 복사본이 여럿이면 더한 차례로 짝짓는다(배열 복사)
    const copies = new Map<string, Entity[]>();
    if (vps.some(({ v }) => v.clipBoundary && copySourceOf(v))) {
      for (const e of added) {
        const s = copySourceOf(e)?.handle;
        if (!s) continue;
        const l = copies.get(normalizeHandle(s));
        if (l) l.push(e);
        else copies.set(normalizeHandle(s), [e]);
      }
    }
    const seen = new Set<string>();
    for (const { v, before } of vps) {
      seen.add(v.handle);
      const src = copySourceOf(v);
      if (!before && src && v.clipBoundary) {
        const nth = copies.get(normalizeHandle(src.handle))?.indexOf(v) ?? -1;
        relinkClip(v, (h) => copies.get(h)?.[nth]?.handle);
      }
      const corners = turnedFrameOf(v);
      if (corners && !v.clipBoundary) {
        const clip = {
          type: 'LWPOLYLINE',
          handle: st.session.newHandle(),
          layer: v.layer,
          linetype: v.linetype,
          color: v.color,
          lineweight: v.lineweight,
          ltscale: v.ltscale,
          transparency: v.transparency,
          owner: st.doc.blocks.get(block)?.recordHandle,
          paperSpace: true,
          ...packLwPoints(corners),
          closed: true,
          plinegen: false,
          constantWidth: 0,
          elevation: 0,
        } as Entity;
        front.push({ kind: 'add', block, entity: clip });
        now.set(clip.handle, clip);
        v.clipBoundary = clip.handle;
        v.flags |= VP_NONRECT;
      }
      if (!v.clipBoundary) continue;
      if (gone.has(v.clipBoundary)) dropClip(v);
      else {
        const moved = now.get(v.clipBoundary);
        const clip = moved ?? st.doc.entityIndex.get(v.clipBoundary);
        if (clip && (moved || !before || frameMoved(before, v))) fitToClip(v, clip);
      }
    }
    // 경계만 바뀌거나 지운 뷰포트
    if (!gone.size && !now.size) continue;
    for (const e of st.doc.blocks.get(block)?.entities ?? []) {
      if (e.type !== 'VIEWPORT' || !e.clipBoundary || seen.has(e.handle) || gone.has(e.handle)) continue;
      const clip = now.get(e.clipBoundary);
      if (!clip && !gone.has(e.clipBoundary)) continue;
      const after = { ...e };
      if (clip) {
        fitToClip(after, clip);
        if (!frameMoved(e, after)) continue;
      } else dropClip(after);
      back.push({ kind: 'modify', block, before: e, after });
    }
  }
  return front.length || back.length ? { ...tx, ops: [...front, ...tx.ops, ...back] } : tx;
}

export function registerViewportClip(app: App): void {
  addHook(app.commitHooks, { name: 'vpclip', before: viewportClipOps });
}
