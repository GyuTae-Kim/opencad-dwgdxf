// AutoCAD 명령어 사전 쪽(autocad-commands/index.html)의 표: 빌드(vite.config.ts commandPage)와 시험이 같이 쓴다. node 모듈을 가져오지 않는다.
// 자료는 site/commands/commands.json(tests/commands/data.test.ts가 등록된 명령에서 뽑아 지킨다). 쪽 HTML의 자리 셋을 정적 HTML로 바꾼다 —
// 검색에 잡히게 스크립트 없이 보이고, 다른 언어 쪽은 공용 빌드 번역기(localizeHtml)가 글·aria-label을 사전으로, 링크를 그 언어 주소로 옮긴다.
//  - <!-- autocad-commands:count -->: 실린 명령 수
//  - <!-- autocad-commands:top -->: 자주 쓰는 단축키 표(단축키 · 명령 — 그 명령 줄로 가는 쪽 안 링크 · 하는 일 · 써 보기)
//  - <!-- autocad-commands:list -->: 찾기 칸(스크립트가 켠다 — src/commands/search.ts)·분류 목록·분류마다 표(명령 줄 id = 명령 이름, #TRIM으로 바로 간다)
// 쪽 안 링크는 ./#이름 꼴: 공용 번역기는 #만 쓴 링크를 앱 뿌리 언어 주소로 풀므로 그 쪽 주소에서 풀리는 상대 꼴로 둔다(언어 쪽은 그 쪽 언어 주소 + #이름).
// 써 보기 링크는 ../?sample&cmd=이름(앱 뿌리 — 언어 쪽은 앱의 그 언어 주소로) — 앱은 써 보기 목록의 이름만 시작한다(src/app/trycmd.ts).

const PLACE = /<!-- autocad-commands:(count|top|list) -->/g;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 써 보기 링크(써 보기 가능한 명령만) */
const tryLink = (name) => `<a class="ac-try" href="../?sample&amp;cmd=${encodeURIComponent(name)}" aria-label="${esc(name)} 써 보기">써 보기</a>`;
const keys = (aliases) => aliases.map((a) => `<kbd>${esc(a)}</kbd>`).join(' ');

function topTable(data) {
  const byName = new Map(data.categories.flatMap((c) => c.commands.map((x) => [x.name, x])));
  const rows = data.top.map(({ alias, name }) => {
    const c = byName.get(name);
    return `<tr><th scope="row"><kbd>${esc(alias)}</kbd></th><td><a href="./#${esc(name)}"><code>${esc(name)}</code></a></td><td>${esc(c.title)}</td><td>${tryLink(name)}</td></tr>`;
  });
  return [
    '<table class="ac-table ac-top" aria-labelledby="ac-top-title">',
    '<thead><tr><th scope="col">단축키</th><th scope="col">명령</th><th scope="col">하는 일</th><th scope="col">써 보기</th></tr></thead>',
    `<tbody>\n${rows.join('\n')}\n</tbody>`,
    '</table>',
  ].join('\n');
}

function category(c) {
  const anyTry = c.commands.some((x) => x.try);
  const head = `<tr><th scope="col">명령</th><th scope="col">단축키</th><th scope="col">하는 일</th>${anyTry ? '<th scope="col">써 보기</th>' : ''}</tr>`;
  const rows = c.commands.map((x) => {
    const what = `${esc(x.title)}${x.note ? `<span class="ac-note">${esc(x.note)}</span>` : ''}`;
    return `<tr id="${esc(x.name)}"><th scope="row"><code>${esc(x.name)}</code></th><td>${keys(x.aliases)}</td><td>${what}</td>${anyTry ? `<td>${x.try ? tryLink(x.name) : ''}</td>` : ''}</tr>`;
  });
  return [
    `<section class="ac-cat" id="cat-${c.id}" aria-labelledby="cat-${c.id}-title">`,
    `<h3 id="cat-${c.id}-title">${esc(c.title)} <span class="ac-n">${c.commands.length}</span></h3>`,
    anyTry ? '' : '<p class="ac-hint">이 분류에는 써 보기 링크를 달지 않았습니다. 도면 편집기에서 직접 써 보세요.</p>',
    `<table class="ac-table" aria-labelledby="cat-${c.id}-title">`,
    `<thead>${head}</thead>`,
    `<tbody>\n${rows.join('\n')}\n</tbody>`,
    '</table>',
    '</section>',
  ]
    .filter(Boolean)
    .join('\n');
}

function list(data) {
  return [
    // 찾기 칸: 스크립트가 켤 때까지 숨긴다(스크립트 없이도 표는 그대로 보인다). 알림 글 둘은 번역기가 옮긴 그 언어 글을 스크립트가 쓴다
    '<div class="ac-search" id="ac-search" role="search" aria-label="명령 찾기" hidden>',
    '<label for="ac-q">명령 찾기</label>',
    '<input id="ac-q" type="search" autocomplete="off" spellcheck="false" placeholder="이름·단축키·하는 일(예: TR, 자르기)" />',
    '<p class="ac-count" id="ac-count" role="status" aria-live="polite"></p>',
    '<span id="ac-msg-found" hidden>찾은 명령 {0}개</span>',
    '<span id="ac-msg-none" hidden>찾는 명령이 없습니다. 다른 이름이나 낱말로 찾아 보세요.</span>',
    '</div>',
    '<nav class="ac-cats" aria-label="명령 분류"><ul>',
    ...data.categories.map((c) => `<li><a href="./#cat-${c.id}">${esc(c.title)}</a></li>`),
    '</ul></nav>',
    ...data.categories.map(category),
  ].join('\n');
}

/** 쪽 HTML의 자리를 자료로 채운다(자리가 없는 HTML은 그대로) */
export function renderCommandPage(html, data) {
  return html.replace(PLACE, (_, place) => (place === 'count' ? String(data.count) : place === 'top' ? topTable(data) : list(data)));
}

/** Vite 플러그인: 개발 서버·빌드 모두 쪽 HTML을 번역기·검색 정보보다 먼저 채운다(order pre — 언어 쪽은 채운 쪽을 옮긴다) */
export function commandPage(data) {
  return {
    name: 'opencad-autocad-commands',
    transformIndexHtml: { order: 'pre', handler: (html) => renderCommandPage(html, data) },
  };
}
