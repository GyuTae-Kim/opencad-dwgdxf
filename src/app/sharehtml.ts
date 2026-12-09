/**
 * 「공유용 HTML로 저장」(유입 늘리기 ④-2 — 다섯 앱 공통 사양, 만들기는 opencad-site-kit/share-html):
 * 지금 도면을 「저장」과 같은 형식·버전으로 쓴 바이트(편집한 것까지 — save.ts saveDefaultBytes)를 품은 HTML 한 파일로 내려받는다.
 * 받는 사람은 그 파일을 아무 브라우저에서 열어 OpenCAD 앱으로 본다(설치 없음). 앱 메뉴(A)의 줄 → 안내 두 줄과 파일 이름이 든 확인 상자 → 「저장」.
 * 공유 모듈(요소 원문을 품어 약 30 KB)은 누를 때 나눠 받는다(첫 화면 예산).
 */
import { trackExport } from 'opencad-site-kit/analytics';
import type { ShareLanguage } from 'opencad-site-kit/share-html';
import { currentLanguage } from '../../site/i18n-core.mjs';
import type { App } from './app';
import type { DocState } from './docstate';
import { download } from './export';
import { failureLine } from './openerror';
import { saveDefaultBytes, saveDefaultName } from './save';
import { type MenuItem, ask, h, toast } from './ui/dom';

/** 단추 곁 안내(사양 — 받는 사람이 보는 꼴)와 개인정보 한 줄(파일이 그대로 들어간다) */
export const SHARE_HTML_NOTE = '받는 사람이 설치 없이 브라우저에서 바로 보는 HTML 파일 하나로 저장합니다. 보기 화면은 인터넷에서 OpenCAD 앱을 불러옵니다.';
export const SHARE_HTML_PRIVACY = '도면 파일이 HTML 안에 그대로 들어가므로 받는 사람이 원본 파일도 꺼낼 수 있습니다.';

/** 만들지 못한 까닭 글(공용 모듈의 ShareHtmlError.code) — 그 밖은 앱의 저장 실패 글 */
export const SHARE_HTML_ERRORS: Readonly<Record<'empty' | 'too-large', string>> = {
  empty: '빈 파일은 공유용 HTML로 만들 수 없습니다.',
  'too-large': '200 MB보다 큰 파일은 공유용 HTML로 만들 수 없습니다.',
};

/** 만드는 중인 일(하나만 — 두 번 누르기·Enter 되풀이는 함께 기다린다) */
let job: Promise<void> | null = null;

/** 앱 메뉴(A)의 「공유용 HTML로 저장…」 줄 — 열린 도면이 있을 때만 */
export function shareHtmlItems(app: App): MenuItem[] {
  return app.active ? [{ label: '공유용 HTML로 저장…', icon: 'link', run: () => void saveShareHtml(app) }] : [];
}

/** 확인 상자 뒤 지금 도면을 공유용 HTML로 내려받는다. 취소·도면 없음이면 아무 일 없음, 실패는 알림 하나(까닭 글 또는 저장 실패 글) */
export function saveShareHtml(app: App): Promise<void> {
  if (!job) {
    const mine = (async () => {
      const st = app.active;
      const why = st ? await attempt(app, st) : '';
      if (why) toast(why, 'error', 9000);
    })().finally(() => {
      if (job === mine) job = null;
    });
    job = mine;
  }
  return job;
}

/** 실패 글(없으면 '' — 마쳤거나 취소) */
async function attempt(app: App, st: DocState): Promise<string> {
  const failed = (e: unknown) => failureLine(e, (m) => `저장하지 못했습니다: ${m}`);
  // 누를 때 공유 모듈을 받는다 — 받는 동안 도면을 바꿀 수 있어 대상 도면·이름은 그 앞에 정하고, 상자 뒤에 도면이 아직 있는지 본다
  const name = saveDefaultName(st);
  let share: typeof import('opencad-site-kit/share-html');
  try {
    share = await import('opencad-site-kit/share-html');
  } catch (e) {
    return failed(e);
  }
  const file = share.shareHtmlName(name);
  const body = h(
    'div',
    {},
    h('p', { style: 'margin:0' }, SHARE_HTML_NOTE),
    h('p', { style: 'margin:8px 0 0;color:var(--text-dim)' }, SHARE_HTML_PRIVACY),
    h('p', { class: 'share-html-name', translate: 'no', style: 'margin:10px 0 0;font-family:var(--mono);overflow-wrap:anywhere' }, file),
  );
  const answer = await ask('공유용 HTML로 저장', body, [
    { label: '저장', value: 'save', primary: true },
    { label: '취소', value: 'cancel' },
  ]);
  if (answer !== 'save' || !app.docs.includes(st)) return '';
  // 바이트(「저장」 형식) → HTML → 내려받기(앱 도우미 — iOS·설치 앱 규칙 그대로) → 방문 통계(마쳤을 때만)
  app.ui.setBusy('저장하는 중…', 0.5);
  try {
    const data = await saveDefaultBytes(app, st);
    download(await share.shareHtml({ app: 'dwgdxf', name, data, lang: currentLanguage(location.href) as ShareLanguage }), file);
    trackExport('html');
    return '';
  } catch (e) {
    return e instanceof share.ShareHtmlError ? SHARE_HTML_ERRORS[e.code] : failed(e);
  } finally {
    app.ui.setBusy(null);
  }
}
