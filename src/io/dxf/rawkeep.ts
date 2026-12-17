/**
 * 727차: 옛 판 DXF의, 그 판보다 새 종류(다중 지시선·표·나선·메시·밑그림·호 길이/꺾기 반지름 치수)의 원본 태그.
 * AutoCAD는 그 종류를 옛 판 DXF에도 그대로 쓰고 공통 칸에 프록시 그림(92·310 — DXF 참조서 「Common Group Codes for Entities」)을 함께 써,
 * 그 판의 프로그램은 그 그림으로 모양을 보인다. 이 앱의 쓰기는 프록시 그림을 만들지 못해 옛 판에서는 그 판에 있는 꼴로 바꾼다(725·726차 — io/dxf/wconvert.ts).
 * 같은 판에서 읽어 고치지 않은 것은 읽은 태그와 그림을 그대로 쓴다 — DWG 쓰기의 원본 본문(io/dwg/writer/context.ts rawFor)과 같은 판단.
 * 그래서 리더는 이 경우만 원본 태그를 남기고(io/dxf/entities.ts), 읽기를 마친 뒤(io/index.ts의 복원까지) 지문을 단다.
 */
import type { CadDocument, DxfRawEntity, Entity } from '../../core/model';
import { fingerprint } from '../dwg/rawbody';

/** 레코드 이름 → 그 종류가 생긴 판(그 전 판 DXF에서 읽으면 원본 태그를 남긴다) */
export const NEWER_KINDS: Readonly<Record<string, number>> = {
  MULTILEADER: 1021,
  MLEADER: 1021,
  HELIX: 1021,
  DWFUNDERLAY: 1021,
  DGNUNDERLAY: 1021,
  MESH: 1024,
  PDFUNDERLAY: 1024,
  ARC_DIMENSION: 1018,
  LARGE_RADIAL_DIMENSION: 1018,
  // 표는 R2004부터 — R2000 DXF의 표(AutoCAD 표본에 있다, 725차)도 DWG처럼 원본 그대로
  ACAD_TABLE: 1018,
};

/**
 * 원본 태그를 쓸지 가르는 지문: 모델 값(io/dwg/rawbody.ts — 공통 칸 뺌)과 공통 칸·핸들. 원본 그림은 그 색·도면층·선종류로 그려졌으므로
 * 공통 칸만 고쳐도 원본을 쓰지 않는다(DWG는 고치면 원본 본문을 버린다 — edit/session.ts dropRawCopy). 핸들은 복사본(새 핸들)을 가른다
 */
export function dxfFingerprint(e: Entity): string {
  return fingerprint(e) + fingerprint({ c: [e.handle, e.layer, e.linetype, e.color, e.lineweight, e.ltscale, e.transparency, !!e.invisible] });
}

/** 판 ver(1018 …)의 DXF로 그대로 쓸 원본 태그 — 같은 판에서 읽어 고치지 않았을 때만 */
export function dxfRawFor(e: Entity, ver: number): DxfRawEntity | undefined {
  const r = e.dxfRaw;
  return r && r.version === `AC${ver}` && r.fingerprint === dxfFingerprint(e) ? r : undefined;
}

/** 리더가 원본 태그를 남긴 도형(문서마다 — 읽기를 마친 뒤 지문을 단다) */
const kept = new WeakMap<CadDocument, Entity[]>();

/** 리더: 원본 태그를 남긴 도형들을 적고 지문을 단다 */
export function keepDxfRaw(doc: CadDocument, list: Entity[]): void {
  if (!list.length) return;
  kept.set(doc, list);
  sealDxfRaw(doc);
}

/** 읽기를 마친 값으로 지문을 다시 단다(io/index.ts — 읽은 뒤의 복원이 도형을 고칠 수 있다) */
export function sealDxfRaw(doc: CadDocument): void {
  for (const e of kept.get(doc) ?? []) if (e.dxfRaw) e.dxfRaw.fingerprint = dxfFingerprint(e);
}
