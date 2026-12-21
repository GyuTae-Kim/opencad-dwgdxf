/**
 * 워커 → 메인 문서 전송용 값 부호화(구조화 복제를 대신한다).
 *
 * 수백만 객체의 문서를 postMessage로 그냥 보내면 메인 스레드의 역직렬화가 수 초~수십 초 걸린다
 * (V8은 객체마다 속성 이름 문자열을 다시 읽고 속성을 하나씩 붙인다).
 * 여기서는 값 나무를 형식 배열 몇 개와 문자열 표로 바꾼다.
 * - 같은 속성 이름 순서(모양)는 한 번만 적고, 메인은 모양마다 만든 객체 리터럴 함수로 객체를 만든다(숨은 클래스가 한 번에 정해진다).
 *   워커도 모양마다 속성을 이름으로 바로 읽는 쓰기 함수를 만들어 쓴다(속성 읽기가 한 모양만 보고, 수 값을 상자에 담지 않는다).
 *   속성 자리·배열 안의 객체는 그 자리에서 지난번에 쓴 모양부터 맞춰 보고, 속성 자리 문자열은 그 자리의 바로 앞 문자열과 같으면 표를 찾지 않는다
 *   (89차 — 둘 다 찾은 결과와 같은 번호를 쓰므로 부호화 결과는 바이트까지 그대로다).
 * - 수는 Float64Array, 짧은 문자열은 표 하나(같은 값은 한 번), 바이트 배열은 버퍼 하나에 모은다(모두 transfer로 옮긴다).
 * - 수만 든 배열(폴리선 평탄 좌표·매듭 등)은 값마다 태그를 쓰지 않고 수 배열에 이어 적는다(되살리면 상자 없는 실수 배열).
 * - 얼린 객체(공유 색 등)·얼린 배열·얼린 형식 배열(공유 빈 목록·빈 평탄 좌표 — 735차)은 같은 값으로 다시 만든다(구조화 복제처럼 한 번 보낸 안에서 공유를 지킨다).
 * - 순환 참조·함수·BigInt·희소 배열처럼 다루지 않는 값이 있으면 encode가 null을 돌려준다(그때는 구조화 복제로 보낸다).
 * - 얼리지 않은 같은 객체를 두 번 만나면 사본 둘을 만든다(구조화 복제는 하나로 되살린다). 그래서는 안 되는 곳은 Encoder에 seen을 준다(129차).
 * 구조화 복제와 같게: 객체는 자기 열거 문자열 속성만(프로토타입은 버린다), undefined 값 속성도 남긴다, NaN·-0도 그대로.
 */

const T_UNDEF = 0;
const T_NULL = 1;
const T_FALSE = 2;
const T_TRUE = 3;
const T_NUM = 4;
const T_STR = 5;
const T_OBJ = 6;
const T_ARR = 7;
const T_MAP = 8;
const T_SET = 9;
const T_BIN = 10;
/** 앞서 만든 얼린 객체 다시 쓰기 */
const T_REF = 11;
/** 얼린 객체(처음): 모양 + 값, 다시 쓰도록 번호를 매긴다 */
const T_FROZEN = 12;
/** 작은 정수(0~255): 수 배열 대신 tags 다음 바이트에 */
const T_U8 = 13;
/** 수만 든 배열(정점 평탄 좌표·매듭 등): 길이 + 수 배열에 이어서(값마다 태그를 쓰지 않는다) */
const T_NUMS = 14;
/**
 * 얼린 배열·형식 배열(처음): 다음 값(배열·바이트 배열)을 얼린 객체와 같은 번호 줄에 넣어 T_REF로 다시 쓴다
 * (735차 — 리더가 객체마다 함께 쓰는 빈 목록 core/model.ts SHARED_EMPTY_LIST·빈 평탄 좌표 core/f64pool.ts EMPTY_F64)
 */
const T_SHARED = 15;

/** 형식 배열 종류(bins 안에서) */
const BIN_KINDS = ['Uint8Array', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array', 'Uint8ClampedArray'] as const;
type BinKind = (typeof BIN_KINDS)[number];
const BIN_CTORS: Record<BinKind, { new (b: ArrayBuffer, o: number, n: number): ArrayBufferView; BYTES_PER_ELEMENT: number }> = {
  Uint8Array,
  Int8Array,
  Uint16Array,
  Int16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
  Uint8ClampedArray,
};

/** 부호화한 값(전송할 버퍼는 transfer 목록에) */
export interface Encoded {
  tags: Uint8Array;
  nums: Float64Array;
  ints: Int32Array;
  strs: string[];
  /** 모양마다 속성 이름 */
  shapes: string[][];
  /** 바이트 배열을 이어 붙인 것(8바이트 정렬) */
  bins: Uint8Array;
}

export function encodedTransfer(e: Encoded): ArrayBuffer[] {
  return [e.tags.buffer as ArrayBuffer, e.nums.buffer as ArrayBuffer, e.ints.buffer as ArrayBuffer, e.bins.buffer as ArrayBuffer];
}

/**
 * 다 푼 부호화 자료의 버퍼를 바로 놓아 준다(96차). Decoder는 수·문자열을 꺼내 쓰고 형식 배열은 객체마다 제 버퍼로 복사하므로,
 * 다 푼 뒤에는 이 버퍼를 아무도 쓰지 않는다. 그대로 두면 다음 큰 GC까지 바깥 메모리로 남는데, V8은 바깥 메모리가 느는 만큼 큰 GC를 앞당긴다
 * (큰 문서를 받는 메인은 묶음마다 받은 버퍼와 그 복사본이 함께 쌓인다). ArrayBuffer.transfer(ES2024)로 떼어 내면 바로 줄어든다.
 * 버퍼 전체를 차지하는 배열만 떼어 낸다(다른 값과 함께 쓰는 버퍼는 두고). transfer가 없는 브라우저는 아무것도 하지 않는다.
 */
export function releaseEncoded(e: Encoded): void {
  for (const a of [e.tags, e.nums, e.ints, e.bins]) {
    const buf = a.buffer as ArrayBuffer & { transfer?: (len: number) => ArrayBuffer; detached?: boolean };
    if (typeof buf.transfer !== 'function' || buf.detached || a.byteOffset !== 0 || a.byteLength !== buf.byteLength) continue;
    buf.transfer(0);
  }
}

class Unsupported extends Error {}

/**
 * 부호화 작업 버퍼(묶음마다 새로 만들지 않고 다시 쓴다). 큰 문서에서 묶음마다 형식 배열을 두 배씩 키우면
 * 바깥 메모리 때문에 V8이 큰 GC를 자주 하고, 살아 있는 문서가 클수록 GC 한 번이 비싸다.
 */
export interface EncoderScratch {
  tags: Uint8Array;
  nums: Float64Array;
  ints: Int32Array;
  bins: Uint8Array;
}

export function encoderScratch(): EncoderScratch {
  return { tags: new Uint8Array(1 << 16), nums: new Float64Array(1 << 14), ints: new Int32Array(1 << 14), bins: new Uint8Array(0) };
}

/** 값 여러 개를 이어서 부호화한다(모양·문자열 표를 함께 쓴다). finish로 끝낸다 */
export class Encoder {
  private tags: Uint8Array;
  private nt = 0;
  private nums: Float64Array;
  private nn = 0;
  private ints: Int32Array;
  private ni = 0;
  private readonly strs: string[] = [];
  private readonly strIds = new Map<string, number>();
  private readonly shapes: string[][] = [];
  /**
   * 모양마다 속성 자리별 문자열 같은 값 찾기 점수: 같은 값이 자주 나오면(도면층 이름 등) 표에서 찾고,
   * 거의 늘 새 값이면(핸들·문자 내용) 찾지 않고 바로 표에 넣는다 — 큰 찾기 표를 줄인다.
   */
  private readonly dedupe: Int32Array[] = [];
  /** 모양마다 속성 자리별 바로 앞 문자열(표에 넣은 것) — 같으면 표를 찾지 않는다. 그 번호는 dedupe의 뒤쪽 절반에 둔다 */
  private readonly lastStr: (string | undefined)[][] = [];
  /**
   * 모양마다 속성 자리별 지난번 객체 값의 모양 번호 + 1(0 = 아직 없음). 같은 자리의 다음 객체는 이 모양부터 맞춰 본다
   * (점·색·바꾸기 전 객체처럼 자리마다 모양이 거의 같다)
   */
  private readonly guesses: Int32Array[] = [];
  /** 모양마다 만든 값 쓰기 함수(없으면 일반 반복) */
  private readonly writers: (ShapeWriter | null)[] = [];
  /** 첫 속성 이름 → 속성 수별 → 그 모양들(대개 한둘이라 이름을 차례로 맞춰 본다, 최근에 맞은 것이 앞) */
  private readonly byFirst = new Map<string, number[][]>();
  private readonly emptyShape: number[] = [];
  private bins: Uint8Array;
  private nb = 0;
  private readonly frozen = new Map<object, number>();
  private readonly keyBuf: string[] = [];

  /**
   * scratch를 주면 그 버퍼를 쓰고 finish 때 (커졌으면 커진 버퍼를) 돌려놓는다 — 한 번에 Encoder 하나만 쓸 것.
   * seen을 주면 부호화한 (얼리지 않은) 객체·배열·형식 배열·Map·Set을 거기 모으고, 이미 든 것을 다시 만나면 다루지 않는 값으로 본다
   * (add가 false — 같은 객체를 사본 둘로 되살리지 않게. 미리 넣어 둔 객체를 만나도 같다 — 129차 문서 보내기의 비도형 객체)
   */
  constructor(
    private readonly scratch?: EncoderScratch,
    private readonly seen?: Set<object>,
  ) {
    const s = scratch ?? encoderScratch();
    this.tags = s.tags;
    this.nums = s.nums;
    this.ints = s.ints;
    this.bins = s.bins;
  }

  /** 값 하나를 덧붙인다. 다루지 않는 값이면 false(그때는 이 Encoder를 버린다) */
  add(v: unknown): boolean {
    try {
      this.value(v);
      return true;
    } catch (e) {
      // 순환 참조는 호출 깊이 초과로 끝난다
      if (e instanceof Unsupported || e instanceof RangeError) return false;
      throw e;
    }
  }

  finish(): Encoded {
    const sc = this.scratch;
    if (sc) {
      sc.tags = this.tags;
      sc.nums = this.nums;
      sc.ints = this.ints;
      sc.bins = this.bins;
    }
    return {
      tags: this.tags.slice(0, this.nt),
      nums: this.nums.slice(0, this.nn),
      ints: this.ints.slice(0, this.ni),
      strs: this.strs,
      shapes: this.shapes,
      bins: this.bins.slice(0, this.nb),
    };
  }

  private tag(t: number): void {
    if (this.nt >= this.tags.length) this.growTags(this.nt + 1);
    this.tags[this.nt++] = t;
  }

  private growTags(need: number): void {
    let cap = this.tags.length * 2;
    while (cap < need) cap *= 2;
    const n = new Uint8Array(cap);
    n.set(this.tags);
    this.tags = n;
  }

  private int(v: number): void {
    if (this.ni >= this.ints.length) {
      const n = new Int32Array(this.ints.length * 2);
      n.set(this.ints);
      this.ints = n;
    }
    this.ints[this.ni++] = v;
  }

  /** 수 하나(모양별 쓰기 함수가 부르므로 private이 아니다) */
  num(v: number): void {
    // 0~255 정수는 태그 다음 바이트 하나로(-0은 수로). 태그 자리는 한 번에 확인한다(97차 — 수마다 부른다)
    const nt = this.nt;
    if (nt + 2 > this.tags.length) this.growTags(nt + 2);
    if (v >= 0 && v <= 255 && (v | 0) === v && !(v === 0 && 1 / v < 0)) {
      this.tags[nt] = T_U8;
      this.tags[nt + 1] = v;
      this.nt = nt + 2;
      return;
    }
    this.tags[nt] = T_NUM;
    this.nt = nt + 1;
    if (this.nn >= this.nums.length) {
      const n = new Float64Array(this.nums.length * 2);
      n.set(this.nums);
      this.nums = n;
    }
    this.nums[this.nn++] = v;
  }

  /** 문자열(같은 값을 표에서 찾는다) */
  private str(s: string): void {
    this.tag(T_STR);
    if (s.length <= 40) {
      let id = this.strIds.get(s);
      if (id === undefined) {
        id = this.strs.length;
        this.strs.push(s);
        this.strIds.set(s, id);
      }
      this.int(id);
    } else {
      this.int(this.strs.length);
      this.strs.push(s);
    }
  }

  /**
   * 객체 속성 자리의 문자열: 그 자리 점수가 낮으면(늘 새 값) 찾지 않는다. 바로 앞에 같은 자리에 쓴 문자열과 같으면(도면층·선종류 이름 등)
   * 표를 찾지 않고 그 번호를 쓴다(표에서 찾은 번호와 같다 — 89차: 연관 도면 MOVE 한 번에 표를 찾던 자리 문자열 83만 개 가운데 62만 개가 바로 앞과 같았다).
   * 모양별 쓰기 함수가 부르므로 private이 아니다
   */
  slotStr(s: string, score: Int32Array, i: number, last: (string | undefined)[]): void {
    const sc = score[i]!;
    if (sc < -32 || s.length > 40) {
      this.tag(T_STR);
      this.int(this.strs.length);
      this.strs.push(s);
      return;
    }
    this.tag(T_STR);
    const at = (score.length >> 1) + i;
    let id: number;
    if (last[i] === s) {
      id = score[at]!;
      if (sc < 1024) score[i] = sc + 4;
    } else {
      const found = this.strIds.get(s);
      if (found === undefined) {
        id = this.strs.length;
        this.strs.push(s);
        this.strIds.set(s, id);
        score[i] = sc - 1;
      } else {
        id = found;
        if (sc < 1024) score[i] = sc + 4;
      }
      last[i] = s;
      score[at] = id;
    }
    this.int(id);
  }

  /** 값 하나(모양별 쓰기 함수가 부르므로 private이 아니다) */
  value(v: unknown): void {
    switch (typeof v) {
      case 'number':
        this.num(v);
        return;
      case 'string':
        this.str(v);
        return;
      case 'boolean':
        this.tag(v ? T_TRUE : T_FALSE);
        return;
      case 'undefined':
        this.tag(T_UNDEF);
        return;
      case 'object':
        if (v === null) this.tag(T_NULL);
        else this.object(v);
        return;
      default:
        throw new Unsupported();
    }
  }

  /**
   * 객체 속성 자리의 수·문자열이 아닌 값: 일반 객체면 그 자리에서 지난번에 쓴 모양부터 맞춰 본다(value와 같은 결과).
   * 모양별 쓰기 함수가 부르므로 private이 아니다
   */
  slotVal(v: unknown, guesses: Int32Array, i: number): void {
    if (typeof v !== 'object' || v === null) {
      this.value(v);
      return;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto === Object.prototype || proto === null) {
      const id = this.record(v as Record<string, unknown>, true, guesses[i]! - 1);
      if (id >= 0) guesses[i] = id + 1;
    } else this.nonPlain(v);
  }

  private object(o: object): void {
    const proto = Object.getPrototypeOf(o);
    if (proto === Object.prototype || proto === null) {
      this.record(o as Record<string, unknown>, true, -1);
      return;
    }
    this.nonPlain(o);
  }

  /** 일반 객체가 아닌 객체(원형이 Object.prototype도 null도 아님): 배열·형식 배열·Map·Set, 그 밖은 제 열거 속성만 */
  private nonPlain(o: object): void {
    // 얼린 배열·형식 배열(735차 — 리더가 객체마다 함께 쓰는 빈 목록·빈 평탄 좌표)은 얼린 객체처럼 한 번만 적고 다시 쓴다(seen 밖 — 함께 쓰는 값이다)
    if ((Array.isArray(o) || ArrayBuffer.isView(o)) && Object.isFrozen(o)) {
      const id = this.frozen.get(o);
      if (id !== undefined) {
        this.tag(T_REF);
        this.int(id);
        return;
      }
      this.frozen.set(o, this.frozen.size);
      this.tag(T_SHARED);
      if (Array.isArray(o)) this.array(o);
      else this.bin(o as ArrayBufferView);
      return;
    }
    const seen = this.seen;
    if (seen) {
      if (seen.has(o)) throw new Unsupported();
      seen.add(o);
    }
    if (Array.isArray(o)) {
      this.array(o);
      return;
    }
    if (ArrayBuffer.isView(o)) {
      this.bin(o);
      return;
    }
    if (o instanceof Map) {
      this.tag(T_MAP);
      this.int(o.size);
      for (const [k, val] of o) {
        this.value(k);
        this.value(val);
      }
      return;
    }
    if (o instanceof Set) {
      this.tag(T_SET);
      this.int(o.size);
      for (const k of o) this.value(k);
      return;
    }
    // 구조화 복제가 다루지 않거나 다르게 다루는 것(Date, RegExp, ArrayBuffer, Error, Promise …)
    if (o instanceof Date || o instanceof RegExp || o instanceof ArrayBuffer || o instanceof Error || typeof (o as { then?: unknown }).then === 'function') throw new Unsupported();
    this.record(o as Record<string, unknown>, false, -1);
  }

  /** 배열(수만 들었으면 수 배열에 이어서) */
  private array(o: readonly unknown[]): void {
    const n = o.length;
    if (n > 1 && allNumbers(o, n)) {
      this.numbers(o as readonly number[], n);
      return;
    }
    this.tag(T_ARR);
    this.int(n);
    // 배열 안 일반 객체는 바로 앞 객체의 모양부터 맞춰 본다(확장 자료 항목·블록 안 객체 등)
    let guess = -1;
    for (let i = 0; i < n; i++) {
      if (!(i in o)) throw new Unsupported();
      const v: unknown = o[i];
      if (typeof v !== 'object' || v === null) {
        this.value(v);
        continue;
      }
      const proto = Object.getPrototypeOf(v);
      if (proto === Object.prototype || proto === null) {
        const id = this.record(v as Record<string, unknown>, true, guess);
        if (id >= 0) guess = id;
      } else this.nonPlain(v);
    }
  }

  /**
   * 객체: 얼렸으면 같은 객체 다시 쓰기, 아니면 모양 번호 + 값들. guess는 짐작한 모양(-1 = 없음) — 이름이 차례대로 같으면
   * 모양 찾기(shapeOf)를 건너뛴다(이름 차례마다 모양은 하나뿐이라 찾은 번호와 같다). 쓴 모양 번호를 돌려준다(다시 쓰기는 -1).
   * 일반 객체가 아닌 것(simple 거짓)은 nonPlain이 이미 seen을 보았다
   */
  private record(o: Record<string, unknown>, simple: boolean, guess: number): number {
    if (Object.isFrozen(o)) {
      const id = this.frozen.get(o);
      if (id !== undefined) {
        this.tag(T_REF);
        this.int(id);
        return -1;
      }
      this.frozen.set(o, this.frozen.size);
      this.tag(T_FROZEN);
    } else {
      const seen = this.seen;
      if (simple && seen) {
        if (seen.has(o)) throw new Unsupported();
        seen.add(o);
      }
      this.tag(T_OBJ);
    }
    const keys = this.keyBuf;
    let nk = 0;
    let id: number;
    // 일반 객체는 for-in이 자기 속성만 돈다(V8 열거 캐시를 써서 빠르다)
    if (simple && guess >= 0) {
      // 짐작한 모양의 이름과 차례대로 견주기만 한다(97차 — 대개 맞으므로 이름을 모으지 않는다). 어긋나면 처음부터 모아 찾는다
      const names = this.shapes[guess]!;
      const len = names.length;
      let same = true;
      for (const k in o) {
        if (nk >= len || names[nk] !== k) {
          same = false;
          break;
        }
        nk++;
      }
      if (same && nk === len) id = guess;
      else {
        nk = 0;
        for (const k in o) keys[nk++] = k;
        id = this.shapeOf(keys, nk);
      }
    } else {
      if (simple) for (const k in o) keys[nk++] = k;
      else for (const k of Object.keys(o)) keys[nk++] = k;
      id = this.shapeOf(keys, nk);
    }
    this.int(id);
    const score = this.dedupe[id]!;
    const last = this.lastStr[id]!;
    const guesses = this.guesses[id]!;
    const wr = this.writers[id];
    if (wr) {
      wr(o, this, score, last, guesses);
      return id;
    }
    // keyBuf는 하위 객체가 다시 쓰므로 모양에서 이름을 읽는다
    const names = this.shapes[id]!;
    for (let i = 0; i < nk; i++) {
      const v = o[names[i]!];
      if (typeof v === 'string') this.slotStr(v, score, i, last);
      else this.slotVal(v, guesses, i);
    }
    return id;
  }

  private shapeOf(keys: string[], nk: number): number {
    let cands: number[] = this.emptyShape;
    if (nk) {
      let byLen = this.byFirst.get(keys[0]!);
      if (!byLen) this.byFirst.set(keys[0]!, (byLen = []));
      cands = byLen[nk] ??= [];
    }
    for (let c = 0; c < cands.length; c++) {
      const id = cands[c]!;
      const s = this.shapes[id]!;
      let i = 1;
      while (i < nk && s[i] === keys[i]) i++;
      if (i < nk) continue;
      if (c > 0) {
        // 최근에 맞은 모양을 앞으로
        cands[c] = cands[0]!;
        cands[0] = id;
      }
      return id;
    }
    const id = this.shapes.length;
    this.shapes.push(keys.slice(0, nk));
    // 앞 절반은 자리별 점수, 뒤 절반은 자리별 바로 앞 문자열의 번호
    this.dedupe.push(new Int32Array(nk * 2));
    this.lastStr.push(new Array<string | undefined>(nk));
    this.guesses.push(new Int32Array(nk));
    this.writers.push(makeWriter(this.shapes[id]!));
    cands.push(id);
    return id;
  }

  /** 수만 든 배열 */
  private numbers(a: readonly number[], n: number): void {
    this.tag(T_NUMS);
    this.int(n);
    let nn = this.nn;
    if (nn + n > this.nums.length) {
      let cap = this.nums.length * 2;
      while (cap < nn + n) cap *= 2;
      const g = new Float64Array(cap);
      g.set(this.nums.subarray(0, nn));
      this.nums = g;
    }
    const nums = this.nums;
    for (let i = 0; i < n; i++) nums[nn++] = a[i]!;
    this.nn = nn;
  }

  private bin(v: ArrayBufferView): void {
    // 바이트 배열(원본 본문 등 — 129차 실제 도면 51개의 비도형 객체에 94만 개)은 이름을 찾지 않고 그대로 옮긴다(같은 종류 번호·같은 바이트)
    const u8 = v.constructor === Uint8Array;
    const kind = u8 ? 0 : BIN_KINDS.indexOf(v.constructor.name as BinKind);
    if (kind < 0) throw new Unsupported();
    const bytes = v.byteLength;
    const at = (this.nb + 7) & ~7;
    if (at + bytes > this.bins.length) {
      let cap = Math.max(1 << 16, this.bins.length * 2);
      while (cap < at + bytes) cap *= 2;
      const n = new Uint8Array(cap);
      n.set(this.bins.subarray(0, this.nb));
      this.bins = n;
    }
    this.bins.set(u8 ? (v as Uint8Array) : new Uint8Array(v.buffer, v.byteOffset, bytes), at);
    this.nb = at + bytes;
    this.tag(T_BIN);
    this.int(kind);
    this.int(at);
    this.int(bytes);
  }
}

/**
 * 모양 → 값 쓰기 함수: 속성을 이름으로 바로 읽는다. 모양마다 함수가 따로라 속성 읽기가 한 모양의 객체만 보게 되어
 * 일반 반복(o[이름])보다 빠르다. eval을 막은 환경이면 null(일반 반복).
 */
type ShapeWriter = (o: Record<string, unknown>, w: Encoder, score: Int32Array, last: (string | undefined)[], guesses: Int32Array) => void;

function makeWriter(keys: string[]): ShapeWriter | null {
  if (keys.some((k) => k === '__proto__')) return null;
  try {
    // 수는 바로 num으로(일반 value를 거치면 실수 속성 값을 상자에 담느라 수마다 할당한다)
    const body = keys.map((k, i) => `v = o[${JSON.stringify(k)}];\nif (typeof v === 'number') w.num(v);\nelse if (typeof v === 'string') w.slotStr(v, s, ${i}, l);\nelse w.slotVal(v, g, ${i});`).join('\n');
    return new Function('o', 'w', 's', 'l', 'g', `let v;\n${body}`) as ShapeWriter;
  } catch {
    return null;
  }
}

/** 배열 값이 모두 수인지(빈칸이 있으면 아니다) */
function allNumbers(a: readonly unknown[], n: number): boolean {
  for (let i = 0; i < n; i++) if (typeof a[i] !== 'number') return false;
  return true;
}

/** 모양 → 객체 리터럴 함수(속성 순서대로 r()을 부른다) */
type Factory = (r: () => unknown) => Record<string, unknown>;

function makeFactory(keys: string[]): Factory {
  const safe = keys.every((k) => k !== '__proto__');
  if (safe) {
    try {
      const body = `return {${keys.map((k) => `${JSON.stringify(k)}: r()`).join(',')}};`;
      return new Function('r', body) as Factory;
    } catch {
      /* eval을 막은 환경: 아래 일반 함수 */
    }
  }
  return (r) => {
    const o: Record<string, unknown> = {};
    for (const k of keys) Object.defineProperty(o, k, { value: r(), writable: true, enumerable: true, configurable: true });
    return o;
  };
}

/** Encoder가 만든 값들을 차례로 되살린다(같은 Encoded에서 add한 순서대로 next를 부른다) */
export class Decoder {
  private ti = 0;
  private ni = 0;
  private ii = 0;
  private readonly factories: (Factory | undefined)[];
  private readonly frozen: unknown[] = [];
  private readonly r: () => unknown;

  constructor(private readonly e: Encoded) {
    this.factories = new Array(e.shapes.length);
    this.r = () => this.read();
  }

  next(): unknown {
    return this.read();
  }

  /** 읽을 값이 남았는지 */
  more(): boolean {
    return this.ti < this.e.tags.length;
  }

  private factory(id: number): Factory {
    let f = this.factories[id];
    if (!f) this.factories[id] = f = makeFactory(this.e.shapes[id]!);
    return f;
  }

  private read(): unknown {
    const e = this.e;
    const t = e.tags[this.ti++]!;
    switch (t) {
      case T_U8:
        return e.tags[this.ti++]!;
      case T_NUM: {
        // 정수는 정수로 돌려준다(96차). 실수 배열에서 읽은 값을 그대로 돌려주면 최적화 단계에 따라 -1 같은 정수도 상자 든 실수가 되어,
        // 객체 리터럴의 정수 칸(선가중치·투명도 등)이 실수 칸으로 바뀌고 그 모양의 모든 객체가 그 칸마다 실수 상자를 하나씩 더 든다.
        // 값은 같다(-0·NaN·int32 밖의 수는 그대로)
        const v = e.nums[this.ni++]!;
        return (v | 0) === v && (v !== 0 || 1 / v > 0) ? v | 0 : v;
      }
      case T_STR:
        return e.strs[e.ints[this.ii++]!]!;
      case T_OBJ:
        return this.factory(e.ints[this.ii++]!)(this.r);
      case T_UNDEF:
        return undefined;
      case T_NULL:
        return null;
      case T_FALSE:
        return false;
      case T_TRUE:
        return true;
      case T_ARR: {
        const n = e.ints[this.ii++]!;
        const a = new Array(n);
        for (let i = 0; i < n; i++) a[i] = this.read();
        return a;
      }
      case T_NUMS: {
        // new Array(n)에 차례로 넣으면 꼭 맞는 크기의 실수 배열(상자 없음)이 된다
        const n = e.ints[this.ii++]!;
        const a = new Array<number>(n);
        const nums = e.nums;
        let ni = this.ni;
        for (let i = 0; i < n; i++) a[i] = nums[ni++]!;
        this.ni = ni;
        return a;
      }
      case T_MAP: {
        const n = e.ints[this.ii++]!;
        const m = new Map();
        for (let i = 0; i < n; i++) {
          const k = this.read();
          m.set(k, this.read());
        }
        return m;
      }
      case T_SET: {
        const n = e.ints[this.ii++]!;
        const s = new Set();
        for (let i = 0; i < n; i++) s.add(this.read());
        return s;
      }
      case T_BIN: {
        const k = e.ints[this.ii++]!;
        const at = e.ints[this.ii++]!;
        const bytes = e.ints[this.ii++]!;
        // 바이트 배열은 slice로(제 버퍼, 차림 0 — 아래와 같은 값). 작은 배열(V8은 64바이트 이하)은 버퍼를 따로 잡지 않고 힙 안에 만들어
        // 실제 도면 51개 비도형 객체 풀기가 476 → 270ms였다(129차 Node — 바이트 배열 94만 개의 65%가 64바이트 이하)
        if (k === 0) return e.bins.slice(at, at + bytes);
        const kind = BIN_KINDS[k]!;
        const C = BIN_CTORS[kind];
        // 객체마다 제 버퍼(구조화 복제와 같게 — 뷰가 큰 버퍼를 붙잡거나 다시 보낼 때 통째로 가지 않게)
        const buf = e.bins.buffer.slice(e.bins.byteOffset + at, e.bins.byteOffset + at + bytes) as ArrayBuffer;
        return new C(buf, 0, bytes / C.BYTES_PER_ELEMENT);
      }
      case T_FROZEN: {
        // 구조화 복제처럼 얼리지 않은 사본(한 번 보낸 안에서 함께 쓴다)
        const slot = this.frozen.length;
        this.frozen.push(undefined);
        const o = this.factory(e.ints[this.ii++]!)(this.r);
        this.frozen[slot] = o;
        return o;
      }
      case T_SHARED: {
        // 얼린 객체처럼 얼리지 않은 사본을 한 번 보낸 안에서 함께 쓴다(735차 — 번호는 값을 읽기 전에 잡는다: 부호화도 값 앞에서 매겼다)
        const slot = this.frozen.length;
        this.frozen.push(undefined);
        const v = this.read();
        this.frozen[slot] = v;
        return v;
      }
      case T_REF:
        return this.frozen[e.ints[this.ii++]!];
    }
    throw new Error(`부호화 자료가 올바르지 않습니다(태그 ${t})`);
  }
}
