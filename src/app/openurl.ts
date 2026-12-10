/**
 * 파일 주소로 열기(시작 주소 ?open=·시작 화면 「주소로 열기」 — 다섯 앱 공통 사양, 규칙은 opencad-site-kit/open-url).
 * 이 모듈은 화면 몫만 맡는다: 받지 않는 까닭 글, 다른 사이트 확인 창, 주소 입력 상자, 공유 링크 복사, 받지 못한 다른 사이트 파일의 원래 주소 열기.
 * 받기(진행 상자·취소·끝 주소 검사·이름)는 ui/shell.ts openUrl.
 */
import { openUrlLink, resolveOpenUrl, type OpenUrlRefusal, type OpenUrlTarget } from 'opencad-site-kit/open-url';
import { type MenuItem, ask, dialog, form, h, toast } from './ui/dom';

/**
 * 받지 않은 까닭 글(「파일을 받지 못했습니다: …」 뒤, 주소 입력 상자에서는 확인 글로 — 같은 글). 빈 값(empty)은 부르는 쪽이 정한다:
 * 시작 주소는 받기를 시작하지 않고(?open 없이 연 것과 같다), 주소 입력 상자는 「파일 주소를 넣으십시오.」.
 * scheme(file:·data:·javascript: 등)은 전과 같은 글 — 배포한 앱은 https라 같은 사이트 http는 없다
 */
export const OPEN_URL_REFUSALS: Readonly<Record<Exclude<OpenUrlRefusal, 'empty'>, string>> = {
  invalid: '주소를 읽을 수 없습니다.',
  scheme: 'https 주소만 열 수 있습니다.',
  insecure: '다른 사이트의 파일은 https 주소만 열 수 있습니다.',
  credentials: '사용자 이름·암호가 든 주소는 열 수 없습니다.',
};

/** 같은 사이트 주소가 다른 사이트(https)로 넘겨졌다 — 확인 창 없이 다른 사이트에서 받지 않는다 */
export const OPEN_URL_MOVED = '다른 사이트로 넘겨진 주소는 열 수 없습니다.';

/** 다른 사이트 받기가 응답 없이 실패(TypeError — CORS 막힘과 연결 끊김을 가를 수 없다) */
export const crossOriginFailure = (host: string): string =>
  `${host}에서 파일을 받지 못했습니다. 그 사이트가 다른 사이트의 파일 읽기를 막았거나 인터넷 연결이 끊겼습니다. 파일을 내려받아 직접 여십시오.`;

/** 받지 못한 다른 사이트 파일의 원래 주소를 새 창으로(그 사이트에서 내려받게 — 이 쪽을 넘기지 않는다) */
export function openOriginal(url: string): void {
  window.open(url, '_blank', 'noopener');
}

/**
 * 다른 사이트 파일 확인 창(시작 주소 ?open=만 — 사용자가 넣은 주소는 이미 고른 것): 사이트 이름과 받을 주소 전체(고정폭, 길면 줄을 바꾼다)를 보이고
 * 「열기」를 고르면 true, 「취소」·Esc·닫기·뒤로 단추면 false
 */
export async function confirmCrossOrigin(target: Pick<OpenUrlTarget, 'url' | 'host'>): Promise<boolean> {
  const body = h(
    'div',
    {},
    h('p', { style: 'margin:0' }, `${target.host}에서 파일을 받아 이 브라우저에서 엽니다. 파일은 OpenCAD 서버를 거치지 않지만, 그 사이트에는 이 기기의 인터넷 주소(IP)가 전해집니다.`),
    h('p', { class: 'open-url-address', translate: 'no', style: 'margin:10px 0 0;font-family:var(--mono);overflow-wrap:anywhere' }, target.url),
  );
  const answer = await ask('다른 사이트의 파일 열기', body, [
    { label: '열기', value: 'open', primary: true },
    { label: '취소', value: 'cancel' },
  ]);
  return answer === 'open';
}

/**
 * 주소에서 이름이 names인 물음 인자를 뺀 주소(경로부터 — 다른 인자·조각은 그대로; URLSearchParams로 다시 쓰면 ?sample이 ?sample=로 바뀌므로 조각만 걸러 잇는다).
 * 663차: 보기 링크 바탕(viewlink-app viewBase — 지금 도면을 가리키지 않는 ?open·?sample)도 같은 거르기를 쓴다
 */
export function withoutQuery(href: string, names: readonly string[]): string {
  const u = new URL(href);
  const rest = u.search.slice(1).split('&').filter((p) => p && !names.includes(p.split('=')[0]!));
  return u.pathname + (rest.length ? `?${rest.join('&')}` : '') + u.hash;
}

/** 주소의 ?open= 인자를 뺀 주소 */
export const withoutOpenQuery = (href: string): string => withoutQuery(href, ['open']);

/** 시작 화면 「주소로 열기」 상자: 넣은 주소(앞뒤 빈칸 뺌), 취소면 null. 받지 않는 주소는 상자를 닫지 않고 까닭 글을 보인다(base: 상대 주소를 풀 쪽 주소) */
export async function askOpenUrl(base: string): Promise<string | null> {
  const v = await form('주소로 열기', [{ key: 'url', label: '파일 주소', type: 'text', value: '', wide: true, url: true }], {
    ok: '열기',
    note: 'GitHub 파일 주소도 됩니다.',
    validate: (values) => {
      const r = resolveOpenUrl(String(values.url), base);
      if (r.ok) return null;
      return r.reason === 'empty' ? '파일 주소를 넣으십시오.' : OPEN_URL_REFUSALS[r.reason];
    },
  });
  return v ? String(v.url).trim() : null;
}

/**
 * 주소로 연 도면의 공유 링크(이 앱 쪽 주소 + ?open=<받은 주소>, 언어 쪽 그대로)를 복사한다. 클립보드를 못 쓰면(권한·http 쪽) 링크 글을
 * 상자에 보이고 통째로 골라 둔다(보기 링크 복사 실패의 설치 앱 창 꼴 — 주소 막대는 건드리지 않는다)
 */
export async function copyOpenLink(fileUrl: string): Promise<void> {
  const link = openUrlLink(location.href, fileUrl);
  try {
    await navigator.clipboard.writeText(link);
    toast('이 파일을 여는 링크를 복사했습니다.');
  } catch {
    const text = h('p', { translate: 'no', style: 'user-select:all;-webkit-user-select:all;overflow-wrap:anywhere' }, link);
    dialog('링크 복사', h('div', {}, h('p', {}, '클립보드를 쓸 수 없습니다(브라우저 권한).'), text));
    getSelection()?.selectAllChildren(text);
  }
}

/**
 * 「링크 복사」 메뉴 줄(앱 메뉴 A·휴대폰 보기 더 보기) — 지금 도면을 주소로 열었을 때만(st.sourceUrl). 파일을 골라·끌어 놓아 연 도면은 넣을 주소가 없어 줄이 없다
 */
export function openLinkItems(st: { readonly sourceUrl?: string } | null): MenuItem[] {
  const url = st?.sourceUrl;
  return url ? [{ label: '링크 복사', icon: 'link', run: () => void copyOpenLink(url) }] : [];
}
