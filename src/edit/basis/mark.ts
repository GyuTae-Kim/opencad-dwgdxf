/** 면적 산출 근거가 도면에 넣은 그림과 표의 표지(798차). 방을 다시 잴 때 나눈 선을 벽으로 보지 않고, 번호를 방의 이름으로 읽지 않게 따로 둔다 */
import type { Entity } from '../../core/model';

export const BASIS_APP = 'OPENCAD_AREA';
export const isBasisMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === BASIS_APP);
