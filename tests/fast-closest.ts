/**
 * 386차(CI 시간 — 사용자 지시 「매 차수마다 CI 절차를 최적화해서 소요시간이 줄어들도록」): 시험 도움(시험 파일이 아니다 — vitest include는 `.test.ts`).
 * jsdom 22(nwsapi 2.2.28)의 Element.closest는 부를 때마다 선택자 글을 다시 푼다(nwsapi ancestor → parse·makeref — 선택자 글 전체를 훑는 정규식 둘).
 * 번역층 시험(i18n-screens327 다섯)은 글 마디·요소마다 closest를 불러 en 파일 CPU 표본의 49%(그 가운데 parse 24%)가 closest였다(386차 진단 — .runtime 밖에 두지 않음).
 * 이 도우미는 한 창의 Element.prototype.closest를 DOM 규칙 그대로의 「자신부터 부모로 오르며 matches」로 바꾼다.
 * :scope가 든 선택자는 원래 것을 부른다(:scope는 처음 부른 요소를 가리키는데 오르며 matches로 보면 오른 요소가 된다). 잘못된 선택자는 matches가 같은 SyntaxError를 던진다.
 * 되돌리는 함수를 돌려준다(창을 닫아 버리는 쓰임은 부르지 않아도 된다 — 그 창의 원형만 바꾼다).
 *
 * 768차: 오를 때마다 부르던 matches가 다시 절반(en 파일 14.6초 가운데 8.7초)을 썼다 — 번역층의 SKIP은 쉼표로 이은 스물이 넘는 항목이라 nwsapi가
 * 요소마다 항목 수만큼 속성을 읽는다. 선택자를 항목으로 나누고, 항목의 끝 덩이(그 요소 자신이 맞아야 하는 부분)에서 꼭 필요한 이름 하나(태그 · 클래스 · 속성)를
 * 뽑아 표로 둔다. 요소의 이름이 표에 있을 때만 그 항목을 원래 matches로 확인하므로 답은 같다. 이름을 뽑지 못한 항목은 늘 확인한다.
 */
interface Plan {
  readonly tag: ReadonlyMap<string, string>;
  readonly cls: ReadonlyMap<string, string>;
  readonly attr: ReadonlyMap<string, string>;
  /** 이름을 뽑지 못한 항목들(쉼표로 이음). 없으면 빈 글 */
  readonly rest: string;
}

/** 따옴표 · 대괄호 · 소괄호 밖에서 sep에 맞는 글자로 나눈다 */
function split(text: string, sep: RegExp): string[] {
  const out = [''];
  let depth = 0;
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') {
      out[out.length - 1] += c + (text[++i] ?? '');
      continue;
    }
    if (quote) quote = c === quote ? '' : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    else if (!depth && sep.test(c)) {
      out.push('');
      continue;
    }
    out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

function planOf(selectors: string): Plan {
  const tag = new Map<string, string>();
  const cls = new Map<string, string>();
  const attr = new Map<string, string>();
  const rest: string[] = [];
  const put = (m: Map<string, string>, k: string, s: string) => m.set(k, m.has(k) ? `${m.get(k)}, ${s}` : s);
  for (const s of split(selectors, /,/)) {
    const last = split(s, /[\s>+~]/).at(-1)!;
    // 덩이의 맨 앞 이름 하나면 된다(필요조건). 이스케이프 · 이름 공간 · 가짜 클래스로 시작하면 뽑지 않는다
    const m = /^(?:([a-z][\w-]*)|\.(-?[a-z_][\w-]*)|\[([a-z][\w-]*)\s*(?:[~|^$*]?=[^\]]*)?\])(?![\\|\w\u0080-\uffff-])/i.exec(last);
    if (m?.[1]) put(tag, m[1].toLowerCase(), s);
    else if (m?.[2]) put(cls, m[2].toLowerCase(), s);
    else if (m?.[3]) put(attr, m[3].toLowerCase(), s);
    else rest.push(s);
  }
  return { tag, cls, attr, rest: rest.join(', ') };
}

const hit = (el: Element, p: Plan): boolean => {
  const t = p.tag.get(el.localName.toLowerCase());
  if (t && el.matches(t)) return true;
  for (const name of el.getAttributeNames()) {
    const a = p.attr.get(name.toLowerCase());
    if (a && el.matches(a)) return true;
    if (name !== 'class' || !p.cls.size) continue;
    for (const c of el.getAttribute('class')!.split(/[\t\n\f\r ]+/)) {
      const s = p.cls.get(c.toLowerCase());
      if (s && el.matches(s)) return true;
    }
  }
  return !!p.rest && el.matches(p.rest);
};

/** el.matches(selectors)와 같은 답(792차). 선택자는 한 번만 푼다 */
export function fastMatch(selectors: string): (el: Element) => boolean {
  const p = planOf(selectors);
  return (el) => hit(el, p);
}

export function fastClosest(proto: Pick<Element, 'closest'>): () => void {
  const orig = proto.closest;
  const plans = new Map<string, Plan>();
  proto.closest = function closest(this: Element, selectors: string): Element | null {
    let p = plans.get(selectors);
    if (!p) {
      if (/:scope/i.test(selectors)) return orig.call(this, selectors);
      // 잘못된 선택자는 여기서 SyntaxError를 던진다(표에 넣지 않는다)
      this.matches(selectors);
      plans.set(selectors, (p = planOf(selectors)));
    }
    for (let el: Element | null = this; el; el = el.parentElement) if (hit(el, p)) return el;
    return null;
  } as Element['closest'];
  return () => {
    proto.closest = orig;
  };
}
