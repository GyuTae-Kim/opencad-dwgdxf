/**
 * 386차(CI 시간 — 사용자 지시 「매 차수마다 CI 절차를 최적화해서 소요시간이 줄어들도록」): 시험 도움(시험 파일이 아니다 — vitest include는 `.test.ts`).
 * jsdom 22(nwsapi 2.2.28)의 Element.closest는 부를 때마다 선택자 글을 다시 푼다(nwsapi ancestor → parse·makeref — 선택자 글 전체를 훑는 정규식 둘).
 * 번역층 시험(i18n-screens327 다섯)은 글 마디·요소마다 closest를 불러 en 파일 CPU 표본의 49%(그 가운데 parse 24%)가 closest였다(386차 진단 — .runtime 밖에 두지 않음).
 * 이 도우미는 한 창의 Element.prototype.closest를 DOM 규칙 그대로의 「자신부터 부모로 오르며 matches」로 바꾼다(matches는 nwsapi가 푼 선택자를 캐시한다).
 * :scope가 든 선택자는 원래 것을 부른다(:scope는 처음 부른 요소를 가리키는데 오르며 matches로 보면 오른 요소가 된다). 잘못된 선택자는 matches가 같은 SyntaxError를 던진다.
 * 되돌리는 함수를 돌려준다(창을 닫아 버리는 쓰임은 부르지 않아도 된다 — 그 창의 원형만 바꾼다).
 */
export function fastClosest(proto: Pick<Element, 'closest'>): () => void {
  const orig = proto.closest;
  proto.closest = function closest(this: Element, selectors: string): Element | null {
    if (/:scope/i.test(selectors)) return orig.call(this, selectors);
    for (let el: Element | null = this; el; el = el.parentElement) if (el.matches(selectors)) return el;
    return null;
  } as Element['closest'];
  return () => {
    proto.closest = orig;
  };
}
