/** 객체의 확장 데이터 크기(AutoLISP xdsize·xdroom, 저장의 표 수식 확장 자료가 함께 쓴다) */
import type { XData } from './model';

/** 객체 하나의 확장 데이터 한도(바이트) */
export const XD_LIMIT = 16383;

const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;

/** 확장 데이터 크기(DWG EED 크기로 센다: 앱마다 머리 4바이트, 항목마다 코드 1바이트 + 값). textBytes는 글 값의 바이트 수(없으면 UTF-8) */
export function xdataSize(xs: readonly XData[], textBytes: (s: string) => number = utf8Bytes): number {
  let n = 0;
  for (const x of xs) {
    n += 4;
    for (const it of x.items) {
      n += 1;
      const v = it.value;
      switch (true) {
        case it.code === 1000:
          n += 3 + textBytes(String(v));
          break;
        case it.code === 1002:
          n += 1;
          break;
        case it.code === 1003 || it.code === 1005:
          n += 8;
          break;
        case it.code === 1004:
          n += 1 + (v instanceof Uint8Array ? v.length : 0);
          break;
        case it.code >= 1010 && it.code <= 1013:
          n += 24;
          break;
        case it.code >= 1040 && it.code <= 1042:
          n += 8;
          break;
        case it.code === 1070:
          n += 2;
          break;
        case it.code === 1071:
          n += 4;
          break;
        default:
          n += 8;
      }
    }
  }
  return n;
}
