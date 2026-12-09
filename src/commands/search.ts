/**
 * AutoCAD 명령어 사전 쪽(autocad-commands/)의 찾기 칸: 분류표의 명령 줄을 이름·단축키·하는 일로 거른다(쪽 글은 빌드가 만든 정적 HTML — tools/commands-page.mjs).
 * - 이름·단축키(kbd)는 친 글로 시작하면, 하는 일(그 줄의 셋째 칸 — 덧붙임 포함, 언어 쪽은 그 언어 글)은 두 글자부터 들어 있으면 맞는다(한 글자는 이름·단축키만 —
 *   「C」가 영어 하는 일마다 들어 있는 c로 다 걸리지 않게). 대소문자는 가리지 않는다.
 * - 맞는 줄이 없는 분류는 통째로 숨기고, 상태 칸(role=status)에 찾은 수를 쓴다. 알림 글은 쪽에 숨겨 둔 글(빌드 번역기가 옮긴 그 언어 글)을 쓴다 —
 *   사전(site/locales)을 받지 않는다.
 * - 쪽 안 링크(./#이름·언어 쪽은 그 쪽 주소 + #이름)는 지금 주소와 같은 쪽이면 #이름만 남긴다(주소의 ?utm…·index.html이 달라 쪽을 다시 읽지 않게).
 */

export interface CommandRow {
  /** 명령 이름·단축키(대문자) */
  keys: string[];
  /** 하는 일(작은 글자) */
  text: string;
}

/** 줄이 찾는 글에 맞는가(빈 글은 모두) */
export function rowMatches(row: CommandRow, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const up = q.toUpperCase();
  if (row.keys.some((k) => k.startsWith(up))) return true;
  return q.length >= 2 && row.text.includes(q.toLowerCase());
}

/** 찾기 칸을 켠다(쪽에 칸이 없으면 아무것도 하지 않는다). 쪽에 한 번 — 듣개는 쪽과 함께 간다 */
export function mountSearch(root: HTMLElement): void {
  const box = root.querySelector<HTMLElement>('#ac-search');
  const input = root.querySelector<HTMLInputElement>('#ac-q');
  const status = root.querySelector<HTMLElement>('#ac-count');
  if (!box || !input || !status) return;
  const found = root.querySelector('#ac-msg-found')?.textContent ?? '{0}';
  const none = root.querySelector('#ac-msg-none')?.textContent ?? '';
  const sections = [...root.querySelectorAll<HTMLElement>('.ac-cat')].map((section) => ({
    section,
    rows: [...section.querySelectorAll<HTMLTableRowElement>('tbody tr')].map((tr) => ({
      tr,
      row: {
        keys: [tr.id, ...[...tr.querySelectorAll('kbd')].map((k) => k.textContent ?? '')].map((k) => k.toUpperCase()),
        text: (tr.cells[2]?.textContent ?? '').toLowerCase(),
      },
    })),
  }));
  const run = () => {
    const q = input.value;
    let n = 0;
    for (const { section, rows } of sections) {
      let shown = 0;
      for (const { tr, row } of rows) {
        const on = rowMatches(row, q);
        tr.hidden = !on;
        if (on) shown++;
      }
      section.hidden = !shown;
      n += shown;
    }
    status.textContent = !q.trim() ? '' : n ? found.replace('{0}', String(n)) : none;
  };
  input.addEventListener('input', run);
  box.hidden = false;
}

/** 같은 쪽을 가리키는 쪽 안 링크를 #이름만으로(지금 주소의 검색 글·index.html을 지킨다) */
export function localAnchors(root: ParentNode, here: Location | URL = location): void {
  const page = (u: { pathname: string }) => u.pathname.replace(/index\.html$/, '');
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href*="#"]')) {
    const u = new URL(a.href);
    if (u.origin === here.origin && page(u) === page(here) && u.hash) a.setAttribute('href', u.hash);
  }
}
