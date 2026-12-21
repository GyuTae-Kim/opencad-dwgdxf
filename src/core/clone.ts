/**
 * 도면 자료의 깊은 복사(97차 — 편집이 객체마다 부르는 structuredClone 대신).
 *
 * structuredClone은 값을 한 번 직렬화했다가 다시 풀어 작은 객체에도 고정비가 크다(연관 도면 MOVE 3만 개에서 해치 하나 약 6.5µs,
 * 경량 폴리선 3.2µs, 치수 5.6µs — 명령 시간의 약 5분의 1). 도면 객체는 일반 객체·배열·형식 배열·원시 값뿐이라 여기서 바로 복사한다.
 *
 * structuredClone과 같은 것: 자기 열거 속성만 같은 차례로(undefined 값 속성도), 원형은 Object.prototype, 얼린 객체도 얼리지 않은 사본,
 * NaN·-0·BigInt 그대로, 형식 배열은 같은 종류의 새 버퍼.
 * 다른 것: 형식 배열은 보는 부분만 복사한다(구조화 복제는 버퍼 전체를 복사해 읽을 때 떼어 준 덩어리 뷰 — core/f64pool.ts — 하나에 512KiB를 옮긴다).
 * 길이 0 Float64Array는 새로 만들지 않고 함께 쓰는 얼린 EMPTY_F64를 준다(736차 — 값을 쓸 칸이 없어 고칠 것이 없다. 조정점만 있는 스플라인의
 * 특성을 바꾸면 사본마다 Node 힙 200B 빈 맞춤점이 새로 생겨 객체에 남았다. 바꿀 때는 늘 새 배열을 넣는다).
 * 한 값 안에서 같은 객체를 두 곳에서 가리키면 사본은 따로따로다(구조화 복제는 함께 쓴다 — 값은 같다).
 * 배열에 붙은 번호 아닌 속성은 옮기지 않고, 객체의 기호 열쇠 속성은 그대로 옮긴다(둘 다 도면 자료에는 없다. 찾으려면 값마다 열쇠 목록을 만들어야 해 비싸다).
 * 그 밖의 값(Map·Set·Date·클래스 객체·DataView·Node Buffer 같은 형식 배열 하위 클래스·빈칸 있는 배열·함수·기호·`__proto__` 속성·아주 깊은 값)이
 * 하나라도 있으면 값 전체를 structuredClone으로 복사한다(예전과 같은 결과·같은 오류).
 */
import { EMPTY_F64 } from './f64pool';

/** 이 깊이를 넘으면(순환 참조일 수 있다) structuredClone으로 */
const MAX_DEPTH = 64;

/** 복사할 수 없음(값 전체를 structuredClone으로) */
const FAIL: unknown = Symbol('clone-fallback');

/** 버퍼를 새로 잡아 복사하는 형식 배열 종류(정확히 이 원형일 때만 — 하위 클래스는 slice가 뷰일 수 있다) */
const TYPED = new Set<object>([
  Float64Array.prototype,
  Float32Array.prototype,
  Int32Array.prototype,
  Uint32Array.prototype,
  Int16Array.prototype,
  Uint16Array.prototype,
  Int8Array.prototype,
  Uint8Array.prototype,
  Uint8ClampedArray.prototype,
  BigInt64Array.prototype,
  BigUint64Array.prototype,
]);

function copy(v: unknown, depth: number): unknown {
  if (typeof v !== 'object' || v === null) return typeof v === 'function' || typeof v === 'symbol' ? FAIL : v;
  if (depth > MAX_DEPTH) return FAIL;
  if (Array.isArray(v)) {
    const n = v.length;
    const out: unknown[] = [];
    for (let i = 0; i < n; i++) {
      // 빈칸(희소 배열)은 구조화 복제처럼 빈칸으로 두기 어렵다
      if (!(i in v)) return FAIL;
      const x: unknown = v[i];
      if (typeof x !== 'object' || x === null) {
        if (typeof x === 'function' || typeof x === 'symbol') return FAIL;
        out.push(x);
      } else {
        const y = copy(x, depth + 1);
        if (y === FAIL) return FAIL;
        out.push(y);
      }
    }
    return out;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) {
    if (TYPED.has(proto)) return proto === Float64Array.prototype && (v as Float64Array).length === 0 ? EMPTY_F64 : (v as Float64Array).slice();
    return FAIL;
  }
  // 얕은 사본을 펼치기로 만든다: 원본과 같은 숨은 클래스(속성이 객체 안에)를 이어받아, 속성을 하나씩 붙인 객체보다
  // 뒤의 읽기(워커 전송 부호화·그리기)가 빠르다. 그다음 객체 값만 사본으로 바꾼다(있는 속성에 쓰기라 모양이 그대로다)
  const out = { ...(v as Record<string, unknown>) };
  for (const k in out) {
    const x = out[k];
    if (typeof x !== 'object' || x === null) {
      if (typeof x === 'function' || typeof x === 'symbol') return FAIL;
    } else {
      // `__proto__` 이름의 속성에 쓰면 원형이 바뀐다
      if (k === '__proto__') return FAIL;
      const y = copy(x, depth + 1);
      if (y === FAIL) return FAIL;
      out[k] = y;
    }
  }
  return out;
}

/** 도면 자료(객체·블록 정의 등)를 깊이 복사한다. 다루지 않는 값이 있으면 structuredClone과 같다 */
export function cloneData<T>(v: T): T {
  const r = copy(v, 0);
  return (r === FAIL ? structuredClone(v) : r) as T;
}

/**
 * cloneData와 같되 skip에 든 맨 위 속성은 깊이 복사하지 않고 원본 값을 그대로 둔다 — 부르는 쪽이 곧바로 새 값으로 바꾸는 속성
 * (98차: 변환이 복사하자마자 버리던 해치 경계·무늬 선·씨앗점, 치수 정의점). 바꾸지 않으면 그 값을 원본과 함께 쓰게 되니 반드시 바꾼다.
 * 속성 차례와 나머지 값은 cloneData와 같다(다루지 않는 값이 나머지에 있으면 값 전체를 structuredClone으로). 맨 위가 일반 객체가 아니면 cloneData.
 */
export function cloneDataExcept<T extends object>(v: T, skip: ReadonlySet<string>): T {
  const proto = Object.getPrototypeOf(v);
  if (Array.isArray(v) || (proto !== Object.prototype && proto !== null)) return cloneData(v);
  const out = { ...(v as Record<string, unknown>) };
  for (const k in out) {
    if (skip.has(k)) continue;
    const x = out[k];
    if (typeof x !== 'object' || x === null) {
      if (typeof x === 'function' || typeof x === 'symbol') return structuredClone(v);
    } else {
      if (k === '__proto__') return structuredClone(v);
      const y = copy(x, 1);
      if (y === FAIL) return structuredClone(v);
      out[k] = y;
    }
  }
  return out as T;
}
