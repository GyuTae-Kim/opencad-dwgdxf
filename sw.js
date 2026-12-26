/*
 * OpenCAD DWG·DXF 서비스 워커. 빌드가 공용 사이트 도구(opencad-site-kit의 serviceWorker, 설정은 tools/site.mjs)로 dist/sw.js를 만든다(__…__ 자리는 빌드 때 채운다).
 *
 * - 처음 설치: 앱 껍데기(다섯 언어 쪽·앱 정보·아이콘)와 편집기에 꼭 필요한 빌드 결과(시작 스크립트·스타일·편집기·해석 워커·저장 모듈·글꼴 해석기)를
 *   이 판의 캐시에 담는다. 내용 지문 이름(assets/)은 앞 판 캐시나 브라우저 캐시에서 먼저 찾아 같은 파일을 두 번 받지 않는다.
 * - 쪽(HTML)은 네트워크 먼저(새 배포가 곧바로 보이게), 안 되면 담아 둔 쪽(주소 인자는 무시 — ?sample·?open=도 오프라인에서 열린다).
 * - 빌드 결과(assets/)는 담아 둔 것 먼저, 없으면 받아서 담는다(다른 언어 사전·PDF 해석기처럼 쓸 때만 받는 것).
 * - 글꼴(fonts/)·PDF 자료(pdfjs/)·예제 도면(samples/)은 크다(합쳐 10MB 남짓). 미리 담지 않고 쓴 것만 따로 담는다.
 *   이 캐시는 그 파일들의 내용 지문(STATIC)이 바뀔 때만 비운다.
 * - 그 밖(같은 출처의 ?open= 도면 등)과 앱 범위 밖 주소는 손대지 않는다(바뀐 파일이 옛것으로 열리거나 큰 파일이 쌓이지 않게).
 * - 새 판은 설치만 하고 기다린다. 앱이 "새 버전" 알림에서 새로 고침을 고르면 SKIP_WAITING으로 바꾼다.
 *   설치가 끝나면 이 판과 맡은 판 밖의 앱 캐시(더 새 판에 밀려 버려진 기다리던 판·설치에 실패한 반쪽)를 지운다(412차 — 판마다 쌓이지 않게).
 * - 앱이 CACHE_URLS로 서비스 워커가 맡기 전에 받은 파일 주소를 보내면, 위 규칙에 맞는 것만 담는다(첫 방문의 언어 사전·글꼴).
 * - 공유 받기(Android share_target): POST …/share-target의 도면을 최근 문서 IndexedDB(opencad-2d, recent)에 넣고
 *   그 언어 쪽 ?recent=<id>로 보낸다. 파일은 서버로 가지 않는다. 크기로 거절하지 않는다(733차 — 최근 문서 한 파일 최대보다 큰 것은 받은 파일 그대로 담고
 *   앱이 열 때 읽은 뒤 지운다). 담지 못한 파일은 ?share-error=store.
 */
'use strict';
const VERSION = "811668757bf57d9d";
const STATIC = "a5f2e16ef052084c";
const PRECACHE = ["apple-touch-icon.png","assets/apply-tW1gQhJG.js","assets/autocad-commands-5AyMBR-l.js","assets/autocad-commands-BNxpcWnw.css","assets/basis-ui-ByAXhbf4.js","assets/basispdf-DJSd3TA3.js","assets/batch-ui-DMJ0gg-X.js","assets/batchrun-BlgmRE10.js","assets/callouts-DCdvKnsd.js","assets/changewords-DRPYK6lL.js","assets/check-1hA2UeCk.js","assets/checkfixpdf-DtFBi7nX.js","assets/checkset-BzejY7S0.js","assets/checkset-ui-B037ulvO.js","assets/checksetpdf-Dh_b32Fb.js","assets/classes-B-lrA0jE.js","assets/comparelist-DOiCzhgD.js","assets/compareset-CYlI9QfB.js","assets/compareset-ui-C_bOkv7r.js","assets/comparesetpdf-C_2TyelM.js","assets/convert-Be3srZQP.js","assets/convert-Dq6JNbS8.css","assets/diff-Bs63UtUK.js","assets/diffsheet-C_HNmloZ.js","assets/docvars-DtGnkD_f.js","assets/drawntitle-exM4mgKK.js","assets/dwg-pdf-converter-BEWd_uT_.js","assets/dwg-version-converter-BvzogtV1.js","assets/editor-DEF-k3r0.js","assets/engine.worker-DLkhJHb1.js","assets/facts-CkPOgrO3.js","assets/filekeep-cCPJtaBk.js","assets/filestem-Dxj37xxV.js","assets/fix-9b4388VO.js","assets/fix-DuM8RSbN.js","assets/fonts-CF4aqLSr.js","assets/freerect-Z-SP8yv4.js","assets/i18n-B6BoV54E.js","assets/index-BPTVpJ4o.js","assets/index-CtKieTyB.css","assets/jambs-DTJ1tWH2.js","assets/layerqty-BemCHRLN.js","assets/layoutset-ui-DIVR-9xd.js","assets/livefile-uT3r3E64.js","assets/looks-DB6rSRoG.js","assets/mark-CH-4IPQb.js","assets/marks-Czedc8aB.js","assets/modelsheets-ui-DDi19JDf.js","assets/nameorder-CJMqtL48.js","assets/newdoc-CiBxjrZb.js","assets/opentype-CFLx5cwj.js","assets/opentype-DGDPsk7t.js","assets/packcheck-DXd9SMds.js","assets/papers-CueFDCFk.js","assets/papertable-B2eEUhtj.js","assets/pdf-make-DMm7hpHm.js","assets/pdf-rules-YR0HJpJa.js","assets/pdfsnap-CmJuNTSX.js","assets/pdfsnap.worker-CQSxtzDp.js","assets/pdfvector-BWsZOsj7.js","assets/placed-DcE_Uh5l.js","assets/plandim-ui-zE99V7z9.js","assets/planink-BDP8O3v4.js","assets/pointset-ui-Deku6YMQ.js","assets/qtyset-ui-EnHZPbhI.js","assets/quantity-Uy-0WXE6.js","assets/query-BDz_i3O8.js","assets/quickcmd-MjcVfDNr.js","assets/refusal-DYV80hXO.js","assets/roomcmd-rogEkRo_.js","assets/roomkeep-uQFW6kAC.js","assets/rooms-BWAWqU7o.js","assets/roomtext-DBNpdMfp.js","assets/saveloss-BkjWRvUk.js","assets/sendpdf-DS8JMD34.js","assets/sendset-BrMMm2An.js","assets/sendset-ui-Cqn2ASsS.js","assets/setpdf-DRjUa8Qa.js","assets/share-html-lB6zye-p.js","assets/sheet-BNKAVCYW.js","assets/sheetcut-B1WVQkJR.js","assets/sheetlist-DYsmNUQ2.js","assets/sheetpaper-CyPVbARN.js","assets/sheetpaper-DdDRTGhJ.js","assets/sheettable-CAVqkpqc.js","assets/sheetwork-CQNRXApW.js","assets/smallpicture-Cgg364dB.js","assets/takeoff-Cu4dnUCa.js","assets/theme-Dw7Lfg89.js","assets/through-BB_HOqLl.js","assets/through-Dww-QPGW.js","assets/throughrefs-BaueJWzQ.js","assets/titleplane-nkqh02EH.js","assets/titles--rU6PSaj.js","assets/titles-DeBxHIg1.js","assets/titleset-JrNs-jPG.js","assets/titleset-ui-7gEGTqFh.js","assets/titletags-CUGCEN98.js","assets/titletags-CoMs06FT.js","assets/tool-BMQqweWp.js","assets/twins-Bs8x0mht.js","assets/twins-CjKTjWgM.js","assets/wechat-Bu7u_dmY.js","assets/wechat-QP5W2x1I.css","assets/wechat-wYAD_Im2.js","assets/wordput-BPKGNsnv.js","assets/wordput-CQbCmjzB.js","assets/wordset-ui-_92bEPuv.js","assets/writer-Bu6BWAJP.js","assets/xlsx-CqBBg4l2.js","assets/zip-D1s2vRzb.js","autocad-commands/de/","autocad-commands/en/","autocad-commands/","autocad-commands/ja/","autocad-commands/zh-CN/","de/","de/manifest.webmanifest","dwg-pdf-converter/de/","dwg-pdf-converter/en/","dwg-pdf-converter/","dwg-pdf-converter/ja/","dwg-pdf-converter/zh-CN/","dwg-version-converter/de/","dwg-version-converter/en/","dwg-version-converter/","dwg-version-converter/ja/","dwg-version-converter/zh-CN/","en/","en/manifest.webmanifest","favicon.svg","icon-192.png","icon-512.png","icon-maskable-512.png","./","ja/","ja/manifest.webmanifest","manifest.webmanifest","wechat/de/","wechat/en/","wechat/","wechat/ja/","wechat/zh-CN/","zh-CN/","zh-CN/manifest.webmanifest"];
const ASSETS = ["assets/apply-tW1gQhJG.js","assets/autocad-commands-5AyMBR-l.js","assets/autocad-commands-BNxpcWnw.css","assets/basis-ui-ByAXhbf4.js","assets/basispdf-DJSd3TA3.js","assets/batch-ui-DMJ0gg-X.js","assets/batchrun-BlgmRE10.js","assets/callouts-DCdvKnsd.js","assets/changewords-DRPYK6lL.js","assets/check-1hA2UeCk.js","assets/checkfixpdf-DtFBi7nX.js","assets/checkset-BzejY7S0.js","assets/checkset-ui-B037ulvO.js","assets/checksetpdf-Dh_b32Fb.js","assets/classes-B-lrA0jE.js","assets/comparelist-DOiCzhgD.js","assets/compareset-CYlI9QfB.js","assets/compareset-ui-C_bOkv7r.js","assets/comparesetpdf-C_2TyelM.js","assets/convert-Be3srZQP.js","assets/convert-Dq6JNbS8.css","assets/de-Bn2eAtsT.js","assets/diff-Bs63UtUK.js","assets/diffsheet-C_HNmloZ.js","assets/docvars-DtGnkD_f.js","assets/drawntitle-exM4mgKK.js","assets/dwg-pdf-converter-BEWd_uT_.js","assets/dwg-version-converter-BvzogtV1.js","assets/editor-DEF-k3r0.js","assets/en-uzinZFMw.js","assets/engine.worker-DLkhJHb1.js","assets/facts-CkPOgrO3.js","assets/filekeep-cCPJtaBk.js","assets/filestem-Dxj37xxV.js","assets/fix-9b4388VO.js","assets/fix-DuM8RSbN.js","assets/fonts-CF4aqLSr.js","assets/freerect-Z-SP8yv4.js","assets/i18n-B6BoV54E.js","assets/index-BPTVpJ4o.js","assets/index-CtKieTyB.css","assets/ja-9hkHnyyS.js","assets/jambs-DTJ1tWH2.js","assets/layerqty-BemCHRLN.js","assets/layoutset-ui-DIVR-9xd.js","assets/livefile-uT3r3E64.js","assets/looks-DB6rSRoG.js","assets/mark-CH-4IPQb.js","assets/marks-Czedc8aB.js","assets/modelsheets-ui-DDi19JDf.js","assets/nameorder-CJMqtL48.js","assets/newdoc-CiBxjrZb.js","assets/opentype-CFLx5cwj.js","assets/opentype-DGDPsk7t.js","assets/packcheck-DXd9SMds.js","assets/papers-CueFDCFk.js","assets/papertable-B2eEUhtj.js","assets/pdf-make-DMm7hpHm.js","assets/pdf-rules-YR0HJpJa.js","assets/pdf.worker.min-Dswkl-cV.mjs","assets/pdfraster-Bjg0K6vj.js","assets/pdfsnap-CmJuNTSX.js","assets/pdfsnap.worker-CQSxtzDp.js","assets/pdfvector-BWsZOsj7.js","assets/placed-DcE_Uh5l.js","assets/plandim-ui-zE99V7z9.js","assets/planink-BDP8O3v4.js","assets/pointset-ui-Deku6YMQ.js","assets/qtyset-ui-EnHZPbhI.js","assets/quantity-Uy-0WXE6.js","assets/query-BDz_i3O8.js","assets/quickcmd-MjcVfDNr.js","assets/refusal-DYV80hXO.js","assets/roomcmd-rogEkRo_.js","assets/roomkeep-uQFW6kAC.js","assets/rooms-BWAWqU7o.js","assets/roomtext-DBNpdMfp.js","assets/saveloss-BkjWRvUk.js","assets/sendpdf-DS8JMD34.js","assets/sendset-BrMMm2An.js","assets/sendset-ui-Cqn2ASsS.js","assets/setpdf-DRjUa8Qa.js","assets/share-html-lB6zye-p.js","assets/sheet-BNKAVCYW.js","assets/sheetcut-B1WVQkJR.js","assets/sheetlist-DYsmNUQ2.js","assets/sheetpaper-CyPVbARN.js","assets/sheetpaper-DdDRTGhJ.js","assets/sheettable-CAVqkpqc.js","assets/sheetwork-CQNRXApW.js","assets/smallpicture-Cgg364dB.js","assets/takeoff-Cu4dnUCa.js","assets/theme-Dw7Lfg89.js","assets/through-BB_HOqLl.js","assets/through-Dww-QPGW.js","assets/throughrefs-BaueJWzQ.js","assets/titleplane-nkqh02EH.js","assets/titles--rU6PSaj.js","assets/titles-DeBxHIg1.js","assets/titleset-JrNs-jPG.js","assets/titleset-ui-7gEGTqFh.js","assets/titletags-CUGCEN98.js","assets/titletags-CoMs06FT.js","assets/tool-BMQqweWp.js","assets/twins-Bs8x0mht.js","assets/twins-CjKTjWgM.js","assets/wechat-Bu7u_dmY.js","assets/wechat-QP5W2x1I.css","assets/wechat-wYAD_Im2.js","assets/wordput-BPKGNsnv.js","assets/wordput-CQbCmjzB.js","assets/wordset-ui-_92bEPuv.js","assets/writer-Bu6BWAJP.js","assets/xlsx-CqBBg4l2.js","assets/zh-CN-BOF4f2mj.js","assets/zip-D1s2vRzb.js"];
const APP_PREFIX = 'opencad-dwgdxf-app-';
const STATIC_PREFIX = 'opencad-dwgdxf-static-';
const CACHE = APP_PREFIX + VERSION;
const STATIC_CACHE = STATIC_PREFIX + STATIC;
const SCOPE = self.registration.scope;
const SCOPE_PATH = new URL(SCOPE).pathname;
const PRECACHE_PATHS = new Set(PRECACHE.map((u) => new URL(u, SCOPE).pathname));
/** 이 판의 빌드 결과 전부(앞 판 캐시에서 같은 이름을 옮겨 올 때 본다) */
const ASSET_PATHS = new Set(ASSETS.map((u) => new URL(u, SCOPE).pathname));
const STATIC_DIRS = ['fonts/', 'pdfjs/', 'samples/'];
const RECENT_DB = 'opencad-2d';
const RECENT_STORE = 'recent';
const RECENT_MAX = 8;
const RECENT_MAX_SIZE = 60 * 1024 * 1024;

const rel = (url) => url.pathname.slice(SCOPE_PATH.length);
/** 이 주소를 담아 둘 캐시 이름(담지 않으면 null) */
function cacheFor(url) {
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return null;
  const r = rel(url);
  if (PRECACHE_PATHS.has(url.pathname) || r.startsWith('assets/')) return CACHE;
  if (STATIC_DIRS.some((d) => r.startsWith(d))) return STATIC_CACHE;
  return null;
}
const storable = (res) => res && res.ok && res.status === 200 && res.type === 'basic';

/** 앞 판 캐시에 같은 이름의 빌드 결과가 있으면 그것(내용 지문 이름은 내용이 같다) */
async function fromOldCache(url) {
  for (const key of await caches.keys()) {
    if (!key.startsWith(APP_PREFIX) || key === CACHE) continue;
    const hit = await (await caches.open(key)).match(url);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        PRECACHE.map(async (u) => {
          const url = new URL(u, SCOPE);
          const immutable = rel(url).startsWith('assets/');
          const old = immutable ? await fromOldCache(url.href) : null;
          if (old) return cache.put(url.href, old);
          // 내용 지문 이름은 브라우저 캐시를 그대로 쓰고(첫 방문에 방금 받은 것), 쪽·앱 정보·아이콘은 서버에 바뀌었는지 묻는다
          const res = await fetch(new Request(url.href, { cache: immutable ? 'default' : 'no-cache' }));
          if (!res.ok) throw new Error(`precache ${url.href} ${res.status}`);
          return cache.put(url.href, res);
        }),
      );
      // 쓰이지 않고 버려질 판의 캐시를 지운다(412차): 앞 판이 맡은 채 새 판이 거듭 설치되면(A가 맡고 B가 기다리는데 C가 설치됨 — B는 버려진다) B의
      // 캐시를 아무도 지우지 않아 다음 활성까지 판마다 쌓였다. 남기는 것은 이 판과 맡은 판의 캐시 — 활성이 그보다 앞의 앱 캐시를 모두 지우므로 맡은 판의
      // 캐시는 남은 것 가운데 가장 먼저 만든 것이다(caches.keys()는 만든 차례). 설치에 실패한 반쪽 캐시도 여기서 지워진다.
      // 맡은 판이 아직 넘겨받는 중(activating — 그 activate가 앞 판 캐시에서 옮기고 지우는 중)이면 두고 그 activate가 정리하게 한다: 그때 앱 캐시는
      // [앞 판, 곧 맡을 판, 이 판]일 수 있어 가장 앞 하나만 남기면 곧 맡을 판의 캐시를 지운다(그 activate가 빈 캐시를 다시 만들어 오프라인에서 빌드 결과가
      // 어디에도 없다 — 412차 리드 검토). 맡은 판이 없으면(처음 설치) 가장 앞 하나를 남겨도 해가 없어 그대로(다음 활성이 지운다)
      const on = self.registration.active;
      if (on && on.state !== 'activated') return;
      const apps = (await caches.keys()).filter((key) => key.startsWith(APP_PREFIX));
      for (const key of apps.slice(1)) if (key !== CACHE) await caches.delete(key);
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const key of await caches.keys()) {
        if (key.startsWith(APP_PREFIX) && key !== CACHE) {
          // 앞 판이 쓸 때 받아 둔 빌드 결과 가운데 이 판에도 있는 것(다른 언어 사전 등)은 옮긴다
          const old = await caches.open(key);
          for (const req of await old.keys()) {
            const path = new URL(req.url).pathname;
            if (ASSET_PATHS.has(path) && !(await cache.match(req.url))) {
              const res = await old.match(req);
              if (res) await cache.put(req.url, res);
            }
          }
          await caches.delete(key);
        } else if (key.startsWith(STATIC_PREFIX) && key !== STATIC_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  else if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) event.waitUntil(cacheUrls(data.urls));
});

/** 서비스 워커가 맡기 전에 받은 파일 가운데 담을 것만 담는다(이미 있으면 그대로) */
async function cacheUrls(urls) {
  const seen = new Set();
  for (const raw of urls.slice(0, 400)) {
    let url;
    try {
      url = new URL(String(raw), SCOPE);
    } catch (e) {
      continue;
    }
    url.hash = '';
    const name = cacheFor(url);
    if (!name || seen.has(url.href)) continue;
    seen.add(url.href);
    try {
      const cache = await caches.open(name);
      if (await cache.match(url.href)) continue;
      const res = await fetch(url.href);
      if (storable(res)) await cache.put(url.href, res);
    } catch (e) {
      /* 받지 못하면 다음에 쓸 때 담는다 */
    }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    event.respondWith(page(req, url));
    return;
  }
  const name = cacheFor(url);
  if (!name) return;
  event.respondWith(cacheFirst(req, url, name));
});

/** 쪽 주소를 캐시 열쇠로(주소 인자·index.html·끝 / 없는 언어 쪽을 맞춘다) */
function pageKey(url) {
  let path = url.pathname.replace(/index\.html$/, '');
  if (!path.endsWith('/') && PRECACHE_PATHS.has(path + '/')) path += '/';
  return url.origin + path;
}

async function page(req, url) {
  const key = pageKey(url);
  try {
    const res = await fetch(req);
    if (res.ok && PRECACHE_PATHS.has(new URL(key).pathname)) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
    }
    return res;
  } catch (e) {
    const cache = await caches.open(CACHE);
    const hit = (await cache.match(key)) || (await cache.match(SCOPE));
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req, url, name) {
  const cache = await caches.open(name);
  // 범위 요청(Range)은 담아 둔 전체 파일로 답하지 않는다
  if (req.headers.has('range')) return fetch(req);
  const hit = await cache.match(req, { ignoreSearch: url.pathname.endsWith('.webmanifest') });
  if (hit) return hit;
  const res = await fetch(req);
  if (storable(res)) cache.put(req, res.clone()).catch(() => {});
  return res;
}

function openRecent() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(RECENT_DB, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(RECENT_STORE)) r.result.createObjectStore(RECENT_STORE, { keyPath: 'id' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('IndexedDB'));
  });
}

function request(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/**
 * 최근 문서에 넣고(앱 recent.ts와 같은 꼴: id = 이름:크기, data = ArrayBuffer — 최근 문서 한 파일 최대보다 큰 것은 받은 파일(Blob) 그대로, 733차)
 * 새것부터 8개만 남긴다
 */
async function putRecent(name, data, size) {
  const db = await openRecent();
  try {
    const id = `${name}:${size}`;
    await request(db.transaction(RECENT_STORE, 'readwrite').objectStore(RECENT_STORE).put({ id, name, size, time: Date.now(), data }));
    const all = await request(db.transaction(RECENT_STORE, 'readonly').objectStore(RECENT_STORE).getAll());
    const extra = (all || []).sort((a, b) => b.time - a.time).slice(RECENT_MAX);
    if (extra.length) {
      const store = db.transaction(RECENT_STORE, 'readwrite').objectStore(RECENT_STORE);
      await Promise.all(extra.map((e) => request(store.delete(e.id))));
    }
    return id;
  } finally {
    db.close();
  }
}

async function receiveShare(req) {
  const back = new URL('./', req.url);
  const go = (key, value) => {
    back.searchParams.set(key, value);
    return Response.redirect(back.href, 303);
  };
  try {
    const form = await req.formData();
    // 여러 파일을 함께 공유하면 모두 담고 ?recent=를 파일마다(421차 — 전에는 첫 파일만 담고 나머지를 말없이 버렸다; 앱은 끌어 놓기처럼 모두 연다).
    // 크기로 거절하지 않는다(733차 — 2026-11-02 사용자 원칙: 전에는 60MB보다 크면 받지 않고 share-error=too-big으로 「파일 열기로 여십시오」라 했다;
    // 파일 고르기·끌어 놓기·설치 앱·넣은 화면은 크기와 상관없이 연다). 최근 문서 한 파일 최대(60MB)보다 큰 것은 바이트를 이 워커 메모리에 읽지 않고
    // 받은 파일 그대로 담는다 — 앱이 열 때 읽고 최근 문서에서 지운다(app/ui/shell.ts readRecent — 파일 고르기처럼 큰 파일은 최근 문서에 남기지 않는다).
    // 담지 못한 파일만 빼고 까닭(share-error=store)을 함께 보낸다(733차 — 전에는 그 뒤 파일도 담지 않았다)
    const files = form.getAll('file').filter((f) => f && typeof f === 'object' && typeof f.arrayBuffer === 'function');
    if (!files.length) return go('share-error', 'no-file');
    for (const file of files) {
      const name = String(file.name || 'shared.dwg').replace(/^.*[\\/]/, '') || 'shared.dwg';
      try {
        const big = file.size > RECENT_MAX_SIZE;
        const data = big ? file : await file.arrayBuffer();
        back.searchParams.append('recent', await putRecent(name, data, big ? file.size : data.byteLength));
      } catch (e) {
        back.searchParams.set('share-error', 'store');
      }
    }
    return Response.redirect(back.href, 303);
  } catch (e) {
    return go('share-error', 'store');
  }
}
