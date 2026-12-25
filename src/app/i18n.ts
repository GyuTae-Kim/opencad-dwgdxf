import { createLanguageMenu } from 'opencad-site-kit/i18n/language-menu';
/** Localize only presentation DOM. CAD data, input values and command keys stay intact. */
import { catalogs, currentLanguage, languages, languageUrl, metadataForLanguage, registerCatalog, sourceMessage, translate } from '../../site/i18n-core.mjs';

const loaders: Record<string, () => Promise<{default: Record<string,string>}>> = {
  en: () => import('../../site/locales/en.json'), ja: () => import('../../site/locales/ja.json'),
  'zh-CN': () => import('../../site/locales/zh-CN.json'), de: () => import('../../site/locales/de.json'),
};
export async function loadLanguage(language: string): Promise<void> { if (loaders[language]) registerCatalog(language,(await loaders[language]()).default); }

type RecordValue = { source: string; rendered: string };
/**
 * 편집기가 붙이는 도면 글 지킴(104차, fileguard.ts — 첫 화면 조각에는 이 고리만 둔다): 원문·언어·요소(글 마디면 부모, 속성이면 그 요소)를 받아
 * 보일 글을 돌려준다(도면 글이면 원문 그대로). undefined면 아래 번역을 그대로 한다
 */
export const fileGuard: { fn?: (text: string, language: string, el: Element) => string | undefined } = {};
/** 언어 사전 조각을 받지 못했을 때 편집기가 알린다(412차 — 새 판 배포 뒤 옛 탭은 옛 사전 조각이 서버에 없어 404: 전에는 언어 메뉴가 조용히 아무 일도 하지 않았다). 첫 화면 조각에는 고리만 */
export const languageFailed: { fn?: () => void } = {};
/** 쌓인 바뀜 기록을 지금 옮긴다(743차 — 편집기가 글 폭을 재기 전에: 번역층은 그린 뒤(microtask)에 돌아 다른 언어 화면의 리본을 한국어 폭으로 접었다). 첫 화면 조각에는 고리만 */
export const localizeNow: { fn?: () => void } = {};
// 다른 OpenCAD 앱(SKP·STEP)에만 있는 칸(.pmi-layer·.tree-name·.scene-tabs 등)은 뺐다(104차 — 이 앱에는 없는 클래스, 첫 화면 조각 크기)
// font(389차): 브라우저 쪽 번역(Chrome 「이 페이지 번역」)이 글 마디를 바꿔 넣는 <font> 두 겹 — 앱은 font를 만들지 않는다. 그 안 번역 글을
// 사전에서 거꾸로 찾아 화면 언어로 되옮기면 번역기가 다시 옮겨 서로 끝없이 되불렀다
const SKIP = '[data-static-languages], [translate="no"], [data-i18n-skip], script, style, [contenteditable]:not([contenteditable="false"]), textarea, input, code, pre, canvas, svg, .anno-layer, .docname, .cmd-input, .boot-recent-list button, .layer-name, font';
/**
 * SKIP 갈래마다 맨 오른쪽 칸이 꼭 가진 표지(태그 이름 · [속성] · .class). 요소에 그 하나도 없으면 matches(SKIP)는 늘 거짓이라 부르지 않는다(STEP 365차의 셈). 넉넉한 쪽으로만
 * 거른다: :not() 안의 표지는 더 부를 뿐이다
 */
const MARKS = new Set(SKIP.split(',').flatMap((s) => s.trim().split(/\s+/).pop()!.match(/^[a-z][\w-]*|[[.][\w-]+/g) ?? []));
const skipped = (el: Element): boolean =>
  (MARKS.has(el.localName) || el.getAttributeNames().some((a) => MARKS.has('[' + a)) || [...el.classList].some((c) => MARKS.has('.' + c))) && el.matches(SKIP);
/** 번역층이 정한 화면 언어(389차 — datetext.ts screenLocale): 브라우저 쪽 번역은 html lang을 옮긴 언어로 바꾼다. 번역층이 없으면 빈 글 */
export const screenLanguage = { value: '' };
/**
 * 화면 번역층을 붙인다. options.page는 앱 안 도구 쪽(opencad-site-kit 「도구 쪽」 — resolvePages가 다듬은 쪽, dwg-version-converter/)으로,
 * 언어를 바꿀 때 머리 정보(설명·대표 주소·og·구조화 자료)를 앱 뿌리가 아니라 그 쪽의 것으로 쓰고, 개발 서버에서도 주소를 그 쪽 언어 주소(languageUrl)로 둔다
 */
export async function installLocalization(root: HTMLElement, options: { page?: { metadata: { url: string } } } = {}): Promise<() => void> {
  let language = currentLanguage(location.href);
  await loadLanguage(language);
  const presentationRoot = document.body;
  const texts = new WeakMap<Node, RecordValue>();
  const attributes = new WeakMap<Element, Map<string, RecordValue>>();
  const control = createLanguageMenu(languages, language, changeLanguage);
  function value(current: string, el: Element, record?: RecordValue, uiCopy = false): RecordValue {
    const kept = record && current === record.rendered ? record.source : undefined;
    // 도면 글 지킴은 거꾸로 찾기(sourceMessage)보다 먼저 — 다른 언어 번역 글과 같은 이름("Standard")을 한국어 열쇠로 되돌리지 않는다
    const raw = kept ?? current, guarded = fileGuard.fn?.(raw, language, el);
    if (guarded !== undefined) return { source: raw, rendered: guarded };
    const source = kept ?? sourceMessage(current);
    // Only explicitly authored UI titles may translate composite fragments.
    const rendered = uiCopy && !catalogs[language]?.[source.replace(/\s+/g,' ').trim()]
      ? source.split(/(:\s+)/).map(part => translate(part,language,true)).join('')
      : translate(source, language, uiCopy);
    // Keep spacing around split text nodes and inline elements.
    return { source, rendered: rendered === source ? source : (source.match(/^\s*/)?.[0] ?? '') + rendered + (source.match(/\s*$/)?.[0] ?? '') };
  }
  // 부른 update가 el과 조상을 이미 봤다(SKIP 밖이거나, 번역 안 함 표시 밖의 입력 칸). copy: 앱이 쓴 제목 칸(data-i18n-ui-copy) 안
  function element(el: Element, copy: boolean): void {
    const records = attributes.get(el) ?? new Map<string, RecordValue>(); attributes.set(el, records);
    for (const name of ['title','aria-label','aria-description','placeholder','alt']) {
      if (!el.hasAttribute(name)) continue;
      const record = value(el.getAttribute(name)!, el, records.get(name), copy); records.set(name, record);
      if (el.getAttribute(name) !== record.rendered) el.setAttribute(name, record.rendered);
    }
    if (el instanceof HTMLAnchorElement && el.hasAttribute('href')) {
      const current = el.getAttribute('href')!; const old = records.get('href');
      const source = old && current === old.rendered ? old.source : current;
      const rendered = languageUrl(new URL(source, document.baseURI).href, language);
      records.set('href',{source,rendered}); if (el.getAttribute('href') !== rendered) el.setAttribute('href',rendered);
    }
  }
  /** inside: 어버이를 이미 걸어 SKIP 밖임을 안다(마디마다 조상을 다시 오르지 않게 — STEP 365차 · SKP 371차와 같은 꼴). copy는 그때 함께 물려준다 */
  function update(node: Node, inside = false, copy = false): void {
    if (!inside)
      for (let up = node.parentElement; up; up = up.parentElement) {
        if (skipped(up)) return;
        copy ||= up.hasAttribute('data-i18n-ui-copy');
      }
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.parentElement) return;
      const record = value(node.nodeValue ?? '', node.parentElement, texts.get(node), copy); texts.set(node, record);
      if (node.nodeValue !== record.rendered) node.nodeValue = record.rendered;
      return;
    }
    if (!(node instanceof Element)) return;
    copy ||= node.hasAttribute('data-i18n-ui-copy');
    if (skipped(node)) { if (node.matches('input, textarea, canvas, [contenteditable]') && !node.closest('[translate="no"], [data-i18n-skip]')) element(node, copy); return; }
    element(node, copy);
    for (const child of Array.from(node.childNodes)) update(child, true, copy);
  }
  function mountSelector(): void {
    // The shared widget preserves native language names with translate="no".
    // Its own accessible name still follows the selected UI language.
    const label = translate('언어 선택', language);
    const trigger = control.element.querySelector('button');
    const menu = document.getElementById(trigger?.getAttribute('aria-controls') ?? '');
    for (const el of [trigger, menu]) if (el && el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    if (trigger && trigger.title !== label) trigger.title = label;
    const host = root.querySelector('.titlebar, .topbar, header');
    if (host) { control.element.classList.remove('language-control-floating'); if (control.element.parentNode !== host) host.append(control.element); }
    if (!control.element.isConnected) { control.element.classList.add('language-control-floating'); root.append(control.element); }
  }
  let titleSource = sourceMessage(document.title);
  function metadata(): void {
    const data = metadataForLanguage(language, options.page?.metadata);
    screenLanguage.value = document.documentElement.lang = language;
    const previous = titleSource;
    document.title = translate(previous,language);
    const originalName = metadataForLanguage('ko').siteName;
    if (previous.endsWith(originalName)) document.title = previous.slice(0,-originalName.length) + translate(originalName,language);
    // og:로 시작하는 것은 meta[property=…], 나머지는 meta[name=…]
    const fields: Record<string,string> = {
      description:data.description,author:data.author.name,'og:locale':data.locale,
      'og:title':data.title,'og:description':data.description,'og:url':data.url,
      'og:site_name':data.siteName,'og:image':data.image.url,'og:image:secure_url':data.image.url,'og:image:alt':data.image.alt,
      'twitter:title':data.title,'twitter:description':data.description,'twitter:image':data.image.url,'twitter:image:alt':data.image.alt,
    };
    for (const [key,content] of Object.entries(fields)) document.querySelector(`meta[${key.startsWith('og:') ? 'property' : 'name'}="${key}"]`)?.setAttribute('content',content);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href',data.url);
    const graph = document.querySelector('script[type="application/ld+json"]');
    if (graph?.textContent) {
      const existing = JSON.parse(graph.textContent);
      for (const item of existing['@graph'] ?? []) {
        if (item['@type'] === 'WebApplication') Object.assign(item,{...data.application,'@id':data.url+'#app',url:data.url,description:data.description,inLanguage:language,image:data.image.url,author:data.author});
        if (item['@type'] === 'BreadcrumbList') item.itemListElement=data.breadcrumbs;
      }
      graph.textContent=JSON.stringify(existing).replace(/</g,'\\u003c');
    }
  }
  async function changeLanguage(next: string): Promise<void> {
    try { await loadLanguage(next); } catch { languageFailed.fn?.(); return; }
    const url = new URL(languageUrl(location.href,next));
    // Dev servers use /en/; published apps use /opencad-<format>/en/. 도구 쪽은 번역기가 개발 서버 주소(/dwg-version-converter/en/)도 알아 languageUrl 그대로
    if (!options.page && (location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      const base = location.pathname.match(/^\/(?:2dcad-viewer|opencad-(?:dwgdxf|skp|step|nc))\//)?.[0] ?? '/';
      url.pathname = base + (next === 'ko' ? '' : next + '/');
    }
    language = next;
    control.setLanguage(language);
    // 다른 웹페이지에 넣은 sandbox 틀(출처 null)은 주소의 경로를 바꾸지 못한다(414차 — Chrome SecurityError로 언어 바꾸기가 반쯤 멈췄다): 주소만 그대로, 화면은 바꾼다
    try { history.replaceState(history.state,'',url.pathname+url.search+url.hash); } catch { /* 주소만 못 바꿈 */ }
    metadata(); update(presentationRoot);
    mountSelector();
    root.dispatchEvent(new CustomEvent('languagechange',{detail:language}));
  }
  const changed = (records: MutationRecord[]) => {
    for (const record of records) {
      if (record.type === 'childList') for (const node of Array.from(record.addedNodes)) update(node);
      else update(record.target);
    }
    mountSelector();
  };
  const observer = new MutationObserver(changed);
  localizeNow.fn = () => changed(observer.takeRecords());
  metadata(); update(presentationRoot); mountSelector();
  const title = document.querySelector('title');
  const titleObserver = new MutationObserver(() => {
    const current = document.title;
    const originalName = metadataForLanguage('ko').siteName;
    const translatedName = translate(originalName,language);
    if (current === translate(titleSource,language) || (titleSource.endsWith(originalName) && current === titleSource.slice(0,-originalName.length)+translatedName)) return;
    titleSource=sourceMessage(current);
    if (current.endsWith(originalName)) document.title=current.slice(0,-originalName.length)+translatedName;
    // 되찾은 원문을 옮겨 쓴다(361차 — STEP 249차 꼴): 한글 없는 다른 언어 값을 그대로 다시 쓰면 바뀜 기록이 또 생겨 위 견줌에 걸리지 않고 끝없이 돌았다
    else document.title=translate(titleSource,language);
  });
  if (title) titleObserver.observe(title,{childList:true,subtree:true,characterData:true});
  observer.observe(presentationRoot,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','aria-description','placeholder','alt','href']});
  // First notice after observing: listeners that redraw synchronously are translated too (327차).
  root.dispatchEvent(new CustomEvent('languagechange',{detail:language}));
  return () => { localizeNow.fn = undefined; observer.disconnect(); titleObserver.disconnect(); control.dispose(); screenLanguage.value = ''; };
}
