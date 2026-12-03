/**
 * 홈 화면 앱(PWA)을 편집기에 잇는다: 오프라인 서비스 워커와 새 판 알림, 공유 받은 도면(?recent=) 열기, 데스크톱 "연결 프로그램"으로 연 파일,
 * 다른 웹페이지에 넣었을 때(iframe) 부모 페이지가 넘긴 도면.
 * 순수한 부분(등록·알림 판정·주소 인자)은 pwa.ts(공용 사이트 도구), 서비스 워커 원본은 tools/sw-template.js.
 */
import type { App } from './app';
import type { Shell } from './ui/shell';
import { acceptEmbeddedFiles, type EmbedWindow } from 'opencad-site-kit/embed/app';
import { AUTOSAVE_FAILED, autosaveNow } from './autosave';
import { languageFailed } from './i18n';
import { CHUNK_TEXT } from './openerror';
import { ask, toast } from './ui/dom';
import { canUseServiceWorker, consumeLaunchFiles, parseLaunchQuery, registerServiceWorker, shareErrorMessage, usedResourceUrls, whenVisible, withoutLaunchQuery } from './pwa';

/**
 * 시작 주소의 공유 받기 인자: ?recent=<id>면 그 최근 문서를 열고, ?share-error=면 까닭을 알린다. 한 번만 쓰도록 주소에서 지운다.
 * 여러 파일을 함께 공유하면 서비스 워커가 ?recent=를 파일마다 붙인다 — 모두 차례로 연다(421차 — 끌어 놓기·파일 고르기와 같게; 공용 parseLaunchQuery는 첫 하나만 읽는다)
 */
export async function handleLaunchQuery(shell: Pick<Shell, 'openRecent'>, href = location.href): Promise<void> {
  const q = parseLaunchQuery(new URL(href).search);
  const recent = new URL(href).searchParams.getAll('recent').filter(Boolean);
  if (!recent.length && !q.shareError) return;
  if (href === location.href) history.replaceState(history.state, '', withoutLaunchQuery(href));
  if (q.shareError) toast(shareErrorMessage(q.shareError), 'warn', 9000);
  for (const id of recent) await shell.openRecent(id, true);
}

/** 다른 웹페이지에 넣었을 때 부모 페이지에서 받는 파일(점 포함, 소문자) */
export const EMBED_ACCEPT = ['.dwg', '.dxf'];

/**
 * 다른 웹페이지에 넣은(iframe) 앱이면 부모 페이지가 넘긴 도면을 열고 true. 열기를 마치면(못 읽은 파일은 앱 화면이 알린다) 부모에게 알린다.
 * 파일 열기·끌어다 놓기와 같은 길(shell.openFiles)로 열므로 최근 문서에도 남는다 — 저장소는 브라우저가 넣은 사이트 몫으로 따로 나눈다.
 * 크기로 거절하지 않는다(414차 — 2026-11-02 사용자 지시: 공용 도구 기본 상한 1 GiB가 넘는 도면을 앱 화면에 아무 글 없이 거절했다; 아주 큰 파일은 openFiles가 미리 알린다)
 */
export function acceptEmbeddedDrawings(shell: Pick<Shell, 'openFiles'>, w?: EmbedWindow): boolean {
  return acceptEmbeddedFiles((files) => shell.openFiles(files), { accept: EMBED_ACCEPT, maxBytes: Infinity }, w);
}

/** 새 판으로 바꾸기: 저장하지 않은 도면이 있으면 묻고, 바꾸기 전에 이 브라우저에 자동 저장해 둔다(다시 읽은 뒤 도면 복구 관리자로 되살린다) */
export async function applyUpdate(app: Pick<App, 'docs'>, apply: () => void, save: () => Promise<number> = () => autosaveNow(app as App)): Promise<boolean> {
  const dirty = app.docs.filter((d) => d.session?.dirty).length;
  if (dirty) {
    const a = await ask('새 버전으로 바꾸기', `저장하지 않은 도면이 ${dirty}개 있습니다. 새로 고치기 전에 이 브라우저에 자동 저장해 두며, 다시 열린 뒤 도면 복구 관리자(DRAWINGRECOVERY)로 되살릴 수 있습니다.`, [
      { label: '자동 저장하고 새로 고침', value: 'go', primary: true },
      { label: '나중에', value: 'later' },
    ]);
    if (a !== 'go') return false;
    // 자동 저장본을 남기지 못한 도면이 있으면(저장소가 가득 참·막힘 — 369차) 새로 고치지 않는다: 저장하지 않은 도면을 잃지 않게.
    // 「새 버전이 있습니다」 알림이 다시 떠 저장(내려받기)한 뒤 바꿀 수 있다 — 그 까닭을 함께 알린다(370차)
    if ((await save()) < dirty) {
      toast(AUTOSAVE_FAILED, 'warn');
      return false;
    }
  }
  apply();
  return true;
}

/**
 * 지금 알리는 새 판(412차): 판이 A→B→C로 거듭 바뀌면(앞 판이 맡은 채 B가 기다리는데 C가 설치됨) 알림이 판마다 쌓이고 옛 B 알림의 새로 고침은 버려진
 * 워커에 보내 아무 일도 하지 않았다 — 가장 새 판 알림 하나만 두고, 이미 열린 물음에서 고른 새로 고침도 그 판으로
 */
let offer: { go: () => void; note?: HTMLElement } | null = null;

/**
 * 「새 버전이 있습니다」 알림. 알릴 때 이 탭을 맡은 워커(sw.controller)를 쥐어 두고, 고를 때 이미 바뀌었으면(다른 탭이 먼저 새로 고침을 골라 새 판이
 * 이 탭도 맡음 — 기다리는 워커가 없어 SKIP_WAITING이 아무 일도 하지 않는다, 412차) 곧바로 다시 읽는다. 저장하지 않은 도면은 어느 쪽이든 묻고 자동 저장한 뒤
 */
function offerUpdate(app: App, apply: () => void, sw: { readonly controller: unknown }, reload: () => void): void {
  const by = sw.controller;
  offer?.note?.remove();
  offer = { go: () => (sw.controller === by ? apply() : reload()) };
  showUpdate(app);
}

function showUpdate(app: App): void {
  const mine = offer!;
  mine.note = toast('새 버전이 있습니다.', 'info', 0, {
    label: '새로 고침',
    run: () =>
      void applyUpdate(app, () => offer!.go()).then((done) => {
        // 나중에: 그 사이 더 새 판 알림이 떴으면 그것 하나만 남긴다
        if (!done && offer === mine) showUpdate(app);
      }),
  });
}

/** 떠 있는 「다시 읽기」 알림(412차 — 단추 든 알림은 쌓아 두므로 같은 실패가 거듭되어도 하나만) */
let reloadNote: HTMLElement | null = null;

/**
 * 나눠 받는 조각을 받지 못했다(412차 — 새 판 배포 뒤 열어 둔 옛 탭의 언어 사전: 옛 조각이 서버에서 지워졌거나 인터넷이 끊김): 이미 있는 안내 글에
 * 「새로 고침」 단추를 단 알림 하나(홈 화면 앱은 브라우저 새로 고침 단추가 없다). 새로 고침은 새 판 바꾸기와 같은 길(저장하지 않은 도면은 묻고 자동 저장)
 */
function offerReload(app: App, reload: () => void): void {
  reloadNote?.remove();
  // 경고(polite — 이 파일의 다른 실패 알림과 같은 꼴): 화면 낭독기 role=alert는 표에 든 오류 알림만(399차 liveregion)
  reloadNote = toast(CHUNK_TEXT, 'warn', 0, { label: '새로 고침', run: () => void applyUpdate(app, reload) });
}

function whenIdle(fn: () => void): void {
  const go = () => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(fn, { timeout: 5000 });
    else setTimeout(fn, 1500);
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}

/**
 * 편집기가 준비된 뒤 한 번 부른다. 서비스 워커는 페이지가 다 뜨고 한가할 때 등록한다(첫 화면을 늦추지 않게).
 * 개발 서버와 서비스 워커를 못 쓰는 곳(파일 주소·http 원격)에서는 파일 열기 연결만 한다. 언어 사전 조각을 받지 못한 알림(412차)은 어디서나 건다.
 * reload는 쪽 다시 읽기(새 판으로 바꾼 뒤·다른 탭이 이미 바꾼 뒤·조각을 받지 못한 뒤 — 시험이 가짜로 바꾼다)
 */
export function installPwa(app: App, shell: Shell, reload: () => void = () => location.reload()): void {
  languageFailed.fn = () => offerReload(app, reload);
  // 이미 열린 창에 온 파일·주소는 열린 대화 상자·글 편집기가 닫힌 뒤에(421차 — 앞 도면에 묶인 상자와 엇갈리지 않게)
  consumeLaunchFiles(
    (files) => void shell.afterModal().then(() => shell.openFiles(files)),
    (url) => void shell.afterModal().then(() => handleLaunchQuery(shell, url)),
  );
  acceptEmbeddedDrawings(shell);
  // navigator.serviceWorker는 읽기만 해도 던질 수 있다(414차 — 다른 웹페이지에 넣은 틀의 sandbox에 allow-same-origin이 없으면 Chrome SecurityError, 사이트 자료를
  // 막은 Firefox도): 전에는 편집기 시작이 여기서 끊겨 시작 주소 인자(?recent=·?open=)·첫 화면 단추 잇기가 빠졌다 — 못 쓰는 곳과 같게 파일 열기 연결만
  try {
    if (import.meta.env.DEV || !canUseServiceWorker(location, navigator)) return;
  } catch {
    return;
  }
  whenIdle(() => {
    const sw = navigator.serviceWorker;
    // 홈 화면 앱은 오래 열려 있다: 앱으로 돌아올 때(whenVisible) 새 판이 있는지 본다
    void registerServiceWorker(sw, new URL('sw.js', document.baseURI), (apply) => offerUpdate(app, apply, sw, reload), reload, { onVisible: whenVisible }).then((reg) => {
      if (!reg) return;
      // 서비스 워커가 맡기 전에 받은 파일(이 언어의 사전·글꼴 등)도 담아 두게 알린다
      void sw.ready.then((r) => r.active?.postMessage({ type: 'CACHE_URLS', urls: usedResourceUrls(performance.getEntriesByType('resource'), r.scope) }));
    });
  });
}
