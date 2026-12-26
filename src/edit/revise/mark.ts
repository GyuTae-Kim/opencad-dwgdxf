/** 개정 표시(REVISIONSET — 806차)가 도면에 넣은 것의 표지와, 손으로 그린 구름을 알아보는 셈. 확장 자료에 1000 종류 · 1000 개정 번호 · 1000 몇째 구름인지. 형식은 정한 것이다 */
import type { CadDocument, Entity, XData } from '../../core/model';
import { lwVertices } from '../../core/lwpoly';

export const REVISE_APP = 'OPENCAD_REVISION';
export interface ReviseMark {
  kind: 'cloud' | 'tag';
  no: string;
  id: string;
}
export const reviseMark = ({ kind, no, id }: ReviseMark): XData => ({ app: REVISE_APP, items: [kind, no, id].map((value) => ({ code: 1000, value: [...value].slice(0, 80).join('') })) });
export function readReviseMark(e: Entity): ReviseMark | null {
  const l = e.xdata?.find((x) => x.app === REVISE_APP)?.items.filter((i) => i.code === 1000).map((i) => String(i.value));
  return l && (l[0] === 'cloud' || l[0] === 'tag') ? { kind: l[0], no: l[1] ?? '', id: l[2] ?? '' } : null;
}

/** 구름형 수정 기호인지: REVCLOUD가 남기는 표지가 있거나, 같은 볼록도의 호로만 이어진 폴리선 */
export function isCloud(e: Entity): boolean {
  if (e.type !== 'LWPOLYLINE') return false;
  if (e.xdata?.some((x) => /^RevcloudProps$/i.test(x.app)) || readReviseMark(e)?.kind === 'cloud') return true;
  const v = lwVertices(e);
  const own = e.closed ? v : v.slice(0, -1);
  const b = own[0]?.bulge ?? 0;
  return own.length >= 4 && Math.abs(b) > 0.25 && Math.abs(b) < 0.8 && own.every((p) => Math.abs((p.bulge ?? 0) - b) < 0.03);
}
/** 번호를 다는 세모인지: 이 명령이 넣은 것이거나, 개정의 이름을 단 작은 블록이거나 */
export function isTag(e: Entity, doc: CadDocument): boolean {
  if (readReviseMark(e)?.kind === 'tag') return true;
  if (e.type !== 'INSERT' || e.attribs.length !== 1) return false;
  const def = doc.blocks.get(e.block.toUpperCase());
  return !!def && def.entities.length <= 6 && /^(?:REV|개정|DELTA|改訂|修订)/i.test(e.block) && [...e.attribs[0]!.text.trim()].length <= 4;
}
