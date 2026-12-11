/**
 * 보기 링크를 앱에 잇는다: VIEWLINK(지금 화면을 담은 주소 복사), 주소의 #view=를 처음 연 도면에 한 번 적용, 연 뒤 해시가 바뀌면 바로 적용.
 * 파일 내용은 주소에 넣지 않는다(연 파일은 이 기기를 떠나지 않는다).
 */
import { resolveOpenUrl } from 'opencad-site-kit/open-url';
import { MODEL_SPACE, tableKey } from '../core/model';
import type { App } from './app';
import type { DocState } from './docstate';
import { withoutQuery } from './openurl';
import { SAMPLE_NAME } from './trycmd';
import { dialog, h, inAppWindow, toast } from './ui/dom';
import { decodeViewLink, rectOf, viewFromRect, viewUrl, type ViewLink } from './viewlink';
import { ft } from './filetext';

/** 지금 화면의 보기(블록 편집기 중이면 그 뒤의 공간, 배치의 뷰포트 안이면 배치 화면) */
export function currentViewLink(app: App, st: DocState): ViewLink | null {
  const v = app.view;
  let space = st.space;
  let rect: [number, number, number, number] | null = null;
  // 뷰포트 안(MSPACE)이나 블록 편집기에서는 그 배치·공간의 카메라로
  const back = st.msVp?.layout ?? st.blockEdit?.back ?? null;
  if (back) {
    space = back;
    const c = st.cameras.get(back);
    if (c) {
      const hw = v.width / 2 / c.scale;
      const hh = v.height / 2 / c.scale;
      rect = [c.cx - hw, c.cy - hh, c.cx + hw, c.cy + hh];
    }
  } else rect = v.visibleWorld();
  if (!rect) return null;
  const key = tableKey(space);
  const layout = key === MODEL_SPACE ? undefined : st.layoutFor(key)?.name;
  if (key !== MODEL_SPACE && !layout) return null;
  return viewFromRect(rect, layout);
}

/** 보기 적용: 배치 탭으로 바꾸고 그 범위가 화면에 꼭 들어오게 맞춘다. 배치가 없으면 false */
export async function applyViewLink(app: App, st: DocState, link: ViewLink): Promise<boolean> {
  let space = MODEL_SPACE;
  if (link.layout) {
    const name = link.layout.toUpperCase();
    const lay = st.doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE && l.name.toUpperCase() === name);
    if (!lay) {
      toast(`주소의 보기에 있는 배치 탭 "${ft(link.layout)}"이(가) 이 도면에 없습니다.`, 'warn');
      return false;
    }
    space = lay.blockName;
  }
  if (app.active !== st) return false;
  // 그 공간을 그리지 못했으면(알림은 trySetSpace — 372차) 링크 없이 연 것처럼, 그사이 다른 공간·도면이 이겼으면 확대하지 않는다
  if (!(await app.trySetSpace(space))) return false;
  if (app.active !== st || st.space !== tableKey(space)) return false;
  // 뷰포트 안에 있었으면 배치 화면으로 나와서 맞춘다
  if (st.msVp) app.exitViewport(st);
  const [x0, y0, x1, y1] = rectOf(link);
  app.view.zoomRect(x0, y0, x1, y1, true, 0);
  return true;
}

/**
 * 663·692차: 주소의 파일 인자(?open=·?sample)마다 이 도면을 가리키는지 — ?open=은 이 도면을 받은 주소일 때, ?sample은 이 도면이 예제일 때
 * (예제 셈은 trycmd와 같은 이름; STEP 484차 꼴). 보기 링크 바탕(viewBase)과 주소 줄 맞추기(syncFileArgs)가 이 한 곳을 쓴다
 */
function fileArgs(href: string, st: DocState): { name: 'open' | 'sample'; here: boolean }[] {
  const q = new URL(href).searchParams;
  const open = q.get('open');
  const target = open === null ? null : resolveOpenUrl(open, document.baseURI);
  return [
    ...(open !== null ? [{ name: 'open' as const, here: !!(target?.ok && target.url === st.sourceUrl) }] : []),
    ...(q.has('sample') ? [{ name: 'sample' as const, here: st.name === SAMPLE_NAME }] : []),
  ];
}

/**
 * 663차: 보기 링크의 바탕 주소 — 주소 줄의 파일 인자는 지금 도면을 가리킬 때만 담는다(fileArgs; 써 보기 cmd는 665차부터 늘 뺌).
 * 전에는 ?open=A(·?sample)로 연 뒤 B를 열고 복사하면 링크가 ?open=A#view=… — 받는 사람의 앱은 A(예제)를 받아 B의 보기를 얹었다.
 * 692차부터 주소 줄도 같은 판정으로 지금 도면에 맞춘다(syncFileArgs) — 바탕과 주소 줄은 cmd만 다르다
 */
export function viewBase(href: string, st: DocState): string {
  const drop = [
    ...fileArgs(href, st).filter((a) => !a.here).map((a) => a.name),
    // 665차: 써 보기 명령(cmd — 사전 쪽에서 온 한 번 쓰는 시작 인자)은 늘 뺀다 — 받는 사람이 바란 것은 보기(전에는 예제 그대로면 남아 그 명령을 시작함)
    ...(new URL(href).searchParams.has('cmd') ? ['cmd'] : []),
  ];
  return drop.length ? new URL(withoutQuery(href, drop), href).href : href;
}

/**
 * 692차(리드 결정 12-11 — 12-10 「그대로(링크가 북마크)」를 고침, SKP 483과 같은 꼴; 근거 MDN History replaceState — 지금 기록 항목을 고침):
 * 주소 줄은 지금 고른 도면을 나타낸다 — 지금 도면을 가리키지 않는 파일 인자는 빼고(다른 인자·해시 그대로), 뺀 조각은 held에 쥐었다가 그것이 가리키는
 * 도면(탭)이 다시 지금 도면이 되면 되돌린다(도면이 여럿 — 663차 보기 링크와 같은 인자마다 판정). 전에는 ?open=A로 연 뒤 B를 열어도 주소가 ?open=A라
 * 새로 고침이 지금 보던 B가 아닌 A를 다시 열었다. 링크 도면을 보는 동안·같은 링크를 다시 열 때는 가리키므로 그대로, 열기 실패는 지금 도면이 바뀌지 않아
 * 그대로(12-10 결정의 그 절반), 연 도면이 없으면(시작 화면) 그대로
 */
function syncFileArgs(st: DocState | null, held: Map<string, string>): void {
  if (!st) return;
  let href = location.href;
  for (const [name, part] of held) {
    // 주소에 같은 이름이 다시 있으면(새 값) 쥔 조각은 버린다
    if (new URL(href).searchParams.has(name)) {
      held.delete(name);
      continue;
    }
    const u = new URL(href);
    u.search = u.search ? `${u.search}&${part}` : `?${part}`;
    if (fileArgs(u.href, st).some((a) => a.name === name && a.here)) {
      href = u.href;
      held.delete(name);
    }
  }
  const stale = fileArgs(href, st).filter((a) => !a.here).map((a) => a.name);
  for (const name of stale) {
    const part = new URL(href).search.slice(1).split('&').find((p) => p.split('=')[0] === name);
    if (part) held.set(name, part);
  }
  if (stale.length) href = new URL(withoutQuery(href, stale), href).href;
  if (href === location.href) return;
  try {
    history.replaceState(history.state, '', href);
  } catch {
    /* 주소만 못 바꿈(i18n.ts 꼴) */
  }
}

/** 지금 화면의 보기 링크를 복사한다(클립보드를 못 쓰면 주소 막대에) */
export async function copyViewLink(app: App): Promise<void> {
  const st = app.active;
  if (!st) {
    toast('열린 도면이 없습니다.', 'warn');
    return;
  }
  const link = currentViewLink(app, st);
  if (!link) return;
  const url = viewUrl(viewBase(location.href, st), link);
  // 663차: 링크가 지금 도면의 ?open·?sample을 담으면 받는 사람의 앱이 그 파일을 연다 — 전에는 그때도 「파일은 담지 않으니」라 했다(STEP 485차 꼴)
  const q = new URL(url).searchParams;
  try {
    await navigator.clipboard.writeText(url);
    toast(
      q.has('open') || q.has('sample')
        ? '보기 링크를 복사했습니다(가운데·배율·배치 탭 — 받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다).'
        : '보기 링크를 복사했습니다(가운데·배율·배치 탭 — 파일은 담지 않으니 받는 사람도 같은 파일을 여십시오).',
    );
  } catch {
    history.replaceState(history.state, '', url);
    // 홈 화면·설치 앱 창(421차)에는 주소 막대가 없다: 링크 글을 대화 상자에 보이고 통째로 골라 둔다(누르면 통째로 골라진다 — 길게 눌러·Ctrl+C로 복사).
    // 입력 칸이 아니라 읽는 글(값을 받지 않는다). 보통 탭은 그대로 주소 막대
    if (inAppWindow()) {
      const link = h('p', { translate: 'no', style: 'user-select:all;-webkit-user-select:all;overflow-wrap:anywhere' }, url);
      dialog('보기 링크 복사', h('div', {}, h('p', {}, '클립보드를 쓸 수 없습니다(브라우저 권한).'), link));
      getSelection()?.selectAllChildren(link);
    } else toast('클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.', 'warn');
  }
}

export interface ViewLinks {
  /** 도면을 연 뒤(app.onOpened): 주소의 보기가 남아 있으면 이 도면에 한 번 적용 */
  opened(st: DocState): void;
}

/**
 * VIEWLINK 명령을 등록하고 주소의 #view=를 기다린다.
 * keepView(st): 휴대폰 보기 모드가 처음 볼 때 전체 보기로 맞추지 않게(링크의 화면을 지키게) 알린다.
 * keepView(st, false): 링크를 적용하지 못했다(배치가 없음·그사이 다른 도면) — 링크 없이 연 도면처럼 처음 볼 때 맞추게 되돌린다.
 */
export function installViewLinks(app: App, keepView: (st: DocState, keep?: boolean) => void): ViewLinks {
  let pending: ViewLink | null = typeof location !== 'undefined' ? decodeViewLink(location.hash) : null;
  // 692차: 지금 도면이 바뀔 때마다(열기·탭·닫기) 주소 줄의 파일 인자를 맞춘다 — 뺀 조각은 이 앱 하나가 쥔다
  const held = new Map<string, string>();
  app.onActivated = (st) => syncFileArgs(st, held);
  app.register({
    name: 'VIEWLINK',
    title: '보기 링크 복사',
    transparent: true,
    run: () => copyViewLink(app),
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('hashchange', () => {
      const link = decodeViewLink(location.hash);
      if (!link) return;
      const st = app.active;
      if (st) void applyViewLink(app, st, link);
      else pending = link;
    });
  }
  return {
    opened(st) {
      const link = pending;
      if (!link) return;
      pending = null;
      keepView(st);
      // 화면 크기가 정해진 뒤(시작 화면·진행 막대가 닫힌 뒤) 맞춘다
      // 적용하지 못한 링크는 링크 없이 연 것과 같게(데스크톱은 연 화면 그대로, 휴대폰 보기는 처음 볼 때 도면 전체)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (app.active !== st) {
            keepView(st, false);
            return;
          }
          void applyViewLink(app, st, link).then((ok) => {
            if (ok) toast('주소의 보기(가운데·배율·배치 탭)를 적용했습니다.');
            else keepView(st, false);
          });
        }),
      );
    },
  };
}
