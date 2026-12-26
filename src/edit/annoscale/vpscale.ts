/** 뷰포트의 주석 축척을 적는 레코드(799차에 app/annoscale-core.ts에서 나눔: 점검에서 고치기 — edit/check/fix.ts — 도 쓴다). 읽는 쪽은 view.ts의 storedViewportScale이다 */
import type { CadDocument, ViewportEntity, XRecordObject } from '../../core/model';
import type { EditOp } from '../session';
import { changed, dictOf, entryOf, setDictEntries, upper } from './scales';

const VP_KEY = 'ASDK_XREC_ANNOTATION_SCALE_INFO';

/** 뷰포트의 주석 축척 레코드를 쓰고(없으면 확장 사전과 함께 만든다) 바뀐 뷰포트를 돌려준다 */
export function viewportScaleOps(doc: CadDocument, vp: ViewportEntity, scaleH: string, newHandle: () => string, ops: EditOp[]): ViewportEntity {
  let out = vp;
  let xd = dictOf(doc, vp.xdict);
  if (!xd) {
    const h = newHandle();
    xd = { type: 'DICTIONARY', handle: h, owner: upper(vp.handle), entries: new Map(), hardOwner: true, cloning: 1 };
    ops.push({ kind: 'object', key: h, before: null, after: xd });
    out = { ...vp, xdict: h };
  }
  const xh = entryOf(xd, VP_KEY);
  const x = xh ? doc.objects.get(xh) : undefined;
  if (x && x.type === 'XRECORD') {
    const rec = x as XRecordObject;
    const data = rec.data.some((t) => t.code === 340) ? rec.data.map((t) => (t.code === 340 ? { code: 340, value: scaleH } : t)) : [...rec.data, { code: 340, value: scaleH }];
    ops.push({ kind: 'object', key: upper(rec.handle), before: rec, after: changed(rec, { data }) });
  } else {
    const h = newHandle();
    const rec: XRecordObject = {
      type: 'XRECORD',
      handle: h,
      owner: upper(xd.handle),
      reactors: [upper(xd.handle)],
      cloning: 1,
      data: [
        { code: 90, value: 1 },
        { code: 340, value: scaleH },
      ],
    };
    ops.push({ kind: 'object', key: h, before: null, after: rec });
    setDictEntries(doc, ops, xd, [...xd.entries, [VP_KEY, h]]);
  }
  return out;
}
