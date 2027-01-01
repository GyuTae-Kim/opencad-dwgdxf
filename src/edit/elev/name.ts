/** 앱이 넣은 전개도와 방향 표시인지(819차). 도면을 평면으로 읽는 셈들이 함께 쓴다: 전개도의 테두리를 벽으로, 방향 표시의 동그라미를 방 안의 도형으로 보지 않는다 */
import type { Entity, InsertEntity } from '../../core/model';
import { isBasisMark } from '../basis/mark';

export const ELEV_APP = 'OPENCAD_ELEV';
/** 줄눈의 그림과 타일의 표(820차)도 평면이 아니다 */
export const TILE_APP = 'OPENCAD_TILE';
/** 천장의 줄눈과 표(830차) */
export const CEIL_APP = 'OPENCAD_CEIL';
export const isCeilMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === CEIL_APP);
export const isTileMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === TILE_APP) || isCeilMark(e);
/** 전기 회로의 번호와 화살표와 부하표(822차). 앱이 넣은 것이라 배선이나 방의 이름으로 읽지 않는다 */
export const CIRCUIT_APP = 'OPENCAD_CIRC';
export const isCircuitMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === CIRCUIT_APP);
export const isElevMark = (e: Entity | undefined): e is InsertEntity => e?.type === 'INSERT' && !!e.xdata?.some((x) => x.app === ELEV_APP);
/** 앱이 넣은 것이라 방을 재거나 방의 이름을 읽을 때 보지 않는 것: 면적 산출 근거의 그림과 전개도와 줄눈 */
export const isAside = (e: Entity | undefined): boolean => isBasisMark(e) || isElevMark(e) || isTileMark(e) || isCircuitMark(e);
