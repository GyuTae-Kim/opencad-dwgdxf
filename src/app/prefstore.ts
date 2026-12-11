/**
 * 이 브라우저의 보관 값(설정·이 브라우저 시스템 변수) 한 곳(369차 — 저장소 실패 견딤 감사; 전에는 mgr-ui.ts의 prefGet/prefSet).
 * 저장소를 못 쓰거나(사생활 보호 창·저장소 끔·iframe — 닿기만 해도 SecurityError) 가득 차 쓰지 못하면(QuotaExceededError)
 * 그 값은 이 창에서만 기억한다(새로 고치면 잊는다). 읽기는 이 창 기억 먼저 — 전에는 저장소 먼저라, 가득 찬 저장소에 옛 값이 있으면
 * 이 창에서 바꾼 값을 옛 값이 가렸다. 쓰기에 성공하면 이 창 기억을 지워 다른 창이 바꾼 값도 그대로 읽는다.
 * 첫 화면 조각(theme.ts 등)은 이 모듈을 가져오지 않는다.
 */
const unsaved = new Map<string, string | null>();

/**
 * 사용자가 넣거나 고쳐 이 브라우저에 남는다고 믿는 것(별칭·SHX 글꼴·펜 표)을 남기지 못했을 때(400차 — 저장 실패 견딤; 전에는 별칭은 늘 「저장했습니다」,
 * 글꼴·펜 표는 알림 없이 다음에 열면 없었다). 이 세션에서는 그대로 쓴다. 자동 저장은 autosave.ts AUTOSAVE_FAILED
 */
export const NOT_KEPT = '이 브라우저에 보관하지 못했습니다(저장소가 가득 찼거나 막혔습니다). 이 세션에서만 씁니다.';

export function prefGet(key: string): string | null {
  if (unsaved.has(key)) return unsaved.get(key) ?? null;
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    // 사생활 보호 모드 등
    return null;
  }
}

/** 값을 보관한다(null이면 지운다). 이 브라우저에 남겼으면 true, 이 창에만 기억했으면 false */
export function prefSet(key: string, value: string | null): boolean {
  try {
    const store = globalThis.localStorage;
    if (store) {
      if (value === null) store.removeItem(key);
      else store.setItem(key, value);
      unsaved.delete(key);
      return true;
    }
  } catch {
    // 못 쓰거나 가득 참 — 아래에서 이 창만
  }
  unsaved.set(key, value);
  return false;
}

const kindOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isRecord = (v: unknown): v is Record<string, unknown> => kindOf(v) === 'object';
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** 수 하나인 보관 값(410차 — 저장된 값 읽기 견딤): 없거나 빈 글이면 NaN. 전에는 Number('')가 0이라 손으로 비운 값이 0(끔)으로 읽혔다 */
export const prefNumber = (raw: string | null): number => (raw === null || !raw.trim() ? NaN : Number(raw));

/**
 * 묶음 값의 칸 읽기(410차): 저장소에서 읽은 값 v(옛 판·다른 판 탭·손으로 고친 값)에서 기본값 def의 칸마다 꼴이 같고(수는 유한) ok가 받는 것만
 * 살리고 나머지 칸은 기본값 — 칸 하나가 이상해도 다른 칸은 그대로. 전에는 { ...기본값, ...v }라 공차 1e999(Infinity)·글 'false'(참)가 그대로 들었다
 */
export function prefFields<T extends object>(v: unknown, def: T, ok: (k: string, x: unknown) => boolean = () => true): T {
  const out = { ...def } as unknown as Record<string, unknown>;
  if (isRecord(v))
    for (const k of Object.keys(out)) {
      const x = v[k];
      if (kindOf(x) === kindOf(out[k]) && (typeof x !== 'number' || Number.isFinite(x)) && ok(k, x)) out[k] = x;
    }
  return out as T;
}

/**
 * 묶음 값 합치기(380차 — 여러 탭 견딤): 저장소의 지금 값(now — 다른 탭이 그 사이 바꿨을 수 있다)에 이 탭이 바꾼 칸(before → after에서
 * 달라진 칸)만 얹는다. 객체는 칸마다(안쪽 객체도 같은 꼴, after에 없는 칸은 지움), 글 목록은 모음으로(이 탭이 더하고 뺀 것만 — after 차례에
 * 다른 탭이 더한 것을 뒤에). 그 밖의 값·꼴이 다른 now(처음·깨짐)는 after. 탭 하나만 쓰면(now = before) after 그대로다
 */
export function mergeChanged<T>(now: unknown, before: T, after: T): T {
  if (same(before, after)) return (now !== undefined && kindOf(now) === kindOf(after) ? now : after) as T;
  if (isRecord(now) && isRecord(before) && isRecord(after)) {
    const out: Record<string, unknown> = { ...now };
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (same(before[k], after[k])) continue;
      if (after[k] === undefined) delete out[k];
      else out[k] = mergeChanged(now[k], before[k], after[k]);
    }
    return out as unknown as T;
  }
  if (isTexts(now) && isTexts(before) && isTexts(after)) {
    const had = new Set(before);
    const has = new Set(now);
    // 이 탭이 그대로 둔 것은 다른 탭을 따르고(다른 탭이 뺐으면 뺌), 이 탭이 더한 것은 남긴다
    const out = after.filter((x) => !had.has(x) || has.has(x));
    for (const x of now) if (!had.has(x) && !out.includes(x)) out.push(x);
    return out as unknown as T;
  }
  return after;
}

/** 보관 값을 JSON으로 읽은 것 그대로(없거나 깨졌으면 undefined — 700차, prefMerge에서 옮김) */
export function prefJson(key: string): unknown {
  try {
    const raw = prefGet(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * 묶음 값의 모르는 칸(700차): 저장소에서 읽은 값 raw에서 아는 칸(known) 밖의 칸 — 이 앱보다 새 판 탭이 더한 칸이다. 다시 쓸 때 그대로 낸다
 * (근거 Protocol Buffers 「Unknown Fields」 — SKP 486·488·STEP 497·NC 505와 같은 꼴). `__proto__`는 옮기지 않는다. 객체가 아니면 없음
 */
export function unknownFields(raw: unknown, known: readonly string[]): Record<string, unknown> {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k]) => k !== '__proto__' && !known.includes(k)));
}

/**
 * 모르는 칸(rest) 뒤에 아는 칸(v)을 얹은 JSON 글(700차). 다시 쓸 수 없을 만큼 깊은 칸(JSON.stringify RangeError)이 있으면 그 칸만 빼고 쓴다
 * (리드 결정 — 사용자가 바꾼 설정이 남는 것이 먼저이고, 다시 쓸 수 없는 칸은 어차피 지킬 수 없다; SKP 486·488과 같음)
 */
export function withUnknown(rest: Record<string, unknown>, v: object): string {
  try {
    return JSON.stringify({ ...rest, ...v });
  } catch {
    const ok = Object.entries(rest).filter(([, x]) => {
      try {
        JSON.stringify(x);
        return true;
      } catch {
        return false;
      }
    });
    return JSON.stringify({ ...Object.fromEntries(ok), ...v });
  }
}

/**
 * 묶음 값(JSON 하나에 여러 칸) 쓰기: 쓰기 직전 저장소를 다시 읽어 이 탭이 바꾼 칸만 얹어 쓴다 — 이 탭이 읽어 둔 옛 값 전체로 다시 써
 * 다른 탭이 그 사이 바꾼 다른 칸을 지우지 않게(380차). before는 이 탭이 고치기 전에 본 값, after는 고친 값. 쓴 값(합친 것)을 돌려준다.
 * 700차: 지금 값의 모르는 칸은 그대로 남고(위 합치기), 다시 쓸 수 없는 깊은 칸만 빠진다(withUnknown — 전에는 JSON.stringify가 던져 저장이 예외)
 */
export function prefMerge<T>(key: string, before: T, after: T): T {
  const merged = mergeChanged(prefJson(key), before, after);
  let text: string;
  try {
    text = JSON.stringify(merged);
  } catch {
    // 아는 칸 = before·after의 칸. 그 밖에서 다시 쓸 수 없는 칸만 뺀다(합친 값은 늘 객체 — 깊은 값은 저장소에서 온 칸뿐)
    const known = [...Object.keys(isRecord(before) ? before : {}), ...Object.keys(isRecord(after) ? after : {})];
    const m = merged as Record<string, unknown>;
    text = withUnknown(unknownFields(m, known), Object.fromEntries(Object.entries(m).filter(([k]) => known.includes(k))));
  }
  prefSet(key, text);
  return merged;
}
