/**
 * 이 브라우저의 보관 값(설정·이 브라우저 시스템 변수) 한 곳(369차 — 저장소 실패 견딤 감사; 전에는 mgr-ui.ts의 prefGet/prefSet).
 * 저장소를 못 쓰거나(사생활 보호 창·저장소 끔·iframe — 닿기만 해도 SecurityError) 가득 차 쓰지 못하면(QuotaExceededError)
 * 그 값은 이 창에서만 기억한다(새로 고치면 잊는다). 읽기는 이 창 기억 먼저 — 전에는 저장소 먼저라, 가득 찬 저장소에 옛 값이 있으면
 * 이 창에서 바꾼 값을 옛 값이 가렸다. 쓰기에 성공하면 이 창 기억을 지워 다른 창이 바꾼 값도 그대로 읽는다.
 * 첫 화면 조각(theme.ts 등)은 이 모듈을 가져오지 않는다.
 */
const unsaved = new Map<string, string | null>();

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
